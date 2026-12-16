const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {createSalesV22} = require('../src/sales-v22');
const serve = createSalesV22(path.join(__dirname, '../public/sales-v22'));
function read(url, enabled = false, method = 'GET') {
  const response = {
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = body?.toString() || ''; }
  };
  response.handled = serve({method, url}, response, url.split('?')[0], enabled);
  return response;
}
test('V22 preview stays gated and restricted to its own routes', () => {
  for (const route of ['/v2', '/v2/', '/oferta', '/oferta-v1', '/pro', '/sales-v22/index.html']) {
    assert.equal(read(route).handled, false);
  }
  for (const state of [false, undefined, 'true']) {
    const response = read('/v22/', state);
    assert.equal(response.status, 200);
    assert.equal(response.body.match(/Checkout pendente/g).length, 2);
    assert.doesNotMatch(response.body, /pay\.cakto/);
  }
  assert.equal(read('/v22', false, 'HEAD').body, '');
  assert.equal(read('/v22', false, 'POST').status, 405);
});
test('V22 only passes original attribution keys to the two correct offers', () => {
  const keys = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','src','sck','fbclid'];
  const params = new URLSearchParams(keys.map(k => [k, 'Natal & "Bia"']));
  params.set('email','example');
  const html = read('/v22?' + params, true).body;
  const urls = [...html.matchAll(/href="(https:\/\/pay.cakto.com.br[^"]+)"/g)]
    .map(m => new URL(m[1].replaceAll('&amp;', '&')));
  assert.deepEqual(urls.map(u => u.pathname), ['/mmojb8o_1401039','/i86p27r_1432222']);
  for (const url of urls) {
    assert.deepEqual([...url.searchParams.keys()], keys);
    for (const key of keys) assert.equal(url.searchParams.get(key), params.get(key));
  }
  assert.doesNotMatch(read('/v22?src=' + 'x'.repeat(501), true).body, /\?src=/);
});
test('public demo has no network or private data dependency', () => {
  const script = read('/sales-v22/demo.js');
  assert.equal(script.status, 200);
  assert.doesNotMatch(script.body, /fetch\(|XMLHttpRequest|sendBeacon|supabase|localStorage|fbq\(|ttq\.|\/api\//i);
  assert.match(script.headers['Content-Security-Policy'], /default-src 'none'/);
  assert.doesNotMatch(read('/v22').body, /<input|<form|<iframe|application\/json|blur\(/i);
});
