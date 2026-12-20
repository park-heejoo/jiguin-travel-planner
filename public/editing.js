'use strict';

const itemAttr=id=>'data-id="'+esc(id)+'"';
const editAction=(act,id)=>button(act,'수정','Pencil','edit-action',itemAttr(id));
const memoBox=(value,act,id)=>`<section class="detail-memo"><h3>메모</h3>${value?
  '<p>'+esc(value)+'</p>':button(act,'메모 추가','Plus','write-memo',itemAttr(id)+' data-memo="true"')}</section>`;
const memoInput=(value,placeholder)=>`<label>메모<textarea rows="3" name="memo" maxlength="2000" placeholder="${esc(placeholder)}">${esc(value)}</textarea></label>`;
function entryButtons(id,back,text){
  return `<p class="form-error" role="alert" hidden></p><div class="edit-actions">
    <button type="button" class="plain" data-act="${id?back:'close'}" ${itemAttr(id)}>취소</button>
    <button class="btn" type="submit">${id?'수정 저장':text}</button></div>`;
}
function formError(form,text){
  const err=form.querySelector('.form-error');
  err.textContent=text;err.hidden=false;err.scrollIntoView({block:'nearest'});
}
function visitsFor(id){
  return trip().days.flatMap((d,index)=>d.stops.some(s=>s[0]===id)?[index]:[]);
}
function visitDay(id){
  const days=visitsFor(id);
  return screen==='plan' && days.includes(day)?day:(days[0]??-1);
}
function detail(id){
  const p=place(id);
  if(!p) return;
  const i=visitDay(id),at=i>=0?trip().days[i].stops.find(s=>s[0]===id)[1]:'';
  const tags=[...new Set([categoryOf(p),p.tag,p.city,!p.xy&&p.unlocated===true?(p.address?'주소 저장':'위치 미등록'):''])].filter(Boolean).map(esc).join(' · ');
  const topic=p.xy||p.unlocated===true?'':noteCategoryOf(p);
  const linked=trip().bookings.find(b=>b.point?.includes(id));
  modal(p.name,`
    ${topic?`<span class="badge memo-badge" style="--mark:${placeKinds[topic].color}">${icon(placeKinds[topic].icon,16)}${topic} · 메모</span>`:`<span class="badge">${tags}</span>`}
    ${i>=0?`<span class="visit-label">${date(trip(),i,true)}${at?' · '+esc(at):''}</span>`:''}
    ${p.cn?`<div class="slot"><b>${esc(p.cn)}</b>${button('copy','복사','Copy','btn-sm','data-text="'+esc(p.cn)+'"')}</div>`:''}
    ${savedAddressRow(p.address)}
    ${memoBox(p.note,'editplace',id)}
    ${linked?button('booking','예약 보기','NotebookTabs','booking-link',itemAttr(linked.id)):''}
    ${isTripPlace(p)?`<div class="modal-actions">${button(i>=0?'gotoitem':'assign',i>=0?(i+1)+'일차 일정 보기':'일정에 담기',i>=0?'Map':'Plus','btn',itemAttr(id)+' data-day="'+i+'"')}
    ${p.xy?`<a class="plain" target="_blank" rel="noreferrer" href="${esc(googlePlaceURL(p.googleRef,p.xy))}">Google 지도 ${icon('ExternalLink',15)}</a>`:button('editplace','위치 추가','MapPin','plain',itemAttr(id))}</div>`:''}
  `,editAction('editplace',id));
}

function placeForm(id='',memo=false,fromPlan=null){
  const p=id?place(id):{tag:'장소',ic:'MapPin',...fromPlan?.seed};
  if(!p) return;
  if(id&&!p.xy&&p.unlocated!==true)return noteForm(id,memo);
  const visits=visitsFor(id);
  const times=visits.map(i=>{
    const at=trip().days[i].stops.find(s=>s[0]===id)[1];
    return `<div class="formpair">
      <label>방문일<select name="visit-${i}">${dayOptions(i)}</select></label>
      <label>방문 시간 · 선택<input name="time-${i}" type="time" value="${esc(at)}"></label>
    </div>`;
  }).join('');
  modal(id?'장소 수정':fromPlan?'일정에 새 장소 추가':'새 장소',`
    <form class="form editor" data-form="place" ${itemAttr(id)}>
      <label>장소 이름<input name="name" value="${esc(p.name)}" required maxlength="100" placeholder="장소 이름 입력"></label>
      ${fromPlan?`<div class="formpair">
        <label>방문일<select name="planDay">${dayOptions(fromPlan.day)}</select></label>
        <label>방문 시간 · 선택<input name="planTime" type="time"></label>
      </div>`:times}
      ${locationFields(p)}
      ${memoInput(p.note,'기억해 둘 내용이나 방문 팁을 적어 두세요.')}
      ${fromPlan?'<label class="also-keep"><input type="checkbox" name="alsoKeep">보관함에도 저장</label>':''}
      ${entryButtons(id,'card',fromPlan?'일정에 추가':'장소 저장')}
    </form>`);
  bindPicker(p);
  if(memo) dlog.querySelector('textarea').focus();
}

