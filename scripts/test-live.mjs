// 게시 후 확인(check-live.mjs) 검증: 가상 페이지로 문제를 찾아내는지, 정상 페이지는 통과하는지 본다(실제 사이트 불필요).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs, ensureBrowser } from './browser.mjs';
import { VIEWS, checkLinks, checkPage, parseArgs } from './check-live.mjs';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };

assert.throws(() => parseArgs(['https://live.test/admin/design']), /관리자·편집기 주소는 확인하지 않는다/);
console.log('PASS 게시 후 확인: 관리자 주소 거부');
assert.equal(parseArgs(['https://live.test', '--text-wait-ms=2500']).textWaitMs, 2500);
for (const wait of ['', '-1', '1.5', '30001']) {
  assert.throws(() => parseArgs(['https://live.test', `--text-wait-ms=${wait}`]), /--text-wait-ms/);
}
assert.throws(() => parseArgs(['https://live.test', '--text-wait-ms=0', '--text-wait-ms=1']), /--text-wait-ms/);

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWbPjwAAAABJRU5ErkJggg==', 'base64');
const html = (body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>시험</title><body>${body}</body>`;
const PAGES = {
  '/good': html('<p>새 문구</p><img src="/ok.png" width="40" height="40"><a href="/good">처음</a><a href="/logout">나가기</a>'),
  '/bad': html('<p>옛 문구</p><img src="/gone.png" width="40" height="40"><div style="width:900px">넓은 표</div><a href="/missing">없는 곳</a>'),
  '/assets': html('<script src="/disconnected.js"></script><script src="http://otherlive.test/tracker.js"></script>'),
  '/animated': html(`<p id="value">새 문구</p><div style="height:1500px"></div>
    <script>
      addEventListener('scroll', () => setTimeout(() => {
        document.querySelector('#value').textContent = '옛 문구';
      }, 1600), { once: true });
    </script>`),
};

const found = await ensureBrowser(browserArgs(process.argv.slice(2)));
const browser = await chromium.launch({ executablePath: found.executablePath });
const context = await browser.newContext(VIEWS.mobile);
const route = (r) => {
  const path = new URL(r.request().url()).pathname;
  if (path === '/ok.png') return r.fulfill({ contentType: 'image/png', body: PNG });
  if (path === '/disconnected.js') return r.abort('connectionfailed');
  if (PAGES[path]) return r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGES[path] });
  return r.fulfill({ status: 404, body: '' });
};
await context.route('http://live.test/**', route);
await context.route('http://otherlive.test/**', route);
const opts = { expect: ['새 문구'], absent: ['옛 문구'] };
const good = await checkPage(context, 'http://live.test/good', opts);
check(`게시 후 확인: 정상 페이지 통과 (${good.problems.join(', ')})`, good.problems.length === 0);
const bad = await checkPage(context, 'http://live.test/bad', opts);
const has = (word) => bad.problems.some((p) => p.includes(word));
check('게시 후 확인: 깨진 이미지·문구·가로 넘침 발견', has('불러오지 못한') && has('없는 문구') && has('남아 있는 문구') && has('가로 넘침'));
const animatedOpts = parseArgs(['http://live.test/animated', '--expect=새 문구', '--absent=옛 문구', '--text-wait-ms=1800']);
const animated = await checkPage(context, animatedOpts.urls[0], animatedOpts);
check('게시 후 확인: 스크롤 뒤 늦게 돌아오는 옛 문구 발견',
  animated.problems.includes('없는 문구: 새 문구') && animated.problems.includes('남아 있는 문구: 옛 문구'));
const assets = await checkPage(context, 'http://live.test/assets');
check('게시 후 확인: 연결에 실패한 자체 파일만 보고', assets.broken.length === 1 && assets.broken[0].endsWith('/disconnected.js'));
// context.request 는 route 를 거치지 않으므로 요청 객체만 바꿔 링크 판정을 본다.
const requests = [];
const redirects = {
  '/moved': '/missing',
  '/leave': 'http://otherlive.test/help',
  '/signout': '/logout',
};
const fake = { request: { get: async (url, options) => {
  requests.push({ url, maxRedirects: options.maxRedirects });
  const path = new URL(url).pathname;
  const location = redirects[path];
  const code = location ? 302 : path === '/missing' ? 404 : 200;
  return { status: () => code, headers: () => ({ location }), dispose: async () => {} };
} } };
const links = await checkLinks(fake, [{
  finalUrl: 'http://live.test/bad',
  links: [...good.links, ...bad.links, 'http://live.test.other.test/help', 'blob:http://live.test/download'],
}]);
check('게시 후 확인: 죽은 링크 발견, 외부·로그아웃 링크 제외', links.checked === 2 && links.bad.length === 1 && links.bad[0].includes('/missing'));
requests.length = 0;
const perView = await checkLinks(fake, [
  { finalUrl: 'http://live.test/pc', links: ['http://live.test/moved', 'http://live.test/leave', 'http://live.test/signout', 'http://mobile.test/pc-cross-link'] },
  { finalUrl: 'http://mobile.test/mobile', links: ['http://mobile.test/missing'] },
]);
check('게시 후 확인: 화면별 출처의 링크와 같은 출처의 이동 결과 확인',
  perView.checked === 4 && perView.bad.join('|') === '404 http://live.test/moved|404 http://mobile.test/missing');
check('게시 후 확인: 외부·로그아웃 주소로 이동하는 링크에서 중단',
  perView.skippedRedirects === 2 && requests.every(({ maxRedirects }) => maxRedirects === 0) &&
  !requests.some(({ url }) => /otherlive|logout|pc-cross-link/.test(url)));
await browser.close();
process.exit(failed ? 1 : 0);
