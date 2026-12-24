// Big room: thousands of tiny echoes, the way sound bounces around a hall
const plugin = {
  name: 'Big room',
  knobs: [
    { id: 'size', name: 'Size', min: 0, max: 1, start: 0.6 },
    { id: 'amount', name: 'Amount', min: 0, max: 1, start: 0.3 },
  ],
  make(rate) {
    // Four echo lines with uneven lengths feed into each other, so the echoes never line up
    const lines = [0.0297, 0.0371, 0.0411, 0.0437].map((s) => new Float32Array(Math.round(s * rate)));
    const at = [0, 0, 0, 0], soft = [0, 0, 0, 0], out = [0, 0, 0, 0];
    return (left, right, knobs) => {
      const keep = 0.72 + knobs.size * 0.255;
      for (let i = 0; i < left.length; i++) {
        for (let k = 0; k < 4; k++) out[k] = lines[k][at[k]];
        const half = (out[0] + out[1] + out[2] + out[3]) / 2;
        for (let k = 0; k < 4; k++) {
          soft[k] += 0.45 * ((out[k] - half) * keep - soft[k]);          // walls soak up high sounds first
          lines[k][at[k]] = (k % 2 ? right[i] : left[i]) * 0.9 + soft[k];
          at[k] = (at[k] + 1) % lines[k].length;
        }
        left[i] += (out[0] + out[2]) * knobs.amount;
        right[i] += (out[1] + out[3]) * knobs.amount;
      }
    };
  },
};
