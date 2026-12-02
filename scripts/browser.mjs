// 편집기를 열 브라우저를 고른다: Chrome → Brave → Edge 순으로 찾고, 모두 없으면 이 프로젝트 폴더 안(.cache/ms-playwright)에만
// 번들 Chromium 을 설치한다(사용자 확인 필요). 폴더를 지우면 번들도 함께 사라진다.
// 직접 실행하면 고른 브라우저만 출력한다: node scripts/browser.mjs [--browser=chrome|brave|edge|bundled] [--yes]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const browsersPath = join(root, '.cache/ms-playwright');
// 번들은 playwright-cli 가 쓰는 playwright-core 의 리비전으로 설치·실행한다(playwright 패키지와 리비전이 다를 수 있다).
const core = join(root, 'node_modules/playwright-core');

const win = (...p) => ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].filter((k) => process.env[k]).map((k) => join(process.env[k], ...p));
const mac = (app, bin) => ['/Applications', join(homedir(), 'Applications')].map((d) => join(d, `${app}.app/Contents/MacOS`, bin));
export const CANDIDATES = {
  chrome: { label: 'Chrome', paths: { darwin: mac('Google Chrome', 'Google Chrome'), win32: win('Google/Chrome/Application/chrome.exe'), linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'] } },
  brave: { label: 'Brave', paths: { darwin: mac('Brave Browser', 'Brave Browser'), win32: win('BraveSoftware/Brave-Browser/Application/brave.exe'), linux: ['/usr/bin/brave-browser'] } },
  edge: { label: 'Edge', paths: { darwin: mac('Microsoft Edge', 'Microsoft Edge'), win32: win('Microsoft/Edge/Application/msedge.exe'), linux: ['/usr/bin/microsoft-edge'] } },
};
const find = (id) => (CANDIDATES[id].paths[process.platform] || []).find(existsSync);
const bundledPath = () => {
  const r = spawnSync(process.execPath, ['-e', `console.log(require(${JSON.stringify(core)}).chromium.executablePath())`], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath }, encoding: 'utf8' });
  return r.stdout.trim();
};

// 명령줄 인자(--browser=<이름>, --yes)와 나머지 인자를 나눈다.
export const browserArgs = (argv) => ({
  wanted: argv.find((a) => a.startsWith('--browser='))?.split('=')[1],
  yes: argv.includes('--yes'),
  rest: argv.filter((a) => !a.startsWith('--')),
});

// 반환: { id, label, executablePath }. 종료 코드 2=잘못된 인자, 1=못 찾음, 3=설치 미승인.
export async function ensureBrowser({ wanted, yes = false } = {}) {
  if (wanted && wanted !== 'bundled' && !Object.hasOwn(CANDIDATES, wanted)) {
    console.error(`알 수 없는 브라우저: ${wanted} (chrome|brave|edge|bundled)`);
    process.exit(2);
  }
  for (const id of wanted ? [wanted] : Object.keys(CANDIDATES)) {
    if (id === 'bundled') break;
    const executablePath = find(id);
    if (executablePath) return { id, label: CANDIDATES[id].label, executablePath };
    if (wanted) {
      console.error(`${CANDIDATES[id].label} 를 찾지 못했다.`);
      process.exit(1);
    }
  }

  let exe = bundledPath();
  if (!exe || !existsSync(exe)) {
    const ask = 'Chrome·Brave·Edge 를 쓰지 않는다. 이 프로젝트 폴더 안(.cache/ms-playwright)에만 Chromium 을 설치한다(약 570MB, 폴더를 지우면 함께 사라진다).';
    let ok = yes;
    if (!ok && process.stdin.isTTY) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      ok = /^y/i.test(await rl.question(`${ask}\n설치할까요? (y/N) `));
      rl.close();
    } else if (!ok) {
      console.error(`${ask}\n사용자 승인을 받은 뒤 --yes 를 붙여 다시 실행한다.`);
      process.exit(3);
    }
    if (!ok) { console.error('설치하지 않았다.'); process.exit(3); }
    const inst = spawnSync(process.execPath, [join(core, 'cli.js'), 'install', 'chromium'], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath }, stdio: 'inherit' });
    if (inst.status !== 0) process.exit(inst.status || 1);
    exe = bundledPath();
  }
  return { id: 'bundled', label: '번들 Chromium', executablePath: exe };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { wanted, yes } = browserArgs(process.argv.slice(2));
  console.log((await ensureBrowser({ wanted, yes })).label);
}
