// 사용: playwright-cli eval '() => { window.__op = {lang:"kr", start:0, items:[{name:"…", count:0, to:"(삭제후보) …"}]}; return 1; }'
//       playwright-cli run-code --filename=scripts/admin-rename.js
// 관리자 콘텐츠 화면(갤러리·입력폼·지도·일정 /admin/contents/…)의 목록 항목 이름을 바꾼다. 위젯 연동은 그대로다.
//   lang: 목록 구역(국기) kr|en, name·count: 지금 이름과 항목 수(같은 이름이 둘이면 수로 가린다), to: 새 이름(50자 이하)
//   start: 목록 첫 행 번호. 갤러리는 맨 위에 "전체 게시물" 행이 있어 1, 입력폼·지도·일정은 0.
//   frame:true 는 iframe 화면용이지만 게시판 목록은 구조가 달라 지원하지 않는다(게시판은 ⋮ → 게시판 수정으로 직접).
// 사용자가 대상과 새 이름을 지정했을 때만 쓴다(AGENTS.md "DB 위젯 안전 규칙"). 삭제는 하지 않는다.
async (page) => {
  const op = await page.evaluate(() => window.__op);
  const out = [];
  const R = op.frame ? page.frameLocator('iframe[src*=site-content]') : page;
  const rowInfo = (e) => {
    const f = e.querySelector('[aria-label=flag]');
    const m = f && (f.getAttribute('style') || '').match(/flag_(\w+)_circle/);
    return { txt: e.innerText.replace(/\s+/g, ' ').trim(), flag: m && m[1] };
  };
  const find = async (name, count) => {
    const rows = R.locator('[class*=contentsBoardCardItemBase]');
    const n = await rows.count();
    for (let i = op.start || 0; i < n; i++) {
      const info = await rows.nth(i).evaluate(rowInfo);
      if (info.flag === op.lang && info.txt === `${name} ${count}`) return rows.nth(i);
    }
    return null;
  };
  for (const t of op.items) {
    const row = await find(t.name, t.count);
    if (!row) { out.push({ name: t.name, ok: false, err: '행 없음' }); continue; }
    await row.scrollIntoViewIfNeeded();
    await row.hover();
    const b = await row.boundingBox();
    await page.mouse.click(b.x + b.width - 17, b.y + b.height / 2);
    await page.waitForTimeout(500);
    await R.getByText('수정', { exact: true }).last().click();
    await page.waitForTimeout(700);
    let inp = null;
    for (const c of await R.locator('input:not([type=checkbox]):not([type=radio])').filter({ visible: true }).all()) {
      if ((await c.inputValue()) === t.name) { inp = c; break; }
    }
    if (!inp) { out.push({ name: t.name, ok: false, err: '이름 입력칸을 찾지 못함' }); await page.keyboard.press('Escape'); continue; }
    await inp.fill(t.to);
    await R.getByText('설정하기', { exact: true }).click();
    await page.waitForTimeout(1500);
    const done = await find(t.to, t.count);
    out.push({ name: t.name, to: t.to, ok: !!done });
  }
  return out;
}
