import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from '../resolver/direct.mjs';

const raw=[33.9153402,114.4425933], wgs=[33.9166179,114.4367827];
const id='0x35d123456789abcd:0x1111111111111111';
const placeId='ChIJExampleSyntheticPlace01';
const src=readFileSync(new URL('../public/location.js',import.meta.url),'utf8');
const {readPosition,googlePlaceURL,cleanShareURL}=Function(
 src.slice(src.indexOf('const jiguinMapInput='),src.indexOf('function shareNote('))+
 src.slice(src.indexOf('function readPosition('),src.indexOf('function chineseAddress('))+
 ';return {readPosition,googlePlaceURL,cleanShareURL}')();
for(const [name,xy] of Object.entries({
 Taipei:[25.033,121.5654],Kinmen:[24.432,118.318],HongKong:[22.3193,114.1694],Macau:[22.1987,113.5439],
 Seoul:[37.566,126.978],Hanoi:[21.028,105.834],Tokyo:[35.68,139.69],
 Cordoba:[37.89,-4.76],Ulaanbaatar:[47.918,106.917],Kathmandu:[27.717,85.324],Singapore:[1.35,103.82]
})){
 test(name+' stays outside automatic correction',()=>{
  assert.notEqual(jiguinDatum.region(xy),'mainland');
  assert.deepEqual(readPosition('https://www.google.com/maps/?q='+xy.join(',')),xy);
 });
}
for(const [name,xy] of Object.entries({Beijing:[39.9042,116.4074],Shanghai:[31.23,121.47],Chengdu:[30.57,104.06],InlandFixture:raw,Hainan:[19.1,109.6]})){
 test(name+' uses mainland polygon and preserves manual GPS',()=>{
  assert.equal(jiguinDatum.region(xy),'mainland');
  assert.deepEqual(readPosition(xy.join(',')),xy);
  assert.equal(cleanShareURL(xy.join(',')),'');
 });
}
test('mainland long pin keeps original Google coordinates without review',()=>{
 const url='https://www.google.com/maps/place/Shop/data=!3d'+raw[0]+'!4d'+raw[1];
 assert.deepEqual(readPosition(url),raw);
 assert.equal(cleanShareURL(url),'');
 assert.deepEqual(readPosition(wgs.join(',')),wgs);
});
test('open by ID and original coordinates, ignore untrusted reference',()=>{
 const u=new URL(googlePlaceURL(raw.join(',')+'|'+placeId,wgs));
 assert.equal(u.searchParams.get('query_place_id'),placeId);
 assert.equal(u.searchParams.get('query'),raw.join(','));
 assert.equal(new URL(googlePlaceURL('javascript:alert(1)',wgs)).origin,'https://www.google.com');
});
async function lookup(xy,country,other,recordId=id){
 const data=[];const p=data[6]=[];
 p[9]=[null,null,...xy];p[10]=recordId;p[78]=placeId;p[243]=country;p[88]=[null,null,[null,other]];
 const before=globalThis.fetch;
 try{
  globalThis.fetch=async url=>{
   assert.equal(new URL(url).origin,'https://www.google.com');
   return Response.json(data);
  };
  const result=await worker.fetch(new Request('https://local.invalid/v2/pin',{method:'POST',headers:{Origin:'https://demo-jiguin.web.app'},body:'https://www.google.com/maps/place/data=!1s'+id}));
  return result.json();
 }finally{globalThis.fetch=before}
}
test('matched mainland record returns corrected pin with original reference',async()=>{
 const result=await lookup(raw,'CN','CN');
 assert.deepEqual([result.lat,result.lng],wgs);
 assert.deepEqual(result.googleRaw,raw);
 assert.equal(result.placeId,placeId);
 assert.equal(result.datum,'WGS84');
});
for(const [why,xy,country,other] of [['missing country',raw],['conflicting country',raw,'CN','HK'],['already corrected',wgs,'CN','CN']]){
 test(why+' cannot silently apply correction',async()=>{
  const result=await lookup(xy,country,other);
  assert.deepEqual([result.lat,result.lng],xy);
  assert.equal(result.approximate,true);
  assert.equal(result.datum,'review');
 });
}
test('different ID cannot return the expected Google reference',async()=>{
 const r=await lookup(raw,'CN','CN','0x1:0x2');
 assert.equal(r.placeId,undefined);
 assert.notEqual(r.converted,true);
});

const itinerary=readFileSync(new URL('../public/flight-itinerary.js',import.meta.url),'utf8');
const types=Function(readFileSync(new URL('../public/data.js',import.meta.url),'utf8')+';return VISIT_TYPES')();
const flights=Function('VISIT_TYPES','JIGUIN_AIRPORTS','JIGUIN_AIRPORT_KO','KIND','PLACES','insertStop',
 itinerary+';return flightItinerary')(types,{},{},{stay:['stay','Bed'],rail:['rail','Train']},{},(d,id,time)=>d.stops.push([id,time]));
for(const kind of ['stay','rail']){
 test(kind+' keeps correct original reference for both generated stops',()=>{
  const trip={custom:{},bookings:[],days:[{stops:[]},{stops:[]}],saved:[]};
  const ref=raw.join(',')+'|'+placeId;
  const b={kind,id:'test',from:'Hotel',to:'Station',day:0,until:1,at:'08:00',end:'10:00',
   fromLat:wgs[0],fromLon:wgs[1],fromGoogleRef:ref,toLat:31.2,toLon:121.4,toGoogleRef:'31.2,121.4|'};
  flights.attach(trip,b);
  assert.equal(b.point.length,2);
  const [a,z]=b.point.map(id=>trip.custom[id]);
  assert.equal(a.googleRef,ref);
  assert.deepEqual(a.xy,wgs);
  assert.equal(z.googleRef,kind==='stay'?ref:b.toGoogleRef);
  assert.deepEqual(z.xy,kind==='stay'?wgs:[31.2,121.4]);
  const changed={...b,fromLat:25,fromLon:121};
  delete changed.fromGoogleRef;
  flights.attach(trip,changed,b);
  const moved=trip.custom[changed.point[0]];
  assert.deepEqual(moved.xy,[25,121]);
  assert.equal(moved.googleRef,undefined);
 });
}

test('border pin gets a preview instead of an exact result',()=>{
 const xy=[40.125,124.386];
 assert.equal(jiguinDatum.region(xy),'border');
 assert.equal(jiguinDatum.review(xy).approximate,true);
});
test('a non-mainland country code prevents correction despite inconsistent coordinates',async()=>{
 for(const country of ['HK','MO','TW','JP','KR']){
  const result=await lookup(raw,country,country);
  assert.deepEqual([result.lat,result.lng],raw);
  assert.notEqual(result.converted,true);
 }
});
