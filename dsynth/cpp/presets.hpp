// Ready-made instruments, for making music without recording anything first.
// The bass and melody ones are synth patches, and the drums are made from tones and noise.
#pragma once
#include "kit.hpp"

namespace detail {

// Sets one operator, numbered 1 to 6. `speed` is a multiple of the note, where 0 means half.
// `level` is how loud it is, or how much it changes the operator it feeds.
// `rates` are attack, decay, second decay and release, where higher is faster.
struct Op { int number, speed, level; std::array<int, 4> rates, levels; int detune = 7, fine = 0; };
inline Patch build(int algorithm, int feedback, std::initializer_list<Op> ops) {
  Patch p = blankPatch();
  p[ALGORITHM] = uint8_t(algorithm - 1);
  p[FEEDBACK] = uint8_t(feedback);
  for (const Op& op : ops) {
    uint8_t* o = &p[opBase(op.number - 1)];
    for (int i = 0; i < 4; i++) { o[RATES + i] = uint8_t(op.rates[i]); o[LEVELS + i] = uint8_t(op.levels[i]); }
    o[OUTPUT_LEVEL] = uint8_t(op.level);
    o[COARSE] = uint8_t(op.speed);
    o[FINE] = uint8_t(op.fine);
    o[DETUNE] = uint8_t(op.detune);
  }
  return p;
}

inline double hiss() { return chance() * 2 - 1; }
inline Sound finish(Sound s) {
  const size_t fade = std::min(s.size(), size_t(0.02 * SR));
  for (size_t i = 0; i < fade; i++) s[s.size() - 1 - i] *= float(i) / fade;
  setPeak(s, 0.95);
  return s;
}
// A tone that slides down from `high` to `low`
inline Sound thump(double seconds, double high, double low, double slide, double decay, double knock) {
  double phase = 0;
  return finish(make(seconds, [&](double t) {
    phase += (low + (high - low) * std::exp(-slide * t)) / SR;
    return std::sin(2 * PI * phase) * std::exp(-decay * t) + knock * hiss() * std::exp(-220 * t);
  }));
}
inline Sound rattle(double seconds, double tone1, double tone2, double body, double decay) {
  Sound noise = filter(make(seconds, [&](double t) { return hiss() * std::exp(-decay * t); }), 900, true);
  for (size_t i = 0; i < noise.size(); i++) {
    const double t = double(i) / SR;
    noise[i] += float(body * (tone(tone1, t) + 0.6 * tone(tone2, t)) * std::exp(-24 * t));
  }
  return finish(noise);
}
inline Sound clap() {
  return finish(filter(filter(make(0.35, [](double t) {
    double e = std::exp(-16 * std::max(0.0, t - 0.03));
    if (t < 0.03) e = std::exp(-220 * std::fmod(t, 0.01));   // three quick hits, then the room
    return hiss() * e;
  }), 900, true), 5200, false));
}
inline Sound metal(double seconds, double decay) {
  constexpr double TONES[] = {2050, 3040, 3690, 5220, 5400, 8010};
  return finish(filter(make(seconds, [&](double t) {
    double s = 0;
    for (double f : TONES) s += std::fmod(f * t, 1) < 0.5 ? 1 : -1;
    return (s / 6 + 0.5 * hiss()) * std::exp(-decay * t);
  }), 7000, true));
}
inline Sound shaker() {
  return finish(filter(make(0.16, [](double t) { return hiss() * std::min(1.0, t / 0.03) * std::exp(-28 * std::max(0.0, t - 0.03)); }), 5500, true));
}
inline Sound cowbell() {
  return finish(make(0.4, [](double t) {
    const double s = (std::fmod(562 * t, 1) < 0.5 ? 1 : -1) + (std::fmod(845 * t, 1) < 0.5 ? 1 : -1);
    return s * (0.6 * std::exp(-60 * t) + 0.4 * std::exp(-10 * t));
  }));
}
inline Sound triangle() {
  return finish(make(1.1, [](double t) { return (tone(3920, t) + 0.6 * tone(7110, t) + 0.4 * tone(10480, t)) * std::exp(-4 * t); }));
}
inline Sound woodBlock() {
  return finish(make(0.15, [](double t) { return (tone(1150, t) + 0.6 * tone(1720, t)) * std::exp(-45 * t); }));
}

}  // namespace detail

struct DrumPreset { const char* name; Sound (*make)(); };
inline const std::vector<DrumPreset>& drumPresets(int slot) {
  using namespace detail;
  static const std::vector<DrumPreset> all[4] = {
    {{"Punchy", [] { return thump(0.35, 190, 52, 38, 11, 0.5); }}, {"Deep", [] { return thump(0.8, 120, 42, 24, 4.5, 0.1); }}, {"Tight", [] { return thump(0.2, 240, 66, 60, 20, 0.8); }}},
    {{"Crisp", [] { return rattle(0.25, 190, 330, 0.6, 22); }}, {"Big", [] { return rattle(0.45, 160, 240, 0.9, 11); }}, {"Clap", clap}},
    {{"Closed", [] { return metal(0.12, 55); }}, {"Open", [] { return metal(0.45, 9); }}, {"Shaker", shaker}},
    {{"Cowbell", cowbell}, {"Tom", [] { return thump(0.5, 190, 110, 12, 8, 0.2); }}, {"Triangle", triangle}, {"Wood block", woodBlock}},
  };
  return all[slot];
}

