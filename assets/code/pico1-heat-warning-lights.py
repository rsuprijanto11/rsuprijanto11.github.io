# Pico 1 - Challenge 5: Heat Warning Lights
# Hold the HEAT button to warm things up. As the temperature rises,
# the green, then yellow, then red LED slowly glows on. Let go and it cools down.
from machine import Pin, ADC, PWM
import math
import time

BETA = 3950                      # thermistor beta value
thermistor = ADC(26)
heat_button = Pin(15, Pin.IN, Pin.PULL_UP)

red = PWM(Pin(11))
yellow = PWM(Pin(12))
green = PWM(Pin(13))
for led in (red, yellow, green):
    led.freq(1000)


def room_temp():
    """Read the thermistor and convert it to degrees C."""
    raw = max(1, min(65534, thermistor.read_u16()))
    return 1 / (math.log(1 / (65535 / raw - 1)) / BETA + 1 / 298.15) - 273.15


def glow(led, level):
    """Set brightness from 0.0 (off) to 1.0 (full)."""
    level = max(0.0, min(1.0, level))
    led.duty_u16(int(level * level * 65535))   # squared so the fade looks smooth


heat = 0.0                        # degrees added by holding the button
last_print = time.ticks_ms()

while True:
    if heat_button.value() == 0:  # pressed
        heat = min(15.0, heat + 0.3)
    else:                         # released: cool back down
        heat = max(0.0, heat - 0.15)

    temp = room_temp() + heat

    # each LED fades in over a 5 degree band
    glow(green, heat / 5)
    glow(yellow, (heat - 5) / 5)
    glow(red, (heat - 10) / 5)

    if time.ticks_diff(time.ticks_ms(), last_print) > 500:
        print("Temperature: %.1f C" % temp)
        last_print = time.ticks_ms()

    time.sleep_ms(100)
