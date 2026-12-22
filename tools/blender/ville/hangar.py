"""Hangar « Dock 9 » : tôle rouillée, deux portes coulissantes, lanterneaux éteints sauf un."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, clan, sortir  # noqa: E402

b = debut(52)
X0, Y0, X1, Y1, H, ZF = -9.8, -6.5, 9.8, 6.8, 6.2, 8.5
p1, p2 = (1.9, 0, 6.6, 4.7), (11.1, 0, 6.6, 4.7)
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        t = {'avant': [p1, p2], 'arriere': [(8.6, 0, 1.2, 2.2)], 'droite': [(2 + i * 3.6, 3.6, 2, .9) for i in range(3)], 'gauche': [(2 + i * 3.6, 3.6, 2, .9) for i in range(3)]}[nom]
        b.mur(L, H, t, 'rouille', prof=.3, socle='beton', hsocle=.8, cadre='noir')
        b.nervures(L, .8, H, t, pas=1.1, color='rouille')
        for i in range(round(L / 2.2)):  # une travée sur deux en tôle grise
            x, w = L * (i + .5) / round(L / 2.2) - .02, L / round(L / 2.2) / 2
            zones = [(.8, H)]
            for q in t:
                if q[0] - .02 < x + w and x < q[0] + q[2] + .02:
                    zones = [(max(c0, q[1] + q[3] + .1), c1) for c0, c1 in zones] + ([(.8, q[1] - .1)] if q[1] > 1 else [])
            for c0, c1 in zones:
                b.quad(x, c0, min(x + w, L), c1, -.015, 'metal_fonce')
        # plaques de tôle remplacées
        for x, z, w, h, c in ((L * .02, 2.2, .9, 2.4, 'metal_fonce'), (L * .93, .9, .9, 2.0, 'gris'), (L * .47, .9, 1.0, 2.4, 'metal_fonce')):
            if nom != 'avant' or x > 8:
                b.quad(x, z, x + w, z + h, -.065, c)
        if nom in ('avant', 'arriere'):
            b.forme([(0, H), (L, H), (L / 2, ZF)], 0, 'metal_fonce')
            b.nervures(L, H, H + .5, pas=1.6, debut=3.4, color='metal_fonce') if nom == 'arriere' else None
        if nom == 'avant':
            for k, q in enumerate(t):
                x, z, w, h = q
                for i in range(2):  # vantaux ; celui de droite n'est pas fermé à fond
                    a = x + i * w / 2 + (.45 if (k, i) == (1, 1) else 0)
                    c = min(a + w / 2, x + w)
                    d = .16 - .05 * i
                    b.quad(a, 0, c, h, d, 'metal_fonce')
                    for z2 in (.1, 2.2, h - .3):
                        b.quad(a + .06, z2, c - .06, z2 + .2, d - .03, 'gris')
                    b.face([(a + .1, d - .025, .3), (a + .3, d - .025, .3), (c - .1, d - .025, 2.2), (c - .3, d - .025, 2.2)], 'gris')
                    b.quad(a + .9, 1.15, a + 1.0, 1.75, d - .05, 'acier')
                    b.forme([(a + .08, .32), (a + 1.2, .32), (a + .6, .75), (a + .08, 1.1)], d - .035, 'rouille')
                if k == 1:
                    b.quad(x + w / 2 + .02, 0, x + w / 2 + .45, h, .17, 'fenetre_chaude', True)
                b.box((w + 1.2, .26, .24), (x + w / 2, -.13, h + .04), 'metal_fonce', sans='bd')
                for s in (x - .3, x + w + .06):
                    b.danger(s, .05, 2.4, .24, -.07)
                b.box((.6, .3, .12), (x + w / 2, -.2, h + .62), 'metal_fonce', sans='d')
                b.box((.44, .2, .06), (x + w / 2, -.2, h + .56), 'neon_menthe', True, sans='td')
            b.box((6.0, .1, 1.5), (L / 2, -.06, 6.0), 'gris_nuit', sans='bd')
            b.texte('DOCK 9', 1.02, (L / 2, -.125, 6.24), 'blanc_sale', e=.19, saillie=.012)
            b.coffret(9.8, 1.1, cable=3)
        elif nom == 'arriere':
            b.porte(t[0], 'metal_fonce', prof=.2)
            b.lampe_mur(9.2, 2.6)
            b.tag(12, .9, 4, 1.5, ['noir', 'petrole', 'blanc_sale', 'gris_clair'], y=-.06)
            b.gaine([(4, -.2, .6), (4, -.2, 5.6)], .4)
        else:
            for i, q in enumerate(t):
                b.fenetre(q, 'planches' if i == 1 and nom == 'gauche' else None, cadre='metal_fonce', prof=.2, rebord='metal_fonce')
        if nom in ('droite', 'gauche'):
            b.box((L, .2, .16), (L / 2, -.1, H - .16), 'metal_fonce', sans='d')
            b.descente(.5, H - .2, .08)
            b.descente(L - .5, H - .2, .08)
S, A = math.hypot(9.8, ZF - H), math.degrees(math.atan2(ZF - H, 9.8))
LT = Y1 - Y0 + .5
for s in (-1, 1):
    with b.at((s * 9.98, (Y1 + .25) if s < 0 else (Y0 - .25), H - .04), 90 * s, A):
        b.toles(LT, S + .18, ['metal_fonce', 'metal_fonce', 'gris_fonce', 'rouille', 'gris'], larg=2.3, rangs=2, nervure=1.15)
        for i in range(3):  # lanterneaux
            a = 1.6 + i * 3.9
            on = (s, i) == (1, 1)
            b.box((2.5, 2.2, .26), (a + 1.25, 4.6, .06), 'metal', sans='b')
            for k in range(2):
                b.plat(a + .1 + k * 1.18, 3.6, a + 1.22 + k * 1.18, 5.6, .34, 'neon_menthe' if on else 'verre_clair', on)
b.box((.6, LT, .14), (0, (Y0 + Y1) / 2, ZF - .02), 'metal', sans='b')
for y in (-3.4, 3.4):
    b.cyl(.42, .3, (0, y, ZF + .1), 'metal', 8)
    b.cyl(.6, .22, (0, y, ZF + .42), 'metal_fonce', 8, r2=.1, bouts='tb')
b.bloc(-10, -7, 0, 10, Y0, .03, 'beton')
for x, k in ((-5, .4), (4, .35)):
    b.tache(x, -6.75, .2, .05, 'gris_fonce', 7, ex=2.5)
b.objet('corps')
clan.empty('enseigne', (0, Y0 - .3, 6.7))
sortir('hangar')
