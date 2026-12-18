// Run "node --test tests/order.test.mjs" on Node 22+. All fetches, including HEAD, are mocked.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const origin = 'https://demo-jiguin.web.app';
const endpoint = 'https://resolver.example/v2/pin';
const maps = 'https://www.google.com';
const id = '0x60123456789abcdf:0x1234567890abcd';
const other = '0x60123456789abcdf:0xfedcba987654321';
const short = 'https://maps.app.goo.gl/AbCdEfgh123456789';
const tagged = short + '?g_st=ac';
const canonical = maps + '/maps/place/data=!1s' + id;
const pageUrl = maps + '/maps/place/Example/data=!4m2!3m1!1s' + id;
const pb = '!1m1!1s' + id;
const fullPB = pb + '!2m1!1e1';
const previewPath = '/maps/preview/place';
const preload = key => previewPath + '?hl=en&amp;pb=!1m1!1s' + encodeURIComponent(key) + '!2m1!1e1';
const pin = [32.8823, 138.03862];
const wrongPin = [37.53016, 126.93578];
const camera = [32.8888, 138.03333];
const jump = url => new Response(null, { status: 302, headers: { location: url } });
const html = s => new Response(s, { headers: { 'content-type': 'text/html; charset=UTF-8' } });
const failed = () => new Response(null, { status: 500 });
const responseData = ({ key = id, coords = pin, encoded = false } = {}) => {
  const data = [];
  data[6] = [];
  data[6][9] = [null, null, ...coords];
  data[6][10] = key;
  data[6][11] = 'Example';
  return encoded ? new Response(")]}'\n" + JSON.stringify(data), {
    headers: { 'content-type': 'application/json' }
  }) : Response.json(data);
};

function fixture(type) {
  switch (type) {
    case 'empty': return Response.json([]);
    case 'strings': return responseData({ coords: pin.map(String) });
    case 'bad-id': return responseData({ key: other, coords: wrongPin });
    case 'malformed-lat': return responseData({ coords: ['34.1234abc', '138.03862'] });
    case 'blank-lat': return responseData({ coords: [' ', '138.03862'] });
    case 'missing-lng': return responseData({ coords: ['32.8823', null] });
    case 'range': return responseData({ coords: [91.005, 139.8] });
    case 'prefixed': return responseData({ encoded: true });
    default: return responseData();
  }
}

function denial(kind) {
  switch (kind) {
    case 'consent': return jump('https://consent.google.com/m?continue=maps');
    case 'sorry': return jump(maps + '/sorry/index?continue=maps');
    case 'consent-html': return html('<title>Before you continue to Google</title><form action="https://consent.google.com/save"></form>');
    case 'sorry-html': return html('<title>https://www.google.com/sorry/index</title><form action="/sorry/index">Our systems have detected unusual traffic from your computer network.</form>');
    default: return new Response(null, { status: kind });
  }
}

