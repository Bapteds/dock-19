"""Grue de quai : portique à 4 pieds, flèche jaune en treillis vers -Y (l'eau), contrepoids à l'arrière."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

b = debut(61)
F, J, Mt = 'gris_nuit', 'jaune', 'metal_fonce'


def lerp(p, q, k):
    return tuple(a + (c - a) * k for a, c in zip(p, q))


# --- portique ---
bas = [(-2.55, -2.55, .7), (2.55, -2.55, .7), (2.55, 2.55, .7), (-2.55, 2.55, .7)]
haut = [(-1.35, -1.35, 9), (1.35, -1.35, 9), (1.35, 1.35, 9), (-1.35, 1.35, 9)]
for i in range(4):
    x, y, _z = bas[i]
    b.box((.86, .86, .12), (x, y, 0), 'beton')
    b.box((.74, .74, .72), (x, y, .1), J)
    for _, L, rep in b.mur4(x - .37, y - .37, x + .37, y + .37):
        with rep:
            for k in range(2):
                a = .06 + k * .34
                b.forme([(a, .14), (a + .16, .14), (a + .3, .78), (a + .14, .78)], -.012, 'noir')
    b.tube(bas[i], haut[i], .24, F, 4)
niv = [0, .36, .7, 1]
for k, z in enumerate(niv[1:3]):
    for i in range(4):
        b.tube(lerp(bas[i], haut[i], z), lerp(bas[(i + 1) % 4], haut[(i + 1) % 4], z), .13, F, 4)
for k in range(1, 3):
    for i in range(4):
        j = (i + 1) % 4
        b.tube(lerp(bas[i], haut[i], niv[k]), lerp(bas[j], haut[j], niv[k + 1]), .085, Mt, 4)
        b.tube(lerp(bas[j], haut[j], niv[k]), lerp(bas[i], haut[i], niv[k + 1]), .085, Mt, 4)
for i in range(4):  # jambes de force basses, au-dessus du passage
    j = (i + 1) % 4
    m = lerp(lerp(bas[i], haut[i], .36), lerp(bas[j], haut[j], .36), .5)
    b.tube(lerp(bas[i], haut[i], .16), m, .085, Mt, 4)
    b.tube(lerp(bas[j], haut[j], .16), m, .085, Mt, 4)
# échelle à crinoline sur le côté +X
for y in (-.22, .22):
    b.tube((2.5, y, 3.6), (1.62, y, 9.2), .035, J, 3)
for i in range(11):
    k = (i + .5) / 11
    b.tube((2.5 - .88 * k, -.22, 3.6 + 5.6 * k), (2.5 - .88 * k, .22, 3.6 + 5.6 * k), .025, J, 3)

# --- plate-forme, machinerie, cabine ---
b.box((4.4, 4.4, .22), (0, 0, 9), F, haut='gris', sans='')
b.rampe([(-2.15, -2.15, 9.22), (-2.15, 2.15, 9.22), (2.15, 2.15, 9.22), (2.15, -2.15, 9.22), (-2.15, -2.15, 9.22)], 1.0, J, r=.035)
b.cyl(1.25, .5, (0, 0, 9.22), Mt, 8)
b.box((2.3, 6.0, .3), (0, 1.7, 9.72), F, sans='')
b.box((2.1, 2.9, 2.1), (0, 1.0, 10.02), F, haut=Mt)
for s in (-1, 1):
    with b.at((s * 1.05, 1.0, 0), 90 * s):
        for k in range(4):
            b.quad(-.9, 10.4 + k * .3, .5, 10.55 + k * .3, -.02, 'noir')
b.box((2.5, 1.5, 1.7), (0, 3.95, 9.5), 'beton', haut='beton_clair', sans='')  # contrepoids
b.box((2.54, .5, 1.74), (0, 3.95, 9.48), J, sans='')
# cabine vitrée, à droite de la flèche
b.box((1.5, 1.9, .16), (1.45, -1.75, 9.6), Mt, sans='')
b.box((1.4, 1.8, 1.75), (1.45, -1.75, 9.76), F, haut='gris', sans='b')
with b.at((.75, -2.65, 0)):
    b.quad(.1, 10.25, 1.3, 11.35, -.02, 'fenetre_chaude', True)
    b.quad(.66, 10.25, .74, 11.35, -.04, F)
with b.at((2.15, -2.65, 0), 90):
    b.quad(.12, 10.35, 1.15, 11.35, -.02, 'fenetre_chaude', True)
b.box((1.6, 2.0, .1), (1.45, -1.75, 11.51), Mt, sans='')

# --- tour en A ---
top = (0, .3, 18.4)
pts = [(-.9, -.4, 12.1), (.9, -.4, 12.1), (.9, 2.0, 12.1), (-.9, 2.0, 12.1)]
t2 = [(-.28, .05, 18.2), (.28, .05, 18.2), (.28, .6, 18.2), (-.28, .6, 18.2)]
for i in range(4):
    b.tube(pts[i], t2[i], .12, F, 4)
    j = (i + 1) % 4
    for k in (.3, .62):
        b.tube(lerp(pts[i], t2[i], k), lerp(pts[j], t2[j], k), .07, Mt, 3)
    b.tube(lerp(pts[i], t2[i], 0), lerp(pts[j], t2[j], .3), .055, Mt, 3)
    b.tube(lerp(pts[j], t2[j], .3), lerp(pts[i], t2[i], .62), .055, Mt, 3)
b.box((.9, .9, .3), (0, .32, 18.2), F, sans='')
b.tube((0, .32, 18.5), (0, .32, 19.5), .05, Mt, 4)
b.box((.26, .26, .3), (0, .32, 19.5), 'neon_rouge', True, sans='')

# --- flèche : 7 travées, 4 membrures ---
A, Z = [(-.75, -1.2, 11.9), (.75, -1.2, 11.9), (.62, -1.2, 13.3), (-.62, -1.2, 13.3)], [(-.35, -11.1, 15.1), (.35, -11.1, 15.1), (.3, -11.1, 15.7), (-.3, -11.1, 15.7)]
for p, q in zip(A, Z):
    b.tube(p, q, .085, J, 4)
T = 7
for k in range(T):
    c, d = k / T, (k + 1) / T
    for i in range(4):
        j = (i + 1) % 4
        p, q = (i, j) if k % 2 else (j, i)
        b.tube(lerp(A[p], Z[p], c), lerp(A[q], Z[q], d), .045, J, 3)
    if k:
        for i in range(4):
            b.tube(lerp(A[i], Z[i], c), lerp(A[(i + 1) % 4], Z[(i + 1) % 4], c), .045, J, 3)
b.box((.9, .4, .8), (0, -11.05, 15.0), J, sans='')
b.box((.18, .18, .22), (0, -11.05, 15.8), 'neon_rouge', True, sans='b')
for s in (-1, 1):  # haubans et tirants
    b.tube((s * .3, .1, 18.3), (s * .3, -10.7, 15.75), .035, 'noir', 3)
    b.tube((s * .3, .1, 18.3), (s * .5, -5.6, 14.55), .035, 'noir', 3)
    b.tube((s * .35, .6, 18.3), (s * .9, 4.3, 11.2), .05, 'noir', 3)
# chariot, câbles, palonnier : tout reste au-dessus de 8 m
b.box((1.1, .9, .4), (0, -8.6, 13.7), F, sans='')
for x in (-.35, .35):
    for y in (-8.85, -8.35):
        b.tube((x, y, 13.7), (x * .6, y, 9.75), .025, 'noir', 3)
b.box((.55, .6, .55), (0, -8.6, 9.25), J, sans='')
b.box((.28, 2.6, .2), (0, -8.6, 8.95), J, sans='')
for y in (-9.8, -7.4):
    b.box((1.5, .22, .2), (0, y, 8.75), J, sans='')
fin(b, 'grue', dos=True, neon=(0, .32, 19.65))
