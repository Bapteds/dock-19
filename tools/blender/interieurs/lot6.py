"""Lot 6 (V4) : commissariat. Comptoir d'accueil, bureau, tableau d'enquête, table d'interrogatoire, banc de garde à vue."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _civique import *


def comptoir_accueil():
    debut()
    x, h = 1.45, .90
    # Corps, bandeau bleu, tablette du public en avant, plan de travail derrière.
    bloc(-x + .03, x - .03, -.28, .36, 0, h - .05, 'blanc_sale', 'ud')
    q = face(-x + .03, x - .03, -.28, .36, 0, h - .05, 'f')
    plaque(q, 0, 1, 0, .10, 'gris_nuit', .008)
    plaque(q, 0, 1, .42, .66, 'bleu_police', .004)
    plaque(q, 0, 1, .70, .74, 'bleu_police', .004)
    for s in 'lr':
        plaque(face(-x + .03, x - .03, -.28, .36, 0, h - .05, s), 0, 1, .42, .66, 'bleu_police', .004)
    for u in (.333, .666):
        plaque(q, u - .002, u + .002, .10, 1, 'gris', .010)
    bloc(-x, x, -.40, .40, h - .05, h, 'bois', '')
    # Vitre basse : montants, lisse, passage au milieu.
    for a, b in ((-1.42, -.36), (.36, 1.42)):
        for p in (a, b):
            bloc(p - .018, p + .018, -.10, -.06, h, 1.13, 'metal', 'ud')
        bloc(a - .018, b + .018, -.10, -.06, 1.13, 1.15, 'metal', '')
        for s in 'fb':
            reflets(face(a, b, -.09, -.07, h, 1.13, s), [(.12, .08, .92, .035, .10), (.20, .08, .92, .015, .10), (.70, .08, .92, .035, .10)])
    # Sonnette, registre et stylo côté public.
    tour([(h, .055), (h + .012, .055), (h + .045, .032), (h + .06, .012)], 8, 'laiton', x=.16, z=-.27, axe='z')
    t = face(-x, x, -.40, .40, 0, h, 'u')
    plaque(t, .40, .50, .06, .30, 'bleu_fonce', .004)
    plaque(t, .405, .449, .08, .28, 'blanc', .008)
    plaque(t, .451, .495, .08, .28, 'blanc', .008)
    # Côté agent : écran, clavier, téléphone, dossiers, lampe.
    bloc(-.98, -.52, .10, .15, h + .035, 1.14, 'gris_nuit', '')
    plaque(face(-.98, -.52, .10, .15, h + .035, 1.14, 'b'), .05, .95, .08, .92, 'ecran', .004, neon=True)
    bloc(-.82, -.68, .08, .18, h, h + .035, 'gris_nuit', 'ud')
    plaque(t, .20, .32, .74, .92, 'noir', .010)
    pile(.62, .16, h, ('tissu_beige', 'rouge_fonce', 'tissu_beige'))
    lx, ly = 1.14, .18
    disque(lx, ly, .07, h + .012, 'laiton', 8)
    barre((lx, ly, h + .01), (lx, ly, 1.08), .022, .022, 'laiton', bouts=False)
    anneaux([[(lx + s * .15, ly - .07, 1.05), (lx + s * .15, ly, 1.13), (lx + s * .15, ly + .07, 1.05)] for s in (-1, 1)], 'fenetre_chaude', neon=True)
    livrer('comptoir_accueil', [('neon', (lx, ly, 1.07))])


def bureau_police():
    debut()
    h = .75
    # Bureau métallique gris-vert, dessus clair usé, tiroirs vers l'avant.
    for s in (-1, 1):
        a, b = sorted((s * .77, s * .36))
        bloc(a, b, -.36, .38, 0, h - .04, 'crepi_vert', 'ud')
        f = face(a, b, -.36, .38, 0, h - .04, 'f')
        for i in range(3 if s > 0 else 2):
            n = 3 if s > 0 else 2
            v, d = .06 + i * .92 / n, .92 / n - .04
            plaque(f, .06, .94, v, v + d, 'crepi_bleu', .005)
            plaque(f, .34, .66, v + d * .62, v + d * .80, 'acier', .010)
    bloc(-.36, .36, .30, .34, .10, h - .04, 'crepi_vert', 'udlr')
    bloc(-.80, .80, -.40, .40, h - .04, h, 'bois_clair', '')
    t = face(-.80, .80, -.40, .40, 0, h, 'u')
    # Vieil écran à tube, tourné vers l'avant, un peu de biais.
    def ecran():
        bloc(-.12, .12, -.02, .20, 0, .05, 'tissu_beige', 'ud')
        bloc(-.215, .215, -.10, .06, .05, .45, 'tissu_beige', 'b')
        anneaux([[(-.215, .06, .05), (.215, .06, .05), (.215, .06, .45), (-.215, .06, .45)], [(-.13, .23, .12), (.13, .23, .12), (.13, .23, .38), (-.13, .23, .38)]], 'crepi')
        q = face(-.215, .215, -.10, .06, .05, .45, 'f')
        plaque(q, .08, .92, .16, .92, 'noir', .003)
        plaque(q, .12, .88, .20, .88, 'ecran', .006, neon=True)
        for i, w in enumerate((.60, .44, .52)):
            plaque(q, .20, .20 + w, .70 - i * .14, .75 - i * .14, 'petrole', .009)
    groupe(ecran, .02, .12, -10, h)
    tourne(bloc(-.22, .20, -.32, -.17, h, h + .022, 'blanc_sale', 'd'), (0, -.25, 0), 'Z', -6)
    tourne(plaque(face(-.20, .18, -.305, -.185, 0, h + .022, 'u'), 0, 1, 0, 1, 'gris', .003), (0, -.25, 0), 'Z', -6)
    # Dossiers, tasses, feuilles, téléphone.
    z = pile(-.57, .10, h, ('tissu_beige', 'bleu', 'tissu_beige', 'rouge_fonce', 'tissu_beige'), e=.034)
    pile(.58, .16, h, ('tissu_beige', 'jaune', 'tissu_beige'), e=.03)
    tasse(-.36, -.10, h, 'blanc')
    tasse(.36, -.26, h, 'rouge')
    tasse(-.57, .10, z, 'bleu_police', .07)
    decal(t, [(.10, .12), (.24, .07), (.28, .38), (.14, .43)], 'blanc', .003)
    decal(t, [(.80, .08), (.94, .12), (.92, .40), (.78, .36)], 'blanc_sale', .003)
    decal(t, [(.82, .20), (.90, .22), (.89, .34), (.81, .32)], 'gris', .006)
    livrer('bureau_police', [('neon', (.02, .0, h + .27))])


def tableau_enquete():
    debut()
    y = .02
    # Deux pieds en T, montants, panneau de liège encadré.
    for x in (-.84, .84):
        bloc(x - .03, x + .03, -.20, .20, 0, .05, 'metal_fonce', 'd')
        bloc(x - .025, x + .025, y - .025, y + .025, .05, .72, 'metal_fonce', 'ud')
    bloc(-.95, .95, y - .03, y + .03, .70, 1.90, 'bois_fonce', '')
    q = face(-.95, .95, y - .03, y + .03, .70, 1.90, 'f')
    plaque(q, .025, .975, .04, .96, 'bois_clair', .003)
    b = face(-.95, .95, y - .03, y + .03, .70, 1.90, 'b')
    plaque(b, .025, .975, .04, .96, 'blanc_sale', .003)
    plaque(b, .10, .42, .74, .78, 'bleu', .006)
    plaque(b, .10, .34, .62, .66, 'bleu', .006)
    decal(b, [(.55, .25), (.82, .30), (.80, .36), (.55, .31)], 'rouge', .006)
    # Plan de quartier au centre, photos autour, notes.
    plaque(q, .37, .63, .30, .70, 'crepi_vert', .006)
    for u in (.44, .52, .59):
        plaque(q, u - .006, u + .006, .30, .70, 'blanc_sale', .008)
    for v in (.42, .58):
        plaque(q, .37, .63, v - .010, v + .010, 'blanc_sale', .008)
    photos = [(.13, .74, .05), (.33, .84, -.04), (.80, .78, .04), (.12, .30, -.04), (.33, .16, .03), (.86, .34, -.05), (.64, .16, .04)]
    for i, (u, v, p) in enumerate(photos):
        w, h = .052, .105
        decal(q, [(u - w, v - h + p / 3), (u + w, v - h - p / 3), (u + w, v + h - p / 3), (u - w, v + h + p / 3)], 'blanc', .009)
        plaque(q, u - w * .76, u + w * .76, v - h * .60, v + h * .80, ('bleu_fonce', 'gris', 'petrole')[i % 3], .012)
        # Silhouette abstraite : épaules et tête.
        decal(q, [(u - w * .5, v - h * .60), (u + w * .5, v - h * .60), (u + w * .3, v - h * .05), (u - w * .3, v - h * .05)], 'noir', .015)
        decal(q, [(u - w * .24, v), (u + w * .24, v), (u + w * .24, v + h * .5), (u - w * .24, v + h * .5)], 'peau', .015)
    for u, v, c in ((.23, .52, 'jaune'), (.50, .85, 'jaune'), (.74, .54, 'rose'), (.49, .13, 'jaune')):
        decal(q, [(u - .035, v - .055), (u + .035, v - .045), (u + .032, v + .06), (u - .035, v + .055)], c, .009)
    # Fils rouges d'épingle en épingle.
    k = 1.90 / 1.20
    def fil(a, b_):
        (u0, v0), (u1, v1) = a, b_
        dx, dy = (u1 - u0) * k, v1 - v0
        n = math.hypot(dx, dy)
        ou, ov = -dy / n * .009 / k, dx / n * .009
        decal(q, [(u0 - ou, v0 - ov), (u1 - ou, v1 - ov), (u1 + ou, v1 + ov), (u0 + ou, v0 + ov)], 'rouge', .020)
    ep = [(u, v + .09) for u, v, _ in photos]
    c, d = (.44, .58), (.59, .42)
    for a, b_ in ((ep[0], c), (ep[1], c), (ep[3], c), (ep[2], d), (ep[5], d), (ep[6], d), (ep[0], ep[1]), (c, d), (ep[4], c)):
        fil(a, b_)
    for u, v in ep + [c, d]:
        plaque(q, u - .009, u + .009, v - .014, v + .014, 'neon_rouge', .024)
    livrer('tableau_enquete')


def table_interrogatoire():
    debut()
    h = .76
    bloc(-.75, .75, -.40, .40, h - .05, h, 'metal', '')
    plaque(face(-.75, .75, -.40, .40, 0, h, 'u'), .02, .98, .04, .96, 'acier', .002)
    for x in (-.68, .68):
        for y in (-.33, .33):
            bloc(x - .03, x + .03, y - .03, y + .03, 0, h - .05, 'metal_fonce', 'ud')
    groupe(lambda: chaise('metal_fonce', 'crepi_bleu', .80), .04, .60, 0)
    groupe(lambda: chaise('metal_fonce', 'crepi_bleu', .80), -.06, -.60, 174)
    # Barre d'attache boulonnée côté fond, magnétophone, dossier, gobelet.
    for x in (-.12, .12):
        bloc(x - .012, x + .012, .20, .224, h, h + .04, 'gris_fonce', 'ud')
    bloc(-.13, .13, .20, .224, h + .025, h + .04, 'gris_fonce', '')
    bloc(.40, .62, -.10, .06, h, h + .045, 'noir', 'd')
    q = face(.40, .62, -.10, .06, 0, h + .045, 'u')
    plaque(q, .12, .88, .40, .85, 'gris', .002)
    plaque(q, .12, .26, .10, .28, 'rouge', .002)
    pile(-.38, -.20, h, ('tissu_beige',), .24, .32, .02)
    t = face(-.75, .75, -.40, .40, 0, h, 'u')
    decal(t, [(.38, .10), (.51, .14), (.49, .46), (.36, .42)], 'blanc', .005)
    tasse(.22, .10, h, 'blanc', .075, .032, 'verre_clair')
    livrer('table_interrogatoire')


def banc_garde():
    debut()
    # Lattes d'acier sur trois consoles vissées au mur. Dos vers +Y.
    for i in range(3):
        y = -.25 + i * .155
        bloc(-.95, .95, y, y + .125, .455, .50, 'metal', '')
        plaque(face(-.95, .95, y, y + .125, 0, .50, 'u'), .01, .99, .12, .88, 'acier', .002)
    bloc(-.95, .95, .21, .25, .36, .50, 'crepi_bleu', '')
    for x in (-.75, 0, .75):
        anneaux([[(x + s * .025, -.21, .455), (x + s * .025, -.21, .40), (x + s * .025, .25, 0), (x + s * .025, .25, .455)] for s in (-1, 1)], 'crepi_bleu')
    livrer('banc_garde')


for f in (comptoir_accueil, bureau_police, tableau_enquete, table_interrogatoire, banc_garde):
    f()