const previousFetch = globalThis.fetch;
const stray = [];
let active;
globalThis.fetch = async (input, init) => {
  const r = new Request(input, init);
  if (!active) {
    stray.push(r.url);
    return failed();
  }
  const state = active;
  const { config, steps, errors } = state;
  const url = new URL(r.url);
  const fail = reason => {
    errors.push(reason + ' • ' + r.method + ' ' + r.url);
    return failed();
  };
  if (state.stopped) return fail('Another fetch after an access denial');
  if (steps.length >= 8) return fail('Too many attempts');
  if (r.redirect !== 'manual') return fail('Missing redirect validation');
  if (r.credentials === 'include' || ['cookie','cookie2','authorization','proxy-authorization'].some(h => r.headers.has(h)))
    return fail('Unexpected outgoing credentials');
  if (url.username || url.password) return fail('Unexpected credentials in URL');
  let stage;
  const isPage = [canonical, pageUrl].includes(url.origin + decodeURIComponent(url.pathname));
  if ([short, tagged].includes(r.url) && r.method === 'HEAD') {
    stage = 'short';
  } else if (isPage && r.method === 'HEAD') {
    stage = 'head-page';
  } else if (isPage && r.method === 'GET') {
    stage = 'page';
  } else if (url.origin === maps && url.pathname === previewPath && r.method === 'GET') {
    const arg = url.searchParams.get('pb');
    if (arg === pb) stage = 'quick';
    else if (arg === fullPB && url.searchParams.get('hl') === 'en') stage = 'preload';
    else return fail('Wrong ID, malformed or unapproved preview');
  } else return fail('Foreign host, wrong method or unapproved endpoint');
  steps.push(stage);
  if (stage === config.stopAt) {
    state.stopped = true;
    return denial(config.stop);
  }
  switch (stage) {
    case 'short': return jump(config.destination ?? pageUrl);
    case 'head-page': if(config.move)return jump(config.move); return new Response(null, { status: 200 });
    case 'quick': return fixture(config.quick);
    case 'page': return html('<html><head><title>Example - Google Maps</title>' +
      '<meta property="og:url" content="' + maps + '/maps/place/Example/@' + camera.join(',') + ',16z">' +
      '<link rel="preload" as="fetch" href="' + (config.href ?? preload(id)) + '"></head></html>');
    case 'preload': return fixture(config.full);
    default: return fail('Unhandled stage');
  }
};

after(() => {
  globalThis.fetch = previousFetch;
  assert.deepEqual(stray, [], 'No requests outside the test');
});
const { default: worker } = await import('../resolver/direct.mjs');

async function check(config, expected, source) {
  const state = { config, steps: [], errors: [] };
  const request = new Request(endpoint, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'text/plain' },
    body: config.body ?? tagged
  });
  let result;
  active = state;
  try {
    result = await worker.fetch(request, {}, { waitUntil() {} });
  } finally {
    active = undefined;
  }
  const responseText = await result.text();
  const detail = [state.steps.join(' → '), result.status, result.headers.get('X-Pin-Source'), responseText.slice(0, 180)].join(' • ');
  assert.deepEqual(state.errors, [], state.errors.join(', ') + ' • ' + detail);
  if(config.move||config.stopAt==='head-page'){
    assert.deepEqual(state.steps,['short','head-page']);
    assert.equal(result.headers.get('x-pin-steps'),'short-head,place-head');
  }
  if(config.stopAt){
    assert.ok(result.headers.get('x-pin-stop'));
    assert.match(result.headers.get('access-control-expose-headers'),/X-Pin-Stop/);
  }
  if (config.stopAt) assert.ok(state.stopped, 'Denial fixture was never exercised • ' + detail);
  const filtered = state.steps.filter(s => s !== 'head-page');
  if (state.steps.includes('head-page')) {
    assert.equal(state.steps.filter(s => s === 'head-page').length, 1, detail);
    assert.ok(expected.includes('page') || expected.includes('short') || expected.includes('quick'), detail);
    assert.ok(config.move||config.stopAt==='head-page'||state.steps.indexOf('head-page') < state.steps.length - 1, 'Extra HEAD after terminal request • ' + detail);
  }
  assert.deepEqual(filtered, expected, detail);
  if (source) {
    assert.equal(result.status, 200, detail);
    assert.equal(result.headers.get('access-control-allow-origin'), origin, detail);
    assert.equal(result.headers.get('X-Pin-Source'), source, detail);
    const output = JSON.parse(responseText);
    assert.deepEqual([output.lat, output.lng], pin, detail);
    assert.notEqual(output.approximate, true, detail);
  } else if (result.ok) {
    assert.ok(expected.includes('quick'), 'Untrusted input was accepted • ' + detail);
    const output = JSON.parse(responseText);
    assert.equal(output.approximate, true, detail);
    const coords = [output.lat, output.lng];
    assert.ok(coords.every(Number.isFinite) && Math.abs(coords[0]) <= 90 && Math.abs(coords[1]) <= 180, detail);
    for (const wrong of [pin, wrongPin, camera]) assert.notDeepEqual(coords, wrong, detail);
    assert.ok(!['id-lookup', 'page-preload'].includes(result.headers.get('X-Pin-Source')), detail);
  } else {
    assert.ok(result.status >= 400, detail);
  }
}

