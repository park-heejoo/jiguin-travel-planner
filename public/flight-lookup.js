const requestSchedule=(()=>{
// Common schedule client for the private gateway and the standalone Hosting build.
// Only query a fixed government endpoint and never include the key in results/errors.
const paths = {
  out:'B551177/statusOfSPaxFlt4TripPlatform/getSPaxFlt4TripPlatformDepartures',
  in:'B551177/statusOfSPaxFlt4TripPlatform/getSPaxFlt4TripPlatformArrivals',
  dom:'B551178/flight-schedule/dom', int:'B551178/flight-schedule/int'
};
const dayNames=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const clean = v=>typeof v==='string'||typeof v==='number'?String(v).trim().slice(0,100):'';
const digits=v=>clean(v).replace(/\D/g,'').slice(0,8);
const flightId=v=>clean(v).toUpperCase().replace(/[\s-]/g,'');
const code=v=>/^[A-Z]{3}$/.test(clean(v).toUpperCase())?clean(v).toUpperCase():'';
const sameFlight=(a,b)=> {
  const norm=s=>flightId(s).replace(/^([A-Z][A-Z0-9]|\d[A-Z]|[A-Z]{3})0+(?=\d)/,'$1');
  return norm(a)===norm(b);
};
function clock(v){
  const x=clean(v).match(/^(\d{1,2}):?(\d\d)(?::?\d\d)?$/);
  return x && +x[1]<24 && +x[2]<60?x[1].padStart(2,'0')+':'+x[2]:'';
}
function scheduled(r,prefix,ymd,weekday){
  const first=digits(r[prefix?prefix+'Stdate':'firstdate']);
  const last=digits(r[prefix?prefix+'Eddate':'lastdate']);
  if((first.length===8&&first>ymd)||(last.length===8&&last<ymd))return false;
  const flag=clean(r[(prefix||'yn')+weekday]).toUpperCase();
  // Incheon returns season records. Do not infer dates from flight number alone.
  if(!prefix&&(first.length!==8||last.length!==8||!flag))return false;
  return !flag||['Y','1','O','TRUE','운항','○','●'].includes(flag);
}
function parseRow(r,source,number,ymd,weekday){
  if(!r||typeof r!=='object')return;
  const icn=source==='out'||source==='in';
  const prefix=icn?'':source==='dom'?'domestic':'international';
  const id=icn?r.flightId:r[prefix+'Num'];
  if(!sameFlight(id,number)||!scheduled(r,prefix,ymd,weekday))return;
  let from,to,subfrom,subto,at='',end='',incoming=false;
  if(source==='dom'){
    from=clean(r.startcity);to=clean(r.arrivalcity);
    subfrom=code(r.startcityCode);subto=code(r.arrivalcityCode);
    at=clock(r.domesticStartTime);end=clock(r.domesticArrivalTime);
  } else {
    const direction=icn?(source==='out'?'OUT':'IN'):clean(r.internationalIoType).toUpperCase();
    incoming=['IN','I','입국','도착','ARR','ARRIVAL','A'].includes(direction);
    if(!incoming&&!['OUT','O','출국','출발','DEP','DEPARTURE','D'].includes(direction))return;
    const base=icn?['인천','ICN']:[clean(r.airport),code(r.airportCode)];
    const away=icn?[clean(r.airport),code(r.airportCode)]:[clean(r.city),code(r.cityCode)];
    // KAC may list a foreign counterpart as a separate airport row. Only use
    // the Korean airport's record since that is the date requested by the user.
    if(!icn&&!['ICN','GMP','PUS','CJU','TAE','CJJ','MWX','YNY','KWJ','USN','RSU','KPO','KUV','WJU','HIN'].includes(base[1]))return;
    const time=clock(icn?r.st:r.internationalTime);
    [from,subfrom]=incoming?away:base;
    [to,subto]=incoming?base:away;
    if(incoming)end=time;else at=time;
  }
  from=from||subfrom;to=to||subto;
  if(!from||!to||(subfrom&&subfrom===subto))return;
  return {from,to,subfrom,subto,at,end,incoming};
}
async function getRows(source,number,ymd,key,signal){
  const url=new URL('https://apis.data.go.kr/'+paths[source]);
  const icn=source==='out'||source==='in';
  const prefix=number.match(/^[A-Z]{3}(?=\d)/)?.[0]||number.slice(0,2);
  const params=icn?{flightId:number}:{schDate:ymd,schAirLine:prefix,schFlightNum:source==='dom'?number.slice(prefix.length):number};
  url.search=new URLSearchParams({serviceKey:key,pageNo:'1',numOfRows:'100',type:'json',...params}).toString();
  try{
    const res=await fetch(url,{signal,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',headers:{Accept:'application/json'}});
    if(res.status===429)return {error:'quota'};
    const raw=await res.text();
    if(raw.length>2000000)return {error:'network'};
    let decoded;
    try{decoded=JSON.parse(raw)}catch{}
    const data=decoded?.response||decoded;
    const rc=clean(data?.header?.resultCode??decoded?.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode??decoded?.cmmMsgHeader?.returnReasonCode??data?.resultCode)||raw.match(/<(?:returnReasonCode|resultCode)>\s*(\d+)\s*</i)?.[1]||'';
    if(rc==='31'||/DEADLINE_HAS_EXPIRED|사용 기한이 만료|기한만료/i.test(raw))return {error:'expired'};
    if([401,403].includes(res.status))return {error:'auth'};
    if(!data||(!['','0','00','000','0000','200'].includes(rc))||!res.ok){
      const msg=clean(data?.header?.resultMsg)||raw.slice(0,1600);
      if(rc==='03'||/NODATA|NO_DATA|데이터가 없/i.test(msg))return {rows:[]};
      if(['22','23','32'].includes(rc)||/LIMITED_NUMBER|LIMIT_EXCEEDED|요청.*초과/i.test(msg))return {error:'quota'};
      if(['20','21','30','33'].includes(rc)||/SERVICE.?KEY|ACCESS.?DENIED|[Uu]nauthorized|인증키|등록되지 않|미승인/i.test(msg))return {error:'auth'};
      return {error:'network'};
    }
    const body=data.body;
    if(!body)return {error:'network'};
    const items=body.items?.item??body.items;
    const rows=Array.isArray(items)?items:items&&Object.keys(items).length?[items]:[];
    return {rows};
  }catch{return {error:'network'}}
}
function normalizeServiceKey(value){
  if(typeof value!=='string'||value.length>512)return '';
  let key;
  try{key=decodeURIComponent(value.trim())}catch{return ''}
  return /^[A-Za-z0-9+/_=-]{12,256}$/.test(key)?key:'';
}
async function lookupFlights({number,date,source,key}){
  const match=/^(?:[A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})\d{1,4}[A-Z]?$/;
  if(typeof number!=='string'||!match.test(number)||!['icn','kac'].includes(source)||
     typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return {error:'input'};
  const target=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(+target)||target.toISOString().slice(0,10)!==date)return {error:'input'};
  key=normalizeServiceKey(key);
  if(!key)return {error:'auth'};
  const ymd=digits(date),weekday=dayNames[target.getUTCDay()];
  const sources=source==='icn'?['out','in']:['dom','int'];
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8500);
  const unique=new Map();
  try{
    const responses=await Promise.all(sources.map(s=>getRows(s,number,ymd,key,controller.signal)));
    for(const [i,reply] of responses.entries()){
      for(const item of reply.rows||[]){
        const match=parseRow(item,sources[i],number,ymd,weekday);
        if(match)unique.set(JSON.stringify(match),match);
      }
    }
    const matches=Array.from(unique.values());
    const error=responses.some(x=>x.error==='expired')?'expired':responses.find(x=>x.error)?.error;
    if(!matches.length&&error)return {error};
    return {matches,partial:!!error};
  }finally{clearTimeout(timer)}
}

return params=>window.jiguinFirebase.flights(params,normalizeServiceKey,lookupFlights);
})();
const flightLookup = (()=>{
  const errors={
    missing:'저장된 인증키가 없어요. 인증키를 등록하거나 직접 입력해 주세요.',
    storage:'인증키 저장소를 열지 못했어요. 연결과 로그인 상태를 확인해 주세요.',
    login:'로그인을 확인한 뒤 다시 열어 주세요.',
    input:'항공사 코드와 숫자를 입력해 주세요. 예) KE123, 7C851',
    auth:'인증키와 선택한 공항의 활용 승인 상태를 확인해 주세요.',
    expired:'활용기간이 만료됐어요. 공공데이터포털에서 해당 API의 이용 기간을 갱신해 주세요.',
    quota:'조회 한도에 도달했어요. 나중에 다시 시도하거나 직접 입력해 주세요.',
    network:'운항표를 불러오지 못했어요. 다시 시도하거나 항공권을 보고 직접 입력해 주세요.'
  };
  const validNumber=n=>/^(?:[A-Z][A-Z0-9]|[0-9][A-Z]|[A-Z]{3})\d{1,4}[A-Z]?$/.test(n);
  function keyView(){
    return `<div class="flight-key">
      <div class="fk-title"><b>공공데이터포털 인증키</b><span data-key-state>확인 중</span></div>
      <div data-key-edit hidden>
        <div class="key-line">
          <input data-secret type="password" maxlength="512" autocomplete="off" spellcheck="false" autocapitalize="off" aria-label="공공데이터포털 인증키" placeholder="일반 인증키 붙여넣기">
          <button type="button" data-key-store>등록</button>
        </div>
        <p class="fk-tip">${window.jiguinFirebase.deviceOnly?'이 브라우저에 인증키를 저장해요. 공용 PC에서는 등록하지 마세요.':'로그인한 Google 계정의 Firestore 문서에 저장해요. 같은 계정으로 로그인한 다른 기기에서도 쓸 수 있어요.'}</p>
      </div>
      <div data-key-manage hidden>
        <button type="button" data-key-change>변경</button>
        <button type="button" data-key-delete>삭제</button>
      </div>
      <div data-key-confirm hidden>
        <p>${window.jiguinFirebase.deviceOnly?'이 브라우저에서':'이 계정의 모든 기기에서'} 저장된 인증키를 삭제할까요? 기존 예약은 유지돼요.</p>
        <button type="button" data-key-remove>인증키 삭제</button>
      </div>
      <button type="button" data-key-cancel hidden>취소</button>
      <button type="button" data-key-retry hidden>연결 다시 확인</button>
      <p data-key-note role="status"></p>
    </div>`;
  }
  // Use the same registration UI in settings and in the booking editor.
  function keyControls(root,notify=()=>{}){
    const find=k=>root.querySelector('[data-'+k+']');
    const input=find('secret'),note=find('key-note'),badge=find('key-state');
    let saved=false,mode='loading',busy=false,revision=0;
    function draw(next,message=''){
      mode=next;
      const edit=mode==='edit';
      badge.textContent=mode==='loading'?'확인 중':mode==='offline'?'연결 확인 필요':saved?'등록됨':'미등록';
      badge.dataset.ready=String(saved);
      find('key-edit').hidden=!edit&&!(mode==='offline'&&root.closest('.flight-tools'));
      find('key-retry').hidden=mode!=='offline';
      find('key-manage').hidden=mode!=='saved';
      find('key-confirm').hidden=mode!=='remove';
      find('key-cancel').hidden=!saved||mode==='saved';
      find('key-store').hidden=!edit;
      find('key-store').textContent=saved?'변경 저장':'등록';
      if(!edit)input.value='';
      note.textContent=message;
      notify(mode);
    }
    async function send(action){
      if(busy)return;
      const params={action};
      if(action==='save'){
        params.key=input.value.trim();
        if(!params.key){note.textContent='일반 인증키를 붙여넣어 주세요.';input.focus();return}
        input.value='';
      }
      busy=true;
      const active=++revision;
      note.textContent=action==='status'?'':action==='save'?'저장 중…':'삭제 중…';
      for(const c of root.querySelectorAll('button,input'))c.disabled=true;
      let result;
      try{result=await requestSchedule(params)}catch{}
      if(active!==revision||!root.isConnected)return;
      busy=false;
      for(const c of root.querySelectorAll('button,input'))c.disabled=false;
      if(typeof result?.saved!=='boolean'){
        const warning=errors[result?.error]||errors.storage;
        if(action==='status')draw('offline',warning);
        else note.textContent=warning;
        return;
      }
      saved=result.saved;
      input.value='';
      draw(saved?'saved':'edit',action==='save'?'등록했어요. 편명을 입력하면 자동으로 조회해요.':action==='remove'?'저장된 인증키를 삭제했어요.':'');
    }
    find('key-retry').onclick=()=>{draw('loading');send('status')};
    find('key-change').onclick=()=>{draw('edit');input.focus()};
    find('key-delete').onclick=()=>draw('remove');
    find('key-remove').onclick=()=>send('remove');
    find('key-cancel').onclick=()=>draw('saved');
    find('key-store').onclick=()=>send('save');
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(mode==='edit')send('save')}};
    function clear(){
      ++revision;input.value='';busy=false;
      for(const c of root.querySelectorAll('button,input'))c.disabled=false;
    }
    dlog.addEventListener('close',clear,{once:true});
    return {
      start(){clear();saved=false;draw('loading');send('status')},clear,
      missing(){saved=false;draw('edit',errors.missing)},
      ready:()=>mode==='saved',loading:()=>busy,manual:()=>input.value.trim()
    };
  }
  function settings(){
    modal('항공편 인증키',`<section class="flight-settings">
      <p>공공데이터포털에서 발급받은 일반 인증키를 한 번 등록해 주세요. 여행 백업 파일에는 포함되지 않아요.</p>
      ${keyView()}
      <h3>항공편 조회 이용 방법</h3>
      <p>이용할 공항의 서비스에 각각 활용신청을 해 주세요. 승인된 공항은 예약 추가에서 항공을 선택하고 편명을 입력하면 정기 운항표를 조회해요.</p>
      <div class="fk-links"><a href="https://www.data.go.kr/data/15143060/openapi.do" target="_blank" rel="noopener noreferrer">인천공항 ↗</a>
      <a href="https://www.data.go.kr/data/15158949/openapi.do" target="_blank" rel="noopener noreferrer">김포·제주 등 ↗</a></div>
      <button type="button" class="plain" data-act="info">앱 설정으로 돌아가기</button>
    </section>`);
    keyControls(dlog.querySelector('.flight-key')).start();
  }
  function panel(day){
    return `<details class="flight-tools" hidden>
      <summary>편명으로 항공편 조회</summary>
      <section>
        <div class="formpair">
          <label>조회 공항<select data-airport><option value="icn">인천공항</option><option value="kac">김포·제주 등</option></select></label>
          <label>국내 공항 기준일<select data-date>${dayOptions(day)}</select></label>
        </div>
        <p>한국에서 출발하면 출발일, 한국에 도착하면 도착일을 선택해 주세요. 국제선은 국내 공항 시각만 조회돼요.</p>
        ${keyView()}
        <div class="fk-query"><a target="_blank" rel="noopener noreferrer" data-apply>무료 활용신청 ↗</a>
          <button type="button" data-fetch>조회</button>
        </div>
        <div data-feedback role="status"></div>
        <div data-choices></div>
      </section>
    </details>`;
  }
  function bind(form){
    const tools=form.querySelector('.flight-tools'),fields=form.elements;
    const el=k=>tools.querySelector('[data-'+k+']');
    const airport=el('airport'),date=el('date'),key=el('secret'),go=el('fetch');
    const feedback=el('feedback'),choices=el('choices');
    const t=trip();
    if([fields.subfrom.value,fields.subto.value].some(s=>['GMP','PUS','CJU','TAE','CJJ','MWX','YNY','KWJ','USN','RSU','KPO','KUV','WJU','HIN'].includes(s.toUpperCase())))airport.value='kac';
    let epoch=0,timer,typed=false,waiting=false;
    const manager=keyControls(tools.querySelector('.flight-key'),mode=>{
      const resume=waiting&&mode!=='loading';
      reset();
      go.textContent=mode==='saved'?'조회':'저장 없이 조회';
      go.disabled=mode==='loading'||mode==='remove';
      if(resume)schedule();
    });
    function reset(){
      ++epoch;clearTimeout(timer);waiting=false;
      feedback.textContent='';choices.replaceChildren();
      go.disabled=false;go.textContent=manager.ready()?'조회':'저장 없이 조회';
      el('apply').href='https://www.data.go.kr/data/'+(airport.value==='icn'?'15143060':'15158949')+'/openapi.do';
    }
    function schedule(){
      clearTimeout(timer);
      if(navigator.onLine===false||tools.hidden||!typed||!validNumber(normalizeFlightNumber(fields.flightNumber.value)))return;
      if(manager.loading()){waiting=true;return}
      if(!manager.ready()){tools.open=true;return}
      timer=setTimeout(()=>{
        if(!tools.hidden&&manager.ready()&&dlog.open&&form.isConnected)query();
      },950);
    }
    function apply(m,day){
      for(const name of ['from','to','subfrom','subto','at','end']){
        if(m[name])fields[name].value=m[name];
      }
      if(!m.incoming){
        fields.day.value=String(day);
        fields.day.dispatchEvent(new Event('change',{bubbles:true}));
      }else fields.until.value=String(day);
      form.dispatchEvent(new Event('flightlookup'));
      choices.replaceChildren();
      feedback.textContent='운항표를 적용했어요. '+(m.incoming?'해외 출발일과 출발 시각을 항공권과 대조해 주세요.':
        !m.end?'도착 시각은 항공권에서 확인해 주세요.':'저장 전에 날짜와 시각을 항공권과 대조해 주세요.');
    }
    function suggest(matches,day,partial){
      if(!matches.length){
        feedback.textContent='일치하는 정기편이 없어요. 편명과 기준일을 확인해 주세요. 공동운항편이나 미등록 일정은 직접 입력할 수 있어요.';
        return;
      }
      const blank=['from','to','subfrom','subto','at','end'].every(k=>!fields[k].value.trim());
      if(blank&&matches.length===1&&!partial){apply(matches[0],day);return}
      feedback.textContent=(partial?'일부 운항표만 불러왔어요. ':'')+'선택한 운항 정보로 해당 칸을 바꿔요. 조회되지 않은 값은 유지해요.';
      for(const m of matches){
        const btn=document.createElement('button');
        btn.type='button';
        btn.textContent=[m.from,m.at,'→',m.to,m.end,'· 적용'].filter(Boolean).join(' ');
        btn.onclick=()=>apply(m,day);
        choices.append(btn);
      }
    }
    async function query(){
      if(manager.loading()||tools.hidden)return;
      tools.open=true;
      reset();
      if(navigator.onLine===false){feedback.textContent='편명 조회는 인터넷에 연결한 뒤 사용할 수 있어요. 지금은 직접 입력해 주세요.';return}
      const number=normalizeFlightNumber(fields.flightNumber.value);
      fields.flightNumber.value=number;
      if(!validNumber(number)){
        feedback.textContent=errors.input;fields.flightNumber.focus();return;
      }
      const secret=manager.ready()?undefined:manager.manual();
      if(!manager.ready()&&!secret){feedback.textContent='조회용 인증키를 입력해 주세요. 직접 입력할 때는 인증키가 필요 없어요.';key.focus();return}
      const mark=epoch,day=Number(date.value);
      go.disabled=true;go.textContent='조회 중';
      let data;
      try{
        data=await requestSchedule({number,source:airport.value,date:isoDay(t.start,day).toISOString().slice(0,10),key:secret});
      }catch{}
      if(epoch!==mark||!form.isConnected||!dlog.open)return;
      go.disabled=false;go.textContent=manager.ready()?'조회':'저장 없이 조회';
      if(!Array.isArray(data?.matches)){
        if(data?.error==='missing'){manager.missing();return}
        feedback.textContent=errors[data?.error]||errors.network;
        if(data?.error==='expired'){
          const guide=document.createElement('a');
          guide.href='https://www.data.go.kr/';
          guide.target='_blank';guide.rel='noopener noreferrer';
          guide.textContent='마이페이지 → 데이터 활용 → Open API → 활용신청 현황 → 연장 신청 ↗';
          feedback.append(document.createElement('br'),guide);
        }
        return;
      }
      key.value='';
      suggest(data.matches,day,data.partial);
    }
    go.onclick=query;
    fields.flightNumber.addEventListener('input',e=>{
      reset();typed=true;
      if(!e.isComposing)schedule();
    });
    fields.flightNumber.addEventListener('keydown',e=>{
      if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(!go.disabled)query()}
    });
    key.addEventListener('input',reset);
    for(const node of [airport,date])node.addEventListener('change',()=>{reset();schedule()});
    fields.day.addEventListener('change',()=>{date.value=fields.day.value;reset();schedule()});
    dlog.addEventListener('close',()=>{epoch++;clearTimeout(timer);key.value=''}, {once:true});
    return visible=>{
      reset();typed=false;tools.hidden=!visible;
      if(visible&&navigator.onLine===false){
        tools.hidden=true;
        manager.clear();tools.open=false;
        return;
      }
      if(visible)manager.start();
      else{manager.clear();tools.open=false}
    };
  }
  return {panel,bind,settings};
})();
