"""Business garage « Morvo » : toit en sheds, rideau entrouvert sur l'atelier éclairé."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
b = B(41)
X0, Y0, X1, Y1, H = -5.9, -3.6, 5.9, 4.95, 3.5
baie, porte, fen = (1.0, 0, 5.0, 2.7, 2.2), (7.0, 0, 1.1, 2.15), (8.7, 1.0, 2.4, 1.2)
plan = {
    'avant': [(baie, 'baie'), (porte, 'porte'), (fen, 'chaude')],
    'droite': [((.9 + i * 2.5, 1.9, 1.7, .9), e) for i, e in enumerate(['froide', None, 'planches'])],
    'arriere': [((1.2, 1.9, 1.8, .9), None), ((4.4, 0, 3, 2.6), 'rideau'), ((8.9, 1.9, 1.8, .9), 'chaude')],
    'gauche': [((1.0 + i * 2.5, 1.9, 1.7, .9), e) for i, e in enumerate([None, 'chaude', None])],
}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        b.mur(L, H, [t for t, _ in plan[nom]], 'crepi' if nom == 'avant' else 'beton', socle='orange' if nom == 'avant' else 'gris_fonce', hsocle=.9)
        for t, e in plan[nom]:
            if e == 'baie':
                x, z, w, h, p = t
                b.quad(x, 0, x + w, h, p, 'crepi_bleu')
                b.quad(x + .3, 1.5, x + w - .3, 1.75, p - .04, 'fenetre_chaude', True)
                b.quad(x + .2, .05, x + w - .2, .9, p - .03, 'rouge_fonce')
                b.plat(x, 0, x + w, p, .02, 'gris')
                b.tache(x + 2.4, .9, .6, .04, 'noir', 8)
                b.rideau((x, z, w, h), 1.55, .16)
                b.box((w + .3, .3, .34), (x + w / 2, -.1, h), 'metal_fonce', sans='bd')
                for i in range(3):
                    b.pneu((x + .55, 1.2, .02 + i * .22), r=.36, e=.2)
                b.box((1.1, .5, .8), (x + 3.9, 1.6, .02), 'rouge')
                for k in (.25, .5):
                    b.quad(x + 3.4, k, x + 4.4, k + .05, 1.33, 'acier')
            elif e == 'porte':
                b.porte(t, 'metal_fonce', vitre='fenetre_chaude')
            elif e == 'rideau':
                b.rideau(t)
            else:
                b.fenetre(t, e, cadre='metal_fonce')
                b.barreaux(t, 4)
        if nom == 'avant':
            # bandes de danger de part et d'autre de la baie
            for x in (.82, 6.02):
                for i in range(5):
                    b.quad(x, .1 + i * .52, x + .16, .36 + i * .52, -.02, 'jaune')
                    b.quad(x, .36 + i * .52, x + .16, .62 + i * .52, -.02, 'noir')
            b.lampe_mur(7.55, 2.45)
            b.coffret(8.35, 1.2, cable=1.5)
            # fronton et enseigne orange
            b.box((11.9, .24, 1.3), (5.9, 0, 3.2), 'gris_nuit', haut='metal', sans='')
            for z in (3.22, 4.42):
                b.box((11.7, .06, .06), (5.9, -.15, z), 'neon_orange', True, sans='d')
            b.texte('MORVO', .86, (3.6, -.13, 3.42), 'neon_orange', True, e=.15, saillie=.12)
            b.texte('PNEUS', .46, (8.6, -.13, 3.72), 'fenetre_chaude', True, e=.08, saillie=.08)
            b.quad(7.4, 3.45, 9.8, 3.54, -.14, 'neon_orange', True)
        elif nom == 'droite':
            b.descente(8.3, 3.3)
            b.tag(2.2, .2, 4.4, 1.5, ['noir', 'orange', 'jaune', 'rouge'])
        elif nom == 'arriere':
            b.descente(.4, 3.3)
            b.tag(4.6, .4, 2.6, 1.6, ['noir', 'bleu', 'blanc_sale'], y=.05)
            b.lampe_mur(5.9, 2.9)
            b.clim_mur(8.2, .8)
        else:
            b.descente(.3, 3.3)
            b.gaine([(7.9, -.12, .8), (7.9, -.12, 3.4)], .24, 'metal')
            b.tache(4, .9, .6, .02, 'gris_clair', 8, sol=False, ex=2)

# --- toit en sheds : verrières vers l'avant, pentes de tôle vers l'arrière ---
D = (Y1 - Y0 - .1) / 3
for i in range(3):
    y = Y0 + .1 + i * D
    zt = H + 1.15
    S = math.hypot(D, 1.15)
    A = math.degrees(math.atan2(1.15, D))
    with b.at((X1 + .08, y + D, H), 180, A):
        b.toles(X1 - X0 + .16, S, ['gris', 'metal_fonce', 'metal_fonce', 'metal', 'rouille'], larg=1.9, rangs=1, nervure=.98)
    b.face([(X0, y, H), (X1, y, H), (X1, y, zt), (X0, y, zt)], 'metal_fonce')
    for k in range(8):
        a = X0 + .12 + k * 1.455
        e = b.r.choice(['fenetre_chaude', 'fenetre_chaude', None, None, 'fenetre_froide'])
        b.quad(a, H + .25, a + 1.35, zt - .15, y - .03, e or 'verre_clair', bool(e))
    b.box((X1 - X0 + .16, .16, .1), (0, y, zt), 'acier', sans='')
    for x, s in ((X0, -1), (X1, 1)):
        p = [(x, y, H), (x, y + D, H), (x, y, zt)]
        b.face(p if s > 0 else p[::-1], 'beton')
b.tuyau((-4.6, Y0 + D * .62, H + .3), 1.2, .16)
b.tuyau((4.2, Y0 + D * 2.6, H + .3), 1.2, .16, 'rouille')
b.antenne((5.3, Y0 + D * 1.55, H + .4), 1.5, 40)
with b.at((-1.6, Y0 + D * 1.62, H + .42)):
    b.clim((0, 0, 0), 0, 1.2, .8, .6)
b.pneu((3.0, Y0 + D * .62, H + .42), r=.36)
b.pneu((3.5, Y0 + D * .72, H + .42), r=.36)

# --- parvis : dalle tachée, piles de pneus, fûts ---
b.bloc(-6, -5, 0, 6, Y0, .02, 'gris')
for x, y, k in ((-2.5, -4.2, .6), (-.9, -4.5, .35), (2.2, -4.3, .3)):
    b.tache(x, y, k, .04, 'gris_nuit', 8, ex=1.5)
for x, y, n in ((1.55, -4.05, 1), (4.9, -4.0, 5), (5.45, -4.55, 3), (4.2, -4.25, 2)):
    for i in range(n):
        b.pneu((x + b.r.uniform(-.04, .04), y, .02 + i * .21), r=.34, n=8)
b.pneu((-5.55, -4.0, .36), 'y', r=.34)
b.tonneau((-5.5, -4.6, .02), 'bleu', .27, .85, 'bleu_fonce')
b.tonneau((2.5, -3.95, .02), 'rouille', .27, .85, 'rouge_fonce')
b.objet('corps')
clan.empty('enseigne', (0, -3.9, 3.85))
clan.empty('neon', (-2.4, -4.0, 3.8))
sortir('garage')
