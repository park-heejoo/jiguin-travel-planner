// One owner-managed invitation. Only Firestore rules confer access. Never
// accept an owner's path, role or list of grants from a URL or a trip file.
export function createFamily(fs, store, user, guard, failure, validId, parseHead, local) {
  const pair = fs.doc(store, 'family', 'pair');
  const uid = user.uid;
  const email = user.email.trim().toLowerCase();
  // "~" cannot occur in a stored trip id. This keeps a received trip separate
  // even when both accounts once imported the exact same backup.
  const prefix = 'shared~';
  const received = id => typeof id === 'string' && id.startsWith(prefix);
  const idOf = id => received(id) ? id.slice(prefix.length) : id;
  const own = id => fs.doc(store, 'owners', uid, 'trips', id);
  let model, revision = 0, onChange, onDenied, onError;
  const watched = new Map();
  const allowed = id => !received(id) ||
    (!!model && !model.admin && model.trips.includes(idOf(id)));
  function ref(id) {
    guard();
    const raw = idOf(id);
    if (!validId(raw)) throw failure(400);
    if (!allowed(id)) throw failure(410);
    return received(id) ? fs.doc(store, 'owners', model.ownerUid, 'trips', raw) : own(raw);
  }
  function decode(snapshot) {
    // When the invitation is absent, only the administrator can pass this get.
    if (!snapshot.exists()) return {admin:true,ownerUid:uid,email:'',trips:[]};
    const row = snapshot.data();
    const admin = row.ownerUid === uid;
    if (!row.ownerUid || !row.email || (!admin && row.email !== email) ||
        !Array.isArray(row.trips) || row.trips.length > 100 || !row.trips.every(validId))
      throw failure(403);
    return {admin,ownerUid:row.ownerUid,email:row.email,trips:[...new Set(row.trips)]};
  }
  function refreshWatches() {
    for (const [key, stop] of watched) {
      if (!allowed(key) || !onChange) {stop();watched.delete(key)}
    }
    if (!onChange || model.admin) return;
    for (const raw of model.trips) {
      const key = prefix + raw;
      if (watched.has(key)) continue;
      let previous;
      const stop = fs.onSnapshot(ref(key), {includeMetadataChanges:true}, snap => {
        if (!onChange || !allowed(key) || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
        const version = snap.data()?.version;
        if (version !== previous) {previous=version;onChange()}
      }, err => {
        if (!onChange || !allowed(key)) return;
        if (err.code === 'permission-denied') onChange();
        else onError(err);
      });
      watched.set(key,stop);
    }
  }
  function apply(next) {
    guard();
    if (model && (model.admin !== next.admin || model.ownerUid !== next.ownerUid)) throw failure(403);
    if (model && model.email === next.email && JSON.stringify(model.trips) === JSON.stringify(next.trips)) return;
    model = next;
    if(onChange)local?.authorize(next);
    revision++;
    refreshWatches();
    onChange?.();
  }
  async function refresh() {
    guard();
    const before = revision;
    let snap;
    try {snap=await fs.getDocFromServer(pair)}
    catch(e){
      if(e.code==='permission-denied')onDenied?.();
      throw e;
    }
    guard();
    if (before === revision) apply(decode(snap));
    return model;
  }
  function resume(group) {
    guard();
    if(model){local?.authorize(model);return}
    if(!group||typeof group.ownerUid!=='string'||group.admin!==(group.ownerUid===uid)||
      (!group.admin&&group.email!==email)||!Array.isArray(group.trips)||
      group.trips.length>100||!group.trips.every(validId))throw failure(403);
    apply(structuredClone(group));
  }
  function listen(changed, failed, revoked) {
    onChange=changed;onError=failed;onDenied=revoked;
    refreshWatches();
    const stop=fs.onSnapshot(pair,{includeMetadataChanges:true},snap=>{
      if (!onChange || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      try {apply(decode(snap))} catch(e) {if(e.code===403)onDenied();else failed(e)}
    }, e => {
      if (!onChange) return;
      if(e.code==='permission-denied')onDenied();
      else failed(e);
    });
    return () => {stop();onChange=onError=onDenied=null;refreshWatches()};
  }
  async function listing() {
    const group = await refresh();
    if (group.admin) return [];
    const rows = await Promise.all(group.trips.map(async raw => {
      const id = prefix + raw;
      try {
        const snapshot = await fs.getDocFromServer(ref(id));
        if (!allowed(id) || !snapshot.exists()) return null;
        const h = parseHead(snapshot);
        return h.parts && !h.deletedAt ? {id,version:h.version} : null;
      } catch(e) {
        if (e.code===410 || e.code==='permission-denied') return null;
        throw e;
      }
    }));
    return rows.filter(Boolean);
  }
  // Do not silently grant a new partner access from a stale, open dialog.
  async function edit(expected, op, id) {
    guard();
    if (!model?.admin) throw failure(403);
    const before = revision;
    try {
      const next = await fs.runTransaction(store, async tx => {
        guard();
        const current = decode(await tx.get(pair));
        if (!current.admin || current.email !== expected) throw failure(409);
        const data = op(current);
        if (id && data?.trips.includes(id)) {
          const snap=await tx.get(own(id));
          if (!snap.exists() || !parseHead(snap).parts || snap.data().deletedAt) throw failure(409);
        }
        guard();
        if (data) tx.set(pair, {ownerUid:uid,email:data.email,trips:data.trips});
        else tx.delete(pair);
        return data || {admin:true,ownerUid:uid,email:'',trips:[]};
      });
      if (before===revision) apply(next);
      else await refresh();
    } catch(e) {
      if(e.code==='permission-denied')throw failure(403);
      if(e.code===409)await refresh().catch(()=>{});
      throw e;
    }
  }
  const api = Object.freeze({
    received,
    state() {return {admin:model.admin,email:model.email,trips:[...model.trips]}},
    async link(address) {
      const next = String(address||'').trim().toLowerCase();
      if(next===email || next.length>254 || !/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(next))throw failure(400);
      return edit('', current=>({...current,email:next,trips:[]}));
    },
    async unlink(expected) {
      if(!expected)throw failure(409);
      return edit(expected,()=>null);
    },
    async setShared(id,enable,expected) {
      if(!expected || !validId(id))throw failure(400);
      return edit(expected, current=>{
        const trips=new Set(current.trips);
        if(enable)trips.add(id);else trips.delete(id);
        if(trips.size>100)throw failure(400);
        return {...current,trips:[...trips]};
      },id);
    }
  });
  // If a second owner device trashes a just-shared trip, revoke the grant in
  // the same transaction, so restoring it cannot restore the invitation.
  async function beforeTrash(tx, id) {
    if(received(id))throw failure(403);
    if(!model.admin)return;
    const group=decode(await tx.get(pair));
    if(group.trips.includes(id))tx.update(pair,{trips:group.trips.filter(t=>t!==id)});
  }
  return {api,received,idOf,ref,allowed,refresh,listen,listing,beforeTrash,resume,currentAccess:()=>model};
}
