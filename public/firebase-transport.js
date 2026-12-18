import {createFamily} from './family.js?v=3bdeb37878c4';
// Firebase Hosting build. The caller supplies the full modular Firestore SDK.
// Only heads are watched. UTF-8 JSON lives in numbered binary documents so
// large trips don't exceed the single-document limit or split Unicode strings.
export function createFirebaseTransport(fs, store, auth, user, local) {
  const PART = 750_000, LIMIT = 6_000_000;
  const error = code => Object.assign(new Error('Trip sync failed'), {code});
  const uid = user?.uid;
  function checkOwner() {
    if (!uid || !auth.currentUser) throw error(401);
    if (auth.currentUser.uid !== uid) throw error(403);
  }
  checkOwner();
  const trips = fs.collection(store, 'owners', uid, 'trips');
  const part = (ref, n) => fs.doc(ref, 'parts', String(n));
  const mapError = e => {
    if (e?.code === 'permission-denied') return error(403);
    if (e?.code === 'unauthenticated') return error(401);
    return e;
  };
  function validId(id) {
    return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(id) &&
      !Object.hasOwn(Object.prototype, id) && !/^__.*__$/.test(id);
  }
  function metadata(snapshot) {
    const h = snapshot.data();
    if (!validId(snapshot.id) || typeof h?.version !== 'string' ||
        !/^[A-Za-z0-9]{20}$/.test(h.version) || !Number.isInteger(h.parts) ||
        h.parts < 0 || h.parts > LIMIT / PART) throw error(400);
    return h;
  }
  const sharing = createFamily(fs,store,user,checkOwner,error,validId,metadata,local);
  function tripData(id, data) {
    const t = data?.trip;
    if (!t || t.id !== id || typeof t.name !== 'string' ||
        typeof t.start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.start) ||
        !Array.isArray(t.days) || !t.days.length || t.days.length > 60 ||
        !Array.isArray(t.saved) || !Array.isArray(t.bookings) ||
        !t.custom || typeof t.custom !== 'object' || Array.isArray(t.custom) ||
        !Number.isSafeInteger(data.deletedAt) || data.deletedAt < 0) throw error(400);
    // Shared writes originate on another account. Validate their nested records
    // and places before exposing any of the content to the renderer.
    if (typeof window !== 'undefined' && typeof window.validateImport === 'function') {
      try {window.validateImport(t)} catch {throw error(400)}
    }
    return {trip:t, deletedAt:data.deletedAt};
  }
  async function read(id) {
    const ref = sharing.ref(id);
    // A transaction keeps the head and all chunks on a single revision even
    // when a second device replaces the trip while this device is reading it.
    const {head, docs} = await fs.runTransaction(store, async tx => {
      checkOwner();
      const snapshot = await tx.get(ref);
      if (!snapshot.exists()) throw error(404);
      const head = metadata(snapshot);
      const docs = await Promise.all(Array.from({length:head.parts}, (_, i) => tx.get(part(ref, i))));
      return {head, docs};
    });
    const {version, parts} = head;
    if (!parts) return {id, version, data:{purged:true}};
    const bytes = new Uint8Array(parts * PART);
    let size = 0;
    for (const doc of docs) {
      const p = doc.data();
      if (p?.version !== version || !(p.payload instanceof fs.Bytes)) throw error(400);
      const block = p.payload.toUint8Array();
      if (!block.length || block.length > PART) throw error(400);
      bytes.set(block, size);
      size += block.length;
    }
    let data;
    try { data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes.subarray(0, size))); }
    catch { throw error(400); }
    if (!sharing.allowed(id)) throw error(410);
    // The new head is authoritative. The earlier personal version stored
    // deletedAt only inside the payload, so old trips need no migration.
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw error(400);
    if (head.deletedAt !== undefined) data.deletedAt = head.deletedAt;
    const normalized = tripData(ref.id, data);
    if (sharing.received(id) && normalized.deletedAt) throw error(410);
    normalized.trip.id = id;
    return {id,version,data:normalized};
  }
  async function put({id, base, data}) {
    if (typeof base !== 'string' || base.length > 60) throw error(400);
    const ref = sharing.ref(id);
    const received = sharing.received(id);
    const deletedAt = data?.purged ? 0 : data?.deletedAt;
    if (received && (deletedAt !== 0 || data?.purged || !base)) throw error(403);
    if (!data?.purged && data?.trip?.id !== id) throw error(400);
    if (received) data = {...data,trip:{...data.trip,id:ref.id}};
    // Snapshot before awaiting anything. A pending edit may change the UI copy.
    let bytes = new Uint8Array();
    if (data?.purged !== true) {
      try { bytes = new TextEncoder().encode(JSON.stringify(tripData(ref.id, data))); }
      catch { throw error(400); }
      if (bytes.length > LIMIT) throw error(413);
    }
    const parts = Math.ceil(bytes.length / PART);
    const version = fs.doc(trips).id;
    const blocks = Array.from({length:parts}, (_, i) =>
      fs.Bytes.fromUint8Array(bytes.subarray(i * PART, (i + 1) * PART)));
    return fs.runTransaction(store, async tx => {
      checkOwner();
      const snapshot = await tx.get(ref);
      checkOwner();
      const old = snapshot.exists() ? metadata(snapshot) : {version:'', parts:0};
      if (old.version !== base) throw error(409);
      // Zero parts is a tombstone. Keeping its revision prevents resurrection.
      if (deletedAt || !parts) await sharing.beforeTrash(tx,id);
      if (!sharing.allowed(id)) throw error(410);
      checkOwner();
      tx.set(ref, {version, parts, deletedAt});
      blocks.forEach((payload, i) => tx.set(part(ref, i), {version, payload}));
      for (let i = parts; i < old.parts; i++) tx.delete(part(ref, i));
      return {version};
    });
  }
  async function request(query = '', body) {
    const id = body != null ? body.id : new URLSearchParams(query).get('id');
    try {
      checkOwner();
      let result;
      if (body != null) result = await put(body);
      else if (id != null) result = await read(id);
      else {
        // A cached listing alone cannot establish that a dirty upload is safe.
        const [snapshot, shared] = await Promise.all([fs.getDocsFromServer(trips), sharing.listing()]);
        result = {items:snapshot.docs.map(doc => ({id:doc.id, version:metadata(doc).version}))
          .concat(shared.filter(item => sharing.allowed(item.id)))};
      }
      checkOwner();
      return result;
    } catch (e) {
      if (sharing.received(id) && e.code==='permission-denied') {
        await sharing.refresh().catch(()=>{});
        if (!sharing.allowed(id)) throw error(410);
      }
      throw mapError(e);
    }
  }
  function listen(onChanged, onError, onRevoked) {
    checkOwner();
    let previous;
    const stopFamily=sharing.listen(onChanged,e=>onError(mapError(e)),onRevoked);
    const stopOwn=fs.onSnapshot(trips, {includeMetadataChanges:true}, snapshot => {
      if (auth.currentUser?.uid !== uid) return;
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
        previous = undefined;
        return;
      }
      const signature = snapshot.docs.map(d => d.id + ':' + d.data().version).join(',');
      if (signature === previous) return;
      previous = signature;
      onChanged();
    }, e => {
      if(auth.currentUser?.uid!==uid)return;
      if(e.code==='permission-denied')onRevoked();
      else onError(mapError(e));
    });
    return ()=>{stopFamily();stopOwn()};
  }
  // Separate owner-only document. No collection listener, travel cache or backup.
  async function flights({action='lookup',key,...flight},normalize,lookup){
    try {
      checkOwner();
      const ref=fs.doc(store,'owners',uid,'private','flight');
      if(action==='save'||action==='remove'){
        const serviceKey=normalize(key);
        if(action==='save'&&!serviceKey)return {error:'auth'};
        await fs.runTransaction(store,async tx=>{
          checkOwner();
          if(action==='remove')tx.delete(ref);
          else tx.set(ref,{serviceKey});
        });
        checkOwner();
        return {saved:action==='save'};
      }
      if(action!=='status'&&action!=='lookup')return {error:'input'};
      if(action==='status'||key===undefined){
        const doc=await fs.getDocFromServer(ref);
        checkOwner();
        if(doc.metadata?.fromCache||doc.metadata?.hasPendingWrites)return {error:'storage'};
        if(action==='status')return {saved:doc.exists()};
        if(!doc.exists())return {error:'missing'};
        key=doc.data().serviceKey;
      }
      checkOwner();
      const results=await lookup({...flight,key});
      checkOwner();
      return results;
    }catch(e){return {error:[401,403].includes(e.code)?'login':'storage'}}
  }
  return {request, listen, flights, family:sharing.api, checkAccess:sharing.refresh, resume:sharing.resume, currentAccess:sharing.currentAccess};
}
