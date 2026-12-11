// 반복 검증: 편집 동작을 테스트 페이지에서 차례로 실행해 아임웹 화면 변경으로 깨진 동작을 찾는다(실제 사이트 필요).
// 사용: node scripts/verify.mjs --page="!POC-<용도>" [--repeat=3] [--only=A2,B5] [--other="<다른 페이지>"]
//        [--gallery=<!POC- 갤러리 위젯 ID>] [--board-url="<!POC- 게시판 미리보기 주소>"]
//        [--approve-db-cleanup]  사용자에게 이번 실행에서 추가하는 이미지·글의 삭제를 승인받은 경우에만 붙인다.
// 브라우저 세션이 편집기에 열려 있어야 한다(npm run open). 테스트 페이지 이름은 '!POC-' 로 시작해야 한다.
// 만든 위젯·섹션은 지우고, 바꾼 페이지 제목·설명은 되돌린다. 편집기의 게시 전 변경은 남는다(정리는 AGENTS.md "임시 변경 복원").
// --gallery·--board-url 은 !POC- DB에 시험 항목을 추가한 뒤 지운다. 갤러리의 기존 항목은 내용과 순서를 다시 확인한다.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2);
const arg = (key) => argv.find((a) => a.startsWith(`--${key}=`))?.slice(key.length + 3);
const usage = (why) => { console.error(`${why}\n사용: node scripts/verify.mjs --page="!POC-<용도>" [--repeat=N] [--only=A2,B5] [--other=<페이지>] [--gallery=<위젯 ID>] [--board-url=<주소>] [--approve-db-cleanup]`); process.exit(2); };

const unknown = argv.filter((a) => !/^--(page|repeat|only|other|gallery|board-url)=/.test(a) && a !== '--approve-db-cleanup');
if (unknown.length) usage(`알 수 없는 인자: ${unknown.join(' ')}`);
const pageName = arg('page');
if (!pageName?.startsWith('!POC-')) usage('--page 에는 !POC- 로 시작하는 테스트 페이지 이름이 필요하다');
const gallery = arg('gallery');
const url = arg('board-url');
const other = arg('other');
if ((gallery || url) && !argv.includes('--approve-db-cleanup')) usage('DB 검증은 이번에 만들 이미지·글의 삭제를 사용자가 승인한 뒤 --approve-db-cleanup으로 실행한다');
const repeat = Number(arg('repeat') || 1);
if (!Number.isInteger(repeat) || repeat < 1) usage('--repeat 은 1 이상의 정수다');
const groups = {
  text: ['B1', 'B4', 'B7'],
  widgets: ['B2', 'B3', 'B4'],
  layout: ['B5', 'B6'],
  page: ['A2'],
};
const codes = ['A1', 'A2', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'C1', 'C3'];
const only = arg('only')?.split(',').map((item) => item.trim()) || Object.keys(groups);
if (only.some((item) => !Object.hasOwn(groups, item) && !codes.includes(item))) {
  usage(`--only 는 기능 코드(${codes.join(', ')}) 또는 분류(${Object.keys(groups).join(', ')})에서 고른다`);
}
const selected = new Set(only.flatMap((item) => groups[item] ?? [item]));
if (selected.has('C1') && !gallery) usage('C1 검증에는 --gallery가 필요하다');
if (selected.has('C3') && !url) usage('C3 검증에는 --board-url이 필요하다');
if (other) selected.add('A1');
if (gallery) selected.add('C1');
if (url) selected.add('C3');

// 시험용 단색 PNG 를 만든다.
const png = (rgb) => {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(320, 0); head.writeUInt32BE(200, 4); head.set([8, 2], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(320).fill(rgb).flat())]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(200).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
};
const fixture = (name, rgb) => {
  const dir = join(root, '.playwright-cli/verify');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, png(rgb));
  return file;
};

const preparation = '준비';
const tally = new Map([preparation, ...codes.filter((code) => selected.has(code))]
  .map((code) => [code, { pass: 0, fail: 0 }]));
