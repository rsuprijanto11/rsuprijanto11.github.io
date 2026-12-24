import { SR, EXAMPLES, render, trim, makeDrum, findHits, compose } from './engine.js';
import { Microphone, readFile } from './players.js';
import { Board } from './board.js';

const $ = (id) => document.getElementById(id);
const NAMES = ['Kick', 'Snare', 'Hi-hat', 'Your sound', 'Bass', 'Melody'];
const BASS = 4, MELODY = 5, STEPS = 16, ROWS = 16;
// Five notes that always sound good together, as steps above C
const MOODS = { Happy: [0, 2, 4, 7, 9], Dark: [0, 3, 5, 7, 10], Dreamy: [0, 2, 5, 7, 10] };
const LONGEST = 1.5;                       // seconds of sound the instruments are made from
const GROW_SECONDS = 4;

const EVERYDAY = EXAMPLES.slice(3);

const song = {
  source: null, name: '',                  // the sound everything is made from
  seeds: [0, 0, 0, 0], patches: [],        // drums come from seeds, and bass and melody from synth patches
  parts: Array.from({ length: 4 }, () => new Uint8Array(ROWS * STEPS)), part: 0,
  mood: 'Happy', tempo: 105, repeat: 2, volumes: [0.9, 0.7, 0.45, 0.6, 0.75, 0.5],
};
let full = null, hits = [], place = 0;     // the whole recording, and where its best moments are

function say(id, text, bad = false) {
  if (id === 'sound-status') waiting = false;
  $(id).textContent = text;
  $(id).classList.toggle('bad', bad);
}

/* ---------- Saving in this browser ---------- */
let saving;
function save() {
  clearTimeout(saving);
  saving = setTimeout(() => {
    const small = Uint8Array.from(new Uint8Array(Int16Array.from(song.source, (v) => Math.max(-1, Math.min(1, v)) * 32767).buffer));
    let text = '';
    for (const b of small) text += String.fromCharCode(b);
    try {
      localStorage.setItem('dsynth', JSON.stringify({ ...song, source: btoa(text),
        patches: song.patches.map((p) => p && [...p]), parts: song.parts.map((p) => [...p].join('')) }));
    } catch { /* storage is full or turned off */ }
  }, 400);
}
function restore() {
  try {
    const old = JSON.parse(localStorage.getItem('dsynth'));
    if (!old?.source || old.parts.length !== 4 || !MOODS[old.mood]) return false;
    const raw = Uint8Array.from(atob(old.source), (c) => c.charCodeAt(0));
    Object.assign(song, old, {
      source: Float32Array.from(new Int16Array(raw.buffer), (v) => v / 32767),
      patches: old.patches.map((p) => p && Uint8Array.from(p)),
      parts: old.parts.map((p) => Uint8Array.from(p)),
    });
    return true;
  } catch { return false; }
}

/* ---------- Instruments ---------- */
let waiting = false;                       // the status line says the bass and melody are on their way
const drums = [], notes = new Map(), growers = [];

const instrumentOf = (row) => (row < 4 ? row : row < 9 ? BASS : MELODY);
function noteOf(row) {
  const scale = MOODS[song.mood], up = row < 9 ? row - 4 : row - 9;
  return (row < 9 ? 36 : 60) + scale[up % 5] + 12 * Math.floor(up / 5);
}

function toBuffer(sound) {
  const buffer = new AudioBuffer({ length: Math.max(1, sound.length), sampleRate: SR });
  buffer.copyToChannel(sound, 0);
  return buffer;
}
function level(sound, gain) {
  const fade = Math.min(sound.length, SR * 0.05);
  return sound.map((v, i) => v * gain * Math.min(1, (sound.length - i) / fade));
}
const loudest = (sound) => sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

// The sound for a grid row, or null while its instrument is still being made
function soundOf(row) {
  const inst = instrumentOf(row);
  if (inst < BASS) return drums[inst];
  const patch = song.patches[inst - BASS];
  if (!patch) return null;
  if (!notes.has(row)) {
    const hold = 0.5, length = 0.9;
    const home = loudest(render(patch, { note: inst === BASS ? 36 : 60, hold, length }));
    notes.set(row, toBuffer(level(render(patch, { note: noteOf(row), hold, length }), 0.9 / Math.max(home, 0.001))));
  }
  return notes.get(row);
}

