'use strict';
Object.assign(ICONS,{
 FamilyApp:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1.6a5.2 5.2 0 0 1 5.2-5.2h2.6a5.2 5.2 0 0 1 5.2 5.2V20M16 5a3.5 3.5 0 0 1 0 6.8M18 14a4.8 4.8 0 0 1 3.5 4.6V20"/>',
 CloudApp:'<path d="M7 18H6a5 5 0 0 1-1-9.9A7 7 0 0 1 18.6 10a4.1 4.1 0 0 1-.5 8.1H17"/><path d="M9 15l3-3 3 3M12 12v9"/>',
 SheetApp:'<path d="M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM14 3v5h5M8 12h8m-8 4h8m-4-4v6"/>',
 BinApp:'<path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>',
 DeviceApp:'<rect x="2" y="4" width="15" height="12" rx="2"/><path d="M6 20h6m-3 0v-4"/><rect x="14" y="9" width="8" height="12" rx="1.5" fill="white"/>',
 RestoreApp:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6m3-2v5l3 2"/>'
});
const syncStates={
 syncing:['동기화 중…','변경한 여행을 계정에 저장하고 있어요.'],
 done:['동기화 완료','같은 Google 계정으로 지구인을 열면 여행과 휴지통을 함께 볼 수 있어요.'],
 waiting:['동기화 대기 중','입력이나 편집을 마치면 다른 기기의 변경 사항을 가져와요.'],
 preview:['미리보기','미리보기에서는 변경 사항을 저장하거나 동기화하지 않아요.'],
 local:['이 브라우저에 저장','이 브라우저에만 저장돼요. 사이트 데이터를 지우기 전에 전체 여행 백업을 내려받으세요.'],
 memory:['저장 공간 부족','이 창을 닫기 전에 여행 파일을 저장해 주세요.'],
 cloud:['계정에 저장됨','이 기기의 저장 공간이 부족해요. 계정에 변경 사항을 저장했어요.'],
 offline:['오프라인','연결되면 이 기기에서 저장한 내용을 자동으로 동기화해요.'],
 login:['로그인 확인 필요','로그인한 계정이 달라졌어요. 이 창을 새로고침해 주세요.'],
 size:['동기화 보류','용량이 큰 여행이 있어요. 여행 파일을 먼저 저장해 주세요.'],
 invalid:['동기화 보류','저장할 수 없는 여행이 있어요. 여행 파일을 먼저 저장해 주세요.']
};
function updateOfflineStatus(){
 const fb=window.jiguinFirebase, el=$('#offlineStatus');
 if(!el||!fb)return;
 el.dataset.ready=fb.offlineReady?'true':'false';
 el.textContent=!fb.local||fb.local.failed?'오프라인 저장 공간을 확인해 주세요.':
  fb.local.pending?'이 기기에 저장 중…':fb.offlineReady?'오프라인 사용 준비 완료':
  !('serviceWorker' in navigator)?'이 브라우저에서는 오프라인 실행을 지원하지 않아요.':
  '오프라인 사용 준비 중 · 인터넷 연결을 유지해 주세요.';
}
window.addEventListener('jiguin-storage',updateOfflineStatus);
function syncLabel(state){
 const [label,description]=syncStates[state];
 for(const el of document.querySelectorAll('[data-sync-label]'))el.textContent=label;
 const explanation=$('#syncText');
 if(explanation)explanation.textContent=description;
 const badge=$('#binCount');if(badge)badge.textContent=String(db.trash.length);
 const before=document.body.dataset.sync;
 document.body.dataset.sync=state;
 updateOfflineStatus();
 if(state==='offline'&&before!=='offline'&&window.jiguinFirebase.local)
   toast('오프라인이에요. 수정한 내용은 이 기기에 저장돼요.');
 if(state==='memory'&&before!=='memory')toast('기기에 저장할 수 없어요. 닫기 전에 여행 파일을 저장해 주세요.');
}
function refreshSyncedTrips(changed,count){
 const prev=$('.trip-heading')?.dataset.trip;
 if(screen!=='home'&&prev&&!db.trips.some(t=>t.id===prev)){
   history.replaceState(null,'',location.pathname+location.search+'#home');
   resetDay();render();toast(receivedTrip(prev)?'이 여행의 공유가 끝났어요.':'다른 기기에서 이 여행을 삭제했어요.');
 }else if(screen==='home'||changed.has(db.active)){
   const main=$('#main'),y=main.scrollTop,stop=$('#stoplist')?.scrollTop;
   render();main.scrollTop=y;
   if(stop&&$('#stoplist'))$('#stoplist').scrollTop=stop;
 }
 if(count)toast('두 기기에서 편집한 여행을 사본으로 보관했어요.');
}
const appRow=(act,label,ic,id='',extra='',cls='')=>
 `<button type="button" class="app-row ${cls}" data-act="${act}" data-id="${esc(id)}">${icon(ic,19)}<span>${esc(label)}</span>${extra}${icon('ChevronRight',16)}</button>`;
