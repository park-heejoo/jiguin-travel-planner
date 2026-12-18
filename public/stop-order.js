'use strict';

// Leave a gap in the route where a scheduled place has no known location.
function routeSegments(stops) {
  const runs=[[]];
  for(const [id] of stops){
    const xy=place(id)?.xy;
    if(xy)runs.at(-1).push(xy);
    else if(runs.at(-1).length)runs.push([]);
  }
  const lines=runs.filter(run=>run.length>1);
  return lines.length===1?lines[0]:lines;
}

// A stop and its optional time move together. Keep the current zoom and selected pin.
function moveStop(from,to,focus=false) {
  const d=trip().days[day], list=$('#stoplist');
  if(!list || from===to || from<0 || from>=d.stops.length || to<0 || to>=d.stops.length) return;
  const [stop]=d.stops.splice(from,1);
  d.stops.splice(to,0,stop);
  save();
  list.innerHTML=stopList(d);
  const order=new Map(d.stops.map(([id],i)=>[id,i+1]));
  for(const pinInfo of mapPins) {
    pinInfo.n=order.get(pinInfo.id);
    pinInfo.m.setIcon(pin(pinInfo.n,pinInfo.id===sel));
  }
  mapPins.sort((a,b)=>a.n-b.n);
  if(routeLine) routeLine.setLatLngs(routeSegments(d.stops));
  if(focus) list.querySelector('[data-from="'+to+'"]').focus();
  toast(place(stop[0]).name+' · '+(to+1)+'번째로 이동했어요.');
}

function bindStopOrder(list) {
  let drag=null;
  const handles='.move-stop';
  list.addEventListener('keydown',e=>{
    const grip=e.target.closest(handles);
    if(!grip || drag || !['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const from=Number(grip.dataset.from);
    moveStop(from,{ArrowUp:from-1,ArrowDown:from+1,Home:0,End:list.children.length-1}[e.key],true);
  });
  // A tap offers the same action without holding the handle.
  list.addEventListener('click',e=>{
    const grip=e.target.closest(handles);
    if(!grip) return;
    const from=Number(grip.dataset.from);
    const name=place(trip().days[day].stops[from][0]).name;
    modal('순서 변경',`<p class="bodytext">${esc(name)}</p>
      <div class="order-actions">
        <button class="plain" data-step="-1" ${from===0?'disabled':''}>${icon('ArrowUp')} 위로</button>
        <button class="plain" data-step="1" ${from===list.children.length-1?'disabled':''}>${icon('ArrowDown')} 아래로</button>
      </div>`);
    for(const el of dlog.querySelectorAll('[data-step]')) el.onclick=()=>{
      close();
      if(list.isConnected) moveStop(from,from+Number(el.dataset.step),true);
    };
  });

  function start(e) {
    const row=e.target.closest('.stop-row'), grip=row?.querySelector(handles);
    if(e.target.closest('.quick-edit') || !grip || !e.isPrimary || e.button!==0 || drag) return;
    if(e.pointerType!=='mouse' && !grip.contains(e.target)) return;
    const from=Number(grip.dataset.from);
    const rect=row.getBoundingClientRect();
    drag={row,from,rect,id:e.pointerId,startY:e.clientY,y:e.clientY,offset:e.clientY-rect.top};
    const controller=new AbortController(), opts={signal:controller.signal};
    const finish=commit=>{
      if(!drag) return;
      controller.abort();
      const {ghost,frame}=drag;
      drag=null;
      if(!ghost) return;
      cancelAnimationFrame(frame);
      ghost.remove();
      list.classList.remove('sorting');
      row.classList.remove('drop-space');
      if(!list.isConnected || !list.contains(row)) return;
      const to=Array.from(list.children).indexOf(row);
      if(from===to) return;
      if(commit) moveStop(from,to);
      else list.innerHTML=stopList(trip().days[day]);
    };
    const cancel=()=>finish(false);
    const position=()=>{
      if(!row.isConnected) {cancel();return}
      const bounds=list.getBoundingClientRect();
      const top=Math.max(bounds.top,Math.min(bounds.bottom-rect.height,drag.y-drag.offset));
      drag.ghost.style.transform='translateY('+top+'px)';
      // Let the pointer cross the first/last midpoint even when the ghost is clamped.
      const middle=drag.y-drag.offset+rect.height/2;
      // Keep the original row as a placeholder. Move it past each neighbour's midpoint.
      let next=row.nextElementSibling,prev=row.previousElementSibling;
      while(next && middle>next.getBoundingClientRect().top+next.offsetHeight/2) {
        list.insertBefore(row,next.nextElementSibling);
        next=row.nextElementSibling;
      }
      while(prev && middle<prev.getBoundingClientRect().top+prev.offsetHeight/2) {
        list.insertBefore(row,prev);
        prev=row.previousElementSibling;
      }
    };
    const scroll=()=>{
      if(!drag) return;
      const {top,bottom,height}=list.getBoundingClientRect();
      const edge=Math.min(54,height/4);
      const delta=drag.y<top+edge?-Math.min(15,(top+edge-drag.y)/3):drag.y>bottom-edge?Math.min(15,(drag.y-bottom+edge)/3):0;
      if(delta && list.scrollHeight>list.clientHeight) {
        list.scrollTop+=delta;
        position();
      }
      if(drag) drag.frame=requestAnimationFrame(scroll);
    };
    window.addEventListener('pointermove',event=>{
      if(event.pointerId!==drag.id) return;
      drag.y=event.clientY;
      if(!drag.ghost) {
        if(Math.abs(drag.startY-drag.y)<5) return;
        list.setPointerCapture(drag.id);
        const ghost=drag.ghost=row.cloneNode(true);
        ghost.inert=true;
        ghost.classList.add('drag-card');
        ghost.style.cssText='top:0;left:'+(rect.left-9)+'px;width:'+(rect.width+18)+'px;--day-color:'+dayColors[day%dayColors.length];
        list.parentNode.append(ghost);
        row.classList.add('drop-space');
        list.classList.add('sorting');
        drag.frame=requestAnimationFrame(scroll);
      }
      position();
    },opts);
    window.addEventListener('pointerup',event=>{
      if(event.pointerId!==drag.id) return;
      if(drag.ghost){drag.y=event.clientY;position()}
      finish(true);
    },opts);
    window.addEventListener('pointercancel',event=>{if(event.pointerId===drag.id) cancel()},opts);
    list.addEventListener('lostpointercapture',event=>{if(event.target===list) cancel()},opts);
    window.addEventListener('keydown',event=>{if(event.key==='Escape') cancel()},opts);
    for(const type of ['blur','resize','hashchange']) window.addEventListener(type,cancel,opts);
  }
  list.addEventListener('pointerdown',start);
}
