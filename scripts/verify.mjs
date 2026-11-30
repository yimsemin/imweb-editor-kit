// 반복 검증: 편집 동작을 테스트 페이지에서 차례로 실행해 아임웹 화면 변경으로 깨진 동작을 찾는다(실제 사이트 필요).
// 사용: node scripts/verify.mjs --page="!POC-<용도>" [--repeat=3] [--only=text,widgets,layout,page] [--other="<다른 페이지>"]
//        [--gallery=<!POC- 갤러리 위젯 ID>] [--board-url="<!POC- 게시판 미리보기 주소>"]
//        [--approve-db-cleanup]  사용자에게 이번 실행에서 추가하는 이미지·글의 삭제를 승인받은 경우에만 붙인다.
// 브라우저 세션이 편집기에 열려 있어야 한다(npm run open). 테스트 페이지 이름은 '!POC-' 로 시작해야 한다.
// 만든 위젯·섹션은 지우고, 바꾼 페이지 제목은 되돌린다. 편집기의 게시 전 변경은 남는다(정리는 AGENTS.md "임시 변경 복원").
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
const usage = (why) => { console.error(`${why}\n사용: node scripts/verify.mjs --page="!POC-<용도>" [--repeat=N] [--only=text,widgets,layout,page] [--other=<페이지>] [--gallery=<위젯 ID>] [--board-url=<주소>] [--approve-db-cleanup]`); process.exit(2); };

const unknown = argv.filter((a) => !/^--(page|repeat|only|other|gallery|board-url)=/.test(a) && a !== '--approve-db-cleanup');
if (unknown.length) usage(`알 수 없는 인자: ${unknown.join(' ')}`);
const pageName = arg('page');
if (!pageName?.startsWith('!POC-')) usage('--page 에는 !POC- 로 시작하는 테스트 페이지 이름이 필요하다');
const gallery = arg('gallery');
const url = arg('board-url');
if ((gallery || url) && !argv.includes('--approve-db-cleanup')) usage('DB 검증은 이번에 만들 이미지·글의 삭제를 사용자가 승인한 뒤 --approve-db-cleanup으로 실행한다');
const repeat = Number(arg('repeat') || 1);
if (!Number.isInteger(repeat) || repeat < 1) usage('--repeat 은 1 이상의 정수다');
const GROUPS = ['text', 'widgets', 'layout', 'page'];
const only = arg('only')?.split(',') || GROUPS;
if (only.some((g) => !GROUPS.includes(g))) usage(`--only 는 ${GROUPS.join(',')} 중에서 고른다`);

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
const dir = join(root, '.playwright-cli/verify');
mkdirSync(dir, { recursive: true });
const [img1, img2] = [['a.png', [40, 90, 200]], ['b.png', [220, 120, 30]]].map(([name, rgb]) => { const f = join(dir, name); writeFileSync(f, png(rgb)); return f; });

