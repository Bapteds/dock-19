"""Poubelle de trottoir en métal : cuve à huit pans, lattes en relief, chapeau sur quatre montants."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ville'))
from _kit2 import debut, fin  # noqa: E402

b = debut(31)
b.cyl(.2, .08, (0, 0, 0), 'beton', 8, bouts='')
b.cyl(.235, .6, (0, 0, .08), 'vert_fonce', 8, r2=.27, bouts='b')
for i in range(8):  # deux lattes par pan ; une a sauté sur le côté droit
    y0, y1 = -.235 * math.cos(math.pi / 8), -.27 * math.cos(math.pi / 8)
    with b.at((0, 0, 0), 45 * i):
        for s in (-1, 1):
            if (i, s) == (2, 1):
                continue
            g, d = s * .045 - .022, s * .045 + .022
            b.face([(g, y0 - .016, .15), (d, y0 - .016, .15), (d, y1 - .016, .62), (g, y1 - .016, .62)], 'vert')
            b.face([(g, y0, .15), (g, y0 - .016, .15), (g, y1 - .016, .62), (g, y1, .62)], 'vert')
            b.face([(d, y0 - .016, .15), (d, y0, .15), (d, y1, .62), (d, y1 - .016, .62)], 'vert')
b.cyl(.262, .05, (0, 0, .1), 'metal_fonce', 8, bouts='t')
b.anneau(.297, .64, .297, .71, 'metal_fonce', 8)
b.anneau(.297, .71, .235, .71, 'metal', 8)
b.anneau(.235, .71, .225, .62, 'noir', 8)
b.cyl(.235, .01, (0, 0, .63), 'noir', 8)
with b.at((.06, -.06, .64), 25):  # déchets qui dépassent
    b.box((.2, .14, .09), (0, 0, 0), 'blanc_sale', rx=12)
    b.box((.09, .09, .12), (-.13, .1, 0), 'bois_clair', ry=-14)
for a in (0, 90, 180, 270):  # dans les axes : l'ouverture reste libre face à la caméra
    c, s = .25 * math.cos(math.radians(a)), .25 * math.sin(math.radians(a))
    b.tube((c, s, .7), (c, s, .88), .02, 'metal_fonce', 4)
b.cyl(.297, .035, (0, 0, .87), 'gris_nuit', 8, bouts='b')
b.cyl(.297, .075, (0, 0, .905), 'vert_fonce', 8, r2=.13, bouts='')
b.cyl(.13, .02, (0, 0, .98), 'metal_fonce', 8, dessus='metal')
b.quad(-.075, .2, .075, .37, -.261, 'blanc_sale')          # affichette collée, à moitié arrachée
b.forme([(-.05, .24), (.05, .24), (.05, .28), (-.05, .31)], -.2735, 'gris')
with b.at((0, 0, 0), 45):
    b.tache(0, .24, .075, .262, 'rouille', 7, sol=False)
with b.at((0, 0, 0), 270):
    b.tache(0, .3, .07, .265, 'rouille', 7, sol=False)
fin(b, 'poubelle', dos=True)
