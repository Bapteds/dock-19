"""Petit cargo « Margot II » : avant vers -Y, coque en 5 sections, passerelle à l'arrière. Ligne d'eau à z=-1,2."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

b = debut(80)
# (y, demi-largeur au fond, demi-largeur au plat-bord, hauteur du plat-bord)
S = [(-12.95, .05, .3, 3.0), (-10.2, 1.5, 2.5, 2.6), (-6.4, 3.0, 3.75, 2.1), (4, 3.4, 3.9, 2.0), (10, 3.2, 3.8, 2.2), (12.9, 2.5, 3.3, 2.5)]
BASE, PONT = -1.2, 1.1


def cote(k, z, s):
    y, f, h, t = S[k]
    u = (z - BASE) / (t - BASE)
    return (s * (f + (h - f) * u), y - (.55 * u if k == 0 else 0) * 0, z)


for s in (-1, 1):
    for k in range(5):
        t0, t1 = S[k][3], S[k + 1][3]
        for za, zb, c in ((lambda t: BASE, lambda t: .15, 'rouille'), (lambda t: .15, lambda t: .42, 'blanc_sale'), (lambda t: .42, lambda t: t - .16, 'gris_nuit'), (lambda t: t - .16, lambda t: t, 'blanc_sale')):
            p = [cote(k, za(t0), s), cote(k + 1, za(t1), s), cote(k + 1, zb(t1), s), cote(k, zb(t0), s)]
            b.face(p if s > 0 else p[::-1], c)
        # face intérieure du pavois et liston
        e = .22
        q = [cote(k, t0, s), cote(k + 1, t1, s)]
        r = [(max(abs(p[0]) - e, .02) * s, p[1], p[2]) for p in q]
        b.face([q[0], q[1], r[1], r[0]] if s > 0 else [r[0], r[1], q[1], q[0]], 'metal')
        d = [(p[0], p[1], PONT) for p in r]
        b.face([r[0], r[1], d[1], d[0]] if s > 0 else [d[0], d[1], r[1], r[0]], 'gris_fonce')
        b.face([(0, S[k][0], PONT), d[0], d[1], (0, S[k + 1][0], PONT)] if s > 0 else [(0, S[k + 1][0], PONT), d[1], d[0], (0, S[k][0], PONT)], 'gris')
# tableau arrière et étrave
f, h, t = S[5][1:]
b.face([(f, 12.9, BASE), (-f, 12.9, BASE), (-h, 12.9, t), (h, 12.9, t)], 'gris_nuit')
b.face([(h, 12.68, t), (-h, 12.68, t), (-h, 12.68, PONT), (h, 12.68, PONT)][::-1], 'gris_fonce')
b.face([(h, 12.68, t), (h, 12.9, t), (-h, 12.9, t), (-h, 12.68, t)], 'metal')
f, h, t = S[0][1:]
b.face([(-f, -12.95, BASE), (f, -12.95, BASE), (h, -12.95, t), (-h, -12.95, t)], 'rouille')
b.face([(-h, -12.95, t), (h, -12.95, t), (0, -12.4, t)], 'metal')
# traînées de rouille, nom, hublots, pneus sur les deux bords
for s in (-1, 1):
    with b.at((s * 3.97, 0, 0), 90 * s):
        u = lambda y: y * s
        for y, l, z in ((-3.5, .5, 1.4), (1.2, .8, 1.2), (3.2, .4, 1.6)):
            b.forme([(u(y) - l * .3, z - 1.0), (u(y) + l * .1, z - .8), (u(y) + l / 2, z), (u(y) - l / 2, z)], .06, 'rouille')
        for y in (5.6, 7.0, 8.4):
            b.disque(u(y), 1.15, .22, -.02, 'metal', n=6)
            b.disque(u(y), 1.15, .15, -.04, 'fenetre_chaude', True, n=6)
        with b.at((u(-1.2), 0, .75), rx=90):
            b.pneu((0, 0, 0), r=.4, e=.14, n=8)
    # nom, posé sur la joue avant (entre les sections 2 et 3), incliné comme la tôle
    pa, pc = cote(1, 1.2, s), cote(2, 1.2, s)
    if s < 0:
        pa, pc = pc, pa
    with b.at(tuple((i + j) / 2 for i, j in zip(pa, pc)), math.degrees(math.atan2(pc[1] - pa[1], pc[0] - pa[0])), rx=14):
        b.texte('MARGOT II', .5, (0, -.2, -.2), 'blanc_sale', e=.1, saillie=.012)
with b.at((0, 12.9, 0), 180):
    b.texte('MARGOT II', .55, (0, -.03, 1.35), 'blanc_sale', e=.1, saillie=.012)

# --- cale et conteneurs ---
b.box((5.9, 12.2, .45), (0, -2.0, PONT), 'metal_fonce', haut='gris_fonce')
for x, y, z, c, rz in ((-1.32, -5.0, 0, 'petrole', 0), (1.32, -5.0, 0, 'brique', 0), (-1.32, 1.05, 0, 'bleu_fonce', 0), (1.32, 1.05, 0, 'petrole', 0), (-1.25, 1.0, 2.6, 'blanc_sale', 2)):
    b.conteneur((x, y, PONT + .45 + z), c, rz=rz, detail=False, rouille=False, nerv=4)
# gaillard d'avant : treuil, mât de charge
b.box((1.5, 1.0, .7), (0, -9.4, PONT), 'metal_fonce', haut='metal')
b.cyl(.3, 1.8, (-.9, -9.4, PONT + .6), 'noir', 6, 'x', bouts='tb')
b.tube((0, -8.5, PONT), (0, -8.5, 6.2), .13, 'jaune', 5)
b.box((.2, .2, .2), (0, -8.5, 6.2), 'phare', True, sans='b')
b.tube((0, -8.4, 2.4), (0, -4.6, 5.9), .08, 'jaune', 4)
b.tube((0, -8.5, 6.1), (0, -4.6, 5.9), .025, 'noir', 3)
for x in (-1.6, 1.6):
    b.cyl(.14, .4, (x, -9.6, PONT), 'noir', 6)

# --- passerelle ---
YA, YB = 5.4, 11.2
b.bloc(-3.1, YA, PONT, 3.1, YB, 3.5, 'blanc_sale', haut='gris')
b.bloc(-2.5, YA + .5, 3.5, 2.5, YB - 1.4, 5.7, 'blanc_sale', haut='gris')
b.bloc(-2.2, YA + .3, 5.7, 2.2, YA + 3.0, 7.5, 'blanc_sale')
b.bloc(-2.5, YA, 7.5, 2.5, YA + 3.3, 7.66, 'ardoise', sans='')
for nom, L, rep in b.mur4(-3.1, YA, 3.1, YB):
    with rep:
        b.quad(0, 1.1, L, 1.5, -.015, 'rouille')
        for i in range(3):
            x = L * (i + .5) / 3
            on = nom != 'arriere' or i == 1
            b.disque(x, 2.6, .28, -.02, 'metal', n=6)
            b.disque(x, 2.6, .2, -.04, 'fenetre_chaude' if on else 'verre', on, n=6)
for nom, L, rep in b.mur4(-2.5, YA + .5, 2.5, YB - 1.4):
    with rep:
        for i in range(2 if nom != 'avant' else 3):
            n = 2 if nom != 'avant' else 3
            x = L * (i + .5) / n
            on = (nom, i) in (('droite', 0), ('gauche', 1), ('avant', 1))
            b.quad(x - .45, 4.3, x + .45, 5.1, -.02, 'fenetre_chaude' if on else 'verre', on)
        if nom in ('droite', 'gauche'):  # bouées
            b.disque(L / 2, 4.7, .34, -.05, 'rouge', n=8)
            b.disque(L / 2, 4.7, .17, -.07, 'blanc_sale', n=8)
for nom, L, rep in b.mur4(-2.2, YA + .3, 2.2, YA + 3.0):
    with rep:
        n = 4 if nom in ('avant', 'arriere') else 2
        for i in range(n):
            a, c = .1 + (L - .1) * i / n, (L - .1) * (i + 1) / n
            on = nom != 'arriere'
            b.quad(a, 6.45, c, 7.3, -.02, 'fenetre_chaude' if on else 'verre', on)
b.rampe([(-3.0, YA + .05, 3.5), (-3.0, YB - .05, 3.5), (0, YB - .05, 3.5), (3.0, YB - .05, 3.5), (3.0, YA + .05, 3.5)], .9, 'blanc_sale', r=.03)
b.rampe([(-2.4, YA + 3.1, 5.7), (-2.4, YB - 1.5, 5.7), (2.4, YB - 1.5, 5.7), (2.4, YA + 3.1, 5.7)], .85, 'blanc_sale', r=.03)
b.cyl(.62, 2.0, (0, YB - 2.2, 5.7), 'rouge_fonce', 8, r2=.5, dessus='noir')
b.cyl(.58, .35, (0, YB - 2.2, 6.7), 'blanc_sale', 8, r2=.56, bouts='')
b.tube((0, YA + 1.6, 7.6), (0, YA + 1.6, 9.5), .07, 'metal_fonce', 5)
b.tube((-1.0, YA + 1.6, 8.7), (1.0, YA + 1.6, 8.7), .04, 'metal_fonce', 4)
b.box((1.5, .16, .2), (0, YA + 1.2, 8.0), 'blanc_sale', rz=25)
b.box((.22, .22, .26), (0, YA + 1.6, 9.5), 'neon_rouge', True, sans='b')
b.box((.5, .5, .4), (1.4, YA + 2.2, 7.66), 'gris_clair')
b.box((1.3, .8, .5), (-2.0, 12.0, PONT), 'petrole', rz=8)
b.carton((1.9, 12.0, PONT), .7, 15)
fin(b, 'bateau', dos=True, neon=(0, YA + 1.6, 9.65))
