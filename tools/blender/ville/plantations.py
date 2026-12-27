"""Plantations des rues élargies : arbre d'avenue, arbre de jardin, massif bas de terre-plein. Même facettage que `arbre`."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan  # noqa: E402


def debut(graine):
    clan.reset()
    return B(graine)


def fin(b, ident):
    b.objet('corps')
    clan.export(ident)


def masse(b, c, r, h, haut, bas):
    """Boule facettée : icosaèdre déformé, dessus clair."""
    g = (1 + 5 ** .5) / 2
    v = [(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    n, a = math.hypot(1, g), b.r.uniform(0, 6)
    pts = []
    for x, y, z in v:
        k = b.r.uniform(.85, 1.05) / n
        pts.append((c[0] + r * k * (x * math.cos(a) - y * math.sin(a)), c[1] + r * k * (x * math.sin(a) + y * math.cos(a)), max(.03, c[2] + h * k * z)))
    for t in f:
        zm = sum(pts[i][2] for i in t) / 3 - c[2]
        b.face([pts[i] for i in t], haut if zm > h * .25 else bas)


# --- arbre_avenue : tronc droit et nu jusqu'à 2,6 m, houppier haut et étroit, grille ronde au pied ---
b = debut(41)
b.cyl(.62, .05, (0, 0, 0), 'metal_fonce', 10, dessus='bois_fonce')
b.cyl(.17, 2.6, (0, 0, .05), 'bois_fonce', 7, r2=.12, bouts='')
b.tube((0, 0, 2.6), (.04, .02, 4.4), .11, 'bois_fonce', 6)
b.tube((0, 0, 2.5), (.6, .15, 3.6), .055, 'bois_fonce', 4)
b.tube((0, 0, 2.6), (-.5, -.3, 3.7), .055, 'bois_fonce', 4)
for i in range(3):  # tuteur
    a = i * 2.094
    b.tube((.45 * math.cos(a), .45 * math.sin(a), .05), (.2 * math.cos(a), .2 * math.sin(a), 1.35), .03, 'bois_clair', 3)
masse(b, (0, 0, 4.1), 1.12, 1.0, 'feuillage', 'vert_fonce')
masse(b, (.5, .42, 4.6), .86, .85, 'vert', 'feuillage')
masse(b, (-.56, -.35, 4.75), .86, .85, 'feuillage', 'vert_fonce')
masse(b, (.38, -.52, 5.3), .82, .85, 'feuillage', 'vert_fonce')
masse(b, (-.35, .4, 5.55), .8, .82, 'vert', 'feuillage')
masse(b, (.05, 0, 6.2), .72, .78, 'vert', 'feuillage')
fin(b, 'arbre_avenue')

# --- arbre_jardin : bas, large, deux troncs ---
b = debut(42)
b.tube((0, 0, 0), (.32, .12, 1.7), .12, 'bois_fonce', 6)
b.tube((-.03, 0, 0), (-.4, -.18, 1.9), .1, 'bois_fonce', 6)
b.tube((.3, .1, 1.6), (.75, .3, 2.4), .05, 'bois_fonce', 4)
masse(b, (.62, .26, 2.75), .95, .72, 'vert', 'feuillage')
masse(b, (-.62, -.3, 2.85), 1.0, .76, 'feuillage', 'vert_fonce')
masse(b, (-.12, .72, 3.0), .82, .66, 'vert', 'feuillage')
masse(b, (.25, -.7, 3.05), .84, .66, 'feuillage', 'vert_fonce')
masse(b, (0, 0, 3.5), .9, .7, 'vert', 'feuillage')
for x, y in ((.7, -.2), (-.5, .6), (.1, -.9), (-.9, .1)):
    b.plat(x - .07, y - .05, x + .07, y + .05, .03, 'feuillage')
fin(b, 'arbre_jardin')

# --- massif : arbustes bas et herbes hautes, dans un terre-plein ou un jardin ---
b = debut(43)
for x, y, r, h, c in ((-.62, .05, .34, .3, 0), (-.18, -.1, .28, .24, 1), (.24, .1, .36, .32, 0), (.68, -.04, .27, .22, 1)):
    masse(b, (x, y, h * .8), r, h, 'vert' if c else 'feuillage', 'vert_fonce')
for i in range(12):  # brins
    x, y = b.r.uniform(-.92, .92), b.r.choice((-1, 1)) * b.r.uniform(.2, .36)
    a, l = b.r.uniform(0, 6.28), b.r.uniform(.2, .38)
    dx, dy = .05 * math.cos(a), .05 * math.sin(a)
    b.face([(x - dx, y - dy, .0), (x + dx, y + dy, .0), (x + dy, y - dx, l)], 'vert')
for x, y, c in ((-.4, .24, 'jaune'), (.46, -.26, 'blanc_sale'), (.02, .28, 'jaune'), (.86, .2, 'blanc_sale')):
    b.cyl(.05, .04, (x, y, .3), c, 5)
    b.tube((x, y, 0), (x, y, .3), .012, 'feuillage', 3)
fin(b, 'massif')
