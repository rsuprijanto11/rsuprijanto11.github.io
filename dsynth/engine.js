// Connects the page to the C++ engine. engine.wasm is built from the cpp folder.
const file = await fetch(new URL('engine.wasm', import.meta.url));
if (!file.ok) throw new Error('engine.wasm is missing. Build it with cpp/build.sh.');
const module = await WebAssembly.compile(await file.arrayBuffer());
const system = {};   // the engine never uses files or the console, so these do nothing
for (const { module: group, name } of WebAssembly.Module.imports(module)) (system[group] ??= {})[name] = () => 0;
const { exports: cpp } = await WebAssembly.instantiate(module, system);
cpp._initialize?.();
cpp.seed(crypto.getRandomValues(new Uint32Array(1))[0]);

export const SR = 44100, BANDS = 40;
const PATCH_SIZE = 155;

// The engine's memory can move whenever it grows, so it's looked up fresh every time
const bytes = (at, n) => new Uint8Array(cpp.memory.buffer, at, n);
const floats = (at, n) => new Float32Array(cpp.memory.buffer, at, n);
const output = (n) => floats(cpp.outputData(), n).slice();
const input = (sound) => { const at = cpp.inputSpace(sound.length); floats(at, sound.length).set(sound); };
function putPatches(list) {
  const at = cpp.patchSpace(list.length);
  list.forEach((p, i) => bytes(at + i * PATCH_SIZE, PATCH_SIZE).set(p));
}
const getPatch = (i, count) => bytes(cpp.patchSpace(count) + i * PATCH_SIZE, PATCH_SIZE).slice();

export function render(patch, { note, hold, length }) {
  putPatches([patch]);
  return output(cpp.playPatch(note, hold, length));
}
export function trim(sound, maxSeconds, tail = true) {
  input(sound);
  return output(cpp.trimSound(maxSeconds, tail));
}
export function detectNote(sound) {      // null if there's no clear pitch
  input(sound);
  const note = cpp.findNote();
  return note < 0 ? null : note;
}
export function setTarget(sound) {       // returns the sound's picture
  input(sound);
  return output(cpp.setTarget());
}
export function scoreSound(sound) {
  input(sound);
  const score = cpp.scoreSound();
  return { score, mels: output(cpp.outputSize()) };
}

// `tuned` keeps a patch in tune at every note
export function randomPatch(tuned = false) {
  cpp.patchSpace(1);
  cpp.newPatch(tuned);
  return getPatch(0, 1);
}
// Takes patches sorted best first. The first `survivors` carry on and `children` replace the rest.
export function breed(patches, rate, tuned = false) {
  putPatches(patches);
  const survivors = cpp.breedPatches(rate, tuned), children = [];
  for (let i = survivors; i < patches.length; i++) children.push(getPatch(i, patches.length));
  return { survivors, children };
}
export function rename(patch, name) {
  putPatches([patch]);
  bytes(cpp.nameSpace(), 10).set([...name.padEnd(10).slice(0, 10)].map((c) => c.charCodeAt(0) < 127 ? c.charCodeAt(0) : 32));
  cpp.namePatch();
  return getPatch(0, 1);
}
export function toSysex(patch, channel = 0) {
  putPatches([patch]);
  return bytes(cpp.sysex(channel), PATCH_SIZE + 8).slice();
}
// Up to 32 patches in one file
export function toCartridge(patches) {
  putPatches(patches.slice(0, 32));
  return bytes(cpp.cartridge(), 4104).slice();
}
// The patches in a DX7 file, as { name, patch }. Empty if it isn't one.
export function readSysex(data) {
  bytes(cpp.fileSpace(data.length), data.length).set(data);
  const count = cpp.readPatches();
  return Array.from({ length: count }, (_, i) => {
    const patch = getPatch(i, count);
    return { patch, name: String.fromCharCode(...patch.slice(145)).trim() || 'Unnamed' };
  });
}
export const algorithmOf = (patch) => patch[134] + 1;

// Makes drum 0 to 3 (kick, snare, hi-hat, your sound). A different seed gives a different drum.
export function makeDrum(sound, drum, seed) {
  input(sound);
  return output(cpp.drumSound(drum, seed));
}
export function playAtPitch(sound, note, seconds) {   // any sound, in tune
  input(sound);
  return output(cpp.pitchedSound(note, seconds));
}
export function growl(sound, note, seconds, stepsPerSecond) {   // any sound, as a growling bass
  input(sound);
  return output(cpp.growlSound(note, seconds, stepsPerSecond));
}
export function holdTone(sound, deep) {   // its loudest moment, as a one-second note
  input(sound);
  return output(cpp.heldTone(deep));
}
export function findHits(sound) {        // sample positions, strongest first
  input(sound);
  return Array.from({ length: cpp.hitCount() }, (_, i) => cpp.hitPlace(i));
}

function text(at) {
  const all = bytes(at, 64);
  return new TextDecoder().decode(all.slice(0, all.indexOf(0)));
}
export const EXAMPLES = Array.from({ length: cpp.exampleCount() }, (_, i) => ({
  label: text(cpp.exampleName(i)), note: cpp.exampleNote(i), hold: cpp.exampleHold(i),
  make: () => output(cpp.exampleSound(i)),
}));

// Ready-made instruments for each of the six slots: { name } for the list, and the sound or patch by number
export const PRESETS = Array.from({ length: 6 }, (_, slot) => Array.from({ length: cpp.presetCount(slot) }, (_, i) => text(cpp.presetName(slot, i))));
export const presetDrum = (slot, i) => output(cpp.presetDrum(slot, i));
export function presetPatch(slot, i) { cpp.presetPatch(slot, i); return getPatch(0, 1); }

/* Writing music. Parts are four bars of 16 steps, as [{ row, at, len }]. */
export const GENRES = Array.from({ length: cpp.genreCount() }, (_, i) => {
  const [slowest, fastest, mood, swing, bass, melody] = Array.from({ length: 6 }, (_, f) => cpp.genreFact(i, f));
  return { name: text(cpp.genreName(i)), sections: text(cpp.genreSections(i)), slowest, fastest, mood, swing: swing / 100, bass, melody };
});
const styles = (melody) => Array.from({ length: cpp.styleCount(melody) }, (_, i) => text(cpp.styleName(melody, i)));
export const BASS_STYLES = styles(0), MELODY_STYLES = styles(1);

const plan = () => bytes(cpp.planSpace(), 73);
function part(count) {
  const data = bytes(cpp.partData(), count * 3);
  return Array.from({ length: count }, (_, i) => ({ row: data[i * 3], at: data[i * 3 + 1], len: data[i * 3 + 2] }));
}
export function newChords(scale) {
  plan().set(scale);
  cpp.newChords();
  return [...plan().slice(5, 9)];
}
export const writeDrums = (genre, energy) => part(cpp.drumPart(genre, energy));
export function writeBass(style, scale, chords, kicks) {   // `kicks` is 64 steps of 0 or 1
  plan().set([...scale, ...chords, ...kicks]);
  return part(cpp.bassPart(style));
}
export function writeMelody(genre, style, energy, scale, chords) {
  plan().set([...scale, ...chords]);
  return part(cpp.melodyPart(genre, style, energy));
}
