import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { FakeAdapter } from '../fake-adapter.js';
import { createTrackpadServer } from '../server.js';

async function start(t) {
  const adapter = new FakeAdapter();
  const server = createTrackpadServer(adapter);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body, headers = {}) => fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  async function pair() {
    const response = await post('/api/pair', {});
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  return { url, adapter, post, pair };
}

test('unpaired and invented sessions cannot send or read movements', async t => {
  const { url, adapter, post, pair } = await start(t);
  await pair(); // Another browser pairing must not grant this client access.
  for (const cookie of ['', 'ugoos_pair=' + 'a'.repeat(48)]) {
    const move = await post('/api/move', { dx: 12, dy: -4 }, { cookie });
    assert.equal(move.status, 403);
    assert.equal((await move.json()).error, 'Pair this browser first.');
    assert.equal((await fetch(url + '/api/events', { headers: { cookie } })).status, 403);
  }
  assert.deepEqual(adapter.recent(), []);
});

test('any browser can open the page, pair, and see relative movement from another device', async t => {
  const { url, post, pair } = await start(t);
  assert.equal((await fetch(url + '/')).status, 200);
  const first = await pair();
  const second = await pair();
  assert.notEqual(first, second);
  const again = await post('/api/pair', {}, { cookie: first });
  assert.deepEqual(await again.json(), { device: 1 });
  const result = await post('/api/move', { dx: -12, dy: 8 }, { cookie: first });
  assert.equal(result.status, 204);
  const feed = await fetch(url + '/api/events', { headers: { cookie: second } });
  const { device, events } = await feed.json();
  assert.equal(device, 2);
  assert.equal(events.length, 1);
  assert.deepEqual(events.map(({ device, dx, dy }) => [device, dx, dy]), [[1, -12, 8]]);
});

test('malformed movements and cross-origin pairing do not reach the adapter', async t => {
  const { adapter, post, pair } = await start(t);
  assert.equal((await post('/api/pair', {}, { origin: 'http://elsewhere.example' })).status, 403);
  const cookie = await pair();
  for (const body of [{ dx: 1 }, { dx: 1.5, dy: 0 }, { dx: 5, dy: 32768 }, { dx: 1, dy: 0, extra: 2 }]) {
    assert.equal((await post('/api/move', body, { cookie })).status, 400);
  }
  assert.equal((await post('/api/move', { padding: 'a'.repeat(2048) }, { cookie })).status, 413);
  assert.deepEqual(adapter.recent(), []);
});

test('preview serves the same remote and uses a separate, revocable session for every browser', async t => {
  const { url, pair, adapter } = await start(t);
  const root = await fetch(url);
  assert.match(await root.text(), /data-mode="preview"/);
  assert.match(root.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  for (const asset of ['receiver.js', 'connection.js', 'controls.js', 'touch-gestures.js', 'app.js', 'receiver.css', 'style.css', 'manrope.woff2', 'tv']) {
    const response = await fetch(url + '/' + asset);
    assert.equal(response.status, 200, asset);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (asset.endsWith('.woff2')) assert.equal(response.headers.get('content-type'), 'font/woff2');
  }
  const api = (path, cookie, extra = {}) => fetch(url + '/api/' + path, {
    method: 'POST', headers: { cookie, 'X-Trackpad': '1', ...extra },
  });
  const status = cookie => fetch(url + '/api/status', { headers: { cookie } });
  const one = await pair(), two = await pair();
  assert.equal((await status('')).headers.has('x-trackpad-state'), false);
  assert.equal((await status(one)).headers.get('x-trackpad-device'), '1');
  assert.equal((await api('input/home', '')).status, 403);
  assert.equal((await api('input/home', one, { 'X-Trackpad': '0' })).status, 403);
  assert.equal((await api('input/tap', one, { origin: 'http://example.invalid' })).status, 403);
  assert.equal((await fetch(url + '/api/input/text', {
    method: 'POST', headers: { cookie: one, 'X-Trackpad': '1' }, body: 'ignored',
  })).status, 400);
  for (const bad of ['text/anything', 'arbitrary', 'key/4', 'scroll/10.5', 'move/1/20000', 'drag/1/start']) {
    assert.equal((await api('input/' + bad, one)).status, 400);
  }
  assert.deepEqual(adapter.recent(), []);
  const move = await api('input/move/240/-135', one);
  assert.equal(move.status, 204);
  assert.equal(move.headers.get('x-trackpad-state'), '7500,2500,on,default');
  assert.equal((await status(two)).headers.get('x-trackpad-state'), '7500,2500,on,default');
  const center = await api('input/center', two);
  assert.equal(center.headers.get('x-trackpad-state'), '5000,5000,on,default');
  const unpair = await api('unpair', one);
  assert.equal(unpair.status, 204);
  assert.match(unpair.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await api('input/home', one)).status, 403);
  assert.equal((await status(one)).headers.has('x-trackpad-device'), false);
  assert.equal((await api('input/home', two)).status, 204);
  assert.deepEqual(adapter.recent().map(e => [e.device, e.type]), [[2, 'home'], [2, 'center'], [1, 'move']]);
});

test('the simulated receiver enforces drag ownership, calibration and its bounded activity log', () => {
  const adapter = new FakeAdapter();
  const drag = 'drag/0011223344556677/';
  const send = (device, path) => adapter.command(device, path);
  assert.equal(send(1, drag + 'start'), 204);
  assert.equal(send(2, drag + 'start'), 409);
  assert.equal(send(2, drag + 'move/45/0'), 409);
  assert.equal(send(2, 'center'), 409);
  assert.equal(adapter.move(2, 4, 5), 409);
  assert.equal(send(1, drag + 'hold'), 204);
  assert.equal(send(1, drag + 'move/-52/2'), 204);
  assert.equal(send(1, drag + 'end'), 204);
  assert.equal(send(2, drag + 'save-photo'), 409);
  assert.equal(send(1, drag + 'save-photo'), 204);
  assert.match(adapter.state(), /,custom$/);
  assert.equal(send(1, 'reset-photo'), 204);
  assert.match(adapter.state(), /,default$/);
  for (const path of ['start', 'move/6/65', 'end']) assert.equal(send(1, drag + path), 204);
  assert.equal(send(1, drag + 'save-photo'), 422);
  for (const action of ['tap', 'long-press', 'back', 'home', 'up', 'down', 'left', 'right', 'ok', 'scroll/-35',
    'play-pause', 'previous-track', 'next-track', 'mute', 'volume-up', 'volume-down', 'text', 'enter', 'backspace',
    'previous-video', 'next-video', 'previous-photo', 'next-photo']) assert.equal(send(1, action), 204, action);
  for (let i = 0; i < 80; i++) adapter.move(1, i, 0);
  const log = adapter.recent();
  assert.equal(log.length, 64);
  assert.equal(log.at(-1).dx, 16);
  assert.equal(log[0].dx, 79);
});
