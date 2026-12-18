function setupSort(list,change){
 const head=()=>list.querySelector('.sort-head');
 const menu=()=>list.querySelector('#order-options');
 const items=()=>Array.from(list.querySelectorAll('button[data-order]'));
 function setOpen(open,focus=false){
   if(!menu())return;
   head().setAttribute('aria-expanded',String(open));
   menu().hidden=!open;
   if(open){
     const bounds=menu().getBoundingClientRect();
     menu().classList.toggle('above',head().getBoundingClientRect().bottom+bounds.height+10>innerHeight);
     menu().querySelector('[aria-checked="true"]').focus({preventScroll:true});
   }else if(focus)head().focus({preventScroll:true});
 }
 list.addEventListener('click',e=>{
   const b=e.target.closest('.sort-head');
   if(b){setOpen(menu().hidden);return}
   const selected=e.target.closest('button[data-order]');
   if(selected){change(selected.dataset.order);head()?.focus({preventScroll:true})}
 });
 list.addEventListener('focusout',e=>{
   if(e.target.closest('.period-sort')&&!e.relatedTarget?.closest('.period-sort'))setOpen(false);
 });
 list.addEventListener('keydown',e=>{
   if(!e.target.closest('.period-sort'))return;
   if(e.key==='Escape'){e.preventDefault();setOpen(false,true);return}
   if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
   e.preventDefault();if(menu().hidden){setOpen(true);return}
   const opts=items(), i=opts.indexOf(document.activeElement);
   opts[e.key==='Home'?0:e.key==='End'?opts.length-1:(i+(e.key==='ArrowUp'?-1:1)+opts.length)%opts.length].focus();
 });
}
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('.period-sort')){
  document.querySelector('.sort-head')?.setAttribute('aria-expanded','false');
  const menu=document.querySelector('#order-options');if(menu)menu.hidden=true;
 }
});
(function periodIndex(){
 'use strict';
 const desk=window.bDesktop;
 if(!desk&&(!inBoard || window.parent===window))return;
 const state={past:false, searchOpen:false,query:'',order:'desc'};
 // The main responsive site uses one list. Standalone archived mobile studies still have tabs.
 const unified=!!desk;
 const colors=new Map();
 let knownIds=new Set(db.trips.map(t=>t.id));
 const sortLabels={desc:'출발일 내림차순',asc:'출발일 오름차순'};
 const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
 const normalize=v=>String(v).normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,'');
 const country=t=>{const code=countryOf(t);return code?regionNames.of(code):''};
 function buildIndex(trips,now){
  if(desk)trips=desk.visible(trips);
  // Assign list colors before filtering, including the trip shown on the green card.
  for(const t of trips){
   if(!colors.has(t.id))colors.set(t.id,tripColors[colors.size%tripColors.length]);
  }
  const term=normalize(state.query);
  if(desk)trips=desk.select(trips,term);
  const {ahead,past}=tripIndex(trips,Date.parse(now+'T00:00:00Z'));
  const featured=(unified||!state.past)&&!term?ahead[0]:null;
  // The green card is a shortcut. Its trip keeps its normal position in the year list.
  const all=[...ahead,...past];
  const items=term?all.filter(({t})=>normalize([tripCity(t),t.name,country(t),t.cities,...t.days.map(d=>d.city)].join(' ')).includes(term))
       :unified?all:state.past?past:ahead.slice(featured?1:0);
  const sign=state.order==='asc'?1:-1;
  items.sort((a,b)=>sign*(a.untilStart-b.untilStart));
  const byYear=new Map();
  for(const item of items){
   const year=item.t.start.slice(0,4);
   if(!byYear.has(year))byYear.set(year,[]);
   byYear.get(year).push(item);
  }
  return {term,featured,byYear,total:items.length+(!unified&&featured?1:0),listCount:items.length,aheadCount:ahead.length,pastCount:past.length};
 }
 function tripMenu(t){
  return '<button class="trip-more" data-act="tripmenu" type="button" title="여행 관리" aria-label="'+esc(tripCity(t))+' 여행 관리" data-id="'+esc(t.id)+'">'+icon('Ellipsis',20)+'</button>';
 }
 function familyTag(id){
  return window.familyShared?.(id)?'<span class="family-tag">'+icon('FamilyApp',14)+'함께 편집</span>':'';
 }
 function row({t,untilStart,remaining},featured=false){
  const single=t.days.length===1;
  const last=isoDay(t.start,t.days.length-1).toISOString().slice(0,10);
  const nextYear=last.slice(0,4)!==t.start.slice(0,4);
  const startDate=date(t,0);
  const endDate=(nextYear?last.slice(0,4)+'.':'')+date(t,t.days.length-1);
  const info=[country(t)||t.cities,dayspan(t)].filter(Boolean).join(' · ');
  const status=remaining<0?'':untilStart<=0?(1-untilStart)+'일차':'D-'+untilStart;
  const marks=window.periodMarks?.(t) || {};
  const city=tripCity(t);
  const badge=familyTag(t.id);
  const label=[city,single?t.start:t.start+'부터 '+last+'까지',info,status,badge&&'함께 편집'].filter(Boolean).join(', ');
  const dates=`<time class="period-start" datetime="${esc(t.start)}">${startDate}${marks.start||''}</time>
   ${single?'':`<time class="period-end" datetime="${last}">${endDate}${marks.end||''}</time>`}
   <span class="period-link" aria-hidden="true">${marks.inner||''}</span>`;
  return `<li class="trip-line"><button type="button" class="period-row${featured?' is-next':''}${single?' is-day':''}${nextYear?' spans-year':''}"
   data-act="enter" data-id="${esc(t.id)}" aria-label="${esc(label)}" style="--mark:${colors.get(t.id)}">
   ${desk?'<span class="period-dates">'+dates+'</span>':dates}
   <strong class="period-name">${esc(city)}</strong>
   <span class="period-meta">${esc(info)}${badge}</span>
   ${status?`<span class="period-status">${status}</span>`:''}
  </button>${tripMenu(t)}</li>`;
 }
 function featuredCard({t,untilStart}){
  const current=untilStart<=0;
  const status=current?(1-untilStart)+'일차':'D-'+untilStart;
  const meta=[country(t),dayspan(t)].filter(Boolean).join(' · ');
  return `<button type="button" data-act="enter" data-id="${esc(t.id)}" class="period-feature featured-trip">
    <span class="featured-status"><b>${status}</b>${current?'여행 중':'다음 여행'}</span>
    <strong>${esc(tripCity(t))}</strong>
    <span class="featured-meta">${esc(meta)}${familyTag(t.id)}</span>
    <span class="featured-range">${icon('CalendarDays',16)}${esc(range(t))}</span>
   </button>`;
 }
 function orderControl(){
  const items=Object.entries(sortLabels).map(([k,v])=>`<button type="button" role="menuitemradio" data-order="${k}" aria-checked="${state.order===k}" tabindex="-1">${v}</button>`).join('');
  return `<div class="period-sort"><button class="sort-head" type="button" aria-expanded="false" aria-haspopup="menu" aria-controls="order-options"><span>${sortLabels[state.order]}</span>${icon('ChevronDown',16)}</button>
  <div id="order-options" role="menu" aria-label="여행 정렬" hidden>${items}</div></div>`;
 }
 function results(model){
  const {featured,byYear,total,term}=model;
  if(!total && !db.trips.length && !term) return '<section class="new-start"><h2>첫 여행을 준비해 볼까요?</h2><p>새 여행을 만들거나 저장해 둔 여행 파일을 가져오세요.</p><button type="button" data-act="loadtrip">'+icon('Upload',17)+'여행 파일 불러오기</button></section>';
  if(!total)return `<p class="period-empty">${term?'검색 결과가 없어요.':unified?'아직 여행이 없어요.':state.past?'아직 지난 여행이 없어요.':'아직 예정된 여행이 없어요.'}</p>`;
  if(typeof window.travelStudyList==="function")return window.travelStudyList(model,orderControl,country);
  let html='';
  if(featured&&desk){
   html+='<div class="featured-line">'+featuredCard(featured)+tripMenu(featured.t)+'</div>';
  }else if(featured){
   html+=`<section class="period-feature"><h2 class="period-group"><b>${featured.untilStart<=0?'여행 중':'다음 여행'}</b><span>${esc(featured.t.start.slice(0,4))}</span><i></i></h2><ul>${row(featured,true)}</ul></section>`;
  }
  let first=true;
  for(const [year,list] of byYear){
   html+=`<section class="period-year"><div class="period-group"><h2>${esc(year)}</h2><i></i>${first&&model.listCount>1?orderControl():''}</div>
     <ul>${list.map(item=>row(item)).join('')}</ul></section>`;
   first=false;
  }
  return html;
 }
 function revealTrip(t,now=today()){
  state.past=isoDay(t.start,t.days.length-1).toISOString().slice(0,10)<now;
  state.searchOpen=false;
  state.query='';
  desk?.reset();
 }
 window.revealHomeTrip=revealTrip;
 function miniHome(){
  const now=today();
  const added=db.trips.find(t=>!knownIds.has(t.id));
  knownIds=new Set(db.trips.map(t=>t.id));
  if(added)revealTrip(added,now);
  const model=buildIndex(db.trips,now);
  return `${desk?desk.rail(state):''}<div class="period-home${unified?' all-trips':''}">
   <div class="period-top"><h1><span class="home-title">내 여행</span><img class="compact-mark" src="assets/jiguin.png" alt="지구인"></h1>${desk?desk.badge():''}
    <button type="button" id="periodSearch" aria-label="여행 검색" aria-expanded="${state.searchOpen}" aria-controls="periodField">${icon('Search',24)}</button>
    <button type="button" id="periodMore" aria-label="앱 설정 및 휴지통" aria-haspopup="dialog">${icon('Ellipsis',26)}</button>
   </div>
   <div id="periodField"${state.searchOpen?'':' hidden'}>
    ${icon('Search',19)}<input id="periodInput" type="search" aria-label="도시 또는 국가 검색" placeholder="도시 또는 국가 검색" value="${esc(state.query)}" maxlength="100" autocomplete="off">
    <button type="button" id="periodCancel">닫기</button>
   </div>
   <div class="period-tabs"${unified||model.term?' hidden':''} role="group" aria-label="여행 시기">
    <button type="button" aria-pressed="${!state.past}" data-period="ahead">예정<span>${model.aheadCount}</span></button>
    <button type="button" aria-pressed="${state.past}" data-period="past">지난 여행<span>${model.pastCount}</span></button>
   </div>
   <p id="periodResults" aria-live="polite"${model.term?'':' hidden'}>검색 결과 ${model.total}개</p>
   <div id="periodList">${results(model)}</div>
   <button type="button" class="period-add" aria-label="새 여행 추가" data-act="newtrip">${icon('Plus',25)}${desk?'<span>새 여행</span>':''}</button>
  </div>`;
 }
 function bindMini(){
  const search=$('#periodSearch'),field=$('#periodField'),input=$('#periodInput'),list=$('#periodList');
  const tabs=$('.period-tabs'),count=$('#periodResults');
  const refresh=()=>{
   const model=buildIndex(db.trips,today());
   tabs.hidden=unified||!!model.term;
   tabs.querySelector('[data-period="ahead"] span').textContent=model.aheadCount;
   tabs.querySelector('[data-period="past"] span').textContent=model.pastCount;
   count.hidden=!model.term;
   count.textContent=`검색 결과 ${model.total}개`;
   list.innerHTML=results(model);
   desk?.sync(state);
  };
  function toggleSearch(open){
   state.searchOpen=open;
   search.setAttribute('aria-expanded',String(open));
   field.hidden=!open;
   if(open){input.focus();return}
   input.value=state.query='';
   refresh();
   search.focus();
  }
  search.onclick=()=>toggleSearch(!state.searchOpen);
  $('#periodCancel').onclick=()=>toggleSearch(false);
  input.oninput=()=>{state.query=input.value;refresh()};
  input.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();toggleSearch(false)}};
  tabs.onclick=e=>{
   const picked=e.target.closest('button');
   if(!picked)return;
   state.past=picked.dataset.period==='past';
   tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===picked)));
   refresh();
  };
  setupSort(list,order=>{state.order=order;refresh()});
  if(desk)desk.bind(state,refresh);
  $('#periodMore').onclick=()=>appTools();
 }
 // The mini frame has its own global scope. Reuse the planner, forms and routes.
 if(!desk){
 const defaultInfo=window.info;
 window.info=()=>{
  defaultInfo();
  const intro=$('#modalBody .bodytext');
  if(intro)intro.textContent='여행 일정과 예약은 예시예요. 이 미리보기에서 바꾼 내용은 새로고침하면 초기화돼요.';
 };
 }
 window.home=miniHome;
 window.bindHome=bindMini;
 let lastDay=today();
 function rollover(){
  const d=today();
  if(d!==lastDay){
   lastDay=d;
   if(screen==='home'&&!dlog.open)render();
  }
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)rollover()});
 window.setInterval(rollover,60000);
 if(!desk&&screen==='home')render();
})();
