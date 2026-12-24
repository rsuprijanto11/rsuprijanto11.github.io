// Robot: multiplies the sound by a buzzing tone. It's great on voices.
const plugin = {
  name: 'Robot',
  knobs: [
    { id: 'buzz', name: 'Buzz', min: 20, max: 300, start: 70 },          // how fast it buzzes, in times per second
    { id: 'amount', name: 'Amount', min: 0, max: 1, start: 0.85 },
  ],
  make(rate) {
    let turn = 0;
    return (left, right, knobs) => {
      for (let i = 0; i < left.length; i++) {
        turn = (turn + knobs.buzz / rate) % 1;
        const change = 1 - knobs.amount + knobs.amount * 1.4 * Math.sin(2 * Math.PI * turn);
        left[i] *= change;
        right[i] *= change;
      }
    };
  },
};
