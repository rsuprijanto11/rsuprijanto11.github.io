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
    await saveProject({ ...project, kit: { ...kit }, song: { ...song }, sounds: soundsInUse(), idea: ideaProgress() }, { id, name, edited, picture, tracks: song.tracks.length });
    $('saved').textContent = 'Saved';
    $('saved').classList.remove('bad');
  } catch {
    $('saved').textContent = 'Couldn\'t save here. Download your song to keep it.';
    $('saved').classList.add('bad');
  }
}
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
$('save-project').onclick = () => {
  if (project.named) return saveAndTell();
  $('naming-name').value = project.name;   // still has the name it started with, so offer to change it
  $('naming').showModal();
  $('naming-name').select();
};
async function saveAndTell() {
  saving ??= -1;
  await saveNow();
  did('saved');
}
$('naming-form').onsubmit = () => { rename($('naming-name').value); saveAndTell(); };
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
export async function startProject(name, idea = null) {
  await saveNow();
  const names = (await listProjects().catch(() => [])).map((p) => p.name);
  let title = name;
  for (let n = 2; names.includes(title); n++) title = `${name} ${n}`;
  open({ id: Math.random().toString(36).slice(2, 12), name: title, created: Date.now(), idea: idea && { id: idea.id, ticks: [] } });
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
  open(saved);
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
  return days < 1 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? `${days} days ago` : new Date(time).toLocaleDateString();
}
async function showProjects() {
  let list = [];
  try { list = await listProjects(); $('home-status').textContent = ''; }
  catch (e) { $('home-status').textContent = e.message || 'This browser won\'t let Dsynth keep projects.'; }
  $('no-projects').hidden = !!list.length;
  $('projects').replaceChildren(...list.map((card) => {
    const box = make('div', 'project'), opener = make('button', 'project-open'), canvas = make('canvas'), remove = make('button', 'mini', '×');
    opener.type = remove.type = 'button';
    opener.append(canvas, make('strong', '', card.name), make('small', '', card.picture.length ? whenEdited(card.edited) : `${whenEdited(card.edited)}, no music yet`));
    opener.onclick = () => openSaved(card.id, card.picture.length ? 'timeline' : 'sounds');
    remove.title = 'Delete';
    remove.setAttribute('aria-label', `Delete ${card.name}`);
    remove.onclick = async () => {
      if (!confirm(`Delete "${card.name}"? You can't get it back.`)) return;
      if (project?.id === card.id) { project = null; clearTimeout(saving); saving = null; closeIdea(); }
      await deleteProject(card.id);
      showProjects();
    };
    drawCard(canvas, card);
    box.append(opener, remove);
    return box;
  }));
}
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
  if (saved) open(saved);
}
await show(page || 'home');
