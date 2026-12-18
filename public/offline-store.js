// Only the Firebase Auth user for this project can select this store in the app.
// Offline records are local working copies. Firestore rules still authorize every remote read/write.
export async function openTravelStore(account) {
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('jiguin-offline-'+account,1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('trips');
      request.result.createObjectStore('session');
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(Error('blocked'));
  });
  let closed=false, failed=false, pending=0, confirmed=false, prepared=false;
  const signal=()=>window.dispatchEvent(new Event('jiguin-storage'));
  db.onversionchange=()=>{db.close();closed=true;failed=true;signal()};
  const saved=new Map();
  function transaction(stores,fn,mode='readwrite') {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(stores,mode);
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error || Error('Storage unavailable'));
      const args=stores.map(s=>tx.objectStore(s));
      try{fn(...args)}catch(e){tx.abort();reject(e)}
    });
  }
  const all=(store,apply)=>{
    const request=store.openCursor();
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return;
      apply(cursor);
      cursor.continue();
    };
  };
  let access;
  await transaction(['session','trips'],(session,trips)=>{
    session.get('access').onsuccess=e=>{access=e.target.result};
    session.get('prepared').onsuccess=e=>{prepared=!!e.target.result};
    all(trips,c=>saved.set(c.key,c.value));
  },'readonly');
  function update(stores,fn){
    if(closed)return Promise.resolve(false);
    pending++;
    const task=transaction(stores,fn).then(()=>true,()=>{failed=true;return false});
    return task.finally(()=>{pending--;signal()});
  }
  const received=id=>id.startsWith('shared~');
  const validShared=(id,group)=>group&&!group.admin&&group.trips.includes(id.slice(7));
  // Strip only copies whose grants were withdrawn. Never turn those changes
  // into a personal copy or attempt to upload them as owner records.
  function authorize(group) {
    if(!group||closed)return;
    if(confirmed&&JSON.stringify(access)===JSON.stringify(group))return;
    const changedOwner=access&&group.ownerUid!==access.ownerUid;
    confirmed=true;
    access=structuredClone(group);
    for(const id of saved.keys())if(received(id)&&(changedOwner||!validShared(id,group)))saved.delete(id);
    return update(['session','trips'],(session,trips)=>{
      session.put(group,'access');
      if(changedOwner){prepared=false;session.delete('prepared')}
      all(trips,c=>{if(received(c.key)&&(changedOwner||!validShared(c.key,group)))c.delete()});
    });
  }
  async function clear(){
    if(closed)return;
    closed=true;prepared=false;access=null;saved.clear();
    try{
      await transaction(['session','trips'],(session,trips)=>{
        session.clear();
        // Only unsent personal changes may be resumed after a fresh online login.
        all(trips,c=>{if(received(c.key)||!c.value.dirty)c.delete()});
      });
    }finally{db.close()}
  }
  return {
    saved, get access(){return access}, get ready(){return !!access&&prepared&&!failed&&!closed},
    get failed(){return failed},get pending(){return pending},
    authorize,clear,
    markSynced(){
      if(prepared||failed||!access||closed)return;
      update(['session','trips'],s=>s.put(true,'prepared')).then(ok=>{prepared=ok;signal()});
    },
    put(id,record){
      if(received(id)&&!validShared(id,access))return Promise.resolve(false);
      saved.set(id,record);
      // Check the persisted grant too. A second open tab may have just
      // removed its copy in response to a share being withdrawn.
      return update(['session','trips'],(session,t)=>{
        session.get('access').onsuccess=e=>{
          const group=e.target.result;
          if(!group||(received(id)&&(!validShared(id,group)||group.ownerUid!==access?.ownerUid)))return;
          t.put(record,id);
        };
      });
    },
    remove(id){
      saved.delete(id);
      return update(['trips'],t=>t.delete(id));
    },
    async read(id){
      if(closed)return;
      let value;
      await transaction(['trips'],trips=>{
        trips.get(id).onsuccess=event=>{value=event.target.result};
      },'readonly');
      return value;
    }
  };
}
