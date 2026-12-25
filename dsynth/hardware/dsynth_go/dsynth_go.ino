// Dsynth Go board: an ESP32-S3 on a breadboard, with a microphone, a record button, four pads and four mixing knobs.
// It passes everything to the Raspberry Pi inside the box over USB, and the Dsynth app there makes the music.
//
// Board: "ESP32S3 Dev Module", using the esp32 boards package by Espressif, version 3 or newer.
// The wiring is in the guide (go.html). You can also try it in Wokwi with diagram.json.

#include <ESP_I2S.h>

// Make this true to test in Wokwi. It prints words you can read, and leaves out the microphone, which Wokwi can't pretend to be.
const bool TESTING = false;

const int MIC_CLOCK = 15, MIC_SELECT = 16, MIC_DATA = 17;   // SCK, WS and SD on the microphone
const int RECORD_BUTTON = 40;
const int PADS[] = {41, 42, 2, 1};                          // kick, snare, hi-hat, your sound
const int KNOBS[] = {7, 6, 5, 4};                         // drums, bass, chords, melody
const int LIGHT = 39;

const char* const PAD_NAMES[] = {"Kick", "Snare", "Hi-hat", "Your sound"};
const char* const KNOB_NAMES[] = {"Drums", "Bass", "Chords", "Melody"};

const int RATE = 16000;              // sound measurements per second
const int CHUNK = 128;               // how many to handle at a time, which takes 8 thousandths of a second
const int LONGEST = RATE / CHUNK * 5;   // stop recording after 5 seconds

I2SClass mic;
bool recording = false;
int chunksSent = 0;
bool padWasDown[4] = {};
unsigned long padTime[4] = {}, knobTime = 0;
float knobAt[4] = {-1, -1, -1, -1};
int knobSent[4] = {-1, -1, -1, -1};

// Every message is two marker bytes, a letter for its kind, its size (low byte first), then its contents
void sendMessage(char kind, const void* contents, uint16_t size) {
  if (TESTING) return;
  const uint8_t start[] = {0xAA, 0x55, (uint8_t)kind, (uint8_t)(size & 255), (uint8_t)(size >> 8)};
  Serial.write(start, sizeof(start));
  Serial.write((const uint8_t*)contents, size);
}

// Buttons connect their pin to ground, so a pressed button reads LOW
bool isDown(int pin) { return digitalRead(pin) == LOW; }

void setup() {
  Serial.begin(921600);
  pinMode(LIGHT, OUTPUT);
  pinMode(RECORD_BUTTON, INPUT_PULLUP);
  for (int pin : PADS) pinMode(pin, INPUT_PULLUP);

  if (TESTING) { Serial.println("Dsynth Go is ready"); return; }
  mic.setPins(MIC_CLOCK, MIC_SELECT, -1, MIC_DATA);
  if (!mic.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)) {
    // Blink forever, so you can see the microphone didn't start
    while (true) { digitalWrite(LIGHT, !digitalRead(LIGHT)); delay(150); }
  }
}

// A knob gives a voltage from 0 to 3.3. This turns it into 0 to 100, and only speaks up when it really moves.
void readKnobs() {
  if (millis() - knobTime < 20) return;
  knobTime = millis();
  for (uint8_t i = 0; i < 4; i++) {
    const float now = analogRead(KNOBS[i]) / 4095.0 * 100;
    knobAt[i] = knobAt[i] < 0 ? now : knobAt[i] + (now - knobAt[i]) * 0.4;   // smooths out small wobbles
    const bool atEnd = (knobAt[i] < 1 && knobSent[i] > 0) || (knobAt[i] > 99 && knobSent[i] < 100);
    if (knobSent[i] >= 0 && !atEnd && fabs(knobAt[i] - knobSent[i]) < 1.5) continue;
    knobSent[i] = knobAt[i] < 1 ? 0 : knobAt[i] > 99 ? 100 : round(knobAt[i]);
    const uint8_t message[] = {i, (uint8_t)knobSent[i]};
    sendMessage('K', message, 2);
    if (TESTING) Serial.printf("%s knob: %d\n", KNOB_NAMES[i], knobSent[i]);
  }
}

void loop() {
  // Always read the microphone, so a recording never starts with old sound
  static int32_t heard[CHUNK];
  if (TESTING) delay(8);
  const int count = TESTING ? CHUNK : mic.readBytes((char*)heard, sizeof(heard)) / 4;

  const bool held = isDown(RECORD_BUTTON);
  if (held && !recording && chunksSent == 0) {
    recording = true;
    const uint16_t rate = RATE;
    sendMessage('R', &rate, 2);
    if (TESTING) Serial.println("Recording");
  }
  if (recording) {
    static int16_t samples[CHUNK];
    for (int i = 0; i < count; i++) samples[i] = constrain(heard[i] >> 14, -32768, 32767);   // 4 times louder
    sendMessage('A', samples, count * 2);
    if (++chunksSent >= LONGEST || !held) {
      recording = false;
      sendMessage('E', nullptr, 0);
      if (TESTING) Serial.println("Stopped recording");
    }
  }
  if (!held && !recording) chunksSent = 0;   // ready for the next press
  digitalWrite(LIGHT, recording);

  // A button can flicker as it's pressed, so ignore changes for 30 thousandths of a second
  for (uint8_t i = 0; i < 4; i++) {
    const bool down = isDown(PADS[i]);
    if (down != padWasDown[i] && millis() - padTime[i] > 30) {
      padWasDown[i] = down;
      padTime[i] = millis();
      if (down) sendMessage('P', &i, 1);
      if (down && TESTING) Serial.printf("Pad: %s\n", PAD_NAMES[i]);
    }
  }
  readKnobs();
}
