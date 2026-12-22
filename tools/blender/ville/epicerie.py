"""Épicerie de nuit : intérieur ouvert, vitrine sans vitre pleine, toit séparé."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
H = 3.3
b = B(24)
# Façade : porte cases locales 5 et 6 (x de -1 à 1) ; arrière : case locale 9 (x de 3 à 4).
vit_g, porte, vit_d = (.7, .65, 3.9, 1.65), (5, 0, 2, 2.3), (7.4, .65, 3.9, 1.65)
arr = (2, 0, 1, 2.1)  # vu de dehors, le mur arrière se lit de droite à gauche
for nom, L, rep in b.mur4(-6, -5, 6, 5):
    trous = {'avant': [vit_g, porte, vit_d], 'arriere': [arr, (6, 1.9, 1.6, .7)], 'droite': [(1.4, 1.9, 1.6, .7)], 'gauche': [(6.6, 1.9, 1.6, .7)]}[nom]
    with rep:
        b.mur_epais(L, H, trous, 'crepi_vert' if nom == 'avant' else 'crepi', 'blanc_sale', plein=nom in ('avant', 'arriere'),
                    socle='bleu_fonce' if nom == 'avant' else 'beton', socle_int='crepi_vert', hsocle_int=.9)
        if nom == 'avant':
            for t in (vit_g, vit_d):  # menuiseries seules : on voit l'intérieur
                x, z, w, h = t
                for i in range(4):
                    b.box((.07, .07, h), (x + .035 + (w - .07) * i / 3, .15, z), 'acier')
                b.box((w, .07, .06), (x + w / 2, .15, z + h - .4), 'acier')
                b.box((w + .1, .4, .08), (x + w / 2, .14, z - .08), 'acier')
            for x, c in ((1.1, 'rouge'), (2.5, 'jaune'), (8.9, 'orange'), (10.2, 'vert')):  # affiches de promotion
                b.quad(x, .72, x + .75, 1.2, .1, c)
                b.quad(x + .12, .95, x + .5, 1.08, .08, 'blanc')
            for x in (4.93, 7.07):
                b.box((.14, .1, 2.3), (x, -.05, 0), 'acier', sans='bd')
            # bandeau et enseigne
            b.box((11.6, .08, .82), (6, -.04, 2.44), 'gris_nuit', sans='bd')
            b.texte('EPICERIE', .56, (5.1, -.09, 2.57), 'neon_cyan', True, e=.1, saillie=.09)
            b.texte('24H', .46, (10.4, -.09, 2.62), 'neon_rose', True, e=.085, saillie=.09)
            for z in (2.42, 3.24):
                b.box((11.6, .07, .05), (6, -.1, z), 'neon_cyan', True, sans='d')
            b.auvent(.5, 4.8, 2.4, .2, .12, ['rouge', 'blanc_sale'], .43, lambrequin=.14)
            b.auvent(7.2, 11.5, 2.4, .2, .12, ['rouge', 'blanc_sale'], .43, lambrequin=.14)
            b.descente(.2, 3.05)
            b.tag(.5, .08, 1.7, .5, ['noir', 'jaune', 'orange'])
        else:
            for t in trous:
                if t is arr:
                    continue
                b.fenetre(t, 'froide' if nom == 'droite' else None, cadre='metal_fonce')
                b.vitre_int(t)
                b.barreaux(t, 5)
            b.usure(4, L, .8, 2.9, trous, ['brique', 'gris_clair', 'beton'])
        if nom == 'arriere':
            b.box((1.3, .14, .08), (2.5, -.07, 2.12), 'metal_fonce', sans='d')
            b.lampe_mur(2.5, 2.6, 'neon_vert')
            b.clim_mur(4.6, 2.2)
            b.tag(6.4, .3, 3.4, 1.3, ['noir', 'rose', 'violet', 'bleu'])
            b.descente(11.6, 3.0)
            b.coffret(4.1, 1.0, cable=.6)
        elif nom == 'droite':
            b.descente(9.6, 3.0)
            b.tag(4.4, .3, 3.6, 1.5, ['noir', 'bleu', 'blanc_sale', 'orange'])
            b.clim_mur(8.6, 2.2)
        elif nom == 'gauche':
            b.descente(.4, 3.0)
            b.coffret(5, .9, cable=1.7)
            b.box((2.6, .06, 1.7), (3, -.03, .9), 'bois_fonce', sans='bd')  # affiches lacérées
            for i in range(4):
                b.quad(1.8 + i * .62, 1.0 + .1 * (i % 2), 2.35 + i * .62, 2.3 + .1 * (i % 2), -.08, ['jaune', 'rose', 'blanc_sale', 'bleu'][i])

# --- décor intérieur contre les murs, dans l'épaisseur des cases de mur ---
for x in (-3.4, 0, 3.0):  # tubes au mur du fond et latéraux
    b.box((1.5, .1, .1), (x, 4.62, 2.75), 'fenetre_froide', True, sans='d')
for y in (-2, 2):
    b.box((.1, 1.5, .1), (-5.62, y, 2.75), 'fenetre_froide', True, sans='g')
    b.box((.1, 1.5, .1), (5.62, y, 2.75), 'fenetre_froide', True, sans='r')
with b.at((-6, 4.7, 0)):
    for x, c in ((1.1, 'rouge'), (2.8, 'jaune'), (6.8, 'bleu')):
        b.quad(x, 1.5, x + 1.2, 2.3, -.03, c)
        b.quad(x + .15, 1.65, x + .8, 1.85, -.05, 'blanc')
    b.box((1.2, .08, .1), (9.5, -.05, 2.15), 'neon_vert', True, sans='d')
for y0, c in ((-3.6, 'orange'), (-1.4, 'vert'), (1, 'violet')):
    with b.at((5.7, y0 + 1.6, 0), 270):
        b.quad(0, 1.45, 1.5, 2.1, -.03, c)

# --- sol carrelé ---
sols = []
NX, NY = 11, 9
for i in range(NX):
    for j in range(NY):
        x, y = -5.7 + i * 11.4 / NX, -4.7 + j * 9.4 / NY
        sols.append((x, y, x + 11.4 / NX, y + 9.4 / NY, 'gris_clair' if (i + j) % 2 else 'beton'))
for r in sols:
    b.plat(*r[:4], .01, r[4])
b.plat(-1, -5, 1, -4.7, .01, 'metal_fonce')
b.plat(3, 4.7, 4, 5, .01, 'metal_fonce')
b.box((1.7, .9, .025), (0, -4.1, .01), 'gris_nuit')
b.objet('murs')

# --- toit ---
t = B(5)
Z, HP = 3.32, 3.95
with t.at((0, 0, 0)):
    for nom, L, rep in t.mur4(-6, -5, 6, 5):
        with rep:
            t.pave([(0, H, L, HP, 'crepi_vert' if nom == 'avant' else 'crepi')], lambda x, z: (x, 0, z))
            t.coulure(L * .3, HP, .4, 'beton')
            t.coulure(L * .72, HP, .5, 'beton')
    t.terrasse(-6, -5, 6, 5, Z + .16, HP, sol='gris_fonce', bandes='metal_fonce')
    t.face([(-6, 5, Z), (6, 5, Z), (6, -5, Z), (-6, -5, Z)], 'gris_nuit')
Z += .16
t.clim((-3.6, 1.8, Z), 0, 1.6, 1.1, .85)
t.clim((-1.6, 2.2, Z), 90, 1.3, 1, .8)
t.gaine([(-3.6, .9, Z), (-3.6, -1.4, Z), (.6, -1.4, Z)], .38)
t.lanterneau((2.6, -2.2, Z), 2.4, 1.3, .3, 'fenetre_froide')
t.edicule((3.6, 2.6, Z), 2.2, 1.8, 1.45)
t.antenne((5.2, -3.6, Z), 1.5, 20)
t.parabole((1.2, 3.6, Z), 20)
t.tuyau((.6, .8, Z), .8)
t.tuyau((1.1, 1.0, Z), .55, .09)
t.flaque(-1.2, -3.3, .8, Z)
t.flaque(4.6, -.4, .5, Z)
t.tache(-4.6, -2.8, .7, Z + .018, 'rouille', 7)
t.carton((-4.9, 3.8, Z), .55, 15)
t.carton((-4.3, 4.1, Z), .45, -20)
t.box((1.2, .9, .12), (.2, 3.9, Z), 'bois', rz=10)
for i in range(3):
    t.box((.35, .25, .25), (-.2 + i * .4, 3.9, Z + .12), ['rouge', 'bleu', 'vert'][i], rz=10)
t.cable((5.2, -3.6, Z + 1.3), (3.6, 2.6, Z + 1.55), .2, 5)
t.objet('toit')

clan.empty('enseigne', (0, -5.25, 2.85))
clan.empty('neon', (0, -5.3, 2.7))
import bpy  # noqa: E402
bpy.data.objects['toit'].hide_render = True
clan.preview('epicerie', suffix='_interieur')
bpy.data.objects['toit'].hide_render = False
sortir('epicerie')
