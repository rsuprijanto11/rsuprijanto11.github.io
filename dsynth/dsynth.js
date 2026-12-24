// Moves between the pages, and opens, saves and lists projects
import { GENRES } from './engine.js';
import { kit, newKit } from './instruments.js';
import { openKit, showSoundsPage, stopListening } from './sounds.js';
import { song, sounds, openSong, fromParts, soundsInUse, showTimeline, hush } from './studio.js';
import { setUpLibrary } from './library.js';
import { saveProject, loadProject, deleteProject, listProjects, takeOldSong, forgetOldSong } from './files.js';
import { IDEAS, did, openIdea, closeIdea, ideaProgress, setUpGuide } from './guide.js';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className: className ?? '', textContent: text ?? '' });
const PAGES = ['home', 'new', 'sounds', 'timeline'];
let project = null;                        // { id, name, created }, with its sounds in `kit` and its music in `song`

/* ---------- Pages ---------- */
// The page is kept in the address, so the browser's Back button works
export function go(page) {
  if (location.hash === '#' + page) return show(page);
  location.hash = page;
}
async function show(page) {
  if (!PAGES.includes(page)) page = 'home';
  if ((page === 'sounds' || page === 'timeline') && !project) return location.replace('#home');
  if (page !== 'timeline') await hush();
  if (page !== 'sounds') stopListening();
  for (const p of PAGES) $('page-' + p).hidden = p !== page;
  const working = page === 'sounds' || page === 'timeline';
  $('steps').hidden = !working;
  document.body.classList.toggle('working', working);
  document.body.classList.toggle('at-timeline', page === 'timeline');
  $('save').hidden = page !== 'timeline';
  $('menu-download').hidden = page !== 'timeline';
  for (const b of $('tabbar').children) b.setAttribute('aria-current', b.dataset.go === page ? 'page' : 'false');
  $('appmenu').open = false;
  for (const p of ['sounds', 'timeline']) $('go-' + p).setAttribute('aria-current', p === page ? 'page' : 'false');
  if (page === 'home') { await saveNow(); await showProjects(); }
  if (page === 'sounds') showSoundsPage();
  if (page === 'timeline') showTimeline();
  scrollTo({ top: 0, behavior: 'instant' });
  did('page ' + page);
}
addEventListener('hashchange', () => show(location.hash.slice(1)));

