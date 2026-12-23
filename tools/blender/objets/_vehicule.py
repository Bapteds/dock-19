"""Pièces communes des véhicules : coque, roue unique, portière ouvrante, pare-chocs, sièges.

Gauche du conducteur = +x. Avant = -y (a = -y). Ouverture : `portiere` et `porte_arriere` tournent en angle NÉGATIF
sur Z Blender (= Y Three.js), environ -60 et -100 degrés.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _outils import *

JEU = .012  # jour autour des portes


def passage(c, r, zc, bas, n=7):
    """Arc de passage de roue, de l'arrière vers l'avant."""
    t0 = math.asin((bas - zc) / r)
    return [(c - r * math.cos(t), zc + r * math.sin(t)) for t in (t0 + (math.pi - 2 * t0) * i / n for i in range(n + 1))]


def caisse(haut, roues, r, zc, bas, demi, chanfrein, color, retraits, ombre='noir'):
    """Coque : contour de côté avec passages de roue, bords supérieurs adoucis.
    haut = [(a, z)] de l'avant bas à l'arrière bas ; retraits = [(da, dz)] du bord latéral pour chaque point ; ombre = dessous de caisse."""
    dessous = []
    for c in sorted(roues):
        dessous += passage(c, r, zc, bas)
    milieu = list(haut) + dessous
    bord = [(a + da, z + dz) for (a, z), (da, dz) in zip(haut, retraits)] + dessous
    k = demi - chanfrein
    coque = anneaux([[(x, -a, z) for a, z in p] for x, p in ((-demi, bord), (-k, milieu), (k, milieu), (demi, bord))], color)
    lim = max(z for _, z in dessous) + .001
    lo, hi = min(a for a, _ in haut) + .06, max(a for a, _ in haut) - .06
    return peindre(coque, ombre, lambda c, n: abs(n.x) < .3 and c.z < lim and (n.z < -.3 or any(abs(-c.y - w) < r * 1.02 for w in roues) and lo < -c.y < hi))


# --- roues ---------------------------------------------------------------------------------------

def roues(essieux, dehors, r=.33, large=.24, jante='acier', trous='noir'):
    """La roue du jeu : un seul dessin, partagé par les quatre nœuds. essieux = (avant, arrière), dehors = flanc du pneu."""
    n0 = len(_outils._pieces)
    h = large / 2
    tour([(-h, r * .94), (h - r * .11, r), (h, r * .90)], 14, 'caoutchouc', axe='x')
    tour([(h - .01, r * .66), (h + .008, r * .60)], 10, jante, axe='x')
    q = face(-1, h + .001, -r, r, -r, r, 'r')
    for i in range(5):
        t = 2 * math.pi * i / 5 + .3
        c, d = math.cos(t), math.sin(t)
        P = lambda m, l: (.5 + (c * m - d * l) / 2, .5 + (d * m + c * l) / 2)
        decal(q, [P(.22, -.05), P(.50, -.12), P(.50, .12), P(.22, .05)], trous, .011)
    neuves = _outils._pieces[n0:]
    del _outils._pieces[n0:]
    g = clan.join('roue_ag', neuves)
    # Côté droit : la même, tournée d'un demi-tour dans le maillage. Aucun nœud ne porte de rotation.
    d = g.data.copy()
    for v in d.vertices:
        v.co.x, v.co.y = -v.co.x, -v.co.y
    d.name = 'roue_ad'
    for nom, data, x, a in (('roue_ag', g.data, 1, essieux[0]), ('roue_ad', d, -1, essieux[0]), ('roue_rg', g.data, 1, essieux[1]), ('roue_rd', d, -1, essieux[1])):
        o = g if nom == 'roue_ag' else bpy.data.objects.new(nom, data)
        if o is not g:
            bpy.context.collection.objects.link(o)
        o.location = (x * (dehors - h), -a, r)


# --- portes --------------------------------------------------------------------------------------

def percer(objs, outil):
    """Creuse `outil` dans chaque volume fermé. L'intérieur prend la couleur de l'outil."""
    for o in objs:
        m = o.modifiers.new('trou', 'BOOLEAN')
        m.operation, m.solver, m.object = 'DIFFERENCE', 'EXACT', outil
        bpy.ops.object.select_all(action='DESELECT')
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.modifier_apply(modifier=m.name)
    if outil in _outils._pieces:
        _outils._pieces.remove(outil)
    bpy.data.objects.remove(outil)


class Porte:
    """Portière avant gauche. niveaux = [(z, a avant, a arrière, x extérieur)] de bas en haut."""

    def __init__(self, niveaux, color, coques, fond=-.55, garniture='cuir', ep=.06, creux='gris_nuit'):
        self.n = niveaux
        g = JEU
        haut = len(niveaux) - 1
        percer(coques, anneaux([[(fond, -(av + g), z), (fond, -(ar - g), z), (x + .3, -(ar - g), z), (x + .3, -(av + g), z)]
                                for z, av, ar, x in ((z + (-g if i == 0 else g if i == haut else 0), av, ar, x) for i, (z, av, ar, x) in enumerate(niveaux))], creux))
        p = anneaux([[(x - ep, -av, z), (x - ep, -ar, z), (x, -ar, z), (x, -av, z)] for z, av, ar, x in niveaux], color)
        peindre(p, garniture, lambda c, n: n.x < -.5)
        _outils._pieces.remove(p)
        self.pieces = [p]

    def quad(self, i):
        """Face extérieure entre les niveaux i et i+1 : u de l'avant vers l'arrière."""
        (z0, f0, r0, x0), (z1, f1, r1, x1) = self.n[i], self.n[i + 1]
        return ((x0, -f0, z0), (x0, -r0, z0), (x1, -r1, z1), (x1, -f1, z1))

    def prend(self, n0):
        """Les pièces créées depuis le rang n0 partent avec la porte."""
        self.pieces += _outils._pieces[n0:]
        del _outils._pieces[n0:]

    def tranche(self, n0):
        """Coupe les décalques du flanc gauche au droit de la porte et lui donne sa part."""
        z0, av, ar, _ = self.n[0]
        z1 = self.n[-1][0]
        y0, y1, g = -av, -ar, JEU
        for o in list(_outils._pieces[n0:]):
            co = [v.co for v in o.data.vertices]
            if max(c.y for c in co) < y0 or min(c.y for c in co) > y1 or max(c.z for c in co) < z0:
                continue
            _outils._pieces.remove(o)
            morceaux = [o, o.copy()]
            morceaux[1].data = o.data.copy()
            bpy.context.collection.objects.link(morceaux[1])
            for part, dedans in zip(morceaux, (False, True)):
                bm = bmesh.new()
                bm.from_mesh(part.data)
                for y in ((y0, y1) if dedans else (y0 - g, y1 + g)):
                    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, y, 0), plane_no=(0, 1, 0))
                lo, hi = (y0, y1) if dedans else (y0 - g, y1 + g)
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if (lo < f.calc_center_median().y < hi) != dedans], context='FACES')
                vide = not bm.faces
                bm.to_mesh(part.data)
                bm.free()
                if vide:
                    bpy.data.objects.remove(part)
                else:
                    (self.pieces if dedans else _outils._pieces).append(part)

    def fini(self):
        z, av, _, x = self.n[0]
        clan.join('portiere', self.pieces, (x, -av, 0))


def porte_arriere(x, y, z0, z1, color, coques, fond, creux='gris_nuit', ep=.08):
    """Un battant, charnière à gauche. Renvoie (quad extérieur, fonction à appeler une fois les détails posés)."""
    g = JEU
    percer(coques, bloc(-x - g, x + g, fond, y + .3, z0 - g, z1 + g, creux))
    n0 = len(_outils._pieces)
    p = bloc(-x, x, y - ep, y, z0, z1, color)
    peindre(p, 'gris_fonce', lambda c, n: n.y < -.5)

    def fini():
        pieces = _outils._pieces[n0:]
        del _outils._pieces[n0:]
        clan.join('porte_arriere', pieces, (x, y, 0))
    return face(-x, x, y - ep, y, z0, z1, 'b'), fini


# --- détails -------------------------------------------------------------------------------------

def reflet(q, u, v0, v1, larg=.10, pente=.10, off=.012):
    decal(q, [(u, v0), (u + larg, v0), (u + larg + pente, v1), (u + pente, v1)], 'verre_clair', off)


def essuie_glaces(q):
    for u in (.16, .50):
        decal(q, [(u, .13), (u + .03, .10), (u + .30, .26), (u + .29, .30)], 'noir', .016)


def flanc(s, x, y0, y1, z0, z1):
    """Quad du flanc et fonction poly([(y, z)], couleur, décalage) valable des deux côtés."""
    fl = face(-x, x, y0, y1, z0, z1, 'r' if s > 0 else 'l')

    def poly(pts, color, off=.005, neon=False):
        p = [((y - y0) / (y1 - y0) if s > 0 else (y1 - y) / (y1 - y0), (z - z0) / (z1 - z0)) for y, z in pts]
        return decal(fl, p if s > 0 else p[::-1], color, off, neon)
    return fl, poly


def rect(poly, y0, y1, z0, z1, color, off=.005, neon=False):
    return poly([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], color, off, neon)


def cote(s, x, d, y0, y1, z0, z1, color):
    """Petite pièce en relief sur le flanc."""
    a, b = sorted((s * x, s * (x + d)))
    return bloc(a, b, y0, y1, z0, z1, color, 'l' if s > 0 else 'r')


def retro(s, x0, x1, y0, y1, z0, z1, color):
    a, b = sorted((s * x0, s * x1))
    bloc(a, b, y0, y1, z0, z1, color, serre=.01)
    plaque(face(a, b, y0, y1, z0 + .01, z1 - .01, 'b'), .15, .85, .15, .85, 'verre_clair', .004)


def pare_chocs(W, av, ar, z0, z1, color, immat, bande=None, plaque_c='blanc_sale', dep=.045, demi=.14):
    for sens, bout in ((1, av), (-1, -ar)):
        Y = lambda d: -sens * (bout + d)
        ring = lambda z: [(-W + .01, Y(-.22), z), (-W + .01, Y(-.04), z), (-W + .14, Y(dep), z), (W - .14, Y(dep), z), (W - .01, Y(-.04), z), (W - .01, Y(-.22), z)]
        anneaux([ring(z0), ring(z1)], color)
        k = W - .14
        qf = face(-k, k, Y(dep), -Y(dep), z0, z1, 'f') if sens > 0 else face(-k, k, -Y(dep), Y(dep), z0, z1, 'b')
        if bande:
            plaque(qf, .02, .98, .40, .60, bande, .003)
        u = .213 / (2 * k)
        plaque(qf, .5 - u, .5 + u, .12, .88, plaque_c, .006)
        texte(qf, immat, .5 - u * .79, .5 + u * .79, .28, .72, 'noir', .009)


def siege(x, a, z, color='cuir', larg=.44, dos=.48):
    """Siège simple ; z = hauteur d'assise."""
    h = larg / 2
    bloc(x - h, x + h, -a - .24, -a + .26, z - .13, z, color, 'd')
    bloc(x - h, x + h, -a + .17, -a + .27, z, z + dos, color, 'd', serre=.02)