function makeDrumAgain(i) {
  drums[i] = toBuffer(makeDrum(song.source, i, song.seeds[i]));
  drawWave(cards[i].canvas, drums[i].getChannelData(0));
}

// Breeds the bass or melody in the background
function grow(inst) {
  const i = inst - BASS, card = cards[inst];
  growers[i]?.terminate();
  song.patches[i] = null;
  for (const row of [...notes.keys()]) if (instrumentOf(row) === inst) notes.delete(row);
  const worker = growers[i] = new Worker(new URL('grow.js', import.meta.url), { type: 'module' });
  const finish = (text) => { worker.terminate(); growers[i] = null; card.note.textContent = text; };
  card.note.textContent = '0%';
  card.pad.disabled = card.save.disabled = true;
  worker.onmessage = ({ data }) => {
    if (!data.patch) { card.note.textContent = Math.round(data.done * 100) + '%'; return; }
    song.patches[i] = data.patch;
    finish(String(inst + 1));
    showNote(inst);
    if (!growers.some(Boolean) && waiting) { waiting = false; say('sound-status', 'All six instruments are ready.'); }
    save();
  };
  worker.onerror = () => { finish('Failed'); say('sound-status', `The ${NAMES[inst].toLowerCase()} couldn't be made. Press New version to try again.`, true); };
  worker.postMessage({ sound: song.source, note: inst === BASS ? 36 : 60, seconds: GROW_SECONDS });
}
function showNote(inst) {
  const card = cards[inst];
  card.pad.disabled = card.save.disabled = false;
  drawWave(card.canvas, soundOf(inst === BASS ? 4 : 9).getChannelData(0));
}

function buildKit(fresh) {
  notes.clear();
  drawWave($('source-pic'), song.source);
  for (let i = 0; i < 4; i++) makeDrumAgain(i);
  for (const inst of [BASS, MELODY]) if (fresh || !song.patches[inst - BASS]) grow(inst); else showNote(inst);
}

function newVersion(inst) {
  if (inst >= BASS) grow(inst);
  else {
    song.seeds[inst] = 1 + Math.floor(Math.random() * 1e9);
    makeDrumAgain(inst);
    tap(inst);
  }
  save();
}

/* ---------- Pictures ---------- */
function drawWave(canvas, sound) {
  const w = canvas.width = canvas.clientWidth * devicePixelRatio, h = canvas.height = canvas.clientHeight * devicePixelRatio;
  const c = canvas.getContext('2d'), bar = 3 * devicePixelRatio, count = Math.floor(w / bar), peak = loudest(sound) || 1;
  c.fillStyle = '#f03228';
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * sound.length / count), to = Math.max(from + 1, Math.floor((i + 1) * sound.length / count));
    const tall = Math.max(devicePixelRatio, loudest(sound.subarray(from, to)) / peak * h * 0.94);
    c.fillRect(i * bar, (h - tall) / 2, bar * 0.66, tall);
  }
}

/* ---------- Playing ---------- */
let speaker, mixer;
function mixerFor(context) {               // keeps the song from distorting when everything hits at once
  const out = context.createDynamicsCompressor();
  out.connect(context.destination);
  return out;
}
function wake() {
  if (!speaker) { speaker = new AudioContext({ latencyHint: 'interactive' }); mixer = mixerFor(speaker); }
  speaker.resume();
}
function fire(context, out, buffer, volume, when) {
  const source = context.createBufferSource(), gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = volume;
  source.connect(gain).connect(out);
  source.start(when);
}
function hear(row) {
  const buffer = soundOf(row);
  if (!buffer) return;
  wake();
  fire(speaker, mixer, buffer, song.volumes[instrumentOf(row)], 0);
}
function tap(inst) {
  hear(inst < BASS ? inst : inst === BASS ? 4 : 9);
  const { pad } = cards[inst];
  pad.classList.add('hit');
  setTimeout(() => pad.classList.remove('hit'), 140);
}

