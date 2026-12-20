'use strict';
const placeSearchCache=new Map();
let detachPicker=null;
function destroyPicker(){if(detachPicker){detachPicker();detachPicker=null}}
dlog.addEventListener('close',()=>{if(!dlog.open)destroyPicker()});
// Keep the search term local until the user explicitly starts a lookup.
// Google Maps may put the selected pin and the viewport in different places.
// Parse the same public Maps formats on the device and after short-link expansion.
// Marker, destination and map viewport are deliberately separate concepts.
const jiguinMapInput=(()=>{
 const shortPattern=/^https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/)[\w-]{5,100}$/;
 const idFormat=/^0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16}$/i;
 const geoHost=/^(?:www\.|maps\.)?google\.(?:com|cat|[a-z]{2}|(?:com|co)\.[a-z]{2})$/i;
 function pair(a,b){
  if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>85.051129||Math.abs(b)>180||(!a&&!b))return null;
  return [+a.toFixed(7),+b.toFixed(7)];
 }
 function coordinates(input){
  if(!input||input.length>250)return null;
  const text=input.normalize('NFKC').trim().replace(/−/g,'-').replace(/^loc:\s*/i,'').replace(/\u2033|\u2032\u2032|”/g,'"').replace(/[’′]/g,"'");
  const m=text.match(/^([+-]?\d{1,3}(?:\.\d+)?)\s*[,，]\s*([+-]?\d{1,3}(?:\.\d+)?)(?:\s*\([^()]{1,90}\))?$/);
  if(m)return pair(+m[1],+m[2]);
  if(!text.includes('°'))return null;
  const parts=[...text.matchAll(/(\d{1,3}(?:\.\d+)?)\s*°\s*(?:(\d{1,2}(?:\.\d+)?)\s*'\s*(?:(\d{1,2}(?:\.\d+)?)\s*"?\s*)?)?([NSEW])/gi)];
  if(parts.length!==2||parts[0].index!==0||parts[1].index+parts[1][0].length!==text.length)return null;
  if(!/^[\s,]*$/.test(text.slice(parts[0][0].length,parts[1].index)))return null;
  const out=[];
  for(const [,d,m,s,hem] of parts){
   if(+m>=60||+s>=60||m&&d.includes('.')||s&&m.includes('.'))return null;
   const idx=/[NS]/i.test(hem)?0:1;
   out[idx]=(+d+(+m||0)/60+(+s||0)/3600)*(/[SW]/i.test(hem)?-1:1);
  }
  return pair(...out);
 }
 function mapURL(value,depth=0){
  if(depth>2||!value||value.length>16384||/[\r\n\\]/.test(value))return null;
  let u;
  try{u=new URL(value)}catch{return null}
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  const args=u.searchParams;
  if(u.hostname==='consent.google.com'){
   // Only inspect the original destination already provided to the user.
   const result=mapURL(args.get('continue'),depth+1);
   return result?{...result,consent:true}:null;
  }
  const short=u.origin+u.pathname.replace(/\/$/,'');
  if(shortPattern.test(short))return {short,url:u.href};
  if(!geoHost.test(u.hostname))return null;
  if(!/^\/maps(?:\/|$)/.test(u.pathname)&&!(u.hostname.startsWith('maps.')&&u.pathname==='/'))return null;
  const pieces=u.pathname.split('/');
  let path;
  try{path=pieces.map(s=>decodeURIComponent(s.replace(/\+/g,' ')))}catch{return null}
  const mode=path[2]||'';
  if(mode&&!['place','search','dir'].includes(mode)&&!/^(@|data=)/.test(mode))return null;
  const result={url:u.href};
  const destination=args.get('destination')||args.get('daddr');
  if(mode==='dir'||destination||['origin','waypoints','saddr'].some(k=>args.has(k))){
   if(args.has('destination_place_id')||args.getAll('destination').length>1||args.getAll('daddr').length>1)return null;
   const stops=path.slice(3).filter(s=>s&&!s.startsWith('@')&&!s.startsWith('data='));
   const last=destination||stops.at(-1);
   const pin=coordinates(last);
   if(pin)return {...result,pin,source:'destination'};
   return last&&last.length<200?{...result,search:last}:null;
  }
  const data=path.filter(s=>s.startsWith('data=')).map(s=>s.slice(5)).concat(args.getAll('data'));
  if(data.length>1)return null;
  const code=data[0]||'';
  const pins=[...code.matchAll(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)(?=!|$)/g)];
  if((code.match(/!(?:3d|4d)/g)||[]).length!==2*pins.length)return null;
  const ids=new Set(args.getAll('ftid').map(s=>s.toLowerCase()));
  for(const m of code.matchAll(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)(?=!|$)/ig))ids.add(m[1].toLowerCase());
  const [id]=ids;
  if((code.match(/!1s0x/ig)||[]).length!==[...code.matchAll(/!1s0x[0-9a-f]+:0x[0-9a-f]+(?=!|$)/ig)].length)return null;
  if(ids.size>1||(ids.size&&!idFormat.test(id)))return null;
  if(pins.length){
   if(pins.some(m=>+m[1]!==+pins[0][1]||+m[2]!==+pins[0][2]))return null;
   const pin=pair(+pins[0][1],+pins[0][2]);
   return pin?{...result,pin,id,source:'marker'}:null;
  }
  const name=['place','search'].includes(mode)&&!/^(@|data=)/.test(path[3]||'')?path[3]:null;
  const candidates=[name,...args.getAll('q'),...args.getAll('query'),...args.getAll('mlatlon')].filter(Boolean);
  const pinsByValue=candidates.map(coordinates).filter(Boolean);
  if(pinsByValue.length&&!id&&!args.has('query_place_id')){
   const [pin]=pinsByValue;
   if(!pinsByValue.every(p=>p[0]===pin[0]&&p[1]===pin[1]))return null;
   return {...result,pin,source:'coordinate'};
  }
  if(id)result.id=id;
  if(!id&&args.has('query_place_id')&&pinsByValue.length)return null;
  const search=candidates.find(t=>t.trim()&&!/^(?:https?:|place_id:|loc:|[0-9.,+\s-]+$)/i.test(t)&&t.length<200);
  if(search)result.search=search.trim();
  for(const key of ['ll','center','sll']){
   const p=coordinates(args.get(key));
   if(p){result.center=p;break}
  }
  const camera=path.find(t=>t.startsWith('@'))?.match(/^@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)(?:,|$)/);
  if(!result.center&&camera)result.center=pair(+camera[1],+camera[2]);
  return result;
 }
 function parse(input){
  const raw=String(input||'').trim();
  if(!raw||raw.length>16384)return null;
  const links=raw.match(/(?:^|\s)(?:https?:\/\/)?(?:(?:(?:maps|www|consent)\.)?google\.(?:com|cat|[a-z]{2}|(?:com|co)\.[a-z]{2})|maps\.app\.goo\.gl|goo\.gl)\/[^\s]*/ig);
  if(links){
   if(links.length!==1||(raw.match(/https?:\/\//gi)||[]).length>1)return null;
   const url=links[0].trim().replace(/^http:/i,'https:');
   return mapURL(/^https:/i.test(url)?url:'https://'+url);
  }
  if(/https?:\/\//i.test(raw))return null;
  const found=raw.split(/[\r\n]+/).map(coordinates).filter(Boolean);
  return found.length===1?{pin:found[0],source:'coordinate'}:null;
 }
 return {mapURL,parse,coordinates,shortPattern};
})();
function mapsLink(input){
 const info=jiguinMapInput.parse(input);
 return info?.url?{...info,title:info.search||''}:null;
}
// Keep only validated original coordinates and an optional public Google Place ID.
function googlePlaceURL(ref,xy){
 const parts=typeof ref==='string'?ref.split('|'):[];
 const raw=parts.length<=2&&jiguinMapInput.coordinates(parts[0]);
 if(!raw&&!xy)return '';
 const placeId=raw&&/^ChIJ[\w-]{15,100}$/.test(parts[1]||'')?parts[1]:'';
 return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent((raw||xy).join(','))+
  (placeId?'&query_place_id='+encodeURIComponent(placeId):'');
}
function googleMapTarget(value){
 if(jiguinAmap.looksLike(value))return 'https://www.google.com/maps';
 const text=String(value||'').trim();
 const link=mapsLink(text);
 if(link)return link.url;
 if(!text||/^https?:/i.test(text))return 'https://www.google.com/maps';
 return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(text);
}
// Never send the place name, trip metadata, query strings or pasted notes.
// Only an explicit lookup or a submit can send a short link or an isolated feature ID.
const directPins=true;
// Filled only in the local deployment copy. Never send requests to the author's server.
const resolverOrigin='';
const sharePinEndpoint=resolverOrigin ? resolverOrigin+'/'+(directPins?'v2':'v1')+'/pin' : '';
const resolverNotice='링크 변환 서버가 설정되지 않았어요. 주소나 좌표를 입력하거나 지도에서 선택해 주세요.';
const pinProvider=directPins?'Google 지도':'Maps2Location';
const sharePinActions=new WeakMap();
const sharePinSaves=new WeakSet();
function cleanShareURL(input){
 if(jiguinAmap.looksLike(input))return jiguinAmap.parse(input)||{provider:'amap',invalid:true};
 const map=mapsLink(input);
 if(!map)return '';
 if(map.pin)return '';
 if(map.short)return map.short;
 if(map.id)return 'https://www.google.com/maps/place/data=!1s'+map.id;
 if(map.center)return {local:map.center};
 if(map.search)return {label:map.search};
 return '';
}
function shareNote(value){
 const source=cleanShareURL(value);
 if(!sharePinEndpoint&&(typeof source==='string'&&source||source.short))return resolverNotice;
 if(source.provider==='amap'){
  if(source.invalid)return '고덕지도에서 장소 한 곳의 공유 링크를 복사해 주세요.';
  return source.short?'찾기 또는 저장을 누르면 고덕지도 단축 링크만 설정된 변환 서버로 보내요.':'고덕지도 링크에 담긴 위치를 사용할 수 있어요.';
 }
 if(source.local)return '지도 중심만 있는 링크예요. 위치를 확인하고 사용해 주세요.';
 if(source.label)return '좌표가 없는 링크예요. 장소명으로 검색할 수 있어요.';
 const what=source?.startsWith?.('https://www.google.com/')?'장소 ID':'단축 링크';
 return '찾기 또는 저장을 누르면 '+what+'를 설정된 변환 서버를 통해 '+pinProvider+'에 보내요.';
}
function showSearchOption(el,term,q,button){
 el.textContent='장소 좌표를 확인하지 못했어요. ';
 const use=document.createElement('button');
 use.type='button';
 use.style.cssText='color:#08784d;text-decoration:underline;text-align:left;overflow-wrap:anywhere';
 use.textContent='‘'+term+'’ 검색';
 use.onclick=()=>{
   if(!dlog.open||!q.isConnected||!use.isConnected)return;
   q.value=term;
   q.dispatchEvent(new Event('input',{bubbles:true}));
   button.click();
 };
 el.append(use);
}
function shareFailure(el,link,problem){
 el.textContent=problem;
 if(!navigator.onLine||!link||typeof link!=='string')return;
 const a=document.createElement('a');
 a.href=link;
 a.target='_blank';a.rel='noreferrer noopener';
 a.textContent=jiguinAmap.canonical.test(link)?'고덕지도에서 열기':'Google 지도에서 열기';
 a.style.cssText='color:#08784d;text-decoration:underline;white-space:nowrap';
 el.append(' ',a);
}
function namedLookup(label){
 if(typeof label!=='string'||label.length>200||/[\u0000-\u001f\u007f]|https?:|www\.|(^|\s)(?:maps\.)?google\.|goo\.gl\//i.test(label)||!label.trim())throw Error('422');
 return {search:label.trim()};
}
// AMap shares have a separate coordinate convention. Keep them out of
// Google's reference and estimate handling. Never persist the source link.
async function getAmapPin(link,signal){
 if(link.invalid)throw Object.assign(Error('422'),{notice:'고덕지도에서 장소 한 곳의 공유 링크를 복사해 주세요.'});
 let pin=link;
 if(link.short){
  if(!navigator.onLine)throw Error('offline');
  const endpoint=new URL('/v2/amap',sharePinEndpoint);
  const res=await fetch(endpoint,{method:'POST',body:link.short,signal,cache:'no-store',
   credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error(String(res.status));
  if(!/^application\/json\b/i.test(res.headers.get('content-type')||''))throw Error('response');
  const data=await res.json();
  if(data?.provider!=='amap'||typeof data.lat!=='number'||typeof data.lng!=='number'||data.approximate)throw Error('422');
  pin=jiguinAmap.point(data.lat,data.lng,data.datum,res.headers.get('x-pin-source'));
 }
 if(!pin)throw Error('422');
 const xy=[pin.lat,pin.lng],rough=pin.source==='amap-point';
 const area=pin.datum==='GCJ02'?jiguinDatum.region(xy):'outside';
 const rounded=xy.map(n=>+n.toFixed(7));
 if(area==='outside')return {xy:rounded,approximate:rough};
 const alternative=jiguinDatum.inverse(xy),target=jiguinDatum.region(alternative);
 if(!rough&&area==='mainland'&&target==='mainland')return {xy:alternative};
 return {xy:rounded,approximate:true,alternative:target==='outside'?null:alternative,notice:'고덕지도 위치 확인'};
}
async function getSharedPin(link,signal){
 if(link.provider==='amap')return getAmapPin(link,signal);
 if(link.local)return {xy:link.local,approximate:true};
 if(link.label)return namedLookup(link.label);
 if(!navigator.onLine)throw Error('offline');
 const res=await fetch(sharePinEndpoint,{method:'POST',body:link,signal,cache:'no-store',
  credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
 const stop=directPins&&res.headers.get('x-pin-stop');
 const stage=res.headers.get('x-pin-steps')?.split(',').at(-1);
 const stages={'short-head':'단축 링크','short-get':'단축 링크','place-head':'장소 주소','expand-head':'지도 주소',id:'장소 ID',page:'장소 페이지',preload:'장소 데이터'};
 const notice=stop?(stages[stage]||'지도')+' 조회 중단 · '+(/^(challenge|interstitial|consent-or-login|http-)/.test(stop)?'Google 확인 필요':'연결 실패'):'';
 if(!res.ok&&notice)throw Object.assign(Error('stopped'),{notice});
 if(!res.ok&&res.status!==422)throw Error(String(res.status));
 if(!/^application\/json\b/i.test(res.headers.get('content-type')||''))throw Error('response');
 const obj=await res.json();
 if(!res.ok){
   if(obj?.error==='search')return namedLookup(obj.search);
   throw Error('422');
 }
 const xy=[obj.lat,obj.lng];
 if((obj.approximate!==undefined&&typeof obj.approximate!=='boolean')||!hasPoint({xy})||(xy[0]===0&&xy[1]===0))throw Error('422');
 const source=res.headers.get('x-pin-source');
 const verified=['marker','coordinate','destination','id-lookup','page-preload'].includes(source);
 const placeId=typeof obj.placeId==='string'&&/^ChIJ[\w-]{15,100}$/.test(obj.placeId)?obj.placeId:'';
 const raw=Array.isArray(obj.googleRaw)&&obj.googleRaw.length===2&&hasPoint({xy:obj.googleRaw})&&(obj.googleRaw[0]!==0||obj.googleRaw[1]!==0)?obj.googleRaw:null;
 // Google links keep the original coordinate without datum correction or review toggles.
 const finalXY=raw||xy;
 const estimatedCell=directPins&&obj.approximate===true&&/^cell-/.test(source||'')&&!obj.converted&&!raw;
 return {xy:finalXY.map(x=>+x.toFixed(7)),notice:estimatedCell?(notice||'장소 확인 불가'):notice,placeId,googleRaw:raw,approximate:obj.approximate===true||!!stop||(directPins&&!verified)};
}
function pinProblem(err){
 if(err.notice)return err.notice;
 if(!navigator.onLine||err.message==='offline')return '공유 링크는 인터넷에 연결한 뒤 확인할 수 있어요. 좌표는 오프라인에서도 쓸 수 있어요.';
 if(err.message==='422')return '장소의 핀을 확인하지 못했어요. 지도에서 위치를 선택하거나 좌표를 붙여 넣어 주세요.';
 if(err.message==='429')return '요청이 많아요. 잠시 뒤에 다시 시도해 주세요.';
 return '링크를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
}
// Each editor cancels the previous request on input, close, map tap or type change.
function bindShareField(q,button,status,begin,accept,notifyError,preview,isPreviewOpen){
 // A candidate remains outside the form values until the user confirms the pin.
 function showPreview(){
  const control=isPreviewOpen?.();
  if(!control)return false;
  control.scrollIntoView({block:'nearest'});
  control.focus({preventScroll:true});
  return true;
 }
 let active;
 function cancel(){
  if(active){active.controller.abort();active=null;button.disabled=false}
 }
 function resolve(){
  const value=q.value,link=cleanShareURL(value);
  if(!link||!q.isConnected||!dlog.open)return Promise.resolve(false);
  if(active?.value===value)return active.task;
  if(showPreview())return Promise.resolve(false);
  cancel();begin();
  const controller=new AbortController();
  const job=active={value,controller};
  const timer=setTimeout(()=>controller.abort(),19000);
  button.disabled=true;
  const isAmap=link.provider==='amap';
  status.textContent=isAmap?'고덕지도 위치를 확인하고 있어요.':typeof link==='string'?pinProvider+'에서 위치를 확인하고 있어요.':'지도 링크를 확인하고 있어요.';
  const stillHere=()=>job===active&&q.isConnected&&dlog.open&&value===q.value;
  job.task=(async()=>{
   try{
    if(!sharePinEndpoint&&(typeof link==='string'||link.short))throw Object.assign(Error('unconfigured'),{notice:resolverNotice});
    const result=await getSharedPin(link,controller.signal);
    const {xy,approximate,search,notice,alternative,googleRaw,placeId,estimatedCell}=result;
    const googleRef=googleRaw||placeId?(googleRaw||xy).join(',')+'|'+(placeId||''):'';
    if(!stillHere()||controller.signal.aborted)return false;
    if(search){
     showSearchOption(status,search,q,button);
     const box=q.closest('details');if(box)box.open=true;
     status.scrollIntoView({block:'nearest'});
     return false;
    }
    if(approximate){
     if(!preview)throw Error('422');
     // All three editors center their preview and initialize the pin from xy.
     // Keep the input separate for comparisons and for reopening Google Maps.
     preview({xy:alternative??xy,originalCandidate:alternative?xy:null,
       notice,googleRef,estimatedCell,provider:'mapLink',nearby:true},value);
     return false;
    }
    accept(xy,googleRef);
    status.textContent=(isAmap?'고덕지도':'Google 지도')+' 링크에서 위치를 가져왔어요.';
    return true;
   }catch(err){
    if(stillHere()){
     const label=!isAmap&&mapsLink(value)?.search;
     if(label&&err.message==='422')showSearchOption(status,label,q,button);
     else if(isAmap)shareFailure(status,link.short,err.message==='422'?'고덕지도에서 장소 한 곳의 핀을 확인하지 못했어요. 장소 공유 링크를 다시 확인해 주세요.':pinProblem(err));
     else shareFailure(status,mapsLink(value)?.url||link,pinProblem(err));
     notifyError?.();
     const box=q.closest('details');if(box)box.open=true;
     status.scrollIntoView({block:'nearest'});
    }
    return false;
   }finally{
    clearTimeout(timer);
    if(active===job){active=null;button.disabled=false}
   }
  })();
  return job.task;
 }
 sharePinActions.set(q,resolve);
 return {cancel,resolve};
}
// Resolve outstanding links before taking the form snapshot. Never save stale input.
async function confirmSharedPins(form,fields){
 if(sharePinSaves.has(form))return false;
 const save=form.querySelector('[type=submit]');
 const id=trip().id;
 let changed=false;
 const revised=()=>{changed=true};
 sharePinSaves.add(form);
 const before=save?.textContent;
 if(save){save.disabled=true;save.textContent='위치 확인 중…'}
 form.addEventListener('input',revised);
 form.addEventListener('change',revised);
 try{
  for(const q of fields){
   if(changed||!dlog.open||!form.contains(q)||!form.isConnected||trip().id!==id)return false;
   if(!await sharePinActions.get(q)())return false;
  }
  return !changed&&dlog.open&&form.isConnected&&trip().id===id&&fields.every(q=>form.contains(q)&&readPosition(q.value))&&form.reportValidity();
 }finally{
  form.removeEventListener('input',revised);
  form.removeEventListener('change',revised);
  sharePinSaves.delete(form);
  if(save){save.disabled=false;save.textContent=before}
 }
}

function coordinateAdvice(value){
 if(cleanShareURL(value))return shareNote(value);
 const map=mapsLink(value);
 if(map?.short)return '한 장소의 Google 지도 공유 링크를 넣어 주세요.';
 if(map)return '이 링크에는 장소 좌표가 없어요. 핀을 누른 뒤 위도, 경도를 복사하거나 지도에서 직접 선택하세요.';
 return '지도에서 직접 위치를 지정하거나 위도, 경도를 붙여 넣으세요.';
}
function readPosition(input){
 if(globalThis.jiguinAmap?.looksLike(input))return null;
 let text=String(input||'').normalize('NFKC').trim().replace(/\u2212/g,'-');
 const parsed=jiguinMapInput.parse(text);
 if(parsed)return parsed.pin||null;
 // An invalid Google link must never fall through to another provider's parser.
 if(/(?:^|[./\s])(?:google\.[a-z.]+|goo\.gl)\//i.test(text)||(text.match(/https?:\/\//ig)||[]).length>1)return null;
 if(/^https?:/i.test(text)&&/\/maps\/(?:dir|d|lists?)\//i.test(text))return null;
 try{text=decodeURIComponent(text)}catch{}
 let match=text.match(/^([+-]?\d+(?:\.\d+)?)\s*[,，]\s*([+-]?\d+(?:\.\d+)?)$/);
 if(!match&&/^https?:\/\//i.test(text)){
  let host;
  try{host=new URL(text).hostname}catch{return null}
  if(/google|goo\.gl/i.test(host))return null;
  // Neither /@lat,lon nor a Google ll parameter identifies the selected POI.
  const selected=[...text.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?=[!&#/?\s]|$)/gi)];
  if(selected.length>1)return null;
  match=selected[0]||text.match(/[?&](?:query|q|destination|mlatlon)=(?:loc:)?\s*(-?\d+(?:\.\d+)?)[,，]+[ +]*(-?\d+(?:\.\d+)?)(?:[&#\s]|$)/i)
    ||text.match(/\/maps\/(?:place|search)\/(-?\d+(?:\.\d+)?),[ +]*(-?\d+(?:\.\d+)?)(?:[/?#]|$)/);

 }
 if(!match)return null;
 const xy=[Number(match[1]),Number(match[2])];
 return hasPoint({xy})?xy:null;
}
// Split mainland addresses copied as a single line. Keep the first lookup
// verbatim and never turn the coordinates of a street or city into a building.
function chineseAddress(input){
 let value=input.normalize('NFKC').trim().replace(/^(?:(?:详细)?地址|위치|주소)\s*:\s*/,'')
   .replace(/[\s,、·]+/g,'').replace(/^(?:中华人民共和国|中国|중국)/,'')
   .replace(/(?:邮编:?|邮政编码:?)?\d{6}$/,'');
 if(/https?:\/\/|www\./i.test(value)||!/[\u3400-\u9fff]/.test(value)||!/(?:路|街|巷|大道|胡同|道|弄|号)/.test(value))return null;
 if(/^(?:日本|香港|澳[門门]|台[湾灣]|臺灣)/.test(value)||/號/.test(value))return null;
 const take=re=>{
  const piece=value.match(re)?.[0]||'';
  value=value.slice(piece.length);return piece;
 };
 const province=take(/^[\u3400-\u9fff]{2,8}?(?:省|自治区)/);
 const city=take(/^[\u3400-\u9fff]{1,8}?(?:市|自治州|地区|盟)/);
 const district=take(/^[\u3400-\u9fff]{1,8}?(?:区|县|旗)/);
 const town=take(/^[\u3400-\u9fff]{1,8}?(?:街道|镇|乡)/);
 const match=value.match(/^(.{1,40}?)(\d+(?:[-之]\d+)?)号/);
 if(!match&&!province&&!city&&!district)return null;
 const street=match?match[1]:value,number=match?match[2]:'';
 if(!street||!/(路|街|巷|大道|胡同|道|弄|里|段|村|园)/.test(street))return null;
 const join=(...parts)=>parts.filter(Boolean).join(' ');
 return {province,city,district,street,number,queries:[
   join(city||province,district,town,street,number),
   join(city||district||province,street)
 ]};
}
function streetKey(v){
 return String(v||'').normalize('NFKC').toLowerCase().replace(/[\s.,]+/g,'').replace(/road$/,'rd');
}
function addressTarget(term){
 const cn=chineseAddress(term);
 if(cn)return {...cn,china:true};
 // Mixed-language, comma-separated addresses copied from Google Maps.
 const parts=term.normalize('NFKC').split(',').map(s=>s.trim());
 if(parts.length<2||!/(?:중국|中国|\bChina\b)/i.test(parts.at(-1)))return null;
 const m=parts[0].match(/^(?:no\.?\s*)?(\d+(?:-\d+)?)\s+(.+)$/i);
 if(!m)return null;
 const city=parts.length>=5?parts.at(-3):parts[1];
 return {number:m[1],street:m[2],city:city.replace(/\s+(?:shi|city)$/i,''),china:true};
}
// The result may use a translated name. When the street, locality, or
// house number is uncertain show the area and require an explicit map tap.
function addressMatch(target,item){
 if(!target?.number)return !item.area;
 const n=streetKey(item.number).replace(/号$/,'');
 const street=streetKey(target.street);
 const locality=v=>streetKey(v).replace(/[省市区县]$/,'');
 const same=(want,got)=>!want||!!got&&locality(want)===locality(got);
 const cityOK=target.city?same(target.city,item.city)||same(target.city,item.state)||same(target.city,item.county):
  target.district&&same(target.district,item.district);
 return !!cityOK&&(!target.district||!item.district||same(target.district,item.district))
    &&(!target.province||!item.state||same(target.province,item.state))
    &&streetKey(item.street)===street&&n===target.number&&!item.area;
}
function placeMatchHint(items){
 if(!items.length)return (items.notice||'')+'검색 결과가 없어요. 주소만 저장하거나 지도에서 위치를 선택해 주세요.';
 if(suggestPin(items[0])&&items[0].nearby)return '정확한 번지를 확인하지 못했어요. 후보를 눌러 핀을 확인하세요.';
 return (items.notice||'')+(items[0].nearby?'정확한 번지를 확인하지 못했어요. 후보를 눌러 지도를 열고 건물을 직접 선택하세요.':'주소를 확인하고 위치를 선택하세요.');
}
// Prefer the original address. If it returns no results, retry without a
// localized country suffix, postal code or split pinyin administrative suffix.
function addressQueries(input){
 const original=input.trim();
 const cn=chineseAddress(original);
 if(cn)return [...new Set([original,...cn.queries])];
 const parts=original.normalize('NFKC').split(/[,\n]+/).map(s=>s.trim()).filter(Boolean);
 if(parts.length<2||!/[a-z]/i.test(original))return [original];
 const countries={'중국':'China','일본':'Japan','대한민국':'South Korea','한국':'South Korea','미국':'United States','영국':'United Kingdom','태국':'Thailand','베트남':'Vietnam','대만':'Taiwan','프랑스':'France','이탈리아':'Italy','독일':'Germany','스페인':'Spain'};
 let tail=parts.at(-1).replace(/^\d{4,7}\s+|\s+\d{4,7}$/g,'').trim();
 if(/^\d{4,7}$/.test(tail)){parts.pop();tail=parts.at(-1)||''}
 if(parts.length<2)return [original];
 parts[parts.length-1]=Object.hasOwn(countries,tail)?countries[tail]:tail;
 const road=parts[0].replace(/\b(Rd|St|Ave|Blvd)\.?$/i,(_,t)=>({rd:'Road',st:'Street',ave:'Avenue',blvd:'Boulevard'})[t.toLowerCase()]);
 parts[0]=road;
 const china=/^(China|中国)$/i.test(parts.at(-1));
 if(china){
  for(let i=1;i<parts.length-1;i++){
   parts[i]=parts[i].replace(/\s+(?:Qu|Shi|Xian|Sheng)$/i,'').replace(/\s+(?:District|Province|City)$/i,'').replace(/\s+/g,'');
  }
 }
 const variants=[original,parts.join(', ')];
 if(parts.length>=4&&/\d/.test(road)){
  const city=china&&parts.length>=5?parts.at(-3):parts[1];
  variants.push(road+', '+city);
 }
 return [...new Set(variants)];
}
// Keep unconfirmed coordinates separate from the plain address a traveller
// explicitly elects to save. Only open an external map on a deliberate click.
function plainAddress(value) {
 if(jiguinAmap.looksLike(value))return '';
 const s=String(value||'').normalize('NFC').trim();
 return s&&s.length<=500&&!/https?:\/\/|www\.|(?:^|\s)[a-z][a-z\d+.-]*:|[\u0000-\u001f]/i.test(s)
   &&!mapsLink(s)&&!readPosition(s)&&!/^[\d.,，+\s-]+$/.test(s)?s:'';
}
function preferAmap(value){
 return !!value&&(countryOf(trip())==='CN'||!!addressTarget(value));
}
function amapSearchUrl(text){
 return 'https://uri.amap.com/search?keyword='+encodeURIComponent(text)+'&view=map&src=jiguin&callnative=1';
}
function savedAddressRow(value,title='주소'){
 const address=plainAddress(value);
 if(!address)return '';
 return '<section class="saved-address"><div><b>'+esc(title)+'</b>'+
    button('copy','복사','Copy','addr-copy','data-text="'+esc(address)+'"')+
    '</div><p>'+esc(address)+'</p><div class="address-links">'+
    '<a target="_blank" rel="noreferrer" href="'+esc(googleMapTarget(address))+'">Google 지도 ↗</a>'+
    (preferAmap(address)?'<a target="_blank" rel="noreferrer" href="'+esc(amapSearchUrl(address))+'">고덕지도 ↗</a>':'')+
    '</div></section>';
}
function enhancedSearch(){return typeof geoapifyEnabled==='function'&&geoapifyEnabled()}
function searchCredit(){
 return (enhancedSearch()?'<a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a> · ':'')+
   '<a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">Photon</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
}
// Optional public hotel directory. A match is a candidate and its point
// requires confirmation. Do not infer a hotel from a street or number alone.
function directoryMatches(input){
 if(typeof LODGING_GUIDE==='undefined')return [];
 const raw=String(input||'').normalize('NFKC').trim();
 if(!raw||raw.length>500||/https?:\/\/|www\.|[\u0000-\u001f]/i.test(raw))return [];
 const text=raw.toLowerCase().replace(/^(?:(?:详细)?地址|주소)\s*:\s*/,'').trim();
 const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s.,·’'()（）-]+/g,'');
 const norm=key(text),cn=chineseAddress(text);
 const parts=text.split(/[,，]/).map(x=>x.trim()).filter(Boolean);
 const road=parts[0].match(/^(?:no\.?\s*)?(\d+(?:-\d+)?)\s+(.{1,70})$/i);
 const cityKey=s=>key(s).replace(/(?:市|city|shi)$/,'');
 const districtKey=s=>key(s).replace(/(?:区|district|qu)$/,'');
 const results=[];
 for(const place of LODGING_GUIDE){
  if(!hasPoint(place))continue;
  const cities=place.cities.map(cityKey),districts=place.districts.map(districtKey);
  const byName=[place.name,...place.aliases].some(name=>norm===key(name)||place.cities.some(c=>norm===key(c+name)));
  let byAddress=false;
  if(cn&&cn.city&&cn.number&&(!cn.province||cn.province==='山东省')){
   byAddress=cn.number===place.number&&cities.includes(cityKey(cn.city))&&
      (!cn.district||districts.includes(districtKey(cn.district)))&&key(cn.street)===key(place.roads[1]);
  }else if(road&&road[1]===place.number&&streetKey(road[2])===streetKey(place.roads[0])){
   const tail=parts.slice(1).map(x=>x.replace(/(?:^|\s)\d{6}(?:$|\s)/g,'').trim()).filter(Boolean);
   const cityIdx=tail.findIndex(x=>cities.includes(cityKey(x)));
   byAddress=(cityIdx===0||(cityIdx===1&&districts.includes(districtKey(tail[0]))))&&
      tail.slice(cityIdx+1).every(x=>/^(shandong(?:\s+(province|sheng))?|山东省?|중국|china|中国|산둥성?)$/.test(x));
  }
  if(!byAddress&&!byName)continue;
  const address=place.cities[1]+place.districts[1]+place.roads[1]+place.number+'号';
  results.push({name:place.name,city:place.cities[2],cat:'숙소',label:'숙소 목록 · '+address,
    address,xy:place.xy.slice(),number:place.number,nearby:true,provider:'directory',source:place.source});
 }
 return results;
}
function directoryHint(){
 return '호텔을 눌러 지도에서 위치를 확인하세요.';
}
function previewMessage(item){
 if(item?.provider==='mapLink')return '⚠ 추정 위치 · '+(item.notice?item.notice+' · ':'')+'핀 확인 후 ‘이 위치 사용’을 눌러 주세요.';
 return item?.provider==='directory'?'호텔 주소 기준 추정 위치예요. 핀을 확인해 주세요.':'번지를 확인하지 못했어요. 핀이 맞으면 이 위치 사용을 누르세요.';
}
function compareDatum(parent,item,move){
 if(!item?.originalCandidate)return;
 const button=document.createElement('button');
 button.type='button';
 button.style.cssText='text-decoration:underline;color:#08784d;font-weight:bold';
 let corrected=true;
 function render(){
  const base=item.estimatedCell?'원본 후보':'원본 좌표';
  const warning=item.estimatedCell?item.notice+' · 추정 위치 · ':'';
  parent.textContent=warning+(corrected?'보정 후보':base)+' · 위치 확인 후 사용 ';
  button.textContent=corrected?'원본 보기':'보정 후보 보기';
  parent.append(button);
 }
 button.onclick=()=>{corrected=!corrected;move(corrected?item.xy:item.originalCandidate);render()};
 render();
}
function confirmedRef(item,xy){
 return item?.googleRef&&[item.xy,item.originalCandidate].some(p=>p&&p.every((v,i)=>Math.abs(xy[i]-v)<1e-7))?item.googleRef:'';
}
function addSourceLink(parent,item){
 if(item?.provider!=='directory'||!/^https:\/\/all\.accor\.com\/hotel\/[A-Z0-9]+\/index\.(?:ko|en)\.shtml$/.test(item.source))return;
 const a=document.createElement('a');
 a.href=item.source;a.target='_blank';a.rel='noreferrer';a.textContent='호텔 공식 정보 ↗';a.className='hotel-source';
 parent.append(' ',a);
}

function suggestPin(item){
 // An unverified address candidate is just a preview, never the saved point.
 return !!item&&(item.provider==='mapLink'||item.provider==='directory'||item.provider==='Geoapify'&&!!item.number&&!item.area&&!item.wrongNumber);
}
async function lookupAddress(term,signal){
 if(!enhancedSearch())return photonLookup(term,signal);
 let warning='';
 try{
  const results=await geoapifyLookup(term,signal);
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  const target=addressTarget(term);
  const hits=results.filter(item=>hasPoint(item)&&(!target?.china||!item.countryCode||item.countryCode.toUpperCase()==='CN')).map(item=>{
   const wrongNumber=!!target?.number&&!!item.number&&streetKey(item.number).replace(/号$/,'')!==target.number;
   const near=!!(wrongNumber||item.nearby||item.area||!addressMatch(target,item));
   return {...item,wrongNumber,nearby:near,label:(near?'지도에서 확인 · ':'')+item.label};
  }).sort((a,b)=>Number(a.nearby)-Number(b.nearby)||Number(suggestPin(b))-Number(suggestPin(a)));
  if(hits.length&&(!hits[0].nearby||suggestPin(hits[0])))return hits;
  if(hits.length){
   try{
    const other=await photonLookup(term,signal);
    if(other.length&&!other[0].nearby)return other;
   }catch(err){if(signal.aborted)throw err}
   return hits;
  }
 }catch(error){
  if(signal.aborted)throw error;
  warning=[401,403].includes(error.status)?'Geoapify 키와 허용 도메인을 확인하세요. ':error.status===429?'Geoapify 요청 한도에 도달했어요. ':'Geoapify에 연결하지 못했어요. ';
 }
 const fallback=await photonLookup(term,signal);
 if(warning)fallback.notice=warning+'Photon 검색 결과예요. ';
 return fallback;
}

function activePlaceCategory(){
 return screen==='saved'&&savedFilter!=='메모'&&Object.hasOwn(placeKinds,savedFilter)?savedFilter:'';
}
// Suggest destinations from the current trip only. Text entered here belongs
// to the place, so adding a stop never changes the trip title or another trip.
function placeCityChoices(t){
 const seen=new Set(),cities=[];
 function add(value){
  const name=String(value||'').trim(),key=name.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
  if(!name||name.length>60||seen.has(key))return;
  seen.add(key);cities.push(name);
 }
 const title=tripCity(t).replace(/(?:\s*\(사본\))+\s*$/u,'').replace(/\s+여행$/,'');
 cityNames(title).split(' · ').forEach(add);
 for(const day of t.days)if(day.city)cityNames(day.city).split(' · ').forEach(add);
 for(const item of Object.values(t.custom)){
  // Generated reservation captions can contain venue names instead of cities.
  if(isTripPlace(item)&&!item.bookingOwner&&!item.flightOwner)add(item.city);
 }
 return cities;
}
function bindPlaceCity(form){
 const input=form.elements.city,list=form.querySelector('#placeCityList');
 const cities=placeCityChoices(trip());
 // Touch devices use a picker first. The original input remains the saved value.
 if(matchMedia('(max-width:700px), (pointer:coarse)').matches){
  const picker=document.createElement('select');
  picker.id='cityPicker';
  picker.add(new Option('선택 안 함',''));
  const manual=new Option('직접 입력','');
  function sync(){
   const value=input.value;
   if(value&&!cities.includes(value))cities.push(value);
   picker.length=1;
   for(const city of cities)picker.add(new Option(city,city));
   picker.add(manual);
   picker.value=value;
   input.hidden=true;
  }
  const field=input.parentElement;
  field.querySelector('svg')?.remove();
  field.previousElementSibling.htmlFor=picker.id;
  input.setAttribute('aria-label','도시 직접 입력');
  input.placeholder='도시 이름 입력';
  for(const attribute of ['role','aria-autocomplete','aria-expanded','aria-controls'])input.removeAttribute(attribute);
  field.prepend(picker);
  let edited=false;
  picker.onchange=()=>{
   edited=true;
   const typing=manual.selected;
   input.hidden=!typing;
   input.value=typing?'':picker.value;
   input.dispatchEvent(new Event('input',{bubbles:true}));
   if(typing)input.focus();
  };
  input.addEventListener('keydown',e=>{
   if(e.key==='Enter'&&!e.isComposing){e.preventDefault();input.blur()}
  });
  input.addEventListener('citysync',sync);
  sync();
  return name=>{
   if(!edited&&!input.value&&name){input.value=name.slice(0,60);sync()}
  };
 }
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 let active=-1,rows=[],edited=false;
 function hide(){
  active=-1;list.hidden=true;input.setAttribute('aria-expanded','false');
  input.removeAttribute('aria-activedescendant');
 }
 function show(query=''){
  hide();
  const term=norm(query);
  rows=cities.filter(name=>!term||norm(name).includes(term));
  if(term&&(!rows.length||rows.length===1&&norm(rows[0])===term))return;
  if(!term)rows.push('');
  const current=input.value.trim();
  list.innerHTML=rows.map((name,i)=>'<div role="option" id="placeCity-'+i+'" data-index="'+i+
   '" aria-selected="'+!!(name&&name===current)+'">'+(name?esc(name):icon('Pencil',14)+'직접 입력')+'</div>').join('');
  list.hidden=false;list.scrollTop=0;input.setAttribute('aria-expanded','true');
 }
 function choose(index){
  const value=rows[index];
  if(value==null)return;
  input.value=value;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  hide();
  if(value)input.blur();
  else input.focus();
 }
 input.onfocus=()=>show();
 input.onclick=()=>{if(list.hidden)show()};
 input.oninput=()=>{edited=true;show(input.value)};
 input.onblur=hide;
 input.onkeydown=e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();if(list.hidden)show();
   list.children[active]?.classList.remove('active');
   active=e.key==='ArrowDown'?Math.min(active+1,rows.length-1):active>0?active-1:rows.length-1;
   const row=list.children[active];row.classList.add('active');
   input.setAttribute('aria-activedescendant',row.id);
   row.scrollIntoView({block:'nearest'});
  }else if(!list.hidden&&e.key==='Escape'){
   e.preventDefault();hide();
  }else if(e.key==='Enter'){
   e.preventDefault();
   if(active>=0)choose(active);else input.blur();
  }
 };
 list.onmousedown=e=>e.preventDefault();
 list.onclick=e=>{const row=e.target.closest('[data-index]');if(row)choose(Number(row.dataset.index))};
 return name=>{if(!edited&&!input.value&&name)input.value=name.slice(0,60)};
}
function cityField(value,booking=false){
 return `<div class="place-city"${booking?' data-visit-city hidden':''}>
      <label for="placeCity">도시 · 선택</label>
      <div class="place-city-field">
        <input id="placeCity" name="city" value="${esc(value)}" maxlength="${booking?100:60}" autocomplete="off" placeholder="선택 또는 입력"
          role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="placeCityList">
        ${icon('ChevronDown',16)}
        <div id="placeCityList" role="listbox" aria-label="여행 도시" hidden></div>
      </div>
    </div>`;
}
function locationFields(p){
 const cat=isTripPlace(p)?categoryOf(p):(activePlaceCategory()||'기타');
 const options=Object.keys(placeKinds).filter(n=>n!=='메모').map(n=>'<option '+(n===cat?'selected':'')+'>'+n+'</option>').join('');
 return `<div class="formpair location-type">
    <label>분류<select name="category">${options}</select></label>
    ${cityField(p.city)}
  </div>
  <section class="geo-editor">
   <div class="geo-label"><label for="pointText">위치 · 선택</label>
    <a class="google-go" href="https://www.google.com/maps" target="_blank" rel="noreferrer">Google 지도에서 찾기 ${icon('ExternalLink',14)}</a>
   </div>
   <div class="point-find"><input id="pointText" name="coords" autocomplete="off" aria-label="위치 검색 또는 좌표, 지도 링크 입력" value="${esc(p.xy?.join(', '))}" placeholder="장소명, 주소, 좌표 또는 지도 링크">
    <button type="button" id="locateBtn">${icon('Search',17)}찾기</button></div>
   <input name="mapAddress" type="hidden">
   <div class="address-controls" hidden>
    <button class="addr-select" type="button" aria-pressed="false">주소 그대로 사용</button>
    <a class="amap-link" target="_blank" rel="noreferrer" hidden>고덕지도 ↗</a>
   </div>
   <div id="geoCandidates" hidden></div>
   ${placeMapFrame('pinMap','저장할 위치 선택 지도')}
   <div class="geo-hint"><span role="status" id="pinStatus"></span><button type="button" id="useCenter">지도 중심 선택</button></div>
   <div class="lookup-by">${searchCredit()}</div>
  </section>
  <details class="location-extra" ${(p.cn||p.tag&&p.tag!=='장소'&&p.tag!==cat)?'open':''}>
   <summary>현지 이름과 세부 분류</summary>
   <div class="formpair">
    <label>현지 이름 · 선택<input name="cn" value="${esc(p.cn)}" maxlength="120"></label>
    <label>세부 분류 · 선택<input name="tag" value="${esc(p.tag===cat||p.tag==='장소'?'':p.tag)}" maxlength="35" placeholder="예) 야시장, 미술관"></label>
   </div>
   <small id="tagPreview"></small>
  </details>`;
}
function searchLocally(term){
 const local=new Map();
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 for (const p of [...Object.values(trip().custom),...Object.values(PLACES),...db.trips.flatMap(t=>Object.values(t.custom))]){
  if(!hasPoint(p)||![p.name,p.cn,p.city,(p.city||'')+' '+p.name].some(v=>v&&norm(v).includes(norm(term))))continue;
  local.set(p.xy.join(','),{xy:p.xy,name:p.name,city:p.city||'',label:p.city||p.cn||'',cat:categoryOf(p)});
 }
 return [...local.values()].slice(0,6);
}
async function photonLookup(term,signal){
 const target=addressTarget(term),nearby=new Map();
 for(const variant of addressQueries(term)){
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  let matches;
  try{matches=await photonSingle(variant,signal,target?.china?'CN':'')}
  catch(err){if(signal.aborted||!nearby.size)throw err;break}
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  const precise=[];
  for(const r of matches){
   if(target?.china&&r.countryCode&&r.countryCode!=='CN')continue;
   if(addressMatch(target,r))precise.push(r);
   else if(!nearby.has(r.xy.join(',')))nearby.set(r.xy.join(','),{...r,nearby:true,label:'지도에서 확인 · '+r.label});
  }
  if(precise.length)return precise;
 }
 return [...nearby.values()].slice(0,6);
}
async function photonSingle(term,signal,countryCode=''){
 const key=countryCode+'|'+term.toLowerCase();
 if(placeSearchCache.has(key))return placeSearchCache.get(key);
 const url=new URL('https://photon.komoot.io/api/');
 if(countryCode)url.searchParams.set('countrycode',countryCode);
 url.searchParams.set('q',term);url.searchParams.set('limit','6');
 const reply=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal});
 if(!reply.ok)throw Error('unavailable');
 const items=(await reply.json()).features.map(f=>{
  const p=f.properties||{},pos=f.geometry?.coordinates||[];
  const label=[...new Set([p.city,p.district,p.street,p.housenumber,p.country].filter(Boolean))].join(' ');
  const cat=({station:'교통',airport:'교통',bus_station:'교통',aerodrome:'교통',restaurant:'음식점',fast_food:'음식점',cafe:'카페',hotel:'숙소',hostel:'숙소',motel:'숙소',guest_house:'숙소',apartment:'숙소',resort:'숙소',museum:'관광지',attraction:'관광지',bar:'음식점'})[p.osm_value]||({tourism:'관광지',shop:'쇼핑'})[p.osm_key];
  return {name:p.name||p.street||label,city:p.city||'',label,xy:[pos[1],pos[0]],cat,
   street:p.street,number:p.housenumber,countryCode:String(p.countrycode||'').toUpperCase(),
   district:p.district,county:p.county,state:p.state,area:['street','city','county','state','district','country','locality'].includes(p.type)||p.osm_key==='highway'};
 }).filter(r=>r.name&&hasPoint(r));
 if(items.length){
  if(placeSearchCache.size>=80)placeSearchCache.delete(placeSearchCache.keys().next().value);
  placeSearchCache.set(key,items);
 }
 return items;
}
function bindPicker(p){
 const form=dlog.querySelector('form'),fields=form.elements,q=fields.coords,fieldName=fields.namedItem('name'),cat=fields.category;
 const suggestCity=bindPlaceCity(form);
 let keepCategory=isTripPlace(p)||!!activePlaceCategory();
 const status=$('#pinStatus'),results=$('#geoCandidates'),btn=$('#locateBtn');
 const view=startGeoMap('pinMap');
 const ids=locationIds();
 const points=(ids.length?ids.map(place):trip().days.flatMap(d=>d.stops.map(s=>place(s[0])))).filter(hasPoint).map(v=>v.xy);
 if(!points.length&&countryOf(trip())){
  const pool=db.trips.find(t=>countryOf(t)===countryOf(trip())&&t.saved.some(id=>hasPoint(t.custom[id]||PLACES[id])));
  if(pool)for(const id of pool.saved){const item=pool.custom[id]||PLACES[id];if(hasPoint(item))points.push(item.xy)}
 }
 const credit=form.querySelector('.lookup-by'),controls=form.querySelector('.address-controls'),keep=controls.querySelector('.addr-select'),amap=controls.querySelector('a');
 const address=fields.mapAddress,useCenter=$('#useCenter');
 let pin,ghost,request=null;
 function clearGhost(){ghost?.remove();ghost=null;useCenter.textContent='지도 중심 선택'}
 function selectAddress(value){
  const text=plainAddress(value);
  if(!text)return;
  cancelLookup();pin?.remove();pin=null;
  q.value=address.value=text;
  googleLink();form.querySelector('.form-error').hidden=true;
  say('핀 없이 주소를 저장해요. 상세 화면에서 지도로 열 수 있어요.');
 }
 keep.onclick=()=>selectAddress(q.value);
 const shared=bindShareField(q,btn,status,()=>cancelLookup(),(xy,ref)=>mark(xy,true,false,ref),
    ()=>status.classList.add('bad'),
    item=>areaPreview(item.xy,true,item),()=>ghost?useCenter:null);
 function cancelLookup(){shared.cancel();credit.hidden=true;clearGhost();request?.abort();request=null;btn.disabled=false;results.hidden=true}
 detachPicker=()=>{cancelLookup();view.remove()};
 function say(msg,error=false){status.textContent=msg;status.classList.toggle('bad',error)}
 function mark(xy,focus=false,keepText=false,ref=''){
  q.dataset.googleRef=ref;
  if(!hasPoint({xy}))return;
  cancelLookup();
  address.value='';
  if(!pin){
   pin=L.marker(xy,{draggable:true,autoPan:true,icon:pinStyle(cat.value),title:'위치 조정'}).addTo(view);
   pin.on('dragend',()=>{const l=pin.getLatLng().wrap();mark([l.lat,l.lng])});
  }else pin.setLatLng(xy);
  if(!keepText)q.value=xy.map(v=>Number(v.toFixed(7))).join(', ');
  googleLink();
  if(focus)view.setView(xy,16,{animate:false});
  form.querySelector('.form-error').hidden=true;
  say('핀을 끌어 위치를 조정할 수 있어요.');
 }
 function areaPreview(xy,propose=false,suggestion=null){
  cancelLookup();
  view.setView(xy,suggestion?.provider==='mapLink'?18:16,{animate:false});
  if(propose){
   ghost=L.marker(xy,{draggable:true,autoPan:true,icon:pinStyle(cat.value),title:'위치 후보'}).addTo(view);
   useCenter.textContent='이 위치 사용';
   say(previewMessage(suggestion));
   addSourceLink(status,suggestion);
   compareDatum(status,suggestion,at=>{ghost.setLatLng(at);view.panTo(at)});
   ghost.googleSuggestion=suggestion;
  }else say('주변 지도예요. 건물 위치를 눌러 핀을 찍어 주세요.');
  view.getContainer().scrollIntoView({block:'nearest'});
 }
 function suggest(r){
  if(r.nearby){
   if(r.provider==='directory'){
    if(!fieldName.value.trim())fieldName.value=r.name;
    suggestCity(r.city);
    if(!keepCategory)cat.value=r.cat;
    previewTag();
   }
   areaPreview(r.xy,suggestPin(r),r);return
  }
  if(!fieldName.value.trim())fieldName.value=r.name.slice(0,100);
  suggestCity(r.city);
  if(!keepCategory&&Object.hasOwn(placeKinds,r.cat)&&r.cat!=='메모')cat.value=r.cat;
  mark(r.xy,true);pin.setIcon(pinStyle(cat.value));previewTag();googleLink();
 }
 function candidates(items){
  results.replaceChildren();
  for(const r of items){
   const b=document.createElement('button');b.type='button';
   b.innerHTML=icon('MapPin',17)+'<span><b>'+esc(r.name)+'</b><small>'+esc(r.label)+'</small></span>';
   b.onclick=()=>suggest(r);results.append(b);
  }
  results.hidden=!items.length;
 }
 function googleLink(){
  const term=q.value.trim()||[fields.city.value,fieldName.value||fields.cn.value].filter(Boolean).join(' ');
  $('.google-go').href=googlePlaceURL(q.dataset.googleRef)||googleMapTarget(term);
  const raw=plainAddress(q.value);
  keep.hidden=!raw;
  keep.setAttribute('aria-pressed',String(!!raw&&address.value===raw));
  keep.textContent=raw&&address.value===raw?'주소 사용 중':'주소 그대로 사용';
  const original=jiguinAmap.parse(term)?.short;
  amap.hidden=!original&&!preferAmap(plainAddress(term));amap.href=original||(amap.hidden?'':amapSearchUrl(term));
  controls.hidden=keep.hidden&&amap.hidden;
 }
 async function lookup(){
  if(cleanShareURL(q.value))return shared.resolve();
  cancelLookup();
  const term=q.value.trim()||[fields.city.value,fieldName.value.trim()].filter(Boolean).join(' ');
  if(!term){say('장소 이름을 입력하거나 지도를 눌러 주세요.',true);q.focus();return}
  const xy=readPosition(term);
  if(xy){mark(xy,true,false,q.dataset.googleRef);return}
  if(jiguinAmap.looksLike(term)||mapsLink(term)||/^https?:/i.test(term)||/^[\d.,，+\s-]+$/.test(term)){
   say(coordinateAdvice(term),true);return
  }
  const directory=directoryMatches(term);
  if(directory.length){candidates(directory);say(directoryHint());return}
  const local=searchLocally(term);
  if(local.length){candidates(local);say('목록에서 위치를 선택해 주세요.');return}
  if(!navigator.onLine){say('저장된 장소 중에 일치하는 곳이 없어요. 주소만 저장해 두고 나중에 검색해도 돼요.');return}
  const controller=new AbortController();request=controller;btn.disabled=true;
  const timer=setTimeout(()=>controller.abort(),7000);
  say('장소를 찾고 있어요.');
  try{
   const options=await lookupAddress(term,controller.signal);
   if(request!==controller)return;
   credit.hidden=!options.length;candidates(options);
   say(placeMatchHint(options),!options.length);
  }catch{
   if(request===controller)say('검색에 연결하지 못했어요. 주소만 저장하거나 지도에서 위치를 선택하세요.',true);
  }finally{
   clearTimeout(timer);
   if(request===controller){btn.disabled=false;request=null}
  }
 }
 showPoints(view,points,14);
 if(hasPoint(p)){mark(p.xy,true,false,p.googleRef);q.value=p.xy.join(', ')}
 else if(plainAddress(p.address))selectAddress(p.address);
 else if(p.searchTerm){
  q.value=p.searchTerm;
  if(p.previewArea)areaPreview(p.previewArea,p.propose,p.suggestion);else say(cleanShareURL(q.value)?shareNote(q.value):'찾기를 누르거나 지도에서 위치를 선택하세요.');
 }
 else say('위치는 나중에 추가해도 돼요. 위치를 지정한 장소만 지도에 표시돼요.');
 const mapStatus=view.getContainer().parentElement.querySelector('.map-status');
 function mapTap(at,item){
  if(!navigator.onLine&&!mapStatus.hidden){
   say('상세 지도가 없어요. 좌표를 넣거나 위치를 비워 두고 나중에 추가하세요.');
   return;
  }
  const pt=at.wrap(),xy=[pt.lat,pt.lng];mark(xy,false,false,confirmedRef(item,xy));
 }
 view.on('click',ev=>mapTap(ev.latlng));
 useCenter.onclick=()=>mapTap(ghost?ghost.getLatLng():view.getCenter(),ghost?.googleSuggestion);
 cat.onchange=()=>{keepCategory=true;if(pin)pin.setIcon(pinStyle(cat.value))};
 q.oninput=()=>{
  q.dataset.googleRef='';address.value='';cancelLookup();googleLink();
  const xy=readPosition(q.value);
  if(xy){
   mark(xy,true,true);
   say('선택한 위치가 맞는지 확인해 주세요.');
  }else{
   if(pin){pin.remove();pin=null}
   if(jiguinAmap.looksLike(q.value)){say(shareNote(q.value));return}
   const matches=directoryMatches(q.value);
   if(matches.length){candidates(matches);say(directoryHint());return}
   say(mapsLink(q.value)?coordinateAdvice(q.value):q.value.trim()?'찾기를 누르거나 지도에서 직접 선택하세요.':'위치 없이 저장할 수 있어요.');
  }
 };
 q.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();lookup()}};
 function previewTag(){
  const detail=fields.tag.value.trim()||cat.value;
  $('#tagPreview').textContent='일정에는 ‘'+[detail,fields.city.value.trim()].filter(Boolean).join(' · ')+'’로 표시돼요. 보관함 분류는 ‘'+cat.value+'’입니다.';
 }
 form.addEventListener('input',previewTag);
 form.addEventListener('change',previewTag);
 previewTag();
 form.addEventListener('input',googleLink);
 googleLink();credit.hidden=true;btn.onclick=lookup;
}


// Local filtering never transmits an address or a shared link.
function chooseStop(){
 const t=trip(),when=activeDay();
 const saved=new Set(storedIds().filter(id=>isTripPlace(place(id))));
 const entries=[...new Set([...saved,...t.days.flatMap(d=>d.stops.map(s=>s[0]))])];
 const used=new Set(t.days[when].stops.map(s=>s[0]));
 const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 modal('장소 추가',`
  <section class="stop-picker">
   <form class="stop-search" role="search">
    <label>${icon('Search',18)}<input type="search" aria-label="보관함과 일정에서 장소 검색" placeholder="장소명, 도시, 분류 검색" maxlength="6000" autocomplete="off" enterkeyhint="search"></label>
    <button class="btn" type="submit">지도 검색</button>
   </form>
   <button type="button" class="stop-direct">${icon('Plus',18)}새 장소 직접 추가</button>
   <section class="online-matches" hidden><h3>지도 검색 결과</h3>
    <p role="status"></p><div></div>
    <small>${searchCredit()}</small>
   </section>
   <h3>보관함과 일정 <span></span></h3>
   <div class="own-matches"></div>
  </section>`);
 const q=$('.stop-search input'),online=$('.online-matches'),local=$('.own-matches');
 let request;
 function cancel(){
  request?.abort();request=null;online.hidden=true;
 }
 detachPicker=()=>{shareLookup.cancel();cancel()};
 function row(title,caption,art,tail,open){
  const el=document.createElement('button');
  el.type='button';el.className='stop-choice';el.disabled=!open;
  el.innerHTML=art+'<span><b>'+esc(title)+'</b><small>'+esc(caption)+'</small></span><span>'+tail+'</span>';
  el.onclick=open;
  return el;
 }
 const shareHint=document.createElement('small');
 shareHint.className='lookup-by';shareHint.hidden=true;
 q.closest('form').after(shareHint);
 const shareLookup=bindShareField(q,q.closest('form').querySelector('button'),shareHint,
   ()=>{cancel();shareHint.hidden=false},(xy,googleRef)=>create({xy,googleRef}),null,
   (item,term)=>create({searchTerm:term,previewArea:item.xy,propose:true,suggestion:item}));
 function filter(){
  shareLookup.cancel();cancel();
  const isShort=!!cleanShareURL(q.value);
  shareHint.hidden=!isShort;
  shareHint.textContent=isShort?shareNote(q.value).replace('찾기 또는 저장','지도 검색') :'';
  const words=q.value.trim().split(/\s+/).map(normalize);
  local.replaceChildren();
  for(const id of entries){
   const p=place(id);
   if(!isTripPlace(p))continue;
   const cat=categoryOf(p);
   const text=normalize([p.name,p.cn,p.city,cat,p.tag,p.address,p.note].join(' '));
   if(!words.every(w=>text.includes(w)))continue;
   const detail=[p.tag||cat,p.city,!saved.has(id)?'일정':'',p.unlocated?(p.address?'주소 저장':'위치 미등록'):''].filter(Boolean).join(' · ');
   local.append(row(p.name,detail,thumb(p),used.has(id)?(when+1)+'일차에 있음':'담기',used.has(id)?null:()=>assign(id)));
  }
  $('.stop-picker h3 span').textContent=local.childElementCount+'곳';
  if(!local.childElementCount&&!isShort)local.innerHTML='<p>'+(q.value.trim()?'일치하는 장소가 없어요. 지도 검색으로 찾아보세요.':'저장한 장소가 없어요. 이름을 검색하거나 직접 추가해 보세요.')+'</p>';
 }
 function create(r={}){
  placeForm('',false,{day:when,seed:r});
 }
 $('.stop-direct').onclick=()=>{
  const term=q.value.trim(),xy=readPosition(term);
  create(xy?{xy}:jiguinAmap.looksLike(term)||mapsLink(term)||/^https?:/i.test(term)||addressTarget(term)?{searchTerm:term}:{name:term.slice(0,100)});
 };
 q.oninput=filter;
 $('.stop-search').onsubmit=async e=>{
  e.preventDefault();
  const term=q.value.trim();
  if(!term){q.focus();q.placeholder='장소명이나 주소를 입력하세요';return}
  cancel();
  if(cleanShareURL(term))return shareLookup.resolve();
  const xy=readPosition(term);
  if(xy){create({xy});return}
  online.hidden=false;online.querySelector('small').hidden=true;
  const msg=online.querySelector('p'),out=online.querySelector('div');
  out.replaceChildren();
  if(jiguinAmap.looksLike(term)||mapsLink(term)||/^https?:/i.test(term)){msg.textContent=coordinateAdvice(term);return}
  const directory=directoryMatches(term);
  if(directory.length){
   msg.textContent=directoryHint();
   for(const r of directory)out.append(row(r.name,r.label,icon('MapPin',20),icon('ChevronRight',17),
    ()=>create({name:r.name,city:r.city,category:r.cat,searchTerm:term,previewArea:r.xy,propose:true,suggestion:r})));
   return;
  }
  function saveText(){
   if(plainAddress(term))out.append(row('주소 그대로 사용',term,icon('MapPin',20),icon('ChevronRight',17),()=>create({address:term})));
  }
  if(!navigator.onLine){msg.textContent='오프라인에서는 주소만 저장할 수 있어요.';saveText();return}
  msg.textContent='장소를 찾고 있어요.';
  const controller=new AbortController();request=controller;
  const timeout=setTimeout(()=>controller.abort(),8000);
  try{
   const matches=await lookupAddress(term,controller.signal);
   if(request!==controller)return;
   online.querySelector('small').hidden=!matches.length;
   msg.textContent=matches.length&&!matches[0].nearby?(matches.notice||''):placeMatchHint(matches);
   for(const r of matches){
    if(r.nearby){
     out.append(row(r.name,r.label,icon('MapPin',20),icon('ChevronRight',17),()=>create({searchTerm:term,previewArea:r.xy,propose:suggestPin(r)})));
     continue;
    }
    const existing=entries.find(id=>{
     const p=place(id);
     return hasPoint(p)&&normalize(p.name)===normalize(r.name)&&p.xy.every((x,i)=>Math.abs(x-r.xy[i])<0.00001);
    });
    out.append(row(r.name,r.label,icon('MapPin',20),used.has(existing)?(when+1)+'일차에 있음':icon('ChevronRight',17),
     used.has(existing)?null:existing?()=>assign(existing):()=>create({name:r.name.slice(0,100),city:r.city.slice(0,60),xy:r.xy,category:r.cat||'기타'})));
   }
   saveText();
  }catch{
   if(request===controller){msg.textContent='지도 검색에 연결할 수 없어요. 주소만 저장하거나 직접 추가해 주세요.';saveText()}
  }finally{
   clearTimeout(timeout);
   if(request===controller)request=null;
  }
 };
 filter();
}
