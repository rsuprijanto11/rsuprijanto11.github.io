import { SR, BANDS, EXAMPLES, render, trim, detectNote, setTarget as aimAt, randomPatch, breed, rename, toSysex, toCartridge, algorithmOf } from './engine.js';
import { BuiltIn, Hardware, Microphone } from './players.js';

const $ = (id) => document.getElementById(id);
const percent = (v) => Math.round(v * 100) + '%';
const mic = new Microphone(), builtIn = new BuiltIn(), hardware = new Hardware(mic);

let target = null;      // the sound to match
let people = [];        // the population, as { patch, score, mels, audio }
let history = [];       // one { best, mid } per generation
let run = null;         // the current run, or null when paused
let changed = false;    // settings changed, so every patch needs scoring again
const MOST = 3;         // longest sound to match, in seconds
let recording = null;
let own = null;         // your own sound, at full length

const usingMidi = () => $('synth').value === 'midi';
const noteSettings = () => ({ note: +$('note').value, hold: +$('hold').value, length: target.length / SR });

function say(text, bad = false) {
  $('status').textContent = text;
  $('status').classList.toggle('bad', bad);
}

/* ---------- Sound ---------- */
let speaker, playing;
function play(sound) {
  speaker ??= new AudioContext();
  speaker.resume();
  hush();
  if (!sound.length) return;
  let peak = 0;
  for (const v of sound) peak = Math.max(peak, Math.abs(v));
  const buffer = speaker.createBuffer(1, sound.length, SR), source = speaker.createBufferSource(), gain = speaker.createGain();
  buffer.copyToChannel(sound, 0);
  gain.gain.value = peak > 0.001 ? 0.5 / peak : 0;
  source.buffer = buffer;
  source.connect(gain).connect(speaker.destination);
  source.start();
  playing = { source, gain, until: speaker.currentTime + buffer.duration };
}
function hush() {
  if (!playing) return;
  playing.gain.gain.setTargetAtTime(0, speaker.currentTime, 0.008);   // a short fade avoids a click
  playing.source.stop(speaker.currentTime + 0.05);
  playing = null;
}
const isPlaying = () => !!playing && speaker.currentTime < playing.until;

// Recordings of the real synth are replayed. Everything else is rendered on the spot.
const hear = (person) => play(person.audio ?? render(person.patch, noteSettings()));

/* ---------- Pictures ---------- */
// Time runs left to right, pitch runs bottom to top, and stronger color is louder
function draw(canvas, mels) {
  const frames = Math.max(1, (mels?.length ?? 0) / BANDS);
  canvas.width = frames;
  canvas.height = BANDS;
  if (!mels?.length) return;
  const c = canvas.getContext('2d'), image = c.createImageData(frames, BANDS);
  for (let f = 0; f < frames; f++) for (let b = 0; b < BANDS; b++) {
    image.data.set([240, 50, 40, 255 * mels[f * BANDS + b] ** 1.5], ((BANDS - 1 - b) * frames + f) * 4);
  }
  c.putImageData(image, 0, 0);
}

function show() {
  const best = people[0], ready = best?.score != null;
  draw($('best-pic'), best?.mels);
  $('s-match').textContent = ready ? percent(best.score) : '–';
  $('s-gen').textContent = history.length ? history.length - 1 : '–';
  $('s-alg').textContent = ready ? algorithmOf(best.patch) : '–';
  for (const id of ['play-best', 'save-dexed', 'save', 'send']) $(id).disabled = !ready;
  $('restart').disabled = !people.length;

  const tiles = $('tiles');
  while (tiles.children.length > people.length) tiles.lastChild.remove();
  while (tiles.children.length < people.length) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.append(document.createElement('canvas'), document.createElement('span'));
    tiles.append(tile);
  }
  people.forEach((person, i) => {
    const tile = tiles.children[i];
    if (tile.person !== person || tile.mels !== person.mels) draw(tile.firstChild, person.mels);
    tile.person = person;
    tile.mels = person.mels;
    tile.disabled = person.score == null;
    tile.lastChild.textContent = person.score == null ? '…' : percent(person.score);
    tile.setAttribute('aria-label', `Play patch ${i + 1}, ${person.score == null ? 'not scored yet' : percent(person.score) + ' match'}`);
  });
  chart();
}

