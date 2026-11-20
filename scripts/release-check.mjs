// CHANGELOG.md 형식과 package.json 버전을 검사한다. 규칙은 docs/RELEASING.md. 실행: npm run check
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const changelog = readFileSync(fileURLToPath(new URL('CHANGELOG.md', root)), 'utf8').replace(/\r\n/g, '\n');
const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('package.json', root)), 'utf8'));

const SECTIONS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
// 지금 쓰는 절은 넷이다. Deprecated·Security 는 0.3.0 이전 릴리스에만 남은 이력이다.
const LEGACY = new Set(['Deprecated', 'Security']);
const LEGACY_MAX = '0.3.0';
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const errors = [];
const err = (m) => errors.push(m);

// "## [..." 로 시작하는 구간으로 나눈다.
const parts = changelog.split(/^## /m).slice(1);
if (!parts.length || !parts[0].startsWith('[Unreleased]')) err('첫 섹션이 [Unreleased]가 아니다');

const released = [];
for (const part of parts) {
  const [head, ...rest] = part.split('\n');
  const body = rest.join('\n');
  const isUnreleased = head.startsWith('[Unreleased]');
  if (!isUnreleased) {
    const m = head.match(/^\[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/);
    if (!m) { err(`릴리스 제목 형식 위반: "${head}" (## [X.Y.Z] - YYYY-MM-DD)`); continue; }
    released.push(m[1]);
  }
  if (/!\[[^\]]*\]\(/.test(body)) err(`${head}: 이미지는 쓰지 않는다`);

  const titles = new Set();
  let lastOrder = -1;
  let current = null;
  let count = 0;
  const flush = () => { if (current && count === 0) err(`${head}: 빈 절 "${current}"`); };
  for (const line of body.split('\n')) {
    const h = line.match(/^### (.+)$/);
    if (h) {
      flush();
      current = h[1].trim();
      count = 0;
      const idx = SECTIONS.indexOf(current);
      if (idx < 0) err(`${head}: 허용하지 않는 절 "${current}"`);
      else if (LEGACY.has(current) && (isUnreleased || cmp(head.slice(1, head.indexOf(']')), LEGACY_MAX) > 0)) err(`${head}: "${current}" 절은 쓰지 않는다(Added·Changed·Removed·Fixed)`);
      else if (idx <= lastOrder) err(`${head}: 절 순서 위반 "${current}" (${SECTIONS.join(' > ')})`);
      else lastOrder = idx;
      continue;
    }
    if (line.startsWith('- ')) {
      count++;
      const e = line.match(/^- \*\*(.+?)\.\*\* (.+)$/);
      if (!e) { err(`${head}: 항목 형식 위반(- **제목.** 설명): ${line.slice(0, 40)}…`); continue; }
      if (line.length > 200) err(`${head}: 항목이 200자를 넘는다: ${e[1]}`);
      if (titles.has(e[1])) err(`${head}: 같은 제목이 반복된다: ${e[1]}`);
      titles.add(e[1]);
    }
  }
  flush();
}

// 버전은 내림차순, package.json 은 가장 최근 릴리스(없으면 0.0.0)와 같아야 한다.
for (let i = 1; i < released.length; i++) if (cmp(released[i - 1], released[i]) <= 0) err(`버전 순서 위반: ${released[i - 1]} 다음에 ${released[i]}`);
const latest = released[0] || '0.0.0';
if (pkg.version !== latest) err(`package.json 버전(${pkg.version})이 최신 릴리스(${latest})와 다르다`);

if (errors.length) {
  console.error(errors.map((e) => 'FAIL ' + e).join('\n'));
  process.exit(1);
}
console.log(`PASS CHANGELOG 형식 · 버전 ${pkg.version}`);
