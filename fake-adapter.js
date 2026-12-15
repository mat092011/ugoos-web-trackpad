export class FakeAdapter {
  #events = [];
  #sequence = 0;

  move(device, dx, dy) {
    this.#events.unshift({ id: ++this.#sequence, device, dx, dy, at: Date.now() });
    if (this.#events.length > 64) this.#events.pop();
  }

  recent() {
    return this.#events.slice();
  }
}
