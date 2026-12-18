const mapMaxZoom = 19;
const dataMaxZoom = 14;
// Resolve OpenFreeMap's current tile template at runtime. No regional dump is bundled.
let onlineViewPromise;

function onlineView() {
  if (!onlineViewPromise) {
    onlineViewPromise = fetch('https://tiles.openfreemap.org/planet', {signal:AbortSignal.timeout(5000)})
      .then(r => { if (!r.ok) throw Error('map service unavailable'); return r.json(); })
      .then(meta => new protomapsL.View(new protomapsL.TileCache(
        new protomapsL.ZxySource(meta.tiles[0],false),512),Math.min(dataMaxZoom,meta.maxzoom),1))
      .catch(error => { onlineViewPromise = null; throw error; });
  }
  return onlineViewPromise;
}
function mountBasemap(view) {
  const layer = protomapsL.leafletLayer({
    url:'https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf', maxDataZoom:dataMaxZoom, maxZoom:mapMaxZoom,
    lang:'ko', attribution:'', ...travelMapStyle()
  });
  let retryAfter = 0;
  let failedTiles = new Set();
  const mapBox = view.getContainer().parentElement;
  const status = mapBox.querySelector('.map-status');
  if (status) status.textContent = '지도를 불러올 수 없어요. 인터넷 연결을 확인해 주세요.';
  const detailHint = status?.textContent;
  let disposed=false;
  const keyOf = c => [c.z,c.x,c.y].join('-');
  function refreshStatus() {
    if (!status) return;
    if(disposed||!status)return;
    const visible = view.getPixelBounds();
    const z = view.getZoom();
    status.hidden = true;
    for (const key of failedTiles) {
      const [zoom,x,y] = key.split('-').map(Number);
      if (zoom===z && visible.intersects(L.bounds([x*256,y*256],[(x+1)*256,(y+1)*256]))) {
        status.textContent=navigator.onLine?detailHint:'오프라인 · 상세 지도는 연결 후 표시돼요.';
        status.hidden=false;
        break;
      }
    }
  }
  layer.views.set('', {
    async getDisplayTile(display) {
      const key = keyOf(display);
      if (navigator.onLine && Date.now() >= retryAfter) {
        try {
          const online = await onlineView();
          const tile = await online.getDisplayTile(display);
          failedTiles.delete(key);
          return tile;
        } catch {
          retryAfter = Date.now()+5000;
        }
      }
      failedTiles.add(key);
      refreshStatus();
      throw new DOMException('No map available','AbortError');
    }
  });
  layer.on('load',refreshStatus);
  layer.on('tileunload',e => failedTiles.delete(keyOf(e.coords)));
  layer.addTo(view);
  const credits = L.control.attribution({prefix:false}).addTo(view);
  if(typeof enhancedSearch==='function'&&enhancedSearch())credits.addAttribution('<a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a>');
  credits.addAttribution('<a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>');
  const zoomIn = mapBox.querySelector('[data-act="zoomin"]');
  const zoomOut = mapBox.querySelector('[data-act="zoomout"]');
  function updateZoomButtons() {
    zoomOut.disabled = view.getZoom() <= view.getMinZoom();
    zoomIn.disabled = view.getZoom() >= view.getMaxZoom();
  }
  view.on('moveend',refreshStatus);
  view.on('zoomend zoomlevelschange',updateZoomButtons);
  view.whenReady(updateZoomButtons);
  const resize = new ResizeObserver(() => {
    if(disposed)return;
    view.invalidateSize({pan:false});
    view.setMinZoom(worldMinZoom(view.getContainer()));
    updateZoomButtons();
  });
  resize.observe(view.getContainer());
  const reconnect = () => { retryAfter = 0; layer.redraw(); };
  window.addEventListener('online',reconnect);
  view.once('unload',() => {
    disposed=true;
    layer.off('load',refreshStatus);
    view.off('moveend',refreshStatus);
    view.off('zoomend zoomlevelschange',updateZoomButtons);
    resize.disconnect();
    failedTiles.clear();
    window.removeEventListener('online',reconnect);
  });
}
function worldMinZoom(element) {
  return Math.max(0,Math.ceil(Math.log2(Math.max(element.clientHeight,1)/256)));
}
