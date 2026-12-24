// DX7 patches (the 155-byte voice format) and a small FM synth that plays them.
// The synth covers what evolution uses: 32 algorithms, feedback, envelopes, tuning and rate scaling.
// It leaves out the LFO, pitch envelope and keyboard level scaling, and every patch keeps those off.
#pragma once
#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

constexpr int SR = 44100;                  // samples per second
constexpr int PATCH_SIZE = 155;
constexpr double PI = 3.14159265358979323846;

using Patch = std::array<uint8_t, PATCH_SIZE>;
using Sound = std::vector<float>;          // mono audio, -1 to 1

struct Note {
  int note;              // MIDI note number: 60 is middle C
  double hold, length;   // seconds the key is held, and seconds in total
};

// Where each setting sits. Every operator is 21 bytes, stored from operator 6 down to operator 1.
enum { RATES = 0, LEVELS = 4, RATE_SCALING = 13, OUTPUT_LEVEL = 16, FIXED = 17, COARSE = 18, FINE = 19, DETUNE = 20 };
enum { ALGORITHM = 134, FEEDBACK = 135, NAME = 145 };
inline int opBase(int op) { return (5 - op) * 21; }   // op is 0 to 5, for operators 1 to 6

// The bytes evolution may change, and the highest value of each
struct Gene { int index, max; };
inline const std::vector<Gene>& genes() {
  static const std::vector<Gene> list = [] {
    std::vector<Gene> g;
    for (int op = 5; op >= 0; op--) {
      const int b = opBase(op);
      for (int i = 0; i < 8; i++) g.push_back({b + RATES + i, 99});
      for (Gene x : {Gene{RATE_SCALING, 7}, {OUTPUT_LEVEL, 99}, {FIXED, 1}, {COARSE, 31}, {FINE, 99}, {DETUNE, 14}})
        g.push_back({b + x.index, x.max});
    }
    g.push_back({ALGORITHM, 31});
    g.push_back({FEEDBACK, 7});
    return g;
  }();
  return list;
}

// Names are 10 plain capital characters
inline void setName(Patch& p, const std::string& name) {
  for (size_t i = 0; i < 10; i++) {
    const unsigned char c = i < name.size() ? name[i] : ' ';
    p[NAME + i] = c >= 32 && c < 127 ? std::toupper(c) : ' ';
  }
}

// Every setting at its neutral value
inline Patch blankPatch() {
  Patch p{};
  for (int op = 0; op < 6; op++) p[opBase(op) + DETUNE] = 7;
  for (int i = 126; i < 130; i++) p[i] = 99;   // pitch envelope rates
  for (int i = 130; i < 134; i++) p[i] = 50;   // pitch envelope levels: 50 is no change
  p[136] = 1;                                  // oscillators restart on every note
  p[137] = 35;                                 // LFO speed (its depth is 0)
  p[144] = 24;                                 // no transpose
  setName(p, "BREEDER");
  return p;
}

// Single voice bulk dump, which goes to the synth's edit buffer rather than its saved memory
inline std::vector<uint8_t> toSysex(const Patch& p, int channel = 0) {
  std::vector<uint8_t> m = {0xf0, 0x43, uint8_t(channel & 15), 0x00, 0x01, 0x1b};
  int sum = 0;
  for (uint8_t v : p) { m.push_back(v); sum += v; }
  m.push_back(-sum & 127);
  m.push_back(0xf7);
  return m;
}

// 32 voice bulk dump, or "cartridge": each patch squeezed into 128 bytes. Software like Dexed loads these.
// On a real DX7 this replaces all 32 saved patches. Slots without a patch get a silent one.
inline std::vector<uint8_t> toCartridge(const std::vector<Patch>& patches) {
  std::vector<uint8_t> m = {0xf0, 0x43, 0x00, 0x09, 0x20, 0x00};
  for (size_t slot = 0; slot < 32; slot++) {
    Patch p = blankPatch();
    if (slot < patches.size()) p = patches[slot];
    else setName(p, "EMPTY");
    const auto put = [&](int v) { m.push_back(uint8_t(v)); };
    for (int op = 5; op >= 0; op--) {
      const uint8_t* o = &p[opBase(op)];
      for (int i = 0; i < 11; i++) put(o[i]);          // envelope and level scaling
      put(o[12] << 2 | o[11]);                         // level scaling curves
      put(o[DETUNE] << 3 | o[RATE_SCALING]);
      put(o[15] << 2 | o[14]);                         // velocity and tremolo sensitivity
      put(o[OUTPUT_LEVEL]);
      put(o[COARSE] << 1 | o[FIXED]);
      put(o[FINE]);
    }
    for (int i = 126; i < 135; i++) put(p[i]);         // pitch envelope and algorithm
    put(p[136] << 3 | p[FEEDBACK]);                    // oscillator restart
    for (int i = 137; i < 141; i++) put(p[i]);         // LFO speed, delay and depths
    put(p[143] << 4 | p[142] << 1 | p[141]);           // vibrato sensitivity, LFO shape and restart
    for (int i = 144; i < PATCH_SIZE; i++) put(p[i]);  // transpose and name
  }
  int sum = 0;
  for (size_t i = 6; i < m.size(); i++) sum += m[i];
  m.push_back(uint8_t(-sum & 127));
  m.push_back(0xf7);
  return m;
}

