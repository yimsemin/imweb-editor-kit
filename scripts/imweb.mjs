// 사용: node scripts/imweb.mjs <op> '<json 인자>'
//   편집기(디자인 모드)
//     goto-page   '{"title":"<메뉴 이름>"}'
//     edit-text   '{"find":"현재 문구","text":"새 문구","which":"first|last"}'  (위젯 전체 문구를 교체한다. 같은 문구가 여럿이면 which. 반복(헤더·푸터) 섹션은 제외. text 를 빼면 편집 상태로 멈춘다)
//     add-widget  '{"type":"image|button|text|hr|gallery|board" 또는 "label":"패널의 위젯 이름","near":"같은 섹션 위젯의 문구 또는 ID"}'  (갤러리는 !POC- 이름이 자동으로 붙는다) (위젯이 없는 빈 섹션에 넣으려면 near 대신 "section":"s…")
//     edit-para   '{"id":"w…","from":"현재 문단 글(일부)","to":"새 글","through_end":true}'  (문단 하나만 바꿔 스타일 유지. through_end 는 그 문단부터 위젯 끝까지 교체. 줄바꿈은 \n)
//     edit-style  '{"id":"w…","find":"문단 글(일부)","align":"left|center|right|justify","size":32,"color":"#cc0000","bold":true}'  (글은 두고 문단 서식만 변경. find 를 빼면 모든 문단. 주어진 항목만 바꾼다)
//     edit-html   '{"id":"w…","html":"<table>…</table>"}'  (텍스트 위젯 내용을 HTML 로 통째로 교체. 표·이미지·인라인 스타일. 편집기에서 계속 고칠 수 있다)
//     edit-html   '{"id":"w…","replace":[{"from":"20261020/a.jpg","to":"20261021/b.jpg"}],"all":true}'  (html 대신 replace 로 기존 HTML 의 문자열만 치환. from 은 정확히 1번 나와야 하고 all 이면 1번 이상. 아니면 아무것도 안 바꾸고 실패)
//     find-widget '{"find":"문구 또는 이미지 주소 일부"}'  (그 문구·갤러리 캡션·이미지 alt/주소가 든 위젯의 ID·종류·섹션·PC/모바일 전용 구분, 읽기 전용)
//     site-switch '{"lang":"en|base","accept":true}'    (언어 사이트 편집기로 이동. base 는 기준 언어 사이트. "나가시겠습니까" 알림은 accept 일 때만 수락하고 아니면 머문다)
//     copy-paste  '{"id":"w…"}' 또는 '{"find":"문구"}'
//     delete      '{"id":"w…"}'                        (이 도구가 만든 위젯만)
//     set-image   '{"id":"w…","file":"경로.png"}'
//     set-button  '{"id":"w…","text":"문구","url":"https://…"}'
//     set-button-style '{"id":"w…","style":"normal|sub|custom","text_color":"#ffffff","bg_color":"#1144aa","border_color":"#1144aa","size":"small|medium|large","align":"left|center|right"}'  (주어진 항목만. 색은 custom 의 기본 상태이며 불투명도는 100%. 마우스 오버 색은 바꾸지 않는다)
//     device      '{"mode":"pc|mobile"}'              (편집 화면 전환, 보기만 바뀜)
//     device-info '{"widgets":true}'                  (섹션별 PC/모바일 표시 여부와 위젯 종류·ID·텍스트 앞부분(편집용 사본 때문에 같은 문구가 두 번 보일 수 있다), 읽기 전용)
//     mobile-hide '{"id":"s…","hide":true}'          (모바일 화면에서 PC 섹션 숨김/복원)
//     section-menu '{"id":"s…","action":"copy|paste|widget-paste|delete|up|down|empty|mobile-add"}'  (섹션 우클릭 메뉴. widget-paste 는 빈 섹션에 복사한 위젯 붙이기. 섹션 반복은 지원 안 함)
//     section-template '{"title":"!POC-테스트"}'         (본문이 빈 PC 시험 페이지에 키비주얼 첫 카드 삽입)
//     widget-clip '{"id":"w…","action":"copy|paste"}'  (같은 화면 안에서만 붙여넣어진다)
//     add-block   '{"tab":"슬라이드","card":"풀 배너 슬라이드","near":"w…"}'  (콘텐츠 블록 추가. PC 화면, 탭: 레이아웃|프로모션|슬라이드|메뉴|텍스트카드|히어로)
//     widget-field '{"id":"w…","fields":[{"label":"모바일 높이","value":"480"}]}'  (설정 패널의 입력칸 값 변경. 토글·버튼은 안 됨)
//     widget-field '{"id":"w…","read":true,"fields":[{"label":"모바일 높이"}]}'  (입력칸의 현재 값 읽기)
//     widget-probe '{"id":"w…"}'                     (위젯 메뉴·설정창 항목 읽기, 읽기 전용)
//     db-permission '{"id":"w…","field":"list|read|write|comment","to":"소유자","live":true}'  (게시판·입력폼 위젯 설정창의 권한 한 칸(입력폼은 write 만). to·live 가 없으면 현재값과 선택지만 읽는다. 라이브 DB 설정이라 사용자 승인 뒤에만 live:true)
//     db-rename   '{"id":"w…","name_new":"!POC-…"}'  (새 DB 위젯(캘린더·입력폼·지도·게시판)의 DB 이름을 !POC- 로)
//     page-settings '{"title":"메뉴명","set":{"name":"…","hover_name":"…","url":"…","page_title":"…","description":"…","og_image":"경로.png","og_image_remove":true,"hidden":true,"noindex":true,…}}'  (옵션 키: hidden top_hidden bottom_hidden repeat_hidden first_child no_pulldown noindex. set 없으면 읽기만. 항목 뜻은 docs/PAGE-SETTINGS.md)
//   갤러리(사이트 DB)
//     gallery-info '{"id":"w…","design":true}'  (이름·이미지 수·항목 제목과 번호(titles)를 읽는다. design:true 는 디자인 탭을 연 채 둔다. 화면을 보고 표시 방식을 바꿀 때)
//     gallery-add  '{"id":"w…","file":"경로.png"}'
//     gallery-link '{"id":"w…","to":"!POC-…"}'            (위젯이 읽는 갤러리 변경. 지금 !POC- 갤러리인 위젯만. 복제로 생긴 빈 '… copy' 갤러리를 원래 DB로 되돌릴 때만 "restore":true)
//     gallery-set  '{"id":"w…","replace":[{"index":0,"file":"경로.png"}],"title":"…","body":"…","name_new":"!POC-…"}'  (제목·설명은 "index" 번 항목에, 기본은 첫 항목. !AI- 갤러리는 "live":true 필요, 기존 갤러리에 !AI- 붙이기는 {"name_new":"!AI-…","adopt":true}로 사용자 승인 뒤에만)
//     gallery-set  '{"id":"w…","remove":[1],"deleteApproval":{"db":"!POC-갤러리","ids":["g…"]}}'  (삭제 승인 뒤 실행. gallery-info의 entries에서 remove와 같은 순서로 승인된 항목 ID를 넣는다)
//     gallery-move '{"id":"w…","from":2,"to":0}'  (항목 순서 변경, 0부터. 설정창에 함께 보이는 항목끼리. DB 규칙은 gallery-set 과 같다)
//   게시판 글(미리보기 화면, 기본 탭은 'tab' 인자로 지정)
//     board-write  '{"url":"https://<도메인>/<메뉴>?preview_mode=1","subject":"…","body":"…","image":"경로.png"}'
//     board-edit   '{"url":"…","idx":"175…","subject":"…","body":"본문 끝에 추가할 문구","image":"경로.png","replaceImage":true}'
//     board-delete '{"url":"…","idx":"175…","deleteApproval":{"db":"!POC-게시판","ids":["175…"]}}'  (삭제 승인 뒤 실행)
//     board-info   '{"url":"…"}'  (게시판 이름, 변경 가능 여부, 글 목록. idx를 주면 저장된 글 본문과 이미지 주소를 읽는다)
// 브라우저 세션은 `npx playwright-cli open <편집기 URL>`로 먼저 열어 둔다.
// DB 이름 접두어: '!POC-' 는 테스트용, '!AI-' 는 사용자가 수정을 허용한 라이브 DB(건별 승인과 "live":true 필요). 삭제는 두 경우 모두 대상·범위 승인 뒤에만 한다.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const [name, json = '{}'] = process.argv.slice(2);
if (!name) { console.error('usage: imweb.mjs <op> [json]'); process.exit(2); }
const op = { name, ...JSON.parse(json) };
if (op.file) op.file = resolve(op.file);
if (op.image) op.image = resolve(op.image);
if (op.set && op.set.og_image) op.set.og_image = resolve(op.set.og_image);
if (op.replace && op.name === 'gallery-set') op.replace = op.replace.map((r) => ({ ...r, file: resolve(r.file) }));
const bin = fileURLToPath(new URL('../node_modules/@playwright/cli/playwright-cli.js', import.meta.url));
const cli = (...a) => spawnSync(process.execPath, [bin, ...a], { encoding: 'utf8', timeout: 180000 });

