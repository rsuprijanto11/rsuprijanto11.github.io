// Listens to the Dsynth board over USB. The messages are described in hardware/dsynth/dsynth.ino,
// and hardware/dsynth_go/dsynth_go.ino adds one for the knobs.
import { resample } from './players.js';

export class Board {
  // onRecord() when a recording starts, onSound(sound) when it ends, onPad(0 to 3),
  // onKnob(0 to 3, 0 to 1) on a Dsynth Go, and onLost() if it's unplugged
  constructor(events) { this.events = events; }

  async connect() {
    if (!navigator.serial) throw new Error('This browser can\'t talk to the board. Use Chrome or Edge on a computer.');
    await this.open(await navigator.serial.requestPort());
  }
  async open(port) {
    await port.open({ baudRate: 921600, bufferSize: 65536 });
    this.port = port;
    this.listen();
  }
  // Joins a board you've already allowed, without asking again. A Dsynth Go needs this each time it's switched on.
  async rejoin() {
    const ports = await navigator.serial?.getPorts() ?? [];
    if (ports.length !== 1) return false;
    try { await this.open(ports[0]); return true; } catch { return false; }   // something else is using it
  }

  async listen() {
    let waiting = new Uint8Array(0);
    try {
      const reader = this.port.readable.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const all = new Uint8Array(waiting.length + value.length);
        all.set(waiting);
        all.set(value, waiting.length);
        waiting = this.unpack(all);
      }
    } catch { /* unplugged */ }
    this.port = this.chunks = null;
    this.events.onLost();
  }

  // Handles every whole message and returns the bytes left over
  unpack(data) {
    let at = 0;
    while (at + 5 <= data.length) {
      if (data[at] !== 0xaa || data[at + 1] !== 0x55) { at++; continue; }   // start-up text from the ESP32
      const end = at + 5 + data[at + 3] + data[at + 4] * 256;
      if (end > data.length) break;
      this.handle(String.fromCharCode(data[at + 2]), data.slice(at + 5, end));
      at = end;
    }
    return data.slice(at);
  }

  async handle(kind, contents) {
    if (kind === 'P') this.events.onPad(contents[0]);
    else if (kind === 'K') this.events.onKnob?.(contents[0], contents[1] / 100);
    else if (kind === 'R') {
      this.rate = contents[0] + contents[1] * 256;
      this.chunks = [];
      this.events.onRecord();
    } else if (kind === 'A') this.chunks?.push(Float32Array.from(new Int16Array(contents.buffer), (v) => v / 32768));
    else if (kind === 'E' && this.chunks) {
      const chunks = this.chunks;
      this.chunks = null;
      const sound = await resample(chunks, this.rate);
      const middle = sound.reduce((sum, v) => sum + v, 0) / (sound.length || 1);
      this.events.onSound(sound.map((v) => v - middle));   // these microphones sit slightly off center
    }
  }
}
