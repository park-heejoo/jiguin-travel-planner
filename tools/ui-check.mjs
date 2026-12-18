// Optional browser tests. Requests are intercepted. See README.md.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root=dirname(fileURLToPath(import.meta.url));
const dir=process.env.PUBLIC_DIR?resolve(process.env.PUBLIC_DIR):resolve(root,'../public');
const origin='https://demo-jiguin.web.app';
const direct=process.env.PIN_VERSION!=='v1';
const pinOrigin='https://resolver.example.invalid';
const shortLink='https://maps.app.goo.gl/SyntheticMapTest9?g_st=ac';
const shortURL=new URL(shortLink);
assert.equal(shortURL.origin,'https://maps.app.goo.gl');
const cleanLink=shortURL.origin+shortURL.pathname;
// Synthetic AMap links and numeric fixtures. Every network request is intercepted.
// A pasted title, surrounding text and tracking values must stay on the device.
const amapInland={url:'https://surl.amap.com/SamplePointTestA',
  raw:[31.31416,116.2718],expected:{lat:31.3162159,lng:116.2666638}};
const amapBorder={url:'https://surl.amap.com/SamplePointTestB',
  raw:[40.125,124.386],expected:{lat:40.1234123,lng:124.3801717}};
const amapMarker='https://uri.amap.com/marker?position=114.4425933,33.9153402&name=Test';
const longLink='https://www.google.com/maps/place/Example/data=!4m2!3m1!1s0x60123456789abcdf:0x1234567890abcd?utm=hello';
const id=longLink.match(/!1s(0x[a-f0-9]+:0x[a-f0-9]+)/i)[1];
const canonicalID='https://www.google.com/maps/place/data=!1s'+id;
const label='목록에 있던 장소';
const labelLink='https://www.google.com/maps/search/'+encodeURIComponent(label);
// 35 deg 24 min 36 sec N, 139 deg 30 min 36 sec E. The viewport differs from the actual pin.
const dmsLink='https://www.google.com/maps/place/35%C2%B024%2736.0%22N+139%C2%B030%2736.0%22E/@35.45,139.65,16z';
const dmsPoint={lat:35.41,lng:139.51};
const viewportLink='https://www.google.com/maps/@35.45,139.65,16z';
const viewportPoint={lat:35.45,lng:139.65};
const fullPinLink='https://www.google.com/maps/place/Somewhere/@35.45,139.65,16z/data=!4m3!3d35.4123456!4d139.4456789';

const exact={lat:35.4123456,lng:139.4456789};
const serverPoint=exact;
const tentative={lat:35.4567891,lng:139.5678901,approximate:true};
const replacement={lat:36.166646,lng:138.275351};
const typedName='직접 입력한 식당 이름';
const coords=point=>[point.lat,point.lng];
const sample = {
  id:'t',name:'도쿄',country:'JP',cities:'',start:'2027-02-02',
  days:[1,2,3].map(i=>({title:i+'일차',city:'도쿄',stops:[]})),bookings:[],
  custom:{p:{name:'목록에 있던 장소',xy:[37.54,121.4],category:'관광지',ic:'MapPin',tag:'전망대'}},saved:['p']
};
const mime = {'.js':'text/javascript','.html':'text/html;charset=utf-8','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.json':'application/json'};
const template=readFileSync(resolve(dir,'index.html'),'utf8');
const scripts=JSON.parse(template.match(/<script[^>]*id="travelScripts"[^>]*>(.*?)<\/script>/s)[1]);
const index=template.split(/<body[^>]*>/)[0]+'<body>'+template.match(/<template id="travelShell">([\s\S]*?)<\/template>/)[1]+
 '<script>window.jiguinFirebase={email:"test@example.invalid",listen(){return ()=>{}},flights:async()=>({error:"storage"})};</script>'+
 scripts.map(src=>'<script src="'+src+'"></script>').join('')+'</body></html>';
