// The booking list uses D1. Older comparison layouts are opt-in.
(() => {
 const url=new URL(location.href);
 const series=url.searchParams.get('compare');
 const palettes=series==='tickets-color';
 const tones=series==='tickets-tone';
 const tuning=tones || palettes || series==='tickets-c3';
 const study=inBoard && (tuning || series==='tickets' || series==='tickets-c');
 const timeline=tuning || series==='tickets-c';
 const light=!study || palettes || tones;
 // The archived C3 size study keeps the original travel palette.
 const accentIndex={flight:0,rail:1,dining:2,entry:3,show:4,other:6,tour:7,stay:8};
 const styles=timeline?{C:'기존 시간표',C1:'절취선 티켓',C2:'큰 아이콘',C3:'아이콘 티켓'}:{A:'날짜 절취선',B:'파스텔 탑승권',C:'시간표',D:'나이트 패스'};
 const views={all:'한눈에',...styles,...(timeline?{}:{current:'기존'})};
 const initial=url.searchParams.get('design');
 let view=tuning?'C3':Object.hasOwn(views,initial)?initial:'all';
 const variations=tones?{pair:'한눈에',base:'A · 전체 바탕',dot:'B · 작은 포인트'}:palettes?{base:'적용안',paper:'1번 배색',color:'4번 배색'}:{base:'기본',plain:'색 면 없이',slim:'좁은 칸',both:'둘 다'};
 const variant=url.searchParams.get('variant');
 let treatment=Object.hasOwn(variations,variant)?variant:tones?'pair':'base';
 let sample='flight';
 const sampleKinds=['flight','rail','stay',...Object.keys(VISIT_TYPES)];
 const caption=(graphic,title)=>`<span class="ts-kind">${icon(graphic,17)}${title}</span>`;
 const tags=(name,sub)=>`<strong>${name}</strong>${sub?' <small>'+sub+'</small>':''}`;
 const line=(glyph,arc=false)=>`<span aria-hidden="true" class="ts-track">${arc?
   '<svg class="ts-arc" viewBox="0 0 200 55" preserveAspectRatio="none" fill="none"><path d="M3 50Q100 -34 197 50" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 5" vector-effect="non-scaling-stroke"/></svg>':''}
   <span>${icon(glyph,arc?24:18)}</span></span>`;
 // The motif is decorative. It does not encode reservation details.
 const stripeArt=`<svg class="tc-stripes" aria-hidden="true" width="58" height="21" viewBox="0 0 58 21" fill="none" stroke="currentColor">
  <path d="M1 0v21M7 0v21M10 0v21M17 0v21M19 0v21M26 0v21M29 0v21M35 0v21M41 0v21M47 0v21M54 0v21M57 0v21"/>
  <path stroke-width="2.5" d="M4 0v21M13.5 0v21M22.5 0v21M32 0v21M38 0v21M44 0v21M50.5 0v21"/></svg>`;
 const marks={
  flight:`<path transform="rotate(37 24 24)" d="M24 2.5c2.2 0 3.5 4.2 3.5 7.6v7.7L43 27.5c.9.6 1.5 1.4 1.5 2.8v1.4c0 .9-.6 1.2-1.5.9l-15.5-4.9-.5 9.1 5.2 4c.7.5 1 1 1 1.8v1.2c0 .5-.5.9-1.1.7L24 42.1l-8.1 2.4c-.6.2-1.1-.2-1.1-.7v-1.2c0-.8.3-1.3 1-1.8l5.2-4-.5-9.1L5 32.6c-.9.3-1.5 0-1.5-.9v-1.4c0-1.4.6-2.2 1.5-2.8l15.5-9.7v-7.7c0-3.4 1.3-7.6 3.5-7.6Z"/>`,
  rail:`<path d="M8 14C8 6 12 4 24 4s16 2 16 10v15a8 8 0 0 1-7 8l5 5c1.7 2-1 4-2.6 2.4L32 41H16l-3.4 3.4C11 46 8.3 44 10 42l5-5a8 8 0 0 1-7-8Z"/>
   <g fill="var(--pale)"><rect x="12.5" y="13" width="23" height="10" rx="2.5"/><rect x="19" y="8" width="10" height="2" rx="1"/><circle cx="15.7" cy="30" r="2.4"/><circle cx="32.3" cy="30" r="2.4"/><path d="M19 37h10l2 2H17Z"/></g><path d="M23 12h2v13h-2z"/>`,
  stay:`<path d="M7 22v-9a5 5 0 0 1 5-5h24a5 5 0 0 1 5 5v9h-4v-5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v5h-2v-5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v5ZM3 30a6 6 0 0 1 6-6h30a6 6 0 0 1 6 6v8a2 2 0 0 1-4 0v-2H7v2a2 2 0 0 1-4 0Z"/>`
 };
 function symbol(kind){if(!marks[kind])return icon(KIND[kind][1],42);return `<svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true" fill="currentColor">${marks[kind]}</svg>`}
 // D1 uses a separate calendar stub. For a single venue, one name serves both times.
 function datedTicket(b){
  const t=trip(), day=isoDay(t.start,b.day), stay=b.kind==='stay', visit=VISIT_TYPES[b.kind];
  const paired=!!(b.at && b.end), hasTime=!!(b.at || b.end);
  const nights=stay && b.until>b.day?(b.until-b.day)+'박':'';
  const checkout=stay?date(t,b.until??b.day,true):'';
  const meta=visit?visitMeta(b):b.kind==='flight'?b.flightNumber:'';
  const join=(...parts)=>parts.filter(Boolean).join(' · ');
  const route=(a,z)=>[a,z].filter(Boolean).join(' → ');
  const clock=(value,label)=>`<time class="d1-clock" aria-label="${label} ${esc(value)}">${esc(value)}</time><i class="d1-marker" aria-hidden="true"></i>`;
  const title=(text,info)=>`<span class="d1-copy"><strong class="d1-title">${esc(text)}</strong>${info?'<small>'+esc(info)+'</small>':''}</span>`;
  const startLabel=visit?visit.time:stay?'체크인':'출발';
  const endLabel=visit?'종료':stay?'체크아웃':'도착';
  let schedule='';
  if(visit){
   if(b.at)schedule+=clock(b.at,startLabel);
   else if(b.end)schedule+=clock(b.end,endLabel);
   schedule+=title(b.from,join(b.city,b.subfrom));
   if(paired)schedule+=clock(b.end,endLabel);
  }else if(paired){
   schedule=clock(b.at,startLabel)+title(b.from,stay?join('체크인',nights):b.subfrom)
           +clock(b.end,endLabel)+title(stay?'체크아웃':b.to,stay?checkout:b.subto);
  }else{
   // A missing time must not hide the destination or check-out date.
   const role=b.at?startLabel:b.end?endLabel:'';
   if(hasTime)schedule+=clock(b.at||b.end,role);
   schedule+=stay?title(b.from,join(b.at?'체크인':'',nights,'체크아웃 '+checkout))
                 :title(route(b.from,b.to),join(role,route(b.subfrom,b.subto)));
  }
  return `<span class="d1-icon" aria-hidden="true">${symbol(b.kind)}</span>
    <span class="d1-body">
     <span class="d1-meta">${esc(KIND[b.kind][0])}${meta?'<small>·&nbsp; '+esc(meta)+'</small>':''}</span>
     <span class="d1-schedule${paired?' d1-paired':hasTime?'':' d1-untimed'}${visit?' d1-visit':''}">${schedule}</span>
    </span>
    <span class="d1-date"><span>${day.getUTCMonth()+1}월</span><b>${day.getUTCDate()}</b><span>${'일월화수목금토'[day.getUTCDay()]}요일</span></span>`;
 }
 function contents(style,b){
  if(style==='D1')return datedTicket(b);
  const t=trip(),d=isoDay(t.start,b.day),[kind,glyph]=KIND[b.kind],stay=b.kind==='stay';
  const [from,to,sub,second,at,end]=[b.from,b.to,b.subfrom,b.subto,b.at,b.end].map(esc);
  const when=date(t,b.day,true),last=stay?date(t,b.until??b.day):'';
  const nights=stay && b.until>b.day?(b.until-b.day)+'박':'';
  const dates=stay?when+' – '+date(t,b.until??b.day,true):when;
  const type=caption(glyph,kind);
  const stayTimes=`<span class="ts-pair ts-inout"><span>체크인 <b>${at}</b></span><span>체크아웃 <b>${last} ${end}</b></span></span>`;
  const visit=VISIT_TYPES[b.kind];
  const subtitle=esc([b.subfrom,visitMeta(b)].filter(Boolean).join(' · '));
  const venue=`<span class="ts-hotel">${tags(from,subtitle)}</span><span class="ts-inout">${esc(visitTime(b))}</span>`;
  if(style==='A'){
   const stub=`<span class="ts-stub"><span>${d.getUTCMonth()+1}월</span><b>${d.getUTCDate()}</b>${'일월화수목금토'[d.getUTCDay()]}요일</span>`;
   return stub+`<span class="ts-paper"><span class="ts-pair">${type}<small>${nights}</small></span>${visit?venue:stay?
    '<span class="ts-hotel">'+tags(from,sub)+'</span>'+stayTimes:
    `<span class="ts-hop"><span>${tags(from,sub)}<b>${at}</b></span>${line(glyph)}<span>${tags(to,second)}<b>${end}</b></span></span>`}
   </span>`;
  }
  if(style==='B'){
   const station=(label,code,time)=>`<span>${tags(b.kind==='flight'&&code?code:label,b.kind==='flight'&&code?label:code)}<b>${time}</b></span>`;
   return `<span class="ts-pair">${type}<span>${dates}</span></span>${visit?venue:stay?
    `<span class="ts-hotel">${tags(from,[sub,nights].filter(Boolean).join(' · '))}</span>${stayTimes}`:
    `<span class="ts-hop">${station(from,sub,at)}${line(glyph,true)}${station(to,second,end)}</span>`}`;
  }
  if(style.startsWith('C')){
   const row=(time,name,detail)=>`<span class="ts-row"><b>${time}</b><i></i><span>${tags(name,detail)}</span></span>`;
   // The time fields determine the number of stops. Keep the full route even for an incomplete booking.
   const paired=Boolean(at && end);
   let stops;
   if(paired){
    const first=visit?(style==='C3'?sub:subtitle):stay?'체크인'+(nights?' · '+nights:''):sub;
    const finish=visit?(b.kind==='show'?'공연 종료':'종료'):stay?'체크아웃':to;
    const detail=visit?'':stay?date(t,b.until??b.day,true):second;
    stops=`<span class="ts-stops">${row(at,from,first)}${row(end,finish,detail)}</span>`;
   }else{
    const name=visit||stay?from:[from,to].filter(Boolean).join(' → ');
    const detail=visit?subtitle:stay?[nights,'체크아웃 '+date(t,b.until??b.day,true)].filter(Boolean).join(' · '):[sub,second].filter(Boolean).join(' → ');
    const role=visit?(at?'':'종료'):stay?(at?'체크인':'체크아웃'):(at?'출발':'도착');
    const time=at||end?`<span class="tc-time"><b>${at||end}</b>${role?'<small>'+role+'</small>':''}</span>`:'';
    stops=`<span class="tc-visit">${time}<span class="tc-venue">${tags(name,detail)}</span></span>`;
   }
   const label=`<span class="ts-pair"><span>${when}</span>${type}</span>`;
   if(style==='C')return label+stops;
   const face=heading=>`<span class="tc-face">${heading}${stops}</span>`;
   const dayName='일월화수목금토'[d.getUTCDay()]+'요일';
   if(style==='C1')return face(type)+`<span class="tc-stub tc-stamp">
    <b>${date(t,b.day)}</b>${dayName}${stripeArt}</span>`;
   if(style==='C2')return `<span class="tc-disc">${icon(glyph,41)}</span>`+
    face(`<span class="tc-meta"><span>${when}</span><span class="ts-kind">${kind}</span></span>`);
   const audience=visit&&paired?esc(visitMeta(b)):b.kind==='flight'?esc(b.flightNumber):'';
   if(light){
    const summary=audience?'<small>'+audience+'</small>':'';
    return `<span class="tc-stub tc-type" aria-hidden="true">${symbol(b.kind)}</span>`+
     face(`<span class="tc-meta"><span class="tc-date"><b>${kind}</b>${when}</span>${summary}</span>`);
   }
   return `<span class="tc-stub tc-type">${symbol(b.kind)}<span>${kind}</span></span>`+
    face(`<span class="tc-meta"><span>${when}</span>${audience?'<small>'+audience+'</small>':''}</span>`);
  }
  return `<span class="ts-night">
   <span class="ts-pair">${type}<span>${dates}</span></span>
   <span class="ts-route">${visit?'<span>'+tags(from,subtitle)+'</span>':stay?'<span>'+tags(from,[sub,nights].filter(Boolean).join(' · '))+'</span>':
   `<span>${tags(from,sub)}</span>${icon('MoveRight',26)}<span>${tags(to,second)}</span>`}</span>
   </span><span class="ts-nightfoot ts-pair">
   <span>${visit?visit.time:stay?'체크인':'출발'} <b>${at}</b></span>${wave(glyph)}<span>${visit?(end?'종료':''):stay?'체크아웃':'도착'} <b>${end}</b></span></span>`;
 }
 function wave(glyph){
  return `<span class="ts-wave" aria-hidden="true"><svg viewBox="0 0 124 25" preserveAspectRatio="none">
   <path d="M1 19 C21 21 34 4 61 12 S101 22 123 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="1 4" fill="none"/></svg>${icon(glyph,17)}</span>`;
 }
 const ticketPaper=(style,b)=>{
  const tone=light?` data-ticket-kind="${esc(b.kind)}"`:style==='C3'?` style="--trip-ink:${tripColors[accentIndex[b.kind]]}"`:'';
  return `<span class="ts-pass ts-${style} ts-${esc(b.kind)}${/^C[123]$/.test(style)?' tc-variant':''}"${tone}>${contents(style,b)}</span>`;
 };
 const renderPass=(style,b,compare=false)=>{
  const content=ticketPaper(style,b);
  return compare?`<button type="button" class="ts-open ts-choice" data-design="${style}">
    <span class="ts-heading"><b>${style}</b>${styles[style]}</span>${content}</button>`:
    `<button type="button" class="ts-open" data-act="booking" data-id="${esc(b.id)}">${content}</button>`;
 };
 window.tripPass=b=>renderPass('D1',b);
 if(!study)return;

 window.ticketStudy=list=>{
  document.title=(palettes||tones)?'티켓 배색 비교 · 트립노트':tuning?'C3 티켓 비교 · 트립노트':timeline?'예약 티켓 C안 비교 · 트립노트':'예약 티켓 시안 · 트립노트';
  const compare=view==='all';
  const examples=compare?trip().bookings:list;
  const choices=sampleKinds.filter(k=>examples.some(b=>b.kind===k));
  if(compare && !choices.includes(sample))sample=choices[0];
  const picker=tuning?`<div class="ts-selector tc-settings" role="group" aria-label="${(palettes||tones)?'티켓 배색 비교':'C3 아이콘 배경과 너비 비교'}">${Object.entries(variations).map(([key,name])=>
   `<button type="button" data-variant="${key}" aria-pressed="${treatment===key}">${name}</button>`).join('')}</div>`:`<div class="ts-selector" role="group" aria-label="티켓 시안">${Object.entries(views).map(([k,name])=>
   `<button type="button" data-design="${k}" aria-pressed="${k===view}" title="${name}">${styles[k]?k:name}</button>`).join('')}</div>`;
  if(tones && treatment==='pair'){
   const unique=list.filter((b,i)=>list.findIndex(other=>other.kind===b.kind)===i);
   const cards=unique.map(b=>`<span class="ts-open">${ticketPaper('C3',b)}</span>`).join('');
   const side=key=>`<button class="tc-preview tc-test-${key}" type="button" data-variant="${key}" aria-label="${variations[key]} 크게 보기">
     <span class="tc-preview-title">${variations[key]}${icon('ChevronRight',17)}</span>
     <span class="tc-mini" aria-hidden="true">${cards}</span></button>`;
   return `<section class="booking-pane ticket-lab" aria-label="예약 배색 비교">
    <div class="ts-controls">${picker}</div>
    <div class="booking-scroll"><div class="tc-duet">${side('base')}${side('dot')}</div></div>
   </section>`;
  }
  const samplePicker=`<div class="filters" role="group" aria-label="비교할 예약">${choices.map(k=>
    `<button type="button" class="pill${sample===k?' on':''}" aria-pressed="${sample===k}" data-sample="${k}">${KIND[k][0]}</button>`).join('')}</div>`;
  const renderList=()=>{
   if(!examples.length)return '<div class="empty">등록한 예약이 없어요.</div>';
   if(compare)return Object.keys(styles).map(k=>renderPass(k,examples.find(b=>b.kind===sample),true)).join('');
   if(view==='current')return list.map(ticket).join('');
   return list.map(b=>renderPass(view,b)).join('');
  };
  return `<section class="booking-pane ticket-lab${tuning?' tc-test-'+treatment:''}" aria-label="예약 티켓 시안">
   <div class="ts-controls">${picker}${compare?samplePicker:bookingFilters()}</div>
   <div class="booking-scroll">
    ${palettes?`<div class="tc-swatches" role="list" aria-label="예약 종류별 색상">${sampleKinds.map(k=>
      `<span role="listitem" data-ticket-kind="${k}"><i>${symbol(k)}</i>${KIND[k][0]}</span>`).join('')}</div>`:''}
    <div class="tickets${compare?' ts-compare':''}">${renderList()}</div>
    <p class="footnote">${compare?'시안을 누르면 예약 전체를 그 디자인으로 볼 수 있어요. ':''}시안에서 수정한 내용은 저장되지 않아요.</p>
   </div></section>`;
 };
 document.addEventListener('click',event=>{
  const option=event.target.closest('.ticket-lab [data-variant]');
  if(tuning && option){
   treatment=option.dataset.variant;
   const next=new URL(location.href);
   next.searchParams.set('variant',treatment);
   history.replaceState(null,'',next);
   if(tones){
    if(treatment==='pair')bookFilter='전체';
    render();
    document.querySelector('.tc-settings [data-variant="'+treatment+'"]')?.focus({preventScroll:true});
    return;
   }
   const pane=option.closest('.ticket-lab');
   for(const key of Object.keys(variations))pane.classList.toggle('tc-test-'+key,key===treatment);
   for(const button of option.parentElement.children)button.setAttribute('aria-pressed',String(button===option));
   return;
  }
  const control=event.target.closest('.ticket-lab [data-design],.ticket-lab [data-sample]');
  if(!control)return;
  const {design,sample:kind}=control.dataset;
  if(design){
   view=design;bookFilter='전체';
   const next=new URL(location.href);
   if(view==='all')next.searchParams.delete('design');else next.searchParams.set('design',view);
   history.replaceState(null,'',next);
  }else sample=kind;
  render();
  const target=design?'[data-design="'+design+'"]':'[data-sample="'+sample+'"]';
  document.querySelector('.ts-controls '+target)?.focus({preventScroll:true});
 });
})();
