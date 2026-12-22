"""Mobilier de l'épicerie : comptoir, rayon, frigo, caisse enregistreuse. Marques inventées."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *

# Suites de couleurs voisines dans la palette : un seul quad montre une rangée de produits.
SUITES = [('rouge', 'jaune'), ('orange', 'vert_fonce'), ('jaune', 'bleu'), ('rouge', 'bleu'), ('bleu_fonce', 'rose'), ('violet', 'tissu_kaki'), ('rouge_fonce', 'vert')]


def produits(x0, x1, y_av, y_ar, z, h, suite, cote, envers=False, etiquette=None):
    """Rangée de produits : devant et dessus rayés. `cote` = 'f' ou 'b'."""
    ya, yb = min(y_av, y_ar), max(y_av, y_ar)
    f = face(x0, x1, ya, yb, z, z + h, cote)
    u = face(x0, x1, ya, yb, z, z + h, 'u')
    rayures(f, *suite, envers=envers)
    rayures(u, *suite, envers=envers if cote == 'f' else not envers)
    for c in 'lr':
        plaque(face(x0, x1, ya, yb, z, z + h, c), 0, 1, 0, 1, suite[0 if (c == 'l') != (envers != (cote == 'b')) else 1], 0)
    if etiquette:
        plaque(f, 0, 1, .30, .58, etiquette, .004)


def comptoir():
    debut()
    bloc(-1.44, 1.44, -.30, .34, 0, .10, 'noir', 'du')
    bloc(-1.48, 1.48, -.34, .38, .10, .98, 'crepi_vert', 'du')
    # Plateau, dessus exactement à 1,05 : le milieu reste libre pour la caisse.
    bloc(-1.50, 1.50, -.40, .40, .98, 1.05, 'bois_clair')
    bloc(-1.50, 1.50, -.412, -.398, .985, 1.03, 'laiton', 'b')
    # Façade : présentoir à confiseries, affiche de la maison, journaux.
    f = face(-1.48, 1.48, -.34, .38, .10, .98, 'f')
    bloc(-1.40, -.52, -.40, -.34, .16, .22, 'bois_fonce', 'b')
    bloc(-1.40, -.52, -.40, -.34, .52, .56, 'bois_fonce', 'b')
    for x in (-1.42, -.52):
        bloc(x, x + .03, -.40, -.34, .16, .92, 'bois_fonce', 'b')
    produits(-1.38, -.96, -.395, -.34, .22, .20, ('rouge', 'jaune'), 'f', etiquette='blanc_sale')
    produits(-.95, -.53, -.395, -.34, .22, .24, ('bleu_fonce', 'rose'), 'f', etiquette='jaune')
    produits(-1.38, -1.05, -.395, -.34, .56, .26, ('jaune', 'bleu'), 'f', True, 'blanc')
    produits(-1.03, -.53, -.395, -.34, .56, .20, ('rouge', 'bleu'), 'f', etiquette='noir')
    plaque(f, .345, .655, .10, .92, 'noir', .006)
    plaque(f, .355, .645, .125, .895, 'jaune', .010)
    texte(f, 'LUCIOLE', .375, .625, .52, .80, 'rouge_fonce', .014)
    texte(f, '24H24', .41, .59, .22, .42, 'noir', .014)
    for i, x in enumerate((.55, .86, 1.17)):
        bloc(x, x + .27, -.39, -.34, .20, .26, 'metal_fonce', 'b')
        q = ((x + .02, -.39, .26), (x + .25, -.39, .26), (x + .25, -.345, .80), (x + .02, -.345, .80))
        plaque(q, 0, 1, 0, 1, 'blanc_sale', .004)
        plaque(q, .08, .92, .76, .92, ('rouge', 'noir', 'bleu')[i], .008)
        plaque(q, .08, .92, .34, .68, 'gris', .008)
    # Côté vendeur : portes et tiroirs.
    b = face(-1.48, 1.48, -.34, .38, .10, .98, 'b')
    for i in range(4):
        plaque(b, .02 + i * .245, .245 + i * .245, .05, .68, 'vert_fonce', .006)
        plaque(b, .02 + i * .245, .245 + i * .245, .72, .95, 'bois', .006)
        plaque(b, .10 + i * .245, .165 + i * .245, .82, .85, 'laiton', .012)
    # Posés sur le plateau, très bas : barquette de bonbons, sous-main, tickets à gratter.
    bloc(-1.34, -.86, -.30, -.02, 1.05, 1.065, 'metal_fonce', 'd')
    produits(-1.32, -.88, -.28, -.04, 1.065, .03, ('rouge', 'bleu'), 'f')
    t = face(-1.5, 1.5, -.4, .4, 0, 1.05, 'u')
    plaque(t, .66, .80, .10, .55, 'vert_fonce', .004)
    for i in range(4):
        plaque(t, .84 + i * .03, .864 + i * .03, .12, .62, ('orange', 'rose', 'neon_cyan', 'jaune')[i] if i != 2 else 'bleu', .004)
    fusion('comptoir')
    exporter('comptoir', dos=True)


def rayon():
    debut()
    rnd = random.Random(21)
    bloc(-1.46, 1.46, -.36, .36, 0, .12, 'metal_fonce', 'd')
    bloc(-1.45, 1.45, -.02, .02, .12, 1.70, 'gris', 'd')
    for x in (-1.50, 1.46):
        bloc(x, x + .04, -.40, .40, 0, 1.74, 'blanc_sale', 'd')
    etages = (.12, .52, .92, 1.32)
    for z in etages[1:]:
        bloc(-1.46, 1.46, -.38, .38, z - .035, z, 'blanc_sale', 'lr')
        for s in 'fb':
            plaque(face(-1.46, 1.46, -.38, .38, z - .035, z, s), 0, 1, 0, 1, 'jaune', .004)
    bloc(-1.46, 1.46, -.05, .05, 1.70, 1.80, 'rouge', 'd')
    for s in 'fb':
        texte(face(-1.46, 1.46, -.05, .05, 1.70, 1.80, s), 'LUCIOLE', .40, .60, .12, .88, 'blanc', .006)
    k = 0
    for cote, s in (('f', -1), ('b', 1)):
        for z in etages:
            x = -1.44
            for larg in rnd.choice(((1.05, .75, 1.02), (.80, 1.15, .87), (1.25, .60, .97))):
                k += 1
                # Un trou dans les rayons de temps en temps : c'est une épicerie de quartier.
                fin = x + larg - (.18 if rnd.random() < .35 else .02)
                produits(x, fin, s * (.35 - rnd.random() * .05), s * .02, z, rnd.uniform(.19, .31), SUITES[k * 3 % len(SUITES)], cote,
                         rnd.random() < .5, rnd.choice(('blanc_sale', 'blanc', 'noir', None)))
                x += larg
    fusion('rayon')
    exporter('rayon', dos=True)


def frigo():
    debut()
    rnd = random.Random(5)
    x0, x1, y0, y1 = -1.0, 1.0, -.34, .40
    # Coque ouverte devant.
    bloc(x0, x1, y0, y1, 0, .22, 'gris_fonce', 'd')
    bloc(x0, x1, y0, y1, 1.70, 2.0, 'gris_fonce')
    for a, b in ((x0, x0 + .06), (x1 - .06, x1)):
        bloc(a, b, y0, y1, .22, 1.70, 'gris_fonce', 'ud')
    bloc(x0 + .06, x1 - .06, .30, y1, .22, 1.70, 'gris_fonce', 'udlr')
    plaque(face(x0 + .06, x1 - .06, .30, .4, .22, 1.70, 'f'), 0, 1, 0, 1, 'fenetre_froide', .004, neon=True)
    for i in range(7):
        plaque(face(x0, x1, y0, y1, 0, .22, 'f'), .08, .92, .15 + i * .1, .19 + i * .1, 'noir', .004)
    # Étagères de boissons, éclairées par le fond.
    for n, z in enumerate((.24, .61, .98, 1.35)):
        bloc(-.94, .94, -.24, .29, z - .025, z, 'blanc', 'lrb')
        for a, b in ((-.92, -.03), (.03, .92)):
            suite = SUITES[(n * 2 + (a > 0) * 3) % len(SUITES)]
            h = rnd.uniform(.20, .25)
            produits(a, b, -.20, .16, z, h, suite, 'f', rnd.random() < .5, rnd.choice(('blanc', 'blanc_sale')))
            # Bouchons.
            m = clan._INDEX[suite[1]] - clan._INDEX[suite[0]] + 1
            for i in range(0, m, 2):
                cx = a + (b - a) * (i + .5) / m
                plaque(face(cx - .025, cx + .025, -.12, 0, z + h, z + h + .05, 'f'), 0, 1, 0, 1, 'blanc', 0)
    # Portes vitrées : cadres, poignées et reflets fins.
    for a, b in ((-.99, -.01), (.01, .99)):
        for p, q in ((a, a + .045), (b - .045, b)):
            bloc(p, q, -.385, y0, .22, 1.70, 'acier', 'b')
        for z in (.22, 1.655):
            bloc(a + .045, b - .045, -.385, y0, z, z + .045, 'acier', 'lrb')
        h = b - .075 if a < 0 else a + .05
        bloc(h, h + .025, -.42, -.385, .80, 1.20, 'noir', 'b')
        q = face(a, b, -.36, 0, .27, 1.65, 'f')
        decal(q, [(.16, 0), (.19, 0), (.47, 1), (.44, 1)], 'fenetre_froide', 0)
    # Bandeau lumineux.
    e = face(x0, x1, y0, y1, 1.70, 2.0, 'f')
    bloc(-.94, .94, -.38, y0, 1.74, 1.96, 'bleu_fonce', 'b')
    e = face(-.94, .94, -.38, y0, 1.74, 1.96, 'f')
    texte(e, 'FRAIS', .30, .70, .18, .82, 'neon_cyan', .008, neon=True)
    for u in (.05, .75):
        plaque(e, u, u + .20, .42, .58, 'neon_cyan', .006, neon=True)
    # Groupe froid sur le dessus.
    plaque(face(x0, x1, y0, y1, 0, 2.0, 'u'), .10, .55, .25, .80, 'noir', .005)
    for i in range(3):
        plaque(face(x0, x1, y0, y1, 0, 2.0, 'u'), .13, .52, .32 + i * .15, .38 + i * .15, 'metal', .010)
    fusion('frigo')
    clan.empty('neon', (0, -.42, 1.85))
    exporter('frigo', dos=True)


def caisse_enregistreuse():
    debut()
    # Tiroir entrouvert sur les billets, côté clavier (-Y).
    bloc(-.24, .24, -.17, .21, 0, .13, 'gris_fonce', 'd')
    bloc(-.215, .215, -.235, -.17, .015, .115, 'metal', 'b')
    t = face(-.20, .20, -.225, -.17, .02, .115, 'u')
    plaque(t, 0, 1, 0, 1, 'noir', .002)
    for i, c in enumerate(('vert', 'vert', 'tissu_beige', 'bleu')):
        plaque(t, .04 + i * .24, .24 + i * .24, .12, .95, c, .005)
    bloc(-.05, .05, -.247, -.235, .055, .080, 'laiton', 'b')
    # Pupitre incliné et touches.
    profil([(.15, .13), (.15, .17), (-.05, .265), (-.19, .265), (-.19, .13)], .22, 'blanc_sale', .012)
    p = ((-.21, -.15, .17), (.21, -.15, .17), (.21, .05, .265), (-.21, .05, .265))
    plaque(p, .05, .95, .06, .94, 'gris_nuit', .003)
    for r in range(4):
        for c in range(6):
            col = 'rouge' if c == 5 and r > 1 else 'vert' if c == 5 else 'jaune' if c == 4 else 'blanc'
            plaque(p, .09 + c * .14, .20 + c * .14, .11 + r * .205, .27 + r * .205, col, .010)
    # Écran du vendeur, afficheur du client dos à dos.
    bloc(-.03, .03, .10, .14, .26, .32, 'noir', 'ud')
    e = profil([(-.06, .30), (-.09, .45), (-.15, .45), (-.15, .30)], .15, 'gris_fonce', .008)
    q = ((-.14, .06, .30), (.14, .06, .30), (.14, .09, .45), (-.14, .09, .45))
    plaque(q, .06, .94, .12, .90, 'ecran', .003, neon=True)
    for i, w in enumerate((.7, .5, .6)):
        plaque(q, .14, .14 + w * .7, .70 - i * .20, .78 - i * .20, 'gris_nuit', .006)
    d = face(-.14, .14, 0, .15, .30, .45, 'b')
    plaque(d, .08, .92, .35, .85, 'noir', .003)
    texte(d, '27-50', .16, .84, .45, .75, 'neon_vert', .005, neon=True)
    # Ticket.
    barre((-.165, .13, .26), (-.165, .13, .30), .07, .05, 'gris_fonce')
    decal(((-.195, .10, .30), (-.135, .10, .30), (-.135, .14, .39), (-.195, .14, .39)), [(0, 0), (1, 0), (1, 1), (0, 1)], 'blanc', 0)
    decal(((-.135, .101, .30), (-.195, .101, .30), (-.195, .141, .39), (-.135, .141, .39)), [(0, 0), (1, 0), (1, 1), (0, 1)], 'blanc', 0)
    fusion('caisse_enregistreuse')
    exporter('caisse_enregistreuse', dos=True)


comptoir()
rayon()
frigo()
caisse_enregistreuse()
