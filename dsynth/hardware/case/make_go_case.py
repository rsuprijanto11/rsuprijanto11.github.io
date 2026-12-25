"""Makes the laser-cutting file for the Dsynth Go case, the one with its own screen.

    python3 make_go_case.py       writes go-case.svg, in millimetres. Red lines cut and blue lines engrave.

It uses the joints and lettering from make_case.py. Measure your wood first, and put what you measure in THICK there.
"""
import json
import math
import sys

import make_case as kit
from make_case import KERF, THICK, grow, outline, write_word

WIDTH, DEPTH, HEIGHT = 280.0, 170.0, 60.0       # outside of the closed case
SCREEN = (62, 85, 64, 112)                      # middle of the window, then its width and height (5 inch Touch Display 2)
COLUMNS = [138, 176, 214, 252]                  # across, for the knobs and the pads under them
KNOBS = ['DRUMS', 'BASS', 'CHORDS', 'MELODY']
PADS = ['KICK', 'SNARE', 'HI-HAT', 'YOURS']
PAD_Y, MIDDLE_Y, KNOB_Y = 36, 88, 136           # up, from the front edge
RECORD_X, LIGHT_X, MIC_X = 138, 164, 188
SCREWS = [(9, 9), (WIDTH - 9, 9), (9, DEPTH - 9), (WIDTH - 9, DEPTH - 9)]
BATTERY = (36, 17, 58, 14)                      # window in the right side for the power bank's button and sockets
HEADPHONES = (92, 26, 14, 14)                   # and for the headphone socket
STRAP = 6                                       # holes in the back for the shoulder strap

LID = [(9, True), (7, True), (9, True), (7, True)]
LONG = [(9, False), (3, True), (9, False), (3, True)]
SHORT = [(7, False), (3, False), (7, False), (3, False)]


def ring(x, y, r, count, hole):
    return [(x, y, hole)] + [(x + r * math.cos(2 * math.pi * a / count), y + r * math.sin(2 * math.pi * a / count), hole) for a in range(count)]


def panels():
    top = [(x, PAD_Y, 15) for x in COLUMNS] + [(x, KNOB_Y, 3.6) for x in COLUMNS]
    top += [(RECORD_X, MIDDLE_Y, 12), (LIGHT_X, MIDDLE_Y, 2.5)] + ring(MIC_X, MIDDLE_Y, 6, 6, 1.5) + [(x, y, 1.7) for x, y in SCREWS]
    words = [(x, 10, 3.4, n) for x, n in zip(COLUMNS, PADS)] + [(x, 114, 3.4, n) for x, n in zip(COLUMNS, KNOBS)]
    words += [(RECORD_X, 66, 3.4, 'RECORD'), (MIC_X, 73, 3.4, 'MIC'), (234, 84, 7, 'DSYNTH')]
    speaker = ring(85, 22, 7, 7, 1.9) + ring(85, 22, 13.5, 13, 1.9)[1:]
    side = dict(edge=outline(DEPTH, HEIGHT, SHORT, False), size=(DEPTH, HEIGHT), words=[])
    long = dict(edge=outline(WIDTH, HEIGHT, LONG, True), size=(WIDTH, HEIGHT), boxes=[], words=[])
    flat = dict(edge=outline(WIDTH, DEPTH, LID, False), size=(WIDTH, DEPTH))
    return {
        'top': dict(flat, circles=top, boxes=[SCREEN], words=words),
        'bottom': dict(flat, circles=[], boxes=[], words=[]),
        'front': dict(long, circles=[]),
        'back': dict(long, circles=[(20, 42, STRAP / 2), (WIDTH - 20, 42, STRAP / 2)]),
        'left': dict(side, circles=speaker, boxes=[]),
        'right': dict(side, circles=[], boxes=[BATTERY, HEADPHONES]),
    }


# Letters the first case didn't need
kit.LETTERS.update({'B': '0,0 0,6 3,6 4,5 4,4 3,3 0,3|3,3 4,2 4,1 3,0 0,0', 'L': '0,6 0,0 4,0', 'G': '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2.5,3'})


def svg():
    places = {'top': (5, 5), 'bottom': (5, 180), 'front': (5, 355), 'back': (5, 420), 'left': (290, 5), 'right': (290, 70)}
    wide, tall = 465, 485
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{wide}mm" height="{tall}mm" viewBox="0 0 {wide} {tall}" fill="none" stroke-width="0.1">']
    for name, p in panels().items():
        px, py = places[name]
        h = p['size'][1]
        put = lambda x, y: f'{px + x:.3f},{py + h - y:.3f}'         # SVG counts downward
        lines.append(f'<g id="{name}">')
        for word in p['words']:
            lines += [f'<polyline stroke="#0000ff" points="{" ".join(put(*q) for q in stroke)}"/>' for stroke in write_word(*word)]
        for x, y, r in p['circles']:
            cx, cy = put(x, y).split(',')
            lines.append(f'<circle stroke="#ff0000" cx="{cx}" cy="{cy}" r="{r - KERF / 2:.3f}"/>')
        for x, y, w, high in p['boxes']:
            corner = put(x - w / 2 + KERF / 2, y + high / 2 - KERF / 2).split(',')
            lines.append(f'<rect stroke="#ff0000" x="{corner[0]}" y="{corner[1]}" width="{w - KERF:.3f}" height="{high - KERF:.3f}"/>')
        lines.append(f'<polygon stroke="#ff0000" points="{" ".join(put(*q) for q in grow(p["edge"], KERF / 2))}"/>')
        lines.append('</g>')
    return '\n'.join(lines + ['</svg>', ''])


if __name__ == '__main__':
    if sys.argv[1:] == ['--shapes']:            # the plain shapes, for drawing the case in 3D
        print(json.dumps(dict(thick=THICK, size=(WIDTH, DEPTH, HEIGHT), panels={
            n: dict(p, words=[line for w in p['words'] for line in write_word(*w)]) for n, p in panels().items()})))
    else:
        with open('go-case.svg', 'w') as f:
            f.write(svg())
        print('Wrote go-case.svg')
