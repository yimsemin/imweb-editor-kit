// 게시 후 확인(check-live.mjs) 검증: 가상 페이지로 문제를 찾아내는지, 정상 페이지는 통과하는지 본다(실제 사이트 불필요).
import { chromium } from 'playwright';
import { browserArgs, ensureBrowser } from './browser.mjs';
import { VIEWS, checkLinks, checkPage, parseArgs } from './check-live.mjs';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };

const throws = (argv) => { try { parseArgs(argv); return false; } catch { return true; } };
check('게시 후 확인: 관리자 주소 거부', throws(['https://live.test/admin/design']));

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWbPjwAAAABJRU5ErkJggg==', 'base64');
const html = (body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>시험</title><body>${body}</body>`;
const PAGES = {
  '/good': html('<p>새 문구</p><img src="/ok.png" width="40" height="40"><a href="/good">처음</a><a href="/logout">나가기</a>'),
  '/bad': html('<p>옛 문구</p><img src="/gone.png" width="40" height="40"><div style="width:900px">넓은 표</div><a href="/missing">없는 곳</a>'),
};

const found = await ensureBrowser(browserArgs(process.argv.slice(2)));
const browser = await chromium.launch({ executablePath: found.executablePath });
const context = await browser.newContext(VIEWS.mobile);
const route = (r) => {
  const path = new URL(r.request().url()).pathname;
  if (path === '/ok.png') return r.fulfill({ contentType: 'image/png', body: PNG });
  if (PAGES[path]) return r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGES[path] });
  return r.fulfill({ status: 404, body: '' });
};
await context.route('http://live.test/**', route);
const opts = { expect: ['새 문구'], absent: ['옛 문구'] };
const good = await checkPage(context, 'http://live.test/good', opts);
check(`게시 후 확인: 정상 페이지 통과 (${good.problems.join(', ')})`, good.problems.length === 0);
const bad = await checkPage(context, 'http://live.test/bad', opts);
const has = (word) => bad.problems.some((p) => p.includes(word));
check('게시 후 확인: 깨진 이미지·문구·가로 넘침 발견', has('불러오지 못한') && has('없는 문구') && has('남아 있는 문구') && has('가로 넘침'));
// context.request 는 route 를 거치지 않으므로 요청 객체만 바꿔 링크 판정을 본다.
const fake = { request: { get: async (u) => ({ status: () => (u.endsWith('/missing') ? 404 : 200) }) } };
const links = await checkLinks(fake, 'http://live.test/bad', [
  ...good.links, ...bad.links, 'http://live.test.other.test/help', 'blob:http://live.test/download',
]);
check('게시 후 확인: 죽은 링크 발견, 외부·로그아웃 링크 제외', links.checked === 2 && links.bad.length === 1 && links.bad[0].includes('/missing'));
await browser.close();
process.exit(failed ? 1 : 0);
