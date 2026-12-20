(() => {
  'use strict';
  const mql = window.matchMedia('(max-width: 640px) and (min-height: 471px)');
  const ORDER = ['half', 'peek', 'full'];
  const LABELS = {
    half: '지도 크게 보기 (위·아래로 밀어 시트 조절)',
    peek: '일정 전체 보기 (위·아래로 밀어 시트 조절)',
    full: '일정 시트 기본 크기로 돌아가기'
  };
  let sheetState = 'half';
  let resizeTimer = 0;

  function syncMap() {
    clearTimeout(resizeTimer);
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      resizeTimer = setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
    });
  }

  function applyState(board, handle, next) {
    sheetState = ORDER.includes(next) ? next : 'half';
    if (sheetState === 'half') delete board.dataset.sheet;
    else board.dataset.sheet = sheetState;
    handle.dataset.state = sheetState;
    handle.setAttribute('aria-label', LABELS[sheetState]);
    if (mql.matches) syncMap();
  }

  function mount() {
    const board = document.querySelector('main .travel-board');
    const itin = board?.querySelector('.itin');
    if (!board || !itin || itin.querySelector('.sheet-handle')) return;

    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'sheet-handle';
    itin.prepend(handle);
    applyState(board, handle, sheetState);

    let startY = null, moved = false, lastSwipeAt = 0;

    handle.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      startY = e.clientY;
      moved = false;
      try { handle.setPointerCapture(e.pointerId); } catch {}
    });
    handle.addEventListener('pointermove', e => {
      if (startY !== null && Math.abs(e.clientY - startY) > 10) moved = true;
    });
    handle.addEventListener('pointerup', e => {
      if (startY === null) return;
      const dy = e.clientY - startY;
      startY = null;
      let next = sheetState;
      if (dy < -32) {
        lastSwipeAt = performance.now();
        next = sheetState === 'peek' ? 'half' : 'full';
      } else if (dy > 32) {
        lastSwipeAt = performance.now();
        next = sheetState === 'full' ? 'half' : 'peek';
      } else if (moved) {
        lastSwipeAt = performance.now();
      }
      if (next !== sheetState) applyState(board, handle, next);
    });
    handle.addEventListener('pointercancel', () => {
      startY = null;
      moved = false;
    });
    handle.addEventListener('click', () => {
      if (performance.now() - lastSwipeAt < 400) return;
      const next = ORDER[(ORDER.indexOf(sheetState) + 1) % ORDER.length];
      applyState(board, handle, next);
    });
  }

  function init() {
    const main = document.querySelector('main');
    if (!main) return;
    mount();
    new MutationObserver(mount).observe(main, { childList: true, subtree: true });
    mql.addEventListener('change', () => {
      if (mql.matches && document.querySelector('main .travel-board')) syncMap();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
