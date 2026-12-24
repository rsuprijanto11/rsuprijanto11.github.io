// DX7 patches (the 155-byte voice format) and a small FM synth that plays them.
// The synth covers what evolution uses: 32 algorithms, feedback, envelopes, tuning and rate scaling.
// It leaves out the LFO, pitch envelope and keyboard level scaling, and every patch keeps those off.

export const SR = 44100;
export const PATCH_SIZE = 155;

// Each operator is 21 bytes, stored from operator 6 down to operator 1.
const OP = 21, R1 = 0, L1 = 4, RS = 13, OL = 16, MODE = 17, COARSE = 18, FINE = 19, DETUNE = 20;
const ALG = 134, FEEDBACK = 135;
const opBase = (op) => (5 - op) * OP;   // op is 0 to 5, for operators 1 to 6

// Bytes evolution may change, as [index, highest value]
export const GENES = [];
for (let op = 5; op >= 0; op--) {
  const b = opBase(op);
  for (let i = 0; i < 8; i++) GENES.push([b + R1 + i, 99]);
  GENES.push([b + RS, 7], [b + OL, 99], [b + MODE, 1], [b + COARSE, 31], [b + FINE, 99], [b + DETUNE, 14]);
}
GENES.push([ALG, 31], [FEEDBACK, 7]);

// Every parameter at its neutral value
export function blankPatch(name = 'BREEDER') {
  const p = new Uint8Array(PATCH_SIZE);
  for (let op = 0; op < 6; op++) p[opBase(op) + DETUNE] = 7;
  p.fill(99, 126, 130);     // pitch envelope rates
  p.fill(50, 130, 134);     // pitch envelope levels: 50 is no change
  p[136] = 1;               // oscillators restart on every note
  p[137] = 35;              // LFO speed (its depth is 0)
  p[144] = 24;              // no transpose
  setName(p, name);
  return p;
}

export function setName(p, name) {
  const s = name.toUpperCase().replace(/[^\x20-\x7e]/g, ' ').padEnd(10).slice(0, 10);
  for (let i = 0; i < 10; i++) p[145 + i] = s.charCodeAt(i);
}

// Single voice bulk dump, which goes to the synth's edit buffer rather than its saved memory
export function toSysex(p, channel = 0) {
  let sum = 0;
  for (const v of p) sum += v;
  return Uint8Array.from([0xf0, 0x43, channel & 15, 0, 0x01, 0x1b, ...p, -sum & 127, 0xf7]);
}

export const algorithmOf = (p) => p[ALG] + 1;

// The 32 algorithms: "2>1" means operator 2 modulates operator 1.
// Then the operators you hear, then the feedback path (from, to).
const ALGORITHMS = [
  ['2>1 6>5 5>4 4>3', '13', '66'], ['2>1 6>5 5>4 4>3', '13', '22'],
  ['3>2 2>1 6>5 5>4', '14', '66'], ['3>2 2>1 6>5 5>4', '14', '46'],
  ['2>1 4>3 6>5', '135', '66'], ['2>1 4>3 6>5', '135', '56'],
  ['2>1 4>3 5>3 6>5', '13', '66'], ['2>1 4>3 5>3 6>5', '13', '44'],
  ['2>1 4>3 5>3 6>5', '13', '22'], ['3>2 2>1 5>4 6>4', '14', '33'],
  ['3>2 2>1 5>4 6>4', '14', '66'], ['2>1 4>3 5>3 6>3', '13', '22'],
  ['2>1 4>3 5>3 6>3', '13', '66'], ['2>1 4>3 5>4 6>4', '13', '66'],
  ['2>1 4>3 5>4 6>4', '13', '22'], ['2>1 3>1 5>1 4>3 6>5', '1', '66'],
  ['2>1 3>1 5>1 4>3 6>5', '1', '22'], ['2>1 3>1 4>1 5>4 6>5', '1', '33'],
  ['3>2 2>1 6>4 6>5', '145', '66'], ['3>1 3>2 5>4 6>4', '124', '33'],
  ['3>1 3>2 6>4 6>5', '1245', '33'], ['2>1 6>3 6>4 6>5', '1345', '66'],
  ['3>2 6>4 6>5', '1245', '66'], ['6>3 6>4 6>5', '12345', '66'],
  ['6>4 6>5', '12345', '66'], ['3>2 5>4 6>4', '124', '66'],
  ['3>2 5>4 6>4', '124', '33'], ['2>1 4>3 5>4', '136', '55'],
  ['4>3 6>5', '1235', '66'], ['4>3 5>4', '1236', '55'],
  ['6>5', '12345', '66'], ['', '123456', '66'],
].map(([links, carriers, fb]) => {
  const mods = [[], [], [], [], [], []];
  for (const l of links.split(' ').filter(Boolean)) mods[l[2] - 1].push(l[0] - 1);
  return { mods, carriers: [...carriers].map((c) => c - 1), from: fb[0] - 1, to: fb[1] - 1 };
});

