'use strict';
const placeKinds={
 '음식점':{icon:'Utensils',color:'#e56350'},
 '관광지':{icon:'Landmark',color:'#5376d2'},
 '카페':{icon:'Coffee',color:'#a06a46'},
 '쇼핑':{icon:'ShoppingBag',color:'#9970c6'},
 '숙소':{icon:'Bed',color:'#178776'},
 '교통':{icon:'TrainFront',color:'#397f9d'},
 '기타':{icon:'MapPin',color:'#637084'},
 '메모':{icon:'NotebookPen',color:'#a87d2f'}
};
// Notes stay separate from map entries, and use the same five category colors as the list.
const noteKinds=['음식점','관광지','쇼핑','숙소','기타'];
function noteCategoryOf(p){
 if(noteKinds.includes(p.category))return p.category;
 if(noteKinds.includes(p.tag))return p.tag;
 if(p.tag==='음식'||p.tag==='맛집')return '음식점';
 return '기타';
}
function noteCategories(selected){
 return `<fieldset class="note-categories"><legend>분류</legend><div>
  ${noteKinds.map(cat=>`<label style="--mark:${placeKinds[cat].color}">
    <input type="radio" name="category" value="${cat}" ${selected===cat?'checked':''} required>
    <span>${icon(placeKinds[cat].icon,19)}${cat}</span></label>`).join('')}
 </div></fieldset>`;
}
// Unlocated places can be scheduled like pinned places. Notes cannot.
function isTripPlace(p){return p?.unlocated===true||hasPoint(p)}
function categoryOf(p){
 if(!isTripPlace(p))return '메모';
 if(p.category!=='메모'&&Object.hasOwn(placeKinds,p.category))return p.category;
 const tag=p.tag||'';
 if(/카페|다방|커피|베이커리|디저트/.test(tag))return '카페';
 if(/음식|맛집|식당|레스토랑|주점|술집|식사/.test(tag))return '음식점';
 if(/시장|상점|쇼핑|백화점|마트/.test(tag))return '쇼핑';
 if(/호텔|숙박|숙소/.test(tag))return '숙소';
 if(/공항|정류장|기차역|지하철|교통|터미널/.test(tag))return '교통';
 if(/관광|정원|기념비|다리|부두|전시|산책|야경|볼거리|공원|해변|누각|문화|거리|박물관|사원|성당|궁전|명소|전망|자연|미술관|광장/.test(tag))return '관광지';
 if(p.ic==='Utensils')return '음식점';
 if(p.ic==='Coffee')return '카페';
 return '기타';
}
const splitShelf=matchMedia('(min-width:701px)');
function shelfLayout(){
 if(!splitShelf.matches)return savedFilter==='메모'?'list':libraryView.mode;
 return savedFilter==='메모'||!locationIds().length?'list':'map';
}
splitShelf.addEventListener('change',()=>{
 if(screen==='saved'&&$('.collection'))render();
});
const libraryView={tripId:'',mode:'map',focus:''};
const hasPoint=p=>Array.isArray(p?.xy)&&p.xy.length===2&&p.xy.every(Number.isFinite)&&Math.abs(p.xy[0])<=85.051129&&Math.abs(p.xy[1])<=180;
const storedIds=()=>[...new Set(trip().saved)].filter(id=>place(id));
const locationIds=()=>storedIds().filter(id=>hasPoint(place(id)));
function showSavedChange(id){
 if(savedFilter!=='전체')savedFilter=categoryOf(place(id));
 if(!hasPoint(place(id)))libraryView.mode='list';
 query='';libraryView.focus=id;
}
function placeMapFrame(key,label,fit=false){
 return `<div class="geo-box">
  <div id="${key}" class="mapcanvas" aria-label="${label}"></div>
  <div class="maptools">${fit?'<button type="button" class="frame-fit">'+icon('Scan',16)+' 전체 보기</button>':'<span></span>'}
   <div class="mapcontrols"><button type="button" data-act="zoomin" aria-label="지도 확대">${icon('Plus',18)}</button>
   <button type="button" data-act="zoomout" aria-label="지도 축소">${icon('Minus',18)}</button></div>
  </div>
  <span class="map-status" role="status" hidden>지도를 불러올 수 없어요. 인터넷 연결을 확인해 주세요.</span>
  ${fit?'<div id="pinPeek" hidden></div>':''}
 </div>`;
}
function startGeoMap(key){
 const target=document.getElementById(key);
 const view=L.map(target,{zoomControl:false,attributionControl:false,minZoom:worldMinZoom(target),maxZoom:mapMaxZoom,
   maxBounds:[[-85.0511,-180],[85.0511,180]],maxBoundsViscosity:1,zoomAnimation:false});
 mountBasemap(view);
 target.parentElement.querySelector('.mapcontrols').onclick=e=>{
   e.stopPropagation();
   const action=e.target.closest('button')?.dataset.act;
   if(action==='zoomin')view.zoomIn();if(action==='zoomout')view.zoomOut();
 };
 return view;
}
function showPoints(view,pts,singleZoom=15){
 if(!pts.length){view.setView([24,104],Math.max(view.getMinZoom(),2));return}
 if(pts.length===1){view.setView(pts[0],singleZoom,{animate:false});return}
 const pad=Math.min(55,Math.floor(view.getSize().x*.14));
 view.fitBounds(pts,{paddingTopLeft:[pad,pad+24],paddingBottomRight:[pad,pad+8],maxZoom:16,animate:false});
}
function pinStyle(kind,active=false){
 const {color,icon:glyph}=placeKinds[kind];
 return L.divIcon({className:'geo-anchor',iconSize:[34,42],iconAnchor:[17,41],tooltipAnchor:[0,-36],
  html:'<span class="geo-pin'+(active?' hot':'')+'" style="--mark:'+color+'">'+icon(glyph,18)+'</span>'});
}
function saved(){
 const id=trip().id;
 if(libraryView.tripId!==id){libraryView.tripId=id;libraryView.mode='map';libraryView.focus=''}
 const ids=storedIds(),locations=locationIds();
 const available=new Set(['숙소','기타']);
 for(const key of ids){
  const p=place(key),cat=categoryOf(p);
  available.add(cat);
  if(cat==='메모')available.add(noteCategoryOf(p));
 }
 if(!splitShelf.matches&&(savedFilter==='메모'||!locations.length))libraryView.mode='list';
 const filters=['전체',...Object.keys(placeKinds).filter(k=>available.has(k))];
 if(!filters.includes(savedFilter))savedFilter='전체';
 return `<div class="collection">
  <div class="shelf-top">
   <div class="shelf-categories">
    <div class="shelf-filters" role="group" aria-label="보관함 분류">${filters.map(cat=>'<button type="button" data-kind="'+cat+'" aria-pressed="'+(savedFilter===cat)+'">'+(cat==='전체'?'':icon(placeKinds[cat].icon,16))+cat+'</button>').join('')}</div>
    <button class="shelf-more" type="button" hidden aria-label="다음 분류 보기">${icon("ChevronRight",17)}</button>
   </div>
   <div class="display-switch" role="group" aria-label="보기 방식">
    <button type="button" data-display="list" aria-label="목록" title="목록">${icon('List',17)}<span>목록</span></button>
    <button type="button" data-display="map" aria-label="지도" title="지도">${icon('Map',17)}<span>지도</span></button>
   </div>
  </div>
  <div class="shelf-content"></div>
 </div>`;
}
function visibleSaved(){
 const norm=str=>str.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 const term=norm(query);
 return storedIds().filter(id=>{
  const p=place(id),c=categoryOf(p),topic=c==='메모'?noteCategoryOf(p):c;
  return (splitShelf.matches||libraryView.mode==='list'||isTripPlace(p))&&(savedFilter==='전체'||savedFilter===c||savedFilter===topic)&&
   norm([p.name,p.cn,p.city,p.note,c,p.tag,topic].join(' ')).includes(term);
 });
}
function itemLine(id,list){
 const p=place(id),cat=categoryOf(p),site=isTripPlace(p);
 const topic=site?cat:noteCategoryOf(p),kind=placeKinds[topic];
 const visit=visitDay(id);
 const sub=[topic,site?p.city:'메모',p.unlocated?(p.address?'주소 저장':'위치 미등록'):''].filter(Boolean).map(esc).join(' · ');
 const thumb=icon(site?kind.icon:'NotebookPen',21);
 const marker=site&&visit>=0?(visit+1)+'일차':'';
 const meta=marker?'<span class="entry-day">'+marker+'</span>':'';
 const action=site?(marker?button('gotoitem',marker,'Check','shelf-done',itemAttr(id)+' data-day="'+visit+'"'):button('assign','담기','Plus','shelf-assign',itemAttr(id))):'';
 const mapped=site&&hasPoint(p);
 return `<li class="save-row${site?'':' memo-row'}" data-place="${esc(id)}" style="--mark:${kind.color}">
  <button type="button" class="save-text" ${mapped?'data-map-target aria-label="'+esc(p.name)+' 지도에서 보기"':'data-act="card" aria-haspopup="dialog"'} ${itemAttr(id)}>
   <span class="save-image">${thumb}</span>
   <span class="save-copy"><strong>${esc(p.name)}</strong>
    <span class="save-info">${icon(kind.icon,14)}${sub}${list?'':meta}</span>
    ${list&&p.note?'<span class="save-note">'+esc(p.note)+'</span>':''}
   </span>
  </button>${list?action:''}
  ${mapped?'<button type="button" class="item-open" data-act="card" aria-haspopup="dialog" aria-label="'+esc(p.name)+' 상세 보기" '+itemAttr(id)+'>'+icon('ChevronRight',19)+'</button>':''}
 </li>`;
}
function setupCategoryScroll(categories,strip,slotWidth=57){
 const more=categories.querySelector('.shelf-more');
 function syncMore(){
  if(more.hidden)return;
  const atEnd=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-1;
  more.classList.toggle('at-end',atEnd);
  more.setAttribute('aria-label',atEnd?'처음 분류로 돌아가기':'다음 분류 보기');
 }
 more.onclick=()=>strip.scrollTo({left:more.classList.contains('at-end')?0:strip.scrollLeft+Math.max(80,strip.clientWidth-60),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 strip.addEventListener('scroll',syncMore,{passive:true});
 // Fit whole chips at both ends of the row, including after rotation.
 function fitCategories(){
  strip.classList.remove('paged');
  more.hidden=true;
  if(strip.scrollWidth<=categories.clientWidth+1)return;
  more.hidden=false;
  if(matchMedia('(max-width:700px)').matches){
   const slots=Math.max(1,Math.floor((strip.clientWidth+5)/slotWidth));
   strip.style.setProperty('--slots',slots);
   strip.classList.add('paged');
  }
  const current=strip.querySelector('[aria-pressed=true]');
  if(current){
   const chip=current.getBoundingClientRect(),box=strip.getBoundingClientRect();
   if(chip.left<box.left-1||chip.right>box.right+1)strip.scrollLeft+=(chip.left+chip.right-box.left-box.right)/2;
  }
  syncMore();
 }
 fitCategories();
 new ResizeObserver(fitCategories).observe(categories);
}
function mountCollection(){
 const root=$('.collection'),panel=root.querySelector('.shelf-content');
 const categories=root.querySelector('.shelf-categories'),strip=categories.querySelector('.shelf-filters');
 setupCategoryScroll(categories,strip);
 let markers=new Map(),shown=[],selection='';
 function pick(id,fromPin=false){
  if(selection&&markers.has(selection)){
   markers.get(selection).setIcon(pinStyle(categoryOf(place(selection)))).setZIndexOffset(0);
  }
  selection=id;libraryView.focus=id;
  const peek=$('#pinPeek');
  for(const row of panel.querySelectorAll('.save-row')){
    const on=row.dataset.place===id;
    row.classList.toggle('picked',on);
    row.querySelector('.save-text').setAttribute('aria-current',String(on));
    if(on&&fromPin){
      const list=row.parentElement;
      const area=list.getBoundingClientRect(),rect=row.getBoundingClientRect();
      if(rect.top<area.top)list.scrollTop+=rect.top-area.top;
      else if(rect.bottom>area.bottom)list.scrollTop+=rect.bottom-area.bottom;
    }
  }
  if(!id||!markers.has(id)){if(peek)peek.hidden=true;return}
  const p=place(id),cat=categoryOf(p),m=markers.get(id),kind=placeKinds[cat],visit=visitDay(id);
  m.setIcon(pinStyle(cat,true)).setZIndexOffset(1100);
  map.setView(p.xy,fromPin?map.getZoom():Math.max(15,map.getZoom()),{animate:false});
  peek.hidden=false;
  peek.innerHTML='<button class="peek-info" data-act="card" '+itemAttr(id)+'>'+icon(kind.icon,20)+'<span><strong>'+esc(p.name)+'</strong><small>'+esc([cat,p.city].filter(Boolean).join(' · '))+'</small></span></button>'+
    (visit<0?button('assign','담기','Plus','shelf-assign',itemAttr(id)):button('gotoitem',(visit+1)+'일차','Check','shelf-done',itemAttr(id)+' data-day="'+visit+'"'))+
    '<button type="button" aria-label="선택 해제" class="unpick">'+icon('X',18)+'</button>';
  peek.style.setProperty('--mark',kind.color);
  peek.querySelector('.unpick').onclick=()=>pick('');
 }
 function fit(){
   pick('');
   const points=shown.filter(id=>hasPoint(place(id))).map(id=>place(id).xy);
   showPoints(map,points.length?points:locationIds().map(id=>place(id).xy));
 }
 function refresh(){
  const list=shelfLayout()==='list',previous=libraryView.focus;
  shown=visibleSaved();selection='';
  $('#savedCount').textContent=list||shown.some(id=>!hasPoint(place(id)))?shown.length+'개 항목':shown.length+'곳';
  const empty=query?'검색 결과가 없어요.':!list&&storedIds().some(id=>!hasPoint(place(id))&&noteCategoryOf(place(id))===savedFilter)?'이 분류에는 메모만 있어요. 목록에서 확인해 보세요.':savedFilter==='숙소'?'아직 저장한 숙소가 없어요.':
    savedFilter==='기타'?'기타로 저장한 장소가 없어요.':list?'아직 보관한 항목이 없어요.':'위치가 있는 장소를 추가해 보세요.';
  $('#savedItems').innerHTML=shown.length?shown.map(id=>itemLine(id,list)).join(''):'<li class="shelf-empty">'+empty+'</li>';
  if(list)return;
  for(const m of markers.values())m.remove();
  markers.clear();
  for(const id of shown){
   const p=place(id);
   if(!hasPoint(p))continue;
   const marker=L.marker(p.xy,{icon:pinStyle(categoryOf(p)),title:p.name,alt:p.name,riseOnHover:true});
   const label=document.createElement('span');label.textContent=p.name;
   marker.bindTooltip(label,{direction:'top',offset:[0,-5]});
   marker.addTo(map).on('click',()=>pick(id,true));
   markers.set(id,marker);
  }
  fit();
  if(markers.has(previous))pick(previous);
 }
 function paint(){
  if(map){map.remove();map=null}
  markers.clear();
  const list=shelfLayout()==='list';
  for(const b of root.querySelectorAll('[data-display]'))b.setAttribute('aria-pressed',String(b.dataset.display===shelfLayout()));
  for(const b of root.querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',String(b.dataset.kind===savedFilter));
  const active=strip.querySelector('[aria-pressed=true]');
  if(active && strip.scrollWidth>strip.clientWidth){
   const a=active.getBoundingClientRect(),b=strip.getBoundingClientRect();
   if(a.left<b.left || a.right>b.right)strip.scrollLeft+=(a.left+a.right-b.left-b.right)/2;
  }
  panel.dataset.mode=list?'list':'map';
  panel.innerHTML=`<section class="saved-pane">
   <div class="list-query"><label>${icon('Search',18)}<input type="search" id="savedQuery" aria-label="보관함 검색" placeholder="${list||splitShelf.matches?'장소나 메모 검색':'저장한 장소 검색'}" maxlength="100" value="${esc(query)}"></label><span id="savedCount" aria-live="polite"></span></div>
   <ul id="savedItems"></ul>
  </section>${list?'':placeMapFrame('savedMap','이 여행의 보관 장소 지도',true)}`;
  if(!list){
   map=startGeoMap('savedMap');
   map.on('click',()=>pick(''));
   panel.querySelector('.frame-fit').onclick=fit;
  }
  $('#savedQuery').value=query;
  $('#savedQuery').oninput=e=>{query=e.target.value;libraryView.focus='';refresh()};
  refresh();
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-map-target')){
   if(shelfLayout()==='list'){
    libraryView.mode='map';
    libraryView.focus=b.dataset.id;
    paint();
   }else if(markers.has(b.dataset.id))pick(b.dataset.id);
   return;
  }
  if(b.dataset.kind){
   savedFilter=b.dataset.kind;
   if(savedFilter==='메모'&&!splitShelf.matches)libraryView.mode='list';
   libraryView.focus='';
   paint();
  }else if(b.dataset.display){
   libraryView.mode=b.dataset.display;
   if(libraryView.mode==='map'&&savedFilter==='메모'){savedFilter='전체';query=''}
   paint();
  }
 });
 paint();
}

