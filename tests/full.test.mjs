// Run node --test tests/full.test.mjs. Only synthetic fixtures, no external traffic.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const app = 'https://demo-jiguin.web.app';
const endpoint = 'https://resolver.example/v2/pin';
const short = 'https://maps.app.goo.gl/AbCdEfgh123456789';
const tagged = short + '?g_st=ac';
const maps = 'https://www.google.com';
const fid = '0x60123456789abcdf:0x1234567890abcd';
const other = '0x60123456789abcdf:0x99999999999999';
const pin = [35.1234567, -139.2345678];
const camera = [34.456789, -138.123456];
const marker = '!3d' + pin[0] + '!4d' + pin[1];
const prefix = maps + '/maps/place/Example/';
const featureURL = prefix + 'data=!4m2!3m1!1s' + fid;
const previewPath = '/maps/preview/place';
const idOnly = maps + '/maps?ftid=' + fid;
const idPath = '/maps/place/data=!1s' + fid;
const clientURL = maps + idPath;
const previewPB = id => '!1m1!1s' + id;
const preloadedPB = id => previewPB(id) + '!2m1!1e1';
const preloadHref = id => previewPath + '?hl=en&amp;pb=' + preloadedPB(encodeURIComponent(id));
const redirect = location => new Response(null, { status: 302, headers: { Location: location } });
const html = source => new Response(source, { headers: { 'content-type': 'text/html; charset=UTF-8' } });
const deny = status => new Response('refused', { status });
const rejected = () => new Response('unexpected request', { status: 500 });

function featureJSON(id, coords, name) {
  const data = [];
  data[6] = [];
  data[6][9] = [null, null, ...coords];
  data[6][10] = id;
  if (name !== undefined) data[6][11] = name;
  return data;
}

function page(config) {
  const name = config.title ?? 'Example';
  const href = config.preload ?? preloadHref(fid);
  const meta = config.image
    ? '<meta property="og:image" content="https://maps.googleapis.com/maps/api/staticmap?center=' +
      camera.join('%2C') + '&amp;zoom=16">'
    : '';
  return html('<!doctype html><html><head><title>' + name + ' - Google Maps</title>' +
    '<meta property="og:title" content="' + name + '">' + meta +
    '<meta property="og:url" content="' + prefix + '@' + camera.join(',') + ',16z">' +
    '<link rel="preload" as="fetch" href="' + href + '">' +
    '</head><body></body></html>');
}

// Record failures even when the worker catches exceptions or returns a safe error.
const originalFetch = globalThis.fetch;
const outside = [];
let active;
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  if (!active) {
    outside.push(req.url);
    return rejected();
  }
  const { config, calls, violations } = active;
  const url = new URL(req.url);
  const bad = reason => {
    violations.push(reason + ' • ' + req.url);
    return rejected();
  };
  const finish = response => {
    active.closed = true;
    return response;
  };
  calls.push(req.url);
  if (active.closed) return bad('Attempt after denial or consent');
  if (calls.length > 7) return bad('Excessive requests');
  const checkPage=calls.length===2&&calls[0]===short&&req.url===featureURL;
  const requiredMethod=(calls.length===1&&config.body!==clientURL)||checkPage?'HEAD':'GET';
  if (req.method !== requiredMethod || req.redirect !== 'manual') return bad('Unexpected method or redirect behavior');
  if (req.credentials === 'include' || ['cookie', 'cookie2', 'authorization', 'proxy-authorization'].some(h => req.headers.has(h)))
    return bad('Cookies or credentials');
  if(checkPage)return new Response(null,{status:200});
  if (calls.length === 1 && config.body !== clientURL) {
    if (![short, tagged].includes(req.url)) return bad('Unexpected initial short link');
    if (config.blockShort) return finish(deny(config.blockShort));
    if (config.consent === 'short') return finish(redirect('https://consent.google.com/m'));
    return redirect(config.redirect ?? featureURL);
  }
  if (url.origin !== maps || url.username || url.password) return bad('Unapproved host');
  const directPage = config.redirect && req.url === config.redirect && url.pathname.startsWith('/maps/');
  const canonical = decodeURIComponent(url.pathname) === new URL(featureURL).pathname ||
    ((config.redirect === idOnly || config.body === clientURL) && decodeURIComponent(url.pathname) === idPath);
  const preview = url.pathname === previewPath;
  if (!canonical && !preview && !directPage) return bad('Unapproved Maps path');
  if (preview) {
    const pb = url.searchParams.get('pb');
    if (pb !== previewPB(fid) && pb !== preloadedPB(fid)) return bad('Wrong feature ID or malformed preview request');
    if (pb === preloadedPB(fid)) {
      if (url.searchParams.get('hl') !== 'en') return bad('Preload query was not retained');
      if (!active.readPage) return bad('Used preload before reading place page');
      active.usedPreload = true;
    }
  }
  if (config.blockMaps) return finish(deny(config.blockMaps));
  if (config.consent === 'redirect') return finish(redirect('https://consent.google.com/m?continue=maps'));
  if (config.consent === 'html') return finish(html(
    '<title>Before you continue to Google</title><form action="https://consent.google.com/save"></form>'
  ));
  if (preview) {
    const basic = url.searchParams.get('pb') === previewPB(fid);
    if (basic) active.usedBasic = true;
    if (config.blockPreview) return finish(deny(config.blockPreview));
    if (config.consent === 'preview') return finish(redirect('https://consent.google.com/m?continue=maps'));
    if (config.empty || (basic && config.emptyBasic) || (!basic && config.emptyPreload)) return Response.json([]);
    const data = featureJSON(config.payloadID ?? fid, config.coords ?? pin, config.payloadName);
    return Response.json(data);
  }
  if (canonical) {
    if (!active.usedBasic) return bad('Place page requested before ID');
    active.readPage = true;
    if (config.noPreload) return html('<title>Example - Google Maps</title>');
    return page(config);
  }
  return html('<!doctype html><title>Maps</title>');
};
after(() => {
  globalThis.fetch = originalFetch;
  assert.deepEqual(outside, [], 'Unexpected requests outside test');
});
const { default: worker } = await import('../resolver/direct.mjs');

