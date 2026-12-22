"""Aides communes des scripts `objets`. Les pièces créées s'accumulent, `fusion(nom)` les réunit.

Convention : `a` = distance vers l'AVANT (y Blender = -a). Côté droit du modèle = x négatif.
Faces d'une boîte : f avant (-y), b arrière (+y), r (+x), l (-x), u dessus, d dessous.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bmesh
import bpy
import clan
from mathutils import Matrix, Vector

_pieces = []


def debut():
    clan.reset()
    _pieces.clear()
    # Les faces retournées deviennent des trous dans l'aperçu : on les voit tout de suite.
    bpy.context.scene.display.shading.show_backface_culling = True


def garde(obj):
    _pieces.append(obj)
    return obj


def fusion(nom, origin=(0, 0, 0)):
    obj = clan.join(nom, list(_pieces), origin)
    _pieces.clear()
    return obj


def exporter(nom, dos=False):
    if dos:
        clan.preview(nom, suffix='_dos', front=False)
    clan.export(nom)


def _dehors(obj):
    """Normales vers l'extérieur, pour un volume fermé."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


# --- volumes -------------------------------------------------------------------------------------

_FACES = {'d': (0, 3, 2, 1), 'u': (4, 5, 6, 7), 'f': (0, 1, 5, 4), 'r': (1, 2, 6, 5), 'b': (2, 3, 7, 6), 'l': (3, 0, 4, 7)}


def bloc(x0, x1, y0, y1, z0, z1, color, sans='', neon=False, serre=0.0):
    """Boîte par ses bornes. `sans` = faces cachées à ne pas créer. `serre` = retrait du dessus en x et y."""
    s = serre
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0 + s, y0 + s, z1), (x1 - s, y0 + s, z1), (x1 - s, y1 - s, z1), (x0 + s, y1 - s, z1)]
    return garde(clan.mesh('bloc', v, [f for k, f in _FACES.items() if k not in sans], color, neon=neon))


def anneaux(rings, color, neon=False, bouts=True):
    """Volume tendu entre des contours ayant le même nombre de points."""
    n = len(rings[0])
    v = [p for r in rings for p in r]
    f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
         for k in range(len(rings) - 1) for i in range(n)]
    if bouts:
        f += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return garde(_dehors(clan.mesh('anneaux', v, f, color, neon=neon)))


def _retrait(pts, d):
    """Contour fermé réduit de d vers l'intérieur."""
    aire = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))
    s = 1 if aire > 0 else -1
    out = []
    for i, p in enumerate(pts):
        p, a, b = Vector(p), Vector(pts[i - 1]), Vector(pts[(i + 1) % len(pts)])
        d1, d2 = (p - a).normalized(), (b - p).normalized()
        n1, n2 = Vector((-d1.y, d1.x)) * s, Vector((-d2.y, d2.x)) * s
        out.append(tuple(p + (n1 + n2) * (d / max(0.4, 1 + n1.dot(n2)))))
    return out


def profil(pts, demi, color, chanfrein=0.0, x=0.0, neon=False):
    """Silhouette de côté [(a, z)] extrudée en x sur +/- demi, arêtes latérales chanfreinées."""
    def anneau(px, p):
        return [(x + px, -a, z) for a, z in p]
    if chanfrein:
        petit = _retrait(pts, chanfrein)
        k = demi - chanfrein
        return anneaux([anneau(-demi, petit), anneau(-k, pts), anneau(k, pts), anneau(demi, petit)], color, neon)
    return anneaux([anneau(-demi, pts), anneau(demi, pts)], color, neon)


def tour(etapes, sides, color, x=0.0, z=0.0, neon=False, axe='a', tourne=0.5, bouts=True):
    """Solide de révolution [(position, rayon)] le long de l'avant ('a'), de 'z' ou de 'x' ; (x, z) = centre."""
    def pt(p, r, i):
        t = 2 * math.pi * (i + tourne) / sides
        c, s = r * math.cos(t), r * math.sin(t)
        if axe == 'a':
            return (x + c, -p, z + s)
        if axe == 'x':
            return (p, x + c, z + s)
        return (x + c, z + s, p)
    return anneaux([[pt(p, r, i) for i in range(sides)] for p, r in etapes], color, neon, bouts)


def barre(p, q, larg, haut, color, neon=False, vers=(0, 0, 1), bouts=True):
    """Poutre droite entre deux points."""
    p, q = Vector(p), Vector(q)
    d = (q - p).normalized()
    up = Vector(vers)
    if abs(d.dot(up)) > 0.98:
        up = Vector((0, 1, 0))
    s = d.cross(up).normalized() * larg / 2
    h = s.cross(d).normalized() * haut / 2
    return anneaux([[tuple(c + e) for e in (-s - h, s - h, s + h, -s + h)] for c in (p, q)], color, neon, bouts)


