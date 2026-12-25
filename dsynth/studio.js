// The editing space: tracks and clips on a timeline, with a note editor underneath.
// Time is counted in steps. A step is a sixteenth note, so a beat is 4 steps and a bar is 16.
import { SR, PRESETS, GENRES, BASS_STYLES, MELODY_STYLES, newChords, writeDrums, writeBass, writeMelody } from './engine.js';
import { setPace, kit, SLOTS, EXTRA, BASS, MELODY, nameOf, isOff, ownSound, MOODS, MOST_LAYERS, ROWS, noteOf, slotOf, volumeOf, soundName, rowName, soundOf, toBuffer, loudest } from './instruments.js';
import { Microphone, readFile, withoutClick } from './players.js';
import { saveWav } from './files.js';
import { did } from './guide.js';
import { plugs, plugsReady, addPlug, removePlug, startKnobs, isLoaded, loadFor, makeEffect } from './effects.js';

const $ = (id) => document.getElementById(id);
const BEAT = 4, BAR = 16, FOUR_BARS = 64;
const KINDS = { drums: 'Drums', bass: 'Bass', melody: 'Melody', audio: 'Voice or audio' };
const GROWLS = BASS_STYLES.indexOf('Growls');
const MOST_AUDIO = 240;                    // longest recording or file, in seconds

// Clips are { id, track, start } plus one of:
//   notes: { size, skip, length, notes: [{ row, at, len }] }   `size` steps of notes, repeated to fill `length`
//   audio: { sound, skip, seconds }                            part of a recording, in seconds
// A track's `effects` are plug-ins its sound goes through, in order: [{ id, knobs, off }].
// A clip can also have its own `layers`, named by `instrument`, to sound different from the rest of its track.
// A track's `layers` are the sounds that play together on every note: [{ from, octave, volume, pan }].
// `from` names a sound, as instruments.js describes. A drums track has a list like that for each of its four rows.
const BLANK = {
  tracks: [], clips: [], tempo: 105, mood: 'Happy', swing: 0, loop: { on: false, from: 0, to: 64 },
  master: { volume: 1, preset: 0 },        // the whole song's volume, and which finishing sound it has
  chords: null,                            // four bars of chords, which every written part follows
  pump: false,                             // everything dips when the kick hits, so the drums punch through
  plan: null,                              // the sections of a generated song, such as 'i4v8c8'
  // `parts` are what Generate makes. `own` lists which of tempo, mood and swing you set yourself, so writing a song leaves them alone
  style: { genre: 0, drums: 0, bass: GENRES[0].bass, chords: 0, melody: GENRES[0].melody, parts: ['drums', 'bass', 'chords', 'melody'], layered: true, own: {} },
};
export const song = structuredClone(BLANK);
export const sounds = new Map();           // recordings by id
let picked = { track: null, clip: null }, playhead = 0, zoom = 9, lastLength = 2;
let changed = () => {};                    // called after every edit, to save it

const newId = () => Math.random().toString(36).slice(2, 10);
const trackOf = (id) => song.tracks.find((t) => t.id === id);
const clipOf = (id) => song.clips.find((c) => c.id === id);
const pickedClip = () => clipOf(picked.clip);
const stepSeconds = () => 60 / song.tempo / BEAT;
const lengthOf = (c) => (c.sound ? c.seconds / stepSeconds() : c.length);
const endOf = (c) => c.start + lengthOf(c);
const songEnd = () => Math.ceil(Math.max(0, ...song.clips.map(endOf)) / BAR - 1e-6) * BAR;
const wrap = (n, size) => ((n % size) + size) % size;

function say(text, bad = false) {
  $('song-status').textContent = text;
  $('song-status').classList.toggle('bad', bad);
}
const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
};

/* ---------- Changing the song ---------- */
const undo = [], redo = [];
const snapshot = () => structuredClone(song);
function edit(work) {
  undo.push(snapshot());
  if (undo.length > 100) undo.shift();
  redo.length = 0;
  work();
  refresh();
  changed();
}
function step(from, to) {
  if (!from.length || recording) return;
  to.push(snapshot());
  Object.assign(song, from.pop());
  refresh();
  changed();
}

function trimStart(c, by) {
  c.start += by;
  if (c.sound) { c.skip += by * stepSeconds(); c.seconds -= by * stepSeconds(); }
  else { c.skip = wrap(c.skip + by, c.size); c.length -= by; }
}
function trimEnd(c, end) {
  if (c.sound) c.seconds = (end - c.start) * stepSeconds();
  else c.length = end - c.start;
}
function splitAt(c, at) {
  const rest = { ...structuredClone(c), id: newId() };
  trimStart(rest, at - c.start);
  trimEnd(c, at);
  song.clips.push(rest);
  return rest;
}
// Makes room for a clip by cutting whatever it lands on
function clearSpace(clip) {
  const from = clip.start, to = Math.ceil(endOf(clip) - 1e-6);
  for (const c of [...song.clips]) {
    if (c === clip || c.track !== clip.track || endOf(c) <= from || c.start >= to) continue;
    if (endOf(c) > to) {
      const rest = c.start < from ? splitAt(c, to) : c;
      if (rest === c) { trimStart(c, to - c.start); continue; }
    }
    if (c.start < from) trimEnd(c, from);
    else song.clips.splice(song.clips.indexOf(c), 1);
  }
}
// The first place at or after `start` where a clip fits without touching another
function freeSpot(track, start, length) {
  for (const c of song.clips.filter((c) => c.track === track).sort((a, b) => a.start - b.start)) {
    if (c.start < start + length && endOf(c) > start) start = Math.ceil(endOf(c) - 1e-6);
  }
  return start;
}
function addTrack(kind) {
  const same = song.tracks.filter((t) => t.kind === kind && !t.role).length;
  const track = { id: newId(), kind, name: (kind === 'audio' ? 'Voice' : KINDS[kind]) + (same ? ' ' + (same + 1) : ''), volume: 0.8, pan: 0, mute: false, solo: false };
  song.tracks.push(track);
  return track;
}
function addClip(track, start, size = BAR, notes = []) {
  const clip = { id: newId(), track: track.id, start, size, skip: 0, length: size, notes };
  song.clips.push(clip);
  return clip;
}

/* ---------- Writing music ---------- */
// What each kind of section is called, and how big it should feel
// `y` is a part you made yourself, which everything else joins in with.
const SECTIONS = { u: ['Build-up', 3], e: ['Second drop', 4], y: ['Verse', 1], i: ['Intro', 0], v: ['Verse', 1], c: ['Chorus', 2], b: ['Break', 0], d: ['Drop', 2], o: ['Outro', 0] };
// Which sections each part plays in, so the song builds up and drops back
const PLAYS_IN = { drums: 'yivcudeo', bass: 'yvcdeb', melody: 'yvcudebo', chords: 'yicudeb' };
const energyOf = (label) => Object.values(SECTIONS).find(([name]) => name === label)?.[1] ?? 1;
const scale = () => MOODS[song.mood];
const chords = () => (song.chords ??= newChords(scale()));
const kicksIn = (notes) => { const k = new Uint8Array(FOUR_BARS); for (const n of notes) if (n.row === 0) k[n.at] = 1; return k; };

// Uses the genre's usual tempo, mood and swing, except for any in `keep`
function matchGenre(keep = {}) {
  const { slowest, fastest, mood, swing } = GENRES[song.style.genre];
  if (!keep.tempo) song.tempo = slowest + Math.floor(Math.random() * (fastest - slowest + 1));
  if (!keep.mood) song.mood = Object.keys(MOODS)[mood];
  if (!keep.swing) song.swing = swing;
}

// The parts Generate can make, and the ways it can play chords
const PARTS = ['drums', 'bass', 'chords', 'melody'];
const CHORD_STYLES = ['Full chords', 'Broken chords', 'Pulsing', 'Offbeat'];
function writeChords(energy) {
  const { style } = song, broken = style.chords === 1;
  const notes = writeMelody(style.genre, MELODY_STYLES.indexOf(broken ? 'Broken chords' : 'Full chords'), energy, scale(), song.chords);
  if (style.chords < 2) return notes;
  const [late, len] = style.chords === 2 ? [0, 3] : [2, 2];    // chop the long chords into one for each beat
  return notes.flatMap((n) => Array.from({ length: n.len / BEAT }, (_, i) => ({ ...n, at: n.at + i * BEAT + late, len })));
}
// Four chords that go with notes someone made: tries a few sets, and keeps the one the notes land on most
function chordsFor(clips) {
  const rows = scale(), tone = (row) => rows[row % 5] + 12 * Math.floor(row / 5);
  const notes = clips.flatMap(writtenOut), fits = (set) => notes.reduce((sum, n) => {
    const gap = wrap(tone(n.row) - tone(set[Math.floor(n.at / BAR) % 4]), 12);
    return sum + ([0, 3, 4, 7].includes(gap) ? n.len + (n.at % BEAT ? 0 : 2) : 0);
  }, 0);
  return Array.from({ length: 24 }, () => newChords(rows)).reduce((best, set) => (fits(set) > fits(best) ? set : best));
}

// Makes the chosen parts. Clips someone made themselves have no label. They stay, and new music fills in around them.
// Returns the parts it made, and whether anything was already there for them to fit with.
function generate(wanted) {
  const { style } = song, written = {}, made = [];
  const trackFor = (kind) => song.tracks.find((t) => (kind === 'chords' ? t.role === 'chords' : t.kind === kind && !t.role));
  const off = { drums: [0, 1, 2, 3].every(isOff), bass: isOff(BASS), melody: isOff(MELODY), chords: isOff(MELODY) };   // instruments you chose not to use
  const replaced = wanted.map(trackFor).filter(Boolean).map((t) => t.id);
  song.clips = song.clips.filter((c) => !(c.label && replaced.includes(c.track)));
  const rest = song.clips.filter((c) => c.notes), mine = rest.filter((c) => !c.label), tunes = rest.filter((c) => trackOf(c.track).kind !== 'drums');
  if (!song.clips.length) matchGenre(style.own);
  song.loop = { ...song.loop, on: false };
  if (!tunes.some((c) => c.label)) song.chords = tunes.length ? chordsFor(tunes) : newChords(scale());
  if (rest.length === mine.length) {
    // Everything joins in under your own music, and then the song carries on if you asked for more of the same part
    const { sections } = GENRES[style.genre], bars = Math.ceil(Math.max(0, ...mine.map(endOf)) / FOUR_BARS) * 4;
    song.plan = !bars ? sections : `y${bars}` + (mine.some((c) => replaced.includes(c.track)) ? sections.replace(/i\d/, '') : '');
  }

  // Every chorus uses the same notes, and so does every verse, so the song has something to remember
  const big = (energy) => (energy === 4 ? 2 : energy);   // tunes and chords treat both drops the same
  const partFor = (kind, energy, start) => (written[kind + energy] ??= {
    drums: () => writeDrums(style.drums, energy).filter((n) => !isOff(n.row)),
    bass: () => {
      const kicks = Uint8Array.from({ length: FOUR_BARS }, (_, i) => hasKick(start + i));
      return writeBass(style.bass, scale(), song.chords, kicks.includes(1) ? kicks : kicksIn(partFor('drums', energy, start)));
    },
    melody: () => writeMelody(style.genre, style.melody, big(energy), scale(), song.chords),
    chords: () => writeChords(big(energy)),
  }[kind]());

  let first;
  for (const kind of PARTS.filter((k) => wanted.includes(k) && !off[k])) {
    let track = trackFor(kind), start = 0;
    if (!track) {
      track = addTrack(kind === 'chords' ? 'melody' : kind);
      if (kind === 'chords') Object.assign(track, { name: 'Chords', role: 'chords', volume: 0.4 });
    }
    if (!track.layers || track.autoLayers) layerForMe(track, style.layered);
    const own = mine.filter((c) => c.track === track.id);
    for (const [, letter, bars] of song.plan.matchAll(/(\w)(\d+)/g)) {
      const [label, energy] = SECTIONS[letter], length = bars * BAR;
      const rests = kind === 'bass' && letter === 'b' && style.bass === GROWLS;   // so the next drop hits harder
      const last = letter === 'u' && kind !== 'drums' ? FOUR_BARS - 6 : FOUR_BARS;   // your sound gets the end of a build-up to itself
      const notes = (PLAYS_IN[kind].includes(letter) && !rests ? partFor(kind, kind === 'melody' && letter === 'b' ? 2 : energy, start) : [])
        .filter((n) => n.at < last).map((n) => ({ ...n, len: Math.min(n.len, last - n.at) }));
      let spaces = notes.length ? [[start, start + length]] : [];
      for (const c of own) spaces = spaces.flatMap(([from, to]) => [[from, Math.min(to, c.start)], [Math.max(from, Math.ceil(endOf(c) - 1e-6)), to]]).filter(([from, to]) => to > from);
      for (const [from, to] of spaces) {
        const clip = Object.assign(addClip(track, from, FOUR_BARS, structuredClone(notes)), { length: to - from, skip: wrap(from - start, FOUR_BARS), label });
        first ??= clip;
        if (!made.includes(kind)) made.push(kind);
      }
      start += length;
    }
  }
  picked = { track: first?.track ?? null, clip: first?.id ?? null };
  return { made, fitted: !!song.clips.some((c) => !c.label || !made.some((kind) => trackFor(kind).id === c.track)) };
}