/* ---------- Saving ---------- */
let saving = null;
function save() {
  if (!project) return;
  clearTimeout(saving);
  $('saved').textContent = 'Saving…';
  saving = setTimeout(saveNow, 500);
}
async function saveNow() {
  if (!saving || !project) return;
  clearTimeout(saving);
  saving = null;
  const edited = Date.now(), { id, name } = project, kinds = Object.fromEntries(song.tracks.map((t) => [t.id, t.kind]));
  // The card's picture is a tiny copy of the timeline
  const picture = song.clips.map((c) => [song.tracks.findIndex((t) => t.id === c.track), kinds[c.track], c.start, c.sound ? c.seconds * song.tempo / 15 : c.length]);
  try {
    await saveProject({ ...project, edited, kit: { ...kit }, song: { ...song }, sounds: soundsInUse(), idea: ideaProgress() }, { id, name, edited, created: project.created, picture, tracks: song.tracks.length });
    $('saved').textContent = 'Saved';
    $('saved').classList.remove('bad');
    if (!saving) dropBackup();
  } catch {
    $('saved').textContent = 'Couldn\'t save here. Download your song to keep it.';
    $('saved').classList.add('bad');
  }
}
// Saving takes a moment, which a closing page doesn't have. So changes that haven't been saved yet
// also go into localStorage, which is instant, and come back the next time the project opens.
function backUp() {
  if (!saving || !project) return;
  const { slots, volumes } = kit;
  try { localStorage.setItem('dsynth-backup', JSON.stringify({ id: project.id, at: Date.now(), name: project.name, named: project.named, song, slots, volumes })); }
  catch { /* storage is off or full */ }
  saveNow();
}
function dropBackup() { try { localStorage.removeItem('dsynth-backup'); } catch { /* storage is off */ } }
function withBackup(saved) {
  let backup = null;
  try { backup = JSON.parse(localStorage.getItem('dsynth-backup')); } catch { /* nothing there */ }
  if (backup?.id !== saved.id || backup.at <= (saved.edited ?? 0)) return saved;
  const { name, named, song: music, slots, volumes } = backup, ids = saved.kit.sounds.map((s) => s.id);
  // Recordings are too big for the backup, so leave out anything that needs one that wasn't saved
  music.clips = music.clips.filter((c) => !c.sound || saved.sounds.has(c.sound));
  return { ...saved, name, named, song: music, kit: { ...saved.kit, volumes, slots: slots.map((slot, i) => (slot.own && !ids.includes(slot.own) ? saved.kit.slots[i] : slot)) } };
}
addEventListener('pagehide', backUp);
document.addEventListener('visibilitychange', () => { if (document.hidden) backUp(); });
$('save-project').onclick = () => {
  if (project.named) return saveAndTell();
  // It still has the name it started with, so offer to change it
  askName('Name your project', project.name, (name) => { rename(name); saveAndTell(); });
};
let named = () => {};
function askName(title, name, work) {
  named = work;
  $('naming-title').textContent = title;
  $('naming-name').value = name;
  $('naming').showModal();
  $('naming-name').select();
}
async function saveAndTell() {
  saving ??= -1;
  await saveNow();
  did('saved');
}
$('naming-form').onsubmit = () => named($('naming-name').value.trim() || $('naming-name').defaultValue || 'My project');
$('naming-cancel').onclick = () => $('naming').close();
function rename(name) {
  project.name = name.trim() || project.name;
  project.named = true;
  $('project-name').value = project.name;
}

/* ---------- Opening projects ---------- */
function open(saved) {
  const given = /^(My project|My first song)( \d+)?$/.test(saved.name) || IDEAS.some((i) => saved.name.replace(/ \d+$/, '') === i.name);
  project = { id: saved.id, name: saved.name, created: saved.created, named: saved.named ?? !given };
  for (const key of Object.keys(kit)) delete kit[key];
  Object.assign(kit, newKit(), saved.kit);
  sounds.clear();
  for (const [id, sound] of saved.sounds ?? []) sounds.set(id, sound);
  $('project-name').value = project.name;
  $('saved').textContent = '';
  try { sessionStorage.setItem('dsynth-open', project.id); } catch { /* storage is off */ }
  openSong(saved.song, save);
  openKit(save, go);
  closeIdea();
  if (saved.idea) openIdea(saved.idea);
}
const newId = () => Math.random().toString(36).slice(2, 12);
function freeName(name, taken) {
  let title = name;
  for (let n = 2; taken.includes(title); n++) title = `${name} ${n}`;
  return title;
}
export async function startProject(name, idea = null) {
  await saveNow();
  const title = freeName(name, (await listProjects().catch(() => [])).map((p) => p.name));
  open({ id: newId(), name: title, created: Date.now(), idea: idea && { id: idea.id, ticks: [] } });
  if (idea) {
    const genre = GENRES.findIndex((g) => g.name === idea.genre);
    Object.assign(song.style, { genre, drums: genre, bass: GENRES[genre].bass, melody: GENRES[genre].melody });
  }
  save();
  go('sounds');
}
async function openSaved(id, page = 'timeline') {
  await saveNow();
  const saved = await loadProject(id);
  if (!saved) return showProjects();
  open(withBackup(saved));
  go(page);
}
$('project-name').onchange = () => { rename($('project-name').value); save(); };

