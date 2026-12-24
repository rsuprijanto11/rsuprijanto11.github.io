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

export function randomPatch() {
  cpp.patchSpace(1);
  cpp.newPatch();
  return getPatch(0, 1);
}
// Takes patches sorted best first. The first `survivors` carry on and `children` replace the rest.
export function breed(patches, rate) {
  putPatches(patches);
  const survivors = cpp.breedPatches(rate), children = [];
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
export const algorithmOf = (patch) => patch[134] + 1;

function text(at) {
  const all = bytes(at, 64);
  return new TextDecoder().decode(all.slice(0, all.indexOf(0)));
}
export const EXAMPLES = Array.from({ length: cpp.exampleCount() }, (_, i) => ({
  label: text(cpp.exampleName(i)), note: cpp.exampleNote(i), hold: cpp.exampleHold(i),
  make: () => output(cpp.exampleSound(i)),
}));
