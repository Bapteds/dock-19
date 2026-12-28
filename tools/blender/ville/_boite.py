"""La boîte de pièces de la grande ville. Propriétaire : blender-ville. Mode d'emploi : docs/ASSETS.md, « Boîte de pièces ».

Toutes les pièces sont des méthodes de `Boite`, qui garde aussi toutes celles de `_kit.py` et `_kit2.py`.
  1. pièces de façade : une lettre chacune (`FACADE`), rangées dans une chaîne, une chaîne par étage ;
  2. garnitures de mur : `sur`, dans le repère du mur (x le long du mur depuis la gauche, z en haut, dehors vers -y) ;
  3. toits : `toit` d'un volume ;
  4. pièces posées : sur le toit (`dessus`, z compté depuis le toit) ou au sol (`pieces`).
Repère Blender : avant vers -Y, z en haut, mètres. Une face se voit du côté d'où ses points tournent dans le sens antihoraire.
"""
import contextlib
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _kit2  # noqa: E402
from _kit2 import clan  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

with open(os.path.join(clan.LIB, 'teintes.json'), encoding='utf-8') as f:
    TEINTES = json.load(f)


def uv_de(color):
    """Milieu de la case d'une couleur ; coin haut gauche de la case de sa voisine pour une teinte ajoutée."""
    if color in clan._INDEX:
        i = clan._INDEX[color]
        return (i % clan.GRID + .5) / clan.GRID, 1 - (i // clan.GRID + .5) / clan.GRID
    if color not in TEINTES:
        raise SystemExit(f'Couleur inconnue : {color}. Voir tools/blender/lib/palette.json et teintes.json')
    i = clan._INDEX[TEINTES[color][1]]
    return (i % clan.GRID + .125) / clan.GRID, 1 - (i // clan.GRID + .125) / clan.GRID


def rentre(poly, d):
    """Polygone convexe antihoraire, chaque côté reculé de `d` vers l'intérieur (négatif : vers l'extérieur)."""
    n, out = len(poly), []
    for i in range(n):
        a, p, c = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        u, v = (p - a).normalized(), (c - p).normalized()
        nu, nv = Vector((-u.y, u.x)), Vector((-v.y, v.x))
        out.append(tuple(p + (nu + nv) * d / (1 + nu.dot(nv))))
    return out


# Style de façade par défaut. Chaque recette, volume ou côté peut en changer une partie.
STYLE = dict(
    cadre='blanc_sale', tour='beton_clair', lf=1.2, hf=1.4, appui=.85, volets=None, clair=.24, froid=.05,
    porte='bois_fonce', garde='noir', balcon='crepi', dalle='beton_clair', prof=1.0, vitrine='fenetre_chaude', boutique='gris_nuit',
    garage='gris_clair', eco=False, tablette='laiton',
)

FACADE = {}


def lettre(code, aide, trou=None):
    """Déclare une pièce de façade. `trou(x0, x1, z, h, s)` : rectangles à ouvrir dans le mur, avec leur profondeur."""
    def pose(f):
        FACADE[code] = (f, trou, aide)
        return f
    return pose


class Boite(_kit2.B):
    def __init__(self, graine=1, simple=False):
        super().__init__(graine)
        self.simple = simple      # version de loin
        self.reste = [0, None]    # bureaux allumés par groupes
        self.textes = 0
        self.poids = {}           # triangles par pièce, montrés quand le budget est dépassé

    @contextlib.contextmanager
    def pese(self, nom):
        n = len(self.f)
        yield
        self.poids[nom] = self.poids.get(nom, 0) + sum(len(t) - 2 for t in self.f[n:])

    # --- aides --------------------------------------------------------------------------------------
    def etat(self, s):
        """Fenêtre au hasard : allumée, store, volet ou éteinte."""
        k, c, f = self.r.random(), s['clair'], s['froid']
        return 'chaude' if k < c else 'froide' if k < c + f else 'store' if k < c + f + .16 else 'volet' if k < c + f + .22 and not s['volets'] else None

    def croix(self, x, z, w, h, y, color, n=2, m=1, e=.06):
        """Petits bois : `n` colonnes, `m` rangs."""
        for i in range(1, n):
            a = x + w * i / n
            self.quad(a - e / 2, z, a + e / 2, z + h, y, color)
        for i in range(1, m):
            a = z + h * i / m
            self.quad(x, a - e / 2, x + w, a + e / 2, y - .01, color)

    def cadre(self, x, z, w, h, color, e=.12, s=.07, bas=True):
        """Encadrement en saillie, plein derrière."""
        self.box((w + 2 * e, s, h + e + (e * .4 if bas else 0)), (x + w / 2, -s / 2, z - (e * .4 if bas else 0)), color, sans='bd')

    def arc(self, cx, z, r, y, color, neon=False, n=8, rz=None):
        """Demi-disque vertical, plat en bas."""
        self.face([(cx + r * math.cos(math.pi * i / n), y, z + (rz or r) * math.sin(math.pi * i / n)) for i in range(n + 1)], color, neon)

    def texte(self, *a, **k):
        self.textes += 1
        return super().texte(*a, **k)

    # --- 1. façade -------------------------------------------------------------------------------------
    @lettre('f', 'fenêtre')
    def p_fenetre(self, x0, x1, z, h, s, w=None, bas=None, haut=None):
        w = min(w or s['lf'], x1 - x0 - .3)
        x, zz, hh = (x0 + x1 - w) / 2, z + (s['appui'] if bas is None else bas), haut or min(s['hf'], h - (s['appui'] if bas is None else bas) - .25)
        e = self.etat(s)
        v = s['volets']
        if v and not s['eco'] and x1 - x0 > w + 1.0:   # volets battants ouverts
            for a in (x - .1 - w * .24, x + w + .1 + w * .24):
                if s.get('second'):
                    self.quad(a - w * .23, zz - .03, a + w * .23, zz + hh + .03, -.05, v)
                    continue
                self.box((w * .46, .06, hh + .06), (a, -.03, zz - .03), v, sans='dbt')
                self.quad(a - w * .16, zz + hh * .47, a + w * .16, zz + hh * .53, -.075, 'noir')
        if s.get('second') and not s['eco']:   # murs de côté : même dessin, moitié moins de triangles
            self.quad(x - .1, zz - .02, x + w + .1, zz + hh + .1, -.03, s['tour'])
            self.fenetre((x, zz, w, hh), e, s['cadre'], prof=-.05, rebord=None, croisee=e != 'volet')
            self.box((w + .3, .14, .08), (x + w / 2, -.07, zz - .1), s['tour'], sans='bdgr')
        elif s['eco']:
            self.quad(x - .1, zz - .1, x + w + .1, zz + hh + .1, -.03, s['tour'])
            self.fenetre((x, zz, w, hh), e, s['cadre'], prof=-.05, rebord=None, croisee=e != 'volet')
        else:
            self.fenetre_plate((x, zz, w, hh), e, s['cadre'], s['tour'])

    @lettre('d', 'fenêtre large')
    def p_double(self, x0, x1, z, h, s):
        self.p_fenetre(x0, x1, z, h, s, w=s['lf'] * 1.7)

    @lettre('o', 'petite fenêtre haute')
    def p_petite(self, x0, x1, z, h, s):
        self.p_fenetre(x0, x1, z, h, {**s, 'volets': None}, w=.7, bas=1.45, haut=.8)

    @lettre('F', 'porte-fenêtre et garde-corps')
    def p_francaise(self, x0, x1, z, h, s, w=None, garde=True):
        w = min(w or s['lf'], x1 - x0 - .3)
        x, hh = (x0 + x1 - w) / 2, min(2.15, h - .5)
        self.p_fenetre(x0, x1, z, h, s, w=w, bas=.22, haut=hh)
        if garde and not s['eco']:
            y = -.2
            self.quad(x - .06, z + .2, x + w + .06, z + .27, y, s['garde'])
            self.box((w + .16, .05, .06), (x + w / 2, y, z + 1.0), s['garde'], sans='bd')
            for i in range(5):
                a = x + w * i / 4
                self.quad(a - .02, z + .2, a + .02, z + 1.0, y, s['garde'])

    @lettre('O', 'œil-de-bœuf')
    def p_oeil(self, x0, x1, z, h, s):
        c, zz, on = (x0 + x1) / 2, z + h * .55, self.r.random() < s['clair']
        self.disque(c, zz, .52, -.05, s['tour'], n=10)
        self.disque(c, zz, .38, -.07, 'fenetre_chaude' if on else 'verre', on, n=10)
        self.croix(c - .36, zz - .36, .72, .72, -.09, s['cadre'], 2, 2, .05)

    @lettre('a', 'fenêtre cintrée')
    def p_cintree(self, x0, x1, z, h, s):
        w = min(s['lf'], x1 - x0 - .3)
        x, zz, r = (x0 + x1 - w) / 2, z + s['appui'], w / 2
        hh, on = min(s['hf'] + .25, h - s['appui'] - .25) - r * .7, self.r.random() < s['clair']
        c = 'fenetre_chaude' if on else 'verre'
        self.cadre(x, zz, w, hh, s['tour'])
        self.arc(x + r, zz + hh, r + .12, -.07, s['tour'], rz=r * .7 + .12)
        self.quad(x, zz, x + w, zz + hh, -.09, c, on)
        self.arc(x + r, zz + hh, r, -.09, c, on, rz=r * .7)
        self.croix(x, zz, w, hh, -.11, s['cadre'], 2, 2)
        self.quad(x, zz + hh - .03, x + w, zz + hh + .03, -.11, s['cadre'])
        self.box((w + .36, .16, .08), (x + r, -.08, zz - .1), s['tour'], sans='bdgr')

    @lettre('b', 'balcon à barreaux')
    def p_balcon(self, x0, x1, z, h, s, plein=False):
        self.p_francaise(x0, x1, z, h, s, w=min(1.7, x1 - x0 - .5), garde=False)
        self.balcon(x0 + .12, x1 - .12, z - .04, s['prof'], s['balcon'], s['dalle'], plein)
        if self.r.random() < .3:   # un peu de vie : linge ou plante
            if self.r.random() < .5:
                self.linge(x0 + .4, x1 - .4, z + 1.75, -s['prof'] + .25)
            else:
                self.box((.7, .26, .24), (x0 + .7, -s['prof'] + .3, z + .1), 'bois_fonce', haut='feuillage')
                self.box((.6, .2, .3), (x0 + .7, -s['prof'] + .3, z + .34), 'feuillage', haut='vert')

    @lettre('B', 'balcon plein')
    def p_balcon_plein(self, x0, x1, z, h, s):
        self.p_balcon(x0, x1, z, h, s, True)

    @lettre('l', 'loggia', lambda x0, x1, z, h, s: [(x0 + .12, z + .1, x1 - x0 - .24, h - .3, 1.2)])
    def p_loggia(self, x0, x1, z, h, s):
        with self.at((0, 1.2, 0)):
            self.quad(x0 + .12, z + .1, x1 - .12, z + h - .2, 0, s['fond'])
            self.p_francaise(x0, x1, z, h, {**s, 'eco': True}, w=min(2.0, x1 - x0 - .7), garde=False)
        w = x1 - x0 - .24
        self.box((w, .08, .85), ((x0 + x1) / 2, .02, z + .1), s['balcon'], sans='bgr')
        self.box((w, .14, .06), ((x0 + x1) / 2, .02, z + .95), s['garde'], sans='bgr')

    @lettre('w', 'bow-window')
    def p_bow(self, x0, x1, z, h, s):
        w, p, c = min(2.3, x1 - x0 - .3), .65, (x0 + x1) / 2
        a, k, z0, z1 = [(c - w / 2, 0), (c - w / 2 + .45, -p), (c + w / 2 - .45, -p), (c + w / 2, 0)], self.r.random() < s['clair'] * 1.4, z + .02, z + h - .06
        for p0, p1 in zip(a, a[1:]):
            L, an = math.dist(p0, p1), math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
            with self.at((*p0, 0), an):
                self.quad(0, z0, L, z1, 0, s['tour'])
                self.quad(.12, z0 + .75, L - .12, z1 - .3, -.025, 'fenetre_chaude' if k else 'verre', k)
                self.croix(.12, z0 + .75, L - .24, z1 - z0 - 1.05, -.045, s['cadre'], 2 if L > 1 else 1, 2)
        self.face([(*q, z1) for q in a], s['dalle'])
        self.face([(*q, z0) for q in a[::-1]], s['dalle'])

    @lettre('P', 'porte de maison', lambda x0, x1, z, h, s: [((x0 + x1) / 2 - .53, z + .15, 1.06, 2.15, .14)])
    def p_porte(self, x0, x1, z, h, s, abri=True):
        c = (x0 + x1) / 2
        self.porte((c - .53, z + .15, 1.06, 2.15), s['porte'], vitre='fenetre_chaude')
        for k in (-1, 1):
            self.quad(c + k * .6 - .07, z + .15, c + k * .6 + .07, z + 2.42, -.02, s['tour'])
        self.quad(c - .67, z + 2.3, c + .67, z + 2.44, -.03, s['tour'])
        self.box((1.6, .7, .15), (c, -.35, z), 'beton', sans='bd')
        if abri:
            self.box((1.8, .85, .09), (c, -.4, z + 2.62), s.get('marquise', 'tuile'), sans='', rx=9)
            for k in (-.7, .7):
                self.tube((c + k, 0, z + 2.15), (c + k, -.7, z + 2.55), .035, 'bois_fonce', 4)
        self.lampe_mur(c + .95, z + 2.1)

    @lettre('H', "porte d'immeuble", lambda x0, x1, z, h, s: [((x0 + x1) / 2 - .8, z + .05, 1.6, 2.75, .22)])
    def p_hall(self, x0, x1, z, h, s):
        c = (x0 + x1) / 2
        x = c - .8
        self.quad(x, z + .05, x + 1.6, z + 2.8, .22, s['porte'])
        self.quad(x + .06, z + 2.3, x + 1.54, z + 2.72, .19, 'fenetre_chaude', True)
        for k in (0, 1):
            a = x + .1 + k * .75
            self.quad(a, z + 1.0, a + .65, z + 2.1, .19, 'fenetre_chaude', True)
            self.quad(a + .05, z + .25, a + .6, z + .8, .19, 'noir')
            self.quad(a + .3, z + 1.0, a + .35, z + 2.1, .17, s['garde'])
        self.quad(c - .02, z + .05, c + .02, z + 2.3, .17, 'noir')
        self.box((.06, .06, .3), (c + .1, .16, z + 1.0), 'laiton', sans='bd')
        for k in (-1, 1):
            self.box((.24, .12, 2.95), (c + k * .93, -.06, z), s['tour'], sans='bd')
            self.lampe_mur(c + k * 1.3, z + 2.35)
        self.box((2.3, .24, .22), (c, -.12, z + 2.9), s['tour'], sans='d')
        self.box((2.2, .5, .1), (c, -.25, z), 'beton_clair', sans='bd')
        self.box((.3, .05, .4), (c + 1.3, -.03, z + 1.25), 'metal_fonce', sans='bdt')   # interphone
        self.quad(c + 1.24, z + 1.52, c + 1.36, z + 1.6, -.07, 'neon_cyan', True)

    @lettre('V', 'vitrine', lambda x0, x1, z, h, s: [(x0 + .14, z + .5, x1 - x0 - .28, min(2.3, h - .95), .2)])
    def p_vitrine(self, x0, x1, z, h, s):
        x, w, a, hh = x0 + .14, x1 - x0 - .28, z + .5, min(2.3, h - .95)
        self.quad(x, a, x + w, a + hh, .2, s['vitrine'], True)
        n = max(2, round(w / .8))
        for i in range(n):   # marchandise en silhouettes
            k = x + .15 + (w - .3) * i / n
            self.quad(k, a, k + .42, a + self.r.uniform(.25, .75), .18, self.r.choice(['rouge_fonce', 'ardoise', 'crepi', 'petrole', 'bois', 'vert_fonce']))
        self.quad(x, a + hh * .74, x + w, a + hh * .74 + .06, .17, s['tablette'])
        self.croix(x, a, w, hh, .16, s['tablette'], 3 if w > 2.6 else 2)
        self.box((w + .1, .16, .09), (x + w / 2, -.06, a - .09), s['tour'], sans='bdgr')

    @lettre('v', 'porte de commerce', lambda x0, x1, z, h, s: [((x0 + x1) / 2 - .6, z + .05, 1.2, 2.6, .35)])
    def p_boutique(self, x0, x1, z, h, s):
        c = (x0 + x1) / 2
        self.quad(c - .6, z + .05, c + .6, z + 2.65, .35, s['boutique'])
        self.quad(c - .48, z + .5, c + .48, z + 2.05, .33, s['vitrine'], True)
        self.quad(c - .48, z + 2.15, c + .48, z + 2.55, .33, s['vitrine'], True)
        self.box((.06, .08, .5), (c + .4, .28, z + 1.0), s['tablette'], sans='bd')
        self.box((1.5, .5, .08), (c, -.25, z), 'beton_clair', sans='bd')

    @lettre('R', 'rideau de fer', lambda x0, x1, z, h, s: [(x0 + .15, z + .02, x1 - x0 - .3, min(2.6, h - .6), .14)])
    def p_rideau(self, x0, x1, z, h, s):
        t = (x0 + .15, z + .02, x1 - x0 - .3, min(2.6, h - .6))
        self.rideau(t, pas=.32)
        self.box((t[2] + .1, .22, .26), (t[0] + t[2] / 2, -.1, t[1] + t[3]), 'metal_fonce', sans='bd')

    def _voute(self, x0, x1, z, h, s, prof):
        """Baie d'arcade : écoinçons, voûte et clé autour d'un trou rectangulaire."""
        w = x1 - x0 - .56
        x, c = x0 + .28, (x0 + x1) / 2
        top, r = z + min(h - .5, 3.3), w / 2
        rz = min(r, 1.1)
        n, zs = 8, top - rz
        P = [(c + r * math.cos(math.pi * i / n), zs + rz * math.sin(math.pi * i / n)) for i in range(n + 1)]
        for (ax, az), (bx, bz) in zip(P, P[1:]):
            if min(top - az, top - bz) < -.001:
                continue
            pts = [(ax, 0, az), (ax, 0, top), (bx, 0, top), (bx, 0, bz)]
            self.face([p for i, p in enumerate(pts) if p != pts[i - 1]], s['mur_rez'])
            self.face([(ax, 0, az), (bx, 0, bz), (bx, .45, bz), (ax, .45, az)], s['tour'])
        for k in (-1, 1):
            self.box((.34, .12, .16), (c + k * (r + .12), -.06, zs - .16), s['tour'], sans='bd')
        self.face([(c - .13, -.07, top - .1), (c + .13, -.07, top - .1), (c + .2, -.07, top + .26), (c - .2, -.07, top + .26)], s['tour'])
        return x, w, zs

    @lettre('A', 'arcade et vitrine', lambda x0, x1, z, h, s: [(x0 + .28, z, x1 - x0 - .56, min(h - .5, 3.3), 1.3)])
    def p_arcade(self, x0, x1, z, h, s, porte=False):
        x, w, zs = self._voute(x0, x1, z, h, s, 1.3)
        with self.at((0, 1.28, 0)):
            self.quad(x, z, x + w, z + 2.9, 0, s['boutique'])
            on = porte or self.r.random() < .8
            self.quad(x + .12, z + (.12 if porte else .6), x + w - .12, z + 2.35, -.02, s['vitrine'] if on else 'verre', on)
            if porte:
                self.quad(x + w / 2 - .5, z + .05, x + w / 2 + .5, z + 2.3, -.05, s['porte'])
                self.quad(x + w / 2 - .34, z + .9, x + w / 2 + .34, z + 2.05, -.07, 'fenetre_chaude', True)
            self.croix(x + .12, z + .6, w - .24, 1.75, -.04, s['tablette'], 3)
        self.plat(x, .02, x + w, 1.28, z + .07, 'pierre')
        if self.r.random() < .75:   # lanterne sous la voûte
            self.box((.2, .2, .28), ((x0 + x1) / 2, .75, z + 2.45), 'fenetre_chaude', True, sans='t')
            self.box((.26, .26, .05), ((x0 + x1) / 2, .75, z + 2.73), 'noir', sans='')

    @lettre('Q', 'arcade et porte', FACADE['A'][1])
    def p_arcade_porte(self, x0, x1, z, h, s):
        self.p_arcade(x0, x1, z, h, s, True)

    @lettre('G', 'porte de garage', lambda x0, x1, z, h, s: [((x0 + x1) / 2 - min(2.5, x1 - x0 - .4) / 2, z + .04, min(2.5, x1 - x0 - .4), 2.15, .14)])
    def p_garage(self, x0, x1, z, h, s):
        w = min(2.5, x1 - x0 - .4)
        x = (x0 + x1 - w) / 2
        self.quad(x, z + .04, x + w, z + 2.19, .14, s['garage'])
        for i in range(1, 5):
            self.quad(x, z + .04 + i * .43, x + w, z + .1 + i * .43, .12, 'gris')
        for i in range(3):
            self.quad(x + .2 + i * w / 3, z + 1.45, x + w / 3 - .2 + i * w / 3, z + 1.7, .11, 'verre')
        self.box((.3, .06, .06), (x + w / 2, .1, z + .75), 'metal_fonce', sans='bd')
        self.box((w + .3, .1, .18), (x + w / 2, -.05, z + 2.19), s['tour'], sans='bd')

    @lettre('S', 'porte de service', lambda x0, x1, z, h, s: [((x0 + x1) / 2 - .5, z + .05, 1.0, 2.1, .12)])
    def p_service(self, x0, x1, z, h, s):
        c = (x0 + x1) / 2
        self.porte((c - .5, z + .05, 1.0, 2.1), 'metal_fonce', prof=.12)
        self.box((1.3, .4, .08), (c, -.2, z + 2.35), 'beton', sans='d')
        self.lampe_mur(c + .8, z + 2.1)

    @lettre('T', 'grande baie')
    def p_baie(self, x0, x1, z, h, s):
        w, x, hh, on = x1 - x0 - .3, x0 + .15, min(2.4, h - .45), self.r.random() < s['clair'] * 1.8
        self.cadre(x, z + .12, w, hh, s['tour'], .1, .06)
        self.quad(x, z + .12, x + w, z + .12 + hh, -.08, 'fenetre_chaude' if on else 'verre', on)
        for a, c in ((x, x + w * .13), (x + w * .87, x + w)):
            self.quad(a, z + .12, c, z + .12 + hh, -.1, 'tissu_beige' if on else 'verre_clair')
        self.croix(x, z + .12, w, hh, -.12, s['cadre'], max(2, round(w / 1.1)))

    @lettre('C', 'quai de chargement', lambda x0, x1, z, h, s: [(x0 + .3, z + 1.1, x1 - x0 - .6, min(3.0, h - 1.7), .3)])
    def p_quai(self, x0, x1, z, h, s):
        t = (x0 + .3, z + 1.1, x1 - x0 - .6, min(3.0, h - 1.7))
        self.rideau(t, prof=.3, pas=.4)
        self.danger(t[0] - .2, z + 1.1, z + 1.1 + t[3])
        self.danger(t[0] + t[2] + .04, z + 1.1, z + 1.1 + t[3])
        self.box((t[2] + .7, .16, .4), ((x0 + x1) / 2, -.08, z + .65), 'caoutchouc', sans='bd')
        self.box((t[2] + .5, .7, .1), ((x0 + x1) / 2, -.35, t[1] + t[3] + .12), 'metal_fonce', sans='d')

    @lettre('L', 'panneau de mur-rideau')
    def p_rideau_verre(self, x0, x1, z, h, s):
        if self.reste[0] == 0 and self.r.random() < s['clair'] / 1.6:
            self.reste = [self.r.choice([1, 1, 2, 3]), self.r.choice(['fenetre_chaude'] * 3 + ['fenetre_froide'])]
        a, c = x0 + .05, x1 - .05
        if self.reste[0]:
            self.reste[0] -= 1
            self.quad(a, z + .3, c, z + h - .06, -.03, self.reste[1], True)
            if self.r.random() < .5:
                self.quad(a, z + h - .06 - h * self.r.uniform(.15, .45), c, z + h - .06, -.05, 'tissu_beige')
        else:
            self.quad(a, z + .3, c, z + h - .06, -.03, self.r.choice(s.get('verres', ('verre', 'verre_clair', 'verre_bleu'))))

    @lettre('h', 'hall vitré')
    def p_hall_vitre(self, x0, x1, z, h, s, porte=False):
        self.quad(x0 + .06, z + .12, x1 - .06, z + h - .45, -.03, 'fenetre_chaude', True)
        self.quad(x0 + .06, z + .12, x1 - .06, z + .75, -.045, 'crepi')
        if not porte and self.r.random() < .6:   # plantes et banque d'accueil, en ombre
            c = (x0 + x1) / 2
            self.forme([(c - .1, z + .75), (c + .1, z + .75), (c + .42, z + 1.9), (c, z + 2.4), (c - .42, z + 1.8)], -.045, 'vert_fonce')
        for a in (x0, x1):
            self.quad(a - .06, z, a + .06, z + h - .45, -.065, 'noir')
        self.quad(x0, z + 2.7, x1, z + 2.8, -.065, 'noir')

    @lettre('D', 'porte à tambour dans un hall vitré')
    def p_tambour(self, x0, x1, z, h, s):
        self.p_hall_vitre(x0, x1, z, h, s, True)
        c = (x0 + x1) / 2
        self.cyl(1.05, 2.75, (c, -.3, z), 'noir', 8)
        for a in (-45, 0, 45):
            with self.at((c, -.3, 0), a):
                self.quad(-.32, z + .15, .32, z + 2.45, -1.0, 'fenetre_chaude', True)
        self.box((3.6, 1.5, .2), (c, -.75, z + 2.95), s['tablette'], sans='d')
        self.box((3.3, 1.2, .05), (c, -.75, z + 2.91), 'neon_or', True, sans='td')

    @lettre('N', "fenêtre d'atelier")
    def p_atelier(self, x0, x1, z, h, s):
        w, x, zz, hh, on = x1 - x0 - .5, x0 + .25, z + s['appui'], min(2.2, h - s['appui'] - .4), self.r.random() < s['clair']
        self.cadre(x, zz, w, hh, s['tour'], .1, .06)
        self.quad(x, zz, x + w, zz + hh, -.08, 'fenetre_chaude' if on else 'verre', on)
        for _ in range(2):   # carreaux repeints ou cassés
            i, j = self.r.randrange(4), self.r.randrange(3)
            self.quad(x + w * i / 4, zz + hh * j / 3, x + w * (i + 1) / 4, zz + hh * (j + 1) / 3, -.09, self.r.choice(['verre_clair', 'noir', 'gris']))
        self.croix(x, zz, w, hh, -.11, s['cadre'], 4, 3, .05)

    @lettre('U', "cage d'escalier en pavés de verre")
    def p_escalier(self, x0, x1, z, h, s):
        c, on = (x0 + x1) / 2, self.r.random() < .5
        self.quad(c - .62, z, c + .62, z + h, -.02, s['tour'])
        self.quad(c - .5, z + .1, c + .5, z + h - .1, -.04, 'fenetre_chaude' if on else 'verre_clair', on)
        self.croix(c - .5, z + .1, 1.0, h - .2, -.06, s['tour'], 3, 4, .05)

    @lettre('E', "grille d'aération")
    def p_grille(self, x0, x1, z, h, s):
        c = (x0 + x1) / 2
        self.box((1.2, .06, .7), (c, -.03, z + h - 1.2), 'metal', sans='bd')
        for i in range(4):
            self.quad(c - .52, z + h - 1.12 + i * .15, c + .52, z + h - 1.05 + i * .15, -.08, 'gris_nuit')

    # --- murs ------------------------------------------------------------------------------------------
    def mur_lettres(self, L, z0, niveaux, rangs, s, H, decors=(), usure=0, tag=False):
        """Un côté entier. `niveaux` : [(z, hauteur)] ; `rangs` : une chaîne par étage, la dernière se répète. Rend les zones occupées.

        Une chaîne : des pièces séparées par des espaces. `G2` prend deux parts de largeur, `f*3` trois fois la pièce, `.` rien.
        """
        poses = []
        for k, (z, h) in enumerate(niveaux):
            mots = [m for t in rangs[min(k, len(rangs) - 1)].split() for m in [t.split('*')[0]] * (int(t.split('*')[1]) if '*' in t else 1)]
            parts = [float(m[1:] or 1) for m in mots]
            u, x = (L - 2 * s.get('bord', .35)) / max(1e-6, sum(parts)), s.get('bord', .35)
            for m, p in zip(mots, parts):
                if m[0] != '.':
                    if m[0] not in FACADE:
                        raise SystemExit(f"Pièce de façade inconnue : {m}. Connues : {' '.join(FACADE)}")
                    poses.append((m[0], x, x + u * p, z, h, k))
                x += u * p
        if self.simple:
            return self._mur_loin(L, z0, H, niveaux, poses, s)
        trous = [t for c, x0, x1, z, h, k in poses if FACADE[c][1] for t in FACADE[c][1](x0, x1, z, h, s)]
        bandes = [(z0 + s['hsocle'], s['socle'])] if s.get('socle') else []
        if s['mur_rez'] != s['mur'] and len(niveaux) > 1:
            bandes.append((niveaux[1][0], s['mur_rez']))
        with self.pese('murs'):
            self.pave(self._decoupe(0, L, z0, H, trous, bandes + [(1e9, s['mur'])]), lambda x, z: (x, 0, z))
        for t in trous:
            self.tableau(t, t[4], s.get('tableau', s['tour']))
        for c, x0, x1, z, h, k in poses:
            with self.pese(f'{c} ({FACADE[c][2]})'):
                FACADE[c][0](self, x0, x1, z, h, s if k or c not in 'fado' else {**s, **s.get('rez_style', {})})
        zones = [(x0 + .1, z, x1 - x0 - .2, h) for c, x0, x1, z, h, k in poses]
        if usure:
            self.usure(usure, L, z0 + .8, H - .6, zones, s['taches'], (.22, .48), 1.4)
        return zones

    def _mur_loin(self, L, z0, H, niveaux, poses, s):
        """Façade de loin : des colonnes sombres recoupées par des bandes de mur, quelques fenêtres allumées."""
        self.quad(0, z0, L, H, 0, s['mur'])
        haut = [p for p in poses if p[5] > 0] or poses
        verre = any(p[0] == 'L' for p in haut)
        if not haut:
            return []
        k0 = max(p[5] for p in haut)
        ref = [p for p in haut if p[5] == k0]
        a, c = min(p[3] for p in haut), max(p[3] + p[4] for p in haut)
        if verre:
            self.quad(ref[0][1], a, ref[-1][2], c, -.03, 'verre')
            m = ref[len(ref) // 2 - 1][2] if len(ref) > 1 else ref[0][2]
            if not s.get('second'):
                self.quad(ref[0][1], a + (c - a) * .3, m, a + (c - a) * .75, -.04, 'verre_bleu')
            pas = max(1, round(len(niveaux) / 3))
            for i, (z, h) in enumerate(niveaux):
                if i and i % pas == 0 and not s.get('nervures'):
                    self.quad(0, z - .05, L, z + .35, -.05, s['tour'])
        else:
            for _, x0, x1, *_r in ref:
                w = min(1.5, x1 - x0 - .3)
                self.quad((x0 + x1 - w) / 2, a + .5, (x0 + x1 + w) / 2, c - .3, -.03, 'verre')
            for z, h in niveaux[1:]:
                if z > a + .1:
                    self.quad(ref[0][1], z - .45, ref[-1][2], z + .7, -.05, s['mur'])
        bas = [p for p in poses if p[5] == 0]
        if bas and len(niveaux) > 1:
            on = any(p[0] in 'VAQhDv' for p in bas)
            self.quad(bas[0][1], z0 + .5, bas[-1][2], z0 + 2.7, -.03, 'fenetre_chaude' if on else 'verre', on)
        for p in self.r.sample(haut, min(len(haut), 2)):
            w = min(1.5, p[2] - p[1] - .2)
            self.quad((p[1] + p[2] - w) / 2, p[3] + .75, (p[1] + p[2] + w) / 2, p[3] + p[4] - .5, -.07, 'fenetre_chaude', True)
        return []

    def bandeau(self, L, z, color='beton_clair', e=.12, h=.18):
        self.box((L + e, e, h), (L / 2, -e / 2, z), color, sans='bd' if e < .2 else 'd')

    def corniche(self, L, z, color='beton_clair', e=.3, h=.32, modillons=0):
        """Corniche à deux ressauts, `z` = son dessous. Modillons : un tous les `modillons` mètres."""
        self.box((L + e, e * .5, h * .45), (L / 2, -e * .25, z), color, sans='bd')
        self.box((L + e * 2, e, h * .55), (L / 2, -e / 2, z + h * .45), color, sans='d')
        for i in range(int(L / modillons) if modillons else 0):
            self.box((.16, e * .8, .16), (modillons * (i + .5), -e * .4, z + h * .45 - .16), color, sans='bdt')

    def chaine(self, L, z0, z1, color='beton_clair', pas=.55):
        """Pierres d'angle aux deux bouts du mur."""
        n = max(1, round((z1 - z0) / pas))
        h = (z1 - z0) / n
        for i in range(n):
            w = .55 if i % 2 else .32
            for a, c in ((0, w), (L - w, L)):
                self.quad(a, z0 + i * h + .03, c, z0 + (i + 1) * h - .03, -.03, color)

    def pilastres(self, L, z0, z1, n, color='pierre', l=.42, e=.16):
        for i in range(n + 1):
            self.box((l, e, z1 - z0), (l / 2 + (L - l) * i / n, -e / 2, z0), color, sans='bd')

    def colombages(self, L, z0, z1, n, color='bois_fonce'):
        """Pans de bois : sablières, poteaux et décharges."""
        for z in (z0, z1 - .18):
            self.quad(0, z, L, z + .18, -.03, color)
        for i in range(n + 1):
            x = (L - .16) * i / n
            self.quad(x, z0, x + .16, z1, -.03, color)
        for x, k in ((0, 1), (L, -1)):
            p = [(x, z0), (x + k * .2, z0), (x + k * L / n, z1), (x + k * (L / n - .2), z1)]
            self.forme(p if k > 0 else p[::-1], -.045, color)

    # --- 2. garnitures de mur --------------------------------------------------------------------------
    def enseigne(self, x0, x1, z, mot=None, h=.55, fond='gris_nuit', encre='blanc_sale', neon=False, filet=None):
        """Bandeau d'enseigne. `filet` : couleur d'un tube au-dessous."""
        self.box((x1 - x0, .14, h), ((x0 + x1) / 2, -.07, z), fond, sans='bd')
        if mot:
            self.texte(mot, h * .6, ((x0 + x1) / 2, -.14, z + h * .2), encre, neon, saillie=.05)
        else:   # pas de mot : un filet et un motif
            self.quad(x0 + .2, z + h * .4, x1 - .2, z + h * .5, -.15, encre, neon)
        if filet:
            self.box((x1 - x0, .06, .06), ((x0 + x1) / 2, -.12, z - .08), filet, True, sans='bd')

    def drapeau(self, x, z, color='rouge_fonce', forme='rond', neon=None):
        """Petite enseigne perpendiculaire au mur, sans mot."""
        self.tube((x, 0, z + .75), (x, -1.0, z + .75), .03, 'noir', 4)
        with self.at((x, -.58, 0), 90):
            for k, rz in ((1, 0), (-1, 180)):
                with self.at((0, 0, 0), rz):
                    if forme == 'rond':
                        self.disque(0, z + .3, .4, -.04, color, n=10)
                        self.disque(0, z + .3, .24, -.06, neon or 'laiton', bool(neon), n=8)
                    else:
                        self.quad(-.36, z - .3, .36, z + .7, -.04, color)
                        self.quad(-.24, z - .15, .24, z + .55, -.06, neon or 'laiton', bool(neon))

    def enseigne_haute(self, x, z0, z1, mot=None, l=1.1, neon='neon_or', fond='noir'):
        """Enseigne verticale au néon, lettres empilées."""
        self.box((l, .3, z1 - z0), (x, -.2, z0), fond, sans='')
        for k in (-1, 1):
            self.box((.07, .07, z1 - z0 - .2), (x + k * (l / 2 - .06), -.38, z0 + .1), neon, True, sans='bd')
        n = len(mot or '')
        for i in range(n):
            p = (z1 - z0 - .4) / n
            self.texte(mot[i], p * .68, (x, -.35, z1 - .2 - (i + 1) * p + p * .16), neon, True, saillie=.1, l=.66)

    def store(self, x0, x1, z, prof=.9, couleurs=('rouge_fonce', 'blanc_sale'), chute=.45):
        self.auvent(x0, x1, z, prof, chute, list(couleurs), .55, y=-.02, lambrequin=.2)

    def marquise(self, x0, x1, z, prof=1.1, color='noir', neon='neon_or'):
        """Auvent plat éclairé dessous."""
        c, w = (x0 + x1) / 2, x1 - x0
        self.box((w, prof, .22), (c, -prof / 2, z), color, sans='d')
        self.box((w - .2, prof - .2, .04), (c, -prof / 2, z - .04), 'fenetre_chaude', True, sans='td')
        self.box((w + .02, .05, .06), (c, -prof - .02, z + .08), neon, True, sans='d')

    def lanterne(self, x, z):
        self.tube((x, 0, z + .5), (x, -.35, z + .5), .025, 'noir', 4)
        self.box((.2, .2, .32), (x, -.35, z + .1), 'fenetre_chaude', True, sans='t')
        self.cyl(.2, .14, (x, -.35, z + .42), 'noir', 4, r2=.04)

    def treille(self, x0, x1, z0, z1):
        """Vigne ou lierre sur le mur : plaques de feuillage à trois épaisseurs."""
        for i in range(max(3, round((x1 - x0) * (z1 - z0) / 1.1))):
            x, z = self.r.uniform(x0 + .3, x1 - .3), self.r.uniform(z0 + .3, z1 - .3)
            self.tache(x, z, self.r.uniform(.4, .75), .03 + .025 * (i % 3), ('feuillage', 'vert', 'vert_fonce')[i % 3], 7, sol=False, ex=1.2)

    def jardiniere(self, x, z, l=1.2, fleurs='rouge'):
        self.box((l, .28, .24), (x, -.16, z), 'bois_fonce', haut='feuillage', sans='bd')
        for i in range(3):
            self.box((.26, .22, .2), (x + (i - 1) * l * .3, -.16, z + .24), ('feuillage', fleurs, 'vert')[i], sans='bd')

    def panneau_mural(self, x, z, w=3.2, h=2.2, fond='petrole', motif='orange', eclaire=True):
        """Publicité peinte ou affichée, motif abstrait."""
        self.box((w + .2, .08, h + .2), (x + w / 2, -.04, z - .1), 'gris_fonce', sans='bd')
        self.quad(x, z, x + w, z + h, -.1, fond)
        self.disque(x + w * .68, z + h * .55, h * .28, -.12, motif, n=10)
        self.quad(x + w * .08, z + h * .3, x + w * .4, z + h * .42, -.12, 'blanc_sale')
        self.quad(x + w * .08, z + h * .5, x + w * .34, z + h * .75, -.12, motif)
        if eclaire:
            for k in (.25, .75):
                self.tube((x + w * k, 0, z + h + .2), (x + w * k, -.5, z + h + .3), .025, 'noir', 3)
                self.box((.4, .14, .08), (x + w * k, -.5, z + h + .24), 'fenetre_chaude', True, sans='t')

    def gouttiere(self, L, z, x=.18, color='metal'):
        self.descente(x, z, color=color)

    # --- 3. toits ----------------------------------------------------------------------------------------
    def pan(self, p0, p1, q1, q0, matiere='tuiles', couleurs=None, n=8):
        """Un pan de toit, de l'égout p0-p1 (vu de dehors, de gauche à droite) au faîte q0-q1."""
        p0, p1, q1, q0 = (Vector(p) for p in (p0, p1, q1, q0))
        no = (p1 - p0).cross((q0 + q1) / 2 - (p0 + p1) / 2).normalized()
        c = couleurs or {'tuiles': ('tuile_claire', 'tuile_moyenne'), 'ardoises': ('ardoise', 'gris_fonce'), 'zinc': ('zinc', 'metal'), 'tole': ('metal', 'gris_clair')}[matiere]
        plein = lambda pts, k: self.face([p for i, p in enumerate(pts) if (p - pts[i - 1]).length > 1e-4], k)
        if self.simple:
            return plein([p0, p1, q1, q0], c[0])
        if matiere in ('tuiles', 'ardoises'):
            for i in range(n):
                a, d = i / n, (i + 1) / n
                A, B_, C, D = p0.lerp(q0, a), p1.lerp(q1, a), p1.lerp(q1, d), p0.lerp(q0, d)
                plein([A + no * .07, B_ + no * .07, C, D], c[1] if self.r.random() < .3 else c[0])
                plein([A, B_, B_ + no * .07, A + no * .07], 'noir')
                if n > 5 and (B_ - A).length > 4 and self.r.random() < .55:   # quelques tuiles changées
                    t = self.r.uniform(.15, .75)
                    w = .9 / (B_ - A).length
                    e, g = no * .025, no * .09
                    plein([A.lerp(B_, t) + g, A.lerp(B_, t + w) + g, D.lerp(C, t + w) + e, D.lerp(C, t) + e], c[1])
            return None
        L = (p1 - p0).length
        plein([p0 + no * .02, p1 + no * .02, q1 + no * .02, q0 + no * .02], c[0])
        u = (p1 - p0).normalized()
        m = max(2, round(L / (.75 if matiere == 'zinc' else .6)))
        ql, qr = (q0 - p0).dot(u), (q1 - p0).dot(u)
        for i in range(m + 1):   # joints debout
            x = min(max(L * i / m, .05), L - .05)
            t = 1 if ql - .01 <= x <= qr + .01 else (x / ql if x < ql else (L - x) / max(1e-6, L - qr))
            if t < .08:
                continue
            a = p0 + u * x
            d = a + ((q0 + q1) / 2 - (p0 + p1) / 2 - u * ((q0 + q1) / 2 - (p0 + p1) / 2).dot(u)) * t
            w = u * .05
            plein([a - w + no * .02, a + no * .1, d + no * .1, d - w + no * .02], c[1])
            plein([a + no * .1, a + w + no * .02, d + w + no * .02, d + no * .1], 'gris_clair' if matiere == 'zinc' else c[1])
        if matiere == 'zinc':   # un ressaut au milieu
            A, B_ = p0.lerp(q0, .5), p1.lerp(q1, .5)
            plein([A + no * .025, B_ + no * .025, B_ + no * .025 + (q1 - p1) * .012, A + no * .025 + (q0 - p0) * .012], c[1])
        return None

    def deux_pans(self, x0, y0, x1, y1, H, f=2.2, axe='x', debord=.4, rive=.35, matiere='tuiles', couleurs=None, n=8, mur='crepi', bois='bois_fonce',
                  pignon='O', velux=(), solaires=(), style=None):
        """Faîtage le long de `axe`. `pignon` : pièce du triangle (`O`, `f`, `.`). `velux` : [(pan 0 ou 1, x, part de la pente)]."""
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        LX, LY = (x1 - x0, y1 - y0) if axe == 'x' else (y1 - y0, x1 - x0)
        k = f / (LY / 2)
        with self.at((cx, cy, 0), 0 if axe == 'x' else 90):
            P, X, ZE, ZF = LY / 2 + debord, LX / 2 + rive, H - debord * k + .06, H + f + .06
            for s in (0, 1):
                with self.at((0, 0, 0), 180 * s):
                    self.pan((-X, -P, ZE), (X, -P, ZE), (X, 0, ZF), (-X, 0, ZF), matiere, couleurs, n)
                    self.face([(LX / 2, -LY / 2, H), (LX / 2, LY / 2, H), (LX / 2, 0, H + f)], mur)
                    if self.simple:
                        continue
                    for q in (-1, 1):   # planches de rive
                        a = [(X - .01, q * P, ZE - .14), (X - .01, q * P, ZE + .07), (X - .01, 0, ZF + .07), (X - .01, 0, ZF - .16)]
                        self.face(a if q > 0 else a[::-1], bois)
                    self.tube((-X, -P - .06, ZE), (X, -P - .06, ZE), .075, 'metal', 5, bouts=True)
                    if pignon != '.' and f > 1.5:
                        with self.at((LX / 2, -LY / 2, 0), 90):
                            FACADE[pignon][0](self, LY / 2 - .9, LY / 2 + .9, H - .3, f * .82, {**STYLE, **(style or {}), 'volets': None, 'appui': .45, 'hf': min(1.2, f * .42), 'lf': .9})
            if self.simple:
                return
            self.tube((-X, 0, ZF + .03), (X, 0, ZF + .03), .12, (couleurs or ('', 'tuile_moyenne'))[1] if matiere == 'tuiles' else 'metal_fonce', 6, bouts=True)
            pente = math.degrees(math.atan2(ZF - ZE, P))
            for liste, piece in ((velux, 'v'), (solaires, 's')):
                for s, x, t in liste:
                    with self.at((0, 0, 0), 180 * s):
                        with self.at((x, -P * (1 - t), ZE + (ZF - ZE) * t), 0, pente):
                            if piece == 'v':
                                self.lanterneau((0, 0, .03), .95, 1.15, .14, 'fenetre_chaude' if self.r.random() < .4 else None)
                            else:
                                self.panneau_solaire((0, 0, .1))

    def quatre_pans(self, poly, H, f=2.4, debord=.45, matiere='tuiles', couleurs=None, n=8, faite=None, reste=0.0):
        """Toit en croupe d'un volume convexe. Rectangle : faîtage dans la longueur. Sinon : cône à facettes, tronqué si `reste` > 0."""
        k = f / (min(max(p[0] for p in poly) - min(p[0] for p in poly), max(p[1] for p in poly) - min(p[1] for p in poly)) / 2)
        E = rentre(poly, -debord)
        ZE, ZF = H - debord * k + .06, H + f + .06
        if len(poly) == 4 and not reste:
            (x0, y0), (x1, y1) = poly[0], poly[2]
            LX, LY, cx, cy = x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2
            d = max(0, abs(LX - LY) / 2 if faite is None else faite)
            A, C = ((cx - d, cy), (cx + d, cy)) if LX >= LY else ((cx, cy - d), (cx, cy + d))
            T = [A, C, C, A] if LX >= LY else [A, A, C, C]
        else:
            T = rentre(poly, min(max(p[i] for p in poly) - min(p[i] for p in poly) for i in (0, 1)) / 2 * (1 - reste) - .02)
        m = len(poly)
        for i in range(m):
            j = (i + 1) % m
            self.pan((*E[i], ZE), (*E[j], ZE), (*T[j], ZF), (*T[i], ZF), matiere, couleurs, n)
            if not self.simple:
                self.tube((*E[i], ZE + .05), (*T[i], ZF + .04), .09, (couleurs or ('', 'tuile_moyenne'))[1] if matiere == 'tuiles' else 'metal_fonce', 5)
                a, c = Vector((*E[i], ZE)), Vector((*E[j], ZE))
                self.tube(a, c, .08, 'metal', 5)
        if reste:
            self.face([(*p, ZF + .02) for p in T], 'zinc')
        elif not self.simple and len(poly) == 4 and (A[0] != C[0] or A[1] != C[1]):
            self.tube((*A, ZF + .05), (*C, ZF + .05), .11, (couleurs or ('', 'tuile_moyenne'))[1] if matiere == 'tuiles' else 'metal_fonce', 6, bouts=True)

    def mansarde(self, poly, H, f=2.4, retrait=1.2, matiere='zinc', couleurs=None, n=5, dessus='zinc', f2=.5):
        """Brisis raide, puis terrasson presque plat."""
        C0, C1 = rentre(poly, -.12), rentre(poly, retrait)
        m, Z = len(poly), H + .06
        for i in range(m):
            j = (i + 1) % m
            self.pan((*C0[i], Z), (*C0[j], Z), (*C1[j], H + f), (*C1[i], H + f), matiere, couleurs, n)
        if f2 and len(poly) == 4:
            self.quatre_pans([C1[0], C1[1], C1[2], C1[3]], H + f, f2, .12, 'zinc', (dessus, 'metal'))
        else:
            self.face([(*p, H + f + .03) for p in rentre(C1, -.1)], dessus)

    def monopente(self, x0, y0, x1, y1, H, f=1.2, matiere='tole', couleurs=None, mur='crepi', debord=.3, n=5):
        """Un seul pan, bas à l'avant."""
        k = f / (y1 - y0)
        self.pan((x0 - debord, y0 - debord, H - debord * k + .05), (x1 + debord, y0 - debord, H - debord * k + .05), (x1 + debord, y1 + debord, H + f + debord * k + .05), (x0 - debord, y1 + debord, H + f + debord * k + .05), matiere, couleurs, n)
        self.face([(x1, y0, H), (x1, y1, H), (x1, y1, H + f)], mur)
        self.face([(x0, y1, H), (x0, y0, H), (x0, y1, H + f)], mur)
        self.face([(x1, y1, H), (x0, y1, H), (x0, y1, H + f), (x1, y1, H + f)], mur)
        if not self.simple:
            self.tube((x0 - debord, y0 - debord - .06, H - debord * k), (x1 + debord, y0 - debord - .06, H - debord * k), .075, 'metal', 5, bouts=True)

    def plat_bord(self, poly, z, H, sol='gravier', couv='beton_clair', inter='gris', ep=.24, deborde=.05):
        """Toit-terrasse d'un volume convexe, sol à `z`, acrotère jusqu'à `H`. `sol` : gravier, beton, bois, gazon, bitume, zinc."""
        D = rentre(poly, ep)
        teintes = {'gravier': ('beton', 'gris'), 'beton': ('beton', 'trottoir'), 'bois': ('bois_clair', 'bois'), 'gazon': ('gazon', 'vert_fonce'), 'bitume': ('gris_nuit', 'bitume'), 'zinc': ('zinc', 'metal'), 'dalles': ('pierre', 'creme')}[sol]
        if self.simple:
            self.face([(*p, H) for p in poly], teintes[0])
            return
        self.face([(*p, z) for p in D], teintes[0])
        xs, ys = [p[0] for p in D], [p[1] for p in D]
        if len(poly) == 4:   # lés alternés
            n = max(2, round((max(xs) - min(xs)) / (1.8 if sol != 'bois' else .9)))
            s = (max(xs) - min(xs)) / n
            for i in range(0, n, 2):
                self.plat(min(xs) + i * s, min(ys), min(xs) + (i + 1) * s, max(ys), z + .015, teintes[1])
        O, I = rentre(poly, -deborde), rentre(poly, ep + deborde)
        m = len(poly)
        for i in range(m):
            j = (i + 1) % m
            self.face([(*D[i], z), (*D[i], H), (*D[j], H), (*D[j], z)], inter)
            self.face([(*O[i], H + .08), (*O[j], H + .08), (*I[j], H + .08), (*I[i], H + .08)], couv)
            self.face([(*O[i], H), (*O[j], H), (*O[j], H + .08), (*O[i], H + .08)], couv)
            self.face([(*I[j], H), (*I[i], H), (*I[i], H + .08), (*I[j], H + .08)], couv)

    def sheds(self, x0, y0, x1, y1, H, f=2.2, n=4, matiere='tole', couleurs=None, mur='brique', allume=.3):
        """Dents de scie le long de x : verre raide vers -x, pan doux vers +x."""
        p = (x1 - x0) / n
        for i in range(n):
            a, c, h = x0 + i * p, x0 + (i + 1) * p, x0 + i * p + p * .22
            self.pan((c, y0, H + .05), (c, y1, H + .05), (h, y1, H + f), (h, y0, H + f), matiere, couleurs)
            with self.at((a, y1, 0), 270, 0):
                L, S = y1 - y0, math.hypot(p * .22, f)
                with self.at((0, 0, H), 0, -math.degrees(math.atan2(p * .22, f))):
                    self.quad(0, 0, L, S, 0, 'metal_fonce')
                    m = max(2, round(L / 1.6))
                    for k in range(1 if self.simple else m):
                        on = self.r.random() < allume
                        w = L if self.simple else L / m
                        self.quad(k * w + .08, .15, (k + 1) * w - .08, S - .15, -.03, 'fenetre_chaude' if on else self.r.choice(['verre', 'verre_clair', 'verre_bleu']), on)
            self.face([(a, y0, H), (c, y0, H), (h, y0, H + f)], mur)
            self.face([(c, y1, H), (a, y1, H), (h, y1, H + f)], mur)

    def berceau(self, x0, y0, x1, y1, H, f=2.5, n=8, couleurs=('zinc', 'metal'), mur='crepi', verre=False, allume=.3):
        """Voûte le long de y, en tôle ou en verre (halle, verrière)."""
        cx, r = (x0 + x1) / 2, (x1 - x0) / 2
        P = [(cx + r * math.cos(math.pi * i / n), H + f * math.sin(math.pi * i / n)) for i in range(n + 1)]
        for i, ((ax, az), (bx, bz)) in enumerate(zip(P, P[1:])):
            if verre:
                m = max(2, round((y1 - y0) / 2.2)) if not self.simple else 1
                self.face([(ax, y0, az), (ax, y1, az), (bx, y1, bz), (bx, y0, bz)], 'metal_fonce')
                no = Vector((az - bz, 0, bx - ax)).normalized() * -.03
                for k in range(m):
                    on, u, v = self.r.random() < allume, y0 + (y1 - y0) * k / m + .07, y0 + (y1 - y0) * (k + 1) / m - .07
                    a, d = Vector((ax, 0, az)).lerp(Vector((bx, 0, bz)), .06), Vector((ax, 0, az)).lerp(Vector((bx, 0, bz)), .94)
                    self.face([(a.x + no.x, u, a.z + no.z), (a.x + no.x, v, a.z + no.z), (d.x + no.x, v, d.z + no.z), (d.x + no.x, u, d.z + no.z)], 'fenetre_chaude' if on else self.r.choice(['verre_bleu', 'verre_clair', 'verre_ciel']), on)
            else:
                self.face([(ax, y0 - .2, az), (ax, y1 + .2, az), (bx, y1 + .2, bz), (bx, y0 - .2, bz)], couleurs[i % 2])
        self.face([(p[0], y0, p[1]) for p in P], mur)
        self.face([(p[0], y1, p[1]) for p in P[::-1]], mur)

    def fleche(self, x, y, z, r=1.6, h=6, n=8, matiere='ardoises', couleurs=None, pointe='laiton'):
        """Toit de clocher ou de tourelle."""
        c = couleurs or ('ardoise', 'gris_fonce')
        for k in range(1 if self.simple else 4):
            m = 1 if self.simple else 4
            a, d = r * (1 - k / m), r * (1 - (k + 1) / m)
            self.cyl(a + (0 if self.simple else .06), h / m, (x, y, z + h * k / m), c[k % 2], n, r2=d, bouts='')
        self.tube((x, y, z + h - .1), (x, y, z + h + .7), .05, pointe, 4)

    # --- 4. sur le toit ----------------------------------------------------------------------------------
    def lucarne(self, x, z, l=1.2, h=1.5, prof=1.6, y=.25, mur='pierre', toit='zinc', style=None, plate=False):
        """Dans le repère d'un mur : `x` son milieu, `z` le pied du toit, `y` son recul."""
        on = self.r.random() < .3
        self.bloc(x - l / 2, y, z, x + l / 2, y + prof, z + h, mur, sans='bdt')
        a, d, y0, y1 = x - l / 2 - .12, x + l / 2 + .12, y - .13, y + prof + .2
        self.quad(x - l * .34, z + .22, x + l * .34, z + h - .18, y - .02, 'fenetre_chaude' if on else 'verre', on)
        self.croix(x - l * .34, z + .22, l * .68, h - .4, y - .04, 'blanc_sale', 2, 2, .05)
        if plate:
            self.bloc(a, y0, z + h, d, y1, z + h + .1, toit, sans='bd')
            return
        t = z + h + l * .36
        self.face([(a, y0, z + h - .03), (x, y0, t), (x, y1, t), (a, y1, z + h - .03)], toit)
        self.face([(x, y0, t), (d, y0, z + h - .03), (d, y1, z + h - .03), (x, y1, t)], toit)
        self.forme([(a, z + h - .03), (d, z + h - .03), (x, t)], y0 + .01, mur)

    def souche(self, x, y, z=0, l=1.0, p=.55, h=1.4, color='brique', pots=2):
        """Cheminée. Dans `pieces`, `z` se compte du sol ; dans `dessus`, du toit."""
        self.cheminee((x, y, z), l, p, h, color, pots)

    def panneau_solaire(self, loc, l=1.6, p=1.0, rx=0, rz=0):
        with self.at(loc, rz, rx):
            self.box((l, p, .06), (0, 0, 0), 'metal', haut='bleu_fonce')
            for i in range(1, 4):
                self.plat(-l / 2 + l * i / 4 - .015, -p / 2 + .04, -l / 2 + l * i / 4 + .015, p / 2 - .04, .075, 'acier')

    def champ_solaire(self, x, y, z=0, nx=3, ny=2):
        for i in range(nx):
            for j in range(ny):
                self.panneau_solaire((x + i * 1.75, y + j * 1.5, z + .35), rx=24)
                self.box((1.3, .06, .3), (x + i * 1.75, y + j * 1.5 + .3, z), 'metal_fonce', sans='bt')

    def technique(self, x, y, z=0, l=3.6, p=2.6, h=1.5, color='gris_clair'):
        """Local technique ventilé, avec un climatiseur dessus."""
        self.box((l, p, h), (x, y, z), color, haut='metal')
        for nom, L, rep in self.mur4(x - l / 2, y - p / 2, x + l / 2, y + p / 2):
            with rep:
                for i in range(3):
                    self.quad(.25, z + .3 + i * .36, L - .25, z + .48 + i * .36, -.02, 'metal_fonce')
        self.clim((x - l * .2, y, z + h), 0, 1.2, 1.0, .4)

    def jardin_toit(self, x0, y0, x1, y1, z=0, arbres=2):
        """Terrasse plantée : bac bas, gazon, buissons."""
        self.bloc(x0, y0, z, x1, y1, z + .3, 'bois', haut='gazon')
        for i in range(max(2, round((x1 - x0) * (y1 - y0) / 4))):
            self.buisson((self.r.uniform(x0 + .5, x1 - .5), self.r.uniform(y0 + .5, y1 - .5), z + .28), self.r.uniform(.3, .5), self.r.uniform(.4, .8), self.r.choice(['feuillage', 'vert', 'vert_fonce']))
        for i in range(arbres):
            self.arbuste(x0 + (x1 - x0) * (i + .5) / arbres, (y0 + y1) / 2, z + .3, 1.6)

    def pergola(self, x0, y0, x1, y1, z=0, h=2.3, color='bois'):
        for x in (x0, x1):
            for y in (y0, y1):
                self.box((.12, .12, h), (x, y, z), color, sans='bt')
            self.box((.12, y1 - y0 + .4, .14), (x, (y0 + y1) / 2, z + h), color)
        n = max(3, round((y1 - y0) / .5))
        for i in range(n + 1):
            self.box((x1 - x0 + .5, .07, .1), ((x0 + x1) / 2, y0 + (y1 - y0) * i / n, z + h + .14), color, sans='b')

    def garde_corps(self, pts, z=0, h=1.0, color='metal_fonce', verre=False):
        """Le long de points (x, y). `verre` : panneaux pleins vitrés."""
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            L, an = math.dist((ax, ay), (bx, by)), math.degrees(math.atan2(by - ay, bx - ax))
            with self.at((ax, ay, z), an):
                if verre:
                    self.box((L, .05, h - .1), (L / 2, 0, .05), 'verre_ciel', sans='b')
                self.box((L, .07, .06), (L / 2, 0, h - .05), color)
                n = max(1, round(L / 1.4))
                for i in range(n + 1):
                    self.box((.06, .06, h), (L * i / n, 0, 0), color, sans='bt')

    def lettres_toit(self, mot, x, y, z=0, h=1.6, neon='neon_or'):
        """Grandes lettres sur charpente, face à l'avant."""
        L = self.texte(mot, h, (x, y, z + .9), neon, True, saillie=.16, dos=True)
        self.box((L + .4, .1, .1), (x, y + .1, z + .75), 'metal_fonce')
        for i in range(4):
            a = x - L / 2 + L * i / 3
            self.tube((a, y + .1, z), (a, y + .1, z + h + .9), .05, 'metal_fonce', 4)
            self.tube((a, y + 1.1, z), (a, y + .1, z + h * .8 + .9), .04, 'metal_fonce', 4)

    def heliport(self, x, y, z=0, r=3.6):
        self.cyl(r, .25, (x, y, z), 'metal_fonce', 12, dessus='gris_fonce')
        self.anneau(r * .82, z + .27, r * .7, z + .27, 'jaune', 12, (x, y))
        for k in (-.9, .9):
            self.plat(x + k - .18, y - 1.2, x + k + .18, y + 1.2, z + .27, 'blanc_sale')
        self.plat(x - .9, y - .18, x + .9, y + .18, z + .275, 'blanc_sale')
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            self.box((.16, .16, .16), (x + math.cos(a) * r * .94, y + math.sin(a) * r * .94, z + .25), 'neon_rouge', True, sans='b')

    def mat(self, x, y, z=0, h=6):
        """Antenne à feu rouge."""
        self.tube((x, y, z), (x, y, z + h), .09, 'metal_fonce', 4)
        for k in (.35, .6):
            self.box((.7, .08, .4), (x, y, z + h * k), 'gris_clair')
        self.box((.2, .2, .26), (x, y, z + h), 'neon_rouge', True, sans='b')

    # --- 5. au sol -------------------------------------------------------------------------------------------
    def dalle(self, w, d, color='beton_clair', h=.05):
        self.bloc(-w / 2, -d / 2, 0, w / 2, d / 2, h, color, sans='b')

    def allee(self, x0, y0, x1, y1, color='pierre', pas=None, z=.05):
        """Allée pleine, ou pas japonais (`pas` = écart) le long de y."""
        if not pas:
            self.plat(x0, y0, x1, y1, z + .02, color)
            return
        n = max(1, round((y1 - y0) / pas))
        for i in range(n):
            self.plat(x0 + .06 * (i % 2), y0 + i * pas, x1 - .06 * ((i + 1) % 2), y0 + (i + .72) * pas, z + .02, color)

    def pelouse(self, x0, y0, x1, y1, z=.05, fleurs=0):
        self.plat(x0, y0, x1, y1, z + .02, 'gazon')
        for i in range(max(1, round((x1 - x0) * (y1 - y0) / 14))):
            self.tache(self.r.uniform(x0 + .5, x1 - .5), self.r.uniform(y0 + .5, y1 - .5), .42, z + .035, 'vert_fonce', 6)
        for i in range(fleurs):
            self.box((.16, .16, .22), (self.r.uniform(x0 + .2, x1 - .2), self.r.uniform(y0 + .2, y1 - .2), z), self.r.choice(['rose', 'jaune', 'blanc_sale', 'violet']), sans='b')

    def haie(self, x0, y0, x1, y1, h=1.0, e=.6, z=0, color='feuillage'):
        """Haie taillée entre deux points : flancs un peu inclinés, un tronçon par mètre."""
        L, an = math.dist((x0, y0), (x1, y1)), math.degrees(math.atan2(y1 - y0, x1 - x0))
        n = max(1, round(L / 1.0))
        with self.at((x0, y0, z), an):
            for i in range(n):
                a, c = L * i / n, L * (i + 1) / n
                k, u = self.r.uniform(-.05, .05), self.r.uniform(-.03, .03)
                H, b0, b1 = h + k - .06, e / 2, e / 2 - .07 + u
                p = [(a, -b0, 0), (c, -b0, 0), (c, b0, 0), (a, b0, 0), (a, -b1, H), (c, -b1, H), (c, b1, H), (a, b1, H)]
                col = color if i % 2 else 'vert_fonce'
                for q in ((0, 1, 5, 4), (2, 3, 7, 6)):
                    self.face([p[m] for m in q], col)
                self.face([p[m] for m in (4, 5, 6, 7)], color)
                self.face([p[m] for m in (3, 0, 4, 7)], col)
                self.face([p[m] for m in (1, 2, 6, 5)], col)

    def cloture(self, x0, y0, x1, y1, h=1.05, color='bois_clair', z=0, pas=.34, plein=False):
        """Clôture de lattes pointues ; `plein` : palissade."""
        L, an = math.dist((x0, y0), (x1, y1)), math.degrees(math.atan2(y1 - y0, x1 - x0))
        pas = .3 if plein else pas
        l = .27 if plein else .13
        with self.at((x0, y0, z), an):
            for k in (.28, .72):
                self.box((L, .06, .08), (L / 2, .03, h * k), color, sans='b')
            n = max(1, round(L / pas))
            for i in range(n):
                x = L * (i + .5) / n
                self.face([(x - l / 2, -.03, 0), (x + l / 2, -.03, 0), (x + l / 2, -.03, h - .1), (x, -.03, h), (x - l / 2, -.03, h - .1)], color)
                self.face([(x + l / 2, .08, 0), (x - l / 2, .08, 0), (x - l / 2, .08, h - .1), (x, .08, h), (x + l / 2, .08, h - .1)], color)

    def grillage(self, x0, y0, x1, y1, h=1.8, z=0, color='metal'):
        """Grillage lâche : poteaux, lisses et croisillons."""
        L, an = math.dist((x0, y0), (x1, y1)), math.degrees(math.atan2(y1 - y0, x1 - x0))
        n = max(1, round(L / 2))
        with self.at((x0, y0, z), an):
            for i in range(n + 1):   # en retrait : deux panneaux se touchent bout à bout
                a = min(max(L * i / n, .05), L - .05)
                self.tube((a, 0, 0), (a, 0, h), .04, color, 4)
            for k in (.06, h - .05):
                self.tube((0, 0, k), (L, 0, k), .025, color, 3)
            m = max(2, round(L / .5))
            for i in range(m):
                a = L * i / m
                for u, v in ((.06, h - .05), (h - .05, .06)):
                    self.tube((a, 0, u), (a + L / m, 0, v), .012, 'gris_clair', 3)

    def muret_(self, x0, y0, x1, y1, h=.9, e=.35, z=0, color='pierre', couv='beton_clair', joints=True):
        """Muret couvert de dalles, pierres apparentes."""
        L, an = math.dist((x0, y0), (x1, y1)), math.degrees(math.atan2(y1 - y0, x1 - x0))
        with self.at((x0, y0, z), an):
            self.box((L, e, h), (L / 2, 0, 0), color, sans='bt')
            self.box((L, e + .1, .1), (L / 2, 0, h), couv)
            if joints:
                for s in (0, 1):
                    with self.at((L * s, 0, 0), 180 * s):
                        for i in range(round(L * 1.6)):
                            a, c = self.r.uniform(.05, max(.1, L - .5)), self.r.uniform(.08, h - .3)
                            self.quad(a, c, a + self.r.uniform(.25, .42), c + .18, -e / 2 - .012, self.r.choice(['crepi', 'tissu_beige', 'beton_clair']))

    def portail(self, x, y, l=3.4, h=1.7, color='vert_fonce', pilier='pierre', rz=0, z=0, plein=False):
        """Deux vantaux entre deux piliers, au milieu en (x, y)."""
        with self.at((x, y, z), rz):
            for k in (-1, 1):
                self.box((.42, .42, h + .15), (k * (l / 2 + .21), 0, 0), pilier, sans='bt')
                self.box((.54, .54, .1), (k * (l / 2 + .21), 0, h + .15), 'beton_clair')
                a, c = (-l / 2 + .04, -.03) if k < 0 else (.03, l / 2 - .04)
                for u in (.12, h * .45, h - .12):
                    self.box((c - a, .06, .08), ((a + c) / 2, 0, u), color)
                n = 2 if plein else 6
                for i in range(n):
                    w = (c - a) / n
                    self.box(((w - .03) if plein else .04, .04, h - .1), (a + w * (i + .5), 0, .08), color, sans='b')

    def piscine(self, x, y, l=7.6, p=3.6, z=0, bord='pierre'):
        """Bassin à fleur de sol, margelle claire."""
        self.bloc(x - l / 2 - .4, y - p / 2 - .4, z, x + l / 2 + .4, y + p / 2 + .4, z + .12, bord, sans='b')
        self.plat(x - l / 2, y - p / 2, x + l / 2, y + p / 2, z + .135, 'petrole')
        self.plat(x - l / 2 + .12, y - p / 2 + .12, x + l / 2 - .12, y + p / 2 - .12, z + .15, 'eau')
        for i in range(3):
            self.tache(x - l * .3 + i * l * .28, y + (i % 2 - .5) * p * .4, .45, z + .165, 'verre_ciel', 7, ex=1.7)
        for k in (-.2, .2):   # échelle
            self.tube((x + l / 2 - .3, y + k, z + .12), (x + l / 2 - .3, y + k, z + .7), .03, 'acier', 4)
            self.tube((x + l / 2 - .3, y + k, z + .7), (x + l / 2 + .15, y + k, z + .7), .03, 'acier', 4)

    def abri(self, x, y, l=2.6, p=2.0, h=1.9, rz=0, color='bois', z=0):
        """Cabanon de jardin."""
        with self.at((x, y, z), rz):
            self.box((l, p, h), (0, 0, 0), color, sans='bt')
            for nom, L, rep in self.mur4(-l / 2, -p / 2, l / 2, p / 2):
                with rep:
                    for i in range(1, round(L / .4)):
                        self.quad(i * .4 - .02, 0, i * .4 + .02, h, -.012, 'bois_fonce')
                    if nom == 'avant':
                        self.quad(L * .3, .05, L * .7, h - .15, -.03, 'vert_fonce')
            self.deux_pans(-l / 2, -p / 2, l / 2, p / 2, h, .6, 'x', .2, .2, 'ardoises', None, 3, color, pignon='.')

    def barbecue(self, x, y, rz=0, z=0):
        with self.at((x, y, z), rz):
            for k in (-.35, .35):
                self.box((.22, .6, .8), (k, 0, 0), 'brique', sans='b')
            self.box((1.0, .65, .1), (0, 0, .72), 'beton_clair')
            self.box((.5, .5, .05), (0, 0, .83), 'noir')
            self.box((1.0, .16, .7), (0, .3, .82), 'brique')
            self.box((.3, .2, .5), (0, .3, 1.5), 'brique_fonce')

    def boite_lettres(self, x, y, rz=0, color='rouge_fonce', z=0):
        with self.at((x, y, z), rz):
            self.box((.1, .1, 1.0), (0, 0, 0), 'bois_fonce', sans='bt')
            self.box((.28, .46, .3), (0, 0, 1.0), color)
            self.quad(-.09, 1.17, .09, 1.21, -.24, 'noir')
            self.box((.03, .14, .1), (.16, -.1, 1.2), 'jaune')

    def niche(self, x, y, rz=0, z=0):
        with self.at((x, y, z), rz):
            self.box((.9, 1.1, .65), (0, 0, 0), 'bois_clair', sans='bt')
            self.deux_pans(-.45, -.55, .45, .55, .65, .42, 'y', .12, .12, 'ardoises', ('rouge_fonce', 'brique'), 2, 'bois_clair', pignon='.')
            self.forme([(-.2, .03), (.2, .03), (.2, .42), (0, .55), (-.2, .42)], -.57, 'noir')
            self.cyl(.16, .1, (.6, -.8, 0), 'metal', 6, dessus='verre')

    def arroseur(self, x, y, z=0):
        self.tube((x - .3, y, z + .05), (x + .3, y, z + .05), .04, 'jaune', 4, bouts=True)
        self.tube((x, y, z), (x, y, z + .28), .035, 'metal', 4)
        self.tube((x - .18, y, z + .3), (x + .18, y, z + .3), .03, 'acier', 4, bouts=True)

    def trampoline(self, x, y, r=1.4, z=0):
        self.cyl(r, .06, (x, y, z + .55), 'bleu', 10, dessus='noir')
        self.anneau(r, z + .62, r * .82, z + .62, 'bleu', 10, (x, y))
        for i in range(5):
            a = 2 * math.pi * i / 5
            self.tube((x + r * .9 * math.cos(a), y + r * .9 * math.sin(a), z), (x + r * .9 * math.cos(a), y + r * .9 * math.sin(a), z + .56), .035, 'acier', 4)

    def table_jardin(self, x, y, rz=0, z=0, parasol='tissu_beige'):
        """Table, quatre chaises, parasol fermé (ouvert, il cacherait les hommes)."""
        with self.at((x, y, z), rz):
            self.box((1.5, .85, .06), (0, 0, .7), 'bois_clair')
            for k in (-.6, .6):
                self.box((.08, .7, .7), (k, 0, 0), 'bois', sans='bt')
            for a, c, t in ((-.4, -.85, 0), (.4, -.85, 0), (-.4, .85, 180), (.4, .85, 180)):
                with self.at((a, c, 0), t):
                    self.box((.42, .42, .06), (0, 0, .4), 'bois')
                    self.box((.42, .05, .45), (0, -.2, .46), 'bois', sans='b')
                    self.box((.36, .36, .4), (0, 0, 0), 'bois_fonce', sans='bt')
            if parasol:
                self.tube((0, 0, .7), (0, 0, 2.4), .03, 'acier', 4)
                self.cyl(.16, 1.2, (0, 0, 1.2), parasol, 6, r2=.05)

    def arbuste(self, x, y, z=0, h=2.0, color='feuillage'):
        self.tube((x, y, z), (x, y, z + h * .5), .06 * h ** .5, 'bois_fonce', 4)
        self.boule((x, y, z + h * .6), h * .3, color, bas='vert_fonce')
        self.boule((x + h * .09, y - h * .07, z + h * .78), h * .22, 'vert', bas=color)

    def cypres(self, x, y, z=0, h=5.0, r=.62):
        self.tube((x, y, z), (x, y, z + .5), .1, 'bois_fonce', 5)
        self.cyl(r * .7, h * .22, (x, y, z + .3), 'vert_fonce', 7, r2=r, bouts='b')
        self.cyl(r, h * .33, (x, y, z + .3 + h * .22), 'feuillage', 7, r2=r * .72, bouts='')
        self.cyl(r * .72, h * .45 - .3, (x, y, z + .3 + h * .55), 'vert_fonce', 7, r2=0, bouts='')

    def sapin_(self, x, y, z=0, h=6.0, r=1.4):
        self.tube((x, y, z), (x, y, z + h * .2), .13, 'bois_fonce', 5)
        for i in range(4):
            k = 1 - i * .23
            self.cyl(r * k, h * .32, (x, y, z + h * (.14 + i * .185)), ('vert_fonce', 'feuillage')[i % 2], 7, r2=r * k * .28 if i < 3 else 0, bouts='b')

    def bac(self, x, y, l=1.4, p=.5, z=0, color='ardoise', plante='buisson'):
        """Bac à plantes de façade ou de parvis."""
        self.box((l, p, .5), (x, y, z), color, haut='bois_fonce')
        for i in range(max(1, round(l / .7))):
            a = x - l / 2 + l * (i + .5) / max(1, round(l / .7))
            self.buisson((a, y, z + .45), min(.32, p * .6), .6) if plante == 'buisson' else self.cypres(a, y, z + .4, 1.8, .26)

    def places(self, x0, y0, n, l=2.5, p=5.0, z=.05, color='marquage', borne=0):
        """`n` places de parking peintes, ouvertes vers -y. `borne` : les premières ont une borne de recharge."""
        for i in range(n + 1):
            self.plat(x0 + i * l - .05, y0, x0 + i * l + .05, y0 + p, z + .02, color)
        self.plat(x0, y0 + p - .1, x0 + n * l, y0 + p, z + .02, color)
        for i in range(borne):
            self.box((.3, .22, 1.3), (x0 + (i + .5) * l, y0 + p + .25, z), 'blanc_sale')
            self.quad(x0 + (i + .5) * l - .1, z + .85, x0 + (i + .5) * l + .1, z + 1.1, y0 + p + .13, 'neon_vert', True)

    def chariots(self, x, y, n=5, z=.05, rz=0):
        """File de caddies sous un arceau."""
        with self.at((x, y, z), rz):
            for i in range(n):
                self.box((.5, .5, .06), (0, i * .3, .3), 'metal')
                self.box((.55, .55, .4), (0, i * .3, .5), 'acier', haut='gris_nuit')
                self.box((.55, .06, .06), (0, i * .3 - .32, .92), 'orange')
            for k in (-.5, .5):
                self.tube((k, -.5, 0), (k, -.5, 1.1), .035, 'metal_fonce', 4)
                self.tube((k, -.5, 1.1), (k, n * .3 + .4, 1.1), .035, 'metal_fonce', 4)

    def velos(self, x, y, n=4, z=.05, rz=0):
        """Arceaux, quelques vélos en silhouette."""
        with self.at((x, y, z), rz):
            for i in range(n):
                a = i * .7
                self.tube((a, 0, 0), (a, 0, .8), .03, 'acier', 4)
                self.tube((a, .7, 0), (a, .7, .8), .03, 'acier', 4)
                self.tube((a, 0, .8), (a, .7, .8), .03, 'acier', 4)
                if self.r.random() < .6:
                    c = self.r.choice(['rouge', 'bleu', 'petrole', 'jaune'])
                    for k in (-.25, .75):
                        self.cyl(.3, .04, (a + .1, k, .32), 'caoutchouc', 7, axe='x', bouts='tb')
                    self.tube((a + .12, -.2, .35), (a + .12, .4, .75), .03, c, 3)
                    self.tube((a + .12, .4, .75), (a + .12, .75, .35), .03, c, 3)

    def candelabre(self, x, y, h=3.2, z=0, color='gris_nuit'):
        """Lampadaire de jardin ou de parvis, lanterne chaude."""
        self.tube((x, y, z), (x, y, z + h - .4), .05, color, 5)
        self.box((.26, .26, .36), (x, y, z + h - .4), 'fenetre_chaude', True, sans='t')
        self.cyl(.26, .14, (x, y, z + h - .04), color, 5, r2=.05, bouts='b')

    def totem(self, x, y, h=6.0, l=1.6, color='rouge_fonce', neon='neon_or', z=0, mot=None):
        """Totem de zone commerciale, deux faces."""
        for k in (-.3, .3):
            self.box((.14, .14, h * .5), (x + k * l, y, z), 'metal_fonce', sans='bt')
        self.box((l, .3, h * .5), (x, y, z + h * .5), color)
        for s in (0, 1):
            with self.at((x, y, z), 180 * s):
                if mot:
                    self.texte(mot, l * .8 / max(1, len(mot)) / .84, (0, -.15, h * .72), neon, True, saillie=.06)
                else:
                    self.disque(0, h * .76, l * .3, -.17, neon, True, n=10)
                self.quad(-l * .38, h * .55, l * .38, h * .58, -.17, neon, True)

    # --- volume ------------------------------------------------------------------------------------------------
    def contour(self, plan, coins=None):
        """Rectangle (x0, y0, x1, y1) et ses coins coupés : {'avd': (taille, facettes)}. av/ar = avant/arrière, d/g = droite/gauche."""
        x0, y0, x1, y1 = plan
        base = [('avg', (x0, y0)), ('avd', (x1, y0)), ('ard', (x1, y1)), ('arg', (x0, y1))]
        cotes = ['avant', 'droite', 'arriere', 'gauche']
        pts, noms = [], []
        for i, (nom, p) in enumerate(base):
            c = (coins or {}).get(nom)
            if not c:
                pts.append(p)
                noms.append(cotes[i])
                continue
            r, n = c if isinstance(c, tuple) else (c, 1)
            u = Vector(base[i - 1][1]) - Vector(p)
            v = Vector(base[(i + 1) % 4][1]) - Vector(p)
            a, d, o = Vector(p) + u.normalized() * r, Vector(p) + v.normalized() * r, Vector(p) + (u.normalized() + v.normalized()) * r
            t0 = math.atan2((a - o).y, (a - o).x)
            for k in range(n + 1):
                t = t0 + math.pi / 2 * k / n
                pts.append((o.x + r * math.cos(t), o.y + r * math.sin(t)))
                noms.append(nom if k < n else cotes[i])
        return pts, noms

    def volume(self, plan, rez=3.0, etages=1, etage=2.7, z=0, mur='crepi', mur_rez=None, socle='beton', hsocle=.5, attique=.25, facades=None, style=None,
               toit=('terrasse',), coins=None, bandeaux='tour', corniche=None, chaines=None, pilastres=None, colombages=None, sur=None, dessus=(), usure=0, taches=('beton', 'tissu_beige'),
               lucarnes=None, descentes=True, planchers=None):
        """Un corps de bâtiment complet. `etages` : nombre de niveaux, rez-de-chaussée compris. Rend la hauteur du mur et le contour."""
        s = {**STYLE, **(style or {}), 'mur': mur, 'mur_rez': mur_rez or mur, 'socle': socle, 'hsocle': hsocle, 'taches': list(taches)}
        s.setdefault('fond', s['mur'])
        niveaux = [(z, rez)] + [(z + rez + i * etage, etage) for i in range(etages - 1)]
        haut = niveaux[-1][0] + niveaux[-1][1]
        H = haut + attique
        poly, noms = self.contour(plan, None if self.simple else coins)
        f = facades or {}
        for i, nom in enumerate(noms):
            p, q = poly[i], poly[(i + 1) % len(poly)]
            L, an = math.dist(p, q), math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
            r = f.get(nom, f.get('autres', '.'))
            r = [r] if isinstance(r, str) else list(r)
            st = {**s, 'nervures': bool(pilastres), 'second': nom != 'avant' and nom != 'avd' and nom != 'avg', **(f.get('style_' + nom) or {})}
            if L < 2.4:
                st['bord'] = .06
            with self.at((*p, 0), an):
                self.mur_lettres(L, z, niveaux, r, st, H, usure=usure)
                if self.simple:   # de loin : la couvertine et les nervures, qui font la silhouette
                    if toit[0] == 'terrasse':
                        self.quad(0, H - .35, L, H, -.06, (toit[1] if len(toit) > 1 else {}).get('couv', s['tour']))
                    if pilastres and L > 2.4:
                        n = 1 if st['second'] else min(2, pilastres[0])
                        for k in range(n + 1):
                            self.quad((L - .6) * k / n, z, (L - .6) * k / n + .6, H, -.1, pilastres[2] if len(pilastres) > 2 else 'pierre')
                    continue
                if bandeaux and len(niveaux) > 1:
                    self.bandeau(L, niveaux[1][0] - .1, s['tour'] if bandeaux == 'tour' else bandeaux)
                if planchers and not st['second']:   # nez de dalle devant le mur-rideau
                    for zz, _ in niveaux[1:]:
                        self.box((L, .1, .24), (L / 2, -.05, zz - .02), planchers, sans='bdgr')
                if corniche:
                    with self.pese('corniche'):
                        self.corniche(L, H - corniche.get('h', .32), **{**corniche, 'modillons': 0 if st['second'] else corniche.get('modillons', 0)})
                if chaines and L > 2.4:
                    with self.pese('chaines'):
                        self.chaine(L, z + (hsocle if socle else 0), H - .3, chaines, .9 if st['second'] else .6)
                if pilastres and L > 2.4:
                    self.pilastres(L, z, H, pilastres[0] if nom in ('avant', 'arriere') else pilastres[1], *pilastres[2:])
                if colombages and L > 2.4:
                    for zz, h in niveaux[1:]:
                        self.colombages(L, zz, zz + h, max(2, round(L / 1.9)), colombages)
                if descentes and nom in ('avant', 'arriere') and L > 4:
                    self.descente(L - .2, H - .25)
                for piece in (sur or {}).get(nom, ()):
                    self.piece(piece)
                nl = (lucarnes or {}).get(nom, 0)
                for k in range(nl):
                    self.lucarne(L * (k + .5) / nl, H + .06, **(lucarnes.get('style') or {}))
        n0 = len(self.f)
        genre, opt = toit[0], dict(toit[1]) if len(toit) > 1 else {}
        zt = H
        if genre == 'terrasse':
            zt = H - opt.pop('creux', .55)
            self.plat_bord(poly, zt, H, **{'couv': s['tour'], **opt})
        elif genre == 'deux_pans':
            self.deux_pans(*plan, H, **{'mur': mur, 'style': s, **opt})
        elif genre in ('quatre_pans', 'mansarde'):
            getattr(self, genre)(poly, H, **opt)
        elif genre in ('sheds', 'berceau', 'monopente'):
            getattr(self, genre)(*plan, H, **{'mur': mur, **opt})
        elif genre != 'rien':
            raise SystemExit(f'Toit inconnu : {genre}')
        self.poids['toit'] = self.poids.get('toit', 0) + sum(len(t) - 2 for t in self.f[n0:])
        if not self.simple:
            with self.at((0, 0, zt)):
                for piece in dessus:
                    self.piece(piece)
        return H, poly

    def piece(self, p):
        """('nom', arguments..., {options}) : n'importe quelle méthode de la boîte ou des anciens kits."""
        nom, *a = p
        k = a.pop() if a and isinstance(a[-1], dict) else {}
        if not hasattr(self, nom):
            raise SystemExit(f'Pièce inconnue : {nom}')
        with self.pese(nom):
            getattr(self, nom)(*a, **k)

    # --- sortie ----------------------------------------------------------------------------------------------------
    def retourne(self):
        """Symétrie gauche-droite."""
        self.v = [(-x, y, z) for x, y, z in self.v]
        self.f = [t[::-1] for t in self.f]

    def objet(self, nom, origine=(0, 0, 0), echange=None):
        me = bpy.data.meshes.new(nom)
        o = Vector(origine)
        me.from_pydata([tuple(Vector(p) - o) for p in self.v], [], self.f)
        me.update()
        mats = sorted({bool(c[1]) for c in self.c})
        for ne in mats:
            me.materials.append(clan.material(ne))
        uv = me.uv_layers.new(name='UVMap')
        for poly, (color, ne) in zip(me.polygons, self.c):
            poly.material_index = mats.index(bool(ne))
            u = uv_de((echange or {}).get(color, color))
            if ne == 'veille':   # veilleuse : allumée toute la nuit, quels que soient les horaires (bord droit de la case, comme `findBulbs` du rendu)
                u = (u[0] + .35 / clan.GRID, u[1])
            for li in poly.loop_indices:
                uv.data[li].uv = u
        ob = bpy.data.objects.new(nom, me)
        ob.location = o
        bpy.context.collection.objects.link(ob)
        return ob
