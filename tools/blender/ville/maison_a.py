"""Pavillon : toit de tuiles à deux pentes, jardinet, une fenêtre allumée."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
b = B(12)
X0, Y0, X1, Y1, H = -3.4, -2.2, 3.4, 3.4, 3.0
LX, LY = X1 - X0, Y1 - Y0
porte = (4.0, .3, 1.05, 2.15)
plan = {
    'avant': [((.8, 1.15, 1.9, 1.25), 'chaude'), (porte, 'porte'), ((5.6, 1.5, .7, .8), None)],
    'droite': [((.9, 1.15, 1.2, 1.25), 'volet'), ((3.4, 1.15, 1.2, 1.25), None)],
    'arriere': [((.8, 1.15, 1.5, 1.25), 'store'), ((3.1, 1.5, .7, .8), None), ((4.7, .3, 1.1, 2.1), 'volet')],
    'gauche': [((2.2, 1.15, 1.3, 1.25), 'planches')],
}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        b.mur(L, H, [t for t, _ in plan[nom]], 'crepi', socle='brique_fonce', hsocle=.55)
        for t, e in plan[nom]:
            b.porte(t, 'vert_fonce') if e == 'porte' else b.fenetre(t, e)
        b.usure(3, L, .8, 2.7, [t for t, _ in plan[nom]], ['brique', 'beton', 'tissu_beige'], (.2, .4))
        if nom == 'avant':
            for x in (.45, 3.05):  # volets battants ouverts
                b.box((.55, .06, 1.3), (x - (.02 if x < 1 else -.0), -.03, 1.12), 'vert', sans='d', rz=0)
            b.lampe_mur(3.75, 2.3)
            for i in range(2):  # perron
                b.box((1.6, .5 - i * .25 + .25, .15), (4.5, -.38 + i * .12, i * .15), 'beton')
            b.box((1.7, .7, .08), (4.5, -.35, 2.62), 'tuile', rx=12, sans='')
            for x in (3.85, 5.2):
                b.tube((x, 0, 2.2), (x, -.6, 2.52), .035, 'bois_fonce', 4)
        elif nom == 'droite':
            b.clim_mur(2.75, .4)
            b.coffret(5.1, .9, cable=1.4)
        elif nom == 'gauche':
            b.tag(.4, .7, 1.6, 1, ['noir', 'orange', 'jaune'])

# --- toit : faîtage le long de x ---
DB, F = .42, 2.35
P = LY / 2 + DB
CY = (Y0 + Y1) / 2
S, A = math.hypot(P, F), math.degrees(math.atan2(F, P))
ZE = H - DB * F / (P - DB) * .8
LT = LX + .7
for rz, ox, oy in ((0, -LT / 2, CY - P), (180, LT / 2, CY + P)):
    with b.at((ox, oy, ZE), rz, A):
        b.tuiles(LT, S, 'tuile', 'brique', 9)
        if rz == 0:  # fenêtre de toit et bâche de fortune
            b.lanterneau((1.9, 2.1, .04), 1.0, 1.2, .14)
            b.box((1.8, 1.5, .05), (5.4, 1.5, .08), 'bleu', rz=-4)
            for y in (.9, 2.1):
                b.box((2.0, .09, .06), (5.4, y, .12), 'bois_clair', rz=-4)
        else:
            b.lanterneau((4.6, 2.0, .04), 1.0, 1.2, .14)
            b.box((.5, .4, .03), (2.2, 1.4, .08), 'noir', rz=10)
ZF = ZE + F
b.tube((-LT / 2, CY, ZF + .03), (LT / 2, CY, ZF + .03), .12, 'brique_fonce', 6, bouts=True)
for s in (-1, 1):  # pignons et sous-face
    x = s * LX / 2
    k = H - ZE
    d = P * k / F
    p = [(x, CY - P + d, H), (x, CY + P - d, H), (x, CY, ZF - .02)]
    b.face(p if s > 0 else p[::-1], 'crepi')
    b.box((.06, .5, .7), (x + s * .02, CY, H + .7), 'verre', sans='')
    xb = s * (LT / 2 - .02)
    for q in (-1, 1):  # planches de rive
        a = [(xb, CY + q * P, ZE - .12), (xb, CY + q * P, ZE + .06), (xb, CY, ZF + .06), (xb, CY, ZF - .14)]
        b.face(a if (s > 0) == (q > 0) else a[::-1], 'bois_fonce')
b.face([(-LT / 2, CY + P, ZE), (LT / 2, CY + P, ZE), (LT / 2, CY - P, ZE), (-LT / 2, CY - P, ZE)], 'bois_fonce')
for y in (CY - P - .07, CY + P + .07):
    b.tube((-LT / 2, y, ZE + .02), (LT / 2, y, ZE + .02), .08, 'metal', 5, bouts=True)
b.tube((LX / 2 - .15, Y0 - .08, .05), (LX / 2 - .15, Y0 - .08, ZE), .05, 'metal', 5)
b.tube((-LX / 2 + .15, Y1 + .08, .05), (-LX / 2 + .15, Y1 + .08, ZE), .05, 'metal', 5)
b.cheminee((2.2, CY + .8, ZF - 1.1), .75, .55, 1.45, 'brique')
b.antenne((-2.4, CY + .1, ZF), 1.05, 30)
b.parabole((-3.0, CY - .9, ZF - .95), 25)

# --- jardinet ---
b.bloc(-4, -4, 0, 4, 4, .03, 'vert_fonce')
b.bloc(.5, -4, .03, 1.7, -2.5, .05, 'beton')
for x, y, k in ((-2.4, -3.3, .5), (2.9, -3.2, .4), (-3.7, 1.5, .28), (3.72, 2.5, .25)):
    b.tache(x, y, k, .05, 'feuillage', 7, ex=1.1)
for x in (-3.2, -2.4, -1.6, -.8):
    b.buisson((x, -2.65, .03), .42, .55 + .1 * (x < -2))
b.poubelle((2.5, -2.65, .03), 5)
b.poubelle((3.1, -2.7, .03), -8, 'jaune')
b.pneu((-3.4, -3.6, .04))
b.box((1.1, .5, .35), (-1.6, -3.5, .04), 'rouille', rz=20)  # électroménager abandonné
for y in range(4):  # tas de bois
    b.tube((-3.75, -1.6 + y * .22, .14), (-3.75, -1.6 + y * .22 + .01, 1.0), .1, 'bois', 5, bouts=True)
b.objet('corps')
sortir('maison_a')
