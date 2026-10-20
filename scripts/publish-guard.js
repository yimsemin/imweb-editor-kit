// 아임웹 '게시완료'('게시하기') 클릭 차단용 init script (Playwright CLI가 모든 페이지·프레임에 주입한다).
// 게시완료 버튼은 design-mode-magnet 의 open Shadow DOM 안에 있으므로 composedPath()로 검사한다.
(() => {
  if (window.__imwebPublishGuard) return;
  const TEXT = /게시\s*(완료|하기)/;
  const CLASS = /publishButton/i;
  const state = (window.__imwebPublishGuard = { blocked: 0 });

  const isPublish = (el) =>
    el instanceof Element &&
    (CLASS.test(String(el.className)) ||
      (el.matches('button,a,[role=button],input[type=button],input[type=submit]') &&
        (el.textContent || el.value || '').trim().length < 20 &&
        TEXT.test(el.textContent || el.value || '')));

  const block = (e) => {
    if (!e.composedPath().some(isPublish)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    state.blocked++;
    console.warn('[imweb-publish-guard] 게시완료 입력을 차단했습니다. 게시는 사용자가 직접 한다.');
  };

  const events = [
    'click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
    'touchstart', 'touchend', 'keydown', 'keyup', 'keypress', 'submit',
  ];
  for (const t of events) window.addEventListener(t, block, { capture: true });

  // 보조: 버튼 자체를 비활성 표시한다(open Shadow DOM 재귀 탐색).
  const mark = (root) => {
    root.querySelectorAll('*').forEach((el) => {
      if (isPublish(el) && !el.dataset.publishGuard) {
        el.dataset.publishGuard = '1';
        el.style.setProperty('pointer-events', 'none', 'important');
        el.setAttribute('aria-disabled', 'true');
        el.title = '게시는 사용자가 직접 한다 (publish-guard)';
      }
      if (el.shadowRoot) mark(el.shadowRoot);
    });
  };
  setInterval(() => { try { mark(document); } catch (_) {} }, 500);
})();
