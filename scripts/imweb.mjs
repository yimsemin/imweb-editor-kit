// 사용: node scripts/imweb.mjs <op> '<json 인자>'
//   edit-text  '{"find":"현재 문구","text":"새 문구"}'
//   copy-paste '{"find":"위젯 안의 문구"}'
//   delete     '{"find":"위젯 안의 문구","which":"last"}'   (copy-paste로 만든 위젯만)
//   goto-page  '{"title":"<메뉴 이름>"}'
// 브라우저 세션은 `npx playwright-cli open <편집기 URL>`로 먼저 열어 둔다.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [name, json = '{}'] = process.argv.slice(2);
if (!name) { console.error('usage: imweb.mjs <op> [json]'); process.exit(2); }
const op = { name, ...JSON.parse(json) };
const bin = fileURLToPath(new URL('../node_modules/@playwright/cli/playwright-cli.js', import.meta.url));
const cli = (...a) => spawnSync(process.execPath, [bin, ...a], { encoding: 'utf8' });

const set = cli('eval', `() => { window.__op = ${JSON.stringify(op)}; return 1; }`);
if (set.status !== 0) { console.error(set.stdout + set.stderr); process.exit(1); }
const run = cli('run-code', '--filename=scripts/imweb-ops.js');
const out = run.stdout || '';
const m = out.match(/### Result\s*([\s\S]*?)\n###/);
console.log(m ? m[1].trim() : out.trim());
process.exit(/### Error|Error:/.test(out) ? 1 : 0);