// Writes one clip again in the chosen pattern, to fit the chords and drums around it
function writeClip(clip, style) {
  const track = trackOf(clip.track), energy = energyOf(clip.label), before = JSON.stringify(clip.notes);
  const twins = song.clips.filter((c) => c.track === clip.track && c.label && c.label === clip.label && JSON.stringify(c.notes) === before);
  const around = Array.from({ length: 4 }, (_, i) => chords()[(Math.floor(clip.start / BAR) + i) % 4]);
  let notes;
  if (track.kind === 'drums') notes = writeDrums(style, energy);
  else if (track.kind === 'bass') {
    const kicks = Uint8Array.from({ length: FOUR_BARS }, (_, i) => hasKick(clip.start + i));
    notes = writeBass(style, scale(), around, kicks.includes(1) ? kicks : kicksIn(writeDrums(song.style.drums, 1)));
  } else notes = writeMelody(song.style.genre, style, Math.min(energy, 2), scale(), around);
  for (const c of twins.length ? twins : [clip]) {
    c.size = c.length <= BAR ? BAR : c.length <= BAR * 2 ? BAR * 2 : FOUR_BARS;
    c.skip = 0;
    c.pattern = style;
    c.notes = structuredClone(notes).filter((n) => n.at < c.size);
    for (const n of c.notes) n.len = Math.min(n.len, c.size - n.at);
  }
  return Math.max(1, twins.length);
}
const hasKick = (at) => song.clips.some((c) => c.notes && trackOf(c.track).kind === 'drums' && at >= c.start && at < endOf(c)
  && c.notes.some((n) => n.row === 0 && n.at === wrap(at - c.start + c.skip, c.size)));

function removeTrack(track) {
  song.tracks = song.tracks.filter((t) => t !== track);
  song.clips = song.clips.filter((c) => c.track !== track.id);
}

/* ---------- Layers ---------- */
const layer = (from, volume = 1, octave = 0, pan = 0) => ({ from, octave, volume, pan });
const plain = (track) => (track.kind === 'drums' ? [0, 1, 2, 3].map((i) => [layer(i)]) : [layer(track.kind === 'bass' ? BASS : MELODY)]);
const layersOf = (track, row) => { const all = track.layers ?? plain(track); return track.kind === 'drums' ? all[row] : all; };

// Adds quieter sounds around the main one: some higher, some lower, and spread to the left and right
function layerForMe(track, layered = true) {
  track.autoLayers = true;
  track.layers = plain(track);
  // A growl already has its own low and high layers, so it plays alone
  if (track.kind === 'bass' && song.style.bass === GROWLS) { track.layers = [layer(kit.slots[BASS].as === 'growl' ? BASS : 'growl:any:4', 1)]; return; }
  if (!layered) return;
  const own = !!ownSound(EXTRA);           // only your own sound suits being mixed into everything
  if (track.kind === 'drums') {
    if (!own) return;
    track.layers[0].push(layer(3, 0.25, -1));
    track.layers[1].push(layer(3, 0.3));
    track.layers[2].push(layer(3, 0.15, 1, 0.35));
    track.layers[3].push(layer(3, 0.3, 1, -0.4));
  } else if (track.kind === 'bass') track.layers.push(layer(MELODY, 0.3, 1));
  else track.layers.push(layer(MELODY, 0.35, 1, 0.45), own ? layer(EXTRA, 0.35, 0, -0.45) : layer(BASS, 0.35, 0, -0.45));
}

/* ---------- Sound ---------- */
let speaker, master;
export function wake() {
  speaker ??= new AudioContext({ latencyHint: 'interactive' });
  master ??= masterFor(speaker);
  // Without this, an iPhone on silent plays nothing. Recording needs the other setting.
  if (navigator.audioSession) navigator.audioSession.type = recording?.mic ? 'play-and-record' : 'playback';
  speaker.resume();
  return speaker;
}
// The finishing touches on the whole song: boost for low and high sounds, then how hard to even out the volume
export const MASTERS = [
  { name: 'Balanced', low: 0, high: 0, from: -24, gain: 1 },
  { name: 'Warm', low: 4, high: -3, from: -26, gain: 1 },
  { name: 'Bright', low: -1, high: 5, from: -24, gain: 1 },
  { name: 'Big bass', low: 7, high: 1, from: -28, gain: 0.95 },
  { name: 'Loud', low: 2, high: 2, from: -38, gain: 1.5 },
];
function masterFor(context) {
  const low = context.createBiquadFilter(), high = context.createBiquadFilter(), even = context.createDynamicsCompressor(), gain = context.createGain();
  low.type = 'lowshelf';
  low.frequency.value = 160;
  high.type = 'highshelf';
  high.frequency.value = 4500;
  low.connect(high).connect(even).connect(gain).connect(context.destination);
  low.set = () => {
    const m = MASTERS[song.master.preset];
    low.gain.value = m.low;
    high.gain.value = m.high;
    even.threshold.value = m.from;
    gain.gain.value = m.gain * song.master.volume;
  };
  low.set();
  return low;
}
function fire(context, out, buffer, volume, when = 0, offset = 0, seconds, side = 0) {
  const source = context.createBufferSource(), gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = volume;
  if (side) {
    const pan = context.createStereoPanner();
    pan.pan.value = side;
    source.connect(gain).connect(pan).connect(out);
  } else source.connect(gain).connect(out);
  source.start(when, offset, seconds);
}
export function playSound(sound) { fire(wake(), master, toBuffer(sound), 0.8 / (loudest(sound) || 1)); }

// Plays every layer of a note. More layers sound fuller, not louder.
function fireNote(context, out, track, row, hold, when, level = 1) {
  const layers = layersOf(track, row), all = Math.hypot(...layers.map((l) => l.volume)) || 1, note = track.kind === 'drums' ? null : noteOf(track.kind, row, song.mood);
  for (const l of layers) {
    const buffer = soundOf(l.from, note, l.octave, note === null && slotOf(l.from) >= BASS ? 0.15 : hold);
    if (buffer) fire(context, out, buffer, level * l.volume * volumeOf(l.from) / Math.max(1, all), when, 0, undefined, l.pan);
  }
}
let trial = null;                          // where single notes play when nothing else is
// Plays one note now, and catches it if you're recording. Without a track, it's the plain instrument.
export function playRow(kind, row, track = { kind }) {
  wake();
  if (track.effects?.some((e) => !e.off)) {            // through the track's own effects, so it sounds like it will in the song
    trial ??= busesFor(speaker, master);
    trial.set();
    trial.buses.get(track.id).gain.gain.value = track.volume;
    fireNote(speaker, trial.buses.get(track.id).gain, track, row, 0.5, 0);
  } else fireNote(speaker, master, track, row, 0.5, 0, track.volume);
  if (recording?.notes && trackOf(recording.track).kind === kind) {
    const at = Math.round(position()) - recording.start;
    if (at >= 0 && !recording.notes.some((n) => n.row === row && n.at === at)) recording.notes.push({ row, at, len: kind === 'drums' ? 1 : 2 });
  }
}

