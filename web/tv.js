const get = id => document.getElementById(id);
const counts = { a: 0, b: 0 };
for (const id of Object.keys(counts)) {
  const button = get(id);
  const name = 'Target ' + id.toUpperCase();
  let source;
  button.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' && event.buttons === 0) get('hover').textContent = name;
  });
  button.addEventListener('pointerdown', event => { source = event.pointerType; });
  button.addEventListener('pointercancel', () => { source = undefined; });
  button.addEventListener('click', event => {
    const kind = event.detail === 0 ? 'key / other' : event.pointerType || source || 'pointer';
    get('activation').textContent = name + ' · ' + kind;
    button.textContent = name + ' · ' + (++counts[id]);
    source = undefined;
  });
}

const list = get('scroll-list');
for (let i = 1; i <= 30; i++) {
  const row = document.createElement('div');
  row.textContent = 'Row ' + i;
  list.append(row);
}
let down = 0, up = 0;
list.addEventListener('wheel', event => {
  if (event.deltaY > 0) down++;
  if (event.deltaY < 0) up++;
  get('wheel').textContent = 'Down ' + down + ' · Up ' + up;
}, { passive: true });
list.addEventListener('scroll', () => {
  get('position').textContent = Math.round(list.scrollTop) + ' px';
}, { passive: true });

get('reset').addEventListener('click', () => {
  for (const id of Object.keys(counts)) {
    counts[id] = 0;
    get(id).textContent = 'Target ' + id.toUpperCase() + ' · 0';
  }
  down = up = list.scrollTop = 0;
  get('wheel').textContent = 'Down 0 · Up 0';
  get('position').textContent = '0 px';
  get('hover').textContent = get('activation').textContent = 'Waiting';
  get('typing').value = '';
});
