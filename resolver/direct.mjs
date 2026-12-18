import '../public/mainland.js';
import '../public/amap.js';
// Jiguin link resolver. Google Maps share and place data. No external converter.
// No accounts, persistent storage, logs of requests or general URL forwarding.
const apps = new Set(['https://demo-jiguin.web.app','https://demo-jiguin.firebaseapp.com']);
const active = new Map();
let minute = -1, used = 0;
function point(lat,lng) {
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>85.051129||Math.abs(lng)>180||(lat===0&&lng===0))return null;
  return {lat:+lat.toFixed(7),lng:+lng.toFixed(7)};
}
async function boundedText(message,max) {
  if(+message.headers.get('Content-Length')>max)throw Error();
  const r=message.body?.getReader();
  if(!r)throw Error();
  const bytes=new Uint8Array(max);
  let total=0;
  try{
    for(;;){
      const {done,value}=await r.read();
      if(done)break;
      if(value.length+total>max){await r.cancel();throw Error()}
      bytes.set(value,total);total+=value.length;
    }
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,total));
  }finally{r.releaseLock()}
}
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
// Decode the center of a fine S2 cell as a map suggestion only. An identifier
// can outlive a business moving, so never treat this as a confirmed marker.
function cellSuggestion(id) {
  const [cell,entity]=id.split(':').map(v=>BigInt(v));
  const face=Number(cell>>61n);
  if(face>5||!entity||!cell)return null;
  const stop=cell & -cell;
  if(stop>1n<<16n)return null;
  const paths=[[0,1,3,2],[0,2,3,1],[3,2,0,1],[3,1,0,2]];
  let horizontal=0,vertical=0,scale=1,orientation=face&1;
  let bit=1n<<60n;
  for(;bit>stop;bit>>=2n){
    const step=Number((cell/(bit>>1n))&3n);
    const quadrant=paths[orientation][step];
    horizontal=2*horizontal+(quadrant>>1);
    vertical=2*vertical+(quadrant&1);
    orientation^=[1,0,0,3][step];
    scale*=2;
  }
  if(bit!==stop)return null;
  const project=t=>{
    const s=(t+0.5)/scale;
    return s>=0.5?(4*s*s-1)/3:(1-4*(1-s)*(1-s))/3;
  };
  const a=project(horizontal),b=project(vertical);
  const [x,y,z]=[[1,a,b],[-a,1,b],[-a,-b,1],[-1,-b,-a],[b,-1,-a],[b,a,-1]][face];
  const result=point(Math.atan2(z,Math.hypot(x,y))*180/Math.PI,Math.atan2(y,x)*180/Math.PI);
  return result?{...result,approximate:true}:null;
}

