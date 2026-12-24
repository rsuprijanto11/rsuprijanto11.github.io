// Plays patches on the built-in synth and scores them, away from the page's main thread
const loading = import('./engine.js');

onmessage = async ({ data: { target, id, note, patch } }) => {
  const engine = await loading;
  if (target) { engine.setTarget(target); return; }
  const { score, mels } = engine.scoreSound(engine.render(patch, note));
  postMessage({ id, score, mels }, [mels.buffer]);
};