def volant(x, a, z, r=.17):
    tour([(a, r), (a + .03, r)], 8, 'noir', x=x, z=z)
    barre((x, -a - .02, z), (x, -a - .22, z - .10), .05, .05, 'noir', bouts=False)


def places(liste):
    for i, (x, a, z) in enumerate(liste):
        clan.empty(f'siege_{i + 1}', (x, -a, z))


def finir(nom, phare, sirenes=None):
    """phare = (x, a, z). Exporte, avec les aperçus de dos et portes ouvertes."""
    fusion('caisse')
    clan.empty('phare_g', (phare[0], -phare[1], phare[2]))
    clan.empty('phare_d', (-phare[0], -phare[1], phare[2]))
    if sirenes:
        x, a, z = sirenes
        clan.empty('gyro_bleu', (x, -a, z))
        clan.empty('gyro_rouge', (-x, -a, z))
    mobiles = [(bpy.data.objects[n], t) for n, t in (('portiere', -60), ('porte_arriere', -100)) if n in bpy.data.objects]
    av = [bpy.data.objects[n] for n in ('roue_ag', 'roue_ad')]
    for o, t in mobiles:
        o.rotation_euler.z = math.radians(t)
    for o in av:
        o.rotation_euler.z = math.radians(28)
    clan.preview(nom, suffix='_ouvert')
    if 'porte_arriere' in bpy.data.objects:
        clan.preview(nom, suffix='_ouvert_dos', front=False)
    for o in [m[0] for m in mobiles] + av:
        o.rotation_euler.z = 0
    bpy.context.view_layer.update()
    exporter(nom, dos=True)
