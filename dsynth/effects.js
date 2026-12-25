// Effects plug-ins. Each is a small file, like the ones in the plugins folder, that changes a track's sound.
// They run in an audio worklet: a sealed-off part of the browser with no internet, files, storage or page.
import { keepPlugs, recallPlugs } from './files.js';

const BUILT_IN = ['echo', 'reverb', 'robot', 'crunch', 'squash'], MOST_PLUGS = 20, MOST_KNOBS = 8;
export const plugs = new Map();            // { id, name, knobs, code, own }

// The plug-in's code goes inside a function, then gets wrapped as something the browser can play sound through
const wrap = (id, code) => `
const setup = (() => {
${code}
;return plugin; })();
const start = () => Object.fromEntries((setup.knobs || []).map((k) => [k.id, k.start]));
registerProcessor('plug-${id}', class extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.knobs = { ...start(), ...processorOptions };
    this.run = setup.make(sampleRate);
    this.port.onmessage = ({ data }) => { this.knobs = { ...start(), ...data }; };
  }
  process([input], [[left, right]]) {
    const dry = () => { if (input[0]) { left.set(input[0]); right.set(input[1] || input[0]); } };
    dry();
    if (!this.broken) {
      try { this.run(left, right, this.knobs); }
      catch (e) { this.broken = true; left.fill(0); right.fill(0); dry(); this.port.postMessage({ error: String(e) }); }
    }
    for (const side of [left, right]) for (let i = 0; i < side.length; i++) {
      if (!(side[i] > -4)) side[i] = side[i] <= -4 ? -4 : 0; else if (side[i] > 4) side[i] = 4;     // keeps mistakes from being deafening
    }
    return true;
  }
});`;

const loaded = new WeakMap();              // which plug-ins each audio context has
function load(context, { id, code }) {
  if (!loaded.has(context)) loaded.set(context, new Map());
  const list = loaded.get(context);
  if (!list.has(id)) {
    const url = URL.createObjectURL(new Blob([wrap(id, code)], { type: 'text/javascript' }));
    const work = context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url)).then(() => { list.set(id, true); });
    work.catch(() => list.delete(id));
    list.set(id, work);
  }
  return list.get(id);
}
export const isLoaded = (context, id) => loaded.get(context)?.get(id) === true;
export const loadFor = (context, ids) => Promise.all(ids.filter((id) => plugs.has(id)).map((id) => load(context, plugs.get(id))));
export function makeEffect(context, { id, knobs }, onError) {
  const node = new AudioWorkletNode(context, 'plug-' + id, { outputChannelCount: [2], processorOptions: { ...knobs } });
  node.port.onmessage = () => onError(`${plugs.get(id)?.name} stopped working, so its track is playing without it.`);
  return node;
}

// Tries a plug-in before it's added, to find its name and knobs and make sure it works. This happens in a worker
// inside a sandboxed frame that isn't allowed to load anything, and that can be shut down if the plug-in gets stuck.
const FRAME = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:">
<script>onmessage = ({ data }) => {
  const worker = new Worker(URL.createObjectURL(new Blob([data], { type: 'text/javascript' })));
  worker.onmessage = (e) => parent.postMessage(e.data, '*');
  worker.onerror = () => parent.postMessage({ problem: 'crash' }, '*');
};</script>`;
const attemptCode = (code) => `
try {
  const setup = (() => {
${code}
;return typeof plugin === 'undefined' ? null : plugin; })();
  if (typeof setup?.make !== 'function') postMessage({ problem: 'shape' });
  else {
    const knobs = (setup.knobs || []).map(({ id, name, min, max, start }) => ({ id, name, min, max, start })), left = new Float32Array(128).fill(0.1), right = left.slice();
    const run = setup.make(44100);
    for (let i = 0; i < 20; i++) run(left, right, Object.fromEntries(knobs.map((k) => [k.id, k.start])));
    postMessage(JSON.parse(JSON.stringify({ name: setup.name, knobs })));
  }
} catch (e) { postMessage({ problem: 'crash', why: String(e).slice(0, 120) }); }`;

async function inspect(code) {
  try { new Function(code); }              // only checks the spelling. It doesn't run it.
  catch (e) { throw new Error(`There's a mistake in that plug-in's code: ${e.message}`); }
  const frame = document.createElement('iframe');
  frame.sandbox = 'allow-scripts';
  frame.hidden = true;
  frame.srcdoc = FRAME;
  let hear;
  const info = await new Promise((done, fail) => {
    const late = setTimeout(() => fail(new Error('That plug-in got stuck, so it wasn\'t added.')), 4000);
    hear = (e) => { if (e.source === frame.contentWindow) { clearTimeout(late); done(e.data); } };
    addEventListener('message', hear);
    frame.onload = () => frame.contentWindow.postMessage(attemptCode(code), '*');
    document.body.append(frame);
  }).finally(() => { removeEventListener('message', hear); frame.remove(); });
  if (info?.problem === 'shape') throw new Error('That plug-in needs a "plugin" in it, with a name, knobs and make. Look at an example to compare.');
  if (info?.problem) throw new Error(`That plug-in stopped with an error when it was tried, so it wasn't added. ${info.why ?? ''}`.trim());
  // Its answers are only used as words and numbers
  const knobs = (Array.isArray(info?.knobs) ? info.knobs : []).slice(0, MOST_KNOBS).map((k) => {
    const min = Number(k?.min), max = Number(k?.max), start = Number(k?.start ?? min);
    if (!/^\w{1,30}$/.test(k?.id) || !(min < max) || !Number.isFinite(max - min) || !(start >= min && start <= max)) throw new Error('One of its knobs needs an id, a min, a max, and a start in between.');
    return { id: k.id, name: String(k.name ?? k.id).slice(0, 20), min, max, start };
  });
  return { name: String(info?.name || 'My plug-in').slice(0, 24), knobs };
}

let ready = null;
export const plugsReady = () => (ready ??= (async () => {
  await Promise.all(BUILT_IN.map(async (id) => {
    const code = await (await fetch(new URL(`plugins/${id}.js`, import.meta.url))).text();
    plugs.set(id, { id, code, ...await inspect(code) });
  }));
  for (const plug of await recallPlugs().catch(() => []) ?? []) plugs.set(plug.id, { ...plug, own: true });
})());
const keep = () => keepPlugs([...plugs.values()].filter((p) => p.own));

export async function addPlug(file) {
  if (file.size > 200000) throw new Error('That file is too big to be a Dsynth plug-in.');
  await plugsReady();
  const mine = [...plugs.values()].filter((p) => p.own);
  if (mine.length >= MOST_PLUGS) throw new Error(`You can have ${MOST_PLUGS} plug-ins of your own. Remove one first.`);
  const id = 'own' + Math.random().toString(36).slice(2, 10), code = await file.text(), info = await inspect(code);
  // Uploading a newer version of a plug-in replaces the old one everywhere
  const old = mine.find((p) => p.name === info.name), plug = { id, code, own: true, ...info };
  if (old) plugs.delete(old.id);
  plugs.set(id, plug);
  await keep();
  return { plug, replaced: old?.id };
}
export async function removePlug(id) { plugs.delete(id); await keep(); }
export const startKnobs = (id) => Object.fromEntries(plugs.get(id).knobs.map((k) => [k.id, k.start]));
