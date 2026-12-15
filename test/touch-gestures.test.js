import assert from 'node:assert/strict';
import test from 'node:test';
import { gestures } from '../web/touch-gestures.js';

const point = (pointerId, clientX, clientY, timeStamp = 0) => ({ pointerId, clientX, clientY, timeStamp });

test('a short tap clicks; moving past the threshold emits the full displacement without a click', () => {
  const events = [];
  const pad = gestures((...args) => events.push(args));
  pad.down(point(1, 10, 20));
  pad.up(point(1, 12, 20, 90));
  pad.down(point(2, 50, 50));
  pad.move(point(2, 53, 50));
  pad.move(point(2, 60, 45));
  pad.up(point(2, 70, 44, 100));
  assert.deepEqual(events, [['tap', 0, 0], ['move', 10, -5], ['move', 10, -1]]);
});

test('two fingers scroll both directions; the remaining finger never clicks or jumps', () => {
  const events = [];
  const pad = gestures((...args) => events.push(args));
  pad.down(point(1, 10, 100));
  pad.down(point(2, 30, 100));
  for (const y of [80, 100]) {
    pad.move(point(1, 10, y));
    pad.move(point(2, 30, y));
  }
  pad.up(point(1, 10, 100));
  pad.move(point(2, 50, 40));
  pad.up(point(2, 50, 40));
  assert.deepEqual(events, [['scroll', 0, -20], ['scroll', 0, 20]]);
});

test('cancellation, a long press and an unrelated pointer-up never click', () => {
  const events = [];
  const pad = gestures((...args) => events.push(args));
  pad.down(point(1, 20, 30));
  pad.reset();
  pad.up(point(1, 20, 30));
  pad.down(point(2, 10, 10));
  pad.up(point(2, 10, 10, 1000));
  assert.deepEqual(events, []);
});

test('drag mode presses at the arrow, follows all deltas, and releases exactly once on lift', () => {
  const events = [];
  const pad = gestures((...args) => events.push(args));
  pad.setDragMode(true);
  pad.down(point(1, 11, 20));
  pad.move(point(1, 12, 23));
  pad.up(point(1, 14, 20));
  pad.lost(point(1, 14, 20));
  pad.setDragMode(false);
  pad.down(point(2, 60, 10));
  pad.up(point(2, 60, 10));
  assert.deepEqual(events, [['drag-start', 0, 0], ['drag-move', 1, 3], ['drag-move', 2, -3],
    ['drag-end', 0, 0], ['tap', 0, 0]]);
});

test('cancel, lost capture, mode change and a second finger each release an active drag', () => {
  for (const interrupt of [
    pad => pad.reset(), pad => pad.lost(point(1, 5, 5)), pad => pad.setDragMode(false),
    pad => pad.down(point(2, 30, 30)),
  ]) {
    const events = [];
    const pad = gestures(type => events.push(type));
    pad.setDragMode(true);
    pad.down(point(1, 5, 5));
    interrupt(pad);
    pad.up(point(1, 7, 5));
    pad.up(point(2, 30, 30));
    assert.deepEqual(events, ['drag-start', 'drag-end']);
  }
});

test('a stationary hold fires once and never turns into a click, move or scroll on release', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const pad = gestures(type => events.push(type), { longPress: true });
  pad.down(point(1, 0, 0));
  t.mock.timers.tick(599);
  assert.deepEqual(events, []);
  t.mock.timers.tick(1000);
  pad.move(point(1, 20, 10));
  pad.up(point(1, 25, 10, 1600));
  assert.deepEqual(events, ['long-press']);
  for (const interrupt of [
    () => pad.reset(), () => pad.lost(point(1, 0, 0)), () => pad.move(point(1, 15, 20)),
    () => pad.down(point(2, 20, 20)), () => pad.setDragMode(true),
  ]) {
    pad.down(point(1, 0, 0));
    interrupt();
    t.mock.timers.tick(750);
    pad.reset();
  }
  assert.deepEqual(events, ['long-press', 'move']);
});

test('the edge strip owns its gesture even after leaving the strip and does not tap', () => {
  const events = [];
  const pad = gestures((...args) => events.push(args), { longPress: true });
  pad.down(point(4, 310, 4), true);
  pad.up(point(4, 310, 4, 30));
  pad.down(point(1, 329, 50), true);
  pad.move(point(1, 319, 42));
  pad.move(point(1, 120, 26));
  pad.up(point(1, 100, 54));
  pad.down(point(3, 10, 10));
  pad.up(point(3, 10, 10, 20));
  assert.deepEqual(events, [['scroll', 0, -24], ['scroll', 0, 28], ['tap', 0, 0]]);
  assert.equal(pad.active, false);
});

test('tap lock leaves movement and explicit drags enabled', () => {
  const events = [];
  const pad = gestures(type => events.push(type), { tap: false });
  pad.down(point(1, 5, 6));
  pad.up(point(1, 5, 7, 100));
  pad.down(point(2, 10, 10));
  pad.up(point(2, 20, 10, 120));
  pad.setDragMode(true);
  pad.down(point(3, 10, 10), true);
  pad.up(point(3, 28, 12, 100));
  assert.deepEqual(events, ['move', 'drag-start', 'drag-move', 'drag-end']);
});