const browser=await chromium.launch({
  ...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.CHANNEL||'msedge'}),
  args:['--disable-dev-shm-usage','--disable-gpu','--host-resolver-rules=MAP * ~NOTFOUND']
});
async function run(mode,width,scenario){
  const page=await browser.newPage({viewport:{width,height:810},locale:'ko-KR',timezoneId:'Asia/Seoul',serviceWorkers:'block',
    ...(width<500?{isMobile:true,hasTouch:true}:{})});
  page.setDefaultTimeout(4300);
  const errors=[],calls=[],unexpected=[];
  page.on('pageerror',e=>errors.push(e.message));
  const isBooking=mode==='booking',plan=mode==='plan';
  const amap=scenario.startsWith('amap-'),border=scenario==='amap-border-search';
  const fromMarker=scenario==='amap-local-search',amapError=scenario.startsWith('amap-failure');
  const fixture=border?amapBorder:amapInland;
  const stale=scenario.startsWith('stale')||scenario==='amap-stale-search';
  const offline=scenario==='offline'||scenario==='amap-offline-search';
  const labelOnly=scenario==='label-search',suggestion=scenario==='suggestion-search';
  const failed=amapError||offline||['failure','invalid','throttle'].includes(scenario);
  const submit=scenario.endsWith('save')||(failed&&!amap);
  const isLong=scenario.includes('long'),isDms=scenario.startsWith('dms');
  const isView=scenario.startsWith('viewport'),isPin=scenario.startsWith('fullpin');
  const blockedCN=scenario==='cn-blocked-search',again=scenario==='cn-again-search';
  const remoteReview=scenario==='cn-confirm-search'||scenario==='cn-confirm-save';
  const useOriginal=scenario==='cn-review-original-search';
  const china=scenario.startsWith('cn-auto')||again,review=scenario.startsWith('cn-review'),gps=scenario.startsWith('cn-gps');
  const original=[33.9153402,114.4425933],converted={lat:33.9166179,lng:114.4367827};
  const hotel={...converted,placeId:'ChIJExampleSyntheticPlace01',converted:true,datum:'WGS84',googleRaw:original};
  const local=fromMarker||review||gps||isDms||isView||isPin||labelOnly||offline;
  const approx=scenario.startsWith('estimate')||isView;
  const amapInput=fromMarker?amapMarker:'【고덕지도】나만의 장소 '+fixture.url+'?extra=privateValue 分享给你';
  const raw=amap?amapInput:gps?coords(converted).join(','):review?'https://www.google.com/maps/place/Test/data=!3d33.9153402!4d114.4425933':labelOnly?labelLink:isLong?longLink:isDms?dmsLink:isView?viewportLink:isPin?fullPinLink:shortLink;
  let release, delivered;
  const gate=new Promise(r=>release=r);
  const done=new Promise(r=>delivered=r);
  const path=amap?'/v2/amap':direct?'/v2/pin':'/v1/pin';
  const waitForPin=()=>page.waitForRequest(req=>{
    const url=new URL(req.url());
    return url.origin===pinOrigin&&url.pathname===path&&req.method()==='POST';
  });
  const cors={'access-control-allow-origin':origin,'access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'Content-Type'};
  await page.context().route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===pinOrigin&&u.pathname===path){
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      const h=req.headers();
      calls.push({method:req.method(),data:req.postData(),query:u.search,referer:h.referer,cookie:h.cookie,authorization:h.authorization,type:h['content-type']});
      if(stale)await gate;
      try{
        const status=amapError||suggestion?422:scenario==='throttle'?429:scenario==='failure'?502:200;
        const json=amapError?{error:'no_pin'}:amap?{provider:'amap',lat:fixture.raw[0],lng:fixture.raw[1],datum:'GCJ02'}:
          remoteReview?{lat:original[0],lng:original[1],approximate:true,datum:'review',placeId:hotel.placeId}:
          blockedCN?{lat:original[0],lng:original[1],approximate:true}:china?hotel:suggestion?{error:'search',search:label}:scenario==='invalid'?{lat:999,lng:999}:
          failed?{error:'unresolved'}:approx||stale?tentative:serverPoint;
        const meta=direct?{'access-control-expose-headers':'X-Pin-Source,X-Pin-Stop,X-Pin-Steps',
          'x-pin-source':amap?'amap-poi':blockedCN||approx?'cell-blocked':'id-lookup','x-pin-steps':amap?'amap-get':'short-head,id',...(blockedCN?{'x-pin-stop':'http-403'}:approx?{'x-pin-stop':'challenge'}:{})}:{};
        await route.fulfill({status,headers:{...cors,...meta},json});
      }catch(e){if(!stale)errors.push(e.message)}
      finally{delivered()}
      return;
    }
    if(u.origin!==origin){
      const mapAsset=/^([a-z0-9-]+[.])*(openfreemap[.]org|openstreetmap[.]org|maptiler[.]com)$/i.test(u.hostname)&&
        !/search|geocod|lookup|nominatim/i.test(u.host+u.pathname)&&req.method()==='GET';
      if(!mapAsset&&['fetch','xhr','document','ping','websocket'].includes(req.resourceType()))unexpected.push(u.host+u.pathname);
      return route.abort();
    }
    if(req.method()!=='GET'||['fetch','xhr'].includes(req.resourceType())&&/pin|lookup|search|geocod/i.test(u.pathname))unexpected.push(u.host+u.pathname);
    const file=resolve(dir,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    if(!file.startsWith(dir+sep))return route.abort();
    let body;
    try{body=u.pathname==='/'?index:readFileSync(file)}catch{return route.fulfill({status:404})}
    if(u.pathname==='/location.js'){
      body=body.toString().replace("const resolverOrigin='';", "const resolverOrigin='"+pinOrigin+"';");
      if(!direct)body=body.replace('const directPins=true;', 'const directPins=false;');
    }
    return route.fulfill({contentType:mime[extname(file)]||'application/octet-stream',body});
  });
  const loc=s=>page.locator(s);
  const form=loc('form[data-form='+(isBooking?'booking':'place')+']');
  const field=n=>form.locator('[name="'+n+'"]');
  const input=field(isBooking?'fromCoords':'coords');
  const name=field(isBooking?'from':'name');
  const search=form.getByRole('button',{name:isBooking?'지도 검색':'찾기',exact:true});
  const save=form.locator('[type=submit]');
  const status=form.locator(isBooking?'.bk-map-caption':'#pinStatus');
  const use=form.locator(isBooking?'.bk-apply':'#useCenter');
  const read=()=>page.evaluate(()=>{const t=JSON.parse(JSON.stringify(trip()));validateImport(t);return t});
  const unchanged=async()=>{
    const t=await read();
    assert.equal(t.bookings.length,0,'Unconfirmed booking saved');
    assert.deepEqual(t.saved,['p'],'Unconfirmed place saved');
    assert.deepEqual(Object.keys(t.custom),['p'],'Unconfirmed custom place created');
    assert.deepEqual(t.days.flatMap(d=>d.stops),[],'Unconfirmed location added to itinerary');
  };
  const settle=async()=>{
    await page.waitForFunction(()=>!document.querySelector('dialog form [type=submit]:disabled'));
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  const layout=async()=>{
    const check=await page.evaluate(()=>[dlog.scrollWidth-dlog.clientWidth,document.documentElement.scrollWidth-innerWidth]);
    assert(check.every(n=>n<=1),'Horizontal overflow (dialog, page) '+JSON.stringify(check));
  };
  const checkCalls=()=>{
    assert.equal(calls.length,local?0:1,local?'Locally parseable link sent to server':'Expected exactly one '+path+' request');
    for(const call of calls){
      assert.equal(call.method,'POST');
      assert.equal(call.query,'');
      assert.equal(call.referer,undefined,'The original page URL leaked');
      assert.equal(call.authorization,undefined,'Unexpected authorization header');
      assert.equal(call.cookie,undefined,'Unexpected cookies');
      if(amap){
        assert.equal(call.data,fixture.url,'Send only the canonical AMap short link');
        assert.match(call.type,/^text\/plain\b/i);
      }
      else if(isLong)assert.equal(call.data,canonicalID,'A long link may forward only its canonical ID URL');
      else assert.equal(call.data,cleanLink,'Short links must omit tracking data');
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
  };
  const verifySuggestion=async()=>{
    const action=page.getByRole('button',{name:'‘'+label+'’ 검색'});
    await action.waitFor({state:'visible'});
    await settle();
    assert.equal(await (plan?loc('.stop-search input'):input).inputValue(),raw,'Suggestion was accepted without a click');
    if(!plan)assert.equal(await name.inputValue(),typedName);
    await unchanged();
    await layout();
    checkCalls();
  };
  const stillPending=async()=>{
    await unchanged();
    assert(await form.isVisible(),'Form disappeared with a tentative marker');
    assert.equal(await name.inputValue(),typedName);
    await use.waitFor({state:'visible'});
    assert.equal((await use.innerText()).trim(),'이 위치 사용');
    assert(await use.isEnabled(),'No way to accept the tentative marker');
    if(direct&&!isView)assert.match(await status.innerText(),/장소 ID 조회 중단/);
    assert.match(await status.innerText(),isView?/추정|지도 중심|화면 중심/:/추정/,'Tentative location indistinguishable from exact location');
    await layout();
  };
  try{
    await page.goto(origin+'/');
    await loc('#tripFilePicker').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'tripnote-study-1',trip:sample}))});
    await page.waitForSelector('#stoplist');
    if(fromMarker||offline)await page.context().setOffline(true);
    if(plan){
      await loc('[data-act=addstop]:visible').first().click();
      const stopInput=loc('.stop-search input');
      await stopInput.fill(raw);
      assert.equal(calls.length,0);
      if(amap)assert.match(await loc('.stop-picker>.lookup-by').innerText(),/고덕|AMap/i);
      const request=amap&&!local?waitForPin():null;
      await loc('.stop-search button').click();
      await request;
      if(stale){
        await stopInput.fill('새로 입력한 장소');
        release();
      }
      if(amap&&!local)await done;
      if(amap&&(failed||stale)){
        await settle();
        await unchanged();
        assert(await stopInput.isVisible(),'Unexpected editor opened after failed or cancelled lookup');
        assert.equal(await stopInput.inputValue(),stale?'새로 입력한 장소':raw);
        if(offline)assert.match(await loc('.stop-picker').innerText(),/인터넷|오프라인/);
        await layout();
        checkCalls();
        return;
      }
      if(labelOnly||suggestion)return await verifySuggestion();
      await form.waitFor();
      assert.equal(await name.inputValue(),'','A search must not pick a name');
    }else if(!isBooking){
      await loc('a[href="#saved"]:visible').first().click();
      await loc('[data-act=newentry]:visible,[data-act=newplace]:visible').first().waitFor();
      const more=loc('[data-act=newentry]:visible').first();
      if(await more.isVisible())await more.click();
      await loc('[data-act=newplace]:visible').first().click();
    }else{
      await loc('a[href="#bookings"]:visible').first().click();
      await loc('[data-act=newbooking]:visible').first().click();
      await field('kind').selectOption('dining');
      await field('day').selectOption('0');
      await field('at').fill('15:00');
      await field('end').fill('16:00');
      await form.locator('.booking-location summary').click();
    }
    if(!isBooking){
      await field('category').selectOption('음식점');
      await field('city').fill('도쿄');
    }
    await name.fill(typedName);
    if(!plan){
      if(scenario==='fullpin-offline-save')await page.context().setOffline(true);
      if(failed)await input.fill(coords(replacement).join(', '));
      await input.fill(raw);
      if(amap)assert.match(await form.locator(isBooking?'.bk-hint':'#pinStatus').first().innerText(),/고덕|AMap/i);
      assert.equal(calls.length,0,'Unexpected network during text input');
      await layout();
      const requested=local?null:waitForPin();
      await (submit?save:search).click();
      await requested;
      if(stale){
        await input.fill(coords(replacement).join(', '));
        release();
      }
      if(!local)await done;
      await settle();
    }
    if(labelOnly||suggestion)return await verifySuggestion();
    if(failed){
      await unchanged();
      if(offline)assert.match(await form.innerText(),/인터넷|오프라인/);
      if(amap)assert.equal(await input.inputValue(),raw);
      assert(await form.isVisible());
      assert.equal(await name.inputValue(),typedName);
      await layout();
      checkCalls();
      return;
    }
    if(again&&!isBooking){
      await search.click();
      await settle();
      assert.ok((await input.getAttribute('data-google-ref')).includes(hotel.placeId));
    }
    if(review||blockedCN||remoteReview||border){
      if(blockedCN){
        assert.match(await status.innerText(),/조회 중단/);
        assert.match(await status.innerText(),/추정 위치/);
      }
      await unchanged();
      await use.waitFor({state:'visible'});
      await layout();
      assert.match(await status.innerText(),/보정 후보 ·/);
      const showOriginal=status.getByRole('button',{name:'원본 보기',exact:true});
      const showCorrected=status.getByRole('button',{name:'보정 후보 보기',exact:true});
      assert(await showOriginal.isVisible());
      if(useOriginal||scenario==='cn-review-roundtrip-search'){
        await showOriginal.click();
        assert.match(await status.innerText(),/원본 좌표 ·/);
        assert(await showCorrected.isVisible());
        if(!useOriginal){
          await showCorrected.click();
          assert.match(await status.innerText(),/보정 후보 ·/);
          assert(await showOriginal.isVisible());
        }
      }
      await unchanged();
      await use.click();
      await settle();
    }
    let target=useOriginal?{lat:original[0],lng:original[1]}:blockedCN||china||review||remoteReview||gps||fromMarker?converted:stale?replacement:amap?fixture.expected:isDms?dmsPoint:isView?viewportPoint:approx?tentative:isPin?exact:serverPoint;
    if(stale){
      await unchanged();
      assert.equal(await input.inputValue(),coords(replacement).join(', '),'Late result overwrote edited coordinates');
      assert(!await use.isVisible()||(await use.innerText()).trim()!=='이 위치 사용','Late estimate still active');
    }
    if(approx){
      await stillPending();
      if(scenario==='estimate-replace'){
        await input.fill(coords(replacement).join(', '));
        await settle();
        assert(!await use.isVisible()||(await use.innerText()).trim()!=='이 위치 사용','Old estimate still active');
        target=replacement;
      }else{
        const previewPin=await form.locator('.leaflet-marker-icon').first().elementHandle();
        await search.click();
        await settle();
        await stillPending();
        assert(await previewPin.evaluate(el=>el.isConnected),'Repeated search recreated the preview pin');
        for(let i=0;i<2;i++){
          if(await save.isEnabled())await save.click();
          else await form.evaluate(f=>f.requestSubmit());
          await settle();
          await stillPending();
          assert(await previewPin.evaluate(el=>el.isConnected),'Repeated submit recreated the preview pin');
        }
        await use.click();
        await settle();
        await unchanged();
      }
    }
    if(remoteReview||!(submit&&!approx&&!stale)){
      assert.equal(await name.inputValue(),typedName);
      await layout();
      await save.click();
    }
    await form.waitFor({state:'hidden'});
    const trip=await read();
    assert.equal(trip.bookings.length,isBooking?1:0);
    const ids=isBooking?trip.bookings[0].point:plan?trip.days[0].stops.map(s=>s[0]):trip.saved.filter(id=>id!=='p');
    assert.equal(ids.length,1);
    const saved=trip.custom[ids[0]];
    assert.equal(saved.name,typedName);
    assert.equal(saved.xy.length,2);
    assert(saved.xy.every((n,i)=>Math.abs(n-coords(target)[i])<1e-7),'Wrong pin. Expected '+coords(target).join(',')+', got '+saved.xy.join(','));
    if(isBooking){
      assert.equal(trip.bookings[0].from,typedName);
      assert.deepEqual([trip.bookings[0].fromLat,trip.bookings[0].fromLon],saved.xy);
      assert(trip.days[0].stops.some(([id])=>id===ids[0]));
    }
    if(china||review||remoteReview||gps){
      const href=await page.evaluate(p=>googlePlaceURL(p.googleRef,p.xy),saved);
      const url=new URL(href);
      assert.equal(url.searchParams.get('query'),gps?coords(converted).join(','):original.join(','));
      assert.equal(url.searchParams.get('query_place_id'),china||remoteReview?hotel.placeId:null);
      assert.deepEqual(trip.custom.p.xy,sample.custom.p.xy);
      if(isBooking)assert.equal(trip.bookings[0].fromGoogleRef,saved.googleRef);
    }
    if(blockedCN)assert(!saved.googleRef,'Unverified estimate retained a Google place ID');
    if(amap){
      assert(!saved.googleRef,'AMap position mistaken for a Google place');
      if(isBooking)assert(!trip.bookings[0].fromGoogleRef);
      assert.deepEqual(trip.custom.p.xy,sample.custom.p.xy);
    }
    const serialized=JSON.stringify(trip);
    for(const token of [shortURL.pathname.slice(1),canonicalID,'maps.app.goo.gl','www.google.com',id,'utm=hello','g_st=ac',
      'amap.com',fixture.url.split('/').at(-1),'privateValue','나만의 장소'])
      assert(!serialized.includes(token),'Raw link leaked into trip');
    checkCalls();

  }catch(e){
    console.error('Pin requests',calls.length,'unexpected',unexpected,'JS errors',errors);
    console.error('Hints:',await form.locator('#pinStatus,.bk-map-caption,.bk-hint,.form-error').allTextContents().catch(()=>[]));
    throw e;
  }finally{
    release();
    await page.close();
  }
}
let passed=0,errors=0;
try{
  const selected=process.argv.slice(2);
  const all=['short-search','short-save','long-search','long-save','dms-search','dms-save','viewport-search','viewport-save',
    'fullpin-search','fullpin-offline-save','estimate-search','estimate-save','estimate-long-search','estimate-replace','stale','stale-long-save','failure','throttle','invalid','offline','label-search','suggestion-search'];
  if(direct)all.push('cn-auto-search','cn-auto-save','cn-review-search','cn-gps-search','cn-again-search','cn-blocked-search',
    'cn-confirm-search','cn-confirm-save','cn-review-original-search','cn-review-roundtrip-search',
    'amap-short-search','amap-short-save','amap-local-search','amap-failure-search','amap-failure-save',
    'amap-stale-search','amap-border-search','amap-offline-search');
  const defaults=all;
  for(const scenario of selected.length?selected:defaults){
    assert(all.includes(scenario),'Unknown scenario '+scenario);
    const widths=process.env.WIDTH?[Number(process.env.WIDTH)]:/^(cn|amap)-/.test(scenario)?[390,1200]:['short-search','short-save','long-search','long-save','dms-search','dms-save','viewport-search','viewport-save'].includes(scenario)?[360,1200]:[390];
    for(const width of widths){
      const modes=process.env.MODE?[process.env.MODE]:scenario==='cn-again-search'?['place','plan']:scenario.endsWith('-search')?['place','booking','plan']:['place','booking'];
      for(const mode of modes){
        const label=[scenario,width,mode].join(' ');
        try{await run(mode,width,scenario);console.log('PASS',label);passed++}
        catch(e){errors++;console.error('FAIL',label,e.message);if(process.env.BAIL)throw e}
      }
    }
  }
}finally{await browser.close()}
console.log({passed,errors});
if(errors||!passed)process.exitCode=1;
