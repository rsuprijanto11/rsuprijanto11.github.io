// Writes drums, bass and melody that fit a genre and each other.
// Everything is four bars of 16 steps. All three parts share one chord per bar: the bass is built
// on the chord and can lock to the kick drum, and the melody lands on the chord's notes on strong beats.
// Notes are rows of a five-note scale, counted from the lowest, so row 5 is row 0 an octave up.
#pragma once
#include "evolve.hpp"

constexpr int BAR = 16, BARS = 4, LENGTH = BAR * BARS;
constexpr int BASS_ROWS = 10, MELODY_ROWS = 15;

struct Written { uint8_t row, at, len; };
using Part = std::vector<Written>;

enum BassStyle { WITH_KICK, HELD_BASS, STEADY, OFFBEAT, OCTAVES, WALKING, GROWLS };
inline const char* const BASS_STYLES[] = {"Follow the kick", "Long notes", "Steady", "Offbeat", "Octave jumps", "Walking", "Growls"};
enum MelodyStyle { HOOK, ARPEGGIO, ANSWER, HELD_MELODY, RIFF, CHORDS };
inline const char* const MELODY_STYLES[] = {"Catchy hook", "Broken chords", "Call and answer", "Long notes", "Riff", "Full chords"};

// Drum patterns are one or two bars: x always plays, ? sometimes plays, and o plays only in the big sections.
// Sections are a letter and a number of bars: intro, verse, chorus, break, build-up (u), drop, second drop (e) and outro.
struct Genre {
  const char* name;
  int slowest, fastest;            // beats per minute
  int mood;                        // 0 happy, 1 dark, 2 dreamy
  int swing;                       // 0 is straight, 50 swings, and 100 swings hard
  BassStyle bass;
  MelodyStyle melody;
  const char *kick, *snare, *hat, *yours;
  const char* rhythms[2];          // when the melody's notes start
  const char* sections;
};
inline const Genre GENRES[] = {
  {"Pop", 104, 118, 0, 0, STEADY, HOOK,
    "x.......x.x.....x.....?.x.x.....", "....x.......x...", "x.x.x.x.x.x.x.x.", "..............o.......?.......o.",
    {"x..x..x.x...x...", "x.x...x.x.x....."}, "i4v8c8v8c8"},
  {"Hip-hop", 86, 96, 1, 50, WITH_KICK, RIFF,
    "x..x......x.....x..x...x..x.....", "....x.......x..?", "x.x.x.x?x.x.x.x.", "..........?...........o.........",
    {"x..x......x.x...", "x.....x...x..x.."}, "i4v8c4v8c4"},
  {"Trap", 136, 148, 1, 0, WITH_KICK, ANSWER,
    "x.....x...x.....x..x......x..x..", "........x.......", "x.x.x.xxx.x.xxxxx.x.xxx.x.xxx.xx", "............?.................o.",
    {"x..x..x..x..x.x.", "x...x..x....x.x."}, "i4v8d8v8d8"},
  {"House", 120, 127, 2, 0, OFFBEAT, ARPEGGIO,
    "x...x...x...x...", "....x.......x...", "..x...x...x...x.o.x...x.o.x...xo", "...?......o.....",
    {"x..x..x...x..x..", "..x..x....x..x.."}, "i8v8b4d8b4d8"},
  {"Lo-fi", 72, 84, 2, 50, HELD_BASS, HELD_MELODY,
    "x......x..x.....x.........x..?..", "....x.......x...", "x.x.x.x.x.x?x.x.", "......?.................o.......",
    {"x.....x.....x...", "..x...x...x....."}, "i4v8c8v8o4"},
  {"Drum and bass", 168, 176, 1, 0, HELD_BASS, HELD_MELODY,
    "x.........x.....x.........x...?.", "....x.......x.......x..?.?..x...", "x.x.x.x.x.x.x.x?", "......o.......?.",
    {"x.....x.....x...", "x..x......x....."}, "i8d8b4d8o4"},
  {"Reggaeton", 88, 98, 1, 0, WITH_KICK, HOOK,
    "x...x...x...x...", "...x..x....x..x.", "x.x.x.x.x.x.x.x.", "..........o...?.",
    {"x..x..x.x..x..x.", "..x.x..x..x.x..."}, "i4v8c8v8c8"},
  {"Rock", 112, 138, 1, 0, STEADY, RIFF,
    "x.....x.x.......x.x...x.x.......", "....x.......x...", "x.x.x.x.x.x.x.x.", "o...............................",
    {"x.x..x.xx.......", "x..x..x.x.x....."}, "i4v8c8v8c8"},
  {"Growl bass", 134, 137, 1, 0, GROWLS, ANSWER,
    "x.x.......xo....x.x.......x.....", "........x......o....o...x..o....", "x.x.x.x.x.x.x.xxx.x.xxx.x.x.x.x.", "x...............................",
    {"x..x..x...x.....", "x.....x..x..x..."}, "i4u4d8b4u4e8o4"},
};

