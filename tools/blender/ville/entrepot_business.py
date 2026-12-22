"""Business entrepôt : quai de chargement surélevé, rideau large, bandes de danger, palettes."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(312)
X0, Y0, X1, Y1, H, ZF, Q = -5.85, -2.7, 5.85, 4.85, 4.5, 5.75, .9
rid, por = (1.2, Q, 5.4, 2.7), (8.4, Q, 1.1, 2.1)
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    t = {'avant': [rid, por], 'droite': [(1.2, 2.6, 1.8, .8), (4.4, 2.6, 1.8, .8)], 'gauche': [(1.2, 2.6, 1.8, .8), (4.4, 2.6, 1.8, .8)], 'arriere': [(5, 0, 1.1, 2.15)]}[nom]
    with rep:
        b.mur(L, 2.0 if nom != 'avant' else H, [q for q in t if q[1] < 2 or nom == 'avant'], 'brique', prof=.2, socle='brique_fonce', hsocle=.9)
        if nom != 'avant':
            haut = [q for q in t if q[1] > 2]
            b.mur(L, H, haut, 'metal_fonce', prof=.14, z0=2.0)
            b.nervures(L, 2.1, H, [q for q in t], pas=.95)
            b.box((L + .04, .08, .12), (L / 2, -.04, 1.96), 'gris', sans='bdgr')
        if nom in ('avant', 'arriere'):
            b.forme([(0, H), (L, H), (L / 2, ZF)], 0, 'metal_fonce')
        if nom == 'avant':
            b.nervures(L, 3.75, H, pas=.95, color='metal_fonce', debut=.5) if False else None
            b.rideau(rid, prof=.2)
            b.box((5.9, .34, .36), (3.9, -.12, 3.6), 'metal_fonce', sans='bd')
            for x in (.86, 6.64):
                b.danger(x, Q, 3.6, .3, -.03, 7)
            b.porte(por, 'metal_fonce', prof=.18, vitre='fenetre_chaude')
            b.box((1.6, .6, .09), (8.95, -.3, 3.15), 'metal_fonce', sans='d')
            b.lampe_mur(8.95, 3.6)
            for x in (2.4, 5.4):  # projecteurs du quai
                b.box((.4, .34, .12), (x, -.4, 4.02), 'metal_fonce', sans='')
                b.box((.3, .24, .05), (x, -.4, 3.98), 'fenetre_chaude', True, sans='t')
                b.tube((x, 0, 4.2), (x, -.36, 4.1), .03, 'noir', 3)
            b.quad(10.1, 1.7, 11.2, 2.9, -.02, 'gris_nuit')
            b.texte('3', .8, (10.65, -.03, 1.9), 'blanc_sale', e=.15, saillie=.012)
            b.box((5.4, .09, .8), (L / 2, -.045, 4.36), 'gris_nuit', sans='bd')
            b.texte('ENTREPOT', .5, (L / 2, -.1, 4.5), 'neon_or', True, e=.085, saillie=.06)
            b.descente(11.45, H - .1)
        elif nom == 'arriere':
            b.porte(t[0], 'metal_fonce', prof=.18)
            b.lampe_mur(5.55, 2.6)
            b.clim_mur(3.2, 2.6)
            b.tag(7, .2, 3.6, 1.5, ['noir', 'petrole', 'blanc_sale', 'gris_clair'])
            b.coffret(4.2, .9)
        else:
            for i, q in enumerate(haut):
                b.fenetre(q, 'chaude' if (nom, i) == ('droite', 0) else None, cadre='metal_fonce')
            b.usure(2, L, .9, 1.7, [], ['brique_fonce', 'beton'])
            if nom == 'gauche':
                b.tag(1, .2, 3.6, 1.4, ['noir', 'bleu_fonce', 'blanc_sale', 'gris'])
            b.box((L, .16, .14), (L / 2, -.08, H - .14), 'gris', sans='d')
S, A = math.hypot(X1, ZF - H), math.degrees(math.atan2(ZF - H, X1))
LT = Y1 - Y0 + .4
for s in (-1, 1):
    with b.at((s * (X1 + .1), (Y1 + .1) if s < 0 else (Y0 - .3), H - .03), 90 * s, A):
        b.toles(LT, S + .1, ['metal_fonce', 'gris_fonce', 'metal_fonce', 'gris', 'rouille'], larg=1.9, rangs=2, nervure=.95)
        for i in range(2):
            on = (s, i) == (1, 0)
            b.box((1.9, 1.4, .2), (2.2 + i * 3.4, 2.9, .06), 'metal', sans='b')
            b.plat(1.4 + i * 3.4, 2.35, 3.0 + i * 3.4, 3.45, .28, 'fenetre_chaude' if on else 'verre_clair', on)
b.box((.5, LT, .12), (0, (Y0 - .3 + Y1 + .1) / 2, ZF), 'metal', sans='b')
b.cyl(.34, .28, (0, 2.6, ZF + .1), 'metal', 8, bouts='')
b.cyl(.48, .18, (0, 2.6, ZF + .4), 'metal_fonce', 8, r2=.08, bouts='tb')
# --- quai de chargement, marches, butoirs ---
b.bloc(X0, -4.5, 0, 3.9, Y0, Q, 'beton', haut='beton_clair')
with b.at((X0, -4.5, 0)):
    for i in range(12):
        x = i * 9.75 / 12
        b.quad(x, .68, x + 9.75 / 12, .88, -.015, 'jaune' if i % 2 == 0 else 'noir')
    b.plat(0, 0, 9.75, .14, Q + .015, 'jaune')
    for x in (1.6, 3.9, 6.2):
        b.box((.34, .2, .5), (x, -.1, .12), 'caoutchouc', sans='d')
for i in range(3):
    b.box((.45, 1.5, .24 * (3 - i)), (4.12 + i * .45, -3.55, 0), 'beton', haut='beton_clair', sans='bg')
b.rampe([(3.85, -4.35, Q), (5.2, -4.35, .1)], .9, 'jaune', r=.03)
# marchandises
for i in range(2):
    with b.at((-4.9, -3.6, Q + i * .14), 4 * i):
        b.palette_bois((0, 0, 0))
for x, y, z, s in ((-5.1, -3.7, .28, .6), (-4.6, -3.45, .28, .5), (-4.95, -3.65, .7, .5)):
    b.carton((x, y, Q + z), s, 8)
b.tonneau((3.35, -3.1, Q), 'bleu_fonce', .28, .85, 'crepi_bleu')
b.box((.75, .65, .6), (1.5, -3.05, Q), 'bois', haut='bois_clair', rz=6)
with b.at((2.35, -3.6, Q), 20):  # diable
    b.box((.5, .35, .05), (0, -.15, .05), 'rouge_fonce', sans='')
    for x in (-.2, .2):
        b.tube((x, 0, .1), (x, .25, 1.2), .03, 'rouge_fonce', 4)
    b.tube((-.2, .25, 1.2), (.2, .25, 1.2), .03, 'noir', 4)
b.bloc(-6, -5, 0, 6, -4.5, .03, 'gris')
b.bloc(3.9, -4.5, 0, 6, Y0, .03, 'gris')
b.objet('corps')
clan.empty('enseigne', (0, Y0 - .3, 4.75))
clan.empty('neon', (0, Y0 - .5, 4.6))
sortir('entrepot_business')