function familyAccess(){return inBoard?null:window.jiguinFirebase?.family}
function receivedTrip(id){return !!familyAccess()?.received(id)}
function familyShared(id){
 const family=familyAccess(),state=family?.state();
 return !!state && (state.admin?state.trips.includes(id):family.received(id));
}
function appTools(){
 const state=tripSync.read();
 const family=familyAccess()?.state();
 modal('앱 설정',`<div id="syncTools">
   <section class="sync-summary">
    <div>${icon('CloudApp',19)}<b data-sync-label></b>${!inBoard&&accountCache?'<button type="button" data-act="syncnow">지금 동기화</button>':''}</div>
    <p id="syncText"></p>
    ${!inBoard&&accountCache?'<p id="offlineStatus" role="status"></p>':''}
   </section>
   ${appRow('installapp','앱 설치','DeviceApp')}
   ${family?.admin?appRow('familyAccount','가족 계정','FamilyApp','','<small class="family-status">'+(family.email?'연결됨':'등록하기')+'</small>'):''}
   ${appRow('flightKey','항공편 인증키','Plane')}
   ${appRow('addressSettings','주소 검색 설정','MapPin','','<small class="family-status">'+(geoapifyEnabled()?'Geoapify':'기본')+'</small>')}
   ${appRow('backupall','전체 여행 백업','Download')}
   ${family&&!family.admin?'<p class="small-note guest-backup">내가 만든 여행만 백업해요. 공유받은 여행은 여행 옆 ⋯에서 따로 저장할 수 있어요.</p>':''}
   ${appRow('loadtrip','여행 파일 불러오기','Upload')}
   ${appRow('trash','휴지통','BinApp','','<small id="binCount"></small>')}
   ${family&&!family.admin?'<p class="small-note">가족이 관리하는 Firebase에 저장돼요. 프로젝트 관리자는 콘솔에서 개인 여행과 등록한 항공편 인증키를 볼 수 있어요.</p>':''}
   ${accountCache?`<div class="google-account"><span>${esc(window.jiguinFirebase.email)}</span><button type="button" data-act="logout">로그아웃</button></div>`:''}
  </div>`);
 $('#syncTools [data-act="addressSettings"]').onclick=addressSettings;
 syncLabel(state);
}
// This optional browser credential belongs to one account on this device.
// Keep it out of the synced trip model, exports, cached requests and messages.
function geoapifyStorageName(){
 if(window.jiguinFirebase?.deviceOnly)return 'jiguin:geocode:local';
 const email=String(window.jiguinFirebase?.email||'').trim().toLowerCase();
 return email?'jiguin:geocode:v1:'+encodeURIComponent(email):'';
}
function geoapifyEnabled(){
 const name=geoapifyStorageName();
 try{return !!name&&!!localStorage.getItem(name)}catch{return false}
}
function addressSettings(){
 const owner=geoapifyStorageName(),enabled=geoapifyEnabled();
 modal('주소 검색 설정','<div class="family-panel">'+
  '<p class="bodytext">'+(enabled?'이 기기에서 Geoapify 검색을 사용해요.':'기본 검색은 Photon을 사용해요. Geoapify 무료 키로 검색 범위를 넓힐 수 있어요.')+'</p>'+
  '<p class="small-note">키를 저장하고 지도 검색을 누르면 검색어가 Geoapify로 전송돼요. 후보가 없거나 연결이 끊기면 Photon에서도 검색해요. 지도에 없는 건물은 찾지 못할 수 있어요.</p>'+
  '<form class="form editor" id="addressKeyForm" autocomplete="off">'+
   '<label for="addressKey">Geoapify API 키'+(enabled?' 변경':'')+
   '<input id="addressKey" type="password" maxlength="128" required autocomplete="new-password" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="'+(enabled?'새 키를 붙여 넣으세요':'키를 붙여 넣으세요')+'"></label>'+
   '<p class="form-error" role="alert" hidden></p>'+
   '<button type="submit" class="btn">'+(enabled?'키 변경':'키 저장')+'</button>'+
  '</form>'+
  '<p class="small-note">현재 계정의 이 브라우저에만 저장해요. 브라우저에서 키를 확인할 수 있으니 Geoapify의 Allowed origins에 아래 주소만 허용하는 걸 권장해요.</p>'+
  '<p class="small-note"><bdi>'+esc(location.origin)+'</bdi></p>'+
  '<p class="small-note"><a href="https://myprojects.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify에서 무료 키 발급 및 관리 ↗</a></p>'+
  '<div class="confirm-row">'+(enabled?'<button type="button" class="plain" id="removeAddressKey">키 삭제</button>':'')+
  '<button type="button" class="plain" data-act="info">앱 설정으로 돌아가기</button></div>'+
  '<p class="small-note">Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · OpenAddresses · GeoNames</p></div>');
 const form=$('#addressKeyForm'),input=$('#addressKey'),err=form.querySelector('.form-error');
 const warn=msg=>{err.textContent=msg;err.hidden=false};
 function update(key){
  if(!owner||geoapifyStorageName()!==owner){warn('로그인한 계정을 다시 확인해 주세요.');return}
  try{
   if(key)localStorage.setItem(owner,key);
   else localStorage.removeItem(owner);
  }catch{warn('이 브라우저의 저장 공간과 권한을 확인해 주세요.');return}
  input.value='';
  appTools();toast(key?'주소 검색 키를 이 기기에 저장했어요.':'키를 삭제했어요. 기본 검색을 사용해요.');
 }
 form.onsubmit=ev=>{
  ev.preventDefault();
  const key=input.value.trim();
  if(!/^[A-Za-z0-9_-]{12,128}$/.test(key)){warn('Geoapify에서 발급받은 키만 붙여 넣어 주세요.');return}
  update(key);
 };
 input.oninput=()=>{err.hidden=true};
 if(enabled)$('#removeAddressKey').onclick=()=>update('');
 dlog.addEventListener('close',()=>{input.value=''},{once:true});
}

