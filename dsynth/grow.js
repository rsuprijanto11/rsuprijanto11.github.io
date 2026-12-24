// Breeds one in-tune instrument with the tone of a sound, for a set time
const loading = import('./engine.js');

// How full a note is, from 0 to 1. A spike followed by near silence scores low, whatever its tone.
function fullness(sound, SR) {
  let peak = 0, sum = 0;
  const n = SR * 0.4;
  for (const v of sound) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) sum += sound[i] ** 2;
  return peak ? Math.min(1, Math.sqrt(sum / n) / peak / 0.35) : 0;
}

onmessage = async ({ data: { sound, note, seconds } }) => {
  const { SR, setTarget, holdTone, scoreSound, render, randomPatch, breed } = await loading;
  setTarget(holdTone(sound, note < 48));
  const score = (patch) => {
    const played = render(patch, { note, hold: 0.8, length: 1 });
    return { patch, score: scoreSound(played).score * fullness(played, SR) };
  };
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
