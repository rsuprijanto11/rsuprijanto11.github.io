// Plays patches on the built-in synth and scores them against the target, away from the page's main thread
import { render } from './dx7.js';
import { analyse, match } from './analysis.js';

onmessage = ({ data: { id, target, note, patch } }) => {
  const { mels, mfcc, frames } = analyse(render(patch, note));
  postMessage({ id, mels, score: match(target, { mfcc, frames }) }, [mels.buffer]);
};
