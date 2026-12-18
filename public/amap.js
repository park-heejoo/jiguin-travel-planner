// Shared between the local editor and the short-link worker. Only return
// sanitized links or numeric points. Never forward a share caption or token.
globalThis.jiguinAmap=(()=>{
 const canonical=/^https:\/\/surl\.amap\.com\/[a-zA-Z0-9_-]{4,80}$/;
 function point(lat,lng,datum,source){
  if(![lat,lng].every(n=>typeof n==='number'?Number.isFinite(n):typeof n==='string'&&/^-?\d{1,3}(?:\.\d{1,20})?$/.test(n)))return null;
  if(Math.abs(+lat)>85.051129||Math.abs(+lng)>180||(!+lat&&!+lng))return null;
  if(!['GCJ02','WGS84'].includes(datum)||!['amap-poi','amap-marker','amap-point'].includes(source))return null;
  return {provider:'amap',lat:+lat,lng:+lng,datum,source};
 }
 // The wb payload uses latitude first. URI markers use longitude first.
 function fromURL(raw){
  if(!raw||raw.length>16384||/[\s\\]/.test(raw)||!/^https?:\/\/(?:surl|wb|uri)\.amap\.com\//i.test(raw))return null;
  let u;
  try{u=new URL(raw)}catch{return null}
  if(u.port||u.username||u.password)return null;
  if(u.hostname==='surl.amap.com'){
   const short='https://surl.amap.com'+u.pathname.replace(/\/$/,'');
   return canonical.test(short)?{provider:'amap',short}:null;
  }
  const a=u.searchParams;
  if(['r','route','from','to','via','waypoints','destination'].some(k=>a.has(k)))return null;
  if(['p','q','position'].reduce((n,k)=>n+a.getAll(k).length,0)!==1||a.getAll('coordinate').length>1)return null;
  const cs=(a.get('coordinate')??'gaode').toLowerCase();
  const datum=cs==='gaode'?'GCJ02':cs==='wgs84'?'WGS84':null;
  if(u.hostname==='wb.amap.com'&&u.pathname==='/'){
   if(a.has('p')){
    const [id,lat,lng]=a.get('p').split(',',3);
    if(!/^[a-zA-Z0-9_-]{3,48}$/.test(id))return null;
    return point(lat,lng,datum,'amap-poi');
   }
   if(a.has('q')){
    const [lat,lng]=a.get('q').split(',',2);
    return point(lat,lng,datum,'amap-point');
   }
  }
  if(u.hostname==='uri.amap.com'&&/^\/marker\/?$/.test(u.pathname)&&a.has('position')){
   const parts=a.get('position').split(',');
   return parts.length===2?point(parts[1],parts[0],datum,'amap-marker'):null;
  }
  return null;
 }
 function looksLike(value){return /(?:^|[./\s])amap\.com(?:[/?#: ]|$)/i.test(value)}
 function parse(input){
  const t=String(input||'').trim();
  if(!t||t.length>16384||!looksLike(t)||(t.match(/https?:\/\//gi)||[]).length>1)return null;
  // HTML search fields collapse newlines in a pasted multi-line share.
  const urls=t.match(/(?:https?:\/\/)?(?:surl|wb|uri)\.amap\.com\/[^\s<>"'【】]+/ig);
  if(!urls||urls.length!==1)return null;
  const offset=t.indexOf(urls[0]);
  if(offset&&/[a-z0-9_.\/@%+-]/i.test(t[offset-1])&&!/^https?:/i.test(urls[0]))return null;
  if(offset&&/https?:\/\//i.test(t.slice(0,offset)))return null;
  let s=urls[0].replace(/[)）\]〉》。，、,！!;；.]+$/,'');
  return fromURL(/^https?:/i.test(s)?s:'https://'+s);
 }
 return {canonical,point,parse,fromURL,looksLike};
})();
