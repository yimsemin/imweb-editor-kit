// 사용: node scripts/imweb.mjs <op> '<json 인자>'
//   편집기(디자인 모드)
//     goto-page   '{"title":"<메뉴 이름>"}'
//     edit-text   '{"find":"현재 문구","text":"새 문구","which":"first|last"}'  (위젯 전체 문구를 교체한다. 같은 문구가 여럿이면 which. 반복(헤더·푸터) 섹션은 제외. text 를 빼면 편집 상태로 멈춘다)
//     add-widget  '{"type":"image|button|text|hr|gallery|board" 또는 "label":"패널의 위젯 이름","near":"같은 섹션 위젯의 문구 또는 ID"}'  (갤러리는 POC- 이름이 자동으로 붙는다) (위젯이 없는 빈 섹션에 넣으려면 near 대신 "section":"s…")
//     edit-para   '{"id":"w…","from":"현재 문단 글(일부)","to":"새 글","through_end":true}'  (문단 하나만 바꿔 스타일 유지. through_end 는 그 문단부터 위젯 끝까지 교체. 줄바꿈은 \n)
//     edit-html   '{"id":"w…","html":"<table>…</table>"}'  (텍스트 위젯 내용을 HTML 로 통째로 교체. 표·이미지·인라인 스타일. 편집기에서 계속 고칠 수 있다)
//     copy-paste  '{"id":"w…"}' 또는 '{"find":"문구"}'
//     delete      '{"id":"w…"}'                        (이 도구가 만든 위젯만)
//     set-image   '{"id":"w…","file":"경로.png"}'
//     set-button  '{"id":"w…","text":"문구","url":"https://…"}'
//     device      '{"mode":"pc|mobile"}'              (편집 화면 전환, 보기만 바뀜)
//     device-info '{"widgets":true}'                  (섹션별 PC/모바일 표시 여부와 위젯 종류·ID·텍스트 앞부분(편집용 사본 때문에 같은 문구가 두 번 보일 수 있다), 읽기 전용)
//     mobile-hide '{"id":"s…","hide":true}'          (모바일 화면에서 PC 섹션 숨김/복원)
//     section-menu '{"id":"s…","action":"copy|paste|widget-paste|delete|up|down|empty|mobile-add"}'  (섹션 우클릭 메뉴. widget-paste 는 빈 섹션에 복사한 위젯 붙이기. 섹션 반복은 지원 안 함)
//     widget-clip '{"id":"w…","action":"copy|paste"}'  (같은 화면 안에서만 붙여넣어진다)
//     add-block   '{"tab":"슬라이드","card":"풀 배너 슬라이드","near":"w…"}'  (콘텐츠 블록 추가. PC 화면, 탭: 레이아웃|프로모션|슬라이드|메뉴|텍스트카드|히어로)
//     widget-field '{"id":"w…","fields":[{"label":"모바일 높이","value":"480"}]}'  (설정 패널의 입력칸 값 변경. 토글·버튼은 안 됨)
//     widget-probe '{"id":"w…"}'                     (위젯 메뉴·설정창 항목 읽기, 읽기 전용)
//     db-rename   '{"id":"w…","name_new":"POC-…"}'  (새 DB 위젯(캘린더·입력폼·지도·게시판)의 DB 이름을 POC- 로)
//     page-settings '{"title":"메뉴명","set":{"name":"…","hover_name":"…","url":"…","page_title":"…","description":"…","og_image":"경로.png","og_image_remove":true,"hidden":true,"noindex":true,…}}'  (옵션 키: hidden top_hidden bottom_hidden repeat_hidden first_child no_pulldown noindex. set 없으면 읽기만. 항목 뜻은 docs/PAGE-SETTINGS.md)
//   갤러리(사이트 DB)
//     gallery-info '{"id":"w…","design":true}'  (design:true 는 디자인 탭을 연 채 둔다. 화면을 보고 표시 방식을 바꿀 때)
//     gallery-add  '{"id":"w…","file":"경로.png"}'
//     gallery-link '{"id":"w…","to":"POC-…"}'            (위젯이 읽는 갤러리 변경. 지금 POC- 갤러리인 위젯만. 복제로 생긴 빈 '… copy' 갤러리를 원래 DB로 되돌릴 때만 "restore":true)
//     gallery-set  '{"id":"w…","replace":[{"index":0,"file":"경로.png"}],"remove":[1],"title":"…","body":"…","name_new":"POC-…"}'  (제목·설명은 첫 항목만. AI- 갤러리는 "live":true 필요, 기존 갤러리에 AI- 붙이기는 {"name_new":"AI-…","adopt":true}로 사용자 승인 뒤에만)
//   게시판 글(미리보기 화면, 기본 탭은 'tab' 인자로 지정)
//     board-write  '{"url":"https://<도메인>/<메뉴>?preview_mode=1","subject":"…","body":"…","image":"경로.png"}'
//     board-edit   '{"url":"…","idx":"175…","subject":"…","image":"경로.png","replaceImage":true}'
//     board-delete '{"url":"…","idx":"175…"}'
//     board-info   '{"url":"…"}'
// 브라우저 세션은 `npx playwright-cli open <편집기 URL>`로 먼저 열어 둔다.
// DB 이름 접두어: 'POC-' 는 테스트용(자유롭게 변경), 'AI-' 는 사용자가 에이전트의 수정을 허용한 라이브 DB(변경마다 사용자의 명시적 승인과 "live":true 필요, 되돌릴 수 없음). 그 밖의 DB 는 읽기만 한다.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const [name, json = '{}'] = process.argv.slice(2);
if (!name) { console.error('usage: imweb.mjs <op> [json]'); process.exit(2); }
const op = { name, ...JSON.parse(json) };
if (op.file) op.file = resolve(op.file);
if (op.image) op.image = resolve(op.image);
if (op.set && op.set.og_image) op.set.og_image = resolve(op.set.og_image);
if (op.replace) op.replace = op.replace.map((r) => ({ ...r, file: resolve(r.file) }));
const bin = fileURLToPath(new URL('../node_modules/@playwright/cli/playwright-cli.js', import.meta.url));
const cli = (...a) => spawnSync(process.execPath, [bin, ...a], { encoding: 'utf8', timeout: 180000 });

