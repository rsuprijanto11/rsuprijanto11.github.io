// What the web page can call. Build it with build.sh, which makes ../engine.wasm.
// The page writes sounds to `input` and patches to `patches`, calls a function, then reads `output`.
#include <iterator>
#include "analysis.hpp"
#include "compose.hpp"
#include "examples.hpp"
#include "kit.hpp"
#include "presets.hpp"

#define EXPORT(name) __attribute__((export_name(#name))) name

static Sound input, output;
static std::vector<Patch> patches(1);
static std::vector<uint8_t> message;
static Shape target;
static std::vector<int> hits;
static Harmony harmony;
static uint8_t plan[9 + LENGTH];   // 5 scale notes, 4 chords, then which steps have a kick
static Part part;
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
uint8_t* EXPORT(fileSpace)(int size) { message.resize(size); return message.data(); }
// Leaves the patches from a DX7 file in `patches`
int EXPORT(readPatches)() {
  const std::vector<Patch> found = fromSysex(message);
  if (!found.empty()) patches = found;
  return int(found.size());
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
int EXPORT(pitchedSound)(double note, double seconds) { output = playAtPitch(input, note, seconds); return int(output.size()); }
int EXPORT(growlSound)(double note, double seconds, double stepsPerSecond) { output = growl(input, note, seconds, stepsPerSecond); return int(output.size()); }
int EXPORT(heldTone)(int deep) { output = holdTone(input, deep); return int(output.size()); }
int EXPORT(hitCount)() { hits = findHits(input); return int(hits.size()); }
int EXPORT(hitPlace)(int i) { return hits[i]; }

// Writing music. The page fills in `plan` first, and each part is left in `partData` as row, step and length.
uint8_t* EXPORT(planSpace)() { return plan; }
static void readPlan() {
  std::copy_n(plan, 5, harmony.scale);
  std::copy_n(plan + 5, BARS, harmony.chords);
}
void EXPORT(newChords)() { readPlan(); pickChords(harmony); std::copy_n(harmony.chords, BARS, plan + 5); }
int EXPORT(drumPart)(int genre, int energy) { part = writeDrums(GENRES[genre], energy); return int(part.size()); }
int EXPORT(bassPart)(int style) { readPlan(); part = writeBass(harmony, BassStyle(style), plan + 9); return int(part.size()); }
int EXPORT(melodyPart)(int genre, int style, int energy) {
  readPlan();
  part = writeMelody(harmony, GENRES[genre], MelodyStyle(style), energy);
  return int(part.size());
}
const Written* EXPORT(partData)() { return part.data(); }

int EXPORT(genreCount)() { return int(std::size(GENRES)); }
const char* EXPORT(genreName)(int i) { return GENRES[i].name; }
const char* EXPORT(genreSections)(int i) { return GENRES[i].sections; }
// 0 slowest, 1 fastest, 2 mood, 3 swing, 4 bass pattern, 5 melody pattern
int EXPORT(genreFact)(int i, int fact) {
  const Genre& g = GENRES[i];
  const int facts[] = {g.slowest, g.fastest, g.mood, g.swing, g.bass, g.melody};
  return facts[fact];
}
int EXPORT(styleCount)(int melody) { return int(melody ? std::size(MELODY_STYLES) : std::size(BASS_STYLES)); }
const char* EXPORT(styleName)(int melody, int i) { return melody ? MELODY_STYLES[i] : BASS_STYLES[i]; }

// Ready-made instruments. Slots 0 to 3 are drums, 4 is bass and 5 is melody.
static const std::vector<PatchPreset>& patchPresets(int slot) { return slot == 4 ? bassPresets() : melodyPresets(); }
int EXPORT(presetCount)(int slot) { return int(slot < 4 ? drumPresets(slot).size() : patchPresets(slot).size()); }
const char* EXPORT(presetName)(int slot, int i) { return slot < 4 ? drumPresets(slot)[i].name : patchPresets(slot)[i].name; }
int EXPORT(presetDrum)(int slot, int i) { output = drumPresets(slot)[i].make(); return int(output.size()); }
void EXPORT(presetPatch)(int slot, int i) { patches.assign(1, patchPresets(slot)[i].patch); }

int EXPORT(exampleCount)() { return int(std::size(EXAMPLES)); }
const char* EXPORT(exampleName)(int i) { return EXAMPLES[i].name; }
int EXPORT(exampleNote)(int i) { return EXAMPLES[i].note; }
double EXPORT(exampleHold)(int i) { return EXAMPLES[i].hold; }
int EXPORT(exampleSound)(int i) { output = EXAMPLES[i].make(); return int(output.size()); }

}