const failedOps = new Map();
const record = (code, name, ok, detail) => {
  const t = tally.get(code);
  t[ok ? 'pass' : 'fail']++;
  const label = `[${code}] ${name}`;
  if (!ok) failedOps.set(label, (failedOps.get(label) || 0) + 1);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : `: ${String(detail).replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 200)}`}`);
};
const finish = () => {
  let pass = 0;
  let fail = 0;
  for (const [code, t] of tally) {
    if (!t.pass && !t.fail) record(code, '미실행', false, '앞선 확인에 실패해 검사를 시작하지 못했다');
    console.log(`[${code}] PASS ${t.pass} / FAIL ${t.fail}`);
    pass += t.pass;
    fail += t.fail;
  }
  const failures = [...failedOps].map(([name, count]) => `${name}(${count})`);
  console.log(`합계: PASS ${pass} / FAIL ${fail}${fail ? ` — 실패한 동작: ${failures.join(', ')}` : ''}`);
  process.exit(fail ? 1 : 0);
};
// 동작 하나를 실행한다. 성공은 종료 코드 0, "ok":true, 그리고 expect(결과)가 참인 것이다.
const operation = (code) => (name, params = {}, expect = () => true, label = name) => {
  const r = spawnSync(process.execPath, [join(root, 'scripts/imweb.mjs'), name, JSON.stringify(params)], { cwd: root, encoding: 'utf8', timeout: 600000 });
  let out = null;
  try { out = JSON.parse(r.stdout.trim()); } catch { /* 오류 출력은 JSON 이 아니다 */ }
  const ok = r.status === 0 && out?.ok === true && !!expect(out);
  record(code, label, ok, r.error?.message || [r.stdout, r.stderr].filter(Boolean).join(' '));
  return ok ? out : null;
};
const op = operation(preparation);
const galleryOp = operation('C1');
const boardOp = operation('C3');
const sections = (check = op, device = 'pc', expect = () => true, label = 'device-info') => check('device-info', { widgets: true },
  (o) => o.device === device && Array.isArray(o.sections) && expect(o.sections.filter((s) => !s.repeat)), label)?.sections.filter((s) => !s.repeat);
const sectionIds = (items) => items.map(({ id }) => id);
const isTestPage = (check = op) => check('current-page', {}, (o) => o.title === pageName);
const pc = (check = op) => check('device', { mode: 'pc' }, (o) => o.device === 'pc', 'device(pc)');

if (!op('goto-page', { title: pageName }) || !isTestPage()) {
  console.error('테스트 페이지로 이동하지 못해 멈춘다. 편집기가 열려 있고 페이지가 있는지 확인한다.');
  finish();
}
const needsWidget = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'].some((code) => selected.has(code));
if ((needsWidget || gallery) && !pc()) finish();

const validGallery = (o) => /^!POC-/.test(o.name) && Array.isArray(o.entries) && o.entries.length === o.items &&
  o.entries.every(({ id }) => id) && new Set(o.entries.map(({ id }) => id)).size === o.items;
const galleryStart = gallery && galleryOp('gallery-info', { id: gallery, details: true }, validGallery, 'gallery-info(시험 DB 확인)');
const boardStart = url && boardOp('board-info', { url }, (o) => /^!POC-/.test(o.board) && Array.isArray(o.posts), 'board-info(시험 DB 확인)');
if ((gallery && !galleryStart) || (url && !boardStart)) finish();
const img1 = selected.has('B2') || gallery || url ? fixture('a.png', [40, 90, 200]) : undefined;
const img2 = gallery || url ? fixture('b.png', [220, 120, 30]) : undefined;

for (let i = 1; i <= repeat; i++) {
  console.log(`== 반복 ${i}/${repeat}`);
  if (selected.has('A1')) {
    const check = operation('A1');
    if (other) check('goto-page', { title: other });
    if (!check('goto-page', { title: pageName }, () => true, other ? 'goto-page(복귀)' : 'goto-page') || !isTestPage(check)) finish();
  }

  if (selected.has('A2')) {
    const check = operation('A2');
    const target = { title: pageName };
    const fields = ['page_title', 'description'];
    const now = check('page-settings', target, (o) => fields.every((key) => typeof o.before?.[key] === 'string'), 'page-settings(읽기)');
    if (now) {
      const original = { page_title: now.before.page_title, description: now.before.description };
      const changed = { page_title: `PoC 제목 ${i}`, description: `PoC 설명 ${i}` };
      for (const key of fields) if (changed[key] === original[key]) changed[key] += ' 변경';
      const matches = (settings, expected) => fields.every((key) => settings?.[key] === expected[key]);
      check('page-settings', { ...target, set: changed }, (o) => matches(o.after, changed), 'page-settings(쓰기)');
      check('page-settings', target, (o) => matches(o.before, changed), 'page-settings(변경값 재조회)');
      const restored = check('page-settings', { ...target, set: original }, (o) => matches(o.after, original), 'page-settings(되돌림)');
      const confirmed = check('page-settings', target, (o) => matches(o.before, original), 'page-settings(원복값 재조회)');
      if (!restored || !confirmed) finish();
    }
  }

  if (!needsWidget) continue;
  // 기준 텍스트 위젯. 빈 페이지면 첫 위젯으로, 아니면 반복 섹션이 아닌 첫 섹션 옆에 추가한다.
  const available = sections();
  if (!available) continue;
  const first = available.find((s) => s.kind === 'pc');
  const anchor = first?.widgets[0]?.id;
  const placement = anchor ? { near: anchor } : first ? { section: first.id } : {};
  const base = op('add-widget', { type: 'text', ...placement }, (o) => !!o.created, 'add-widget(text)');
  if (!base) continue;
  const id = base.created;

  if (selected.has('B1')) {
    const op = operation('B1');
    const marker = `PoC 검증 ${id}`;
    const two = `<p>${marker}</p><p>둘째 문단</p>`;
    if (op('edit-html', { id, html: two }, (o) => o.text?.includes(marker))) {
      op('edit-text', { find: marker, text: `PoC 전체 교체 ${i}` }, (o) => o.id === id);
    }
    op('edit-html', { id, html: two }, (o) => o.text?.includes('둘째'), 'edit-html(복구)');
    op('edit-para', { id, from: '둘째 문단', to: 'PoC 바뀐 문단' }, (o) => o.paras?.includes('PoC 바뀐 문단') && o.paras.some((p) => p.includes(marker)));
    op('edit-html', { id, replace: [{ from: '바뀐 문단', to: '치환 문단' }] }, (o) => o.text?.includes('치환 문단'), 'edit-html(replace)');
    op('find-widget', { find: '치환 문단' }, (o) => o.hits?.some((h) => h.id === id));
    op('edit-style', { id, find: marker, align: 'center', size: 32, color: '#cc0000', bold: true });
  }

  if (selected.has('B2')) {
    const op = operation('B2');
    const image = op('add-widget', { type: 'image', near: id }, (o) => !!o.created, 'add-widget(image)');
    if (image) {
      op('set-image', { id: image.created, file: img1 });
      op('delete', { id: image.created }, () => true, 'delete(image)');
    }
  }

  if (selected.has('B3')) {
    const op = operation('B3');
    const button = op('add-widget', { type: 'button', near: id }, (o) => !!o.created, 'add-widget(button)');
    if (button) {
      op('set-button', { id: button.created, text: `PoC 버튼 ${i}`, url: `https://example.com/poc${i}` });
      op('set-button-style', { id: button.created, text_color: '#ffffff', bg_color: '#1144aa', border_color: '#cc0000', size: 'large', align: 'left' }, () => true, 'set-button-style(커스텀)');
      op('set-button-style', { id: button.created, style: 'normal', size: 'small', align: 'center' }, () => true, 'set-button-style(일반)');
      op('delete', { id: button.created }, () => true, 'delete(button)');
    }
  }

  if (selected.has('B4')) {
    const op = operation('B4');
    if (only.includes('text') || only.includes('B4')) {
      const copy = op('copy-paste', { id }, (o) => !!o.created && o.created !== id);
      if (copy) op('delete', { id: copy.created }, () => true, 'delete(복사본)');
    }
    if ((only.includes('widgets') || only.includes('B4')) && op('widget-clip', { id, action: 'copy' }, () => true, 'widget-clip(copy)')) {
      const pasted = op('widget-clip', { id, action: 'paste' }, (o) => o.added?.length === 1 && o.added[0] !== id, 'widget-clip(paste)');
      if (pasted) op('delete', { id: pasted.added[0] }, () => true, 'delete(붙여넣은 위젯)');
    }
  }

  let layoutRestored = true;
  if (selected.has('B5') || selected.has('B6')) {
    const containsAnchor = (s) => s.kind === 'pc' && !s.repeat && s.widgets?.some((w) => w.id === id);
    const originalSections = sections();
    const mine = originalSections?.find(containsAnchor);
    if (!mine) {
      for (const code of ['B5', 'B6']) {
        if (selected.has(code)) record(code, 'PC 섹션 확인', false, '시험용 위젯이 들어간 PC 섹션을 찾지 못했다');
      }
    }
    if (mine && selected.has('B5')) {
      const op = operation('B5');
      const originalIds = sectionIds(originalSections);
      const added = op('section-menu', { id: mine.id, action: 'empty' }, (o) => o.added?.length === 1, 'section-menu(empty)');
      if (added) {
        const blank = added.added[0];
        const empty = sections(op, 'pc', (items) => items.some((s) => s.id === blank && s.kind === 'pc' && s.widgets?.length === 0), 'device-info(빈 PC 섹션)');
        const copiedWidget = empty && op('widget-clip', { id, action: 'copy' }, () => true, 'widget-clip(시험 텍스트 복사)');
        const filled = copiedWidget && op('section-menu', { id: blank, action: 'widget-paste' }, (o) => o.widgetsAdded?.length === 1, 'section-menu(시험 텍스트 붙여넣기)');
        const testWidget = filled && filled.widgetsAdded[0];
        const source = testWidget && sections(op, 'pc', (items) => items.some((s) => s.id === blank &&
          s.widgets?.length === 1 && s.widgets[0].id === testWidget && s.widgets[0].type === 'text'), 'device-info(복사 원본 재조회)');
        const copy = source && op('section-menu', { id: blank, action: 'copy' }, () => true, 'section-menu(copy)');
        const pasted = copy && op('section-menu', { id: blank, action: 'paste' }, (o) => o.added?.length === 1, 'section-menu(paste)');
        if (pasted) {
          const clone = pasted.added[0];
          const placed = sections(op, 'pc', (items) => items.some((s) => s.id === clone && s.kind === 'pc' && s.widgets?.length === 1 &&
            s.widgets[0].type === 'text' && s.widgets[0].id !== testWidget), 'device-info(복사본 재조회)');
          if (placed) {
            const order = sectionIds(placed);
            const from = order.indexOf(clone);
            const up = from > 0;
            const to = from + (up ? -1 : 1);
            [order[from], order[to]] = [order[to], order[from]];
            op('section-menu', { id: clone, action: up ? 'up' : 'down' }, () => true, 'section-menu(순서 이동)');
            sections(op, 'pc', (items) => isDeepStrictEqual(sectionIds(items), order), 'device-info(이동한 순서 재조회)');
          }
          op('section-menu', { id: clone, action: 'delete' }, (o) => o.removed?.includes(clone), 'section-menu(복사본 삭제)');
        }
        op('section-menu', { id: blank, action: 'delete' }, (o) => o.removed?.includes(blank), 'section-menu(빈 섹션 삭제)');
      }
      layoutRestored = !!sections(op, 'pc', (items) => isDeepStrictEqual(sectionIds(items), originalIds), 'device-info(PC 순서 원복 재조회)');
    }
    if (mine && layoutRestored && selected.has('B6')) {
      const op = operation('B6');
      if (op('device', { mode: 'mobile' }, (o) => o.device === 'mobile', 'device(mobile)')) {
        const original = mine.mobileHidden;
        const verifyMobilePlacement = () => {
          const before = sections(op, 'mobile', (items) => items.some((s) => s.id === mine.id), 'device-info(모바일 배치 읽기)');
          if (before) {
            const added = op('section-menu', { id: mine.id, action: 'mobile-add' }, (o) => o.added?.length === 1, 'section-menu(mobile-add)');
            if (added) {
              const mobile = added.added[0];
              const expected = sectionIds(before);
              expected.splice(expected.indexOf(mine.id) + 1, 0, mobile);
              sections(op, 'mobile', (items) => isDeepStrictEqual(sectionIds(items), expected) &&
                items.find((s) => s.id === mobile)?.kind === 'mobile-only', 'device-info(모바일 전용 섹션 배치 재조회)');
              op('section-menu', { id: mobile, action: 'delete' }, (o) => o.removed?.includes(mobile), 'section-menu(모바일 전용 섹션 삭제)');
            }
            layoutRestored = !!sections(op, 'mobile', (items) => isDeepStrictEqual(sectionIds(items), sectionIds(before)), 'device-info(모바일 순서 원복 재조회)');
          }
        };
        const changed = op('mobile-hide', { id: mine.id, hide: !original }, (o) => o.mobileHidden === !original, 'mobile-hide(변경)');
        if (changed && original) verifyMobilePlacement();
        const restored = op('mobile-hide', { id: mine.id, hide: original }, (o) => o.mobileHidden === original, 'mobile-hide(되돌림)');
        if (changed && restored && !original) verifyMobilePlacement();
        layoutRestored = layoutRestored && !!restored;
      }
      if (!pc(op)) {
        record(preparation, 'delete(기준 위젯)', false, 'PC 화면으로 돌아오지 못해 정리하지 못했다');
        finish();
      }
    }
  }

  if (layoutRestored && selected.has('B7')) {
    const check = operation('B7');
    const before = sections(check, 'pc', (items) => items.some((s) => s.kind === 'pc' && s.widgets.some((w) => w.id === id)),
      'device-info(블록 추가 전)');
    if (before) {
      const layout = (items, omit) => items.map((s) => ({
        id: s.id,
        widgets: s.widgets.map((w) => w.id).filter((widgetId) => widgetId !== omit),
      }));
      const original = layout(before);
      const originalIds = original.flatMap((s) => s.widgets);
      const block = check('add-block', { tab: '슬라이드', card: '풀 배너 슬라이드', near: id });
      const reported = [block?.created].flat().filter((created) => typeof created === 'string' && created && !originalIds.includes(created));
      const readAdded = sections(check, 'pc', () => true, 'device-info(블록 추가 후)') ??
        sections(check, 'pc', () => true, 'device-info(블록 추가 후 재시도)');
      const newWidgets = readAdded?.filter((s) => s.kind === 'pc').flatMap((s) => s.widgets)
        .filter((w) => w.id && !originalIds.includes(w.id)) ?? [];
      const onlyAddition = newWidgets.length === 1 && isDeepStrictEqual(layout(readAdded, newWidgets[0].id), original);
      const added = newWidgets.filter((w) => reported.includes(w.id));
      const oneBlock = reported.length === 1 && added.length === 1 && onlyAddition;
      record('B7', '풀 배너 슬라이드 추가 확인', oneBlock, 'PC 본문에서 시험 블록 하나가 추가됐는지 확인하지 못했다');
      if (oneBlock) {
        const label = '모바일 높이';
        const target = { id: added[0].id };
        const read = { ...target, read: true, fields: [{ label }] };
        const current = check('widget-field', read, (o) => o.id === target.id && o.read?.[0]?.label === label &&
          /^\d+$/.test(o.read[0].value), 'widget-field(모바일 높이 읽기)');
        if (current) {
          const value = Number(current.read[0].value) === 480 ? '560' : '480';
          check('widget-field', { ...target, fields: [{ label, value }] }, (o) => o.id === target.id && o.set?.includes(label),
            'widget-field(모바일 높이 변경)');
          check('widget-field', read, (o) => o.id === target.id && o.read?.[0]?.label === label && o.read[0].value === value,
            'widget-field(모바일 높이 재조회)');
        }
      }
      // 추가 응답과 별개로 배치에서 새 위젯 하나만 확인된 경우에만 기존 삭제 안전장치로 정리한다.
      if (onlyAddition) {
        const { id: blockId } = newWidgets[0];
        check('delete', { id: blockId }, (o) => o.deleted === blockId, 'delete(시험 블록)');
      }
      layoutRestored = !!sections(check, 'pc', (items) => isDeepStrictEqual(layout(items), original), 'device-info(블록 정리 재조회)');
    }
  }
  const removed = op('delete', { id }, () => true, 'delete(기준 위젯)');
  if (!layoutRestored || !removed) finish();
}

