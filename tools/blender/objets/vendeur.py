"""Le Salon et les parkings : plateau tournant, panneau de prix, fanions, barrière levante. Avant vers -Y."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *


def vendeur_plateau():
    debut()
    N, H = 32, .12
    rond = lambda r, z: [(r * math.cos(2 * math.pi * i / N), r * math.sin(2 * math.pi * i / N), z) for i in range(N)]

    def cerne(r0, z0, r1, z1, color, neon=False):
        a, b = rond(r0, z0), rond(r1, z1)
        return garde(clan.mesh('cerne', a + b, [(i, (i + 1) % N, N + (i + 1) % N, N + i) for i in range(N)], color, neon=neon))

    # Couronne fixe : pente douce, liseré éclairé, jonc doré. Aucun fond : jamais vu.
    cerne(3.0, 0, 2.90, .075, 'gris_fonce')
    cerne(2.90, .075, 2.85, .085, 'fenetre_chaude', True)
    cerne(2.85, .085, 2.78, .105, 'laiton')
    fusion('socle')
    # Le disque qui tourne, à deux tons, avec huit repères : on voit qu'il bouge.
    cerne(2.78, .105, 2.74, H, 'metal_fonce')
    cerne(2.74, H, 2.35, H, 'gris_clair')
    garde(clan.mesh('disque', rond(2.35, H), [tuple(range(N))], 'gris_fonce'))
    for i in range(8):
        t = 2 * math.pi * i / 8
        c, s = math.cos(t), math.sin(t)
        P = lambda a, l: (a * c - l * s, a * s + l * c, H + .004)
        garde(clan.mesh('repere', [P(2.40, -.05), P(2.69, -.05), P(2.69, .05), P(2.40, .05)], [(0, 1, 2, 3)], 'laiton'))
        garde(clan.mesh('rayon', [P(.95, -.012), P(2.35, -.03), P(2.35, .03), P(.95, .012)], [(0, 1, 2, 3)], 'metal_fonce'))
    fusion('plateau', (0, 0, H))
    exporter('vendeur_plateau')


def panneau_prix_auto():
    debut()
    bloc(-.24, .24, -.13, .15, 0, .05, 'acier', 'd', serre=.02)
    barre((0, .06, .04), (0, .06, .78), .05, .05, 'acier', bouts=False)
    # Ardoise penchée vers l'arrière, cadre doré.
    y = lambda z: -.06 + (z - .70) * .22
    anneaux([[(-.48, y(z) - .022, z), (.48, y(z) - .022, z), (.48, y(z) + .022, z), (-.48, y(z) + .022, z)] for z in (.70, 1.40)], 'laiton')
    e = .029
    plan = lambda l, z0, z1, d: ((-l, y(z0) + d, z0), (l, y(z0) + d, z0), (l, y(z1) + d, z1), (-l, y(z1) + d, z1))
    q = plan(.43, .75, 1.35, -e)
    plaque(q, 0, 1, 0, 1, 'noir', 0)
    b = plan(.43, .75, 1.35, e)
    plaque((b[1], b[0], b[3], b[2]), 0, 1, 0, 1, 'gris_nuit', 0)
    # Dollar doré, puis le prix en traits : aucun chiffre, il change d'une voiture à l'autre.
    texte(q, 'S', .07, .37, .16, .84, 'neon_or', .006)
    plaque(q, .20, .24, .08, .92, 'neon_or', .009)
    for u0, u1, v0, v1 in ((.47, .66, .52, .76), (.70, .93, .52, .76), (.47, .93, .32, .39), (.47, .80, .17, .24)):
        plaque(q, u0, u1, v0, v1, 'blanc', .006)
    fusion('panneau')
    exporter('panneau_prix_auto')


def fanions():
    debut()
    X = 3.93
    for x in (-X, X):
        tour([(0, .065), (.18, .065), (.22, .04)], 6, 'gris_fonce', x=x, axe='z')
        tour([(.20, .035), (3.90, .028)], 6, 'blanc', x=x, axe='z', bouts=False)
        tour([(3.88, .05), (3.95, .06), (4.0, .02)], 6, 'laiton', x=x, axe='z')
    # Deux cordes qui se croisent, en chaînette, chargées de fanions vus des deux côtés.
    couleurs = ('rouge', 'blanc', 'laiton', 'bleu')
    for rang, (za, fleche) in enumerate(((3.84, .55), (3.28, .38))):
        Z = lambda x: za - fleche * (1 - (x / X) ** 2)
        n = 8
        pts = [-X + 2 * X * i / n for i in range(n + 1)]
        for a, b in zip(pts, pts[1:]):
            barre((a, 0, Z(a)), (b, 0, Z(b)), .02, .02, 'gris_clair', bouts=False)
        m = 15
        for i in range(m):
            c = -X + 2 * X * (i + .5) / m
            a, b = c - .17, c + .17
            y = .03 * (1 if i % 2 else -1)
            # Deux toiles à 3 cm : le jeu dessine les deux côtés des faces, confondues elles se mélangeraient.
            v = [(px, py + e, pz) for e in (-.015, .015) for px, py, pz in ((a, 0, Z(a)), (b, 0, Z(b)), (c + .03, y, Z(c) - .42))]
            f = garde(clan.mesh('fanion', v, [(2, 1, 0), (3, 4, 5)], couleurs[(i + rang * 2) % 4]))
            # Normales vers le haut : une toile laisse passer le jour, aucune face ne doit virer au noir.
            f.data.normals_split_custom_set_from_vertices([Vector((0, s, 1.6)).normalized() for s in (-1, -1, -1, 1, 1, 1)])
    fusion('guirlande')
    exporter('fanions')


def barriere_levante():
    debut()
    # Borne vers -X, fourche de repos vers +X.
    X, Z = -2.25, .86
    bloc(-2.49, -2.01, -.20, .20, 0, .06, 'beton', 'd')
    bloc(-2.45, -2.05, -.10, .19, .06, 1.02, 'orange', 'd')
    bloc(-2.48, -2.02, -.12, .20, 1.02, 1.08, 'gris_fonce', serre=.02)
    f = face(-2.45, -2.05, -.10, .19, .06, 1.02, 'f')
    plaque(f, .14, .86, .10, .52, 'gris_nuit', .005)
    texte(f, 'P', .34, .66, .16, .46, 'blanc', .010)
    plaque(face(-2.45, -2.05, -.10, .19, .06, 1.02, 'b'), .14, .86, .12, .80, 'gris_nuit', .005)
    bloc(2.28, 2.40, -.17, -.05, 0, .74, 'gris_fonce', 'd')
    for y in (-.185, -.055):
        bloc(2.26, 2.42, y, y + .02, .70, .86, 'metal')
    fusion('borne')
    # Bras rayé, contrepoids, feu rouge au bout.
    n, x0, x1 = 9, -2.12, 2.46
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        bloc(a, b, -.155, -.075, Z - .06, Z + .06, 'blanc' if i % 2 else 'rouge', ('' if i == 0 else 'l') + ('' if i == n - 1 else 'r'))
    bloc(-2.42, -2.12, -.17, -.105, Z - .10, Z + .10, 'gris_clair')
    tour([(.10, .06), (.19, .05)], 8, 'metal_fonce', x=X, z=Z)
    for x in (.0, 1.5, 2.36):
        for c in 'fb':
            plaque(face(x - .05, x + .05, -.155, -.075, Z - .035, Z + .035, c), 0, 1, 0, 1, 'neon_rouge', .006, True)
    fusion('bras', (X, -.115, Z))
    exporter('barriere_levante')


for f in (vendeur_plateau, panneau_prix_auto, fanions, barriere_levante):
    f()