// The track as this clip plays it
const playedBy = (track, clip) => (clip?.layers ? { ...track, layers: clip.layers } : track);
const isHeard = (t) => (song.tracks.some((x) => x.solo) ? t.solo : !t.mute);
// One volume and pan control per track, all joined into one output
const CLIP = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh(1.9 * (i / 1024 - 1)) / 1.12);
function busesFor(context, out) {
  const all = context.createGain(), dip = context.createGain(), thin = context.createBiquadFilter(), solid = context.createWaveShaper(), buses = new Map();
  thin.type = 'highpass';
  thin.frequency.value = 10;
  solid.oversample = '2x';
  dip.connect(thin).connect(all);
  all.connect(solid).connect(out);
  // Joins a track's effects together between its volume and its pan. Ones that are still loading are left out until they're ready.
  const join = (t, bus) => {
    const wanted = (t.effects ?? []).filter((e) => !e.off && plugs.has(e.id)), use = wanted.filter((e) => isLoaded(context, e.id)), key = use.map((e) => e.id).join();
    if (use.length < wanted.length) loadFor(context, wanted.map((e) => e.id)).then(set, () => say('One of this track\'s effects couldn\'t load.', true));
    if (key !== bus.key) {
      bus.gain.disconnect();
      for (const n of bus.nodes) n.disconnect();
      bus.key = key;
      bus.nodes = use.flatMap((e) => { try { return [makeEffect(context, e, (why) => say(why, true))]; } catch { return []; } });
      [bus.gain, ...bus.nodes, bus.pan].reduce((a, b) => a.connect(b));
    } else use.forEach((e, i) => bus.nodes[i]?.port.postMessage({ ...e.knobs }));
  };
  const set = () => {
    solid.curve = song.pump ? CLIP : null;   // shaves the tallest peaks off, so the drop feels solid
    for (const t of song.tracks) {
      if (!buses.has(t.id)) {
        const gain = context.createGain(), pan = context.createStereoPanner();
        gain.connect(pan).connect(t.kind === 'bass' || t.kind === 'melody' ? dip : all);
        buses.set(t.id, { gain, pan, nodes: [], key: '' });
      }
      buses.get(t.id).gain.gain.value = isHeard(t) ? t.volume : 0;
      buses.get(t.id).pan.pan.value = t.pan;
      join(t, buses.get(t.id));
    }
  };
  set();
  // Turns the bass, chords and melody down for a moment, then lets them swell back
  const duck = (when) => {
    dip.gain.setTargetAtTime(0.22, when, 0.004);
    dip.gain.setTargetAtTime(1, when + 0.06, 0.07);
  };
  // Takes the low notes out of the tunes and chords during a build-up, a little more each step, so the drop brings them back
  const build = (along, when) => thin.frequency.setTargetAtTime(along == null ? 10 : 30 * 25 ** along, when, along == null ? 0.003 : 0.05);
  return { all, buses, set, duck, build };
}
const audioBuffers = new Map();
function audioBuffer(id) {
  if (!audioBuffers.has(id) && sounds.has(id)) audioBuffers.set(id, toBuffer(sounds.get(id)));
  return audioBuffers.get(id);
}
// How late each step of a beat plays at full swing. The halfway note moves the most, so the beat
// goes long-short, long-short, and the notes either side move to stay evenly spread.
const SWING = [0, 0.4, 0.67, 0.5];
// Songs that pump save their strength for the drop. How loud a clip plays there and everywhere else, at a given step.
function strength(clip, track, at) {
  if (!song.pump || !clip.label) return 1;
  const lead = track.kind === 'drums' || track.kind === 'bass';
  return { Drop: lead ? 1 : 0.35, 'Second drop': lead ? 1 : 0.4, 'Build-up': 0.25 + 0.35 * (at - clip.start) / clip.length, Break: 0.45, Verse: 0.7, Chorus: lead ? 1 : 0.6 }[clip.label] ?? 0.35;
}
// Starts everything that begins on a step. `entry` means playback jumped here, so recordings start part way in.
function fireStep(context, mix, at, when, entry, stopAt) {
  if (song.pump) {
    const rise = song.clips.find((c) => c.label === 'Build-up' && at >= c.start && at < endOf(c));
    mix.build(rise ? (at - rise.start) / rise.length : null, when);
  }
  for (const c of song.clips) {
    if (at < c.start || at >= endOf(c)) continue;
    const track = trackOf(c.track), bus = mix.buses.get(c.track)?.gain;
    if (!bus) continue;
    if (c.sound) {
      if (at !== c.start && !entry) continue;
      const into = (at - c.start) * stepSeconds(), buffer = audioBuffer(c.sound);
      const seconds = Math.min(c.seconds - into, (stopAt - at) * stepSeconds());
      if (buffer && seconds > 0) fire(context, bus, buffer, 1, when, c.skip + into, seconds);
      continue;
    }
    const inside = wrap(at - c.start + c.skip, c.size), late = song.swing * SWING[at % BEAT] * stepSeconds();
    for (const n of c.notes) {
      if (n.at !== inside) continue;
      const hold = Math.min(n.len, c.start + c.length - at) * stepSeconds();
      fireNote(context, bus, playedBy(track, c), n.row, hold, when + late, strength(c, track, at));
      if (song.pump && track.kind === 'drums' && n.row < 2 && energyOf(c.label) < 3 && isHeard(track)) mix.duck(when + late);
    }
  }
}
function click(when, strong) {
  const tone = speaker.createOscillator(), gain = speaker.createGain();
  tone.frequency.value = strong ? 1600 : 1100;
  gain.gain.setValueAtTime(0.25, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
  tone.connect(gain).connect(master);
  tone.start(when);
  tone.stop(when + 0.06);
}

/* ---------- Playing ---------- */
let playing = null;                        // { next, when, entry, first, mix, marks, timer, endsAt }
// Looping the clip you're editing comes before the loop set along the ruler, and isn't saved with the song
let loopClip = false;
function loopArea() {
  const clip = loopClip && pickedClip();
  if (recording) return null;
  if (clip) return { from: clip.start, to: Math.ceil(clip.start + Math.min(clip.size ?? Infinity, lengthOf(clip)) - 1e-6) };
  return song.loop.on ? song.loop : null;
}
// Moves the music into the clip's loop if it's playing somewhere else
function joinLoop() {
  const area = loopClip && loopArea();
  if (area && playing && (position() < area.from || position() >= area.to)) movePlayhead(area.from);
}

// Steps are lined up slightly ahead of time, so the beat stays steady when the page is busy
function schedule() {
  const p = playing, now = speaker.currentTime;
  if (p.endsAt != null) {
    if (now >= p.endsAt) { stop(); movePlayhead(0); }
    return;
  }
  if (p.when < now) p.when = now + 0.02;   // the tab was asleep
  if (recording?.mic && position() - recording.start > MOST_AUDIO / stepSeconds()) return finishRecording();
  while (p.when < now + 0.15) {
    const at = p.next, area = loopArea(), inLoop = area && at < area.to;
    if (!recording && !area && at >= Math.max(songEnd(), p.first + 1)) { p.endsAt = p.when; return; }
    if (at >= p.first) { fireStep(speaker, p.mix, at, p.when, p.entry, inLoop ? area.to : Infinity); p.entry = false; }
    if (wrap(at, BEAT) === 0 && ($('metronome').checked || at < p.first)) click(p.when, wrap(at, BAR) === 0);
    p.marks.push({ at, when: p.when });
    p.when += stepSeconds();
    p.next = at + 1;
    if (area && (p.next === area.to || (loopClip && (p.next > area.to || p.next < area.from)))) { p.next = area.from; p.entry = true; }
  }
}
// Where the music is right now, in steps
function position() {
  if (!playing) return playhead;
  const { marks } = playing, now = speaker.currentTime;
  while (marks.length > 1 && marks[1].when <= now) marks.shift();
  return marks.length ? marks[0].at + Math.max(0, Math.min(1, (now - marks[0].when) / stepSeconds())) : playhead;
}
function play(countIn = 0) {
  wake();
  const area = loopArea();
  let first = Math.floor(playhead);
  if (loopClip && area && (first < area.from || first >= area.to)) first = area.from;
  if (!recording && !area && first >= songEnd()) first = 0;
  playing = { next: first - countIn, first, when: speaker.currentTime + 0.08, entry: true, mix: busesFor(speaker, master), marks: [] };
  playing.timer = setInterval(schedule, 30);
  schedule();
  showTransport();
  if (!song.clips.length && !recording) say('Your song is empty. Press "Add track". Feeling stuck? Press "Generate".');
  requestAnimationFrame(follow);
}
function stop() {
  if (!playing) return;
  const at = position(), { all } = playing.mix;
  clearInterval(playing.timer);
  all.gain.setTargetAtTime(0, speaker.currentTime, 0.015);
  setTimeout(() => all.disconnect(), 200);
  playing = null;
  movePlayhead(Math.max(0, Math.floor(at)));
  showTransport();
}
// The timeline follows the music, except for a few seconds after you scroll it yourself
let lookingAround = 0;
for (const type of ['wheel', 'touchmove', 'pointerdown']) $('timeline').addEventListener(type, () => { lookingAround = performance.now() + 4000; }, { passive: true });
function follow() {
  if (!playing) return;
  const at = position();
  showPlayhead(at);
  if (recording) showRecording(at);
  const box = $('timeline'), x = at * zoom, view = box.clientWidth - headWidth();
  if (at >= 0 && !loopClip && performance.now() > lookingAround && (x < box.scrollLeft || x > box.scrollLeft + view - 20) && !drag) box.scrollLeft = Math.max(0, x - 40);
  requestAnimationFrame(follow);
}
function movePlayhead(at) {
  playhead = Math.max(0, at);
  if (playing && !recording) { const { mix } = playing; clearInterval(playing.timer); mix.all.disconnect(); playing = null; play(); }
  showPlayhead(playhead);
}
function showPlayhead(at) {
  const beat = Math.floor(at / BEAT), seconds = Math.max(0, at) * stepSeconds();
  $('line').style.transform = `translateX(${Math.max(0, at) * zoom}px)`;
  $('place').textContent = recording && at < recording.start ? `Ready? ${Math.ceil((recording.start - at) / BEAT)}` : `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
  const clip = pickedClip(), line = $('roll-line');
  line.hidden = !clip?.notes || at < clip.start || at >= endOf(clip);
  if (!line.hidden) line.style.left = wrap(at - clip.start + clip.skip, clip.size) / clip.size * 100 + '%';
}

/* ---------- Recording ---------- */
// Voice recordings go on a voice track, which is made if there isn't a free one.
// Note recordings catch what you play on the chosen drums, bass or melody track.
let recording = null;                      // { track, start, before } plus { notes }, or { mic, from, levels, heard }
const mic = new Microphone();
let starting = false;

const covers = (track, from, to) => song.clips.some((c) => c.track === track.id && c.start < to && endOf(c) > from + 1e-6);

async function recordVoice() {
  if (recording) return finishRecording();
  if (starting) return;
  if (playing) stop();
  starting = true;
  try { await mic.open(); } catch (e) { mic.close(); throw e; } finally { starting = false; }
  const start = Math.floor(playhead), before = snapshot(), voices = song.tracks.filter((t) => t.kind === 'audio');
  voices.sort((a, b) => (b.id === picked.track) - (a.id === picked.track));
  const track = voices.find((t) => !covers(t, start, start + 1)) ?? addTrack('audio');
  recording = { track: track.id, start, before, mic: true, levels: [], heard: 0 };
  picked = { track: track.id, clip: null };
  refresh();
  play(BAR);
  mic.start();
  // The microphone starts during the count-in, so this much is cut from the front. The delay is the speakers' own.
  recording.from = playing.marks[0].when - speaker.currentTime + BAR * stepSeconds() + (speaker.outputLatency || speaker.baseLatency || 0);
  document.querySelector(`[data-track="${track.id}"] .lane`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  say('Wait for four clicks, then talk or sing. Use headphones, or the microphone will hear the song too.');
  showTransport();
}
function recordNotes() {
  if (recording) return finishRecording();
  if (starting) return;
  if (playing) stop();
  const chosen = trackOf(picked.track), track = chosen && chosen.kind !== 'audio' ? chosen : song.tracks.find((t) => t.kind !== 'audio');
  if (!track) return say('Press "Add track" and pick drums, a bass or a melody first.', true);
  recording = { track: track.id, start: Math.floor(playhead), before: snapshot(), notes: [] };
  picked = { track: track.id, clip: null };
  refresh();
  play(BAR);
  say(track.kind === 'drums' ? 'Wait for four clicks, then play keys 1 to 4 or the board\'s pads.' : 'Wait for four clicks, then play keys A to L.');
  showTransport();
}

// Shows the recording growing on its track
function showRecording(at) {
  const r = recording, lane = document.querySelector(`[data-track="${r.track}"] .lane`);
  if (!lane) return;
  let box = lane.querySelector('.live');
  if (!box) {
    box = make('div', 'clip live');
    box.append(make('span'), make('canvas'));
    lane.append(box);
  }
  const long = Math.max(0, at - r.start), wait = Math.ceil((r.start - at) / BEAT);
  Object.assign(box.style, { left: r.start * zoom + 'px', width: Math.max(96, long * zoom) + 'px' });
  box.firstChild.textContent = wait > 0 ? `Ready? ${wait}` : r.mic ? 'Recording' : 'Play now';
  if (!r.mic) return;
  const parts = mic.chunks ?? [], here = Math.floor(long * 3);
  for (; r.heard < parts.length; r.heard++) if (wait <= 0) r.levels[here] = Math.max(r.levels[here] ?? 0, loudest(parts[r.heard]));
  const canvas = box.lastChild, c = canvas.getContext('2d'), top = Math.max(0.05, ...r.levels.map((v) => v || 0));
  canvas.width = Math.min(3000, Math.max(96, Math.round(long * zoom)));
  canvas.height = 40;
  c.fillStyle = '#fff';
  r.levels.forEach((v, i) => { const tall = Math.max(1, v / top * 38); c.fillRect(i / 3 * zoom * canvas.width / Math.max(96, long * zoom), 20 - tall / 2, Math.max(1.5, zoom / 3 - 1), tall); });
}

async function finishRecording() {
  const r = recording, length = position() - r.start;
  recording = null;
  stop();
  movePlayhead(r.start);
  // One Undo takes away the recording and any track that was made for it
  const keepIt = (work) => { undo.push(r.before); redo.length = 0; work(); refresh(); changed(); };
  const forget = (why) => { Object.assign(song, r.before); refresh(); say(why, true); };
  if (r.mic) {
    const sound = withoutClick(await mic.stop());
    mic.close();
    const cut = sound.slice(Math.max(0, Math.round(r.from * SR)), Math.round((r.from + MOST_AUDIO) * SR)), peak = loudest(cut);
    if (length <= 0 || cut.length < SR * 0.1) return forget('That was too short to keep. Wait for the four clicks before you start.');
    if (peak < 0.004) return forget('I couldn\'t hear anything. Check your microphone, then try again.');
    const louder = Math.min(10, 0.9 / peak);           // quiet microphones are turned up to match the song
    keepIt(() => {
      let track = trackOf(r.track);
      if (covers(track, r.start, r.start + cut.length / SR / stepSeconds())) track = addTrack('audio');   // never over another recording
      addAudio(cut.map((v) => v * louder), track, r.start);
    });
    say('Got it! Drag your voice to move it, or press Undo to try again.');
    did('voice');
  } else if (r.notes.length) {
    keepIt(() => {
      const size = Math.ceil((Math.max(...r.notes.map((n) => n.at)) + 1) / BAR) * BAR, clip = addClip(trackOf(r.track), r.start, size, r.notes);
      for (const n of clip.notes) n.len = Math.min(n.len, size - n.at);
      clearSpace(clip);
      picked = { track: r.track, clip: clip.id };
    });
    say('Recorded.');
  } else {
    refresh();
    say('You didn\'t play any notes, so nothing was added.');
  }
}
// For the rest of the page, when it needs the studio to be quiet
export function hush() { if (recording) return finishRecording(); stop(); }

function addAudio(sound, track, start) {
  const id = newId();
  sounds.set(id, sound);
  const clip = { id: newId(), track: track.id, start, sound: id, skip: 0, seconds: sound.length / SR };
  song.clips.push(clip);
  clearSpace(clip);
  picked = { track: track.id, clip: clip.id };
}
export async function importFile(file) {
  const sound = await readFile(file);
  edit(() => {
    const chosen = trackOf(picked.track), track = chosen?.kind === 'audio' ? chosen : addTrack('audio');
    if (!song.clips.some((c) => c.track === track.id)) track.name = file.name.replace(/\.[^.]*$/, '').slice(0, 24) || track.name;
    addAudio(sound.slice(0, MOST_AUDIO * SR), track, freeSpot(track.id, Math.floor(playhead), Math.ceil(Math.min(MOST_AUDIO, sound.length / SR) / stepSeconds())));
  });
  say(sound.length > MOST_AUDIO * SR ? 'Added the first 4 minutes of that file.' : 'Added. Drag it to move it.');
}

async function saveSong() {
  const end = songEnd();
  if (!end) return say('There is nothing to save yet.', true);
  say('Saving…');
  const used = song.tracks.flatMap((t) => (t.effects ?? []).filter((e) => !e.off).map((e) => e.id));
  const context = new OfflineAudioContext(2, Math.ceil((end * stepSeconds() + (used.length ? 4 : 1)) * SR), SR);   // room for echoes to fade
  await loadFor(context, used);
  const mix = busesFor(context, masterFor(context));
  const addBar = (bar) => { for (let at = bar * BAR; at < (bar + 1) * BAR; at++) fireStep(context, mix, at, at * stepSeconds(), at === 0, Infinity); };
  addBar(0);
  for (let bar = 1; bar < end / BAR; bar++) {
    // Adding each bar just before it plays is much faster, but Firefox can only take them all at once
    if (context.suspend) context.suspend(bar * BAR * stepSeconds() - 0.1).then(() => { addBar(bar); context.resume(); });
    else addBar(bar);
  }
  const out = await context.startRendering();
  await saveWav([out.getChannelData(0), out.getChannelData(1)], $('project-name').value || 'song');
  say('Your song is ready as a WAV file. Any music software can open it.');
  did('save');
}

/* ---------- Drawing ---------- */
const headWidth = () => $('ruler').offsetLeft;
const snap = () => +$('snap').value;
const toSnap = (n) => Math.round(n / snap()) * snap();

function refresh() {
  if (!trackOf(picked.track)) picked.track = null;
  if (!pickedClip()) { picked.clip = null; loopClip = false; }
  const focused = document.activeElement?.dataset?.id;
  showTracks();
  showRoll();
  showTransport();
  if (playing) playing.mix.set();
  showPlayhead(position());
  if (focused) document.querySelector(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
}

function showTransport() {
  setPace(1 / stepSeconds());
  const word = (id, text) => { $(id).querySelector('span').textContent = text; $(id).title = text; };
  word('play', playing && !recording ? 'Pause' : 'Play');
  $('play').classList.toggle('on', !!playing && !recording);
  $('play').disabled = !!recording;
  for (const [id, label, on] of [['rec-voice', 'Voice', recording?.mic], ['rec-notes', 'Notes', recording?.notes]]) {
    $(id).querySelector('span').textContent = on ? 'Stop' : label;
    $(id).title = on ? 'Stop recording' : `Record ${label.toLowerCase()}`;
    $(id).setAttribute('aria-label', $(id).title);
    $(id).classList.toggle('live', !!on);
    $(id).disabled = !!recording && !on;
  }
  $('add-track').disabled = !!recording;
  $('master-preset').value = song.master.preset;
  $('master-volume').value = song.master.volume;
  $('master-level').textContent = song.master.volume ? `${song.master.volume >= 1 ? '+' : ''}${(20 * Math.log10(song.master.volume)).toFixed(1)} dB` : 'Off';
  $('undo').disabled = !undo.length || !!recording;
  $('redo').disabled = !redo.length || !!recording;
  $('loop').setAttribute('aria-pressed', song.loop.on || loopClip);
  $('clip-loop').setAttribute('aria-pressed', loopClip);
  $('tempo').value = song.tempo;
  $('mood').value = song.mood;
  $('swing').value = [...$('swing').options].reduce((a, b) => (Math.abs(b.value - song.swing) < Math.abs(a.value - song.swing) ? b : a)).value;
  for (const key of ['genre', ...PARTS]) $(`${key}-style`).value = song.style[key];
  for (const kind of PARTS) $(`${kind}-style`).disabled = !($(`make-${kind}`).checked = song.style.parts.includes(kind));
  $('write-song').disabled = !song.style.parts.length;
  $('write-song').textContent = song.style.parts.length ? `Generate ${listOf(PARTS.filter((kind) => song.style.parts.includes(kind)))}` : 'Pick something to generate';
  $('layered').checked = song.style.layered;
  $('pump').checked = song.pump;
  $('match').hidden = !Object.values(song.style.own).some(Boolean);
}

function showTracks() {
  const width = Math.max(songEnd() + 8 * BAR, 16 * BAR, Math.ceil(($('timeline').clientWidth - headWidth()) / zoom / BAR) * BAR);
  $('tracks').style.setProperty('--step', zoom + 'px');
  $('tracks').style.setProperty('--width', width * zoom + 'px');
  const every = zoom * BAR < 45 ? 4 : 1, ruler = $('ruler');
  ruler.replaceChildren(...Array.from({ length: Math.ceil(width / BAR / every) }, (_, i) => {
    const mark = make('span', '', i * every + 1);
    mark.style.left = i * every * BAR * zoom + 'px';
    return mark;
  }));
  const area = loopArea() ?? song.loop, loop = make('div', song.loop.on || loopClip ? 'loop on' : 'loop');
  Object.assign(loop.style, { left: area.from * zoom + 'px', width: (area.to - area.from) * zoom + 'px' });
  ruler.append(loop);

  for (const row of [...$('tracks').querySelectorAll('.strip')]) row.remove();
  $('drop').classList.toggle('empty', !song.tracks.length);
  for (const track of song.tracks) {
    const row = make('div', `strip ${track.kind}${track.id === picked.track ? ' picked' : ''}${isHeard(track) ? '' : ' quiet'}`);
    row.dataset.track = track.id;
    row.append(trackHead(track));
    const lane = make('div', 'lane');
    for (const clip of song.clips) if (clip.track === track.id) lane.append(clipBox(clip, track));
    row.append(lane);
    $('drop').before(row);
  }
}

function trackHead(track) {
  const head = make('div', 'head'), name = make('input', 'name'), first = make('div', 'levelrow'), second = make('div', 'levelrow levels');
  Object.assign(name, { value: track.name, maxLength: 24, spellcheck: false });
  name.setAttribute('aria-label', 'Track name');
  name.onchange = () => edit(() => { track.name = name.value.trim() || KINDS[track.kind]; });
  const toggle = (key, letter, label) => {
    const button = make('button', 'mini', letter);
    button.dataset.id = key + track.id;
    button.title = label;
    button.setAttribute('aria-label', `${label} ${track.name}`);
    button.setAttribute('aria-pressed', track[key]);
    button.onclick = () => edit(() => { track[key] = !track[key]; });
    return button;
  };
  const add = make('button', 'mini', '+');
  add.title = track.kind === 'audio' ? 'Add an audio file' : 'Add a clip';
  add.dataset.id = 'add' + track.id;
  add.setAttribute('aria-label', `${add.title} to ${track.name}`);
  add.onclick = () => { picked = { track: track.id, clip: null }; if (track.kind === 'audio') $('import').click(); else newClip(track, playhead); };
  const remove = make('button', 'mini', '×');
  remove.title = 'Delete track';
  remove.setAttribute('aria-label', `Delete track ${track.name}`);
  remove.onclick = () => edit(() => removeTrack(track));
  first.append(name, add, remove);
  second.append(toggle('mute', 'M', 'Mute'), toggle('solo', 'S', 'Solo'));
  for (const [key, label, min] of [['volume', 'Volume', 0], ['pan', 'Pan', -1]]) {
    const slider = make('input', key);
    Object.assign(slider, { type: 'range', min, max: 1, step: 0.05, value: track[key], title: key === 'pan' ? 'Left or right' : 'Volume' });
    slider.setAttribute('aria-label', `${label} of ${track.name}`);
    let before;
    slider.oninput = () => { before ??= snapshot(); track[key] = +slider.value; playing?.mix.set(); };
    slider.onchange = () => { if (before) { undo.push(before); redo.length = 0; before = null; } showTransport(); changed(); };
    second.append(slider);
  }
  head.append(first, second);
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input') || picked.track === track.id) return;
    picked = { track: track.id, clip: null };
    refresh();
  });
  return head;
}

function clipBox(clip, track) {
  const box = make('div', clip.id === picked.clip ? 'clip on' : 'clip'), canvas = make('canvas'), length = lengthOf(clip);
  box.dataset.id = clip.id;
  box.tabIndex = 0;
  box.setAttribute('role', 'button');
  box.setAttribute('aria-pressed', clip.id === picked.clip);
  box.setAttribute('aria-label', `${track.name}${clip.label ? ` ${clip.label.toLowerCase()}` : ''} clip at bar ${Math.floor(clip.start / BAR) + 1}, ${+(length / BAR).toFixed(1)} bars long`);
  Object.assign(box.style, { left: clip.start * zoom + 'px', width: Math.max(4, length * zoom) + 'px' });
  box.append(make('span', '', (clip.label ?? track.name) + (clip.instrument ? `, ${clip.instrument}` : '')), canvas, make('i', 'edge left'), make('i', 'edge right'));
  drawClip(canvas, clip, track, length);
  return box;
}
function drawClip(canvas, clip, track, length) {
  canvas.width = Math.min(3000, Math.max(8, Math.round(length * zoom)));
  canvas.height = 40;
  const c = canvas.getContext('2d'), x = canvas.width / length;
  c.fillStyle = 'rgba(255,255,255,.85)';
  if (clip.sound) {
    const sound = sounds.get(clip.sound);
    if (!sound) return;
    const from = clip.skip * SR, each = clip.seconds * SR / canvas.width, peak = loudest(sound) || 1;
    for (let i = 0; i < canvas.width; i += 2) {
      let tall = 0;
      const a = Math.floor(from + i * each), b = from + (i + 2) * each, jump = Math.max(1, Math.floor(each / 24));
      for (let n = a; n < b; n += jump) tall = Math.max(tall, Math.abs(sound[n] || 0));
      tall = Math.max(1, tall / peak * 38);
      c.fillRect(i, 20 - tall / 2, 1.4, tall);
    }
    return;
  }
  const rows = ROWS[track.kind], tall = Math.max(2, 40 / rows - 1);
  for (let base = -clip.skip; base < length; base += clip.size) {
    for (const n of clip.notes) c.fillRect((base + n.at) * x, 40 - (n.row + 1) * 40 / rows, Math.max(2, n.len * x - 1), tall);
    if (base > 0) { c.globalAlpha = 0.45; c.fillRect(base * x, 0, 1, 40); c.globalAlpha = 1; }   // where it repeats
  }
}

/* ---------- Moving clips ---------- */
let drag = null, holding;                  // `holding` counts how long a finger has been held on a clip
$('tracks').addEventListener('pointerdown', (e) => {
  if (e.button || recording) return;
  const box = e.target.closest('.clip');
  if (!box) return;
  const clip = clipOf(box.dataset.id), kind = e.target.closest('.edge.left') ? 'left' : e.target.closest('.edge.right') ? 'right' : 'move';
  const swipe = e.pointerType === 'touch' && clip.id !== picked.clip;   // the first tap picks it, so swiping can scroll
  clearTimeout(holding);
  if (e.pointerType === 'touch') holding = setTimeout(() => { drag = null; openMenu(clip, e.clientX, e.clientY); }, 480);
  drag = { clip, kind, swipe, x: e.clientX, y: e.clientY, copy: { ...clip }, track: clip.track, moved: false, pointer: e.pointerId };
});
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
  if (far > 8) clearTimeout(holding);
  if (drag.swipe || (!drag.moved && far < (e.pointerType === 'touch' ? 8 : 4))) return;
  drag.moved = true;
  const { clip, kind } = drag, by = (e.clientX - drag.x) / zoom, now = drag.copy = { ...clip }, end = endOf(clip);
  if (kind === 'move') {
    now.start = Math.max(0, toSnap(clip.start + by));
    const over = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest('.strip')).find(Boolean), track = trackOf(over?.dataset.track);
    if (track && track.kind === trackOf(clip.track).kind) now.track = drag.track = track.id;
    else now.track = drag.track;
  } else if (kind === 'right') {
    let to = Math.max(clip.start + 1, toSnap(end + by));
    if (clip.sound) to = Math.min(to, clip.start + (sounds.get(clip.sound).length / SR - clip.skip) / stepSeconds());
    trimEnd(now, to);
  } else {
    let from = Math.max(0, Math.min(Math.ceil(end) - 1, toSnap(clip.start + by)));
    if (clip.sound) from = Math.max(from, Math.ceil(clip.start - clip.skip / stepSeconds() - 1e-6));
    trimStart(now, from - clip.start);
  }
  const box = document.querySelector(`.clip[data-id="${clip.id}"]`), lane = document.querySelector(`[data-track="${now.track}"] .lane`);
  if (box.parentNode !== lane) lane.append(box);
  box.classList.add('moving');
  Object.assign(box.style, { left: now.start * zoom + 'px', width: Math.max(4, lengthOf(now) * zoom) + 'px' });
  if (kind !== 'move') drawClip(box.querySelector('canvas'), now, trackOf(now.track), lengthOf(now));
});
function drop(e, cancel) {
  clearTimeout(holding);
  if (!drag || e.pointerId !== drag.pointer) return;
  if (cancel && drag.swipe) { drag = null; return; }
  const { clip, copy, moved } = drag;
  drag = null;
  picked = { track: clip.track, clip: clip.id };
  if (!moved || cancel) { refresh(); joinLoop(); if (!cancel) did('clip'); return; }
  edit(() => { Object.assign(clip, copy); clearSpace(clip); picked.track = clip.track; });
  joinLoop();
}
addEventListener('pointerup', (e) => drop(e));
addEventListener('pointercancel', (e) => drop(e, true));

/* ---------- The menu on a clip ---------- */
// Right-click a clip, or hold a finger on it
function openMenu(clip, x, y) {
  closeMenu();
  if (recording || !clipOf(clip.id)) return;
  picked = { track: clip.track, clip: clip.id };
  refresh();
  const track = trackOf(clip.track), next = nextOnLine(clip), below = song.tracks[song.tracks.indexOf(track) + 1], menu = make('div', 'dots-list clip-menu');
  const canJoin = below && (below.kind === track.kind || (clip.notes && track.kind !== 'drums' && !['drums', 'audio'].includes(below.kind)));
  menu.id = 'clip-menu';
  let pressed = false;
  menu.addEventListener('pointerdown', () => { pressed = true; });
  const item = (text, work, ready = true, why = '') => {
    const button = make('button', '', text);
    button.disabled = !ready;
    if (!ready) button.append(make('small', '', why));
    // Letting go after holding can land on the menu, so only a fresh press counts
    button.onclick = (e) => { if (e.detail && !pressed) return; closeMenu(); work(); };
    menu.append(button);
  };
  if (clip.notes) item('Change instrument', () => chooseInstrument(clip.id, track.kind));
  item(loopClip ? 'Stop looping' : 'Loop this part', () => $('clip-loop').click());
  item('Duplicate', duplicate);
  item('Merge with next section', () => mergeNext(clip.id), !!next, 'Nothing after it on this line');
  item(canJoin ? `Merge into ${below.name}` : 'Merge into the line below', () => mergeBelow(clip.id), !!canJoin, below ? `${below.name} plays a different kind of part` : 'This is the last line');
  item('Delete', remove);
  menu.lastChild.className = 'danger';
  document.body.append(menu);
  const box = menu.getBoundingClientRect();
  Object.assign(menu.style, { left: Math.max(8, Math.min(x, innerWidth - box.width - 8)) + 'px', top: Math.max(8, Math.min(y, innerHeight - box.height - 8)) + 'px' });
  if (navigator.vibrate) navigator.vibrate(12);
  menu.querySelector('button:enabled').focus({ preventScroll: true });
}
function closeMenu() { $('clip-menu')?.remove(); }
$('tracks').addEventListener('contextmenu', (e) => {
  const box = e.target.closest('.clip');
  if (!box) return;
  e.preventDefault();
  if ($('clip-menu')) return;              // holding a finger already opened it
  clearTimeout(holding);
  drag = null;
  const place = box.getBoundingClientRect(), keyboard = !e.clientX && !e.clientY;
  openMenu(clipOf(box.dataset.id), keyboard ? place.left + 20 : e.clientX, keyboard ? place.top + 20 : e.clientY);
});
addEventListener('pointerdown', (e) => { if (!e.target.closest('#clip-menu')) closeMenu(); }, true);
for (const type of ['wheel', 'touchmove']) $('timeline').addEventListener(type, closeMenu, { passive: true });
addEventListener('hashchange', closeMenu);

let chooseInstrument = () => {};           // opens the window of sounds
export function setChooser(open) { chooseInstrument = open; }
// Gives one clip its own sound, or takes it away again
export function setInstrument(id, choice) {
  const clip = clipOf(id);
  if (!clip) return;
  edit(() => {
    if (choice) Object.assign(clip, { layers: structuredClone(choice.layers), instrument: choice.name });
    else { delete clip.layers; delete clip.instrument; }
  });
  say(choice ? `This section now plays ${choice.name}. The rest of the track stays the same.` : 'This section sounds like the rest of its track again.');
}

const nextOnLine = (clip) => song.clips.filter((c) => c !== clip && c.track === clip.track && c.start >= endOf(clip) - 1e-6 && !c.sound === !clip.sound).sort((a, b) => a.start - b.start)[0];
// Every note a clip plays, with repeats written out, counted from the start of the song
function writtenOut(clip) {
  const notes = [];
  for (let at = 0; at < clip.length; at++) for (const n of clip.notes) {
    if (n.at === wrap(at + clip.skip, clip.size)) notes.push({ row: n.row, at: clip.start + at, len: Math.min(n.len, clip.length - at) });
  }
  return notes;
}
// Turns several clips into one that covers them all. The first one's name and sound are kept.
function combine(clips) {
  const start = Math.min(...clips.map((c) => c.start)), end = Math.max(...clips.map(endOf)), first = clips[0];
  song.clips = song.clips.filter((c) => !clips.includes(c));
  const whole = { id: newId(), track: first.track, start };
  if (first.sound) {
    const sound = new Float32Array(Math.ceil((end - start) * stepSeconds() * SR)), id = newId();
    for (const c of clips) {
      const from = Math.round(c.skip * SR), into = Math.round((c.start - start) * stepSeconds() * SR);
      const part = (sounds.get(c.sound) ?? new Float32Array(0)).subarray(from, from + Math.round(c.seconds * SR));
      part.forEach((v, i) => { if (into + i < sound.length) sound[into + i] = Math.max(-1, Math.min(1, sound[into + i] + v)); });
    }
    sounds.set(id, sound);
    Object.assign(whole, { sound: id, skip: 0, seconds: sound.length / SR });
  } else {
    const seen = new Set(), notes = clips.flatMap(writtenOut).filter((n) => !seen.has(`${n.row} ${n.at}`) && seen.add(`${n.row} ${n.at}`)).sort((a, b) => a.at - b.at);
    for (const n of notes) {               // a note can't run into the next one on its row
      const after = notes.find((m) => m.row === n.row && m.at > n.at);
      if (after) n.len = Math.min(n.len, after.at - n.at);
    }
    for (const n of notes) n.at -= start;
    const length = end - start;
    Object.assign(whole, { size: length, skip: 0, length, notes, label: first.label });
    if (first.layers) Object.assign(whole, { layers: first.layers, instrument: first.instrument });
  }
  song.clips.push(whole);
  picked = { track: whole.track, clip: whole.id };
  return whole;
}
function mergeNext(id) {
  const clip = clipOf(id), next = clip && nextOnLine(clip);
  if (!next) return;
  edit(() => combine([clip, next]));
  say('Merged into one section. Undo takes them apart again.');
}
// Moves a clip to the track below. If something's already there, both play together as one section.
function mergeBelow(id) {
  const clip = clipOf(id), track = trackOf(clip.track), below = song.tracks[song.tracks.indexOf(track) + 1];
  edit(() => {
    const shift = track.kind === below.kind ? 0 : track.kind === 'bass' ? -5 : 5, rows = ROWS[below.kind];
    // Bass and melody rows start an octave apart. Keep the same pitch, or the nearest octave that fits.
    if (shift) for (const n of clip.notes) { n.row += shift; while (n.row < 0) n.row += 5; while (n.row >= rows) n.row -= 5; }
    const there = song.clips.filter((c) => c.track === below.id && !c.sound === !clip.sound && c.start < endOf(clip) - 1e-6 && endOf(c) > clip.start + 1e-6);
    clip.track = below.id;
    if (there.length) combine([...there, clip]);
    else picked = { track: below.id, clip: clip.id };
  });
  say(`Merged into ${below.name}.`);
}

function newClip(track, at) {
  edit(() => { picked = { track: track.id, clip: addClip(track, freeSpot(track.id, Math.floor(at / BAR) * BAR, BAR)).id }; });
  say('Tap the squares to add notes.');
}
// Click an empty space to move the playhead there, or double click to add a clip.
// Clicks are counted here because each one redraws the tracks, which stops a normal double click.
$('tracks').addEventListener('click', (e) => {
  const lane = e.target.closest('.lane');
  if (!lane || e.target.closest('.clip') || recording) return;
  const at = (e.clientX - lane.getBoundingClientRect().left) / zoom, track = trackOf(lane.parentNode.dataset.track);
  if (e.detail === 2 && track.kind !== 'audio') return newClip(track, at);
  picked = { track: track.id, clip: null };
  movePlayhead(toSnap(at));
  refresh();
});

// Drag along the top of the ruler to set the loop. Click the ruler to move the playhead.
$('ruler').addEventListener('pointerdown', (e) => {
  if (e.button || recording) return;
  const ruler = $('ruler'), place = (x) => Math.max(0, (x - ruler.getBoundingClientRect().left) / zoom), from = place(e.clientX);
  if (e.clientY - ruler.getBoundingClientRect().top > 16) return movePlayhead(toSnap(from));
  ruler.setPointerCapture(e.pointerId);
  const before = snapshot();
  let moved = false;
  ruler.onpointermove = (m) => {
    if (!moved && Math.abs(m.clientX - e.clientX) < 4) return;
    moved = true;
    const to = place(m.clientX), a = Math.floor(Math.min(from, to) / BAR) * BAR, b = Math.max(a + BAR, Math.ceil(Math.max(from, to) / BAR) * BAR);
    song.loop = { on: true, from: a, to: b };
    showTracks();
    showTransport();
  };
  ruler.onpointerup = ruler.onpointercancel = () => {
    ruler.onpointermove = ruler.onpointerup = ruler.onpointercancel = null;
    if (moved) { undo.push(before); redo.length = 0; showTransport(); changed(); }
  };
});

/* ---------- Note editor ---------- */
let cursor = { row: 0, at: 0 }, rollDrag = null, onNote = false;
let view = 'notes';                        // which half of the panel is showing: 'notes' or 'sounds'
function showRoll() {
  const clip = pickedClip(), track = trackOf(picked.track);
  $('panel').hidden = !track;
  if ($('panel').hidden) return;
  const { kind } = track, notes = !!clip?.notes, changing = view === 'effects' || (kind === 'audio' && !clip), sounding = kind !== 'audio' && !changing && (view === 'sounds' || !clip);
  $('panel').className = 'panel ' + kind;
  $('panel-title').textContent = sounding || changing || !clip ? track.name : `${track.name}, ${clip.label ? clip.label.toLowerCase() : 'bar ' + (Math.floor(clip.start / BAR) + 1)}`;
  $('tab-notes').textContent = kind === 'audio' ? 'Clip' : 'Notes';
  $('tab-sounds').hidden = kind === 'audio';
  $('tab-effects').setAttribute('aria-pressed', changing);
  $('tab-notes').setAttribute('aria-pressed', !sounding && !changing);
  $('tab-notes').disabled = !clip;
  $('tab-sounds').setAttribute('aria-pressed', sounding);
  for (const id of ['write-clip', 'pattern-label', 'size-label', 'roll-box']) $(id).hidden = !notes || sounding || changing;
  for (const id of ['duplicate', 'split', 'delete']) $(id).hidden = !clip || sounding || changing;
  $('clip-loop').hidden = !clip;
  $('repeat-label').hidden = !notes || sounding || changing;
  for (const id of ['layers', 'layer-auto', 'layer-plain']) $(id).hidden = !sounding;
  for (const id of ['effects', 'add-effect', 'plug-upload', 'plug-example']) $(id).hidden = !changing;
  $('panel-hint').textContent = changing ? 'Effects change the whole track, from left to right.' : sounding ? 'Sounds in the same list play together on every note.' : !notes ? 'Drag the clip\'s edges to trim it.'
    : kind === 'drums' ? 'Tap to add or remove a hit.' : 'Tap to add or remove a note. Drag its end to hold it longer.';
  $('panel-volume').value = track.volume;
  if (changing) return showEffects(track);
  if (sounding) return showLayers(track);
  if (!notes) return;
  $('size').value = clip.size;
  const times = clip.length / clip.size;
  $('repeat').value = [...$('repeat').options].some((o) => +o.value === times) ? times : '';
  const names = kind === 'drums' ? GENRES.map((g) => g.name) : kind === 'bass' ? BASS_STYLES : MELODY_STYLES;
  $('pattern').replaceChildren(...names.map((n, i) => new Option(n, i)));
  $('pattern').value = clip.pattern ?? (track.role === 'chords' ? MELODY_STYLES.length - 1 : song.style[kind]);
  const rows = ROWS[kind], tall = kind === 'drums' ? 34 : 20;
  $('roll').style.cssText = `--rows:${rows};--tall:${tall}px;--size:${clip.size}`;
  $('keys').style.cssText = `--tall:${tall}px`;
  $('keys').replaceChildren(...Array.from({ length: rows }, (_, i) => {
    const row = rows - 1 - i, key = make('button', '', rowName(kind, row, song.mood));
    key.tabIndex = -1;
    key.onpointerdown = () => playRow(kind, row, playedBy(track, clip));
    return key;
  }));
  for (const el of [...$('roll').querySelectorAll('.note')]) el.remove();
  for (const n of clip.notes) {
    const el = make('div', 'note');
    el.note = n;
    placeNote(el, n, clip, rows);
    el.append(make('i'));
    $('roll').append(el);
  }
  placeCursor();
}
// Everything a layer can play: the band, then ready-made sounds, then your own
function soundGroups() {
  const groups = [['Your band', [0, 1, 2, 3, 4, 5]]];
  PRESETS.forEach((names, slot) => groups.push([['Kicks', 'Snares', 'Hi-hats', 'Extras', 'Basses', 'Melodies'][slot], names.map((_, i) => `preset:${slot}:${i}`)]));
  if (kit.patches.length) groups.push(['DX7 sounds', kit.patches.map((p) => `dx7:${p.id}:${MELODY}`)]);
  if (kit.sounds.length) groups.push(['Your sounds', kit.sounds.flatMap((s) => [`own:${s.id}:${EXTRA}`, `growl:${s.id}:${BASS}`])]);
  return groups;
}
// The list of sounds on a track, or on each row of a drums track
function showLayers(track) {
  const groups = track.kind === 'drums' ? [0, 1, 2, 3] : [track.kind === 'bass' ? 0 : 5];
  const change = (row, work) => {
    edit(() => {
      track.layers = structuredClone(track.layers ?? plain(track));
      track.autoLayers = false;
      work(layersOf(track, row));
    });
    did('layers');
    if (!playing) playRow(track.kind, row, track);
  };
  $('layers').replaceChildren(...groups.map((row) => {
    const group = make('div', 'layer-group'), top = make('div', 'layer-top'), list = layersOf(track, row);
    const name = track.kind === 'drums' ? nameOf(row) : track.name, listen = make('button', 'pill', 'Play');
    listen.setAttribute('aria-label', `Play ${name} with its layers`);
    listen.onclick = () => playRow(track.kind, row, track);
    top.append(make('h4', '', name), listen);
    group.append(top);
    list.forEach((l, i) => {
      const line = make('div', 'layer'), id = `layer-${row}-${i}-`, about = `layer ${i + 1} of ${name}`;
      const control = (el, key, label) => {
        el.dataset.id = id + key;
        el.setAttribute('aria-label', `${label}, ${about}`);
        el.onchange = () => {
          const value = key === 'from' && !/^\d$/.test(el.value) ? el.value : +el.value;
          change(row, (all) => { all[i][key] = value; });
        };
        return el;
      };
      const from = make('select'), octave = make('select');
      from.append(...soundGroups().map(([label, refs]) => {
        const group = make('optgroup');
        group.label = label;
        group.append(...refs.map((ref) => new Option(typeof ref === 'number' && isOff(ref) ? `${soundName(ref)} (not used)` : soundName(ref), ref)));
        return group;
      }));
      octave.append(...[[2, '2 octaves up'], [1, '1 octave up'], [0, 'Same pitch'], [-1, '1 octave down'], [-2, '2 octaves down']].map(([v, n]) => new Option(n, v)));
      const slider = (min) => Object.assign(make('input'), { type: 'range', min, max: 1, step: 0.05 });
      const volume = make('label', '', 'Volume'), side = make('label', '', 'Left/right'), loud = slider(0), pan = slider(-1);
      from.value = l.from; octave.value = l.octave; loud.value = l.volume; pan.value = l.pan;
      volume.append(control(loud, 'volume', 'Volume'));
      side.append(control(pan, 'pan', 'Left or right'));
      const off = make('button', 'mini', '×');
      off.title = 'Remove this sound';
      off.disabled = list.length === 1;
      off.setAttribute('aria-label', `Remove ${about}`);
      off.onclick = () => change(row, (all) => all.splice(i, 1));
      line.append(control(from, 'from', 'Sound'), control(octave, 'octave', 'Pitch'), volume, side, off);
      group.append(line);
    });
    const more = make('button', 'pill', '+ Add a layer');
    more.dataset.id = `layer-${row}-more`;
    more.disabled = list.length >= MOST_LAYERS;
    more.onclick = () => change(row, (all) => {
      const unused = [3, MELODY, BASS, 0, 1, 2].find((k) => !all.some((l) => l.from === k)) ?? 3;
      all.push(layer(unused, 0.5, 0, all.length % 2 ? 0.3 : -0.3));
    });
    group.append(more);
    return group;
  }));
}
// The effects on a track, each with its knobs
function showEffects(track) {
  const groups = [['Built in', [...plugs.values()].filter((p) => !p.own)], ['Your plug-ins', [...plugs.values()].filter((p) => p.own)]].filter(([, list]) => list.length);
  $('add-effect').replaceChildren(new Option('+ Add an effect', ''), ...groups.map(([label, list]) => {
    const group = make('optgroup');
    group.label = label;
    group.append(...list.map((p) => new Option(p.name, p.id)));
    return group;
  }));
  const list = track.effects ?? [];
  $('effects').replaceChildren(...list.map((effect, i) => {
    const plug = plugs.get(effect.id), card = make('div', effect.off ? 'effect off' : 'effect'), top = make('div', 'layer-top'), on = make('input'), name = make('label', 'effect-name'), off = make('button', 'mini', '×');
    Object.assign(on, { type: 'checkbox', checked: !effect.off, onchange: () => edit(() => { effect.off = !on.checked; }) });
    on.dataset.id = `effect-${i}-on`;
    name.append(on, plug?.name ?? 'Missing plug-in');
    off.title = 'Remove this effect';
    off.setAttribute('aria-label', `Remove ${plug?.name ?? 'this effect'}`);
    off.onclick = () => edit(() => { track.effects.splice(i, 1); });
    top.append(name, off);
    card.append(top);
    for (const k of plug?.knobs ?? []) {
      const label = make('label', 'knob', k.name), slider = make('input');
      Object.assign(slider, { type: 'range', min: k.min, max: k.max, step: (k.max - k.min) / 100, value: effect.knobs[k.id] ?? k.start });
      slider.dataset.id = `effect-${i}-${k.id}`;
      slider.setAttribute('aria-label', `${k.name} of ${plug.name}`);
      let before;
      slider.oninput = () => { before ??= snapshot(); effect.knobs[k.id] = +slider.value; playing?.mix.set(); };
      slider.onchange = () => { if (before) { undo.push(before); redo.length = 0; before = null; } showTransport(); changed(); };
      label.append(slider);
      card.append(label);
    }
    if (!plug) card.append(make('p', 'hint', 'Its file was removed. Upload it again to use it.'));
    else if (plug.own) {
      const forget = make('button', 'where', 'Delete this plug-in');
      forget.onclick = async () => { if (confirm(`Delete the ${plug.name} plug-in from this device? Projects that use it will play without it.`)) { await removePlug(plug.id); edit(() => { track.effects.splice(i, 1); }); } };
      card.append(forget);
    }
    return card;
  }), ...(list.length ? [] : [make('p', 'hint', 'No effects yet. Add an echo to a melody, or make your voice sound like a robot.')]));
}
async function uploadPlug(file) {
  if (/\.(vst3?|dll|component|clap|aaxplugin|exe|dmg|pkg|zip)$/i.test(file.name)) throw new Error('VST and AU plug-ins are programs for Windows or Mac, so they can\'t run in a web page. Dsynth plug-ins end in .js.');
  if (/\.syx$/i.test(file.name)) throw new Error('That\'s a DX7 sound. Press Add track, then DX7 sounds, to upload it.');
  say('Trying out the plug-in…');
  const { plug, replaced } = await addPlug(file), track = trackOf(picked.track);
  edit(() => {
    if (replaced) for (const t of song.tracks) for (const e of t.effects ?? []) if (e.id === replaced) e.id = plug.id;
    if (track && !track.effects?.some((e) => e.id === plug.id)) (track.effects ??= []).push({ id: plug.id, knobs: startKnobs(plug.id) });
  });
  say(replaced ? `${plug.name} is updated.` : `${plug.name} is ready, and it's on ${track?.name ?? 'the list'} now.`);
}
plugsReady().then(() => { if (!$('panel').hidden) showRoll(); playing?.mix.set(); }).catch(() => {});

function placeNote(el, n, clip, rows) {
  Object.assign(el.style, { left: n.at / clip.size * 100 + '%', width: n.len / clip.size * 100 + '%', top: `calc(var(--tall) * ${rows - 1 - n.row})` });
}
function placeCursor() {
  const clip = pickedClip(), { kind } = trackOf(picked.track);
  cursor = { row: Math.min(cursor.row, ROWS[kind] - 1), at: Math.min(cursor.at, clip.size - 1) };
  Object.assign($('cursor').style, { left: cursor.at / clip.size * 100 + '%', width: 100 / clip.size + '%', top: `calc(var(--tall) * ${ROWS[kind] - 1 - cursor.row})` });
  const here = clip.notes.some((n) => n.row === cursor.row && n.at === cursor.at);
  $('roll').setAttribute('aria-label', `Note editor. ${rowName(kind, cursor.row, song.mood)}, step ${cursor.at + 1}, ${here ? 'on' : 'off'}. Arrow keys move, Enter adds or removes.`);
}
function cellAt(e) {
  const clip = pickedClip(), { kind } = trackOf(picked.track), box = $('roll').getBoundingClientRect();
  return { at: Math.min(clip.size - 1, Math.max(0, Math.floor((e.clientX - box.left) / box.width * clip.size))),
    row: ROWS[kind] - 1 - Math.min(ROWS[kind] - 1, Math.max(0, Math.floor((e.clientY - box.top) / box.height * ROWS[kind]))) };
}
// Adds a note, or removes the one there. Two notes on one row can't overlap, so the earlier one is shortened.
function toggleNote(clip, kind, { row, at }) {
  did('note');
  const there = clip.notes.findIndex((n) => n.row === row && n.at <= at && n.at + n.len > at);
  if (there >= 0) { clip.notes.splice(there, 1); return null; }
  const next = Math.min(clip.size, ...clip.notes.filter((n) => n.row === row && n.at > at).map((n) => n.at));
  const note = { row, at, len: kind === 'drums' ? 1 : Math.min(lastLength, next - at) };
  clip.notes.push(note);
  if (!playing) playRow(kind, row, playedBy(trackOf(clip.track), clip));
  return note;
}
function tidyNote(clip, note) {
  clip.notes = clip.notes.filter((n) => n === note || n.row !== note.row || n.at !== note.at);
  for (const n of clip.notes) {
    if (n === note || n.row !== note.row) continue;
    if (n.at < note.at) n.len = Math.min(n.len, note.at - n.at);
    else note.len = Math.min(note.len, n.at - note.at);
  }
}
$('roll').addEventListener('pointerdown', (e) => {
  if (e.button || recording) return;
  const el = e.target.closest('.note');
  onNote = !!el;
  if (!el && e.pointerType === 'touch') return;       // touch adds on click, so swiping can still scroll
  e.preventDefault();
  $('roll').setPointerCapture(e.pointerId);
  const clip = pickedClip(), { kind } = trackOf(picked.track), cell = cellAt(e);
  cursor = cell;
  if (el) rollDrag = { el, note: el.note, copy: { ...el.note }, cell, edge: e.target.tagName === 'I' && kind !== 'drums', x: e.clientX, y: e.clientY };
  else {
    let note;
    edit(() => { note = toggleNote(clip, kind, cell); });
    const fresh = [...$('roll').querySelectorAll('.note')].find((n) => n.note === note);
    if (fresh && kind !== 'drums') rollDrag = { el: fresh, note, copy: { ...note }, cell, edge: true, x: e.clientX, y: e.clientY, fresh: true };
  }
});
$('roll').addEventListener('pointermove', (e) => {
  const d = rollDrag;
  if (!d || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5)) return;
  const clip = pickedClip(), { kind } = trackOf(picked.track), cell = cellAt(e);
  d.moved = true;
  if (d.edge) d.copy.len = Math.max(1, cell.at - d.note.at + 1);
  else {
    const row = d.note.row + cell.row - d.cell.row;
    if (row !== d.copy.row && row >= 0 && row < ROWS[kind] && !playing) playRow(kind, row, playedBy(trackOf(picked.track), clip));
    d.copy.row = Math.min(ROWS[kind] - 1, Math.max(0, row));
    d.copy.at = Math.min(clip.size - d.note.len, Math.max(0, d.note.at + cell.at - d.cell.at));
  }
  placeNote(d.el, d.copy, clip, ROWS[kind]);
});
$('roll').addEventListener('pointerup', () => {
  const d = rollDrag, clip = pickedClip();
  rollDrag = null;
  if (!d || (d.fresh && !d.moved)) return;
  const change = () => { Object.assign(d.note, d.copy); tidyNote(clip, d.note); lastLength = d.edge ? d.note.len : lastLength; };
  if (!d.moved) { edit(() => { clip.notes.splice(clip.notes.indexOf(d.note), 1); }); did('note'); }
  else if (d.fresh) { change(); refresh(); changed(); }   // part of the same edit that added it
  else edit(change);
});
$('roll').addEventListener('pointercancel', () => { rollDrag = null; showRoll(); });
$('roll').addEventListener('click', (e) => {
  if (e.pointerType !== 'touch' || onNote || recording) return;
  cursor = cellAt(e);
  edit(() => toggleNote(pickedClip(), trackOf(picked.track).kind, cursor));
});
$('roll').addEventListener('keydown', (e) => {
  const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
  if (move) {
    cursor = { row: Math.max(0, cursor.row + move[0]), at: Math.max(0, cursor.at + move[1]) };
    placeCursor();
  } else if (e.key === 'Enter' && !recording) edit(() => toggleNote(pickedClip(), trackOf(picked.track).kind, cursor));
  else return;
  e.preventDefault();
  e.stopPropagation();
});