function savePlace(form,get){
  const t=trip(),id=form.dataset.id,old=id?place(id):{ic:'MapPin'};
  if(!old || !get('name')) return formError(form,'이름을 입력해 주세요.');
  const next={...old,name:get('name'),note:get('memo')};
  // A hand-edited stop must survive future reservation edits or deletion.
  delete next.flightOwner;
  delete next.bookingOwner;
  if(!id || old.xy || old.unlocated===true){
    const xy=readPosition(get('coords'));
    const address=!xy&&plainAddress(get('mapAddress'));
    if(!xy&&get('coords')&&(!address||address!==plainAddress(get('coords'))))
      return formError(form,plainAddress(get('coords'))?'검색 결과를 선택하거나 주소 그대로 사용을 눌러 주세요.':'검색 결과에서 위치를 선택하거나 위치 입력란을 비워 주세요.');
    if(address)next.address=address;else delete next.address;
    delete next.googleRef;
    if(xy&&form.elements.coords.dataset.googleRef)next.googleRef=form.elements.coords.dataset.googleRef;
    if(xy){next.xy=xy;delete next.unlocated}
    else{delete next.xy;next.unlocated=true}
    const category=get('category');
    const tag=get('tag')||category;
    Object.assign(next,{cn:get('cn'),tag,category,city:get('city')});
    if(!id||category!==categoryOf(old))next.ic=placeKinds[category].icon;
  }
  const addDay=!id&&form.elements.namedItem('planDay')?Number(get('planDay')):null;
  if(addDay!==null&&!t.days[addDay])return formError(form,'방문일을 다시 선택해 주세요.');
  const changes=visitsFor(id).map(i=>({from:i,to:Number(get('visit-'+i)),time:get('time-'+i)}));
  if(new Set(changes.map(c=>c.to)).size!==changes.length)
    return formError(form,'같은 장소는 하루에 한 번만 담을 수 있어요. 방문일을 다시 확인해 주세요.');
  for(const change of changes){
    const list=t.days[change.from].stops,index=list.findIndex(s=>s[0]===id);
    if(change.to===change.from) list[index][1]=change.time;
    else list.splice(index,1);
  }
  for(const c of changes){
    if(c.from!==c.to) t.days[c.to].stops.push([id,c.time]);
  }
  if(screen==='plan') day=changes.find(c=>c.from===day)?.to??day;
  const key=id||uid();
  t.custom[key]=next;
  if(addDay!==null){
    if(get('alsoKeep'))t.saved.unshift(key);
    insertStop(t.days[addDay],key,get('planTime'));
    save();goDay(addDay,key);toast((addDay+1)+'일차에 담았어요.');return;
  }
  if(!id)t.saved.unshift(key);
  if(screen==='saved')showSavedChange(key);
  save();close();render();
  if(id) detail(key);
  else toast('장소를 저장했어요.');
}

// Small line drawings in the ticket heading inherit the booking accent.
function ticketArt(kind){
  const cloud='<path d="M0 14h36a7 7 0 0 0-12-5A10 10 0 0 0 5 9a5 5 0 0 0-5 5Zm7 5h12m7 0h3"/>';
  const glint='<path d="M0 7Q6 7 6 0Q6 7 12 7Q6 7 6 14Q6 7 0 7Z"/>';
  const drawings={
    flight:`<g transform="translate(80 7) scale(.69)">${cloud}</g>
      <g transform="rotate(-19 74 52)">
        <path d="M64 58H50Q36 57 28 53L16 27h8l17 14h61q12 0 18 6l6 3q6 5-2 7l-15 1H83M68 41 51 21h9l29 20"/>
        <path d="M67 53 48 79h10l38-26H67Zm52-6h-11l3 4h9m-23-3h-2m-6 0h-2m-6 0h-2m-6 0h-2m-6 0h-2m-6 0h-2m-6 0h-2M28 53h-8l-8-6h19l6 3"/>
        <path d="M3 58h17M9 63h23m5 0h4M86 60v3h9q3 0 3-3v-2"/>
      </g>
      <g transform="translate(102 66) scale(.80)">${cloud}</g>`,
    rail:`<g transform="translate(26 11) scale(.78)">${cloud}</g>
      <path d="M88 25h34m6 0h6m-26 5h27M14 76h129M50 81h52m6 0h12"/>
      <path d="M141 40H79c-16 0-24 5-35 13L21 65c-7 4-5 8 4 8h116M141 67H56q-7 0-9 6M44 53h13l11-9h-8"/>
      <path d="M77 67V49q0-2 2-2h9q2 0 2 2v18m-9-15h5v7h-5Zm16-3h10v9H97Zm15 0h10v9h-10Zm18-9v33m4-33v33"/>
      <path d="M79 40l10-6h10l7 6M12 62h8m-16 5h6"/>
      `,
    stay:`<g transform="translate(95 12) scale(.7)">${cloud}</g>
      <path d="M20 82h115M41 82V28h48v54M38 28v-5h54v5zm17-5v-6h20v6m14 20h27v39m-27-34h27M54 82V68h22v14M65 68v14m-16-19h32v5H49Z"/>
      <path d="M49 35h6v8h-6zm13 0h6v8h-6zm13 0h6v8h-6zM49 49h6v8h-6zm13 0h6v8h-6zm13 0h6v8h-6zM97 55h11m-11 7h11m-11 7h11M28 82V69m0 5c-12 0-5-22 0-22s12 22 0 22Z"/>`,
    dining:`<g transform="translate(114 18)">${glint}</g>
      <path d="M37 63a38 38 0 0 1 76 0M70 25a5 5 0 1 1 10 0M46 54q3-12 15-18M27 63h96l-6 7H33Z"/>
      <path d="M20 77h89m6 0h11M27 43q-5-5 0-10t0-10m8 11q-4-4 0-8t0-8"/>`,
    show:`<g transform="translate(105 25)">${glint}</g>
      <g transform="translate(38 14) scale(.72)">${glint}</g>
      <path d="M61 67V27l39-11v40M61 37l39-11M42 51h-9V34l11 2m71 29V48l10 3"/>
      <g transform="rotate(-22 50 70)"><ellipse cx="50" cy="70" rx="11" ry="8"/></g>
      <g transform="rotate(-22 89 59)"><ellipse cx="89" cy="59" rx="11" ry="8"/></g>
      <circle cx="28" cy="51" r="5"/><circle cx="110" cy="65" r="5"/>`,
    entry:`<g transform="translate(23 12) scale(.7)">${glint}</g>
      <g transform="rotate(-16 76 48)">
        <path d="M30 25h92v16a7 7 0 0 0 0 14v16H30V55a7 7 0 0 0 0-14Z"/>
        <path d="M94 25v46" stroke-dasharray="4 4"/>
        <path d="m62 34 4 9 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1ZM104 36v24m5-24v24m4-24v24"/>
      </g><path d="M114 77h16m-30 5h20"/>`,
    tour:`<g transform="translate(111 15) scale(.72)">${cloud}</g>
      <circle cx="74" cy="52" r="33"/><circle cx="74" cy="52" r="28"/>
      <path d="M69 19a7 7 0 1 1 10 0M74 24v4m24 24h4M74 76v4M46 52h4m9 15 9-21 21-9-9 21-21 9Zm9-21 12 12M19 69h13m-8 6h16m66 5h20"/>
      <g transform="translate(23 26)">${glint}</g>`,
    other:`<g transform="translate(96 12) scale(.73)">${cloud}</g>
      <rect x="44" y="31" width="60" height="45" rx="8"/>
      <path d="M62 31V15q0-4 4-4h16q4 0 4 4v16M62 17h24M56 31v45m36-45v45M68 39v28m12-28v28M52 76v6h6v-6m32 0v6h6v-6M25 82h93m6 0h7M18 59h13m-8 6h14"/>
      <g transform="translate(115 44)">${glint}</g>`
  };
  return `<svg aria-hidden="true" class="bd-art" viewBox="0 0 148 96" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${drawings[kind]||drawings.other}</svg>`;
}

