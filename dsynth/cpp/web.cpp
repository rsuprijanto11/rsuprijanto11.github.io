// What the web page can call. Build it with build.sh, which makes ../engine.wasm.
// The page writes sounds to `input` and patches to `patches`, calls a function, then reads `output`.
#include <iterator>
#include "analysis.hpp"
#include "compose.hpp"
#include "examples.hpp"
#include "kit.hpp"

#define EXPORT(name) __attribute__((export_name(#name))) name

static Sound input, output;
static std::vector<Patch> patches(1);
static std::vector<uint8_t> message;
static Shape target;
static std::vector<int> hits;
static Pattern pattern;
static char name[10];

extern "C" {

float* EXPORT(inputSpace)(int samples) { input.resize(samples); return input.data(); }
uint8_t* EXPORT(patchSpace)(int count) { patches.resize(count); return patches[0].data(); }
const float* EXPORT(outputData)() { return output.data(); }

void EXPORT(seed)(unsigned number) { dice().seed(number); }

int EXPORT(playPatch)(int note, double hold, double length) {
  output = render(patches[0], {note, hold, length});
  return int(output.size());
}
int EXPORT(trimSound)(double maxSeconds, int tail) {
  output = trim(input, maxSeconds, tail);
  return int(output.size());
}
int EXPORT(findNote)() { return detectNote(input); }

// These two leave the sound's picture in `output`
int EXPORT(setTarget)() {
  target = analyse(input);
  output = target.mels;
  return int(output.size());
}
double EXPORT(scoreSound)() {
  const Shape shape = analyse(input);
  output = shape.mels;
  return match(target, shape);
}
int EXPORT(outputSize)() { return int(output.size()); }

void EXPORT(newPatch)(int tuned) { patches[0] = randomPatch(tuned); }
int EXPORT(breedPatches)(double rate, int tuned) { return breed(patches, rate, tuned); }
char* EXPORT(nameSpace)() { return name; }   // 10 letters
void EXPORT(namePatch)() { setName(patches[0], std::string(name, 10)); }
const uint8_t* EXPORT(sysex)(int channel) { message = toSysex(patches[0], channel); return message.data(); }

const uint8_t* EXPORT(cartridge)() { message = toCartridge(patches); return message.data(); }

int EXPORT(drumSound)(int drum, unsigned number) {
  output = makeDrum(input, Drum(drum), number);
  return int(output.size());
}
int EXPORT(heldTone)(int deep) { output = holdTone(input, deep); return int(output.size()); }
int EXPORT(hitCount)() { hits = findHits(input); return int(hits.size()); }
int EXPORT(hitPlace)(int i) { return hits[i]; }
const uint8_t* EXPORT(newPattern)() { pattern = compose(); return pattern.data(); }

int EXPORT(exampleCount)() { return int(std::size(EXAMPLES)); }
const char* EXPORT(exampleName)(int i) { return EXAMPLES[i].name; }
int EXPORT(exampleNote)(int i) { return EXAMPLES[i].note; }
double EXPORT(exampleHold)(int i) { return EXAMPLES[i].hold; }
int EXPORT(exampleSound)(int i) { output = EXAMPLES[i].make(); return int(output.size()); }

}