/* ---------- Buttons and keys ---------- */
const attempt = (work) => () => Promise.resolve().then(work).catch((e) => say(
  e.name === 'NotAllowedError' ? 'The browser blocked the microphone. Allow it for this page, then try again.'
    : e.name === 'NotFoundError' ? 'No microphone was found.' : e.message, true));
const togglePlay = () => { if (recording) finishRecording(); else (playing ? stop() : play()); };
const withClip = (work) => () => { const clip = pickedClip(); if (clip && !recording) work(clip); };

const duplicate = withClip((clip) => edit(() => {
  const copy = { ...structuredClone(clip), id: newId() };
  copy.start = freeSpot(clip.track, Math.ceil(endOf(clip) - 1e-6), Math.ceil(lengthOf(clip) - 1e-6));
  song.clips.push(copy);
  picked.clip = copy.id;
}));
const split = withClip((clip) => {
  const at = Math.floor(position());
  if (at <= clip.start || at >= endOf(clip)) return say('Move the playhead inside the clip first. Click the numbers above the tracks.', true);
  edit(() => { picked.clip = splitAt(clip, at).id; });
});
const remove = withClip((clip) => { edit(() => { song.clips.splice(song.clips.indexOf(clip), 1); }); did('delete'); });

$('play').onclick = togglePlay;
export const startVoice = attempt(recordVoice);
$('rec-voice').onclick = startVoice;
$('rec-notes').onclick = attempt(recordNotes);
$('back').onclick = () => { if (!recording) { movePlayhead(0); $('timeline').scrollLeft = 0; } };
$('undo').onclick = () => step(undo, redo);
$('redo').onclick = () => step(redo, undo);
$('loop').onclick = () => {
  if (loopClip) { loopClip = false; refresh(); }
  else edit(() => { song.loop.on = !song.loop.on; });
};
$('clip-loop').onclick = withClip(() => {
  loopClip = !loopClip;
  refresh();
  if (!loopClip) return say('Loop is off. The song plays on from here.');
  if (playing) joinLoop(); else play();
  say('Looping this part. Change the notes while it plays, and press Loop again to stop.');
});
// Repeats the clip along the timeline, as far as the next clip on its track
$('repeat').onchange = withClip((clip) => {
  const wanted = +$('repeat').value * clip.size;
  if (!wanted) return;
  const next = Math.min(Infinity, ...song.clips.filter((c) => c !== clip && c.track === clip.track && c.start >= endOf(clip) - 1e-6).map((c) => c.start));
  const room = next - clip.start, short = wanted > room;
  edit(() => { clip.length = Math.min(wanted, room); });
  say(short ? 'It repeats as far as the next clip on this track. Move or delete that one to go further.' : `Now it plays ${$('repeat').value === '1' ? 'once' : $('repeat').value + ' times'} in a row.`);
});
$('tempo').onchange = () => edit(() => { song.tempo = Math.min(200, Math.max(50, Math.round(+$('tempo').value) || song.tempo)); song.style.own.tempo = true; });
$('mood').append(...Object.keys(MOODS).map((m) => new Option(m)));
$('mood').onchange = () => edit(() => { song.mood = $('mood').value; song.style.own.mood = true; did('mood'); });
// Names the settings a new song kept, such as ' with your mood and feel'
function kept() {
  const names = [['tempo', 'BPM'], ['mood', 'mood'], ['swing', 'feel']].filter(([key]) => song.style.own[key]).map(([, name]) => name);
  return names.length ? ` with your ${listOf(names)}` : '';
}
const listOf = (words) => words.join(', ').replace(/, ([^,]*)$/, ' and $1');
$('write-song').onclick = () => {
  if (recording) return;
  let result;
  edit(() => { result = generate(song.style.parts); });
  if (!result.made.length) return say('Those instruments are turned off, so there was nothing to generate. Choose sounds for them on the Sounds page.', true);
  const { made, fitted } = result, { name } = GENRES[song.style.genre];
  openWriter(false);
  did('write');
  movePlayhead(0);
  say(fitted ? `Generated ${name} ${listOf(made)} to fit the rest of your song. Press Undo to go back.`
    : `Generated ${name} ${listOf(made)}${kept()}. Drag the clips around, or press Undo to go back.`);
  if (!playing) play();
};
for (const kind of PARTS) $(`make-${kind}`).onchange = () => {
  song.style.parts = PARTS.filter((k) => $(`make-${k}`).checked);
  showTransport();
  changed();
};
$('save').onclick = attempt(saveSong);
$('master-preset').append(...MASTERS.map((m, i) => new Option(m.name, i)));
const setMaster = (key, value) => { song.master[key] = value; master?.set(); showTransport(); changed(); };
$('master-preset').onchange = () => { setMaster('preset', +$('master-preset').value); say(`The whole song now sounds ${MASTERS[song.master.preset].name.toLowerCase()}.`); };
$('master-volume').oninput = () => setMaster('volume', +$('master-volume').value);
$('panel-delete').onclick = () => edit(() => removeTrack(trackOf(picked.track)));
$('panel-volume').oninput = () => { trackOf(picked.track).volume = +$('panel-volume').value; playing?.mix.set(); };
$('panel-volume').onchange = () => { showTracks(); changed(); };
// The four knobs on a Dsynth Go: how loud the drums, bass, chords and melody are
export function turnKnob(knob, level) {
  const tracks = song.tracks.filter((t) => (t.role === 'chords' ? 'chords' : t.kind) === PARTS[knob]);
  if (!tracks.length) return;
  for (const t of tracks) t.volume = level;
  playing?.mix.set();
  if (!$('page-timeline').hidden) { showTracks(); say(`${KINDS[PARTS[knob]] ?? 'Chords'}: ${Math.round(level * 100)}%`); }
  changed();
}
$('close-panel').onclick = () => { picked = { track: null, clip: null }; refresh(); };
export function openWriter(on = $('writer').hidden) { $('writer').hidden = !on; $('open-writer').setAttribute('aria-expanded', on); }
$('open-writer').onclick = $('drop-write').onclick = () => openWriter();
$('close-writer').onclick = () => openWriter(false);
$('drop-file').onclick = () => $('import').click();
$('duplicate').onclick = duplicate;
$('split').onclick = split;
$('delete').onclick = remove;
$('write-clip').onclick = withClip((clip) => {
  let count;
  edit(() => { count = writeClip(clip, +$('pattern').value); });
  say(count > 1 ? `Generated. The other ${clip.label.toLowerCase()} clips on this track match it.` : 'Generated to fit the parts around it.');
});
$('tab-notes').onclick = () => { view = 'notes'; showRoll(); };
$('tab-sounds').onclick = () => { view = 'sounds'; showRoll(); };
$('tab-effects').onclick = () => { view = 'effects'; showRoll(); };
$('add-effect').onchange = () => {
  const id = $('add-effect').value, track = trackOf(picked.track);
  if (id) edit(() => { (track.effects ??= []).push({ id, knobs: startKnobs(id) }); });
};
$('plug-upload').onclick = () => $('plug-file').click();
$('plug-file').onchange = () => { const file = $('plug-file').files[0]; $('plug-file').value = ''; if (file) attempt(() => uploadPlug(file))(); };
$('layer-auto').onclick = () => edit(() => layerForMe(trackOf(picked.track)));
$('layer-plain').onclick = () => edit(() => layerForMe(trackOf(picked.track), false));

