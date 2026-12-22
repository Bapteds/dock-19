"""Capitainerie : rez-de-chaussée plein, étage vitré plus étroit, escalier extérieur, mât. Une seule baie allumée."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(70)
X0, Y0, X1, Y1, H1 = -4.8, -3.2, 3.2, 3.8, 2.9
plan = {'avant': [((.6, 1.0, 1.5, 1.2), 'store'), ((3.4, 0, 1.1, 2.2), 'porte'), ((5.6, 1.0, 1.6, 1.2), None)],
        'droite': [((1.0, 1.0, 1.4, 1.2), None)], 'arriere': [((1.2, 1.1, 1.5, 1.1), None), ((5, 1.1, 1.5, 1.1), 'volet')],
        'gauche': [((1.2, 1.0, 1.5, 1.2), None), ((4.2, 1.0, 1.5, 1.2), 'store')]}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        t = [q for q, _ in plan[nom]]
        b.mur(L, H1, t, 'blanc_sale', socle='ardoise', hsocle=.75)
        for q, e in plan[nom]:
            if e == 'porte':
                b.porte(q, 'bleu_fonce')
            else:
                b.fenetre(q, e, cadre='metal_fonce', rebord='beton')
        b.usure(2, L, 1.0, 2.5, t, ['gris_clair', 'beton_clair'], (.2, .35))
        b.coulure(L * .85, H1, .8, 'rouille', .2)
        if nom == 'avant':
            b.box((1.7, .7, .1), (3.95, -.35, 2.35), 'ardoise', sans='d')
            b.lampe_mur(3.95, 2.75, 'neon_menthe')
            b.box((.6, .14, .6), (7.5, -.07, 1.2), 'rouge_fonce', sans='bd')
            b.disque(2.75, 1.75, .36, -.05, 'rouge', n=8)  # bouée
            b.disque(2.75, 1.75, .18, -.07, 'blanc_sale', n=8)
            b.coffret(4.95, 1.1, cable=1.2)
        if nom == 'gauche':
            b.clim_mur(3.45, 1.4)
            b.descente(6.6, H1)
        if nom == 'arriere':
            b.descente(.4, H1)
            b.lampe_mur(4, 2.5)
# dalle de l'étage, coursive
b.bloc(X0 - .1, Y0 - .1, H1, 4.7, Y1 + .1, H1 + .16, 'ardoise', haut='gris', sans='')
Z = H1 + .16
R = [(-4.75, -3.15, Z), (-4.75, 3.7, Z), (4.55, 3.7, Z), (4.55, 1.95, Z)]
b.rampe(R, .95, 'jaune', r=.03)
b.rampe([(-4.75, -3.15, Z), (-1.5, -3.15, Z), (1.6, -3.15, Z), (4.55, -3.15, Z), (4.55, .8, Z)], .95, 'jaune', r=.03)

# --- étage vitré ---
x0, y0, x1, y1, H2 = -3.5, -2.0, 2.4, 2.9, 5.55
for nom, L, rep in b.mur4(x0, y0, x1, y1):
    with rep:
        b.pave([(0, Z, L, Z + .8, 'blanc_sale'), (0, Z + .8, L, 5.2, 'gris_fonce'), (0, 5.2, L, H2, 'blanc_sale')], lambda x, z: (x, 0, z))
        n = 4 if nom in ('avant', 'arriere') else 3
        porte = nom == 'droite'
        for i in range(n):
            a, c = .14 + (L - .2) * i / n, (L - .2) * (i + 1) / n
            if porte and i == 2:
                b.quad(a, Z, c, 5.1, -.03, 'bleu_fonce')
                b.quad(a + .25, Z + 1.1, c - .25, 4.9, -.05, 'verre_clair')
                continue
            on = nom == 'avant' and i in (1, 2)
            b.quad(a, Z + .88, c, 5.14, -.03, 'fenetre_chaude' if on else b.r.choice(['verre', 'verre_clair']), on)
            if on:  # stores vénitiens baissés
                for k in range(5):
                    zz = Z + 1.1 + k * .25
                    b.quad(a, zz, c, zz + .09, -.05, 'tissu_beige')
        if nom == 'avant':
            b.box((5.3, .1, .56), (L / 2, -.05, H2 + .1), 'ardoise', sans='bd')
            b.texte('CAPITAINERIE', .36, (L / 2, -.115, H2 + .2), 'blanc_sale', e=.07, saillie=.012)
b.bloc(x0 - .45, y0 - .45 + .5, H2, x1 + .45, y1 + .45, H2 + .18, 'ardoise', sans='')
b.bloc(x0 - .45, y0 - .04, H2, x1 + .45, y0 + .05, H2 + .1, 'ardoise', sans='')
b.bloc(x0 - .2, y0 + .3, H2 + .18, x1 + .2, y1 + .2, H2 + .26, 'gris_nuit')
ZT = H2 + .26
b.clim((-1.9, 1.6, ZT), 0, 1.2, .9, .7)
b.parabole((.4, 1.9, ZT), 30, .42)
b.flaque(-.4, .2, .4, ZT)
b.tuyau((-2.9, 0, ZT), .5)
# mât : vergue, drapeaux, feu
b.tube((1.7, .4, ZT), (1.7, .4, 7.75), .06, 'blanc_sale', 5)
b.tube((.8, .4, 7.0), (2.6, .4, 7.0), .035, 'blanc_sale', 4)
b.box((.14, .14, .16), (1.7, .4, 7.75), 'neon_menthe', True, sans='b')
for x, c in ((1.0, 'rouge_fonce'), (2.15, 'bleu_fonce')):
    b.forme([(x, 6.5), (x + .4, 6.45), (x + .4, 6.85), (x, 6.95)], .4, c)
    b.face([(x, .41, 6.95), (x + .4, .41, 6.85), (x + .4, .41, 6.45), (x, .41, 6.5)], c)

# --- escalier extérieur, le long du flanc droit ---
n = 9
for i in range(n):
    b.box((1.1, .42, .07), (4.0, -3.0 + (i + .5) * .4, .28 + i * .31), 'metal', haut='gris', sans='')
for x in (3.42, 4.58):
    b.tube((x, -3.15, .1), (x, .8, H1 + .1), .07, 'metal_fonce', 4)
    b.tube((x, -3.15, 1.05), (x, .8, H1 + 1.05), .03, 'jaune', 3)
    for k in (.0, .5):
        b.tube((x, -3.15 + k * 3.95, .1 + k * 2.9), (x, -3.15 + k * 3.95, 1.05 + k * 2.9), .03, 'jaune', 3)
for y in (.95, 3.6):
    b.box((.14, .14, H1), (4.5, y, 0), 'metal_fonce', sans='bt')

b.bloc(-5, -3.9, 0, 5, 4, .04, 'beton')
b.tonneau((4.0, 2.4, .04), 'bleu_fonce', .28, .85, 'crepi_bleu')
b.box((.9, .7, .6), (-4.1, -3.55, .04), 'bois', haut='bois_clair')
for i in range(2):
    b.pneu((2.6, -3.55, .04 + i * .2), r=.32)
b.objet('corps')
clan.empty('neon', (-.55, y0 - .3, 4.4))
sortir('bureau_port')
