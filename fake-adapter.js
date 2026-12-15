// A 960 × 540 virtual display matches the receiver's reference sensitivity.
// Sessions share one pointer. No command here can reach the operating system.
const buttons = new Set([
  'tap', 'long-press', 'center', 'back', 'home', 'up', 'down', 'left', 'right', 'ok',
  'volume-up', 'volume-down', 'mute', 'play-pause', 'previous-track', 'next-track',
  'previous-video', 'next-video', 'previous-photo', 'next-photo', 'reset-photo', 'text', 'backspace', 'enter',
]);

export class FakeAdapter {
  #events = [];
  #sequence = 0;
  #x = 480;
  #y = 270;
  #drag;
  #completed;
  #customPhoto = false;

  #record(device, type, dx = 0, dy = 0) {
    this.#events.unshift({ id: ++this.#sequence, device, type, dx, dy, at: Date.now() });
    if (this.#events.length > 64) this.#events.pop();
    return 204;
  }

  #move(dx, dy) {
    this.#x = Math.max(0, Math.min(960, this.#x + dx));
    this.#y = Math.max(0, Math.min(540, this.#y + dy));
  }

  #active() {
    if (this.#drag && Date.now() >= this.#drag.expires) this.#drag = null;
    return this.#drag;
  }

  move(device, dx, dy) {
    if (this.#active()) return 409;
    this.#move(dx, dy);
    return this.#record(device, 'move', dx, dy);
  }

  command(device, path) {
    const move = /^move\/(-?\d{1,4})\/(-?\d{1,4})$/.exec(path);
    if (move) return this.move(device, Number(move[1]), Number(move[2]));
    const drag = /^drag\/([0-9a-f]{16})\/(start|hold|end|save-photo|move\/(-?\d{1,4})\/(-?\d{1,4}))$/.exec(path);
    if (drag) return this.#dragCommand(device, drag);
    if (this.#active()) return 409;
    const scroll = /^scroll\/(-?\d{1,4})$/.exec(path);
    if (scroll) return this.#record(device, 'scroll', 0, Number(scroll[1]));
    if (!buttons.has(path)) return 400;
    if (path === 'reset-photo') this.#customPhoto = false;
    if (path === 'center') { this.#x = 480; this.#y = 270; }
    return this.#record(device, path);
  }

  #dragCommand(device, [, id, step, x, y]) {
    const active = this.#active();
    if (step === 'save-photo') {
      if (active || this.#completed?.id !== id || this.#completed.device !== device) return 409;
      if (!this.#completed.valid) return 422;
      this.#customPhoto = true;
    } else if (step === 'start') {
      if (active) return 409;
      this.#drag = { device, id, x: this.#x, y: this.#y, expires: Date.now() + 2500 };
    } else {
      if (!active || active.id !== id || active.device !== device) return 409;
      active.expires = Date.now() + 2500;
      if (step === 'hold') return 204;
      if (step === 'end') {
        const travel = Math.abs(this.#x - active.x);
        this.#completed = { device, id, valid: travel >= 24 && travel > Math.abs(this.#y - active.y) };
        this.#drag = null;
      } else {
        this.#move(Number(x), Number(y));
        return this.#record(device, 'drag-move', Number(x), Number(y));
      }
    }
    return this.#record(device, 'drag-' + step);
  }

  state() {
    return [Math.round(this.#x * 10000 / 960), Math.round(this.#y * 10000 / 540),
      'on', this.#customPhoto ? 'custom' : 'default'].join(',');
  }

  recent() {
    return this.#events.slice();
  }
}
