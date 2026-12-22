"""Petit immeuble de 4 niveaux : balcons côté rue, escalier de secours sur le flanc."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
b = B(77)
X0, Y0, X1, Y1, H, ZT, E = -5.8, -4.6, 4.8, 5.8, 11.7, 11.05, 2.7
plan = {n: [] for n in ('avant', 'droite', 'arriere', 'gauche')}
etat = lambda: b.r.choices(['chaude', 'froide', 'volet', 'store', 'planches', None], [22, 6, 20, 12, 3, 37])[0]
for i in range(4):
    z = .35 + i * E
    if i:
        for x, w in ((.6, 1.5), (2.7, 1.5), (8.3, 1.6)):
            plan['avant'].append(((x, z + .1, w, 1.95), etat()))
        plan['avant'].append(((5.6, z - .5, .9, 1.3), 'chaude' if i == 2 else None))
    else:
        plan['avant'] += [((.6, 1.2, 1.5, 1.2), 'volet'), ((2.7, 1.2, 1.5, 1.2), 'chaude'), ((5.3, .06, 1.5, 2.3), 'porte'), ((8.3, 1.2, 1.6, 1.2), 'planches')]
    for x in (1.6, 7.4):
        plan['droite'].append(((x, z + .85, 1.3, 1.2), etat()))
        plan['gauche'].append(((x, z + .85, 1.3, 1.2), etat()))
    for x in (.9, 3.6, 6.2, 8.6):
        plan['arriere'].append(((x, z + .85, 1.2, 1.2), etat()))
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    trous = [t for t, _ in plan[nom]]
    with rep:
        b.mur(L, H, trous if nom == 'avant' else [], 'crepi', socle='beton', hsocle=.95)
        for t, e in plan[nom]:
            if e == 'porte':
                b.porte(t, 'bleu_fonce', vitre='fenetre_chaude')
            elif nom != 'avant':
                b.fenetre_plate(t, e, tour='beton_clair')
            else:
                b.fenetre(t, e, rebord='beton_clair' if t[3] < 1.5 else None)
        b.usure(3, L, 1.2, 11, trous, ['beton', 'tissu_beige', 'gris'], (.3, .6), 1.2)
        b.box((L + .08, .08, .18), (L / 2, -.04, ZT - .2), 'beton_clair', sans='bd')
        for _i in range(2):
            b.coulure(b.r.uniform(.5, L - 1), ZT - .2, b.r.uniform(.5, .75), 'gris', .22)
        if nom == 'avant':
            b.box((2.0, .8, .14), (6.05, -.4, 2.55), 'beton', sans='d')  # marquise de l'entrée
            b.box((.9, .1, .07), (6.05, -.45, 2.48), 'fenetre_chaude', True, sans='t')
            b.box((2.0, .8, .1), (6.05, -.4, 0), 'beton')
            b.texte('27', .26, (7.1, -.02, 1.75), 'blanc_sale', e=.05, saillie=.03)
            for i in range(1, 4):
                z = .28 + i * E - .15
                b.balcon(.35, 4.5, z, 1.05, ['brique', 'crepi_bleu', 'brique'][i - 1])
                b.balcon(7.9, 10.3, z, 1.05, ['crepi_bleu', 'brique', 'crepi_bleu'][i - 1])
            b.linge(.6, 2.6, .28 + 3 * E + 1.75, -.7)
            b.linge(8.1, 10.1, .28 + 2 * E + 1.75, -.7)
            b.parabole((4.2, -.75, .28 + 2 * E + .8), 10, .33)
            b.carton((3.4, -.5, .28 + 1 * E), .5, 10)
            b.tag(.5, .1, 3.6, 1.0, ['noir', 'violet', 'rose', 'bleu', 'jaune'])
            b.descente(7.4, ZT - .3)
        elif nom == 'droite':
            b.secours(3.0, 7.0, [2.75, 5.45, 8.15], 1.0)
            for x in (3.4, 3.8):  # échelle de sol relevée
                b.tube((x, -.7, 1.1), (x, -.7, 2.75), .025, 'noir', 3)
            for i in range(4):
                b.tube((3.4, -.7, 1.3 + i * .4), (3.8, -.7, 1.3 + i * .4), .02, 'noir', 3)
            b.box((.95, .06, 2.05), (5.0, -.03, 2.83), 'metal_fonce', sans='bd')
            b.descente(9.9, ZT - .3)
            b.clim_mur(8.0, 6.0)
            b.tag(6.2, .3, 3.2, .85, ['noir', 'vert', 'jaune'])
        elif nom == 'arriere':
            b.descente(10.2, ZT - .3)
            b.clim_mur(2.8, 4.1)
            b.clim_mur(8.0, 6.8)
            b.box((1.0, .06, 2.05), (5.95 - 2.95, -.03, .06), 'metal_fonce', sans='bd')
            b.tag(6.6, .15, 3.4, .8, ['noir', 'rouge', 'orange', 'blanc_sale'])
            b.linge(6.0, 9.6, 5.45, -.15)
        else:
            b.descente(.4, ZT - .3)
            b.tube((4.4, -.06, .3), (4.4, -.06, ZT), .045, 'jaune', 4)  # colonne de gaz
            b.clim_mur(6.3, 6.6)
            b.box((2.4, .05, 3.2), (5.95 - .2, -.025, 2.6), 'rouge_fonce', sans='bd')  # publicité peinte
            b.tache(5.75, 4.5, .7, .07, 'jaune', 8, sol=False)
            b.quad(4.8, 3.0, 6.7, 3.4, -.07, 'blanc_sale')
b.terrasse(X0, Y0, X1, Y1, ZT, H)
b.edicule((.6, 3.2, ZT), 2.6, 2.1, 1.7, 'crepi')
b.clim((-4.0, 3.6, ZT), 0, 1.5, 1.1, .85)
b.clim((-4.2, 1.8, ZT), 0, 1.3, 1.0, .75)
b.gaine([(-3.2, 1.8, ZT), (-1.0, 1.8, ZT), (-1.0, -.8, ZT)], .36)
b.cheminee((3.6, -3.2, ZT), 1.3, .55, 1.15, pots=3)
b.cheminee((-4.6, -2.9, ZT), .8, .55, 1.0)
b.lanterneau((1.4, -.6, ZT), 1.6, 1.6, .35, 'fenetre_chaude')
b.antenne((3.9, 4.6, ZT), 1.65, 20)
b.parabole((3.4, 1.4, ZT), 20)
b.tuyau((-2.4, 4.4, ZT), .8)
b.flaque(-2.6, -1.8, .9, ZT)
b.flaque(2.4, -2.4, .5, ZT)
b.cable((3.9, 4.6, ZT + 1.4), (3.6, -3.2, ZT + 1.2), .35, 6)
b.box((.55, .5, .4), (-.9, -3.3, ZT), 'rouge', rz=20)  # chaise longue et glacière
b.box((.6, 1.4, .25), (.1, -3.2, ZT), 'tissu_kaki', rz=-12)

b.bloc(-6, -6, 0, 6, 6, .05, 'beton')
b.bloc(-5.6, -5.8, .05, -1.4, -4.7, .1, 'vert_fonce')
for x in (-5.1, -4.2, -3.2, -2.2):
    b.buisson((x, -5.25, .08), .42, .5 + .15 * (int(-x) % 2))
b.poubelle((2.7, -5.0, .05), 4)
b.poubelle((3.35, -5.0, .05), -3, 'jaune')
b.poubelle((4.0, -5.05, .05), 7)
b.box((.5, .45, .35), (4.6, -5.3, .05), 'noir', rz=30)
b.carton((5.3, -3.6, .05), .55, 12)
b.objet('corps')
sortir('immeuble_a')
