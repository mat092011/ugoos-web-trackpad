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
