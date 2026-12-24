"""Lot 5 (V4) : tribunal. Tribune du juge, barre des témoins, banc du public, table d'avocat."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _civique import *


def tribune_juge():
    debut()
    # Estrade, marche en façade, liseré clair.
    bloc(-1.90, 1.90, -.72, .90, 0, .28, 'bois_fonce', 'd')
    plaque(face(-1.90, 1.90, -.72, .90, 0, .28, 'u'), .02, .98, .36, .97, 'rouge_fonce', .004)
    bloc(-1.90, 1.90, -.90, -.72, 0, .14, 'bois_fonce', 'db')
    # Bureau : deux ailes et un corps central plus haut et avancé.
    for s in (-1, 1):
        a, b = sorted((s * .62, s * 1.84))
        bloc(a, b, -.60, -.12, .28, 1.12, 'bois', 'ud')
        q = face(a, b, -.60, -.12, .28, 1.12, 'f')
        for i in (0, 1):
            plaque(q, .06 + i * .46, .48 + i * .46, .12, .86, 'bois_fonce', .004)
            plaque(q, .10 + i * .46, .44 + i * .46, .20, .78, 'bois', .008)
        a, b = sorted((s * .62, s * 1.90))
        bloc(a, b, -.66, -.08, 1.12, 1.18, 'bois_fonce', '')
    bloc(-.62, .62, -.70, -.10, .28, 1.26, 'bois', 'ud')
    bloc(-.68, .68, -.76, -.06, 1.26, 1.33, 'bois_fonce', '')
    # Balance sculptée, en laiton, sur le corps central.
    q = face(-.62, .62, -.70, -.10, .28, 1.26, 'f')
    plaque(q, .10, .90, .09, .92, 'bois_fonce', .004)
    P = lambda pts: decal(q, pts, 'laiton', .012)
    P([(.485, .20), (.515, .20), (.515, .82), (.485, .82)])
    P([(.40, .15), (.60, .15), (.56, .21), (.44, .21)])
    P([(.20, .74), (.80, .74), (.80, .775), (.20, .775)])
    P([(.47, .80), (.53, .80), (.50, .87)])
    for c in (.23, .77):
        P([(c - .10, .42), (c - .06, .36), (c + .06, .36), (c + .10, .42)])
        for d in (-1, 1):
            u0, u1 = c + d * .095, c
            P(sorted([(u0 - .006, .42), (u0 + .006, .42)]) + [(u1 + .006, .74), (u1 - .006, .74)])
    # Trois fauteuils hauts à dossier de cuir rouge.
    def fauteuil_haut(h):
        def f():
            bloc(-.27, .27, -.22, .22, .30, .47, 'rouge_fonce', 'd')
            bloc(-.30, .30, .20, .29, 0, h, 'bois_fonce', 'd', serre=.012)
            plaque(face(-.30, .30, .204, .29, .5, h, 'f'), .14, .86, .04, .88, 'rouge', .008)
            for s in (-1, 1):
                bloc(*sorted((s * .31, s * .25)), -.20, .20, .62, .67, 'bois_fonce', 'b')
        return f
    for x, h in ((-1.22, 1.52), (0, 1.72), (1.22, 1.52)):
        groupe(fauteuil_haut(h), x, .52, 0, .28)
    # Dossiers, marteau et son socle, lampe éteinte.
    pile(-1.35, -.36, 1.18, ('tissu_beige', 'rouge_fonce'))
    pile(1.40, -.36, 1.18, ('tissu_beige',))
    plaque(face(.85, 1.10, -.50, -.20, 0, 1.18, 'u'), 0, 1, 0, 1, 'blanc', .004)
    plaque(face(-.20, .12, -.55, -.25, 0, 1.33, 'u'), 0, 1, 0, 1, 'blanc', .004)
    disque(.38, -.40, .07, 1.345, 'laiton', 8)
    barre((.33, -.40, 1.385), (.43, -.40, 1.385), .06, .06, 'bois_clair')
    barre((.38, -.37, 1.385), (.38, -.16, 1.36), .02, .02, 'bois_clair')
    livrer('tribune_juge')


def barre_temoin():
    debut()
    # Demi-cercle ouvert à l'arrière, main courante épaisse, balustres.
    def arc(rx, ry, n, y=.40):
        return [(-rx * math.cos(math.pi * i / n), y - ry * math.sin(math.pi * i / n)) for i in range(n + 1)]
    rampe(arc(.42, .80, 8), .11, 1.03, 1.10, 'bois_fonce')
    rampe(arc(.42, .80, 6), .07, 0, .09, 'bois_fonce')
    for i, (x, y) in enumerate(arc(.42, .80, 6)):
        w = .035 if i in (0, 6) else .022
        bloc(x - w, x + w, y - w, y + w, .09, 1.03, 'bois' if i in (0, 6) else 'bois_clair', 'ud')
    livrer('barre_temoin')


def banc_public():
    debut()
    # Joues découpées, assise, dossier incliné, tablette de dossier. Répété : peu de triangles.
    joue = [(-.35, 0), (.33, 0), (.33, .10), (.27, .48), (.27, .60), (.10, .60), (-.12, .56), (-.27, 1.0), (-.35, 1.0)]
    for x in (-1.41, 1.41):
        profil(joue, .04, 'bois_fonce', x=x)
    bloc(-1.37, 1.37, -.27, .16, .42, .46, 'bois_clair', 'lr')
    bloc(-1.37, 1.37, -.22, -.18, .28, .42, 'bois', 'udlrb')
    anneaux([[(x, .13, .46), (x, .17, .46), (x, .32, .95), (x, .28, .95)] for x in (-1.37, 1.37)], 'bois', bouts=False)
    bloc(-1.37, 1.37, .25, .35, .93, .97, 'bois_fonce', 'lr')
    d = ((-1.37, .13, .46), (1.37, .13, .46), (1.37, .28, .95), (-1.37, .28, .95))
    for i in range(4):
        plaque(d, .02 + i * .245, .245 + i * .245, .12, .84, 'bois_clair', .005)
    livrer('banc_public')


def table_avocat():
    debut()
    h = .75
    # Table à voile plein côté juge (avant), chaise rentrée derrière.
    bloc(-.95, .95, -.40, .14, h - .05, h, 'bois_fonce', '')
    for s in (-1, 1):
        bloc(*sorted((s * .90, s * .84)), -.36, .10, 0, h - .05, 'bois', 'ud')
    bloc(-.84, .84, -.34, -.31, .14, h - .05, 'bois', 'ulr')
    q = face(-.84, .84, -.34, -.31, .14, h - .05, 'f')
    for i in range(3):
        plaque(q, .03 + i * .325, .32 + i * .325, .14, .86, 'bois_fonce', .004)
    t = face(-.95, .95, -.40, .14, 0, h, 'u')
    plaque(t, .32, .68, .12, .88, 'vert_fonce', .003)
    groupe(lambda: chaise('bois_fonce', 'cuir', .85), -.02, .185, 0)
    pile(-.66, -.14, h, ('tissu_beige', 'bleu_fonce', 'tissu_beige'), e=.028)
    pile(.70, -.14, h, ('rouge_fonce', 'tissu_beige'), e=.028)
    decal(t, [(.40, .24), (.51, .20), (.53, .74), (.42, .78)], 'blanc', .007)
    decal(t, [(.55, .28), (.565, .28), (.60, .62), (.585, .62)], 'noir', .007)
    livrer('table_avocat')


for f in (tribune_juge, barre_temoin, banc_public, table_avocat):
    f()
