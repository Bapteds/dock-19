"""Petits modèles de la V2 : feu, projecteur, borne, bitte, palettes, barils, étal, terrasse, kiosque, fontaine."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

# --- feu_tricolore : bras vers -Y, lampes vers -X, éteintes ---
b = debut(1)
b.cyl(.17, .14, (0, 0, 0), 'metal_fonce', 6)
b.cyl(.1, .9, (0, 0, .14), 'noir', 6, r2=.075)
b.cyl(.065, 3.3, (0, 0, 1.04), 'noir', 6, bouts='t')
b.cyl(.085, .1, (0, 0, 1.04), 'jaune', 6, bouts='')
b.tube((0, .02, 4.2), (0, -1.1, 4.32), .045, 'noir', 5)
b.tube((0, 0, 3.5), (0, -.7, 4.26), .03, 'noir', 4)
b.box((.22, .56, 1.42), (.06, -1.14, 3.14), 'noir')
b.box((.05, .66, 1.52), (.17, -1.14, 3.09), 'jaune', sans='')
b.box((.06, .56, 1.42), (.2, -1.14, 3.14), 'noir', sans='g')
lampes = {}
for nom, z, c in (('rouge', 4.31, 'rouge_fonce'), ('orange', 3.85, 'rouille'), ('vert', 3.39, 'vert_fonce')):
    with b.at((-.05, -1.14, 0), 270):
        b.disque(0, z, .17, -.015, c, n=8)
        for a, d in ((20, 70), (70, 110), (110, 160)):  # visière
            p, q = [(.2 * math.cos(math.radians(k)), z + .2 * math.sin(math.radians(k))) for k in (a, d)]
            b.face([(q[0], 0, q[1]), (p[0], 0, p[1]), (p[0], -.15, p[1] - .02), (q[0], -.15, q[1] - .02)], 'metal_fonce')
            b.face([(p[0], 0, p[1] - .02), (q[0], 0, q[1] - .02), (q[0], -.15, q[1] - .04), (p[0], -.15, p[1] - .04)], 'noir')
    lampes[nom] = (-.09, -1.14, z)
fin(b, 'feu_tricolore', **lampes)

# --- projecteur : mât en treillis, 4 lampes carrées ---
b = debut(2)
b.box((.8, .76, .8), (0, 0, 0), 'beton', haut='beton_clair')
for _, L, rep in b.mur4(-.4, -.38, .4, .38):
    with rep:
        for i in range(3):
            x = .06 + i * .26
            b.face([(x, -.012, .12), (x + .13, -.012, .12), (x + .13 + .08, -.012, .56), (x + .08, -.012, .56)][:4], 'jaune' if i % 2 == 0 else 'noir')
P = lambda i, z: ((.2 - .008 * z) * (1, 1, -1, -1)[i % 4], (.2 - .008 * z) * (-1, 1, 1, -1)[i % 4], z)
niv = [.8 + 6.2 * i / 6 for i in range(7)]
for i in range(4):
    b.tube(P(i, .8), P(i, 7.05), .035, 'metal', 3)
for k, (a, c) in enumerate(zip(niv, niv[1:])):
    for i in range(4):
        b.tube(P(i + k % 2, a), P(i + 1 - k % 2, c), .022, 'metal_fonce', 3)
b.box((.5, .4, .1), (0, 0, 7.0), 'metal_fonce', sans='')
b.box((1.5, .1, .1), (0, -.05, 7.1), 'metal_fonce')
b.box((1.5, .1, .1), (0, -.05, 7.62), 'metal_fonce')
b.box((.1, .1, .75), (0, -.02, 7.1), 'metal_fonce', sans='b')
for x in (-.41, .41):
    for z in (7.04, 7.56):
        with b.at((x, -.1, z), rx=16):
            b.box((.74, .2, .42), (0, 0, 0), 'metal_fonce', sans='')
            b.quad(-.32, .05, .32, .37, -.115, 'neon_menthe', True)
fin(b, 'projecteur', lumiere=(0, -.3, 7.5))

# --- borne ---
b = debut(3)
b.cyl(.15, .1, (0, 0, 0), 'metal_fonce', 6)
b.cyl(.105, .62, (0, 0, .1), 'noir', 6, r2=.09, bouts='')
b.cyl(.115, .08, (0, 0, .62), 'laiton', 6, bouts='tb')
b.cyl(.09, .08, (0, 0, .72), 'noir', 6, r2=.12, bouts='')
b.cyl(.12, .1, (0, 0, .8), 'noir', 6, r2=.05, dessus='metal_fonce')
fin(b, 'borne')

# --- bitte : champignon, corde en deux anneaux, bout tranché ---
b = debut(4)
b.box((.58, .58, .07), (0, 0, 0), 'gris_nuit', haut='metal_fonce')
for x in (-.22, .22):
    for y in (-.22, .22):
        b.box((.07, .07, .03), (x, y, .07), 'metal')
b.cyl(.2, .44, (0, 0, .07), 'noir', 8, r2=.155, bouts='')
b.cyl(.2, .06, (0, 0, .5), 'noir', 8, r2=.27, bouts='')
b.cyl(.27, .08, (0, 0, .56), 'noir', 8, r2=.24, bouts='')
b.cyl(.24, .05, (0, 0, .64), 'metal_fonce', 8, r2=.13, dessus='metal')
for z in (.12, .21):
    b.anneau(.235, z - .035, .235, z + .02, 'tissu_beige', 8)
    b.anneau(.235, z + .02, .16, z + .05, 'tissu_beige', 8)
b.tube((.08, -.2, .13), (.03, -.29, .06), .03, 'tissu_beige', 4)
fin(b, 'bitte')

# --- palettes : pile de 3, caisse, bâche relevée d'un coin ---
b = debut(5)


def palette(z, dernier):
    for y in (-.5, 0, .5):
        b.box((1.24, .12, .13), (0, y, z), 'bois', sans='bt' if y else 'btfd')
    if dernier:
        for i in range(5):
            b.box((.19, 1.16, .04), (-.52 + i * .26, 0, z + .13), 'bois_clair', sans='b')
    else:
        b.box((1.26, 1.16, .04), (0, 0, z + .13), 'bois_clair', sans='bt')


with b.at((-.24, .26, 0), 3):
    palette(0, False)
    palette(.19, False)
    palette(.38, True)
    b.box((.62, .9, .42), (.2, .04, .55), 'bois_clair')
    # bâche : 6 facettes, coin avant gauche relevé
    s = [(-.2, -.5, 1.0), (.6, -.52, 1.0), (.6, .52, 1.02), (-.18, .5, 1.02)]
    p = [(-.62, -.66, .72), (.72, -.68, .34), (.74, .62, .3), (-.5, .64, .4)]
    b.face(s, 'petrole')
    b.face([(.15, -.1, 1.07), s[0], s[1]], 'petrole')
    for i in range(4):
        b.face([p[i], p[(i + 1) % 4], s[(i + 1) % 4], s[i]], 'petrole' if i % 2 else 'crepi_bleu')
    b.box((.05, 1.2, .02), (.2, 0, 1.035), 'gris_nuit', sans='b')
with b.at((.5, -.56, 0), -8):
    b.box((.66, .56, .5), (0, 0, 0), 'bois', haut='bois_clair')
    for z in (.05, .38):
        b.box((.7, .6, .08), (0, 0, z), 'bois_clair', sans='bt')
with b.at((-.52, -.68, 0), 12):
    b.box((.44, .3, .3), (0, 0, 0), 'metal_fonce', haut='metal')
    b.box((.12, .32, .32), (0, 0, 0), 'jaune')
fin(b, 'palettes')

# --- barils : deux debout, un couché sur sa flaque ---
b = debut(6)


def baril(c, bande, h=.95):
    b.cyl(.29, h, (0, 0, 0), c, 8, dessus='gris_nuit', bouts='tb')
    for z in (.02, h * .34, h * .65, h - .06):
        b.cyl(.305, .05, (0, 0, z), bande, 8, bouts='')
    b.cyl(.06, .03, (.12, .1, h), 'acier', 5)


with b.at((-.59, .1, 0), 10):
    baril('bleu_fonce', 'crepi_bleu')
with b.at((.03, .12, 0), 40):
    baril('rouille', 'rouge_fonce')
with b.at((.57, .42, .3), rx=90):
    baril('bleu_fonce', 'rouille', .82)
b.tache(.5, -.12, .3, .015, 'noir', 8, ex=1.1)
b.box((.3, .3, .08), (-.32, -.29, 0), 'bois_fonce', rz=20)
fin(b, 'barils')

# --- etal_marche : client côté -Y ---
b = debut(7)
for x in (-1.32, 1.32):
    b.box((.09, .09, 2.02), (x, -.8, 0), 'bois_fonce', sans='bt')
    b.box((.09, .09, 2.5), (x, .8, 0), 'bois_fonce', sans='bt')
for i in range(6):
    a, c, k = -1.4 + i * 2.8 / 6, -1.4 + (i + 1) * 2.8 / 6, 'rouge_fonce' if i % 2 == 0 else 'blanc_sale'
    b.face([(a, -.88, 2.0), (c, -.88, 2.0), (c, .88, 2.58), (a, .88, 2.58)], k)
    b.face([(c, -.88, 1.97), (a, -.88, 1.97), (a, .88, 2.55), (c, .88, 2.55)], 'gris_nuit')
    b.forme([(a, 2.0), (a + .06, 1.8), (c - .06, 1.8), (c, 2.0)], -.885, k)
    b.face([(c, .885, 2.4), (a, .885, 2.4), (a, .885, 2.58), (c, .885, 2.58)], k)
b.box((2.56, 1.0, .62), (0, -.16, 0), 'bois', haut='bois_fonce')
for i in range(4):
    b.quad(-1.2 + i * .62, .06, -.66 + i * .62, .54, -.675, 'bois_fonce' if i % 2 else 'bois_clair')
for i, (c, d) in enumerate((('rouge', 'rouge_fonce'), ('vert', 'vert_fonce'), ('jaune', 'laiton'))):
    with b.at((-.84 + i * .84, -.62, .64), rx=20):
        b.box((.78, .92, .1), (0, .46, 0), 'bois_clair', haut=d)
        for k in range(6):
            b.cyl(.13, .13, (-.24 + (k % 3) * .24, .25 + (k // 3) * .36, .1), c, 5, r2=.05)
b.tube((0, 0, 2.27), (0, 0, 2.0), .012, 'noir', 3)
b.box((.16, .16, .2), (0, 0, 1.82), 'neon_or', True, sans='')
b.box((.4, .03, .26), (.84, -.7, .3), 'noir', sans='b')
fin(b, 'etal_marche')

# --- terrasse : table, 3 chaises, parasol fermé ---
b = debut(8)
b.cyl(.3, .06, (0, 0, 0), 'metal_fonce', 8)
b.cyl(.05, .72, (0, 0, .06), 'noir', 6, bouts='')
b.cyl(.56, .05, (0, 0, .74), 'blanc_sale', 8, dessus='blanc_sale', bouts='tb')
b.cyl(.035, .6, (0, 0, .79), 'bois', 5, bouts='')
b.cyl(.27, .85, (0, 0, 1.3), 'blanc_sale', 8, r2=.1, bouts='b')
b.cyl(.205, .09, (0, 0, 1.62), 'rouge_fonce', 8, r2=.185, bouts='')
b.cyl(.1, .27, (0, 0, 2.15), 'blanc_sale', 8, r2=.02, bouts='')
b.tube((0, 0, 2.38), (0, 0, 2.5), .02, 'laiton', 4, bouts=True)
for a in (20, 145, 262):
    with b.at((0, 0, 0), a):
        with b.at((0, -1.02, 0), 6):
            b.box((.44, .44, .05), (0, 0, .44), 'bois', sans='')
            b.box((.44, .05, .3), (0, -.23, .66), 'bois', sans='', rx=8)
            for x in (-.19, .19):
                b.box((.045, .045, .44), (x, .18, 0), 'noir', sans='bt')
                b.box((.045, .045, .92), (x, -.2, 0), 'noir', sans='b')
for x, y in ((.28, -.2), (-.25, .22)):
    b.cyl(.05, .09, (x, y, .79), 'blanc', 5, dessus='bois_fonce')
b.plat(-.3, -.32, -.08, -.14, .805, 'rouge_fonce')
fin(b, 'terrasse')

# --- kiosque : 8 pans, dôme bas, la même une partout ---
b = debut(9)
C = math.cos(math.pi / 8)
R = 1.3 / C
b.cyl(1.38 / C, .16, (0, 0, 0), 'metal_fonce', 8)
b.cyl(R, .76, (0, 0, .16), 'vert_fonce', 8, bouts='')
b.cyl(R, .4, (0, 0, 2.05), 'vert_fonce', 8, bouts='')
b.cyl(1.18 / C, 1.2, (0, 0, .9), 'laiton', 8, bouts='')
b.anneau(R, .92, 1.18 / C, .92, 'laiton', 8)
b.cyl(1.5 / C, .14, (0, 0, 2.4), 'laiton', 8, bouts='tb')
b.cyl(1.42 / C, .3, (0, 0, 2.54), 'vert_fonce', 8, r2=.98, bouts='')
b.cyl(.98, .22, (0, 0, 2.84), 'vert_fonce', 8, r2=.3, bouts='')
b.cyl(.14, .24, (0, 0, 3.05), 'laiton', 6, r2=0)
for i in range(8):
    with b.at((0, 0, 0), i * 45):
        b.box((.12, .14, 1.16), (R * math.sin(math.pi / 8) * .97, -1.25, .92), 'vert_fonce', sans='btd')
        if i == 0:  # comptoir
            b.quad(-.44, .98, .44, 2.05, -1.2, 'fenetre_chaude', True)
            b.box((1.06, .34, .07), (0, -1.33, .9), 'laiton', sans='')
            for k, c in enumerate(('rouge_fonce', 'blanc_sale', 'crepi_bleu')):
                b.box((.26, .2, .06 + .03 * k), (-.32 + k * .32, -1.36, .97), c)
            continue
        b.quad(-.46, .96, .46, 2.05, -1.2, 'fenetre_chaude', True)
        for x in (-.23, .23):
            b.quad(x - .19, 1.12, x + .19, 1.9, -1.22, 'blanc')
            b.quad(x - .16, 1.76, x + .16, 1.86, -1.24, 'noir')
            b.forme([(x - .14, 1.18), (x + .14, 1.18), (x + .06, 1.44), (x + .05, 1.62), (x - .05, 1.62), (x - .06, 1.44)], -1.24, 'noir')
fin(b, 'kiosque', neon=(0, -1.5, 1.6))

# --- fontaine : bassin de 12 côtés, eau pâle éclairée ---
b = debut(10)
b.anneau(3.8, 0, 3.72, .62, 'pierre')
b.anneau(3.84, .62, 3.84, .8, 'beton_clair')
b.anneau(3.84, .8, 3.3, .8, 'beton_clair')
b.anneau(3.3, .8, 3.3, .5, 'pierre')
b.anneau(3.3, .56, 2.5, .56, 'petrole')
b.anneau(2.5, .56, 2.2, .56, 'ecran', neon=True)
b.anneau(2.2, .56, 1.0, .56, 'petrole')
b.anneau(1.0, .56, .5, .57, 'ecran', neon=True)
b.cyl(.62, .3, (0, 0, .5), 'pierre', 6)
b.cyl(.36, 1.3, (0, 0, .8), 'pierre', 6, r2=.28, bouts='')
b.cyl(.35, .3, (0, 0, 2.0), 'beton_clair', 12, r2=1.15, bouts='')
b.anneau(1.15, 2.3, 1.15, 2.45, 'beton_clair')
b.anneau(1.15, 2.45, .95, 2.45, 'pierre')
b.cyl(.95, .02, (0, 0, 2.38), 'ecran', 12, neon=True)
b.cyl(.16, .55, (0, 0, 2.4), 'pierre', 6, r2=.1, bouts='')
b.cyl(.1, .22, (0, 0, 2.95), 'laiton', 6, r2=0)
for i in range(6):
    a = math.pi * (i + .5) / 3
    p = [(k * math.cos(a), k * math.sin(a), z) for k, z in ((1.14, 2.42), (1.6, .57))]
    b.tube(p[0], p[1], .035, 'fenetre_froide', 3, True)
fin(b, 'fontaine', neon=(0, 0, .8))