const stepSeconds = () => 60 / song.tempo / 4;
const isEmpty = (part) => !song.parts[part].includes(1);
// The parts to play, in order
function order() {
  if ($('loop').value === 'part') return [song.part];
  const used = [0, 1, 2, 3].filter((p) => !isEmpty(p));
  return used.length ? used.flatMap((p) => Array(song.repeat).fill(p)) : [song.part];
}
function fireStep(context, out, part, step, when) {
  for (let row = 0; row < ROWS; row++) {
    const buffer = song.parts[part][row * STEPS + step] && soundOf(row);
    if (buffer) fire(context, out, buffer, song.volumes[instrumentOf(row)], when);
  }
}

// Steps are lined up slightly ahead of time, so the beat stays steady when the page is busy
let timer = null, next, bar, step, shown = [];
function schedule() {
  if (next < speaker.currentTime) next = speaker.currentTime + 0.02;   // the tab was asleep
  while (next < speaker.currentTime + 0.15) {
    const list = order(), part = list[bar % list.length];
    fireStep(speaker, mixer, part, step, next);
    shown.push({ part, step, when: next });
    next += stepSeconds();
    if (++step === STEPS) { step = 0; bar++; }
  }
}
function start() {
  wake();
  bar = step = 0;
  shown = [];
  next = speaker.currentTime + 0.06;
  timer = setInterval(schedule, 30);
  schedule();
  $('play').textContent = 'Stop';
  if (order().every(isEmpty)) say('song-status', 'This part is empty. Tap some squares, or press "Write a part for me".');
  requestAnimationFrame(follow);
}
function stop() {
  clearInterval(timer);
  timer = null;
  $('play').textContent = 'Play';
  mark(null);
}
function follow() {
  if (!timer) return;
  let now = null;
  while (shown.length && shown[0].when <= speaker.currentTime) now = shown.shift();
  if (now) mark(now);
  requestAnimationFrame(follow);
}
function mark(now) {
  for (const c of document.querySelectorAll('.cell.now')) c.classList.remove('now');
  [...$('parts').children].forEach((b, i) => b.classList.toggle('live', now?.part === i));
  if (now?.part === song.part) for (let row = 0; row < ROWS; row++) cells[row * STEPS + now.step].classList.add('now');
}