async function geoapifyLookup(term,signal){
 const text=String(term||'').trim();
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 if(!text||navigator.onLine===false||/(?:https?:\/\/|www\.|maps\.app\.goo\.gl\/|uri\.amap\.com\/)/i.test(text))return [];
 const owner=geoapifyStorageName();
 let key;
 try{key=owner&&localStorage.getItem(owner)}catch{return []}
 if(!key)return [];
 const china=/(?:중국|中国|\bchina\b)/i.test(text)||(typeof chineseAddress==='function'&&!!chineseAddress(text));
 const url=new URL('https://api.geoapify.com/v1/geocode/search');
 url.searchParams.set('text',text);
 url.searchParams.set('format','json');
 url.searchParams.set('limit','6');
 if(china){
  url.searchParams.set('filter','countrycode:cn');
  url.searchParams.set('lang',/[\u3400-\u9fff]/.test(text)?'zh':'en');
 }
 url.searchParams.set('apiKey',key);
 // Never propagate browser errors or echo URL parameters into UI or logs.
 let rows,status=0;
 try{
  const reply=await fetch(url,{signal,cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'});
  if(!reply.ok){status=reply.status;throw Error()}
  rows=(await reply.json()).results;
  if(!Array.isArray(rows))throw Error();
 }catch(err){
  if(signal?.aborted||err?.name==='AbortError')throw new DOMException('Aborted','AbortError');
  throw Object.assign(Error('Geoapify'),{provider:'Geoapify',status});
 }
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 if(geoapifyStorageName()!==owner)return [];
 try{if(localStorage.getItem(owner)!==key)return []}catch{return []}
 const items=[];
 for(const r of rows){
  if(!r||!hasPoint({xy:[r.lat,r.lon]}))continue;
  const countryCode=String(r.country_code||'').toUpperCase();
  if(china&&countryCode&&countryCode!=='CN')continue;
  const label=r.formatted||[r.address_line1,r.address_line2].filter(Boolean).join(', ')||
    [r.city,r.district,r.street,r.housenumber,r.country].filter(Boolean).join(' ');
  const name=r.name||r.address_line1||r.street||label;
  if(!name)continue;
  const area=!['building','amenity'].includes(r.result_type)||
    /^match_by_(street|postcode|city|country)/.test(r.rank?.match_type||'');
  const confidence=r.rank?.confidence_building_level??r.rank?.confidence;
  const nearby=area||(Number.isFinite(confidence)&&confidence<0.7);
  const type=r.datasource?.raw||{};
  const cat=({hotel:'숙소',hostel:'숙소',guest_house:'숙소',apartment:'숙소',motel:'숙소',resort:'숙소',
   attraction:'관광지',museum:'관광지',restaurant:'음식점',fast_food:'음식점',cafe:'카페',station:'교통',aerodrome:'교통',
   bus_station:'교통'})[type.tourism||type.amenity||type.railway||type.aeroway]||(type.shop?'쇼핑':undefined);
  items.push({name,city:r.city||'',label,xy:[r.lat,r.lon],cat,street:r.street,number:r.housenumber,
   countryCode,district:r.district||r.suburb,county:r.county,state:r.state,area,nearby,confidence,provider:'Geoapify'});
 }
 return items.sort((a,b)=>Number(a.nearby)-Number(b.nearby));
}

let installOffer=window.jiguinInstallOffer;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installOffer=e});
window.addEventListener('appinstalled',()=>{installOffer=null;close();toast('지구인을 설치했어요.')});
async function installApp(){
 if(matchMedia('(display-mode: standalone)').matches||navigator.standalone){
   modal('지구인 앱','<p class="bodytext">지금 설치된 앱으로 사용하고 있어요.</p>');return;
 }
 if(installOffer){
   const offer=installOffer;installOffer=null;
   try{await offer.prompt();await offer.userChoice;return}catch{}
 }
 if(window.jiguinFirebase?.deviceOnly){
   modal('지구인 앱 설치','<p class="bodytext">이 PC의 브라우저 메뉴에서 설치할 수 있어요. 같은 주소로 다시 실행하려면 터미널에서 npm start를 실행하세요.</p><p class="hint">설치해도 다른 기기와 자동으로 동기화되지 않아요. 여행을 옮기려면 앱 설정에서 전체 여행 백업을 선택하세요.</p>');
   return;
 }
 modal('지구인 앱 설치',`<div class="install-help">
 <p>휴대폰과 PC에서 같은 Google 계정으로 로그인해 주세요.</p>
 <h3>갤럭시 · Chrome</h3><p>오른쪽 위 ⋮ 메뉴에서 ‘홈 화면에 추가’ 또는 ‘설치 및 바로가기 만들기’를 누르고 ‘설치’를 선택하세요.</p>
 <h3>PC · Chrome</h3><p>주소창 오른쪽의 설치 아이콘을 누르거나 ⋮ 메뉴에서 ‘전송, 저장 및 공유’ → ‘페이지를 앱으로 설치’를 선택하세요.</p>
 <h3>iPhone · Safari</h3><p>공유 → ‘홈 화면에 추가’를 누르고 ‘웹 앱으로 열기’를 켠 뒤 추가하세요.</p>
 <p class="hint">기기마다 온라인에서 로그인한 뒤 앱 설정에서 ‘오프라인 사용 준비 완료’를 확인해 주세요. 이후에는 인터넷 없이도 여행을 열고 수정할 수 있어요. 공유받은 여행도 이 기기에 저장되니 개인 기기에서 사용해 주세요.</p></div>`);
}
function importGuide(){
 modal('여행 파일 불러오기',`<div class="install-help"><p>지구인에서 저장한 <b>여행 파일(.json)</b>을 선택하세요. 개별 여행 파일은 새 여행으로 추가되고, 전체 백업은 가져올 여행 수를 먼저 보여줘요.</p>
 <p class="hint">여행 옆 ⋯ → 여행 파일 저장 또는 앱 설정 → 전체 여행 백업에서 만들 수 있어요. 전체 일정 엑셀이나 사진, 예약 확인서는 불러올 수 없어요.</p>
 </div><div class="modal-actions">${button('pickfile','JSON 파일 선택','Upload','btn')}</div>`);
}
const tripLine=t=>`<div class="managed-trip"><b>${esc(tripCity(t))}</b><small>${esc(range(t))}</small></div>`;
const findTrip=id=>db.trips.find(t=>t.id===id);
function manageTrip(id){
 const t=findTrip(id);if(!t)return;
 const admin=familyAccess()?.state().admin,received=receivedTrip(id),shared=familyShared(id);
 modal('여행 관리',`${tripLine(t)}${appRow('editTrip','여행 수정','Pencil',id)}
 ${admin?appRow('shareTrip',shared?'공유 중지':'공유 시작','FamilyApp',id):''}
 ${appRow('exporttrip','여행 파일 저장 (.json)','Download',id)}
 ${received?'<p class="small-note family-note">함께 편집하는 여행이에요. 이 기기에 저장한 수정 내용은 연결되면 동기화돼요. 그 전에 공유가 중지되면 이 여행과 미전송 수정본이 기기에서 삭제돼요. 여행 삭제와 공유 관리는 여행을 만든 사람만 할 수 있어요.</p>':
   shared?'<p class="small-note family-note">여행을 삭제하려면 먼저 공유를 중지해 주세요.</p>':
   appRow('deleteTrip','여행 삭제','BinApp',id,'','danger-text')}`);
}
function exportTrip(id){
 const t=findTrip(id)||db.trash.find(r=>r.trip.id===id)?.trip;
 if(!t)return;
 const copy=receivedTrip(id)?{...t,id:uid(),demo:false,country:countryOf(t),name:tripCity(t)}:t;
 saveFile(new Blob([JSON.stringify({format:'tripnote-study-1',trip:copy})],{type:'application/json'}),tripCity(t)+'_여행.json');
 close();toast('여행 백업 파일을 만들었어요.');
}
function confirmDelete(id){
 const t=findTrip(id);if(!t)return;
 if(familyShared(id)||receivedTrip(id))return manageTrip(id);
 modal('여행을 삭제할까요?',`${tripLine(t)}<p class="bodytext">이 여행의 일정, 보관함과 예약을 함께 휴지통으로 옮겨요.${accountCache?' 동기화된 다른 기기에서도 목록에서 사라져요.':''}</p>
 <p class="small-note">앱 설정 → 휴지통에서 복원할 수 있어요.</p><div class="confirm-row">${button('close','취소','','plain')}${button('moveToTrash','여행 삭제','','btn danger','data-id="'+esc(id)+'"')}</div>`);
}
function moveToTrash(id){
 const t=findTrip(id);if(!t)return;
 if(familyShared(id)||receivedTrip(id))return manageTrip(id);
 db.trips=db.trips.filter(t=>t.id!==id);
 db.trash.unshift({trip:t,deletedAt:Date.now()});
 delete db.recent[id];if(db.active===id)db.active=db.trips[0]?.id||'';
 window.bDesktop?.reset();save();close();render();toast('여행을 휴지통으로 옮겼어요.');
}
function trashList(){
 const rows=[...db.trash].sort((a,b)=>b.deletedAt-a.deletedAt);
 modal('휴지통',rows.length?rows.map(({trip:t})=>`<div class="trash-entry">${tripLine(t)}<div>
 ${button('restore','복원','RestoreApp','restore-btn','data-id="'+esc(t.id)+'"')}
 ${button('purge','영구 삭제','','purge-btn','data-id="'+esc(t.id)+'"')}</div></div>`).join(''):'<p class="bodytext">휴지통이 비어 있어요.</p>');
}
function restoreTrip(id){
 const item=db.trash.find(r=>r.trip.id===id);if(!item)return;
 db.trash=db.trash.filter(r=>r!==item);db.trips.push(item.trip);db.active=id;
 window.bDesktop?.reset();save();close();render();toast('여행을 복원했어요.');
}
function confirmPurge(id){
 const row=db.trash.find(r=>r.trip.id===id);if(!row)return;
 modal('영구 삭제할까요?',`${tripLine(row.trip)}<p class="bodytext">${accountCache?'동기화된 모든 기기의':'이 브라우저의'} 휴지통에서 이 여행을 지워요. 삭제 후에는 복원할 수 없어요.</p><div class="confirm-row">${button('trash','취소','','plain')}${button('purgeConfirmed','영구 삭제','','btn danger','data-id="'+esc(id)+'"')}</div>`);
}
function forgetTrip(id){
 db.trash=db.trash.filter(row=>row.trip.id!==id);save();close();toast('여행을 영구 삭제했어요.');
}
dlog.addEventListener('close',()=>tripSync.resume());
document.addEventListener('focusout',()=>tripSync.resume());
async function googleLogout(){
  if(!inBoard && (tripSync.dirty() || tripSync.read()==='memory')){
    if(db.trips.some(t=>receivedTrip(t.id))){
      modal('동기화가 끝나지 않았어요','<p class="bodytext">공유받은 여행의 미전송 내용은 로그아웃하면 사라질 수 있어요. 먼저 동기화를 마치거나 여행 옆 ⋯에서 해당 여행을 파일로 저장해 주세요.</p><div class="confirm-row">'+button('close','돌아가기','','plain')+button('logoutAnyway','로그아웃','','btn')+'</div>');
      return;
    }
    modal('아직 저장하지 못한 여행이 있어요','<p class="bodytext">먼저 전체 여행 백업 파일을 저장하거나 인터넷에 연결해 동기화를 마쳐 주세요. 로그아웃하면 이 기기의 미전송 변경 사항이 남을 수 있어요.</p><div class="confirm-row">'+button('backupall','전체 여행 백업','Download','plain')+button('logoutAnyway','로그아웃','','btn')+'</div>');
    return;
  }
  await logoutNow();
}
async function logoutNow(){
  try{await window.jiguinFirebase.logout()}catch{toast('로그아웃에 실패했어요. 다시 시도해 주세요.')}
}

