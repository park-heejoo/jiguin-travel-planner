// Local edition only. TripSync persists records in this origin's localStorage.
// A separate local profile has no cloud account, authentication or Firestore.
window.jiguinFirebase=Object.freeze({
  deviceOnly:true,
  async flights({action='lookup',key,...query},normalize,lookup){
    const slot='jiguin.local.flight';
    try{
      if(action==='save'){
        const safe=normalize(key);
        if(!safe)return {error:'auth'};
        localStorage.setItem(slot,safe);
        return {saved:true};
      }
      if(action==='remove'){localStorage.removeItem(slot);return {saved:false}}
      const saved=localStorage.getItem(slot);
      if(action==='status')return {saved:!!saved};
      if(action!=='lookup')return {error:'input'};
      const value=key??saved;
      return value?await lookup({...query,key:value}):{error:'missing'};
    }catch{return {error:'storage'}}
  }
});
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();window.jiguinInstallOffer=e;
},{once:true});
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'})
  .catch(()=>console.warn('오프라인 파일을 준비하지 못했어요.'));
const gate=document.getElementById('accountGate');
const shell=document.getElementById('travelShell');
const scripts=JSON.parse(document.getElementById('travelScripts').textContent);
gate.after(shell.content.cloneNode(true));shell.remove();
try{
  await Promise.all(scripts.map(src=>new Promise((ok,fail)=>{
    const el=document.createElement('script');
    el.async=false;el.src=src;el.onload=ok;el.onerror=fail;
    document.head.append(el);
  })));
  gate.remove();
}catch{
  document.getElementById('gateMessage').textContent='여행 파일을 열지 못했어요. 로컬 서버가 실행 중인지 확인하고 새로고침해 주세요.';
}