/* ---------- Saving sounds ---------- */
function download(sound, name) {
  const peak = loudest(sound) || 1, view = new DataView(new ArrayBuffer(44 + sound.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + sound.length * 2, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SR, true); view.setUint32(28, SR * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, sound.length * 2, true);
  sound.forEach((v, i) => view.setInt16(44 + i * 2, v / peak * 31000, true));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
  link.download = `dsynth-${name.toLowerCase().replace(/ /g, '-')}.wav`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
async function saveSong() {
  const list = order();
  if (list.every(isEmpty)) return say('song-status', 'There is nothing to save yet. Tap some squares first.', true);
  const each = stepSeconds(), context = new OfflineAudioContext(1, Math.ceil((list.length * STEPS * each + 1) * SR), SR), out = mixerFor(context);
  list.forEach((part, b) => { for (let s = 0; s < STEPS; s++) fireStep(context, out, part, s, (b * STEPS + s) * each); });
  download((await context.startRendering()).getChannelData(0), 'song');
  say('song-status', 'Saved as a WAV file. Any music software can open it.');
}

/* ---------- Choosing a sound ---------- */
function useMoment() {
  const from = hits[place] ?? 0, cut = trim(full.slice(from, from + LONGEST * SR), LONGEST);
  if (cut.length < SR * 0.03) throw new Error('That was too quiet or too short. Try again, closer to the microphone.');
  song.source = cut;
  song.seeds = [0, 0, 0, 0];
  buildKit(true);
  $('another').hidden = hits.length < 2;
  say('sound-status', hits.length > 1 ? `Using moment ${place + 1} of ${hits.length} from your recording. Your bass and melody will be ready in a few seconds.`
    : 'Your drums are ready. Your bass and melody will be ready in a few seconds.');
  waiting = true;
  save();
}
function useSound(sound, name) {
  const old = { full, hits, place };
  full = sound;
  hits = findHits(sound);
  place = 0;
  try { useMoment(); } catch (e) { ({ full, hits, place } = old); throw e; }
  song.name = name;
  nameSound(name);
}
function nameSound(name) {
  $('example').querySelector('[value=own]')?.remove();
  const known = EVERYDAY.findIndex((e) => e.label === name);
  if (known >= 0) $('example').value = known;
  else $('example').add(new Option(name.length > 24 ? name.slice(0, 23) + '…' : name, 'own', true, true));
}
function attempt(work) {
  return Promise.resolve().then(work).catch((e) => {
    if (e.name === 'NotFoundError' && /port/i.test(e.message)) return;   // closed the board list without choosing
    const blocked = e.name === 'NotAllowedError' || e.name === 'SecurityError';
    const none = e.name === 'NotFoundError' || e.name === 'OverconstrainedError';
    say('sound-status', blocked ? 'The browser blocked the microphone. Allow it for this page, then try again.'
      : none ? 'No microphone was found.' : e.name === 'NetworkError' || e.name === 'InvalidStateError'
        ? 'The board is busy. Close the Arduino IDE or any other Dsynth tab, then try again.' : e.message, true);
  });
}

const mic = new Microphone();
let recording = null;
async function toggleRecording() {
  const button = $('record');
  if (recording) {
    clearTimeout(recording);
    recording = null;
    button.textContent = 'Record';
    const sound = await mic.stop();
    mic.close();
    return useSound(sound, 'Your recording');
  }
  if (timer) stop();
  button.disabled = true;
  try {
    await mic.open();
    mic.start();
    recording = setTimeout(() => attempt(toggleRecording), 5000);
    button.textContent = 'Stop';
    say('sound-status', 'Listening. Make a noise, then press Stop.');
  } catch (e) { mic.close(); throw e; } finally { button.disabled = false; }
}

const board = new Board({
  onRecord: () => { if (timer) stop(); say('sound-status', 'The board is listening. Let go when you\'re done.'); },
  onSound: (sound) => attempt(() => useSound(sound, 'Board recording')),
  onPad: (i) => { if (i < 4) tap(i); },
  onLost: () => { $('board').disabled = false; $('board').textContent = 'Connect Dsynth board'; say('sound-status', 'The board was disconnected.', true); },
});

/* ---------- Building the page ---------- */
const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
};

const cards = NAMES.map((name, i) => {
  const card = make('div', 'inst'), pad = make('button', 'pad', name), note = make('small', '', i + 1), canvas = make('canvas');
  const two = make('div', 'two'), again = make('button', 'pill', 'New version'), keep = make('button', 'pill', 'Save');
  const label = make('label', '', 'Volume'), volume = make('input');
  pad.append(note, canvas);
  pad.addEventListener('pointerdown', () => tap(i));
  pad.addEventListener('click', (e) => { if (e.detail === 0) tap(i); });   // Enter or Space
  again.setAttribute('aria-label', `Make a new ${name.toLowerCase()}`);
  again.onclick = () => newVersion(i);
  keep.setAttribute('aria-label', `Save the ${name.toLowerCase()} as a WAV file`);
  keep.onclick = () => download(soundOf(i < BASS ? i : i === BASS ? 4 : 9).getChannelData(0), name);
  Object.assign(volume, { type: 'range', min: 0, max: 1, step: 0.05 });
  volume.oninput = () => { song.volumes[i] = +volume.value; save(); };
  label.append(volume);
  two.append(again, keep);
  card.append(pad, two, label);
  $('kit').append(card);
  return { pad, note, canvas, volume, save: keep };
});

const cells = [], labels = [];
for (const [title, from, to] of [['Beat', 0, 4], ['Bass', 4, 9], ['Melody', 9, 16]]) {
  $('grid').append(make('h3', '', title));
  const rows = Array.from({ length: to - from }, (_, i) => from + i);
  if (from) rows.reverse();                // high notes at the top
  for (const row of rows) {
    const line = make('div', 'line');
    line.append(labels[row] = make('span', '', row < 4 ? NAMES[row] : ''));
    for (let s = 0; s < STEPS; s++) {
      const cell = cells[row * STEPS + s] = make('button', s % 8 < 4 ? 'cell beat' : 'cell');
      cell.onclick = () => {
        const part = song.parts[song.part], at = row * STEPS + s;
        part[at] ^= 1;
        showPart();
        if (part[at] && !timer) hear(row);
        save();
      };
      line.append(cell);
    }
    $('grid').append(line);
  }
}
const LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function showPart() {
  for (let row = 4; row < ROWS; row++) labels[row].textContent = LETTERS[noteOf(row) % 12] + (Math.floor(noteOf(row) / 12) - 1);
  cells.forEach((cell, i) => {
    const row = Math.floor(i / STEPS);
    cell.setAttribute('aria-pressed', !!song.parts[song.part][i]);
    cell.setAttribute('aria-label', `${row < 4 ? NAMES[row] : `${row < 9 ? 'Bass' : 'Melody'} ${labels[row].textContent}`}, step ${i % STEPS + 1}`);
  });
  [...$('parts').children].forEach((b, i) => b.setAttribute('aria-pressed', i === song.part));
}
['A', 'B', 'C', 'D'].forEach((name, i) => {
  const button = make('button', 'pill', name);
  button.onclick = () => { song.part = i; showPart(); save(); };
  $('parts').append(button);
});

const undo = [];
function changePart(pattern) {
  undo.push({ part: song.part, pattern: song.parts[song.part] });
  song.parts[song.part] = pattern;
  $('undo').disabled = false;
  showPart();
  save();
}
$('compose').onclick = () => { changePart(compose()); if (!timer) start(); };
$('clear').onclick = () => changePart(new Uint8Array(ROWS * STEPS));
$('undo').onclick = () => {
  const { part, pattern } = undo.pop();
  song.part = part;
  song.parts[part] = pattern;
  $('undo').disabled = !undo.length;
  showPart();
  save();
};

$('play').onclick = () => (timer ? stop() : start());
$('save').onclick = saveSong;
$('mood').append(...Object.keys(MOODS).map((m) => new Option(m)));
$('mood').onchange = () => { song.mood = $('mood').value; notes.clear(); showPart(); save(); };
const showTempo = () => { $('tempo-out').textContent = song.tempo + ' BPM'; };
$('tempo').oninput = () => { song.tempo = +$('tempo').value; showTempo(); save(); };
$('repeat').onchange = () => { song.repeat = +$('repeat').value; save(); };

$('example').append(...EVERYDAY.map((e, i) => new Option(e.label, i)));
$('example').onchange = () => { const e = EVERYDAY[$('example').value]; if (e) attempt(() => useSound(e.make(), e.label)); };
$('play-source').onclick = () => { wake(); fire(speaker, mixer, toBuffer(level(song.source, 0.8 / (loudest(song.source) || 1))), 1, 0); };
$('another').onclick = () => attempt(() => { place = (place + 1) % hits.length; useMoment(); });
$('record').onclick = () => attempt(toggleRecording);
$('open').onclick = () => $('file').click();
const openFile = (file) => file && !recording && attempt(async () => useSound(await readFile(file), file.name));
$('file').onchange = () => { openFile($('file').files[0]); $('file').value = ''; };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); openFile(e.dataTransfer.files[0]); });
$('board').onclick = () => attempt(async () => {
  await board.connect();
  $('board').disabled = true;
  $('board').textContent = 'Board connected';
  say('sound-status', 'Connected. Hold the record button on the board and make a noise.');
});
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('select, input')) return;
  if (e.key >= '1' && e.key <= '6') tap(e.key - 1);
});
addEventListener('resize', () => {
  drawWave($('source-pic'), song.source);
  cards.forEach((c, i) => { const b = soundOf(i < BASS ? i : i === BASS ? 4 : 9); if (b) drawWave(c.canvas, b.getChannelData(0)); });
});

const returning = restore();
$('mood').value = song.mood;
$('tempo').value = song.tempo;
$('repeat').value = song.repeat;
showTempo();
cards.forEach((c, i) => { c.volume.value = song.volumes[i]; });
if (returning) {
  full = song.source;
  nameSound(song.name);
  buildKit(false);
  say('sound-status', 'Your last song is back.');
} else {
  song.parts[0] = compose();
  useSound(EVERYDAY[0].make(), EVERYDAY[0].label);
  say('sound-status', 'This is an example. Record or upload your own to replace it.');
}
showPart();
