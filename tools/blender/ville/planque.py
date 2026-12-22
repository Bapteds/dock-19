"""La planque : garage miteux, intérieur ouvert, toit de tôle séparé."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
H = 3.6
b = B(19)

# --- murs (cases locales 6 à 9 = x de -2 à 2 pour la porte) ---
porte = (6, 0, 4, 2.75)
av = [(1.5, 1.35, 2.2, 1.1), porte, (12.3, 1.35, 2.2, 1.1)]
lat = [(2, 2.0, 1.6, .8), (5.2, 2.0, 1.6, .8), (8.4, 2.0, 1.6, .8)]
arr = [(1.6, 2.0, 1.8, .8), (12.4, 2.0, 1.8, .8)]
for nom, L, rep in b.mur4(-8, -6, 8, 6):
    trous = {'avant': av, 'arriere': arr}.get(nom, lat)
    cint = {'gauche': 'crepi', 'droite': 'crepi_vert'}.get(nom, 'crepi_bleu')
    sint = {'gauche': 'bois_fonce', 'droite': 'beton_clair'}.get(nom, 'gris_fonce')
    with rep:
        b.mur_epais(L, H, trous, 'brique', cint, plein=nom in ('avant', 'arriere'),
                    socle='gris_fonce', socle_int=sint)
        etats = {'avant': ['chaude', None, 'planches'], 'droite': [None, 'froide', None], 'gauche': [None, 'planches', 'chaude'], 'arriere': [None, 'volet']}[nom]
        for t, e in zip(trous, etats):
            if t is porte:
                continue
            b.fenetre(t, e, cadre='metal_fonce')
            b.vitre_int(t)
            if nom != 'gauche':
                b.barreaux(t, 5)
        # enduit tombé, coulures, briques plus sombres
        b.usure(5, L, .7, 3.1, trous, ['brique_fonce', 'crepi', 'gris'])
        if nom == 'avant':
            # cadre d'acier de la porte, coffre du rideau, enseigne
            for x in (5.86, 10.14):
                b.box((.28, .16, 2.75), (x, -.08, 0), 'metal_fonce', sans='bd')
                for i in range(3):
                    b.quad(x - .14, .1 + i * .4, x + .14, .3 + i * .4, -.175, 'jaune')
            b.box((4.6, .18, .16), (8, -.09, 2.75), 'metal_fonce', sans='d')
            b.box((6.2, .1, .66), (8, -.05, 2.93), 'rouille', sans='bd')
            b.quad(5.0, 2.98, 11.0, 3.54, -.115, 'gris_nuit')
            b.texte('GARAGE 19', .42, (8, -.12, 3.05), 'neon_rouge', True, e=.075, saillie=.07, eteintes=(2, 5), eteint='gris_clair')
            b.lampe_mur(5.2, 2.75)
            b.lampe_mur(10.8, 2.75)
            b.tag(12, .15, 3.2, 1.05, ['noir', 'violet', 'bleu', 'rose'])
            b.tag(1.1, .2, 1.8, .85, ['noir', 'vert', 'jaune'])
            b.descente(.5, 3.3)
            b.descente(15.5, 3.3)
            b.coffret(4.4, 1.3, cable=1.6)
        elif nom == 'droite':
            b.descente(.4, 3.3)
            b.clim_mur(10.8, 2.3)
            b.coffret(1.2, .8, 'metal', cable=2)
            b.tag(4.3, .3, 3, 1.2, ['noir', 'orange', 'jaune', 'rouge'])
        elif nom == 'arriere':
            b.descente(15.4, 3.3)
            b.tag(6, .4, 4, 1.6, ['noir', 'vert', 'blanc_sale', 'vert_fonce'])
            b.tube((.3, -.06, 2.95), (15.6, -.06, 2.95), .05, 'rouille', 4)
        else:
            b.descente(11.5, 3.3)
            b.tube((.3, -.06, 1.6), (11.6, -.06, 1.6), .05, 'metal', 4)
            b.clim_mur(7.6, .7)

# --- décor plat des murs intérieurs (moins de 15 cm) ---
with b.at((-7.7, -6, 0), 90):  # mur gauche vu de l'intérieur : dortoir
    for x, z, w, h, c in [(1.2, 1.3, .7, 1, 'rouge_fonce'), (4.1, 1.25, .8, .6, 'jaune'), (7.4, 1.3, .7, 1, 'bleu'), (10.6, 1.35, .6, .8, 'rose')]:
        b.quad(x, z, x + w, z + h, -.02, c)
        b.quad(x + .12, z + .15, x + w - .12, z + h * .6, -.04, 'gris_nuit')
with b.at((-8, 5.7, 0)):  # mur du fond vu de l'intérieur : atelier
    b.quad(6.2, 1.2, 9.8, 2.5, -.03, 'bois')
    for i in range(9):
        x = 6.45 + i * .38
        hh = b.r.uniform(.35, .8)
        b.box((.07, .04, hh), (x, -.05, 2.35 - hh), b.r.choice(['acier', 'metal']), sans='bd')
        b.box((.17, .05, .12), (x, -.055, 2.35 - hh - .06), b.r.choice(['rouge', 'orange', 'acier', 'noir']), sans='d')
    b.tube((.4, -.1, 3.1), (15.6, -.1, 3.1), .06, 'rouille', 5)
    b.tube((5.6, -.1, .1), (5.6, -.1, 3.1), .06, 'rouille', 5)
    b.box((2.2, .1, .1), (8, -.06, 2.7), 'fenetre_froide', True, sans='d')
    b.box((1.4, .1, .1), (2.7, -.06, 1.75), 'fenetre_chaude', True, sans='d')
    b.coffret(10.6, 1.3, 'gris', cable=1.3)
with b.at((7.7, 6, 0), 270):  # mur droit vu de l'intérieur : infirmerie
    b.box((1.6, .1, .1), (4.4, -.06, 1.75), 'fenetre_froide', True, sans='d')
    b.quad(7.5, 1.3, 8.5, 1.6, -.02, 'blanc')
    b.quad(7.85, 1.3, 8.15, 1.6, -.04, 'rouge')
    b.quad(1.0, 1.25, 1.7, 1.75, -.02, 'blanc_sale')

# --- sol : trois zones lisibles ---
Z = .01
r = b.r
sols = []
for i in range(15):  # dortoir : lames
    a = -7.7 + i * 4.7 / 15
    sols.append((a, -5.7, a + 4.7 / 15, 5.7, 'cuir' if i % 2 else 'bois'))
for i in range(4):  # infirmerie : carrelage
    for j in range(10):
        x, y = 3 + i * 1.175, -5.7 + j * 1.14
        sols.append((x, y, x + 1.175, y + 1.14, 'beton_clair' if (i + j) % 2 else 'gris_clair'))
for i in range(2):  # centre : dalles de béton
    for j in range(4):
        x, y = -3 + i * 3, -5.7 + j * 2.85
        sols.append((x, y, x + 3, y + 2.85, 'beton' if (i + j) % 3 else 'gris'))
sols.append((-2, -6, 2, -5.7, 'gris'))
b.pave(sols, lambda x, y: (x, y, Z))
for x0, y0, x1, y1 in [(-2.3, -1.3, 2.3, -1.2), (-2.3, 5.2, 2.3, 5.3), (-2.3, -1.2, -2.2, 5.2), (2.2, -1.2, 2.3, 5.2)]:
    b.plat(x0, y0, x1, y1, .025, 'jaune')
for x, y, k in [(-.6, -3.6, .5), (.9, -2.4, .25), (.4, 1.6, .45), (-1.2, 3.8, .25)]:
    b.tache(x, y, k, .027, 'gris_fonce', 8, ex=1.3)
for x in (-3, 3):  # seuils
    b.box((.12, 11.4, .03), (x, 0, 0), 'metal_fonce')
b.objet('murs')

# --- toit ---
t = B(7)
Zt, F = 3.62, 1.1
S = math.hypot(6.2, F)
A = math.degrees(math.atan2(F, 6.2))
COUL = ['gris', 'gris', 'metal', 'metal_fonce', 'metal_fonce', 'rouille', 'brique']
for rz, ox, oy in ((0, -8.15, -6.2), (180, 8.15, 6.15)):
    with t.at((ox, oy, Zt), rz, A):
        t.toles(16.3, S - (.0 if rz == 0 else .05), COUL)
        if rz == 0:
            t.lanterneau((3.4, 3.2, .06), 2.2, 1.5, .22, 'fenetre_chaude')
            t.lanterneau((12.9, 3.2, .06), 2.2, 1.5, .22)
            t.box((3, 2.2, .05), (8.3, 2.2, .1), 'bleu', rz=5)  # bâche tenue par des pneus
            t.box((3.1, .1, .03), (8.3, 1.6, .15), 'bleu_fonce', rz=5)
            t.box((3.1, .1, .03), (8.3, 2.7, .15), 'bleu_fonce', rz=5)
            for x, y in ((7.2, 1.5), (9.5, 1.7), (8.5, 2.9)):
                t.pneu((x, y, .15))
            t.clim((5.7, 4.6, .08), 0)
            t.box((1.1, .7, .04), (11, 5, .1), 'rouille', rz=12)
        else:
            t.lanterneau((3.4, 3.2, .06), 2.2, 1.5, .22, 'fenetre_froide')
            t.lanterneau((12.9, 3.2, .06), 2.2, 1.5, .22, 'fenetre_chaude')
            t.box((1.5, 1.1, .04), (8, 3, .1), 'rouille', rz=-8)
            t.box((1.2, .8, .04), (9.2, 3.8, .12), 'bois', rz=20)
t.box((16.35, .4, .1), (0, 0, Zt + F + .02), 'gris')
for x in (-1.6, 3.2):  # extracteurs sur le faîtage
    t.cyl(.24, .3, (x, 0, Zt + F + .1), 'acier', 8)
    t.cyl(.36, .26, (x, 0, Zt + F + .36), 'metal', 8, r2=.2, dessus='gris_fonce')
t.box((.6, .6, 1.25), (-5.6, 1.6, 4.1), 'brique_fonce')
t.box((.76, .76, .1), (-5.6, 1.6, 5.35), 'beton', sans='')
t.tuyau((-5.6, 1.6, 5.45), .16, .13)
t.antenne((6.6, 1.2, 4.3), 1.25, 30)
t.parabole((5.4, -.9, 4.5), 25)
t.cable((-5.6, 1.6, 5.2), (6.6, 1.2, 5.3), .25, 6)
for x, s in ((-8, -1), (8, 1)):  # pignons
    p = [(x, -6, H), (x, 6, H), (x, 0, Zt + F - .03)]
    t.face(p if s > 0 else p[::-1], 'brique_fonce')
    t.box((.05, .8, .5), (x + s * .02, 0, 3.75), 'noir', sans='')
for y in (-6.11, 6.06):
    t.tube((-8.15, y, Zt - .03), (8.15, y, Zt - .03), .085, 'gris', 5, bouts=True)
t.face([(-8, 6, Zt), (8, 6, Zt), (8, -6, Zt), (-8, -6, Zt)], 'gris_nuit')
t.objet('toit')

clan.empty('enseigne', (0, -6.3, 3.25))
clan.empty('piece_dortoir', (-5, 0, 0))
clan.empty('piece_atelier', (0, 2, 0))
clan.empty('piece_infirmerie', (5, 0, 0))

# Aperçu de l'intérieur, toit caché
import bpy  # noqa: E402
bpy.data.objects['toit'].hide_render = True
clan.preview('planque', suffix='_interieur')
bpy.data.objects['toit'].hide_render = False
sortir('planque')
