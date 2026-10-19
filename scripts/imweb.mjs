// 사용: node scripts/imweb.mjs <op> '<json 인자>'
//   edit-text  '{"find":"현재 문구","text":"새 문구"}'
//   copy-paste '{"find":"위젯 안의 문구"}'
//   delete     '{"find":"위젯 안의 문구","which":"last"}'   (copy-paste로 만든 위젯만)
//   goto-page  '{"title":"<메뉴 이름>"}'
//   add-widget '{"type":"image|button|text|hr","near":"같은 섹션 위젯의 문구 또는 ID"}'
//   set-image  '{"id":"w…","file":"상대 또는 절대 경로.png"}'
//   set-button '{"id":"w…","text":"문구","url":"https://…"}'
// 브라우저 세션은 `npx playwright-cli open <편집기 URL>`로 먼저 열어 둔다.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const [name, json = '{}'] = process.argv.slice(2);
if (!name) { console.error('usage: imweb.mjs <op> [json]'); process.exit(2); }
const op = { name, ...JSON.parse(json) };
if (op.file) op.file = resolve(op.file); // set-image: 상대 경로를 절대 경로로
const bin = fileURLToPath(new URL('../node_modules/@playwright/cli/playwright-cli.js', import.meta.url));
const cli = (...a) => spawnSync(process.execPath, [bin, ...a], { encoding: 'utf8' });

const run = (o) => {
  const set = cli('eval', `() => { window.__op = ${JSON.stringify(o)}; return 1; }`);
  if (set.status !== 0) { console.error(set.stdout + set.stderr); process.exit(1); }
  return cli('run-code', '--filename=scripts/imweb-ops.js').stdout || '';
};
const result = (out) => { const m = out.match(/### Result\s*([\s\S]*?)\n###/); return m ? m[1].trim() : out.trim(); };

let out;
if (op.name === 'set-image') {
  // 파일 선택창이 열리면 CLI 가 모달 상태로 두므로 upload 로 파일을 넘긴 뒤 결과를 확인한다.
  const opened = run({ ...op, phase: 'open' });
  if (!/File chooser/.test(opened)) { console.log(result(opened)); process.exit(1); }
  const up = cli('upload', op.file);
  if (up.status !== 0) { console.error(up.stdout + up.stderr); process.exit(1); }
  out = run({ ...op, phase: 'verify' });
} else {
  out = run(op);
}
console.log(result(out));
process.exit(/### Error|Error:/.test(out) ? 1 : 0);
