// Crunch: pushes the sound until it distorts, and can make it sound like an old video game
const plugin = {
  name: 'Crunch',
  knobs: [
    { id: 'push', name: 'Push', min: 1, max: 30, start: 6 },
    { id: 'retro', name: 'Retro', min: 0, max: 1, start: 0 },
    { id: 'volume', name: 'Volume', min: 0, max: 1, start: 0.6 },
  ],
  make() {
    let count = 0, l = 0, r = 0;
    return (left, right, knobs) => {
      const steps = 2 ** (12 - knobs.retro * 9), skip = 1 + Math.round(knobs.retro * 11);
      for (let i = 0; i < left.length; i++) {
        if (count++ % skip === 0) {                      // retro holds each number longer, and rounds it off
          l = Math.round(Math.tanh(left[i] * knobs.push) * steps) / steps;
          r = Math.round(Math.tanh(right[i] * knobs.push) * steps) / steps;
        }
        left[i] = l * knobs.volume;
        right[i] = r * knobs.volume;
      }
    };
  },
};
