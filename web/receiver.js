import { gestures } from './touch-gestures.js';
import { connection } from './connection.js';
import { defaults, loadSettings, saveSettings, motion, repeatable, repeatPress, shortcut } from './controls.js';

const get = id => document.getElementById(id);
const preview = document.documentElement.dataset.mode === 'preview';
const shell = document.querySelector('.shell');
const pad = get('pad');
const settings = loadSettings();
const editKeys = ['backspace', 'enter'];
const remote = connection({ preview, onStatus, onState, onResult });
const sendMotion = motion(settings, remote.enqueue);
const touch = gestures((type, x, y) => {
  if (['tap', 'long-press', 'drag-start'].includes(type)) feedback();
  sendMotion(type, x, y);
}, settings);
const stopRepeats = [];
let online = false, drag = false, typing = false, custom = false, keyboard = 'off';
let confirmReset = false;
let flashTimer, noteTimer, updateLog;

if (preview) {
  const { previewLog } = await import('./app.js');
  updateLog = previewLog(() => online, remote.probe);
  get('pair').addEventListener('click', () => remote.pair(true));
  get('unpair').addEventListener('click', () => {
    get('activity').close();
    remote.pair(false);
  });
}

function feedback() {
  if (settings.vibrate) navigator.vibrate?.(12);
}

function note(text, error = false) {
  clearTimeout(noteTimer);
  const target = get('message');
  target.classList.toggle('error', error);
  target.textContent = text;
  if (text) noteTimer = setTimeout(() => { target.textContent = ''; }, error ? 4800 : 2100);
}

function cancel() {
  touch.reset();
  pad.classList.remove('tracking');
  for (const stop of stopRepeats) stop();
}

function setDrag(enabled) {
  cancel();
  drag = enabled;
  touch.setDragMode(enabled);
  get('drag').setAttribute('aria-pressed', String(enabled));
  get('surface').classList.toggle('drag-mode', enabled);
  get('instructions').hidden = enabled;
  get('drag-guide').hidden = !enabled;
  pad.setAttribute('aria-describedby', enabled ? 'drag-guide' : 'instructions');
}

function toggleSize() {
  cancel();
  const expanded = shell.classList.toggle('expanded');
  const label = expanded ? 'Restore remote' : 'Expand trackpad';
  get('expand').setAttribute('aria-pressed', String(expanded));
  get('expand').setAttribute('aria-label', label);
  get('expand').title = label;
}

function updateKeyboard() {
  const enabled = online && keyboard === 'on';
  for (const id of editKeys) get(id).disabled = !enabled || typing;
  get('text').disabled = !enabled || typing;
  get('send-text').disabled = !enabled || typing || !get('text').value.trim();
  get('send-text').setAttribute('aria-busy', String(typing));
  get('keyboard-help').textContent = !online ? 'Connect before sending text.'
    : preview ? 'Preview records the action only. What you type stays in this browser.'
    : keyboard === 'unsupported' ? 'Phone typing requires Android 13 or later.'
    : keyboard !== 'on' ? 'Open Wi-Fi Trackpad on your TV and select Enable phone typing. Then select a search field in the app you want to use.'
    : 'Select a TV text field. Send inserts your text. Backspace and Enter act directly on the TV.';
}

function updateCalibration() {
  get('calibration-status').textContent = !online ? 'Connect to adjust the photo gesture.'
    : preview ? (custom ? 'Preview is using a custom swipe.' : 'Practice saving a swipe in this preview.')
    : custom ? 'This TV uses a saved swipe for all phones.' : 'By default, the TV swipes left across the center of the screen.';
  get('save-photo').disabled = !online || !remote.canSave;
  get('reset-photo').hidden = !online || !custom;
  if (!online || !custom) confirmReset = false;
  get('reset-photo').textContent = confirmReset ? 'Confirm reset for all phones' : 'Restore default swipe';
}

function onStatus(status, device) {
  const wasOnline = online;
  online = status === 'online';
  const display = get('status');
  const label = online ? (preview ? 'Preview · #' + device : 'Connected to TV')
    : status === 'unpaired' ? 'Preview' : status === 'offline' ? 'Offline' : 'Connecting…';
  if (display.dataset.state === status && display.textContent === label) return;
  display.textContent = label;
  display.dataset.state = status;
  pad.setAttribute('aria-disabled', String(!online));
  pad.tabIndex = online ? 0 : -1;
  get('connect').hidden = online;
  get('pair').hidden = status !== 'unpaired';
  get('retry').hidden = status !== 'offline';
  get('connect-hint').textContent = status === 'offline'
    ? (preview ? 'Reconnecting to the preview server…' : 'Reconnecting… Check TV sharing and your Wi-Fi.')
    : status === 'unpaired' ? 'Try the controls with a simulated TV.' : 'Connecting…';
  for (const button of document.querySelectorAll('[data-action], #drag, [data-dialog="keyboard"]')) {
    button.disabled = !online;
  }
  if (!online) {
    setDrag(false);
    note('');
    if (typing) get('type-note').textContent = 'Connection lost. Check the TV before sending again.';
    typing = false;
  } else if (!wasOnline && preview) note('Paired · Preview controls are ready');
  updateKeyboard();
  updateCalibration();
  updateLog?.();
}

