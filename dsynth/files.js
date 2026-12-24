// Keeps your work in this browser, and saves sounds as WAV files
import { SR } from './engine.js';

function store(mode, work) {
  return new Promise((done, fail) => {
    const open = indexedDB.open('dsynth', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('work');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const change = open.result.transaction('work', mode), request = work(change.objectStore('work'));
      change.oncomplete = () => { open.result.close(); done(request.result); };
      change.onerror = change.onabort = () => { open.result.close(); fail(change.error); };
    };
  });
}
export const keep = (project) => store('readwrite', (s) => s.put(project, 'project'));
export const recall = () => store('readonly', (s) => s.get('project'));

// `channels` is one sound for mono, or two for stereo
export function saveWav(channels, name) {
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
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
  link.download = `dsynth-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.wav`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