const tally = new Map();
const record = (name, ok, detail) => {
  const t = tally.get(name) || { pass: 0, fail: 0 };
  t[ok ? 'pass' : 'fail']++;
  tally.set(name, t);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `: ${String(detail).replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 200)}`}`);
};
// 동작 하나를 실행한다. 성공은 종료 코드 0, "ok":true, 그리고 expect(결과)가 참인 것이다.
const op = (name, params = {}, expect = () => true, label = name) => {
  const r = spawnSync(process.execPath, [join(root, 'scripts/imweb.mjs'), name, JSON.stringify(params)], { cwd: root, encoding: 'utf8', timeout: 600000 });
  let out = null;
  try { out = JSON.parse(r.stdout.trim()); } catch { /* 오류 출력은 JSON 이 아니다 */ }
  const ok = r.status === 0 && out?.ok === true && !!expect(out);
  record(label, ok, r.stdout + r.stderr);
  return ok ? out : null;
};
const sections = () => op('device-info', { widgets: true })?.sections.filter((s) => !s.repeat) || [];

if (!op('goto-page', { title: pageName }) || !op('current-page', {}, (o) => o.title === pageName)) {
  console.error('테스트 페이지로 이동하지 못해 멈춘다. 편집기가 열려 있고 페이지가 있는지 확인한다.');
  process.exit(1);
}
op('device', { mode: 'pc' });

const validGallery = (o) => /^!POC-/.test(o.name) && Array.isArray(o.entries) && o.entries.length === o.items &&
  o.entries.every(({ id }) => id) && new Set(o.entries.map(({ id }) => id)).size === o.items;
const galleryStart = gallery && op('gallery-info', { id: gallery, details: true }, validGallery, 'gallery-info(시험 DB 확인)');
const boardStart = url && op('board-info', { url }, (o) => /^!POC-/.test(o.board), 'board-info(시험 DB 확인)');
if ((gallery && !galleryStart) || (url && !boardStart)) process.exit(1);

for (let i = 1; i <= repeat; i++) {
  console.log(`== 반복 ${i}/${repeat}`);
  if (arg('other')) { op('goto-page', { title: arg('other') }); if (!op('goto-page', { title: pageName }, () => true, 'goto-page(복귀)')) break; }
  // 기준 텍스트 위젯. 빈 페이지면 첫 위젯으로, 아니면 반복 섹션이 아닌 첫 섹션 옆에 추가한다.
  const first = sections().find((s) => s.kind === 'pc');
  const anchor = first?.widgets[0]?.id;
  const base = op('add-widget', anchor ? { type: 'text', near: anchor } : first ? { type: 'text', section: first.id } : { type: 'text' }, () => true, 'add-widget(text)');
  if (!base) break;
  const id = base.created;
  const two = `<p>PoC 검증 ${i}</p><p>둘째 문단</p>`;
  op('edit-html', { id, html: two }, (o) => o.text.includes('PoC 검증'));

  if (only.includes('text')) {
    op('edit-text', { find: `PoC 검증 ${i}`, text: `PoC 전체 교체 ${i}` });
    op('edit-html', { id, html: two }, (o) => o.text.includes('둘째'), 'edit-html(복구)');
    op('edit-para', { id, from: '둘째 문단', to: 'PoC 바뀐 문단' }, (o) => o.paras.includes('PoC 바뀐 문단') && o.paras.some((p) => p.includes('PoC 검증')));
    op('edit-html', { id, replace: [{ from: '바뀐 문단', to: '치환 문단' }] }, (o) => o.text.includes('치환 문단'), 'edit-html(replace)');
    op('find-widget', { find: '치환 문단' }, (o) => o.hits.some((h) => h.id === id));
    op('edit-style', { id, find: 'PoC 검증', align: 'center', size: 32, color: '#cc0000', bold: true });
    op('widget-probe', { id });
    const copy = op('copy-paste', { id });
    if (copy) op('delete', { id: copy.created }, () => true, 'delete(복사본)');
  }

  if (only.includes('widgets')) {
    const image = op('add-widget', { type: 'image', near: id }, () => true, 'add-widget(image)');
    if (image) op('set-image', { id: image.created, file: img1 });
    const button = op('add-widget', { type: 'button', near: id }, () => true, 'add-widget(button)');
    if (button) {
      op('set-button', { id: button.created, text: `PoC 버튼 ${i}`, url: `https://example.com/poc${i}` });
      op('set-button-style', { id: button.created, text_color: '#ffffff', bg_color: '#1144aa', border_color: '#cc0000', size: 'large', align: 'left' }, () => true, 'set-button-style(커스텀)');
      op('set-button-style', { id: button.created, style: 'normal', size: 'small', align: 'center' }, () => true, 'set-button-style(일반)');
    }
    if (op('widget-clip', { id, action: 'copy' }, () => true, 'widget-clip(copy)')) {
      const pasted = op('widget-clip', { id, action: 'paste' }, (o) => o.added.length === 1, 'widget-clip(paste)');
      if (pasted) op('delete', { id: pasted.added[0] }, () => true, 'delete(붙여넣은 위젯)');
    }
    for (const w of [button, image]) if (w) op('delete', { id: w.created });
  }

  if (only.includes('layout')) {
    const mine = sections().find((s) => s.widgets.some((w) => w.id === id));
    if (mine) {
      const added = op('section-menu', { id: mine.id, action: 'empty' }, (o) => o.added.length === 1, 'section-menu(empty)');
      if (added) op('section-menu', { id: added.added[0], action: 'delete' }, (o) => o.removed.includes(added.added[0]), 'section-menu(delete)');
      if (op('device', { mode: 'mobile' }, () => true, 'device(mobile)')) {
        op('mobile-hide', { id: mine.id, hide: true }, () => true, 'mobile-hide(숨김)');
        op('mobile-hide', { id: mine.id, hide: false }, () => true, 'mobile-hide(복원)');
      }
      op('device', { mode: 'pc' }, () => true, 'device(pc)');
    }
  }

  if (only.includes('page')) {
    const now = op('page-settings', { title: pageName }, () => true, 'page-settings(읽기)');
    if (now) {
      op('page-settings', { title: pageName, set: { page_title: `PoC 제목 ${i}` } }, (o) => o.after.page_title === `PoC 제목 ${i}`, 'page-settings(쓰기)');
      op('page-settings', { title: pageName, set: { page_title: now.before.page_title || '' } }, (o) => o.after.page_title === (now.before.page_title || ''), 'page-settings(되돌림)');
    }
  }

  op('delete', { id }, () => true, 'delete(기준 위젯)');
}

