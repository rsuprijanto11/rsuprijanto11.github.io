// The sound editor. It opens after every recording or upload, so people shape their own sound and choose what plays it.
import { SR, trim, findHits } from './engine.js';
import { kit, SLOTS, EXTRA, loudest } from './instruments.js';
import { wake } from './studio.js';

const $ = (id) => document.getElementById(id);
const SHORTEST = 0.04, LONGEST = 4, FIRST = 1.5;       // seconds
const KNOBS = ['pitch', 'dirt', 'tone', 'fadeIn', 'fadeOut'];
const PLAIN = { pitch: 0, dirt: 0, tone: 0, fadeIn: 0, fadeOut: 0, back: false };
export const MOST_KEPT = 30 * SR;                      // how much of a long upload is kept for editing

// Two-pole filters: keeps what's below the cutoff, or above it if `high`
function filter(sound, cutoff, high) {
  const w = 2 * Math.PI * cutoff / SR, c = Math.cos(w), alpha = Math.sin(w) / Math.SQRT2, a0 = 1 + alpha;
  const b0 = (high ? 1 + c : 1 - c) / 2 / a0, b1 = (high ? -2 : 2) * b0, a1 = -2 * c / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return sound.map((x) => {
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  });
}
// The part between `from` and `to`, with everything the editor's controls do to it
export function shape(full, edit) {
  const part = full.slice(edit.from, edit.to), speed = 2 ** (edit.pitch / 12);
  if (edit.back) part.reverse();
  let out = Float32Array.from({ length: Math.max(1, Math.floor(part.length / speed)) }, (_, i) => {
    const at = i * speed, a = Math.floor(at), b = Math.min(a + 1, part.length - 1);
    return part[a] + (part[b] - part[a]) * (at - a);
  });
  const level = () => { const peak = loudest(out); if (peak > 1e-6) out = out.map((v) => v / peak); };
  level();
  if (edit.dirt) { const drive = 1 + edit.dirt * 14; out = out.map((v) => Math.tanh(v * drive)); }
  if (edit.tone < 0) out = filter(out, 9000 * 0.025 ** -edit.tone, false);
  if (edit.tone > 0) out = filter(out, 80 * 50 ** edit.tone, true);
  level();
  // Always at least a tiny fade, so the ends never click
  const fadeIn = Math.max(0.002 * SR, edit.fadeIn * out.length), fadeOut = Math.max(0.006 * SR, edit.fadeOut * out.length), last = out.length - 1;
  return out.map((v, i) => 0.95 * v * Math.min(1, i / fadeIn) * Math.min(1, (last - i) / fadeOut));
}
// Where the best moments are, and an edit that starts at the best one
export function startEdit(full) {
  const partAt = (at) => trim(full.slice(at, at + FIRST * SR), FIRST).length;
  const hits = findHits(full).filter((at) => partAt(at) >= SR * 0.06), at = hits[0] ?? 0;
  return { hits, edit: { ...PLAIN, from: at, to: Math.min(full.length, at + Math.max(partAt(at), Math.ceil(SHORTEST * SR))) } };
}

let now = null;                                        // { full, hits, edit, start, uses, exact, view, done }
let player = null;

function hush() {
  player?.source.stop();
  player = null;
  $('sample-play').textContent = 'Play';
}
function play() {
  const context = wake(), source = context.createBufferSource(), sound = shape(now.full, now.edit);
  hush();
  source.buffer = context.createBuffer(1, sound.length, SR);
  source.buffer.copyToChannel(sound, 0);
  source.loop = $('sample-loop').checked;
  const volume = context.createGain();
  volume.gain.value = 0.8;
  source.connect(volume).connect(context.destination);
  source.onended = () => { if (player?.source === source) hush(); };
  source.start();
  player = { source, began: context.currentTime, seconds: sound.length / SR, context };
  $('sample-play').textContent = 'Stop';
  requestAnimationFrame(draw);
}

