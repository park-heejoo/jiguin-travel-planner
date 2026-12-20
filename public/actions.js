function dayOptions(use){return trip().days.map((d,i)=>`<option value="${i}" ${i===use?'selected':''}>${i+1}일차 · ${date(trip(),i,true)}</option>`).join('')}
function insertStop(target,id,time){
 if(target.stops.some(s=>s[0]===id))return false;
 const at=time?target.stops.findIndex(s=>s[1]&&s[1]>time):-1;
 target.stops.splice(at<0?target.stops.length:at,0,[id,time]);
 return true;
}
function assign(id){const p=place(id);modal('일정에 담기',`<p class="bodytext">${esc(p.name)}</p><form class="form" data-form="assign" data-id="${esc(id)}"><label>방문일<select name="on">${dayOptions(activeDay())}</select></label><label>방문 시간 · 선택<input name="time" type="time"></label><button class="btn">선택한 날에 담기</button></form>`)}
function noteForm(id='',focusBody=false){
 const p=id?place(id):null;
 const selected=p?noteCategoryOf(p):noteKinds.includes(savedFilter)?savedFilter:'기타';
 modal(p?'메모 수정':'메모 추가',`<form class="form editor" data-form="note" ${itemAttr(id)}>
  <label>제목<input name="name" required maxlength="100" placeholder="예) 기념품 목록" value="${esc(p?.name)}"></label>
  ${noteCategories(selected)}
  <label>내용<textarea name="body" rows="4" placeholder="여행에서 기억할 것을 적어 두세요.">${esc(p?.note)}</textarea></label>
  ${p?entryButtons(id,'card',''):'<p class="form-error" role="alert" hidden></p><button class="btn">보관함에 저장</button>'}
 </form>`);
 if(focusBody)dlog.querySelector('textarea').focus();
}
function countryField(){
 return `<div class="trip-country">
  <label for="countryQuery">여행 국가 · 선택</label>
  <div class="country-search">
   <input id="countryQuery" type="text" autocomplete="off" spellcheck="false" placeholder="국가 검색"
    role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="countryList">
   <input type="hidden" name="country">
   <button type="button" aria-label="국가 선택 해제" hidden>${icon('X',17)}</button>
   <div id="countryList" role="listbox" aria-label="여행 국가" hidden></div>
  </div>
 </div>`;
}
function setupCountryField(form, initialCountry=''){
 const input=form.querySelector('#countryQuery'), code=form.elements.namedItem('country');
 const list=form.querySelector('#countryList'), clear=form.querySelector('.trip-country button');
 const en=new Intl.DisplayNames(['en'],{type:'region'}), aliases={KR:'한국',US:'USA',GB:'UK'};
 const normalize=s=>s.toLowerCase().replace(/\s/g,'');
 const options=regionCodes.map(id=>({id,name:regionNames.of(id),english:en.of(id)}))
  .sort((a,b)=>a.name.localeCompare(b.name,'ko'));
 if(initialCountry&&!regionCodes.includes(initialCountry))options.unshift({id:initialCountry,name:initialCountry,english:''});
 const matches=o=>[o.id,o.name,o.english,aliases[o.id]||''].map(normalize).filter(Boolean);
 let rows=[], active=-1;
 function highlight(i){
  list.children[active]?.classList.remove('active');
  active=i;
  if(i<0){input.removeAttribute('aria-activedescendant');return}
  const item=list.children[i];item.classList.add('active');
  input.setAttribute('aria-activedescendant',item.id);
  item.scrollIntoView({block:'nearest'});
 }
 function hide(){
  list.hidden=true;input.setAttribute('aria-expanded','false');highlight(-1);
 }
 function select(o){
  code.value=o?.id||'';input.value=o?.name||'';clear.hidden=!code.value;
  input.setCustomValidity('');hide();
 }
 function show(q=''){
  rows=q?options.filter(o=>matches(o).some(s=>s.includes(q))):options;
  highlight(-1);
  list.innerHTML=rows.map((o,i)=>`<div role="option" id="country-${i}" data-index="${i}" aria-selected="${code.value===o.id}">${esc(o.name)}</div>`).join('')||
   '<div role="option" aria-disabled="true">검색 결과가 없어요.</div>';
  list.hidden=false;list.scrollTop=0;input.setAttribute('aria-expanded','true');
  highlight(rows.findIndex(o=>o.id===code.value));
 }
 select(options.find(o=>o.id===initialCountry));
 input.onfocus=()=>{show(code.value?'':normalize(input.value));if(code.value)input.select()};
 input.onclick=()=>{if(list.hidden)input.onfocus()};
 input.oninput=()=>{
  const q=normalize(input.value);
  code.value=options.find(o=>matches(o).includes(q))?.id||'';
  input.setCustomValidity(q&&!code.value?'목록에서 국가를 선택하거나 검색어를 지워 주세요.':'');
  clear.hidden=!input.value;show(q);
 };
 input.onblur=()=>code.value?select(options.find(o=>o.id===code.value)):hide();
 input.onkeydown=e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();if(list.hidden)show(normalize(input.value));
   if(rows.length)highlight(e.key==='ArrowDown'?Math.min(active+1,rows.length-1):active>0?active-1:rows.length-1);
  }else if(!list.hidden&&e.key==='Escape'){e.preventDefault();hide()}
  else if(!list.hidden&&e.key==='Enter'){
   e.preventDefault();if(active>=0||rows.length===1)select(rows[Math.max(0,active)]);else if(!input.value)hide();
  }
 };
 list.onmousedown=e=>e.preventDefault();
 list.onclick=e=>{const item=e.target.closest('[data-index]');if(item)select(rows[item.dataset.index])};
 clear.onclick=()=>{select();input.focus();show()};
}