$('genre-style').append(...GENRES.map((g, i) => new Option(g.name, i)));
$('drums-style').append(...GENRES.map((g, i) => new Option(g.name, i)));
$('bass-style').append(...BASS_STYLES.map((n, i) => new Option(n, i)));
$('chords-style').append(...CHORD_STYLES.map((n, i) => new Option(n, i)));
$('melody-style').append(...MELODY_STYLES.map((n, i) => new Option(n, i)).filter((o) => o.text !== 'Full chords'));   // those are their own part
$('genre-style').onchange = () => {        // picks the patterns that usually go with the genre
  const i = +$('genre-style').value;
  Object.assign(song.style, { genre: i, drums: i, bass: GENRES[i].bass, melody: GENRES[i].melody });
  song.pump = GENRES[i].bass === GROWLS;
  showTransport();
  changed();
  say('Press the red Generate button to hear it. You can change the patterns first.');
};
for (const key of PARTS) $(`${key}-style`).onchange = () => { song.style[key] = +$(`${key}-style`).value; changed(); };
$('pump').onchange = () => { song.pump = $('pump').checked; changed(); };
$('layered').onchange = () => { song.style.layered = $('layered').checked; changed(); };
$('swing').onchange = () => {
  edit(() => { song.swing = +$('swing').value; song.style.own.swing = true; });
  say(song.swing ? 'Notes between the beats now play late, for a bouncy feel. New songs will keep this too.' : 'Every note now plays exactly on time. New songs will keep this too.');
};
$('match').onclick = () => {
  edit(() => { song.style.own = {}; matchGenre(); });
  say(`BPM, mood and feel now match ${GENRES[song.style.genre].name}.`);
};
$('size').onchange = withClip((clip) => edit(() => {
  const size = +$('size').value, whole = clip.length === clip.size;
  clip.notes = clip.notes.filter((n) => n.at < size);
  for (const n of clip.notes) n.len = Math.min(n.len, size - n.at);
  clip.size = size;
  clip.skip %= size;
  if (whole || clip.length < size) { clip.length = size; clearSpace(clip); }
}));
$('import').onchange = () => { const file = $('import').files[0]; $('import').value = ''; if (file && !recording) attempt(() => importFile(file))(); };

