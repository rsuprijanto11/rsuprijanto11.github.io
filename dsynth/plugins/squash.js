// Makes the quiet parts as loud as the loud parts, separately for low, middle and high sounds.
// Producers call this multiband compression. Add it more than once for a really crushed sound.
const plugin = {
  name: 'Squash',
  knobs: [
    { id: 'amount', name: 'Amount', min: 0, max: 1, start: 0.6 },
    { id: 'speed', name: 'Speed', min: 0, max: 1, start: 0.6 },
    { id: 'low', name: 'Low', min: 0, max: 2, start: 1 },
    { id: 'high', name: 'High', min: 0, max: 2, start: 1 },
  ],
  make(rate) {
    const cut = (hz) => 1 - Math.exp(-2 * Math.PI * hz / rate), low = cut(200), high = cut(2500);
    let la = 0, lb = 0, ra = 0, rb = 0, loudLow = 0, loudMid = 0, loudHigh = 0;
    // Turns a part towards the same loudness, but leaves near silence alone
    const lift = (loud, amount) => 1 - amount + amount * Math.min(8, 0.25 / Math.max(0.004, loud));
    return (left, right, knobs) => {
      const fall = Math.exp(-1 / (rate * (0.3 - 0.27 * knobs.speed)));
      for (let i = 0; i < left.length; i++) {
        const l = left[i], r = right[i];
        la += low * (l - la); lb += high * (l - lb);
        ra += low * (r - ra); rb += high * (r - rb);
        loudLow = Math.max(Math.abs(la), Math.abs(ra), loudLow * fall);
        loudMid = Math.max(Math.abs(lb - la), Math.abs(rb - ra), loudMid * fall);
        loudHigh = Math.max(Math.abs(l - lb), Math.abs(r - rb), loudHigh * fall);
        const a = knobs.low * lift(loudLow, knobs.amount), b = lift(loudMid, knobs.amount), c = knobs.high * lift(loudHigh, knobs.amount);
        left[i] = Math.tanh(la * a + (lb - la) * b + (l - lb) * c);
        right[i] = Math.tanh(ra * a + (rb - ra) * b + (r - rb) * c);
      }
    };
  },
};
