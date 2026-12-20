(() => {
  'use strict';
  const mobile = matchMedia('(max-width:640px) and (min-height:471px)');
  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const levels = ['full', 'half', 'peek'];
  const labels = {
    half: '지도 크게 보기 (위·아래로 밀어 시트 조절)',
    peek: '일정 전체 보기 (위·아래로 밀어 시트 조절)',
    full: '일정 시트 기본 크기로 돌아가기'
  };
  let state = 'half', current, reset;

  function mount() {
    const board = document.querySelector('main .travel-board');
    if (current === board) return;
    reset?.();
    current = board;
    reset = null;
    const panel = board?.querySelector('.itin');
    const list = panel?.querySelector('#stoplist');
    const wrap = board?.querySelector('.mapwrap');
    if (!list || !wrap) return;
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'sheet-handle';
    panel.prepend(handle);

    let drag, stops, position, frame, scrollFrame, skipClick = false;
    let savedScroll = list.scrollTop, lastId = '', lastScroll = savedScroll;
    const view = map;
    const active = () => mobile.matches && board.isConnected && map === view;
    function resizeMap() {
      if (active() && wrap.clientHeight) view.invalidateSize({animate:false,pan:true});
    }
    function layout(level) {
      if (level === 'half') delete board.dataset.sheet;
      else board.dataset.sheet = level;
    }
    // Extend only already overflowing lists, so the final row can also reach the top.
    function alignTail() {
      if (stops) return;
      const last = list.lastElementChild;
      let gap = 0;
      if (last && active() && state==='half') {
        const rect = last.getBoundingClientRect();
        const bottom = rect.bottom-list.getBoundingClientRect().top+list.scrollTop;
        if (bottom>list.clientHeight+1) gap = Math.max(0, Math.ceil(list.clientHeight-rect.height));
      }
      list.style.setProperty('--tail-space',gap+'px');
    }
    const sizeObserver = new ResizeObserver(alignTail);
    sizeObserver.observe(list);
    function commit(level) {
      cancelAnimationFrame(frame);
      stops = null;
      drag = null;
      state = level;
      delete board.dataset.sliding;
      for (const prop of ['--sheet-y','--sheet-map','--sheet-gap']) board.style.removeProperty(prop);
      layout(level);
      handle.dataset.state = level;
      handle.setAttribute('aria-label',labels[level]);
      resizeMap();
      alignTail();
      if (level !== 'peek') {
        list.scrollTop = savedScroll;
        lastScroll = list.scrollTop;
      }
    }
    commit(state);

    // Measure the three real layouts once. Keep the Leaflet canvas at a constant
    // size during the gesture so dragging doesn't rebuild map tiles every frame.
    function begin() {
      cancelAnimationFrame(frame);
      if (stops) return;
      if (state !== 'peek') savedScroll = list.scrollTop;
      view.stop();
      const top = board.getBoundingClientRect().top;
      stops = {};
      for (const level of levels) {
        layout(level);
        stops[level] = panel.getBoundingClientRect().top - top;
      }
      board.style.setProperty('--sheet-map',wrap.getBoundingClientRect().height+'px');
      layout('half');
      board.dataset.sliding = '';
      draw(stops[state]);
      resizeMap();
      list.scrollTop = savedScroll;
    }
    function draw(y) {
      position = Math.max(stops.full,Math.min(stops.peek,y));
      board.style.setProperty('--sheet-y',position+'px');
      board.style.setProperty('--sheet-gap',Math.min(13,position)+'px');
    }
    function settle(level) {
      cancelAnimationFrame(frame);
      const start = position, distance = stops[level] - start;
      if (reduce.matches || Math.abs(distance)<1) return commit(level);
      const duration = Math.min(320,170+Math.abs(distance)*0.32);
      const time = performance.now();
      function step(now) {
        if (!active()) return;
        const t = Math.max(0,(now-time)/duration);
        if (t>=1) return commit(level);
        draw(start+distance*(1-(1-t)**3));
        frame = requestAnimationFrame(step);
      }
      frame = requestAnimationFrame(step);
    }
    handle.addEventListener('pointerdown', e => {
      if (!active() || drag || !e.isPrimary || e.button!==0) return;
      skipClick = false;
      if (stops) cancelAnimationFrame(frame);
      drag = {id:e.pointerId,start:e.clientY,last:e.clientY,time:e.timeStamp,speed:0};
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', e => {
      if (drag?.id!==e.pointerId) return;
      const dy = e.clientY-drag.start;
      if (!skipClick && Math.abs(dy)<4) return;
      if (!skipClick) {
        skipClick = true;
        begin();
        drag.origin = position;
      }
      const dt = e.timeStamp-drag.time;
      if (dt>0) drag.speed = (e.clientY-drag.last)/dt;
      drag.last = e.clientY;
      drag.time = e.timeStamp;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(()=>draw(drag.origin+dy));
    });
    function release(e) {
      if (drag?.id!==e.pointerId) return;
      const gesture = drag;
      drag = null;
      if (!skipClick || e.type!=='pointerup') {
        if (stops) settle(state);
        return;
      }
      const dy = e.clientY-gesture.start;
      draw(gesture.origin+dy);
      const speed = e.timeStamp-gesture.time<90 ? gesture.speed : 0;
      const projected = position+Math.max(-120,Math.min(120,speed*120));
      const nearest = y => levels.reduce((a,b)=>Math.abs(stops[a]-y)<Math.abs(stops[b]-y)?a:b);
      let next = nearest(projected);
      const from = nearest(gesture.origin);
      if (next===from && Math.abs(dy)>38 && speed*dy>=0)
        next = levels[levels.indexOf(from)+Math.sign(dy)] || from;
      settle(next);
    }
    for (const type of ['pointerup','pointercancel','lostpointercapture']) handle.addEventListener(type,release);
    handle.addEventListener('click', e => {
      if (!active() || (skipClick && e.detail)) return;
      begin();
      settle(levels[(levels.indexOf(state)+1)%levels.length]);
    });

    // Follow only user scrolling. Never re-render the list or scroll it from a map pan.
    function follow() {
      if (!active() || stops || state!=='half' || list.classList.contains('sorting')) return;
      const y = list.scrollTop;
      if (y===lastScroll) return;
      lastScroll = savedScroll = y;
      if (y<=0) {
        lastId = '';
        view.stop();
        fitMap();
        return;
      }
      const top = list.getBoundingClientRect().top;
      let id = '';
      for (const row of list.querySelectorAll('.stop[data-id]')) {
        if (id && row.getBoundingClientRect().top>top+1) break;
        if (hasPoint(place(row.dataset.id))) id = row.dataset.id;
      }
      if (!id || lastId===id) return;
      lastId = id;
      view.stop();
      const xy = place(id).xy;
      if (view.getZoom()!==14) view.setView(xy,14,{animate:false});
      else view.panTo(xy,{animate:!reduce.matches,duration:0.24});
    }
    list.addEventListener('scroll',()=>{
      if (stops || state==='peek') return;
      if (state==='full') {
        savedScroll = list.scrollTop;
        return;
      }
      cancelAnimationFrame(scrollFrame);
      scrollFrame = requestAnimationFrame(follow);
    },{passive:true});
    board.addEventListener('click',e=>{
      if (e.target.closest('.stop,.mapwrap')) {
        lastId = '';
        // Click handlers can reveal a selected row programmatically.
        queueMicrotask(()=>{lastScroll = list.scrollTop});
      }
    });
    reset = () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(scrollFrame);
      if (board.isConnected) commit(state);
      else sizeObserver.disconnect();
    };
  }
  function init() {
    const main = document.querySelector('main');
    if (!main) return;
    mount();
    new MutationObserver(mount).observe(main,{childList:true,subtree:true});
    mobile.addEventListener('change',()=>reset?.());
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