addEventListener('dragover', (e) => { if (!$('page-timeline').hidden) $('drop').classList.add('over'); });
for (const type of ['drop', 'dragleave']) addEventListener(type, () => $('drop').classList.remove('over'));
addEventListener('drop', (e) => {
  const file = e.dataTransfer.files[0], lane = e.target.closest?.('.lane, .drop');
  if ($('page-timeline').hidden || !file || recording) return;
  if (lane && !playing) movePlayhead(Math.max(0, toSnap((e.clientX - $('ruler').getBoundingClientRect().left) / zoom)));
  attempt(() => importFile(file))();
});
function setZoom(to) {
  const box = $('timeline'), middle = position();
  zoom = Math.min(30, Math.max(2, to));
  showTracks();
  showPlayhead(position());
  box.scrollLeft = Math.max(0, middle * zoom - (box.clientWidth - headWidth()) / 2);
}
$('zoom-in').onclick = () => setZoom(zoom * 1.4);
$('zoom-out').onclick = () => setZoom(zoom / 1.4);
let resizing;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(showTracks, 150); });

addEventListener('keydown', (e) => {
  const typing = e.target.matches('select, input:not([type=range], [type=checkbox])');
  if (typing || e.altKey || $('page-timeline').hidden) return;
  const key = e.key.toLowerCase(), track = trackOf(picked.track);
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') e.shiftKey ? step(redo, undo) : step(undo, redo);
    else if (key === 'y') step(redo, undo);
    else if (key === 'd' && picked.clip) duplicate();
    else return;
    return e.preventDefault();
  }
  if (key === ' ') {
    if (e.repeat || e.target.matches('button:focus-visible, a, [type=checkbox]:focus-visible')) return;
    document.activeElement.blur();
    togglePlay();
    e.preventDefault();
  } else if (key === 'delete' || key === 'backspace') remove();
  else if (key === 'escape') closeMenu();
  else if (key === 'enter' && e.target.matches('.clip')) { const clip = clipOf(e.target.dataset.id); picked = { track: clip.track, clip: clip.id }; refresh(); }
  else if (!e.repeat && 'asdfghjkl'.includes(key) && track && track.kind !== 'audio') {
    const row = 'asdfghjkl'.indexOf(key) + (track.kind === 'melody' ? 5 : 0);
    if (row < ROWS[track.kind]) playRow(track.kind, row, track);
  }
});

