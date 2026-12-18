// Desktop navigation uses the same trip objects, list rows and actions as the phone.
window.bDesktop=(()=>{
 let scope='',trips=[],groups=[];
 const reset=()=>{scope=''};
 const area=t=>countryOf(t)||'';
 const year=t=>t.start.slice(0,4);
 const match=t=>!scope||year(t)===scope||area(t)===scope;
 const visible=visibleTrips;
 function select(all,term){
  trips=all;
  if(term)reset();
  return trips.filter(match);
 }
 const options=(key,label,ic,order)=>{
  const count=new Map();
  for(const trip of trips){
   const id=key(trip);
   if(id)count.set(id,(count.get(id)||0)+1);
  }
  return [...count.entries()].map(([id,n])=>({id,name:label(id),ic,n})).sort(order);
 };
 function choice({id,name,ic,n}){
  return '<button type="button" class="rail-choice" data-scope="'+esc(id)+'" aria-pressed="'+(scope===id)+'">'+icon(ic,19)+'<span>'+esc(name)+'</span><small>'+n+'</small></button>';
 }
 function rail(state){
  const years=options(year,y=>y+'년','CalendarDays',(a,b)=>b.id.localeCompare(a.id));
  const areas=options(area,code=>regionNames.of(code),'MapPin',(a,b)=>a.name.localeCompare(b.name,'ko'));
  groups=[...years,...areas];
  const group=(name,items)=>items.length?'<div class="rail-set"><h2>'+name+'</h2>'+items.map(choice).join('')+'</div>':'';
  return `<aside class="b-rail" aria-label="여행 탐색">
   <button class="rail-brand" type="button" data-scope="" aria-label="지구인 홈"><img src="assets/jiguin.png" width="84" height="44" alt="지구인"></button>
   <label class="desk-search">${icon('Search',18)}<input type="search" id="deskQuery" placeholder="여행 검색" aria-label="여행 검색" maxlength="100" autocomplete="off" value="${esc(state.query)}" aria-keyshortcuts="Control+k Meta+k"><kbd>${/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K'}</kbd></label>
   <nav class="rail-options" aria-label="여행 필터">
    ${choice({id:'',name:'전체 여행',ic:'BriefcaseBusiness',n:trips.length})}
    ${group('연도별',years)}${group('여행지별',areas)}
   </nav>
   <button type="button" class="rail-sync" data-act="info" aria-label="앱 설정 및 휴지통">${icon('CloudApp',18)}<span data-sync-label>동기화 확인 중</span>${icon('ChevronRight',15)}</button>
   <div class="rail-tools"><button type="button" data-act="loadtrip">${icon('Upload',18)}여행 파일 불러오기</button><button type="button" data-act="info" title="앱 설정 및 휴지통" aria-label="앱 설정">${icon('Info',19)}</button></div>
  </aside>`;
 }
 function badge(){
  const item=groups.find(g=>g.id===scope);
  return '<button type="button" class="desk-scope" aria-label="필터 해제"'+(!item?' hidden':'')+'><span>'+esc(item?.name||'')+'</span>'+icon('X',15)+'</button>';
 }
 function sync(state){
  const q=$('#deskQuery');
  if(q.value!==state.query)q.value=state.query;
  for(const b of document.querySelectorAll('.rail-choice')){
   b.setAttribute('aria-pressed',String(!state.query.trim()&&b.dataset.scope===scope));
  }
  const item=groups.find(g=>g.id===scope);
  $('.desk-scope').hidden=!item;
  $('.desk-scope span').textContent=item?.name||'';
 }
 function bind(state,refresh){
  const mobile=$('#periodInput'),q=$('#deskQuery'),rail=$('.b-rail');
  const scrollTop=()=>{window.scrollTo(0,0);$('#main').scrollTop=0};
  function filter(value){
   scope=value;
   mobile.value=state.query='';
   $('#periodField').hidden=true;
   $('#periodSearch').setAttribute('aria-expanded','false');
   state.searchOpen=false;
   refresh();
   scrollTop();
  }
  rail.addEventListener('click',e=>{
   const item=e.target.closest('[data-scope]');
   if(item)filter(item.dataset.scope===scope?'':item.dataset.scope);
  });
  $('.desk-scope').onclick=()=>filter('');
  q.oninput=()=>{
   mobile.value=state.query=q.value;
   state.searchOpen=!!q.value;
   $('#periodField').hidden=!state.searchOpen;
   $('#periodSearch').setAttribute('aria-expanded',String(state.searchOpen));
   refresh();scrollTop();
  };
  q.onkeydown=e=>{
   if(e.key==='Escape'){e.preventDefault();q.value='';q.oninput();q.blur();}
  };
  sync(state);
 }
 document.addEventListener('keydown',e=>{
  if(screen!=='home'||!$('#deskQuery')||dlog.open||e.altKey||!((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'))return;
  e.preventDefault();
  const q=$('#deskQuery');
  if(q.getClientRects().length){q.focus();q.select()}
  else{
   if($('#periodField').hidden)$('#periodSearch').click();
   $('#periodInput').focus();$('#periodInput').select();
  }
 });
 return {visible,select,rail,reset,bind,badge,sync};
})();
