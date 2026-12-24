// The Settings window: how Dsynth looks, keyboard shortcuts, and reminders
import { giveFile } from './files.js';

const $ = (id) => document.getElementById(id);
const window_ = $('settings'), root = document.documentElement;
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage is off */ } };

/* ---------- Tabs ---------- */
function showTab(tab) {
  for (const button of $('settings-tabs').children) button.setAttribute('aria-pressed', button.dataset.tab === tab);
  for (const page of $('settings-pages').children) page.hidden = page.dataset.tab !== tab;
}
for (const button of $('settings-tabs').children) button.onclick = () => showTab(button.dataset.tab);
export function openSettings() { showLook(); showTab('look'); window_.showModal(); }
$('settings-close').onclick = () => window_.close();
window_.addEventListener('click', (e) => { if (e.target === window_) window_.close(); });

/* ---------- Light or dark ---------- */
function showLook() { for (const button of $('looks').children) button.setAttribute('aria-pressed', button.dataset.look === (root.dataset.theme ?? 'dark')); }
for (const button of $('looks').children) button.onclick = () => {
  root.dataset.theme = button.dataset.look;
  keep('theme', button.dataset.look);      // the rest of the site uses the same choice
  showLook();
};

/* ---------- Reminders ---------- */
let reminders = { rest: 0, copy: 0 };      // minutes between each, or 0 for never
try { reminders = { ...reminders, ...JSON.parse(localStorage.getItem('dsynth-reminders')) }; } catch { /* none saved */ }
const spent = { rest: 0, copy: 0 };        // minutes of work since the last one
for (const kind of ['rest', 'copy']) {
  $('remind-' + kind).value = reminders[kind];
  $('remind-' + kind).onchange = () => { reminders[kind] = +$('remind-' + kind).value; spent[kind] = 0; keep('dsynth-reminders', JSON.stringify(reminders)); };
}
function nudge(kind) {
  const minutes = reminders[kind];
  $('nudge-text').textContent = kind === 'rest' ? `You've been making music for ${minutes} minutes. Rest your ears and stretch, then come back.`
    : 'Want to keep a copy of your song? Downloading it means you\'ll still have it if this device is cleared.';
  $('nudge-do').hidden = kind === 'rest' || $('save').hidden;
  $('nudge').hidden = false;
}
$('nudge-ok').onclick = () => { $('nudge').hidden = true; };
$('nudge-do').onclick = () => { $('nudge').hidden = true; $('save').click(); };
// Only counts time with a project open and the page in front of you
export function passTime(minutes) {
  if (document.hidden || !document.body.classList.contains('working')) return;
  for (const kind of ['rest', 'copy']) {
    if (!reminders[kind]) continue;
    spent[kind] += minutes;
    if (spent[kind] >= reminders[kind] && $('nudge').hidden) { spent[kind] = 0; nudge(kind); }
  }
}
setInterval(() => passTime(0.5), 30000);

// A web page can't ring when it's closed, so a practice reminder goes in the person's own calendar
for (const id of ['practice-days', 'practice-time']) $(id).addEventListener('input', () => { $('practice-note').textContent = ''; });
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function practice() {
  const days = [...$('practice-days').querySelectorAll('input:checked')].map((box) => +box.value), [hour, minute] = $('practice-time').value.split(':').map(Number);
  $('practice-note').textContent = days.length && hour >= 0 ? '' : 'Pick at least one day and a time.';
  if (!days.length || !(hour >= 0)) return null;
  const first = new Date();
  first.setHours(hour, minute, 0, 0);
  while (!days.includes(first.getDay()) || first < new Date()) first.setDate(first.getDate() + 1);
  const two = (n) => String(n).padStart(2, '0'), stamp = (d) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}T${two(d.getHours())}${two(d.getMinutes())}00`;
  return { start: stamp(first), end: stamp(new Date(+first + 30 * 60000)), rule: `RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => DAYS[d]).join(',')}` };
}
const PAGE = 'https://rsuprijanto11.github.io/dsynth/';
$('practice-google').onclick = () => {
  const p = practice();
  if (p) open(`https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: 'Make music in Dsynth', dates: `${p.start}/${p.end}`, recur: p.rule, details: PAGE })}`, '_blank', 'noopener');
};
$('practice-file').onclick = () => {
  const p = practice();
  if (!p) return;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dsynth//EN', 'BEGIN:VEVENT', `UID:${Date.now()}@dsynth`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${p.start}`, `DTEND:${p.end}`, p.rule,
    'SUMMARY:Make music in Dsynth', `URL:${PAGE}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Make music in Dsynth', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''];
  giveFile(new File([lines.join('\r\n')], 'dsynth-reminder.ics', { type: 'text/calendar' }), 'Dsynth reminder');
};
