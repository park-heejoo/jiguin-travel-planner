// Cache only the public shell. A first login always requires an online access
// check. Offline launches additionally require that same persisted Auth user
// and a previously completed sync for this project and UID.
import {createFirebaseTransport} from './firebase-transport.js?v=f030a60aa957';
import {openTravelStore} from './offline-store.js?v=b269a85a51f4';
const gate=document.getElementById('accountGate');
const message=document.getElementById('gateMessage');
const login=document.getElementById('googleLogin');
const retry=document.getElementById('gateRetry');
const shell=document.getElementById('travelShell');
const scripts=JSON.parse(document.getElementById('travelScripts').textContent);
const status=(notice,action='')=>{
  message.textContent=notice;
  login.hidden=action!=='login';
  retry.hidden=action!=='reload';
};
retry.onclick=()=>location.reload();
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();window.jiguinInstallOffer=e;
},{once:true});
const configKey='jiguin.public.hosting.v1';
const deviceKey='jiguin.active.offline.v1';
const read=k=>{try{return localStorage.getItem(k)}catch{return null}};
const write=(k,v)=>{try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch{}};
let shellReady=false;
if ('serviceWorker' in navigator) {
  const check=async()=>{
    const worker=navigator.serviceWorker.controller;
    if(!worker)return;
    const ch=new MessageChannel();
    const t=setTimeout(()=>ch.port1.close(),5000);
    ch.port1.onmessage=e=>{
      clearTimeout(t);ch.port1.close();
      shellReady=e.data===new URL(import.meta.url).pathname+new URL(import.meta.url).search;
      window.dispatchEvent(new Event('jiguin-storage'));
    };
    worker.postMessage('check-shell',[ch.port2]);
  };
  navigator.serviceWorker.addEventListener('controllerchange',check);
  navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready).then(check).catch(()=>{});
  navigator.serviceWorker.ready.then(check).catch(()=>{});
}
const networkError=()=>Object.assign(Error('offline'),{code:'unavailable'});
const denied=e=>[401,403,'permission-denied','unauthenticated'].includes(e?.code);
async function timeout(p,ms){
  let timer;
  try{return await Promise.race([p,new Promise((_,fail)=>{timer=setTimeout(()=>fail(networkError()),ms)})])}
  finally{clearTimeout(timer)}
}
async function loadConfig(){
  let config;
  try{
    if(navigator.onLine===false)throw networkError();
    const response=await timeout(fetch('/__/firebase/init.json',{cache:'no-store'}),4500);
    if(!response.ok)throw networkError();
    config=await response.json();
  }catch{
    config=JSON.parse(read(configKey)||'null');
  }
  if(!config?.projectId||!config.authDomain||!config.apiKey)throw networkError();
  // Never keep API responses, OAuth credentials or flight secrets in the app shell.
  const safe={};
  for(const k of ['projectId','apiKey','authDomain','appId','messagingSenderId','storageBucket'])
    if(typeof config[k]==='string')safe[k]=config[k];
  write(configKey,JSON.stringify(safe));
  return safe;
}
async function initialize(){
  const [config,sdk]=await Promise.all([loadConfig(),import('./assets/firebase-sdk.js?v=89deedee8a2b')]);
  const app=sdk.initializeApp(config);
  const auth=sdk.getAuth(app);
  const store=sdk.getFirestore(app);
  const provider=new sdk.GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  auth.languageCode='ko';
  let activeUid,generation=0,reason='',unsubscribe,prefix='',disk,cacheId='',locking=false;
  login.onclick=async()=>{
    if(!navigator.onLine){status('처음 로그인할 때는 인터넷에 연결해 주세요.','reload');return}
    status('Google 로그인 창에서 계정을 선택해 주세요.');
    try{await sdk.signInWithPopup(auth,provider)}
    catch(e){
      if(auth.currentUser)return;
      const msg={
        'auth/popup-blocked':'브라우저에서 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.',
        'auth/popup-closed-by-user':'로그인 창을 닫았어요. 다시 로그인할 수 있어요.',
        'auth/unauthorized-domain':'Firebase 인증 설정에서 이 사이트의 도메인을 승인해 주세요.',
        'auth/operation-not-allowed':'Firebase에서 Google 로그인을 켜 주세요.',
        'auth/network-request-failed':'인터넷 연결을 확인하고 다시 시도해 주세요.'
      };
      status(msg[e.code]||'Google 로그인에 실패했어요. 다시 시도해 주세요.','login');
    }
  };
  async function clearDevice(){
    if(read(deviceKey)===cacheId)write(deviceKey,null);
    try{
      for(const k of Object.keys(localStorage)){
        if(!prefix||!k.startsWith(prefix))continue;
        if(k.startsWith(prefix+'trip.')&&JSON.parse(localStorage.getItem(k))?.dirty)continue;
        localStorage.removeItem(k);
      }
    }catch{}
    await disk?.clear().catch(()=>{});
  }
  async function lock(){
    if(locking)return;
    locking=true;unsubscribe?.();
    document.body.hidden=true;document.body.replaceChildren();
    await clearDevice();
    location.replace('/');
  }
  sdk.onAuthStateChanged(auth,async user=>{
    const stamp=++generation;
    if(activeUid){
      if(activeUid!==user?.uid)await lock();
      return;
    }
    if(!user){
      write(deviceKey,null);
      status(reason||'등록한 Google 계정으로 로그인해 주세요.','login');
      reason='';return;
    }
    status('계정과 저장된 여행을 확인하고 있어요.');
    try{
      if(!user.emailVerified)throw Object.assign(Error('email'),{code:403});
      const bytes=new TextEncoder().encode(config.projectId+'\0'+user.uid);
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      const id='google-'+Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('');
      const local=await openTravelStore(id).catch(()=>null);
      if(stamp!==generation||auth.currentUser?.uid!==user.uid)return;
      disk=local;cacheId=id;prefix='jiguin.2.'+id+'.';
      const transport=createFirebaseTransport(sdk,store,auth,user,local);
      const heads=sdk.collection(store,'owners',user.uid,'trips');
      const canResume=!!local?.ready&&read(deviceKey)===id;
      try{
        if(!navigator.onLine)throw networkError();
        const verify=async()=>{
          const group=await transport.checkAccess();
          await sdk.getDocsFromServer(sdk.query(heads,sdk.limit(1)));
          return group;
        };
        const group=await timeout(verify(),canResume?4000:18000);
        if(stamp!==generation||auth.currentUser?.uid!==user.uid)return;
        await local?.authorize(transport.currentAccess()||group);
        if(local&&!local.failed)write(deviceKey,id);
        else if(read(deviceKey)===id)write(deviceKey,null);
      }catch(e){
        if(denied(e)||!canResume||!['unavailable','deadline-exceeded','cancelled','auth/network-request-failed'].includes(e.code))throw e;
        transport.resume(local.access);
      }
      if(stamp!==generation||auth.currentUser?.uid!==user.uid)return;
      activeUid=user.uid;
      window.addEventListener('jiguin-storage',()=>{
        if(local?.failed&&read(deviceKey)===id)write(deviceKey,null);
      });
      document.querySelector('meta[name="jiguin-cache"]').content=id;
      function revoke(){
        if(auth.currentUser?.uid!==user.uid||locking)return;
        write(deviceKey,null);document.body.hidden=true;
        sdk.signOut(auth).then(lock,lock);
      }
      window.jiguinFirebase=Object.freeze({
        email:user.email,request:transport.request,flights:transport.flights,family:transport.family,
        local,
        get offlineReady(){return !!(shellReady&&local?.ready&&!local.pending&&read(deviceKey)===id&&read(configKey))},
        listen(fn,onError){
          unsubscribe?.();
          unsubscribe=transport.listen(fn,onError,revoke);
          return unsubscribe;
        },
        async logout(){await sdk.signOut(auth);await lock()}
      });
      window.addEventListener('pagehide',e=>{if(e.persisted)document.body.style.visibility='hidden'});
      window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
      gate.after(shell.content.cloneNode(true));shell.remove();
      status('여행 목록을 열고 있어요.');
      await Promise.all(scripts.map(src=>new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.async=false;script.src=src;script.onload=resolve;script.onerror=reject;
        document.head.append(script);
      })));
      if(stamp===generation)gate.remove();
    }catch(e){
      if(stamp!==generation)return;
      if(!activeUid&&denied(e)){
        reason='이 계정에는 접근 권한이 없어요. 허용한 Google 계정과 Firestore 규칙을 확인해 주세요.';
        await clearDevice();
        try{await sdk.signOut(auth)}catch{status(reason,'reload')}
      }else status('여행을 열 수 없어요. 이 기기에서 먼저 인터넷에 연결해 로그인과 동기화를 마쳐 주세요.','reload');
    }
  });
}
initialize().catch(()=>status('인터넷에 연결한 뒤 지구인을 다시 열어 주세요.','reload'));