/* ---------- Home ---------- */
const COLORS = { drums: '#cf2a20', bass: '#2b63cf', melody: '#7a48cc', audio: '#1b7a4b' };
function drawCard(canvas, { picture, tracks }) {
  const c = canvas.getContext('2d'), end = Math.max(256, ...picture.map(([, , start, length]) => start + length)), tall = 90 / Math.max(3, tracks);
  canvas.width = 300;
  canvas.height = 90;
  for (const [track, kind, start, length] of picture) {
    c.fillStyle = COLORS[kind];
    c.fillRect(start / end * 300, track * tall + 1.5, Math.max(2, length / end * 300 - 1.5), tall - 3);
  }
}
function whenEdited(time) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 864e5);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: days > 300 ? 'numeric' : undefined });
}
const remember = (key, value) => { try { localStorage.setItem('dsynth-' + key, value); } catch { /* storage is off */ } };
const recall = (key, usual) => { try { return localStorage.getItem('dsynth-' + key) ?? usual; } catch { return usual; } };
let list = [], view = recall('view', 'grid'), sort = recall('sort', 'edited'), forward = recall('sort-way', 'down') === 'down';

async function showProjects() {
  try { list = await listProjects(); $('home-status').textContent = ''; }
  catch (e) { list = []; $('home-status').textContent = e.message || 'This browser won\'t let Dsynth keep projects.'; }
  drawProjects();
}
function drawProjects() {
  closeDots();
  const words = $('search').value.trim().toLowerCase(), found = list.filter((c) => c.name.toLowerCase().includes(words));
  // Dates go newest first and names go A to Z, unless the arrow is pointing up
  found.sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true }) : (b[sort] ?? b.edited) - (a[sort] ?? a.edited)) * (forward ? 1 : -1));
  $('sort').value = sort;
  $('sort-way').classList.toggle('up', !forward);
  $('view-list').setAttribute('aria-pressed', view === 'list');
  $('view-grid').setAttribute('aria-pressed', view === 'grid');
  $('shelf').hidden = !list.length;
  $('page-home').classList.toggle('has-projects', !!list.length);
  $('no-projects').hidden = !!found.length;
  $('no-projects').textContent = list.length ? `No projects with "${$('search').value.trim()}" in the name.`
    : 'Nothing here yet. Press New project to make your first song, or Show me how to learn by doing.';
  $('projects').className = 'projects ' + view;
  $('projects').replaceChildren(...found.map((card) => {
    const box = make('div', 'project'), opener = make('button', 'project-open'), canvas = make('canvas'), words = make('span', 'project-words'), dots = make('button', 'dots');
    const time = sort === 'created' && card.created ? `Made ${whenEdited(card.created)}` : `Edited ${whenEdited(card.edited)}`;
    opener.type = dots.type = 'button';
    words.append(make('strong', '', card.name), make('small', '', card.picture.length ? time : `${time}, no music yet`));
    opener.append(canvas, words);
    opener.onclick = () => openSaved(card.id, card.picture.length ? 'timeline' : 'sounds');
    dots.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.500h.01M12 12h.01M12 18.500h.01"/></svg>';
    dots.setAttribute('aria-label', `More for ${card.name}`);
    dots.setAttribute('aria-expanded', 'false');
    dots.onclick = (e) => { e.stopPropagation(); openDots(box, dots, card, opener); };
    drawCard(canvas, card);
    box.append(opener, dots);
    return box;
  }));
}

