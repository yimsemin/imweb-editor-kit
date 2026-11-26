// 게시완료 가드 검증: (1) 훅이 위험 입력을 막는지 (2) 브라우저 가드가 Shadow DOM 안 버튼 입력을 막는지.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserArgs, ensureBrowser } from './browser.mjs';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };

const hook = (payload) =>
  spawnSync('node', ['scripts/guard-hook.mjs'], { input: JSON.stringify(payload), encoding: 'utf8' }).status;
const T = '게시' + '완료';
check('훅: playwright 명령에 게시완료 포함 → 차단', hook({ tool_name: 'Bash', tool_input: { command: `npx playwright-cli click "${T}"` } }) === 2);
check('훅: --config 우회 → 차단', hook({ tool_name: 'Bash', tool_input: { command: 'npx playwright-cli open --config=x.json' } }) === 2);
check('훅: attach 우회 → 차단', hook({ tool_name: 'Bash', tool_input: { command: 'npx playwright-cli attach --cdp=http://localhost:9222' } }) === 2);
check('훅: 외부 브라우저 도구 입력에 게시완료 → 차단', hook({ tool_name: 'mcp__claude-in-chrome__find', tool_input: { query: T } }) === 2);
const T2 = '게시' + '하기';
check('훅: 게시하기 대상 → 차단', hook({ tool_name: 'Bash', tool_input: { command: `npx playwright-cli click "${T2}"` } }) === 2);
check('훅: 일반 영어 단어 publish → 허용', hook({ tool_name: 'Bash', tool_input: { command: 'npx playwright-cli snapshot # publish notes' } }) === 0);
check('훅: 일반 snapshot → 허용', hook({ tool_name: 'Bash', tool_input: { command: 'npx playwright-cli snapshot' } }) === 0);

const sh = (command) => hook({ tool_name: 'Bash', tool_input: { command } });
check('훅: 셸로 가드 파일 수정·삭제 → 차단', [
  "sed -i 's/a/b/' scripts/publish-guard.js",
  'echo x > scripts/guard-hook.mjs',
  'rm .playwright/cli.config.json',
  'cp /tmp/x.json .claude/settings.json',
].every((c) => sh(c) === 2));
check('훅: 가드 파일 읽기 → 허용', [
  'cat scripts/publish-guard.js',
  'cat scripts/guard-hook.mjs 2>/dev/null',
  'git diff -- .claude/settings.json > guard.diff',
  'node scripts/test-guard.mjs',
].every((c) => sh(c) === 0));

const found = await ensureBrowser(browserArgs(process.argv.slice(2)));
console.log(`브라우저: ${found.label}`);
const browser = await chromium.launch({ executablePath: found.executablePath });
const page = await browser.newPage();
await page.addInitScript(readFileSync('scripts/publish-guard.js', 'utf8'));
await page.route('http://guard.test/', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync('scripts/test-guard.html', 'utf8') }));
await page.goto('http://guard.test/');
const r = await page.evaluate(() => {
  const b = document.querySelector('design-mode-magnet').shadowRoot.querySelector('button');
  b.click();
  b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
  return { published: window.published, blocked: window.__imwebPublishGuard.blocked };
});
check(`브라우저: 프로그램 클릭·키 입력 차단 (published=${r.published}, blocked=${r.blocked})`, r.published === 0 && r.blocked === 3);
await page.waitForTimeout(700);
let realClickFailed = false;
await page.locator('design-mode-magnet button').click({ timeout: 1500 }).catch(() => { realClickFailed = true; });
check('브라우저: 실제 마우스 클릭도 불가', realClickFailed && (await page.evaluate(() => window.published)) === 0);
await page.click('#ok');
check('브라우저: 일반 버튼은 정상 동작', (await page.evaluate(() => window.okClicks)) === 1);
await browser.close();
process.exit(failed ? 1 : 0);