// Reads the patches in a DX7 file, which holds either one patch or 32. Files from the internet can have anything
// in them, so every value is kept within its limits.
inline std::vector<Patch> fromSysex(const std::vector<uint8_t>& data) {
  constexpr int OP_MOST[21] = {99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 3, 3, 7, 3, 7, 99, 1, 31, 99, 14};
  constexpr int REST_MOST[19] = {99, 99, 99, 99, 99, 99, 99, 99, 31, 7, 1, 99, 99, 99, 99, 1, 5, 7, 48};
  std::vector<Patch> found;
  const auto keep = [&](Patch p) {
    for (int i = 0; i < 126; i++) p[i] = std::min<int>(p[i], OP_MOST[i % 21]);
    for (int i = 0; i < 19; i++) p[126 + i] = std::min<int>(p[126 + i], REST_MOST[i]);
    std::string name(p.begin() + NAME, p.end());
    setName(p, name);
    found.push_back(p);
  };
  for (size_t at = 0; at + 163 <= data.size(); at++) {
    if (data[at] != 0xf0 || data[at + 1] != 0x43 || data[at + 2] > 15) continue;
    const uint8_t* body = &data[at + 6];
    if (data[at + 3] == 0) {
      Patch p;
      std::copy_n(body, PATCH_SIZE, p.begin());
      keep(p);
      at += 162;
    } else if (data[at + 3] == 9 && at + 4104 <= data.size()) {
      for (int slot = 0; slot < 32; slot++) {
        const uint8_t* v = body + slot * 128;
        Patch p{};
        for (int op = 0; op < 6; op++) {
          const uint8_t* o = v + op * 17;
          uint8_t* to = &p[op * 21];
          std::copy_n(o, 11, to);
          to[11] = o[11] & 3; to[12] = o[11] >> 2 & 3;
          to[13] = o[12] & 7; to[DETUNE] = o[12] >> 3 & 15;
          to[14] = o[13] & 3; to[15] = o[13] >> 2 & 7;
          to[OUTPUT_LEVEL] = o[14];
          to[FIXED] = o[15] & 1; to[COARSE] = o[15] >> 1 & 31;
          to[FINE] = o[16];
        }
        std::copy_n(v + 102, 9, &p[126]);
        p[135] = v[111] & 7; p[136] = v[111] >> 3 & 1;
        std::copy_n(v + 112, 4, &p[137]);
        p[141] = v[116] & 1; p[142] = v[116] >> 1 & 7; p[143] = v[116] >> 4 & 7;
        std::copy_n(v + 117, 11, &p[144]);
        keep(p);
      }
      at += 4103;
    }
  }
  return found;
}

// "2>1" means operator 2 modulates operator 1. Then the operators you hear, then the feedback path (from, to).
struct Algorithm { const char *links, *heard, *feedback; };
constexpr Algorithm ALGORITHMS[32] = {
  {"2>1 6>5 5>4 4>3", "13", "66"}, {"2>1 6>5 5>4 4>3", "13", "22"},
  {"3>2 2>1 6>5 5>4", "14", "66"}, {"3>2 2>1 6>5 5>4", "14", "46"},
  {"2>1 4>3 6>5", "135", "66"}, {"2>1 4>3 6>5", "135", "56"},
  {"2>1 4>3 5>3 6>5", "13", "66"}, {"2>1 4>3 5>3 6>5", "13", "44"},
  {"2>1 4>3 5>3 6>5", "13", "22"}, {"3>2 2>1 5>4 6>4", "14", "33"},
  {"3>2 2>1 5>4 6>4", "14", "66"}, {"2>1 4>3 5>3 6>3", "13", "22"},
  {"2>1 4>3 5>3 6>3", "13", "66"}, {"2>1 4>3 5>4 6>4", "13", "66"},
  {"2>1 4>3 5>4 6>4", "13", "22"}, {"2>1 3>1 5>1 4>3 6>5", "1", "66"},
  {"2>1 3>1 5>1 4>3 6>5", "1", "22"}, {"2>1 3>1 4>1 5>4 6>5", "1", "33"},
  {"3>2 2>1 6>4 6>5", "145", "66"}, {"3>1 3>2 5>4 6>4", "124", "33"},
  {"3>1 3>2 6>4 6>5", "1245", "33"}, {"2>1 6>3 6>4 6>5", "1345", "66"},
  {"3>2 6>4 6>5", "1245", "66"}, {"6>3 6>4 6>5", "12345", "66"},
  {"6>4 6>5", "12345", "66"}, {"3>2 5>4 6>4", "124", "66"},
  {"3>2 5>4 6>4", "124", "33"}, {"2>1 4>3 5>4", "136", "55"},
  {"4>3 6>5", "1235", "66"}, {"4>3 5>4", "1236", "55"},
  {"6>5", "12345", "66"}, {"", "123456", "66"},
};

