"""Petit panneau de rue sur pied : disque d'interdiction de stationner et plaquette sans texte. Face vers -Y (= +Z)."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ville'))
from _kit2 import debut, fin  # noqa: E402

N, R, Z = 12, .3, 1.5
b = debut(33)
b.box((.44, .3, .09), (0, 0, 0), 'beton', haut='beton_clair')
b.box((.14, .14, .03), (0, .02, .09), 'metal_fonce')
b.tube((0, .02, .1), (0, .02, 1.8), .03, 'metal', 6, bouts=True)
b.cyl(.042, .2, (0, .02, .12), 'jaune', 6, bouts='t')
cercle = lambda r: [(r * math.cos(2 * math.pi * i / N), Z + r * math.sin(2 * math.pi * i / N)) for i in range(N)]
bord = cercle(R)
b.forme(bord, -.045, 'rouge')
b.forme(cercle(.235), -.06, 'bleu')
k, e = .235 * math.sqrt(.5), .03
b.forme([(-k - e * .7, Z + k - e * .7), (k - e * .7, Z - k - e * .7), (k + e * .7, Z - k + e * .7), (-k + e * .7, Z + k + e * .7)], -.075, 'rouge')
for p, q in zip(bord, bord[1:] + bord[:1]):      # tranche
    b.face([(p[0], -.045, p[1]), (p[0], -.02, p[1]), (q[0], -.02, q[1]), (q[0], -.045, q[1])], 'metal_fonce')
b.face([(x, -.02, z) for x, z in reversed(bord)], 'metal')
b.box((.36, .025, .15), (0, -.032, 1.0), 'blanc_sale', sans='')   # plaquette : une flèche, rien à lire
b.forme([(-.11, 1.06), (.03, 1.06), (.03, 1.09), (-.11, 1.09)], -.06, 'gris_fonce')
b.forme([(.03, 1.025), (.12, 1.075), (.03, 1.125)], -.06, 'gris_fonce')
for z in (1.06, 1.36, 1.6):                        # colliers
    b.box((.1, .08, .035), (0, .02, z), 'metal_fonce', sans='')
b.tache(.13, 1.37, .05, .09, 'rouille', 6, sol=False)
b.tache(-.14, .02, .07, .105, 'gris', 6)
with b.at((0, -.02, 0), 180):
    b.tache(-.12, 1.6, .07, .016, 'rouille', 7, sol=False)
fin(b, 'panneau', dos=True)
