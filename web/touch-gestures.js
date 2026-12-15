// Coordinates are CSS pixels. A two-finger gesture owns the surface until
// every finger lifts so its final finger cannot accidentally click or move.
export function gestures(emit) {
  const points = new Map();
  let multiple = false, moved = false, scroll = 0;
  let dragMode = false, dragging = false;
  function drop() {
    if (dragging) emit('drag-end', 0, 0);
    dragging = false;
  }
  function reset() {
    drop();
    points.clear();
    multiple = false;
    moved = false;
    scroll = 0;
  }
  function move(e) {
    const p = points.get(e.pointerId);
    if (!p) return;
    const x = Math.round(e.clientX), y = Math.round(e.clientY);
    if (dragMode) {
      if (dragging && (x !== p.x || y !== p.y)) emit('drag-move', x - p.x, y - p.y);
    } else if (multiple) {
      if (points.size === 2) {
        scroll += (y - p.y) / 2;
        if (Math.abs(scroll) >= 16) {
          const delta = Math.trunc(scroll);
          emit('scroll', 0, delta);
          scroll -= delta;
        }
      }
    } else {
      if (!moved && Math.hypot(x - p.startX, y - p.startY) >= 5) {
        moved = true;
        emit('move', x - p.startX, y - p.startY);
      } else if (moved && (x !== p.x || y !== p.y)) emit('move', x - p.x, y - p.y);
    }
    p.x = x; p.y = y;
  }
  return {
    setDragMode(enabled) { reset(); dragMode = enabled; },
    down(e) {
      if (points.has(e.pointerId)) return;
      const x = Math.round(e.clientX), y = Math.round(e.clientY);
      points.set(e.pointerId, { x, y, startX: x, startY: y, at: e.timeStamp });
      if (points.size > 1) { multiple = true; drop(); }
      else if (dragMode) { dragging = true; emit('drag-start', 0, 0); }
    },
    move,
    up(e) {
      const p = points.get(e.pointerId);
      if (!p) return;
      move(e);
      if (!dragMode && !multiple && !moved && e.timeStamp - p.at <= 450) emit('tap', 0, 0);
      points.delete(e.pointerId);
      if (!points.size) reset();
    },
    reset,
    lost(e) { if (points.has(e.pointerId)) reset(); },
  };
}
