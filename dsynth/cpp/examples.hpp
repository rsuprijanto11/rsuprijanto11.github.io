// Sounds to try when you have none to hand: three musical ones, then three everyday ones. None is made with FM.
#pragma once
#include "evolve.hpp"

struct Example { const char* name; int note; double hold; Sound (*make)(); };

namespace detail {

inline double tone(double hz, double t) { return std::sin(2 * PI * hz * t); }

template <class F> Sound make(double seconds, F f) {
  Sound s(size_t(seconds * SR));
  for (size_t i = 0; i < s.size(); i++) s[i] = float(f(double(i) / SR));
  return s;
}

// Karplus-Strong: a burst of noise going round a loop that slowly softens it
inline Sound pluckedString() {
  std::vector<double> line(size_t(std::lround(SR / 130.81)));
  for (double& v : line) v = chance() * 2 - 1;
  size_t k = 0;
  return make(1.8, [&](double t) {
    const double v = line[k];
    const size_t next = (k + 1) % line.size();
    line[k] = 0.497 * (v + line[next]);
    k = next;
    return v * std::min(1.0, (1.8 - t) * 10);
  });
}

// Unevenly spaced tones that die away at different speeds
inline Sound bell() {
  struct Part { double ratio, volume, decay; };
  constexpr Part PARTS[] = {{0.5, 0.5, 1.2}, {1, 1, 1.6}, {1.19, 0.7, 2}, {2, 0.6, 2.6}, {2.74, 0.45, 4}, {3.76, 0.3, 6}, {5.4, 0.25, 9}};
  return make(2, [&](double t) {
    double s = 0;
    for (const Part& p : PARTS) s += p.volume * tone(261.63 * p.ratio, t) * std::exp(-p.decay * t);
    return s / 4;
  });
}

// Harmonics shaped like the vowel "ah"
inline Sound voice() {
  const auto bump = [](double hz, double center, double width) { return std::exp(-std::pow((hz - center) / width, 2)); };
  double volume[24];
  for (int i = 0; i < 24; i++) {
    const double hz = 146.83 * (i + 1);
    volume[i] = bump(hz, 730, 160) + 0.6 * bump(hz, 1090, 160) + 0.25 * bump(hz, 2440, 260) + 0.02;
  }
  return make(1.3, [&](double t) {
    double s = 0;
    for (int i = 0; i < 24; i++) s += volume[i] * tone(146.83 * (i + 1), t);
    return s / 4 * std::min(1.0, t / 0.12) * std::clamp((1.25 - t) / 0.25, 0.0, 1.0);
  });
}

// A handful of small metal clinks
inline Sound keys() {
  struct Clink { double start, pitch, volume; };
  std::vector<Clink> clinks;
  for (int i = 0; i < 14; i++) clinks.push_back({i ? chance() * 0.7 : 0, 2400 + chance() * 4200, 0.3 + chance() * 0.7});
  return make(1.1, [&](double t) {
    double s = 0;
    for (const Clink& c : clinks) if (t >= c.start) {
      const double u = t - c.start;
      s += c.volume * std::exp(-28 * u) * (tone(c.pitch, u) + 0.6 * tone(c.pitch * 1.47, u) + 0.4 * tone(c.pitch * 2.09, u));
    }
    return s / 5;
  });
}

// A mug hit with a spoon
inline Sound mug() {
  return make(0.7, [](double t) {
    return 0.35 * (tone(1180, t) * std::exp(-11 * t) + 0.7 * tone(2730, t) * std::exp(-19 * t) + 0.4 * tone(4890, t) * std::exp(-32 * t))
      + 0.3 * (chance() * 2 - 1) * std::exp(-260 * t);
  });
}

// A hinge that sticks and slips, quicker and then slower
inline Sound door() {
  double place = 0;
  return make(1.2, [&](double t) {
    place += (95 + 130 * std::sin(PI * t / 1.2) + 14 * tone(7, t)) / SR;
    const double u = std::fmod(place, 1) / 150;
    return 0.6 * (tone(820, u) * std::exp(-500 * u) + 0.6 * tone(1930, u) * std::exp(-700 * u)) * std::sin(PI * t / 1.2);
  });
}

}  // namespace detail

inline const Example EXAMPLES[] = {
  {"Plucked string", 48, 1.4, detail::pluckedString},
  {"Bell", 60, 0.3, detail::bell},
  {"Voice \"ah\"", 50, 1.0, detail::voice},
  {"Jingling keys", 60, 0.8, detail::keys},
  {"Tapped mug", 60, 0.5, detail::mug},
  {"Squeaky door", 60, 0.9, detail::door},
};