struct PatchPreset { const char* name; Patch patch; };
inline const std::vector<PatchPreset>& bassPresets() {
  using detail::build;
  static const std::vector<PatchPreset> all = {
    {"Round bass", build(5, 0, {{1, 1, 99, {95, 38, 30, 60}, {99, 88, 0, 0}}, {2, 1, 74, {95, 50, 34, 60}, {99, 70, 0, 0}}, {3, 2, 72, {95, 55, 40, 60}, {99, 60, 0, 0}}})},
    {"Synth bass", build(5, 5, {{1, 1, 99, {99, 40, 20, 62}, {99, 90, 85, 0}}, {2, 1, 84, {99, 48, 25, 62}, {99, 78, 65, 0}}, {5, 1, 88, {99, 40, 20, 62}, {99, 90, 85, 0}, 9}, {6, 1, 80, {99, 52, 25, 62}, {99, 70, 60, 0}}})},
    {"Deep sub", build(32, 0, {{1, 1, 99, {90, 30, 24, 50}, {99, 92, 0, 0}}, {2, 2, 78, {90, 40, 30, 50}, {99, 80, 0, 0}}})},
    {"Slap bass", build(5, 0, {{1, 1, 99, {99, 45, 34, 64}, {99, 84, 0, 0}}, {2, 3, 82, {99, 64, 45, 64}, {99, 55, 0, 0}}, {3, 1, 86, {99, 45, 34, 64}, {99, 84, 0, 0}}, {4, 1, 78, {99, 55, 40, 64}, {99, 65, 0, 0}}})},
  };
  return all;
}
inline const std::vector<PatchPreset>& melodyPresets() {
  using detail::build;
  static const std::vector<PatchPreset> all = {
    {"Electric piano", build(5, 0, {{1, 1, 99, {96, 40, 32, 55}, {99, 85, 0, 0}}, {2, 1, 72, {96, 48, 34, 55}, {99, 72, 0, 0}}, {3, 1, 88, {96, 44, 34, 55}, {99, 80, 0, 0}, 9}, {4, 14, 60, {99, 66, 50, 60}, {99, 50, 0, 0}}})},
    {"Bells", build(5, 0, {{1, 1, 99, {99, 34, 28, 34}, {99, 85, 0, 0}}, {2, 3, 76, {99, 40, 30, 34}, {99, 78, 0, 0}, 7, 50}, {3, 2, 84, {99, 40, 32, 36}, {99, 78, 0, 0}}, {4, 7, 66, {99, 52, 40, 40}, {99, 60, 0, 0}}})},
    {"Organ", build(32, 0, {{1, 1, 97, {90, 99, 99, 72}, {99, 99, 99, 0}}, {2, 2, 91, {90, 99, 99, 72}, {99, 99, 99, 0}}, {3, 3, 84, {90, 99, 99, 72}, {99, 99, 99, 0}}, {4, 4, 82, {90, 99, 99, 72}, {99, 99, 99, 0}}, {5, 0, 84, {90, 99, 99, 72}, {99, 99, 99, 0}}, {6, 8, 72, {90, 99, 99, 72}, {99, 99, 99, 0}}})},
    {"Strings", build(5, 5, {{1, 1, 97, {54, 60, 60, 46}, {99, 95, 95, 0}, 4}, {2, 1, 79, {60, 60, 60, 46}, {99, 95, 92, 0}}, {3, 1, 97, {52, 60, 60, 46}, {99, 95, 95, 0}, 10}, {4, 1, 78, {58, 60, 60, 46}, {99, 95, 92, 0}}, {5, 2, 82, {50, 60, 60, 46}, {99, 95, 95, 0}, 8}, {6, 1, 72, {56, 60, 60, 46}, {99, 92, 90, 0}}})},
    {"Plucked guitar", build(5, 3, {{1, 1, 99, {99, 46, 36, 58}, {99, 82, 0, 0}}, {2, 3, 76, {99, 60, 44, 58}, {99, 60, 0, 0}}, {3, 1, 90, {99, 50, 38, 58}, {99, 80, 0, 0}, 8}, {4, 1, 80, {99, 56, 42, 58}, {99, 66, 0, 0}}})},
    {"Flute", build(5, 0, {{1, 1, 99, {68, 60, 60, 60}, {99, 94, 94, 0}}, {2, 1, 60, {74, 50, 60, 60}, {99, 80, 80, 0}}, {3, 2, 70, {66, 60, 60, 60}, {99, 90, 90, 0}}})},
    {"Marimba", build(5, 0, {{1, 1, 99, {99, 50, 42, 50}, {99, 78, 0, 0}}, {2, 4, 68, {99, 70, 60, 60}, {99, 40, 0, 0}}})},
    {"Video game", build(5, 0, {{1, 1, 99, {99, 60, 60, 80}, {99, 95, 95, 0}}, {2, 2, 82, {99, 60, 60, 80}, {99, 97, 97, 0}}})},
  };
  return all;
}
