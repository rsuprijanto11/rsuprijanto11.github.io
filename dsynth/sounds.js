// The Sounds page: adding your own sounds, and choosing what each instrument in the band plays
import { SR, EXAMPLES, PRESETS } from './engine.js';
import { kit, SLOTS, EXTRA, BASS, MELODY, MOST_SOUNDS, ownSound, isOff, nameOf, prepare, reroll, forgetOwn, stillGrowing, soundOf, loudest } from './instruments.js';
import { Microphone, readFile, withoutClick } from './players.js';
import { Board } from './board.js';
import { saveWav } from './files.js';
import { playRow, playSound, hush, dropSound, turnKnob } from './studio.js';
import { editSound, MOST_KEPT } from './sampler.js';
import { did } from './guide.js';

const $ = (id) => document.getElementById(id);
const EVERYDAY = EXAMPLES.slice(3);
let changed = () => {}, showPage = () => {}, waiting = false;

export function say(text, bad = false) {
  waiting = false;
  $('sound-status').textContent = text;
  $('sound-status').classList.toggle('bad', bad);
}
const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
};
function button(text, label, work, className = 'pill') {
  const el = make('button', className, text);
  el.setAttribute('aria-label', label);
  el.onclick = work;
  return el;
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

/* ---------- The band ---------- */
const kindOf = (slot) => (slot < BASS ? 'drums' : slot === BASS ? 'bass' : 'melody');
const homeRow = (slot) => (slot < BASS ? slot : slot === BASS ? 0 : 5);
const cardSound = (slot) => soundOf(slot, slot < BASS ? null : slot === BASS ? 36 : 60);

export function tap(slot) {
  playRow(kindOf(slot), homeRow(slot));
  const { pad } = cards[slot];
  pad.classList.add('hit');
  setTimeout(() => pad.classList.remove('hit'), 140);
  did('tap');
}

const cards = SLOTS.map((name, i) => {
  const card = make('div', 'inst'), pad = make('button', 'pad'), title = make('span'), number = make('small', '', i + 1), canvas = make('canvas');
  const choice = make('select'), two = make('div', 'two'), label = make('label', '', 'Volume'), volume = make('input');
  const again = button('New version', `Make a new ${name.toLowerCase()}`, () => {
    reroll(i);
    ready(i, i < BASS);
    did('version');
    changed();
  });
  const keep = button('Save', `Save the ${name.toLowerCase()} as a WAV file`, () => saveWav([cardSound(i).getChannelData(0)], nameOf(i)));
  pad.append(title, number, canvas);
  pad.addEventListener('pointerdown', () => tap(i));
  pad.addEventListener('click', (e) => { if (e.detail === 0) tap(i); });   // Enter or Space
  choice.setAttribute('aria-label', `What plays the ${name.toLowerCase()}`);
  choice.onchange = () => {
    const [from, which] = choice.value.split(':');
    kit.slots[i] = from === 'own' ? { own: which } : from === 'exact' || from === 'growl' ? { own: which, as: from } : from === 'preset' ? { preset: +which } : { off: true };
    ready(i, true);
    did('choose');
    changed();
  };
  Object.assign(volume, { type: 'range', min: 0, max: 1, step: 0.05 });
  volume.oninput = () => { kit.volumes[i] = +volume.value; changed(); };
  label.append(volume);
  two.append(again, keep);
  card.append(pad, choice, two, label);
  $('kit').append(card);
  return { card, pad, title, number, canvas, choice, again, keep, volume };
});

// Makes one instrument, and plays it once it's done if `aloud`
function ready(slot, aloud = false) {
  const { number } = cards[slot];
  let bred = false;
  prepare(slot, (done) => { bred = true; number.textContent = Math.round(done * 100) + '%'; }, (failed) => {
    number.textContent = failed ? 'Failed' : slot + 1;
    if (failed) return say(`The ${SLOTS[slot].toLowerCase()} couldn't be made. Press New version to try again.`, true);
    showCard(slot);
    if (waiting && !stillGrowing()) say('All six instruments are ready. Tap them to hear them.');
    if (aloud && !$('page-sounds').hidden) playRow(kindOf(slot), homeRow(slot));
    if (bred) changed();                   // a new bass or melody is worth saving, but reopening one isn't
  });
  showCard(slot);
}
function showCard(slot) {
  const { card, pad, title, canvas, choice, again, keep, volume } = cards[slot], { own, as, preset, off } = kit.slots[slot], buffer = cardSound(slot);
  title.textContent = nameOf(slot);
  card.classList.toggle('off', isOff(slot));
  pad.disabled = keep.disabled = !buffer;
  again.hidden = !own || !!as;
  volume.value = kit.volumes[slot];
  const mine = make('optgroup'), made = make('optgroup');
  mine.label = 'Your sounds';
  made.label = 'Ready-made';
  const what = SLOTS[slot].toLowerCase();
  mine.append(...kit.sounds.flatMap((s) => (slot === EXTRA ? [new Option(s.name, 'own:' + s.id)] : [
    new Option(`${s.name}, made into a ${what}`, 'own:' + s.id),
    new Option(`${s.name}, just as it is`, 'exact:' + s.id),
    ...(slot === BASS ? [new Option(`${s.name}, as a growl`, 'growl:' + s.id)] : []),
  ])));
  made.append(...PRESETS[slot].map((n, i) => new Option(n, 'preset:' + i)));
  choice.replaceChildren(...(kit.sounds.length ? [mine] : []), made, new Option('Don\'t use this one', 'off'));
  choice.value = off ? 'off' : own ? `${as ?? 'own'}:${own}` : 'preset:' + preset;
  if (!canvas.clientWidth) return;         // the page isn't showing yet
  if (buffer) drawWave(canvas, buffer.getChannelData(0));
  else canvas.width = canvas.width;        // clears it
}
const showBand = () => cards.forEach((_, i) => showCard(i));

/* ---------- Your sounds ---------- */
// Gives a sound to some of the instruments. Any it used to play and doesn't now go back to a ready-made one.
function useFor(sound, uses, exact) {
  SLOTS.forEach((_, i) => {
    const before = kit.slots[i], mine = before.own === sound.id;
    if (uses.includes(i)) kit.slots[i] = { own: sound.id, ...(mine && before.as === 'growl' ? { as: 'growl' } : exact && i !== EXTRA ? { as: 'exact' } : {}) };
    else if (mine) kit.slots[i] = { preset: 0 };
    else return;
    ready(i);
  });
  waiting = stillGrowing();
}
const usesOf = (sound) => SLOTS.map((_, i) => i).filter((i) => kit.slots[i].own === sound.id);
const inWords = (slots) => slots.map((i) => (i === EXTRA ? '"your sound" pad' : SLOTS[i].toLowerCase())).join(', ').replace(/, ([^,]*)$/, ' and $1');
function showSounds() {
  $('my-sounds').replaceChildren(...kit.sounds.map((sound) => {
    const card = make('div', 'mine'), name = make('input', 'name'), canvas = make('canvas'), row = make('div', 'two');
    Object.assign(name, { value: sound.name, maxLength: 24, spellcheck: false });
    name.setAttribute('aria-label', 'Name of this sound');
    name.onchange = () => { sound.name = name.value.trim() || 'My sound'; name.value = sound.name; showBand(); changed(); };
    row.append(button('Edit', `Edit ${sound.name}`, () => attempt(() => edit(sound)), 'pill go'), button('Play', `Play ${sound.name}`, () => playSound(sound.source)),
      button('Use for everything', `Make the whole band from ${sound.name}`, () => { useFor(sound, SLOTS.map((_, i) => i), false); showBand(); say(`The whole band is made from ${sound.name}.`); waiting = stillGrowing(); changed(); }));
    row.append(button('Remove', `Remove ${sound.name}`, () => removeSound(sound)));
    card.append(name, canvas, row);
    requestAnimationFrame(() => { if (canvas.clientWidth) drawWave(canvas, sound.source); });
    return card;
  }));
  $('no-sounds').hidden = !!kit.sounds.length;
}
function removeSound(sound) {
  kit.sounds.splice(kit.sounds.indexOf(sound), 1);
  forgetOwn(sound.id);
  dropSound(sound.id);
  kit.slots.forEach((slot, i) => { if (slot.own === sound.id) { kit.slots[i] = { preset: 0 }; ready(i); } });
  showSounds();
  showBand();
  say(`Removed ${sound.name}. Anything it played now uses a ready-made sound.`);
  changed();
}
// Opens the editor again, starting from the last changes. Older projects only kept the part they used.
async function edit(sound) {
  await hush();
  const uses = usesOf(sound), result = await editSound({ name: sound.name, full: sound.full ?? sound.source, edit: sound.edit, uses, exact: uses.some((i) => kit.slots[i].as === 'exact') });
  if (!result || !kit.sounds.includes(sound)) return;
  Object.assign(sound, { full: sound.full ?? sound.source, edit: result.edit, source: result.source, seeds: [0, 0, 0, 0], patches: [null, null] });
  forgetOwn(sound.id);
  useFor(sound, result.uses, result.exact);
  showSounds();
  showBand();
  say(`Changed ${sound.name}.${result.uses.length ? ` It plays the ${inWords(result.uses)}.` : ''}`);
  waiting = stillGrowing();
  changed();
}
// Every new sound goes through the editor first, so nothing is decided for you
export async function addSound(recorded, name) {
  const full = recorded.slice(0, MOST_KEPT);
  if (loudest(full) < 0.004 || full.length < SR * 0.04) {
    did('no sound');
    throw new Error('That was too quiet or too short. Try again, closer to the microphone.');
  }
  if (kit.sounds.length >= MOST_SOUNDS) throw new Error(`A project can have ${MOST_SOUNDS} sounds. Remove one first.`);
  const { sounds } = kit, result = await editSound({ name, full, uses: sounds.length ? [] : [EXTRA], isNew: true });
  if (kit.sounds !== sounds) return;       // another project was opened
  if (!result) return say('That sound wasn\'t added.');
  const same = kit.sounds.filter((s) => s.name.replace(/ \d+$/, '') === name).length;
  const sound = { id: Math.random().toString(36).slice(2, 10), name: same ? `${name} ${same + 1}` : name, full, edit: result.edit, source: result.source, seeds: [0, 0, 0, 0], patches: [null, null] };
  kit.sounds.push(sound);
  useFor(sound, result.uses, result.exact);
  showSounds();
  showBand();
  say(result.uses.length ? `Added ${sound.name}. It plays the ${inWords(result.uses)}. You can change any of them below.` : `Added ${sound.name}. Choose it under any instrument below, or press Edit.`);
  waiting = stillGrowing();
  did('sound');
  changed();
}

export function attempt(work) {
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
  const record = $('record');
  if (recording) {
    clearTimeout(recording);
    recording = null;
    record.textContent = 'Record a sound';
    const sound = await mic.stop();
    mic.close();
    return addSound(withoutClick(sound), 'My recording');
  }
  await hush();
  record.disabled = true;
  try {
    await mic.open();
    mic.start();
    recording = setTimeout(() => attempt(toggleRecording), 5000);
    record.textContent = 'Stop';
    say('Listening. Make a noise, then press Stop.');
  } catch (e) { mic.close(); throw e; } finally { record.disabled = false; }
}
// Throws away a recording that's still going, for when you leave the page
export function stopListening() {
  if (!recording) return;
  clearTimeout(recording);
  recording = null;
  mic.close();
  $('record').textContent = 'Record a sound';
  say('');
}

const board = new Board({
  onRecord: () => { hush(); showPage('sounds'); say('The board is listening. Let go when you\'re done.'); },
  onSound: (sound) => attempt(() => addSound(sound, 'Board recording')),
  onPad: (i) => { if (i < 4) tap(i); },
  onKnob: turnKnob,
  onLost: () => { $('board').disabled = false; $('board').textContent = 'Connect Dsynth board'; say('The board was disconnected.', true); },
});

$('board').hidden = !navigator.serial;     // phones can't talk to the board
$('record').onclick = () => attempt(toggleRecording);
$('open').onclick = () => $('file').click();
const openFile = (file) => file && !recording && attempt(async () => addSound(await readFile(file), file.name.replace(/\.[^.]*$/, '').slice(0, 24) || 'My file'));
$('file').onchange = () => { openFile($('file').files[0]); $('file').value = ''; };
$('everyday').append(...EVERYDAY.map((e, i) => new Option(e.label, i)));
$('everyday').onchange = () => {
  const e = EVERYDAY[$('everyday').value];
  $('everyday').value = '';
  if (e) attempt(() => addSound(e.make(), e.label));
};
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); if (!$('page-sounds').hidden) openFile(e.dataTransfer.files[0]); });
const joined = () => { $('board').disabled = true; $('board').textContent = 'Board connected'; };
board.rejoin().then((yes) => { if (yes) joined(); });
$('board').onclick = () => attempt(async () => {
  await board.connect();
  joined();
  say('Connected. Hold the record button on the board and make a noise.');
});
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('select, input:not([type=range], [type=checkbox])')) return;
  if (e.key >= '1' && e.key <= '6' && !($('page-sounds').hidden && $('page-timeline').hidden)) tap(e.key - 1);
});
addEventListener('resize', () => { if (!$('page-sounds').hidden) showSoundsPage(); });

// Called when a project opens, once `kit` is filled in
export function openKit(onChange, go) {
  changed = onChange;
  showPage = go;
  SLOTS.forEach((_, i) => ready(i));
  say(kit.sounds.length ? '' : 'Add a sound of your own, or use the ready-made instruments below.');
}
export function showSoundsPage() { showSounds(); showBand(); }
