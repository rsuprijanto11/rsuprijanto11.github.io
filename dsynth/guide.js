// The step-by-step tutorial, and project ideas with a checklist.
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

/* ---------- The tutorial ---------- */
// `page` and `at` are where to point. `when` is what to wait for, and `times` how often. Steps without `when` just have a button.
const LESSON = [
  { page: 'sounds', at: '#add-sounds', when: 'sound', title: 'Catch a sound',
    text: 'Press Record a sound, make any noise, then press Stop. Drag the red handles to pick your favorite part, press Everything, then Use it. No microphone? Try an everyday sound from the list.' },
  { page: 'sounds', at: '#kit', when: 'tap', times: 3, title: 'Meet your band',
    text: 'These are your six instruments. The ones you chose are made from your noise. Tap three of them to hear what they sound like.' },
  { page: 'sounds', at: '#kit .inst:nth-child(6)', when: 'choose', title: 'You choose',
    text: 'You decide what each one plays. Open the list under Melody and pick a ready-made one, like Bells.' },
  { page: 'sounds', at: '#next', when: 'page timeline', title: 'On to the music',
    text: 'Happy with your band? Press Next to go to the timeline, where songs get made.' },
  { page: 'timeline', at: '#writer', when: 'write', title: 'Feeling stuck? Try generating',
    text: 'Dsynth can make drums, bass, chords and a melody for you. Pick a genre, then press the red Generate button.', before: openWriter },
  { page: 'timeline', at: '#timeline', when: 'clip', title: 'Look at your song',
    text: 'The song plays from left to right. Each colored block is a bit of music. Click any block to look inside it.' },
  { page: 'timeline', at: '#roll-box', when: 'note', title: 'Change the music',
    text: 'Each small box is one sound. Click an empty space to add one, or click a box to take it away. Press Loop to hear it over and over while you change it. You can\'t break it, because Undo brings everything back.',
    before: () => $('tab-notes').disabled || $('tab-notes').click() },
  { page: 'timeline', at: '.transport .main', when: 'voice', title: 'Add your voice',
    text: 'Press the red Voice button. Wait for four clicks, then say or sing anything, and press Stop. Your voice lands right on the timeline.' },
  { page: 'timeline', at: '#save-project', title: 'Keep your song',
    text: 'Press Save project to name it, and you\'ll find it on the home page. Download song gives you a file to share or hand in. On a phone, it\'s the arrow next to Save.' },
];

let step = -1, count = 0, moving = null;
const spot = make('div', 'spot'), coach = make('section', 'coach');
spot.hidden = coach.hidden = true;
coach.setAttribute('aria-live', 'polite');
coach.setAttribute('aria-label', 'Tutorial');
document.body.append(spot, coach);

function openWriter() { if ($('writer').hidden) $('open-writer').click(); }
let go = () => {}, startProject = () => {}, progress = () => {};
async function startLesson() { await startProject('My first song'); showStep(0); }
function endLesson() {
  step = -1;
  clearTimeout(moving);
  moving = null;
  spot.hidden = coach.hidden = true;
}
function showStep(to) {
  clearTimeout(moving);
  moving = null;
  if (to >= LESSON.length) { endLesson(); return go('home'); }
  if (LESSON[to].page !== here) go(LESSON[to].page);
  step = to;
  count = 0;
  const { at, when, title, text, before } = LESSON[step];
  setTimeout(() => { if (step === to) before?.(); }, 40);
  const head = make('p', 'coach-step', `Step ${step + 1} of ${LESSON.length}`), done = make('p', 'coach-done'), buttons = make('div', 'row');
  const back = make('button', 'pill', 'Back'), next = make('button', when ? 'pill' : 'pill go', when ? 'Skip this step' : 'Finish'), quit = make('button', 'coach-quit', 'Close tutorial');
  back.hidden = !step;
  back.onclick = () => showStep(step - 1);
  next.onclick = () => showStep(step + 1);
  quit.onclick = endLesson;
  buttons.append(back, next, quit);
  coach.replaceChildren(head, make('h2', '', title), make('p', '', text), done, buttons);
  spot.hidden = coach.hidden = false;
  setTimeout(() => { if (step === to) makeRoom(document.querySelector(at)); }, 60);   // once the page has changed
  if (!following) follow();
}
// How far down the page is covered by the bars that stay at the top
function covered() {
  return $('steps').offsetHeight + 10;
}
// Scrolls so there's space for the note under the thing it points to. Something too tall starts at the top.
function makeRoom(el) {
  if (!el) return;
  const box = el.getBoundingClientRect(), need = box.height + coach.offsetHeight + 44, above = covered();
  const spare = Math.max(0, innerHeight - above - need) / 2;
  scrollBy({ top: box.top - above - spare, behavior: 'smooth' });
}
// Keeps the light and the note beside the thing they point to, even while the page scrolls
let following = false;
function follow() {
  following = step >= 0;
  if (!following) return;
  place(document.querySelector(LESSON[step].at));
  requestAnimationFrame(follow);
}
function place(el) {
  const box = el?.getBoundingClientRect(), gap = 14;
  spot.style.visibility = box?.width ? '' : 'hidden';
  if (box?.width) Object.assign(spot.style, { left: box.left - 6 + 'px', top: box.top - 6 + 'px', width: box.width + 12 + 'px', height: box.height + 12 + 'px' });
  const w = coach.offsetWidth, h = coach.offsetHeight, above = covered(), lowest = innerHeight - h - 12;
  let top = lowest, left = box?.width ? box.left + box.width / 2 - w / 2 : (innerWidth - w) / 2;
  if (box?.width) {
    if (box.bottom + gap + h < innerHeight - 8) top = box.bottom + gap;
    else if (box.top - gap - h > above) top = box.top - gap - h;
    else if (box.left - gap - w > 12) { left = box.left - gap - w; top = box.top; }
    else if (box.top - above > innerHeight - box.bottom) top = above;   // no room beside it, so cover as little as possible
  }
  coach.style.top = Math.max(above, Math.min(lowest, top)) + 'px';
  coach.style.left = Math.max(12, Math.min(innerWidth - w - 12, left)) + 'px';
}

