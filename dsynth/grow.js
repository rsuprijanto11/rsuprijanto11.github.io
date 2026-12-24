// Breeds one in-tune instrument with the tone of a sound, for a set time
const loading = import('./engine.js');

onmessage = async ({ data: { sound, note, seconds } }) => {
  const { setTarget, holdTone, scoreSound, render, randomPatch, breed } = await loading;
  setTarget(holdTone(sound, note < 48));
  const score = (patch) => ({ patch, score: scoreSound(render(patch, { note, hold: 0.8, length: 1 })).score });
  const start = performance.now();
  let people = Array.from({ length: 24 }, () => score(randomPatch(true)));
  for (;;) {
    people.sort((a, b) => b.score - a.score);
    const done = (performance.now() - start) / 1000 / seconds;
    if (done >= 1) break;
    postMessage({ done });
    const { survivors, children } = breed(people.map((p) => p.patch), 0.05, true);
    people = [...people.slice(0, survivors), ...children.map(score)];
  }
  postMessage({ patch: people[0].patch });
};
