// The start screen, the step-by-step tutorial, and project ideas with a checklist.
// The rest of the app calls did('something') when a person does it, so steps can tick themselves off.

export const did = (what) => document.dispatchEvent(new CustomEvent('did', { detail: what }));

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
};
const remember = (key, value) => { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage is off */ } };
const recall = (key) => { try { return localStorage.getItem(key); } catch { return null; } };

/* ---------- The tutorial ---------- */
// `at` is what to point to. `when` is what to wait for, and `times` how often. Steps without `when` just have a Next button.
const LESSON = [
  { at: '#pick', when: 'sound', title: 'Catch a sound',
    text: 'Press Record a sound, make any noise, then press Stop. Try a clap, a silly word or a tap on your desk. No microphone? Pick one from the Sound list.' },
  { at: '#kit', when: 'tap', times: 3, title: 'Meet your band',
    text: 'Your noise just turned into six instruments! Tap three of them to hear what they sound like.' },
  { at: '#kit .inst:nth-child(3)', when: 'version', title: 'Roll the dice',
    text: 'Don\'t like how one sounds? Press New version to get a different one. Try it on the hi-hat.' },
  { at: '.writer', when: 'write', title: 'Make a whole song',
    text: 'Pick a genre, like Hip-hop or House. Then press Write a song for me.' },
  { at: '#timeline', when: 'clip', title: 'Look at your song',
    text: 'The song plays from left to right. Each colored block is a bit of music. Click any block to look inside it.' },
  { at: '#roll-box', when: 'note', title: 'Change the music',
    text: 'Each small box is one sound. Click an empty space to add one, or click a box to take it away. You can\'t break it, because Undo brings everything back.',
    before: () => $('tab-notes').disabled || $('tab-notes').click() },
  { at: '.transport', when: 'voice', title: 'Add your voice',
    text: 'Press Record voice. Wait for four clicks, then say or sing anything, and press Stop recording. Your voice lands right on the timeline.' },
  { at: '#save', title: 'Keep your song',
    text: 'Press Save song to get a file you can share, hand in, or put in a video. Dsynth also remembers your song on this computer.' },
];

let step = -1, count = 0, moving = null;
const spot = make('div', 'spot'), coach = make('section', 'coach');
spot.hidden = coach.hidden = true;
coach.setAttribute('aria-live', 'polite');
coach.setAttribute('aria-label', 'Tutorial');
document.body.append(spot, coach);

function startLesson() { closeWelcome(); showStep(0); }
function endLesson() {
  step = -1;
  clearTimeout(moving);
  moving = null;
  spot.hidden = coach.hidden = true;
}
function showStep(to) {
  clearTimeout(moving);
  moving = null;
  if (to >= LESSON.length) { endLesson(); return openWelcome('ideas', 'You made a song! Want to try a project?'); }
  step = to;
  count = 0;
  const { at, when, title, text, before } = LESSON[step];
  before?.();
  const head = make('p', 'coach-step', `Step ${step + 1} of ${LESSON.length}`), done = make('p', 'coach-done'), buttons = make('div', 'row');
  const back = make('button', 'pill', 'Back'), next = make('button', when ? 'pill' : 'pill go', when ? 'Skip this step' : 'Finish'), quit = make('button', 'coach-quit', 'Close tutorial');
  back.hidden = !step;
  back.onclick = () => showStep(step - 1);
  next.onclick = () => showStep(step + 1);
  quit.onclick = endLesson;
  buttons.append(back, next, quit);
  coach.replaceChildren(head, make('h2', '', title), make('p', '', text), done, buttons);
  spot.hidden = coach.hidden = false;
  makeRoom(document.querySelector(at));
  requestAnimationFrame(follow);
}
// Scrolls so there's space for the note under the thing it points to. Something too tall starts at the top.
function makeRoom(el) {
  if (!el) return;
  const box = el.getBoundingClientRect(), need = box.height + coach.offsetHeight + 44, above = 74;
  const spare = Math.max(0, innerHeight - above - need) / 2;
  scrollBy({ top: box.top - above - spare, behavior: 'smooth' });
}
// Keeps the light and the note beside the thing they point to, even while the page scrolls
function follow() {
  if (step < 0) return;
  place(document.querySelector(LESSON[step].at));
  requestAnimationFrame(follow);
}
function place(el) {
  const box = el?.getBoundingClientRect(), gap = 14;
  spot.style.visibility = box?.width ? '' : 'hidden';
  if (box?.width) Object.assign(spot.style, { left: box.left - 6 + 'px', top: box.top - 6 + 'px', width: box.width + 12 + 'px', height: box.height + 12 + 'px' });
  const w = coach.offsetWidth, h = coach.offsetHeight, lowest = innerHeight - h - 12;
  let top = lowest;                        // the bottom of the screen, if there's no room beside it
  if (box?.width) {
    if (box.bottom + gap + h < innerHeight - 8) top = box.bottom + gap;
    else if (box.top - gap - h > 72) top = box.top - gap - h;
  }
  const left = box?.width ? box.left + box.width / 2 - w / 2 : (innerWidth - w) / 2;
  coach.style.top = Math.max(72, Math.min(lowest, top)) + 'px';
  coach.style.left = Math.max(12, Math.min(innerWidth - w - 12, left)) + 'px';
}

