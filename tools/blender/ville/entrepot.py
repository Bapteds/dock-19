"""Entrepôt « Brume & Fils » : intérieur ouvert, toit en dents de scie séparé. Le S est effacé."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import B, clan, debut, sortir  # noqa: E402
import bpy  # noqa: E402

b = debut(31)
H = 3.9
# Porte de façade : cases locales 10 à 13 (x de -2 à 2). Arrière : cases 2 et 3 (x de -10 à -8), lues de droite à gauche.
porte, arr = (10, 0, 4, 3.2), (20, 0, 2, 2.4)
fen = {'avant': [(1.4, 1.5, 2.6, 1.2), (5.6, 1.5, 2.6, 1.2), (15.8, 1.5, 2.6, 1.2), (20, 1.5, 2.6, 1.2)],
       'arriere': [(3, 1.9, 2.4, 1), (8, 1.9, 2.4, 1), (13, 1.9, 2.4, 1)],
       'droite': [(2, 1.9, 2.4, 1), (6.8, 1.9, 2.4, 1), (11.6, 1.9, 2.4, 1)], 'gauche': [(2, 1.9, 2.4, 1), (6.8, 1.9, 2.4, 1), (11.6, 1.9, 2.4, 1)]}
ouv = {'avant': porte, 'arriere': arr}
for nom, L, rep in b.mur4(-12, -8, 12, 8):
    trous = fen[nom] + ([ouv[nom]] if nom in ouv else [])
    with rep:
        b.mur_epais(L, H, trous, 'brique', 'beton', plein=nom in ouv, socle='brique_fonce', socle_int='petrole', hsocle_int=1.2)
        for i, t in enumerate(fen[nom]):
            b.fenetre(t, 'froide' if (nom, i) in (('avant', 1), ('droite', 2)) else 'planches' if (nom, i) == ('gauche', 0) else None, cadre='metal_fonce', rebord='beton')
            b.vitre_int(t)
            b.quad(t[0], t[1] + t[3] / 2 - .03, t[0] + t[2], t[1] + t[3] / 2 + .03, .07, 'metal_fonce')
        for k in range(round(L / 6) + 1):  # contreforts
            x = min(max(k * 6, .3), L - .3)
            if not any(t[0] - .3 < x < t[0] + t[2] + .3 for t in trous):
                b.box((.5, .16, H), (x, -.08, 0), 'brique_fonce', sans='bd')
        b.usure(4, L, .9, 3.4, trous, ['brique_fonce', 'gris', 'beton'])
        if nom == 'avant':
            for x in (9.7, 14.06):
                b.danger(x, .05, 2.6, .24, -.03)
            b.box((4.9, .18, .3), (12, -.09, 3.22), 'metal_fonce', sans='bd')  # rail
            b.box((.5, .2, .1), (12, -.1, 3.72), 'metal_fonce', sans='d')  # lampe rouge
            b.box((.34, .16, .2), (12, -.09, 3.54), 'neon_rouge', True, sans='d')
            b.coffret(9.1, 1.1, cable=1.9)
            b.texte('4', 1.1, (14.95, -.02, 1.6), 'blanc_sale', e=.2, saillie=.012)
            b.descente(18.95, H)
            b.descente(4.9, H)
        elif nom == 'arriere':
            b.lampe_mur(21, 2.8)
            b.box((2.5, .16, .12), (21, -.08, 2.42), 'metal_fonce', sans='d')
            b.clim_mur(17.5, 2.2)
            b.tag(15.4, .3, 3.6, 1.4, ['noir', 'petrole', 'blanc_sale', 'gris_clair'])
        elif nom == 'droite':
            b.descente(10.4, H)
            b.coffret(5.6, 1.0, cable=2)
        else:
            b.tag(5, .2, 4.2, 1.4, ['noir', 'bleu_fonce', 'blanc_sale', 'petrole'])
            b.descente(15.4, H)

# --- intérieur : tout reste dans l'épaisseur des murs ou à plat ---
for x in (-8, -3, 3, 8):
    b.box((1.8, .1, .12), (x, 7.62, 3.3), 'neon_menthe', True, sans='d')
for y in (-4.5, 0, 4.5):
    for s in (-1, 1):
        b.box((.1, 1.8, .12), (s * 11.62, y, 3.3), 'neon_menthe', True, sans='r' if s > 0 else 'g')
sols = []
for i in range(6):
    for j in range(4):
        x, y = -11.7 + i * 3.9, -7.7 + j * 3.85
        sols.append((x, y, x + 3.84, y + 3.79, 'gris' if (i * 3 + j) % 4 else 'beton'))
b.plat(-11.7, -7.7, 11.7, 7.7, .005, 'gris_fonce')
for r in sols:
    b.plat(*r[:4], .02, r[4])
for x in (-6.2, 6.1):  # allées
    b.plat(x, -7, x + .12, 7, .036, 'marquage')
b.plat(-2.0, -5.0, 2.0, -4.88, .036, 'jaune')
for x, y, r in ((-1, -2, .7), (4, 3.4, .5), (-8.6, 1.8, .6)):
    b.tache(x, y, r, .036, 'gris_fonce', 8, ex=1.4)
b.plat(-2, -8, 2, -7.7, .02, 'metal_fonce')
b.plat(-10, 7.7, -8, 8, .02, 'metal_fonce')
b.objet('murs')

# --- toit : tôle au-dessus de la brique, 4 dents de scie ---
t = B(8)
Z, ZB, ZP, D = H + .02, 5.3, 7.75, 4.5
for nom, L, rep in t.mur4(-12, -8, 12, 8):
    with rep:
        t.box((L + .1, .1, .16), (L / 2, -.03, Z), 'metal', sans='bd')
        if nom in ('droite', 'gauche'):
            t.quad(0, Z, L, ZB, 0, 'metal_fonce')
            t.nervures(L, Z + .16, ZB, pas=1.2)
            continue
        for k in range(4):
            a = k * 6
            som = a + (D if nom == 'avant' else 6 - D)
            t.forme([(a, Z), (a + 6, Z), (a + 6, ZB), (som, ZP), (a, ZB)], 0, 'metal_fonce')
        if nom == 'avant':
            t.nervures(L, Z + .16, ZB, pas=1.5, debut=.6)
            # bandeau peint
            t.box((13.6, .07, 1.36), (12, -.07, 4.16), 'gris_nuit', sans='bd')
            t.texte('BRUME & FILS', .92, (12, -.145, 4.38), 'blanc_sale', e=.17, saillie=.012, eteintes=(11,), eteint='gris_fonce')
            for x in (6.0, 16.9):
                t.quad(x - .5 if x < 9 else x + .05, 4.72, x + .1 if x < 9 else x + .75, 4.86, -.15, 'blanc_sale')
            for k in range(4):  # fenêtre haute sous chaque dent
                x = k * 6 + D - .55
                t.box((1.1, .06, .7), (x, -.03, 5.75), 'gris_fonce', sans='bd')
                t.quad(x - .45, 5.82, x + .45, 6.38, -.08, 'fenetre_froide' if k == 2 else 'verre_clair', k == 2)
        else:
            t.nervures(L, Z + .16, ZB, pas=1.7)
            t.coulure(8, ZB, .9, 'rouille', .4)
S1, A1 = math.hypot(D, ZP - ZB), math.degrees(math.atan2(ZP - ZB, D))
S2, A2 = math.hypot(6 - D, ZP - ZB), math.degrees(math.atan2(ZP - ZB, 6 - D))
for k in range(4):
    x = -12 + k * 6
    with t.at((x, 8.1, ZB), -90, A1):
        t.toles(16.2, S1, ['gris_fonce', 'metal_fonce', 'metal_fonce', 'gris', 'rouille'] if k % 2 else ['metal_fonce', 'gris_fonce', 'metal_fonce', 'gris'], larg=2.7, rangs=1, nervure=1.35)
    with t.at((x + 6, -8.1, ZB), 90, A2):  # verrière
        t.face([(0, 0, 0), (16.2, 0, 0), (16.2, S2, 0), (0, S2, 0)], 'gris_fonce')
        for i in range(6):
            a = .35 + i * 2.6
            e = (k, i) in ((0, 2), (0, 3), (2, 0), (3, 4))
            t.face([(a, .3, .04), (a + 2.4, .3, .04), (a + 2.4, S2 - .3, .04), (a, S2 - .3, .04)], 'fenetre_chaude' if e else 'verre_clair' if i % 2 else 'verre', e)
    t.box((.3, 16.3, .12), (x + D, 0, ZP - .02), 'metal', sans='b')
    t.box((.36, 16.2, .06), (x + 6 - .1, 0, ZB - .02), 'noir', sans='b')
t.face([(-12, 8, Z), (12, 8, Z), (12, -8, Z), (-12, -8, Z)], 'gris_nuit')
for x, y in ((-10, 3), (2.2, 5), (8, -4)):
    z = ZB + (x + 12) % 6 / D * (ZP - ZB)
    t.tuyau((x, y, z - .2), 1.0, .2, 'rouille')
for x, y in ((-4, -3), (7.6, 4)):
    z = ZB + ((x + 12) % 6 - .5) / D * (ZP - ZB)
    t.box((1.1, 1.1, .8), (x, y, z), 'metal', haut='gris_clair')
    t.cyl(.38, .05, (x, y, z + .8), 'noir', 8)
t.objet('toit')

clan.empty('enseigne', (0, -8.3, 4.8))
clan.empty('neon', (0, -8.3, 3.64))
bpy.data.objects['toit'].hide_render = True
clan.preview('entrepot', suffix='_interieur')
bpy.data.objects['toit'].hide_render = False
sortir('entrepot')
