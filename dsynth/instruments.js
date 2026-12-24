// The six places in a project's band, and what plays in each: one of your own sounds, or a ready-made instrument
import { SR, PRESETS, render, makeDrum, playAtPitch, presetDrum, presetPatch } from './engine.js';

export const SLOTS = ['Kick', 'Snare', 'Hi-hat', 'Extra', 'Bass', 'Melody'];
export const EXTRA = 3, BASS = 4, MELODY = 5;
export const MOST_LAYERS = 4, MOST_SOUNDS = 8;
const GROW_SECONDS = 4;

// `sounds` are your own: { id, name, source, seeds, patches }. Drums made from one come from its seeds, and
// the bass and melody from its patches, which are bred the first time they're needed.
// Each slot is { own: id }, { preset: number } or { off: true }.
export const kit = {};
export const newKit = () => ({ sounds: [], slots: SLOTS.map(() => ({ preset: 0 })), volumes: [0.9, 0.7, 0.45, 0.6, 0.75, 0.55] });
Object.assign(kit, newKit());

export const ownSound = (slot) => kit.sounds.find((s) => s.id === kit.slots[slot].own);
export const isOff = (slot) => !!kit.slots[slot].off;
// The extra slot is called "Your sound" when it plays one, because that's what you hear
export const nameOf = (slot) => (slot === EXTRA && ownSound(slot) ? 'Your sound' : SLOTS[slot]);

// Five notes that always sound good together, as steps above C
export const MOODS = { Happy: [0, 2, 4, 7, 9], Dark: [0, 3, 5, 7, 10], Dreamy: [0, 2, 5, 7, 10] };
// Each kind of track has rows, counted from the lowest
export const ROWS = { drums: 4, bass: 10, melody: 15 };
const LOWEST = { bass: 36, melody: 48 };
const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteOf = (kind, row, mood) => LOWEST[kind] + MOODS[mood][row % 5] + 12 * Math.floor(row / 5);
export function rowName(kind, row, mood) {
  if (kind === 'drums') return nameOf(row);
  const note = noteOf(kind, row, mood);
  return LETTERS[note % 12] + (Math.floor(note / 12) - 1);
}

export const loudest = (sound) => sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export function toBuffer(sound) {
  const buffer = new AudioBuffer({ length: Math.max(1, sound.length), sampleRate: SR });
  buffer.copyToChannel(sound, 0);
  return buffer;
}

const drums = [], patches = [], notes = new Map(), home = [], growers = [];

function fadeOut(sound, seconds) {
  const fade = Math.min(sound.length, SR * seconds);
  for (let i = 0; i < fade; i++) sound[sound.length - 1 - i] *= i / fade;
  return sound;
}
// Speeding a sound up makes it higher and shorter, and slowing it down does the opposite
function atSpeed(sound, speed) {
  const out = new Float32Array(Math.max(1, Math.floor(sound.length / speed)));
  for (let i = 0; i < out.length; i++) {
    const at = i * speed, a = Math.floor(at), b = Math.min(a + 1, sound.length - 1);
    out[i] = sound[a] + (sound[b] - sound[a]) * (at - a);
  }
  return fadeOut(out, 0.03);
}

// One instrument's sound, or null while it's still being made. Without a `note` it plays as it is.
// `hold` is in seconds.
export function soundOf(inst, note = null, octave = 0, hold = 0.5) {
  if (inst < BASS && note === null && !octave) return drums[inst];
  const i = inst - BASS, patch = patches[i];
  if (inst < BASS ? !drums[inst] : !patch) return null;
  const key = `${inst} ${note} ${octave} ${hold.toFixed(3)}`;
  if (!notes.has(key)) {
    if (notes.size > 400) notes.clear();
    let sound;
    if (inst < BASS) {
      const drum = drums[inst].getChannelData(0);
      sound = note === null ? atSpeed(drum, 2 ** octave) : playAtPitch(drum, note + octave * 12, hold + 0.25);
    } else {
      // One loudness for the whole instrument, measured on its middle C or low C
      home[i] ??= Math.max(0.001, loudest(render(patch, { note: i ? 60 : 36, hold: 0.5, length: 0.9 })));
      const pitch = Math.min(108, Math.max(12, (note ?? (i ? 60 : 36)) + octave * 12));
      sound = fadeOut(render(patch, { note: pitch, hold, length: hold + 0.4 }).map((v) => v * 0.9 / home[i]), 0.05);
    }
    notes.set(key, toBuffer(sound));
  }
  return notes.get(key);
}
function forget(inst) { for (const key of [...notes.keys()]) if (key.startsWith(inst + ' ')) notes.delete(key); }

// Makes a slot's sound after its choice changes. Your own bass and melody take a few seconds to breed,
// so this calls onProgress(0 to 1) and then onDone(error). Everything else is ready straight away.
export function prepare(slot, onProgress = () => {}, onDone = () => {}) {
  const i = slot - BASS, own = ownSound(slot), { preset = 0 } = kit.slots[slot];
  forget(slot);
  growers[slot]?.terminate();
  growers[slot] = null;
  if (slot < BASS) {
    const sound = isOff(slot) ? null : own ? makeDrum(own.source, slot, own.seeds[slot]) : presetDrum(slot, preset);
    drums[slot] = sound && toBuffer(sound);
    return onDone();
  }
  home[i] = null;
  patches[i] = isOff(slot) ? null : own ? own.patches[i] : presetPatch(slot, preset);
  if (patches[i] || isOff(slot)) return onDone();
  const worker = growers[slot] = new Worker(new URL('grow.js', import.meta.url), { type: 'module' });
  const finish = (error) => { worker.terminate(); growers[slot] = null; onDone(error); };
  worker.onmessage = ({ data }) => {
    if (!data.patch) return onProgress(data.done);
    patches[i] = own.patches[i] = data.patch;
    finish();
  };
  worker.onerror = () => finish(true);
  worker.postMessage({ sound: own.source, note: i ? 60 : 36, seconds: GROW_SECONDS });
}
export const stillGrowing = () => growers.some(Boolean);

// A different version of something made from your own sound
export function reroll(slot) {
  const own = ownSound(slot);
  if (slot < BASS) own.seeds[slot] = 1 + Math.floor(Math.random() * 1e9);
  else own.patches[slot - BASS] = null;
}
export const presetName = (slot) => PRESETS[slot][kit.slots[slot].preset ?? 0];