function bookingDetail(id){
  const t=trip(), b=t.bookings.find(item=>item.id===id);
  if(!b)return;
  const [label,glyph]=KIND[b.kind], visit=VISIT_TYPES[b.kind];
  const stay=b.kind==='stay', rail=b.kind==='rail', transit=!stay&&!visit;
  const hasRoute=rail&&(b.until??b.day)===b.day&&b.point?.length===2&&b.point.every(key=>hasPoint(place(key))&&visitsFor(key).includes(b.day));
  const checkOut=b.until??b.day;
  const chip=(ic,text)=>`<span>${icon(ic,15)}${esc(text)}</span>`;
  const dates=date(t,b.day,true)+((stay||transit)&&checkOut!==b.day?' – '+date(t,checkOut,true):'');
  const duration=stay&&checkOut>b.day?(checkOut-b.day)+'박':(b.day+1)+'일차';
  const subtitle=transit?b.to:(visit?[b.city,b.subfrom].filter(Boolean).join(' · '):b.subfrom);
  const heading=`<header class="bd-heading">
    <div class="bd-title"><div><h3>${esc(b.from)}</h3>${subtitle?'<p>'+esc(subtitle)+'</p>':''}</div>${ticketArt(b.kind)}</div>
    <div class="bd-chips">${chip('CalendarDays',dates)}${chip(stay?'Bed':'CalendarClock',duration)}${b.example?'<span>예약 예시</span>':''}</div>
  </header>`;

  // Flight times are local to each airport. Do not derive durations from them.
  const endpoint=(name,time,code,copyLabel='')=>{
    const codeText=code && rail?
      button('copy',code,'Copy','bd-copy',`data-text="${esc(code)}" aria-label="${copyLabel} 역 이름 복사 ${esc(code)}"`):
      code?'<span class="bd-code">'+esc(code)+'</span>':'';
    return `<div class="bd-end"><span>${esc(name)}</span>${time?'<b>'+esc(time)+'</b>':''}${codeText}</div>`;
  };
  const startLabel=visit?.time||(stay?'체크인':b.kind==='flight'?'현지 출발':'출발');
  const endLabel=visit?(b.kind==='show'?'공연 종료':'종료'):stay?'체크아웃':b.kind==='flight'?'현지 도착':'도착';
  const overnight=transit&&checkOut!==b.day;
  const startInfo=stay?date(t,b.day,true):b.subfrom;
  const endInfo=stay?date(t,checkOut,true):overnight?[b.subto,date(t,checkOut,true)].filter(Boolean).join(' · '):b.subto;
  const path=`<span class="bd-path" aria-hidden="true"><i></i><span>${icon(glyph,18)}</span><i></i></span>`;
  const cells=[];
  if(!visit||b.at)cells.push(endpoint(startLabel,b.at,visit?'':startInfo,'출발'));
  if(!visit||b.end)cells.push(endpoint(endLabel,b.end,visit?'':endInfo,'도착'));
  const pair=cells.length===2;
  // A single reservation time is a point, not a journey with a guessed end.
  const extra=[];
  if(visit&&b.guests)extra.push(endpoint('예약 인원',b.guests+'명'));
  if(b.kind==='show'&&b.seat)extra.push(endpoint('좌석',b.seat));
  const title=transit?'이동 경로':stay?'숙박 일정':label+' 정보';
  const row=items=>`<div class="bd-row">${items.join('')}</div>`;
  const info=cells.length||extra.length?`<section class="bd-info">
    <div class="bd-section"><h3>${esc(title)}</h3>${pair?path:icon(glyph,19)}</div>
    <div class="bd-times">${pair?row(cells)+(extra.length?row(extra):''):row([...cells,...extra])}</div>
  </section>`:'';
  const flightNo=b.kind==='flight'&&b.flightNumber;
  modal(label+' 예약'+(flightNo?' · '+flightNo:''),`<article class="booking-detail" data-ticket-kind="${esc(b.kind)}">
    ${heading}
    <div class="bd-body">
      ${info}
      ${savedAddressRow(b.fromAddress,rail?'출발지 주소':'주소')}${rail?savedAddressRow(b.toAddress,'도착지 주소'):''}
      ${memoBox(b.info,'editbooking',id)}
      ${b.kind==='flight'&&!b.point?.length&&b.airportMode!=='off'?'<p class="air-hint">연결된 공항이 없어요. 수정에서 공항 코드와 일정에 추가할 쪽을 확인해 주세요.</p>':''}
      ${button('bookingday',hasRoute?'두 역 지도 보기':(flightItinerary.visitDay(b)+1)+'일차 일정 보기','Map','btn bd-go',itemAttr(id))}
      ${button('deletebooking','예약 삭제','','bd-delete',itemAttr(id))}
    </div>
  </article>`,editAction('editbooking',id),true);
}
function confirmDeleteBooking(id){
  const b=trip().bookings.find(item=>item.id===id);
  if(!b)return;
  modal('예약을 삭제할까요?',`<p class="bodytext">${esc([b.from,b.to].filter(Boolean).join(' → '))}</p>
   <p class="bodytext">이 예약으로 자동 추가한 일정도 함께 삭제돼요. 직접 수정한 일정과 보관함의 장소는 남아요.</p>
   <div class="confirm-row">${button('booking','취소','','plain',itemAttr(id))}${button('confirmdeletebooking','예약 삭제','','btn danger',itemAttr(id))}</div>`);
}
function deleteBooking(id){
  const t=trip(),index=t.bookings.findIndex(item=>item.id===id);
  if(index<0)return;
  flightItinerary.remove(t,t.bookings[index]);
  t.bookings.splice(index,1);
  if(!t.bookings.some(b=>KIND[b.kind][0]===bookFilter))bookFilter='전체';
  save();close();render();toast('예약을 삭제했어요.');
}
function bookingForm(id='',memo=false){
  const t=trip(),b=id?t.bookings.find(x=>x.id===id):{kind:Object.keys(KIND).find(k=>KIND[k][0]===bookFilter)||'rail',day:activeDay()};
  if(!b) return;
  const dates=i=>matchMedia('(max-width:410px)').matches?
    t.days.map((_,n)=>`<option value="${n}" ${i===n?'selected':''}>${n+1}일차 · ${date(t,n)}</option>`).join(''):dayOptions(i);
  modal(id?'예약 수정':'예약 추가',`
    <form class="form editor" data-form="booking" ${itemAttr(id)}>
      <label>예약 종류<select name="kind">${Object.entries(KIND).map(([k,[label]])=>`<option value="${k}" ${b.kind===k?'selected':''}>${label}</option>`).join('')}</select></label>
      <label data-flight hidden>편명 · 선택<input name="flightNumber" type="text" autocapitalize="characters" spellcheck="false" autocomplete="off" placeholder="예) KE123" maxlength="16" value="${esc(b.flightNumber)}" disabled></label>
      ${flightLookup.panel(b.day)}
      <div class="formpair">
        <label><span data-label="from"></span><input name="from" value="${esc(b.from)}" maxlength="100" required></label>
        <label><span data-label="subfrom"></span><input name="subfrom" value="${esc(b.kind==='stay'?'':b.subfrom)}" maxlength="100"></label>
      </div>
      ${cityField(b.kind==='stay'?b.subfrom:b.city,true)}
      <div class="formpair" data-transport>
        <label>도착지<input name="to" value="${esc(b.to)}" maxlength="100"></label>
        <label><span data-label="subto"></span><input name="subto" value="${esc(b.subto)}" maxlength="100"></label>
      </div>
      <div class="formpair">
        <label><span data-label="day"></span><select name="day">${dates(b.day)}</select></label>
        <label data-stay><span data-label="until"></span><select name="until">${dates(b.until??(b.kind==='stay'?Math.min(b.day+1,t.days.length-1):b.day))}</select></label>
      </div>
      <div class="formpair">
        <label><span data-label="at"></span><input name="at" type="time" value="${esc(b.at)}"></label>
        <label><span data-label="end"></span><input name="end" type="time" value="${esc(b.end)}"></label>
      </div>
      ${flightItinerary.options(b)}
      <div class="formpair" data-visit hidden>
        <label>예약 인원 · 선택<input type="number" name="guests" inputmode="numeric" min="1" step="1" placeholder="명" value="${esc(b.guests)}"></label>
        <label data-seat>좌석 · 선택<input name="seat" maxlength="80" placeholder="예) 1층 A열 5번" value="${esc(b.seat)}"></label>
      </div>
      <details class="booking-location" hidden>
        <summary><span>${icon('MapPin',16)}지도 위치 · 선택</span><span data-count></span></summary>
        <p class="location-hint"></p>
        <div class="booking-pins"></div>
      </details>
      ${memoInput(b.info,'예약 번호, 체크인 안내 등을 적어 두세요.')}
      ${entryButtons(id,'booking','예약 저장')}
    </form>`);
  const f=dlog.querySelector('form'),fields=f.elements;
  bindPlaceCity(f);
  const showLookup=flightLookup.bind(f);
  const renderLocations=bindBookingLocations(f,b);
  let previousKind=fields.kind.value,previousDay=Number(fields.day.value);
  function updateKind(){
    const k=fields.kind.value,hotel=k==='stay',flight=k==='flight';
    const visit=VISIT_TYPES[k],transport=!hotel&&!visit;
    f.querySelector('[data-flight]').hidden=!flight;
    fields.flightNumber.disabled=!flight;
    showLookup(flight);
    f.querySelector('[data-visit-city]').hidden=transport;
    fields.city.disabled=transport;
    fields.subfrom.closest('label').hidden=hotel;
    fields.subfrom.disabled=hotel;
    f.querySelector('[data-transport]').hidden=!transport;
    f.querySelector('[data-stay]').hidden=!!visit;
    if(previousKind!==k){
      fields.until.value=String(Math.min(+fields.day.value+(hotel?1:0),t.days.length-1));
    }
    previousKind=k;
    renderLocations(k);
    f.querySelector('[data-label="until"]').textContent=hotel?'체크아웃 날짜':'도착일';
    f.querySelector('[data-visit]').hidden=!visit;
    f.querySelector('[data-seat]').hidden=k!=='show';
    fields.to.required=transport;
    fields.guests.disabled=!visit;
    fields.seat.disabled=k!=='show';
    fields.memo.placeholder=visit?'예약 번호나 입장 안내 등을 적어 두세요.':flight?'예약 번호, 좌석, 터미널 등을 적어 두세요.':'예약 번호, 체크인 안내 등을 적어 두세요.';
    for(const [key,text] of Object.entries({
      from:visit?visit.name:hotel?'숙소 이름':'출발지',subfrom:visit?visit.place+' · 선택':flight?'출발 공항 코드 · 선택':'출발역 현지 이름 · 선택',
      subto:flight?'도착 공항 코드 · 선택':'도착역 현지 이름 · 선택',
      day:visit?'예약 날짜':hotel?'체크인 날짜':'출발일',at:(visit?visit.time:hotel?'체크인 시각':'출발 시각')+' · 선택',end:(visit?'종료 시각':hotel?'체크아웃 시각':'도착 시각')+' · 선택'
    })) f.querySelector('[data-label="'+key+'"]').textContent=text;
  }
  fields.flightNumber.onblur=()=>{fields.flightNumber.value=normalizeFlightNumber(fields.flightNumber.value)};
  fields.flightNumber.oninput=()=>{f.querySelector('.form-error').hidden=true};
  fields.kind.onchange=()=>{f.querySelector('.form-error').hidden=true;updateKind()};
  fields.day.onchange=()=>{
    const same=+fields.until.value===previousDay;
    if(+fields.until.value<+fields.day.value||['flight','rail'].includes(fields.kind.value)&&same) fields.until.value=fields.day.value;
    previousDay=+fields.day.value;
  };
  updateKind();
  flightItinerary.bind(f);
  if(memo) fields.memo.focus();
}
// Accept printed variations such as 7C 0851 and KE-123 without losing leading zeros.
function normalizeFlightNumber(value){
  return String(value||'').normalize('NFKC').toUpperCase().replace(/[\s‐‑–—-]+/g,'');
}
function saveBooking(form,get){
  const t=trip(),id=form.dataset.id,old=t.bookings.find(x=>x.id===id);
  const kind=get('kind'),stay=kind==='stay',start=+get('day'),until=VISIT_TYPES[kind]?start:+get('until');
  const visit=VISIT_TYPES[kind],transport=!visit&&!stay;
  const flightNumber=kind==='flight'?normalizeFlightNumber(get('flightNumber')):'';
  if(flightNumber&&!/^(?:[A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})\d{1,4}[A-Z]?$/.test(flightNumber)){
    form.elements.flightNumber.focus();
    return formError(form,'항공사 코드와 숫자를 함께 입력해 주세요. 예) KE123, 7C851');
  }
  if(!get('from')||(transport&&!get('to'))) return formError(form,visit?'예약 이름을 입력해 주세요.':stay?'숙소 이름을 입력해 주세요.':'출발지와 도착지를 입력해 주세요.');
  if(visit&&get('guests')&&(!Number.isSafeInteger(Number(get('guests')))||Number(get('guests'))<1))return formError(form,'인원은 1명 이상으로 입력해 주세요.');
  if(!t.days[start]||until<start||!t.days[until])return formError(form,stay?'체크아웃 날짜를 확인해 주세요.':'도착일을 확인해 주세요.');
  // Pasted text alone is not a confirmed point. Ask before discarding it.
  for(const field of form.querySelectorAll('.bk-pin-find input')){
    if(!field.value.trim()||readPosition(field.value))continue;
    const group=field.closest('.bk-pin');
    field.closest('details').open=true;
    group.querySelector('.bk-drop').hidden=false;
    group.querySelector('.bk-hint').textContent=plainAddress(field.value)?'주소 그대로 사용을 누르거나 위치를 선택해 주세요.':'위치를 선택하거나 아래에서 위치 없이 계속을 눌러 주세요.';
    group.scrollIntoView({block:'nearest'});
    return;
  }
  const next={...old,id:id||uid(),kind,day:start,until,from:get('from'),to:transport?get('to'):'',subfrom:stay?get('city'):get('subfrom'),subto:transport?get('subto'):'',
    guests:visit?get('guests'):'',seat:kind==='show'?get('seat'):'',
    at:get('at'),end:get('end'),info:get('memo'),point:[]};
  if(visit&&get('city'))next.city=get('city');
  else delete next.city;
  if(kind==='flight'||old?.flightNumber)next.flightNumber=flightNumber;
  readBookingLocations(next,get,form);
  if(kind==='flight')next.airportMode=get('airportMode')||'auto';
  const notice=flightItinerary.attach(t,next,old);
  if(old)t.bookings[t.bookings.indexOf(old)]=next;
  else t.bookings.push(next);
  if(bookFilter!=='전체') bookFilter=KIND[kind][0];
  save();close();render();
  if(old) bookingDetail(id);
  else toast(notice||'예약을 저장했어요.');
}

