import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { connection } from '../web/connection.js';

const response = (code = 204, fields = {}) => new Response(null, {
  status: code, headers: { 'X-Trackpad-State': '5000,5000,on,default', ...fields },
});

async function start(t, preview = false) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const calls = [], results = [], status = [], states = [];
  const replies = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    if (replies.length) return replies.shift()();
    return response(204, preview ? { 'X-Trackpad-Device': '7' } : {});
  });
  const remote = connection({
    preview, onResult: (...args) => results.push(args), onStatus: s => status.push(s), onState: s => states.push(s),
  });
  await remote.probe();
  assert.equal(status.at(-1), 'online');
  calls.length = 0;
  const advance = async (ms = 10) => { t.mock.timers.tick(ms); await setImmediate(); };
  return { remote, calls, results, status, states, advance, replies };
}

test('motion batches within a frame, preserves tap order, and drops extra repeats during a slow request', async t => {
  const { remote, calls, advance, replies } = await start(t);
  let unblock;
  replies.push(() => new Promise(resolve => { unblock = resolve; }));
  remote.enqueue('move', 8, 4);
  remote.enqueue('move', -1, 2);
  remote.enqueue('tap');
  await advance();
  remote.enqueue('volume-up', 0, 0, undefined, true);
  remote.enqueue('move', 3, 5);
  await advance(300);
  assert.deepEqual(calls.map(c => c.url), ['/input/move/7/6']);
  unblock(response());
  await setImmediate();
  await advance();
  await advance();
  assert.deepEqual(calls.map(c => c.url), ['/input/move/7/6', '/input/tap', '/input/move/3/5']);
  assert.ok(calls.every(c => c.options.method === 'POST' && c.options.headers['X-Trackpad'] === '1'));
});

test('each drag has one owner and a heartbeat, with no trailing messages after a conflict', async t => {
  const { remote, calls, results, advance, replies } = await start(t);
  remote.enqueue('drag-start');
  await advance();
  const base = calls[0].url.slice(0, -5);
  assert.match(base, /^\/input\/drag\/[0-9a-f]{16}\/$/);
  await advance(650);
  assert.equal(calls.at(-1).url, base + 'hold');
  remote.enqueue('drag-move', -45, 4);
  remote.enqueue('drag-end');
  remote.enqueue('drag-save-photo');
  await advance(); await advance(); await advance();
  assert.equal(remote.canSave, true);
  assert.deepEqual(calls.slice(2).map(c => c.url), ['move/-45/4', 'end', 'save-photo'].map(path => base + path));
  await advance(750);
  assert.equal(calls.length, 5);
  replies.push(() => response(409));
  remote.enqueue('drag-start');
  remote.enqueue('drag-move', 80, 0);
  remote.enqueue('drag-end');
  await advance(); await advance(800);
  assert.equal(calls.length, 6);
  assert.deepEqual(results.at(-1), ['drag-start', 409]);
  assert.equal(remote.canSave, false);
});

test('a disconnect clears pending commands and a stale probe cannot disconnect an active session', async t => {
  const { remote, calls, status, advance, replies } = await start(t);
  let finishProbe;
  replies.push(() => new Promise(resolve => { finishProbe = resolve; }));
  const probe = remote.probe();
  remote.enqueue('center');
  await advance();
  finishProbe(response(503));
  await probe;
  assert.equal(status.at(-1), 'online');
  replies.push(() => { throw new Error('LAN unavailable'); });
  remote.enqueue('left');
  remote.enqueue('home');
  await advance();
  assert.equal(status.at(-1), 'offline');
  remote.enqueue('tap');
  await advance(1500); await advance();
  assert.equal(status.at(-1), 'online');
  assert.deepEqual(calls.map(c => c.url), ['/status', '/input/center', '/input/left', '/status']);
});

test('the preview records an action without receiving typed text', async t => {
  const { remote, calls, advance } = await start(t, true);
  remote.enqueue('text', 0, 0, 'local sample');
  await advance();
  assert.equal(calls[0].url, '/api/input/text');
  assert.equal(calls[0].options.body, undefined);
});

test('typing uses a body only on the real receiver and never sends a queued draft after hiding', async t => {
  const { remote, calls, advance, results } = await start(t);
  remote.enqueue('text', 0, 0, 'Köln 🎵');
  await advance();
  assert.equal(calls[0].url, '/input/text');
  assert.equal(calls[0].options.body, 'Köln 🎵');
  assert.equal(calls[0].options.headers['Content-Type'], 'text/plain;charset=UTF-8');
  remote.enqueue('text', 0, 0, 'discard');
  remote.pause();
  await advance(10000);
  assert.deepEqual(results.at(-1), ['text', 0]);
  assert.equal(calls.length, 1);
  remote.resume();
  await advance();
  assert.deepEqual(calls.map(c => c.url), ['/input/text', '/status']);
});
