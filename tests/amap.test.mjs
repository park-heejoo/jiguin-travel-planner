import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker from '../build/worker.mjs';
const amap=globalThis.jiguinAmap;
const file=readFileSync(new URL('../public/location.js',import.meta.url),'utf8');
const resolve=Function('navigator','sharePinEndpoint',file.slice(file.indexOf('async function getAmapPin('),file.indexOf('async function getSharedPin('))+';return getAmapPin')({onLine:true},'https://app.invalid/v2/pin');
const link='https://surl.amap.com/ABC123xy';
const poi='https://wb.amap.com/?p=Bx1234%2C35.543210987%2C110.412345678%2CExample%2CStreet&commonBizInfo=private';
const marker='https://uri.amap.com/marker?position=110.412345678,35.543210987';
const raw=[35.543210987,110.412345678],expected=[35.5433141,110.4067414];
const url='https://local.invalid/v2/amap',origin='https://demo-jiguin.web.app';
const req=(body=link,orig=origin,m='POST',u=url)=>new Request(u,{method:m,headers:{Origin:orig},body});
const request=async(fn,cb)=>{
  const prior=globalThis.fetch;
  try{globalThis.fetch=fn;return await cb()}finally{globalThis.fetch=prior}
};
const next=location=>new Response(null,{status:302,headers:{Location:location}});
for(const [i,s] of [link,link+'?tracking=abc','【高德地图】 单个地点\n上海\n'+link+'。','示例餐厅(南门入口步行130米)'+link,'分享：'+link+' 复制链接',link.replace('https:','http:')].entries()){
 test('only send canonical short URL '+i,()=>assert.deepEqual(amap.parse(s),{provider:'amap',short:link}));
}
for(const [i,s] of ['https://surl.amap.com.example.com/ABCDE',link+'/more',link+' '+link,link+' https://maps.app.goo.gl/TestLink','https://example.org/path?l='+link,
 'https://wb.amap.com/?r=31,120,origin,32,122,destination','https://uri.amap.com/marker?position=14,20,25',marker+'&coordinate=bad',marker+'&position=13,23',
 'https://wb.amap.com/?p=abc,95,22','https://wb.amap.com/?p=abc,,22','https://wb.amap.com/?p=abc,91,30&userRelationToken=test',poi+'&r=10,11',poi+'&q=31,120',
 'https://wb.amap.com/?center=35,120','https://wb.amap.com/?q=0,0','https://surl.amap.com@foo.test/ABC1234','https://surl.amap.com:8080/ABC1234','https://uri.amap.com/marker?position=120,NaN'].entries()){
 test('unsupported or ambiguous AMap text '+i,()=>assert.equal(amap.parse(s),null));
}
for(const s of [marker,poi,poi.replace('https:','http:')]){
 test('marker and wb resolve consistently '+s.slice(0,14),async()=>{
  const input=amap.parse(s);
  assert.deepEqual([input.lat,input.lng],raw);
  assert.deepEqual(await resolve(input),{xy:expected});
 });
}
test('explicit GPS remains unchanged',async()=>assert.deepEqual((await resolve(amap.parse(marker+'&coordinate=wgs84'))).xy,[35.543211,110.4123457]));
for(const [name,lng,lat] of [['Hong Kong',114.17,22.31],['Macau',113.544,22.196],['Taiwan',121.565,25.033],['Tokyo',139.72,35.74]]){
 test('keep '+name,async()=>assert.deepEqual((await resolve(amap.parse('https://uri.amap.com/marker?position='+lng+','+lat))).xy,[lat,lng]));
}
test('uncertain point requires review',async()=>{
 const point=await resolve(amap.parse('http://wb.amap.com/?q=35.543210987,110.412345678,Hotel,000000'));
 assert.equal(point.approximate,true);assert.deepEqual(point.alternative,expected);assert.deepEqual(point.xy,[35.543211,110.4123457]);
});
test('site accepts only known app origins and a single sanitized short URI',async()=>{
 await request(()=>assert.fail('unexpected fetch'),async()=>{
  for(const input of [link+'?q=token',marker,poi,link+'\n',link+'/../path','https://other.test/',link+' '.repeat(200),'https://maps.app.goo.gl/abcd']){
   assert.equal((await worker.fetch(req(input))).status,400);
  }
  assert.equal((await worker.fetch(req(link,'https://example.org'))).status,403);
  assert.equal((await worker.fetch(new Request(url,{method:'OPTIONS',headers:{Origin:origin}}))).status,204);
  assert.equal((await worker.fetch(req(link,origin,'POST','https://local.invalid/v2/pin'))).status,400);
 });
});
test('site accepts valid POI redirect and returns coordinates alone',async()=>{
 let n=0;
 await request((target,o)=>{assert.equal(++n,1);assert.equal(target,link);assert.equal(o.method,'HEAD');assert.equal(o.redirect,'manual');return next(poi)},async()=>{
   const r=await worker.fetch(req());assert.equal(r.status,200);assert.equal(r.headers.get('x-pin-source'),'amap-poi');assert.equal(r.headers.get('access-control-allow-origin'),origin);
   const data=await r.json();
   assert.deepEqual(data,{provider:'amap',lat:raw[0],lng:raw[1],datum:'GCJ02'});
   await request(()=>Response.json(data,{headers:r.headers}),async()=>assert.deepEqual(await resolve(amap.parse(link)),{xy:expected}));
 });
});
test('HEAD unsupported can use GET once',async()=>{
 const seen=[];
 await request((u,o)=>{seen.push(o.method);assert.equal(u,link);return o.method==='HEAD'?new Response(null,{status:405}):next(poi)},async()=>assert.equal((await worker.fetch(req())).status,200));
 assert.deepEqual(seen,['HEAD','GET']);
});
for(const [i,location] of ['https://example.org/?p=abc,36,120',link,'https://wb.amap.com/?r=31,120,A,32,122,B','https://wb.amap.com/?q=not-a-point','http://wb.amap.com@invalid.test/?p=abc,36,120'].entries()){
 test('no redirect follow '+i,async()=>{
  let n=0;
  await request(()=>{n++;return next(location)},async()=>assert.equal((await worker.fetch(req())).status,422));assert.equal(n,1);
 });
}
test('no retry after upstream refusal',async()=>{
 let n=0;
 await request(()=>{n++;return new Response(null,{status:403})},async()=>assert.equal((await worker.fetch(req())).status,502));
 assert.equal(n,1);
});
test('ignore response without tested provenance',async()=>{
 for(const data of [{lat:30,lng:120},{provider:'amap',lat:30,lng:120,datum:'invalid'},{provider:'amap',lat:30,lng:120,datum:'GCJ02',approximate:true}]){
   await request(()=>Response.json(data,{headers:{'x-pin-source':'amap-poi'}}),()=>assert.rejects(resolve(amap.parse(link)),/422/));
 }
});
