const motionTypes = new Set(['move', 'drag-move', 'scroll']);
const limit = n => Math.max(-9999, Math.min(9999, n));

export function commandPath(action) {
  let path = action.id ? 'drag/' + action.id + '/' + action.type.slice(5) : action.type;
  if (action.type === 'move' || action.type === 'drag-move') path += '/' + limit(action.x) + '/' + limit(action.y);
  if (action.type === 'scroll') path += '/' + limit(action.y);
  return '/input/' + path;
}

export function readState(headers) {
  const values = headers.get('X-Trackpad-State')?.split(',');
  if (!values || values.length !== 4) return;
  const [x, y, keyboard, photo] = values;
  if (![x, y].every(n => /^\d+$/.test(n) && Number(n) <= 10000)) return;
  return { x: Number(x) / 100, y: Number(y) / 100, keyboard, custom: photo === 'custom' };
}

export async function request(path, options = {}) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 4500);
  try { return await fetch(path, { ...options, signal: abort.signal, cache: 'no-store' }); }
  finally { clearTimeout(timeout); }
}

// One command in flight at a time preserves the ordering of moves, taps and
// drag segments. Nothing queued before a disconnect is replayed on reconnect.
export function connection({ preview, onStatus, onState, onResult }) {
  const prefix = preview ? '/api' : '';
  const headers = { 'X-Trackpad': '1' };
  const queue = [];
  let online = false, paused = false, sending = false;
  let generation = 0, timer, probeTimer, heartbeat;
  let dragId, lastDragId;

  function forgetDrag(id) {
    if (dragId === id) { clearInterval(heartbeat); dragId = undefined; }
    if (lastDragId === id) lastDragId = undefined;
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].id === id) queue.splice(i, 1);
    }
  }

  function disconnect(status) {
    generation++;
    online = false;
    queue.length = 0;
    clearTimeout(timer);
    timer = undefined;
    clearInterval(heartbeat);
    dragId = lastDragId = undefined;
    onStatus(status);
    pollAfter(status === 'offline' ? 1400 : 3500);
  }

  function pollAfter(delay) {
    clearTimeout(probeTimer);
    if (!paused) probeTimer = setTimeout(probe, delay);
  }

  function update(response) {
    const state = readState(response.headers);
    if (state) onState(state);
  }

  async function probe() {
    clearTimeout(probeTimer);
    if (paused) return;
    if (sending || queue.length) return pollAfter(1000);
    const version = ++generation;
    try {
      const response = await request(prefix + '/status');
      if (version !== generation) return;
      if (response.status !== 204) throw new Error('Receiver unavailable');
      if (preview && !response.headers.has('X-Trackpad-Device')) return disconnect('unpaired');
      online = true;
      update(response);
      onStatus('online', response.headers.get('X-Trackpad-Device'));
      pollAfter(3500);
    } catch { if (version === generation) disconnect('offline'); }
  }

  async function pair(enable) {
    if (!preview) return;
    disconnect('connecting');
    clearTimeout(probeTimer);
    const version = generation;
    try {
      const response = await request(enable ? '/api/pair' : '/api/unpair', enable
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
        : { method: 'POST', headers });
      if (version !== generation) return;
      if (!response.ok && !(response.status === 403 && !enable)) throw new Error('Pairing interrupted');
      await probe();
    } catch { if (version === generation) disconnect('offline'); }
  }

  function schedule() {
    if (!sending && timer === undefined && queue.length) {
      // Batch a frame's movement, but start discrete presses without waiting for another frame.
      timer = setTimeout(send, motionTypes.has(queue[0].type) ? 8 : 0);
    }
  }

  function enqueue(type, x = 0, y = 0, text, repeat = false) {
    if (!online || (paused && type !== 'drag-end') || (repeat && (sending || queue.length))) return;
    if (type === 'drag-start') {
      dragId = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
      heartbeat = setInterval(() => {
        if (!sending && !queue.length) enqueue('drag-hold');
      }, 650);
    }
    const id = type === 'drag-save-photo' ? lastDragId : type.startsWith('drag-') ? dragId : undefined;
    if (type.startsWith('drag-') && !id) return;
    const last = queue[queue.length - 1];
    if (last && last.type === type && last.id === id && motionTypes.has(type)) {
      last.x += x;
      last.y += y;
    } else {
      if (queue.length >= 32) return disconnect('offline');
      queue.push({ type, x, y, id, text });
    }
    if (type === 'drag-end') {
      clearInterval(heartbeat);
      lastDragId = dragId;
      dragId = undefined;
    }
    schedule();
  }

  async function send() {
    timer = undefined;
    const action = queue.shift();
    if (!online || !action) return;
    sending = true;
    const version = ++generation; // An older status probe must not overwrite this command.
    const options = { method: 'POST', headers, keepalive: action.type === 'drag-end' };
    if (action.type === 'text' && !preview) {
      options.headers = { ...headers, 'Content-Type': 'text/plain;charset=UTF-8' };
      options.body = action.text;
    }
    try {
      const response = await request(prefix + commandPath(action), options);
      if (generation !== version) return;
      if (preview && response.status === 403) return disconnect('unpaired');
      if (response.status === 204) update(response);
      else if (action.id) forgetDrag(action.id);
      onResult(action.type, response.status);
    } catch {
      if (generation === version) disconnect('offline');
    } finally {
      sending = false;
      schedule();
      if (generation === version) pollAfter(3500);
    }
  }

  function pause() {
    paused = true;
    clearTimeout(probeTimer);
    // The page may be frozen immediately. Make a best effort to release an
    // existing drag, with the receiver's timeout as the final fallback.
    const end = queue.find(item => item.type === 'drag-end');
    for (const item of queue) {
      if (['text', 'enter', 'backspace'].includes(item.type)) onResult(item.type, 0);
    }
    queue.length = 0;
    if (end) queue.push(end);
    if (!sending && end) { clearTimeout(timer); send(); }
  }

  return {
    enqueue, pair, probe, pause,
    resume() { paused = false; probe(); },
    get canSave() { return Boolean(lastDragId && !dragId); },
  };
}
