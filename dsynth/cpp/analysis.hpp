// Turns sound into MFCCs (a compact description of tone over time) and measures how far apart two sounds are.
#pragma once
#include <complex>
#include "dx7.hpp"

constexpr int BANDS = 40, COEFS = 20;

struct Shape {
  int frames = 0;
  std::vector<float> mels;   // BANDS per frame, from 0 (70 dB below the peak) to 1
  std::vector<float> mfcc;   // COEFS per frame
};

namespace detail {

constexpr int N = 2048, HOP = 1024;
constexpr double RANGE_DB = 70;
using Complex = std::complex<double>;

inline double mel(double hz) { return 2595 * std::log10(1 + hz / 700); }
inline double unmel(double m) { return 700 * (std::pow(10, m / 2595) - 1); }

struct Filter { int from; std::vector<double> weights; };

// Everything that only needs working out once
struct Tables {
  double window[N];
  Complex turn[N / 2];
  int reversed[N];
  Filter filters[BANDS];
  double dct[COEFS][BANDS];

  Tables() {
    for (int i = 0; i < N; i++) {
      window[i] = 0.5 - 0.5 * std::cos(2 * PI * i / N);
      int r = 0;
      for (int bit = 1, j = i; bit < N; bit <<= 1, j >>= 1) r = (r << 1) | (j & 1);
      reversed[i] = r;
    }
    for (int i = 0; i < N / 2; i++) turn[i] = std::polar(1.0, -2 * PI * i / N);

    // Triangular filters from 40 Hz to 16 kHz, evenly spaced to the ear
    double edge[BANDS + 2];
    for (int i = 0; i < BANDS + 2; i++) edge[i] = unmel(mel(40) + (mel(16000) - mel(40)) * i / (BANDS + 1)) * N / SR;
    for (int b = 0; b < BANDS; b++) {
      const double lo = edge[b], mid = edge[b + 1], hi = edge[b + 2];
      filters[b].from = int(lo);
      // Low filters can be narrower than one FFT bin, so each always reaches its nearest bins
      for (int k = int(lo); k <= std::ceil(hi); k++)
        filters[b].weights.push_back(std::max(0.0, 1 - std::abs(k - mid) / std::max(1.0, k < mid ? mid - lo : hi - mid)));
    }
    for (int c = 0; c < COEFS; c++) for (int b = 0; b < BANDS; b++)
      dct[c][b] = std::sqrt((c ? 2.0 : 1.0) / BANDS) * std::cos(PI * c * (b + 0.5) / BANDS);
  }

  // Expects its input already in bit-reversed order
  void fft(Complex* x) const {
    for (int size = 2; size <= N; size <<= 1) {
      const int half = size / 2, stride = N / size;
      for (int i = 0; i < N; i += size) for (int j = 0; j < half; j++) {
        const Complex a = x[i + j], b = x[i + j + half], w = turn[j * stride];
        const Complex t(b.real() * w.real() - b.imag() * w.imag(), b.real() * w.imag() + b.imag() * w.real());
        x[i + j] = a + t;
        x[i + j + half] = a - t;
      }
    }
  }
};

inline const Tables& tables() { static const Tables t; return t; }

// Average distance between two sounds, frame by frame. A missing frame counts as silence.
inline double distance(const Shape& a, const Shape& b) {
  const int frames = std::max(a.frames, b.frames);
  double total = 0;
  for (int f = 0; f < frames; f++) {
    double d = 0;
    for (int c = 0; c < COEFS; c++) {
      const double x = f < a.frames ? a.mfcc[f * COEFS + c] : 0, y = f < b.frames ? b.mfcc[f * COEFS + c] : 0;
      d += (x - y) * (x - y);
    }
    total += std::sqrt(d);
  }
  return frames ? total / frames : 0;
}

}  // namespace detail

// Everything is measured from the loudest point, so overall volume doesn't matter
inline Shape analyse(const Sound& sound) {
  using namespace detail;
  const Tables& t = tables();
  const int length = int(sound.size());
  Shape s;
  s.frames = std::max(1, (length + HOP - 1) / HOP);
  s.mels.resize(s.frames * BANDS);
  s.mfcc.resize(s.frames * COEFS);

  std::vector<Complex> x(N);
  float peak = 0;
  for (int f = 0; f < s.frames; f++) {
    for (int i = 0; i < N; i++) {
      const int at = f * HOP + i - N / 2;
      x[t.reversed[i]] = at >= 0 && at < length ? sound[at] * t.window[i] : 0;
    }
    t.fft(x.data());
    for (int b = 0; b < BANDS; b++) {
      const Filter& filter = t.filters[b];
      double energy = 0;
      for (size_t k = 0; k < filter.weights.size(); k++) energy += filter.weights[k] * std::norm(x[filter.from + k]);
      s.mels[f * BANDS + b] = float(energy);
      peak = std::max(peak, float(energy));
    }
  }
  for (float& m : s.mels)
    m = peak < 1e-6 ? 0 : float(std::max(0.0, 1 + 10 * std::log10(m / peak + 1e-12) / RANGE_DB));
  for (int f = 0; f < s.frames; f++) for (int c = 0; c < COEFS; c++) {
    double sum = 0;
    for (int b = 0; b < BANDS; b++) sum += t.dct[c][b] * s.mels[f * BANDS + b];
    s.mfcc[f * COEFS + c] = float(sum);
  }
  return s;
}

// 1 is identical and 0 is no better than silence
inline double match(const Shape& target, const Shape& sound) {
  const double silence = detail::distance(target, Shape{});
  return silence > 0 ? std::max(0.0, 1 - detail::distance(target, sound) / silence) : 0;
}

// Cuts quiet from the start (and the end, if `tail`), then limits the length. Empty if there's nothing to hear.
inline Sound trim(const Sound& sound, double maxSeconds, bool tail = true) {
  double peak = 0;
  for (float v : sound) peak = std::max(peak, double(std::abs(v)));
  if (peak < 0.003) return {};
  size_t a = 0, b = sound.size();
  while (std::abs(sound[a]) < peak * 0.03) a++;
  if (tail) while (std::abs(sound[b - 1]) < peak * 0.01) b--;
  a = a > 64 ? a - 64 : 0;
  b = size_t(std::min(double(b), a + maxSeconds * SR));
  return Sound(sound.begin() + a, sound.begin() + b);
}

// Best guess at the MIDI note, or -1 if the sound has no clear pitch (YIN method)
inline int detectNote(const Sound& sound) {
  constexpr int SIZE = 2048, MAX_LAG = SR / 40, MIN_LAG = SR / 2000;
  std::vector<int> votes;
  for (double place : {0.1, 0.2, 0.3, 0.45, 0.6}) {
    const size_t at = size_t(place * sound.size());
    if (at + SIZE + MAX_LAG > sound.size()) continue;
    std::vector<double> d(MAX_LAG + 1);
    double sum = 0;
    for (int lag = 1; lag <= MAX_LAG; lag++) {
      double s = 0;
      for (int i = 0; i < SIZE; i++) {
        const double x = double(sound[at + i]) - sound[at + i + lag];
        s += x * x;
      }
      sum += s;
      d[lag] = sum > 0 ? s * lag / sum : 1;
    }
    for (int lag = MIN_LAG; lag < MAX_LAG; lag++) if (d[lag] < 0.2 && d[lag] <= d[lag + 1]) {
      votes.push_back(int(std::lround(69 + 12 * std::log2(double(SR) / lag / 440))));
      break;
    }
  }
  std::sort(votes.begin(), votes.end());
  return votes.empty() ? -1 : votes[votes.size() / 2];
}
