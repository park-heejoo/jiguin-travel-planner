'use strict';
// Cache individual trips, not a whole browser's view of the account. An untouched
// demo has no server record. Deleted demos have records so they stay deleted.
function createTripSync({db, defaults, account, legacyKey, preview, onChange, busy, status, copyTrip}) {
  const prefix='jiguin.2.'+(account||'local')+'.';
  const recordKey=id=>prefix+'trip.'+id;
  const family=window.jiguinFirebase.family;
  const received=id=>!!family?.received(id);
  const disk=preview?null:window.jiguinFirebase.local;
  const disconnected=()=>typeof navigator!=='undefined' && navigator.onLine===false;
  let retryDelay=2500;
  let grants='';
  const cache=new Map(), previous=new Map(), peers=new Set();
  const encode=JSON.stringify;
  let timer, running=false, repeat=false, diskFailed=false, waiting=false;
  let current=preview?'preview':account?'syncing':'local';
  const notify=value=>{current=value;status(value)};
  const parse=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}};
  function write(key,value) {
    try{localStorage.setItem(key,value);return true}catch{diskFailed=true;return false}
  }
  function remember(id,entry) {
    cache.set(id,entry);
    if(preview)return;
    if(disk){
      disk.put(id,entry).then(ok=>{
        if(!ok){diskFailed=true;notify(dirty()?'memory':'cloud');return}
        // Notify other tabs without putting shared travel details into localStorage.
        try{localStorage.setItem(prefix+'peer',encode([id,Date.now(),Math.random()]))}catch{}
      });
    }else if(!received(id))write(recordKey(id),encode(entry));
    else diskFailed=true;
  }
  function liveData(){
    const out=new Map();
    for(const trip of db.trips)out.set(trip.id,{trip,deletedAt:0});
    for(const row of db.trash)out.set(row.trip.id,row);
    return out;
  }
  // Apply one record without disturbing the order of other trips.
  function setData(id,data){
    const idx=db.trips.findIndex(t=>t.id===id);
    db.trash=db.trash.filter(r=>r.trip.id!==id);
    if(data.purged||data.deletedAt){
      if(idx>=0)db.trips.splice(idx,1);
      if(!data.purged)db.trash.push(data);
    }else if(idx>=0)db.trips[idx]=data.trip;
    else db.trips.push(data.trip);
    if(data.purged)previous.delete(id);
    else previous.set(id,encode(data));
  }
  function hydrate(){
    db.trash=[];
    if(!preview){
      if(disk)for(const [id,item] of disk.saved){
        if(!item?.data||(!item.data.purged&&item.data.trip?.id!==id))continue;
        if(received(id)&&!family.state().trips.includes(id.slice(7)))continue;
        cache.set(id,item);setData(id,structuredClone(item.data));
      }
      const originals=new Map(defaults.trips.map(t=>[t.id,encode(t)]));
      const legacy=!parse(prefix+'migrated');
      // Read back old browser edits once. No uploads just from viewing a demo.
      if(legacy)for(const trip of db.trips){
        if(!cache.has(trip.id)&&encode(trip)!==originals.get(trip.id)&&!parse(recordKey(trip.id)))
          remember(trip.id,{version:'',dirty:true,data:{trip:structuredClone(trip),deletedAt:0}});
      }
      try {
        const keys=Object.keys(localStorage).filter(k=>k.startsWith(recordKey('')));
        for(const k of keys){
          const item=parse(k),id=k.slice(recordKey('').length);
          if(received(id)||!item?.data||(!item.data.purged&&item.data.trip?.id!==id))continue;
          // Import local records from the older app exactly once. A queued
          // change wins over a clean cache until the server revision is checked.
          if(!disk||!cache.has(id)||(item.dirty&&!cache.get(id).dirty)){
            cache.set(id,item);setData(id,structuredClone(item.data));
            if(disk)disk.put(id,item).then(ok=>{
              if(ok&&localStorage.getItem(k)===encode(item))localStorage.removeItem(k);
            }).catch(()=>{diskFailed=true});
          }
        }
        const active=parse(prefix+'active');
        if(active)db.active=active;
        if(legacy&&!diskFailed&&write(prefix+'migrated','true')&&account&&legacyKey&&localStorage.getItem(legacyKey)){
          // Only drop the legacy duplicate after checking all non-default copies.
          if([...cache].every(([id,row])=>encode(parse(recordKey(id)))===encode(row)))localStorage.removeItem(legacyKey);
        }
      }catch{diskFailed=true}
    }
    for(const [id,row] of liveData())previous.set(id,encode(row));
    fixActive();
  }
  function fixActive(){
    if(!db.trips.some(t=>t.id===db.active))db.active=db.trips[0]?.id||'';
  }
  function defer(ms=160){
    if(!account||preview)return;
    clearTimeout(timer);
    timer=setTimeout(sync,ms);
  }
  function save(){
    if(preview)return;
    fixActive();
    write(prefix+'active',encode(received(db.active)?'':db.active));
    const rows=liveData();
    let changed=false;
    for(const id of new Set([...previous.keys(),...rows.keys()])){
      const data=rows.get(id)||{purged:true};
      const raw=encode(data);
      if(previous.get(id)===raw)continue;
      const old=cache.get(id);
      remember(id,{version:old?.version||'',dirty:true,data:JSON.parse(raw)});
      if(data.purged)previous.delete(id);else previous.set(id,raw);
      changed=true;
    }
    if(changed&&account&&disconnected()){notify(diskFailed?'memory':'offline');return}
    if(changed){notify(account?'syncing':diskFailed?'memory':'local');defer(30)}
  }
  const request=window.jiguinFirebase.request;
  const dirty=()=>[...cache.values()].some(entry=>entry.dirty);
  function removeShared(id,changed){
    if(!received(id))return;
    cache.delete(id);peers.delete(id);disk?.remove(id);
    setData(id,{purged:true});
    delete db.recent?.[id];changed.add(id);
  }
  async function sync(){
    if(preview||!account){notify(preview?'preview':diskFailed?'memory':'local');return}
    if(disconnected()){notify(diskFailed?'memory':'offline');return}
    if(running){repeat=true;return}
    running=true;waiting=false;
    let conflicts=0, changed=new Set(),failure='';
    try{
      if(current!=='done'||dirty())notify('syncing');
      const {items}=await request();
      if(!Array.isArray(items))throw Error('invalid listing');
      const access=family?.state();
      if(access){
        const next=JSON.stringify(access.trips);
        if(grants!==next){changed.add('family');grants=next}
        const present=new Set(items.map(h=>h.id));
        for(const id of [...cache.keys()]){
          if(received(id)&&!present.has(id))removeShared(id,changed);
        }
      }
      // An open editor always keeps its own copy until save or cancel.
      for(const id of peers){
        if(busy()){waiting=true;break}
        const other=disk?await disk.read(id):parse(recordKey(id)),own=cache.get(id);
        peers.delete(id);
        if((received(id)&&!family.state().trips.includes(id.slice(7)))||!other?.data||own?.dirty||encode(other)===encode(own))continue;
        if(other.dirty&&own&&other.version!==own.version)continue;
        cache.set(id,other);
        if(encode(own?.data)!==encode(other.data)){
          setData(id,structuredClone(other.data));changed.add(id);
        }
      }
      for(const head of items){
        const id=head.id;
        if(cache.get(id)?.version===head.version)continue;
        if(busy()){waiting=true;break}
        let remote;
        try{remote=await request('?id='+encodeURIComponent(id))}
        catch(e){
          if(e.code===410){removeShared(id,changed);continue}
          if(e.code===400){failure='invalid';continue}
          throw e;
        }
        if(busy()){waiting=true;break}
        if(remote.id!==id||!remote.version||!remote.data||
           (!remote.data.purged&&remote.data.trip?.id!==id))throw Error('bad trip');
        const local=cache.get(id);
        if(local?.dirty&&encode(local.data)!==encode(remote.data)&&local.data.trip){
          // Preserve both edits. Never overwrite a remote edit with an old delete.
          const copy={trip:copyTrip(local.data.trip),deletedAt:local.data.deletedAt};
          remember(copy.trip.id,{version:'',dirty:true,data:structuredClone(copy)});
          setData(copy.trip.id,copy);changed.add(copy.trip.id);conflicts++;
        }
        if(encode(local?.data)!==encode(remote.data)){
          setData(id,structuredClone(remote.data));changed.add(id);
        }
        remember(id,{version:remote.version,data:remote.data,dirty:false});
      }
      // Send a versioned snapshot. Saving again while in flight queues a new PUT.
      for(const [id,entry] of [...cache]){
        if(!entry.dirty)continue;
        try{
          const {version}=await request('',{id,base:entry.version,data:entry.data});
          if(!version)throw Error('missing revision');
          const latest=cache.get(id);
          if(!latest)continue;
          remember(id,{...latest,version,dirty:latest!==entry});
          if(latest!==entry)repeat=true;
        }catch(e){
          if(e.code===410){removeShared(id,changed);continue}
          if(e.code===409){repeat=true;continue}
          if(e.code===413){failure='size';continue}
          if(e.code===400){failure='invalid';continue}
          throw e;
        }
      }
    }catch(e){failure=[401,403].includes(e.code)?'login':'offline'}
    finally{
      running=false;
      if(changed.size){fixActive();onChange(changed,conflicts)}
      if(disk?.failed)diskFailed=true;
      if(disconnected())failure='offline';
      const state=(failure&&diskFailed?'memory':failure)||(waiting?'waiting':dirty()?'syncing':diskFailed?'cloud':'done');
      if(state==='done'){disk?.markSynced();retryDelay=2500}
      notify(state);
      if(state==='offline'&&!disconnected()){
        defer(retryDelay);
        retryDelay=Math.min(60000,retryDelay*2);
      }
      if(repeat){repeat=false;if(!waiting)defer(350)}
    }
  }
  function start(){
    notify(current);
    if(preview)return;
    window.addEventListener('beforeunload',e=>{
      if((disk?.pending&&dirty())||(diskFailed&&dirty())||
        (!disk&&[...cache].some(([id,item])=>received(id)&&item.dirty))){
        e.preventDefault();e.returnValue=true;
      }
    });
    if(!account)return;
    window.addEventListener('offline',()=>{
      clearTimeout(timer);
      notify(diskFailed?'memory':'offline');
    });
    window.addEventListener('online',()=>{retryDelay=2500;defer()});
    window.addEventListener('pageshow',e=>{if(e.persisted)defer()});
    window.addEventListener('storage',e=>{
      if(disk&&e.key===prefix+'peer'&&e.newValue){
        try{peers.add(JSON.parse(e.newValue)[0]);defer(300)}catch{}
      }
      if(e.key?.startsWith(recordKey(''))){peers.add(e.key.slice(recordKey('').length));defer(350)}
    });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden||dirty())defer(0)});
    window.jiguinFirebase.listen(()=>{
      if(family){
        const {admin,trips}=family.state();
        if(!admin){
          // Cancel an open editor before the active trip can silently change.
          const gone=new Set();
          for(const id of [...cache.keys()]){
            if(received(id)&&!trips.includes(id.slice('shared~'.length)))removeShared(id,gone);
          }
          if(gone.size){fixActive();onChange(gone,0)}
        }
      }
      defer(140);
    },error=>{
      notify([401,403].includes(error.code)?'login':'offline');
    });
    sync();
  }
  hydrate();
  return {start,save,sync,dirty,read:()=>current,resume:()=>{if(waiting)defer()}};
}