/* ---------- Chart ---------- */
const SVG = 'http://www.w3.org/2000/svg';
let cursor = null;
function chart() {
  const box = $('chart'), W = box.clientWidth, H = box.clientHeight, L = 40, R = 58, T = 8, B = 24;
  const last = history.length - 1, span = Math.max(10, last);
  const x = (g) => L + (W - L - R) * g / span, y = (v) => T + (H - T - B) * (1 - v);
  const svg = document.createElementNS(SVG, 'svg');
  const add = (tag, attrs, text) => {
    const el = document.createElementNS(SVG, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    if (text != null) el.textContent = text;
    svg.append(el);
  };
  for (const v of [0, 0.5, 1]) {
    add('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) });
    add('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, percent(v));
  }
  add('text', { x: L, y: H - 4 }, '0');
  add('text', { x: W - R, y: H - 4, 'text-anchor': 'end' }, `${span} generations`);
  box.replaceChildren(svg);
  if (last < 0) return;

  const line = (key) => history.map((h, g) => `${g ? 'L' : 'M'}${x(g).toFixed(1)} ${y(h[key]).toFixed(1)}`).join('');
  add('path', { class: 'c-mid', d: line('mid') });
  add('path', { class: 'c-best', d: line('best') });
  // Labels sit at the line ends, pushed apart when the lines meet
  const { best, mid } = history[last], middle = (y(best) + y(mid)) / 2, gap = Math.max(8, (y(mid) - y(best)) / 2);
  add('text', { x: x(last) + 8, y: middle - gap + 4 }, 'Best');
  add('text', { x: x(last) + 8, y: middle + gap + 4 }, 'Typical');

  if (cursor == null) return;
  const g = Math.min(last, Math.max(0, cursor)), h = history[g];
  add('line', { class: 'cross', x1: x(g), x2: x(g), y1: T, y2: H - B });
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.innerHTML = `Generation ${g}<br><i class="best"></i><b>${percent(h.best)}</b> best<br><i></i><b>${percent(h.mid)}</b> typical`;
  box.append(tip);
  tip.style.left = (x(g) + 12 + tip.offsetWidth > W ? x(g) - 12 - tip.offsetWidth : x(g) + 12) + 'px';
}
$('chart').addEventListener('pointermove', (e) => {
  const box = $('chart').getBoundingClientRect(), span = Math.max(10, history.length - 1);
  cursor = Math.round((e.clientX - box.left - 40) / (box.width - 98) * span);
  chart();
});
for (const type of ['pointerleave', 'blur']) $('chart').addEventListener(type, () => { cursor = null; chart(); });
$('chart').addEventListener('keydown', (e) => {
  const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!move || !history.length) return;
  e.preventDefault();
  cursor = Math.min(history.length - 1, Math.max(0, (cursor ?? history.length - 1) + move));
  chart();
});
addEventListener('resize', chart);

function addAncestor(person) {
  const row = $('ancestors').insertRow(0), { best, mid } = history.at(-1), button = document.createElement('button');
  for (const text of [history.length - 1, percent(best), percent(mid)]) row.insertCell().textContent = text;
  button.type = 'button';
  button.className = 'pill';
  button.textContent = 'Play';
  button.setAttribute('aria-label', `Play the best patch from generation ${history.length - 1}`);
  button.onclick = () => hear(person);
  row.insertCell().append(button);
}

/* ---------- Evolution ---------- */
// Scores everyone who hasn't been scored, a few at a time. Returns false if paused part way.
async function scoreAll(me, list) {
  const player = usingMidi() ? hardware : builtIn, settings = noteSettings(), todo = list.filter((p) => p.score == null);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: player.size }, async () => {
    while (next < todo.length && run === me) {
      const person = todo[next++], result = await player.score(person.patch, settings);
      if (run !== me) return;
      Object.assign(person, { score: result.score, mels: result.mels, audio: result.audio });
      done++;
      if (usingMidi()) {
        show();
        const left = Math.ceil((todo.length - done) * (settings.length + 0.45));
        say(`Playing patch ${done} of ${todo.length} on your synth. About ${left} s left in this generation.`);
      }
    }
  }));
  return run === me;
}

