import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
const path=new URL('../public/',import.meta.url);
const read=name=>readFileSync(new URL(name+'.js',path),'utf8');
const context=createContext({window:{},assert,console});
const run=code=>runInContext(code,context);
for(const name of ['data','validate-import','airport-data','airport-ko','flight-itinerary'])run(read(name));
run(read('actions').match(/function insertStop\([\s\S]*?\n}/)[0]);
run(`
let seq=0;
const countryOf=t=>t.country, uid=()=> 'airport'+(++seq),f=flightItinerary;
const make=()=>({id:'test',name:'오사카 · 후쿠오카',start:'2027-02-02',country:'JP',cities:'',custom:{},saved:[],bookings:[],days:Array.from({length:4},()=>({title:'',city:'',stops:[]}))});
const all=t=>t.days.flatMap(d=>d.stops);
function add(t,booking){
  const b={id:uid(),day:0,at:'10:15',from:'예약',...booking};
  f.attach(t,b);t.bookings.push(b);validateImport(t);
  return b;
}
function edit(t,b,patch){
  const next={...b,...patch,point:[]};
  f.attach(t,next,b);t.bookings[t.bookings.indexOf(b)]=next;validateImport(t);
  return next;
}
function del(t,b){
  f.remove(t,b);t.bookings.splice(t.bookings.indexOf(b),1);validateImport(t);
}
`);
const scenario=(name,code)=>test(name,()=>run(`(()=>{const t=make();${code}})()`));
scenario('all reservations create schedule with optional position and time',`
for(const kind of Object.keys(KIND)){
 const transport=kind==='flight'||kind==='rail';
 let b=add(t,{kind,from:transport?'인천':'큰 공연',to:transport?'후쿠오카':'',at:'',end:'',until:2});
 assert.equal(b.point.length,kind==='rail'||kind==='stay'?2:1);
 for(const id of b.point)assert.equal(!!t.custom[id].unlocated,kind!=='flight');
 assert.equal(t.days[kind==='flight'?2:0].stops.length,1);
 b=edit(t,b,{at:'23:05',end:'01:00',day:1,until:3});
 b=edit(t,b,{info:'memo'});
 assert.equal(t.days[kind==='flight'?3:1].stops.length,1);
 assert.equal(all(t).length,b.point.length);
 del(t,b);assert.equal(all(t).length,0);assert.equal(Object.keys(t.custom).length,0);
}`);
scenario('type switch and chronology',`
let b=add(t,{kind:'rail',from:'A역',to:'B역',at:'15:05',end:'16:30'});
let c=add(t,{kind:'stay',from:'호텔',until:0,at:'14:30',end:'16:45'});
assert.equal(all(t).map(s=>s[1]).join(),'14:30,15:05,16:30,16:45');
b=edit(t,b,{kind:'flight',from:'인천',to:'도쿄',at:'11:30',end:'14:35',subfrom:'ICN',until:1});
assert.equal(all(t).length,3);assert.equal(t.custom[b.point[0]].name,'도쿄');
b=edit(t,b,{kind:'entry',from:'수영장',day:0,at:'14:45',until:0});
assert.equal(all(t).map(s=>s[1]).join(),'14:30,14:45,16:45');
del(t,c);assert.equal(all(t).length,1);
del(t,b);assert.equal(all(t).length,0);
`);
scenario('legacy backup migration runs once and respects opt out',`
t.bookings.push({kind:'flight',id:'f1',from:'인천',subfrom:'ICN',to:'도쿄',day:0,at:'',end:'10:00',flightPlanRev:1,point:[]},
 {kind:'flight',id:'f2',from:'인천',to:'후쿠오카',day:0,at:'',airportMode:'off'},
 {kind:'tour',id:'t',from:'아침 투어',day:0,at:'11:00'},
 {kind:'stay',id:'hotel',from:'호텔',day:0,until:2,at:'18:00'},
 {kind:'rail',id:'train',from:'A역',to:'B역',day:1,at:'11:00'});
validateImport(t);
const other=JSON.parse(JSON.stringify(t));
assert.equal(f.repair(t),6);assert.equal(f.repair(t),0);validateImport(t);
f.repair(other);assert.equal(JSON.stringify(t),JSON.stringify(other));
assert.equal(t.custom[t.bookings[0].point[0]].name,'도쿄');
`);
scenario('original airport edits preserve times and manual stops',`
t.custom.own={name:'후쿠오카 공항',xy:[33.58,130.45],tag:'입국 공항'};t.days[0].stops.push(['own','12:20']);
let b=add(t,{kind:'flight',from:'인천',to:'후쿠오카',at:'11:00',end:'12:10'});
assert.equal(b.point[0],'own');assert.equal(t.days[0].stops[0][1],'12:20');
b=edit(t,b,{airportMode:'both',until:1});
assert.equal(all(t).length,3);del(t,b);assert.equal(all(t).length,1);
`);
scenario('explicit selected coordinate from an itinerary-only reference, real 0 coordinate, booking deletion respects manual changes',`
const a=add(t,{kind:'show',from:'A',fromLat:0,fromLon:122});
let b=add(t,{kind:'tour',from:'B',placeFrom:a.point[0],day:1});
const id=b.point[0],p=t.custom[id];
assert.equal(p.xy.join(),'0,122');
delete p.bookingOwner;p.note='preserve';p.xy=[35,128];
b=edit(t,b,{day:2,at:'17:00'});
assert.equal(t.days[2].stops[0].join(),id+',17:00');
assert.equal(p.xy.join(),'35,128');
b=edit(t,b,{placeFrom:'',fromLat:12,fromLon:9});
assert.equal(p.xy.join(),'12,9');del(t,b);del(t,a);
assert.equal(all(t).length,1);assert.equal(t.custom[id].note,'preserve');
`);
scenario('same location at different times, changes do not leak to other bookings',`
t.custom.venue={name:'만두',xy:[24,114]};t.saved.push('venue');
let a=add(t,{kind:'dining',from:'만두',placeFrom:'venue',at:'11:00'});
const b=add(t,{kind:'dining',from:'만두',placeFrom:'venue',at:'18:30'});
a=edit(t,a,{at:'16:00'});assert.equal(all(t).map(s=>s[1]).join(),'16:00,18:30');
del(t,a);assert.equal(all(t).length,1);assert.equal(all(t)[0][0],b.point[0]);
del(t,b);assert.equal(t.custom.venue.name,'만두');
`);
scenario('mobile direct edit with new reservation pin',`
let b=add(t,{kind:'entry',from:'뮤지엄',at:'11:00'});
const id=b.point[0],p=t.custom[id];delete p.bookingOwner;p.note='현관';
b=edit(t,b,{fromLat:37,fromLon:-112});
assert.equal(all(t).length,1);assert.equal(t.custom[id].xy.join(),'37,-112');assert.equal(t.custom[id].note,'현관');
del(t,b);assert.equal(all(t).length,1);
`);
scenario('limited fuzz exercises source/target combinations',`
const kinds=Object.keys(KIND), fixture=i=>({kind:kinds[i%8],day:i%2,until:i%3+1,from:'인천',to:'후쿠오카',at:i%2?'':'21:17',end:'22:58',fromLat:34,fromLon:112,toLat:37,toLon:127});
for(let i=0;i<80;i++){
 let b=add(t,fixture(i));for(let j=0;j<16;j++)b=edit(t,b,fixture(i+j));
 del(t,b);assert.equal(all(t).length,0);assert.equal(Object.keys(t.custom).length,0);
}
`);
