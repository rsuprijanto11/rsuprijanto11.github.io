// Writes a one-bar pattern: 16 rows by 16 steps, where 1 is a hit.
// Rows are kick, snare, hi-hat, your sound, then 5 bass notes and 7 melody notes, both low to high.
// The page tunes the notes to one scale, so any combination fits together.
#pragma once
#include "evolve.hpp"

constexpr int ROWS = 16, STEPS = 16, BASS = 4, MELODY = 9;
using Pattern = std::array<uint8_t, ROWS * STEPS>;

inline Pattern compose() {
  Pattern p{};
  const auto hit = [&](int row, int step) { p[row * STEPS + step] = 1; };

  constexpr int KICKS[][4] = {{0, 4, 8, 12}, {0, 6, 8, 14}, {0, 3, 8, 10}, {0, 7, 10, 10}};
  const int* kicks = KICKS[pick(4)];
  for (int i = 0; i < 4; i++) hit(0, kicks[i]);
  hit(1, 4);
  hit(1, 12);
  for (int s = 0; s < STEPS; s++) if (s % 2 == 0 || chance() < 0.18) hit(2, s);
  for (int i = 0; i < 2; i++) hit(3, 2 * pick(8) + 1);

  // Bass follows the kick and mostly stays on the home note
  for (int i = 0; i < 4; i++) {
    for (int row = BASS; row < MELODY; row++) p[row * STEPS + kicks[i]] = 0;
    hit(BASS + (i == 0 || chance() < 0.5 ? 0 : pick(4) + 1), kicks[i]);
  }

  // A short tune that wanders by small steps, then repeats with a new ending
  int note = pick(5) + 1;
  for (int s = 0; s < 8; s++) {
    if (s && chance() < 0.5) continue;
    note = std::clamp(note + pick(5) - 2, 0, 6);
    hit(MELODY + note, s);
    if (s < 6) hit(MELODY + note, s + 8);
  }
  hit(MELODY + (chance() < 0.5 ? 0 : 5), 14);
  return p;
}
