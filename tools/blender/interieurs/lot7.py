"""Lot 7 (V4) : parloir, cour, atelier et vestiaire de la prison."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _civique import *

ACIER, CADRE = 'acier', 'crepi_bleu'


def vitre_parloir():
    debut()
    x, h = .95, .78
    # Muret central, tablettes des deux côtés, joues de séparation.
    bloc(-x, x, -.06, .06, 0, h, 'crepi_bleu', 'ud')
    for s in 'fb':
        plaque(face(-x, x, -.06, .06, 0, h, s), 0, 1, 0, .10, 'gris_nuit', .004)
    bloc(-x, x, -.35, .35, h, h + .045, 'bois_clair', '')
    for a in (-x, -.02, x - .04):
        bloc(a, a + .04, -.06, .06, h + .045, 2.0, 'metal_fonce', 'ud')
    bloc(-x, x, -.07, .07, 1.93, 2.0, 'metal_fonce', '')
    bloc(-x + .04, x - .04, -.04, .04, h + .045, h + .10, 'metal_fonce', 'dlr')
    for a in (-x, x - .03):
        for v in (-1, 1):
            anneaux([[(b, v * .06, h + .045), (b, v * .33, h + .045), (b, v * .33, 1.30), (b, v * .06, 1.50)] for b in (a, a + .03)], 'crepi_bleu')
    # Reflets, hygiaphone, combinés et cordons, de chaque côté.
    for a, b in ((-x + .04, -.02), (.02, x - .04)):
        for s in 'fb':
            q = face(a, b, -.01, .01, h + .10, 1.93, s)
            reflets(q, [(.30, .10, .92, .05, .26), (.42, .10, .92, .02, .26)])
    for s in (0, 180):
        def poste():
            for c in (-.78, .12):
                bloc(c - .045, c + .045, -.10, -.055, 1.08, 1.34, 'gris_fonce', 'b')
                bloc(c - .022, c + .022, -.14, -.10, 1.10, 1.32, 'noir', 'b')
                barre((c, -.12, 1.10), (c + .05, -.20, h + .05), .014, .014, 'noir', bouts=False)
        groupe(poste, 0, 0, s)
    livrer('vitre_parloir')


def disques(xs, y, z, r, color, n=8):
    """Poids sur une barre : [(x0, x1, rayon relatif)]."""
    for x0, x1, k in xs:
        tour([(x0, r * k), (x1, r * k)], n, color, x=y, z=z, axe='x')


def banc_muscu():
    debut()
    # Banc rembourré, tête vers +Y, barre chargée sur deux montants.
    coussin(-.15, .15, -.90, .62, .42, .50, 'rouge_fonce', .02)
    bloc(-.03, .03, -.88, .64, .34, .42, 'metal_fonce', 'u')
    bloc(-.035, .035, -.80, -.74, 0, .34, 'metal_fonce', 'ud')
    bloc(-.24, .24, -.81, -.73, 0, .05, 'metal_fonce', 'd')
    for s in (-1, 1):
        a, b = sorted((s * .27, s * .22))
        bloc(a, b, .38, .90, 0, .05, 'metal_fonce', 'd')
        bloc(a, b, .62, .68, .05, 1.06, 'metal_fonce', 'd')
        bloc(a, b, .54, .62, 1.00, 1.04, 'jaune', 'b')
    bloc(-.22, .22, .63, .67, .34, .39, 'metal_fonce', 'lr')
    z, y = 1.06, .58
    barre((-.50, y, z), (.50, y, z), .028, .028, 'acier')
    for s in (-1, 1):
        for x0, x1, k, c in ((.33, .37, 1, 'gris_nuit'), (.38, .42, .78, 'gris_fonce')):
            disques([(s * x0, s * x1, k)], y, z, .14, c, 8 if k == 1 else 6)
    # Haltères et poids au sol.
    def haltere():
        barre((-.13, 0, .055), (.13, 0, .055), .024, .024, 'acier', bouts=False)
        for a in (-.13, .13):
            tour([(a - .035, .055), (a + .035, .055)], 6, 'gris_nuit', x=0, z=.055, axe='x', tourne=0)
    groupe(haltere, .33, -.30, 20)
    tour([(0, .13), (.04, .13)], 8, 'gris_nuit', x=.34, z=.05, axe='z')
    livrer('banc_muscu')


def etabli_prison():
    debut()
    h = .84
    # Plateau épais, piètement métallique boulonné au sol, tablette basse.
    bloc(-.95, .95, -.45, .45, h - .08, h, 'bois_clair', '')
    t = face(-.95, .95, -.45, .45, 0, h, 'u')
    for v in (.25, .5, .75):
        plaque(t, 0, 1, v - .005, v + .005, 'bois', .002)
    for x in (-.85, .85):
        for y in (-.36, .36):
            bloc(x - .035, x + .035, y - .035, y + .035, .02, h - .08, CADRE, 'ud')
            bloc(x - .075, x + .075, y - .075, y + .075, 0, .02, 'metal_fonce', 'd')
    bloc(-.85, .85, -.38, .38, .22, .26, 'bois', 'd')
    bloc(-.85, .85, -.38, -.34, h - .16, h - .08, CADRE, 'udlr')
    # Étau.
    bloc(.58, .74, -.40, -.18, h, h + .05, 'bleu', 'd')
    bloc(.57, .75, -.32, -.26, h + .05, h + .16, 'bleu', 'd')
    bloc(.57, .75, -.45, -.39, h + .02, h + .16, 'bleu', '')
    barre((.56, -.42, h - .02), (.76, -.42, h - .02), .018, .018, ACIER)
    # Nichoir en cours, planches, serre-joint, pot de colle, copeaux.
    def nichoir():
        bloc(-.10, .10, -.09, .09, 0, .11, 'bois', 'd')
        anneaux([[(-.12, y, .11), (.12, y, .11), (0, y, .16)] for y in (-.11, .11)], 'rouille')
        rond(0, .065, .028, -.092, 'noir', 6)
    groupe(nichoir, -.12, .02, 24, h)
    for i, (d, c) in enumerate(((3, 'pierre'), (-4, 'bois'), (6, 'pierre'))):
        tourne(bloc(-.86, -.40, .12 + i * .01, .28, h + i * .022, h + .02 + i * .022, c, 'd'), (-.63, .2, 0), 'Z', d)
    tour([(h, .045), (h + .09, .045)], 6, 'jaune', x=.32, z=.24, axe='z')
    for a, b, d in ((.40, .30, 0), (.52, .22, 1), (.30, .20, 2), (.60, .60, 3)):
        decal(t, [(a, b), (a + .035, b + .02), (a + .02, b + .07)], 'pierre', .004)
    # Bac de chutes et caisse sur la tablette.
    bloc(-.70, -.25, -.28, .24, .26, .48, 'petrole', 'd')
    plaque(face(-.70, -.25, -.28, .24, .26, .48, 'u'), .08, .92, .08, .92, 'bois_fonce', .002)
    bloc(.15, .65, -.24, .24, .26, .42, 'bois_clair', 'd')
    livrer('etabli_prison')


def casier_prison():
    debut()
    h = 1.90
    bloc(-.40, .40, -.21, .25, .08, h, CADRE, 'd')
    bloc(-.37, .37, -.17, .25, 0, .08, 'gris_nuit', 'ud')
    plaque(face(-.40, .40, -.21, .25, 0, h, 'u'), .03, .97, .05, .97, 'gris_clair', .003)
    # Deux portes, celle de droite mal fermée : ouïes, plaque, poignée, cadenas.
    def porte():
        bloc(0, .37, -.03, 0, .12, h - .04, 'crepi_bleu', 'd')
        q = face(0, .37, -.03, 0, .12, h - .04, 'f')
        plaque(q, .05, .95, .02, .98, 'bleu', .002)
        for v in (.84, .87, .90, .10, .13):
            plaque(q, .25, .75, v, v + .012, 'noir', .004)
        plaque(q, .35, .65, .74, .78, 'blanc_sale', .004)
    groupe(porte, -.385, -.215)
    groupe(porte, .015, -.212, -4)
    for x, y in ((-.075, -.25), (.32, -.27)):
        bloc(x - .018, x + .018, y, y + .012, .98, 1.12, ACIER, 'b')
    bloc(-.10, -.05, -.268, -.245, .90, .97, 'laiton', 'b')
    livrer('casier_prison')


for f in (vitre_parloir, banc_muscu, etabli_prison, casier_prison):
    f()
