// Link-only adapter. The only outbound service is Maps2Location's converter.
// No accounts, persistent storage, logs of requests or general URL forwarding.
const apps = new Set(['https://demo-jiguin.web.app','https://demo-jiguin.firebaseapp.com']);
const share = /^https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/)[A-Za-z0-9_-]{5,100}$/;
const byId=/^https:\/\/www\.google\.com\/maps\/place\/data=!1s(0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16})$/i;
const active = new Map();
let minute = -1, used = 0;
function point(lat,lng) {
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>85.051129||Math.abs(lng)>180||(lat===0&&lng===0))return null;
  return {lat:+lat.toFixed(7),lng:+lng.toFixed(7)};
}
function extract(result,requested){
  if(typeof result?.url!=='string'||result.url.length>12000||result.approximate)return null;
  let u,path;
  try{u=new URL(result.url);path=decodeURIComponent(u.pathname)}catch{return null}
  if(!/^https?:$/.test(u.protocol)||u.port||u.username||u.password||
      !/^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2}|(?:com|co)\.[a-z]{2})$/.test(u.hostname))return null;
  if(!(/^\/maps(?:\/|$)/.test(path)||u.hostname.startsWith('maps.google.')&&path==='/'))return null;
  if(/\/dir(?:\/|$)|\/d\/|\/lists?\//i.test(path)||['saddr','daddr','origin','destination','waypoints'].some(x=>u.searchParams.has(x)))return null;
  const data=path+' '+(u.searchParams.get('data')||'');
  const pins=[...data.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?=[!\s/#?]|$)/gi)];
  if((data.match(/!(?:3d|4d)/gi)||[]).length!==2*pins.length)return null;
  // A place with only an identifier can be resolved by the upstream lookup.
  // Do not take the viewport, a text fallback, or a route for a point.
  const ids=[...data.matchAll(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/ig)].map(m=>m[1]);
  if(u.searchParams.getAll('ftid').length>1)return null;
  const ftid=u.searchParams.get('ftid');
  if(ftid&&/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(ftid))ids.push(ftid);
  const unique=new Set(ids.map(s=>s.toLowerCase()));
  if(unique.size>1||requested&&!unique.has(requested.toLowerCase()))return null;
  if(pins.length)return pins.length===1?point(+pins[0][1],+pins[0][2]):null;
  if(ids.length)return point(result.lat,result.lng);
  if(u.searchParams.has('query_place_id'))return null;
  const coords=[u.searchParams.get('q'),u.searchParams.get('query'),path.match(/\/maps\/(?:place|search)\/([^/]+)/)?.[1]]
    .filter(Boolean).map(v=>v.trim().match(/^(?:loc:)?(-?\d+(?:\.\d+)?)\s*,[+\s]*(-?\d+(?:\.\d+)?)$/i)).filter(Boolean);
  return coords.length===1?point(+coords[0][1],+coords[0][2]):null;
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
async function lookup(link){
  const requested=byId.exec(link)?.[1];
  if(!requested&&!share.test(link))throw Error('input');
  const url=new URL('https://maps2location.fyi/resolve.php');
  url.searchParams.set('url',link);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),14500);
  try{
    const response=await fetch(url.href,{method:'GET',redirect:'manual',signal:controller.signal,headers:{accept:'application/json'}});
    if(!response.ok)throw Error('upstream_'+response.status);
    if(!/^application\/json\b/i.test(response.headers.get('Content-Type')||''))throw Error('not_json');
    return extract(JSON.parse(await boundedText(response,20000)),requested);
  } finally {clearTimeout(timer)}
}
export default {async fetch(request) {
  const url=new URL(request.url);
  const headers={'X-Pin-Resolver':'maps2location-v1','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'};
  function answer(status,obj){
    return new Response(obj?JSON.stringify(obj):null,{status,headers:{...headers,'Content-Type':'application/json;charset=UTF-8'}});
  }
  if(request.method==='GET'&&url.pathname==='/')return new Response('지구인 · 지도 링크 변환\n지구인 위치 입력란에 Google 지도 또는 고덕지도 장소 링크를 붙여 넣고 찾기를 누르세요.\nGoogle 지도는 v2에서 직접 조회합니다. 이전 v1은 Maps2Location을 이용합니다.\n고덕지도는 장소 단축 링크만 조회합니다. 지도의 위치가 불확실할 때는 핀을 확인한 뒤 이 위치 사용을 누르세요.',{headers:{...headers,'Content-Type':'text/plain;charset=UTF-8'}});
  if(url.pathname!=='/v1/pin'||url.search)return answer(404,{error:'not_found'});
  const origin=request.headers.get('Origin');
  if(!apps.has(origin))return answer(403,{error:'origin'});
  headers['Access-Control-Allow-Origin']=origin;
  headers['Access-Control-Allow-Methods']='POST, OPTIONS';
  headers['Access-Control-Allow-Headers']='Content-Type';
  if(request.method==='OPTIONS')return answer(204);
  if(request.method!=='POST')return answer(405,{error:'method'});
  if(!/^text\/plain(?:;|$)/i.test(request.headers.get('Content-Type')||''))return answer(415,{error:'format'});
  let link;
  try{link=await boundedText(request,170)}catch{return answer(400,{error:'input'})}
  link=link.replace(/\?g_st=[A-Za-z0-9_-]{1,20}$/,'');
  if((!share.test(link)&&!byId.test(link))||/[\r\n]/.test(link))return answer(400,{error:'input'});
  // Best-effort per-isolate burst control. No caller identifiers are stored.
  const m=Math.floor(Date.now()/60000);
  if(minute!==m){minute=m;used=0}
  if(!active.has(link)){
    if(active.size>=4||used>=45)return answer(429,{error:'busy'});
    used++;
    active.set(link,lookup(link).finally(()=>active.delete(link)));
  }
  try{
    const pin=await active.get(link);
    return pin?answer(200,pin):answer(422,{error:'no_pin'});
  }catch(err){
    const code=/^(upstream_\d{3}|not_json)$/.test(err.message)?err.message:
      err.name==='AbortError'?'timeout':err.name==='TypeError'?'fetch_error':'read_error';
    return answer(502,{error:code})
  }
}};