def peindre(obj, color, test, neon=False):
    """Repeint les faces dont test(centre, normale) est vrai."""
    idx = [p.index for p in obj.data.polygons if test(p.center, p.normal)]
    clan.paint(obj, color, neon, idx)
    return obj


# --- décalques : quad = (bas gauche, bas droite, haut droite, haut gauche) vu de l'extérieur --------

def face(x0, x1, y0, y1, z0, z1, cote):
    return {
        'f': ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)),
        'b': ((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)),
        'r': ((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)),
        'l': ((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)),
        'u': ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)),
    }[cote]


def _pose(quad, off):
    a, b, c, d = (Vector(p) for p in quad)
    n = (b - a).cross(d - a).normalized() * off
    return lambda u, v: tuple((a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v + n)


def decal(quad, uvs, color, off=0.006, neon=False):
    """Polygone plaqué, points (u, v) entre 0 et 1, sens antihoraire."""
    P = _pose(quad, off)
    return garde(clan.mesh('decal', [P(u, v) for u, v in uvs], [tuple(range(len(uvs)))], color, neon=neon))


def plaque(quad, u0, u1, v0, v1, color, off=0.006, neon=False):
    return decal(quad, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], color, off, neon)


def rayures(quad, premiere, derniere, off=0.0, neon=False, envers=False):
    """Un seul quad qui montre toute une suite de couleurs voisines de la palette (même ligne de 8)."""
    i, j = clan._INDEX[premiere], clan._INDEX[derniere]
    assert i // clan.GRID == j // clan.GRID and i <= j
    obj = plaque(quad, 0, 1, 0, 1, premiere, off, neon)
    e = 0.02 / clan.GRID
    u0, u1 = (i % clan.GRID) / clan.GRID + e, (j % clan.GRID + 1) / clan.GRID - e
    if envers:
        u0, u1 = u1, u0
    uv = obj.data.uv_layers.active.data
    for li, u in zip(obj.data.polygons[0].loop_indices, (u0, u1, u1, u0)):
        uv[li].uv[0] = u
    return obj


_POLICE = {
    'A': '757 55', 'B': '65656', 'C': '74447', 'D': '65556', 'E': '74647', 'F': '74644', 'G': '74557', 'H': '55755',
    'I': '22222', 'K': '55655', 'L': '44447', 'M': '57755', 'N': '65555', 'O': '75557', 'P': '75744', 'R': '75655',
    'S': '74717', 'T': '72222', 'U': '55557', 'V': '55552', 'X': '55255', 'Y': '55222', 'Z': '71247',
    '0': '75557', '1': '26222', '2': '71747', '3': '71317', '4': '55711', '5': '74717', '6': '74757', '7': '71122', '8': '75757', '9': '75717', ' ': '00000', '-': '00700',
}
_POLICE['A'] = '75755'
_LARGES = {'N': '9DB99'}  # 4 colonnes, en hexadécimal


def texte(quad, mot, u0, u1, v0, v1, color, off=0.012, neon=False):
    """Lettres en pixels 3 x 5, regroupées en rectangles, réunies en un seul maillage."""
    P = _pose(quad, off)
    total = sum(5 if ch in _LARGES else 4 for ch in mot) - 1
    verts, faces = [], []
    debut_lettre = 0
    for ch in mot:
        n_col = 4 if ch in _LARGES else 3
        k, debut_lettre = debut_lettre, debut_lettre + n_col + 1
        pris = {(c, r) for r, bits in enumerate(_LARGES.get(ch) or _POLICE[ch]) for c in range(n_col) if int(bits, 16) >> (n_col - 1 - c) & 1}
        while pris:
            c, r = min(pris, key=lambda p: (p[1], p[0]))
            w = h = 1
            while (c + w, r) in pris:
                w += 1
            while (c, r + h) in pris:
                h += 1
            if w >= h:
                h = 1
            else:
                w = 1
            pris -= {(c + i, r + j) for i in range(w) for j in range(h)}
            cu, cv = (u1 - u0) / total, (v1 - v0) / 5
            x0, x1 = u0 + (k + c) * cu, u0 + (k + c + w) * cu
            y1, y0 = v1 - r * cv, v1 - (r + h) * cv
            n = len(verts)
            verts += [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]
            faces.append((n, n + 1, n + 2, n + 3))
    return garde(clan.mesh('texte', verts, faces, color, neon=neon))
