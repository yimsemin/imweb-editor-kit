// 게시 후 확인(읽기 전용): 공개 페이지를 로그인하지 않은 새 브라우저로 PC·모바일 크기에서 열어 방문자에게 보이는 상태를 점검한다.
// 사용: node scripts/check-live.mjs <공개 주소> [<주소> …] [--expect=보여야 하는 문구] [--absent=없어야 하는 문구] [--links] [--shots] [--browser=…]
//   --expect·--absent 는 여러 번 쓸 수 있고 주어진 모든 주소·화면에 적용한다. --links 는 같은 사이트 링크가 열리는지도 확인한다(최대 50개).
//   --shots 는 화면 전체 그림을 .playwright-cli/live/ 에 남긴다.
// 출력은 JSON 한 줄. 종료 코드 0=문제 없음, 1=문제 있음, 2=잘못된 인자.
// 페이지를 열고 스크롤해 읽기만 한다. 클릭·입력·로그인은 하지 않고, 편집기에서 쓰는 로그인 프로필도 쓰지 않는다.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { browserArgs, ensureBrowser } from './browser.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

export const VIEWS = {
  pc: { viewport: { width: 1440, height: 900 } },
  mobile: (({ defaultBrowserType, ...d }) => d)(devices['Pixel 7']),
};

// 열기만 해도 상태가 바뀌거나 점검 대상이 아닌 링크
const SKIP_LINK = /logout|\/login|\/admin|\/shop_cart|[?&](mode|bmode)=(write|delete|logout)/i;
const MAX_LINKS = 50;
const squash = (t) => String(t).replace(/\s+/g, ' ').trim();

export function parseArgs(argv) {
  const values = (key) => argv.filter((a) => a.startsWith(`--${key}=`)).map((a) => a.slice(key.length + 3)).filter(Boolean);
  const known = /^--(expect=|absent=|links$|shots$|browser=|yes$)/;
  const unknown = argv.filter((a) => a.startsWith('--') && !known.test(a));
  if (unknown.length) throw new Error(`알 수 없는 옵션: ${unknown.join(' ')}`);
  const urls = argv.filter((a) => !a.startsWith('--'));
  if (!urls.length) throw new Error('공개 주소가 필요하다');
  for (const u of urls) {
    const parsed = new URL(u);
    if (!/^https?:$/.test(parsed.protocol)) throw new Error(`http(s) 주소만 확인한다: ${u}`);
    if (/^\/admin(\/|$)/.test(parsed.pathname)) throw new Error(`관리자·편집기 주소는 확인하지 않는다: ${u}`);
  }
  return { urls, expect: values('expect'), absent: values('absent'), links: argv.includes('--links'), shots: argv.includes('--shots') };
}

// 한 주소를 한 화면 크기로 열어 점검한다. context 는 호출하는 쪽이 만들고 닫는다.
export async function checkPage(context, url, { expect = [], absent = [], shot } = {}) {
  const page = await context.newPage();
  const failed = new Set();
  const site = new URL(url).hostname.replace(/^www\./, '');
  // 방문 분석 같은 외부 스크립트 실패는 문제로 보지 않는다. 이미지는 어디서 받든, 스타일·스크립트는 같은 사이트 것만 본다.
  page.on('response', (r) => {
    const type = r.request().resourceType();
    if (r.status() >= 400 && (type === 'image' || (['stylesheet', 'script'].includes(type) && new URL(r.url()).hostname.endsWith(site)))) failed.add(`${r.status()} ${r.url()}`);
  });
  try {
    const res = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    // 늦게 불러오는 이미지를 위해 끝까지 내린 뒤 네트워크가 잦아들기를 기다린다(계속 통신하는 페이지는 8초에서 끊는다).
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight && y < 40000; y += Math.max(400, innerHeight * 0.8)) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 150));
      }
      scrollTo(0, 0);
    });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    const dom = await page.evaluate(() => {
      const meta = (sel) => (document.querySelector(sel) || {}).content || '';
      const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; };
      return {
        title: document.title,
        description: meta('meta[name=description]'),
        ogImage: meta('meta[property="og:image"]'),
        noindex: /noindex/i.test(meta('meta[name=robots]')),
        text: document.body.innerText,
        broken: [...document.images].filter((i) => i.currentSrc && !/^data:|\.svg(\?|$)/i.test(i.currentSrc) && i.complete && i.naturalWidth === 0 && shown(i)).map((i) => i.currentSrc),
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        links: [...document.querySelectorAll('a[href]')].map((a) => a.href),
      };
    });
    if (shot) await page.screenshot({ path: shot, fullPage: true });
    const text = squash(dom.text);
    const status = res ? res.status() : 0;
    const broken = [...new Set([...dom.broken, ...[...failed]])];
    const missing = expect.filter((t) => !text.includes(squash(t)));
    const present = absent.filter((t) => text.includes(squash(t)));
    const problems = [];
    if (status >= 400) problems.push(`HTTP ${status}`);
    if (broken.length) problems.push(`불러오지 못한 파일 ${broken.length}개`);
    if (missing.length) problems.push(`없는 문구: ${missing.join(' | ')}`);
    if (present.length) problems.push(`남아 있는 문구: ${present.join(' | ')}`);
    if (dom.overflow > 1) problems.push(`가로 넘침 ${dom.overflow}px`);
    return {
      status, finalUrl: page.url(), title: dom.title, description: dom.description, ogImage: dom.ogImage, noindex: dom.noindex,
      problems, broken: broken.slice(0, 10), links: dom.links,
    };
  } finally {
    await page.close();
  }
}

