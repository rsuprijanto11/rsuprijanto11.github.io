"""
Purpose: prints distance measurements in centimeter from an ultrasonic sensor in real-time.
Lights LEDs and sounds a buzzer alarm when something gets too close.
Original Code: https://github.com/RaspberryPiFoundation/picozero/blob/main/docs/examples/ultrasonic_distance_sensor.py
Modified by Prof. Keyvani
Nov. 3, 2025

"""

from picozero import DistanceSensor, LED, Buzzer
from time import sleep

ds = DistanceSensor(echo=2, trigger=3) # Create a distance sensor object with echo on GPIO 2 and trigger on GPIO 3
redled = LED(16)
yellowled = LED(15)
greenled = LED(14)
buzzer = Buzzer(13) # Buzzer connected to GPIO 13

while True:
    reading = ds.distance
    if reading is None:  # No echo received, so skip this reading
        print("No reading")
        buzzer.off()
        sleep(0.1)
        continue

    distance = reading * 100 # Find distance in centimeters
    print(f"{distance:.1f} cm")

    if distance < 5:
        # Too close: all LEDs on and the buzzer beeps as an alarm
        redled.on()
        yellowled.on()
        greenled.on()
        buzzer.on()
        sleep(0.1)
        buzzer.off()
    elif distance < 10:
        redled.off()
        yellowled.on()
        greenled.on()
        buzzer.off()
    else:
        redled.off()
        yellowled.off()
        greenled.on()
        buzzer.off()

    sleep(0.1)