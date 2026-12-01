// 게시판 글 작업(사이트 미리보기 화면). `node scripts/imweb.mjs board-<op> '<json>'`으로 실행한다.
// 게시물은 사이트의 게시판 DB 에 저장되며, 디자인 '게시' 전에도 서버에 즉시 반영된다.
// 변경은 게시판 이름이 '!POC-'(테스트)로 시작하거나, '!AI-'(사용자가 수정을 허용한 라이브 DB)로 시작하고 live:true 인 경우만 허용한다. 이름은 관리자 게시물 목록에서 확인한다.
// 호출하는 쪽(imweb.mjs)이 미리보기 탭(https://<도메인>/<메뉴 URL>?preview_mode=1)을 열어 두고 이 파일을 실행한다.
async page => {
  const op = await page.evaluate(() => window.__op);
  const wait = (ms) => page.waitForTimeout(ms);
  const fail = (m) => { throw new Error(m); };
  class BoardAccessError extends Error {}
  const block = (reason) => { throw new BoardAccessError('안전장치: ' + reason); };

  // 화면의 글자(페이지 이름·글 제목에도 접두어가 나올 수 있다)가 아니라 게시판 자체의 이름으로 권한을 정한다.
  // 화면의 게시판 코드(board_code)를 읽고, 관리자 게시물 목록에서 그 코드의 게시판 이름을 확인한다. 하나로 정해지지 않으면 거부한다.
  const boardCodes = async () => {
    const html = await page.content();
    // 목록 화면은 스크립트의 board_code 값, 글쓰기·수정 화면은 저장 대상인 숨은 입력칸(board_code)에 있다. 둘이 다르면 2개가 되어 거부된다.
    const inputs = await page.evaluate(() => [...document.querySelectorAll('input[name=board_code]')].map((e) => e.value).filter(Boolean));
    return [...new Set([...inputs, ...[...html.matchAll(/board_?code["']?\s*[:=,]\s*["']?(b[0-9a-z]{10,})/gi)].map((m) => m[1])])];
  };
  const names = new Map();
  const boardName = async (code) => {
    if (names.has(code)) return names.get(code);
    const admin = await page.context().newPage();
    try {
      await admin.goto(new URL('/admin/contents/post/list?board_code=' + code, page.url()).href);
      const heading = admin.frameLocator('iframe[src*=site-content]').locator('[class*="heading_heading"]').first();
      // 불러오는 동안에는 '전체 게시물'이 보일 수 있어, 다른 이름이 1초 간격으로 두 번 같게 읽힐 때까지 기다린다.
      let last = null;
      for (let k = 0; k < 20; k++) {
        await wait(1000);
        const now = await heading.textContent({ timeout: 500 }).then((t) => t.trim(), () => null);
        if (now && now !== '전체 게시물' && now === last) { names.set(code, now); return now; }
        last = now;
      }
      return null;
    } finally {
      await admin.close();
    }
  };
  const currentBoard = async () => {
    const codes = await boardCodes();
    return { codes: codes.length, name: codes.length === 1 ? await boardName(codes[0]) : null };
  };
  const allowed = (name) => /^!POC-/.test(name || '') || (/^!AI-/.test(name || '') && op.live === true);

  const assertOwnBoard = async () => {
    const b = await currentBoard();
    if (b.codes !== 1) block('이 화면의 게시판을 하나로 정할 수 없다(게시판 코드 ' + b.codes + '개)');
    if (!b.name) block('관리자 게시물 목록에서 게시판 이름을 확인하지 못했다(관리자 로그인 상태를 확인한다)');
    if (op.expectedDb != null && op.expectedDb !== b.name) block('게시판 DB 이름이 시험 대상과 일치하지 않는다');
    if (/^!AI-/.test(b.name) && op.live !== true) block("게시판 '" + b.name + "' 는 라이브 DB(!AI-)다. 사용자의 명시적 승인을 받은 변경에만 live:true 를 넣는다");
    if (!allowed(b.name)) block("게시판 '" + b.name + "' 는 !POC- 또는 !AI- 로 시작하지 않아 변경하지 않는다");
    return b.name;
  };

  const fillEditor = async ({ subject, body, image, replaceImage }) => {
    await page.locator('#post_subject').waitFor({ timeout: 10000 });
    // 본문 에디터(Froala)가 떠야 이미지 조작이 가능하다. 글 수정 화면은 제목이 먼저 보이고 에디터가 늦게 뜬다.
    await page.locator('.fr-element').waitFor({ timeout: 10000 });
    await wait(500);
    if (subject != null) await page.locator('#post_subject').fill(subject);
    if (body != null) {
      await page.locator('.fr-element').click();
      await page.keyboard.press((await page.evaluate(() => /Mac/i.test(navigator.platform))) ? 'Meta+ArrowDown' : 'Control+End'); // 맥에서는 Control+End 가 문서 끝 이동이 아니다
      await page.keyboard.type(body);
    }
    if (replaceImage) {
      // 편집기 안의 이미지를 지운다. 클릭 선택 대신 DOM 에서 직접 제거한 뒤 입력 이벤트를 보내 에디터가 알게 한다.
      await page.evaluate(() => {
        document.querySelectorAll('.fr-element img').forEach((i) => (i.closest('span.fr-img-caption,span.fr-img-wrap,p') && i.parentElement.childNodes.length === 1 ? i.parentElement : i).remove());
        document.querySelector('.fr-element').dispatchEvent(new Event('input', { bubbles: true }));
      });
      await wait(600);
    }
    if (image) {
      await page.locator('input._image_upload_btn').first().setInputFiles(image);
      await wait(4000);
    }
    return await page.locator('.fr-element img').count();
  };
  const save = async () => {
    await assertOwnBoard(); // 글쓰기·수정 화면의 게시판도 같은 조건이어야 저장한다
    await page.locator('button._save_post').click();
    await page.waitForURL(/bmode=view/, { timeout: 15000 });
    await wait(800);
    return { idx: new URL(page.url()).searchParams.get('idx') };
  };

  if (op.name === 'board-info') {
    const board = await currentBoard().catch(() => ({ name: null }));
    if (op.idx != null) {
      const idx = String(op.idx);
      if (!/^\d+$/.test(idx)) fail('idx에는 글 번호를 지정한다');
      if (!board.name || (op.expectedDb != null && op.expectedDb !== board.name)) fail('대상 게시판 이름을 확인하지 못했다');
      const view = new URL(page.url());
      view.searchParams.set('bmode', 'view');
      view.searchParams.set('idx', idx);
      await page.goto(view.href);
      const content = page.locator('.board_view .board_txt_area.fr-view').filter({ visible: true });
      await content.first().waitFor({ timeout: 10000 });
      const actual = new URL(page.url());
      if (actual.searchParams.get('idx') !== idx || actual.searchParams.get('bmode') !== 'view' ||
          (await currentBoard()).name !== board.name || await content.count() !== 1) {
        fail('대상 게시판의 글 보기 화면을 확인하지 못했다');
      }
      const saved = await content.evaluate((e) => ({
        body: e.innerText,
        images: [...e.querySelectorAll('img')].map((img) => img.currentSrc || img.src).filter(Boolean),
      }));
      return { ok: true, url: page.url(), board: board.name, writable: allowed(board.name), post: { idx, ...saved } };
    }
    const posts = await page.evaluate(() => [...document.querySelectorAll('a')].filter((a) => /bmode=view/.test(a.href)).map((a) => ({ idx: new URL(a.href).searchParams.get('idx'), title: a.textContent.trim().slice(0, 40) })));
    return { ok: true, url: page.url(), board: board.name, writable: allowed(board.name), posts: [...new Map(posts.map((p) => [p.idx, p])).values()] };
  }

  if (op.name === 'board-write') {
    // {subject, body?, image?}
    await assertOwnBoard();
    await page.getByText('글쓰기', { exact: true }).filter({ visible: true }).first().click();
    const imgs = await fillEditor(op);
    const r = await save();
    const shown = await page.evaluate((s) => document.body.innerText.includes(s), op.subject);
    return { ok: shown, idx: r.idx, imgs };
  }

  if (op.name === 'board-edit') {
    // {idx, subject?, body?, image?, replaceImage?}  — 글 보기 화면에서 시작한다. 본문 추가는 끝에 이어 쓴다.
    await assertOwnBoard();
    await page.goto(page.url().replace(/\?.*$/, '') + `?bmode=view&idx=${op.idx}`);
    await wait(1500);
    await assertOwnBoard();
    await page.getByText('수정', { exact: true }).first().click();
    const imgs = await fillEditor(op);
    const r = await save();
    const shown = op.subject == null ? true : await page.evaluate((s) => document.body.innerText.includes(s), op.subject);
    return { ok: shown, idx: r.idx, imgs };
  }

  if (op.name === 'board-delete') {
    // {idx, deleteApproval}: 목록과 글 보기 화면에서 승인된 게시판을 확인한 뒤 삭제한다.
    const assertApproved = async () => {
      const board = await assertOwnBoard();
      const approval = op.deleteApproval;
      if (approval?.db !== board || !Array.isArray(approval.ids) || approval.ids.length !== 1 || approval.ids[0] !== String(op.idx)) {
        block('사용자 승인에 기록된 게시판 이름과 글 번호가 삭제 대상과 일치해야 한다');
      }
    };
    try {
      await assertApproved();
      await page.goto(page.url().replace(/\?.*$/, '') + `?bmode=view&idx=${op.idx}`, { waitUntil: 'load' });
      await wait(2000);
      await assertApproved();
      if (new URL(page.url()).searchParams.get('idx') !== String(op.idx)) block('현재 글 번호가 삭제 대상과 일치하지 않는다');
    } catch (error) {
      if (!(error instanceof BoardAccessError)) throw error;
      return { ok: false, code: 'DELETE_BLOCKED', message: error.message };
    }
    // 삭제 확인은 브라우저 confirm 이다. 핸들러를 켜 둔 채 클릭해야 CLI 가 모달 상태로 멈추지 않는다.
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await page.getByText('지우기', { exact: true }).first().click({ noWaitAfter: true });
    // 삭제하면 목록으로 이동한다. 이동이 끝날 때까지 기다린 뒤, 글 보기 주소로 다시 들어가 사라졌는지 본다.
    await page.waitForURL((u) => !/bmode=view/.test(u.toString()), { timeout: 15000 }).catch(() => {});
    await page.waitForLoadState('load').catch(() => {});
    await wait(2000);
    const gone = await page.evaluate((idx) => ![...document.querySelectorAll('a')].some((a) => a.href.includes('idx=' + idx)), String(op.idx)).catch(() => true);
    return { ok: gone, idx: op.idx };
  }

  fail(`알 수 없는 op: ${op.name}`);
}