export async function checkLinks(context, pageUrl, links) {
  const origin = new URL(pageUrl).origin;
  const targets = [...new Set(links.map((l) => l.split('#')[0]))].filter((link) => {
    const url = URL.parse(link);
    return url?.origin === origin && /^https?:$/.test(url.protocol) && !SKIP_LINK.test(link);
  });
  const bad = [];
  for (const link of targets.slice(0, MAX_LINKS)) {
    const status = await context.request.get(link, { timeout: 20000 }).then((r) => r.status(), () => 0);
    if (status === 0 || status >= 400) bad.push(`${status || '연결 실패'} ${link}`);
  }
  return { checked: Math.min(targets.length, MAX_LINKS), skipped: Math.max(0, targets.length - MAX_LINKS), bad };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  let opts;
  try { opts = parseArgs(argv); } catch (e) { console.error(e.message); process.exit(2); }
  const found = await ensureBrowser(browserArgs(argv));
  const browser = await chromium.launch({ executablePath: found.executablePath });
  const guard = readFileSync(join(root, 'scripts/publish-guard.js'), 'utf8');
  const shotDir = join(root, '.playwright-cli/live');
  if (opts.shots) mkdirSync(shotDir, { recursive: true });
  const pages = [];
  try {
    for (const [i, url] of opts.urls.entries()) {
      const result = { url };
      let links = [];
      for (const [view, options] of Object.entries(VIEWS)) {
        const context = await browser.newContext(options);
        await context.addInitScript(guard);
        const shot = opts.shots ? join(shotDir, `${i + 1}-${view}.png`) : undefined;
        try {
          const { links: found, ...r } = await checkPage(context, url, { ...opts, shot });
          links = [...links, ...found];
          result[view] = shot ? { ...r, shot } : r;
        } catch (e) {
          result[view] = { problems: [`열지 못함: ${e.message.split('\n')[0]}`] };
        } finally {
          await context.close();
        }
      }
      if (opts.links) {
        const context = await browser.newContext(VIEWS.pc);
        result.links = await checkLinks(context, result.pc.finalUrl || url, links);
        await context.close();
      }
      // 두 화면에서 같은 값은 한 번만 보여 준다.
      for (const key of ['finalUrl', 'title', 'description', 'ogImage', 'noindex', 'status']) {
        if (result.pc[key] !== undefined && result.pc[key] === result.mobile[key]) { result[key] = result.pc[key]; delete result.pc[key]; delete result.mobile[key]; }
      }
      pages.push(result);
    }
  } finally {
    await browser.close();
  }
  const ok = pages.every((p) => !p.pc.problems.length && !p.mobile.problems.length && !(p.links && p.links.bad.length));
  console.log(JSON.stringify({ ok, pages }));
  process.exit(ok ? 0 : 1);
}
