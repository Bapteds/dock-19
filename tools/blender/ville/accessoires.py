"""Mobilier urbain : lampadaire, abribus, banc, arbre, clôture, distributeur, muret, benne."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan  # noqa: E402


def debut(graine):
    clan.reset()
    return B(graine)


def fin(b, ident, **points):
    b.objet('corps')
    for n, p in points.items():
        clan.empty(n, p)
    clan.export(ident)


# --- lampadaire : mât au centre, crosse vers -Y (= +Z) ---
b = debut(1)
b.cyl(.2, .12, (0, 0, 0), 'beton', 8)
b.cyl(.13, .75, (0, 0, .12), 'metal_fonce', 8, r2=.1)
b.cyl(.07, 4.1, (0, 0, .87), 'metal_fonce', 8, r2=.055, bouts='')
b.cyl(.1, .07, (0, 0, 2.6), 'metal', 8, bouts='tb')
pts = [(0, 0, 4.95), (0, -.12, 5.22), (0, -.42, 5.4), (0, -.95, 5.42)]
for p, q in zip(pts, pts[1:]):
    b.tube(p, q, .055, 'metal_fonce', 6)
b.box((.34, .72, .1), (0, -1.24, 5.36), 'metal_fonce', sans='')
b.box((.22, .5, .06), (0, -1.24, 5.46), 'metal')
b.box((.28, .62, .13), (0, -1.24, 5.23), 'neon_orange', neon=True, sans='t')
b.box((.2, .03, .3), (0, -.115, 1.5), 'jaune', sans='d')  # affichette collée
b.box((.14, .05, .32), (0, -.12, .3), 'gris', sans='d')
b.tube((0, .04, .9), (0, .09, 1.0), .02, 'noir', 3)
fin(b, 'lampadaire', lumiere=(0, -1.24, 5.2))

# --- abribus : dos plein, publicité lumineuse ---
b = debut(2)
b.box((3.6, .1, .12), (0, .7, 0), 'metal_fonce')
for x in (-1.8, -.6, .6, 1.8):
    b.box((.09, .09, 2.3), (x, .7, 0), 'metal_fonce', sans='bt')
for i in range(3):  # panneaux du dos
    x = -1.2 + i * 1.2
    b.box((1.1, .04, 1.75), (x, .7, .35), 'verre_clair' if i != 1 else 'verre', sans='')
    b.quad(x - .3, .8, x - .1, 1.9, .665, 'crepi_bleu')
for x in (-1.8, 1.8):
    b.box((.09, .09, 2.3), (x, -.45, 0), 'metal_fonce', sans='bt')
b.box((3.8, 1.6, .1), (0, 0, 2.3), 'metal_fonce', haut='gris', sans='')
b.box((3.5, 1.3, .06), (0, 0, 2.4), 'bitume')
b.box((3.8, .05, .16), (0, -.775, 2.34), 'bleu', sans='')
b.tache(-.6, .1, .4, 2.477, 'verre', 7, ex=1.6)
# panneau publicitaire à droite, deux faces
b.box((.12, 1.05, 1.95), (1.8, .12, .25), 'gris_nuit', sans='')
for s in (-1, 1):
    with b.at((1.8 + s * .075, .12, 0), 90 * s):
        b.quad(-.44, .4, .44, 2.05, 0, 'fenetre_froide', True)
        b.quad(-.44, .4, .44, .95, -.015, 'neon_rose', True)
        b.tache(0, 1.45, .3, .015, 'orange', 7, sol=False)
        b.quad(-.34, .55, .34, .65, -.03, 'blanc')
b.box((1.9, .38, .07), (-.45, .42, .45), 'bois')
for x in (-1.2, .3):
    b.box((.07, .3, .45), (x, .42, 0), 'metal_fonce', sans='bt')
b.box((.9, .05, .1), (-.4, .05, 2.24), 'fenetre_froide', neon=True, sans='t')
b.box((.4, .04, .6), (-1.2, .65, 1.2), 'jaune', sans='bd')
b.cyl(.16, .55, (1.2, -.45, 0), 'vert_fonce', 7, dessus='noir')
fin(b, 'abribus', neon=(1.8, .12, 1.3))

# --- banc ---
b = debut(3)
for i in range(4):
    b.box((1.8, .1, .05), (0, -.27 + i * .125, .43), 'bois' if i % 2 else 'bois_clair', sans='')
for i in range(3):
    b.box((1.8, .04, .1), (0, .2 + i * .045, .54 + i * .13), 'bois_clair' if i % 2 else 'bois', rx=-16, sans='')
for x in (-.7, .7):
    b.box((.07, .56, .06), (x, -.05, .37), 'metal_fonce', sans='')
    b.box((.07, .07, .37), (x, -.27, 0), 'metal_fonce', sans='bt')
    b.box((.07, .07, .4), (x, .16, 0), 'metal_fonce', sans='bt')
    b.tube((x, .2, .38), (x, .335, .88), .035, 'metal_fonce', 4, bouts=True)
    b.tube((x, -.28, .62), (x, .24, .66), .03, 'metal_fonce', 4, bouts=True)
    b.tube((x, -.28, .4), (x, -.28, .62), .03, 'metal_fonce', 4)
    b.box((.16, .68, .04), (x, -.005, 0), 'beton')
b.plat(-.35, -.3, .1, .05, .5, 'gris_clair')  # journal
fin(b, 'banc')

# --- arbre : tronc nu jusqu'à 2 m, masses de feuillage facettées ---
b = debut(4)
b.box((.9, .9, .06), (0, 0, 0), 'metal_fonce', haut='bois_fonce')
b.cyl(.19, 1.1, (0, 0, .05), 'bois_fonce', 7, r2=.13, bouts='')
b.tube((0, 0, 1.1), (.06, .03, 2.7), .125, 'bois_fonce', 6)
b.tube((.03, .02, 1.9), (.6, .2, 2.8), .06, 'bois_fonce', 5)
b.tube((.03, .02, 1.75), (-.55, -.25, 2.7), .06, 'bois_fonce', 5)


def masse(b, c, r, h, col):
    """Boule facettée : icosaèdre déformé."""
    g = (1 + 5 ** .5) / 2
    v = [(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    n = math.hypot(1, g)
    a = b.r.uniform(0, 6)
    pts = []
    for x, y, z in v:
        k = b.r.uniform(.85, 1.05) / n
        pts.append((c[0] + r * k * (x * math.cos(a) - y * math.sin(a)), c[1] + r * k * (x * math.sin(a) + y * math.cos(a)), c[2] + h * k * z))
    for t in f:
        zm = sum(pts[i][2] for i in t) / 3 - c[2]
        b.face([pts[i] for i in t], col[0] if zm > h * .25 else col[1])


V = ('vert', 'feuillage')
F = ('feuillage', 'vert_fonce')
masse(b, (0, 0, 3.4), .98, .95, F)
masse(b, (.52, .3, 3.15), .72, .62, V)
masse(b, (-.5, -.52, 3.05), .78, .62, F)
masse(b, (-.42, .62, 3.5), .72, .6, V)
masse(b, (.42, -.6, 3.55), .74, .62, F)
masse(b, (.05, .05, 4.3), .75, .7, V)
masse(b, (-.75, .05, 3.85), .46, .42, V)
for x, y in ((.33, .1), (-.3, -.3), (.1, -.36)):
    b.plat(x - .06, y - .05, x + .06, y + .05, .08, 'orange')
fin(b, 'arbre')

# --- clôture : piquets usés, une planche cassée ---
b = debut(5)
for x in (-.95, 0, .95):
    b.box((.1, .1, 1.04), (x, .02, 0), 'bois_fonce')
    b.box((.1, .2, .06), (x, 0, 0), 'beton')
    b.box((.13, .13, .05), (x, .02, 1.04), 'metal_fonce')
for z in (.28, .78):
    b.box((2.0, .04, .09), (0, .0, z), 'bois_fonce', sans='')
for i in range(12):
    x = -.915 + i * .1664
    h = .98 + b.r.uniform(-.05, .05) if i != 7 else .55
    w, y0, y1 = .055, -.06, -.025
    c = ['bois', 'bois_clair', 'bois', 'crepi'][b.r.randrange(4)]
    t = b.r.uniform(-.012, .012)
    p = [(x - w, .06), (x + w, .06), (x + w + t, h - .07), (x + t, h), (x - w + t, h - .07)]
    b.face([(a, y0, z) for a, z in p], c)
    b.face([(a, y1, z) for a, z in reversed(p)], c)
    for k in range(1, 5):
        q, s = p[k], p[(k + 1) % 5]
        b.face([(q[0], y0, q[1]), (q[0], y1, q[1]), (s[0], y1, s[1]), (s[0], y0, s[1])], c)
fin(b, 'cloture')

# --- distributeur de boissons ---
b = debut(16)
b.box((.84, .64, .08), (0, .04, 0), 'noir')
b.box((.84, .72, 1.78), (0, .04, .08), 'rouge_fonce', haut='gris_fonce')
b.box((.84, .06, .2), (0, -.345, 1.64), 'neon_cyan', neon=True, sans='d')
b.texte('FRIZ', .12, (0, -.375, 1.68), 'blanc', e=.025, saillie=.012)
b.quad(-.38, .62, .2, 1.58, -.345, 'fenetre_froide', True)
for j in range(4):
    z = .68 + j * .225
    b.box((.58, .05, .025), (-.09, -.345, z - .03), 'metal_fonce', sans='bd')
    for i in range(6):
        c = ['rouge', 'vert', 'jaune', 'bleu', 'orange', 'violet'][(i // 2 + j * 2) % 6]
        b.box((.065, .03, .14), (-.335 + i * .097, -.35, z), c, sans='bd')
b.quad(.25, .62, .4, 1.58, -.335, 'gris_nuit')
b.quad(.28, 1.32, .37, 1.42, -.35, 'neon_vert', True)
for j in range(3):
    b.box((.09, .02, .05), (.325, -.345, 1.0 + j * .09), 'acier', sans='bd')
b.box((.05, .03, .1), (.325, -.345, .8), 'laiton', sans='bd')
b.box((.62, .05, .24), (-.05, -.335, .24), 'noir', sans='bd')
b.box((.66, .04, .04), (-.05, -.34, .48), 'acier', sans='bd')
b.box((.5, .4, .06), (.05, .1, 1.86 - .02), 'gris', sans='b')
with b.at((.42, .04, 0), 90):
    b.tag(-.3, .3, .6, .7, ['noir', 'jaune', 'blanc_sale'])
for i in range(3):
    with b.at((0, .4, 0), 180):
        b.quad(-.25, .5 + i * .12, .25, .55 + i * .12, -.015, 'noir')
fin(b, 'distributeur', neon=(0, -.45, 1.2))

# --- muret de béton ébréché, tagué des deux côtés ---
b = debut(7)
b.box((2.0, .5, .14), (0, 0, 0), 'gris')
for x0, x1, h in ((-.98, -.33, .86), (-.32, .33, .86), (.34, .98, .86)):
    b.box((x1 - x0, .36, h - .14), ((x0 + x1) / 2, 0, .14), 'beton', sans='bt')
b.box((.04, .3, .7), (-.325, 0, .14), 'gris_fonce', sans='bt')
b.box((.04, .3, .7), (.335, 0, .14), 'gris_fonce', sans='bt')
b.box((1.3, .46, .14), (-.35, 0, .86), 'beton_clair', sans='')
b.box((.64, .46, .14), (.68, 0, .86), 'beton_clair', sans='', rz=1.2)
b.tag(-.85, .2, 1.3, .55, ['noir', 'rose', 'bleu', 'jaune'], y=-.18)
b.tache(.7, .45, .16, .2, 'brique', 7, sol=False)
with b.at((0, .18, 0), 180):
    b.tag(-.5, .2, 1.3, .55, ['noir', 'vert', 'blanc_sale', 'orange'])
    b.tache(-.75, .5, .15, .018, 'gris', 7, sol=False)
b.coulure(.45, .86, .4, 'gris_fonce', y=-.2)
b.tache(-.5, 0, .14, 1.016, 'gris', 6, ex=2)
fin(b, 'muret')

# --- benne à ordures fermée ---
b = debut(8)
for x in (-.75, .75):
    for y in (-.32, .32):
        b.cyl(.075, .06, (x - .03, y, .075), 'noir', 6, 'x', bouts='tb')
P = [(-.36, .16), (.36, .16), (.44, .92), (-.44, .92)]  # profil évasé (y, z)
X = .88
for (y0, z0), (y1, z1) in ((P[0], P[1]), (P[1], P[2]), (P[3], P[0])):
    b.face([(-X, y0, z0), (-X, y1, z1), (X, y1, z1), (X, y0, z0)], 'vert_fonce')
b.face([(X, y, z) for y, z in P], 'vert_fonce')
b.face([(-X, y, z) for y, z in reversed(P)], 'vert_fonce')
for x in (-.6, -.2, .2, .6):  # raidisseurs
    for s in (-1, 1):
        b.face([(x - .04 * -s * -1, s * .39, .2), (x + .04 * -s * -1, s * .39, .2), (x + .04 * -s * -1, s * .465, .9), (x - .04 * -s * -1, s * .465, .9)][::(1 if s < 0 else 1)], 'vert')
b.box((1.84, .98, .06), (0, 0, .92), 'gris_fonce')
for x, a in ((-.46, 3), (.46, 3)):  # deux couvercles bombés
    b.box((.88, .92, .05), (x, .0, 1.02), 'gris_nuit', rx=a, sans='')
    b.box((.7, .06, .03), (x, -.28, 1.055), 'gris', rx=a, sans='b')
    b.box((.7, .06, .03), (x, .1, 1.075), 'gris', rx=a, sans='b')
    b.box((.2, .05, .04), (x, -.46, 1.02), 'metal', sans='')
b.tube((-.9, .45, 1.0), (.9, .45, 1.0), .035, 'metal', 5, bouts=True)
for x in (-.91, .91):
    b.box((.07, .5, .09), (x, 0, .7), 'metal', sans='')
with b.at((0, -.41, 0)):
    b.quad(-.12, .4, .12, .62, -.05, 'blanc_sale')
    b.tag(.22, .3, .55, .42, ['noir', 'orange', 'jaune'], y=-.045)
b.tache(-.45, .45, .13, .47, 'rouille', 7, sol=False)
fin(b, 'benne')
