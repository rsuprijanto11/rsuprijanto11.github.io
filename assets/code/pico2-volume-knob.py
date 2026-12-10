# Volume knob with LED level meter - Raspberry Pi Pico + picozero
#
# Turn the potentiometer to make the buzzer louder.
# The LEDs light up like a volume bar as it gets louder:
#   quiet  -> green
#   medium -> green + yellow
#   loud   -> green + yellow + red
#
# Wiring (change the pin numbers below if yours are different):
#   Potentiometer: middle leg -> GP26 (ADC0), outer legs -> 3V3 and GND
#   Buzzer (passive): + -> GP15, - -> GND
#   Green LED:  GP13 -> 220 ohm resistor -> LED -> GND
#   Yellow LED: GP12 -> 220 ohm resistor -> LED -> GND
#   Red LED:    GP11 -> 220 ohm resistor -> LED -> GND

from picozero import Pot, Speaker, LED
from time import sleep

pot = Pot(26)
buzzer = Speaker(15)

green = LED(13)
yellow = LED(12)
red = LED(11)

TONE = 440            # pitch of the buzzer in Hz (440 = note A)

# Pot readings (0.0 to 1.0) where each LED turns on
GREEN_LEVEL = 0.05    # below this the buzzer is silent and all LEDs are off
YELLOW_LEVEL = 0.40
RED_LEVEL = 0.75

buzzer.freq = TONE

try:
    while True:
        level = pot.value          # 0.0 (knob all the way down) to 1.0 (all the way up)

        # Buzzer volume follows the knob; silent at the very bottom
        if level < GREEN_LEVEL:
            buzzer.off()
        else:
            buzzer.freq = TONE
            buzzer.volume = level

        # LED volume bar
        if level >= GREEN_LEVEL:
            green.on()
        else:
            green.off()

        if level >= YELLOW_LEVEL:
            yellow.on()
        else:
            yellow.off()

        if level >= RED_LEVEL:
            red.on()
        else:
            red.off()

        print("Volume: {:.0f}%".format(level * 100))
        sleep(0.05)

finally:
    # Turn everything off when you stop the program
    buzzer.off()
    green.off()
    yellow.off()
    red.off()
