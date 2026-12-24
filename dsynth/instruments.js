// The six instruments made from your sound: four drums, a bass and a melody
import { SR, render, makeDrum } from './engine.js';

export const NAMES = ['Kick', 'Snare', 'Hi-hat', 'Your sound', 'Bass', 'Melody'];
export const BASS = 4, MELODY = 5;
const GROW_SECONDS = 4;

// Drums come from seeds, and the bass and melody from synth patches
export const kit = { source: null, name: '', seeds: [0, 0, 0, 0], patches: [null, null], volumes: [0.9, 0.7, 0.45, 0.6, 0.75, 0.55] };

// Five notes that always sound good together, as steps above C
export const MOODS = { Happy: [0, 2, 4, 7, 9], Dark: [0, 3, 5, 7, 10], Dreamy: [0, 2, 5, 7, 10] };
// Each kind of track has rows, counted from the lowest
export const ROWS = { drums: 4, bass: 10, melody: 15 };
const LOWEST = { bass: 36, melody: 48 };
const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteOf = (kind, row, mood) => LOWEST[kind] + MOODS[mood][row % 5] + 12 * Math.floor(row / 5);
export function rowName(kind, row, mood) {
  if (kind === 'drums') return NAMES[row];
  const note = noteOf(kind, row, mood);
  return LETTERS[note % 12] + (Math.floor(note / 12) - 1);
}
export const instrumentOf = (kind, row) => (kind === 'drums' ? row : kind === 'bass' ? BASS : MELODY);

export const loudest = (sound) => sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export function toBuffer(sound) {
  const buffer = new AudioBuffer({ length: Math.max(1, sound.length), sampleRate: SR });
  buffer.copyToChannel(sound, 0);
  return buffer;
}

const drums = [], notes = new Map(), home = [], growers = [];

// The sound for one row, or null while its instrument is still being made. `hold` is in seconds.
export function soundFor(kind, row, mood, hold = 0.5) {
  if (kind === 'drums') return drums[row];
  const i = kind === 'bass' ? 0 : 1, patch = kit.patches[i];
  if (!patch) return null;
  const note = noteOf(kind, row, mood), key = `${i} ${note} ${hold.toFixed(3)}`;
  if (!notes.has(key)) {
    if (notes.size > 400) notes.clear();
    // One loudness for the whole instrument, measured on its middle C or low C
    home[i] ??= Math.max(0.001, loudest(render(patch, { note: i ? 60 : 36, hold: 0.5, length: 0.9 })));
    const sound = render(patch, { note, hold, length: hold + 0.4 }), fade = SR * 0.05;
    notes.set(key, toBuffer(sound.map((v, n) => v * 0.9 / home[i] * Math.min(1, (sound.length - n) / fade))));
  }
  return notes.get(key);
}

export function remakeDrum(i) { drums[i] = toBuffer(makeDrum(kit.source, i, kit.seeds[i])); }

// Breeds the bass or melody in the background. Calls onProgress(0 to 1), then onDone(error).
export function grow(inst, onProgress, onDone) {
  const i = inst - BASS;
  growers[i]?.terminate();
  kit.patches[i] = home[i] = null;
  for (const key of [...notes.keys()]) if (key.startsWith(i + ' ')) notes.delete(key);
  const worker = growers[i] = new Worker(new URL('grow.js', import.meta.url), { type: 'module' });
  const finish = (error) => { worker.terminate(); growers[i] = null; onDone(error); };
  worker.onmessage = ({ data }) => {
    if (!data.patch) return onProgress(data.done);
    kit.patches[i] = data.patch;
    finish();
  };
  worker.onerror = () => finish(true);
  worker.postMessage({ sound: kit.source, note: i ? 60 : 36, seconds: GROW_SECONDS });
}
export const stillGrowing = () => growers.some(Boolean);
