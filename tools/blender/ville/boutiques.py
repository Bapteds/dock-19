"""Deux boutiques du Centre-ville, enseignes à symbole : chapeau (A), flacon (B)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402


def enseigne_ronde(b, x, z, y, dessin, tour='neon_or', r=.62):
    b.cyl(r, .1, (x, y - .1, z), 'noir', 10, 'y', bouts='')
    b.disque(x, z, r, y - .1, tour, True, n=10)
    b.disque(x, z, r * .86, y - .125, 'noir', n=10)
    dessin(b, x, z, y - .15)


def chapeau(b, x, z, y):
    b.forme([(x - .42, z - .2), (x + .42, z - .2), (x + .36, z - .1), (x - .36, z - .1)], y, 'neon_or', True)
    b.forme([(x - .22, z - .06), (x + .22, z - .06), (x + .2, z + .27), (x + .02, z + .21), (x - .2, z + .27)], y, 'neon_or', True)


def flacon(b, x, z, y):
    b.forme([(x - .2, z - .3), (x + .2, z - .3), (x + .24, z - .05), (x + .08, z + .1), (x - .08, z + .1), (x - .24, z - .05)], y, 'fenetre_froide', True)
    b.forme([(x - .1, z + .15), (x + .1, z + .15), (x + .1, z + .3), (x - .1, z + .3)], y, 'neon_or', True)


# --- boutique_a : pierre, store rayé, un étage ---
b = debut(210)
X0, Y0, X1, Y1, HR, H, ZT = -4.8, -3.2, 4.8, 3.8, 3.1, 5.5, 5.05
v1, p, v2 = (.5, .6, 3.3, 1.9), (4.2, 0, 1.2, 2.5), (5.8, .6, 3.3, 1.9)
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        if nom == 'avant':
            b.mur(L, HR, [v1, p, v2], 'ardoise', prof=.3, cadre='laiton')
            b.quad(0, HR, L, H, 0, 'pierre')
            for x, z, w, h in (v1, v2):
                b.quad(x, z, x + w, z + h, .3, 'fenetre_chaude', True)
                b.plat(x, 0, x + w, .3, z + .02, 'bois')
                for i in range(3):  # mannequins et paquets, en ombre
                    a = x + .55 + i * 1.05
                    if i == 1:
                        b.box((.5, .16, .4), (a, .17, z), 'rouge_fonce', sans='bd')
                        b.box((.3, .14, .25), (a, .17, z + .4), 'blanc_sale', sans='bd')
                    else:
                        b.forme([(a - .16, z), (a + .16, z), (a + .12, z + .5), (a + .22, z + .95), (a + .05, z + 1.1), (a - .05, z + 1.1), (a - .22, z + .95), (a - .12, z + .5)], .2, ['violet', '', 'crepi_bleu'][i])
                b.quad(x + w / 2 - .03, z, x + w / 2 + .03, z + h, .02, 'laiton')
            b.porte(p, 'bois_fonce', prof=.25, vitre='fenetre_chaude')
            b.auvent(.3, L - .3, HR - .12, .75, .55, ['rouge_fonce', 'blanc_sale'], .6, lambrequin=.2)
            b.box((L + .2, .16, .2), (L / 2, -.06, HR), 'blanc_sale', sans='d')
            for x, e in ((.9, None), (2.9, 'chaude'), (7.3, None)):
                b.fenetre_plate((x, HR + .55, 1.15, 1.35), e, tour='blanc_sale')
            enseigne_ronde(b, 5.6, 4.2, -.02, chapeau)
        else:
            b.pave([(0, 0, L, .8, 'beton'), (0, .8, L, H, 'pierre' if nom == 'droite' else 'crepi')], lambda x, z: (x, 0, z))
            b.box((L, .08, .16), (L / 2, -.04, HR), 'blanc_sale', sans='bdgr')
            for i in range(2):
                b.fenetre_plate((L * (i + .5) / 2 - .55, HR + .6, 1.1, 1.2), 'chaude' if (nom, i) == ('droite', 1) else 'store' if i else None, tour='blanc_sale')
            b.descente(.35, ZT)
        if nom == 'arriere':
            b.porte((3, 0, 1.0, 2.1), 'metal_fonce', prof=-.02)
            b.lampe_mur(3.5, 2.5)
            b.clim_mur(6, 1.8)
        b.box((L + .2, .16, .16), (L / 2, -.06, H - .3), 'blanc_sale', sans='bd')
b.terrasse(X0, Y0, X1, Y1, ZT, H, couv='blanc_sale')
b.clim((-3, 2, ZT), 0, 1.4, 1, .8)
b.cheminee((3.6, 2.6, ZT), .9, .55, .95, 'pierre', 2)
b.lanterneau((.6, .2, ZT), 1.8, 1.2, .3, 'fenetre_chaude')
b.flaque(-2, -1.4, .55, ZT)
b.bloc(-5, -4, 0, 5, Y0, .05, 'beton_clair')
for x in (-4.4, 4.4):
    b.box((.5, .45, .45), (x, -3.6, .05), 'ardoise', haut='bois_fonce')
    b.buisson((x, -3.6, .45), .25, .55)
b.objet('corps')
clan.empty('enseigne', (.8, Y0 - .3, 4.2))
clan.empty('neon', (0, Y0 - .6, 2.4))
sortir('boutique_a')

# --- boutique_b : étroite, vitrine d'angle à droite, filet cyan fin ---
b = debut(220)
X0, Y0, X1, Y1, HR, H, ZT = -3.8, -3.3, 3.8, 3.8, 3.1, 5.5, 5.05
vit, por, cote = (2.6, .6, 4.8, 1.95), (.7, 0, 1.2, 2.5), (.2, .6, 3.4, 1.95)
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    t = {'avant': [vit, por], 'droite': [cote]}.get(nom, [])
    with rep:
        b.mur(L, HR, t, 'noir' if t else 'crepi_bleu', prof=.3, socle='ardoise', hsocle=.45, cadre='laiton')
        b.quad(0, HR, L, H, 0, 'crepi_bleu')
        for x, z, w, h in [q for q in t if q is not por]:
            b.quad(x, z, x + w, z + h, .3, 'fenetre_froide', True)
            for k in (.42, .95):  # étagères et flacons
                b.box((w, .16, .05), (x + w / 2, .2, z + k), 'laiton', sans='bd')
                for i in range(int(w / .55)):
                    a = x + .3 + i * .55
                    hh = b.r.uniform(.18, .32)
                    b.box((.2, .1, hh), (a, .2, z + k + .05), b.r.choice(['violet', 'petrole', 'laiton', 'bleu_fonce', 'rouge_fonce']), sans='bdt')
            for i in range(3):
                a = x + .03 + (w - .06) * i / 2
                b.box((.07, .06, h), (a, .02, z), 'laiton', sans='bdt')
        if nom == 'avant':
            b.porte(por, 'bleu_fonce', prof=.25, vitre='fenetre_froide')
            enseigne_ronde(b, 1.3, 4.25, -.02, flacon)
            for x, e in ((2.9, None), (5.2, 'chaude')):
                b.fenetre_plate((x, HR + .6, 1.2, 1.3), e, tour='laiton')
        elif nom == 'droite':
            for x, e in ((.9, None), (4.4, 'store')):
                b.fenetre_plate((x, HR + .6, 1.2, 1.3), e, tour='laiton')
            b.descente(6.7, ZT)
        else:
            b.fenetre_plate((2.6, HR + .6, 1.2, 1.2), 'chaude' if nom == 'gauche' else None)
            b.usure(2, L, .9, 2.8, [(2.4, 0, 1.6, 2.4)], ['beton', 'crepi'])
            b.descente(.35, ZT)
        if nom == 'arriere':
            b.porte((2.8, 0, 1.0, 2.1), 'metal_fonce', prof=-.02)
            b.lampe_mur(3.3, 2.5)
        if t:  # bandeau et filet cyan
            b.box((L + .1, .12, .34), (L / 2, -.05, 2.72), 'noir', sans='d')
            b.box((L + .16, .04, .04), (L / 2, -.13, 2.86), 'neon_cyan', True, sans='d')
        b.box((L + .2, .16, .16), (L / 2, -.06, H - .3), 'laiton' if t else 'gris', sans='bd')
b.terrasse(X0, Y0, X1, Y1, ZT, H)
b.clim((-1.8, 2, ZT), 0, 1.4, 1, .8)
b.edicule((2.0, 2.2, ZT), 1.9, 1.7, 1.2, 'crepi_bleu')
b.tuyau((-2.6, -1.8, ZT), .7)
b.flaque(.6, -1.2, .5, ZT)
b.bloc(-4, -4, 0, 4, Y0, .05, 'beton_clair')
b.box((.9, .45, .4), (-1.0, -3.68, .05), 'ardoise', haut='bois_fonce')
b.buisson((-1.0, -3.68, .4), .27, .5)
b.objet('corps')
clan.empty('enseigne', (X0 + 1.3, Y0 - .3, 4.25))
clan.empty('neon', (1.2, Y0 - .4, 2.88))
sortir('boutique_b')
