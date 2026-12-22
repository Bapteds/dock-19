"""Business salle de jeux : façade noire aveugle, porte étroite, deux dés géants, filet violet."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(333)
X0, Y0, X1, Y1, H, ZT = -5.8, -4.0, 5.8, 4.85, 4.0, 3.5
VI = 'neon_violet'
PTS = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, -1), (-1, 1), (1, 1)], 5: [(-1, -1), (1, -1), (-1, 1), (1, 1), (0, 0)], 6: [(-1, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (1, 1)]}


def de(c, a, rz, ry, faces):
    """Dé géant : `faces` = (avant, droite, dessus, gauche)."""
    h = a / 2
    with b.at(c, rz, 0, ry):
        b.box((a, a, a), (0, 0, -h), 'blanc_sale', sans='')
        for n, (rot, kx) in zip(faces, (((0, 0), 0), ((90, 0), 0), ((0, -90), 0), ((270, 0), 0))):
            with b.at((0, 0, 0), rot[0], rot[1]):
                for x, z in PTS[n]:
                    b.disque(x * a * .27, z * a * .27, a * .115, -h - .02, 'neon_vert', True, n=6)


por = (5.2, 0, 1.2, 2.4)
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        t = {'avant': [por], 'droite': [(6.2, 2.1, 1.4, .7)], 'gauche': [(1.4, 2.1, 1.4, .7)], 'arriere': [(3, 2.1, 1.4, .7), (6.4, 0, 1.1, 2.15)]}[nom]
        b.mur(L, H, t, 'noir' if nom in ('avant',) else 'gris_nuit', prof=.4 if nom == 'avant' else .14, socle='ardoise', hsocle=.5, cadre='violet' if nom == 'avant' else 'gris_fonce')
        if nom == 'avant':
            b.porte(por, 'violet', prof=.38)
            b.quad(por[0] + .35, 1.55, por[0] + .85, 1.72, .33, 'fenetre_chaude', True)  # judas
            # panneaux aveugles en relief
            for x, w in ((.4, 2.1), (2.7, 2.1), (6.8, 2.1), (9.1, 2.1)):
                b.box((w, .08, 2.3), (x + w / 2, -.04, .65), 'gris_nuit', sans='bd')
                b.forme([(x + w / 2, .95), (x + w - .5, 1.8), (x + w / 2, 2.65), (x + .5, 1.8)], -.095, 'noir')
            # filet violet : encadrement de porte et corniche
            for x in (por[0] - .1, por[0] + por[2] + .1):
                b.box((.07, .07, 2.55), (x, -.06, 0), VI, True, sans='bd')
            b.box((1.47, .07, .07), (5.8, -.06, 2.52), VI, True, sans='d')
            b.box((L + .1, .07, .07), (L / 2, -.06, H - .16), VI, True, sans='d')
            b.box((L + .1, .05, .05), (L / 2, -.05, 3.08), VI, True, sans='d')
            b.texte('LE DOUBLE SIX', .46, (8.55, -.03, 3.26), 'neon_or', True, e=.08, saillie=.07, l=.5)
            b.box((2.2, 1.0, .12), (5.8, -.5, 2.72), 'noir', sans='d')
            b.box((1.9, .7, .04), (5.8, -.5, 2.69), 'fenetre_chaude', True, sans='tdgrf')
            for x in (4.8, 6.8):
                b.tube((x, 0, 3.4), (x, -.95, 2.84), .025, 'metal', 3)
        else:
            for q in t:
                if q[1]:
                    b.fenetre(q, 'volet', cadre='metal_fonce')
                    b.barreaux(q, 4)
                else:
                    b.porte(q, 'metal_fonce')
                    b.lampe_mur(q[0] + .55, 2.55)
            b.box((L, .07, .14), (L / 2, -.035, 3.1), 'gris_fonce', sans='bdgr')
            b.descente(.35, ZT)
        if nom == 'droite':
            # carte peinte : pique
            b.box((1.9, .05, 2.3), (3.2, -.025, .55), 'blanc_sale', sans='bd')
            b.forme([(2.55, 1.45), (3.1, 1.3), (3.0, .95), (3.4, .95), (3.3, 1.3), (3.85, 1.45), (3.2, 2.45)], -.065, 'noir')
            b.box((L + .05, .07, .07), (L / 2, -.06, H - .16), VI, True, sans='d')
        elif nom == 'arriere':
            b.clim_mur(9, 1.6)
            b.coffret(5.4, 1.0, cable=1.5)
            b.tag(8.2, .1, 2.8, 1.2, ['noir', 'violet', 'gris_clair', 'crepi_bleu'])
        elif nom == 'gauche':
            b.usure(3, L, .8, 2.9, t, ['gris_fonce', 'ardoise'])
            b.gaine([(5.6, -.1, .6), (5.6, -.1, 3.4)], .2)
b.terrasse(X0, Y0, X1, Y1, ZT, H, inter='gris_fonce', couv='gris')
# deux dés sur le toit, au bord de la façade
b.box((4.4, 1.9, .3), (-2.6, -2.55, ZT), 'metal_fonce', haut='noir')
de((-3.55, -2.55, ZT + .3 + .8), 1.55, -14, 0, (5, 3, 6, 2))
de((-1.6, -2.5, ZT + .3 + .72), 1.4, 24, 0, (6, 4, 5, 1))
b.clim((-3.8, 2.8, ZT), 0, 1.6, 1.1, .85)
b.gaine([(-2.9, 2.8, ZT), (.4, 2.8, ZT), (.4, 1.0, ZT)], .38)
b.edicule((3.6, 2.9, ZT), 2.2, 1.8, 1.5, 'gris_nuit')
b.lanterneau((2.8, -1.2, ZT), 1.8, 1.2, .3)
b.tuyau((-.8, .6, ZT), .8, .14)
b.flaque(-3.2, .6, .7, ZT)
# --- entrée : tapis, cordon ---
b.bloc(-6, -5, 0, 6, Y0, .04, 'gris_fonce')
b.plat(-.75, -4.95, .75, Y0, .06, 'violet')
for x in (-1.0, 1.0):
    for y in (-4.25, -4.8):
        b.cyl(.045, .9, (x, y, .04), 'laiton', 5)
        b.cyl(.13, .05, (x, y, .04), 'laiton', 6)
    b.tube((x, -4.25, .82), (x, -4.8, .82), .035, 'rouge_fonce', 3)
b.box((.5, .5, .5), (-5.4, -4.5, .04), 'noir', haut='bois_fonce')
b.buisson((-5.4, -4.5, .5), .27, .6)
b.poubelle((5.3, -4.45, .04), 5, 'gris_fonce')
b.objet('corps')
clan.empty('enseigne', (-2.6, -4.2, 4.6))
clan.empty('neon', (0, Y0 - .5, 2.6))
sortir('salle_jeux')