async function run(config = {}, expectation = 'reject') {
  const trace = { config, calls: [], violations: [] };
  let response;
  active = trace;
  try {
    response = await worker.fetch(new Request(endpoint, {
      method: 'POST', headers: { Origin: app, 'Content-Type': 'text/plain' }, body: config.body ?? tagged
    }), {}, { waitUntil() {} });
  } finally {
    active = undefined;
  }
  assert.deepEqual(trace.violations, [], 'Outbound policy violation: ' + trace.violations.join(', '));
  if (config.noFetch) assert.deepEqual(trace.calls, []);
  else assert.ok(trace.calls.length > 0, 'The worker never tried the short link');
  if (config.requireBasic) assert.ok(trace.usedBasic, 'Expected the ID-only preview request');
  if (config.body === clientURL) {
    const initial = new URL(trace.calls[0]);
    assert.equal(initial.pathname, previewPath, 'Canonical ID-only client path should try a quick preview first');
    assert.equal(initial.searchParams.get('pb'), previewPB(fid));
    if (config.quickOnly) assert.equal(trace.calls.length, 1, 'Should stop after the successful quick lookup');
  }
  if (config.blockPreview || config.consent === 'preview') assert.ok(trace.closed, 'Expected the preview denial');
  assert.ok(response instanceof Response);
  const text = await response.text();
  const details = 'HTTP ' + response.status + ' ' + text.slice(0, 280) + ' • ' + trace.calls.join(' → ');
  if (expectation === 'match') {
    assert.equal(response.status, 200, details);
    assert.equal(response.headers.get('access-control-allow-origin'), app);
    const result = JSON.parse(text);
    assert.deepEqual([result.lat, result.lng ?? result.lon], pin, details);
    assert.notEqual(result.approximate, true, details);
    assert.notEqual(result.exact, false, details);
    assert.notEqual(result.precision, 'approximate', details);
    if (config.emptyBasic) assert.ok(trace.usedPreload, 'No matched, HTML-decoded preload request');
    return;
  }
  if (expectation === 'uncertain' && response.ok) {
    const result = JSON.parse(text);
    assert.ok(result.approximate === true || result.exact === false || result.precision === 'approximate', details);
    const candidate = [result.lat, result.lng ?? result.lon];
    assert.ok(candidate.every(Number.isFinite), details);
    assert.ok(Math.abs(candidate[0]) <= 90 && Math.abs(candidate[1]) <= 180, details);
    assert.notDeepEqual(candidate, pin, 'Returned an unrelated pin');
    if (config.viewportOnly) {
      assert.equal(result.approximate, true, details);
    } else {
      assert.notDeepEqual(candidate, camera, 'Returned a camera center as a pin');
    }
    return;
  }
  assert.ok(response.status >= 400, details);
}

test('marker in direct redirect beats camera', () => run({
  redirect: prefix + '@' + camera.join(',') + ',16z/data=!4m2' + marker
}, 'match'));
test('feature lookup using the bare short URL', () => run({ body: short }, 'match'));
test('tagged URL, only matched HTML-escaped preload has an exact pin', () =>
  run({ emptyBasic: true }, 'match'));