function tripForm(id=''){
 const current=id?findTrip(id):null;
 if(id&&!current)return;
 const last=current?isoDay(current.start,current.days.length-1).toISOString().slice(0,10):'';
 modal(current?'여행 수정':'새 여행',`<form class="form editor trip-form" data-form="trip" data-id="${esc(id)}">
  <label>도시명<input required name="name" maxlength="60" placeholder="예) 오사카, 교토" value="${esc(current?tripCity(current):'')}"></label>
  ${countryField()}
  <div class="trip-dates">
   <label for="tripRange">여행 일정</label>
   <input type="hidden" name="start" value="${esc(current?.start)}">
   <input type="hidden" name="end" value="${last}">
   <button type="button" id="tripRange" aria-controls="tripCalendar" aria-expanded="false" aria-describedby="tripRangeValue">${icon('CalendarDays',18)}<span id="tripRangeValue"></span>${icon('ChevronRight',16)}</button>
   <p class="date-notice" aria-live="polite" hidden></p>
  </div>
  <p class="form-error" role="alert" hidden></p>
  <button class="btn" type="submit">${current?'수정 저장':'여행 만들기'}</button>
 </form>
 <section id="tripCalendar" hidden>
  <div class="range-status" aria-live="polite"></div>
  <div class="range-heading">
   <button type="button" aria-label="이전 달" data-step="-1">${icon('ChevronLeft',20)}</button>
   <select aria-label="연도"></select><select aria-label="월"></select>
   <button type="button" aria-label="다음 달" data-step="1">${icon('ChevronRight',20)}</button>
  </div>
  <div class="range-week" aria-hidden="true">${[...'일월화수목금토'].map(d=>'<span>'+d+'</span>').join('')}</div>
  <div class="range-grid" role="group" aria-label="여행 날짜"></div>
  <button type="button" class="plain range-cancel">취소</button>
  <button type="button" class="btn range-apply">선택 완료</button>
 </section>`);
 const form=dlog.querySelector('form'),cities=form.elements.namedItem('name');
 setupCountryField(form,current?countryOf(current):'');
 setupTripRange(form,current);
 cities.onblur=()=>{cities.value=cityNames(cities.value)};
 cities.oninput=()=>cities.setCustomValidity('');
 form.oninput=()=>{form.querySelector('.form-error').hidden=true};
}
// Keep the draft separate from the form until both endpoints have been confirmed.
function setupTripRange(form,current){
 const trigger=form.querySelector('#tripRange'),pane=dlog.querySelector('#tripCalendar');
 const {start,end}=form.elements, apply=pane.querySelector('.range-apply');
 const grid=pane.querySelector('.range-grid'),status=pane.querySelector('.range-status');
 const [year,month]=pane.querySelectorAll('select');
 const closeBtn=dlog.querySelector('.xbtn'),heading=dlog.querySelector('#dialogTitle'),original=heading.textContent;
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
 const ymd=d=>d.toISOString().slice(0,10);
 const fmt=(d,showYear=true)=> ((showYear?d.slice(0,4)+'. ':'')+date({start:d},0,true)).replaceAll(' ','\u00a0');
 const label=(a,b)=>a===b?fmt(a)+' · 당일':fmt(a)+' – '+fmt(b,a.slice(0,4)!==b.slice(0,4));
 const value=trigger.querySelector('span');
 const update=()=>{
  value.textContent=start.value?label(start.value,end.value):'시작일 – 종료일';
  trigger.classList.toggle('is-empty',!start.value);
 };
 const pad=n=>String(n).padStart(2,'0');
 const option=(v,text,selected)=>`<option value="${v}" ${selected?'selected':''}>${text}</option>`;
 let first,last,view;
 function paint(focusDay){
  const y=+view.slice(0,4),m=+view.slice(5,7);
  const monthStart=isoDay(view,0),offset=monthStart.getUTCDay();
  const limit=new Date(monthStart);limit.setUTCMonth(m,0);
  year.innerHTML='';
  for(let i=Math.max(1,y-25);i<=Math.min(9999,y+25);i++)year.add(new Option(i+'년',i,false,i===y));
  month.innerHTML=Array.from({length:12},(_,i)=>option(i+1,(i+1)+'월',i+1===m)).join('');
  pane.querySelector('[data-step="-1"]').disabled=y===1&&m===1;
  pane.querySelector('[data-step="1"]').disabled=y===9999&&m===12;
  const selected=focusDay||[first,today].find(d=>d&&d.slice(0,7)===view.slice(0,7))||view;
  let cells='<span aria-hidden="true"></span>'.repeat(offset);
  for(let n=1;n<=limit.getUTCDate();n++){
   const d=view.slice(0,8)+pad(n),isStart=d===first,isEnd=d===last,between=d>first&&d<last;
   const suffix=isStart&&isEnd?' 당일':isStart?' 시작일':isEnd?' 종료일':'';
   const cls=[isStart?'start':'',isEnd?'end':'',between?'between':'',d===today?'today':''].join(' ');
   cells+=`<button type="button" data-date="${d}" class="${cls}" tabindex="${d===selected?0:-1}"
    aria-label="${y}년 ${m}월 ${n}일 ${'일월화수목금토'[(offset+n-1)%7]}요일${suffix}" aria-pressed="${isStart||isEnd||between}"><span>${n}</span></button>`;
  }
  grid.classList.toggle('has-range',!!last);
  grid.innerHTML=cells;
  status.textContent=last?label(first,last):first?fmt(first)+' – 종료일 선택':'시작일을 선택해 주세요.';
  apply.disabled=!last;
  const nights=last?(isoDay(last,0)-isoDay(first,0))/tripDayMs:0;
  apply.textContent=(last?(nights?nights+'박 '+(nights+1)+'일':'당일')+' · ':'')+'선택 완료';
  if(focusDay)grid.querySelector('[tabindex="0"]').focus({preventScroll:true});
 }
 function finish(){
  pane.hidden=true;form.hidden=false;heading.textContent=original;
  trigger.setAttribute('aria-expanded','false');closeBtn.onclick=null;
  dlog.removeEventListener('cancel',cancel);
  dlog.scrollTop=0;trigger.focus({preventScroll:true});
 }
 function cancel(e){e.preventDefault();e.stopPropagation();finish()}
 trigger.onclick=()=>{
  first=start.value;last=end.value;
  view=(first||today).slice(0,7)+'-01';
  heading.textContent='여행 일정';form.hidden=true;pane.hidden=false;
  trigger.setAttribute('aria-expanded','true');
  closeBtn.onclick=cancel;dlog.addEventListener('cancel',cancel);
  dlog.scrollTop=0;paint(first||today);
 };
 dlog.addEventListener('close',()=>dlog.removeEventListener('cancel',cancel),{once:true});
 pane.querySelector('.range-cancel').onclick=cancel;
 apply.onclick=()=>{
  if(!first||!last)return;
  start.value=first;end.value=last;update();
  const notice=form.querySelector('.date-notice');
  notice.hidden=!current||current.start===first;
  if(!notice.hidden)notice.textContent='일정과 예약은 같은 일차로 옮겨져요. 실제 예약 날짜는 바뀌지 않아요.';
  form.querySelector('.form-error').hidden=true;
  finish();
 };
 year.onchange=month.onchange=()=>{view=year.value.padStart(4,'0')+'-'+pad(month.value)+'-01';paint()};
 for(const btn of pane.querySelectorAll('[data-step]'))btn.onclick=()=>{
  const d=isoDay(view,0);d.setUTCMonth(d.getUTCMonth()+Number(btn.dataset.step));view=ymd(d);paint();
 };
 grid.onclick=e=>{
  const picked=e.target.closest('[data-date]')?.dataset.date;if(!picked)return;
  if(!first||last||picked<first){first=picked;last=''}
  else if(isoDay(picked,0)-isoDay(first,0)>=60*tripDayMs){
   status.textContent='여행 기간은 최대 60일이에요. 종료일을 다시 선택해 주세요.';return;
  }else last=picked;
  paint(picked);
 };
 grid.onkeydown=e=>{
  const move={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
  if(!move||!e.target.dataset.date)return;
  e.preventDefault();
  const next=isoDay(e.target.dataset.date,move);
  if(next.getUTCFullYear()<1||next.getUTCFullYear()>9999)return;
  const focused=ymd(next);view=focused.slice(0,7)+'-01';paint(focused);
 };
 update();
}
function submitTrip(form,get){
 const name=cityNames(get('name')),country=get('country'),start=get('start'),end=get('end');
 const error=message=>{
  const box=form.querySelector('.form-error');
  box.textContent=message;box.hidden=false;box.scrollIntoView({block:'nearest'});
 };
 if(!name){
  const field=form.elements.namedItem('name');
  field.setCustomValidity('도시 이름을 입력해 주세요.');field.reportValidity();return;
 }
 if(!start||!end)return error('달력에서 여행 시작일과 종료일을 선택해 주세요.');
 const count=(isoDay(end,0)-isoDay(start,0))/86400000+1;
 if(!Number.isInteger(count)||count<1||count>60)return error('여행 기간은 1일부터 60일까지 설정할 수 있어요.');
 const id=form.dataset.id, current=id?findTrip(id):null;
 if(id&&!current)return error('이 여행을 찾을 수 없어요. 목록을 다시 확인해 주세요.');
 // Stops and bookings reference day numbers, not calendar dates. Never silently truncate them.
 if(current && count<current.days.length){
  const lastStop=current.days.reduce((n,d,i)=>d.stops.length?i:n,-1);
  const lastUsed=current.bookings.reduce((n,b)=>Math.max(n,b.day,b.until??b.day),lastStop);
  if(lastUsed>=count)return error((lastUsed+1)+'일차까지 일정이나 예약이 있어요. 기간을 줄이려면 해당 일정을 먼저 옮기거나 예약 날짜를 수정해 주세요.');
 }
 const days=Array.from({length:count},(_,i)=>current?.days[i]??{title:(i+1)+'일차 일정',city:'',stops:[]});
 if(!current){
  const newId=uid();
  db.trips.push({id:newId,name,start,country,cities:'',days,saved:[],custom:{},bookings:[]});
  close();enterTrip(newId);return;
 }
 const renamed=name!==tripCity(current),moved=country!==countryOf(current);
 if(!renamed&&!moved&&current.start===start&&count===current.days.length){close();return}
 if(renamed||moved)current.cities='';
 Object.assign(current,{name,country,start,days,demo:false});
 if(db.recent[id]>=count)db.recent[id]=count-1;
 window.revealHomeTrip?.(current);
 save();close();render();toast('여행을 수정했어요.');
}
function saveFile(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.download=name;a.href=u;a.click();setTimeout(()=>URL.revokeObjectURL(u),15000)}
function offline(){
 const t=trip();
 modal('전체 일정 저장',`${tripLine(t)}<p class="bodytext">1일차부터 마지막 날까지 일정과 예약을 하나의 파일에 담아요. 엑셀에서는 전체 일정과 전체 예약을 시트별로 볼 수 있어요.</p>
 <div class="modal-actions">${button('dlxlsx','엑셀로 저장 (.xlsx)','SheetApp','btn')}${button('dlhtml','오프라인 열람용 HTML','Download','plain')}</div>`);
}
function tripFileName(ext){
 const t=trip();
 return (tripCity(t)+'_'+t.start+'_전체일정.'+ext).replace(/[\\/:*?"<>|]/g,'_');
}
function tripDocument(t){
 const textLine=v=>v?`<small>${esc(v)}</small>`:'';
 const lines=seq=>seq.filter(Boolean).join(' · ');
 const entry=(at,name,extra,note)=>`<li><time>${esc(at)}</time><div><strong>${esc(name)}</strong>${textLine(extra)}${textLine(note)}</div></li>`;
 const dateTitle=i=>isoDay(t.start,i).getUTCFullYear()+'. '+date(t,i,true);
 const links=t.days.map((_,i)=>`<a href="#day-${i}">${i+1}일차</a>`).join('');
 const body=t.days.map((d,i)=>{
  const stops=d.stops.map(([id,at],n)=>{
   const p=place(id)||{};
   return entry(at,(n+1)+'. '+p.name,lines([p.cn,p.address||p.addr,p.city,p.tag]),p.note);
  }).join('');
  const bookings=t.bookings.filter(b=>b.day===i||b.kind==='stay'&&i>b.day&&i<=b.until).map(b=>{
   const stay=b.kind==='stay',label=KIND[b.kind]?.[0]||'기타';
   const checkIn=b.day===i,checkOut=stay&&i===b.until;
   const at=stay?(checkIn?b.at:checkOut?b.end:''):(b.at||'');
   const extra=stay?lines([b.subfrom,checkIn?'체크인 '+(b.at||''):checkOut?'':'숙박 중','체크아웃 '+dateTitle(b.until??i)+' '+(b.end||'')]):
    lines([b.city,b.subfrom,b.subto,b.end?(b.to?'도착 ':'종료 ')+b.end:'',b.guests?b.guests+'명':'',b.seat]);
   const title=label+(b.kind==='flight'&&b.flightNumber?' '+b.flightNumber:'')+' · '+b.from+(b.to?' → '+b.to:'');
   return {at,html:entry(at,title,extra,b.info)};
  }).sort((a,b)=>(a.at||'99:99').localeCompare(b.at||'99:99')).map(v=>v.html).join('');
  return `<section id="day-${i}"><h2>${i+1}일차 <span>${esc(dateTitle(i))}</span></h2>
   ${d.title&&d.title!==(i+1)+'일차 일정'?textLine(d.title):''}
   ${stops?'<ol>'+stops+'</ol>':'<p>이날은 일정에 등록한 장소가 없어요.</p>'}
   ${bookings?'<h3>예약</h3><ul>'+bookings+'</ul>':''}<a class="top" href="#start">맨 위로 ↑</a></section>`;
 }).join('');
 return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${esc(tripCity(t))} · 전체 일정</title><style>
 *{box-sizing:border-box}body{margin:auto;padding:28px 20px 60px;max-width:740px;color:#1d322b;font:16px/1.55 system-ui,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
 b,h2,h3,a{color:#087449}a{display:inline-block;margin:0 6px 6px 0;padding:5px 12px;background:#eaf7f0;border-radius:20px;text-decoration:none;font-size:14px}
 h1{margin:6px 0 0;font-size:26px}p{color:#52655e;margin:4px 0 16px}h2{font-size:21px;margin:0 0 10px}h3{font-size:16px;margin:20px 0 0}
 span,small{font-size:15px;font-weight:400;color:#576b64}span{margin-left:10px}small{display:block;white-space:pre-wrap;margin-top:4px}
 section{padding-top:22px;margin-top:20px;border-top:1px solid #dae6df}ol,ul{list-style:none;padding:0;margin:0}
 li{padding:12px 0;display:grid;grid-template-columns:4.4em minmax(0,1fr);break-inside:avoid}time{color:#547367}.top{background:none;padding-left:0;margin-top:10px}
 @media print{a{display:none}section+section{break-before:page}h2,h3{break-after:avoid}}</style>
 <body id="start"><b>지구인</b><h1>${esc(tripCity(t))}</h1><p>${esc(range(t))} · ${esc(dayspan(t))}</p>
 <nav>${links}</nav>${body}</body></html>`;
}
function downloadTrip(){
 saveFile(new Blob([tripDocument(trip())],{type:'text/html;charset=utf-8'}),tripFileName('html'));
 close();toast('전체 일정을 HTML로 저장했어요.');
}
function cleanBackup(t) {
 validateImport(t);
 for(const [id,item] of Object.entries(t.custom)){
   if(!Object.hasOwn(PLACES,id)||PLACES[id].img!==item.img)delete item.img;
 }
 return t;
}
function exportAllTrips(){
 const trips=visibleTrips(db.trips).filter(t=>!receivedTrip(t.id));
 if(!trips.length){
  const message=db.trips.some(t=>receivedTrip(t.id))?'내가 만든 여행이 없어요. 공유받은 여행은 여행 옆 ⋯에서 따로 저장할 수 있어요.':'백업할 여행이 없어요.';
  modal('전체 여행 백업','<p class="bodytext">'+message+'</p>');return;
 }
 const content=JSON.stringify({format:'jiguin-backup-1',trips});
 saveFile(new Blob([content],{type:'application/json'}),'지구인_전체여행_'+new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})+'.json');
 close();toast('내가 만든 여행 '+trips.length+'개를 백업했어요.');
}
function planBackupImport(items){
 if(!Array.isArray(items)||!items.length)throw Error();
 const known=new Set(), changes=[];
 const byId=new Map(db.trips.map(t=>[t.id,t]));
 const seed=new Map(originalTrips.trips.map(t=>[t.id,JSON.stringify(t)]));
 const deleted=new Set(db.trash.map(r=>r.trip.id));
 for(const item of items){
   const t=cleanBackup(item);
   if(!t.id||t.id.length>96||known.has(t.id)||new Blob([JSON.stringify(t)]).size>5900000)throw Error();
   known.add(t.id);
   const old=byId.get(t.id);
   const before=JSON.stringify(old),source=JSON.stringify(t);
   if(before===source)continue;
   if(old&&before===seed.get(t.id)){
     changes.push({update:t});continue;
   }
   if(old||deleted.has(t.id)){
     if(source===seed.get(t.id))continue;
     const copy={...t,country:countryOf(t),name:tripCity(t)+' (사본)',demo:false,id:uid()};
     changes.push({add:copy});continue;
   }
   changes.push({add:t});
 }
 return changes;
}
function mergeBackup(items){
 const changes=planBackupImport(items);
 if(!changes.length){
   modal('전체 여행 불러오기','<p class="bodytext">새로 가져올 여행이 없어요. 기존 여행은 그대로 유지돼요.</p>');return;
 }
 modal('전체 여행 불러오기',`<p class="bodytext">백업에서 여행 ${changes.length}개를 가져올까요? 이미 수정한 여행과 내용이 다르면 사본으로 추가해요. 기존 여행과 휴지통은 유지돼요.</p>
 <div class="confirm-row">${button('close','취소','','plain')}<button id="acceptBackup" class="btn" type="button">가져오기</button></div>`);
 $('#acceptBackup').onclick=()=>{
  for(const {add,update} of changes){
    if(add)db.trips.push(add);
    else db.trips[db.trips.findIndex(x=>x.id===update.id)]=update;
  }
  if(!db.active)db.active=db.trips[0].id;
  save();close();window.bDesktop?.reset();changeScreen('home');toast(changes.length+'개 여행을 가져왔어요.');
 };
}
$('#tripFilePicker').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
  if(file.size>60000000)throw Error();
  const obj=JSON.parse(await file.text());
  if(obj.format==='jiguin-backup-1')return mergeBackup(obj.trips);
  if(obj.format!=='tripnote-study-1'||file.size>6000000)throw Error();
  const v=cleanBackup(obj.trip);
  v.country=countryOf(v);if(v.demo)v.name=tripCity(v);
  v.id=uid();v.demo=false;db.trips.push(v);close();enterTrip(v.id);toast('여행을 불러왔어요.');
 }catch{
  modal('파일을 불러올 수 없어요','<p class="bodytext">지구인에서 저장한 JSON 파일인지 확인해 주세요. 개별 여행은 6MB, 전체 백업은 60MB까지 열 수 있어요.</p>'+button('pickfile','다시 선택','Upload','btn'));
 }
};
document.addEventListener('click',async ev=>{const b=ev.target.closest('[data-act]');if(!b)return;const {act,id,value}=b.dataset;
 if(globalThis.navigator?.onLine===false&&['familyAccount','shareTrip','familyUnlink','flightKey','syncnow'].includes(act)){
   toast('인터넷에 연결한 뒤 사용할 수 있어요.');return;
 }
 switch(act){
 case 'loadtrip':importGuide();break;
 case 'pickfile':$('#tripFilePicker').click();break;
 case 'close':close();break;case 'info':appTools();break;
 case 'syncnow':tripSync.sync();break;
 case 'logout':await googleLogout();break;
 case 'logoutAnyway':await logoutNow();break;
 case 'flightKey':flightLookup.settings();break;
 case 'installapp':installApp();break;
 case 'familyAccount':familyAccount();break;
 case 'familyUnlink':unlinkFamily(b.dataset.email);break;
 case 'shareTrip':shareTrip(id);break;
 case 'tripmenu':manageTrip(id);break;
 case 'editTrip':tripForm(id);break;
 case 'trash':trashList();break;
 case 'deleteTrip':confirmDelete(id);break;
 case 'moveToTrash':moveToTrash(id);break;
 case 'restore':restoreTrip(id);break;
 case 'purge':confirmPurge(id);break;
 case 'purgeConfirmed':forgetTrip(id);break;
 case 'backupall':exportAllTrips();break;
 case 'exporttrip':exportTrip(id);break;
 case 'newentry':modal('보관함에 추가','<div class="modal-actions">'+button('newplace','장소 추가','MapPin','btn')+button('newnote','메모 추가','NotebookPen','plain')+'</div>');break;
 case 'newplace':placeForm();break;
 case 'editplace':placeForm(id,b.dataset.memo==='true');break;
 case 'editbooking':bookingForm(id,b.dataset.memo==='true');break;
 case 'enter':enterTrip(id);break;case 'newtrip':tripForm();break;case 'newnote':noteForm();break;
 case 'homeFilter':homeFilter=value;render();break;case 'savedFilter':savedFilter=value;render();break;case 'bookFilter':bookFilter=value;render();break;
 case 'day':goDay(+b.dataset.day);break;case 'card':detail(id);break;case 'assign':assign(id);break;
 case 'pickstop':if(sel===id)detail(id);else highlight(id,true);break;case 'mapdetail':if(sel)detail(sel);break;
 case 'gotoitem':goDay(b.dataset.day?Number(b.dataset.day):trip().days.findIndex(d=>d.stops.some(s=>s[0]===id)),id);break;
 case 'fit':routeMode='all';fitMap(true);sel='';if(trip().days[day].stops.length)$('#stoplist').innerHTML=stopList(trip().days[day]);mapPins.forEach(x=>x.m.setIcon(pin(x.n,false)));mapLabel();break;
 case 'zoomin':map.zoomIn();break;case 'zoomout':map.zoomOut();break;
 case 'addstop':chooseStop();break;
 case 'booking':bookingDetail(id);break;case 'newbooking':bookingForm();break;
 case 'deletebooking':confirmDeleteBooking(id);break;
 case 'confirmdeletebooking':deleteBooking(id);break;
 case 'bookingday':{
  const r=trip().bookings.find(x=>x.id===id);
  if(!r)break;
  const i=flightItinerary.visitDay(r),stops=trip().days[i].stops;
  const links=(r.point||[]).filter(key=>stops.some(([s])=>s===key));
  const rail=r.kind==='rail'&&links.length===2&&links.every(key=>hasPoint(place(key)));
  goDay(i,links[0]||'',rail?'rail:'+r.id:'');
  break
 }
 case 'offline':offline();break;case 'dlhtml':downloadTrip();break;case 'dlxlsx':try{
  const blob=makeTripWorkbook({trip:trip(),place,tripCity,date,kind:KIND});
  saveFile(blob,tripFileName('xlsx'));close();toast('전체 일정을 엑셀로 저장했어요.');
 }catch{close();toast('엑셀 파일을 만들지 못했어요. 다시 시도해 주세요.')}break;
 case 'copy':try{await navigator.clipboard.writeText(b.dataset.text);b.textContent='복사됨'}catch{window.prompt('이름을 복사하세요.',b.dataset.text)}break
 }});
dlog.addEventListener('click',e=>{if(e.target===dlog)close()});
document.addEventListener('submit',async e=>{
 const f=e.target;if(!f.dataset.form)return;e.preventDefault();
 if(f.dataset.form==='place'||f.dataset.form==='booking'){
  if(sharePinSaves.has(f))return;
  const links=[...f.querySelectorAll('#pointText,.bk-pin-find input')].filter(q=>sharePinActions.has(q)&&cleanShareURL(q.value));
  if(links.length&&!await confirmSharedPins(f,links))return;
 }
 const val=new FormData(f),get=k=>(val.get(k)||'').trim(),t=trip();
 switch(f.dataset.form){
 case 'assign':{
  const i=+get('on'),id=f.dataset.id;
  if(!t.days[i]||!isTripPlace(place(id)))return;
  if(!insertStop(t.days[i],id,get('time'))){toast('이미 이 날짜에 담긴 장소예요.');return}
  save();goDay(i,id);toast((i+1)+'일차에 담았어요.');return
 }
 case 'place':savePlace(f,get);return;
 case 'note':{
  const category=get('category'),name=get('name');
  if(!name)return formError(f,'제목을 입력해 주세요.');
  if(!noteKinds.includes(category))return formError(f,'분류를 선택해 주세요.');
  const editId=f.dataset.id,id=editId||uid(),old=editId?place(id):null;
  t.custom[id]={...old,name,note:get('body'),ic:'NotebookPen',tag:category,category};
  if(!editId)t.saved.unshift(id);
  if(!editId || !['전체','메모',category].includes(savedFilter))savedFilter='메모';
  query='';
  save();close();render();
  if(editId)detail(id);
  else toast('메모를 저장했어요.');
  return;
 }
 case 'trip':submitTrip(f,get);return;
 case 'booking':saveBooking(f,get);return;
 }save();close();render();toast('저장했어요.');});
window.addEventListener('hashchange',()=>{close();render();window.scrollTo(0,0)});
render();
tripSync.start();
