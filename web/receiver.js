import { gestures } from './touch-gestures.js';

const pad = document.getElementById('pad');
const status = document.getElementById('status');
const message = document.getElementById('message');
const dragButton = document.getElementById('drag');
const feed = document.getElementById('feed');
const remote = document.getElementById('remote');
const queue = [];
let online = false, sending = false, timer, revision = 0;
let dragId = null, lastDragId = null, heartbeat;

function enqueue(type, x = 0, y = 0) {
  if (!online) return;
  if (type === 'drag-start') {
    dragId = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
    heartbeat = setInterval(() => {
      if (!queue.length) enqueue('drag-hold');
    }, 650);
  }
  const id = type === 'drag-save-photo' ? lastDragId : type.startsWith('drag-') ? dragId : null;
  const last = queue[queue.length - 1];
  if (last && last.type === type && last.id === id && ['move', 'drag-move', 'scroll'].includes(type)) {
    last.x += x; last.y += y;
  } else {
    if (queue.length >= 32) { setOnline(false); return; }
    queue.push({ type, x, y, id });
  }
  if (type === 'drag-end') {
    clearInterval(heartbeat);
    lastDragId = dragId;
    dragId = null;
  }
  schedule();
}
const touch = gestures(enqueue);

function setOnline(ready) {
  const wasOnline = online;
  online = ready;
  status.textContent = ready ? 'Connected to TV' : 'Disconnected';
  status.dataset.state = ready ? 'paired' : '';
  pad.setAttribute('aria-disabled', String(!ready));
  remote.disabled = feed.disabled = dragButton.disabled = !ready;
  if (!ready) {
    clearInterval(heartbeat);
    dragId = null;
    lastDragId = null;
    touch.reset();
    pad.classList.remove('tracking');
    queue.length = 0;
    message.textContent = 'Check that sharing is on and this phone is on the same home network.';
  } else if (!wasOnline) message.textContent = '';
}

async function request(path, options = {}) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 4500);
  try { return await fetch(path, { ...options, signal: abort.signal, cache: 'no-store' }); }
  finally { clearTimeout(timeout); }
}
async function probe() {
  const version = revision;
  try {
    const response = await request('/status');
    if (version === revision) setOnline(response.status === 204);
  } catch { if (version === revision) setOnline(false); }
  setTimeout(probe, online ? 3500 : 1200);
}

function schedule() {
  if (!sending && !timer && queue.length) timer = setTimeout(send, 16);
}
async function send() {
  timer = undefined;
  const action = queue.shift();
  if (!online || !action) return;
  sending = true;
  const limit = n => Math.max(-9999, Math.min(9999, n));
  let path = action.id ? '/input/drag/' + action.id + '/' + action.type.slice(5) : '/input/' + action.type;
  if (action.type === 'move' || action.type === 'drag-move') path += '/' + limit(action.x) + '/' + limit(action.y);
  if (action.type === 'scroll') path += '/' + limit(action.y);
  try {
    const response = await request(path, { method: 'POST', headers: { 'X-Trackpad': '1' } });
    if (response.status === 409) {
      if (action.id) {
        if (dragId === action.id) touch.reset();
        for (let i = queue.length - 1; i >= 0; i--) {
          if (queue[i].id === action.id) queue.splice(i, 1);
        }
      }
      message.textContent = action.type === 'drag-save-photo' ? 'Drag across a photo again, then save that drag.' : 'The pointer is busy or the drag ended. Lift your finger and try again.';
    } else if (response.status === 422) {
      if (action.type === 'drag-save-photo') message.textContent = 'Use Drag mode to swipe horizontally across the picture, then save again.';
      else message.textContent = action.type.startsWith('volume-') ? 'Volume is controlled by the TV or sound system.' : 'This Android build does not provide that navigation action.';
    } else if (!response.ok) throw new Error('Input interrupted');
    else if (action.type === 'drag-save-photo') message.textContent = 'Swipe saved on the TV. Tap Next photo to repeat it.';
    else if (action.type !== 'drag-hold') message.textContent = '';
  } catch {
    revision++;
    setOnline(false);
  } finally { sending = false; schedule(); }
}

dragButton.addEventListener('click', () => {
  const enabled = dragButton.getAttribute('aria-pressed') !== 'true';
  touch.setDragMode(enabled);
  dragButton.setAttribute('aria-pressed', String(enabled));
  pad.classList.toggle('drag-mode', enabled);
  document.getElementById('pad-label').textContent = enabled ? 'Drag surface' : 'Touch surface';
  document.getElementById('instructions').textContent = enabled
    ? 'Touch and slide to drag from the arrow. Lift your finger to drop.'
    : 'Slide to move, tap to click, or use two fingers to scroll.';
});
for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => { cancel(); enqueue(button.dataset.action); });
}
document.getElementById('save-photo').addEventListener('click', () => {
  if (lastDragId && !dragId) enqueue('drag-save-photo');
  else message.textContent = 'Position the arrow over the picture, turn on Drag mode, swipe to the next photo, then tap here.';
});
pad.addEventListener('pointerdown', e => {
  if (!online || e.button !== 0) return;
  pad.setPointerCapture(e.pointerId);
  pad.classList.add('tracking');
  touch.down(e);
});
pad.addEventListener('pointermove', e => touch.move(e));
pad.addEventListener('pointerup', e => {
  touch.up(e);
  if (e.isPrimary) pad.classList.remove('tracking');
});
pad.addEventListener('contextmenu', e => e.preventDefault());
function cancel() { touch.reset(); pad.classList.remove('tracking'); }
pad.addEventListener('pointercancel', cancel);
pad.addEventListener('lostpointercapture', e => touch.lost(e));
window.addEventListener('blur', cancel);
window.addEventListener('pagehide', cancel);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
probe();
