// 사용: npm run open -- <편집기 URL> [--browser=chrome|brave|edge|bundled] [--yes]
// 설치된 브라우저를 Chrome → Brave → Edge 순으로 찾아 playwright-cli로 연다. 모두 없으면 이 프로젝트 폴더 안(.cache/ms-playwright)에만
// 번들 Chromium 을 설치한다(사용자 확인 필요, --yes 로 승인). 폴더를 지우면 번들도 함께 사라진다.
// 게시 가드(.playwright/cli.config.json 의 initScript)는 그대로 적용되며 이 스크립트는 --config 를 쓰지 않는다.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserArgs, ensureBrowser } from './browser.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const { wanted, yes, rest: [url] } = browserArgs(process.argv.slice(2));

const config = JSON.parse(readFileSync(join(root, '.playwright/cli.config.json'), 'utf8'));
if (!(config.browser?.initScript || []).some((p) => /publish-guard\.js$/.test(p))) {
  console.error('.playwright/cli.config.json 에 게시 가드(publish-guard.js)가 없어 열지 않는다.');
  process.exit(1);
}

const b = await ensureBrowser({ wanted, yes });

// 브라우저 종류마다 프로필을 나눈다. 다른 제조사 브라우저가 같은 프로필 폴더를 쓰면 로그인 정보가 깨질 수 있다.
const cli = join(root, 'node_modules/@playwright/cli/playwright-cli.js');
console.error(`브라우저: ${b.label}`);
const run = spawnSync(process.execPath, [cli, 'open', ...(url ? [url] : []), '--profile', join(root, '.playwright-cli', `profile-${b.id}`)], { cwd: root, env: { ...process.env, PLAYWRIGHT_MCP_EXECUTABLE_PATH: b.executablePath }, stdio: 'inherit' });
process.exit(run.status ?? 1);
