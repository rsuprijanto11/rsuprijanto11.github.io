// The six places in a project's band, and what plays in each: one of your own sounds, or a ready-made instrument
import { SR, EXAMPLES, PRESETS, render, makeDrum, playAtPitch, growl, presetDrum, presetPatch } from './engine.js';

export const SLOTS = ['Kick', 'Snare', 'Hi-hat', 'Extra', 'Bass', 'Melody'];
export const EXTRA = 3, BASS = 4, MELODY = 5;
export const MOST_LAYERS = 4, MOST_SOUNDS = 8;
const GROW_SECONDS = 4;

// `sounds` are your own: { id, name, full, edit, source, seeds, patches }. `source` is the part of `full` picked in the
// sound editor, with its changes made. Drums made from one come from its seeds, and
// the bass and melody from its patches, which are bred the first time they're needed.
// Each slot is { own: id }, { preset: number } or { off: true }. With `as: 'exact'` your sound plays just as you made it,
// in tune on the bass and melody, and with `as: 'growl'` it's bent into a growling bass.
export const kit = {};
// `patches` are DX7 sounds you uploaded: { id, name, patch }
export const newKit = () => ({ sounds: [], patches: [], slots: SLOTS.map(() => ({ preset: 0 })), volumes: [0.9, 0.7, 0.45, 0.6, 0.75, 0.55] });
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
// Spreads everything above the deep notes to the left and right. Played on one speaker, it adds up to the same sound.
function wideBuffer(sound) {
  const buffer = new AudioBuffer({ length: Math.max(1, sound.length), sampleRate: SR, numberOfChannels: 2 }), late = Math.round(0.011 * SR);
  const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)], high = new Float32Array(sound.length), cut = 1 - Math.exp(-2 * Math.PI * 260 / SR);
  for (let i = 0, low = 0; i < sound.length; i++) {
    low += cut * (sound[i] - low);
    high[i] = sound[i] - low;
    const side = 0.6 * (i < late ? 0 : high[i - late]);
    left[i] = sound[i] + side;
    right[i] = sound[i] - side;
  }
  return buffer;
}
export function toBuffer(sound) {
  const buffer = new AudioBuffer({ length: Math.max(1, sound.length), sampleRate: SR });
  buffer.copyToChannel(sound, 0);
  return buffer;
}

const drums = [], patches = [], extra = new Map(), notes = new Map(), growers = new Map();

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

/* A track can play any sound, not only the six in the band. A sound is named by its slot number, or by
   'preset:slot:number' for a ready-made one, 'own:id:slot' for one made from your own sound, or
   'dx7:id:slot' for an uploaded DX7 patch. 'growl:id:4' is your own sound as a growling bass, and 'growl:any:4'
   uses whichever one you have, or a squeaky door if you have none. */
// What a slot number stands for when it plays your sound in one of those other ways
function real(ref) {
  const { own, as } = (typeof ref === 'number' && kit.slots[ref]) || {};
  return as === 'exact' ? `exact:${own}:${EXTRA}` : as === 'growl' ? `growl:${own}:${BASS}` : ref;
}
let door;
const growler = (id) => kit.sounds.find((s) => s.id === id)?.source ?? (id === 'any' ? (ownSound(EXTRA) ?? kit.sounds.at(-1))?.source ?? (door ??= EXAMPLES.at(-1).make()) : null);
let stepsPerSecond = 8;                    // growls move in time with the song
export const setPace = (steps) => { stepsPerSecond = steps; };

export const slotOf = (ref) => (typeof ref === 'number' ? ref : +ref.split(':')[ref.startsWith('preset') ? 1 : 2]);
export const volumeOf = (ref) => (typeof ref === 'number' ? kit.volumes[ref] : [0.9, 0.7, 0.45, 0.6, 0.75, 0.55][slotOf(ref)]);
export function soundName(ref) {
  if (typeof ref === 'number') return nameOf(ref);
  const [from, a, b] = ref.split(':'), slot = slotOf(ref);
  if (from === 'preset') return PRESETS[slot][b];
  if (from === 'dx7') return kit.patches.find((p) => p.id === a)?.name ?? 'Removed sound';
  if (ref === 'growl:any:4') return 'Growl';
  const own = kit.sounds.find((s) => s.id === a);
  if (own && from === 'growl') return `${own.name} growl`;
  return own ? (slot === EXTRA ? own.name : `${own.name} ${SLOTS[slot].toLowerCase()}`) : 'Removed sound';
}
// The drum recording or synth patch behind a name, or null if there isn't one yet
function sourceOf(name) {
  const ref = real(name), slot = slotOf(ref);
  if (typeof ref === 'number') return slot < BASS ? drums[slot] : patches[slot - BASS];
  const [from, a, b] = ref.split(':');
  if (from === 'dx7') return kit.patches.find((p) => p.id === a)?.patch ?? null;
  if (from === 'growl') return growler(a);
  if (from === 'exact') {
    const own = kit.sounds.find((s) => s.id === a);
    if (own && !extra.has(ref)) extra.set(ref, toBuffer(own.source));
    return extra.get(ref) ?? null;
  }
  if (from === 'own') {
    const own = kit.sounds.find((s) => s.id === a);
    if (!own) return null;
    if (slot >= BASS) return own.patches[slot - BASS];
    if (!extra.has(ref)) extra.set(ref, toBuffer(makeDrum(own.source, slot, own.seeds[slot])));
  } else if (!extra.has(ref)) extra.set(ref, slot < BASS ? toBuffer(presetDrum(slot, +b)) : presetPatch(slot, +b));
  return extra.get(ref);
}

