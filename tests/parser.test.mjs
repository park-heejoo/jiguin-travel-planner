import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const source=readFileSync(new URL('../public/location.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('const jiguinMapInput='),source.indexOf('function mapsLink('));
test('identical parser in direct resolver and app',()=>assert.ok(readFileSync(new URL('../resolver/direct.mjs',import.meta.url),'utf8').includes(code.trim())));
const {parse}=Function(code+';return jiguinMapInput')();
const root='https://www.google.com/maps';
const short='https://maps.app.goo.gl/TESTTESTTEST';
const id='0x6012345:0x11';
const a=[35.41,-139.51], dec=a.join(',');
const dms='35°24′36″N 139°30′36″W';
for(const [k,input] of Object.entries({
 plain:dec, heading:'내 가게\n'+dec, label:'loc:'+dec+'(Open)', dms,
 url:root+'/place/'+encodeURIComponent(dms), query:root+'/search/?api=1&query='+encodeURIComponent(dec),
 q:'maps.google.co.jp/?q='+dec, destination:root+'/dir/?api=1&origin=1,2&destination='+dec, 
 daddr:root+'?saddr=other&daddr='+dec, directions:root+'/dir/start/'+dec+'/@1,3,8z',
 marker:root+'/place/foo/@1,2,13z/data=!1s'+id+'!3d35.41!4d-139.51',
 markerparam:root+'?data=%213d35.41%214d-139.51',
 consent:'https://consent.google.com/m?continue='+encodeURIComponent(root+'?q='+dec),
 sharetext:'여행지\n도쿄\n'+root+'/search/'+dec,
})){
 test(k,()=>assert.deepEqual(parse(input)?.pin,a))
}
for(const key of ['ll','center','sll'])test(key,()=>assert.deepEqual(parse(root+'?'+key+'='+dec).center,a));
test('viewport',()=>assert.deepEqual(parse(root+'/@'+dec+',13z').center,a));
test('ftid lookup',()=>assert.equal(parse(root+'?ftid='+id).id,id));
test('label lookup',()=>assert.equal(parse(root+'/search/Teh+Tarik/').search,'Teh Tarik'));
test('short',()=>assert.equal(parse('label\n'+short+'?g_st=ac')?.short,short));
test('legacy',()=>assert.equal(parse('http://goo.gl/maps/goodtest')?.short,'https://goo.gl/maps/goodtest'));
test('direction text search',()=>assert.equal(parse(root+'/dir/1,2/Berlin/@1,3,12z').search,'Berlin'));
test('south',()=>assert.deepEqual(parse('10°00\'00"S 15°30\'00"E').pin,[-10,15.5]));
for(const [n,v] of [root+'/place/x/data=!3d95!4d4',root+'?ftid='+id+'&ftid='+id+'1',short+' '+short,'a\n31,120\n32,135','https://google.com.evil.org/maps/place/'+dec,'https://user@www.google.com/maps/search/'+dec,'https://consent.google.com/m?continue='+encodeURIComponent('https://example.org/place/'+dec),'35°64′10″N 13°30′35″W','-220,450',root+'/dir/?api=1&origin=70,80&destination_place_id=X&destination='+dec].entries())test('reject '+n,()=>assert.equal(parse(v),null))

test('feature ID outranks a coordinate query when there is no marker',()=>{
 const result=parse(root+'?ftid='+id+'&q='+dec);
 assert.equal(result.id,id);
 assert.equal(result.pin,undefined);
});
test('unsupported query place ID cannot silently save query coordinates',()=>
 assert.equal(parse(root+'?query_place_id=ChIJExample&query='+dec),null));
test('broken feature ID must not turn into an exact marker',()=>
 assert.equal(parse(root+'/place/Test/data=!1s0xwrong!3d10!4d15'),null));
const positionCode=source.slice(source.indexOf('function readPosition('),source.indexOf('function chineseAddress('));
const readPosition=Function(code+positionCode+';return readPosition')();
for(const link of ['https://google.com.example.org/maps/?q='+dec,'https://maps.app.goo.gl.invalid/maps/place/'+dec,
 'https://maps.example.org/?ll='+dec,root+'/@11,12,15z',root+'?center='+dec])
 test('no exact pin from '+link,()=>assert.equal(readPosition(link),null));

const getPin=source.slice(source.indexOf('async function getSharedPin('),source.indexOf('function pinProblem('));
const observed=JSON.parse(readFileSync(new URL('./observations.json',import.meta.url),'utf8'));
function simulate(direct,body,headers){
 const fetch=async()=>Response.json(body,{headers});
 const resolve=Function('directPins','fetch','navigator','sharePinEndpoint','hasPoint',
  getPin+';return getSharedPin')(direct,fetch,{onLine:true},'https://mock.invalid/',({xy})=>xy.every(Number.isFinite));
 return resolve('test',new AbortController().signal);
}
test('saved v1 coordinates pass through without a name',async()=>{
 const result=await simulate(false,observed.external);
 assert.deepEqual(result.xy,[observed.external.lat,observed.external.lng]);
 assert.equal(result.approximate,false);
});
test('saved v2 estimate and challenge remain tentative in the editor',async()=>{
 const result=await simulate(true,observed.direct,{'x-pin-steps':observed.observedDirectSteps.join(','),'x-pin-stop':observed.observedStop});
 assert.deepEqual(result.xy,[observed.direct.lat,observed.direct.lng]);
 assert.equal(result.approximate,true);
 assert.match(result.notice,/장소 ID 조회 중단/);
});
for(const source of ['viewport','cell-empty','unknown','']){
 test('v2 requires confirmation without verified provenance: '+source,async()=>{
  const result=await simulate(true,{lat:12,lng:34},{'x-pin-source':source});
  assert.equal(result.approximate,true);
 });
}
