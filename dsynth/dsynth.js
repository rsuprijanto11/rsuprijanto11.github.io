// The page: choosing a sound, playing the instruments made from it, and saving everything
import { SR, EXAMPLES, trim, findHits } from './engine.js';
import { kit, NAMES, BASS, MELODY, soundOf, remakeDrum, grow, stillGrowing, loudest } from './instruments.js';
import { Microphone, readFile, withoutClick } from './players.js';
import { Board } from './board.js';
import { keep, recall, saveWav } from './files.js';
import { song, sounds, openSong, fromParts, soundsInUse, playRow, playSound, hush } from './studio.js';
import { did, openGuide } from './guide.js';

const $ = (id) => document.getElementById(id);
const LONGEST = 1.5;                       // seconds of sound the instruments are made from
const EVERYDAY = EXAMPLES.slice(3);

let full = null, hits = [], place = 0;     // the whole recording, and where its best moments are
let waiting = false;                       // the status line says the bass and melody are on their way

function say(text, bad = false) {
  waiting = false;
  $('sound-status').textContent = text;
  $('sound-status').classList.toggle('bad', bad);
}

let saving;
function save() {
  clearTimeout(saving);
  saving = setTimeout(() => keep({ kit, song, sounds: soundsInUse() }).catch(() => {}), 400);   // storage can be full or turned off
}

/* ---------- Instruments ---------- */
const kindOf = (i) => (i < BASS ? 'drums' : i === BASS ? 'bass' : 'melody');
const homeRow = (i) => (i < BASS ? i : i === BASS ? 0 : 5);
const cardSound = (i) => soundOf(i, i < BASS ? null : i === BASS ? 36 : 60);

function tap(i) {
  playRow(kindOf(i), homeRow(i));
  const { pad } = cards[i];
  pad.classList.add('hit');
  setTimeout(() => pad.classList.remove('hit'), 140);
  did('tap');
}
function showCard(i) {
  const { pad, save, canvas } = cards[i], buffer = cardSound(i);
  pad.disabled = save.disabled = !buffer;
  if (buffer) drawWave(canvas, buffer.getChannelData(0));
}
function growCard(i) {
  const { note } = cards[i];
  grow(i, (done) => { note.textContent = Math.round(done * 100) + '%'; }, (failed) => {
    note.textContent = failed ? 'Failed' : i + 1;
    if (failed) return say(`The ${NAMES[i].toLowerCase()} couldn't be made. Press New version to try again.`, true);
    showCard(i);
    if (waiting && !stillGrowing()) say('All six instruments are ready.');
    save();
  });
  showCard(i);
}
function buildKit() {
  drawWave($('source-pic'), kit.source);
  for (let i = 0; i < BASS; i++) { remakeDrum(i); showCard(i); }
  for (const i of [BASS, MELODY]) if (kit.patches[i - BASS]) showCard(i); else growCard(i);
}
function newVersion(i) {
  if (i >= BASS) growCard(i);
  else {
    kit.seeds[i] = 1 + Math.floor(Math.random() * 1e9);
    remakeDrum(i);
    showCard(i);
    playRow(kindOf(i), homeRow(i));
  }
  did('version');
  save();
}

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

const cards = NAMES.map((name, i) => {
  const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text });
  const card = make('div', 'inst', ''), pad = make('button', 'pad', name), note = make('small', '', i + 1), canvas = make('canvas', '', '');
  const two = make('div', 'two', ''), again = make('button', 'pill', 'New version'), saveButton = make('button', 'pill', 'Save');
  const label = make('label', '', 'Volume'), volume = make('input', '', '');
  pad.disabled = saveButton.disabled = true;   // until there's a sound to play
  pad.append(note, canvas);
  pad.addEventListener('pointerdown', () => tap(i));
  pad.addEventListener('click', (e) => { if (e.detail === 0) tap(i); });   // Enter or Space
  again.setAttribute('aria-label', `Make a new ${name.toLowerCase()}`);
  again.onclick = () => newVersion(i);
  saveButton.setAttribute('aria-label', `Save the ${name.toLowerCase()} as a WAV file`);
  saveButton.onclick = () => saveWav([cardSound(i).getChannelData(0)], name);
  Object.assign(volume, { type: 'range', min: 0, max: 1, step: 0.05 });
  volume.oninput = () => { kit.volumes[i] = +volume.value; save(); };
  label.append(volume);
  two.append(again, saveButton);
  card.append(pad, two, label);
  $('kit').append(card);
  return { pad, note, canvas, volume, save: saveButton };
});