if (galleryStart) {
  const op = galleryOp;
  const db = galleryStart.name;
  const target = { id: gallery, expectedDb: db };
  const originalIds = galleryStart.entries.map(({ id }) => id);
  for (let i = 1; i <= repeat; i++) {
    console.log(`== 갤러리 ${i}/${repeat}`);
    const created = [];
    const add = (file) => {
      const before = [...created, ...originalIds];
      if (!op('gallery-add', { ...target, file }, (o) => o.items === before.length + 1)) return false;
      const state = op('gallery-info', { id: gallery }, (o) => validGallery(o) && o.name === db &&
        !before.includes(o.entries[0]?.id) && isDeepStrictEqual(o.entries.slice(1).map(({ id }) => id), before), 'gallery-info(추가 항목 확인)');
      if (!state) return false;
      created.unshift(state.entries[0].id);
      return true;
    };
    const added = add(img1) && add(img2);
    if (added) {
      const title = `PoC 제목 ${i}`;
      const body = `설명 ${i}`;
      op('gallery-set', { ...target, index: 1, expectedItemId: created[1], title, body });
      op('gallery-set', { ...target, expectedItemId: created[0], replace: [{ index: 0, file: img1 }] }, (o) => o.replaced === 1, 'gallery-set(이미지 교체)');
      if (op('gallery-move', { ...target, from: 0, to: 1, expectedIds: created }, (o) => o.moved, 'gallery-move(뒤로)')) {
        op('gallery-move', { ...target, from: 1, to: 0, expectedIds: created }, (o) => o.moved, 'gallery-move(앞으로)');
      }
      op('gallery-info', { id: gallery, details: true }, (o) => validGallery(o) && o.name === db &&
        isDeepStrictEqual(o.entries.map(({ id }) => id), [...created, ...originalIds]) &&
        o.entries[1].title === title && o.entries[1].body === body, 'gallery-info(시험 항목 제목·설명·순서 재조회)');
    }
    if (created.length) {
      const current = op('gallery-info', { id: gallery }, (o) => validGallery(o) && o.name === db &&
        created.every((itemId) => o.entries.some(({ id }) => id === itemId)), 'gallery-info(삭제 대상 확인)');
      if (current) {
        const remove = created.map((itemId) => current.entries.findIndex(({ id }) => id === itemId));
        op('gallery-set', { ...target, remove, deleteApproval: { db, ids: created } }, (o) => o.removed === created.length, 'gallery-set(시험 항목 삭제)');
      }
    }
    const restored = op('gallery-info', { id: gallery, details: true }, (o) => o.name === db &&
      isDeepStrictEqual(o.entries, galleryStart.entries), 'gallery-info(기존 항목 내용·순서 유지)');
    if (!added || !restored) break;
  }
}

