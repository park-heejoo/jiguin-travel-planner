// Precache a versioned, closed list of public app files. Never intercept
// authentication, user data, flight APIs or arbitrary third-party requests.
const prefix='jiguin-shell-';
const name=prefix+'20261220b0010001';
const gate='/firebase-gate.js?v=5bab52d55094';
const files=new Set([
  "/",
  "/account.css?v=9d3638b8dea0",
  "/actions.js?v=20261220a006",
  "/airport-data.js?v=f230020084ec",
  "/airport-ko.js?v=ce69324fadbc",
  "/amap.js?v=5d680347f943",
  "/app-tools.css?v=3b1253146668",
  "/app-tools.js?v=f6e58a0abf28",
  "/app.js?v=71fa71892479",
  "/assets/firebase-sdk.js?v=89deedee8a2b",
  "/assets/font.woff2",
  "/assets/fonts/SUIT.woff2",
  "/assets/jiguin-180.png",
  "/assets/jiguin-192.png",
  "/assets/jiguin-512.png",
  "/assets/jiguin-mask.png",
  "/assets/jiguin.png",
  "/assets/leaflet.css?v=5f236f11b6ca",
  "/assets/leaflet.js?v=dc71f8a6880b",
  "/assets/protomaps-leaflet.min.js?v=c84d524f42a2",
  "/basemap.js?v=afd818fb5f85",
  "/data.js?v=20261220a001",
  "/desktop.css?v=5cf8f16ec428",
  "/desktop.js?v=caf4f524b924",
  "/editing.css?v=20261220a007",
  "/editing.js?v=20261220a003",
  "/family.js?v=3bdeb37878c4",
  "/firebase-gate.js?v=5bab52d55094",
  "/firebase-transport.js?v=f030a60aa957",
  "/flight-itinerary.js?v=20261220a002",
  "/flight-lookup.js?v=4d6e1f4e2c46",
  "/frame.css?v=20261220a008",
  "/icons.js?v=23f908f507db",
  "/jiguin-xlsx.js?v=70d69df3fba8",
  "/location.js?v=735a13fc4e26",
  "/mainland.js?v=14cfa216b9e4",
  "/manifest.webmanifest",
  "/map-style.js?v=41797022d854",
  "/mini-period.css?v=3bf4b80fd163",
  "/mini-period.js?v=c2001ae03bed",
  "/mobile-sheet.js?v=20261220a009",
  "/offline-store.js?v=b269a85a51f4",
  "/phone.css?v=8743ed604879",
  "/places.css?v=1e9ace2b6790",
  "/places.js?v=3c0787630a92",
  "/plan.css?v=5c1e4cb46676",
  "/stop-order.js?v=7eccb37ba8ab",
  "/style.css?v=0c7fcb827b4d",
  "/ticket-study.css?v=2adc951d86e3",
  "/ticket-study.js?v=20261220a004",
  "/trip-index.js?v=9d9a75f80bc0",
  "/trip-sync.js?v=6809a29c0026",
  "/trips.css?v=213fd4b55836",
  "/validate-import.js?v=20261220a005"
]);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(name);
  await cache.addAll([...files].map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  await Promise.all((await caches.keys()).filter(k=>k.startsWith(prefix)&&k!==name).map(k=>caches.delete(k)));
})()));
self.addEventListener('message',event=>{
  if(event.data!=='check-shell'||!event.ports[0])return;
  event.waitUntil((async()=>{
    const keys=await (await caches.open(name)).keys();
    const paths=new Set(keys.map(req=>{const u=new URL(req.url);return u.pathname+u.search}));
    event.ports[0].postMessage([...files].every(path=>paths.has(path))?gate:'');
  })());
});
async function openApp(request){
  try{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),4200);
    try{
      const response=await fetch(request,{signal:controller.signal});
      if(response.ok)return response;
    }finally{clearTimeout(timer)}
  }catch{}
  return (await (await caches.open(name)).match('/'))||new Response(
    '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>지구인</title><main style="font:16px/1.8 system-ui;margin:20vh auto;max-width:340px;padding:24px;color:#253c34"><h1 style="color:#07864e">지구인</h1>오프라인 파일이 없어요. 인터넷에 연결해 한 번 더 열어 주세요.<p><a href="/">다시 시도</a></p></main></html>',
    {status:503,headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store'}});
}
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/__/'))return;
  if(req.mode==='navigate'){
    if(url.pathname==='/'||url.pathname==='/index.html')event.respondWith(openApp(req));
    return;
  }
  if(!files.has(url.pathname+url.search)||url.pathname==='/')return;
  event.respondWith((async()=>{
    const cache=await caches.open(name);
    const saved=await cache.match(req);
    if(saved)return saved;
    const res=await fetch(req);
    if(res.ok&&!res.redirected)await cache.put(req,res.clone()).catch(()=>{});
    return res;
  })());
});
