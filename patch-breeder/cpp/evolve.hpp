// The evolution itself. A patch's own bytes are its genes.
#pragma once
#include <random>
#include <utility>
#include "dx7.hpp"

inline std::mt19937& dice() { static std::mt19937 d; return d; }
inline int pick(int n) { return std::uniform_int_distribution<int>(0, n - 1)(dice()); }   // 0 to n - 1
inline double chance() { return std::uniform_real_distribution<double>(0, 1)(dice()); }   // 0 to 1

inline Patch randomPatch() {
  Patch p = blankPatch();
  for (const Gene& g : genes()) p[g.index] = uint8_t(pick(g.max + 1));
  return p;
}

// Two-point crossover: the child is one parent with a run of the other's genes
inline Patch cross(const Patch& a, const Patch& b) {
  Patch child = a;
  int from = pick(int(genes().size())), to = pick(int(genes().size()));
  if (from > to) std::swap(from, to);
  for (int i = from; i <= to; i++) child[genes()[i].index] = b[genes()[i].index];
  return child;
}

// Half the time a small nudge, half the time a completely new value
inline void change(Patch& p, const Gene& g) {
  if (chance() < 0.5) {
    p[g.index] = uint8_t(pick(g.max + 1));
  } else {
    const int size = 1 + pick(std::max(1, int(std::lround(g.max * 0.1))));
    p[g.index] = uint8_t(std::clamp(p[g.index] + (chance() < 0.5 ? -size : size), 0, g.max));
  }
}

// Changes at least one gene. `rate` is the chance of changing each of the others.
inline void mutate(Patch& p, double rate) {
  change(p, genes()[pick(int(genes().size()))]);
  for (const Gene& g : genes()) if (chance() < rate) change(p, g);
}

// Takes a population sorted best first, keeps the better half, and replaces the rest with
// crossed and mutated copies of it. Returns how many survived. They stay at the front, unchanged.
inline int breed(std::vector<Patch>& population, double rate) {
  const int survivors = int(population.size() + 1) / 2;
  const auto parent = [&] { return population[std::min(pick(survivors), pick(survivors))]; };   // favors the best
  for (size_t i = survivors; i < population.size(); i++) {
    Patch child = parent();
    if (chance() < 0.6) child = cross(child, parent());
    mutate(child, rate);
    population[i] = child;
  }
  return survivors;
}