// Four chords, as the row each is built on. Which ones sound good depends on the scale.
struct Harmony { int scale[5], chords[BARS]; };
inline void pickChords(Harmony& h) {
  constexpr int HAPPY[][4] = {{0, 3, 4, 1}, {0, 4, 1, 3}, {4, 1, 0, 3}, {0, 2, 4, 3}};
  constexpr int DARK[][4] = {{0, 4, 1, 3}, {0, 1, 2, 3}, {0, 0, 4, 3}, {0, 2, 1, 4}};
  constexpr int DREAMY[][4] = {{0, 2, 4, 3}, {2, 0, 3, 0}, {0, 4, 2, 3}, {4, 2, 0, 0}};
  const auto& list = h.scale[2] == 4 ? HAPPY : h.scale[1] == 3 ? DARK : DREAMY;
  std::copy_n(list[pick(4)], 4, h.chords);
}
inline int semitones(const Harmony& h, int row) { return h.scale[row % 5] + 12 * (row / 5); }
// The root, third or fifth of the bar's chord
inline bool inChord(const Harmony& h, int bar, int row) {
  const int gap = (semitones(h, row) - semitones(h, h.chords[bar]) + 120) % 12;
  return gap == 0 || gap == 3 || gap == 4 || gap == 7;
}
inline int nearestInChord(const Harmony& h, int bar, int row, int low, int high) {
  for (int away = 0; away < 15; away++) for (int to : {row - away, row + away})
    if (to >= low && to <= high && inChord(h, bar, to)) return to;
  return std::clamp(row, low, high);
}

// Holds each note until the next one starts, up to `most` steps
inline void holdNotes(Part& part, int most) {
  std::sort(part.begin(), part.end(), [](const Written& a, const Written& b) { return a.at < b.at; });
  for (size_t i = 0; i < part.size(); i++)
    part[i].len = uint8_t(std::min(most, (i + 1 < part.size() ? part[i + 1].at : LENGTH) - part[i].at));
}
inline void add(Part& part, int row, int at) { part.push_back({uint8_t(row), uint8_t(at), 1}); }

// Heavy drops hold their breath: everything stops for half a beat every two bars, and your sound pokes through the gap
constexpr int PHRASE = BAR * 2, GAP = 2;
inline void cutPhrases(Part& part, bool drums = true) {
  part.erase(std::remove_if(part.begin(), part.end(), [](const Written& n) { return n.at % PHRASE >= PHRASE - GAP; }), part.end());
  for (Written& n : part) n.len = uint8_t(std::min(int(n.len), PHRASE - GAP - n.at % PHRASE));
  if (drums) for (int at = PHRASE - GAP; at < LENGTH; at += PHRASE) add(part, 3, at);
}

// `energy` is 0 for quiet sections, 1 for verses, 2 for choruses and drops, 3 for a build-up, and 4 for a second drop
inline Part writeDrums(const Genre& g, int energy) {
  Part part;
  if (energy == 3) {
    // The snare doubles its speed, then doubles it again. Everything stops, your sound plays alone, and the drop lands.
    for (int at = 0; at < LENGTH - 6; at += at < BAR * 2 ? 4 : at < BAR * 3 ? 2 : 1) add(part, 1, at);
    for (int at = 0; at < BAR * 3; at += 4) add(part, 0, at);
    for (int at : {0, BAR * 2, LENGTH - 6}) add(part, 3, at);
    return part;
  }
  // A second drop changes the beat completely: a kick on every beat, claps, and hats in between
  if (energy == 4) {
    const bool busy = chance() < 0.5;
    for (int at = 0; at < LENGTH; at++) {
      if (at % 4 == 0) add(part, 0, at);
      if (at % 8 == 4) add(part, 1, at);
      if (at % 4 == 2 || (busy && at % 2)) add(part, 2, at);
    }
    cutPhrases(part);
    return part;
  }
  const char* lines[] = {g.kick, g.snare, g.hat, g.yours};
  for (int row = 0; row < 4; row++) {
    if (energy == 0 && row == 1) continue;
    const std::string line = lines[row];
    // Bars 1 and 2 decide the "sometimes" hits, and bars 3 and 4 repeat them, so it sounds deliberate
    bool maybe[BAR * 2];
    for (bool& m : maybe) m = energy > 0 && chance() < 0.5;
    for (int at = 0; at < LENGTH; at++) {
      const char c = line[at % line.size()];
      if (c == 'x' || (c == 'o' && energy == 2) || (c == '?' && maybe[at % (BAR * 2)])) add(part, row, at);
    }
  }
  if (energy == 2 && g.bass == GROWLS) cutPhrases(part);
  else if (energy > 0) {
    // A fill at the end of the fourth bar leads into whatever comes next
    constexpr const char* FILLS[] = {"x.xx", "..xx", "xxxx"};
    const std::string fill = FILLS[pick(3)];
    part.erase(std::remove_if(part.begin(), part.end(), [](const Written& n) { return n.at >= LENGTH - 4 && (n.row == 1 || n.row == 2); }), part.end());
    for (int i = 0; i < 4; i++) if (fill[i] == 'x') add(part, 1, LENGTH - 4 + i);
  }
  return part;
}

