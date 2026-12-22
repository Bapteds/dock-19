"""Relais du clan : cube modeste, rideau de fer, porte de service, lampe verte éteinte (allumée par le rendu)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

b = debut(12)
X0, Y0, X1, Y1, H, ZT = -3.85, -2.45, 3.85, 2.9, 3.6, 3.15
rid, porte = (.6, 0, 3.9, 2.5), (5.35, 0, 1.1, 2.15)
trous = {'avant': [rid, porte, (4.75, 1.3, .4, .6)][:2], 'droite': [(1.0, 1.9, 1.4, .7), (3.2, 1.9, 1.4, .7)], 'arriere': [(1.2, 1.9, 1.5, .7), (5.4, 0, 1.0, 2.1)], 'gauche': [(2.0, 1.9, 1.4, .7)]}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    t = trous[nom]
    with rep:
        b.mur(L, H, t, 'brique_fonce', socle='gris_fonce', hsocle=.95)
        b.box((L + .06, .07, .16), (L / 2, -.035, ZT - .15), 'gris', sans='bd')
        if nom == 'avant':
            b.rideau(rid)
            b.box((4.2, .3, .34), (2.55, -.1, 2.5), 'metal_fonce', sans='bd')
            for x in (.44, 4.52):
                b.danger(x, .05, 1.5)
            b.porte(porte, 'metal_fonce')
            b.box((1.5, .55, .09), (5.9, -.27, 2.3), 'metal_fonce', sans='d')
            # lampe : support, cage, verre éteint
            b.box((.3, .2, .1), (5.9, -.1, 2.92), 'metal_fonce', sans='bd')
            b.box((.24, .2, .3), (5.9, -.14, 2.62), 'vert_fonce', sans='d')
            for k in (-.13, .13):
                b.box((.03, .24, .34), (5.9 + k, -.14, 2.6), 'noir', sans='d')
            # plaque sans nom : trois chevrons
            b.box((2.4, .08, .62), (2.55, -.04, 2.92), 'gris_nuit', sans='bd')
            for i in range(3):
                x = 1.95 + i * .5
                b.forme([(x, 3.04), (x + .14, 3.04), (x + .34, 3.23), (x + .14, 3.42), (x, 3.42), (x + .2, 3.23)], -.095, 'blanc_sale')
            b.coffret(6.85, 1.1, cable=1.6)
            b.quad(4.85, 1.2, 5.15, 1.75, -.02, 'blanc_sale')
            b.quad(4.9, 1.5, 5.1, 1.7, -.035, 'rouge_fonce')
            b.descente(7.5, ZT)
        else:
            for k, q in enumerate(t):
                if q[1] == 0:
                    b.porte(q, 'metal_fonce')
                else:
                    b.fenetre(q, 'chaude' if (nom, k) == ('droite', 1) else 'planches' if nom == 'gauche' else None, cadre='metal_fonce')
                    b.barreaux(q, 5)
            b.usure(3, L, .9, 2.9, t, ['brique', 'beton', 'gris'])
        if nom == 'droite':
            b.tag(.9, .15, 2.9, 1.1, ['noir', 'petrole', 'blanc_sale', 'gris'])
            b.descente(5.0, ZT)
        if nom == 'arriere':
            b.clim_mur(3.9, 1.6)
            b.lampe_mur(5.9, 2.5)
        if nom == 'gauche':
            b.gaine([(4.3, -.12, .6), (4.3, -.12, 3.2)], .22)
b.terrasse(X0, Y0, X1, Y1, ZT, H)
b.clim((-1.9, 1.2, ZT), 0, 1.3, .95, .8)
b.gaine([(-1.2, .9, ZT), (.8, .9, ZT), (.8, -.8, ZT)], .3)
b.lanterneau((2.3, -.9, ZT), 1.4, 1.1, .3, 'fenetre_chaude')
b.tuyau((2.6, 1.6, ZT), .75)
b.antenne((-3.1, -1.7, ZT), 1.35, 25)
b.carton((-2.2, -1.2, ZT), .5, 20)
b.flaque(.2, 1.9, .45, ZT)
b.bloc(-4, -3, 0, 4, Y0, .04, 'gris')
b.tache(-1.4, -2.7, .22, .06, 'gris_nuit', 7, ex=1.8)
b.poubelle((3.45, -2.72, .04), 5)
b.carton((.95, -2.72, .04), .42, 12)
b.objet('corps')
from _kit2 import clan, sortir  # noqa: E402
clan.empty('enseigne', (-1.3, Y0 - .2, 3.2))
clan.empty('neon', (X0 + 5.9, Y0 - .3, 2.77))
sortir('relais')
