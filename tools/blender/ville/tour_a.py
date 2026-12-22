"""Tour « Vesper » : prisme vitré, 4 nervures de pierre en façade, enseigne verticale, hall éclairé."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(101)
X0, Y0, X1, Y1, HR, HT, HA = -6.5, -6.0, 6.5, 6.6, 4.4, 24.4, 25.3
zs = [HR + .5 + i * (HT - HR - .5) / 7 for i in range(8)]
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        b.pave([(0, HR, L, HA, 'gris_nuit')], lambda x, z: (x, 0, z))
        b.mur_rideau(L, zs, 7 if nom == 'avant' else 6, allume=.2)
        for z in zs[1:-1]:
            b.box((L, .1, .22), (L / 2, -.05, z - .06), 'gris_fonce', sans='bdgr')
        b.box((L + .3, .2, .55), (L / 2, -.05, HR), 'pierre', sans='d')
        b.box((L + .16, .12, .5), (L / 2, -.04, HA - .5), 'pierre', sans='bd')
        # rez-de-chaussée
        if nom == 'avant':
            b.pave([(0, 0, L, HR, 'ardoise')], lambda x, z: (x, 0, z))
            b.quad(.7, .25, L - .7, 3.7, -.02, 'fenetre_chaude', True)
            b.quad(.7, .25, L - .7, .9, -.035, 'crepi')  # banque d'accueil et plantes, en ombre
            for x, w, h in ((2.0, 1.6, .55), (9.6, 1.8, .5)):
                b.quad(x, .9, x + w, .9 + h, -.035, 'bois_fonce')
            for x in (4.0, 8.9):
                b.forme([(x - .1, .9), (x + .1, .9), (x + .4, 2.1), (x, 2.5), (x - .4, 2.0)], -.035, 'vert_fonce')
            for i in range(9):
                x = .7 + (L - 1.4) * i / 8
                b.quad(x - .05, .25, x + .05, 3.7, -.05, 'noir')
            b.quad(.7, 2.75, L - .7, 2.85, -.05, 'noir')
            # porte à tambour
            b.cyl(1.0, 2.75, (L / 2, -.35, 0), 'noir', 8, bouts='t')
            for a in (-45, 0, 45):
                with b.at((L / 2, -.35, 0), a):
                    b.quad(-.3, .15, .3, 2.45, -.94, 'fenetre_chaude', True)
            b.box((4.2, .85, .2), (L / 2, -.42, 3.0), 'laiton', sans='d')
            b.box((3.8, .6, .05), (L / 2, -.42, 2.96), 'neon_or', True, sans='td')
        else:
            b.pave([(0, 0, L, HR, 'ardoise')], lambda x, z: (x, 0, z))
            for i in range(3):
                x = .8 + i * (L - 1.2) / 3
                w = (L - 1.2) / 3 - .5
                if nom == 'arriere' and i == 1:
                    b.rideau((x, 0, w, 3.0), prof=-.02)
                    continue
                on = nom != 'arriere' and i == 0
                b.quad(x, .6, x + w, 3.6, -.02, 'fenetre_chaude' if on else 'verre', on)
                b.quad(x + w / 2 - .05, .6, x + w / 2 + .05, 3.6, -.04, 'noir')
                if on:
                    b.quad(x, 2.6, x + w, 3.6, -.055, 'tissu_beige')
        n = 4 if nom == 'avant' else 2
        for i in range(n):  # nervures de pierre du sol au toit
            x = (.35 + (L - .7) * i / 3) if n == 4 else (.2, L - .2)[i]
            b.box((.5, .42 if n == 4 else .2, HA + .25), (x, -.2 if n == 4 else -.09, 0), 'pierre', sans='bd')
        if nom == 'avant':  # enseigne verticale entre deux nervures
            x = .35 + (L - .7) * 2.5 / 3
            b.box((1.75, .3, 10.4), (x, -.32, 5.4), 'noir', sans='')
            for k in (-.84, .84):
                b.box((.07, .07, 10.2), (x + k, -.5, 5.5), 'neon_or', True, sans='bd')
            for i, c in enumerate('VESPER'):
                b.texte(c, 1.2, (x, -.47, 14.25 - i * 1.66), 'neon_or', True, e=.21, saillie=.1, l=.72)
b.terrasse(X0, Y0, X1, Y1, HT, HA, inter='gris_fonce', couv='pierre')
b.box((4.6, 3.6, 1.2), (0, 2.0, HT), 'gris_fonce', haut='gris_nuit')
b.clim((-1.0, 2.0, HT + 1.2), 0, 1.4, 1.1, .3)
b.clim((-4.2, -1.8, HT), 0, 1.8, 1.4, .9)
b.clim((-2.0, -1.8, HT), 0, 1.8, 1.4, .9)
b.flaque(2.4, -3, .9, HT)
b.tuyau((4.5, .2, HT), .8, .16)
# parvis
b.bloc(-7, -7, 0, 7, 7, .05, 'beton_clair')
b.plat(-2, -7, 2, Y0, .07, 'gris_fonce')
for x in (-5.6, 5.6):
    b.box((1.5, .55, .5), (x, -6.68, .05), 'ardoise', haut='bois_fonce')
    for k in (-.4, .4):
        b.buisson((x + k, -6.68, .5), .3, .55)
b.objet('corps')
clan.empty('neon', (X0 + .35 + 12.3 * 2.5 / 3, Y0 - .6, 10.6))
sortir('tour_a')
