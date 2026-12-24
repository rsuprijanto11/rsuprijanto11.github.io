// Turns sound into MFCCs (a compact description of tone over time) and measures how far apart two sounds are.
import { SR } from './dx7.js';

const N = 2048, HOP = 1024, RANGE_DB = 70;
export const BANDS = 40;
const COEFS = 20;

const WINDOW = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N));
const SIN = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));
const REVERSE = Uint16Array.from({ length: N }, (_, i) => {
  let r = 0;
  for (let b = 1, j = i; b < N; b <<= 1, j >>= 1) r = (r << 1) | (j & 1);
  return r;
});

function fft(re, im) {
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, stride = N / size;
    for (let i = 0; i < N; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += stride) {
        const a = i + j, b = a + half;
        const tr = re[b] * COS[k] - im[b] * SIN[k], ti = re[b] * SIN[k] + im[b] * COS[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}

// Triangular mel filters from 40 Hz to 16 kHz
const mel = (f) => 2595 * Math.log10(1 + f / 700), unmel = (m) => 700 * (10 ** (m / 2595) - 1);
const EDGES = Array.from({ length: BANDS + 2 }, (_, i) =>
  unmel(mel(40) + (mel(16000) - mel(40)) * i / (BANDS + 1)) * N / SR);
const FILTERS = Array.from({ length: BANDS }, (_, b) => {
  const [lo, mid, hi] = EDGES.slice(b, b + 3), from = Math.floor(lo), w = [];
  // Low filters can be narrower than one FFT bin, so each always reaches its nearest bins
  for (let k = from; k <= Math.ceil(hi); k++) {
    w.push(Math.max(0, 1 - Math.abs(k - mid) / Math.max(1, k < mid ? mid - lo : hi - mid)));
  }
  return { from, w };
});
const DCT = Array.from({ length: COEFS }, (_, c) => Float64Array.from({ length: BANDS }, (_, b) =>
  Math.sqrt((c ? 2 : 1) / BANDS) * Math.cos(Math.PI * c * (b + 0.5) / BANDS)));

// Returns { frames, mels, mfcc }. Mels run from 0 (70 dB below the peak) to 1, so overall volume doesn't matter.
export function analyse(sound) {
  const frames = Math.max(1, Math.ceil(sound.length / HOP));
  const mels = new Float32Array(frames * BANDS), mfcc = new Float32Array(frames * COEFS);
  const re = new Float64Array(N), im = new Float64Array(N);
  let peak = 0;
  for (let f = 0; f < frames; f++) {
    im.fill(0);
    for (let i = 0; i < N; i++) re[REVERSE[i]] = (sound[f * HOP + i - N / 2] || 0) * WINDOW[i];
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const { from, w } = FILTERS[b];
      let e = 0;
      for (let k = 0; k < w.length; k++) e += w[k] * (re[from + k] ** 2 + im[from + k] ** 2);
      mels[f * BANDS + b] = e;
      if (e > peak) peak = e;
    }
  }
  const silent = peak < 1e-6;
  for (let i = 0; i < mels.length; i++) {
    mels[i] = silent ? 0 : Math.max(0, 1 + 10 * Math.log10(mels[i] / peak + 1e-12) / RANGE_DB);
  }
  for (let f = 0; f < frames; f++) for (let c = 0; c < COEFS; c++) {
    let s = 0;
    for (let b = 0; b < BANDS; b++) s += DCT[c][b] * mels[f * BANDS + b];
    mfcc[f * COEFS + c] = s;
  }
  return { frames, mels, mfcc };
}

// Average distance between two sounds' MFCCs, frame by frame. A missing frame counts as silence.
function distance(a, b) {
  const frames = Math.max(a.frames, b.frames);
  let total = 0;
  for (let f = 0; f < frames; f++) {
    let d = 0;
    for (let c = 0; c < COEFS; c++) d += ((a.mfcc[f * COEFS + c] || 0) - (b.mfcc[f * COEFS + c] || 0)) ** 2;
    total += Math.sqrt(d);
  }
  return total / frames;
}

// 1 is identical and 0 is no better than silence
export function match(target, sound) {
  const silence = distance(target, { frames: 0, mfcc: [] });
  return silence ? Math.max(0, 1 - distance(target, sound) / silence) : 0;
}

// Cuts quiet from the start and end, then limits the length
export function trim(sound, maxSeconds = 3, tail = true) {
  let peak = 0;
  for (const v of sound) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.003) return new Float32Array(0);
  let a = 0, b = sound.length;
  while (Math.abs(sound[a]) < peak * 0.03) a++;
  if (tail) while (Math.abs(sound[b - 1]) < peak * 0.01) b--;
  a = Math.max(0, a - 64);
  return sound.slice(a, Math.min(b, a + maxSeconds * SR));
}

// Best guess at the MIDI note, or null if the sound has no clear pitch (YIN method)
export function detectNote(sound) {
  const size = 2048, maxLag = Math.floor(SR / 40), minLag = Math.floor(SR / 2000), votes = [];
  for (const t of [0.1, 0.2, 0.3, 0.45, 0.6]) {
    const at = Math.floor(t * sound.length);
    if (at + size + maxLag > sound.length) continue;
    const d = new Float64Array(maxLag + 1);
    let sum = 0, lag = 0;
    for (let l = 1; l <= maxLag; l++) {
      let s = 0;
      for (let i = 0; i < size; i++) s += (sound[at + i] - sound[at + i + l]) ** 2;
      sum += s;
      d[l] = sum ? s * l / sum : 1;
    }
    for (let l = minLag; l < maxLag; l++) if (d[l] < 0.2 && d[l] <= d[l + 1]) { lag = l; break; }
    if (lag) votes.push(Math.round(69 + 12 * Math.log2(SR / lag / 440)));
  }
  votes.sort((a, b) => a - b);
  return votes.length ? votes[votes.length >> 1] : null;
}
