"""Usage d'un bien du joueur, posé dans la rue près de la lanterne : atelier, garage, logement.

Objets plus gros et plus clairs que nature : à l'écran, 1 m fait environ 40 pixels, de nuit et sous la pluie.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402


def pneu(b, loc, r=.27, e=.17, n=8, trou=True, jante=None, **tilt):
    """Pneu bombé, flanc clair pour rester lisible sur un sol noir. `trou=False` : pneu caché sous un autre."""
    cs = [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]
    P = lambda c, k, z: (c[0] * k, c[1] * k, z)
    with b.at(loc, **tilt):
        for i in range(n):
            a, d = cs[i], cs[(i + 1) % n]
            b.face([P(a, r * .88, 0), P(d, r * .88, 0), P(d, r, e * .4), P(a, r, e * .4)], 'noir')
            b.face([P(a, r, e * .4), P(d, r, e * .4), P(d, r * .88, e), P(a, r * .88, e)], 'gris_nuit')
            b.face([P(a, r * .88, e), P(d, r * .88, e), P(d, r * .52, e), P(a, r * .52, e)], 'gris_clair')
        if trou:
            b.face([P(c, r * .53, e * .6) for c in cs], jante or 'noir')


# --- atelier -------------------------------------------------------------------
b = debut(4)
for k, (x, y) in enumerate([(-.31, .08), (-.33, .1), (-.3, .07)]):
    pneu(b, (x, y, k * .175), trou=k == 2, rz=k * 13)
pneu(b, (.3, -.2, .235), r=.24, e=.14, jante='acier', rx=74)               # pneu appuyé contre l'établi
b.box((.62, .42, .06), (.29, .19, .7), 'bois_clair', sans='')
for x in (.04, .54):
    for y in (.03, .35):
        b.box((.06, .06, .7), (x, y, 0), 'bois', sans='bt')
b.box((.56, .36, .04), (.29, .19, .24), 'bois')
b.box((.24, .16, .14), (.14, .26, .76), 'rouge', haut='orange')            # caisse à outils
b.box((.16, .03, .04), (.14, .26, .92), 'acier')
b.box((.12, .1, .1), (.5, .08, .76), 'bleu')                               # étau
b.box((.05, .16, .07), (.5, .06, .86), 'acier')
with b.at((.24, .08, .765), 24):                                           # marteau
    b.box((.22, .03, .025), (0, 0, 0), 'jaune')
    b.box((.05, .11, .05), (.11, 0, 0), 'acier')
b.tube((.5, .32, .76), (.5, .32, 1.06), .018, 'acier', 4)                  # lampe d'établi
b.box((.18, .12, .04), (.45, .3, 1.05), 'rouge')
b.plat(.37, .25, .53, .35, 1.045, 'fenetre_chaude', True)
b.box((.16, .1, .03), (.45, .3, 1.02), 'fenetre_chaude', neon=True, sans='t')
fin(b, 'bien_atelier', dos=True)

# --- garage --------------------------------------------------------------------
b = debut(5)
Y = .16                                                                    # plan du rideau
for s in (-1, 1):
    b.box((.09, .12, 1.26), (s * .53, Y, 0), 'jaune', sans='bt')
    for z in (.12, .52, .92):
        b.box((.1, .13, .16), (s * .53, Y, z), 'noir', sans='bt')
    b.box((.12, .44, .06), (s * .53, Y - .01, 0), 'metal_fonce')
b.box((1.16, .26, .24), (0, Y, 1.24), 'metal', haut='gris_clair', sans='')  # coffre du rideau
b.box((.9, .03, .05), (0, Y - .135, 1.3), 'fenetre_chaude', neon=True)
b.box((.9, .03, .05), (0, Y + .135, 1.3), 'fenetre_chaude', neon=True)
LAMES, BAS = 5, .5
h = (1.24 - BAS) / LAMES
for i in range(LAMES):                                                     # lames bombées, deux faces
    z = BAS + i * h
    c = 'acier' if i % 2 else 'metal'
    for s in (-1, 1):
        with b.at((0, Y, 0), 0 if s < 0 else 180):
            b.face([(-.49, -.015, z), (.49, -.015, z), (.49, -.05, z + h * .5), (-.49, -.05, z + h * .5)], 'metal_fonce')
            b.face([(-.49, -.05, z + h * .5), (.49, -.05, z + h * .5), (.49, -.015, z + h), (-.49, -.015, z + h)], c)
b.box((.98, .12, .07), (0, Y, BAS - .06), 'rouge', sans='')
b.box((.27, .18, .07), (-.24, -.2, .13), 'blanc_sale', sans='bt', rz=12)  # étiquette du bidon
b.box((.14, .05, .05), (0, Y - .08, BAS - .05), 'acier', sans='')
b.box((.26, .17, .34), (-.24, -.2, 0), 'rouge', haut='orange', rz=12)      # bidon
b.box((.16, .04, .05), (-.24, -.2, .37), 'noir', rz=12)
b.cyl(.035, .07, (-.15, -.18, .34), 'jaune', 5)
with b.at((.24, -.22, 0), -14):                                            # cale de roue
    A, C, D = (-.17, 0), (.17, 0), (.12, .2)
    for y, sens in ((-.1, 1), (.1, -1)):
        b.face([(x, y, z) for x, z in (A, C, D)[::sens]], 'noir')
    b.face([(.17, -.1, 0), (.17, .1, 0), (.12, .1, .2), (.12, -.1, .2)], 'jaune')
    for k in range(4):
        p = lambda t, y: (-.17 + .29 * t, y, .2 * t)
        b.face([p(k / 4, -.1), p((k + 1) / 4, -.1), p((k + 1) / 4, .1), p(k / 4, .1)], 'noir' if k == 1 else 'jaune')
fin(b, 'bien_garage', dos=True)

# --- logement ------------------------------------------------------------------
b = debut(6)


def chaise(x, y, rz, color):
    """Chaise de jardin massive, dossier vers +y local."""
    with b.at((x, y, 0), rz):
        for sx in (-1, 1):
            b.box((.06, .06, .42), (sx * .17, -.15, 0), 'acier', sans='bt')
            b.box((.06, .06, .9), (sx * .17, .15, 0), 'acier', sans='b')
        b.box((.44, .37, .06), (0, 0, .42), color, sans='')
        b.box((.42, .04, .16), (0, .14, .71), color, sans='')
        b.box((.42, .04, .11), (0, .14, .54), color, sans='')


chaise(-.375, .11, 76, 'orange')
chaise(.375, .11, -76, 'blanc')
with b.at((0, -.2, 0), 8):
    b.box((.29, .29, .37), (0, 0, 0), 'bois_fonce', haut='bois_clair')
    for z in (.02, .15, .28):                                              # lattes
        b.box((.33, .33, .08), (0, 0, z), 'bois_clair', sans='b')
b.cyl(.08, .05, (0, -.2, .36), 'acier', 7, r2=.115, dessus='blanc_sale')
b.cyl(.085, .005, (0, -.2, .425), 'gris_nuit', 7)                          # fond de cendre
b.tube((.02, -.21, .44), (.13, -.24, .47), .016, 'blanc', 3)               # cigarette
b.box((.04, .04, .04), (.14, -.243, .45), 'neon_orange', neon=True, sans='')
fin(b, 'bien_logement', dos=True)
