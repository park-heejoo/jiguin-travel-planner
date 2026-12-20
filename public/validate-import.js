// Validate parsed tripnote-study-1 data before assigning a new ID or saving.
function validateImport(v) {
  const check = ok => { if (!ok) throw new Error('여행 파일의 형식이나 내용이 올바르지 않아요.'); };
  const text = s => typeof s === 'string';
  const named = s => text(s) && s.trim().length > 0;
  const key = s => text(s) && /^[A-Za-z0-9_-]{1,128}$/.test(s) &&
    s !== 'prototype' && !Object.hasOwn(Object.prototype, s);
  const clock = s => text(s) && (!s || /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?$/.test(s));
  const record = o => o && typeof o === 'object' && !Array.isArray(o) &&
    Object.getPrototypeOf(o) === Object.prototype;
  // Only known fields may contain objects or arrays. Keep legacy scalar metadata.
  function fields(o, nested, strings) {
    check(record(o));
    for (const [k, x] of Object.entries(o)) {
      check(key(k) && (nested.includes(k) || x === null || text(x) ||
        typeof x === 'boolean' || Number.isFinite(x)));
    }
    for (const k of strings) check(o[k] == null || text(o[k]));
  }
  fields(v, ['days','custom','saved','bookings'], ['cities','country']);
  check(named(v.name) && (v.id === undefined || key(v.id)));
  check(text(v.start) && /^\d{4}-\d{2}-\d{2}$/.test(v.start) && !v.start.startsWith('0000'));
  const start = new Date(v.start + 'T00:00:00Z');
  check(Number.isFinite(start.valueOf()) && start.toISOString().slice(0,10) === v.start);
  check(Array.isArray(v.days) && v.days.length >= 1 && v.days.length <= 60);
  check(record(v.custom) && Array.isArray(v.saved) && Array.isArray(v.bookings));
  for (const [id, p] of Object.entries(v.custom)) {
    check(key(id));
    fields(p, ['xy'], ['address','city','tag','category','cn','note','ic','img']);
    check(named(p.name) && (!p.ic || key(p.ic)) && (!p.img || key(p.img)));
    if (p.unlocated != null) check(typeof p.unlocated === 'boolean' && (!p.unlocated || p.xy == null));
    if (p.xy != null) check(Array.isArray(p.xy) && p.xy.length === 2 &&
      p.xy.every(Number.isFinite) && Math.abs(p.xy[0]) <= 85.051129 && Math.abs(p.xy[1]) <= 180);
  }
  function resolvePlace(id) {
    check(key(id) && (Object.hasOwn(v.custom,id) || Object.hasOwn(PLACES,id)));
    return v.custom[id] || PLACES[id];
  }
  // A reservation may have a name and time before its address is known.
  // Ordinary text notes must never be interpreted as itinerary stops.
  function stopPlace(id) {
    const p = resolvePlace(id);
    return p.xy != null || p.unlocated === true;
  }
  for (const id of v.saved) resolvePlace(id);
  for (const d of v.days) {
    fields(d, ['stops'], ['title','city']);
    check(Array.isArray(d.stops));
    const seen = new Set();
    for (const s of d.stops) {
      check(Array.isArray(s) && s.length === 2 && clock(s[1]));
      check(stopPlace(s[0]) && !seen.has(s[0]));
      seen.add(s[0]);
    }
  }
  const bookingIds = new Set();
  const dayIndex = i => Number.isInteger(i) && i >= 0 && i < v.days.length;
  for (const b of v.bookings) {
    fields(b, ['point'], ['city','to','subfrom','subto','seat','info','flightNumber','placeFrom','placeTo','fromPinName','toPinName','fromAddress','toAddress']);
    for (const ref of [b.placeFrom,b.placeTo]) if (ref) check(key(ref));
    for (const [lat,lon] of [[b.fromLat,b.fromLon],[b.toLat,b.toLon]]) {
      if (lat != null || lon != null) check(Number.isFinite(lat) && Math.abs(lat)<=85.051129 &&
        Number.isFinite(lon) && Math.abs(lon)<=180);
    }
    check(key(b.id) && !bookingIds.has(b.id) && key(b.kind) && Object.hasOwn(KIND,b.kind));
    bookingIds.add(b.id);
    check(named(b.from) && dayIndex(b.day) && clock(b.at) && (b.end == null || clock(b.end)));
    if (b.until != null) check(dayIndex(b.until) && b.until >= b.day);
    if (b.guests != null && b.guests !== '') check((text(b.guests) || typeof b.guests === 'number') &&
      Number.isSafeInteger(Number(b.guests)) && Number(b.guests) >= 1);
    if (b.point != null) {
      check(Array.isArray(b.point) && b.point.length <= 2);
      for (const id of b.point) check(stopPlace(id));
    }
  }
  return v;
}
