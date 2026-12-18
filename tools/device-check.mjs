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
    await c.close();await other.c.close();
    console.log('PASS',width,'offline editing, persistence, XLSX, JSON backup and profile isolation');
  }
  assert.deepEqual(failures,[]);
}finally{
  service.kill();
  await browser?.close();
}
