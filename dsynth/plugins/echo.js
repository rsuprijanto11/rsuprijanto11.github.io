// Echo: plays the sound again a moment later, a little quieter each time.
//
// This is a good one to copy. A plug-in is a file with one thing in it, called `plugin`:
//   name    what it's called
//   knobs   the sliders people get, each with an id, a name, its lowest and highest value, and where it starts
//   make    runs once. Set up anything the effect needs to remember, then return the function that changes the sound.
// That function is given about 3 thousandths of a second at a time, as two lists of numbers from -1 to 1:
// one for the left speaker and one for the right. Change the numbers in the lists and that's what you hear.

const plugin = {
  name: 'Echo',
  knobs: [
    { id: 'time', name: 'Time', min: 0.05, max: 1, start: 0.33 },        // seconds between echoes
    { id: 'repeats', name: 'Repeats', min: 0, max: 0.85, start: 0.4 },   // how much of each echo comes back
    { id: 'amount', name: 'Amount', min: 0, max: 1, start: 0.35 },
  ],
  make(rate) {                             // `rate` is how many numbers make one second of sound
    const size = Math.ceil(rate * 1.1), oldLeft = new Float32Array(size), oldRight = new Float32Array(size);
    let at = 0;
    return (left, right, knobs) => {
      const back = Math.round(knobs.time * rate);
      for (let i = 0; i < left.length; i++) {
        const from = (at - back + size) % size, l = oldLeft[from], r = oldRight[from];
        oldLeft[at] = left[i] + r * knobs.repeats;       // each side feeds the other, so echoes bounce across
        oldRight[at] = right[i] + l * knobs.repeats;
        left[i] += l * knobs.amount;
        right[i] += r * knobs.amount;
        at = (at + 1) % size;
      }
    };
  },
};
