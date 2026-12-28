"""Le Salon : plateau tournant, panneau de prix, guirlande de fanions. Avant vers -Y."""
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


def vendeur_panneau_prix():
    debut()
    tour([(0, .20), (.03, .20), (.05, .10)], 10, 'acier', axe='z')
    barre((0, .02, .04), (0, .02, .98), .045, .045, 'acier', bouts=False)
    # Ardoise penchée vers l'arrière, cadre doré.
    y = lambda z: -.03 + (z - .80) * .22
    def ardoise(l, z0, z1, ep, color):
        return anneaux([[(-l, y(z) - ep, z), (l, y(z) - ep, z), (l, y(z) + ep, z), (-l, y(z) + ep, z)] for z in (z0, z1)], color)
    ardoise(.35, .80, 1.50, .022, 'laiton')
    e = .029
    q = ((-.31, y(.84) - e, .84), (.31, y(.84) - e, .84), (.31, y(1.46) - e, 1.46), (-.31, y(1.46) - e, 1.46))
    plaque(q, 0, 1, 0, 1, 'noir', 0)
    d = ((.35, y(.80) + e, .80), (-.35, y(.80) + e, .80), (-.35, y(1.50) + e, 1.50), (.35, y(1.50) + e, 1.50))
    plaque(d, .06, .94, .06, .94, 'gris_nuit', 0)
    # Dollar doré, puis le prix en traits : aucun chiffre, il change d'une voiture à l'autre.
    texte(q, 'S', .33, .67, .44, .90, 'neon_or', .006)
    plaque(q, .47, .53, .39, .95, 'neon_or', .009)
    for u0, u1, v in ((.10, .32, .24), (.37, .90, .24), (.22, .78, .11)):
        plaque(q, u0, u1, v, v + .06, 'blanc', .006)
    fusion('panneau')
    exporter('vendeur_panneau_prix')


def vendeur_fanions():
    debut()
    X = 3.93
    for x in (-X, X):
        tour([(0, .07), (.18, .07), (.22, .04)], 6, 'gris_fonce', x=x, axe='z')
        tour([(.20, .035), (3.30, .028)], 6, 'blanc', x=x, axe='z', bouts=False)
        tour([(3.28, .05), (3.35, .06), (3.40, .02)], 6, 'laiton', x=x, axe='z')
    # Deux cordes qui se croisent, en chaînette, chargées de fanions vus des deux côtés.
    couleurs = ('rouge', 'blanc', 'laiton', 'bleu')
    for rang, (za, zb, fleche) in enumerate(((3.24, 3.24, .55), (2.70, 2.70, .38))):
        Z = lambda x: za + (zb - za) * (x + X) / (2 * X) - fleche * (1 - (x / X) ** 2)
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
    exporter('vendeur_fanions')


for f in (vendeur_plateau, vendeur_panneau_prix, vendeur_fanions):
    f()
