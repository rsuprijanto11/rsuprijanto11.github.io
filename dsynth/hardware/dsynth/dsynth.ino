// Dsynth board: an ESP32 with a microphone, a record button and four drum pads.
// The ESP32 doesn't have the memory to make music from a recording, so it passes the sound
// to the computer over USB as it hears it, and the Dsynth web page does the rest.
//
// Board: "ESP32 Dev Module", using the esp32 boards package by Espressif, version 3 or newer.
// The wiring is in the kit guide (kit.html).

#include <ESP_I2S.h>

const int MIC_CLOCK = 26, MIC_SELECT = 25, MIC_DATA = 33;   // SCK, WS and SD on the microphone
const int RECORD_BUTTON = 27;
const int PADS[] = {18, 19, 21, 22};                        // kick, snare, hi-hat, your sound
const int LIGHT = 2;                                        // the kit's light, and the small one on most ESP32 boards

const int RATE = 16000;              // sound measurements per second
const int CHUNK = 128;               // how many to handle at a time, which takes 8 thousandths of a second
const int LONGEST = RATE / CHUNK * 5;   // stop recording after 5 seconds

I2SClass mic;
bool recording = false;
int chunksSent = 0;
bool padWasDown[4] = {};
unsigned long padTime[4] = {};

// Every message is two marker bytes, a letter for its kind, its size (low byte first), then its contents
void sendMessage(char kind, const void* contents, uint16_t size) {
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

  mic.setPins(MIC_CLOCK, MIC_SELECT, -1, MIC_DATA);
  if (!mic.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)) {
    // Blink forever, so you can see the microphone didn't start
    while (true) { digitalWrite(LIGHT, !digitalRead(LIGHT)); delay(150); }
  }
}

void loop() {
  // Always read the microphone, so a recording never starts with old sound
  static int32_t heard[CHUNK];
  const int count = mic.readBytes((char*)heard, sizeof(heard)) / 4;

  const bool held = isDown(RECORD_BUTTON);
  if (held && !recording && chunksSent == 0) {
    recording = true;
    const uint16_t rate = RATE;
    sendMessage('R', &rate, 2);
  }
  if (recording) {
    static int16_t samples[CHUNK];
    for (int i = 0; i < count; i++) samples[i] = constrain(heard[i] >> 14, -32768, 32767);   // 4 times louder
    sendMessage('A', samples, count * 2);
    if (++chunksSent >= LONGEST || !held) {
      recording = false;
      sendMessage('E', nullptr, 0);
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
    }
  }
}
