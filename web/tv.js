const get = id => document.getElementById(id);
for (const id of ['a', 'b']) {
  const button = get(id);
  const name = 'Target ' + id.toUpperCase();
  let count = 0;
  let source;
  button.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' && event.buttons === 0) get('hover').textContent = name;
  });
  button.addEventListener('pointerdown', event => { source = event.pointerType; });
  button.addEventListener('pointercancel', () => { source = undefined; });
  button.addEventListener('click', event => {
    const kind = event.detail === 0 ? 'key / other' : event.pointerType || source || 'pointer';
    get('activation').textContent = name + ' · ' + kind;
    button.textContent = name + ' · ' + (++count);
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