const fullLookup = ['short', 'quick', 'page', 'preload'];
test('tagged short link expands by HEAD, then exact ID ends the lookup', () =>
  check({}, ['short', 'quick'], 'id-lookup'));
test('bare link uses the same quick lookup', () =>
  check({ body: short }, ['short', 'quick'], 'id-lookup'));
test('canonical ID skips expansion', () =>
  check({ body: canonical }, ['quick'], 'id-lookup'));
test('quick lookup accepts numeric strings and emits numbers', () =>
  check({ quick: 'strings' }, ['short', 'quick'], 'id-lookup'));
test('quick lookup parses the Google JSON prefix', () =>
  check({ quick: 'prefixed' }, ['short', 'quick'], 'id-lookup'));
test('ordinary miss reads page and then the verified preload', () =>
  check({ quick: 'empty' }, fullLookup, 'page-preload'));
test('canonical miss also reads page and verified preload', () =>
  check({ body: canonical, quick: 'empty' }, ['quick', 'page', 'preload'], 'page-preload'));
test('preload accepts numeric strings', () =>
  check({ quick: 'empty', full: 'strings' }, fullLookup, 'page-preload'));
test('a mismatched quick ID cannot supply the pin', () =>
  check({ quick: 'bad-id' }, fullLookup, 'page-preload'));
test('both mismatched IDs cannot supply the pin', () =>
  check({ quick: 'bad-id', full: 'bad-id' }, fullLookup));
test('preload with unrelated ID is never fetched', () =>
  check({ quick: 'empty', href: preload(other) }, ['short', 'quick', 'page']));
test('foreign preload site is never fetched', () =>
  check({ quick: 'empty', href: 'https://example.org' + preload(id) }, ['short', 'quick', 'page']));
for (const value of ['malformed-lat', 'blank-lat', 'missing-lng', 'range']) {
  test('no exact pin for ' + value, () => check({ quick: value, full: value }, fullLookup));
}
for (const [label, body] of [
  ['empty input', ''],
  ['untrusted domain', 'https://example.org/maps/place/data=!1s' + id],
  ['spoofed host', 'https://maps.app.goo.gl.example.org/AbCdEfgh123456789'],
  ['misleading authority', 'https://maps.app.goo.gl@example.org/AbCdEfgh123456789'],
  ['insecure scheme', 'http://maps.app.goo.gl/AbCdEfgh123456789'],
  ['non-map URL', maps + '/search?q=' + id]
]) test('no request for ' + label, () => check({ body }, []));
test('short link cannot redirect to another service', () =>
  check({ destination: 'https://example.org/maps/place/data=!1s' + id }, ['short']));

for (const stop of [403, 429, 'consent', 'sorry', 'consent-html', 'sorry-html']) {
  for (const stopAt of ['short', 'quick', 'page', 'preload']) {
    if (stopAt === 'short' && String(stop).endsWith('-html')) continue;
    test('stop immediately on ' + stop + ' during ' + stopAt, () => check({
      quick: 'empty', stopAt, stop
    }, fullLookup.slice(0, fullLookup.indexOf(stopAt) + 1)));
  }
}

const movedMarker=pageUrl+'!3d'+pin[0]+'!4d'+pin[1];
test('final same-ID marker ends expansion without preview requests',()=>
 check({move:movedMarker},['short'],'marker'));
test('same name but changed ID in marker redirect is rejected',()=>
 check({move:movedMarker.replace(id,other)},['short']));
test('stop at place HEAD challenge before any ID lookup',()=>
 check({stopAt:'head-page',stop:'sorry'},['short']));
