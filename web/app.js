// Preview-only activity. Poll only while the table is visible.
import { request } from './connection.js';

const get = id => document.getElementById(id);
const activity = get('activity');
const clock = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const signed = n => n > 0 ? '+' + n : String(n);
let timer, revision = 0, lastId;

function render(events) {
  const latest = events[0]?.id ?? 0;
  if (latest === lastId) return;
  lastId = latest;
  const rows = events.map(event => {
    const row = document.createElement('tr');
    const name = event.type.replace('-video', '-post').replaceAll('-', ' ');
    const action = name.charAt(0).toUpperCase() + name.slice(1);
    const values = [clock.format(event.at), action, signed(event.dx), signed(event.dy), '#' + event.device];
    for (const value of values) row.insertCell().textContent = value;
    return row;
  });
  get('events').replaceChildren(...rows);
  get('empty').hidden = events.length > 0;
  get('count').textContent = events.length + (events.length === 1 ? ' event' : ' events');
}

export function previewLog(isOnline, reconnect) {
  async function refresh() {
    clearTimeout(timer);
    const version = ++revision;
    const online = isOnline();
    get('unpair').disabled = !online;
    if (!online) {
      render([]);
      get('empty').textContent = 'Pair this device to see activity.';
    }
    if (!activity.open || document.hidden || !online) return;
    try {
      const response = await request('/api/events');
      if (version !== revision) return;
      if (!response.ok) return reconnect();
      const { events } = await response.json();
      if (version !== revision) return;
      render(events);
      get('empty').textContent = 'Try a button or slide on the trackpad.';
    } catch { if (version === revision) reconnect(); }
    if (version === revision) timer = setTimeout(refresh, 550);
  }
  activity.addEventListener('close', refresh);
  document.addEventListener('visibilitychange', refresh);
  return refresh;
}
