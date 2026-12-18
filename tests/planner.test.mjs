import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const fixture = read('examples/busan.json');

function createPlanner() {
  const context = createContext({window:{}, dlog:{addEventListener(){}}, URL, TextEncoder, Blob});
  const run = code => runInContext(code, context);
  for (const file of ['data.js', 'validate-import.js', 'stop-order.js', 'jiguin-xlsx.js', 'location.js']) {
    run(read('public/' + file));
  }
  // Parse in the application's realm so prototype checks match the browser.
  context.fixture = fixture;
  run('const sample = JSON.parse(fixture).trip; const trip = () => sample; const place = id => sample.custom[id];');
  return run;
}

test('The import fixture covers all eight reservation types', () => {
  const run = createPlanner();
  const trip = run('validateImport(sample)');
  assert.deepEqual(new Set(trip.bookings.map(b => b.kind)), new Set(run('Object.keys(KIND)')));
  assert.equal(trip.bookings.length, 8);
});

test('A nonexistent place or an invalid date fails validation', () => {
  const run = createPlanner();
  assert.throws(() => run("validateImport({...sample, saved:['missing']})"));
  assert.throws(() => run("validateImport({...sample, start:'2030-02-30'})"));
});

test('Reordering keeps the time, route and selected pin on the same stop', () => {
  const run = createPlanner();
  run(`
    let day = 0, writes = 0, line = [], sel = 'market';
    const $ = () => ({}), save = () => writes++, toast = () => {}, stopList = () => '';
    const pin = (number, selected) => ({number, selected});
    const mapPins = sample.days[day].stops.map(([id]) => ({
      id, m: {setIcon(value){this.icon = value}}
    }));
    const routeLine = {setLatLngs(points){ line = points; }};
    moveStop(1, 3);
    moveStop(3, 3);
    moveStop(-1, 0);
  `);
  assert.equal(run('writes'), 1);
  assert.equal(run('sample.days[0].stops.at(-1).join()'), 'market,12:30');
  assert.equal(run('mapPins.at(-1).m.icon.selected'), true);
  assert.equal(run('mapPins.at(-1).m.icon.number'), 4);
  assert.equal(run('line.every((point, i) => point === place(sample.days[0].stops[i][0]).xy)'), true);
});

test('Excel contains both sheets and keeps text separate from formulas', async () => {
  const run = createPlanner();
  const file = run(`
    sample.custom.market.note = '=A1&B1';
    window.makeTripWorkbook({
      trip:sample, place, tripCity:t=>t.name, date:(t,i)=>'5.'+(3+i), kind:KIND
    })
  `);
  // This writer stores the XML entries uncompressed, so their content is readable here.
  const source = await file.text();
  assert.ok(source.startsWith('PK'));
  assert.match(source, /sheet name="전체 일정"/);
  assert.match(source, /sheet name="전체 예약"/);
  assert.match(source, /=A1&amp;B1/);
  assert.doesNotMatch(source, /<f[ >]/);
});

function flightPlanner(){
  const run=createPlanner();
  for(const name of ['airport-data','airport-ko','flight-itinerary'])run(read('public/'+name+'.js'));
  run(read('public/actions.js').match(/function insertStop\([\s\S]*?\n}/)[0]);
  run(`
    let seq=0;
    const countryOf=t=>t.country, uid=()=> 'airport'+(++seq);
    const f=flightItinerary;
    const t={...sample,name:'오사카 · 후쿠오카',country:'JP',cities:'',custom:{},saved:[],bookings:[],
       days:Array.from({length:4},()=>({title:'',city:'',stops:[]}))};
    const b={id:'flight1',kind:'flight',day:0,until:0,from:'인천',subfrom:'ICN',to:'후쿠오카',subto:'FUK',at:'11:30',end:'12:00',point:[]};
    t.bookings.push(b);
  `);
  return run;
}
test('Old flight is repaired once, arrival changes move its stop to the local day',()=>{
 const run=flightPlanner();
 assert.equal(run('f.repair(t)'),1);assert.equal(run('f.repair(t)'),0);
 assert.equal(run('t.custom[b.point[0]].airportCode'),'FUK');
 assert.equal(run('t.days[0].stops[0][1]'),'12:00');
 run("const next={...b,until:1,end:'01:30'};f.attach(t,next,b);t.bookings[0]=next;validateImport(t)");
 assert.equal(run('t.days[0].stops.length'),0);
 assert.equal(run('t.days[1].stops[0][1]'),'01:30');
 assert.equal(run('Object.keys(t.custom).length'),1);
});
test('Return flight inserts only departure, and opt-out leaves the user’s manual stops',()=>{
 const run=flightPlanner();
 run(`Object.assign(b,{from:'간사이',to:'인천',subfrom:'kix',subto:'ICN',day:3,until:3,at:'16:00'});
  t.custom.meal={name:'점심',xy:[36.1,120.3]};t.days[3].stops=[['meal','11:30']];
  f.attach(t,b);validateImport(t)`);
 assert.equal(run('t.days[3].stops.length'),2);
 assert.equal(run('t.custom[t.days[3].stops[1][0]].airportCode'),'KIX');
 run("const skip={...b,airportMode:'off'};f.attach(t,skip,b);t.bookings[0]=skip;validateImport(t)");
 assert.equal(run('JSON.stringify(t.days[3].stops)'),'[["meal","11:30"]]');
});
test('An ambiguous city needs a code. A domestic trip prefers its matching local city.',()=>{
 const run=flightPlanner();
 assert.equal(run("f.resolve('도쿄')"),'');
 assert.equal(run("f.resolve('도쿄','nrt')"),'NRT');
 assert.equal(run("f.resolve('후쿠오카 공항')"),'FUK');
 assert.equal(run("f.selection({...t,name:'제주',country:'KR'},{...b,subfrom:'GMP',subto:'CJU'})[0].code"),'CJU');
});
test('Existing airport is reused and previous custom arrival time is preserved',()=>{
 const run=flightPlanner();
 run(`t.custom.old={name:'후쿠오카 공항',xy:[33.58,130.45],tag:'입국 공항'};
      t.days[0].stops=[['old','12:20']];f.repair(t);validateImport(t)`);
 assert.equal(run('b.point[0]'),'old');
 assert.equal(run('JSON.stringify(t.days[0].stops)'),'[["old","12:20"]]');
});
