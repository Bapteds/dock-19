"""Immeuble de 5 niveaux en brique : vidéoclub fermé au rez-de-chaussée, escalier de secours en façade."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
b = B(103)
X0, Y0, X1, Y1, H, ZT, E, R = -6.8, -4.8, 6.8, 5.8, 14.95, 14.35, 2.75, 3.35
LX = X1 - X0
plan = {n: [] for n in ('avant', 'droite', 'arriere', 'gauche')}
etat = lambda: b.r.choices(['chaude', 'froide', 'volet', 'store', 'planches', None], [20, 6, 14, 14, 5, 41])[0]
rid1, rid2, porte = (.6, .0, 4.2, 2.45), (5.2, .0, 4.2, 2.45), (10.9, .05, 1.5, 2.3)
plan['avant'] += [(rid1, 'rideau'), (rid2, 'rideau'), (porte, 'porte')]
plan['arriere'] += [((1.2, .05, 1.2, 2.1), 'fer'), ((5.6, .0, 3, 2.4), 'rideau'), ((10.4, 1.6, 1.4, .8), None)]
for i in range(4):
    z = R + .75 + i * E
    for x in (1.0, 3.9, 6.2, 8.5, 11.2):
        plan['avant'].append(((x, z, 1.3, 1.45), etat()))
    for x in (1.2, 4.4, 8.0, 11.2):
        plan['arriere'].append(((x, z, 1.2, 1.35), etat()))
    for x in (1.8, 7.4):
        plan['droite'].append(((x, z, 1.3, 1.35), etat()))
        if x < 5:
            plan['gauche'].append(((x, z, 1.3, 1.35), etat()))
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    trous = [t for t, _ in plan[nom]]
    with rep:
        b.mur(L, H, [t for t in trous if t[1] < R], 'brique', socle='gris_fonce' if nom == 'avant' else 'beton', hsocle=R - .1, cadre='brique_fonce')
        for t, e in plan[nom]:
            if e == 'rideau':
                b.rideau(t, pas=.3)
            elif e == 'porte':
                b.porte(t, 'bois_fonce', vitre='fenetre_chaude')
            elif e == 'fer':
                b.porte(t, 'metal_fonce')
            elif t[1] > R:
                b.fenetre_plate(t, e, 'blanc_sale', 'crepi')
            else:
                b.fenetre(t, e, cadre='blanc_sale')
        b.usure(4, L, R + .5, 13.8, trous, ['brique_fonce', 'crepi'], (.3, .55), 1.2)
        b.box((L + .12, .12, .2), (L / 2, -.06, R - .15), 'beton_clair', sans='bd')
        b.box((L + .16, .14, .24), (L / 2, -.07, ZT - .1), 'beton_clair', sans='bd')
        if nom == 'avant':
            b.box((9.0, .14, .62), (5.0, -.07, 2.52), 'violet', sans='bd')
            b.texte('VIDEO CLUB', .38, (2.55, -.15, 2.64), 'blanc_sale', e=.07, saillie=.02, eteintes=(3, 8), eteint='gris_fonce')
            b.tag(.9, .2, 3.6, 1.6, ['noir', 'vert', 'jaune', 'blanc_sale', 'bleu'], y=.05)
            b.tag(5.6, .3, 3.2, 1.3, ['noir', 'rouge', 'rose', 'orange'], y=.05)
            b.box((2.0, .7, .12), (11.65, -.35, 2.6), 'beton', sans='d')
            b.box((.9, .1, .07), (11.65, -.4, 2.53), 'fenetre_chaude', True, sans='t')
            b.secours(4.7, 9.2, [R + .35 + i * E for i in range(4)], 1.0)
            for x in (8.4, 8.8):
                b.tube((x, -.75, 2.0), (x, -.75, R + .35), .025, 'noir', 3)
            for i in range(4):
                b.tube((8.4, -.75, 2.2 + i * .4), (8.8, -.75, 2.2 + i * .4), .02, 'noir', 3)
            b.descente(13.2, ZT - .3)
            b.descente(.3, ZT - .3)
            b.clim_mur(10.5, R + 1 + E)
        elif nom == 'droite':
            b.descente(10.2, ZT - .3)
            b.clim_mur(6.2, 5.0)
            b.tag(2.4, .4, 5, 2.0, ['noir', 'bleu', 'violet', 'rose', 'jaune'])
        elif nom == 'arriere':
            b.gaine([(3.4, -.13, 2.6), (3.4, -.13, ZT + .4)], .26, 'metal')
            b.clim_mur(6.3, 7.6)
            b.lampe_mur(1.8, 2.5)
            b.coffret(4.6, 1.0, cable=1.4)
        else:
            b.descente(.4, ZT - .3)
            # publicité peinte défraîchie, sur deux étages
            b.tag(3.6, .3, 4.2, 1.8, ['noir', 'orange', 'jaune', 'rouge'])
            b.quad(6.6, 6.6, 9.8, 9.3, -.02, 'crepi_vert')
            b.quad(6.8, 6.8, 9.6, 9.1, -.036, 'crepi')
            b.texte('SODA', .62, (8.2, -.036, 8.1), 'rouge_fonce', e=.12, saillie=.02)
            b.texte('MIRA', .5, (8.2, -.036, 7.2), 'bleu_fonce', e=.1, saillie=.02)
b.terrasse(X0, Y0, X1, Y1, ZT, H)
b.edicule((-.8, 3.6, ZT), 2.4, 2.0, 1.4, 'brique')
b.citerne((4.7, 3.3, ZT), .85, .75)
b.clim((-4.6, 3.4, ZT), 0, 1.6, 1.1, .85)
b.gaine([(-4.6, 2.3, ZT), (-4.6, 1.5, ZT), (-1.0, 1.5, ZT), (-1.0, -1.4, ZT), (1.8, -1.4, ZT)], .38)
b.lanterneau((3.9, -.6, ZT), 2.2, 1.4, .3, 'fenetre_froide')
b.cheminee((-5.6, -3.2, ZT), .6, 1.3, 1.0, pots=1)
b.cheminee((5.7, -3.4, ZT), .8, .55, 1.0)
b.antenne((-2.6, -3.6, ZT), 1.35, 15)
b.parabole((1.6, 1.6, ZT), 20)
b.tuyau((2.5, 1.9, ZT), .8, .14)
b.flaque(-3.4, -2.0, .9, ZT)
b.flaque(1.6, -3.4, .8, ZT)
b.cable((-2.6, -3.6, ZT + 1.2), (5.7, -3.4, ZT + 1.0), .3, 6)
b.box((1.1, 1.0, .14), (-5.4, -.6, ZT), 'bois', rz=8)

b.bloc(-7, -6, 0, 7, 6, .05, 'beton')
for x, k, c in ((-6.3, 5, 'vert_fonce'), (-5.65, -4, 'vert_fonce'), (6.3, -6, 'jaune')):
    b.poubelle((x, -5.15, .05), k, c)
b.carton((2.6, -5.1, .05), .55, 15)
b.carton((3.2, -5.2, .05), .42, -20)
b.box((1.9, .8, .22), (-3.6, -5.3, .05), 'tissu_beige', rz=4)
b.box((.5, .45, .4), (.4, -5.2, .05), 'noir', rz=35)
b.cyl(.3, .45, (.95, -5.15, .05), 'gris_nuit', 6, r2=.12)
b.objet('corps')
sortir('immeuble_b')