function onState(state) {
  const cursor = get('cursor');
  cursor.style.left = state.x + '%';
  cursor.style.top = state.y + '%';
  if (state.keyboard !== keyboard) {
    keyboard = state.keyboard;
    updateKeyboard();
  }
  if (state.custom !== custom) {
    custom = state.custom;
    updateCalibration();
  }
}

function failure(type, status) {
  if (type === 'text' || editKeys.includes(type)) {
    if (status === 0) return 'Sending cancelled while the remote was hidden.';
    if (status === 409) return 'Select an editable field on the TV, then try again.';
    if (status === 400) return 'Send one line of up to 256 characters.';
    return 'Check phone typing on the TV and select a non-password field.';
  }
  if (type === 'drag-save-photo') return 'Drag horizontally across a photo, then save the swipe again.';
  if (status === 409) return 'The pointer is busy. Lift your finger and try again.';
  if (status === 422) {
    if (type.startsWith('volume') || type === 'mute') return 'Use the volume controls on your TV or sound system.';
    return 'This control is unavailable on your TV.';
  }
  if (status === 400 || status === 404) return 'Reload the page and check for a receiver update.';
  return 'The TV interrupted this action. Try again.';
}

function onResult(type, status) {
  const ok = status === 204;
  if (type === 'text' || editKeys.includes(type)) {
    typing = false;
    const message = get('type-note');
    message.classList.toggle('error', !ok);
    const sent = type === 'text' ? 'Text sent to the TV.' : type === 'enter' ? 'Enter sent.' : 'Backspace sent.';
    const result = ok ? (preview ? 'Preview action recorded.' : sent) : failure(type, status);
    if (ok && type === 'text') get('text').value = '';
    if (get('keyboard').open) message.textContent = result;
    else note(result, !ok);
    updateKeyboard();
    return;
  }
  if (type.startsWith('drag-') && !ok) cancel();
  if (type === 'drag-end' || type === 'drag-save-photo' || type === 'reset-photo') updateCalibration();
  if (!ok) {
    for (const stop of stopRepeats) stop();
    if (get('calibration').open) get('calibration-note').textContent = failure(type, status);
    else note(failure(type, status), true);
    return;
  }
  if (type === 'drag-save-photo' || type === 'reset-photo') {
    if (type === 'drag-save-photo') setDrag(false);
    get('calibration').close();
    note(type === 'reset-photo' ? 'Default photo swipe restored' : 'Swipe saved. Try Next photo.');
  } else if (type === 'tap' || type === 'long-press') {
    clearTimeout(flashTimer);
    pad.classList.add('flash');
    flashTimer = setTimeout(() => pad.classList.remove('flash'), 330);
  } else if (preview && !['move', 'drag-hold', 'drag-move', 'scroll'].includes(type)) {
    const button = document.querySelector('[data-action="' + type + '"]');
    const label = button?.getAttribute('aria-label') || button?.textContent.trim();
    if (label) note('Preview · ' + label);
  }
}

function action(type, repeat = false) {
  if (!online) return;
  if (touch.active) { touch.reset(); pad.classList.remove('tracking'); }
  if (!repeat) feedback();
  remote.enqueue(type, 0, 0, undefined, repeat);
}

for (const button of document.querySelectorAll('[data-action]')) {
  const type = button.dataset.action;
  if (repeatable.has(type)) stopRepeats.push(repeatPress(button, repeat => action(type, repeat)));
  else button.addEventListener('click', () => action(type));
}
get('retry').addEventListener('click', remote.probe);
get('drag').addEventListener('click', () => { feedback(); setDrag(!drag); });
get('expand').addEventListener('click', toggleSize);
get('save-photo').addEventListener('click', () => action('drag-save-photo'));
get('reset-photo').addEventListener('click', () => {
  if (confirmReset) return action('reset-photo');
  confirmReset = true;
  updateCalibration();
});

