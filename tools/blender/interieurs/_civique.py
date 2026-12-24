"""Aides des meubles de lieux publics (V4) : barreaux, rampes, chaises, vitres sans transparence.

Le jeu n'a pas de matériau transparent : une vitre est un cadre vide traversé de reflets clairs.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _meubles import *  # noqa: F401,F403
from _meubles import Matrix, Vector, anneaux, barre, bloc, face, math, plaque, decal  # noqa: F401
from _meubles import bandes, bpy, clan, debut, disque, livrer, oreiller, ovale, tourne  # noqa: F401
import _outils


def groupe(dessin, x=0.0, y=0.0, deg=0.0, z=0.0):
    """Dessine à l'origine, face vers -Y, puis tourne et déplace l'ensemble."""
    n = len(_outils._pieces)
    dessin()
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(deg), 4, 'Z')
    for o in _outils._pieces[n:]:
        o.data.transform(m)


def barreau(x, y, z0, z1, r, color, n=5):
    """Barreau rond vertical, sans bouts : 2 n triangles."""
    anneaux([[(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z) for i in range(n)] for z in (z0, z1)], color, bouts=False)


def rampe(pts, larg, z0, z1, color, sans_dessous=False):
    """Poutre à section carrée qui suit un tracé [(x, y)]."""
    n, coupes = len(pts), []
    for i, p in enumerate(pts):
        a, b = Vector(pts[max(0, i - 1)]), Vector(pts[min(n - 1, i + 1)])
        d = (b - a).normalized()
        s = Vector((-d.y, d.x)) * larg / 2
        p = Vector(p)
        coupes.append([(p.x - s.x, p.y - s.y, z0), (p.x - s.x, p.y - s.y, z1), (p.x + s.x, p.y + s.y, z1), (p.x + s.x, p.y + s.y, z0)])
    return anneaux(coupes, color)


def reflets(q, bandes_, color='fenetre_froide', off=.002):
    """Traits de lumière en biais sur une vitre : [(u, v bas, v haut, largeur, pente)]."""
    for u, v0, v1, w, p in bandes_:
        decal(q, [(u, v0), (u + w, v0), (u + w + p, v1), (u + p, v1)], color, off)


def chaise(bois, assise, dossier=.80, l=.42, pied=.035):
    """Chaise simple, face vers -Y, centrée sur l'assise : 58 triangles."""
    k, h = l / 2, .44
    for x in (-k + pied / 2, k - pied / 2):
        bloc(x - pied / 2, x + pied / 2, -k, -k + pied, 0, h, bois, 'ud')
        bloc(x - pied / 2, x + pied / 2, k - pied, k, 0, dossier - .02, bois, 'ud')
    bloc(-k, k, -k - .01, k - pied, h, h + .04, assise, 'd')
    bloc(-k, k, k - pied - .005, k + .005, dossier - .24, dossier, assise, '')


def pile(x, y, z, couleurs, lx=.24, ly=.32, e=.03, decale=7):
    """Dossiers empilés, un peu de travers. Rend la hauteur du dessus."""
    for i, c in enumerate(couleurs):
        tourne(bloc(x - lx / 2, x + lx / 2, y - ly / 2, y + ly / 2, z, z + e, c, 'd'), (x, y, 0), 'Z', decale * (-1) ** i * (1 + i % 3 * .6))
        z += e
    return z


def tasse(x, y, z, color, h=.085, r=.035, dedans='bois_fonce'):
    bandes([ovale(x, y, r * .85, r * .85, z, 6), ovale(x, y, r, r, z + h, 6), ovale(x, y, r * .7, r * .7, z + h, 6)], color)
    disque(x, y, r * .7, z + h - .004, dedans, 6)