// One sound, or null while it's still being made. Without a `note` it plays as it is. `hold` is in seconds.
export function soundOf(name, note = null, octave = 0, hold = 0.5) {
  const ref = real(name), source = sourceOf(ref), slot = slotOf(ref);
  if (!source) return null;
  if (slot < BASS && note === null && !octave) return source;
  const growls = typeof ref === 'string' && ref.startsWith('growl');
  const key = `${ref} ${note} ${octave} ${hold.toFixed(3)}${growls ? ' ' + stepsPerSecond.toFixed(3) : ''}`;
  if (!notes.has(key)) {
    if (notes.size > 400) notes.clear();
    let sound;
    if (growls) sound = growl(source, Math.min(60, Math.max(24, (note ?? 36) + octave * 12)), hold, stepsPerSecond);
    else if (slot < BASS) {
      const drum = source.getChannelData(0);
      sound = note === null ? atSpeed(drum, 2 ** octave) : playAtPitch(drum, note + octave * 12, hold + 0.25);
    } else {
      const middle = slot === MELODY ? 60 : 36, pitch = Math.min(108, Math.max(12, (note ?? middle) + octave * 12));
      sound = fadeOut(render(source, { note: pitch, hold, length: hold + 0.4 }).map((v) => v * 0.9 / loudnessOf(ref, source, middle)), 0.05);
    }
    notes.set(key, growls ? wideBuffer(sound) : toBuffer(sound));
  }
  return notes.get(key);
}
// One loudness for a whole instrument, measured on its middle C or low C, so high and low notes stay even
const levels = new Map();
function loudnessOf(ref, patch, note) {
  if (!levels.has(ref)) levels.set(ref, Math.max(0.001, loudest(render(patch, { note, hold: 0.5, length: 0.9 }))));
  return levels.get(ref);
}
function forget(ref) {
  extra.delete(ref);
  levels.delete(ref);
  for (const key of [...notes.keys()]) if (key.startsWith(ref + ' ')) notes.delete(key);
}
// Call this when one of your own sounds changes, so everything made from it is made again
export function forgetOwn(id) {
  for (let slot = 0; slot < 6; slot++) forget(`own:${id}:${slot}`);
  forget(`exact:${id}:${EXTRA}`);
  forget(`growl:${id}:${BASS}`);
  forget(`growl:any:${BASS}`);
}

// Breeds a bass or melody from one of your own sounds, which takes a few seconds
function breed(who, own, slot, onProgress, onDone) {
  growers.get(who)?.terminate();
  const worker = new Worker(new URL('grow.js', import.meta.url), { type: 'module' });
  growers.set(who, worker);
  const finish = (error) => { worker.terminate(); if (growers.get(who) === worker) growers.delete(who); onDone(error); };
  worker.onmessage = ({ data }) => {
    if (!data.patch) return onProgress(data.done);
    own.patches[slot - BASS] = data.patch;
    finish();
  };
  worker.onerror = () => finish(true);
  worker.postMessage({ sound: own.source, note: slot === MELODY ? 60 : 36, seconds: GROW_SECONDS });
}
// Makes a slot's sound after its choice changes. Calls onProgress(0 to 1) if it takes a while, then onDone(error).
export function prepare(slot, onProgress = () => {}, onDone = () => {}) {
  const own = ownSound(slot), { preset = 0 } = kit.slots[slot];
  forget(slot);
  growers.get(slot)?.terminate();
  growers.delete(slot);
  if (own && kit.slots[slot].as) { if (slot < BASS) drums[slot] = null; else patches[slot - BASS] = null; return onDone(); }
  if (slot < BASS) {
    const sound = isOff(slot) ? null : own ? makeDrum(own.source, slot, own.seeds[slot]) : presetDrum(slot, preset);
    drums[slot] = sound && toBuffer(sound);
    return onDone();
  }
  const i = slot - BASS;
  patches[i] = isOff(slot) ? null : own ? own.patches[i] : presetPatch(slot, preset);
  if (patches[i] || isOff(slot)) return onDone();
  breed(slot, own, slot, onProgress, (error) => { patches[i] = own.patches[i]; onDone(error); });
}
// The same for a sound outside the band. Resolves once it can play.
export function ensure(ref, onProgress = () => {}) {
  if (sourceOf(ref)) return Promise.resolve();
  const own = kit.sounds.find((s) => s.id === ref.split(':')[1]);
  if (!own) return Promise.reject(new Error('That sound was removed.'));
  return new Promise((done, fail) => breed(ref, own, slotOf(ref), onProgress, (error) => (error ? fail(new Error('That sound couldn\'t be made. Try again.')) : done())));
}
export const stillGrowing = () => growers.size > 0;

// A different version of something made from your own sound
export function reroll(slot) {
  const own = ownSound(slot);
  if (slot < BASS) own.seeds[slot] = 1 + Math.floor(Math.random() * 1e9);
  else own.patches[slot - BASS] = null;
  forgetOwn(own.id);
}