// A confirmed address is distinct from an unfinished search or link.
function readBookingLocations(b,get,form){
  for(const side of ['from','to']){
    const key=side==='from'?'placeFrom':'placeTo';
    delete b[side+'GoogleRef'];delete b[key];delete b[side+'Lat'];delete b[side+'Lon'];delete b[side+'PinName'];delete b[side+'Address'];
    if(b.kind==='flight'||(side==='to'&&b.kind!=='rail'))continue;
    const id=get(key),linked=id&&hasPoint(place(id));
    const xy=linked?place(id).xy:readPosition(get(side+'Coords'));
    if(linked)b[key]=id;
    const address=plainAddress(get(side+'Address'));
    if(!xy&&address)b[side+'Address']=address;
    if(xy){
      [b[side+'Lat'],b[side+'Lon']]=xy;
      const ref=linked?place(id).googleRef:form.elements[side+'Coords'].dataset.googleRef;
      if(ref)b[side+'GoogleRef']=ref;
      const name=get(side+'PinName');
      if(name)b[side+'PinName']=name.slice(0,100);
    }
  }
}
// The offline airport catalogue provides a rough starting region for a map
// when the trip has no pins. It is never used as a hotel location.
function bookingMapArea(raw){
 if(typeof JIGUIN_AIRPORTS==='undefined'||!raw.includes(','))return null;
 const words=raw.normalize('NFKC').toLowerCase().split(/[,，]/).slice(1)
  .map(x=>x.trim().replace(/\s+(?:shi|city)$/i,'')).filter(x=>x.length>2);
 if(!words.length)return null;
 const country=countryOf(trip());
 for(const word of words){
  const airports=Object.values(JIGUIN_AIRPORTS).filter(a=>(!country||country===a[0])&&a[4]?.toLowerCase()===word);
  if(airports.length===1)return airports[0].slice(1,3);
 }
 return null;
}
function bindBookingLocations(form,b){
  const box=form.querySelector('.booking-location');
  const content=box.querySelector('.booking-pins'),fields=form.elements;
  const choices=[...new Set([...locationIds(),...trip().days.flatMap(d=>d.stops.map(s=>s[0]))])]
    .filter(id=>hasPoint(place(id)));
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  const requests=new Set();
  const abortAll=()=>{for(const r of requests)r.abort();requests.clear()};
  let life=new AbortController();
  const cleanups=[];
  function dispose(){
    abortAll();life.abort();cleanups.splice(0).forEach(fn=>fn());
  }
  detachPicker=dispose;
  function summary(){
    const n=content.querySelectorAll('.bk-pin-selected:not([hidden])').length;
    box.querySelector('[data-count]').textContent=n?n+'곳 연결됨':'';
  }
  function picker(kind,side,label){
    const key=side==='from'?'placeFrom':'placeTo';
    const block=document.createElement('div');
    block.className='bk-pin';
    block.innerHTML=`<label for="${side}Coords">${esc(label)}</label>
      <input type="hidden" name="${key}">
      <input type="hidden" name="${side}PinName">
      <input type="hidden" name="${side}Address">
      <div class="bk-pin-selected" hidden><span></span><button type="button" class="bk-clear">해제</button></div>
      <div class="bk-pin-find">
        <input id="${side}Coords" name="${side}Coords" type="search" maxlength="6000" autocomplete="off" enterkeyhint="search" placeholder="장소명, 주소, 좌표 또는 지도 링크">
        <button type="button">지도 검색</button>
      </div>
      <div class="bk-hint" role="status"></div><div class="bk-results"></div>
      <button type="button" class="bk-address" hidden>주소 그대로 사용</button>
      <div class="bk-tools"><a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer">Google 지도에서 찾기</a>
        <a class="bk-amap" target="_blank" rel="noreferrer" hidden>고덕지도</a>
        <button type="button" class="bk-mark" aria-expanded="false">지도에서 직접 선택</button>
        <button type="button" class="bk-verify" aria-expanded="false" hidden>위치 확인·조정</button>
      </div>
      <button type="button" class="bk-drop" hidden>위치 없이 계속</button>
      <div class="bk-map-pane" hidden></div>
      <small class="bk-attribution">${searchCredit()}</small>`;
    content.append(block);
    const id=fields[key],q=fields[side+'Coords'],title=fields[side+'PinName'];
    const credit=block.querySelector('.bk-attribution');
    const selected=block.querySelector('.bk-pin-selected'),find=block.querySelector('.bk-pin-find');
    const btn=find.querySelector('button'),out=block.querySelector('.bk-results'),hint=block.querySelector('.bk-hint');
    let request,view;
    const mapPane=block.querySelector('.bk-map-pane'),manual=block.querySelector('.bk-mark');
    const google=block.querySelector('a'),verify=block.querySelector('.bk-verify');
    const clear=block.querySelector('.bk-clear'),drop=block.querySelector('.bk-drop');
    const address=fields[side+'Address'],keep=block.querySelector('.bk-address'),amap=block.querySelector('.bk-amap');
    const queryText=()=>q.value.trim()||address.value||((VISIT_TYPES[kind]&&kind!=='dining'?fields.subfrom.value.trim():'')||fields[side].value.trim());
    function refreshLink(){
      const term=queryText();
      google.href=googlePlaceURL(q.dataset.googleRef)||googleMapTarget(term);
      keep.hidden=!plainAddress(q.value);
      const original=jiguinAmap.parse(term)?.short;
      amap.hidden=!original&&!preferAmap(plainAddress(term));amap.href=original||(amap.hidden?'':amapSearchUrl(term));
      google.textContent=mapsLink(q.value)?'Google 지도에서 열기':'Google 지도에서 찾기';
    }
    form.addEventListener('input',refreshLink,{signal:life.signal});
    function hideMap(){
      view?.remove();view=null;mapPane.replaceChildren();mapPane.hidden=true;
      delete mapPane.dataset.linkPreview;
      for(const el of [manual,verify])el.setAttribute('aria-expanded','false');
    }
    cleanups.push(hideMap);
    function toggleMap(nearby=null){
      if(view){hideMap();return}
      const mapKey='bookingPin'+side;
      const current=readPosition(q.value);
      cancel();
      mapPane.innerHTML=placeMapFrame(mapKey,label+' 위치 선택')+
        '<div class="bk-map-caption" role="status"></div><div class="bk-map-buttons">'+
        '<button class="bk-center" type="button">지도 중심 선택</button>'+
        '<button class="bk-apply" type="button" disabled>이 위치 사용</button></div>';
      mapPane.hidden=false;
      const apply=mapPane.querySelector('.bk-apply'),caption=mapPane.querySelector('.bk-map-caption');
      const trigger=selected.hidden?manual:verify;
      trigger.setAttribute('aria-expanded','true');
      const category=({rail:'교통',stay:'숙소',dining:'음식점',entry:'관광지',tour:'관광지'})[kind]||'기타';
      const currentView=view=startGeoMap(mapKey);
      let pin,position;
      function pick(loc){
        if(view!==currentView)return;
        if(!navigator.onLine&&!mapPane.querySelector('.map-status').hidden){
          caption.textContent='상세 지도가 없어요. 연결 후 위치를 조정해 주세요.';
          if(pin&&position)pin.setLatLng(position);
          return;
        }
        const point=loc.wrap();
        const xy=[point.lat,point.lng].map(x=>Number(x.toFixed(7)));
        if(!hasPoint({xy}))return;
        position=xy;
        if(!pin){
          pin=L.marker(xy,{draggable:true,autoPan:true,icon:pinStyle(category),title:'위치 조정'}).addTo(view);
          pin.on('dragend',()=>pick(pin.getLatLng()));
        }else pin.setLatLng(xy);
        apply.disabled=false;
        caption.textContent=xy.join(', ')+' · 핀을 끌어 조정하세요.';
      }
      const focused=trip().days[Number(fields.day.value)]?.stops.map(s=>place(s[0])).filter(hasPoint).map(p=>p.xy)||[];
      const points=focused.length?focused:choices.map(k=>place(k).xy);
      if(nearby){
        view.setView(nearby.xy,nearby.provider==='mapLink'?18:16,{animate:false});
        if(suggestPin(nearby)){
          pick(L.latLng(nearby.xy));
          if(position){
            caption.textContent=previewMessage(nearby);
            addSourceLink(caption,nearby);
            compareDatum(caption,nearby,at=>{pick(L.latLng(at));view.panTo(at)});
          }
        }else caption.textContent='주변 지도예요. 건물 위치를 눌러 핀을 찍어 주세요.';
      }else if(current){
        view.setView(current,16,{animate:false});pick(L.latLng(current));
      }else{
        // An approximate center is for navigation only. Never save it without a tap.
        const area=bookingMapArea(q.value);
        if(area)view.setView(area,9,{animate:false});else showPoints(view,points,13);
        caption.textContent='지도를 확대하고 원하는 위치를 눌러 주세요.';
      }
      view.on('click',e=>pick(e.latlng));
      mapPane.querySelector('.bk-center').onclick=()=>pick(view.getCenter());
      apply.onclick=()=>{
        if(!position)return;
        if(current&&position.every((x,i)=>Math.abs(x-current[i])<1e-7))select({xy:current,name:title.value,googleRef:q.dataset.googleRef},id.value,false);
        else if(nearby?.provider==='directory'){
          select({xy:position,name:nearby.name,city:nearby.city},'',kind==='stay');
        }
        else select({xy:position,googleRef:confirmedRef(nearby,position)},'',false);
      };
      requestAnimationFrame(()=>{if(view===currentView){view.invalidateSize();mapPane.scrollIntoView({block:'nearest'})}});
    }
    manual.onclick=verify.onclick=()=>toggleMap();
    drop.onclick=()=>{address.value=q.value='';filter();refreshLink();summary();q.focus()};
    refreshLink();
    const shared=bindShareField(q,btn,hint,()=>cancel(),(xy,googleRef)=>select({xy,googleRef},'',false),()=>{drop.hidden=false},
      item=>{
        box.open=true;toggleMap(item);
        mapPane.dataset.linkPreview='true';
        drop.hidden=false;
      },()=>mapPane.dataset.linkPreview?mapPane.querySelector('.bk-apply'):null);
    cleanups.push(shared.cancel);
    function cancel(){
      shared.cancel();
      hideMap();drop.hidden=true;credit.hidden=true;
      if(request){request.abort();requests.delete(request);request=null}
      btn.disabled=false;hint.textContent='';out.replaceChildren();
    }
    function selectAddress(raw){
      const text=plainAddress(raw);
      if(!text)return;
      cancel();
      id.value=title.value=q.value='';
      address.value=text;
      selected.querySelector('span').textContent='주소 · '+text;
      selected.hidden=false;find.hidden=manual.hidden=verify.hidden=true;
      refreshLink();summary();
      hint.textContent='핀 없이 주소를 저장해요.';
    }
    keep.onclick=()=>selectAddress(q.value);
    function select(item,placeId='',prefill=true){
      address.value='';
      cancel();
      id.value=placeId;
      q.dataset.googleRef=item.googleRef||'';
      q.value=item.xy.join(', ');
      title.value=String(item.name||'').slice(0,100);
      selected.querySelector('span').textContent=title.value||q.value;
      selected.hidden=false;find.hidden=true;manual.hidden=true;verify.hidden=false;refreshLink();
      if(!fields.city.disabled&&!fields.city.value.trim()&&item.city){
        fields.city.value=item.city.slice(0,100);
        fields.city.dispatchEvent(new Event('citysync'));
      }
      if(prefill&&title.value){
        const dest=VISIT_TYPES[kind]&&kind!=='dining'?'subfrom':side;
        if(!fields[dest].value.trim())fields[dest].value=title.value;
      }
      summary();
    }
    function row(item,placeId=''){
      const el=document.createElement('button');
      el.type='button';el.dataset.side=side;
      if(placeId)el.dataset.placeId=placeId;
      el.innerHTML=icon('MapPin',15)+'<span><b>'+esc(item.name)+'</b><small>'+
        esc(item.label||item.city||item.cn||item.xy.join(', '))+'</small></span>';
      el.onclick=()=>item.nearby?toggleMap(item):select(item,placeId);
      out.append(el);
    }
    function filter(){
      cancel();
      const term=norm(q.value);
      if(cleanShareURL(q.value)){hint.textContent=shareNote(q.value);return}
      const matches=directoryMatches(q.value);
      if(matches.length){matches.forEach(r=>row(r));hint.textContent=directoryHint();return}
      for(const itemId of choices){
        const p=place(itemId);
        if(!term||norm([p.name,p.city,p.cn].join(' ')).includes(term))row(p,itemId);
      }
      if(out.childElementCount)hint.textContent='보관함과 일정';
      else if(readPosition(q.value))hint.textContent='입력한 좌표로 저장해요.';
      else if(mapsLink(q.value))hint.textContent=coordinateAdvice(q.value);
      else if(term)hint.textContent='지도 검색을 누르거나 주소만 저장할 수 있어요.';
    }
    clear.onclick=()=>{
      q.dataset.googleRef='';address.value=id.value=q.value=title.value='';
      selected.hidden=true;find.hidden=false;manual.hidden=false;verify.hidden=true;refreshLink();
      filter();summary();q.focus();
    };
    async function lookup(){
      if(cleanShareURL(q.value))return shared.resolve();
      cancel();
      const term=queryText();
      if(!term){q.focus();hint.textContent='찾을 장소나 주소를 입력해 주세요.';return}
      const xy=readPosition(term);
      if(xy){select({xy});return}
      if(jiguinAmap.looksLike(term)||mapsLink(term)||/^https?:/i.test(term)||/^[\d.,，+\s-]+$/.test(term)){
        drop.hidden=false;hint.textContent=coordinateAdvice(term);return;
      }
      const matches=directoryMatches(term);
      if(matches.length){matches.forEach(r=>row(r));hint.textContent=directoryHint();return}
      if(!navigator.onLine){
        filter();hint.textContent=out.childElementCount?'오프라인 · 보관함과 일정':'오프라인에서도 주소를 저장할 수 있어요.';return;
      }
      const controller=new AbortController();
      request=controller;requests.add(controller);btn.disabled=true;
      const timeout=setTimeout(()=>controller.abort(),8000);
      hint.textContent='장소를 찾고 있어요.';
      try{
        const found=await lookupAddress(term,controller.signal);
        if(request!==controller||controller.signal.aborted)return;
        credit.hidden=!found.length;drop.hidden=!!found.length;
        hint.textContent=placeMatchHint(found);
        if(!found.length)block.querySelector('.bk-tools').scrollIntoView({block:'nearest'});
        found.forEach(item=>row(item));
      }catch{
        if(request===controller){drop.hidden=false;hint.textContent='지금은 지도 검색에 연결할 수 없어요. 주소만 저장하거나 위치 없이 계속할 수 있어요.'}
      }finally{
        clearTimeout(timeout);
        requests.delete(controller);
        if(request===controller){btn.disabled=false;request=null}
      }
    }
    btn.onclick=lookup;
    q.oninput=()=>{q.dataset.googleRef='';filter()};
    q.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();lookup()}};
    const xy=[b[side+'Lat'],b[side+'Lon']];
    if(kind===b.kind&&b[key]&&hasPoint(place(b[key])))select(place(b[key]),b[key],false);
    else if(kind===b.kind&&hasPoint({xy}))select({xy,name:b[side+'PinName'],googleRef:b[side+'GoogleRef']},'',false);
    else if(kind===b.kind&&plainAddress(b[side+'Address']))selectAddress(b[side+'Address']);
    else filter();
  }
  return kind=>{
    dispose();life=new AbortController();content.replaceChildren();box.open=false;
    box.hidden=kind==='flight';
    if(box.hidden)return;
    const item=kind==='rail'?'출발역과 도착역이':kind==='stay'?'체크인과 체크아웃이':'예약이';
    box.querySelector('.location-hint').textContent='위치를 선택하지 않아도 '+item+' 일정에 추가돼요.';
    picker(kind,'from',kind==='rail'?'출발역':kind==='stay'?'숙소':VISIT_TYPES[kind]?.place||'장소');
    if(kind==='rail')picker(kind,'to','도착역');
    summary();
  };
}
