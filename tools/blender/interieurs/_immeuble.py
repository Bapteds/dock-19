"""Aides des pièces d'immeuble (grande carte, vague 5) : garde-corps, volées de marches, feuilles, flèches au sol, battants à charnière."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _civique import *  # noqa: F401,F403
from _civique import Vector, anneaux, bandes, barre, bloc, bpy, clan, decal, face, math, ovale, plaque, tour
from _meubles import recaler  # noqa: F401
from _outils import fusion, garde, profil  # noqa: F401


def livrer(nom, points=(), libre=False):
    """Réunit, recale et exporte, avec le budget du catalogue (700 triangles pour les escaliers et l'échelle). `libre` : silhouette irrégulière, étirée jusqu'à la taille voulue."""
    fusion(nom)
    for n, p in points:
        clan.empty(n, p)
    recaler(nom, .3 if libre else .05)
    clan.export(nom)


def battant(charniere, nom='porte'):
    """Les pièces dessinées jusqu'ici deviennent `porte` (ou une autre pièce mobile), qui bouge autour de sa charnière."""
    fusion(nom, charniere)


def tige(p, q, e, color):
    """Barreau carré sans bouts : 8 triangles."""
    return barre(p, q, e, e, color, bouts=False)


def garde_corps(a, b, z, h, color, poteaux=5, main=None, e=.035, lisses=(.5,)):
    """Garde-corps droit entre deux points (x, y) : poteaux, main courante, lisses."""
    (x0, y0), (x1, y1) = a, b
    for i in range(poteaux):
        t = i / (poteaux - 1)
        x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        tige((x, y, z), (x, y, z + h - .02), e, color)
    barre((x0, y0, z + h - .025), (x1, y1, z + h - .025), .05, .05, main or color)
    for k in lisses:
        tige((x0, y0, z + h * k), (x1, y1, z + h * k), e * .8, color)


def volee(x0, x1, y0, y1, h, n, pierre, nez, tapis=None):
    """Volée pleine de n marches qui monte de y0 (avant) à y1. Tapis d'escalier en option."""
    d, r = (y1 - y0) / n, h / n
    pts = []
    for i in range(n):
        pts += [(-(y0 + i * d), i * r), (-(y0 + i * d), (i + 1) * r)]
    pts += [(-y1, h), (-y1, 0)]
    profil(pts, (x1 - x0) / 2, pierre, x=(x0 + x1) / 2)
    for i in range(n):
        q = face(x0, x1, y0 + i * d, y0 + (i + 1) * d, 0, (i + 1) * r, 'u')
        plaque(q, 0, 1, 0, .20, nez, .006)
        if tapis:
            plaque(q, .2, .8, .20, 1, tapis, .006)
            plaque(face(x0, x1, y0 + i * d, y1, i * r, (i + 1) * r, 'f'), .2, .8, 0, .96, tapis, .006)


def descente(x0, x1, y0, y1, z=.012):
    """Volée qui descend, vue de haut : le jeu n'ouvre pas de trou dans le sol, on la peint au ras du sol, plus sombre et plus étroite marche après marche."""
    tons = ['blanc_sale', 'gris_clair', 'metal', 'gris', 'trottoir', 'gris_fonce', 'gris_nuit', 'noir']
    n, d = len(tons), (y1 - y0) / len(tons)
    fin = .13 * (x1 - x0)
    garde(clan.mesh('fond', [(x0, y0, z - .004), (x1, y0, z - .004), (x1, y1, z - .004), (x0, y1, z - .004)], [(0, 1, 2, 3)], 'noir'))
    for i, c in enumerate(tons):
        a, b = fin * i / n, fin * (i + .8) / n
        ya, yb = y0 + i * d, y0 + (i + .74) * d
        garde(clan.mesh('marche', [(x0 + a, ya, z), (x1 - a, ya, z), (x1 - b, yb, z), (x0 + b, yb, z)], [(0, 1, 2, 3)], c))
    # Joues de la trémie, claires en haut, sombres au fond.
    for s, x in ((1, x0), (-1, x1)):
        v = [(x, y0, z + .002), (x + s * fin, y1, z + .002), (x, y1, z + .002)]
        garde(clan.mesh('joue', v, [(0, 1, 2) if s > 0 else (0, 2, 1)], 'gris_fonce'))


def fleche(cx, cy, z, l, w, color, sens=1):
    """Flèche posée à plat, vers le fond (sens = 1) ou vers l'avant (-1)."""
    p = [(-w * .22, -.5 * l), (w * .22, -.5 * l), (w * .22, 0), (w * .5, 0), (0, .5 * l), (-w * .5, 0), (-w * .22, 0)]
    v = [(cx + sens * x, cy + sens * y, z) for x, y in p]
    garde(clan.mesh('fleche', v, [(0, 1, 2, 6), (5, 6, 2, 3, 4)], color))


def feuille(p0, p1, p2, larg, color, revers='feuillage', creux=.04):
    """Feuille pliée en deux, vue des deux côtés : 8 triangles."""
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    d = p2 - p0
    s = Vector((-d.y, d.x, 0))
    s = (s.normalized() if s.length > 1e-4 else Vector((1, 0, 0))) * larg / 2
    v = [tuple(q) for q in (p0, p1 + s, p1 - Vector((0, 0, creux)), p1 - s, p2)]
    f = [(0, 2, 1), (0, 3, 2), (1, 2, 4), (2, 3, 4)]
    garde(clan.mesh('feuille', v, f, color))
    garde(clan.mesh('revers', v, [tuple(reversed(t)) for t in f], revers))


def bouteille(x, y, z, h, color, r=.038, bouchon=None):
    """Bouteille à cinq pans : corps, épaule, goulot."""
    anneaux([ovale(x, y, r, r, z, 5), ovale(x, y, r, r, z + h * .58, 5), ovale(x, y, r * .35, r * .35, z + h * .74, 5), ovale(x, y, r * .35, r * .35, z + h, 5)], color, bouts=False)
    if bouchon:
        garde(clan.mesh('bouchon', ovale(x, y, r * .4, r * .4, z + h, 5), [tuple(range(5))], bouchon))


def tabouret(x, y, h, assise, pied, r=.17):
    """Tabouret de bar : 36 triangles."""
    garde(clan.mesh('socle', ovale(x, y, .15, .15, .012, 7), [tuple(range(7))], pied))
    tige((x, y, 0), (x, y, h - .05), .04, pied)
    bandes([ovale(x, y, r * .85, r * .85, h - .06, 7), ovale(x, y, r, r, h, 7)], assise, assise)


def tout(recettes):
    """Lance toutes les recettes et donne tous les refus d'un coup."""
    refus = []
    for f in recettes:
        try:
            f()
        except SystemExit as e:
            refus.append(str(e))
    if refus:
        raise SystemExit('\n'.join(refus))
