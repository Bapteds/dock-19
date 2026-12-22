"""Aides ajoutées pour la V2 (Port, Centre-ville). Complète `_kit.py` sans changer les modèles de la V1."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _kit  # noqa: E402
from _kit import B as _B, clan, sortir  # noqa: E402,F401
from mathutils import Vector  # noqa: E402,F401

O, X, XH, H, M, N = (0, 0), (1, 0), (1, 1), (0, 1), (0, .5), (1, .5)
_kit.LETTRES.update({
    '&': [((.9, 0), (.15, .78)), ((.15, .78), (.4, 1)), ((.4, 1), (.65, .78)), ((.65, .78), (0, .28)), ((0, .28), (.3, 0)), ((.3, 0), (.95, .42))],
    '0': [(O, H), (H, XH), (XH, X), (X, O)], '3': [(H, XH), (XH, X), (X, O), (N, (.3, .5))],
    '5': [(XH, H), (H, M), (M, N), (N, X), (X, O)], '6': [(XH, H), (H, O), (O, X), (X, N), (N, M)],
    '8': [(O, H), (H, XH), (XH, X), (X, O), (M, N)],
})


class B(_B):
    # --- formes -----------------------------------------------------------------
    def disque(self, x, z, r, y, color, neon=False, n=8, ez=1.0):
        """Disque vertical face à -y."""
        self.face([(x + r * math.cos(2 * math.pi * (i + .5) / n), y, z + ez * r * math.sin(2 * math.pi * (i + .5) / n)) for i in range(n)], color, neon)

    def forme(self, pts, y, color, neon=False):
        """Polygone vertical face à -y ; points (x, z) dans le sens antihoraire vus de face."""
        self.face([(p[0], y, p[1]) for p in pts], color, neon)

    def boule(self, c, r, color, neon=False, bas=None):
        """Icosaèdre : 20 triangles."""
        g = (1 + 5 ** .5) / 2
        v = [(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]
        f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        k = r / math.hypot(1, g)
        for t in f:
            zm = sum(v[i][2] for i in t)
            self.face([(c[0] + v[i][0] * k, c[1] + v[i][1] * k, c[2] + v[i][2] * k) for i in t], bas if bas and zm < 0 else color, neon)

    def anneau(self, r0, z0, r1, z1, color, n=12, c=(0, 0), neon=False, a0=.5):
        """Bande entre deux cercles. Face visible : dehors si le rayon est constant et z croît, dessus si r décroît."""
        p = lambda r, z, i: (c[0] + r * math.cos(2 * math.pi * (i + a0) / n), c[1] + r * math.sin(2 * math.pi * (i + a0) / n), z)
        for i in range(n):
            self.face([p(r0, z0, i), p(r0, z0, i + 1), p(r1, z1, i + 1), p(r1, z1, i)], color, neon)

    def nervures(self, L, z0, z1, trous=(), pas=1.2, color='metal_fonce', e=.05, l=.16, y=0.0, debut=None):
        """Tôle nervurée : bandes en relief, interrompues par les ouvertures (x, z, l, h)."""
        n = max(1, round(L / pas))
        for i in range(n):
            x = L * (i + .5) / n if debut is None else debut + i * pas
            if x > L - l:
                break
            zones = [(z0, z1)]
            for t in trous:
                if t[0] - l < x < t[0] + t[2] + l:
                    zones = [q for a, c in zones for q in ((a, min(c, t[1] - .05)), (max(a, t[1] + t[3] + .05), c)) if q[1] - q[0] > .12]
            for a, c in zones:
                w = l / 2
                self.face([(x - w, y, a), (x - w * .4, y - e, a), (x - w * .4, y - e, c), (x - w, y, c)], color)
                self.face([(x - w * .4, y - e, a), (x + w * .4, y - e, a), (x + w * .4, y - e, c), (x - w * .4, y - e, c)], color)
                self.face([(x + w * .4, y - e, a), (x + w, y, a), (x + w, y, c), (x + w * .4, y - e, c)], color)

    def danger(self, x, z0, z1, l=.16, y=-.02, n=5):
        """Bande jaune et noire verticale."""
        h = (z1 - z0) / n
        for i in range(n):
            a = z0 + i * h
            self.quad(x, a, x + l, a + h, y, 'jaune' if i % 2 == 0 else 'noir')

    # --- façades vitrées ----------------------------------------------------------
    def mur_rideau(self, L, zs, cols, y=-.03, marge=.12, allume=.2, bas=.28, montant='gris_nuit', couleurs=('verre', 'verre', 'verre_clair', 'verre')):
        """Étages vitrés : `zs` = hauteurs des planchers. Fenêtres allumées par groupes, comme des bureaux occupés."""
        for a, c in zip(zs, zs[1:]):
            reste = 0
            for i in range(cols):
                x0, x1 = L * i / cols + marge / 2, L * (i + 1) / cols - marge / 2
                if reste == 0 and self.r.random() < allume / 1.6:
                    reste, teinte = self.r.choice([1, 1, 2, 3]), self.r.choice(['fenetre_chaude', 'fenetre_chaude', 'fenetre_chaude', 'fenetre_froide'])
                if reste:
                    reste -= 1
                    self.quad(x0, a + bas, x1, c - .1, y, teinte, True)
                    if self.r.random() < .5:
                        self.quad(x0, c - .1 - (c - a) * self.r.uniform(.15, .45), x1, c - .1, y - .02, 'tissu_beige')
                else:
                    self.quad(x0, a + bas, x1, c - .1, y, self.r.choice(couleurs))

    def lettres_chemin(self, mot, h, z, point, color, neon=True, e=None, saillie=.1, depart=0.0):
        """Lettres posées une à une le long d'une façade courbe. `point(s)` -> (x, y, angle en degrés)."""
        s = depart
        for c in mot:
            w = h * .56 if c not in 'I1! ' else h * .1
            x, y, a = point(s + w / 2)
            with self.at((x, y, 0), a):
                self.texte(c, h, (0, 0, z), color, neon, e=e, saillie=saillie)
            s += w + h * .28
        return s

    # --- port ---------------------------------------------------------------------
    def conteneur(self, loc, color, rz=0, nom=None, numero=None, encre='blanc_sale', W=2.46, L=5.92, HT=2.6, nerv=6, porte2=None, detail=True, rouille=True, toit=None):
        """Conteneur long de Y, portes vers -y."""
        w, l = W / 2, L / 2
        with self.at(loc, rz):
            self.box((W - .1, L - .1, HT - .14), (0, 0, .08), color, sans='b' if detail else 'b', haut=toit or color)
            for nomc, LL, rep in self.mur4(-w + .05, -l + .05, w - .05, l - .05):
                with rep:
                    if nomc in ('droite', 'gauche'):
                        self.nervures(LL, .2, HT - .14, pas=LL / nerv, color=color, e=.05, l=.42)
                        if nom:
                            self.texte(nom, .72, (LL / 2, -.055, 1.12), encre, e=.13, saillie=.012)
                    elif nomc == 'arriere' and detail:
                        self.nervures(LL, .2, HT - .14, pas=LL / 2, color=color, e=.05, l=.6)
                    elif nomc == 'avant':
                        if porte2:
                            self.quad(LL / 2 + .02, .2, LL - .1, HT - .16, -.012, porte2)
                        if detail:
                            self.quad(LL / 2 - .02, .16, LL / 2 + .02, HT - .1, -.03, 'noir')
                            for k in (.37, .63):
                                self.box((.05, .05, HT - .3), (LL * k, -.03, .16), 'acier', sans='bdt')
                            for k in (.17, .83):
                                self.quad(LL * k - .03, .16, LL * k + .03, HT - .14, -.04, 'gris_clair')
                            if numero:
                                self.texte(numero, .2, (LL * .76, -.02, 1.85), encre, e=.04, saillie=.012)
            if detail:
                for y in range(3):
                    a = -l + 1.1 + y * (L - 2.2) / 2
                    self.box((W - .3, .34, .03), (0, a, HT - .06), color, sans='bgr')
            c = 'rouille'
            for sx, fx in ((-1, 'r'), (1, 'g')):
                self.box((.1, L - .3, .12), (sx * (w - .05), 0, HT - .12), color, sans='bfd' if detail else 'bfd' + fx)
                for sy, fy in ((-1, 'd'), (1, 'f')):
                    x, y = sx * (w - .06), sy * (l - .06)
                    self.box((.16, .16, .18), (x, y, HT - .18), c, sans='b' + fx + fy)
                    self.box((.16, .16, .18), (x, y, 0), c, sans='bt' + fx + fy)
                    self.box((.11, .11, HT - .36), (x, y, .18), color, sans='bt' + fx + fy)
            if rouille:
                with self.at((w - .05, -l + .05, 0), 90):
                    self.forme([(.1, .18), (1.1, .18), (.55, .5), (.1, .75)], -.056, 'rouille')
                with self.at((-w + .05, l - .05, 0), 270):
                    self.forme([(4.5, .18), (5.6, .18), (5.6, .6), (5.1, .42)], -.056, 'rouille')


def debut(graine=1):
    clan.reset()
    return B(graine)


def fin(b, ident, dos=False, nom='corps', **points):
    b.objet(nom)
    for n, p in points.items():
        clan.empty(n, p)
    sortir(ident, dos)