function finishGeneration() {
  people.sort((a, b) => b.score - a.score);
  const improved = !history.length || people[0].score > history.at(-1).best;
  history.push({ best: people[0].score, mid: people[people.length >> 1].score });
  if (improved) addAncestor(people[0]);
  show();
  if (improved && $('auto').checked && !usingMidi() && !isPlaying()) hear(people[0]);
}

let ended = Promise.resolve();   // settles when the last run has let go of the synth and microphone
function start() {
  const me = run = {}, before = ended;
  lock();
  ended = before.then(() => evolve(me));
}

async function evolve(me) {
  if (run !== me) return;
  try {
    if (usingMidi()) {
      if (!hardware.output) throw new Error('No synth is connected. Choose a MIDI output.');
      await mic.open($('mic').value);
      await listMics();
    }
    if (run !== me) return;
    say('Evolving.');
    const size = +$('size').value;
    people.length = Math.min(people.length, size);
    while (people.length < size) people.push({ patch: randomPatch(), score: null });
    if (changed) for (const p of people) p.score = null;
    changed = false;
    show();
    if (people.some((p) => p.score == null)) {
      if (!await scoreAll(me, people)) return;
      if (usingMidi() && people.every((p) => p.score === 0)) {
        throw new Error('Heard nothing from the synth. Check its volume, the input, and that it accepts SysEx.');
      }
      finishGeneration();
    }
    while (run === me) {
      const { survivors, children } = breed(people.map((p) => p.patch), +$('rate').value);
      const next = [...people.slice(0, survivors), ...children.map((patch) => ({ patch, score: null }))];
      if (usingMidi()) { people = next; show(); }
      if (!await scoreAll(me, next)) return;
      people = next;
      finishGeneration();
    }
  } catch (e) {
    if (run !== me) return;
    run = null;
    lock();
    show();
    say(explain(e), true);
  } finally {
    if (!run && !recording) mic.close();
  }
}

function pause() {
  if (!run) return;
  run = null;
  lock();
  say('Paused.');
}

function startOver() {
  pause();
  people = [];
  history = [];
  changed = false;
  cursor = null;
  $('ancestors').replaceChildren();
  show();
  say('Ready. Press Start.');
}

// Settings that affect scoring can't change mid-run
function lock() {
  $('run').textContent = run ? 'Pause' : people.length ? 'Continue' : 'Start';
  for (const id of ['example', 'record', 'open', 'from', 'note', 'hold', 'synth', 'size', 'midi-out', 'channel', 'mic']) $(id).disabled = !!run;
}

function explain(e) {
  if (e.name === 'NotAllowedError' || e.name === 'SecurityError') return 'The browser blocked access. Allow the microphone and MIDI for this page, then try again.';
  if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') return 'No microphone or audio input was found.';
  return e.message;
}

/* ---------- Target ---------- */
function setTarget(sound, { note, hold } = {}) {
  const cut = trim(sound, MOST);
  if (cut.length < SR * 0.05) throw new Error('That was too quiet or too short to use.');
  target = cut;
  builtIn.setTarget(cut);
  draw($('target-pic'), aimAt(cut));
  const heard = note ?? detectNote(cut), seconds = cut.length / SR;
  $('note').value = Math.min(96, Math.max(24, heard ?? 60));
  $('hold').max = Math.max(0.1, seconds).toFixed(1);
  $('hold').value = hold ?? seconds * 0.8;
  $('hold-out').textContent = (+$('hold').value).toFixed(1) + ' s';
  startOver();
  lock();
  if (!heard) say('No clear pitch found, so the note is set to C4. Change it if you know better.');
}

