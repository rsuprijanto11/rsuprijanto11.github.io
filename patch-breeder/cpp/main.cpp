// Patch Breeder without the web page. Give it a WAV file and it writes the closest DX7 patch it can breed.
//
//   g++ -std=c++17 -O2 main.cpp -o patch-breeder
//   ./patch-breeder sound.wav 60        (60 is how many seconds to run, and 30 if left out)

#include <chrono>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include "analysis.hpp"
#include "evolve.hpp"

constexpr int POPULATION = 40;
constexpr double MUTATION = 0.05, MOST_SECONDS = 3;

// WAV files store numbers with the lowest byte first
uint32_t number(const std::vector<uint8_t>& data, size_t at, int size) {
  if (at + size > data.size()) throw std::runtime_error("That WAV file is cut short.");
  uint32_t v = 0;
  for (int i = 0; i < size; i++) v |= uint32_t(data[at + i]) << (8 * i);
  return v;
}

float sampleAt(const std::vector<uint8_t>& data, size_t at, int bits, bool isFloat) {
  const uint32_t raw = number(data, at, bits / 8);
  if (isFloat) { float f; std::memcpy(&f, &raw, 4); return f; }
  if (bits == 8) return (int(raw) - 128) / 128.0f;
  return float(int32_t(raw << (32 - bits)) / 2147483648.0);
}

// Reads a WAV file as mono at 44.1 kHz
Sound readWav(const std::string& path) {
  std::ifstream file(path, std::ios::binary);
  if (!file) throw std::runtime_error("Can't open " + path);
  const std::vector<uint8_t> data((std::istreambuf_iterator<char>(file)), {});
  if (data.size() < 12 || std::memcmp(&data[0], "RIFF", 4) || std::memcmp(&data[8], "WAVE", 4))
    throw std::runtime_error("That isn't a WAV file. Convert it to WAV first.");

  int format = 0, channels = 0, rate = 0, bits = 0;
  for (size_t at = 12; at + 8 <= data.size();) {
    const size_t size = number(data, at + 4, 4), body = at + 8;
    if (!std::memcmp(&data[at], "fmt ", 4)) {
      format = number(data, body, 2);
      channels = number(data, body + 2, 2);
      rate = number(data, body + 4, 4);
      bits = number(data, body + 14, 2);
      if (format == 0xfffe) format = number(data, body + 24, 2);   // the "extensible" kind keeps it here
    } else if (!std::memcmp(&data[at], "data", 4)) {
      const bool isFloat = format == 3 && bits == 32;
      const bool isWhole = format == 1 && (bits == 8 || bits == 16 || bits == 24 || bits == 32);
      if (!(isFloat || isWhole) || channels < 1 || rate < 1) throw std::runtime_error("That kind of WAV file isn't supported. Save it as 16-bit.");
      const size_t step = channels * bits / 8, count = std::min(size, data.size() - body) / step;
      Sound mono(count);
      for (size_t i = 0; i < count; i++) for (int c = 0; c < channels; c++)
        mono[i] += sampleAt(data, body + i * step + c * bits / 8, bits, isFloat) / channels;
      if (rate == SR) return mono;

      Sound out(size_t(double(count) * SR / rate));
      for (size_t i = 0; i < out.size(); i++) {
        const double where = double(i) * rate / SR;
        const size_t a = size_t(where), b = std::min(a + 1, count - 1);
        out[i] = float(mono[a] + (mono[b] - mono[a]) * (where - a));
      }
      return out;
    }
    at = body + size + (size & 1);
  }
  throw std::runtime_error("That WAV file has no sound in it.");
}

void writeFile(const std::string& path, const std::vector<uint8_t>& data) {
  std::ofstream file(path, std::ios::binary);
  file.write(reinterpret_cast<const char*>(data.data()), std::streamsize(data.size()));
  if (!file) throw std::runtime_error("Can't write " + path);
}

void writeWav(const std::string& path, const Sound& sound) {
  std::vector<uint8_t> data;
  const auto text = [&](const char* s) { data.insert(data.end(), s, s + 4); };
  const auto put = [&](uint32_t v, int size) { for (int i = 0; i < size; i++) data.push_back(uint8_t(v >> (8 * i))); };
  const uint32_t size = uint32_t(sound.size() * 2);
  text("RIFF"); put(36 + size, 4); text("WAVE");
  text("fmt "); put(16, 4); put(1, 2); put(1, 2); put(SR, 4); put(SR * 2, 4); put(2, 2); put(16, 2);
  text("data"); put(size, 4);
  float peak = 1e-6f;
  for (float v : sound) peak = std::max(peak, std::abs(v));
  for (float v : sound) put(uint32_t(std::lround(v / peak * 26000)), 2);
  writeFile(path, data);
}

int main(int argc, char** argv) try {
  std::string path = argc > 1 ? argv[1] : "";
  if (path.empty()) {
    std::cout << "WAV file to match: ";
    std::getline(std::cin, path);
  }
  const double seconds = argc > 2 ? std::atof(argv[2]) : 30;

  const Sound sound = trim(readWav(path), MOST_SECONDS);
  if (sound.size() < SR / 20) throw std::runtime_error("That sound is too quiet or too short to use.");
  const Shape target = analyse(sound);
  const double length = double(sound.size()) / SR;
  const int heard = detectNote(sound);
  const Note note = {heard < 0 ? 60 : heard, length * 0.8, length};
  if (heard < 0) std::cout << "No clear pitch found, so using middle C.\n";
  else std::cout << "Heard MIDI note " << heard << ".\n";

  dice().seed(std::random_device{}());
  struct Scored { Patch patch; double score; };
  const auto score = [&](const Patch& p) { return Scored{p, match(target, analyse(render(p, note)))}; };
  std::vector<Scored> people;
  for (int i = 0; i < POPULATION; i++) people.push_back(score(randomPatch()));

  using Clock = std::chrono::steady_clock;
  const auto start = Clock::now();
  double shown = 0;
  for (int generation = 0;; generation++) {
    std::sort(people.begin(), people.end(), [](const Scored& a, const Scored& b) { return a.score > b.score; });
    const bool done = std::chrono::duration<double>(Clock::now() - start).count() >= seconds;
    if (done || people[0].score > shown + 0.01) {
      shown = people[0].score;
      std::cout << "Generation " << generation << ": " << std::lround(shown * 100) << "% match" << std::endl;
    }
    if (done) break;

    std::vector<Patch> patches;
    for (const Scored& s : people) patches.push_back(s.patch);
    for (int i = breed(patches, MUTATION); i < POPULATION; i++) people[i] = score(patches[i]);
  }

  writeFile("best.syx", toSysex(people[0].patch));
  std::vector<Patch> best;
  for (size_t i = 0; i < std::min<size_t>(32, people.size()); i++) {
    best.push_back(people[i].patch);
    setName(best[i], "BREED " + std::to_string(i + 1));
  }
  writeFile("best-dexed.syx", toCartridge(best));
  writeWav("best.wav", render(people[0].patch, note));
  std::cout << "Saved best.syx (for a DX7 or TX7), best-dexed.syx (for Dexed) and best.wav (how it sounds).\n";
} catch (const std::exception& e) {
  std::cerr << e.what() << "\n";
  return 1;
}
