const element = id => document.getElementById(id);
const pad = element('pad');
const pair = element('pair');
const status = element('status');
const eventsBody = element('events');
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
let device = null;
let lastEvent = null;
let pointer = null;
let dx = 0;
let dy = 0;
let sending = false;
let sendTimer;
let refreshTimer;
let viewVersion = 0;

function renderEvents(events) {
  const latest = events[0]?.id ?? 0;
  if (latest === lastEvent) return;
  lastEvent = latest;
  const rows = events.map(event => {
    const row = document.createElement('tr');
    const signed = n => n > 0 ? '+' + n : String(n);
    for (const value of [clock.format(event.at), signed(event.dx), signed(event.dy), '#' + event.device]) {
      row.insertCell().textContent = value;
    }
    return row;
  });
  eventsBody.replaceChildren(...rows);
  element('empty').hidden = events.length > 0;
  element('count').textContent = events.length + (events.length === 1 ? ' event' : ' events');
}

function endPointer() {
  if (pointer && pad.hasPointerCapture(pointer.id)) pad.releasePointerCapture(pointer.id);
  pointer = null;
  pad.classList.remove('tracking');
}

function showDevice(id, message) {
  device = id;
  status.dataset.state = id ? 'paired' : 'unpaired';
  status.textContent = id ? 'Paired · #' + id : 'Unpaired';
  pair.hidden = Boolean(id);
  pair.disabled = false;
  pad.setAttribute('aria-disabled', String(!id));
  element('pad-hint').textContent = id ? 'Swipe to move' : 'Pair to enable';
  element('instruction').textContent = message || (id
    ? 'Swipe with one finger. Each row shows the change in X and Y.'
    : 'Pair this browser to send movement to the fake adapter.');
  if (!id) {
    endPointer();
    dx = dy = 0;
    renderEvents([]);
  }
}

function disconnected() {
  showDevice(null, 'Connection interrupted. Reconnecting to the touchpad…');
  status.textContent = 'Offline';
  pair.disabled = true;
}

function refreshAfter(delay) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, delay);
}

async function refresh() {
  const version = viewVersion;
  try {
    const response = await fetch('/api/events', { signal: AbortSignal.timeout(5000) });
    if (version !== viewVersion) return;
    if (response.status === 403) return showDevice(null);
    if (!response.ok) throw new Error('Cannot read events');
    const data = await response.json();
    if (version !== viewVersion) return;
    showDevice(data.device);
    renderEvents(data.events);
  } catch {
    if (version !== viewVersion) return;
    disconnected();
  }
  refreshAfter(document.hidden ? 2500 : 500);
}

function post(path, command) {
  return fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(5000),
  });
}

pair.addEventListener('click', async () => {
  ++viewVersion;
  clearTimeout(refreshTimer);
  pair.disabled = true;
  try {
    const response = await post('/api/pair', {});
    if (!response.ok) throw new Error('Pairing failed');
    showDevice((await response.json()).device);
    refreshAfter(0);
  } catch {
    disconnected();
    refreshAfter(1000);
  }
});

function scheduleMove() {
  if (device && !sending && sendTimer === undefined && (dx || dy)) {
    sendTimer = setTimeout(flushMove, 20);
  }
}

async function flushMove() {
  sendTimer = undefined;
  if (!device || !(dx || dy)) return;
  const bounded = n => Math.max(-32767, Math.min(32767, n));
  const move = { dx: bounded(dx), dy: bounded(dy) };
  dx -= move.dx;
  dy -= move.dy;
  sending = true;
  try {
    const response = await post('/api/move', move);
    if (response.status === 403) {
      ++viewVersion;
      clearTimeout(refreshTimer);
      showDevice(null);
    } else if (!response.ok) {
      throw new Error('Movement failed');
    }
  } catch {
    ++viewVersion;
    disconnected();
    refreshAfter(1000);
  } finally {
    sending = false;
    scheduleMove();
  }
}

pad.addEventListener('pointerdown', event => {
  if (!device || pointer || !event.isPrimary || event.button !== 0) return;
  pointer = { id: event.pointerId, x: Math.round(event.clientX), y: Math.round(event.clientY) };
  pad.setPointerCapture(pointer.id);
  pad.classList.add('tracking');
});

function track(event) {
  if (event.pointerId !== pointer?.id) return;
  const x = Math.round(event.clientX);
  const y = Math.round(event.clientY);
  dx += x - pointer.x;
  dy += y - pointer.y;
  pointer.x = x;
  pointer.y = y;
  scheduleMove();
}

pad.addEventListener('pointermove', track);
pad.addEventListener('pointerup', event => {
  if (event.pointerId !== pointer?.id) return;
  track(event);
  endPointer();
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  pad.addEventListener(type, event => {
    if (event.pointerId === pointer?.id) endPointer();
  });
}
window.addEventListener('blur', endPointer);
refresh();