// The menu on each project
function closeDots() {
  document.querySelector('.dots-list')?.remove();
  document.querySelector('.dots[aria-expanded=true]')?.setAttribute('aria-expanded', 'false');
}
function openDots(box, dots, card, opener) {
  const again = dots.getAttribute('aria-expanded') === 'true';
  closeDots();
  if (again) return;
  dots.setAttribute('aria-expanded', 'true');
  const menu = make('div', 'dots-list');
  for (const [text, work] of [['Open', () => opener.click()], ['Rename', () => renameCard(card)], ['Make a copy', () => copyCard(card)], ['Delete', () => deleteCard(card)]]) {
    const item = make('button', '', text);
    item.type = 'button';
    item.onclick = () => { closeDots(); work(); };
    menu.append(item);
  }
  box.append(menu);
  const low = menu.getBoundingClientRect().bottom > innerHeight - 70;
  menu.classList.toggle('above', low);
  menu.firstChild.focus({ preventScroll: true });
}
document.addEventListener('click', (e) => { if (!e.target.closest('.dots-list')) closeDots(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDots(); });

function renameCard(card) {
  askName('Rename project', card.name, async (name) => {
    const saved = await loadProject(card.id);
    if (project?.id === card.id) rename(name);
    await saveProject({ ...saved, name, named: true }, { ...card, name });
    showProjects();
  });
}
async function copyCard(card) {
  const saved = await loadProject(card.id), id = newId(), created = Date.now(), name = freeName(`Copy of ${card.name}`.slice(0, 40), list.map((c) => c.name));
  await saveProject({ ...saved, id, name, created, named: true }, { ...card, id, name, created, edited: created });
  showProjects();
}
async function deleteCard(card) {
  if (!confirm(`Delete "${card.name}"? You can't get it back.`)) return;
  if (project?.id === card.id) { project = null; clearTimeout(saving); saving = null; closeIdea(); }
  await deleteProject(card.id);
  showProjects();
}

$('search').oninput = drawProjects;
$('sort').onchange = () => { sort = $('sort').value; forward = true; remember('sort', sort); remember('sort-way', 'down'); drawProjects(); };
$('sort-way').onclick = () => { forward = !forward; remember('sort-way', forward ? 'down' : 'up'); drawProjects(); };
for (const kind of ['list', 'grid']) $('view-' + kind).onclick = () => { view = kind; remember('view', kind); drawProjects(); };
$('plus').onclick = () => go('new');
$('new-project').onclick = () => go('new');

/* ---------- New project ---------- */
for (const idea of IDEAS) {
  const card = make('button', 'idea');
  card.type = 'button';
  card.append(make('strong', '', idea.name), make('span', '', idea.about), make('small', '', `You need: ${idea.need.toLowerCase()}`));
  card.onclick = () => startProject(idea.name, idea);
  $('ideas').append(card);
}
$('from-scratch').onclick = () => startProject('My project');
$('go-sounds').onclick = () => go('sounds');
$('go-timeline').onclick = $('next').onclick = () => go('timeline');

/* ---------- Starting up ---------- */
// The one song older versions kept becomes the first project
async function moveOldSong() {
  const old = await takeOldSong();
  if (!old) return;
  const { name, source, seeds, patches, volumes } = old.kit, own = 'first', id = 'my-first-song', now = Date.now();
  const whole = old.parts ? fromParts(old.parts) : old.song;
  const picture = whole.clips.map((c) => { const at = whole.tracks.findIndex((t) => t.id === c.track); return [at, whole.tracks[at].kind, c.start, c.sound ? c.seconds * whole.tempo / 15 : c.length]; });
  await saveProject({ id, name: 'My first song', created: now, song: whole, sounds: old.sounds,
    kit: { sounds: [{ id: own, name, source, seeds, patches }], slots: Array.from({ length: 6 }, () => ({ own })), volumes } },
  { id, name: 'My first song', edited: now, picture, tracks: whole.tracks.length });
  await forgetOldSong();
}
for (const b of $('tabbar').children) b.onclick = () => go(b.dataset.go);
$('menu-download').onclick = () => { $('appmenu').open = false; $('save').click(); };
// Asks the browser not to clear projects when it needs space
navigator.storage?.persist?.().catch(() => {});

$('menu-help').onclick = () => $('help').click();
$('menu-keys').onclick = () => { $('appmenu').open = false; $('shortcuts').showModal(); };
$('shortcuts-close').onclick = () => $('shortcuts').close();
document.addEventListener('click', (e) => { if (!e.target.closest('#appmenu')) $('appmenu').open = false; });
setUpLibrary(save);
setUpGuide({ go, startProject, onProgress: save });
try { await moveOldSong(); } catch { /* it stays where it is, to try again next time */ }

// A reload carries on in the same project. A fresh visit starts at home.
const page = location.hash.slice(1);
let last = null;
try { last = sessionStorage.getItem('dsynth-open'); } catch { /* storage is off */ }
if ((page === 'sounds' || page === 'timeline') && last) {
  const saved = await loadProject(last).catch(() => null);
  if (saved) open(withBackup(saved));
}
await show(page || 'home');
