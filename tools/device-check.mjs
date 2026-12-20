// End-to-end check with the real local server, isolated browser profiles and SW.
// Only allow loopback traffic. No cloud credentials or production data.
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const port='47831', base='http://127.0.0.1:'+port+'/';
const relative=p=>fileURLToPath(new URL(p,import.meta.url));
const service=spawn(process.execPath,[relative('start.mjs')],{
  env:{...process.env,PORT:port},stdio:['ignore','pipe','inherit']
});
let browser;
const failures=[];
try{
  await new Promise((ok,fail)=>{
    service.once('error',fail);
    service.once('exit',code=>fail(Error('Local server exited: '+code)));
    service.stdout.on('data',v=>{if(v.toString().includes(base))ok()});
  });
  assert.equal((await fetch(base+'.firebaserc')).status,404);
  assert.equal((await fetch(base+'v2/pin',{method:'POST',body:'invalid'})).status,403);
  for(const path of ['v2/pin','v2/amap']){
    assert.equal((await fetch(base+path,{method:'POST',headers:{Origin:base.slice(0,-1)},body:'invalid'})).status,400);
  }
  browser=await chromium.launch({
    ...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.CHANNEL||'msedge'}),
    args:['--disable-dev-shm-usage','--disable-gpu','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  });
  for(const width of [1330,390]){
    const open=async()=>{
      const c=await browser.newContext({viewport:{width,height:845}});
      const p=await c.newPage();
      p.setDefaultTimeout(10000);
      p.on('pageerror',e=>failures.push(e.message));
      p.on('request',r=>{
        const host=new URL(r.url()).hostname;
        if(host&&host!=='127.0.0.1'&&host!=='tiles.openfreemap.org')failures.push(host);
      });
      const ready=async()=>p.waitForFunction(()=>typeof appTools==='function'&&document.querySelector('#main')?.textContent.trim());
      await p.goto(base);await ready();
      assert.equal(await p.evaluate(()=>db.trips.length),0);
      return {c,p,ready};
    };
    const {c,p,ready}=await open();
    const click=sel=>p.locator(sel+':visible').first().click();
    await p.locator('#tripFilePicker').setInputFiles(relative('../examples/busan.json'));
    await p.waitForSelector('#stoplist');
    assert.deepEqual(await p.evaluate(()=>[trip().name,trip().days.length,trip().bookings.length]),['부산 · 경주',3,8]);
    await click('[data-act=offline]');
    const file=p.waitForEvent('download');
    await click('[data-act=dlxlsx]');
    const workbook=await readFile(await (await file).path());
    assert.equal(workbook.subarray(0,2).toString(),'PK');
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await p.reload();await ready();
    assert.equal(await p.evaluate(()=>db.trips[0].name),'부산 · 경주');
    await c.setOffline(true);
    await p.goto(base);await ready();
    await click('[data-act=newtrip]');
    await p.locator('.trip-form [name=name]').fill('수원, 용인');
    await click('#tripRange');
    await p.locator('.range-grid [data-date]').nth(2).click();
    await p.locator('.range-grid [data-date]').nth(4).click();
    await click('.range-apply');
    await click('.trip-form [type=submit]');
    await p.waitForSelector('#stoplist');
    await p.reload();await ready();
    assert.ok(await p.evaluate(()=>db.trips.some(t=>t.name==='수원 · 용인'&&t.days.length===3)));
    await p.evaluate(()=>appTools());
    assert.equal(await p.locator('#syncTools [data-act=logout]').count(),0);
    const download=p.waitForEvent('download');
    await click('#syncTools [data-act=backupall]');
    const buffer=await readFile(await (await download).path());
    const backup=JSON.parse(buffer);
    assert.equal(backup.trips.length,2);
    const other=await open();
    await other.p.locator('#tripFilePicker').setInputFiles({name:'backup.json',mimeType:'application/json',buffer});
    await other.p.locator('#acceptBackup').click();
    await other.p.reload();await other.ready();
    assert.deepEqual(await other.p.evaluate(()=>db.trips.map(t=>t.name).sort()),['부산 · 경주','수원 · 용인'].sort());
    // Isolated fixture, so form submissions never change the backup under test.
    const ui=await open();
    const tab=ui.p;
    await tab.locator('#tripFilePicker').setInputFiles(relative('../examples/busan.json'));
    await tab.waitForSelector('#stoplist');
    const handle=tab.locator('.sheet-handle');
    if(width===390){
      const panel=tab.locator('.travel-board');
      const list=tab.locator('#stoplist');
      const coords=await tab.evaluate(()=>trip().days[0].stops.map(([id])=>place(id).xy));
      const zoom=await tab.evaluate(()=>map.getZoom());
      const at=async i=>tab.waitForFunction(xy=>map.distance(map.getCenter(),xy)<12,coords[i]);
      await list.evaluate(el=>el.scrollTop=6);
      await at(0);
      await list.evaluate(el=>el.scrollTop+=el.children[1].getBoundingClientRect().top-el.getBoundingClientRect().top);
      await at(1);
      const before=await list.evaluate(el=>el.scrollTop);
      const cdp=await ui.c.newCDPSession(tab);
      const swipe=async (amount,state)=>{
        const rect=await handle.boundingBox();
        const touch=(type,dy)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:dy==null?[]:[{x:180,y:rect.y+12+dy}]});
        await touch('touchStart',0);
        for (const dy of [amount/3,amount*2/3,amount]){
          await touch('touchMove',dy);
          await tab.waitForFunction(y=>Math.abs(document.querySelector('.sheet-handle').getBoundingClientRect().top-y)<3,rect.y+dy);
        }
        await touch('touchEnd');
        await tab.waitForSelector('.sheet-handle[data-state="'+state+'"]');
        assert.equal(await panel.getAttribute('data-sliding'),null);
      };
      await swipe(240,'peek');
      assert(!await list.isVisible());
      assert(await tab.locator('.day-strip').isVisible());
      await swipe(-240,'half');
      assert.equal(await list.evaluate(el=>el.scrollTop),before);
      await at(1);
      await list.evaluate(el=>el.scrollTop=el.scrollHeight);
      await at(coords.findLastIndex(xy=>Array.isArray(xy)));
      await list.evaluate(el=>el.scrollTop=0);
      await tab.waitForFunction(z=>map.getZoom()===z,zoom);
      await swipe(-190,'full');
      await swipe(190,'half');
      await tab.emulateMedia({reducedMotion:'reduce'});
      await handle.click();
      assert.equal(await handle.getAttribute('data-state'),'peek');
      await handle.press('Enter');
      assert.equal(await handle.getAttribute('data-state'),'full');
      await handle.press('Enter');
      console.log('PASS drag tracking, snaps, scroll restore, first/second/last pin, route overview, reduced motion');
    }else assert(!await handle.isVisible());
    await tab.evaluate(()=>location.hash='saved');
    const row=tab.locator('.save-row:has([data-map-target])').first();
    await row.waitFor();
    const left=row.locator('.save-text'),right=row.locator('.item-open');
    const checkPin=async()=>{
      await tab.waitForFunction(()=>!!document.querySelector('.save-row.picked')&&!document.querySelector('#dialog').open);
      assert(await tab.evaluate(()=>map.distance(map.getCenter(),place(document.querySelector('.save-row.picked').dataset.place).xy)<100));
    };
    if(width===390){
      await tab.locator('[data-display=list]').click();
      await left.click();
      await checkPin();
    }
    await left.click();
    await left.click();
    await checkPin();
    const box=await right.boundingBox();
    assert.equal(box.width,64);
    assert(Math.abs(box.height-(await row.boundingBox()).height)<2);
    await right.click({position:{x:4,y:5}});
    await tab.waitForSelector('#dialog[open]');
    await tab.evaluate(()=>{close();placeForm()});
    if(width===390){
      const choose=tab.locator('#cityPicker');
      assert(await tab.locator('#placeCity').isHidden());
      await choose.selectOption({label:'부산'});
      assert.equal(await tab.locator('#placeCity').inputValue(),'부산');
      assert(await tab.locator('#placeCity').isHidden());
      await choose.selectOption({label:'직접 입력'});
      assert(await tab.locator('#placeCity').evaluate(e=>e===document.activeElement));
      await tab.locator('#placeCity').fill('울산');
      await choose.selectOption({label:'경주'});
      assert(await tab.locator('#placeCity').isHidden());
    }
    console.log('PASS',width,'saved place map, repeated click, full-height detail button and place picker');
    await tab.evaluate(()=>{close();bookingForm()});
    const form=tab.locator('form[data-form=booking]');
    const kind=form.locator('[name=kind]');
    const city=form.locator('[name=city]');
    const original=await kind.boundingBox();
    for(const k of ['stay','dining','show','entry','tour','other','rail','flight']){
      await kind.selectOption(k);
      const rect=await kind.boundingBox();
      assert(Math.abs(rect.y-original.y)<1 && Math.abs(rect.x-original.x)<1,'예약 종류 위치 '+k);
      const transport=k==='flight'||k==='rail';
      assert.equal(await (width===390?form.locator('#cityPicker'):city).isVisible(),!transport);
      assert.equal(await city.isDisabled(),transport);
      if(transport)continue;
      if(width===390){
        await form.locator('#cityPicker').selectOption({label:'경주'});
        assert(await city.isHidden());
        assert.equal(await city.inputValue(),'경주');
        await form.locator('#cityPicker').selectOption({label:'직접 입력'});
        assert(await city.evaluate(e=>e===document.activeElement));
      }else{
      await city.click();
      assert(await form.getByRole('option',{name:'부산',exact:true}).isVisible());
      await form.getByRole('option',{name:'경주',exact:true}).click();
      assert.equal(await city.inputValue(),'경주');
      await city.click();
      await form.getByRole('option',{name:'직접 입력',exact:true}).click();
      }
      await city.fill('통영');
      await city.press('Tab');
      assert.equal(await city.inputValue(),'통영');
    }
    await kind.selectOption('stay');
    await form.locator('[name=from]').fill('테스트 호텔');
    await form.evaluate(f=>f.requestSubmit());
    await tab.waitForFunction(()=>trip().bookings.some(b=>b.from==='테스트 호텔'));
    const stay=await tab.evaluate(()=>trip().bookings.find(b=>b.from==='테스트 호텔'));
    assert.equal(stay.subfrom,'통영');
    await tab.evaluate(id=>bookingForm(id),stay.id);
    assert.equal(await city.inputValue(),'통영');
    if(width===390)await form.locator('#cityPicker').selectOption({label:'경주'});
    else{
      await city.click();
      await form.getByRole('option',{name:'경주',exact:true}).click();
    }
    await form.evaluate(f=>f.requestSubmit());
    await tab.waitForFunction(id=>{
      const b=trip().bookings.find(b=>b.id===id);
      return b.subfrom==='경주'&&b.point.length===2&&b.point.every(k=>trip().custom[k]?.city==='경주');
    },stay.id);
    await ui.c.close();
    console.log('PASS',width,'booking selector, custom input, stay edit and both itinerary stops');

    await c.close();await other.c.close();
    console.log('PASS',width,'offline editing, persistence, XLSX, JSON backup and profile isolation');
  }
  assert.deepEqual(failures,[]);
}finally{
  service.kill();
  await browser?.close();
}
