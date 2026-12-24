"""Makes the laser-cutting file for the Dsynth case.

    python3 make_case.py          writes case.svg, in millimetres. Red lines cut and blue lines engrave.

Measure your wood before you cut, because "3 mm" plywood is often 2.7 to 3.3 mm. Put what you measure in
THICK, run this again, and cut one small side first to check the joints. If they're loose, raise KERF.
"""
import json
import math
import sys

THICK = 3.0             # wood thickness
KERF = 0.15             # width of the line the laser burns away
WIDTH, DEPTH, HEIGHT = 180.0, 120.0, 50.0       # outside of the closed case

PAD, RECORD_BUTTON = 30.0, 24.0                 # hole sizes for snap-in arcade buttons
PADS = [(33, 'KICK'), (71, 'SNARE'), (109, 'HI-HAT'), (147, 'YOUR SOUND')]      # across, from the left
PAD_Y, BACK_Y = 34, 86                          # up, from the front edge
RECORD_X, LIGHT_X, MIC_X = 33, 62, 90
USB = (75, 17, 18, 18)                          # middle across and up on the right side, then width and height


def outline(width, height, sides, corners):
    """One panel's edge, as points going round it. Each side is (number of fingers, does this panel own the
    first one), starting at the bottom and going anticlockwise. `corners` says if it owns the corner blocks."""
    t, points = THICK, []
    start, turn = 0 + 0j, 1 + 0j
    for i, (count, first) in enumerate(sides):
        length = width if i % 2 == 0 else height
        at = lambda along, level: start + turn * complex(along, level)
        corner = 0 if corners else t            # 0 is the outside edge, t is cut back by one thickness
        level = corner
        points.append(at(corner, corner))
        size = (length - 2 * t) / count
        for k in list(range(count)) + [None]:
            wanted = corner if k is None else (0 if (k % 2 == 0) == first else t)
            if wanted != level:
                x = length - t if k is None else t + k * size
                points += [at(x, level), at(x, wanted)]
                level = wanted
        start += turn * length
        turn *= 1j
    clean = []
    for p in points:
        if not clean or abs(p - clean[-1]) > 1e-6:
            clean.append(p)
    if abs(clean[0] - clean[-1]) < 1e-6:
        clean.pop()
    return [(p.real, p.imag) for p in clean]


# Across the front and back there are 7 fingers, along the sides 5, and up each corner 3.
# The front and back own the corner blocks. The top and bottom own the first finger of every edge they share.
LID = [(7, True), (5, True), (7, True), (5, True)]
LONG = [(7, False), (3, True), (7, False), (3, True)]
SHORT = [(5, False), (3, False), (5, False), (3, False)]


def panels():
    grille = [(MIC_X, BACK_Y, 1.5)] + [(MIC_X + 6 * math.cos(a * math.pi / 3), BACK_Y + 6 * math.sin(a * math.pi / 3), 1.5) for a in range(6)]
    top = [(x, PAD_Y, PAD / 2) for x, _ in PADS] + [(RECORD_X, BACK_Y, RECORD_BUTTON / 2), (LIGHT_X, BACK_Y, 2.5)] + grille
    words = [(x, 9, 3.4, name) for x, name in PADS] + [(RECORD_X, 64, 3.4, 'RECORD'), (MIC_X, 71, 3.4, 'MIC'), (147, 84, 8, 'DSYNTH')]
    return {
        'top': dict(size=(WIDTH, DEPTH), edge=outline(WIDTH, DEPTH, LID, False), circles=top, boxes=[], words=words),
        'bottom': dict(size=(WIDTH, DEPTH), edge=outline(WIDTH, DEPTH, LID, False), circles=[], boxes=[], words=[]),
        'front': dict(size=(WIDTH, HEIGHT), edge=outline(WIDTH, HEIGHT, LONG, True), circles=[], boxes=[], words=[]),
        'back': dict(size=(WIDTH, HEIGHT), edge=outline(WIDTH, HEIGHT, LONG, True), circles=[], boxes=[], words=[]),
        'left': dict(size=(DEPTH, HEIGHT), edge=outline(DEPTH, HEIGHT, SHORT, False), circles=[], boxes=[], words=[]),
        'right': dict(size=(DEPTH, HEIGHT), edge=outline(DEPTH, HEIGHT, SHORT, False), circles=[], boxes=[USB], words=[]),
    }


# Letters drawn as single lines, which engrave quickly. Each is 4 wide and 6 tall.
LETTERS = {
    'A': '0,0 0,3.5 1.5,6 2.5,6 4,3.5 4,0|0,2.5 4,2.5', 'C': '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1', 'D': '0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0',
    'E': '4,0 0,0 0,6 4,6|0,3 3,3', 'H': '0,0 0,6|4,0 4,6|0,3 4,3', 'I': '2,0 2,6', 'K': '0,0 0,6|4,6 0,2.5|1.5,3.7 4,0',
    'M': '0,0 0,6 2,3 4,6 4,0', 'N': '0,0 0,6 4,0 4,6', 'O': '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0', 'R': '0,0 0,6 3,6 4,5 4,4 3,3 0,3|2,3 4,0',
    'S': '0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5', 'T': '2,0 2,6|0,6 4,6', 'U': '0,6 0,1 1,0 3,0 4,1 4,6', 'Y': '2,0 2,3 0,6|2,3 4,6', '-': '1,3 3,3', ' ': '',
}


def write_word(x, y, tall, word):
    """Lines for a word centred on x, with its bottom at y"""
    s = tall / 6
    x -= (len(word) * 5.4 - 1.4) * s / 2
    lines = []
    for letter in word:
        for stroke in filter(None, LETTERS[letter].split('|')):
            lines.append([(x + float(a) * s, y + float(b) * s) for a, b in (p.split(',') for p in stroke.split())])
        x += 5.4 * s
    return lines


def grow(points, by):
    """Moves every edge of a square-cornered shape outward, to make up for what the laser burns away"""
    n, out = len(points), []
    for i, (x, y) in enumerate(points):
        for (ax, ay), (bx, by_) in ((points[i - 1], (x, y)), ((x, y), points[(i + 1) % n])):
            length = math.hypot(bx - ax, by_ - ay)
            x += (by_ - ay) / length * by
            y -= (bx - ax) / length * by
        out.append((x, y))
    return out


def svg():
    places = {'top': (5, 5), 'bottom': (5, 130), 'front': (190, 5), 'back': (190, 60), 'left': (190, 115), 'right': (190, 170)}
    wide, tall = 375, 255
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
        for x, y, w, tall_ in p['boxes']:
            corner = put(x - w / 2 + KERF / 2, y + tall_ / 2 - KERF / 2).split(',')
            lines.append(f'<rect stroke="#ff0000" x="{corner[0]}" y="{corner[1]}" width="{w - KERF:.3f}" height="{tall_ - KERF:.3f}"/>')
        lines.append(f'<polygon stroke="#ff0000" points="{" ".join(put(*q) for q in grow(p["edge"], KERF / 2))}"/>')
        lines.append('</g>')
    return '\n'.join(lines + ['</svg>', ''])


if __name__ == '__main__':
    if sys.argv[1:] == ['--shapes']:            # the plain shapes, for drawing the case in 3D
        print(json.dumps(dict(thick=THICK, size=(WIDTH, DEPTH, HEIGHT), panels={
            n: dict(p, words=[line for w in p['words'] for line in write_word(*w)]) for n, p in panels().items()})))
    else:
        with open('case.svg', 'w') as f:
            f.write(svg())
        print('Wrote case.svg')
