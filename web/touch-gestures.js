// Coordinates are CSS pixels. A two-finger gesture owns the surface until
// every finger lifts so its final finger cannot accidentally click or move.
export function gestures(emit, options = {}) {
  const points = new Map();
  let multiple = false, moved = false, strip = false, scroll = 0;
  let dragMode = false, dragging = false;
  let longPressTimer, held = false;
  function drop() {
    if (dragging) emit('drag-end', 0, 0);
    dragging = false;
  }
  function reset() {
    clearTimeout(longPressTimer);
    held = false;
    drop();
    points.clear();
    multiple = false;
    strip = false;
    moved = false;
    scroll = 0;
  }
  function move(e) {
    const p = points.get(e.pointerId);
    if (!p || held) return;
    const x = Math.round(e.clientX), y = Math.round(e.clientY);
    if (dragMode) {
      if (dragging && (x !== p.x || y !== p.y)) emit('drag-move', x - p.x, y - p.y);
    } else if (multiple || strip) {
      if (points.size === 2 || (strip && !multiple)) {
        scroll += (y - p.y) / points.size;
        if (Math.abs(scroll) >= 16) {
          const delta = Math.trunc(scroll);
          emit('scroll', 0, delta);
          scroll -= delta;
        }
      }
    } else {
      if (!moved && Math.hypot(x - p.startX, y - p.startY) >= 5) {
        clearTimeout(longPressTimer);
        moved = true;
        emit('move', x - p.startX, y - p.startY);
      } else if (moved && (x !== p.x || y !== p.y)) emit('move', x - p.x, y - p.y);
    }
    p.x = x; p.y = y;
  }
  return {
    setDragMode(enabled) { reset(); dragMode = enabled; },
    down(e, onStrip = false) {
      if (points.has(e.pointerId)) return;
      const x = Math.round(e.clientX), y = Math.round(e.clientY);
      points.set(e.pointerId, { x, y, startX: x, startY: y, at: e.timeStamp });
      if (points.size > 1) { clearTimeout(longPressTimer); multiple = true; drop(); }
      else if (dragMode) { dragging = true; emit('drag-start', 0, 0); }
      else if (onStrip) strip = true;
      else if (options.longPress) {
        longPressTimer = setTimeout(() => {
          held = true;
          emit('long-press', 0, 0);
        }, 600);
      }
    },
    move,
    up(e) {
      const p = points.get(e.pointerId);
      if (!p) return;
      move(e);
      if (!dragMode && !multiple && !strip && !moved && !held && options.tap !== false && e.timeStamp - p.at <= 450) emit('tap', 0, 0);
      points.delete(e.pointerId);
      if (!points.size) reset();
    },
    reset,
    get active() { return points.size > 0; },
    lost(e) { if (points.has(e.pointerId)) reset(); },
  };
}
