// Run against the local emulator only. No Firebase sign-in, live IDs or keys required.
// The test uses a stand-alone demo-* project. It cannot select a live Firebase backend.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  setLogLevel, getDocFromServer, getDocsFromServer, setDoc, updateDoc, deleteDoc,
  collection, doc, Bytes, runTransaction, writeBatch
} from 'firebase/firestore';
setLogLevel('silent');

const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint ?? '',/^127[.]0[.]0[.]1:[0-9]+$/,'Run via the local Firestore emulator.');
const host='127.0.0.1', port=Number(endpoint.split(':')[1]), projectId='demo-jiguin-qa';
const email = 'owner@example.test', partnerEmail = 'guest@example.test';
const source = readFileSync(new URL('../firestore.rules.template', import.meta.url), 'utf8');
assert(source.includes('GOOGLE_EMAIL_HERE'), 'Use the clean rules template for tests.');
const rules = source.replaceAll('GOOGLE_EMAIL_HERE',email);
const env=await initializeTestEnvironment({projectId,firestore:{host,port,rules}});
try {
  await env.clearFirestore();
  await runTests();
} finally {
  await env.cleanup();
}

async function runTests(){
  let passed = 0, failed = 0;
  async function test(expect,name,request,check) {
    try {
      if(expect==='deny'){
        await assert.rejects(request, e=>e.code==='permission-denied');
      } else {
        const value = await request();
        if(check) check(value);
      }
      passed++;
      console.log('PASS',expect,name);
    } catch (e) {
      failed++;
      console.error('FAIL',expect,name,'—',e.message);
    }
  }
  const allow=(name,request,check)=>test('allow',name,request,check);
  const deny=(name,request)=>test('deny',name,request);
  const as=(uid,email,verified=true,idp='google.com')=>env.authenticatedContext(uid,{
    email,email_verified:verified,firebase:{sign_in_provider:idp}
  }).firestore();
  const own=as('own',email), guest=as('guest',partnerEmail), stranger=as('other','other@example.test');
  const anon=env.unauthenticatedContext().firestore();
  const unverified=as('guest',partnerEmail,false), nonGoogle=as('guest',partnerEmail,true,'password');
  const membership='family/pair', root='owners/own/trips', privateTrips='owners/guest/trips';
  const shared=root+'/common', personal=root+'/secret', other=privateTrips+'/personal';
  const key='owners/own/private/flight', key2='owners/guest/private/flight';
  const token={serviceKey:'OnlyFakeExample12345'};
  const start={ownerUid:'own',email:partnerEmail,trips:[]};
  const get=(db,path)=>getDocFromServer(doc(db,path));
  const list=(db,path)=>getDocsFromServer(collection(db,path));
  const set=(db,path,data)=>setDoc(doc(db,path),data);
  const change=(db,path,data)=>updateDoc(doc(db,path),data);
  const del=(db,path)=>deleteDoc(doc(db,path));
  const revision=n=>String(n).padStart(20,'r');
  const head=(n,parts=1,deletedAt=0)=>({version:revision(n),parts,deletedAt});
  const part=(n,len=15)=>({version:revision(n),payload:Bytes.fromUint8Array(new Uint8Array(len).fill(n))});
  const save=(db,path,n,size=1)=>runTransaction(db,async tx=>{
    const ref=doc(db,path);
    const old=(await tx.get(ref)).data()?.parts??0;
    tx.set(ref,head(n,size));
    for(let i=0;i<size;i++) tx.set(doc(db,path+'/parts/'+i),part(n));
    for(let i=size;i<old;i++) tx.delete(doc(db,path+'/parts/'+i));
  });
  const present=s=>assert(s.exists());

  const commitBody=(db,path,meta,numbers=Array.from({length:meta.parts},(_,i)=>i))=>{
    const b=writeBatch(db);
    b.set(doc(db,path),meta);
    for (const i of numbers) b.set(doc(db,path+'/parts/'+i),{...part(1),version:meta.version});
    return b.commit();
  };
  // Simulate a legacy trip written before family sharing existed.
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await set(db,shared,{version:revision(1),parts:1});
    await set(db,shared+'/parts/0',part(1));
  });
  await allow('owner reads old head',()=>get(own,shared),present);
  await allow('owner reads old part',()=>get(own,shared+'/parts/0'),present);
  await allow('owner creates private trip',()=>save(own,personal,2));
  await allow('owner lists own trips',()=>list(own,root),s=>assert.equal(s.size,2));
  await allow('owner stores flight key',()=>set(own,key,token));
  await allow('owner checks membership before linking',()=>get(own,membership));
  await deny('anonymous reads owner trip',()=>get(anon,shared));
  await deny('unverified owner controls pair',()=>set(as('own',email,false),membership,start));
  await deny('password login controls pair',()=>set(as('own',email,true,'password'),membership,start));
  await deny('unlinked email reads own path',()=>list(guest,privateTrips));
  await deny('guest self-enrols',()=>set(guest,membership,{...start,ownerUid:'guest'}));
  await deny('owner assigns another UID as owner',()=>set(own,membership,{...start,ownerUid:'someone'}));
  await deny('extra fields in family data',()=>set(own,membership,{...start,admin:true}));
  await deny('owner cannot pre-share without linking first',()=>set(own,membership,{...start,trips:['common']}));
  await deny('owner cannot link own address',()=>set(own,membership,{...start,email}));
  await allow('owner links one family account',()=>set(own,membership,start));
  await allow('partner reads membership',()=>get(guest,membership),present);
  await deny('stranger reads family settings',()=>get(stranger,membership));
  await deny('anonymous reads family settings',()=>get(anon,membership));
  await deny('guest lists family settings',()=>list(guest,'family'));
  await deny('guest reads private head before sharing',()=>get(guest,shared));
  await deny('guest reads private data before sharing',()=>get(guest,shared+'/parts/0'));
  await deny('guest grants itself access',()=>change(guest,membership,{trips:['common']}));
  await deny('guest removes membership',()=>del(guest,membership));
  await allow('partner creates separate private itinerary',()=>save(guest,other,3));
  await allow('partner lists own trips',()=>list(guest,privateTrips),s=>assert.equal(s.size,1));
  await allow('partner stores own flight key',()=>set(guest,key2,token));
  await deny('owner reads partner flight key',()=>get(own,key2));
  await deny('owner lists partner trips',()=>list(own,privateTrips));
  await deny('owner reads partner private itinerary',()=>get(own,other+'/parts/0'));
  await deny('owner cannot silently replace family email',()=>change(own,membership,{email:'new@example.test'}));
  await deny('owner cannot exceed sharing capacity',()=>change(own,membership,{trips:Array.from({length:101},(_,i)=>'trip'+i)}));
  await allow('owner selects one shared trip',()=>change(own,membership,{trips:['common']}));
  await deny('unverified linked email reads trip',()=>get(unverified,shared));
  await deny('password login reads trip',()=>get(nonGoogle,shared));
  await deny('unlisted account at its own path',()=>list(stranger,'owners/other/trips'));
  await deny('stranger reads shared trip',()=>get(stranger,shared));
  await deny('stranger reads shared data',()=>get(stranger,shared+'/parts/0'));
  await deny('partner reads owner flight key',()=>get(guest,key));
  await deny('partner replaces owner flight key',()=>set(guest,key,token));
  await deny('partner deletes owner flight key',()=>del(guest,key));
  await deny('partner lists all owner trips',()=>list(guest,root));
  await deny('partner lists travel data parts',()=>list(guest,shared+'/parts'));
  await deny('partner reads unshared trip',()=>get(guest,personal));
  await deny('partner reads unshared data',()=>get(guest,personal+'/parts/0'));
  await deny('partner changes private trip',()=>set(guest,personal,head(4)));
  await deny('partner creates another owner trip',()=>set(guest,root+'/new',head(4)));
  await allow('partner reads shared legacy trip',()=>get(guest,shared),present);
  await allow('partner reads shared part',()=>get(guest,shared+'/parts/0'),present);
  await deny('partner deletes shared trip',()=>del(guest,shared));
  await deny('partner deletes active part',()=>del(guest,shared+'/parts/0'));
  await deny('partner changes payload without new revision',()=>set(guest,shared+'/parts/0',part(1,400)));
  await deny('partner writes stale data part',()=>set(guest,shared+'/parts/0',part(99)));
  await deny('partner marks shared trip as trashed',()=>set(guest,shared,head(5,1,200)));
  await deny('partner clears shared head',()=>set(guest,shared,head(5,0)));
  await deny('partner writes too many parts',()=>set(guest,shared,head(5,9)));
  await deny('partner adds unrelated metadata',()=>set(guest,shared,{...head(5),secret:'no'}));
  await deny('partner writes mismatched versions',()=>{
    const b=writeBatch(guest); b.set(doc(guest,shared),head(6));b.set(doc(guest,shared+'/parts/0'),part(7));return b.commit();
  });
  await deny('partner writes over-limit payload',()=>{
    const b=writeBatch(guest); b.set(doc(guest,shared),head(6));b.set(doc(guest,shared+'/parts/0'),part(6,750001));return b.commit();
  });
  await deny('partner cannot change head alone',()=>set(guest,shared,head(7)));
  await deny('partner cannot claim spare slots with no data',()=>commitBody(guest,shared,head(7,8),[0,1,2,3,4,5,6]));
  await deny('partner cannot skip first part',()=>commitBody(guest,shared,head(7,2),[1]));
  await deny('partner cannot skip a middle part',()=>commitBody(guest,shared,head(7,4),[0,1,3]));
  await deny('partner cannot write an extra part',()=>commitBody(guest,shared,head(7,2),[0,1,2]));
  await deny('partner cannot trash by writing deletedAt with valid body',()=>commitBody(guest,shared,head(7,1,500)));
  await deny('partner cannot replace body at unchanged head version',()=>commitBody(guest,shared,head(1)));
  await allow('partner writes 8 parts in atomic transaction',()=>save(guest,shared,8,8));
  await allow('owner reads updated part 8',()=>get(own,shared+'/parts/7'),s=>assert.equal(s.data()?.version,revision(8)));
  await allow('partner reads all eight parts in transaction',()=>runTransaction(guest,async tx=>{
    const h=(await tx.get(doc(guest,shared))).data();
    assert.equal(h.parts,8);
    await Promise.all(Array.from({length:h.parts},async(_,i)=>{
      const p=(await tx.get(doc(guest,shared+'/parts/'+i))).data();
      assert.equal(p.version,h.version);
    }));
  }));
  await deny('existing parts cannot stand in for omitted part 7',()=>commitBody(guest,shared,head(9,8),[0,1,2,3,4,5,6]));
  await allow('partner replaces all 8 parts',()=>save(guest,shared,80,8));
  await allow('partner shrinks shared trip from 8 to 1',()=>save(guest,shared,9));
  await allow('owner sees old parts deleted',()=>get(own,shared+'/parts/7'),s=>assert(!s.exists()));
  await allow('owner changes shared trip',()=>save(own,shared,10));
  await allow('owner can trash an itinerary',()=>commitBody(own,shared,head(12,1,500)));
  await deny('partner cannot read trashed head',()=>get(guest,shared));
  await deny('partner cannot read trashed part',()=>get(guest,shared+'/parts/0'));
  await deny('partner cannot restore trashed trip',()=>commitBody(guest,shared,head(13)));
  await allow('owner can purge itinerary',()=>save(own,shared,14,0));
  await deny('partner cannot read tombstone',()=>get(guest,shared));
  await deny('partner cannot restore tombstone',()=>commitBody(guest,shared,head(15)));
  await allow('owner can restore test trip',()=>save(own,shared,16));
  await allow('owner stops sharing',()=>change(own,membership,{trips:[]}));
  await deny('revoked partner reads head',()=>get(guest,shared));
  await deny('revoked partner reads data',()=>get(guest,shared+'/parts/0'));
  await deny('revoked partner writes changed trip',()=>set(guest,shared,head(11)));
  await deny('revoked partner writes complete matching revision',()=>commitBody(guest,shared,head(17)));
  await allow('partner still has personal trips',()=>get(guest,other),present);
  await allow('owner shares again',()=>change(own,membership,{trips:['common']}));
  await allow('owner removes member',()=>del(own,membership));
  await deny('removed member opens app',()=>list(guest,privateTrips));
  await deny('removed member reads previously shared trip',()=>get(guest,shared));
  await deny('removed member edits previously shared trip',()=>commitBody(guest,shared,head(18)));
  await deny('removed member reads own flight key',()=>get(guest,key2));
  await allow('owner retains all trips',()=>list(own,root),s=>assert.equal(s.size,2));
  console.log('Rules regression:', passed,'passed,',failed,'failed');
  if(failed) process.exitCode=1;
}