function chooseSound() {
  const e = EXAMPLES[$('example').value];
  $('part').hidden = !!e || own.length <= MOST * SR;
  if (e) setTarget(e.make(), e);
  else usePart();
}

// Matches your sound from wherever the slider is
function showPart() { $('from-out').textContent = (+$('from').value).toFixed(1) + ' s'; }
function usePart() {
  showPart();
  const from = $('part').hidden ? 0 : Math.round($('from').value * SR);
  try {
    setTarget(own.slice(from, from + MOST * SR));
    return true;
  } catch (e) { say('That part is too quiet to use. Move the start.', true); }
}

async function openFile(file) {
  if (!file || run || recording) return;
  try {
    const buffer = await new OfflineAudioContext(1, 1, SR).decodeAudioData(await file.arrayBuffer());
    const mono = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) buffer.getChannelData(c).forEach((v, i) => { mono[i] += v / buffer.numberOfChannels; });
    if (run) return;
    useOwn(mono, file.name);
  } catch (e) {
    say(e.name === 'EncodingError' ? 'That file is not audio this browser can read.' : explain(e), true);
  }
}

function useOwn(sound, name) {
  const cut = trim(sound, Infinity);
  if (cut.length < SR * 0.05) throw new Error('That was too quiet or too short to use.');
  own = cut;
  $('from').max = Math.max(0, cut.length / SR - 0.5).toFixed(1);
  $('from').value = 0;
  $('example').querySelector('[value=own]')?.remove();
  $('example').add(new Option(name.length > 24 ? name.slice(0, 23) + '…' : name, 'own', true, true));
  chooseSound();
}

async function toggleRecording() {
  if (recording) {
    clearTimeout(recording);
    recording = null;
    $('record').textContent = 'Record';
    $('run').disabled = false;
    try {
      const sound = await mic.stop();
      useOwn(sound, 'Your recording');
    } catch (e) { say(explain(e), true); }
    lock();
    mic.close();
    return;
  }
  $('record').disabled = $('run').disabled = true;
  try {
    hush();
    await mic.open($('mic').value);
    mic.start();
    $('record').textContent = 'Stop recording';
    say('Recording. Play or sing one note, up to 3 seconds.');
    recording = setTimeout(toggleRecording, 6000);
  } catch (e) {
    mic.close();
    $('run').disabled = false;
    say(explain(e), true);
  }
  $('record').disabled = false;
}

/* ---------- MIDI ---------- */
async function listMics() {
  const chosen = $('mic').value, all = await navigator.mediaDevices?.enumerateDevices() ?? [];
  const inputs = all.filter((d) => d.kind === 'audioinput' && d.deviceId);
  $('mic').replaceChildren(new Option('Default input', ''), ...inputs.map((d, i) => new Option(d.label || `Input ${i + 1}`, d.deviceId)));
  $('mic').value = inputs.some((d) => d.deviceId === chosen) ? chosen : '';
}

async function listOutputs() {
  const chosen = $('midi-out').value, outputs = await hardware.connect();
  $('midi-out').replaceChildren(...outputs.map((o) => new Option(o.name, o.id)));
  if (outputs.some((o) => o.id === chosen)) $('midi-out').value = chosen;
  hardware.choose($('midi-out').value);
  if (!run) {
    say(outputs.length ? 'Before you start: turn on SysEx receive on the synth and point its sound at your input. Its edit buffer will be overwritten.'
      : 'No MIDI outputs found. Plug in your MIDI interface.', !outputs.length);
  }
}

async function changeSynth() {
  changed = true;
  $('midi').hidden = $('send').hidden = !usingMidi();
  if (!usingMidi()) return say('');
  try {
    await listMics();
    await listOutputs();
    hardware.access.onstatechange = () => { if (usingMidi()) listOutputs(); };
  } catch (e) {
    $('synth').value = 'builtin';
    $('midi').hidden = $('send').hidden = true;
    say(explain(e), true);
  }
}

