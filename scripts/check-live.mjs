// 게시 후 확인(읽기 전용): 공개 페이지를 로그인하지 않은 새 브라우저로 PC·모바일 크기에서 열어 방문자에게 보이는 상태를 점검한다.
// 사용: node scripts/check-live.mjs <공개 주소> [<주소> …] [--expect=보여야 하는 문구] [--absent=없어야 하는 문구] [--text-wait-ms=2500] [--links] [--shots] [--browser=…]
//   --expect·--absent 는 여러 번 쓸 수 있고 주어진 모든 주소·화면에 적용한다. --links 는 각 화면의 최종 주소와 같은 출처의 링크를 확인한다(입력 주소별 최대 50개).
//   --shots 는 화면 전체 그림을 .playwright-cli/live/ 에 남긴다.
// 출력은 JSON 한 줄. 종료 코드 0=문제 없음, 1=문제 있음, 2=잘못된 인자.
// 페이지를 열고 스크롤해 읽기만 한다. 클릭·입력·로그인은 하지 않고, 편집기에서 쓰는 로그인 프로필도 쓰지 않는다.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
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
const MAX_REDIRECTS = 10;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const squash = (t) => String(t).replace(/\s+/g, ' ').trim();
const siteHost = (url) => new URL(url).hostname.replace(/^www\./, '');

export function parseArgs(argv) {
  const values = (key) => argv.filter((a) => a.startsWith(`--${key}=`)).map((a) => a.slice(key.length + 3)).filter(Boolean);
  const known = /^--(expect=|absent=|text-wait-ms=|links$|shots$|browser=|yes$)/;
  const unknown = argv.filter((a) => a.startsWith('--') && !known.test(a));
  if (unknown.length) throw new Error(`알 수 없는 옵션: ${unknown.join(' ')}`);
  const urls = argv.filter((a) => !a.startsWith('--'));
  if (!urls.length) throw new Error('공개 주소가 필요하다');
  for (const u of urls) {
    const parsed = new URL(u);
    if (!/^https?:$/.test(parsed.protocol)) throw new Error(`http(s) 주소만 확인한다: ${u}`);
    if (/^\/admin(\/|$)/.test(parsed.pathname)) throw new Error(`관리자·편집기 주소는 확인하지 않는다: ${u}`);
  }
  const waits = argv.filter((a) => a.startsWith('--text-wait-ms=')).map((a) => a.slice('--text-wait-ms='.length));
  const [wait = '0'] = waits;
  if (waits.length > 1 || !/^\d+$/.test(wait) || Number(wait) > 30000) {
    throw new Error('--text-wait-ms는 0~30000 사이의 정수를 한 번만 지정한다');
  }
  return { urls, expect: values('expect'), absent: values('absent'), textWaitMs: Number(wait), links: argv.includes('--links'), shots: argv.includes('--shots') };
}

// 한 주소를 한 화면 크기로 열어 점검한다. context 는 호출하는 쪽이 만들고 닫는다.
export async function checkPage(context, url, { expect = [], absent = [], textWaitMs = 0, shot } = {}) {
  const page = await context.newPage();
  const failed = new Map();
  const recordFailure = (request, reason) => {
    const type = request.resourceType();
    if (['image', 'stylesheet', 'script'].includes(type)) failed.set(request.url(), { type, reason });
  };
  page.on('response', (r) => {
    if (r.status() >= 400) recordFailure(r.request(), r.status());
  });
  page.on('requestfailed', (request) => recordFailure(request, request.failure().errorText));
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
    // 스크롤로 시작한 애니메이션은 네트워크 요청 없이도 계속된다.
    await Promise.all([
      page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}),
      delay(textWaitMs),
    ]);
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
    // 이미지는 모든 호스트, 스타일·스크립트는 이동이 끝난 페이지의 호스트를 기준으로 확인한다.
    const site = siteHost(page.url());
    const broken = [...failed].filter(([url, { type }]) => type === 'image' || siteHost(url) === site)
      .map(([url, { reason }]) => `${reason} ${url}`);
    broken.push(...new Set(dom.broken.filter((url) => !failed.has(url))));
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

const eligibleLink = (url, origin) => url?.origin === origin &&
  /^https?:$/.test(url.protocol) && !SKIP_LINK.test(url.pathname + url.search);

async function checkLink(request, link) {
  const origin = new URL(link).origin;
  const deadline = Date.now() + 20000;
  let current = link;
  for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
    const timeout = deadline - Date.now();
    if (timeout <= 0) return { problem: '연결 실패' };
    const response = await request.get(current, { timeout, maxRedirects: 0 }).catch(() => null);
    if (!response) return { problem: '연결 실패' };
    const status = response.status();
    const location = response.headers().location;
    await response.dispose();
    if (!REDIRECTS.has(status)) return status >= 400 ? { problem: status } : {};
    const next = location && URL.parse(location, current);
    if (!next) return { problem: `HTTP ${status} 이동 주소 오류` };
    if (!eligibleLink(next, origin)) return { skipped: true };
    next.hash = '';
    current = next.href;
  }
  return { problem: '주소 이동 한도 초과' };
}

export async function checkLinks(context, sources) {
  const targets = new Set();
  for (const { finalUrl, links } of sources) {
    const origin = new URL(finalUrl).origin;
    for (const link of links) {
      const url = URL.parse(link);
      if (!eligibleLink(url, origin)) continue;
      url.hash = '';
      targets.add(url.href);
    }
  }
  const bad = [];
  let skippedRedirects = 0;
  for (const link of [...targets].slice(0, MAX_LINKS)) {
    const { problem, skipped } = await checkLink(context.request, link);
    if (problem) bad.push(`${problem} ${link}`);
    if (skipped) skippedRedirects++;
  }
  return { checked: Math.min(targets.size, MAX_LINKS), skipped: Math.max(0, targets.size - MAX_LINKS), skippedRedirects, bad };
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
      const sources = [];
      for (const [view, options] of Object.entries(VIEWS)) {
        const context = await browser.newContext(options);
        await context.addInitScript(guard);
        const shot = opts.shots ? join(shotDir, `${i + 1}-${view}.png`) : undefined;
        try {
          const { links: found, ...r } = await checkPage(context, url, { ...opts, shot });
          sources.push({ finalUrl: r.finalUrl, links: found });
          result[view] = shot ? { ...r, shot } : r;
        } catch (e) {
          result[view] = { problems: [`열지 못함: ${e.message.split('\n')[0]}`] };
        } finally {
          await context.close();
        }
      }
      if (opts.links) {
        const context = await browser.newContext(VIEWS.pc);
        try {
          result.links = await checkLinks(context, sources);
        } finally {
          await context.close();
        }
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