// Only short links and feature IDs can enter over the network; never fetch the
// client's long URL or any host chosen by a page.
const canonical=/^https:\/\/www\.google\.com\/maps\/place\/data=!1s0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16}$/i;
const base='https://www.google.com', previewPath='/maps/preview/place';
function safePage(target) {
 const url=new URL(target.url);
 const fallback=base+'/maps/place/data=!1s'+target.id;
 if(url.origin!==base||url.username||url.password||url.port||
    !/^\/maps\/place\/(?:[^/]+\/)?data=![^/]+$/.test(url.pathname)||
    /%2f|%5c|%00/i.test(url.pathname))return fallback;
 const page=base+url.pathname;
 return jiguinMapInput.mapURL(page)?.id===target.id?page:fallback;
}
function entities(s){
 return s.replace(/&(?:amp|quot|apos|lt|gt|#\d{1,6}|#x[a-f0-9]{1,6});/gi,chunk=>{
   const key=chunk.slice(1,-1).toLowerCase();
   const symbols={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'};
   if(symbols[key])return symbols[key];
   const code=key.startsWith('#x')?parseInt(key.slice(2),16):Number(key.slice(1));
   return code>31&&code<=0x10ffff?String.fromCodePoint(code):'';
 });
}
function declaredLookup(html,id){
 const head=html.split(/<\/head\s*>/i,1)[0];
 for(const tag of head.matchAll(/<link\b[^>]{1,16384}>/gi)){
   const attributes={};
   for(const field of tag[0].matchAll(/\s(href|rel|as)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/gi)){
     attributes[field[1].toLowerCase()]=entities(field[2]??field[3]??field[4]);
   }
   if(!attributes.href||attributes.rel&&!/\bpreload\b/i.test(attributes.rel)||attributes.as&&attributes.as.toLowerCase()!=='fetch')continue;
   let url;
   try{url=new URL(attributes.href,base)}catch{continue}
   if(url.origin!==base||url.username||url.password||url.port||url.pathname!==previewPath||url.hash||url.searchParams.getAll('pb').length!==1)continue;
   const pb=url.searchParams.get('pb').replace(/%3A/gi,':').toLowerCase();
   const ids=[...pb.matchAll(/!1s(0x[a-f0-9]+:0x[a-f0-9]+)(?=!|$)/g)];
   if(ids.length&&ids.every(m=>m[1]===id))return url.href;
 }
 return null;
}
function placeRecord(data,id) {
 let record;
 try{record=JSON.parse(data.trimStart().replace(/^\)\]\}'\s*/,''))?.[6]}catch{return null}
 if(!Array.isArray(record)||typeof record[10]!=='string'||record[10].toLowerCase()!==id)return null;
 const position=record[9];
 // Some place records wrap decimal numbers in JSON strings. Exclude empty
 // strings, booleans, objects, and non-decimal values before conversion.
 function decimal(value){
   if(typeof value==='number')return value;
   if(typeof value==='string'&&/^[+-]?\d{1,3}(?:\.\d{1,18})?$/.test(value.trim()))return Number(value);
   return NaN;
 }
 if(!Array.isArray(position))return null;
 const pin=point(decimal(position[2]),decimal(position[3]));
 if(!pin)return null;
 const placeId=record[78];
 if(typeof placeId==='string'&&/^ChIJ[\w-]{15,100}$/.test(placeId))pin.placeId=placeId;
 const raw=[pin.lat,pin.lng];
 const codes=[record[243],record[88]?.[2]?.[1],record[183]?.[1]?.[6]].filter(s=>typeof s==='string'&&/^[A-Z]{2}$/.test(s));
 const area=jiguinDatum.region(raw);
 if(area==='outside'||codes.length&&codes.every(s=>s!=='CN'))return pin;
 // The cell is only a consistency check. It is never the stored position.
 const cell=cellSuggestion(id);
 const close=cell&&Math.hypot(cell.lat-pin.lat,(cell.lng-pin.lng)*Math.cos(pin.lat*Math.PI/180))<.0003;
 const candidate=jiguinDatum.inverse(raw);
 if(area==='mainland'&&codes.includes('CN')&&codes.every(s=>s==='CN')&&close&&
    pin.placeId&&jiguinDatum.region(candidate)==='mainland'){
   return {...pin,lat:candidate[0],lng:candidate[1],googleRaw:raw,datum:'WGS84',converted:true};
 }
 return {...pin,approximate:true,datum:'review'};

}
function denied(url){
 return ['consent.google.com','accounts.google.com','sorry.google.com'].includes(url.hostname)||
    /^\/(?:sorry|consent|accounts|signin|recaptcha)(?:\/|$)/i.test(url.pathname);
}
async function lookup(link){
 const ctl=new AbortController();
 const timer=setTimeout(()=>ctl.abort(),14500);
 const seen=new Set(), steps=[];
 let stop='';
 function deny(reason){
   stop=reason;
   throw Error('blocked');
 }
 async function request(url,step,method='GET'){
   const key=method+' '+url;
   if(ctl.signal.aborted||seen.size>=9||seen.has(key))throw Error('limit');
   seen.add(key);
   steps.push(step);
   const res=await fetch(url,{method,credentials:'omit',redirect:'manual',signal:ctl.signal});
   if(method==='HEAD'||res.status!==200||step==='short-get'){
     const dest=res.headers.get('location');
     if(res.body)await res.body.cancel();
     if([401,403,407,429,451].includes(res.status))deny('http-'+res.status);
     if([301,302,303,307,308].includes(res.status)){
       if(!dest)throw Error('moved');
       const next=new URL(dest,url);
       if(denied(next))deny(next.hostname==='sorry.google.com'||/^\/sorry(?:\/|$)/i.test(next.pathname)?'challenge':'consent-or-login');
       return {next:next.href};
     }
     if(step==='short-head'&&[405,501].includes(res.status)){
       // HEAD is unsupported by some shorteners. Only in this case try GET.
       return request(url,'short-get');
     }
     if(step.startsWith('short-'))throw Error('short_'+res.status);
     if([204,400,404,410,422].includes(res.status))return {body:''};
     if(method==='HEAD'&&res.ok)return {body:''};
     throw Error('upstream');
   }
   const body=await boundedText(res,2500000);
   if(/^\s*</.test(body)&&/before you continue|<form\b[^>]*(?:consent\.google|\/sorry|recaptcha)|unusual traffic|g-recaptcha|id="captcha-form"|자동화된 요청/i.test(body))deny('interstitial');
   return {body};
 }
 async function expand(){
   let t=jiguinMapInput.mapURL(link);
   // Follow up to five trusted hops. Direct client IDs skip expansion.
   for(let hop=0;hop<5;hop++){
     if(!t||t.consent)return null;
     if(t.short){
       const result=await request(t.short,'short-head','HEAD');
       t=jiguinMapInput.mapURL(result.next);
       continue;
     }
     if(t.pin)return t;
     // Only follow a Maps place page supplied by the shortener, without tracking.
     // A page redirect may contain the marker omitted by the first hop.
     if(t.id&&hop>0){
       const page=safePage(t);
       const current=new URL(t.url);
       if(page!==current.origin+current.pathname)return t;
       const {next}=await request(page,'place-head','HEAD');
       if(!next)return t;
       const moved=jiguinMapInput.mapURL(next);
       if(!moved||moved.consent||new URL(moved.url).origin!==base||moved.id!==t.id)return null;
       if(moved.pin)return moved.source==='marker'?moved:null;
       if(safePage(moved)===page)return moved;
       t=moved;
       continue;
     }
     if(t.id||t.center||t.search)return t;
     const page=new URL(t.url);
     if(page.origin!==base||!/^\/maps\/(?:place|search)\/?$/.test(page.pathname))return null;
     const result=await request(base+page.pathname,'expand-head','HEAD');
     if(!result.next)return t;
     t=jiguinMapInput.mapURL(result.next);
   }
   return t?.short||t?.consent?null:t;
 }
 function output(pin,source){
   if(['marker','coordinate','destination'].includes(source)&&jiguinDatum.region([pin.lat,pin.lng])!=='outside'){
     pin={...pin,approximate:true,datum:'review'};
   }
   return {...pin,source,steps:steps.join(','),stop};
 }
 try{
   const target=await expand();
   if(!target)return output({},'none');
   if(target.pin)return output(point(...target.pin),target.source);
   if(!target.id){
     if(target.center)return output({...point(...target.center),approximate:true},'viewport');
     return output({suggestion:target.search},'none');
   }
   const id=target.id;
   let reason='empty';
   const simple=base+previewPath+'?authuser=0&pb=!1m1!1s'+id;
   async function byId(){
     const result=await request(simple,'id');
     if(result.next)throw Error('moved');
     const pin=placeRecord(result.body,id);
     return pin&&output(pin,'id-lookup');
   }
   async function byPage(){
     let url=safePage(target);
     for(let n=0;n<4;n++){
       const result=await request(url,'page');
       if(result.next){
         const next=jiguinMapInput.mapURL(result.next);
         if(!next||next.consent||next.id!==id||new URL(next.url).origin!==base)throw Error('moved');
         if(next.pin&&next.source==='marker')return output(point(...next.pin),'marker');
         const page=safePage(next);
         if(page===url)throw Error('moved');
         url=page;
         continue;
       }
       const dataURL=declaredLookup(result.body,id);
       if(!dataURL||seen.has('GET '+dataURL))return null;
       const data=await request(dataURL,'preload');
       if(data.next)throw Error('moved');
       const pin=placeRecord(data.body,id);
       return pin&&output(pin,'page-preload');
     }
     return null;
   }
   // When expansion yields no marker, use a matching place record.
   // Misses can use the page's declared place data. Never retry denials.
   try{
     const pin=await byId()||await byPage();
     if(pin)return pin;
   }catch(e){
     reason=ctl.signal.aborted?'timeout':e.message==='blocked'?'blocked':e.message==='moved'?'redirect':'unavailable';
   }
   if(!stop&&reason!=='empty')stop=reason;
   const cell=cellSuggestion(id);
   if(cell)return output(cell,'cell-'+reason);
   if(target.center)return output({...point(...target.center),approximate:true},'viewport-'+reason);
   return output({suggestion:stop?undefined:target.search},'none');
 }catch(err){
   if(!stop)stop=ctl.signal.aborted?'timeout':/^short_\d{3}$/.test(err.message)?err.message:'unavailable';
   return output({},'none');
 }finally{clearTimeout(timer)}
}
// Resolve only the validated AMap short host. A Location header carries
// the selected point. Its destination is parsed as text, never fetched.
async function lookupAmap(link){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),11500);
  const attempts=[];
  try{
    for(const method of ['HEAD','GET']){
      attempts.push('amap-'+method.toLowerCase());
      const r=await fetch(link,{method,signal:ctl.signal,redirect:'manual',credentials:'omit',
        headers:{Accept:'text/html'}});
      const loc=r.headers.get('Location');
      if(r.body)r.body.cancel().catch(()=>{});
      if(method==='HEAD'&&(r.status===405||r.status===501||r.status===200&&!loc))continue;
      const steps=attempts.join(',');
      if([301,302,303,307,308].includes(r.status)&&loc){
        const pin=jiguinAmap.fromURL(loc);
        if(pin?.source)return {...pin,steps};
        return {source:'none',steps};
      }
      return {source:'none',steps,stop:r.status===429||r.status===403||r.status>=500?'http-'+r.status:''};
    }
  }finally{clearTimeout(timer)}
}
export default {async fetch(request) {
  const url=new URL(request.url);
  const headers={'X-Pin-Resolver':'direct-id-first','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'};
  function answer(status,obj){
    return new Response(obj?JSON.stringify(obj):null,{status,headers:{...headers,'Content-Type':'application/json;charset=UTF-8'}});
  }
  if(request.method==='GET'&&url.pathname==='/')return new Response('지구인 · 지도 링크 변환\n지구인에서 Google 지도 공유 링크를 넣고 찾기를 누르세요.\n장소를 확인하지 못하면 추정 위치로 표시합니다. 핀을 확인한 뒤 이 위치 사용을 눌러 주세요.',{headers:{...headers,'Content-Type':'text/plain;charset=UTF-8'}});
  const amap=url.pathname==='/v2/amap';
  if(amap)headers['X-Pin-Resolver']='amap-share';
  if((!amap&&url.pathname!=='/v2/pin')||url.search)return answer(404,{error:'not_found'});
  const origin=request.headers.get('Origin');
  if(!apps.has(origin))return answer(403,{error:'origin'});
  headers['Access-Control-Allow-Origin']=origin;
  headers['Access-Control-Allow-Methods']='POST, OPTIONS';
  headers['Access-Control-Allow-Headers']='Content-Type';
  headers['Access-Control-Expose-Headers']='X-Pin-Steps, X-Pin-Stop, X-Pin-Source';
  if(request.method==='OPTIONS')return answer(204);
  if(request.method!=='POST')return answer(405,{error:'method'});
  if(!/^text\/plain(?:;|$)/i.test(request.headers.get('Content-Type')||''))return answer(415,{error:'format'});
  let link;
  try{link=await boundedText(request,170)}catch{return answer(400,{error:'input'})}
  if(!amap)link=link.replace(/\?g_st=[a-zA-Z0-9_-]{1,20}$/,'');
  if((amap?!jiguinAmap.canonical.test(link):!jiguinMapInput.shortPattern.test(link)&&!canonical.test(link))||/[\r\n]/.test(link))return answer(400,{error:'input'});
  // Best-effort per-isolate burst control. No caller identifiers are stored.
  const m=Math.floor(Date.now()/60000);
  if(minute!==m){minute=m;used=0}
  if(!active.has(link)){
    if(active.size>=4||used>=45)return answer(429,{error:'busy'});
    used++;
    active.set(link,(amap?lookupAmap(link):lookup(link)).finally(()=>active.delete(link)));
  }
  try{
    const pin=await active.get(link);
    if(!pin)return answer(422,{error:'no_pin'});
    const {source,steps,stop,...coords}=pin;
    headers['X-Pin-Steps']=steps;
    if(stop)headers['X-Pin-Stop']=stop;
    headers['X-Pin-Source']=source;
    if(source==='none'){
      if(stop)return answer(502,{error:'lookup_stopped'});
      return answer(422,pin.suggestion?{error:'search',search:pin.suggestion}:{error:'no_pin'});
    }
    return answer(200,coords);
  }catch(err){
    const code=/^(short_\d{3})$/.test(err.message)?err.message:
      err.name==='AbortError'?'timeout':err.name==='TypeError'?'fetch_error':'read_error';
    return answer(502,{error:code})
  }
}};
