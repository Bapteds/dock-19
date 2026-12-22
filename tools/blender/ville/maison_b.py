"""Pavillon plus large : étage à pignon, porche, garage fermé accolé."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
b = B(29)
# --- corps principal : pignon vers la rue, faîtage le long de y ---
X0, Y0, X1, Y1, H = -4.6, -2.3, 1.2, 3.5, 5.0
LX, LY, CX = X1 - X0, Y1 - Y0, (X0 + X1) / 2
porte = (3.9, .3, 1.05, 2.15)
plan = {
    'avant': [((.6, 1.1, 2.2, 1.3), None), (porte, 'porte'), ((.8, 3.4, 1.3, 1.2), 'chaude'), ((3.6, 3.4, 1.3, 1.2), 'volet')],
    'droite': [((3.6, 3.5, 1.2, 1.1), None)],
    'arriere': [((.7, 1.1, 1.5, 1.2), 'froide'), ((3.4, .3, 1.2, 2.1), 'volet'), ((.8, 3.4, 1.3, 1.2), None), ((3.6, 3.4, 1.3, 1.2), 'store')],
    'gauche': [((.8, 1.1, 1.3, 1.2), 'volet'), ((3.6, 1.1, 1.3, 1.2), None), ((2.2, 3.4, 1.3, 1.2), 'chaude')],
}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    trous = [t for t, _ in plan[nom]]
    with rep:
        b.mur(L, H, trous, 'crepi_bleu', socle='gris_fonce', hsocle=.5)
        for t, e in plan[nom]:
            b.porte(t, 'rouge_fonce', vitre='fenetre_chaude') if e == 'porte' else b.fenetre(t, e, cadre='blanc_sale')
        b.usure(4, L, .8, 4.6, trous, ['crepi', 'beton', 'gris'], (.2, .42))
        b.box((L + .06, .08, .12), (L / 2, -.04, 2.85), 'blanc_sale', sans='bd')
        if nom == 'gauche':
            b.coffret(2.9, .8, cable=1.8)
            b.tag(3.9 - 1.5, .05, 1.0, .7, ['noir', 'rose', 'bleu'])
            b.clim_mur(5.2, 3.3)
        elif nom == 'arriere':
            b.descente(5.6, 4.7)

DB, F = .32, 1.75
P = LX / 2 + DB
Y0T, LT = Y0 - .35, LY + .55
S, A = math.hypot(P, F), math.degrees(math.atan2(F, P))
ZE = H - DB * F / (P - DB) * .8
for rz, ox, oy in ((-90, CX - P, Y0T + LT), (90, CX + P, Y0T)):
    with b.at((ox, oy, ZE), rz, A):
        b.tuiles(LT, S, 'ardoise', 'gris_fonce', 8)
        b.lanterneau((LT * .45, 1.7, .04), 1.1, 1.2, .14, 'fenetre_chaude' if rz == 90 else None)
        for i in range(3):  # ardoises manquantes
            b.box((.4, .3, .03), (b.r.uniform(.8, LT - .8), b.r.uniform(.5, 2.8), .07), 'bois_fonce')
ZF = ZE + F
b.tube((CX, Y0T, ZF + .03), (CX, Y0T + LT, ZF + .03), .1, 'metal', 6, bouts=True)
for y, s in ((Y0, -1), (Y1, 1)):
    d = P * (H - ZE) / F
    p = [(CX - P + d, y, H), (CX + P - d, y, H), (CX, y, ZF - .02)]
    b.face(p if s < 0 else p[::-1], 'crepi_bleu')
    yb = Y0T + .02 if s < 0 else Y0T + LT - .02
    for q in (-1, 1):
        a = [(CX + q * P, yb, ZE - .14), (CX + q * P, yb, ZE + .06), (CX, yb, ZF + .06), (CX, yb, ZF - .16)]
        b.face(a if (s < 0) == (q < 0) else a[::-1], 'blanc_sale')
b.box((.7, .06, .5), (CX, Y0 - .02, H + .45), 'fenetre_chaude', True, sans='bd')
b.face([(CX - P, Y0T + LT, ZE), (CX + P, Y0T + LT, ZE), (CX + P, Y0T, ZE), (CX - P, Y0T, ZE)], 'bois_fonce')
for x in (CX - P - .06, CX + P + .06):
    b.tube((x, Y0T, ZE + .02), (x, Y0T + LT, ZE + .02), .08, 'metal', 5, bouts=True)
b.tube((X0 + .12, Y0 - .08, .05), (X0 + .12, Y0 - .08, ZE), .05, 'metal', 5)
b.cheminee((CX + 1.1, 2.1, ZF - .95), .6, .75, 1.3, 'brique')
b.antenne((CX - .1, -.6, ZF), .95, 60)

# --- garage accolé, toit plat ---
G = (1.2, -1.7, 4.8, 3.3)
rid = (.45, .02, 2.7, 2.15)
for nom, L, rep in b.mur4(*G):
    if nom == 'gauche':
        continue
    tr = {'avant': [rid], 'droite': [(1.6, 1.4, 1.3, .7)], 'arriere': [(1.0, 0.02, 1, 2.1)]}[nom]
    with rep:
        b.mur(L, 3.0, tr, 'crepi', socle='gris_fonce', hsocle=.5)
        if nom == 'avant':
            b.rideau(rid, color='blanc_sale', fonce='gris_clair', pas=.36)
            b.lampe_mur(1.8, 2.45)
            b.tag(.8, .2, 2.0, 1.0, ['noir', 'orange', 'violet', 'jaune'], y=.05)
        elif nom == 'droite':
            b.fenetre(tr[0], None)
            b.usure(3, L, .8, 2.5, tr, ['brique', 'gris'], (.2, .4))
            b.descente(4.6, 2.6)
        else:
            b.porte(tr[0], 'metal_fonce')
b.terrasse(*G, 2.62, 3.0, ep=.18, sol='gris_nuit')
b.clim((4.0, 2.2, 2.62), 0, 1.1, .8, .65)
b.parabole((2.0, 2.6, 2.62), 20)
b.flaque(3.6, -.2, .6, 2.62)
b.tuyau((2.0, .6, 2.62), .6)
b.carton((2.0, -1.0, 2.62), .5, 15)
b.box((.9, .5, .3), (3.0, 1.0, 2.62), 'rouille', rz=25)

# --- porche ---
b.bloc(-1.4, -3.55, 0, 1.15, Y0, .28, 'beton')
b.box((1.3, .35, .14), (-.2, -3.72, 0), 'beton')
for x in (-1.25, 1.0):
    b.box((.13, .13, 2.25), (x, -3.4, .28), 'blanc_sale', sans='bt')
with b.at((-1.6, -3.7, 2.5), 0, 13):
    b.tuiles(2.95, 1.5, 'ardoise', 'gris_fonce', 4)
b.bloc(-1.6, -3.7, 2.4, 1.35, -3.6, 2.52, 'blanc_sale', sans='')
b.face([(-1.6, Y0, 2.5), (1.35, Y0, 2.5), (1.35, -3.6, 2.5), (-1.6, -3.6, 2.5)], 'bois_fonce')
for x0, x1 in ((-1.25, -.85), (.45, 1.0)):
    b.rampe([(x0, -3.4, .28), (x1, -3.4, .28)], .8, 'blanc_sale', .03)
b.box((.16, .16, .12), (-.1, -2.9, 2.36), 'fenetre_chaude', True, sans='t')
b.box((.55, .5, .45), (-1.05, -2.7, .28), 'bois')

# --- terrain ---
b.bloc(-5, -4, 0, 5, 4, .03, 'vert_fonce')
b.bloc(1.5, -4, .03, 4.6, -1.7, .05, 'gris')
b.tache(3.1, -3, .5, .07, 'gris_nuit', 8, ex=1.3)
b.bloc(-.8, -4, .03, .4, -3.85, .05, 'beton')
for x, y, k in ((-3.6, -3.4, .55), (-4.8, 1, .2), (4.85, 1.5, .14)):
    b.tache(x, y, k, .05, 'feuillage', 7)
for x in (-4.3, -3.5, -2.7, -1.95):
    b.buisson((x, -2.75, .03), .4, .6)
b.poubelle((4.4, -2.05, .05), 4)
b.pneu((-4.5, -3.6, .04))
b.pneu((-4.45, -3.55, .24))
b.box((.7, .4, .35), (-2.6, -3.6, .04), 'bleu', rz=-15)
b.objet('corps')
sortir('maison_b')
