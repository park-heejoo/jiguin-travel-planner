'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
function icon(k,n=18){return `<svg class="ic" aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]||ICONS.MapPin}</svg>`}
function button(act,label,ic,cls='plain',attr=''){return `<button class="${cls}" data-act="${act}" ${attr}>${ic?icon(ic,17):''}${esc(label)}</button>`}
const key=null;
// The self-hosted app starts empty. Import the optional JSON fixture to explore it.
const inBoard=false;
let db={trips:[],active:'',recent:{}};
const accountCache=document.querySelector('meta[name="jiguin-cache"]')?.content||'';
const originalTrips={trips:[]};
const visibleTrips=all=>all;
const tripSync=createTripSync({
 db,defaults:originalTrips,account:accountCache,legacyKey:null,preview:inBoard,
 onChange:(ids,count)=>{
   const removed=[...ids].some(id=>window.jiguinFirebase.family?.received(id)&&!db.trips.some(t=>t.id===id));
   if(removed){
     const previous=$('.trip-heading')?.dataset.trip;
     const left=previous&&!db.trips.some(t=>t.id===previous);
     const expired=el=>ids.has(el.dataset.id)&&window.jiguinFirebase.family?.received(el.dataset.id)&&
       !db.trips.some(t=>t.id===el.dataset.id);
     if(dlog.open&&(left||[...dlog.querySelectorAll('[data-id]')].some(expired))){
       close();$('#modalBody').replaceChildren();
     }
     if(left){
       history.replaceState(null,'',location.pathname+location.search+'#home');
       resetDay();window.bDesktop?.reset();render();
     }else refreshSyncedTrips(ids,count);
     toast('공유가 중지된 여행을 목록에서 뺐어요.');
   }else refreshSyncedTrips(ids,count);
 },
 status:value=>syncLabel(value),
 busy:()=>!!(dlog.open&&!$('#syncTools')||$('#stoplist.sorting')||document.activeElement?.matches('input,select,textarea,[contenteditable]')),
 copyTrip:t=>({...t,name:tripCity(t)+' (사본)',country:countryOf(t),demo:false,id:uid()})
});
const requestedTrip=new URLSearchParams(location.search).get('trip');
if(requestedTrip && db.trips.some(t=>t.id===requestedTrip)){
  db.active=requestedTrip;
  if(!inBoard)history.replaceState(null,'',location.pathname+location.hash);
}
function save(){tripSync.save()}
const trip=()=>db.trips.find(t=>t.id===db.active)||db.trips[0];
function cityNames(text){
 return text.split(/[,，、·ㆍ・]+/u).map(name=>name.trim()).filter(Boolean).join(' · ');
}
function tripCity(t) {
 return cityNames(t.name).replace(/\s+여행$/, '') || t.name;
}
const place=id=>trip().custom[id]||PLACES[id];
const isoDay=(start,i)=>{const t=new Date(start+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+i);return t};
function date(t,i,weekday=false){const d=isoDay(t.start,i);return `${d.getUTCMonth()+1}.${d.getUTCDate()}${weekday?' ('+'일월화수목금토'[d.getUTCDay()]+')':''}`}
function range(t){
 const first=t.start.slice(0,4),i=t.days.length-1;
 const start=first+'. '+date(t,0,true);
 if(!i)return start;
 const last=String(isoDay(t.start,i).getUTCFullYear());
 return start+' – '+(last===first?'':last+'. ')+date(t,i,true);
}
const dayspan=t=>t.days.length===1?'당일':(t.days.length-1)+'박 '+t.days.length+'일';
function uid(){return 'u'+crypto.randomUUID()}
let screen='home',day=0,sel='',map=null,routeLine=null,mapPins=[],routeMode='',savedFilter='전체',bookFilter='전체',homeFilter='전체',query='',toastTimer;
const dlog=$('#dialog');
function toast(msg){const t=$('#toast');t.textContent=msg;t.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.style.display='none',2300)}
function modal(title,html,action="",back=false){
 destroyPicker();
 const closeButton=button('close','',back?'ChevronLeft':'X','xbtn','aria-label="닫기"');
 $('#modalBody').innerHTML=`<div class="modhead">${back?closeButton:''}<h2 id="dialogTitle">${esc(title)}</h2>${action}${back?'':closeButton}</div>${html}`;
 if(!dlog.open)dlog.showModal();
 dlog.scrollTop=0;
}
function close(){destroyPicker();if(dlog.open)dlog.close()}
// Selection is local to the open itinerary. Never revive a day from a saved trip.
function activeDay(){return Math.min(Math.max(0,day),trip().days.length-1)}
function resetDay(){day=0;sel='';routeMode=''}
function nav(){return Object.entries(NAV).map(([k,[label,ic]])=>`<a class="navlink ${k===screen?'on':''}" href="#${k}" ${k===screen?'aria-current="page"':''}>${icon(ic)}${label}</a>`).join('')}
function changeScreen(k){if(!NAV[k])k='home';if(location.hash==='#'+k){render();window.scrollTo(0,0)}else location.hash=k}
// Only day buttons and explicit links to a specific stop or ticket select another day.
function goDay(n,focus='',mode=''){
 day=n;sel=focus;routeMode=mode;close();changeScreen('plan')
}
function enterTrip(id){
 db.active=id;resetDay();query='';savedFilter=bookFilter='전체';
 const added=typeof flightItinerary!=='undefined'&&!inBoard&&flightItinerary.repair(trip());
 save();changeScreen('plan');
 if(added)toast('기존 예약을 일정에 연결했어요.');
}
function pills(labels,chosen,act){return `<div class="filters">${labels.map(k=>button(act,k,'','pill'+(chosen===k?' on':''),`data-value="${esc(k)}" aria-pressed="${chosen===k}"`)).join('')}</div>`}
function thumb(p){return `<span class="thumb">${icon(p.ic,20)}</span>`}
const tripDayMs=86400000;
function tripIndex(trips,today){
 const current=[],future=[],past=[];
 for(const t of trips){
   const start=Date.parse(t.start+'T00:00:00Z');
   const untilStart=Math.round((start-today)/tripDayMs);
   const remaining=untilStart+t.days.length-1;
   const item={t,untilStart,remaining};
   if(remaining<0)past.push(item);
   else if(untilStart<=0)current.push(item);
   else future.push(item);
 }
 current.sort((a,b)=>a.remaining-b.remaining||b.untilStart-a.untilStart);
 future.sort((a,b)=>a.untilStart-b.untilStart);
 past.sort((a,b)=>b.remaining-a.remaining);
 return {ahead:[...current,...future],past};
}
function stopList(d){
 return d.stops.map(([id,at],i)=>{
   const p=place(id);
   const detail=[p.tag,p.city,!hasPoint(p)?(p.address?'주소 저장':'위치 미등록'):''].filter(Boolean).map(esc).join(' · ');
   const handle=d.stops.length<2?'':`<button type="button" class="move-stop" data-from="${i}" aria-label="${esc(p.name)} 순서 변경" aria-keyshortcuts="ArrowUp ArrowDown" title="끌어서 순서 변경 · 위아래 방향키로 이동">${icon('GripVertical',20)}</button>`;
   return `<div class="stop-row"><button class="stop ${id===sel?'sel':''}" data-act="pickstop" data-id="${esc(id)}" aria-pressed="${id===sel}">
     ${at?'<time>'+esc(at)+'</time>':''}
     <span class="num">${i+1}</span>
     <span class="stop-name"><strong>${esc(p.name)}</strong>${detail?'<small>'+detail+'</small>':''}</span>
   </button>${id===sel?button("editplace","수정","","quick-edit",'data-id="'+esc(id)+'"'):''}${handle}</div>`;
 }).join('');
}
const tripColors=['#58ae9d','#7399cd','#ed685c','#df9c3b','#a68bd0','#dc7998','#5c9db8','#779e64','#d68b5b'];
const dayColors=['#167e82','#8d60a5','#3161c8','#b04970','#916325','#3b765b','#bf4e36','#167299','#57569b'];
function mobileTripDates(t){
 const i=t.days.length-1;
 const startYear=t.start.slice(0,4),endYear=String(isoDay(t.start,i).getUTCFullYear());
 if(startYear!==endYear)return esc(startYear.slice(-2)+'.'+date(t,0)+' – '+endYear.slice(-2)+'.'+date(t,i));
 const shortDate=n=>esc(date(t,n))+'<span class="weekday">('+'일월화수목금토'[isoDay(t.start,n).getUTCDay()]+')</span>';
 return `<span class="trip-year">${esc(startYear)}. </span>${shortDate(0)}${i?' – '+shortDate(i):''}`;
}
// One header across all three trip views. Keep actions relevant to the current view.
function tripHeading(view){
 const t=trip(),dates=esc(range(t));
 const action=(act,label,glyph,cls='')=>`<button type="button" class="trip-action ${cls}" data-act="${act}" aria-label="${label}" title="${label}">${icon(glyph,19)}<span>${label}</span></button>`;
 const controls=view==='plan'?action('offline','전체 일정 저장','Download'):
   view==='saved'?action('newnote','메모 추가','NotebookPen','wide-action')+action('newplace','장소 추가','Plus','wide-action')+
     action('newentry','장소 또는 메모 추가','Plus','compact-action'):
   action('newbooking','예약 추가','Plus');
 return `<header class="trip-heading" data-trip="${esc(t.id)}">
   <a class="trip-back" href="#home" aria-label="내 여행으로 돌아가기">${icon('ChevronLeft',22)}</a>
   <div class="trip-identity">
    <h1>${esc(tripCity(t))}</h1>
    <p title="${dates}"><span class="trip-date-long">${dates}</span><span class="trip-date-short" aria-hidden="true">${mobileTripDates(t)}</span></p>
   </div>
   <div class="trip-actions">${controls}</div>
  </header>`;
}
function plan(){
 const t=trip(),d=t.days[day];
 const tabs=t.days.map((_,i)=>`<button class="daytab ${i===day?'on':''}" data-act="day" data-day="${i}" aria-pressed="${i===day}" aria-label="${i+1}일차 ${date(t,i,true)}"><b>${i+1}일차</b><small>${date(t,i,true)}</small></button>`).join('');
 return `<section class="board travel-board" style="--day-color:${dayColors[day%dayColors.length]}">
 <div class="itin"><div class="day-strip">
  <button type="button" class="day-step" aria-label="이전 일차 보기" hidden>${icon('ChevronLeft',18)}</button>
  <div class="daytabs" role="group" aria-label="여행 날짜">${tabs}</div>
  <button type="button" class="day-step" aria-label="다음 일차 보기" hidden>${icon('ChevronRight',18)}</button>
 </div>
 <div class="panelhead">
   <div class="day-date"><time datetime="${isoDay(t.start,day).toISOString().slice(0,10)}">${date(t,day,true)}</time></div>
 </div>
 <div id="stoplist" role="region" aria-label="하루 일정" tabindex="0">${d.stops.length?stopList(d):'<p class="sub">첫 장소를 일정에 담아 보세요.</p>'}</div>${button('addstop','장소 추가','Plus','addstop')}</div>
 <div class="mapwrap"><div id="map" class="mapcanvas" aria-label="선택한 날짜의 일정 지도"></div><div class="maptools"><button data-act="fit">${icon('Scan',16)} 동선 전체</button><div class="mapcontrols"><button data-act="zoomin" aria-label="지도 확대">${icon('Plus',17)}</button><button data-act="zoomout" aria-label="지도 축소">${icon('Minus',17)}</button></div></div><span class="map-status" role="status" hidden>지도를 불러올 수 없어요. 인터넷 연결을 확인해 주세요.</span><button class="maplabel" data-act="mapdetail" hidden></button></div></section>`;
}
function bookingFilters(){
 const keys=['flight','rail','stay',...Object.keys(VISIT_TYPES)];
 return `<div class="booking-categories">
  ${pills(['전체',...keys.map(key=>KIND[key][0])],bookFilter,'bookFilter')}
  <button class="shelf-more" type="button" hidden aria-label="다음 분류 보기">${icon('ChevronRight',17)}</button>
 </div>`;
}
// Previous style retained for the first comparison page.
function ticket(b){
 const t=trip(),[kind,ic]=KIND[b.kind],hotel=b.kind==='stay';
 if(VISIT_TYPES[b.kind]){
  const timing=visitTime(b),meta=visitMeta(b);
  return `<button type="button" class="ticket ticket-visit ticket${b.kind}" data-act="booking" data-id="${esc(b.id)}">
   <div class="spread"><span class="type"><span class="icondisc">${icon(ic,17)}</span>${kind}</span><small>${date(t,b.day,true)}</small></div>
   <div><h3>${esc(b.from)}</h3>${b.subfrom?'<span class="code">'+esc(b.subfrom)+'</span>':''}</div>
   ${timing||meta?`<div class="ticketfoot"><span>${esc(timing)}</span><span>${esc(meta)}</span></div>`:''}
  </button>`;
 }
 return `<button class="ticket ticket${b.kind}" data-act="booking" data-id="${esc(b.id)}"><div class="spread"><span class="type"><span class="icondisc ${b.kind==='flight'?'sage':hotel?'apricot':''}">${icon(ic,17)}</span>${kind}</span><small>${date(t,b.day,true)}</small></div>
 ${hotel?`<div><h3>${esc(b.from)}</h3><span class="code">${esc(b.subfrom)}</span></div>`:`<div class="rline"><div><h3>${esc(b.from)}</h3><span class="code">${esc(b.subfrom)}</span></div><span class="track">${icon(ic,18)}</span><div><h3>${esc(b.to)}</h3><span class="code">${esc(b.subto)}</span></div></div>`}
 <div class="ticketfoot"><span>${b.at?(hotel?'체크인 ':'출발 ')+esc(b.at):''}</span><span>${hotel?'체크아웃 '+date(t,b.until??b.day):b.end?'도착 '+esc(b.end):''}</span></div></button>`}