const TABLE = 8192, SINE = new Float32Array(TABLE);
for (let i = 0; i < TABLE; i++) SINE[i] = Math.sin(2 * Math.PI * i / TABLE);

// The synth's 0-99 levels become 0-127 steps of 0.75 dB, with a steeper curve at the bottom
const LOW = [0, 5, 9, 13, 17, 20, 23, 25, 27, 29, 31, 33, 35, 37, 39, 41, 42, 43, 45, 46];
const steps = (v) => (v < 20 ? LOW[v] : 28 + v);

const BLOCK = 32, TOP = 15.125;   // envelope levels are in octaves; TOP is full volume

// Plays one note and returns mono audio. The key is released after `hold` seconds.
export function render(p, { note = 60, hold = 1, length = 1.5, sr = SR } = {}) {
  const n = Math.round(length * sr), out = new Float32Array(n);
  const { mods, carriers, from, to } = ALGORITHMS[p[ALG]];
  const f0 = 440 * 2 ** ((note - 69) / 12);
  const blockTime = BLOCK / sr, keyUp = hold * sr;

  const inc = new Float64Array(6), phase = new Float64Array(6), y = new Float64Array(6);
  const gain = new Float64Array(6), slope = new Float64Array(6);
  const env = [];
  for (let op = 0; op < 6; op++) {
    const b = opBase(op), c = p[b + COARSE], fine = p[b + FINE];
    const hz = p[b + MODE]
      ? 10 ** ((c & 3) + fine / 100)
      : f0 * (c || 0.5) * (1 + fine / 100) * 2 ** ((p[b + DETUNE] - 7) / 1200);
    inc[op] = hz / sr * TABLE;
    const boost = (p[b + RS] * Math.min(31, Math.max(0, Math.floor(note / 3) - 7))) >> 3;
    const rate = [], level = [];
    for (let i = 0; i < 4; i++) {
      const q = Math.min(63, ((p[b + R1 + i] * 41) >> 6) + boost);
      rate.push(0.2819 / 6.02 * 2 ** (q / 4) * blockTime);              // octaves per block
      level.push(Math.max(0, (steps(p[b + L1 + i]) + steps(p[b + OL]) - 254) / 8 + TOP));
    }
    env.push({ rate, level, stage: 0, now: level[3] });
  }

  const amp = (l) => (l <= 0.1 ? 0 : 2 ** (l - TOP));
  const step = (e) => {
    if (e.stage < 4 && !(e.stage === 3 && e.now === e.level[3])) {
      const goal = e.level[e.stage], r = e.rate[e.stage];
      if (e.now < goal) {                                              // attack: fast, then easing in
        e.now = Math.max(e.now, Math.min(goal, 6.7));
        e.now = Math.min(goal, e.now + (17 - e.now) * r);
      } else e.now = Math.max(goal, e.now - r);                        // decay: steady dB per second
      if (e.now === goal && e.stage < 2) e.stage++;                    // stage 2 holds until key up
    }
    return amp(e.now);
  };
  for (let op = 0; op < 6; op++) gain[op] = amp(env[op].now);

  const fbAmount = p[FEEDBACK] ? TABLE * 0.5 * 2 ** (p[FEEDBACK] - 7) : 0;
  const DEPTH = TABLE * 2, scale = 1 / carriers.length;                // full level modulates by 2 cycles
  let fb1 = 0, fb2 = 0, released = false;
  for (let start = 0; start < n; start += BLOCK) {
    if (!released && start >= keyUp) { released = true; for (const e of env) e.stage = 3; }
    for (let op = 0; op < 6; op++) slope[op] = (step(env[op]) - gain[op]) / BLOCK;
    const end = Math.min(n, start + BLOCK);
    for (let i = start; i < end; i++) {
      for (let op = 5; op >= 0; op--) {
        const g = (gain[op] += slope[op]);
        phase[op] += inc[op];
        if (phase[op] >= TABLE) phase[op] %= TABLE;
        if (g < 1e-7) { y[op] = 0; continue; }
        let m = 0;
        const list = mods[op];
        for (let k = 0; k < list.length; k++) m += y[list[k]];
        let at = phase[op] + m * DEPTH;
        if (op === to) at += (fb1 + fb2) * 0.5 * fbAmount;
        y[op] = SINE[Math.floor(at) & (TABLE - 1)] * g;
      }
      fb2 = fb1; fb1 = y[from];
      let s = 0;
      for (let k = 0; k < carriers.length; k++) s += y[carriers[k]];
      out[i] = s * scale;
    }
  }
  return out;
}