// Lights up one thing for a moment, for "Where is it?"
let pointing;
function pointTo(at) {
  const el = document.querySelector(at);
  if (!el || step >= 0) return;
  el.scrollIntoView({ block: 'center' });
  spot.hidden = false;
  clearTimeout(pointing);
  const until = performance.now() + 2600;
  (function light() {
    if (step >= 0) return;
    const box = el.getBoundingClientRect();
    if (performance.now() > until || !box.width) { spot.hidden = true; return; }
    spot.style.visibility = '';
    Object.assign(spot.style, { left: box.left - 6 + 'px', top: box.top - 6 + 'px', width: box.width + 12 + 'px', height: box.height + 12 + 'px' });
    pointing = setTimeout(light, 30);
  })();
}

/* ---------- Project ideas ---------- */
// `when` ticks a step off by itself. `at` is where "Where is it?" points.
const RECORD = { when: 'sound', at: '#record' }, WRITE = { when: 'write', at: '#write-song' }, SAVE = { text: 'Press Save song to keep a copy.', when: 'save', at: '#save' };
const SOUNDS = { when: 'layers', at: '#panel' };
const IDEAS = [
  { id: 'kitchen', name: 'Kitchen band', about: 'Make a whole song from one thing in your kitchen.', need: 'A cup, pot or spoon', genre: 'House', steps: [
    { text: 'Record one tap on a cup, pot or bowl.', ...RECORD },
    { text: 'Press Write a song for me.', ...WRITE },
    { text: 'Click the Melody track, then Sounds. Change the first sound to Your sound, so the cup plays the tune.', ...SOUNDS }, SAVE] },
  { id: 'name', name: 'My name is a beat', about: 'Turn your own name into a hip-hop song.', need: 'Your voice', genre: 'Hip-hop', steps: [
    { text: 'Record yourself saying your name.', ...RECORD },
    { text: 'Press Write a song for me, and listen for your name in the drums.', ...WRITE },
    { text: 'Click a Drums block and add more squares on the Your sound row.', when: 'note', at: '#panel' }, SAVE] },
  { id: 'story', name: 'Story soundtrack', about: 'Make the music for a scene in a book, then read over it.', need: 'A book or your own story', genre: 'Lo-fi', steps: [
    { text: 'Pick a scene. Record a sound from it, like footsteps or a door.', ...RECORD },
    { text: 'Press Write a song for me.', ...WRITE },
    { text: 'Change Mood to match the scene. Dark is good for scary parts.', when: 'mood', at: '#mood' },
    { text: 'Press Record voice, wait for four clicks, and read your scene over the music.', when: 'voice', at: '#rec-voice' }, SAVE] },
  { id: 'science', name: 'Sound detective', about: 'Find out why metal, wood and plastic sound different.', need: 'Three things to tap, and paper', genre: 'Rock', steps: [
    { text: 'Record a tap on something metal. Draw the red picture it makes.', ...RECORD },
    { text: 'Do the same with wood, then plastic.', when: 'sound', times: 2, at: '#source-pic' },
    { text: 'Which picture is longest? Write down why you think that is.' },
    { text: 'Use your favorite one to write a song.', ...WRITE }, SAVE] },
  { id: 'nature', name: 'Nature remix', about: 'Bring a sound from outside into a calm song.', need: 'A phone or laptop outside', genre: 'Lo-fi', steps: [
    { text: 'Record a bird, some leaves or the rain. You can also upload a recording from a phone.', ...RECORD },
    { text: 'Press Write a song for me.', ...WRITE },
    { text: 'Click a track, then Sounds, then Add a layer. Add Your sound.', ...SOUNDS }, SAVE] },
  { id: 'ad', name: 'Make a jingle', about: 'Write a short, catchy tune for something you invented.', need: 'An idea for something to sell', genre: 'Pop', steps: [
    { text: 'Record a sound your invention would make.', ...RECORD },
    { text: 'Press Write a song for me.', ...WRITE },
    { text: 'Keep the best part. Click the blocks you don\'t want and press Delete.', when: 'delete', at: '#timeline' },
    { text: 'Press Record voice, wait for four clicks, and say your slogan.', when: 'voice', at: '#rec-voice' }, SAVE] },
];

