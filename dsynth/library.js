// The window of sounds that opens from "Add track". Every sound can be heard before it's added.
import { PRESETS } from './engine.js';
import { kit, SLOTS, EXTRA, BASS, MELODY, isOff, soundName, ensure } from './instruments.js';
import { newTrack, placeSound, playSound, tryOut, hushTry, startVoice } from './studio.js';
import { did } from './guide.js';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className: className ?? '', textContent: text ?? '' });
const layer = (from) => ({ from, octave: 0, volume: 1, pan: 0 });
const kitOf = (refs) => refs.map((ref) => [layer(ref)]);
const window_ = $('library');
let tab = 'drums';

// Drum kits put a kick, snare, hi-hat and one extra together
const KITS = [['Classic kit', 0, 0, 0, 0], ['Deep kit', 1, 2, 1, 1], ['Snappy kit', 2, 1, 2, 3], ['Party kit', 0, 2, 1, 2]];

// What each tab lists, as { name, about, kind, layers }, or with its own `add` and `play`
const TABS = {
  drums: ['Drums', () => [
    { name: 'Drums', title: 'Your band\'s drums', about: 'The four drums from your Sounds page', layers: kitOf([0, 1, 2, 3]) },
    ...KITS.map(([name, ...set]) => ({ name, about: set.map((n, slot) => PRESETS[slot][n]).join(', '), layers: kitOf(set.map((n, slot) => `preset:${slot}:${n}`)) })),
    ...kit.sounds.map((s) => ({ name: `${s.name} kit`, about: 'Drums made from your sound', layers: kitOf([0, 1, 2, 3].map((slot) => `own:${s.id}:${slot}`)) })),
  ].map((i) => ({ kind: 'drums', ...i }))],
  bass: ['Bass', () => tunes('bass', BASS)],
  melody: ['Melody', () => tunes('melody', MELODY)],
  voice: ['Voice and audio', () => [
    { name: 'Record my voice', about: 'Starts after four clicks', button: 'Record', add: startVoice },
    { name: 'Add an audio file', about: 'A song, a loop or a recording from this computer', button: 'Choose', add: () => $('import').click() },
    { name: 'Voice', title: 'Empty voice track', about: 'To record on later', kind: 'audio' },
  ]],
  yours: ['Your sounds', () => kit.sounds.flatMap((s) => [
    { name: s.name, about: 'Put it on the timeline as it is', play: () => playSound(s.source), add: () => placeSound(s) },
    { name: `${s.name} tune`, about: 'Play it as notes, in tune', kind: 'melody', layers: [layer(`own:${s.id}:${EXTRA}`)] },
  ])],
};
function tunes(kind, slot) {
  const made = kit.sounds.map((s) => ({ ref: `own:${s.id}:${slot}`, about: 'Grown from your sound' }));
  return [
    ...(isOff(slot) ? [] : [{ kind, name: SLOTS[slot], title: `Your band's ${kind}`, about: 'The one from your Sounds page', layers: [layer(slot)] }]),
    ...PRESETS[slot].map((name, i) => ({ kind, name, about: 'Ready-made', layers: [layer(`preset:${slot}:${i}`)] })),
    ...made.map(({ ref, about }) => ({ kind, name: soundName(ref), about, layers: [layer(ref)], grow: ref })),
  ];
}

function show() {
  $('library-tabs').replaceChildren(...Object.entries(TABS).map(([key, [label]]) => {
    const button = make('button', '', label);
    button.type = 'button';
    button.setAttribute('aria-pressed', key === tab);
    button.onclick = () => { tab = key; hushTry(); show(); };
    return button;
  }));
  const items = TABS[tab][1]();
  $('library-list').replaceChildren(...items.map((item) => {
    const row = make('div', 'sound'), words = make('div', 'sound-words'), about = make('small', '', item.about), title = item.title ?? item.name;
    const add = make('button', 'pill go', item.button ?? 'Add');
    add.type = 'button';
    add.setAttribute('aria-label', `${add.textContent} ${title}`);
    // Sounds grown from your own take a few seconds the first time
    const whenReady = async (work) => {
      if (item.grow) {
        try { await ensure(item.grow, (done) => { about.textContent = `Making it: ${Math.round(done * 100)}%`; }); }
        catch (e) { about.textContent = e.message; return; }
        about.textContent = item.about;
        kitChanged();
      }
      if (window_.open) work();
    };
    if (item.play || item.layers) {
      const listen = make('button', 'listen');
      listen.type = 'button';
      listen.setAttribute('aria-label', `Listen to ${title}`);
      listen.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
      listen.onclick = () => (item.play ? item.play() : whenReady(() => tryOut(item)));
      row.append(listen);
    }
    add.onclick = () => whenReady(() => {
      close();
      if (item.add) item.add();
      else newTrack({ ...item, layers: structuredClone(item.layers) });
      did('track');
    });
    words.append(make('strong', '', title), about);
    row.append(words, add);
    return row;
  }));
  if (!items.length) $('library-list').append(make('p', 'hint', 'You haven\'t added any sounds yet. Record one on the Sounds page and it shows up here.'));
}
let kitChanged = () => {};
export function setUpLibrary(onKitChange) { kitChanged = onKitChange; }
function close() { hushTry(); window_.close(); }
$('add-track').onclick = () => { show(); window_.showModal(); };
$('library-close').onclick = close;
window_.addEventListener('close', hushTry);
window_.addEventListener('click', (e) => { if (e.target === window_) close(); });   // the dark area around it