// `kick` says which of the 64 steps have a kick drum
inline Part writeBass(const Harmony& h, BassStyle style, const uint8_t* kick) {
  Part part;
  if (style == GROWLS) {
    // Bars as start and length. The ninth step is left for the snare. The length decides how each note growls.
    struct Bark { int at, len; };
    static const std::vector<Bark> IDEAS[] = {{{0, 3}, {3, 1}, {4, 4}, {10, 6}}, {{0, 6}, {6, 2}, {10, 2}, {12, 4}}, {{0, 4}, {4, 2}, {6, 2}, {9, 1}, {10, 6}}};
    static const std::vector<Bark> REPLIES[] = {{{0, 8}, {10, 1}, {11, 1}, {12, 4}}, {{0, 2}, {2, 2}, {4, 4}, {9, 1}, {10, 2}, {13, 3}}, {{0, 3}, {3, 3}, {6, 2}, {10, 3}, {13, 3}}};
    static const std::vector<Bark> FILLS[] = {{{0, 8}, {8, 8}}, {{0, 1}, {1, 1}, {2, 2}, {4, 4}, {9, 1}, {10, 1}, {11, 1}, {12, 1}, {13, 1}, {14, 2}}, {{0, 12}, {12, 2}, {14, 2}}};
    // Over a kick on every beat, the growls answer it from the gaps instead
    static const std::vector<Bark> ROLLS[] = {{{2, 2}, {6, 2}, {10, 2}, {14, 2}}, {{2, 1}, {3, 1}, {6, 2}, {10, 1}, {11, 1}, {14, 2}}, {{1, 3}, {5, 3}, {9, 3}, {13, 3}}};
    int beats = 0;
    for (int at = 0; at < LENGTH; at += 4) beats += kick[at] != 0;
    const std::vector<Bark>*bars[] = {&IDEAS[pick(3)], &REPLIES[pick(3)], nullptr, &FILLS[pick(3)]};
    bars[2] = bars[0];
    if (beats >= 14) { bars[0] = bars[2] = &ROLLS[pick(3)]; bars[1] = &ROLLS[pick(3)]; }
    for (int bar = 0; bar < BARS; bar++) {
      const int root = bar < 2 ? h.chords[0] : h.chords[bar];   // staying on one note at first makes the drop feel heavy
      for (const Bark& b : *bars[bar]) part.push_back({uint8_t(b.len == 1 ? root + 5 : root), uint8_t(bar * BAR + b.at), uint8_t(b.len)});
    }
    cutPhrases(part, false);
    return part;
  }
  const bool high = chance() < 0.5;                     // whether jumps go to the octave or the fifth
  for (int bar = 0; bar < BARS; bar++) {
    const int root = h.chords[bar], next = h.chords[(bar + 1) % BARS], start = bar * BAR;
    const int jump = high ? root + 5 : nearestInChord(h, bar, root + 3, 0, BASS_ROWS - 1);
    if (style == WITH_KICK) {
      bool any = false;
      for (int s = 0; s < BAR; s++) if (kick[start + s]) {
        add(part, any && s >= 8 && s % 4 != 0 ? jump : root, start + s);
        any = true;
      }
      if (!any) add(part, root, start);
    } else if (style == HELD_BASS) {
      add(part, root, start);
      if (bar % 2) add(part, jump, start + 10);
    } else if (style == STEADY) {
      for (int s = 0; s < BAR; s += 2) add(part, s == 14 && next != root ? (root + next) / 2 : root, start + s);
    } else if (style == OFFBEAT) {
      for (int s = 2; s < BAR; s += 4) add(part, s == 14 ? jump : root, start + s);
    } else if (style == OCTAVES) {
      for (int s : {0, 3, 6, 8, 11, 14}) add(part, s == 3 || s == 11 || s == 14 ? root + 5 : root, start + s);
    } else {
      // Walks through the chord, then steps towards the next one
      const int second = nearestInChord(h, bar, root + 2, 0, BASS_ROWS - 1), third = nearestInChord(h, bar, root + 3, 0, BASS_ROWS - 1);
      const int last = next > 0 && (third > next || next == BASS_ROWS - 1) ? (third - next > 1 ? next + 1 : next - 1) : next + 1;
      const int steps[] = {root, second, third, last};
      for (int i = 0; i < 4; i++) add(part, steps[i], start + i * 4);
    }
  }
  constexpr int MOST[] = {6, 16, 2, 2, 3, 4};
  holdNotes(part, MOST[style]);
  return part;
}