if (galleryStart) {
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
      op('gallery-set', { ...target, index: 1, expectedItemId: created[1], title: `PoC 제목 ${i}`, body: `설명 ${i}` });
      op('gallery-set', { ...target, expectedItemId: created[0], replace: [{ index: 0, file: img1 }] }, (o) => o.replaced === 1, 'gallery-set(이미지 교체)');
      if (op('gallery-move', { ...target, from: 0, to: 1, expectedIds: created }, (o) => o.moved, 'gallery-move(뒤로)')) {
        op('gallery-move', { ...target, from: 1, to: 0, expectedIds: created }, (o) => o.moved, 'gallery-move(앞으로)');
      }
    }
    if (created.length) {
      const current = op('gallery-info', { id: gallery }, (o) => validGallery(o) && o.name === db, 'gallery-info(삭제 대상 확인)');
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
  const target = { url, expectedDb: boardStart.board };
  for (let i = 1; i <= repeat; i++) {
    console.log(`== 게시판 ${i}/${repeat}`);
    const post = op('board-write', { ...target, subject: `POC 반복 ${i}`, body: `본문 ${i}`, image: img1 },
      (o) => o.idx && !boardStart.posts.some(({ idx }) => String(idx) === String(o.idx)));
    if (!post) break;
    op('board-edit', { ...target, idx: post.idx, subject: `POC 반복 ${i} (수정)`, image: img2, replaceImage: true });
    if (!op('board-delete', { ...target, idx: post.idx, deleteApproval: { db: boardStart.board, ids: [String(post.idx)] } })) break;
  }
  op('board-info', { url }, (o) => o.board === boardStart.board && isDeepStrictEqual(o.posts, boardStart.posts), 'board-info(기존 글 목록 유지)');
}

const failed = [...tally].filter(([, t]) => t.fail);
const total = [...tally.values()].reduce((a, t) => ({ pass: a.pass + t.pass, fail: a.fail + t.fail }), { pass: 0, fail: 0 });
console.log(`합계: PASS ${total.pass} / FAIL ${total.fail}${failed.length ? ` — 실패한 동작: ${failed.map(([n, t]) => `${n}(${t.fail})`).join(', ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
