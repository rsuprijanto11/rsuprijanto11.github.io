// The evolution itself. A patch's own bytes are its genes.
import { GENES, blankPatch } from './dx7.js';

const pick = (n) => Math.floor(Math.random() * n);

export function randomPatch() {
  const p = blankPatch();
  for (const [i, max] of GENES) p[i] = pick(max + 1);
  return p;
}

// Two-point crossover: the child is one parent with a run of the other's bytes
export function cross(a, b) {
  const child = a.slice();
  let from = pick(GENES.length), to = pick(GENES.length);
  if (from > to) [from, to] = [to, from];
  for (let g = from; g <= to; g++) child[GENES[g][0]] = b[GENES[g][0]];
  return child;
}

// Changes at least one gene: half the time a small nudge, half the time a completely new value
export function mutate(p, rate) {
  const change = ([i, max]) => {
    if (Math.random() < 0.5) p[i] = pick(max + 1);
    else {
      const size = Math.max(1, Math.round(max * 0.1));
      p[i] = Math.min(max, Math.max(0, p[i] + (Math.random() < 0.5 ? -1 : 1) * (1 + pick(size))));
    }
  };
  change(GENES[pick(GENES.length)]);
  for (const g of GENES) if (Math.random() < rate) change(g);
  return p;
}

// Drops the worse half, then refills the population with crossed and mutated copies of the survivors.
// `scored` is a list of { patch, score }. Survivors keep their scores, so only `children` need playing.
export function breed(scored, rate) {
  const survivors = [...scored].sort((a, b) => b.score - a.score).slice(0, Math.ceil(scored.length / 2));
  const parent = () => survivors[Math.min(pick(survivors.length), pick(survivors.length))].patch;
  const children = [];
  while (survivors.length + children.length < scored.length) {
    const a = parent();
    children.push(mutate(Math.random() < 0.6 ? cross(a, parent()) : a.slice(), rate));
  }
  return { survivors, children };
}