// The confirmation captures the email actually shown. A change on another
// device must not redirect a pending invitation or a share to a new account.
function confirmFamilyAction({title,content,label,cancel,run,done,danger=false}){
 if(navigator.onLine===false){toast('가족 공유를 변경하려면 인터넷에 연결해 주세요.');return}
 modal(title,`<div class="family-panel">${content}
  <p id="familyError" role="alert" hidden></p>
  <div class="confirm-row"><button type="button" id="familyCancel" class="plain">취소</button>
   <button type="button" id="familyConfirm" class="btn${danger?' danger':''}">${esc(label)}</button>
  </div></div>`);
 const confirm=$('#familyConfirm'),back=$('#familyCancel'),note=$('#familyError');
 back.onclick=cancel;
 confirm.onclick=async()=>{
  if(confirm.disabled)return;
  if(navigator.onLine===false){note.hidden=false;note.textContent='인터넷에 연결한 뒤 다시 눌러 주세요.';return}
  note.hidden=true;
  confirm.disabled=back.disabled=true;
  confirm.textContent='저장 중…';
  try{
   await run();
  }catch(err){
   if(!dlog.open||!confirm.isConnected)return;
   const messages={
    400:'본인과 다른 가족의 Google 계정 주소를 확인해 주세요.',
    401:'다시 로그인한 뒤 시도해 주세요.',
    403:'공유 권한을 확인할 수 없어요. 로그인 계정과 앱 설정을 확인해 주세요.',
    409:'계정이나 여행 정보가 바뀌었어요. 이 창을 닫고 동기화가 끝난 뒤 다시 확인해 주세요.'
   };
   note.textContent=messages[err.code]||'저장 여부를 확인하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
   note.hidden=false;
   confirm.textContent=label;
   back.disabled=false;
   confirm.disabled=err.code===409;
   return;
  }
  if(screen==='home'){
   const main=$('#main'),scroll=main.scrollTop;
   render();main.scrollTop=scroll;
  }
  // An in-flight write may finish after dismissal or navigation to another form.
  if(dlog.open&&confirm.isConnected)done();
 };
}
function familyAddress(email){
 return `<div class="family-address">${icon('FamilyApp',19)}<bdi>${esc(email)}</bdi></div>`;
}
function familyAccount(id='',draft=''){
 const family=familyAccess(),state=family?.state();
 if(!state?.admin)return;
 if(state.email){
  modal('가족 계정',`<div class="family-panel">
   ${familyAddress(state.email)}
   <p class="bodytext">함께 편집 중인 여행이 ${state.trips.length}개 있어요.</p>
   <p class="small-note">가족에게 이 앱의 주소를 전달해 주세요. 등록된 Google 계정으로 로그인하면 내가 공유한 여행만 보여요.</p>
   <p class="small-note">여행 옆 ⋯에서 공유를 시작하거나 중지할 수 있어요.</p>
   <div class="confirm-row"><button type="button" class="plain" data-act="familyUnlink" data-email="${esc(state.email)}">연결 해제</button>
    ${button('close','확인','','btn')}</div></div>`);
  return;
 }
 modal('가족 계정 등록',`<div class="family-panel">
  <p class="bodytext">가족 한 명을 등록할 수 있어요. 각자 여행을 만들고, 내가 공유한 여행만 함께 편집해요.</p>
  <form class="form" id="familyLinkForm">
   <label for="familyEmail">가족의 Google 계정 이메일
    <input id="familyEmail" type="email" autocomplete="off" spellcheck="false" autocapitalize="none" maxlength="254" required value="${esc(draft)}">
   </label>
   <p class="small-note">초대 메일은 발송되지 않아요. 등록 후 가족에게 앱 주소를 직접 전달해 주세요.</p>
   <button type="submit" class="btn">이메일 확인</button>
  </form></div>`);
 const input=$('#familyEmail');
 input.oninput=()=>input.setCustomValidity('');
 $('#familyLinkForm').onsubmit=ev=>{
  ev.preventDefault();
  const email=input.value.trim().toLowerCase();
  if(email===window.jiguinFirebase.email.toLowerCase()||!/^\S+@[^@\s]+\.\S+$/.test(email)){
   input.setCustomValidity('본인과 다른 가족의 Google 계정 이메일을 입력해 주세요.');
   input.reportValidity();return;
  }
  confirmFamilyAction({
   title:'이 계정을 등록할까요?',label:'가족 등록',
   content:familyAddress(email)+'<p class="bodytext">주소가 정확한지 확인해 주세요. 이 계정으로 로그인해 개인 여행을 만들 수 있어요. 기존 여행은 자동으로 공유되지 않아요.</p><p class="small-note">가족의 여행과 항공편 인증키는 내 Firebase에 저장돼요. 프로젝트 관리자가 콘솔에서 볼 수 있다는 점을 가족에게 알려 주세요.</p>',
   cancel:()=>familyAccount(id,email),
   run:()=>family.link(email),
   done:()=>id?shareTrip(id):familyAccount()
  });
 };
 input.focus();
}
function unlinkFamily(email){
 const family=familyAccess();
 if(!family?.state().admin||!email)return;
 confirmFamilyAction({
  title:'가족 연결을 해제할까요?',label:'연결 해제',danger:true,
  content:familyAddress(email)+'<p class="bodytext">모든 공유를 중지해요. 가족 기기는 인터넷에 다시 연결되면 접근이 차단돼요.</p><p class="small-note">가족이 만든 여행은 삭제되지 않지만 연결 해제 후에는 열 수 없어요. 필요하다면 먼저 가족에게 개인 여행을 백업해 달라고 알려 주세요. 이미 저장한 사본은 남아요.</p>',
  cancel:()=>familyAccount(),
  run:()=>family.unlink(email),
  done:()=>{close();toast('가족 계정 연결을 해제했어요.')}
 });
}
function shareTrip(id){
 const family=familyAccess(),state=family?.state(),t=findTrip(id);
 if(!state?.admin||!t||family.received(id))return;
 const {email,trips}=state;
 if(!email)return familyAccount(id);
 const stop=trips.includes(id);
 confirmFamilyAction({
  title:stop?'공유를 중지할까요?':'함께 편집할까요?',label:stop?'공유 중지':'공유 시작',
  content:tripLine(t)+familyAddress(email)+(stop?
    '<p class="bodytext">가족 기기가 다시 연결되면 이 여행과 전송하지 않은 수정 내용이 기기에서 삭제돼요. 다른 여행의 공유는 유지돼요.</p><p class="small-note">가족이 이미 저장한 사본은 남아요.</p>':
    '<p class="bodytext">이 계정으로 여행 날짜, 일정, 보관함, 메모와 예약 내용을 보고 수정할 수 있어요.</p><p class="small-note">예약 번호 등 민감한 정보가 있는지 확인해 주세요. 가족 기기에도 여행이 저장돼요. 오프라인에서는 다시 연결될 때까지 열 수 있고, 별도로 내려받은 파일은 공유를 중지해도 남아요.</p>'),
  cancel:()=>manageTrip(id),
  run:()=>family.setShared(id,!stop,email),
  done:()=>{close();toast(stop?'이 여행의 공유를 중지했어요.':'이제 가족과 함께 편집할 수 있어요.')}
 });
}