/* ---------- Opening a song ---------- */
// Opens a project's music, or an empty song with the usual three tracks
export function openSong(saved, onChange) {
  changed = () => {};
  if (playing) stop();
  undo.length = redo.length = 0;
  audioBuffers.clear();
  for (const key of Object.keys(song)) delete song[key];
  Object.assign(song, structuredClone(BLANK), saved);
  master?.set();
  song.style.own ??= {};
  song.style.chords ??= 0;                 // older songs had chords as part of layering, or as a melody
  song.style.parts ??= PARTS.filter((kind) => kind !== 'chords' || song.style.layered);
  if (song.style.melody === MELODY_STYLES.indexOf('Full chords')) song.style.melody = GENRES[song.style.genre].melody;
  if (song.clips.some((c) => c.label)) song.plan ??= GENRES[song.style.genre].sections;
  song.swing = { 0.22: 0.5, 0.3: 1 }[song.swing] ?? song.swing;   // how older songs stored it
  picked = { track: null, clip: null };
  playhead = 0;
  view = 'notes';
  changed = onChange;
}
// Draws everything, now that the page is showing
export function showTimeline() {
  refresh();
  $('timeline').scrollLeft = 0;
  openWriter(!song.tracks.length);
  say(song.clips.length ? 'Drag clips to move them, and drag their edges to repeat or shorten them. Pick one to change its notes or sounds.'
    : 'Press "Add track" to choose your own sounds.');
}
// Songs from before the timeline had four one-bar parts of 16 rows by 16 steps
export function fromParts({ parts, tempo, mood, repeat }) {
  Object.assign(song, structuredClone(BLANK));
  const tracks = ['drums', 'bass', 'melody'].map(addTrack);
  let start = 0;
  for (const part of parts) {
    const pattern = [...part].map(Number);
    if (!pattern.includes(1)) continue;
    for (const track of tracks) {
      const [from, to, up] = { drums: [0, 4, 0], bass: [4, 9, 0], melody: [9, 16, 5] }[track.kind], notes = [];
      for (let row = from; row < to; row++) for (let at = 0; at < BAR; at++) if (pattern[row * BAR + at]) notes.push({ row: row - from + up, at, len: 1 });
      if (notes.length) addClip(track, start, BAR, notes).length = BAR * repeat;
    }
    start += BAR * repeat;
  }
  return { ...structuredClone(song), tempo, mood };
}
/* ---------- For the window of sounds ---------- */
// Adds a track that plays the chosen sounds: { kind, name, layers }
export function newTrack({ kind, name, layers = null }) {
  edit(() => {
    const track = addTrack(kind), same = song.tracks.filter((t) => t.name.replace(/ \d+$/, '') === name).length;
    Object.assign(track, { name: same ? `${name} ${same + 1}` : name, layers });
    picked = { track: track.id, clip: null };
  });
  $('timeline').scrollTop = $('timeline').scrollHeight;
  say(kind === 'audio' ? 'Added. Press the red Voice button to record.' : 'Added. Press + on the track to make a clip, then tap in some notes or press "Generate" to have them made for you.');
}
// Puts one of your own sounds on the timeline, as it is
export function placeSound({ name, source }) {
  edit(() => {
    const track = addTrack('audio');
    track.name = name;
    addAudio(source, track, Math.floor(playhead));
  });
  say('Added. Drag it to move it.');
}
// Plays a few notes, so you can hear a sound before adding it
let trying = null;
export function tryOut({ kind, layers }) {
  hushTry();
  wake();
  trying = speaker.createGain();
  trying.connect(master);
  const now = speaker.currentTime + 0.05, tune = kind === 'drums' ? [[0, 0], [2, 0.2], [1, 0.4], [2, 0.6], [0, 0.8], [3, 1], [1, 1.2]]
    : (kind === 'bass' ? [0, 0, 3, 5] : [5, 7, 8, 10]).map((row, i) => [row, i * 0.3]);
  for (const [row, at] of tune) fireNote(speaker, trying, { kind, layers }, row, 0.28, now + at);
}
export function hushTry() {
  if (!trying) return;
  const old = trying;
  trying = null;
  old.gain.setTargetAtTime(0, speaker.currentTime, 0.01);
  setTimeout(() => old.disconnect(), 100);
}
// One of your own sounds was removed, so tracks that used it go back to the band
export function dropSound(id) {
  const fix = (l) => { if (typeof l.from === 'string' && l.from.split(':')[1] === id && !l.from.startsWith('preset')) l.from = slotOf(l.from); };
  for (const t of [...song.tracks, ...song.clips]) (t.layers ?? []).flat().forEach(fix);
}

// Only the recordings the song or Undo still needs
export function soundsInUse() {
  const used = new Set([song, ...undo, ...redo].flatMap((s) => s.clips.map((c) => c.sound)).filter(Boolean));
  return new Map([...sounds].filter(([id]) => used.has(id)));
}