function reservations(){
 const t=trip(),list=t.bookings.filter(b=>bookFilter==='전체'||KIND[b.kind][0]===bookFilter).sort((a,b)=>a.day-b.day||(a.at||'').localeCompare(b.at||''));
 if(inBoard && window.ticketStudy)return window.ticketStudy(list);
 return `<section class="booking-pane booking-pass-list" aria-label="예약">
   ${bookingFilters()}
   <div class="booking-scroll">
    <div class="tickets">${list.length?list.map(window.tripPass).join(''):'<div class="empty">등록한 예약이 없어요.</div>'}</div>
    ${t.demo&&list.length?'<p class="footnote">날짜와 시각은 화면 확인용 예시예요.</p>':''}
   </div>
  </section>`;
}
function render(){
 if(!trip()&&location.hash!=='#home')history.replaceState(null,'',location.pathname+location.search+'#home');
 if(location.hash!=='#plan')resetDay();
 dayStripObserver?.disconnect();
 if(location.hash==='#saved' && screen!=='saved'){
   savedFilter='전체';query='';libraryView.focus='';
 }
 if(map){map.remove();map=null}mapPins=[];routeLine=null;screen=location.hash.slice(1);if(!NAV[screen])screen='home';
 day=trip()?activeDay():0;document.title=NAV[screen][0]+' · 지구인';
 document.body.classList.toggle('on-trip-index',screen==='home');
 document.body.classList.toggle('trip-view',screen!=='home');
 document.body.classList.toggle('on-plan',screen==='plan');
 document.body.classList.toggle('on-saved',screen==='saved');
 $('#topnav').innerHTML=$('#bottomnav').innerHTML=screen==='home'?'':nav();
 const homeLink=window.bDesktop && $('#bottomnav a[href="#home"]');
 if(homeLink){
   homeLink.setAttribute('aria-label','지구인 홈');
   homeLink.innerHTML='<img class="nav-mark" src="assets/jiguin.png" alt="지구인">';
 }
 const page=$('#main');
 page.scrollTop=0;
 page.setAttribute('aria-label',NAV[screen][0]);
 page.innerHTML=screen==='home'?home():tripHeading(screen)+({plan,saved,bookings:reservations})[screen]();
 if(screen==='home')bindHome();
 if(window.syncLabel)syncLabel(tripSync.read());
 if(screen==='plan'){
   mountMap();
   bindStopOrder($('#stoplist'));
   revealSelectedStop();
   bindDayStrip();
 }
 if(screen==='saved')mountCollection();
 if(screen==='bookings'){
   const bookingCategories=page.querySelector('.booking-categories');
   if(bookingCategories)setupCategoryScroll(bookingCategories,bookingCategories.querySelector('.filters'),66);
   else page.querySelector('.booking-pane .filters .on')?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
}
function mountMap(){
 let t=trip(),d=t.days[day],stops=d.stops.filter(([id])=>hasPoint(place(id)));
 if(!d.stops.some(([id])=>id===sel))sel='';
 map=L.map('map',{zoomControl:false,attributionControl:false,minZoom:worldMinZoom($('#map')),maxZoom:mapMaxZoom,
   maxBounds:[[-85.05113,-180],[85.05113,180]],maxBoundsViscosity:1,worldCopyJump:true,zoomSnap:1,scrollWheelZoom:true});
 mountBasemap(map);
 if(stops.length>1)routeLine=L.polyline(routeSegments(d.stops),{color:'#545669',weight:3.5,dashArray:'1 8',lineCap:'round',opacity:.76,interactive:false}).addTo(map);
 for(const [id] of stops){const p=place(id),n=d.stops.findIndex(s=>s[0]===id)+1;const m=L.marker(p.xy,{icon:pin(n,sel===id),title:p.name,alt:p.name}).addTo(map);m.bindTooltip(esc(p.name),{direction:'top',offset:[0,-15]});m.on('click',()=>highlight(id,false));mapPins.push({id,n,m})}
 if(sel&&hasPoint(place(sel))&&!routeMode.startsWith('rail:'))map.setView(place(sel).xy,14);else fitMap(routeMode.startsWith('rail:'));
 if(d.stops.length)$('#stoplist').innerHTML=stopList(d);mapLabel();
}
function pin(n,on){return L.divIcon({className:'pointwrap',html:'<span class="mapnumber '+(on?'sel':'')+'">'+n+'</span>',iconSize:[32,32],iconAnchor:[16,16]})}
function fitMap(all=false){
 let pts=mapPins;if(routeMode.startsWith('rail:')&&all){const ids=trip().bookings.find(b=>b.kind==='rail'&&b.id===routeMode.slice(5))?.point||[];pts=pts.filter(p=>ids.includes(p.id))}
 if(!pts.length){
   const first=trip().days.flatMap(d=>d.stops).map(s=>place(s[0])).find(hasPoint);
   showPoints(map,first?[first.xy]:[],12);
   return;
 }
 map.fitBounds(L.latLngBounds(pts.map(p=>place(p.id).xy)),{padding:[35,52],maxZoom:14,animate:false});
}
function mapLabel(){
 const el=$('.maplabel');
 if(!el)return;
 el.hidden=!sel;
 const missing=sel&&!hasPoint(place(sel));
 el.dataset.act=missing?'editplace':'mapdetail';
 el.dataset.id=sel;
 el.innerHTML=sel?icon('MapPin',15)+' '+esc(place(sel).name)+(missing?' · 위치 추가':' · 상세'):'';
}
function revealSelectedStop(){
 const list=$('#stoplist'),row=list?.querySelector('.stop.sel');
 if(!row)return;
 const bounds=list.getBoundingClientRect(),rowRect=row.getBoundingClientRect();
 if(rowRect.top<bounds.top)list.scrollTop+=rowRect.top-bounds.top;
 else if(rowRect.bottom>bounds.bottom)list.scrollTop+=rowRect.bottom-bounds.bottom;
}
function highlight(id,pan){sel=id;routeMode='';if(map){if(pan&&hasPoint(place(id)))map.setView(place(id).xy,14,{animate:false});for(const x of mapPins){x.m.setIcon(pin(x.n,x.id===id));if(x.id===id)x.m.openTooltip();else x.m.closeTooltip()}}$('#stoplist').innerHTML=stopList(trip().days[day]);revealSelectedStop();mapLabel()}

// Keep the timeline and map stationary while swiping or paging through dates.
let dayStripObserver;
function bindDayStrip(){
 const row=$('.day-strip'),tabs=row.querySelector('.daytabs');
 const [prev,next]=row.querySelectorAll('.day-step');
 const current=tabs.querySelector('.on');
 let jump=0;
 function sync(){
   prev.disabled=tabs.scrollLeft<=1;
   next.disabled=tabs.scrollLeft+tabs.clientWidth>=tabs.scrollWidth-1;
 }
 function fit(){
   prev.hidden=next.hidden=true;
   tabs.classList.remove('paged');
   if(tabs.scrollWidth<=tabs.clientWidth+1)return;
   const gap=parseFloat(getComputedStyle(tabs).columnGap);
   // Overflow rows can trade a little pill padding for another complete date.
   const widest=Math.max(56,...Array.from(tabs.children,el=>el.querySelector('b').offsetWidth+18));
   prev.hidden=next.hidden=false;
   const slots=Math.max(1,Math.floor((tabs.clientWidth+gap)/(widest+gap)));
   const stride=(tabs.clientWidth+gap)/slots;
   tabs.style.setProperty('--day-slot',(stride-gap)+'px');
   tabs.classList.add('paged');
   jump=Math.max(1,slots-1)*stride;
   tabs.scrollLeft=Math.max(0,Number(current.dataset.day)-Math.floor(slots/2))*stride;
   sync();
 }
 function shift(dir){
   tabs.scrollBy({left:dir*jump,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 prev.onclick=()=>shift(-1);
 next.onclick=()=>shift(1);
 tabs.addEventListener('scroll',sync,{passive:true});
 tabs.addEventListener('keydown',e=>{
   const selected=e.target.closest('.daytab');
   if(!selected)return;
   const target={ArrowLeft:selected.previousElementSibling,ArrowRight:selected.nextElementSibling,Home:tabs.firstElementChild,End:tabs.lastElementChild}[e.key];
   if(target?.focus){e.preventDefault();target.focus()}
 });
 fit();
 dayStripObserver=new ResizeObserver(fit);
 dayStripObserver.observe(row);
}
document.addEventListener('click',e=>{
 if(e.target.closest('a.navlink[href="#plan"]') && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey){
   e.preventDefault();
   resetDay();
   changeScreen('plan');
 }
});
// A back/forward cache restore skips both bootstrap and hashchange.
window.addEventListener('pageshow',e=>{
 if(e.persisted && location.hash==='#plan'){
   resetDay();close();render();
 }
});