if (boardStart) {
  const op = boardOp;
  const target = { url, expectedDb: boardStart.board };
  const compactText = (text) => typeof text === 'string' ? text.replace(/\s+/g, '') : undefined;
  for (let i = 1; i <= repeat; i++) {
    console.log(`== 게시판 ${i}/${repeat}`);
    const subject = `POC 반복 ${i}`;
    const body = `시험용 원래 본문 ${i}`;
    const extra = `시험용 추가 본문 ${i}`;
    const post = op('board-write', { ...target, subject, body, image: img1 },
      (o) => o.idx && !boardStart.posts.some(({ idx }) => String(idx) === String(o.idx)));
    if (!post) break;
    record('C3', 'board-write(이미지 수)', post.imgs === 1, '시험 글의 편집기에서 이미지 한 장을 확인하지 못했다');
    const article = { ...target, idx: post.idx };
    const articleMatches = (o) => o.board === boardStart.board && String(o.post?.idx) === String(post.idx) &&
      o.post.images?.length === 1 && !!o.post.images[0];
    const initial = op('board-info', article, (o) => articleMatches(o) &&
      compactText(o.post.body) === compactText(body), 'board-info(저장된 원래 본문·이미지)');
    const editedSubject = `${subject} (수정)`;
    if (initial) {
      op('board-edit', { ...article, subject: editedSubject, body: extra, image: img2, replaceImage: true },
        (o) => String(o.idx) === String(post.idx) && o.imgs === 1);
      op('board-info', article, (o) => articleMatches(o) &&
        compactText(o.post.body) === compactText(body + extra) && o.post.images[0] !== initial.post.images[0],
      'board-info(저장된 추가 본문·교체 이미지)');
      op('board-info', { url }, (o) => o.board === boardStart.board &&
        o.posts?.some(({ idx, title }) => String(idx) === String(post.idx) && title === editedSubject), 'board-info(수정된 글 재조회)');
    }
    if (!op('board-delete', { ...target, idx: post.idx, deleteApproval: { db: boardStart.board, ids: [String(post.idx)] } })) break;
  }
  op('board-info', { url }, (o) => o.board === boardStart.board && isDeepStrictEqual(o.posts, boardStart.posts), 'board-info(기존 글 목록 유지)');
}

finish();
