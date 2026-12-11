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

  // 현재 편집 화면. body 클래스 device_type_pc | device_type_m
  const currentDevice = () => page.evaluate(() => (document.body.className.match(/device_type_(pc|m)\b/) || [])[1] === 'm' ? 'mobile' : 'pc');
  // 상단 가운데의 현재 페이지 이름은 열린 Shadow DOM 안에 있다.
  const currentPageTitle = () => page.evaluate(() => {
    const find = (root, x, y) => { const e = root.elementFromPoint(x, y); return e && e.shadowRoot ? find(e.shadowRoot, x, y) || e : e; };
    const e = find(document, 788, 23);
    return e ? (e.textContent || '').trim().slice(0, 60) : null;
  });

  // 설정 모달의 X(상단 y 30~170, 가운데 영역의 bt-times 아이콘)를 눌러 닫는다. Escape 로는 안 닫힌다. 우측 설정 패널은 x>1500 이라 제외한다.
  const closeModal = async () => {
    const x = await page.evaluate(() => { const c = [...document.querySelectorAll('i.bt-times')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.y > 30 && r.y < 170 && r.x > 400 && r.x < 1400).sort((a, b) => a.y - b.y)[0]; return c && { x: c.x + c.width / 2, y: c.y + c.height / 2 }; });
    if (x) { await page.mouse.click(x.x, x.y); await wait(700); }
  };

  // ---- 위젯 식별 -----------------------------------------------------------------------------
  // 위젯 ID 는 바깥 요소(w2026…)로 통일한다. 안쪽 요소는 text_w2026…, img_w2026… 형태다.
  const outerId = (id) => 'w' + String(id).replace(/^(?:[a-z]+_)?w/, '');
  const outerIds = () => page.evaluate(() => [...new Set([...document.querySelectorAll('.section_wrap [doz_type=widget]')].map((e) => e.id))]);
  const sectionOf = (id) => page.evaluate((id) => { const s = document.getElementById(id) && document.getElementById(id).closest('.section_wrap'); return s ? s.id : null; }, id);
  // 이 도구가 만든 위젯·섹션 ID 기록. 화면 전환·새로고침으로 window 값이 사라져도 localStorage 에 남겨 같은 편집기에서 계속 쓴다.
  const remember = (ids) => page.evaluate((a) => {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem('kitCreated') || '[]'); } catch (e) { /* 저장소를 못 쓰면 window 값만 쓴다 */ }
    window.__kitCreated = [...new Set([...(window.__kitCreated || []), ...saved, ...a])];
    try { localStorage.setItem('kitCreated', JSON.stringify(window.__kitCreated)); } catch (e) { /* 무시 */ }
  }, ids);
  const isMine = (id) => page.evaluate((id) => {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem('kitCreated') || '[]'); } catch (e) { /* 무시 */ }
    return (window.__kitCreated || []).includes(id) || saved.includes(id);
  }, outerId(id));

  // 위젯(text_w…)을 포함 문구로 찾는다. 반복(헤더·푸터 등 공통) 섹션의 위젯은 제외한다.
  const widgetBoxes = (find) => page.evaluate((find) => {
    const isShared = (e) => !!e.closest('.section_wrap[doz_header_repeat=Y], .section_wrap[doz_footer_repeat=Y]'); // 반복(공통) 섹션만 제외한다. 새 페이지의 첫 섹션은 그 페이지의 것이다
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

  const isMac = await page.evaluate(() => /Mac/i.test(navigator.platform));

  // 위젯을 더블클릭해 텍스트 편집 상태로 만든다. 위젯이 화면 가장자리에 있으면 안 들어갈 때가 있어 편집 영역이 뜰 때까지 다시 스크롤해 최대 3번 시도한다.
  const enterEdit = async (id) => {
    const editing = () => page.evaluate((id) => !![...document.getElementById(id).querySelectorAll('[contenteditable=true]')].find((x) => x.getBoundingClientRect().width > 0), id);
    for (let i = 0; i < 3; i++) {
      const b = await boxById(id);
      await page.mouse.dblclick(b.x, b.y);
      await wait(900);
      if (await editing()) return;
      await page.mouse.click(70, 600);
      await wait(500);
    }
    fail('편집 상태로 들어가지 못함: ' + id);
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

  if (['edit-text', 'edit-para', 'edit-html', 'edit-style','copy-paste', 'delete', 'add-widget', 'db-rename', 'widget-probe', 'db-permission', 'section-menu', 'widget-clip', 'add-block', 'widget-field', 'set-button', 'set-button-style', 'set-image','gallery-info', 'gallery-set', 'gallery-move', 'gallery-add'].includes(op.name)) await closePanel();

  // ---- 텍스트 --------------------------------------------------------------------------------
  if (op.name === 'edit-text') {
    // {find: 현재 문구(일부), text: 새 문구}
    const w = await pick(op.find, op.which);
    const id = outerId(w.id);
    await enterEdit(id);
    await page.keyboard.press('ControlOrMeta+a'); // 문단이 여러 개여도 전체를 선택한다(3번 클릭은 한 문단만 선택). 맥에서 Control+a 는 전체 선택이 아니다
    if (op.text == null) return { ok: true, id, editing: true }; // text 를 생략하면 문구는 두고 편집 상태(전체 선택)로 멈춘다. 툴바를 읽고 누를 때 쓴
    await page.keyboard.type(op.text);
    await page.mouse.click(70, 600); // 편집 종료(왼쪽 여백의 빈 영역. 오른쪽 가장자리에는 섹션 반복 설정 아이콘이 있어 누르면 안 된다)
    // 위젯 내용 전체가 새 문구와 같아졌는지 확인한다(화면에 새 문구가 있는지만 보면 일부만 바뀐 것도 성공으로 보인다). 반영이 늦을 수 있어 최대 4초 기다린다.
    const squash = (t) => String(t).replace(/\s+/g, '');
    let actual = '';
    for (let k = 0; k < 8; k++) {
      await wait(500);
      actual = await page.evaluate((id) => { const e = document.getElementById('f-contents-' + id) || document.querySelector('#' + id + ' .edit-mode-text'); return e ? e.textContent : ''; }, id);
      if (squash(actual) === squash(op.text)) return { ok: true, id };
    }
    fail(`위젯 내용이 새 문구와 다르다: ${actual.replace(/\s+/g, ' ').trim().slice(0, 80)}`);
  }

  // 텍스트 위젯의 내용을 HTML 로 통째로 바꾼다(표·이미지·인라인 스타일). 텍스트·이미지를 편집기에서 계속 고칠 수 있는 형태로 만들 때 쓴다.
  if (op.name === 'edit-html') {
    // {id:'w…', html:'<table>…</table>'}: 위젯을 편집 상태로 열어 편집 영역 내용을 html 로 바꾸고 편집을 끝낸다.
    // {id:'w…', replace:[{from:'20261020/a.jpg', to:'20261021/b.jpg'}], all?:true}: 기존 HTML 에서 문자열만 바꾼다. 각 from 이 정확히 1번 나와야 하며(all:true 면 1번 이상) 아니면 아무것도 바꾸지 않고 실패한다.
    if (!op.id || (op.html == null && !op.replace)) fail('id 와 html 또는 replace 가 필요하다');
    if (op.html != null && op.replace) fail('html 과 replace 는 함께 쓰지 않는다');
    if (op.replace && !op.replace.every((r) => r && r.from && r.to != null)) fail('replace 항목에는 from, to 가 필요하다');
    const id = outerId(op.id);
    await enterEdit(id);
    const done = await page.evaluate(({ id, html, replace, all }) => {
      const w = document.getElementById(id);
      const el = [...w.querySelectorAll('.fr-element[contenteditable=true], [contenteditable=true]')].find((e) => e.getBoundingClientRect().width > 0);
      if (!el) return { error: '편집 영역을 찾지 못함' };
      let next = html;
      if (replace) {
        next = el.innerHTML;
        for (const r of replace) {
          const n = next.split(r.from).length - 1;
          if (n === 0 || (n > 1 && !all)) return { error: `replace 일치 ${n}건(${all ? '1건 이상' : '정확히 1건'} 필요): ${r.from}` };
          next = next.split(r.from).join(r.to);
        }
      }
      el.focus();
      el.innerHTML = next;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      return { ok: true };
    }, { id, html: op.html, replace: op.replace, all: op.all === true });
    if (!done.ok) { await page.mouse.click(70, 600); fail(done.error); }
    await wait(500);
    await page.mouse.click(70, 600); // 편집 종료(왼쪽 여백)
    await wait(800);
    const info = await page.evaluate((id) => { const t = document.getElementById(id).querySelector('.edit-mode-text'); return t ? { tables: t.querySelectorAll('table').length, imgs: t.querySelectorAll('img').length, text: t.innerText.replace(/\s+/g, ' ').slice(0, 80) } : null; }, id);
    return { ok: !!info, id, ...info };
  }

  // 문단 하나만 바꾼다(글자 크기·색·굵기 같은 문단 스타일을 유지한다). edit-text 는 위젯 전체를 교체해 여러 스타일이 하나로 합쳐진다.
  if (op.name === 'edit-para') {
    // {id:'w…', from:'현재 문단 글(일부)', to:'새 글'}: 위젯을 편집 상태로 열고 from 이 들어 있는 문단을 3번 클릭으로 골라 to 로 바꾼다.
    if (!op.id || op.from == null || op.to == null) fail('id, from, to 가 필요하다');
    const id = outerId(op.id);
    await enterEdit(id);
    const pt = await page.evaluate(({ id, from }) => {
      const w = document.getElementById(id);
      const ps = [...w.querySelectorAll('[contenteditable=true] p, .fr-element p')].filter((p) => p.getBoundingClientRect().width > 0 && p.textContent.includes(from));
      if (!ps.length) return null;
      const rg = document.createRange();
      rg.selectNodeContents(ps[0]);
      const r = rg.getClientRects()[0] || ps[0].getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, { id, from: op.from });
    if (!pt) { await page.mouse.click(70, 600); fail('편집 상태에서 문단을 찾지 못함: ' + op.from); }
    if (op.through_end === true) {
      // 이 문단부터 위젯 끝까지 선택해 to 로 바꾼다(뒤따르는 문단을 한 번에 지운다).
      await page.mouse.click(pt.x, pt.y);
      await page.keyboard.press('Home');
      await page.keyboard.press(isMac ? 'Meta+Shift+ArrowDown' : 'Control+Shift+End'); // 맥에서는 Control+Shift+End 가 문서 끝 선택이 아니다
      await wait(200);
      await page.keyboard.type(op.to);
      await page.mouse.click(70, 600);
      await wait(600);
      const paras2 = await page.evaluate((id) => [...document.getElementById(id).querySelectorAll('.edit-mode-text p')].map((p) => p.textContent.trim() || (p.querySelector('img') ? '[IMG]' : '[blank]')), id);
      return { ok: true, id, paras: paras2 };
    }
    await page.mouse.click(pt.x, pt.y, { clickCount: 3 });
    await wait(300);
    // 3번 클릭 선택은 다음 문단 첫머리까지 걸칠 수 있다(그대로 쓰면 두 문단이 합쳐진다). 선택 끝이 대상 문단 밖이면 한 글자 줄인다.
    const spill = await page.evaluate(({ id, from }) => {
      const w = document.getElementById(id);
      const p = [...w.querySelectorAll('[contenteditable=true] p, .fr-element p')].find((e) => e.getBoundingClientRect().width > 0 && e.textContent.includes(from));
      const sel = getSelection();
      return !!(p && sel.focusNode && !p.contains(sel.focusNode));
    }, { id, from: op.from });
    if (spill) await page.keyboard.press('Shift+ArrowLeft');
    if (op.to === '') await page.keyboard.press('Backspace'); else await page.keyboard.type(op.to);
    await page.mouse.click(70, 600); // 편집 종료(왼쪽 여백)
    // 편집용 사본에 반영되기까지 시간이 걸려 바로 읽으면 옛 문단이 보인다. 최대 4초 기다린다.
    let paras = [];
    for (let k = 0; k < 8; k++) {
      await wait(500);
      paras = await page.evaluate((id) => [...document.getElementById(id).querySelectorAll('.edit-mode-text p')].map((p) => p.textContent.trim() || (p.querySelector('img') ? '[IMG]' : '[blank]')), id);
      if (op.to === '' || paras.some((t) => t.includes(op.to))) break;
    }
    return { ok: paras.some((t) => t.includes(op.to)) || op.to === '', id, paras };
  }

  // 문단의 서식(정렬·글자 크기·색·굵게)만 바꾼다. 글과 다른 서식은 그대로 둔다.
  if (op.name === 'edit-style') {
    // {id:'w…', find?:'문단 글(일부)', align?:'left|center|right|justify', size?: px, color?:'#rrggbb', bold?: true|false}
    // find 를 빼면 위젯의 모든 문단에 적용한다.
    if (!op.id) fail('id 가 필요하다');
    if ([op.align, op.size, op.color, op.bold].every((v) => v == null)) fail('align, size, color, bold 중 하나가 필요하다');
    if (op.align != null && !['left', 'center', 'right', 'justify'].includes(op.align)) fail('align 은 left|center|right|justify');
    if (op.size != null && !(Number.isFinite(op.size) && op.size >= 8 && op.size <= 200)) fail('size 는 8~200 사이 숫자(px)다');
    if (op.color != null && !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(op.color)) fail('color 는 #rgb 또는 #rrggbb 다');
    if (op.bold != null && typeof op.bold !== 'boolean') fail('bold 는 true 또는 false 다');
    const id = outerId(op.id);
    await enterEdit(id);
    const done = await page.evaluate(({ id, find, align, size, color, bold }) => {
      const el = [...document.getElementById(id).querySelectorAll('.fr-element[contenteditable=true], [contenteditable=true]')].find((e) => e.getBoundingClientRect().width > 0);
      if (!el) return { error: '편집 영역을 찾지 못함' };
      const blocks = [...el.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li')].filter((p) => p.textContent.trim() && (!find || p.textContent.includes(find)));
      if (!blocks.length) return { error: '문단을 찾지 못함: ' + (find || '(글이 있는 문단 없음)') };
      for (const p of blocks) {
        if (align) p.style.textAlign = align;
        const props = [size != null && ['font-size', size + 'px'], color != null && ['color', color], bold != null && ['font-weight', bold ? '700' : '400']].filter(Boolean);
        if (!props.length) continue;
        // 안쪽 요소에 남은 같은 속성과 굵게 태그는 바깥 값을 덮으므로 먼저 지운다.
        for (const e of p.querySelectorAll('*')) for (const [name] of props) e.style.removeProperty(name);
        if (bold != null) for (const b of [...p.querySelectorAll('strong,b')]) b.replaceWith(...b.childNodes);
        let span = p.childNodes.length === 1 && p.firstElementChild && p.firstElementChild.tagName === 'SPAN' ? p.firstElementChild : null;
        if (!span) { span = document.createElement('span'); span.append(...p.childNodes); p.append(span); }
        for (const [name, value] of props) span.style.setProperty(name, value);
      }
      el.focus();
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      return { ok: true, count: blocks.length };
    }, { id, find: op.find, align: op.align, size: op.size, color: op.color, bold: op.bold });
    await wait(500);
    await page.mouse.click(70, 600); // 편집 종료(왼쪽 여백)
    if (!done.ok) fail(done.error);
    // 편집이 끝난 화면에서 실제로 보이는 값을 읽어 확인한다.
    let styles = [];
    for (let k = 0; k < 8; k++) {
      await wait(500);
      styles = await page.evaluate(({ id, find }) => [...document.getElementById(id).querySelectorAll('.edit-mode-text :is(p,h1,h2,h3,h4,h5,h6,li)')]
        .filter((p) => p.textContent.trim() && (!find || p.textContent.includes(find)))
        .map((p) => { const t = p.querySelector('span') || p; const c = getComputedStyle(t); const hex = '#' + c.color.match(/\d+/g).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join(''); return { align: getComputedStyle(p).textAlign, size: parseFloat(c.fontSize), color: hex, bold: Number(c.fontWeight) >= 600 }; }), { id, find: op.find });
      const full = (c) => (c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c).toLowerCase();
      if (styles.length === done.count && styles.every((s) => (op.align == null || s.align === op.align) && (op.size == null || s.size === op.size) && (op.color == null || s.color === full(op.color)) && (op.bold == null || s.bold === op.bold))) return { ok: true, id, count: done.count, style: styles[0] };
    }
    fail('서식이 반영되지 않았다: ' + JSON.stringify(styles[0] || null));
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
  const GALLERY_ITEM = 'div.item.ui-state-default[class*="_item_g"]';
  const openGallery = async (id) => {
    await openMenuById(id, '갤러리 설정');
    await menuClick('갤러리 설정');
    await wait(800);
    // 설정창은 마지막에 본 탭('디자인')으로 열릴 수 있어 이미지 목록이 있는 '갤러리 설정' 탭으로 돌린다
    const tab = page.getByText('갤러리 설정', { exact: true }).filter({ visible: true }).first();
    if (await tab.count()) { const b = await tab.boundingBox(); if (b && b.y < 120) { await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await wait(600); } }
    await page.locator(GALLERY_ITEM + ', .prev-add-btn, input._name').filter({ visible: true }).first().waitFor({ timeout: 8000 });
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
  if (op.name === 'add-widget') {
    // {type: 'image'|'button'|'text'|'hr', near: 같은 섹션에 있는 위젯의 문구 또는 ID}
    // 패널(+)로 추가하면 위치가 일정하지 않아, 목표 섹션이 아니면 복사→목표 섹션에 붙여넣기→원본 삭제로 옮긴다.
    const label = op.label || { image: '이미지', button: '버튼', text: '텍스트', hr: '가로선', gallery: '갤러리', board: '게시판' }[op.type];
    // 갤러리·게시판은 사이트 DB 와 연결된다. 복사하면 DB 가 복제될 수 있어 위치를 옮기지 않고 추가된 섹션을 그대로 반환한다.
    const isDb = ['gallery', 'board'].includes(op.type);
    if (!label) fail(`지원하지 않는 type: ${op.type} (패널의 위젯 이름을 label 로 줄 수 있다)`);
    // op.section: 위젯이 없는 빈 섹션에 추가할 때 섹션 ID 를 준다(위젯 종류 무관). 그 섹션을 화면 가운데에 두고 눌러 선택한 뒤 패널을 연다.
    // near·section 이 없고 새 페이지처럼 섹션이 하나도 없으면 화면 가운데의 '위젯 또는 섹션을 추가해주세요' + 버튼으로 첫 위젯을 넣는다.
    const emptyHint = op.section || op.near ? null : await page.getByText('위젯 또는 섹션을 추가해주세요.').filter({ visible: true }).first().boundingBox().catch(() => null);
    if (!op.section && !op.near && !emptyHint) fail('near(같은 섹션의 위젯) 또는 section(빈 섹션 ID)이 필요하다');
    const anchor = op.section || emptyHint ? null : /^w\d/.test(op.near || '') || /^[a-z]+_w\d/.test(op.near || '') ? outerId(op.near) : outerId((await pick(op.near, 'first')).id);
    const anchorSection = op.section || (anchor ? await sectionOf(anchor) : null);
    if (!anchorSection && !emptyHint) fail(`기준 위젯의 섹션을 찾지 못함: ${op.near}`);
    const ids0 = await outerIds();
    if (op.section) {
      const pt = await page.evaluate((id) => { const e = document.getElementById(id); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 60) }; }, op.section);
      if (!pt) fail('섹션 없음: ' + op.section);
      await wait(800);
      await page.mouse.click(pt.x, pt.y);
      await wait(500);
    } else if (emptyHint) {
      await page.mouse.click(emptyHint.x + emptyHint.width / 2, emptyHint.y - 45); // 안내 문구 위의 + 버튼
      await wait(800);
    } else await boxById(anchor); // 기준 위젯이 화면 가운데에 오도록 스크롤
    let opened = false;
    for (let i = 0; i < 3 && !opened; i++) {
      // 메뉴 관리 툴팁이 + 버튼을 덮을 수 있어 마우스를 치우고 잠시 기다린다.
      await page.mouse.move(800, 400);
      await wait(600);
      if (!emptyHint) await page.mouse.click(24, 73); // 빈 페이지는 위의 + 버튼이 이미 패널을 연다
      // PC 패널은 검색창, 모바일 패널은 위젯 이름('갤러리')으로 열린 것을 확인한다.
      opened = await page.locator('input[placeholder="위젯 이름 검색"], :text-is("갤러리")').filter({ visible: true }).first().waitFor({ timeout: 3000 }).then(() => true, () => false);
    }
    if (!opened) fail('위젯 패널을 열지 못함');
    const onMobile = (await currentDevice()) === 'mobile'; // 모바일 패널은 탭 없이 위젯 목록만 있다
    if (!onMobile && !(await page.getByText('가로선', { exact: true }).filter({ visible: true }).count())) { await clickText('디자인·DB 요소'); await wait(900); } // 이미 열려 있으면 다시 누르지 않는다(토글처럼 목록이 사라진다)
    // 같은 이름이 설정창·툴바에도 있을 수 있어 패널 본문(오른쪽 목록 영역)에 있는 항목만 누른다.
    const items = await page.getByText(label, { exact: true }).filter({ visible: true }).all();
    let target = null;
    for (const it of items) { const bb = await it.boundingBox(); if (bb && (onMobile ? (bb.x > 400 && bb.x < 1400 && bb.y > 150 && bb.y < 760) : (bb.x > 520 && bb.x < 1400 && bb.y > 150 && bb.y < 760))) { target = bb; break; } }
    if (!target) fail('패널에서 위젯 항목을 찾지 못함: ' + label);
    await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    let fresh = [];
    for (let k = 0; k < 8 && !fresh.length; k++) { await wait(1000); fresh = (await outerIds()).filter((id) => !ids0.includes(id)); } // 추가 반영이 늦을 수 있어 최대 8초 기다린다
    if (fresh.length !== 1) fail(`새 위젯이 ${fresh.length}개 생김(1개여야 함)`);
    let created = fresh[0];
    await remember([created]);
    let moved = false;
    if (!isDb && !onMobile && anchor && (await sectionOf(created)) !== anchorSection) {
      const copies = await copyPasteById(created, anchor);
      if (copies.length !== 1) fail('옮기기 실패: 붙여넣은 위젯이 1개가 아님');
      await remember(copies);
      await deleteVia(() => openMenuById(created, '삭제'));
      created = copies[0];
      moved = true;
    }
    let dbName;
    if (op.type === 'gallery') {
      // 새 갤러리는 즉시 '!POC-' 이름으로 바꾼다. 이름은 op.dbName(!POC- 로 시작) 또는 자동 생성.
      dbName = op.dbName || '!POC-갤러리-' + created.slice(1, 15);
      if (!dbName.startsWith('!POC-')) fail('dbName 은 !POC- 로 시작해야 한다');
      const cur = await openGallery(created);
      if (!/^이름 없는 갤러리#\d+$/.test(cur)) fail('새 갤러리가 아니다: ' + cur);
      await page.locator('input._name').filter({ visible: true }).first().fill(dbName);
      await page.keyboard.press('Tab');
      await wait(800);
      await closeGallery();
    }
    const landed = await sectionOf(created);
    const firstSection = await page.evaluate((id) => { const s = document.getElementById(id).closest('.section_wrap'); return !!(s && s.className.includes('section_first')); }, created);
    return { ok: isDb || onMobile || emptyHint ? true : landed === anchorSection, dbName, created, section: landed, wanted: anchorSection, firstSection, moved };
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

  if (op.name === 'set-button-style') {
    // {id, style?:'normal|sub|custom', text_color?, bg_color?, border_color?: '#rrggbb'(custom 의 기본 상태), size?:'small|medium|large', align?:'left|center|right'}
    // 위젯의 값만 바꾼다. '버튼 추가·관리'와 공통 디자인 설정(일반·보조 버튼 모양)은 건드리지 않는다.
    const STYLE = { normal: '일반', sub: '보조', custom: '커스텀' };
    const SIZE = { small: '작게', medium: '중간', large: '크게' };
    const ALIGN = { left: '왼쪽', center: '가운데', right: '오른쪽' };
    const COLORS = { text_color: '텍스트 컬러', bg_color: '배경 컬러', border_color: '테두리 컬러' };
    const colors = Object.keys(COLORS).filter((k) => op[k] != null);
    for (const [key, map] of [['style', STYLE], ['size', SIZE], ['align', ALIGN]]) if (op[key] != null && !map[op[key]]) fail(`${key} 는 ${Object.keys(map).join('|')}`);
    if (colors.some((k) => !/^#[0-9a-f]{6}$/i.test(op[k]))) fail('색은 #rrggbb 다');
    if (colors.length && op.style != null && op.style !== 'custom') fail('색은 custom 스타일에서만 바꾼다');
    if (!op.id || (!colors.length && op.style == null && op.size == null && op.align == null)) fail('id 와 style, 색, size, align 중 하나가 필요하다');
    const id = outerId(op.id);
    await openMenuById(id, '버튼 설정');
    await menuClick('버튼 설정');
    await wait(1500);
    await page.keyboard.press('Escape'); // 버튼 에디터 모달 닫기
    await wait(600);
    const shown = (text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
    const press = async (text) => {
      const el = shown(text);
      if (!(await el.count())) fail('설정 항목 없음: ' + text);
      await el.scrollIntoViewIfNeeded();
      await wait(300);
      await el.click();
      await wait(800);
    };
    // 접힌 묶음 안의 항목도 '보이는' 것으로 잡히므로 제목 버튼의 펼침 상태를 보고 연다.
    const expand = async (title) => {
      const head = page.locator('button[data-component="l-accordion-trigger"]').filter({ hasText: title }).first();
      if (!(await head.count())) fail('설정 묶음 없음: ' + title);
      if ((await head.getAttribute('aria-expanded')) !== 'true') { await head.scrollIntoViewIfNeeded(); await head.click(); await wait(800); }
    };
    const style = op.style || (colors.length ? 'custom' : null);
    if (style) await press(STYLE[style]);
    if (colors.length) {
      await expand('기본 상태');
      for (const key of colors) {
        const label = shown(COLORS[key]);
        // 패널 아래쪽에는 '위젯 삭제' 버튼이 겹쳐 있어, 항목을 패널 가운데로 올린 뒤 누른다.
        await label.evaluate((e) => e.scrollIntoView({ block: 'center' }));
        await wait(400);
        const lb = await label.boundingBox();
        if (!lb || lb.y > 700) fail('색 칸을 누를 수 있는 위치로 올리지 못함: ' + COLORS[key]);
        await page.mouse.click(lb.x + 60, lb.y + lb.height / 2 + 36); // 이름 아래의 색 칸을 눌러 색 고르기 창을 연다
        await wait(800);
        // 색 고르기 창의 '#' 입력칸과 같은 줄의 불투명도(%) 입력칸
        const picker = await page.evaluate(() => {
          const out = [];
          const walk = (root) => { for (const e of root.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); const r = e.getBoundingClientRect(); if (e.tagName === 'INPUT' && r.width > 0 && r.x > 1000 && r.y > 0 && r.bottom < innerHeight) out.push({ value: e.value, x: r.x + r.width / 2, y: r.y + r.height / 2 }); } };
          walk(document);
          // 화면 밖의 다른 설정 입력칸과 구분하려고 '색 + 불투명도'가 한 줄에 있는 쌍을 고른다.
          for (const hex of out.filter((i) => /^#[0-9a-f]{3,8}$/i.test(i.value))) {
            const alpha = out.find((i) => /^\d{1,3}$/.test(i.value) && Math.abs(i.y - hex.y) < 8 && i.x > hex.x);
            if (alpha) return { hex, alpha };
          }
          return null;
        });
        if (!picker) fail('색 입력칸을 찾지 못함: ' + COLORS[key]);
        // 전체 선택 단축키는 편집기가 받을 수 있어 입력칸을 3번 클릭해 고르고, '#' 없이 입력한 뒤 Enter 로 확정한다.
        for (const [at, value] of [[picker.hex, op[key].slice(1)], [picker.alpha, '100']]) {
          await page.mouse.click(at.x, at.y, { clickCount: 3 });
          await page.keyboard.type(value, { delay: 60 });
          await wait(400);
          await page.keyboard.press('Enter');
          await wait(600);
        }
        await shown('디자인').click(); // 색 고르기 창 바깥을 눌러 닫는다
        await wait(700);
      }
    }
    if (op.size != null || op.align != null) {
      await expand('공통 설정');
      if (op.size != null) await press(SIZE[op.size]);
      if (op.align != null) await press(ALIGN[op.align]);
    }
    await wait(800);
    const now = await page.evaluate((id) => {
      const b = document.querySelector('#' + id + ' .btn');
      if (!b) return null;
      const c = getComputedStyle(b);
      // 불투명도가 1보다 작은 색(투명 배경 등)은 #rrggbb 로 줄이지 않고 그대로 보고한다.
      const hex = (v) => (/^rgba\(.*,\s*0(\.\d+)?\)$/.test(v) ? v : '#' + (v.match(/\d+/g) || []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join(''));
      const r = b.getBoundingClientRect();
      const w = document.getElementById(id).getBoundingClientRect();
      const gap = (r.x - w.x) - (w.right - r.right);
      return { text_color: hex(c.color), bg_color: hex(c.backgroundColor), border_color: hex(c.borderTopColor), height: Math.round(r.height), align: Math.abs(gap) < 20 ? 'center' : gap < 0 ? 'left' : 'right' };
    }, id);
    if (!now) fail('버튼을 찾지 못함');
    const wrong = [...colors.filter((k) => now[k] !== op[k].toLowerCase()), ...(op.align != null && now.align !== op.align ? ['align'] : [])];
    if (wrong.length) fail(`반영되지 않음: ${wrong.join(', ')} (지금 ${JSON.stringify(now)})`);
    return { ok: true, id, style: style || undefined, size: op.size, ...now };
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
      await wait(900);
      await page.mouse.move(1407, 254);
      await wait(400);
      await page.mouse.click(1407, 254);
      await wait(1500);
      await menuClick('이미지 변경');
    }
    return { opened: true, id, replaced: !empty };
  }

  if (op.name === 'widget-probe') {
    // {id}: 위젯 우클릭 메뉴 항목과 첫 설정 창의 라벨을 읽는다(읽기 전용, 설정창은 닫는다).
    const id = outerId(op.id);
    await closePanel();
    await rightClick(await boxById(id));
    await wait(600);
    const menu = await page.evaluate(() => {
      const leaf = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === '위젯 복사' && e.getBoundingClientRect().width > 0);
      let c = leaf;
      for (let i = 0; i < 6 && c && c.innerText.split('\n').filter((x) => x.trim()).length < 5; i++) c = c.parentElement;
      return c ? c.innerText.split('\n').map((x) => x.trim()).filter(Boolean) : [];
    });
    const first = menu.find((t) => /^.+ 설정$/.test(t));
    // 설정 패널은 Shadow DOM 안에 있어 body.innerText 로는 안 보인다. 그림자 루트를 따라 보이는 글자를 모은다.
    const collect = () => page.evaluate(() => {
      const out = new Set();
      const walk = (root) => {
        for (const e of root.querySelectorAll('*')) {
          if (e.shadowRoot) walk(e.shadowRoot);
          if (e.children.length === 0 && e.getBoundingClientRect().width > 0) {
            const t = e.textContent.replace(/s+/g, ' ').trim();
            if (t && t.length < 60) out.add(t);
          }
        }
      };
      walk(document);
      return [...out];
    });
    // 설정 창의 입력값(이름 칸 등). 값이 있는 텍스트 입력과 선택 상자만 모은다.
    const deepFields = () => page.evaluate(() => {
      const out = [];
      const walk = (root) => {
        for (const e of root.querySelectorAll('*')) {
          if (e.shadowRoot) walk(e.shadowRoot);
          if (e.getBoundingClientRect().width <= 0) continue;
          if (e.tagName === 'INPUT' && e.type === 'text' && e.value) out.push((String(e.className).split(' ').find((c) => c.startsWith('_')) || 'input') + '=' + e.value.slice(0, 40));
          if (e.tagName === 'SELECT' && /^_/.test(String(e.className).split(' ').pop())) out.push(String(e.className).split(' ').pop() + '(select)=' + e.value.slice(0, 30));
        }
      };
      walk(document);
      return out;
    });
    let panel = null;
    let fields = null;
    if (first) {
      const base = new Set(await collect());
      await menuClick(first);
      await wait(1800);
      panel = (await collect()).filter((t) => !base.has(t)).slice(0, 120);
      fields = await deepFields();
      await closeModal();
      await page.keyboard.press('Escape');
      await wait(300);
    }
    await page.mouse.click(70, 600); // 열린 메뉴·창 닫기(왼쪽 여백의 빈 영역)
    await wait(400);
    return { ok: true, id, menu, first, panel, fields };
  }

  if (op.name === 'db-permission') {
    // {id, field:'list|read|write|comment', to:'<선택지 이름>', live:true}: 게시판·입력폼 위젯 설정창의 권한 한 칸을 읽거나 바꾼다(입력폼은 write 만 있는 것으로 보인다). 라이브 DB 설정이라 live:true 가 없으면 읽기만 한다.
    const sels = { list: '_list_permission', read: '_read_permission', write: '_write_permission', comment: '_comment_permission' };
    if (!sels[op.field]) fail('field 는 list|read|write|comment');
    const id = outerId(op.id);
    await closePanel();
    await rightClick(await boxById(id));
    const items = await page.evaluate(() => {
      const leaf = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === '위젯 복사' && e.getBoundingClientRect().width > 0);
      let c = leaf;
      for (let i = 0; i < 6 && c && c.innerText.split(String.fromCharCode(10)).filter((x) => x.trim()).length < 5; i++) c = c.parentElement;
      return c ? c.innerText.split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean) : [];
    });
    const menu = items.find((t) => /^(게시판|입력폼) 설정$/.test(t));
    if (!menu) fail('게시판·입력폼 설정 메뉴가 없다(해당 위젯이 아님): ' + items.join('|'));
    await menuClick(menu);
    await wait(2000);
    // 게시판의 권한 칸은 읽기 전용 input + 펼침 목록이고, 입력폼의 권한 칸은 일반 select 다.
    const nativeSel = page.locator('select.' + sels[op.field]).filter({ visible: true }).first();
    let before;
    let after;
    let options;
    if (await nativeSel.count()) {
      options = await nativeSel.locator('option').allTextContents();
      before = await nativeSel.evaluate((e) => e.selectedOptions[0].text);
      after = before;
      if (op.live === true && op.to) {
        if (!options.includes(op.to)) fail('선택지에 없다: ' + op.to + ' / ' + options.join('|'));
        await nativeSel.selectOption({ label: op.to });
        await wait(1000);
        after = await nativeSel.evaluate((e) => e.selectedOptions[0].text);
      }
    } else {
      const inp = page.locator('input.' + sels[op.field]).filter({ visible: true }).first();
      before = await inp.inputValue().catch(() => null);
      if (before == null) fail('권한 선택칸을 찾지 못함');
      after = before;
      // 펼침 목록의 선택지를 읽는다(입력칸 아래쪽에 보이는 짧은 글자). 읽기만 하면 선택하지 않고 닫는다.
      const ib = await inp.boundingBox();
      await inp.click();
      await wait(700);
      options = await page.evaluate((b) => [...new Set([...document.querySelectorAll('*')].filter((e) => {
        const r = e.getBoundingClientRect();
        return e.children.length === 0 && r.width > 0 && r.y > b.y + b.height && r.y < b.y + b.height + 240 && r.x > b.x - 30 && r.x < b.x + b.width + 30 && /사용자$|소유자$/.test(e.textContent.trim());
      }).map((e) => e.textContent.trim()))], ib);
      if (op.live === true && op.to) {
        if (!options.includes(op.to)) fail('선택지에 없다: ' + op.to + ' / ' + options.join('|'));
        let target = null;
        for (const el of await page.getByText(op.to, { exact: true }).all()) {
          const eb = await el.boundingBox();
          if (eb && eb.y > ib.y && eb.y < ib.y + 200 && Math.abs(eb.x - ib.x) < 200) { target = eb; break; }
        }
        if (!target) fail('선택지를 찾지 못함: ' + op.to);
        await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
        await wait(1000);
        after = await inp.inputValue();
      }
    }
    await closeModal();
    await page.mouse.click(70, 600);
    await wait(500);
    return { ok: op.live === true && op.to ? after === op.to : true, id, field: op.field, before, after, options };
  }

  if (op.name === 'db-rename') {
    // {id, name:'!POC-…'}: 새로 만든 DB 위젯(캘린더·입력폼·예약 등)의 연동 DB 이름을 !POC- 로 바꾼다. 이름이 '이름 없는 …#N' 인 새 DB 만 바꾼다.
    if (!/^!POC-/.test(op.name_new || op.to || '')) fail('name_new 는 !POC- 로 시작해야 한다');
    const newName = op.name_new || op.to;
    const id = outerId(op.id);
    await closePanel();
    await rightClick(await boxById(id));
    const items = await page.evaluate(() => {
      const leaf = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === '위젯 복사' && e.getBoundingClientRect().width > 0);
      let c = leaf;
      for (let i = 0; i < 6 && c && c.innerText.split(String.fromCharCode(10)).filter((x) => x.trim()).length < 5; i++) c = c.parentElement;
      return c ? c.innerText.split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean) : [];
    });
    const first = items.find((t) => /^.+ 설정$/.test(t));
    if (!first) fail('설정 메뉴를 찾지 못함: ' + items.join('|'));
    await menuClick(first);
    await wait(2000);
    const input = page.locator('input[class*="_name"]').filter({ visible: true }).first();
    const cur = await input.inputValue().catch(() => null);
    if (cur == null) fail('이름 입력칸을 찾지 못함');
    if (!/^이름 없는 .+#\d+$/.test(cur)) fail('새 DB 가 아니라서 이름을 바꾸지 않는다: ' + cur);
    await input.fill(newName);
    await page.keyboard.press('Tab');
    await wait(1000);
    const after = await input.inputValue();
    await closeModal();
    await page.mouse.click(70, 600);
    await wait(500);
    return { ok: after === newName, id, before: cur, after };
  }

  if (op.name === 'section-template') {
    if (!/^!POC-/.test(op.title || '') || await currentPageTitle() !== op.title) fail('현재 !POC- 시험 페이지 이름을 title로 지정해야 한다');
    if (await currentDevice() !== 'pc') fail('키비주얼 템플릿은 PC 화면에서 넣는다');
    await closePanel();
    const readLayout = () => page.evaluate(() => [...document.querySelectorAll('.section_wrap')].filter((e) => !e.closest('.hidden-item-wrap')).map((e) => ({
      id: e.id, header: e.getAttribute('doz_header_repeat') === 'Y', footer: e.getAttribute('doz_footer_repeat') === 'Y',
      mobile: e.getAttribute('doz_mobile_section') === 'Y', visual: !!e.querySelector('._visual_section'),
    })));
    const before = await readLayout();
    if (before.some((s) => !s.header && !s.footer)) fail('키비주얼 템플릿은 본문 섹션이 없는 시험 페이지에 넣는다');

    const panel = page.locator('#section_template_wrap.show_slide');
    let template;
    try {
      if (!(await panel.count())) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.mouse.move(24, 120);
        await page.getByText('섹션 추가', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 3000 });
        await page.mouse.click(24, 120);
      }
      const category = panel.locator('#section_template_category_list a._section_menu_list').filter({ visible: true, hasText: /^키비주얼$/ });
      await category.waitFor({ timeout: 5000 });
      if (!(await category.evaluate((e) => e.classList.contains('active')))) await category.click();
      const card = panel.locator('#section_template_list ._section_template_item_visual[data-category=visual][data-idx]').filter({ visible: true }).first();
      await card.waitFor({ timeout: 5000 });
      template = await card.getAttribute('data-idx');
      await card.click();
      await wait(2200);
    } finally {
      if (await panel.count()) await panel.locator('.s-close').click({ timeout: 3000 });
    }

    const after = await readLayout();
    const ids = new Set(before.map((s) => s.id));
    const added = after.filter((s) => !ids.has(s.id));
    const section = added[0];
    const position = section && after.indexOf(section);
    const unchanged = JSON.stringify(after.filter((s) => ids.has(s.id))) === JSON.stringify(before);
    if (added.length !== 1 || !section.id || section.header || section.footer || section.mobile || !section.visual || !unchanged ||
        after.slice(0, position).some((s) => s.footer) || after.slice(position + 1).some((s) => s.header)) {
      fail('본문 키비주얼 섹션 하나가 추가됐는지 확인하지 못했다');
    }
    await remember([section.id]);
    return { ok: true, id: section.id, template };
  }

  if (op.name === 'section-menu') {
    // {id:'s…', action:'copy'|'paste'|'delete'|'up'|'down'|'empty'|'mobile-add'}: mobile-add 는 모바일 화면에서 PC 섹션을 우클릭해 그 뒤에 모바일 전용 섹션을 추가한다. 섹션 우클릭 메뉴. '섹션 반복'(모든 페이지에 적용)은 지원하지 않는다.
    // delete 는 이 세션에서 만든 섹션만 허용한다(remember 로 기록된 섹션). 반복(헤더·푸터) 섹션은 거부한다.
    const label = { copy: '섹션 복사', paste: '섹션 붙여넣기', 'widget-paste': '위젯 붙여넣기', delete: '섹션 삭제', up: '위로 이동', down: '아래로 이동', empty: '빈 섹션추가', 'mobile-add': '모바일 전용 섹션추가' }[op.action];
    if (!label) fail('action 은 copy|paste|widget-paste|delete|up|down|empty|mobile-add');
    await closePanel();
    const info = await page.evaluate((id) => { const e = document.getElementById(id); return e && { repeat: e.getAttribute('doz_header_repeat') === 'Y' || e.getAttribute('doz_footer_repeat') === 'Y' }; }, op.id);
    if (!info) fail('섹션 없음: ' + op.id);
    if (info.repeat) fail('반복(공통) 섹션은 다른 페이지에도 적용되므로 건드리지 않는다');
    if (op.action === 'delete' && !(await page.evaluate((id) => { let s = []; try { s = JSON.parse(localStorage.getItem('kitCreated') || '[]'); } catch (e) { /* 무시 */ } return (window.__kitCreated || []).includes(id) || s.includes(id); }, op.id))) fail('삭제는 이 세션에서 만든 섹션만 허용한다(섹션 ID 가 기록되어 있지 않다)');
    const before = await page.evaluate(() => [...document.querySelectorAll('.section_wrap')].filter((e) => !e.closest('.hidden-item-wrap')).map((e) => e.id));
    const widgetsBefore = await outerIds();
    let opened = false;
    for (const ax of [null, 634, 1002, 105, 1530, 60, 120]) {
      const pt = await page.evaluate(({ id, ax }) => { const e = document.getElementById(id); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const top = Math.max(r.y, 80); const bottom = Math.min(r.bottom, innerHeight - 20); return { x: ax == null ? r.x + 30 : ax, y: Math.min(top + 120, (top + bottom) / 2) }; }, { id: op.id, ax }); // 키 큰 섹션은 중앙이 화면 밖일 수 있어 보이는 영역 안에서 고른다
      await wait(500);
      await page.mouse.move(pt.x, pt.y);
      await wait(300);
      await page.mouse.click(pt.x, pt.y, { button: 'right' });
      await wait(700);
      if ((await menuVisible('섹션 붙여넣기')) || (await menuVisible('위젯 붙여넣기'))) { opened = true; break; } // 빈 섹션의 메뉴는 '위젯 붙여넣기'가 나온다
      await page.keyboard.press('Escape');
    }
    if (!opened) fail('섹션 메뉴를 열지 못함');
    await menuClick(label);
    await wait(700);
    if (op.action === 'delete') { await menuClick('확인'); await wait(1500); }
    await wait(1200);
    const after = await page.evaluate(() => [...document.querySelectorAll('.section_wrap')].filter((e) => !e.closest('.hidden-item-wrap')).map((e) => e.id));
    const added = after.filter((id) => !before.includes(id));
    if (added.length) await remember(added);
    const widgetsAdded = (await outerIds()).filter((x) => !widgetsBefore.includes(x));
    if (widgetsAdded.length) await remember(widgetsAdded); // 붙여넣어 생긴 위젯도 이 세션에서 만든 것으로 기록한다
    return { ok: true, action: op.action, added, widgetsAdded, removed: before.filter((id) => !after.includes(id)) };
  }

  if (op.name === 'add-block') {
    // {tab:'슬라이드', card:'풀 배너 슬라이드', near:'같은 화면의 위젯 문구 또는 ID'}: 위젯 패널 > 콘텐츠(완성형 블록) 탭의 카드를 추가한다.
    // 탭: 레이아웃 | 프로모션 | 슬라이드 | 메뉴 | 텍스트카드 | 히어로. 블록은 커스텀 위젯 하나로 들어간다(DB 없음).
    const card = op.card;
    const tab = op.tab;
    if (!card || !tab) fail('tab 과 card(카드 이름)가 필요하다');
    await closePanel();
    const anchor = /^w\d/.test(op.near || '') || /^[a-z]+_w\d/.test(op.near || '') ? outerId(op.near) : outerId((await pick(op.near, 'first')).id);
    const ids0 = await outerIds();
    await boxById(anchor);
    let opened = false;
    for (let i = 0; i < 3 && !opened; i++) {
      await page.mouse.move(800, 400);
      await wait(600);
      await page.mouse.click(24, 73);
      opened = await page.locator('input[placeholder="위젯 이름 검색"]').filter({ visible: true }).first().waitFor({ timeout: 3000 }).then(() => true, () => false);
    }
    if (!opened) fail('위젯 패널을 열지 못함(PC 화면에서만 쓴다)');
    // 왼쪽 목록의 '콘텐츠' 항목(검색창 아래, x<520)을 누른다.
    const side = page.getByText(/^콘텐츠/).filter({ visible: true });
    let clicked = false;
    for (const el of await side.all()) {
      const b = await el.boundingBox();
      if (b && b.x < 520 && b.y > 250) { await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); clicked = true; break; }
    }
    if (!clicked) fail("패널의 '콘텐츠' 항목을 찾지 못함");
    const tabEl = page.getByText(tab, { exact: true }).filter({ visible: true }).first();
    await tabEl.waitFor({ timeout: 8000 }).catch(() => fail('콘텐츠 탭 없음: ' + tab));
    const tb = await tabEl.boundingBox();
    if (!tb) fail('콘텐츠 탭 없음: ' + tab);
    await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2);
    await wait(1500);
    const label = page.getByText(card, { exact: true }).filter({ visible: true }).first();
    await label.scrollIntoViewIfNeeded().catch(() => {});
    await wait(500);
    const lb = await label.boundingBox();
    if (!lb) fail('카드 없음: ' + card + ' (탭 ' + tab + ')');
    // 카드 이름은 썸네일 바로 아래에 있다. 썸네일 가운데를 누른다.
    await page.mouse.click(lb.x + 120, lb.y - 90);
    await wait(3000);
    const fresh = (await outerIds()).filter((id) => !ids0.includes(id));
    if (fresh.length < 1) fail('새 블록이 생기지 않음');
    await remember(fresh);
    return { ok: true, created: fresh.length === 1 ? fresh[0] : fresh, section: await sectionOf(fresh[0]) };
  }

  if (op.name === 'widget-field') {
    // {id:'w…', fields:[{label:'모바일 높이', value:'500'}, …]}: 위젯 설정 패널(Shadow DOM)에서 라벨 옆 입력칸에 값을 넣고 Tab 으로 확정한다.
    // read:true 면 입력하지 않고 각 label의 현재 값을 읽는다.
    // 설정 패널을 여는 우클릭 메뉴의 첫 "<이름> 설정" 항목을 쓴다. 입력칸이 아닌 항목(토글·버튼)은 지원하지 않는다.
    const id = outerId(op.id);
    await closePanel();
    await rightClick(await boxById(id));
    const items = await page.evaluate(() => {
      const leaf = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === '위젯 복사' && e.getBoundingClientRect().width > 0);
      let c = leaf;
      for (let i = 0; i < 6 && c && c.innerText.split(String.fromCharCode(10)).filter((x) => x.trim()).length < 5; i++) c = c.parentElement;
      return c ? c.innerText.split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean) : [];
    });
    const first = items.find((t) => /^.+ 설정$/.test(t));
    if (!first) fail('설정 메뉴를 찾지 못함');
    await menuClick(first);
    await wait(1800);
    const inputFor = (label) => page.evaluate(({ label, read }) => {
      const walk = (root, out) => {
        for (const e of root.querySelectorAll('*')) {
          if (e.shadowRoot) walk(e.shadowRoot, out);
          out.push(e);
        }
        return out;
      };
      const all = walk(document, []);
      const isVis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const lab = all.find((e) => e.children.length === 0 && e.textContent.trim() === label && isVis(e));
      if (!lab) return null;
      const lr = lab.getBoundingClientRect();
      // 라벨 아래(또는 같은 줄 오른쪽)에서 가장 가까운 보이는 텍스트 입력칸
      const inputs = all.filter((e) => e.tagName === 'INPUT' && ['text', 'number', 'tel', ''].includes(e.type) && isVis(e));
      const near = inputs.map((e) => { const r = e.getBoundingClientRect(); return { e, r, d: (r.y >= lr.y - 8 ? Math.abs(r.y - lr.y) : 9999) + Math.abs(r.x - lr.x) / 4 }; }).sort((a, b) => a.d - b.d)[0];
      if (!near || near.d > 160) return null;
      if (read) return { value: near.e.value };
      near.e.scrollIntoView({ block: 'center' });
      const r = near.e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, { label, read: op.read === true });
    const done = [];
    try {
      for (const { label, value } of op.fields || []) {
        const input = await inputFor(label);
        if (!input) fail('입력칸을 찾지 못함: ' + label);
        if (op.read === true) {
          done.push({ label, value: input.value });
          continue;
        }
        await page.mouse.click(input.x, input.y);
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.type(String(value));
        await page.keyboard.press('Tab');
        await wait(700);
        done.push(label);
      }
    } finally {
      await closeModal();
      await page.mouse.click(70, 600);
      await wait(500);
    }
    return { ok: true, id, ...(op.read === true ? { read: done } : { set: done }) };
  }

  if (op.name === 'widget-clip') {
    // {id:'w…', action:'copy'|'paste'}: 위젯 복사/붙여넣기를 따로 한다(화면을 바꿔 PC→모바일 복사에 쓴다). paste 는 id 위젯이 있는 섹션 끝에 붙는다.
    if (!['copy', 'paste'].includes(op.action)) fail('action 은 copy|paste');
    await closePanel();
    const id = outerId(op.id);
    const ids0 = await outerIds();
    const label = op.action === 'copy' ? '위젯 복사' : '위젯 붙여넣기';
    await openMenuById(id, label);
    await menuClick(label);
    await wait(1800);
    const added = (await outerIds()).filter((x) => !ids0.includes(x));
    if (added.length) await remember(added);
    return { ok: true, action: op.action, added };
  }

  // ---- 갤러리(사이트 DB 와 연결됨) ----------------------------------------------------------
  // 갤러리 위젯의 이미지는 사이트 갤러리 DB 에 저장되고, 디자인을 게시하기 전에도 서버에 즉시 반영된다.
  // DB 이름 접두어가 변경 권한이다. '!POC-': 테스트용(이 도구가 만들고 자유롭게 변경). '!AI-': 사용자가 에이전트의 수정을 허용한 실서비스 DB
  // (변경이 곧 라이브 반영이고 되돌릴 수 없다. 사용자의 명시적 승인을 받은 변경에만 인자 live:true 를 넣는다). 그 밖의 이름은 읽기만 한다.
  // 이름 바꾸기(name_new)만 새 '이름 없는 갤러리#N' 도 허용한다. 기존 갤러리에 '!AI-' 를 붙이는 일(adopt)은 사용자 승인 뒤 이름만 바꾼다.
  const galleryEntries = () => page.locator(GALLERY_ITEM).evaluateAll((items) => items.map((el) => ({
    id: (el.className.match(/_item_(\w+)/) || [])[1],
    image: el.querySelector('img')?.getAttribute('src') || el.style.backgroundImage ||
      el.querySelector('[style*="background-image"]')?.style.backgroundImage || '',
  })));
  const galleryItem = (id) => page.locator(`${GALLERY_ITEM}._item_${id}`);
  const guardGallery = (name, renaming = false) => {
    if (op.expectedDb != null && op.expectedDb !== name) fail('안전장치: 갤러리 DB 이름이 시험 대상과 일치하지 않는다');
    if (/^!POC-/.test(name)) return;
    if (/^!AI-/.test(name)) {
      if (op.live !== true) fail(`안전장치: 갤러리 '${name}' 는 라이브 DB(!AI-)다. 사용자의 명시적 승인을 받은 변경에만 live:true 를 넣는다`);
      return;
    }
    if (renaming && op.adopt === true && /^!AI-/.test(op.name_new || '')) return; // 사용자 승인 뒤 이름만 바꿔 !AI- 를 붙인다
    if (renaming && /^이름 없는 갤러리#\d+$/.test(name)) return;
    fail(`안전장치: 갤러리 '${name}' 는 !POC- 또는 !AI- 로 시작하지 않아 변경하지 않는다(새로 만든 갤러리는 add-widget 이 !POC- 이름을 붙이고, 실서비스 DB 는 사용자가 승인하면 !AI- 를 붙인다)`);
  };

  if (op.name === 'gallery-link') {
    // {id, to: 연동할 갤러리 이름(정확히)}: 위젯이 읽는 갤러리를 바꾼다. PC·모바일 위젯이 같은 DB 를 읽게 할 때 쓴다.
    // DB 자체는 바꾸지 않지만 위젯이 보여 주는 내용이 바뀌므로, 지금 연동이 새로 만든 갤러리(이름 없는 갤러리#N, !POC-)인 위젯만 허용한다.
    const id = outerId(op.id);
    const name = await openGallery(id);
    // restore:true 는 페이지·위젯 복제로 생긴 빈 복사본('… copy', 이미지 0개)을 원래 DB 에 다시 연동할 때만 쓴다(사용자 승인 뒤, DB 는 바꾸지 않는다).
    if (op.restore === true) {
      const n = await page.locator(GALLERY_ITEM).count();
      if (n !== 0 || !/ copy$/.test(name)) fail(`restore 는 이미지 0개인 '… copy' 갤러리에만 쓴다(지금: ${name}, ${n}개)`);
    } else guardGallery(name);
    const names = await page.locator('select._gallery_list option').allTextContents();
    if (!names.map((n) => n.trim()).includes(op.to)) fail('연동 목록에 없음: ' + op.to + ' (목록: ' + names.map((n) => n.trim()).join(' | ') + ')');
    await page.locator('select._gallery_list').selectOption({ label: op.to });
    await wait(2500);
    await closeGallery();
    const after = await openGallery(id);
    await closeGallery();
    return { ok: after === op.to, id, before: name, after };
  }

  if (op.name === 'gallery-info') {
    // {id}: 연동 갤러리 이름과 이미지 개수를 읽는다(변경 없음).
    const id = outerId(op.id);
    // 항목 제목·순서는 위젯 화면의 캡션에서 읽는다(슬라이드의 복제 항목 제외). 설정창 목록 순서와 같다. 표시 방식에 캡션이 없어 개수가 안 맞으면 생략한다.
    const titles = await page.evaluate((id) => [...document.querySelectorAll('#' + id + ' ._item')]
      .filter((e) => !e.closest('.cloned')).map((e, index) => ({ index, title: ((e.querySelector('h4') || {}).textContent || '').trim() })), id);
    const name = await openGallery(id);
    const items = await page.locator(GALLERY_ITEM).count();
    if (op.design) { await clickText('디자인'); await wait(800); return { ok: true, id, name, items, open: true }; } // 디자인 탭을 연 채로 둔다(화면을 확인한 뒤 다음 동작이 닫는다)
    const entries = await galleryEntries();
    if (op.details === true) {
      for (const entry of entries) {
        if (!entry.id) { await closeGallery(); fail('갤러리 항목 ID를 확인하지 못했다'); }
        await galleryItem(entry.id).click();
        await wait(500);
        entry.title = await page.locator('input._subject').filter({ visible: true }).first().inputValue();
        entry.body = await page.locator('input._body').filter({ visible: true }).first().inputValue();
      }
    }
    await closeGallery();
    return { ok: true, id, name, items, entries, titles: titles.length === items ? titles : undefined, safeToEdit: /^!POC-/.test(name), kind: /^!POC-/.test(name) ? 'poc' : /^!AI-/.test(name) ? 'ai(live)' : /^이름 없는 갤러리#\d+$/.test(name) ? 'unnamed-new' : 'read-only', unnamedNew: /^이름 없는 갤러리#\d+$/.test(name) };
  }

  if (op.name === 'gallery-set') {
    // {id, replace?: [{index, file}], remove?: [index...], title?, body?, index?, name_new?}  (이미지 추가는 gallery-add. index 는 title·body 를 쓸 항목 번호, 기본 0)
    // index는 0부터이며 화면 목록 순서다. 삭제는 승인된 ID로 항목을 찾는다.
    const id = outerId(op.id);
    const name = await openGallery(id);
    const renameOnly = op.name_new != null && !(op.replace || op.remove || op.title != null || op.body != null);
    if (op.adopt === true && !renameOnly) fail('adopt 는 이름 바꾸기(name_new)만 한다');
    guardGallery(name, renameOnly);
    const sel = page.locator(GALLERY_ITEM);
    const before = await sel.count();
    const done = {};
    const remove = op.remove ?? [];
    if (!Array.isArray(remove) || remove.some((i) => !Number.isInteger(i) || i < 0 || i >= before) || new Set(remove).size !== remove.length) {
      await closeGallery();
      fail('안전장치: 삭제할 갤러리 항목 번호를 확인하지 못했다');
    }
    if (op.index != null && !(Number.isInteger(op.index) && op.index >= 0 && op.index < before && !remove.length)) { await closeGallery(); fail(`index 는 0~${before - 1} 의 정수이며 remove 와 함께 쓰지 않는다`); }
    const entries = remove.length || op.expectedItemId != null ? await galleryEntries() : [];
    const removeIds = remove.map((index) => entries[index]?.id);
    if (remove.length) {
      const approval = op.deleteApproval;
      if (approval?.db !== name || !Array.isArray(approval.ids) || approval.ids.length !== removeIds.length ||
          removeIds.some((itemId, i) => !itemId || itemId !== approval.ids[i] || entries.filter((entry) => entry.id === itemId).length !== 1)) {
        await closeGallery();
        fail('안전장치: 사용자 승인에 기록된 갤러리 이름과 항목 ID가 삭제 대상과 일치해야 한다');
      }
    }
    if (op.expectedItemId != null) {
      const target = entries[op.index ?? 0]?.id;
      if (!target || target !== op.expectedItemId || (op.replace || []).some(({ index }) => entries[index]?.id !== target)) {
        await closeGallery();
        fail('안전장치: 갤러리 항목 ID가 편집 대상과 일치하지 않는다');
      }
    }
    for (const r of (op.replace || [])) {
      const item = op.expectedItemId ? galleryItem(op.expectedItemId) : sel.nth(r.index);
      await item.locator('.btn_update_image input[type=file]').setInputFiles(r.file);
      await wait(3500);
    }
    done.replaced = (op.replace || []).length;
    for (const itemId of removeIds) {
      const item = galleryItem(itemId);
      await item.hover();
      await wait(300);
      await item.locator('i.zmdi-close-circle-o').click();
      await item.waitFor({ state: 'detached', timeout: 5000 });
    }
    done.removed = removeIds.length;
    if (op.name_new != null) {
      const input = page.locator('input._name').filter({ visible: true }).first();
      await input.fill(op.name_new);
      await page.keyboard.press('Tab');
    }
    if (op.title != null || op.body != null) {
      const item = op.expectedItemId ? galleryItem(op.expectedItemId) : sel.nth(op.index ?? 0);
      await item.click(); // 제목·설명을 쓸 항목(기본은 첫 항목)
      await wait(500);
      if (op.title != null) { await page.locator('input._subject').filter({ visible: true }).first().fill(op.title); await page.keyboard.press('Tab'); }
      if (op.body != null) { await page.locator('input._body').filter({ visible: true }).first().fill(op.body); await page.keyboard.press('Tab'); }
    }
    const after = await sel.count();
    await closeGallery();
    return { ok: true, id, name, before, after, replaced: done.replaced, removed: done.removed };
  }

  if (op.name === 'gallery-move') {
    // {id, from, to, live?}: from 번 항목을 to 번 자리로 끌어 옮긴다(0부터, 설정창 목록 순서). 사이의 항목은 한 칸씩 밀린다.
    if (![op.from, op.to].every((n) => Number.isInteger(n) && n >= 0)) fail('from, to 는 0 이상의 정수다');
    const id = outerId(op.id);
    const name = await openGallery(id);
    guardGallery(name);
    const sel = page.locator(GALLERY_ITEM);
    const order = async () => (await galleryEntries()).map(({ id }) => id);
    const before = await order();
    if (op.from >= before.length || op.to >= before.length) { await closeGallery(); fail(`항목은 ${before.length}개다(번호 0~${before.length - 1})`); }
    if (op.expectedIds != null && (!Array.isArray(op.expectedIds) || op.expectedIds.length !== 2 ||
        !before[op.from] || !before[op.to] || op.expectedIds[0] !== before[op.from] || op.expectedIds[1] !== before[op.to])) {
      await closeGallery();
      fail('안전장치: 순서를 바꿀 갤러리 항목 ID가 일치하지 않는다');
    }
    if (op.from === op.to) { await closeGallery(); return { ok: true, id, name, moved: false }; }
    const expected = [...before];
    expected.splice(op.to, 0, ...expected.splice(op.from, 1));
    const from = op.expectedIds ? galleryItem(op.expectedIds[0]) : sel.nth(op.from);
    const to = op.expectedIds ? galleryItem(op.expectedIds[1]) : sel.nth(op.to);
    await to.scrollIntoViewIfNeeded();
    await wait(300);
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    const listBottom = await page.evaluate(() => { const l = [...document.querySelectorAll('._image_list')].find((e) => e.getBoundingClientRect().width > 0); return l ? l.parentElement.getBoundingClientRect().bottom : innerHeight; });
    if (!a || !b || [a, b].some((r) => r.y < 0 || r.y + r.height / 2 > listBottom)) { await closeGallery(); fail('두 항목이 설정창에 함께 보이지 않는다. 가까운 번호로 나눠 옮긴다'); }
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await wait(200);
    // 앞으로 옮길 때는 대상의 왼쪽, 뒤로 옮길 때는 오른쪽에 놓는다.
    await page.mouse.move(b.x + b.width * (op.from > op.to ? 0.2 : 0.8), b.y + b.height / 2, { steps: 20 });
    await wait(500);
    await page.mouse.up();
    await wait(2000);
    await closeGallery();
    await openGallery(id); // 다시 열어 저장된 순서를 확인한다
    const after = await order();
    await closeGallery();
    if (after.join() !== expected.join()) fail(`순서가 예상과 다르다(옮긴 항목의 지금 번호: ${after.indexOf(before[op.from])})`);
    return { ok: true, id, name, moved: true, from: op.from, to: op.to };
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
    const title = await currentPageTitle();
    return { ok: !!title, title };
  }

  if (op.name === 'page-settings') {
    // {title: 트리에서 보이는 메뉴명, set?: {name, hover_name, url, page_title, description, og_image, og_image_remove, 옵션 키들}}  set 이 없으면 읽기만 한다.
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
    // 항목에 마우스를 올리면 ⋮ 와 + (하위 메뉴 추가)가 나란히 뜬다. 위치가 화면에 따라 밀려 좌표로 누르면 + 가 눌려 페이지가 생길 수 있으므로 같은 줄의 ⋮ 버튼 요소만 누른다.
    const findMore = async () => {
      for (const e of await page.locator('button[class*="context-menu-button"]').all()) {
        const b = await e.boundingBox();
        if (b && b.x < 330 && Math.abs(b.y + b.height / 2 - cy) < 12) return b;
      }
      return null;
    };
    let settingsBox = null;
    const findSettings = async () => {
      for (const e of await page.getByText('설정', { exact: true }).all()) {
        const b = await e.boundingBox();
        if (b && b.x > 180 && b.x < 330 && Math.abs(b.y - cy) < 180) return b; // 화면 아래쪽 항목은 메뉴가 위로 밀려 뜬다
      }
      return null;
    };
    // 다른 항목의 메뉴가 열려 있으면 그 페이지의 설정이 열리므로 먼저 닫는다.
    if (await findSettings()) { await page.keyboard.press('Escape'); await wait(500); }
    for (let i = 0; i < 3 && !settingsBox; i++) {
      settingsBox = await findSettings();
      if (settingsBox) break;
      await page.mouse.move(box.x + 60, cy);
      await wait(500);
      const more = await findMore();
      if (!more) continue;
      await page.mouse.click(more.x + more.width / 2, more.y + more.height / 2);
      await wait(900);
    }
    if (!settingsBox) fail('설정 메뉴를 열지 못함');
    await page.mouse.click(settingsBox.x + settingsBox.width / 2, settingsBox.y + settingsBox.height / 2);
    await page.locator('#cocoaModal input._page_title').waitFor({ timeout: 8000 });
    const opened = (await page.locator('#cocoaModal input._name').inputValue()).trim();
    if (opened !== op.title) { await closeModal(); fail(`다른 페이지의 설정창이 열렸다: ${opened}`); }
    // 옵션 체크박스는 순서가 바뀔 수 있어 라벨 문구로 찾는다(정확히 일치).
    const LABELS = { hidden: '메뉴 숨김', top_hidden: '상단 숨김', bottom_hidden: '하단 숨김', repeat_hidden: '반복 섹션 숨김', first_child: '접근시 첫 번째 하위 메뉴로 이동', no_pulldown: '풀다운 메뉴 사용안함', noindex: '이 페이지 검색엔진 차단' };
    const checks = Object.keys(LABELS);
    const checkbox = (key) => page.locator('#cocoaModal label').filter({ hasText: new RegExp('^\\s*' + LABELS[key] + '\\s*$') }).locator('input[type=checkbox]').first();
    const read = () => page.evaluate(() => {
      const val = (c) => (document.querySelector('#cocoaModal input.' + c) || {}).value;
      const noImg = document.querySelector('#cocoaModal ._represent_img .no-image');
      const linkInput = [...document.querySelectorAll('#cocoaModal input.dz-form-control')].find((e) => e.getBoundingClientRect().width > 0 && !e.className.includes('width-2') && !/_/.test(e.className.replace('dz-form-control', '')) && e.closest('.form-group') && /메뉴 링크/.test(e.closest('.form-group').innerText));
      return { name: val('_name'), hover_name: val('_sub_name'), url: val('_url'), page_title: val('_page_title'), description: val('_description'), og_image: !!noImg && noImg.style.display === 'none', link: linkInput ? linkInput.value : null, permission: val('_permission_type') };
    }).then(async (base) => { const options = {}; for (const key of checks) options[key] = await checkbox(key).isChecked().catch(() => null); return { ...base, options }; });
    const before = await read();
    if (op.set) {
      if (op.set.name != null) { await page.locator('#cocoaModal input._name').fill(op.set.name); await page.keyboard.press('Tab'); }
      if (op.set.hover_name != null) { await page.locator('#cocoaModal input._sub_name').fill(op.set.hover_name); await page.keyboard.press('Tab'); }
      if (op.set.url != null) { await page.locator('#cocoaModal input._url').fill(op.set.url); await page.keyboard.press('Tab'); }
      if (op.set.og_image_remove) { await page.locator('#cocoaModal ._delete_represent_img').dispatchEvent('click'); await wait(1000); } // 삭제 버튼은 마우스를 올려야 보이므로 이벤트로 누른다
      if (op.set.og_image) { await page.locator('#cocoaModal ._upload_represent_img input[type=file]').setInputFiles(op.set.og_image); await wait(3500); }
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
    if (!op.keep) await closeModal(); // keep:true 면 설정창을 열어 둔다(화면 확인용). 설정창 X 는 모달 폭에 따라 x 가 달라(1046·1076) 요소로 찾아 누른다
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

  // ---- PC / 모바일 화면 ----------------------------------------------------------------------
  // PC와 모바일은 서로 다른 디자인이다. body 클래스(device_type_pc | device_type_m)가 현재 편집 화면이다.

  // {mode:'pc'|'mobile'}: 상단 가운데 기기 드롭다운으로 편집 화면을 바꾼다. 보기 전환일 뿐 사이트를 바꾸지 않는다.
  if (op.name === 'device') {
    if (!['pc', 'mobile'].includes(op.mode)) fail('mode 는 pc 또는 mobile');
    if ((await currentDevice()) !== op.mode) {
      for (let i = 0; i < 3 && (await currentDevice()) !== op.mode; i++) {
        await page.evaluate(() => window.scrollTo(0, 0)); // 기기 드롭다운은 캔버스 맨 위에 있다
        await wait(500);
        await page.mouse.move(800, 400);
        await wait(300);
        await page.mouse.click(798, 75);
        await wait(700);
        const label = op.mode === 'pc' ? 'PC' : '모바일';
        for (const el of await page.getByText(label, { exact: true }).filter({ visible: true }).all()) {
          const b = await el.boundingBox();
          if (b && b.y > 90 && b.y < 200 && b.x > 700 && b.x < 1000) { await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); break; }
        }
        await wait(1800);
      }
    }
    const device = await currentDevice();
    return { ok: device === op.mode, device };
  }

  // 현재 페이지의 섹션을 PC/모바일 관점으로 읽는다. 읽기 전용.
  //   kind: pc(PC 섹션) | mobile-only(모바일 전용) · mobileHidden: PC 섹션을 모바일에서 숨겼는가
  //   shownOnPc / shownOnMobile: 각 화면에서 실제로 보이는가 · widgets: 종류별 개수(widgets:true 면 [{id, type}])
  if (op.name === 'device-info') {
    const info = await page.evaluate(() => {
      return [...document.querySelectorAll('.section_wrap')].filter((s) => !s.closest('.hidden-item-wrap')).map((s, i) => {
        const mobileOnly = s.getAttribute('doz_mobile_section') === 'Y';
        const hidden = s.getAttribute('doz_mobile_hide') === 'Y';
        const widgets = [...s.querySelectorAll('[doz_type=widget]')].map((w) => ({ id: w.id, type: (w.querySelector('[data-widget-type]') || {dataset: {}}).dataset.widgetType || [...new Set([...w.querySelectorAll('[id]')].map((e) => e.id.replace(/_w\d.*/, '')).filter((t) => /^[a-z0-9]+$/.test(t)))][0] || '?', ...(w.querySelector('[id^=text_w]') ? { text: ([...w.querySelectorAll('[id^=text_w]')].find((e) => e.getBoundingClientRect().width > 0) || w.querySelector('[id^=text_w]')).textContent.replace(/\s+/g, ' ').trim().slice(0, 40) } : {}) }));
        return { index: i, id: s.id, kind: mobileOnly ? 'mobile-only' : 'pc', mobileHidden: mobileOnly ? false : hidden, shownOnPc: !mobileOnly, shownOnMobile: mobileOnly || !hidden, first: s.classList.contains('_section_first'), repeat: s.getAttribute('doz_header_repeat') === 'Y' || s.getAttribute('doz_footer_repeat') === 'Y', widgets };
      });
    });
    // 기본은 위젯 종류별 개수만, widgets:true 면 ID 목록까지(출력량 절약).
    if (!op.widgets) for (const s of info) { s.widgets = s.widgets.reduce((m, w) => ((m[w.type] = (m[w.type] || 0) + 1), m), {}); }
    return { ok: true, device: await currentDevice(), sections: info };
  }

  // {find:'문구 또는 이미지 파일명 일부'}: 그 문구(텍스트·갤러리 캡션·이미지 alt)나 이미지 주소가 든 위젯의 ID·종류·섹션을 찾는다. 읽기 전용이며 PC 섹션과 모바일 전용 섹션을 모두 찾는다(kind 로 구분).
  // device-info 가 갤러리·표 안의 사진을 `?` 나 text 로만 보여 줄 때 어떤 위젯을 고칠지 정하는 데 쓴다.
  if (op.name === 'find-widget') {
    if (!op.find) fail('find 가 필요하다');
    const hits = await page.evaluate((find) => [...document.querySelectorAll('.section_wrap')].filter((s) => !s.closest('.hidden-item-wrap')).flatMap((s) => [...s.querySelectorAll('[doz_type=widget]')].map((w) => {
      const imgs = [...w.querySelectorAll('img')].filter((i) => (i.alt + ' ' + i.src).includes(find));
      const bgs = [...w.querySelectorAll('[data-bg],[data-src]')].filter((e) => ((e.getAttribute('data-bg') || '') + (e.getAttribute('data-src') || '')).includes(find));
      const inText = w.textContent.includes(find);
      if (!inText && !imgs.length && !bgs.length) return null;
      const type = (w.querySelector('[data-widget-type]') || { dataset: {} }).dataset.widgetType || [...new Set([...w.querySelectorAll('[id]')].map((e) => e.id.replace(/_w\d.*/, '')).filter((t) => /^[a-z0-9]+$/.test(t)))][0] || '?';
      return { id: w.id, type, section: s.id, kind: s.getAttribute('doz_mobile_section') === 'Y' ? 'mobile-only' : 'pc', repeat: s.getAttribute('doz_header_repeat') === 'Y' || s.getAttribute('doz_footer_repeat') === 'Y', where: [inText && 'text', imgs.length && 'img', bgs.length && 'gallery-image'].filter(Boolean) };
    })).filter(Boolean), op.find);
    return { ok: true, device: await currentDevice(), hits };
  }

  // {id:'s…', hide:true|false}: PC 섹션을 모바일에서 숨기거나 되살린다(모바일 화면의 눈 아이콘). 모바일 전용 섹션과 반복(공통) 섹션은 거부한다.
  if (op.name === 'mobile-hide') {
    if ((await currentDevice()) !== 'mobile') fail('모바일 화면에서만 쓴다(device mobile)');
    const sec = await page.evaluate((id) => { const s = document.getElementById(id); return s && { mobileOnly: s.getAttribute('doz_mobile_section') === 'Y', repeat: s.getAttribute('doz_header_repeat') === 'Y' || s.getAttribute('doz_footer_repeat') === 'Y', hidden: s.getAttribute('doz_mobile_hide') === 'Y' }; }, op.id);
    if (!sec) fail('섹션 없음: ' + op.id);
    if (sec.mobileOnly) fail('모바일 전용 섹션은 숨김 대상이 아니다');
    if (sec.repeat) fail('반복(공통) 섹션은 다른 페이지에도 적용되므로 건드리지 않는다');
    const want = op.hide !== false;
    if (sec.hidden !== want && want) {
      await page.evaluate((id) => { const e = document.getElementById(id); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); if (r.height > innerHeight - 200) window.scrollBy(0, r.top - 140); }, op.id); // 키 큰 섹션은 눈 아이콘(섹션 위쪽)이 상단 바 밑으로 가려져 섹션 위쪽을 보이는 곳으로 올린다
      await wait(600);
      const b = await page.evaluate((id) => { const r = document.querySelector('#' + id + ' .section_eye_btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, op.id);
      await page.mouse.move(b.x, b.y);
      await wait(300);
      await page.mouse.click(b.x, b.y);
      await wait(1200);
    } else if (sec.hidden !== want) {
      // 숨긴 섹션은 높이 0으로 접히고 눈 아이콘이 사라진다. 이웃한 보이는 섹션 경계에 숫자 배지(._hidden_grid_group)가 생기고,
      // 배지를 누르면 '복원할 위젯 선택' 패널에 숨긴 섹션 썸네일이 DOM 순서로 나온다. 대상의 순번 썸네일을 눌러 복원한다.
      await page.evaluate(() => { const c = document.querySelector('.hidden-item-wrap.show_slide ._close'); if (c) c.click(); });
      await wait(600);
      const plan = await page.evaluate((id) => {
        const secs = [...document.querySelectorAll('.section_wrap')].filter((e) => !e.closest('.hidden-item-wrap'));
        const hid = (e) => e.getAttribute('doz_mobile_hide') === 'Y' && e.getAttribute('doz_mobile_section') !== 'Y';
        const i = secs.findIndex((e) => e.id === id);
        let rank = 0, j = i - 1;
        while (j >= 0 && hid(secs[j])) { rank++; j--; }
        const prev = j >= 0 ? secs[j] : null;
        const next = secs.slice(i + 1).find((e) => !hid(e));
        const anchor = prev || next;
        if (anchor) anchor.scrollIntoView({ block: 'center' });
        const ar = anchor && anchor.getBoundingClientRect();
        return { rank, y: ar ? (prev ? ar.bottom : ar.top) : null };
      }, op.id);
      await wait(700);
      const badges = await page.evaluate(() => [...document.querySelectorAll('._hidden_grid_group')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
      if (!badges.length || plan.y == null) fail('복원 배지를 찾지 못함');
      const bd = badges.sort((a, b) => Math.abs(a.y - plan.y) - Math.abs(b.y - plan.y))[0];
      await page.mouse.click(bd.x, bd.y);
      await wait(1200);
      await page.locator('.hidden-item-wrap.show_slide').waitFor({ timeout: 3000 }).catch(() => fail('복원 패널이 열리지 않음'));
      await page.locator('.hidden-item-wrap.show_slide li._hidden_item').first().waitFor({ timeout: 4000 }).catch(() => fail('복원 썸네일이 없음'));
      const items = await page.evaluate(() => [...document.querySelectorAll('.hidden-item-wrap li._hidden_item')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
      const pick = items[plan.rank];
      if (!pick) fail('복원 썸네일을 찾지 못함 items=' + items.length + ' rank=' + plan.rank);
      await page.mouse.click(pick.x, pick.y);
      await wait(1500);
      await page.evaluate(() => { const c = document.querySelector('.hidden-item-wrap.show_slide ._close'); if (c) c.click(); });
      await wait(500);
    }
    const hidden = await page.evaluate((id) => document.getElementById(id).getAttribute('doz_mobile_hide') === 'Y', op.id);
    return { ok: hidden === want, id: op.id, mobileHidden: hidden };
  }

  fail(`알 수 없는 op: ${op.name}`);
}
