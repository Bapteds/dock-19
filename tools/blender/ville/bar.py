"""Business bar « Le Borgne » : enseigne rose sur le toit, auvent, terrasse."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan, sortir  # noqa: E402

clan.reset()
b = B(33)
X0, Y0, X1, Y1, H = -5.9, -3.5, 5.9, 5, 5.1
LX, LY = X1 - X0, Y1 - Y0
et = lambda x: (x, 3.3, 1.1, 1.15)
porte, vit1, vit2 = (4.6, .06, 1.5, 2.3), (.7, .8, 3.2, 1.55), (6.9, .8, 4.2, 1.55)
service = (1.0, .06, 1.1, 2.1)
plan = {
    'avant': [(porte, 'porte'), (vit1, 'chaude'), (vit2, 'chaude'), (et(1.2), 'chaude'), (et(3.6), 'volet'), (et(7), None), (et(9.4), 'store')],
    'droite': [((1, 1.3, 1.4, 1), 'chaude'), (et(1.2), 'froide'), (et(4), None), (et(6.4), 'planches')],
    'arriere': [(service, 'porte'), ((4.4, 1.4, 1.3, .8), None), (et(1.4), 'volet'), (et(5), 'chaude'), (et(8.8), None)],
    'gauche': [((6, 1.3, 1.4, 1), 'chaude'), (et(1.2), None), (et(3.8), 'volet'), (et(6.2), 'chaude')],
}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        b.mur(L, H, [t for t, _ in plan[nom]], 'brique', socle='gris_nuit' if nom == 'avant' else 'brique_fonce', hsocle=.7)
        for t, e in plan[nom]:
            if e == 'porte':
                b.porte(t, 'violet' if t is porte else 'metal_fonce', vitre='neon_rose' if t is porte else None)
            else:
                b.fenetre(t, e, cadre='bois_fonce')
        b.box((L + .1, .1, .14), (L / 2, -.05, 2.98), 'beton', sans='bd')  # bandeau d'étage
        b.box((L + .1, .1, .16), (L / 2, -.05, 4.72), 'beton', sans='bd')
        if nom == 'avant':
            for t in (vit1, vit2):  # bouteilles en contre-jour et petits bois
                for i in range(int(t[2] / .28)):
                    hh = b.r.uniform(.28, .5)
                    b.quad(t[0] + .1 + i * .28, .8, t[0] + .2 + i * .28, .8 + hh, .1, b.r.choice(['vert_fonce', 'rouge_fonce', 'bois_fonce', 'vert']))
            b.auvent(.4, 11.4, 2.92, 1.15, .42, ['violet', 'gris_nuit'], .55)
            b.box((11.1, .06, .06), (5.9, -1.17, 2.27), 'neon_rose', True, sans='d')
            b.box((LX, .06, .07), (LX / 2, -.13, 4.77), 'neon_rose', True, sans='d')
            # œil barré, l'emblème du bar
            with b.at((5.9, -.03, 3.85)):
                pts = [(-.62, 0), (-.3, .3), (.3, .3), (.62, 0), (.3, -.3), (-.3, -.3)]
                for a, c in zip(pts, pts[1:] + pts[:1]):
                    b.tube((a[0], -.05, a[1]), (c[0], -.05, c[1]), .035, 'neon_rose', 4, True)
                b.cyl(.13, .06, (0, 0, 0), 'neon_cyan', 6, 'y', neon=True, bouts='b')
                b.tube((-.55, -.09, .42), (.55, -.09, -.42), .04, 'neon_rose', 4, True)
        elif nom == 'droite':
            b.descente(8.2, 4.5)
            b.tag(3.4, .3, 3.8, 1.7, ['noir', 'rose', 'violet', 'blanc_sale'])
            b.clim_mur(7.4, 3.3)
        elif nom == 'arriere':
            b.lampe_mur(1.55, 2.6, 'neon_rouge')
            b.descente(11.5, 4.5)
            b.gaine([(7.4, -.12, 1.2), (7.4, -.12, 5.0)], .24, 'metal')
            b.tag(8.2, .3, 3, 1.4, ['noir', 'vert', 'jaune'])
            b.coffret(3, 1.1, cable=1.3)
        else:
            b.descente(.3, 4.5)
            b.tache(3, 1.4, .7, .02, 'crepi', 8, sol=False, ex=1.6)
            b.coffret(5, .9, cable=2)
b.terrasse(X0, Y0, X1, Y1, 4.55, H)
Z = 4.55

# --- enseigne de toit ---
for x in (-3.7, -1.3, 1.3, 3.7):
    b.tube((x, -3.38, H), (x, -3.38, 6.3), .04, 'metal_fonce', 4)
    b.tube((x, -3.36, 5.95), (x, -2.4, Z), .03, 'metal_fonce', 3)
for z in (5.42, 6.2):
    b.tube((-4.3, -3.36, z), (4.3, -3.36, z), .035, 'metal_fonce', 4)
b.texte('LE BORGNE', .86, (0, -3.42, 5.4), 'neon_rose', True, e=.14, saillie=.12, dos=True)

# --- toit ---
b.clim((-3.6, 2.2, Z), 0, 1.6, 1.1, .85)
b.gaine([(-3.6, 1.1, Z), (-3.6, -.6, Z), (-1.2, -.6, Z)], .4)
b.cheminee((4.6, 3.6, Z), .8, .55, 1.1)
b.edicule((1.2, 2.8, Z), 2.1, 1.7, 1.5, 'brique')
b.lanterneau((2.6, -.7, Z), 1.8, 1.1, .3, 'fenetre_chaude')
b.tuyau((-1, 2.6, Z), .9, .15)
b.tuyau((-1.5, 3.2, Z), .6)
b.antenne((-5.2, 4.2, Z), 1.7, 15)
b.parabole((5, .2, Z), 30)
b.flaque(-.6, -1.9, .7, Z)
b.flaque(4.4, -2.2, .5, Z)
b.cable((-5.2, 4.2, 6), (4.6, 3.6, 5.9), .3, 6)
for i in range(3):
    b.tonneau((-5.1 + .1 * (i % 2), -2.2 + i * .75, Z), 'metal', .27, .6)

# --- terrasse : plancher, tables, tonneaux ---
for i in range(20):
    b.box((.57, 1.44, .06), (-5.7 + i * .6, -4.22, 0), 'bois' if i % 3 else 'bois_clair', sans='bd')
b.bloc(-6, -5, 0, 6, -3.5, .02, 'noir')
for x, y in ((-4.4, -4.35), (-2.5, -4.3), (3.3, -4.3)):
    b.tonneau((x, y, .06))
    b.tabouret((x - .58, y + .1, .06))
    b.tabouret((x + .5, y - .3, .06))
b.cyl(.05, .13, (-2.45, -4.2, .96), 'vert', 5)
b.cyl(.05, .13, (3.2, -4.35, .96), 'jaune', 5)
for x in (-5.65, 5.6):  # jardinières
    b.box((.5, 1.0, .5), (x, -4.35, .06), 'bois_fonce', haut='noir')
    b.buisson((x, -4.35, .5), .34, .5)
b.box((.62, .06, .9), (1.0, -4.6, .1), 'gris_nuit', rx=-12, sans='')  # ardoise
b.quad(.8, .35, 1.2, .43, -4.71, 'blanc_sale')
b.box((.9, .5, .02), (-.55, -3.95, .06), 'rouge_fonce')
b.objet('corps')
clan.empty('enseigne', (0, -3.6, 5.8))
clan.empty('neon', (0, -4.7, 2.3))
sortir('bar')