const run = (o, file = 'scripts/imweb-ops.js') => {
  const set = cli('eval', `() => { window.__op = ${JSON.stringify(o)}; return 1; }`);
  if (set.status !== 0) { console.error(set.stdout + set.stderr); process.exit(1); }
  return cli('run-code', `--filename=${file}`).stdout || '';
};
const result = (out) => { const m = out.match(/(?:^|\n)### Result\r?\n([\s\S]*?)(?=\r?\n###|$)/); return m ? m[1].trim() : out.trim(); };
const jsonResult = (out) => {
  try { return JSON.parse(result(out)); } catch { return null; }
};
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
    const deletion = op.name === 'board-delete' ? jsonResult(out) : null;
    if (deletion?.code === 'DELETE_BLOCKED') {
      out = `### Error\nError: ${deletion.message}`;
    } else if (op.name === 'board-delete') {
      // 삭제하면 페이지가 이동하며 run-code 가 "Execution context was destroyed" 로 끝나거나 confirm 대화상자가
      // CLI 모달로 남을 수 있다. 어느 쪽이든 출력은 믿지 않고, 목록을 다시 읽어 글이 사라졌는지로 판정한다.
      if (/"confirm" dialog/.test(out)) cli('dialog-accept');
      cli('goto', op.url);
      const check = jsonResult(run({ name: 'board-info', url: op.url }, 'scripts/imweb-board.js'));
      if (!check?.ok || check.board !== op.deleteApproval?.db || !Array.isArray(check.posts)) {
        out = '### Error\nError: 게시판 목록을 다시 읽지 못해 삭제를 확인할 수 없다';
      } else if (check.posts.some(({ idx }) => String(idx) === String(op.idx))) {
        out = '### Error\nError: 글이 아직 남아 있다';
      } else {
        out = `### Result\n${JSON.stringify({ ok: true, deleted: String(op.idx) })}\n###`;
      }
    }
  } finally {
    cli('tab-close', String(n - 1));
    cli('tab-select', '0'); // 편집기 탭은 항상 0번
  }
} else if (op.name === 'site-switch') {
  // 언어 사이트 편집기(<언어>.<도메인>/admin/design)로 이동한다. 사이트 선택 메뉴 대신 주소로 이동한다. 언어 도메인은 로그인 세션이 따로라 처음에는 로그인 화면이 뜰 수 있다(사용자가 직접 로그인).
  // "사이트를 나가시겠습니까" 알림이 뜨면 accept:true 일 때만 나가고, 아니면 머문다(고친 것이 있는지 먼저 확인할 것).
  if (!op.lang) { console.error('site-switch 에는 lang(예: "en") 또는 "base"(기준 언어 사이트)가 필요하다'); process.exit(2); }
  const host = JSON.parse(cli('--raw', 'eval', '() => location.host').stdout.trim() || '""');
  const base = host.replace(/^[a-z]{2}\./, '');
  const target = op.lang === 'base' ? base : `${op.lang}.${base}`;
  if (!host) { console.error('편집기 주소를 읽지 못함'); process.exit(1); }
  if (target === host) { console.log(JSON.stringify({ ok: true, host, moved: false })); process.exit(0); }
  const nav = cli('goto', `https://${target}/admin/design`);
  let note = '';
  if (/beforeunload|dialog/i.test(nav.stdout + nav.stderr)) {
    note = op.accept === true ? (cli('dialog-accept'), 'accepted') : (cli('dialog-dismiss'), 'dismissed');
  }
  const now = JSON.parse(cli('--raw', 'eval', '() => location.host').stdout.trim() || '""');
  console.log(JSON.stringify({ ok: now === target, host: now, moved: now === target, dialog: note || undefined }));
  process.exit(now === target ? 0 : 1);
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
