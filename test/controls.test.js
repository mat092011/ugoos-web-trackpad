import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, motion, shortcut } from '../web/controls.js';
import { commandPath, readState } from '../web/connection.js';

test('pointer and drag speed preserve fractions while scroll speed and reversal are independent', () => {
  const events = [];
  const settings = { ...defaults, speed: 0.4, scroll: 1.5, reverse: true };
  const emit = motion(settings, (...args) => events.push(args));
  for (let i = 0; i < 10; i++) emit('move', 1, -1);
  assert.deepEqual(events, Array(4).fill(['move', 1, -1]));
  events.length = 0;
  settings.speed = 2;
  emit('drag-start'); emit('drag-move', 15, 3); emit('drag-end');
  emit('scroll', 0, -20); emit('tap');
  assert.deepEqual(events, [
    ['drag-start', 0, 0], ['drag-move', 30, 6], ['drag-end', 0, 0], ['scroll', 0, 30], ['tap', 0, 0],
  ]);
});

test('keyboard shortcuts leave text, dialog and native button activation alone', () => {
  const body = { closest: () => null };
  const button = { closest: selector => selector.includes('button') };
  const field = { closest: selector => selector.includes('input') };
  assert.equal(shortcut({ key: 'ArrowDown', target: body }), 'down');
  assert.equal(shortcut({ key: ' ', target: body }), 'play-pause');
  assert.equal(shortcut({ key: 'M', target: body }), 'mute');
  assert.equal(shortcut({ key: 'Enter', target: body }), 'ok');
  assert.equal(shortcut({ key: 'Enter', target: button }), undefined);
  assert.equal(shortcut({ key: 'k', target: field }), undefined);
  assert.equal(shortcut({ key: 'd', target: body, ctrlKey: true }), undefined);
  assert.equal(shortcut({ key: 'm', target: body, isComposing: true }), undefined);
});

test('wire paths are bounded and never include the typed text', () => {
  const id = 'aabbccddeeff1234';
  assert.equal(commandPath({ type: 'text', text: 'sample' }), '/input/text');
  assert.equal(commandPath({ type: 'move', x: -12000, y: 17000 }), '/input/move/-9999/9999');
  assert.equal(commandPath({ type: 'scroll', y: -82 }), '/input/scroll/-82');
  assert.equal(commandPath({ type: 'drag-move', x: 45, y: -24, id }), '/input/drag/' + id + '/move/45/-24');
  assert.equal(commandPath({ type: 'drag-save-photo', id }), '/input/drag/' + id + '/save-photo');
  const headers = value => new Headers({ 'X-Trackpad-State': value });
  assert.deepEqual(readState(headers('1125,9000,on,custom')), { x: 11.25, y: 90, keyboard: 'on', custom: true });
  assert.equal(readState(headers('not-a-number,5,on,custom')), undefined);
  assert.equal(readState(headers('10001,3,on,default')), undefined);
  assert.equal(readState(new Headers()), undefined);
});