pad.addEventListener('pointerdown', event => {
  if (!online || event.button !== 0) return;
  pad.setPointerCapture(event.pointerId);
  pad.classList.add('tracking');
  touch.down(event, Boolean(event.target.closest('.scroll-strip')));
});
pad.addEventListener('pointermove', touch.move);
pad.addEventListener('pointerup', event => {
  touch.up(event);
  if (!touch.active) pad.classList.remove('tracking');
});
pad.addEventListener('lostpointercapture', event => {
  touch.lost(event);
  if (!touch.active) pad.classList.remove('tracking');
});
pad.addEventListener('pointercancel', cancel);
pad.addEventListener('click', event => { if (!event.detail) action('tap'); });
// Cancel the browser's follow-up fling without blocking native focus on taps.
pad.addEventListener('touchmove', event => { if (online && event.cancelable) event.preventDefault(); }, { passive: false });
pad.addEventListener('contextmenu', event => event.preventDefault());
pad.addEventListener('wheel', event => {
  if (event.ctrlKey || !online || drag || touch.active || !event.deltaY) return;
  event.preventDefault();
  const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 320 : 1;
  sendMotion('scroll', 0, Math.max(-480, Math.min(480, -event.deltaY * units)));
}, { passive: false });

function showDialog(id) {
  cancel();
  document.querySelector('dialog[open]')?.close();
  const dialog = get(id);
  if (id === 'calibration') {
    get('calibration-note').textContent = '';
    confirmReset = false;
    updateCalibration();
  }
  dialog.showModal();
  dialog.scrollTop = 0;
  if (id === 'activity') updateLog?.();
  if (id === 'keyboard') {
    updateKeyboard();
    fitKeyboard();
    if (!get('text').disabled) get('text').focus();
  }
}

// On phones the software keyboard can cover the bottom half of the layout
// without changing the page height. Keep the dialog in the visible area.
function fitKeyboard() {
  const dialog = get('keyboard');
  const viewport = window.visualViewport;
  if (!dialog.open || !viewport) return;
  dialog.style.setProperty('--visible-top', viewport.offsetTop + 'px');
  dialog.style.setProperty('--visible-height', viewport.height + 'px');
  dialog.classList.toggle('compact', viewport.height < 500);
}
window.visualViewport?.addEventListener('resize', fitKeyboard);
window.visualViewport?.addEventListener('scroll', fitKeyboard);

for (const button of document.querySelectorAll('[data-dialog]')) {
  button.addEventListener('click', () => showDialog(button.dataset.dialog));
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
      dialog.close();
    }
  });
}

function sendKey(type) {
  if (typing || !online || keyboard !== 'on') return;
  feedback();
  typing = true;
  get('type-note').textContent = '';
  remote.enqueue(type, 0, 0, type === 'text' ? get('text').value : undefined);
  updateKeyboard();
}
for (const key of editKeys) get(key).addEventListener('click', () => sendKey(key));
get('text').addEventListener('input', () => { get('type-note').textContent = ''; updateKeyboard(); });
get('type-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!get('send-text').disabled) sendKey('text');
});
get('keyboard').addEventListener('close', () => {
  get('text').value = '';
  get('type-note').textContent = '';
});

function applySettings() {
  for (const [name, value] of Object.entries(settings)) {
    if (typeof value === 'boolean') get(name).checked = value;
    else {
      get(name).value = value;
      get(name + '-value').value = value.toFixed(1) + '×';
    }
  }
  get('tap-hint').hidden = !settings.tap;
  shell.classList.toggle('no-feed', !settings.showFeed);
  document.querySelector('.scroll-strip').hidden = !settings.edgeScroll;
  document.documentElement.classList.toggle('light', settings.light);
  document.querySelector('meta[name=theme-color]').content = settings.light ? '#edf0f2' : '#101214';
}
function persistSettings() {
  applySettings();
  get('storage-note').textContent = saveSettings(settings) ? '' : 'Settings will last until this page is closed.';
}
for (const name of Object.keys(settings)) {
  const input = get(name);
  input.addEventListener('input', () => {
    settings[name] = input.type === 'checkbox' ? input.checked : input.valueAsNumber;
    persistSettings();
    if (name === 'vibrate') feedback();
  });
}
if (!navigator.vibrate) get('vibrate').closest('label').hidden = true;
get('reset-settings').addEventListener('click', () => {
  Object.assign(settings, defaults);
  persistSettings();
});

document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && shell.classList.contains('expanded')) {
    event.preventDefault();
    toggleSize();
    return;
  }
  if (!online) return;
  if (event.target === pad && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    if (!event.repeat) action('tap');
    return;
  }
  const type = shortcut(event);
  if (!type) return;
  event.preventDefault();
  if (event.repeat && !repeatable.has(type)) return;
  if (type === 'keyboard') showDialog('keyboard');
  else if (type === 'drag') setDrag(!drag);
  else {
    action(type, event.repeat);
    const button = document.querySelector('[data-action="' + type + '"]');
    button?.classList.add('pressed');
    setTimeout(() => button?.classList.remove('pressed'), 160);
  }
});

function pause() { cancel(); remote.pause(); }
window.addEventListener('blur', cancel);
window.addEventListener('pagehide', pause);
window.addEventListener('pageshow', event => { if (event.persisted) remote.resume(); });
window.addEventListener('online', remote.probe);
document.addEventListener('visibilitychange', () => document.hidden ? pause() : remote.resume());
applySettings();
remote.probe();