/* ---------- Choosing a sound ---------- */
function useMoment() {
  const from = hits[place] ?? 0, cut = trim(full.slice(from, from + LONGEST * SR), LONGEST);
  if (cut.length < SR * 0.03) throw new Error('That was too quiet or too short. Try again, closer to the microphone.');
  Object.assign(kit, { source: cut, seeds: [0, 0, 0, 0], patches: [null, null] });
  buildKit();
  $('another').hidden = hits.length < 2;
  say(hits.length > 1 ? `Using moment ${place + 1} of ${hits.length} from your recording. Your bass and melody will be ready in a few seconds.`
    : 'Your drums are ready. Your bass and melody will be ready in a few seconds.');
  waiting = true;
  did('sound');
  save();
}
function useSound(sound, name) {
  const old = { full, hits, place };
  full = sound;
  // A sound right at the end may be cut off, so only moments with enough after them count
  hits = findHits(sound).filter((at) => trim(sound.slice(at, at + LONGEST * SR), LONGEST).length >= SR * 0.06);
  place = 0;
  try { useMoment(); } catch (e) { ({ full, hits, place } = old); did('no sound'); throw e; }
  nameSound(name);
}
function nameSound(name) {
  kit.name = name;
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
    say(blocked ? 'The browser blocked the microphone. Allow it for this page, then try again.'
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
    button.textContent = 'Record a sound';
    const sound = await mic.stop();
    mic.close();
    return useSound(withoutClick(sound), 'Your recording');
  }
  await hush();
  button.disabled = true;
  try {
    await mic.open();
    mic.start();
    recording = setTimeout(() => attempt(toggleRecording), 5000);
    button.textContent = 'Stop';
    say('Listening. Make a noise, then press Stop.');
  } catch (e) { mic.close(); throw e; } finally { button.disabled = false; }
}

const board = new Board({
  onRecord: () => { hush(); say('The board is listening. Let go when you\'re done.'); },
  onSound: (sound) => attempt(() => useSound(sound, 'Board recording')),
  onPad: (i) => { if (i < 4) tap(i); },
  onLost: () => { $('board').disabled = false; $('board').textContent = 'Connect Dsynth board'; say('The board was disconnected.', true); },
});

$('example').append(...EVERYDAY.map((e, i) => new Option(e.label, i)));
$('example').onchange = () => { const e = EVERYDAY[$('example').value]; if (e) attempt(() => useSound(e.make(), e.label)); };
$('play-source').onclick = () => playSound(kit.source);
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
  say('Connected. Hold the record button on the board and make a noise.');
});
addEventListener('keydown', (e) => {
  if ($('welcome').open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('select, input:not([type=range], [type=checkbox])')) return;
  if (e.key >= '1' && e.key <= '6') tap(e.key - 1);
});
addEventListener('resize', () => { drawWave($('source-pic'), kit.source); cards.forEach((_, i) => showCard(i)); });

/* ---------- Opening the page ---------- */
// Your last song, or null. Older versions kept it in localStorage.
async function lastWork() {
  try {
    const work = await recall();
    if (work?.kit?.source) return work;
    const old = JSON.parse(localStorage.getItem('dsynth'));
    if (!old?.source) return null;
    const raw = Uint8Array.from(atob(old.source), (c) => c.charCodeAt(0));
    return { song: fromParts(old), sounds: new Map(), kit: { name: old.name, seeds: old.seeds, volumes: old.volumes,
      source: Float32Array.from(new Int16Array(raw.buffer), (v) => v / 32767), patches: [0, 1].map((i) => old.patches[i] && Uint8Array.from(old.patches[i])) } };
  } catch { return null; }
}

const work = await lastWork();
if (work) {
  Object.assign(kit, work.kit);
  for (const [id, sound] of work.sounds) sounds.set(id, sound);
  full = kit.source;
  nameSound(kit.name);
  buildKit();
  say('Your last song is back.');
} else {
  useSound(EVERYDAY[0].make(), EVERYDAY[0].label);
  say('This is an example. Record or upload your own to replace it.');
}
cards.forEach((c, i) => { c.volume.value = kit.volumes[i]; });
openSong(work?.song, save);
openGuide(!!work);
