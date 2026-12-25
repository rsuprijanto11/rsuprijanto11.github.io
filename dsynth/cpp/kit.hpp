// Turns any sound into drum hits. The same sound and seed always give the same drum, and a new seed gives a new one.
#pragma once
#include "evolve.hpp"

namespace detail {

// A standard two-pole filter. `high` keeps what's above the cutoff, otherwise what's below.
inline Sound filter(const Sound& in, double cutoff, bool high) {
  const double w = 2 * PI * std::min(cutoff, SR * 0.45) / SR, c = std::cos(w), alpha = std::sin(w) / std::sqrt(2);
  const double a0 = 1 + alpha, a1 = -2 * c / a0, a2 = (1 - alpha) / a0;
  const double b0 = (high ? 1 + c : 1 - c) / 2 / a0, b1 = high ? -2 * b0 : 2 * b0;
  double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  Sound out(in.size());
  for (size_t i = 0; i < in.size(); i++) {
    const double y = b0 * in[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = in[i];
    y2 = y1; y1 = y;
    out[i] = float(y);
  }
  return out;
}

inline double tone(double hz, double t) { return std::sin(2 * PI * hz * t); }

template <class F> Sound make(double seconds, F f) {
  Sound s(size_t(seconds * SR));
  for (size_t i = 0; i < s.size(); i++) s[i] = float(f(double(i) / SR));
  return s;
}

inline void setPeak(Sound& s, double level) {
  double peak = 0;
  for (float v : s) peak = std::max(peak, double(std::abs(v)));
  if (peak > 1e-6) for (float& v : s) v = float(v * level / peak);
}

// The first `seconds` of a sound at full level, looping it if it's too short
inline Sound piece(const Sound& source, double seconds) {
  Sound s(size_t(seconds * SR));
  if (!source.empty()) for (size_t i = 0; i < s.size(); i++) s[i] = source[i % source.size()];
  setPeak(s, 1);
  return s;
}

}  // namespace detail

enum Drum { KICK, SNARE, HAT, YOURS };

inline Sound makeDrum(const Sound& source, Drum drum, unsigned seed) {
  using namespace detail;
  std::mt19937 random(seed);
  const auto between = [&](double a, double b) { return std::uniform_real_distribution<double>(a, b)(random); };
  Sound out;

  if (drum == KICK) {
    // A tone that drops fast, with the front of your sound as the knock
    const double low = between(42, 56), drop = between(80, 190), speed = between(22, 45), decay = between(9, 15);
    const double knock = between(0.4, 0.8);
    out.resize(size_t(0.42 * SR));
    Sound front = filter(piece(source, 0.08), between(900, 2600), false);
    setPeak(front, knock);
    double phase = 0;
    for (size_t i = 0; i < out.size(); i++) {
      const double t = double(i) / SR;
      phase += (low + drop * std::exp(-speed * t)) / SR;
      out[i] = float(std::sin(2 * PI * phase) * std::exp(-decay * t));
      if (i < front.size()) out[i] += float(front[i] * std::exp(-60 * t));
    }
  } else if (drum == SNARE) {
    // The middle of your sound, roughened with noise, over a short drum tone
    const double pitch = between(165, 230), decay = between(14, 24), rough = between(0.35, 0.8);
    out = piece(source, 0.3);
    for (float& v : out) v = float(v * (1 - rough) + (0.3 + std::abs(v)) * rough * between(-1, 1));
    out = filter(filter(out, between(300, 900), true), between(5000, 11000), false);
    setPeak(out, 0.8);
    for (size_t i = 0; i < out.size(); i++) {
      const double t = double(i) / SR;
      out[i] = float(out[i] * std::exp(-decay * t) + 0.6 * std::sin(2 * PI * pitch * t) * std::exp(-28 * t));
    }
  } else if (drum == HAT) {
    // Your sound multiplied by clashing metallic tones, which moves it up where hi-hats live
    double tone[5], place[5];
    for (int k = 0; k < 5; k++) { tone[k] = between(3000, 9500); place[k] = between(0, 1); }
    const double decay = between(35, 80), yours = between(0.5, 0.9);
    out = piece(source, 0.18);
    for (size_t i = 0; i < out.size(); i++) {
      double metal = 0;
      for (int k = 0; k < 5; k++) metal += std::fmod(place[k] + tone[k] * i / SR, 1) < 0.5 ? 0.2 : -0.2;
      out[i] = float(metal * (1 - yours + yours * out[i]));
    }
    out = filter(filter(out, between(5500, 8000), true), 6000, true);
    for (size_t i = 0; i < out.size(); i++) out[i] *= float(std::exp(-decay * i / SR));
  } else {
    // Your sound as it is, sometimes sped up or slowed down
    const double speeds[] = {1, 0.75, 1.5, 0.5, 2}, speed = seed ? speeds[random() % 5] : 1;
    const size_t n = size_t(std::min(4.0, source.size() / speed / SR) * SR);
    out.resize(n);
    for (size_t i = 0; i < n; i++) {
      const double at = i * speed;
      const size_t a = size_t(at), b = std::min(a + 1, source.size() - 1);
      out[i] = float(source[a] + (source[b] - source[a]) * (at - a));
    }
  }
  // End at silence so nothing clicks
  const size_t fade = std::min(out.size(), size_t(0.02 * SR));
  for (size_t i = 0; i < fade; i++) out[out.size() - 1 - i] *= float(i) / fade;
  setPeak(out, 0.95);
  return out;
}

// Plays any sound at an exact pitch, even one with no pitch of its own, like a door or a set of keys.
// A tiny slice repeated at a note's frequency is heard as that note, with the slice deciding its tone.
// The slice moves through the sound every twentieth of a second, so it still changes the way the sound did.
inline Sound playAtPitch(const Sound& source, double note, double seconds) {
  const double period = SR / (440 * std::exp2((note - 69) / 12));
  const int frame = SR / 20, n = int(std::min(seconds * SR, double(source.size())));
  Sound out(std::max(n, 1));
  const auto at = [&](double place) {
    const int a = int(std::floor(place));
    if (a < 0 || a + 1 >= int(source.size())) return 0.0;
    return source[a] + (source[a + 1] - source[a]) * (place - a);
  };
  // Each slice is two periods long and fades in and out, so two always overlap
  for (int i = 0; i < n; i++) {
    const int k = int(i / period);
    for (int s : {k, k - 1}) {
      const double start = s * period, inside = i - start, from = std::floor(std::max(0.0, start) / frame) * frame;
      out[i] += float(at(from + inside) * (0.5 - 0.5 * std::cos(PI * inside / period)));
    }
  }
  out = detail::filter(out, 30, true);
  const int fade = std::min(n, int(0.03 * SR));
  for (int i = 0; i < fade; i++) out[n - 1 - i] *= float(i) / fade;
  detail::setPeak(out, 0.9);
  return out;
}

// Bends any sound into a growling bass. Tiny slices of it, repeated at the note's frequency, keep its character.
// Then it's overdriven, and pushed through a filter shaped like a mouth that opens and closes in time with the beat.
// Short notes bark, middling ones say "yow", and long ones wobble. A clean, very deep tone underneath gives it weight.
inline Sound growl(const Sound& source, double note, double seconds, double stepsPerSecond) {
  const int n = std::max(1, int(seconds * SR));
  Sound out(n), even(source.size());
  if (source.size() < 64) return out;
  // Squash the low, middle and high parts separately, so every little gurgle in it comes out as loud as the rest
  double peak = 0.02, lows = 0, rest = 0, loud[3] = {};
  for (float v : source) peak = std::max(peak, std::abs(double(v)));
  const double cutLow = 1 - std::exp(-2 * PI * 220 / SR), cutHigh = 1 - std::exp(-2 * PI * 2500 / SR);
  for (size_t i = 0; i < source.size(); i++) {
    lows += cutLow * (source[i] - lows);
    rest += cutHigh * (source[i] - rest);
    const double parts[] = {lows, rest - lows, source[i] - rest};
    double sum = 0;
    for (int k = 0; k < 3; k++) {
      loud[k] = std::max({std::abs(parts[k]), loud[k] * 0.9993, peak * 0.04});
      sum += parts[k] / loud[k] * (k == 1 ? 0.6 : 0.35);
    }
    even[i] = float(sum);
  }
  const auto at = [&](double place) {
    const size_t a = size_t(std::max(0.0, place)) % even.size(), b = (a + 1) % even.size();
    return even[a] + (even[b] - even[a]) * (place - std::floor(place));
  };
  const double hz = 440 * std::exp2((note - 69) / 12), steps = seconds * stepsPerSecond;
  double phase = 0, low1 = 0, low2 = 0, band[3] = {}, hold[3] = {}, block = 0, before = 0;
  for (int i = 0; i < n; i++) {
    const double t = double(i) / SR, along = double(i) / n, step = t * stepsPerSecond;
    // How far open the mouth is, from 0 to 1
    double open;
    if (steps <= 2.2) open = std::exp(-9 * along) * std::min(1.0, t / 0.004);
    else if (steps <= 4.2) open = std::pow(std::sin(PI * std::pow(along, 0.7)), 1.4);
    else open = 0.5 - 0.5 * std::cos(2 * PI * step / (steps > 8 && step > 8 ? 4.0 / 3 : 2));
    // Barks fall into their note from above
    phase += hz * (1 + (steps <= 2.2 ? 0.7 * std::exp(-45 * t) : 0)) / SR;

    // Two overlapping slices of the sound, from a place that moves with the mouth, and one an octave higher
    double s = 0;
    const double period = SR / hz, places = std::max(1.0, even.size() - 2 * period), place = (0.1 + 0.8 * open) * places;
    for (int octave = 1; octave <= 2; octave++) {
      const double turn = phase * octave, inside = turn - std::floor(turn);
      const double from = std::floor(place / 400) * 400;
      s += (at(from + inside * period / octave) * (0.5 - 0.5 * std::cos(PI * (1 + inside)))
          + at(from + (inside + 1) * period / octave) * (0.5 - 0.5 * std::cos(PI * inside))) / octave;
    }
    s += 0.55 * (2 * (phase - std::floor(phase)) - 1);   // a buzzing edge, so even a soft sound can growl
    s = std::tanh(3.5 * s);

    // A low-pass filter that opens, and three peaks that slide between "oo", "ah" and "ee"
    const double cut = 1 - std::exp(-2 * PI * (180 + 6500 * open * open) / SR);
    low1 += cut * (s - low1);
    low2 += cut * (low1 - low2);
    const double x = std::min(1.0, open * 2), y = std::max(0.0, open * 2 - 1);
    const double peaks[] = {300 + 430 * x - 350 * y, 800 + 350 * x + 950 * y, 2300 + 200 * x + 400 * y}, strong[] = {1.4, 1.7, 1.9};
    double mouth = 0.4 * low2 + (0.1 + 0.35 * open) * (s - low1) * std::min(1.0, 0.25 + open);   // the last part is bite
    for (int k = 0; k < 3; k++) {
      const double f = 2 * std::sin(PI * peaks[k] / SR);
      hold[k] += f * band[k];
      band[k] += f * (low1 - hold[k] - 0.16 * band[k]);
      mouth += strong[k] * 0.16 * band[k] * 2.2;
    }
    double dirty = std::tanh(2.6 * mouth);
    block = dirty - before + 0.985 * block;              // leaves the lowest notes to the clean tone
    before = dirty;
    const double level = steps <= 2.2 ? std::exp(-3 * along) : 0.75 + 0.25 * open;
    out[i] = float(0.8 * block * level + 0.62 * std::sin(2 * PI * phase * (hz > 110 ? 0.25 : hz > 58 ? 0.5 : 1)) * std::min(1.0, t / 0.008));
  }
  const int fade = std::min(n, int(0.012 * SR));
  for (int i = 0; i < fade; i++) out[n - 1 - i] *= float(i) / fade;
  detail::setPeak(out, 0.95);
  return out;
}

// Holds the loudest moment of a sound as a one-second note that slowly fades. The bass and melody are
// bred from this, because a click or a knock on its own is too short to play a tune with.
// `deep` slows it to a quarter speed, two octaves lower, so even a high ping can become a bass.
inline Sound holdTone(const Sound& source, bool deep) {
  constexpr int GRAIN = SR / 8, HOP = GRAIN / 4;
  int best = 0;
  double most = -1;
  for (int at = 0; at == 0 || at + GRAIN <= int(source.size()); at += HOP) {
    double e = 0;
    for (int i = at; i < std::min(at + GRAIN, int(source.size())); i++) e += double(source[i]) * source[i];
    if (e > most) { most = e; best = at; }
  }
  // Level the moment out, so its own fade isn't heard again on every repeat
  Sound grain(GRAIN);
  double loud = 0;
  for (int i = 0; i < GRAIN; i++) {
    const int at = best + (deep ? i / 4 : i);
    const double v = at < int(source.size()) ? source[at] : 0;
    loud = std::max(std::abs(v), loud * 0.998);
    grain[i] = loud > 1e-5 ? float(v / loud) : 0;
  }
  // Overlap copies of it that fade in and out
  Sound out(SR);
  for (int start = -GRAIN; start < SR; start += HOP) for (int i = 0; i < GRAIN; i++) {
    const int at = start + i;
    if (at >= 0 && at < SR) out[at] += float(grain[i] * (0.5 - 0.5 * std::cos(2 * PI * i / GRAIN)));
  }
  for (int i = 0; i < SR; i++) out[i] *= float(std::exp(-2.5 * i / SR) * std::min(1.0, i / 200.0));
  if (deep) out = detail::filter(out, 1500, false);   // also smooths the steps left by slowing it down
  detail::setPeak(out, 0.95);
  return out;
}

// Where the sudden sounds in a recording start, as sample positions, strongest first
inline std::vector<int> findHits(const Sound& sound) {
  constexpr int STEP = 512, BACK = 4, APART = SR / 4 / STEP;
  const int frames = int(sound.size()) / STEP;
  std::vector<double> loud(frames), jump(frames);
  for (int f = 0; f < frames; f++) {
    double e = 0;
    for (int i = 0; i < STEP; i++) e += double(sound[f * STEP + i]) * sound[f * STEP + i];
    loud[f] = std::sqrt(e / STEP);
    double before = f ? loud[f - 1] : 0;
    for (int b = 1; b <= std::min(BACK, f); b++) before = std::min(before, loud[f - b]);
    jump[f] = loud[f] - before;
  }
  std::vector<int> hits;
  while (hits.size() < 16) {
    const auto top = std::max_element(jump.begin(), jump.end());
    if (top == jump.end() || *top < 0.004 || (!hits.empty() && *top < 0.15 * loud[hits[0]])) break;
    const int f = int(top - jump.begin());
    hits.push_back(f);
    std::fill(jump.begin() + std::max(0, f - APART), jump.begin() + std::min(frames, f + APART), 0.0);
  }
  for (int& f : hits) f = std::max(0, (f - 1) * STEP);
  return hits;
}