inline Part writeMelody(const Harmony& h, const Genre& g, MelodyStyle style, int energy) {
  Part part;
  const int low = energy == 2 ? 6 : 5, high = energy == 2 ? 13 : 11;
  int row = low + 2 + pick(3);
  const std::string rhythm = g.rhythms[pick(2)];

  if (style == ARPEGGIO) {
    // Runs up the chord's notes, down them, or both
    const int shape = pick(3), rest = energy == 2 ? -1 : 2 * pick(3) + 5;
    for (int bar = 0; bar < BARS; bar++) {
      std::vector<int> tones;
      for (int r = low; r <= high; r++) if (inChord(h, bar, r)) tones.push_back(r);
      const int n = int(tones.size()), loop = shape == 2 ? std::max(1, 2 * n - 2) : n;
      for (int i = 0; i < 8; i++) {
        if (i == rest) continue;
        const int k = i % loop;
        add(part, tones[shape == 1 ? n - 1 - k : k < n ? k : loop - k], bar * BAR + i * 2);
      }
    }
    holdNotes(part, 2);
    return part;
  }
  if (style == CHORDS) {
    // Three or four of the chord's notes together, held under everything else
    for (int bar = 0; bar < BARS; bar++) {
      std::vector<int> tones;
      for (int r = 3; r <= 10; r++) if (inChord(h, bar, r)) tones.push_back(r);
      if (tones.size() > 4) tones.resize(4);
      for (int half = 0; half < (energy == 2 ? 2 : 1); half++) for (int r : tones)
        part.push_back({uint8_t(r), uint8_t(bar * BAR + half * 8), uint8_t(energy == 2 ? 8 : 16)});
    }
    return part;
  }
  if (style == HELD_MELODY) {
    // One or two long notes in each bar, moving as little as possible
    for (int bar = 0; bar < BARS; bar++) {
      row = nearestInChord(h, bar, row + pick(3) - 1, low, high);
      add(part, row, bar * BAR);
      if (bar % 2 || energy == 2) {
        row = nearestInChord(h, bar, row + (chance() < 0.5 ? 2 : -2), low, high);
        add(part, row, bar * BAR + (energy == 2 ? 8 : 10));
      }
    }
    holdNotes(part, 16);
    return part;
  }

  // The rest start with a one-bar idea. Strong beats sit on the chord, and the notes between move by a step.
  std::vector<Written> idea;
  const int span = style == ANSWER ? 8 : BAR;
  for (int s = 0; s < span; s++) {
    if (rhythm[s] != 'x' || (energy == 0 && s % 4 && chance() < 0.5)) continue;
    row = idea.empty() || s % 4 == 0 ? nearestInChord(h, 0, row + pick(3) - 1, low, high) : std::clamp(row + (chance() < 0.5 ? 1 : -1), low, high);
    idea.push_back({uint8_t(row), uint8_t(s), 1});
  }
  if (idea.empty()) idea.push_back({uint8_t(nearestInChord(h, 0, row, low, high)), 0, 1});

  for (int bar = 0; bar < BARS; bar++) {
    const int start = bar * BAR;
    const bool ending = bar == BARS - 1;
    if (style == ANSWER && bar % 2) {
      // The answer waits, then comes back lower and settles
      int reply = nearestInChord(h, bar, idea.back().row - 1, low - 2, high);
      for (int s : {4, 6, 8}) { add(part, reply, start + s); reply = std::clamp(reply - 1, low - 2, high); }
      add(part, nearestInChord(h, bar, ending ? low : reply, low - 2, high), start + 12);
      continue;
    }
    bool first = true;
    for (const Written& n : idea) {
      if (ending && n.at >= 8) break;                   // leave room for a long last note
      const bool fit = style == RIFF ? first : first || n.at % 4 == 0;
      add(part, fit ? nearestInChord(h, bar, n.row, low, high) : n.row, start + n.at);
      first = false;
    }
    if (ending) add(part, nearestInChord(h, bar, low + 1, low, high), start + 8);
  }
  holdNotes(part, style == RIFF ? 3 : 6);
  return part;
}
