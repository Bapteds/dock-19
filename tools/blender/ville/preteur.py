"""Business prêteur sur gages : grilles, vitrines pleines, trois boules dorées en drapeau."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(301)
X0, Y0, X1, Y1, H, ZT = -5.8, -4.0, 5.8, 4.85, 4.3, 3.8
v1, p, v2 = (.6, .8, 3.9, 1.75), (5.1, 0, 1.3, 2.4), (7.0, .8, 3.9, 1.75)


def bric(b, x, z, i):
    """Objets gagés, simples et reconnaissables."""
    if i == 0:  # guitare
        b.forme([(x - .2, z + .05), (x + .2, z + .05), (x + .22, z + .3), (x + .1, z + .42), (x + .15, z + .6), (x - .15, z + .6), (x - .1, z + .42), (x - .22, z + .3)], .18, 'bois_clair')
        b.quad(x - .03, z + .5, x + .03, z + 1.15, .16, 'bois_fonce')
        b.disque(x, z + .36, .07, .16, 'noir', n=6)
    elif i == 1:  # téléviseur
        b.box((.72, .2, .55), (x, .18, z), 'gris_fonce', sans='bd')
        b.quad(x - .28, z + .08, x + .18, z + .46, .07, 'ecran', True)
    elif i == 2:  # horloge
        b.box((.4, .18, .85), (x, .18, z), 'bois_fonce', sans='bd')
        b.disque(x, z + .6, .14, .08, 'blanc_sale', n=8)
    elif i == 3:  # radio et mallette
        b.box((.6, .2, .32), (x, .18, z), 'cuir', sans='bd')
        b.box((.4, .16, .24), (x, .18, z + .32), 'metal', sans='bd')
        b.disque(x - .1, z + .44, .07, .09, 'noir', n=6)
    else:  # vase
        b.forme([(x - .1, z), (x + .1, z), (x + .2, z + .3), (x + .08, z + .55), (x - .08, z + .55), (x - .2, z + .3)], .18, 'crepi_bleu')


for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        if nom == 'avant':
            b.mur(L, H, [v1, p, v2], 'vert_fonce', prof=.32, socle='bois_fonce', hsocle=.6, cadre='laiton')
            for k, (x, z, w, h) in enumerate((v1, v2)):
                b.quad(x, z, x + w, z + h, .32, 'fenetre_chaude', True)
                b.plat(x, 0, x + w, .32, z + .02, 'rouge_fonce')
                for i in range(4):
                    bric(b, x + .5 + i * .97, z + .02, (i + 2 * k) % 5)
                b.quad(x, z + 1.22, x + w, z + 1.27, .2, 'bois_fonce')
                b.barreaux((x, z, w, h), 9, y=-.05)
                b.box((w + .24, .1, .1), (x + w / 2, -.04, z - .1), 'laiton', sans='d')
            b.porte(p, 'bois_fonce', prof=.26, vitre='fenetre_chaude')
            b.barreaux((p[0] + .2, 1.1, p[2] - .4, 1.1), 3, y=.18)
            b.box((L + .1, .16, .8), (L / 2, -.05, 2.85), 'bois_fonce', sans='bd', haut='laiton')
            for z in (2.87, 3.55):
                b.box((L - .2, .05, .05), (L / 2, -.15, z), 'laiton', sans='d')
            b.texte('PRETEUR', .46, (2.5, -.14, 3.0), 'neon_or', True, e=.08, saillie=.07)
            b.texte('OR  GAGES', .34, (8.6, -.14, 3.06), 'blanc_sale', e=.06, saillie=.012)
            for x in (.2, 11.4):
                b.lampe_mur(x + (.35 if x < 1 else -.35), 2.7)
            # trois boules en drapeau, au-dessus de la porte
            b.tube((5.75, 0, 4.15), (5.75, -.85, 4.15), .05, 'noir', 4, bouts=True)
            b.tube((5.75, 0, 3.7), (5.75, -.6, 4.12), .03, 'noir', 3)
            b.box((1.0, .06, .06), (5.75, -.7, 4.12), 'noir', sans='')
            for dx, z in ((-.42, 3.82), (.42, 3.82), (0, 3.42)):
                b.tube((5.75 + dx, -.7, 4.12), (5.75 + dx, -.7, z), .02, 'noir', 3)
                b.boule((5.75 + dx, -.7, z), .27, 'neon_or', True)
        else:
            t = {'droite': [((1.4, 1.9, 1.5, .9), 'chaude'), ((5.6, 1.9, 1.5, .9), None)], 'gauche': [((2, 1.9, 1.5, .9), None), ((5.4, 1.9, 1.5, .9), 'planches')], 'arriere': [((1, 1.9, 1.5, .9), None), ((8.6, 1.9, 1.5, .9), None)]}[nom]
            b.mur(L, H, [q for q, _ in t], 'brique_fonce', socle='gris_fonce', hsocle=.8)
            for q, e in t:
                b.fenetre(q, e, cadre='metal_fonce')
                b.barreaux(q, 5)
            b.usure(3, L, .9, 3.4, [q for q, _ in t] + [(4.9, 0, 1.6, 2.6)], ['brique', 'beton', 'crepi'])
            b.box((L, .08, .16), (L / 2, -.04, 3.5), 'gris', sans='bdgr')
            b.descente(.35, ZT)
        if nom == 'arriere':
            b.porte((5.2, 0, 1.1, 2.15), 'metal_fonce', prof=-.02)
            b.lampe_mur(5.75, 2.5)
            b.clim_mur(3.6, 2.4)
            b.coffret(7.3, 1.0, cable=1.6)
        elif nom == 'droite':
            b.box((2.4, .05, 1.5), (4.3, -.025, 1.0), 'vert_fonce', sans='bd')  # réclame peinte
            for dx, z in ((-.4, 1.95), (.4, 1.95), (0, 1.4)):
                b.disque(4.3 + dx, z, .26, -.065, 'laiton', n=8)
b.terrasse(X0, Y0, X1, Y1, ZT, H)
b.clim((-3.6, 2.6, ZT), 0, 1.5, 1.1, .8)
b.gaine([(-3.6, 1.7, ZT), (-3.6, -.6, ZT), (-1.2, -.6, ZT)], .34)
b.lanterneau((1.6, .4, ZT), 2, 1.3, .3, 'fenetre_chaude')
b.edicule((3.9, 2.8, ZT), 2.1, 1.8, 1.1, 'brique_fonce')
b.antenne((-4.9, -2.6, ZT), 1.1, 15)
b.tuyau((.2, 3.2, ZT), .7)
b.flaque(3.6, -2.0, .6, ZT)
b.carton((-1.2, 2.9, ZT), .5, 15)
b.bloc(-6, -5, 0, 6, Y0, .04, 'gris')
b.plat(-.8, -4.7, .8, Y0 - .05, .06, 'vert_fonce')
b.box((.6, .5, .55), (-5.2, -4.5, .04), 'bois', haut='bois_clair')
b.tonneau((-4.5, -4.4, .04), 'bois', .28, .8)
b.poubelle((5.2, -4.4, .04), 6)
with b.at((2.0, -4.55, .04), 8):  # chevalet
    b.box((.6, .06, .9), (0, 0, 0), 'noir', sans='', rx=-10)
    b.quad(-.2, .35, .2, .42, -.05, 'blanc_sale')
    b.quad(-.2, .55, .2, .62, -.02, 'blanc_sale')
b.objet('corps')
clan.empty('enseigne', (X0 + 5.75, Y0 - .7, 3.7))
clan.empty('neon', (X0 + 2.5, Y0 - .4, 3.2))
sortir('preteur')