let project = null, ticks = [], tally = 0; // the idea being followed, which steps are done, and progress on a repeated step
const todo = make('details', 'todo');
todo.hidden = true;
document.body.append(todo);

function startIdea(idea) {
  closeWelcome();
  project = idea;
  ticks = idea.steps.map(() => false);
  tally = 0;
  const genre = $('genre-style');
  genre.value = [...genre.options].find((o) => o.text === idea.genre).value;
  genre.dispatchEvent(new Event('change'));
  todo.open = true;
  showIdea();
  pointTo(idea.steps[0].at);
}
function endIdea() {
  project = null;
  todo.hidden = true;
  remember('dsynth-idea', null);
}
function showIdea() {
  const finished = ticks.every(Boolean), left = make('ol'), foot = make('div', 'row'), stop = make('button', 'pill', finished ? 'Done' : 'Stop this project');
  todo.hidden = false;
  project.steps.forEach((s, i) => {
    const item = make('li', ticks[i] ? 'ticked' : ''), label = make('label'), box = make('input');
    box.type = 'checkbox';
    box.checked = ticks[i];
    box.onchange = () => { ticks[i] = box.checked; tally = 0; showIdea(); };
    label.append(box, make('span', '', s.text));
    item.append(label);
    if (s.at && !ticks[i] && ticks.slice(0, i).every(Boolean)) {   // only the next step gets a pointer
      const where = make('button', 'where', 'Where is it?');
      where.onclick = () => pointTo(s.at);
      item.append(where);
    }
    left.append(item);
  });
  stop.onclick = endIdea;
  foot.append(stop);
  if (finished) {
    const more = make('button', 'pill go', 'Try another idea');
    more.onclick = () => { endIdea(); openWelcome('ideas'); };
    foot.prepend(more);
  }
  const open = todo.open;
  todo.replaceChildren(make('summary', '', `${project.name}: ${finished ? 'finished!' : `${ticks.filter(Boolean).length} of ${ticks.length} done`}`), left, foot);
  todo.open = open;
  remember('dsynth-idea', JSON.stringify({ id: project.id, ticks }));
}

document.addEventListener('did', ({ detail }) => {
  if (step >= 0 && detail === 'no sound') coach.querySelector('.coach-done').textContent = 'Oops, I couldn\'t use that one. Try again, a bit louder and closer.';
  if (step >= 0 && !moving) {
    const { when, times = 1 } = LESSON[step];
    if (detail === when && ++count >= times) {
      coach.querySelector('.coach-done').textContent = ['Nice!', 'Great!', 'You got it!', 'Awesome!'][step % 4];
      moving = setTimeout(() => showStep(step + 1), 1500);
    }
  }
  const next = ticks.indexOf(false);
  if (project && next >= 0 && project.steps[next].when === detail && ++tally >= (project.steps[next].times ?? 1)) {
    ticks[next] = true;
    tally = 0;
    showIdea();
  }
});

/* ---------- The start screen ---------- */
const welcome = $('welcome');
function openWelcome(page = 'start', title) {
  endLesson();
  $('welcome-start').hidden = page !== 'start';
  $('welcome-ideas').hidden = page !== 'ideas';
  $('ideas-title').textContent = title ?? 'Pick a project';
  if (!welcome.open) welcome.showModal();
  welcome.scrollTop = 0;
}
function closeWelcome() { if (welcome.open) welcome.close(); }

for (const idea of IDEAS) {
  const card = make('button', 'idea');
  card.append(make('strong', '', idea.name), make('span', '', idea.about), make('small', '', `You need: ${idea.need.toLowerCase()}`));
  card.onclick = () => startIdea(idea);
  $('ideas').append(card);
}
$('choose-lesson').onclick = startLesson;
$('choose-ideas').onclick = () => openWelcome('ideas');
$('choose-play').onclick = closeWelcome;
$('ideas-back').onclick = () => openWelcome();
$('ideas-close').onclick = closeWelcome;
$('help').onclick = () => openWelcome();
$('help-ideas').onclick = () => openWelcome('ideas');
$('welcome-off').checked = recall('dsynth-welcome') === 'off';
$('welcome-off').onchange = () => remember('dsynth-welcome', $('welcome-off').checked ? 'off' : null);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && step >= 0 && !welcome.open) endLesson(); });

// `returning` is true when a saved song was opened
export function openGuide(returning) {
  if (returning) $('play-title').textContent = 'Back to my song';
  try {
    const saved = JSON.parse(recall('dsynth-idea')), idea = IDEAS.find((i) => i.id === saved?.id);
    if (idea && saved.ticks.length === idea.steps.length) { project = idea; ticks = saved.ticks; todo.open = true; showIdea(); }
  } catch { /* nothing saved */ }
  if (!$('welcome-off').checked) openWelcome();
}
