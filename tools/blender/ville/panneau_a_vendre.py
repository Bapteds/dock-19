"""Panneau « À VENDRE » sur piquet, écrit des deux côtés (la caméra tourne), avec une petite maison.

Lettres pleines puis évidées par des aplats de la couleur du fond : 46 triangles par face, maison comprise.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

FOND, ENCRE = 'blanc', 'rouge'
b = debut(5)
W, Z0, Z1, EP = .8, .86, 1.6, .03

# Lettre = (pleins, évidements), points (x, z) entre 0 et 1, sens antihoraire vu de face.
R = lambda x0, z0, x1, z1: [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
LETTRES = {
    'À': ([[(0, 0), (1, 0), (.5, 1)], [(.42, 1.08), (.62, 1.08), (.4, 1.32), (.14, 1.32)]], [[(.3, 0), (.7, 0), (.62, .2), (.38, .2)], [(.41, .36), (.59, .36), (.5, .62)]]),
    'V': ([[(.34, 0), (.66, 0), (1, 1), (0, 1)]], [[(.5, .3), (.7, 1), (.3, 1)]]),
    'E': ([R(0, 0, 1, 1)], [R(.32, .18, 1, .41), R(.32, .59, 1, .82)]),
    'N': ([R(0, 0, 1, 1)], [[(.27, 0), (.7, 0), (.27, .62)], [(.73, 1), (.3, 1), (.73, .38)]]),
    'D': ([[(0, 0), (.62, 0), (1, .3), (1, .7), (.62, 1), (0, 1)]], [R(.3, .19, .68, .81)]),
    'R': ([R(0, .4, 1, 1), R(0, 0, .3, .4), [(.62, 0), (1, 0), (.72, .4), (.36, .4)]], [R(.3, .58, .7, .83)]),
}


def ecrire(mot, x, z, l, h, pas):
    for c in mot:
        for y, polys, col in zip((-.012, -.022), LETTRES[c], (ENCRE, FOND)):
            for p in polys:
                b.forme([(x + px * l, z + pz * h) for px, pz in p], y, col)
        x += pas


for rz in (0, 180):
    with b.at((0, -EP / 2 if rz == 0 else EP / 2, 0), rz):
        ecrire('VENDRE', -.36, Z0 + .09, .095, .23, .125)
        ecrire('À', .06, Z0 + .41, .19, .22, 0)
        b.forme([(-.29, Z0 + .56), (-.01, Z0 + .56), (-.15, Z0 + .69)], -.012, ENCRE)   # maison
        b.forme([(-.26, Z0 + .41), (-.04, Z0 + .41), (-.04, Z0 + .56), (-.26, Z0 + .56)], -.012, ENCRE)
        for x, z, l, h in ((-.22, .41, .065, .11), (-.12, .46, .05, .06)):              # porte, fenêtre
            b.quad(x, Z0 + z, x + l, Z0 + z + h, -.022, FOND)
b.box((W, EP, Z1 - Z0), (0, 0, Z0), FOND, sans='')
b.tube((0, 0, 0), (0, 0, Z0), .035, 'bois_fonce', 4)
fin(b, 'panneau_a_vendre', dos=True)
