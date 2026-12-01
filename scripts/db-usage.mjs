// 사용: node scripts/db-usage.mjs '["HOME","About us#1"]'   (읽기 전용)
// 디자인 모드의 각 페이지(메뉴 이름, 같은 이름이 여럿이면 "이름#순번")에서 DB 위젯을 찾아 어느 DB를 읽는지 JSON 줄로 출력한다.
//   gallery: 갤러리 이름·이미지 수(gallery-info), board·form: 연동 게시판·입력폼 이름과 글 작성 권한(widget-probe가 설정창을 읽는다)
// PC 섹션 위젯은 PC 화면에서, 모바일 전용 섹션 위젯은 모바일 화면에서만 읽을 수 있어 화면을 한 번씩 전환한다(보기만 바뀐다).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let pages;
try { pages = JSON.parse(process.argv[2] || '[]'); } catch { /* 사용법을 안내한다 */ }
if (!Array.isArray(pages) || !pages.length || pages.some((p) => typeof p !== 'string' || !p.trim())) {
  console.error('사용: node scripts/db-usage.mjs \'["<메뉴 이름>", …]\'');
  process.exit(2);
}
const bin = fileURLToPath(new URL('../node_modules/@playwright/cli/playwright-cli.js', import.meta.url));
const imweb = fileURLToPath(new URL('./imweb.mjs', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const readJson = (script, args) => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 180000 });
  if (result.status !== 0) return null;
  try { return JSON.parse(result.stdout); } catch { return null; }
};
const op = (name, arg) => readJson(imweb, [name, JSON.stringify(arg)]);
// 위젯 안의 id 로 종류를 가린다: 갤러리(gal_item), 게시판(like_count·dLabel·scroll_w), 입력폼(addForm)
const probe = `() => [...document.querySelectorAll('[doz_type=widget]')].map((w) => {
  const ids = [...w.querySelectorAll('[id]')].map((e) => e.id).join(',');
  const kind = /gal_item/.test(ids) ? 'gallery' : /like_count|dLabel|(^|,)scroll_w/.test(ids) ? 'board' : /addForm/.test(ids) ? 'form' : '';
  const sec = w.closest('[doz_type=section]');
  return kind && { id: w.id, kind, mobileOnly: !!sec && sec.getAttribute('doz_mobile_section') === 'Y' };
}).filter(Boolean)`;

const print = (row) => console.log(JSON.stringify(row));
let errors = 0;
let scanned = 0;
const reportError = (target, code, error) => {
  errors++;
  print({ ...target, code, error });
};
const switchTo = (mode) => {
  const result = op('device', { mode });
  return result?.ok === true && result.device === mode;
};
const readWidget = ({ kind, id }) => {
  if (kind === 'gallery') {
    const info = op('gallery-info', { id });
    if (info?.ok === true && typeof info.name === 'string' && info.name.trim()) {
      return { db: info.name, items: info.items, access: info.kind };
    }
    return null;
  }
  const info = op('widget-probe', { id });
  if (info?.ok !== true || !Array.isArray(info.fields) || info.fields.some((field) => typeof field !== 'string')) return null;
  const pick = (key) => {
    const field = info.fields.find((entry) => entry.startsWith(`${key}(select)=`) || entry.startsWith(`${key}=`));
    return field?.slice(field.indexOf('=') + 1);
  };
  const db = pick(kind === 'board' ? '_post_list' : '_form_name');
  if (db === undefined) return null;
  return { db: db.trim() || null, write: pick('_write_permission') || undefined };
};

try {
  for (const mode of ['pc', 'mobile']) {
    if (!switchTo(mode)) {
      reportError({ mode }, 'device_failed', '화면 전환 실패');
      continue;
    }
    for (const page of pages) {
      const match = page.match(/^(.*)#(\d+)$/);
      const target = { page, mode };
      if (op('goto-page', { title: match?.[1] ?? page, index: Number(match?.[2] ?? 0) })?.ok !== true) {
        reportError(target, 'page_failed', 'goto-page 실패');
        continue;
      }
      wait(3500); // 게시판 위젯은 늦게 그려진다
      const widgets = readJson(bin, ['--raw', 'eval', probe]);
      if (!Array.isArray(widgets)) {
        reportError(target, 'scan_failed', '페이지의 DB 위젯 목록을 읽지 못함');
        continue;
      }
      scanned++;
      for (const { id, kind, mobileOnly } of widgets) {
        if (mobileOnly !== (mode === 'mobile')) continue;
        const widget = { ...target, kind, id };
        const info = readWidget(widget);
        if (info) print({ ...widget, ...info });
        else reportError(widget, 'widget_failed', '위젯의 DB 연동 정보를 읽지 못함');
      }
    }
  }
} finally {
  if (!switchTo('pc')) reportError({ mode: 'pc' }, 'restore_failed', 'PC 화면 복귀 실패');
}
print({ status: errors ? (scanned ? 'partial' : 'failed') : 'complete', scanned, errors });
process.exitCode = errors ? 1 : 0;
