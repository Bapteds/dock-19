"""Tour « Altona » : deux volumes décalés, couronne violette, antenne à feu rouge."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(118)
V = [(-7.6, -5.2, 1.4, 6.6, 21.6, 6), (.2, -6.2, 7.6, 5.4, 28.4, 8)]
HR = 4.6
for v, (x0, y0, x1, y1, h, etages) in enumerate(V):
    zs = [HR + .4 + i * (h - 1.2 - HR) / etages for i in range(etages + 1)]
    for nom, L, rep in b.mur4(x0, y0, x1, y1):
        with rep:
            b.quad(0, 0, L, h, 0, 'gris_nuit')
            # côté caché par l'autre volume : rien au-dessous de son toit
            cache = v == 0 and nom == 'droite'
            if not cache:
                bas = [z for z in zs if z > 21.7] if v == 1 and nom == 'gauche' else zs
                b.mur_rideau(L, bas, 5 if v == 0 else (4 if nom in ('avant', 'arriere') else 6), allume=.17, couleurs=('verre', 'verre_clair', 'verre', 'verre_clair'))
                for i in range(2 if v == 0 else 3):
                    x = L * i / (1 if v == 0 else 2)
                    b.box((.32, .2, h - HR), (min(max(x, .1), L - .1), -.1, HR), 'gris_fonce', sans='bd')
                b.box((L + .2, .16, .4), (L / 2, -.06, HR), 'metal', sans='d')
            if nom == 'avant':
                b.quad(.4, .3, L - .4, 3.9, -.02, 'fenetre_chaude' if v == 1 else 'fenetre_froide', True)
                for i in range(6):
                    x = .4 + (L - .8) * i / 5
                    b.quad(x - .06, .3, x + .06, 3.9, -.04, 'noir')
                b.quad(.4, .3, L - .4, 1.0, -.055, 'ardoise')
                b.quad(.4, 3.0, L - .4, 3.12, -.055, 'noir')
                if v == 1:  # entrée
                    b.quad(L / 2 - 1.1, .05, L / 2 + 1.1, 2.9, -.07, 'noir')
                    for k in (-1, 0):
                        b.quad(L / 2 + k + .06, .15, L / 2 + k + .94, 2.75, -.085, 'fenetre_chaude', True)
                    b.box((3.4, .7, .18), (L / 2, -.35, 3.15), 'metal', sans='d')
                else:  # vitrine d'agence : silhouettes de mobilier
                    for x in (1.4, 4.2, 6.6):
                        b.quad(x, 1.0, x + 1.1, 1.7, -.055, 'gris_fonce')
            elif not cache:
                for i in range(3):
                    x = .7 + i * (L - 1) / 3
                    w = (L - 1) / 3 - .5
                    b.quad(x, .8, x + w, 3.7, -.02, 'verre')
                    b.quad(x, 2.6, x + w, 2.72, -.04, 'gris_fonce')
# toit bas
x0, y0, x1, y1, h, _e = V[0]
b.terrasse(x0, y0, x1, y1, h - .7, h, inter='gris_fonce', couv='metal')
b.clim((-5.4, 3.6, h - .7), 0, 2, 1.5, 1)
b.clim((-3.0, 3.6, h - .7), 0, 2, 1.5, 1)
b.lanterneau((-4, -1.6, h - .7), 2.6, 1.6, .35)
b.flaque(-1.6, .6, .8, h - .7)
# couronne et toit haut
x0, y0, x1, y1, h, _e = V[1]
b.terrasse(x0, y0, x1, y1, h - .7, h, inter='gris_fonce', couv='metal')
for nom, L, rep in b.mur4(x0, y0, x1, y1):
    with rep:
        b.box((L + .1, .1, .22), (L / 2, -.02, h - .42), 'neon_violet', True, sans='d')
b.box((4.4, 5.2, 1.5), (3.9, .4, h - .7), 'gris_fonce', haut='gris_nuit')
b.box((4.5, 5.3, .12), (3.9, .4, h + .35), 'neon_violet', True, sans='bt')
b.clim((3.2, -.8, h + .8), 0, 1.6, 1.2, .5)
# antenne haubanée
ZA = h + .8
b.tube((4.6, 1.6, ZA), (4.6, 1.6, 31.2), .12, 'metal', 5)
b.tube((4.6, 1.6, 31.2), (4.6, 1.6, 32.1), .05, 'acier', 4)
for z in (29.9, 30.6):
    b.box((.9, .08, .08), (4.6, 1.6, z), 'acier')
for dx, dy in ((1.2, 1.2), (-1.4, 1.0), (0, -1.6)):
    b.tube((4.6 + dx, 1.6 + dy, ZA), (4.6, 1.6, 30.9), .02, 'noir', 3)
b.box((.26, .26, .28), (4.6, 1.6, 32.1), 'neon_rouge', True, sans='b')
# panneau lumineux au-dessus de l'entrée du volume haut
with b.at((x0, y0, 0)):
    b.box((6.6, .22, 1.7), (3.7, -.2, 5.35), 'noir', sans='')
    b.texte('ALTONA', 1.05, (3.7, -.31, 5.68), 'neon_or', True, e=.19, saillie=.1)
    for z in (5.4, 6.93):
        b.box((6.4, .05, .06), (3.7, -.33, z), 'neon_violet', True, sans='d')
b.bloc(-8, -7, 0, 8, 7, .05, 'gris_clair')
b.bloc(-7.6, -6.7, .05, -.6, -5.7, .5, 'ardoise', haut='bois_fonce')
for i in range(5):
    b.buisson((-6.8 + i * 1.35, -6.2, .45), .42, .6 + .12 * (i % 2))
b.objet('corps')
clan.empty('neon', (3.9, y0 - .5, 6.2))
sortir('tour_b')