test('empty basic preview, matched preload, correct title', () =>
  run({ emptyBasic: true, payloadName: 'Example' }, 'match'));
test('canonical client ID-only body returns the simple preview immediately', () =>
  run({ body: clientURL, requireBasic: true, quickOnly: true }, 'match'));
test('canonical client ID-only body with empty quick preview falls back to page and verified preload', () =>
  run({ body: clientURL, requireBasic: true, emptyBasic: true }, 'match'));
test('canonical client ID-only body never accepts a mismatching preview ID', () =>
  run({ body: clientURL, requireBasic: true, payloadID: other }, 'uncertain'));
test('ID-only redirect and bare preview success with no preload', () =>
  run({ redirect: idOnly, noPreload: true, requireBasic: true }, 'match'));
test('ID-only redirect with empty simple preview can use the matching preload', () =>
  run({ redirect: idOnly, emptyBasic: true }, 'match'));
test('successful ID request does not need the preload', () =>
  run({ emptyPreload: true, requireBasic: true }, 'match'));
test('ID-only empty data never establishes an exact pin', () =>
  run({ redirect: idOnly, noPreload: true, empty: true, requireBasic: true }, 'uncertain'));
test('ID-only simple preview must itself match the ID', () =>
  run({ redirect: idOnly, noPreload: true, payloadID: other, requireBasic: true }, 'uncertain'));
test('percent-encoded pin', () => run({
  redirect: prefix + 'data=' + marker.replaceAll('!', '%21')
}, 'match'));
test('coordinate query', () => run({
  redirect: maps + '/maps/search/?api=1&query=' + pin.join('%2C')
}, 'match'));

for (const [name, body] of [
  ['empty', ''], ['foreign host', 'https://example.org/maps/place/Example/'],
  ['lookalike', 'https://maps.app.goo.gl.example.org/AbCdEfgh123456789']
]) test('no outbound request for ' + name, () => run({ body, noFetch: true }));

for (const [name, location] of [
  ['untrusted redirect', 'https://example.org/maps/place/Example/data=' + marker],
  ['lookalike site', 'https://www.google.com.example.org/maps/place/Example/data=' + marker],
  ['directions', maps + '/maps/dir/A/B/data=' + marker],
  ['ambiguous markers', prefix + 'data=' + marker + '!3d15.3!4d123.5'],
  ['out-of-range latitude', prefix + 'data=!3d91!4d10'],
  ['out-of-range longitude', prefix + 'data=!3d-20!4d181']
]) test('reject ' + name, () => run({ redirect: location }));

test('viewport center alone is never exact', () =>
  run({ viewportOnly: true, redirect: prefix + '@' + camera.join(',') + ',16z' }, 'uncertain'));
test('wrong preview feature ID', () => run({ payloadID: other }, 'uncertain'));
test('wrong preload feature ID', () => run({ emptyBasic: true, preload: preloadHref(other) }, 'uncertain'));
test('foreign preload is never fetched', () => run({
  emptyBasic: true, preload: 'https://example.org' + preloadHref(fid)
}, 'uncertain'));
test('unrelated metadata name and image center cannot establish an exact pin', () =>
  run({ empty: true, title: 'Unrelated Place', image: true }, 'uncertain'));
test('bad latitude in the matched preview data', () => run({ coords: [92, 15] }, 'uncertain'));
test('bad longitude in the matched preview data', () => run({ coords: [32, -199] }, 'uncertain'));
test('missing coordinates in the matched preview data', () => run({ coords: [null, null] }, 'uncertain'));
test('no coordinates in either preview', () => run({ empty: true }, 'uncertain'));

for (const status of [403, 429]) {
  test('no fallback after short-link ' + status, () => run({ blockShort: status }));
  test('no fallback after Maps ' + status, () => run({ blockMaps: status }, 'uncertain'));
  test('no fallback after preview ' + status, () => run({ blockPreview: status }, 'uncertain'));
  test('no fallback after a canonical client quick preview ' + status, () =>
    run({ body: clientURL, requireBasic: true, blockPreview: status }, 'uncertain'));
  test('no fallback after basic ID preview ' + status, () => run({
    redirect: idOnly, noPreload: true, requireBasic: true, blockPreview: status
  }, 'uncertain'));
}
for (const type of ['short', 'redirect', 'html', 'preview']) {
  test('stop at consent ' + type, () => run({ consent: type }, type === 'short' ? 'reject' : 'uncertain'));
}
