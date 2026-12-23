"""Lanterne verte sur potence : posée devant chaque bien du joueur, à la place du panneau « À vendre ».

Verre plus large en haut qu'en bas et toit vert lui aussi : la caméra plonge à 43°, elle voit surtout le dessus.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

b = debut(3)
PX, LX = -.2, .15          # poteau, lanterne
b.box((.3, .34, .16), (PX, 0, 0), 'beton', haut='beton_clair')
b.box((.2, .22, .07), (PX, 0, .16), 'gris_fonce')
b.tube((PX, 0, .2), (PX, 0, 1.94), .05, 'metal', 6)
b.cyl(.075, .06, (PX, 0, 1.94), 'laiton', 6, r2=.03)
b.box((.5, .06, .06), (PX + .22, 0, 1.84), 'metal', sans='')                # bras
b.tube((PX, 0, 1.5), (PX + .24, 0, 1.85), .028, 'metal', 4)                 # jambe de force
b.tube((LX, 0, 1.7), (LX, 0, 1.85), .02, 'laiton', 4)

# Lanterne : fond, verre évasé, montants, toit.
Z0, Z1, R0, R1 = 1.1, 1.52, .12, .18
b.box((.2, .2, .05), (LX, 0, Z0 - .05), 'laiton', sans='')
q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
P = lambda i, r, z: (LX + q[i % 4][0] * r, q[i % 4][1] * r, z)
for i in range(4):
    b.face([P(i, R0, Z0), P(i + 1, R0, Z0), P(i + 1, R1, Z1), P(i, R1, Z1)], 'neon_vert', True)
    b.face([P(i, R1 + .015, Z1 + .03), P(i + 1, R1 + .015, Z1 + .03), P(i + 1, .07, Z1 + .14), P(i, .07, Z1 + .14)], 'neon_vert', True)
    b.tube(P(i, R0, Z0 - .01), P(i, R1, Z1), .014, 'gris_nuit', 4)
b.box((2 * R1 + .04, 2 * R1 + .04, .03), (LX, 0, Z1), 'laiton', sans='')
b.box((.15, .15, .05), (LX, 0, Z1 + .13), 'laiton')
fin(b, 'bien_lanterne')