// The synth's 0-99 levels become 0-127 steps of 0.75 dB, with a steeper curve at the bottom
inline int levelSteps(int v) {
  constexpr int LOW[] = {0, 5, 9, 13, 17, 20, 23, 25, 27, 29, 31, 33, 35, 37, 39, 41, 42, 43, 45, 46};
  return v < 20 ? LOW[v] : 28 + v;
}

// One operator's volume over time. Levels are in octaves, and TOP is full volume.
struct Envelope {
  static constexpr double TOP = 15.125;
  double rate[4], level[4], now;
  int stage = 0;

  double volume() const { return now <= 0.1 ? 0 : std::exp2(now - TOP); }

  double step() {
    const double goal = level[stage];
    if (now < goal) {                                       // attack: fast, then easing in
      now = std::max(now, std::min(goal, 6.7));
      now = std::min(goal, now + (17 - now) * rate[stage]);
    } else {
      now = std::max(goal, now - rate[stage]);              // decay: steady dB per second
    }
    if (now == goal && stage < 2) stage++;                  // stage 2 holds until the key is released
    return volume();
  }
};

// Plays one note
inline Sound render(const Patch& p, const Note& note) {
  constexpr int TABLE = 8192, BLOCK = 32;                   // envelopes move once per block
  static const std::vector<float> sine = [] {
    std::vector<float> t(TABLE);
    for (int i = 0; i < TABLE; i++) t[i] = float(std::sin(2 * PI * i / TABLE));
    return t;
  }();

  const Algorithm& algorithm = ALGORITHMS[p[ALGORITHM]];
  int mods[6][5], modCount[6] = {}, heard[6], heardCount = 0;
  for (const char* s = algorithm.links; *s; s += s[3] ? 4 : 3) {
    const int to = s[2] - '1';
    mods[to][modCount[to]++] = s[0] - '1';
  }
  for (const char* s = algorithm.heard; *s; s++) heard[heardCount++] = *s - '1';
  const int from = algorithm.feedback[0] - '1', to = algorithm.feedback[1] - '1';

  const double f0 = 440 * std::exp2((note.note - 69) / 12.0);
  double step[6], phase[6] = {}, y[6] = {}, gain[6], slope[6];
  Envelope env[6];
  for (int op = 0; op < 6; op++) {
    const uint8_t* o = &p[opBase(op)];
    const double hz = o[FIXED]
      ? std::pow(10, (o[COARSE] & 3) + o[FINE] / 100.0)
      : f0 * (o[COARSE] ? o[COARSE] : 0.5) * (1 + o[FINE] / 100.0) * std::exp2((o[DETUNE] - 7) / 1200.0);
    step[op] = hz / SR * TABLE;
    const int faster = (o[RATE_SCALING] * std::clamp(note.note / 3 - 7, 0, 31)) >> 3;
    for (int i = 0; i < 4; i++) {
      const int q = std::min(63, ((o[RATES + i] * 41) >> 6) + faster);
      env[op].rate[i] = 0.2819 / 6.02 * std::exp2(q / 4.0) * BLOCK / SR;   // octaves per block
      env[op].level[i] = std::max(0.0, (levelSteps(o[LEVELS + i]) + levelSteps(o[OUTPUT_LEVEL]) - 254) / 8.0 + Envelope::TOP);
    }
    env[op].now = env[op].level[3];
    gain[op] = env[op].volume();
  }

  const double depth = TABLE * 2;                           // full level modulates by 2 cycles
  const double feedback = p[FEEDBACK] ? TABLE * 0.5 * std::exp2(p[FEEDBACK] - 7) : 0;
  const int n = int(std::lround(note.length * SR));
  const double keyUp = note.hold * SR;
  double last = 0, beforeLast = 0;
  bool released = false;
  Sound out(n);
  for (int start = 0; start < n; start += BLOCK) {
    if (!released && start >= keyUp) {
      released = true;
      for (Envelope& e : env) e.stage = 3;
    }
    for (int op = 0; op < 6; op++) slope[op] = (env[op].step() - gain[op]) / BLOCK;
    for (int i = start, end = std::min(n, start + BLOCK); i < end; i++) {
      for (int op = 5; op >= 0; op--) {
        const double g = gain[op] += slope[op];
        phase[op] += step[op];
        if (phase[op] >= TABLE) phase[op] = std::fmod(phase[op], TABLE);
        if (g < 1e-7) { y[op] = 0; continue; }
        double m = 0;
        for (int k = 0; k < modCount[op]; k++) m += y[mods[op][k]];
        double at = phase[op] + m * depth;
        if (op == to) at += (last + beforeLast) * 0.5 * feedback;
        y[op] = sine[int(std::floor(at)) & (TABLE - 1)] * g;
      }
      beforeLast = last;
      last = y[from];
      double sum = 0;
      for (int k = 0; k < heardCount; k++) sum += y[heard[k]];
      out[i] = float(sum / heardCount);
    }
  }
  return out;
}
