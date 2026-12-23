"""Aides des meubles d'intérieur : les volumes de `objets/_outils.py`, plus coussins, bacs, contours arrondis.

Repère Blender : avant vers -Y, dos au mur vers +Y, origine au sol et au centre.
`livrer(id)` recale le modèle sur la taille exacte du catalogue, puis exporte.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'objets'))
from _outils import *  # noqa: F401,F403
from _outils import bpy, clan, garde, Vector, Matrix, debut, fusion, bloc, anneaux, face, plaque, decal, tour, barre, rayures, profil, peindre  # noqa: F401

TRIS, OCTETS = 400, 15 * 1024


def tourne(obj, centre, axe, deg):
    """Tourne une pièce autour d'un point. Rend la pièce."""
    c = Vector(centre)
    obj.data.transform(Matrix.Translation(c) @ Matrix.Rotation(math.radians(deg), 4, axe) @ Matrix.Translation(-c))
    return obj


def coussin(x0, x1, y0, y1, z0, z1, color, c=.04, bombe=0.0):
    """Volume mou : arêtes du haut cassées, dessus bombé en option. Pas de dessous."""
    def r(d, z):
        return [(x0 + d, y0 + d, z), (x1 - d, y0 + d, z), (x1 - d, y1 - d, z), (x0 + d, y1 - d, z)]
    v = r(c * .35, z0) + r(0, z1 - c * 1.2) + r(c, z1 - bombe)
    f = [(k + i, k + (i + 1) % 4, k + 4 + (i + 1) % 4, k + 4 + i) for k in (0, 4) for i in range(4)]
    if bombe:
        v.append(((x0 + x1) / 2, (y0 + y1) / 2, z1))
        f += [(8 + i, 8 + (i + 1) % 4, 12) for i in range(4)]
    else:
        f.append((8, 9, 10, 11))
    return garde(clan.mesh('coussin', v, f, color))


def oreiller(cx, cy, cz, lx, ly, e, color, pente=0.0, lacet=0.0):
    """Oreiller posé à plat (épaisseur e), puis penché vers l'avant et tourné."""
    def r(k, z):
        x, y = lx / 2 * k, ly / 2 * k
        return [(-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    o = anneaux([r(.80, 0), r(1, e * .45), r(.74, e)], color)
    tourne(o, (0, 0, 0), 'X', pente)
    tourne(o, (0, 0, 0), 'Z', lacet)
    o.data.transform(Matrix.Translation((cx, cy, cz)))
    return o


def pieds(xs, ys, h, e, color, bas=None):
    b = e if bas is None else bas
    for x in xs:
        for y in ys:
            anneaux([[(x + i * w / 2, y + j * w / 2, z) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for z, w in ((0, b), (h, e))], color, bouts=False)


def bac(x0, x1, y0, y1, z0, z1, color, fond, s=.03):
    """Intérieur d'un évier : parois vues de dedans et fond."""
    v = [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (x0 + s, y0 + s, z0), (x1 - s, y0 + s, z0), (x1 - s, y1 - s, z0), (x0 + s, y1 - s, z0)]
    garde(clan.mesh('bac', v, [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)], color))
    garde(clan.mesh('fond', v[4:], [(0, 1, 2, 3)], fond))


def cadre(x0, x1, y0, y1, a0, a1, b0, b1, z, color):
    """Dessus percé d'un trou (a, b) : 8 triangles."""
    v = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (a0, b0, z), (a1, b0, z), (a1, b1, z), (a0, b1, z)]
    return garde(clan.mesh('cadre', v, [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)], color))


def ovale(cx, cy, rx, ry, z, n=8, p=2.0, decale=.5):
    """Contour arrondi : p = 2 ellipse, plus grand = rectangle aux coins ronds."""
    out = []
    for i in range(n):
        t = 2 * math.pi * (i + decale) / n
        c, s = math.cos(t), math.sin(t)
        out.append((cx + rx * math.copysign(abs(c) ** (2 / p), c), cy + ry * math.copysign(abs(s) ** (2 / p), s), z))
    return out


def bandes(rings, color, fond=None, neon=False):
    """Peau ouverte entre des contours antihoraires : dehors en montant, dessus en rétrécissant, dedans en descendant."""
    n = len(rings[0])
    v = [q for r in rings for q in r]
    f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(rings) - 1) for i in range(n)]
    o = garde(clan.mesh('bandes', v, f, color, neon=neon))
    if fond:
        garde(clan.mesh('fond', rings[-1], [tuple(range(n))], fond))
    return o


def disque(cx, cy, r, z, color, n=8, neon=False):
    return garde(clan.mesh('disque', ovale(cx, cy, r, r, z, n), [tuple(range(n))], color, neon=neon))


def rond(cx, cz, r, y, color, n=8, neon=False):
    """Disque vertical vu de l'avant."""
    return garde(clan.mesh('rond', [(x, y, z) for x, z, _ in ovale(cx, cz, r, r, 0, n)], [tuple(range(n))], color, neon=neon))


def capiton(x0, x1, z0, z1, y, relief, nx, nz, color):
    """Panneau capitonné vu de l'avant : pointes en saillie."""
    v, f = [], []
    for i in range(nx):
        for j in range(nz):
            a, b = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            c, d = z0 + (z1 - z0) * j / nz, z0 + (z1 - z0) * (j + 1) / nz
            k = len(v)
            v += [(a, y, c), (b, y, c), (b, y, d), (a, y, d), ((a + b) / 2, y - relief, (c + d) / 2)]
            f += [(k + m, k + (m + 1) % 4, k + 4) for m in range(4)]
    return garde(clan.mesh('capiton', v, f, color))


def recaler(nom, tolerance=.05):
    """Taille, centre et sol exacts du catalogue. Un écart de plus de 5 % est une erreur de dessin."""
    lo, hi = clan.bounds()
    sx, sz, sy = clan.CATALOGUE[nom]['size']
    k = [w / (hi[i] - lo[i]) for i, w in enumerate((sx, sy, sz))]
    if any(abs(f - 1) > tolerance for f in k):
        raise SystemExit(f'[clan] {nom} refusé : taille {[round(hi[i] - lo[i], 3) for i in range(3)]}, prévu {[sx, sy, sz]}')
    d = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for o in bpy.context.scene.objects:
        o.location = Vector((o.location + d)[i] * k[i] for i in range(3))
        if o.type == 'MESH':
            o.data.transform(Matrix.Diagonal((*k, 1)))


def livrer(nom, points=(), cale=True):
    """Réunit les pièces, pose les points d'attache, recale et exporte."""
    fusion(nom)
    for n, p in points:
        clan.empty(n, p)
    if cale:
        recaler(nom)
    if clan.triangles() > TRIS:
        raise SystemExit(f'[clan] {nom} refusé : {clan.triangles()} triangles, {TRIS} au plus')
    clan.export(nom)
