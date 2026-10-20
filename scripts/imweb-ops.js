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

  // ---- 위젯 식별 -----------------------------------------------------------------------------
  // 위젯 ID 는 바깥 요소(w2026…)로 통일한다. 안쪽 요소는 text_w2026…, img_w2026… 형태다.
  const outerId = (id) => 'w' + String(id).replace(/^(?:[a-z]+_)?w/, '');
  const outerIds = () => page.evaluate(() => [...new Set([...document.querySelectorAll('.section_wrap [doz_type=widget]')].map((e) => e.id))]);
  const sectionOf = (id) => page.evaluate((id) => { const s = document.getElementById(id) && document.getElementById(id).closest('.section_wrap'); return s ? s.id : null; }, id);
  const remember = (ids) => page.evaluate((a) => { window.__kitCreated = [...new Set([...(window.__kitCreated || []), ...a])]; }, ids);
  const isMine = (id) => page.evaluate((id) => (window.__kitCreated || []).includes(id), outerId(id));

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

  // ID 로 위젯 중앙 좌표를 얻는다(스크롤해서 화면 가운데로).
  const boxById = async (id) => {
    await page.evaluate((id) => { const o = document.querySelector('#' + id + ' ._widget_overlay') || document.getElementById(id); o.scrollIntoView({ block: 'center' }); }, id);
    await wait(800);
    const b = await page.evaluate((id) => {
      const els = [...document.querySelectorAll('#' + id + ' ._widget_overlay'), ...document.querySelectorAll('#' + id)];
      const r = els.map((e) => e.getBoundingClientRect()).find((r) => r.width > 0 && r.height > 0);
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    }, id);
    if (!b) fail(`화면에 보이는 위젯 없음: ${id}`);
    return b;
  };

  // 편집기 오버레이가 hover 로 위젯을 잡은 뒤에야 우클릭 메뉴가 열린다.
  const rightClick = async (w) => {
    await page.mouse.move(w.x, w.y);
    await wait(400);
    await page.mouse.click(w.x, w.y, { button: 'right' });
    await wait(800);
  };
  const menuVisible = (label) => page.getByText(label, { exact: true }).filter({ visible: true }).first()
    .waitFor({ timeout: 2500 }).then(() => true, () => false);

  // 우클릭 메뉴를 열고 항목이 보일 때까지 최대 3번 재시도한다. locate() 는 매번 새 좌표를 돌려준다.
  const openMenuWith = async (locate, label) => {
    for (let i = 0; i < 3; i++) {
      await rightClick(await locate());
      if (await menuVisible(label)) return;
      await page.keyboard.press('Escape');
      await wait(500);
    }
    fail(`메뉴를 열지 못함: ${label}`);
  };
  const openMenu = (find, which, label) => openMenuWith(() => pick(find, which), label);
  const openMenuById = (id, label) => openMenuWith(() => boxById(id), label);

  const clickText = async (label) => {
    const el = page.getByText(label, { exact: true }).filter({ visible: true }).first();
    const box = await el.boundingBox();
    if (!box) fail(`화면에 항목 없음: ${label}`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const menuClick = clickText;

  // 대화상자의 확인 버튼까지 눌러 삭제한다. 호출 전에 삭제 허용 여부를 검사해야 한다.
  const deleteVia = async (open) => {
    await open();
    await menuClick('삭제');
    await wait(500);
    await menuClick('확인');
    await wait(1500);
  };

  // 같은 섹션 끝에 복사본을 붙인다. target 은 붙여넣기를 시도할 기준 위젯 ID 다.
  const copyPasteById = async (srcId, targetId) => {
    const ids0 = await outerIds();
    await openMenuById(srcId, '위젯 복사');
    await menuClick('위젯 복사');
    await wait(500);
    await openMenuById(targetId, '위젯 붙여넣기');
    await menuClick('위젯 붙여넣기');
    await wait(1800);
    return (await outerIds()).filter((id) => !ids0.includes(id));
  };

  if (['edit-text', 'copy-paste', 'delete', 'add-widget', 'set-button', 'set-image', 'gallery-info', 'gallery-set', 'gallery-add'].includes(op.name)) await closePanel();

  // ---- 텍스트 --------------------------------------------------------------------------------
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
    return { ok: now.length > 0, id: outerId(w.id) };
  }

  // ---- 복사·삭제 -----------------------------------------------------------------------------
  if (op.name === 'copy-paste') {
    // {find} 또는 {id}: 위젯을 복사해 같은 섹션 끝에 붙여넣는다. 새 위젯 ID 를 window.__kitCreated 에 기록한다.
    const src = op.id ? outerId(op.id) : outerId((await pick(op.find, 'first')).id);
    const added = await copyPasteById(src, src);
    await remember(added);
    return { ok: added.length === 1, created: added[0], section: added[0] && await sectionOf(added[0]) };
  }

  if (op.name === 'delete') {
    // {find, which?: 'last'} 또는 {id}. 안전장치 — 이 세션에서 만든 위젯 또는 문구가 'PoC'로 시작하는 위젯만 지운다.
    const id = op.id ? outerId(op.id) : outerId((await pick(op.find, op.which || 'last')).id);
    const testText = !op.id && /^PoC/.test(op.find);
    if (!(await isMine(id)) && !testText) fail('삭제는 이 세션에서 만든 위젯 또는 PoC… 문구 위젯만 허용한다');
    await deleteVia(() => (op.id ? openMenuById(id, '삭제') : openMenu(op.find, op.which || 'last', '삭제')));
    return { ok: !(await outerIds()).includes(id), deleted: id };
  }

  // ---- 위젯 추가(이미지·버튼·텍스트 등) ------------------------------------------------------
  if (op.name === 'add-widget') {
    // {type: 'image'|'button'|'text'|'hr', near: 같은 섹션에 있는 위젯의 문구 또는 ID}
    // 패널(+)로 추가하면 위치가 일정하지 않아, 목표 섹션이 아니면 복사→목표 섹션에 붙여넣기→원본 삭제로 옮긴다.
    const label = { image: '이미지', button: '버튼', text: '텍스트', hr: '가로선', gallery: '갤러리', board: '게시판' }[op.type];
    // 갤러리·게시판은 사이트 DB 와 연결된다. 복사하면 DB 가 복제될 수 있어 위치를 옮기지 않고 추가된 섹션을 그대로 반환한다.
    const isDb = ['gallery', 'board'].includes(op.type);
    if (!label) fail(`지원하지 않는 type: ${op.type}`);
    const anchor = /^w\d/.test(op.near || '') || /^[a-z]+_w\d/.test(op.near || '') ? outerId(op.near) : outerId((await pick(op.near, 'first')).id);
    const anchorSection = await sectionOf(anchor);
    if (!anchorSection) fail(`기준 위젯의 섹션을 찾지 못함: ${op.near}`);
    const ids0 = await outerIds();
    await boxById(anchor); // 기준 위젯이 화면 가운데에 오도록 스크롤
    let opened = false;
    for (let i = 0; i < 3 && !opened; i++) {
      // 메뉴 관리 툴팁이 + 버튼을 덮을 수 있어 마우스를 치우고 잠시 기다린다.
      await page.mouse.move(800, 400);
      await wait(600);
      await page.mouse.click(24, 73);
      opened = await page.getByPlaceholder('위젯 이름 검색').filter({ visible: true }).first().waitFor({ timeout: 3000 }).then(() => true, () => false);
    }
    if (!opened) fail('위젯 패널을 열지 못함');
    await clickText('디자인·DB 요소');
    await wait(900);
    await clickText(label);
    await wait(2500);
    const fresh = (await outerIds()).filter((id) => !ids0.includes(id));
    if (fresh.length !== 1) fail(`새 위젯이 ${fresh.length}개 생김(1개여야 함)`);
    let created = fresh[0];
    await remember([created]);
    let moved = false;
    if (!isDb && (await sectionOf(created)) !== anchorSection) {
      const copies = await copyPasteById(created, anchor);
      if (copies.length !== 1) fail('옮기기 실패: 붙여넣은 위젯이 1개가 아님');
      await remember(copies);
      await deleteVia(() => openMenuById(created, '삭제'));
      created = copies[0];
      moved = true;
    }
    const landed = await sectionOf(created);
    const firstSection = await page.evaluate((id) => { const s = document.getElementById(id).closest('.section_wrap'); return !!(s && s.className.includes('section_first')); }, created);
    return { ok: isDb ? true : landed === anchorSection, created, section: landed, wanted: anchorSection, firstSection, moved };
  }

  // ---- 버튼 ----------------------------------------------------------------------------------
  if (op.name === 'set-button') {
    // {id, text?, url?}: 버튼 문구와 클릭 시 이동할 URL 을 설정한다.
    const id = outerId(op.id);
    await openMenuById(id, '버튼 설정');
    await menuClick('버튼 설정');
    await wait(1500);
    await page.keyboard.press('Escape'); // 버튼 에디터 모달 닫기
    await wait(600);
    if (op.text != null) {
      const input = page.getByPlaceholder('버튼에 들어갈 문구 입력').filter({ visible: true }).first();
      await input.fill(op.text);
      await page.keyboard.press('Tab'); // 입력 확정
      await wait(800);
    }
    if (op.url != null) {
      // 패널 스크롤 위치에 따라 '직접 입력'이 화면 밖일 수 있어 먼저 보이게 한다.
      await page.getByText('직접 입력', { exact: true }).filter({ visible: true }).first().scrollIntoViewIfNeeded();
      await wait(400);
      await clickText('직접 입력');
      await wait(800);
      const url = page.getByPlaceholder('이동될 URL 주소 입력').filter({ visible: true }).first();
      await url.fill(op.url);
      await page.keyboard.press('Tab');
      await wait(800);
    }
    const shown = await page.evaluate((id) => [...document.querySelectorAll('#' + id + ' .btn')].map((e) => e.textContent.trim()), id);
    const urlNow = op.url != null ? await page.getByPlaceholder('이동될 URL 주소 입력').filter({ visible: true }).first().inputValue() : undefined;
    return { ok: (op.text == null || shown.includes(op.text)) && (op.url == null || urlNow === op.url), id, text: shown[0], url: urlNow };
  }

  // ---- 이미지 --------------------------------------------------------------------------------
  if (op.name === 'set-image') {
    // {id, file, phase}: 이미지 위젯의 이미지를 추가·교체한다. 파일 선택창은 CLI 가 모달로 가로채므로
    // imweb.mjs 가 phase 'open'(선택창 열기) → CLI upload → phase 'verify' 순서로 호출한다.
    const id = outerId(op.id);
    if (op.phase === 'verify') {
      await wait(3000);
      return { ok: await page.evaluate((id) => !!document.getElementById(id).querySelector('img'), id), id };
    }
    await openMenuById(id, '이미지 설정');
    await menuClick('이미지 설정');
    await wait(1500);
    const empty = await page.getByText('이미지를 추가해 주세요', { exact: true }).filter({ visible: true }).count();
    if (empty) {
      await page.mouse.click(1428, 255); // 빈 이미지 상자
      await wait(900);
      await menuClick('이미지 추가');
    } else {
      await page.mouse.move(1428, 255); // 썸네일 hover 시 연필 버튼이 나타난다
      await wait(500);
      await page.mouse.click(1407, 254);
      await wait(900);
      await menuClick('이미지 변경');
    }
    return { opened: true, id, replaced: !empty };
  }

  // ---- 갤러리(사이트 DB 와 연결됨) ----------------------------------------------------------
  // 갤러리 위젯의 이미지는 사이트 갤러리 DB 에 저장되고, 디자인을 게시하기 전에도 서버에 즉시 반영된다.
  // 기존 갤러리에 연결된 위젯을 고르지 않도록, 연동 이름이 '이름 없는 갤러리#N'(새로 만든 것)이거나
  // POC- 로 시작할 때만 변경 동작을 허용한다.
  const GALLERY_ITEM = 'div.item.ui-state-default[class*="_item_g"]';
  const openGallery = async (id) => {
    await openMenuById(id, '갤러리 설정');
    await menuClick('갤러리 설정');
    await page.locator(GALLERY_ITEM + ', .prev-add-btn').first().waitFor({ timeout: 8000 });
    const name = await page.locator('input._name').filter({ visible: true }).first().inputValue();
    return name;
  };
  const closeGallery = async () => {
    // 갤러리 설정창의 X 는 목록 줄 높이에 따라 y 가 달라(빈 갤러리 100, 이미지 있음 71) 둘 다 누른다.
    for (const y of [71, 100]) {
      if (!(await page.locator('input._name').filter({ visible: true }).count())) break;
      await page.mouse.click(1221, y);
      await wait(700);
    }
  };
  const guardGallery = (name) => {
    if (!/^(이름 없는 갤러리#d+|POC-)/.test(name)) fail(`안전장치: 갤러리 '${name}' 는 이 도구가 만든 것이 아닌 것 같아 변경하지 않는다`);
  };

  if (op.name === 'gallery-info') {
    // {id}: 연동 갤러리 이름과 이미지 개수를 읽는다(변경 없음).
    const id = outerId(op.id);
    const name = await openGallery(id);
    const items = await page.locator(GALLERY_ITEM).count();
    await closeGallery();
    return { ok: true, id, name, items, safeToEdit: /^(이름 없는 갤러리#d+|POC-)/.test(name) };
  }

  if (op.name === 'gallery-set') {
    // {id, name?, add?: [파일...], replace?: [{index, file}], remove?: [index...], title?, body?}
    // index 는 0부터이며 화면 목록 순서다. 새 이미지는 목록 맨 앞에 들어간다. 삭제는 큰 번호부터 처리한다.
    const id = outerId(op.id);
    const name = await openGallery(id);
    guardGallery(name);
    const sel = page.locator(GALLERY_ITEM);
    const before = await sel.count();
    const done = {};
    for (const r of (op.replace || [])) {
      await sel.nth(r.index).locator('.btn_update_image input[type=file]').setInputFiles(r.file);
      await wait(3500);
    }
    done.replaced = (op.replace || []).length;
    for (const i of [...(op.remove || [])].sort((a, b) => b - a)) {
      await sel.nth(i).hover();
      await wait(300);
      await sel.nth(i).locator('i.zmdi-close-circle-o').click();
      await wait(1200);
    }
    done.removed = (op.remove || []).length;
    if (op.name_new != null) {
      const input = page.locator('input._name').filter({ visible: true }).first();
      await input.fill(op.name_new);
      await page.keyboard.press('Tab');
    }
    if (op.title != null || op.body != null) {
      await sel.first().click();
      await wait(500);
      if (op.title != null) { await page.locator('input._subject').filter({ visible: true }).first().fill(op.title); await page.keyboard.press('Tab'); }
      if (op.body != null) { await page.locator('input._body').filter({ visible: true }).first().fill(op.body); await page.keyboard.press('Tab'); }
    }
    const after = await sel.count();
    const needUpload = (op.add || []).length;
    await closeGallery();
    return { ok: true, id, name, before, after, replaced: done.replaced, removed: done.removed, addPending: needUpload, note: needUpload ? "추가는 gallery-add 로 한다(선택창이 필요해 imweb.mjs 가 처리)" : undefined };
  }

  if (op.name === 'gallery-add') {
    // {id, phase}: imweb.mjs 가 phase 'open' → CLI upload → 'verify' 로 호출한다.
    const id = outerId(op.id);
    if (op.phase === 'verify') {
      await wait(3500);
      const items = await page.locator(GALLERY_ITEM).count();
      await closeGallery();
      return { ok: items > (op.before || 0), id, items };
    }
    const name = await openGallery(id);
    guardGallery(name);
    const before = await page.locator(GALLERY_ITEM).count();
    await page.evaluate((b) => { window.__galleryBefore = b; }, before);
    await page.getByText('이미지, 동영상 추가').filter({ visible: true }).first().hover();
    await wait(500);
    await page.getByText('이미지, 동영상 추가').filter({ visible: true }).first().click();
    await wait(700);
    await menuClick('이미지 추가');
    return { opened: true, id, name, before };
  }

  // ---- 페이지 속성(SEO·옵션) -----------------------------------------------------------------
  if (op.name === 'current-page') {
    // 상단 바 가운데(x≈788, y≈23)의 버튼 글자가 현재 페이지(메뉴) 이름이다. Shadow DOM 안이라 elementFromPoint 를 따라 들어간다.
    const title = await page.evaluate(() => {
      const find = (root, x, y) => { const e = root.elementFromPoint(x, y); return e && e.shadowRoot ? find(e.shadowRoot, x, y) || e : e; };
      const e = find(document, 788, 23);
      return e ? (e.textContent || '').trim().slice(0, 60) : null;
    });
    return { ok: !!title, title };
  }

  if (op.name === 'page-settings') {
    // {title: 트리에서 보이는 메뉴명, set?: {page_title, description, hidden, noindex, ...}}  set 이 없으면 읽기만 한다.
    const treeOpen = await panelOpen();
    if (!treeOpen) { await page.mouse.click(24, 23); await wait(900); }
    const findTreeItem = async () => {
      for (const e of await page.getByText(op.title, { exact: true }).all()) {
        const m = await e.evaluate((x) => /design-mode-magnet/.test(String(x.className))).catch(() => false);
        if (!m) continue;
        await e.scrollIntoViewIfNeeded().catch(() => {});
        const b = await e.boundingBox();
        if (b && b.x >= 0 && b.x < 250 && b.y > 48 && b.y < 880) return b;
      }
      return null;
    };
    let box = await findTreeItem();
    if (!box) { await wait(500); box = await findTreeItem(); }
    if (!box) fail(`트리에 없음: ${op.title}`);
    const cy = box.y + box.height / 2;
    // ⋮ 메뉴는 토글이라 이미 열려 있으면 닫힌다. 열린 메뉴가 보이면 누르지 않고, 안 열리면 최대 3번 시도한다.
    let settingsBox = null;
    const findSettings = async () => {
      for (const e of await page.getByText('설정', { exact: true }).all()) {
        const b = await e.boundingBox();
        if (b && b.x > 180 && b.x < 330 && b.y > cy - 20) return b;
      }
      return null;
    };
    for (let i = 0; i < 3 && !settingsBox; i++) {
      settingsBox = await findSettings();
      if (settingsBox) break;
      await page.mouse.move(box.x + 60, cy);
      await wait(500);
      await page.mouse.click(200, cy);
      await wait(900);
    }
    if (!settingsBox) fail('설정 메뉴를 열지 못함');
    await page.mouse.click(settingsBox.x + settingsBox.width / 2, settingsBox.y + settingsBox.height / 2);
    await page.locator('#cocoaModal input._page_title').waitFor({ timeout: 8000 });
    // 옵션 체크박스는 순서가 바뀔 수 있어 라벨 문구로 찾는다(정확히 일치).
    const LABELS = { hidden: '메뉴 숨김', top_hidden: '상단 숨김', bottom_hidden: '하단 숨김', repeat_hidden: '반복 섹션 숨김', first_child: '접근시 첫 번째 하위 메뉴로 이동', no_pulldown: '풀다운 메뉴 사용안함', noindex: '이 페이지 검색엔진 차단' };
    const checks = Object.keys(LABELS);
    const checkbox = (key) => page.locator('#cocoaModal label').filter({ hasText: new RegExp('^\\s*' + LABELS[key] + '\\s*$') }).locator('input[type=checkbox]').first();
    const read = () => page.evaluate(() => {
      const val = (c) => (document.querySelector('#cocoaModal input.' + c) || {}).value;
      return { name: val('_name'), url: val('_url'), page_title: val('_page_title'), description: val('_description') };
    }).then(async (base) => { const options = {}; for (const key of checks) options[key] = await checkbox(key).isChecked().catch(() => null); return { ...base, options }; });
    const before = await read();
    if (op.set) {
      if (op.set.page_title != null) { await page.locator('#cocoaModal input._page_title').fill(op.set.page_title); await page.keyboard.press('Tab'); }
      if (op.set.description != null) { await page.locator('#cocoaModal input._description').fill(op.set.description); await page.keyboard.press('Tab'); }
      for (const [i, key] of checks.entries()) {
        if (op.set[key] == null) continue;
        // 체크박스는 보이지 않는 래퍼 때문에 클릭이 막히는 경우가 있어 라벨을 눌러 토글하고, 안 바뀌면 force 로 누른다.
        const cb = checkbox(key);
        const want = !!op.set[key];
        if ((await cb.isChecked()) !== want) {
          // 체크박스 입력은 화면에 보이지 않으므로 보이는 라벨 글자를 눌러 토글한다.
          await page.locator('#cocoaModal').getByText(LABELS[key], { exact: true }).first().click({ timeout: 5000 }).catch(() => {});
          await wait(400);
        }
        if ((await cb.isChecked()) !== want) fail(`옵션을 바꾸지 못함: ${key}`);
      }
    }
    const after = await read();
    await page.mouse.click(1046, 54); // 닫기
    await wait(800);
    return { ok: true, before, after: op.set ? after : undefined, checkOrder: checks };
  }

  // ---- 페이지 이동 ---------------------------------------------------------------------------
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
    // 패널이 닫혀 있으면 연다. 툴팁 때문에 한 번에 안 열릴 수 있어 마우스를 치우고 최대 3번 시도한다.
    for (let i = 0; i < 3 && !hits.length; i++) {
      await page.mouse.move(800, 400);
      await wait(500);
      await page.mouse.click(24, 23);
      await wait(1000);
      hits = await inPanel();
    }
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
