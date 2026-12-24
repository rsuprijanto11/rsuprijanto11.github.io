// Three sounds to aim for when you have none to hand. None of them is made with FM.
import { SR } from './dx7.js';

const make = (seconds, fn) => Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => fn(i / SR, i));
const sin = (f, t) => Math.sin(2 * Math.PI * f * t);

export const EXAMPLES = {
  string: { label: 'Plucked string', note: 48, hold: 1.4, make() {      // Karplus-Strong
    const period = SR / 130.81, size = Math.round(period), line = make(size / SR, () => Math.random() * 2 - 1);
    return make(1.8, (t, i) => {
      const k = i % size, v = line[k];
      line[k] = 0.497 * (v + line[(k + 1) % size]);
      return v * Math.min(1, (1.8 - t) * 10);
    });
  } },
  bell: { label: 'Bell', note: 60, hold: 0.3, make() {                  // decaying uneven partials
    const parts = [[0.5, 0.5, 1.2], [1, 1, 1.6], [1.19, 0.7, 2], [2, 0.6, 2.6], [2.74, 0.45, 4], [3.76, 0.3, 6], [5.4, 0.25, 9]];
    return make(2, (t) => parts.reduce((s, [r, a, d]) => s + a * sin(261.63 * r, t) * Math.exp(-d * t), 0) / 4);
  } },
  voice: { label: 'Voice "ah"', note: 50, hold: 1, make() {             // harmonics shaped like a vowel
    const bump = (f, c, w) => Math.exp(-(((f - c) / w) ** 2));
    const parts = Array.from({ length: 24 }, (_, i) => 146.83 * (i + 1)).map((f) =>
      [f, bump(f, 730, 160) + 0.6 * bump(f, 1090, 160) + 0.25 * bump(f, 2440, 260) + 0.02]);
    return make(1.3, (t) => parts.reduce((s, [f, a]) => s + a * sin(f, t), 0) / 4
      * Math.min(1, t / 0.12) * Math.min(1, Math.max(0, (1.25 - t) / 0.25)));
  } },
};
