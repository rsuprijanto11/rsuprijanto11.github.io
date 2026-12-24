// Keeps projects in this browser, and saves sounds as WAV files
import { SR } from './engine.js';

// Each project is stored whole in `projects`. `cards` has just enough to list them without loading every sound.
function store(names, mode, work) {
  return new Promise((done, fail) => {
    const open = indexedDB.open('dsynth', 2);
    open.onupgradeneeded = () => {
      for (const name of ['work', 'projects', 'cards']) if (!open.result.objectStoreNames.contains(name)) open.result.createObjectStore(name);
    };
    open.onerror = () => fail(open.error);
    open.onblocked = () => fail(new Error('Close your other Dsynth tabs, then reload this page.'));
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      const change = db.transaction(names, mode), request = work(...names.map((n) => change.objectStore(n)));
      change.oncomplete = () => { db.close(); done(request?.result); };
      change.onerror = change.onabort = () => { db.close(); fail(change.error); };
    };
  });
}
export const keepPlugs = (list) => store(['work'], 'readwrite', (w) => w.put(list, 'plugs'));
export const recallPlugs = () => store(['work'], 'readonly', (w) => w.get('plugs'));
export const saveProject = (project, card) => store(['projects', 'cards'], 'readwrite', (p, c) => { p.put(project, project.id); return c.put(card, card.id); });
export const loadProject = (id) => store(['projects'], 'readonly', (p) => p.get(id));
export const deleteProject = (id) => store(['projects', 'cards'], 'readwrite', (p, c) => { p.delete(id); return c.delete(id); });
export const listProjects = async () => (await store(['cards'], 'readonly', (c) => c.getAll())).sort((a, b) => b.edited - a.edited);

// Dsynth used to keep only one song. This takes it out, so it can become a project.
export async function takeOldSong() {
  const work = await store(['work'], 'readonly', (w) => w.get('project'));
  if (work?.kit?.source) return { kit: work.kit, song: work.song, sounds: work.sounds };
  let old = null;
  try { old = JSON.parse(localStorage.getItem('dsynth')); } catch { /* storage is off, or it isn't a song */ }
  if (!old?.source) return null;
  const raw = Uint8Array.from(atob(old.source), (c) => c.charCodeAt(0));
  return { parts: old, sounds: new Map(), kit: { name: old.name, seeds: old.seeds, volumes: old.volumes,
    source: Float32Array.from(new Int16Array(raw.buffer), (v) => v / 32767), patches: old.patches.map((p) => p && Uint8Array.from(p)) } };
}
export async function forgetOldSong() {
  await store(['work'], 'readwrite', (w) => w.delete('project'));
  try { localStorage.removeItem('dsynth'); } catch { /* storage is off */ }
}

// `channels` is one sound for mono, or two for stereo
export async function saveWav(channels, name) {
  const count = channels.length, length = channels[0].length, size = length * count * 2;
  const view = new DataView(new ArrayBuffer(44 + size));
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + size, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, count, true);
  view.setUint32(24, SR, true); view.setUint32(28, SR * count * 2, true); view.setUint16(32, count * 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, size, true);
  let peak = 1e-6;
  for (const c of channels) for (const v of c) peak = Math.max(peak, Math.abs(v));
  for (let i = 0, at = 44; i < length; i++) for (const c of channels) { view.setInt16(at, c[i] / peak * 31000, true); at += 2; }
  const file = new File([view], `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dsynth'}.wav`, { type: 'audio/wav' });
  return giveFile(file, name);
}
// Hands over a file. On a phone this opens the share sheet, so it can go to messages, files or another app.
export async function giveFile(file, name) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }   // closed on purpose. Anything else falls through to a download.
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