/* ---------- Keyboard ---------- */
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (n) => NAMES[n % 12] + (Math.floor(n / 12) - 1);
async function pressKey(key) {
  if (people[0]?.score == null) return say('Press Start first. The keyboard plays the best patch.');
  const note = +key.dataset.note;
  key.classList.add('down');
  setTimeout(() => key.classList.remove('down'), 200);
  if (usingMidi() && !run) {
    try { await hardware.play(people[0].patch, { note, hold: 0.8 }); } catch (e) { say(explain(e), true); }
  } else play(render(people[0].patch, { note, hold: 1, length: 1.6 }));
}
{
  const from = 48, to = 72, white = (n) => !NAMES[n % 12].includes('#');
  const whites = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(white).length;
  for (let n = from, w = 0; n <= to; n++) {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = white(n) ? 'key' : 'key black';
    key.dataset.note = n;
    key.setAttribute('aria-label', noteName(n));
    if (white(n)) w++;
    else Object.assign(key.style, { left: `${w / whites * 100}%`, width: `${62 / whites}%` });
    $('keys').append(key);
  }
}
$('keys').addEventListener('pointerdown', (e) => { if (e.target.dataset.note) pressKey(e.target); });
$('keys').addEventListener('click', (e) => { if (e.detail === 0 && e.target.dataset.note) pressKey(e.target); });   // Enter or Space

/* ---------- Page ---------- */
$('example').append(...Object.entries(EXAMPLES).map(([k, e]) => new Option(e.label, k)));
for (let n = 24; n <= 96; n++) $('note').add(new Option(noteName(n), n));
for (let c = 0; c < 16; c++) $('channel').add(new Option(c + 1, c));

$('run').onclick = () => (run ? pause() : start());
$('restart').onclick = () => { startOver(); lock(); };
$('play-target').onclick = () => play(target);
$('play-best').onclick = () => hear(people[0]);
$('tiles').onclick = (e) => {
  const tile = e.target.closest('.tile');
  if (!tile) return;
  document.querySelector('.tile.on')?.classList.remove('on');
  tile.classList.add('on');
  hear(tile.person);
};
$('example').onchange = chooseSound;
$('from').oninput = showPart;
$('from').onchange = () => { if (usePart()) play(target); else hush(); };
$('record').onclick = toggleRecording;
$('open').onclick = () => $('file').click();
$('file').onchange = () => { openFile($('file').files[0]); $('file').value = ''; };
const dropping = (on) => document.body.classList.toggle('dropping', on);
addEventListener('dragover', (e) => { e.preventDefault(); dropping(!run && !recording); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) dropping(false); });
addEventListener('drop', (e) => {
  e.preventDefault();
  dropping(false);
  if (run) return say('Pause first, then add your sound.', true);
  openFile(e.dataTransfer.files[0]);
});
$('hold').oninput = () => { $('hold-out').textContent = (+$('hold').value).toFixed(1) + ' s'; changed = true; };
$('note').onchange = () => { changed = true; };
$('synth').onchange = changeSynth;
$('midi-out').onchange = () => hardware.choose($('midi-out').value);
$('channel').onchange = () => { hardware.channel = +$('channel').value; };
$('auto').onchange = () => { if (!$('auto').checked) hush(); };

const name = () => $('name').value.trim() || 'BREEDER';
const named = () => rename(people[0].patch, name());
function download(data, ending) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  link.download = (name().replace(/[^\w-]+/g, '-') + ending).toLowerCase();
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
$('save').onclick = () => download(toSysex(named()), '.syx');
// Dexed takes 32 patches at a time, so the runners-up fill the other slots
$('save-dexed').onclick = () => {
  const others = people.slice(1, 32).filter((p) => p.score != null);
  download(toCartridge([named(), ...others.map((p, i) => rename(p.patch, `${name().slice(0, 7)} ${i + 2}`))]), '-dexed.syx');
};
$('send').onclick = () => {
  if (run) return say('Pause first, then send the patch.', true);
  try { hardware.send(named()); say('Sent. Save it on the synth to keep it.'); } catch (e) { say(explain(e), true); }
};

chooseSound();
