// 사용: node scripts/db-usage.mjs '["HOME","About us#1"]'   (읽기 전용)
// 디자인 모드의 각 페이지(메뉴 이름, 같은 이름이 여럿이면 "이름#순번")에서 DB 위젯을 찾아 어느 DB를 읽는지 JSON 줄로 출력한다.
//   gallery: 갤러리 이름·이미지 수(gallery-info), board·form: 연동 게시판·입력폼 이름과 글 작성 권한(widget-probe가 설정창을 읽는다)
// PC 섹션 위젯은 PC 화면에서, 모바일 전용 섹션 위젯은 모바일 화면에서만 읽을 수 있어 화면을 한 번씩 전환한다(보기만 바뀐다).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const pages = JSON.parse(process.argv[2] || '[]');
if (!pages.length) { console.error('usage: db-usage.mjs \'["<메뉴 이름>", …]\''); process.exit(2); }
const bin = fileURLToPath(new URL('../node_modules/@playwright/cli/playwright-cli.js', import.meta.url));
const imweb = fileURLToPath(new URL('./imweb.mjs', import.meta.url));
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const op = (name, arg) => {
  const m = spawnSync(process.execPath, [imweb, name, JSON.stringify(arg)], { encoding: 'utf8', timeout: 180000 }).stdout.match(/\{.*\}/s);
  try { return JSON.parse(m[0]); } catch { return { ok: false }; }
};
// 위젯 안의 id 로 종류를 가린다: 갤러리(gal_item), 게시판(like_count·dLabel·scroll_w), 입력폼(addForm)
const probe = `() => [...document.querySelectorAll('[doz_type=widget]')].map((w) => {
  const ids = [...w.querySelectorAll('[id]')].map((e) => e.id).join(',');
  const kind = /gal_item/.test(ids) ? 'gallery' : /like_count|dLabel|(^|,)scroll_w/.test(ids) ? 'board' : /addForm/.test(ids) ? 'form' : '';
  const sec = w.closest('[doz_type=section]');
  return kind && { id: w.id, kind, mobileOnly: !!sec && sec.getAttribute('doz_mobile_section') === 'Y' };
}).filter(Boolean)`;

for (const mode of ['pc', 'mobile']) {
  op('device', { mode });
  for (const p of pages) {
    const [title, index = '0'] = p.split('#');
    if (!op('goto-page', { title, index: Number(index) }).ok) { console.log(JSON.stringify({ page: p, mode, error: 'goto-page 실패' })); continue; }
    wait(3500); // 게시판 위젯은 늦게 그려진다
    const out = spawnSync(process.execPath, [bin, '--raw', 'eval', probe], { encoding: 'utf8' }).stdout.trim();
    for (const w of JSON.parse(out || '[]').filter((x) => x.mobileOnly === (mode === 'mobile'))) {
      if (w.kind === 'gallery') {
        const info = op('gallery-info', { id: w.id });
        console.log(JSON.stringify({ page: p, mode, kind: w.kind, id: w.id, db: info.name, items: info.items, access: info.kind }));
      } else {
        const f = (op('widget-probe', { id: w.id }).fields || []).map((x) => x.split('(select)').join(''));
        const pick = (k) => (f.find((x) => x.startsWith(k + '=')) || '').slice(k.length + 1) || undefined;
        console.log(JSON.stringify({ page: p, mode, kind: w.kind, id: w.id, db: pick(w.kind === 'board' ? '_post_list' : '_form_name'), write: pick('_write_permission') }));
      }
    }
  }
}
op('device', { mode: 'pc' });
