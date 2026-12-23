"""Lot 3 : plante, lampadaire, tapis, statue, tableau, boîtier d'alarme, radio."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _meubles import *


def plante():
    debut()
    bandes([ovale(0, 0, .15, .15, 0), ovale(0, 0, .21, .21, .30), ovale(0, 0, .225, .225, .30), ovale(0, 0, .225, .225, .36), ovale(0, 0, .19, .19, .36), ovale(0, 0, .185, .185, .32)], 'rouille', 'bois_fonce')
    barre((0, 0, .32), (.03, .02, .80), .05, .05, 'bois', bouts=False)
    # Feuilles larges, pliées, vues des deux côtés ; trois étages décalés.
    rnd = random.Random(4)
    etages = [(5, .58, .22, .02, .365), (5, .80, .30, .17, .34), (4, 1.00, .30, .42, .24)]
    for e, (n, z, monte, bout, l) in enumerate(etages):
        for i in range(n):
            a = 2 * math.pi * (i + e * .5) / n + rnd.uniform(-.2, .2)
            d, s = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)) * .095
            p0, p1 = d * .03 + Vector((0, 0, z)), d * l * .58 + Vector((0, 0, z + monte * .72))
            p2 = d * l + Vector((0, 0, z + bout))
            creux = Vector((0, 0, -.045))
            v = [tuple(q) for q in (p0, p1 + s, p1 + creux, p1 - s, p2)]
            f = [(0, 2, 1), (0, 3, 2), (1, 2, 4), (2, 3, 4)]
            c = ('vert_fonce', 'vert', 'vert')[(i + e) % 3]
            garde(clan.mesh('feuille', v, f, c))
            garde(clan.mesh('revers', v, [tuple(reversed(t)) for t in f], 'feuillage'))
    # Pousse centrale.
    for a in (0.4, 2.5, 4.6):
        d = Vector((math.cos(a), math.sin(a), 0))
        s = Vector((-d.y, d.x, 0)) * .05
        v = [(.02, .02, .80), tuple(d * .08 + s + Vector((0, 0, 1.18))), tuple(d * .08 - s + Vector((0, 0, 1.18))), tuple(d * .10 + Vector((0, 0, 1.49)))]
        garde(clan.mesh('pousse', v, [(0, 1, 2), (1, 3, 2), (0, 2, 1), (1, 2, 3)], 'vert'))
    x = max(abs(c) for o in bpy.data.objects for v in o.data.vertices for c in v.co[:2])
    print('[clan] plante, demi-largeur', round(x, 3))
    livrer('plante')


def lampadaire_salon():
    debut()
    tour([(0, .16), (.03, .14)], 8, 'laiton', axe='z')
    barre((0, 0, .03), (0, 0, 1.36), .03, .03, 'laiton', bouts=False)
    tour([(.70, .028), (.73, .028)], 6, 'bois_fonce', axe='z')
    # Abat-jour émissif, galons sombres, dedans plus clair.
    r = lambda k, z: ovale(0, 0, k, k, z)
    k = .2165
    bandes([r(k, 1.34), r(k * .98, 1.37)], 'rouille')
    bandes([r(k * .98, 1.37), r(.135, 1.67)], 'neon_orange', neon=True)
    bandes([r(.135, 1.67), r(.130, 1.70), r(.105, 1.70)], 'rouille')
    garde(clan.mesh('dedans', r(.105, 1.69), [tuple(range(8))], 'fenetre_chaude', neon=True))
    garde(clan.mesh('dessous', r(k, 1.34), [tuple(reversed(range(8)))], 'fenetre_chaude', neon=True))
    # Tirette.
    barre((.07, -.10, 1.34), (.07, -.10, 1.18), .012, .012, 'laiton')
    livrer('lampadaire_salon', [('lumiere', (0, 0, 1.45))])


def tapis():
    debut()
    # Vingt triangles, sans faces superposées sauf le médaillon : pas de scintillement au sol.
    c = lambda d, z: [(-.95 + d, -.95 + d, z), (.95 - d, -.95 + d, z), (.95 - d, .95 - d, z), (-.95 + d, .95 - d, z)]
    bandes([c(0, 0), c(.17, .014)], 'rouge_fonce')
    bandes([c(.17, .014), c(.27, .014)], 'laiton', 'rouge_fonce')
    garde(clan.mesh('medaillon', [(-.34, -.34, .02), (.34, -.34, .02), (.34, .34, .02), (-.34, .34, .02)], [(0, 1, 2, 3)], 'bleu_fonce'))
    livrer('tapis')


def statue():
    debut()
    # Socle de marbre sombre, filet doré.
    bloc(-.35, .35, -.35, .35, 0, .12, 'gris', 'd', serre=.02)
    bloc(-.27, .27, -.27, .27, .12, 1.0, 'gris_fonce', 'ud')
    for s in 'fblr':
        plaque(face(-.27, .27, -.27, .27, .12, 1.0, s), .14, .86, .08, .92, 'gris', .006)
    plaque(face(-.27, .27, -.27, .27, .12, 1.0, 'f'), .28, .72, .62, .74, 'laiton', .012)
    bloc(-.31, .31, -.31, .31, 1.0, 1.04, 'laiton', '')
    bloc(-.34, .34, -.34, .34, 1.04, 1.12, 'gris', '', serre=.02)
    # Buste : piédouche, épaules drapées, cou, tête.
    tour([(1.12, .13), (1.15, .13), (1.20, .07)], 8, 'blanc', axe='z')
    e = lambda rx, ry, z, y=0.0: ovale(0, y, rx, ry, z, 8)
    anneaux([e(.10, .08, 1.18), e(.27, .15, 1.34, .01), e(.32, .16, 1.44, .02), e(.22, .13, 1.52, .02), e(.085, .085, 1.56, .0), e(.075, .08, 1.61, -.01)], 'blanc')
    anneaux([e(.075, .085, 1.58, -.03), e(.105, .125, 1.66, -.03), e(.115, .135, 1.76, -.015), e(.105, .125, 1.84, 0), e(.05, .06, 1.90, .01)], 'blanc')
    # Nez, sourcils, barbe, chevelure, drapé.
    garde(clan.mesh('nez', [(-.022, -.138, 1.70), (.022, -.138, 1.70), (0, -.185, 1.705), (0, -.138, 1.785)], [(0, 1, 2), (0, 2, 3), (1, 3, 2)], 'blanc'))
    bloc(-.075, .075, -.158, -.10, 1.765, 1.785, 'blanc_sale', 'b')
    anneaux([[(-.07, -.15, 1.66), (.07, -.15, 1.66), (.08, -.06, 1.66), (-.08, -.06, 1.66)], [(-.03, -.155, 1.565), (.03, -.155, 1.565), (.03, -.08, 1.57), (-.03, -.08, 1.57)]], 'blanc_sale')
    anneaux([e(.128, .115, 1.70, .045), e(.135, .135, 1.80, .025), e(.11, .125, 1.875, .015), e(.05, .06, 1.90, .01)], 'blanc_sale')
    garde(clan.mesh('drape', [(-.33, -.02, 1.45), (-.16, -.135, 1.50), (.14, -.165, 1.30), (.05, -.150, 1.24), (-.27, -.15, 1.36)], [(0, 4, 1), (4, 3, 1), (3, 2, 1)], 'blanc_sale'))
    livrer('statue')


def tableau_mural():
    debut()
    # Cadre mouluré : pente extérieure, pente intérieure, toile en retrait. Origine au bas du cadre.
    def r(d, y):
        return [(-.60 + d, y, d), (.60 - d, y, d), (.60 - d, y, .90 - d), (-.60 + d, y, .90 - d)]
    v = r(0, .03) + r(.03, -.03) + r(.10, .0)
    garde(clan.mesh('cadre', v, [(k + i, k + (i + 1) % 4, k + 4 + (i + 1) % 4, k + 4 + i) for k in (0, 4) for i in range(4)], 'laiton'))
    q = face(-.50, .50, .0, 0, .10, .80, 'f')
    # Paysage du soir : ciel, soleil, collines, eau, barque.
    plaque(q, 0, 1, .42, 1, 'orange', 0)
    plaque(q, 0, 1, 0, .42, 'petrole', 0)
    plaque(q, 0, 1, .74, 1, 'violet', .002)
    decal(q, [(.60, .42), (.80, .42), (.80, .56), (.74, .64), (.66, .64), (.60, .56)], 'neon_or', .003)
    decal(q, [(0, .42), (.62, .42), (.44, .58), (.26, .74), (.12, .62), (0, .68)], 'bleu_fonce', .004)
    plaque(q, .62, .78, .26, .29, 'neon_or', .003)
    plaque(q, .66, .74, .16, .19, 'neon_or', .003)
    decal(q, [(.24, .20), (.42, .20), (.47, .27), (.19, .27)], 'noir', .005)
    decal(q, [(.32, .27), (.45, .29), (.33, .56)], 'blanc_sale', .005)
    livrer('tableau_mural')


def boitier_alarme():
    debut()
    # Boîtier mural, dos vers +Y. Origine au bas.
    y = -.028
    anneaux([[(-.125, .04, 0), (.125, .04, 0), (.125, .04, .35), (-.125, .04, .35)], [(-.115, y, .01), (.115, y, .01), (.115, y, .34), (-.115, y, .34)]], 'blanc')
    q = face(-.115, .115, y, 0, .01, .34, 'f')
    plaque(q, .10, .90, .66, .90, 'noir', .002)
    plaque(q, .16, .62, .71, .85, 'ecran', .004, neon=True)
    # Clavier et voyant rouge en saillie.
    for i in range(3):
        for j in range(3):
            plaque(q, .12 + i * .27, .32 + i * .27, .10 + j * .17, .22 + j * .17, 'gris', .004)
    bloc(.04, .08, -.04, y, .245, .295, 'neon_rouge', 'b', neon=True)
    livrer('boitier_alarme', [('neon', (.06, -.04, .27))])


def radio():
    debut()
    y0, y1, h = -.055, .075, .155
    anneaux([[(x, y0, 0), (x, y1, 0), (x, y1, h - .02), (x, y1 - .02, h), (x, y0 + .02, h), (x, y0, h - .02)] for x in (-.175, .175)], 'rouge')
    q = face(-.175, .175, y0, 0, .012, h - .02, 'f')
    plaque(q, .04, .52, .08, .92, 'blanc_sale', .003)
    for i in range(4):
        plaque(q, .07, .49, .16 + i * .19, .25 + i * .19, 'noir', .005)
    plaque(q, .56, .96, .54, .92, 'fenetre_chaude', .004, neon=True)
    plaque(q, .74, .76, .54, .92, 'rouge', .006)
    for x in (.055, .125):
        rond(x, .042, .022, -.075, 'laiton', 6)
    # Poignée et antenne.
    for x in (-.12, .10):
        bloc(x - .008, x + .008, 0, .02, h, .185, 'noir', 'ud')
    bloc(-.13, .11, -.002, .022, .185, .20, 'noir', '')
    barre((.14, .055, h - .003), (-.12, .06, .178), .008, .008, 'acier')
    livrer('radio', [('neon', (.09, -.06, .10))])


TOUT = [plante, lampadaire_salon, tapis, statue, tableau_mural, boitier_alarme, radio]
for f in TOUT:
    f()