const canvas = $('sample-wave');
const place = (at) => (at - now.view[0]) / (now.view[1] - now.view[0]);          // 0 to 1 across the picture
function draw() {
  if (!now || !$('sample').open) return;
  const w = canvas.width = canvas.clientWidth * devicePixelRatio, h = canvas.height = canvas.clientHeight * devicePixelRatio, c = canvas.getContext('2d');
  const { full, edit, view } = now, bar = 3 * devicePixelRatio, count = Math.floor(w / bar), peak = loudest(full) || 1, size = (view[1] - view[0]) / count;
  const left = place(edit.from) * w, right = place(edit.to) * w, colors = getComputedStyle(canvas);
  c.fillStyle = colors.getPropertyValue('--picked');
  c.fillRect(left, 0, right - left, h);
  for (let i = 0; i < count; i++) {
    const from = Math.floor(view[0] + i * size), tall = Math.max(devicePixelRatio, loudest(full.subarray(from, Math.max(from + 1, Math.floor(from + size)))) / peak * h * 0.86);
    c.fillStyle = from >= edit.from && from < edit.to ? '#f03228' : colors.getPropertyValue('--rest');
    c.fillRect(i * bar, (h - tall) / 2, bar * 0.66, tall);
  }
  if (player) {
    const along = ((player.context.currentTime - player.began) / player.seconds) % 1, x = edit.back ? right - along * (right - left) : left + along * (right - left);
    c.fillStyle = colors.color;
    c.fillRect(x - devicePixelRatio, 0, 2 * devicePixelRatio, h);
    requestAnimationFrame(draw);
  }
  for (const [id, at] of [['sample-from', edit.from], ['sample-to', edit.to]]) {
    $(id).style.left = Math.max(0, Math.min(1, place(at))) * 100 + '%';
    $(id).setAttribute('aria-valuenow', (at / SR).toFixed(2));
    $(id).setAttribute('aria-valuetext', (at / SR).toFixed(2) + ' seconds');
  }
}
function show() {
  const { edit, uses } = now;
  for (const key of KNOBS) $('sample-' + key).value = edit[key];
  $('sample-back').setAttribute('aria-pressed', edit.back);
  $('sample-length').textContent = `${((edit.to - edit.from) / SR / 2 ** (edit.pitch / 12)).toFixed(2)} seconds`;
  $('sample-pitch-is').textContent = edit.pitch ? `${edit.pitch > 0 ? '+' : ''}${edit.pitch}` : 'Same';
  $('sample-zoom').setAttribute('aria-pressed', now.zoomed);
  $('sample-uses').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.value === 'all' ? uses.size === SLOTS.length : uses.has(+b.value)));
  $('sample-exact').value = now.exact ? 'exact' : 'fit';
  $('sample-how').hidden = ![...uses].some((slot) => slot !== EXTRA);
  draw();
}
// After a change, plays the new version if it was already playing on a loop
function changed() {
  show();
  if (player?.source.loop) play();
}
function setView() {
  const { full, edit } = now, room = (edit.to - edit.from) * 0.25;
  now.view = now.zoomed ? [Math.max(0, edit.from - room), Math.min(full.length, edit.to + room)] : [0, full.length];
}
// Moves one end, or both together, and keeps the part between the shortest and longest allowed
function move(which, to) {
  const { full, edit } = now, least = Math.min(full.length, Math.ceil(SHORTEST * SR)), most = LONGEST * SR;
  if (which === 'from') edit.from = Math.round(Math.max(0, edit.to - most, Math.min(to, edit.to - least)));
  if (which === 'to') edit.to = Math.round(Math.min(full.length, edit.from + most, Math.max(to, edit.from + least)));
  if (which === 'both') {
    const size = edit.to - edit.from;
    edit.from = Math.round(Math.max(0, Math.min(full.length - size, to)));
    edit.to = edit.from + size;
  }
}
for (const [id, which] of [['sample-from', 'from'], ['sample-to', 'to']]) {
  $(id).onkeydown = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    move(which, now.edit[which] + by * (e.shiftKey ? 0.1 : 0.01) * SR);
    changed();
  };
}
$('sample-box').onpointerdown = (e) => {
  const box = canvas.getBoundingClientRect(), at = () => now.view[0] + (now.view[1] - now.view[0]) * (grab.x - box.left) / box.width;
  const grab = { x: e.clientX }, { edit } = now, pointed = at();
  // Whichever end is nearer moves, unless you take hold of the middle of the part
  const near = e.target.closest('.sample-end')?.id === 'sample-from' ? 'from' : e.target.closest('.sample-end') ? 'to'
    : pointed > edit.from && pointed < edit.to ? 'both' : pointed <= edit.from ? 'from' : 'to';
  const offset = near === 'both' ? edit.from - pointed : 0;
  $('sample-box').setPointerCapture(e.pointerId);
  const drag = (m) => { grab.x = m.clientX; move(near, at() + offset); show(); };
  if (near !== 'both' && !e.target.closest('.sample-end')) drag(e);
  $('sample-box').onpointermove = drag;
  $('sample-box').onpointerup = $('sample-box').onpointercancel = () => { $('sample-box').onpointermove = $('sample-box').onpointerup = null; changed(); if (!player) play(); };
};
for (const key of KNOBS) $('sample-' + key).oninput = () => { now.edit[key] = +$('sample-' + key).value; show(); };
for (const key of KNOBS) $('sample-' + key).onchange = () => play();
$('sample-play').onclick = () => (player ? (hush(), draw()) : play());
$('sample-loop').onchange = () => { if (player) play(); };
$('sample-back').onclick = () => { now.edit.back = !now.edit.back; show(); play(); };
$('sample-zoom').onclick = () => { now.zoomed = !now.zoomed; setView(); show(); };
$('sample-next').onclick = () => {
  const { hits, edit } = now, next = hits[(hits.findIndex((at) => at === edit.from) + 1) % hits.length], size = edit.to - edit.from;
  edit.from = next;
  edit.to = Math.min(now.full.length, next + size);
  if (now.zoomed) setView();
  show();
  play();
};
$('sample-reset').onclick = () => { now.edit = { ...now.start }; now.zoomed = false; setView(); changed(); };
$('sample-uses').append(...[...SLOTS.map((name, i) => [i === EXTRA ? 'Your sound pad' : name, i]), ['Everything', 'all']].map(([name, value]) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'pill', textContent: name, value });
  b.onclick = () => {
    const { uses } = now;
    if (value === 'all') { const every = uses.size === SLOTS.length; uses.clear(); if (!every) SLOTS.forEach((_, i) => uses.add(i)); }
    else if (!uses.delete(value)) uses.add(value);
    show();
  };
  return b;
}));
$('sample-exact').onchange = () => { now.exact = $('sample-exact').value === 'exact'; };
function finish(result) {
  const { done } = now;
  hush();
  now = null;
  $('sample').close();
  done(result);
}
$('sample-done').onclick = () => finish({ edit: now.edit, source: shape(now.full, now.edit), uses: [...now.uses], exact: now.exact });
$('sample-cancel').onclick = () => finish(null);
$('sample').addEventListener('cancel', (e) => { e.preventDefault(); if (now) finish(null); });
addEventListener('resize', draw);
addEventListener('hashchange', () => { if (now) finish(null); });   // the Back button

// Opens the editor. Resolves with { edit, source, uses, exact }, or null if it was cancelled.
export function editSound({ name, full, edit, uses, exact = false, isNew }) {
  const start = startEdit(full);
  if (now) finish(null);
  return new Promise((done) => {
    now = { full, hits: start.hits, start: start.edit, edit: { ...PLAIN, ...(edit ?? start.edit) }, uses: new Set(uses), exact, zoomed: false, done };
    setView();
    $('sample-title').textContent = isNew ? 'Shape your sound' : `Edit ${name}`;
    $('sample-cancel').textContent = isNew ? 'Throw it away' : 'Cancel';
    $('sample-next').hidden = start.hits.length < 2;
    $('sample').showModal();
    $('sample-body').scrollTop = 0;
    show();
    $('sample-play').focus({ preventScroll: true });
  });
}