// Lights up one thing for a moment, for "Where is it?"
let pointing;
async function pointTo({ page, at, before }) {
  if (step >= 0) return;
  if (page !== here) { go(page); await new Promise((done) => setTimeout(done, 200)); }
  before?.();
  const el = document.querySelector(at);
  if (!el) return;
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
// `when` ticks a step off by itself. `page` and `at` are where "Where is it?" points.
const RECORD = { when: 'sound', page: 'sounds', at: '#record' }, WRITE = { when: 'write', page: 'timeline', at: '#writer', before: openWriter };
const SAVE = { text: 'Press Download song to get a file you can hand in.', when: 'save', page: 'timeline', at: '#save' };
const VOICE = { when: 'voice', page: 'timeline', at: '#rec-voice' };
export const IDEAS = [
  { id: 'kitchen', name: 'Kitchen band', about: 'Make a whole song from one thing in your kitchen.', need: 'A cup, pot or spoon', genre: 'House', steps: [
    { text: 'Record one tap on a cup, pot or bowl. Shape it how you like, press Everything, then Use it.', ...RECORD },
    { text: 'Tap the instruments it made. Swap any you don\'t like for a ready-made one.', when: 'tap', times: 3, page: 'sounds', at: '#kit' },
    { text: 'Press Next, then the red Generate button.', ...WRITE },
    { text: 'Click the Melody track, then Sounds. Change the first sound to Your sound, so the cup plays the tune.', when: 'layers', page: 'timeline', at: '#panel' }, SAVE] },
  { id: 'name', name: 'My name is a beat', about: 'Turn your own name into a hip-hop song.', need: 'Your voice', genre: 'Hip-hop', steps: [
    { text: 'Record yourself saying your name.', ...RECORD },
    { text: 'Press Next, then the red Generate button. Listen for your name in the drums.', ...WRITE },
    { text: 'Click a red Drums block and add more squares on the Your sound row.', when: 'note', page: 'timeline', at: '#panel' }, SAVE] },
  { id: 'story', name: 'Story soundtrack', about: 'Make the music for a scene in a book, then read over it.', need: 'A book or your own story', genre: 'Lo-fi', steps: [
    { text: 'Pick a scene. Record a sound from it, like footsteps or a door.', ...RECORD },
    { text: 'Press Next, then the red Generate button.', ...WRITE },
    { text: 'Change Mood to match the scene. Dark is good for scary parts.', when: 'mood', page: 'timeline', at: '#mood' },
    { text: 'Press the red Voice button, wait for four clicks, and read your scene over the music.', ...VOICE }, SAVE] },
  { id: 'science', name: 'Sound detective', about: 'Find out why metal, wood and plastic sound different.', need: 'Three things to tap, and paper', genre: 'Rock', steps: [
    { text: 'Record a tap on something metal, and name it Metal.', ...RECORD },
    { text: 'Do the same with wood, then plastic.', when: 'sound', times: 2, page: 'sounds', at: '#record' },
    { text: 'Look at the three red pictures side by side. Which sound lasts longest? Write down why you think that is.', page: 'sounds', at: '#my-sounds' },
    { text: 'Choose a different one for the kick, the snare and the hi-hat.', when: 'choose', times: 2, page: 'sounds', at: '#kit' },
    { text: 'Press Next, then the red Generate button.', ...WRITE }, SAVE] },
  { id: 'nature', name: 'Nature remix', about: 'Bring a sound from outside into a calm song.', need: 'A phone or laptop outside', genre: 'Lo-fi', steps: [
    { text: 'Record a bird, some leaves or the rain. You can also upload a recording from a phone.', ...RECORD },
    { text: 'Choose something soft for the Melody, like Flute or Strings.', when: 'choose', page: 'sounds', at: '#kit .inst:nth-child(6)' },
    { text: 'Press Next, then the red Generate button.', ...WRITE },
    { text: 'Click a track, then Sounds, then Add a layer. Add Your sound.', when: 'layers', page: 'timeline', at: '#panel' }, SAVE] },
  { id: 'ad', name: 'Make a jingle', about: 'Write a short, catchy tune for something you invented.', need: 'An idea for something to sell', genre: 'Pop', steps: [
    { text: 'Record a sound your invention would make.', ...RECORD },
    { text: 'Press Next, then the red Generate button.', ...WRITE },
    { text: 'Keep the best part. Click the blocks you don\'t want and press Delete.', when: 'delete', page: 'timeline', at: '#timeline' },
    { text: 'Press the red Voice button, wait for four clicks, and say your slogan.', ...VOICE }, SAVE] },
];

let project = null, ticks = [], tally = 0; // the idea being followed, which steps are done, and progress on a repeated step
const todo = make('details', 'todo');
todo.hidden = true;
document.body.append(todo);

// Shows the checklist for a project that's following an idea
export function openIdea({ id, ticks: saved }) {
  const idea = IDEAS.find((i) => i.id === id);
  if (!idea) return;
  project = idea;
  ticks = idea.steps.map((_, i) => !!saved[i]);
  tally = 0;
  todo.open = true;
  showIdea();
}
export function closeIdea() {
  project = null;
  todo.hidden = true;
}
export const ideaProgress = () => project && { id: project.id, ticks };
function showIdea() {
  const finished = ticks.every(Boolean), left = make('ol'), foot = make('div', 'row'), stop = make('button', 'pill', finished ? 'Done' : 'Hide this list');
  todo.hidden = ['home', 'new', 'help', 'mission'].includes(here);
  project.steps.forEach((s, i) => {
    const item = make('li', ticks[i] ? 'ticked' : ''), label = make('label'), box = make('input');
    box.type = 'checkbox';
    box.checked = ticks[i];
    box.onchange = () => { ticks[i] = box.checked; tally = 0; showIdea(); progress(); };
    label.append(box, make('span', '', s.text));
    item.append(label);
    if (s.at && !ticks[i] && ticks.slice(0, i).every(Boolean)) {   // only the next step gets a pointer
      const where = make('button', 'where', 'Where is it?');
      where.onclick = () => pointTo(s);
      item.append(where);
    }
    left.append(item);
  });
  stop.onclick = () => { closeIdea(); progress(); };
  foot.append(stop);
  if (finished) {
    const more = make('button', 'pill go', 'Try another idea');
    more.onclick = () => go('new');
    foot.prepend(more);
  }
  const open = todo.open;
  todo.replaceChildren(make('summary', '', `${project.name}: ${finished ? 'finished!' : `${ticks.filter(Boolean).length} of ${ticks.length} done`}`), left, foot);
  todo.open = open;
}

let here = 'home';                         // the page that's showing
document.addEventListener('did', ({ detail }) => {
  if (detail.startsWith('page ')) {
    here = detail.slice(5);
    if (['home', 'new', 'help', 'mission'].includes(here)) endLesson();
    todo.hidden = !project || ['home', 'new', 'help', 'mission'].includes(here);
  }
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
    progress();
  }
});

export function setUpGuide(app) {
  ({ go, startProject, onProgress: progress } = app);
  $('learn').onclick = $('lesson-card').onclick = startLesson;
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && step >= 0) endLesson(); });