const run = (o, file = 'scripts/imweb-ops.js') => {
  const set = cli('eval', `() => { window.__op = ${JSON.stringify(o)}; return 1; }`);
  if (set.status !== 0) { console.error(set.stdout + set.stderr); process.exit(1); }
  return cli('run-code', `--filename=${file}`).stdout || '';
};
const result = (out) => { const m = out.match(/### Result\s*([\s\S]*?)\n###/); return m ? m[1].trim() : out.trim(); };
const failed = (out) => /### Error|Error:/.test(out);
const tabs = () => (cli('tab-list').stdout.match(/^- \d+:/gm) || []).length;

let out;
if (op.name === 'set-image' || op.name === 'gallery-add') {
  // 파일 선택창이 열리면 CLI 가 모달 상태로 두므로 upload 로 파일을 넘긴 뒤 결과를 확인한다.
  const opened = run({ ...op, phase: 'open' });
  if (!/File chooser/.test(opened)) { console.log(result(opened)); process.exit(1); }
  const before = Number((result(opened).match(/"before":\s*(\d+)/) || [])[1] || 0);
  const up = cli('upload', op.file);
  if (up.status !== 0) { console.error(up.stdout + up.stderr); process.exit(1); }
  out = run({ ...op, phase: 'verify', before });
} else if (op.name.startsWith('board-')) {
  // 게시판 글은 사이트 미리보기 탭에서 한다. 새 탭을 열고 끝나면 닫아 편집기 탭으로 돌아온다.
  if (!op.url) { console.error('board-* 에는 url(미리보기 주소)이 필요하다'); process.exit(2); }
  if (['board-edit', 'board-delete'].includes(op.name) && !op.idx) { console.error(op.name + ' 에는 idx(글 번호)가 필요하다'); process.exit(2); }
  cli('tab-new', op.url);
  const n = tabs();
  try {
    out = run(op, 'scripts/imweb-board.js');
    if (op.name === 'board-delete') {
      // 삭제하면 페이지가 이동하며 run-code 가 "Execution context was destroyed" 로 끝나거나 confirm 대화상자가
      // CLI 모달로 남을 수 있다. 어느 쪽이든 출력은 믿지 않고, 목록을 다시 읽어 글이 사라졌는지로 판정한다.
      if (/"confirm" dialog/.test(out)) cli('dialog-accept');
      cli('goto', op.url);
      const check = result(run({ name: 'board-info', url: op.url }, 'scripts/imweb-board.js'));
      out = check.includes(`"idx":"${op.idx}"`)
        ? '### Error\nError: 글이 아직 남아 있다'
        : `### Result\n{"ok":true,"deleted":"${op.idx}"}\n###`;
    }
  } finally {
    cli('tab-close', String(n - 1));
    cli('tab-select', '0'); // 편집기 탭은 항상 0번
  }
} else if (op.name === 'page-settings') {
  // 메뉴 설정은 트리 항목을 눌러 여므로 편집기가 그 페이지로 이동한다. 끝나면 원래 보던 페이지로 돌아간다.
  const cur = JSON.parse(result(run({ name: 'current-page' })) || '{}').title;
  out = run(op);
  if (cur && cur !== op.title) {
    const back = run({ name: 'goto-page', title: cur });
    if (failed(back)) console.error('원래 페이지로 돌아오지 못함: ' + cur);
  }
} else {
  out = run(op);
}
console.log(result(out));
process.exit(failed(out) ? 1 : 0);
