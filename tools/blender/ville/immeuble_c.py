"""Immeuble bourgeois : 5 étages dont un mansardé, deux balcons filants, commerce éclairé."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(130)
X0, Y0, X1, Y1, HR, E, HC, HT = -6.6, -4.9, 6.6, 5.7, 4.1, 2.62, 14.6, 17.3


def fen(x, z, w, h, detail):
    """Porte-fenêtre à persiennes : économe, tout en aplats."""
    k = b.r.random()
    on = k < .24
    if detail:
        b.box((w + .3, .08, h + .24), (x + w / 2, -.04, z - .04), 'blanc_sale', sans='bd')
    b.quad(x, z, x + w, z + h, -.1 if detail else -.02, 'fenetre_chaude' if on else 'verre', on)
    y = -.12 if detail else -.04
    if on and k < .14:
        b.quad(x, z, x + w * .3, z + h, y, 'tissu_beige')
        b.quad(x + w * .7, z, x + w, z + h, y, 'tissu_beige')
    elif k > .8:
        b.quad(x, z, x + w, z + h, y, 'ardoise')
        for i in range(1, 4):
            b.quad(x, z + h * i / 4, x + w, z + h * i / 4 + .05, y - .02, 'gris_fonce')
        return
    b.quad(x + w / 2 - .035, z, x + w / 2 + .035, z + h, y - .02, 'blanc_sale')
    b.quad(x, z + h * .7, x + w, z + h * .7 + .06, y - .02, 'blanc_sale')


def garde_corps(x0, x1, z, prof=.6):
    """Balcon filant de fonte."""
    L = x1 - x0
    b.box((L, prof, .16), ((x0 + x1) / 2, -prof / 2, z), 'beton_clair', sans='d')
    pts = [(x0 + .05, -.03, z + .16), (x0 + .05, -prof + .05, z + .16)]
    n = round(L / 1.1)
    pts += [(x0 + .05 + (L - .1) * i / n, -prof + .05, z + .16) for i in range(1, n + 1)] + [(x1 - .05, -.03, z + .16)]
    b.rampe(pts, .85, 'noir', r=.03, bouts=False)
    b.quad(x0 + .1, z + .3, x1 - .1, z + .52, -prof + .04, 'noir')


for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        b.pave([(0, 0, L, .5, 'beton'), (0, .5, L, HR, 'crepi' if nom != 'avant' else 'noir'), (0, HR, L, HC, 'pierre')], lambda x, z: (x, 0, z))
        b.box((L + .24, .14, .3), (L / 2, -.05, HR), 'blanc_sale', sans='d')
        b.box((L + .16, .1, .16), (L / 2, -.04, HR + 3 * E), 'blanc_sale', sans='bd')
        b.box((L + .5, .3, .34), (L / 2, -.1, HC - .3), 'blanc_sale', sans='d')
        n = {'avant': 5, 'arriere': 4}.get(nom, 3)
        for e in range(4):
            z = HR + .42 + e * E
            for i in range(n):
                w = 1.15
                x = L * (i + .5) / n - w / 2
                fen(x, z, w, 1.85 if nom == 'avant' else 1.55, nom in ('avant', 'droite', 'gauche') and (nom == 'avant' or e < 4))
                if nom == 'avant' and e in (1, 2):
                    b.box((1.4, .05, .06), (x + w / 2, -.2, z + .72), 'noir', sans='')
                    b.quad(x - .08, z - .02, x + w + .08, z + .6, -.19, 'noir')
                    b.quad(x + .02, z + .1, x + w - .02, z + .5, -.2, 'verre')
        if nom == 'avant':
            garde_corps(.3, L - .3, HR + .3)
            garde_corps(.3, L - .3, HR + .24 + 3 * E)
            # commerce : devanture noire, vitrines chaudes, store
            for x, w in ((.5, 4.0), (6.0, 3.2)):
                b.quad(x, .7, x + w, 2.9, -.02, 'fenetre_chaude', True)
                b.quad(x, .7, x + w, 1.05, -.035, 'bois_fonce')
                for i in range(4):
                    a = x + .3 + i * (w - .5) / 4
                    b.quad(a, 1.05, a + .45, 1.35 + .25 * (i % 3), -.035, ['rouge_fonce', 'ardoise', 'crepi', 'petrole'][i])
                for i in range(4):
                    a = x + w * i / 3
                    b.quad(a - .04, .7, a + .04, 2.9, -.055, 'laiton')
                b.quad(x, 2.35, x + w, 2.42, -.055, 'laiton')
            b.quad(4.75, .05, 5.75, 2.9, -.02, 'bois_fonce')
            b.quad(4.9, .9, 5.6, 2.7, -.04, 'fenetre_chaude', True)
            b.auvent(.4, 9.3, 3.75, .75, .5, ['rouge_fonce'], 2.3, y=-.02, lambrequin=.22)
            b.box((9.0, .06, .05), (4.85, -.04, 3.84), 'neon_or', True, sans='d')
            # entrée de l'immeuble
            b.quad(9.8, 0, L - .1, HR, -.02, 'pierre')
            b.quad(10.4, .05, 11.9, 2.9, -.04, 'bleu_fonce')
            b.quad(11.12, .05, 11.18, 2.9, -.055, 'noir')
            b.forme([(10.4, 2.95), (11.9, 2.95), (11.6, 3.45), (11.15, 3.6), (10.7, 3.45)], -.04, 'fenetre_chaude', True)
            for x in (10.15, 12.15):
                b.box((.16, .16, .36), (x, -.12, 2.5), 'neon_or', True, sans='d')
                b.box((.22, .22, .06), (x, -.12, 2.86), 'noir', sans='d')
        else:
            for i in range(2):
                x = L * (i + .5) / 2 - .8
                b.box((1.9, .08, 1.9), (x + .8, -.04, 1.35), 'blanc_sale', sans='bd')
                b.quad(x, 1.5, x + 1.6, 3.1, -.1, 'verre')
                b.barreaux((x, 1.5, 1.6, 1.6), 4, y=-.13)
            b.descente(.35, HC - .3)
        if nom == 'arriere':
            b.porte((L / 2 - .5, 0, 1, 2.2), 'metal_fonce', prof=-.02)
# --- comble mansardé ---
r = 1.35
c0 = [(X0, Y0), (X1, Y0), (X1, Y1), (X0, Y1)]
c1 = [(X0 + r, Y0 + r), (X1 - r, Y0 + r), (X1 - r, Y1 - r), (X0 + r, Y1 - r)]
ZM = HC + .04
b.plat(X0 - .2, Y0 - .2, X1 + .2, Y1 + .2, ZM, 'metal_fonce')
for i in range(4):
    j = (i + 1) % 4
    b.face([(*c0[i], ZM), (*c0[j], ZM), (*c1[j], HT), (*c1[i], HT)], 'ardoise')
b.bloc(X0 + r - .1, Y0 + r - .1, HT, X1 - r + .1, Y1 - r + .1, HT + .14, 'metal_fonce', haut='gris_nuit')
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):  # lucarnes
    with rep:
        n = {'avant': 5, 'arriere': 3}.get(nom, 3)
        for i in range(n):
            x = L * (i + .5) / n if nom in ('avant',) else L * (i + 1) / (n + 1)
            on = b.r.random() < .3
            b.bloc(x - .6, .25, ZM, x + .6, 1.5, ZM + 1.75, 'pierre', sans='bdt')
            b.quad(x - .42, ZM + .25, x + .42, ZM + 1.55, .23, 'fenetre_chaude' if on else 'verre', on)
            b.quad(x - .03, ZM + .25, x + .03, ZM + 1.55, .21, 'blanc_sale')
            b.face([(x - .72, .12, ZM + 1.72), (x, .12, ZM + 2.15), (x, 1.7, ZM + 2.15), (x - .72, 1.7, ZM + 1.72)], 'gris_fonce')
            b.face([(x, .12, ZM + 2.15), (x + .72, .12, ZM + 1.72), (x + .72, 1.7, ZM + 1.72), (x, 1.7, ZM + 2.15)], 'gris_fonce')
            b.forme([(x - .72, ZM + 1.72), (x + .72, ZM + 1.72), (x, ZM + 2.15)], .13, 'blanc_sale')
b.cheminee((-3.6, 2.6, HT + .1), 1.6, .6, 1.0, 'pierre', 3)
b.cheminee((3.6, 2.6, HT + .1), 1.6, .6, 1.0, 'pierre', 3)
b.lanterneau((0, .2, HT + .14), 1.6, 1.2, .25, 'fenetre_chaude')
b.bloc(-7, -6, 0, 7, 6, .05, 'beton_clair')
for x in (-6.2, 2.6):
    b.box((.6, .5, .5), (x, -5.45, .05), 'ardoise', haut='bois_fonce')
    b.buisson((x, -5.45, .5), .28, .6)
b.objet('corps')
clan.empty('neon', (-1.7, Y0 - .4, 3.2))
sortir('immeuble_c')
