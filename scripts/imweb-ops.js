// 아임웹 디자인 모드 조작 모음. `node scripts/imweb.mjs <op> '<json>'`으로 실행한다.
// playwright-cli run-code 가 page 하나를 넘겨 호출하며, 인자는 window.__op 로 받는다.
// 위젯은 편집기가 위에 덮는 오버레이가 클릭을 가로채므로 요소 좌표로 page.mouse 를 쓴다.
// 게시완료/게시하기는 다루지 않는다(publish-guard 가 별도로 차단).
async page => {
  const op = await page.evaluate(() => window.__op);
  const wait = (ms) => page.waitForTimeout(ms);
  const fail = (m) => { throw new Error(m); };
  // 페이지 트리 패널이 열려 있으면 캔버스 좌표가 밀리므로 위젯 조작 전에 닫는다.
  const panelOpen = async () => {
    for (const el of await page.getByText(/^(글로벌 메뉴|상단 메뉴|하단 메뉴|모달)$/).all()) {
      const magnet = await el.evaluate((e) => /design-mode-magnet/.test(String(e.className) + String(e.parentElement && e.parentElement.className))).catch(() => false);
      const box = await el.boundingBox();
      if (magnet && box && box.width > 0 && box.x >= 0 && box.x < 250) return true;
    }
    return false;
  };
  const closePanel = async () => {
    if (await panelOpen()) {
      await page.mouse.click(24, 23);
      await wait(800);
    }
  };

  // 위젯(text_w…)을 포함 문구로 찾는다. 첫 섹션(헤더형 영역)의 위젯은 제외한다.
  const widgetBoxes = (find) => page.evaluate((find) => {
    const isShared = (e) => !!e.closest('.section_first');
    return [...document.querySelectorAll('[id^=text_w]')]
      .filter((e) => e.textContent.includes(find) && !isShared(e))
      .map((e) => {
        // 편집 모드용 숨김 사본(0x0)이 함께 있으므로 크기가 있는 요소만 쓴다.
        const p = [...e.querySelectorAll('p,h1,h2,h3,h4,h5,h6,span')].find((n) => n.textContent.includes(find) && n.children.length === 0 && n.getBoundingClientRect().width > 0) || e;
        p.scrollIntoView({ block: 'center' });
        const r = p.getBoundingClientRect();
        return { id: e.id, x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
  }, find);

  const pick = async (find, which) => {
    const seen = new Map();
    for (const b of await widgetBoxes(find)) seen.set(b.id, b);
    const all = [...seen.values()];
    if (!all.length) fail(`위젯 없음: ${find}`);
    const t = which === 'last' ? all[all.length - 1] : all[0];
    await wait(700);
    const [fresh] = (await widgetBoxes(find)).filter((b) => b.id === t.id);
    return { ...fresh, count: all.length };
  };

  // 편집기 오버레이가 hover 로 위젯을 잡은 뒤에야 우클릭 메뉴가 열린다.
  const rightClick = async (w) => {
    await page.mouse.move(w.x, w.y);
    await wait(400);
    await page.mouse.click(w.x, w.y, { button: 'right' });
    await wait(800);
  };

  // 우클릭 메뉴를 열고 항목이 보일 때까지 최대 3번 재시도한다.
  const openMenu = async (find, which, label) => {
    for (let i = 0; i < 3; i++) {
      const w = await pick(find, which);
      await rightClick(w);
      const ok = await page.getByText(label, { exact: true }).filter({ visible: true }).first()
        .waitFor({ timeout: 2500 }).then(() => true, () => false);
      if (ok) return;
      await page.keyboard.press('Escape');
      await wait(500);
    }
    fail(`메뉴를 열지 못함: ${label}`);
  };

  const menuClick = async (label) => {
    const el = page.getByText(label, { exact: true }).filter({ visible: true }).first();
    const box = await el.boundingBox();
    if (!box) fail(`메뉴 항목 없음: ${label}`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };

  if (['edit-text', 'copy-paste', 'delete'].includes(op.name)) await closePanel();

  if (op.name === 'edit-text') {
    // {find: 현재 문구(일부), text: 새 문구}
    const w = await pick(op.find, op.which);
    await page.mouse.dblclick(w.x, w.y);
    await wait(700);
    await page.mouse.click(w.x, w.y, { clickCount: 3 });
    await page.keyboard.type(op.text);
    await page.mouse.click(1565, 200); // 편집 종료(빈 영역)
    await wait(500);
    const now = await widgetBoxes(op.text);
    return { ok: now.length > 0, id: w.id };
  }

  const allIds = () => page.evaluate(() => [...new Set([...document.querySelectorAll('[id^=text_w]')].map((e) => e.id))]);

  if (op.name === 'copy-paste') {
    // {find}: 위젯을 복사해 같은 섹션 끝에 붙여넣는다. 새 위젯 ID 를 window.__kitCreated 에 기록한다.
    const ids0 = await allIds();
    await openMenu(op.find, 'first', '위젯 복사');
    await menuClick('위젯 복사');
    await wait(500);
    await openMenu(op.find, 'first', '위젯 붙여넣기');
    await menuClick('위젯 붙여넣기');
    await wait(1800);
    const added = (await allIds()).filter((id) => !ids0.includes(id));
    await page.evaluate((a) => { window.__kitCreated = [...(window.__kitCreated || []), ...a]; }, added);
    return { ok: added.length === 1, created: added[0] };
  }

  if (op.name === 'delete') {
    // {find, which?: 'last'}: 안전장치 — 이 세션에서 copy-paste 로 만든 위젯, 또는 문구가 'PoC'로 시작하는 위젯만 지운다.
    const w = await pick(op.find, op.which || 'last');
    const mine = await page.evaluate((id) => (window.__kitCreated || []).includes(id), w.id);
    const testText = /^PoC/.test(op.find);
    if (!mine && !testText) fail('삭제는 copy-paste 로 만든 위젯 또는 PoC… 문구 위젯만 허용한다');
    await openMenu(op.find, op.which || 'last', '삭제');
    await menuClick('삭제');
    await wait(500);
    await menuClick('확인');
    await wait(1500);
    const gone = !(await allIds()).includes(w.id);
    return { ok: gone, deleted: w.id };
  }

  if (op.name === 'goto-page') {
    // {title, index?}: 좌측 페이지 트리(design-mode-magnet 패널)에서 이름이 같은 항목을 연다. 패널이 닫혀 있으면 연다.
    const inPanel = async () => {
      const hit = [];
      for (const el of await page.getByText(op.title, { exact: true }).all()) {
        const magnet = await el.evaluate((e) => /design-mode-magnet/.test(String(e.className)));
        const box = await el.boundingBox();
        if (magnet && box && box.x >= 0 && box.x < 250) hit.push(el);
      }
      return hit;
    };
    let hits = await inPanel();
    if (!hits.length) { await page.mouse.click(24, 23); await wait(900); hits = await inPanel(); }
    const el = hits[op.index || 0];
    if (!el) fail(`페이지 없음: ${op.title}`);
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await wait(2500);
    // 상단 바(y<48) 가운데에 표시되는 현재 페이지 제목으로 이동을 확인한다.
    let shown = false;
    for (const t of await page.getByText(op.title, { exact: true }).all()) {
      const b = await t.boundingBox();
      if (b && b.y < 48 && b.x > 500 && b.x < 1100) shown = true;
    }
    return { ok: shown, matches: hits.length };
  }

  fail(`알 수 없는 op: ${op.name}`);
}
