"""Bijouterie « Maison Orsel » : intérieur ouvert, façade noire et laiton, vitrines blanc froid, toit séparé."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import B, clan, debut, sortir  # noqa: E402
import bpy  # noqa: E402

b = debut(47)
H = 3.4
# Porte : cases locales 6 et 7 (x de -1 à 1). Arrière : case locale 12 (x de 5 à 6), lue de droite à gauche.
vit_g, porte, vit_d, arr = (.8, .75, 4.6, 1.75), (6, 0, 2, 2.4), (8.6, .75, 4.6, 1.75), (1, 0, 1, 2.1)
trous_de = {'avant': [vit_g, porte, vit_d], 'arriere': [arr, (4.7, 1.9, 1, .7), (8.7, 1.9, 1, .7)], 'droite': [(3.4, 1.7, 1.5, 1)], 'gauche': [(5, 1.7, 1.5, 1)]}
for nom, L, rep in b.mur4(-7, -5, 7, 5):
    trous = trous_de[nom]
    av = nom == 'avant'
    with rep:
        b.mur_epais(L, H, trous, 'noir' if av else 'pierre', 'blanc_sale', plein=nom in ('avant', 'arriere'), socle='ardoise' if av else 'beton', socle_int='bleu_fonce', hsocle_int=1.0, cadre='laiton' if av else 'gris_fonce')
        if av:
            for k, (x, z, w, h) in enumerate((vit_g, vit_d)):
                # présentoirs dans l'épaisseur du mur, éclairés par le bas et par le haut
                b.box((w, .26, .1), (x + w / 2, .15, z), 'noir', haut='blanc_sale', sans='b')
                b.box((w - .1, .08, .07), (x + w / 2, .06, z + h - .07), 'fenetre_froide', True, sans='t')
                b.box((w - .1, .05, .05), (x + w / 2, .05, z + .1), 'fenetre_froide', True, sans='b')
                for i in range(5):
                    a = x + w * (i + .5) / 5
                    hh = (.34, .52, .4, .56, .34)[i]
                    b.box((.3, .14, .12), (a, .17, z + .1), 'blanc', sans='b')
                    b.forme([(a - .13, z + .22), (a + .13, z + .22), (a + .17, z + .22 + hh * .6), (a + .05, z + .22 + hh), (a - .05, z + .22 + hh), (a - .17, z + .22 + hh * .6)], .16, 'blanc_sale')
                    b.face([(a - .13, .19, z + .22), (a - .17, .19, z + .22 + hh * .6), (a - .05, .19, z + .22 + hh), (a + .05, .19, z + .22 + hh), (a + .17, .19, z + .22 + hh * .6), (a + .13, .19, z + .22)], 'blanc_sale')
                    b.forme([(a - .06, z + .22 + hh * .5), (a, z + .22 + hh * .36), (a + .06, z + .22 + hh * .5), (a, z + .22 + hh * .62)], .14, 'neon_or', True)
                for i in range(4):  # montants
                    b.box((.06, .08, h), (x + .03 + (w - .06) * i / 3, .03, z), 'laiton', sans='bt')
                b.box((w + .3, .12, .1), (x + w / 2, -.05, z - .1), 'laiton', sans='d')
                b.box((w + .3, .1, .1), (x + w / 2, -.04, z + h), 'laiton', sans='d')
                if k == 1:  # impact réparé au ruban adhésif
                    cx, cz = x + w * .5, z + 1.05
                    for a in range(0, 360, 60):
                        u, v = math.radians(a + 10), math.radians(a + 24)
                        b.forme([(cx, cz), (cx + .34 * math.cos(u), cz + .34 * math.sin(u)), (cx + .2 * math.cos(v), cz + .2 * math.sin(v))], .0, 'blanc')
                    for s in (-1, 1):
                        b.forme([(cx - .42, cz - s * .24 - .05), (cx + .42, cz + s * .24 - .05), (cx + .42, cz + s * .24 + .05), (cx - .42, cz - s * .24 + .05)], -.02 - .015 * (s > 0), 'tissu_beige')
            for x in (5.86, 8.14):
                b.box((.18, .14, 2.45), (x, -.07, 0), 'laiton', sans='bd')
            b.box((2.46, .14, .12), (7, -.07, 2.42), 'laiton', sans='d')
            for x in (.3, 13.7):
                b.box((.34, .12, H), (x, -.06, 0), 'noir', sans='bd')
                b.box((.16, .1, .5), (x, -.13, 1.9), 'neon_or', True, sans='d')
                b.box((.24, .16, .07), (x, -.1, 2.4), 'laiton', sans='d')
            b.box((13.5, .08, .66), (7, -.04, 2.7), 'noir', sans='bd')
            b.box((13.5, .05, .05), (7, -.07, 2.68), 'laiton', sans='d')
        else:
            for t in trous:
                if t is arr:
                    continue
                b.fenetre(t, None, cadre='metal_fonce')
                b.vitre_int(t)
                b.barreaux(t, 5)
            d = 2.3 if nom == 'arriere' else 0  # la porte arrière reste dégagée
            b.box((L - d, .06, .16), ((L + d) / 2, -.03, 1.2), 'blanc_sale', sans='bdgr')
        if nom == 'arriere':
            b.box((1.4, .14, .08), (1.5, -.07, 2.14), 'metal_fonce', sans='d')
            b.lampe_mur(1.5, 2.65)
            b.clim_mur(3.6, 2.2)
            b.coffret(3.6, .9, cable=1)
            b.descente(13.6, H - .1)
        elif nom == 'droite':
            b.descente(9.5, H - .1)
            b.box((.7, .22, .8), (7.2, -.11, 1.8), 'rouge_fonce', sans='bd')  # sirène d'alarme
            b.quad(7.05, 2.1, 7.35, 2.35, -.235, 'blanc_sale')
        elif nom == 'gauche':
            b.descente(.4, H - .1)

# --- intérieur : lumière froide le long des murs, sol en damier ---
for x in (-4.4, 0, 3.6):
    b.box((2.2, .08, .08), (x, 4.65, 2.9), 'fenetre_froide', True, sans='d')
    b.box((2.4, .06, 1.1), (x, 4.67, 1.45), 'bleu_fonce', sans='bd')
    b.box((2.0, .05, .05), (x, 4.62, 1.55), 'neon_or', True, sans='d')
for y in (-2.4, 1.6):
    for s in (-1, 1):
        b.box((.08, 2.0, .08), (s * 6.65, y, 2.9), 'fenetre_froide', True, sans='r' if s > 0 else 'g')
NX, NY = 8, 6
for i in range(NX):
    for j in range(NY):
        w, h = 13.4 / NX, 9.4 / NY
        b.plat(-6.7 + i * w, -4.7 + j * h, -6.7 + (i + 1) * w, -4.7 + (j + 1) * h, .01, 'blanc_sale' if (i + j) % 2 else 'gris_clair')
b.plat(-.8, -4.6, .8, 2.6, .025, 'bleu_fonce')
for x in (-.72, .66):
    b.plat(x, -4.6, x + .06, 2.6, .04, 'laiton')
b.plat(-1, -5, 1, -4.7, .01, 'laiton')
b.plat(5, 4.7, 6, 5, .01, 'metal_fonce')
b.objet('murs')

# --- toit ---
t = B(6)
Z, HP = H + .02, 4.75
for nom, L, rep in t.mur4(-7, -5, 7, 5):
    with rep:
        t.quad(0, H, L, HP, 0, 'noir' if nom == 'avant' else 'pierre')
        if nom == 'avant':
            t.texte('MAISON ORSEL', .68, (7, -.03, 3.68), 'neon_or', True, e=.11, saillie=.09)
            for z in (3.44, 4.58):
                t.box((13.6, .07, .06), (7, -.035, z), 'laiton', sans='d')
        else:
            t.box((L, .08, .14), (L / 2, -.04, H + .1), 'blanc_sale', sans='bdgr')
t.terrasse(-7, -5, 7, 5, Z + .3, HP, inter='gris_fonce', couv='blanc_sale')
t.face([(-7, 5, Z), (7, 5, Z), (7, -5, Z), (-7, -5, Z)], 'gris_nuit')
Z += .3
t.clim((-4.6, 2.4, Z), 0, 1.6, 1.1, .85)
t.clim((-2.4, 2.4, Z), 0, 1.6, 1.1, .85)
t.gaine([(-4.6, 1.4, Z), (-4.6, -1.0, Z), (-1.6, -1.0, Z)], .4)
t.lanterneau((2.4, -.6, Z), 3.2, 2.0, .35, 'fenetre_froide')
t.tuyau((5.4, 2.8, Z), .8)
t.flaque(5.2, -2.4, .7, Z)
t.objet('toit')

clan.empty('enseigne', (0, -5.3, 4.0))
clan.empty('neon', (0, -5.4, 2.3))
bpy.data.objects['toit'].hide_render = True
clan.preview('bijouterie', suffix='_interieur')
bpy.data.objects['toit'].hide_render = False
sortir('bijouterie')
