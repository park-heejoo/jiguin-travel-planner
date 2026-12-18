import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code = readFileSync(new URL('../public/location.js',import.meta.url),'utf8');
function geo(fetch){
  const scope = {fetch, URL, DOMException, dlog:{addEventListener(){}},
    hasPoint:({xy})=>xy.every(Number.isFinite)&&Math.abs(xy[0])<=85&&Math.abs(xy[1])<=180};
  for (const file of ['mainland.js', 'amap.js']) {
    vm.runInNewContext(readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),scope);
  }
  vm.runInNewContext(code,scope);
  return scope;
}
test('Map URLs use the selected POI, not the viewport center',()=>{
  const {readPosition} = geo();
  const url='https://www.google.com/maps/place/Test/@33,124,17z';
  assert.equal(readPosition(url),null);
  assert.equal(readPosition('https://maps.app.goo.gl/short'),null);
  assert.deepEqual(Array.from(readPosition(url+'/data=!3d35.21!4d128.88')),[35.21,128.88]);
  assert.equal(readPosition(url+'/data=!3d35!4d128!3d37!4d126'),null);
});
const example='示例省春天市东区和平路８８号３楼';
test('Chinese pasted addresses retain the original, then split city, district, street and number',()=>{
  const {addressQueries}=geo();
  assert.deepEqual(Array.from(addressQueries(example)),[example,'春天市 东区 和平路 88','春天市 和平路']);
  assert.deepEqual(Array.from(addressQueries('Beispiel Haus')),['Beispiel Haus']);
  assert.deepEqual(Array.from(addressQueries('80 Spring Rd, Bei Qu, Testville, North, 중국 100000')),
    ['80 Spring Rd, Bei Qu, Testville, North, 중국 100000','80 Spring Road, Bei, Testville, North, China','80 Spring Road, Testville']);
});
const point=properties=>({properties:{countrycode:'CN',city:'春天市',street:'和平路',...properties},geometry:{coordinates:[118,29]}});
function fixture(byRequest){
  const queries=[];
  const api=geo(async u=>{
    assert.equal(u.searchParams.get('countrycode'),'CN');
    queries.push(u.searchParams.get('q'));
    return {ok:true,json:async()=>({features:byRequest[queries.length-1]||[]})};
  });
  const run=()=>api.photonLookup(example,new AbortController().signal);
  return {queries,run};
}
test('A road match triggers another lookup, a matching house is preferred',async()=>{
  const {queries,run}=fixture([[point({osm_key:'highway'})],[point({name:'Hotel',housenumber:'88号'})]]);
  const items=await run();
  assert.equal(queries.length,2);
  assert.equal(items.length,1);
  assert.equal(items[0].name,'Hotel');
  assert.ok(!items[0].nearby);
});
test('A wrong number or city and a street centroid only open a map preview',async()=>{
  for(const item of [{housenumber:8},{city:'别的市',housenumber:88},{type:'street',housenumber:'88'}]){
    const {queries,run}=fixture([[point(item)]]);
    const items=await run();
    assert.equal(items[0].nearby,true);
    assert.equal(queries.length,3);
  }
});
test('Stop an abandoned request before its next retry',async()=>{
  const controller=new AbortController();
  let calls=0;
  const api=geo(async()=>{calls++;controller.abort();return {ok:true,json:async()=>({features:[]})}});
  await assert.rejects(api.photonLookup(example,controller.signal),{name:'AbortError'});
  assert.equal(calls,1);
});

