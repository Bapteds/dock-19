"""Aides communes des modèles de ville. Propriétaire : blender-ville.

`B` accumule des faces dans un seul maillage (plus rapide que des centaines d'objets) :
    b = B(); b.box((1, 1, 1), (0, 0, 0), 'beton'); b.objet('corps')
Repère local d'une façade (`b.mur4`, `b.at`) : x le long du mur, -y vers l'extérieur, z en haut.
Deux faces parallèles sont toujours écartées d'au moins 1,5 cm pour éviter le scintillement.
"""
import contextlib
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy  # noqa: E402
import clan  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402


class B:
    def __init__(self, graine=1):
        self.v, self.f, self.c = [], [], []
        self.m = Matrix.Identity(4)
        self.r = random.Random(graine)

    # --- base -----------------------------------------------------------------
    @contextlib.contextmanager
    def at(self, loc=(0, 0, 0), rz=0, rx=0, ry=0):
        old = self.m
        self.m = (old @ Matrix.Translation(loc) @ Matrix.Rotation(math.radians(rz), 4, 'Z')
                  @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(math.radians(rx), 4, 'X'))
        yield self
        self.m = old

    def face(self, pts, color, neon=False):
        i = len(self.v)
        self.v += [tuple(self.m @ Vector(p)) for p in pts]
        self.f.append(tuple(range(i, i + len(pts))))
        self.c.append((color, neon))

    def box(self, size, loc, color, neon=False, sans='b', haut=None, rz=0, rx=0, ry=0):
        """`loc` = centre de la face du dessous. `sans` : faces omises parmi b t f d g r."""
        x, y, h = size[0] / 2, size[1] / 2, size[2]
        p = [(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, -y, h), (x, -y, h), (x, y, h), (-x, y, h)]
        faces = {'b': (0, 3, 2, 1), 't': (4, 5, 6, 7), 'f': (0, 1, 5, 4), 'r': (1, 2, 6, 5), 'd': (2, 3, 7, 6), 'g': (3, 0, 4, 7)}
        with self.at(loc, rz, rx, ry):
            for k, idx in faces.items():
                if k not in sans:
                    self.face([p[i] for i in idx], haut if haut and k == 't' else color, neon)

    def bloc(self, x0, y0, z0, x1, y1, z1, color, **kw):
        self.box((x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, z0), color, **kw)

    def cyl(self, r, h, loc, color, n=8, axe='z', r2=None, bouts='t', neon=False, dessus=None):
        r2 = r if r2 is None else r2
        tilt = {'z': {}, 'x': {'ry': 90}, 'y': {'rx': -90}}[axe]
        cs = [(math.cos(2 * math.pi * (i + .5) / n), math.sin(2 * math.pi * (i + .5) / n)) for i in range(n)]
        with self.at(loc, **tilt):
            for i in range(n):
                a, d = cs[i], cs[(i + 1) % n]
                if r2 == 0:
                    self.face([(r * a[0], r * a[1], 0), (r * d[0], r * d[1], 0), (0, 0, h)], color, neon)
                else:
                    self.face([(r * a[0], r * a[1], 0), (r * d[0], r * d[1], 0), (r2 * d[0], r2 * d[1], h), (r2 * a[0], r2 * a[1], h)], color, neon)
            if 't' in bouts and r2:
                self.face([(r2 * x, r2 * y, h) for x, y in cs], dessus or color, neon)
            if 'b' in bouts:
                self.face([(r * x, r * y, 0) for x, y in reversed(cs)], color, neon)

    def tube(self, p, q, r, color, n=4, neon=False, bouts=False):
        """Barre entre deux points."""
        p, q = Vector(p), Vector(q)
        d = (q - p).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
        w = d.cross(u)
        ring = [(u * math.cos(2 * math.pi * (i + .5) / n) + w * math.sin(2 * math.pi * (i + .5) / n)) * r for i in range(n)]
        for i in range(n):
            a, e = ring[i], ring[(i + 1) % n]
            self.face([p + a, p + e, q + e, q + a], color, neon)
        if bouts:
            self.face([q + a for a in ring], color, neon)
            self.face([p + a for a in reversed(ring)], color, neon)

    def pneu(self, loc, axe='z', r=.32, e=.2, n=8):
        """Pneu : anneau avec un trou creux."""
        tilt = {'z': {}, 'x': {'ry': 90}, 'y': {'rx': -90}}[axe]
        cs = [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]
        with self.at(loc, **tilt):
            for i in range(n):
                a, d = cs[i], cs[(i + 1) % n]
                P = lambda c, k, z: (c[0] * k, c[1] * k, z)
                self.face([P(a, r, 0), P(d, r, 0), P(d, r, e), P(a, r, e)], 'caoutchouc')
                self.face([P(a, r, e), P(d, r, e), P(d, r * .55, e), P(a, r * .55, e)], 'gris_nuit')
            self.face([P(c, r * .56, e * .4) for c in cs], 'noir')

    # --- plans découpés ---------------------------------------------------------
    def pave(self, rects, carte):
        """Rectangles coplanaires (x0, y0, x1, y1, couleur[, neon]) ; sommets ajoutés aux jonctions en T."""
        rects = [tuple(round(c, 4) if not isinstance(c, (str, bool)) else c for c in r) for r in rects]
        coins = {(x, y) for r in rects for x in (r[0], r[2]) for y in (r[1], r[3])}
        for r in rects:
            x0, y0, x1, y1 = r[:4]
            bas = sorted(x for x, y in coins if y == y0 and x0 < x < x1)
            dr = sorted(y for x, y in coins if x == x1 and y0 < y < y1)
            ht = sorted((x for x, y in coins if y == y1 and x0 < x < x1), reverse=True)
            ga = sorted((y for x, y in coins if x == x0 and y0 < y < y1), reverse=True)
            pts = [(x0, y0)] + [(x, y0) for x in bas] + [(x1, y0)] + [(x1, y) for y in dr] + [(x1, y1)] \
                + [(x, y1) for x in ht] + [(x0, y1)] + [(x0, y) for y in ga]
            self.face([carte(*p) for p in pts], r[4], len(r) > 5 and r[5])

    @staticmethod
    def _decoupe(x0, x1, z0, z1, trous, bandes):
        """Rectangles pleins d'un mur autour de `trous` (x, z, l, h). `bandes` : [(z max, couleur), ...]."""
        zs = sorted({z0, z1, *(b[0] for b in bandes if z0 < b[0] < z1), *(z for t in trous for z in (t[1], t[1] + t[3]) if z0 < z < z1)})
        out = []
        for a, c in zip(zs, zs[1:]):
            mid = (a + c) / 2
            color = next(k for z, k in bandes if mid < z)
            x = x0
            for t in sorted(t for t in trous if t[1] < mid < t[1] + t[3]):
                if t[0] > x:
                    out.append((x, a, t[0], c, color))
                x = t[0] + t[2]
            if x < x1:
                out.append((x, a, x1, c, color))
        return out

    def mur(self, L, H, trous, color, prof=.14, socle=None, hsocle=.5, z0=0, cadre='gris_fonce'):
        """Façade avec renfoncements. Le fond des trous reste à remplir (`fenetre`, `rideau`...)."""
        bandes = ([(hsocle, socle)] if socle else []) + [(1e9, color)]
        self.pave(self._decoupe(0, L, z0, H, trous, bandes), lambda x, z: (x, 0, z))
        for t in trous:
            self.tableau(t, t[4] if len(t) > 4 else prof, cadre)

    def mur_epais(self, L, H, trous, cext, cint, ep=.3, plein=True, socle=None, hsocle=.6, socle_int=None, hsocle_int=1.1, cadre='gris_fonce'):
        """Mur creux d'un intérieur ouvert : face dehors, face dedans, tranche du haut, ouvertures traversantes."""
        self.mur(L, H, trous, cext, ep, socle, hsocle, cadre=cadre)
        bandes = ([(hsocle_int, socle_int)] if socle_int else []) + [(1e9, cint)]
        dedans = [(L - t[0] - t[2], *t[1:4]) for t in trous]
        with self.at((L, ep, 0), 180):
            self.pave(self._decoupe(ep, L - ep, 0, H, dedans, bandes), lambda x, z: (x, 0, z))
        a = 0 if plein else ep
        self.plat(a, 0, L - a, ep, H, 'gris_clair')

    def vitre_int(self, t, color='verre', neon=False, y=.18):
        x, z, w, h = t[:4]
        self.face([(x + w, y, z), (x, y, z), (x, y, z + h), (x + w, y, z + h)], color, neon)

    def barreaux(self, t, n=5, y=-.03, color='noir'):
        x, z, w, h = t[:4]
        for i in range(n):
            a = x + w * (i + .5) / n
            self.tube((a, y, z - .05), (a, y, z + h + .05), .022, color, 3)
        for k in (.15, .85):
            self.tube((x - .05, y, z + h * k), (x + w + .05, y, z + h * k), .022, color, 3)

    def toles(self, L, S, couleurs, larg=1.35, rangs=2, nervure=.68):
        """Pan de toit en tôle ondulée : x le long de l'égout, y vers le faîte, z normal au pan."""
        n = max(1, round(L / larg))
        for j in range(rangs):
            for i in range(n):
                k = .02 * ((i + j) % 2) + .03 * (rangs - 1 - j) * 0
                a, c = L * i / n, L * (i + 1) / n
                y0, y1 = S * j / rangs, S * (j + 1) / rangs
                col = self.r.choice(couleurs)
                self.face([(a, y0, k + .03), (c, y0, k + .03), (c, y1, k), (a, y1, k)], col)
        m = round(L / nervure)
        for i in range(m + 1):
            x = min(max(L * i / m, .05), L - .05)
            self.face([(x - .05, 0, .03), (x, 0, .11), (x, S, .09), (x - .05, S, .02)], 'gris_clair')
            self.face([(x, 0, .11), (x + .05, 0, .03), (x + .05, S, .02), (x, S, .09)], 'metal_fonce')

    def tuiles(self, L, S, color, fonce, n=8):
        """Pan de tuiles en gradins (même repère que `toles`)."""
        s = S / n
        for i in range(n):
            a = i * s
            self.face([(0, a, .07), (L, a, .07), (L, a + s, .0), (0, a + s, .0)], color if i % 3 else fonce)
            self.face([(0, a, 0), (L, a, 0), (L, a, .07), (0, a, .07)], 'noir')

    def tableau(self, t, prof, color):
        x, z, w, h = t[:4]
        X, Z = x + w, z + h
        self.face([(x, 0, z), (x, prof, z), (x, prof, Z), (x, 0, Z)], color)
        self.face([(X, 0, z), (X, prof, z), (X, prof, Z), (X, 0, Z)][::-1], color)
        self.face([(x, 0, Z), (X, 0, Z), (X, prof, Z), (x, prof, Z)][::-1], color)
        if z > .02:
            self.face([(x, 0, z), (X, 0, z), (X, prof, z), (x, prof, z)], color)

    def quad(self, x0, z0, x1, z1, y, color, neon=False):
        """Panneau vertical face à -y."""
        self.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], color, neon)

    def plat(self, x0, y0, x1, y1, z, color, neon=False):
        self.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], color, neon)

    def tache(self, x, y, r, z, color, n=7, sol=True, ex=1.0):
        """Tache irrégulière, au sol ou sur un mur (sol=False : y devient z, z devient la saillie)."""
        pts = []
        for i in range(n):
            a = 2 * math.pi * i / n
            k = r * self.r.uniform(.65, 1.1)
            pts.append((x + math.cos(a) * k * ex, y + math.sin(a) * k))
        self.face([(p[0], p[1], z) if sol else (p[0], -z, p[1]) for p in pts], color)

    def usure(self, n, L, z0, z1, trous, couleurs, r=(.25, .5), ex=1.6):
        """Enduit tombé, réparations : taches au hasard, jamais devant une ouverture."""
        faites = [t[:4] for t in trous]
        for _essai in range(n * 12):
            k = self.r.uniform(*r)
            x, z = self.r.uniform(k * ex * 1.2 + .1, L - k * ex * 1.2 - .1), self.r.uniform(z0, z1)
            dx, dz = k * ex * 1.15, k * 1.15
            if any(x + dx > t[0] and x - dx < t[0] + t[2] and z + dz > t[1] and z - dz < t[1] + t[3] for t in faites):
                continue
            self.tache(x, z, k, .018, self.r.choice(couleurs), 7, sol=False, ex=ex)
            faites.append((x - dx, z - dz, 2 * dx, 2 * dz))
            n -= 1
            if not n:
                break

    def mur4(self, x0, y0, x1, y1):
        """Les quatre côtés d'un volume : (nom, longueur, contexte de repère)."""
        return [('avant', x1 - x0, self.at((x0, y0, 0), 0)), ('droite', y1 - y0, self.at((x1, y0, 0), 90)),
                ('arriere', x1 - x0, self.at((x1, y1, 0), 180)), ('gauche', y1 - y0, self.at((x0, y1, 0), 270))]

    # --- façade -----------------------------------------------------------------
    def fenetre_plate(self, t, etat=None, cadre='gris_clair', tour='beton'):
        """Fenêtre économe en saillie, sans trou dans le mur : flancs et arrières des immeubles."""
        x, z, w, h = t[:4]
        self.box((w + .16, .07, h + .12), (x + w / 2, -.035, z - .04), tour, sans='bd')
        self.fenetre(t, etat, cadre, prof=-.09 if etat != 'planches' else -.085, rebord=None, croisee=etat in ('chaude', 'froide', None))
        self.box((w + .26, .17, .07), (x + w / 2, -.085, z - .09), tour, sans='bdgr')

    def fenetre(self, t, etat=None, cadre='gris_clair', prof=.14, rebord='beton_clair', croisee=True):
        """`etat` : None (éteinte), 'chaude', 'froide', 'store', 'volet' (volet roulant fermé), 'planches'."""
        x, z, w, h = t[:4]
        X, Z = x + w, z + h
        r = self.r
        if etat in ('chaude', 'froide'):
            self.quad(x, z, X, Z, prof, 'fenetre_' + etat, True)
            k = r.random()
            if k < .45:  # rideaux
                a, c = r.uniform(.14, .34) * w, r.uniform(.1, .25) * w
                col = r.choice(['tissu_beige', 'orange', 'rouge', 'crepi'])
                self.quad(x, z, x + a, Z, prof - .03, col)
                self.quad(X - c, z, X, Z, prof - .03, col)
            elif k < .75:  # store à moitié baissé
                self.quad(x, z + h * r.uniform(.45, .75), X, Z, prof - .03, r.choice(['tissu_beige', 'gris_clair', 'crepi']))
        elif etat == 'volet':
            self.quad(x, z, X, Z, prof - .05, 'gris_clair')
            for i in range(1, 4):
                self.quad(x, z + h * i / 4, X, z + h * i / 4 + .04, prof - .07, 'gris')
            croisee = False
        elif etat == 'planches':
            self.quad(x, z, X, Z, prof, 'noir')
            for i in range(3):
                zz = z + h * (i + .2) / 3
                d = r.uniform(-.08, .08)
                self.face([(x, prof - .04 - i * .015, zz), (X, prof - .04 - i * .015, zz + d), (X, prof - .04 - i * .015, zz + d + .22), (x, prof - .04 - i * .015, zz + .22)], r.choice(['bois', 'bois_clair']))
            croisee = False
        else:
            self.quad(x, z, X, Z, prof, 'verre')
            a = r.uniform(.1, .4) * w  # reflet
            self.face([(x + a, prof - .02, z), (x + a + w * .22, prof - .02, z), (x + a + w * .5, prof - .02, Z), (x + a + w * .28, prof - .02, Z)], 'verre_clair')
            if etat == 'store':
                self.quad(x, z + h * r.uniform(.3, .7), X, Z, prof - .04, 'tissu_beige')
        if croisee:
            m = x + w / 2
            self.quad(m - .035, z, m + .035, Z, prof - .055, cadre)
            if h > 1.2:
                self.quad(x, z + h * .66, X, z + h * .66 + .06, prof - .055, cadre)
        if rebord:
            self.box((w + .2, .14, .07), (x + w / 2, -.05, z - .07), rebord, sans='d')

    def rideau(self, t, bas=None, prof=.14, color='metal', fonce='metal_fonce', pas=.24):
        """Rideau de fer ondulé dans une ouverture. `bas` = hauteur du bord inférieur."""
        x, z, w, h = t[:4]
        Z = z + h
        bas = z if bas is None else bas
        n = max(2, round((Z - bas) / pas))
        s = (Z - bas) / n
        for i in range(n):
            a = bas + i * s
            self.face([(x, prof, a), (x + w, prof, a), (x + w, prof - .08, a + s), (x, prof - .08, a + s)], fonce)
            self.face([(x, prof - .08, a + s), (x + w, prof - .08, a + s), (x + w, prof, a + s), (x, prof, a + s)], color)
        self.box((w, .1, .12), (x + w / 2, prof - .06, bas), fonce, sans='d')

    def porte(self, t, color='bois_fonce', prof=.14, vitre=None):
        x, z, w, h = t[:4]
        self.quad(x, z, x + w, z + h, prof, color)
        self.quad(x + w * .15, z + .2, x + w * .85, z + h * .42, prof - .02, 'gris_nuit')
        self.quad(x + w * .15, z + h * .5, x + w * .85, z + h * .88, prof - .02, vitre or 'gris_nuit', bool(vitre))
        self.box((.06, .06, .16), (x + w * .9, prof - .03, z + 1), 'laiton', sans='bd')

    def auvent(self, x0, x1, z, prof, chute, couleurs, bande=.5, y=0, lambrequin=.2):
        """Store de toile rayé, incliné vers -y."""
        n = max(1, round((x1 - x0) / bande))
        s = (x1 - x0) / n
        for i in range(n):
            a, c, k = x0 + i * s, x0 + (i + 1) * s, couleurs[i % len(couleurs)]
            self.face([(a, y - prof, z - chute), (c, y - prof, z - chute), (c, y, z), (a, y, z)], k)
            self.face([(a, y - prof, z - chute - lambrequin), (c, y - prof, z - chute - lambrequin), (c, y - prof, z - chute), (a, y - prof, z - chute)], k)
        for a, s in ((x0, 1), (x1, -1)):
            p = [(a, y, z), (a, y, z - chute), (a, y - prof, z - chute)]
            self.face(p if s > 0 else p[::-1], couleurs[0])
        self.face([(x0, y, z - .03), (x1, y, z - .03), (x1, y - prof, z - chute - .03), (x0, y - prof, z - chute - .03)], 'gris_nuit')

    def tag(self, x, z, w, h, couleurs, y=0.0):
        """Graffiti géométrique : éclats superposés, chacun un peu plus en avant."""
        r = self.r
        n = 6
        haut = [(x + w * i / n, z + h * r.uniform(.68, 1)) for i in range(n + 1)]
        bas = [(x + w * (i + r.uniform(-.15, .15)) / n, z + h * r.uniform(0, .25)) for i in range(n + 1)]
        self.face([(p[0], y - .02, p[1]) for p in bas + haut[::-1]], couleurs[0])
        k = 4
        for i in range(k):
            a = x + w * (i + .18) / k
            l = w / k
            s = r.uniform(-.2, .2) * l
            forme = r.choice([
                [(0, .2), (.35, .2), (.42, .5), (.6, .2), (.85, .2), (.65, .82), (.3, .82)],
                [(0, .2), (.8, .28), (.75, .45), (.35, .42), (.8, .78), (.05, .8), (.3, .6)],
                [(.05, .2), (.7, .15), (.8, .5), (.5, .55), (.8, .85), (.1, .8), (.1, .6), (.4, .4)],
                [(.05, .15), (.3, .18), (.4, .4), (.65, .15), (.9, .2), (.6, .5), (.85, .85), (.1, .85)],
                [(.05, .8), (.1, .2), (.8, .15), (.85, .8), (.6, .8), (.45, .45), (.3, .8)],
                [(.1, .18), (.75, .2), (.85, .5), (.7, .82), (.1, .78), (-.05, .5)]])
            self.face([(a + p[0] * l + s * p[1], y - .037, z + p[1] * h) for p in forme], couleurs[1 + i % (len(couleurs) - 1)])
            self.face([(a + l * q[0], y - .054, z + h * q[1]) for q in ((.28, .4), (.5, .44), (.44, .6))], couleurs[0])

    def coulure(self, x, z, h, color, l=.12, y=-.018):
        self.face([(x + l * .3, y, z - h), (x + l * .6, y, z - h * .9), (x + l, y, z), (x, y, z)], color)

    def descente(self, x, z, r=.06, color='metal_fonce', y=-.08, bas=.05):
        """Tuyau de gouttière le long d'un mur."""
        self.tube((x, y, bas), (x, y, z), r, color, 5)
        self.box((r * 3.2, .14, .06), (x, -.05, z * .5), color, sans='bd')
        self.box((r * 4, .16, .2), (x, -.08, z), color, sans='bd')

    def coffret(self, x, z, color='gris', w=.4, h=.55, cable=0):
        self.box((w, .14, h), (x, -.07, z), color, sans='bd')
        self.quad(x - w * .3, z + h * .55, x + w * .3, z + h * .8, -.16, 'jaune')
        if cable:
            self.tube((x, -.04, z + h), (x, -.04, z + h + cable), .025, 'noir', 3)

    def lampe_mur(self, x, z, neon='fenetre_chaude'):
        self.box((.28, .16, .1), (x, -.08, z), 'metal_fonce', sans='bd')
        self.box((.2, .1, .07), (x, -.08, z - .07), neon, True, sans='td')

    def clim_mur(self, x, z):
        self.box((.8, .16, .55), (x, -.08, z), 'gris_clair', sans='d')
        self.face([(x - .12 + .2 * math.cos(i * math.pi / 3), -.18, z + .27 + .2 * math.sin(i * math.pi / 3)) for i in range(6)], 'noir')

    def secours(self, x0, x1, niveaux, prof=1.05, color='metal_fonce', garde='gris_nuit'):
        """Escalier de secours en zigzag contre un mur : une plate-forme par hauteur de `niveaux`."""
        for i, z in enumerate(niveaux):
            self.box((x1 - x0, prof, .07), ((x0 + x1) / 2, -prof / 2 - .02, z), 'gris', haut=color, sans='d')
            for k in range(3):  # caillebotis
                a = x0 + (x1 - x0) * (k + .5) / 3
                self.plat(a - .05, -prof, a + .05, -.05, z + .085, garde)
            self.rampe([(x0 + .04, -.05, z + .07), (x0 + .04, -prof, z + .07), (x1 - .04, -prof, z + .07), (x1 - .04, -.05, z + .07)], .95, garde, bouts=False)
            if i + 1 == len(niveaux):
                break
            haut, sens = niveaux[i + 1], 1 if i % 2 == 0 else -1
            a, c = (x0 + .7, x1 - .5) if sens > 0 else (x1 - .7, x0 + .5)
            y0, y1 = -prof + .12, -prof + .62
            for y in (y0, y1):
                self.tube((a, y, z + .07), (c, y, haut), .05, color, 4)
            n = 7
            for k in range(1, n):
                xx, zz = a + (c - a) * k / n, z + (haut - z) * k / n
                self.plat(xx - .12, y0, xx + .12, y1, zz + .05, 'gris_clair')
            self.tube((a, y0, z + .95), (c, y0, haut + .8), .022, garde, 3)

    def balcon(self, x0, x1, z, prof=1.0, color='crepi', dalle='beton_clair', plein=True):
        """Balcon avec garde-corps plein ou à barreaux."""
        m, l = (x0 + x1) / 2, x1 - x0
        self.box((l, prof, .14), (m, -prof / 2, z), dalle, sans='d')
        if plein:
            self.box((l, .07, .82), (m, -prof + .05, z + .14), color)
            for x in (x0 + .04, x1 - .04):
                self.box((.07, prof - .08, .82), (x, -prof / 2 + .04, z + .14), color, sans='bfd')
            self.box((l + .06, .12, .05), (m, -prof + .05, z + .96), 'metal')
        else:
            n = max(2, round(l / .7))
            self.rampe([(x0 + .04, 0, z + .14), (x0 + .04, -prof + .05, z + .14)] + [(x0 + .04 + (l - .08) * i / n, -prof + .05, z + .14) for i in range(1, n + 1)] + [(x1 - .04, 0, z + .14)], .9, 'noir')

    def linge(self, x0, x1, z, y):
        """Fil à linge garni."""
        self.tube((x0, y, z), (x1, y, z), .015, 'noir', 3)
        x = x0 + .1
        while x < x1 - .35:
            w, h = self.r.uniform(.22, .42), self.r.uniform(.35, .7)
            c = self.r.choice(['blanc_sale', 'rouge', 'bleu', 'jaune', 'rose', 'tissu_kaki'])
            self.quad(x, z - h, x + w, z, y - .01, c)
            self.face([(x + w, y + .01, z - h), (x, y + .01, z - h), (x, y + .01, z), (x + w, y + .01, z)], c)
            x += w + .08

    def citerne(self, loc, r=.8, h=1.0):
        x, y, z = loc
        for a in (-1, 1):
            for c in (-1, 1):
                self.box((.1, .1, .45), (x + a * r * .6, y + c * r * .6, z), 'metal_fonce', sans='bt')
        self.cyl(r, h, (x, y, z + .45), 'bois', 10, bouts='')
        for k in (.15, .8):
            self.cyl(r * 1.03, .06, (x, y, z + .45 + h * k), 'metal_fonce', 10, bouts='')
        self.cyl(r * 1.1, h * .4, (x, y, z + .45 + h), 'gris_fonce', 10, r2=0, bouts='')

    # --- toits --------------------------------------------------------------------
    def terrasse(self, x0, y0, x1, y1, z, H, sol='gris_nuit', inter='gris', couv='beton_clair', ep=.22, bandes='bitume', deborde=.04):
        """Toit plat à la hauteur z, dans un acrotère qui monte à H (les faces extérieures sont les murs)."""
        X0, Y0, X1, Y1 = x0 + ep, y0 + ep, x1 - ep, y1 - ep
        n = max(2, round((X1 - X0) / 1.7))
        s = (X1 - X0) / n
        for i in range(n):  # lés de bitume alternés
            self.plat(X0 + i * s, Y0, X0 + (i + 1) * s, Y1, z, sol if i % 2 else bandes)
        for _, L, repere in [(k, l, c) for k, l, c in self.mur4(X0, Y0, X1, Y1)]:
            with repere:  # faces intérieures de l'acrotère
                self.face([(0, 0, z), (0, 0, H), (L, 0, H), (L, 0, z)], inter)
        d, t = deborde, .08
        for a in ((x0 - d, y0 - d, x1 + d, Y0 + d), (x0 - d, Y1 - d, x1 + d, y1 + d)):
            self.bloc(a[0], a[1], H, a[2], a[3], H + t, couv)
        for a in ((x0 - d, Y0 + d, X0 + d, Y1 - d), (X1 - d, Y0 + d, x1 + d, Y1 - d)):
            self.bloc(a[0], a[1], H, a[2], a[3], H + t, couv, sans='bfd')

    def flaque(self, x, y, r, z, ex=1.4):
        self.tache(x, y, r, z + .018, 'verre', 8, ex=ex)
        self.tache(x - r * .2, y + r * .1, r * .45, z + .036, 'verre_clair', 6, ex=ex)

    def clim(self, loc, rz=0, l=1.3, p=.95, h=.8, color='acier'):
        with self.at(loc, rz):
            for s in (-1, 1):
                self.box((.1, p, .12), (s * l * .35, 0, 0), 'noir')
            self.box((l, p, h), (0, 0, .12), color, haut='gris_clair')
            self.cyl(p * .4, .05, (0, 0, h + .12), 'metal_fonce', 8, dessus='noir')
            for a in (0, 90):
                self.box((p * .74, .07, .03), (0, 0, h + .17), 'gris', rz=a + 20, sans='bfdgr')
            for i in range(3):
                self.quad(-l * .42, .28 + i * .2, l * .42, .37 + i * .2, -p / 2 - .02, 'metal_fonce')

    def gaine(self, pts, e=.35, color='metal'):
        """Conduit carré posé sur des points successifs (axes X ou Y), hauteur e."""
        for (ax, ay, az), (bx, by, bz) in zip(pts, pts[1:]):
            self.bloc(min(ax, bx) - e / 2, min(ay, by) - e / 2, min(az, bz), max(ax, bx) + e / 2, max(ay, by) + e / 2, max(az, bz) + e, color)
        ax, ay, az = pts[0]
        self.box((e * 1.35, e * 1.35, .08), (ax, ay, az + e * 1.0), 'metal_fonce', sans='b')

    def cheminee(self, loc, l=.7, p=.5, h=1.2, color='brique_fonce', pots=2):
        x, y, z = loc
        self.box((l, p, h), loc, color)
        self.box((l + .14, p + .14, .1), (x, y, z + h), 'beton', sans='')
        for i in range(pots):
            self.cyl(.1, .28, (x + (i - (pots - 1) / 2) * l * .5, y, z + h + .1), 'tuile', 6, r2=.08, dessus='noir')

    def tuyau(self, loc, h=.9, r=.12, color='metal', chapeau=True):
        x, y, z = loc
        self.cyl(r, h, loc, color, 6, dessus='noir')
        if chapeau:
            self.cyl(r * 1.9, r * 1.2, (x, y, z + h + .06), 'metal_fonce', 6, r2=0, bouts='b')

    def antenne(self, loc, h=1.4, rz=0):
        with self.at(loc, rz):
            self.tube((0, 0, 0), (0, 0, h), .025, 'acier', 4)
            self.tube((-.5, 0, h - .1), (.5, 0, h - .1), .02, 'acier', 3)
            for i in range(5):
                l = .16 + .06 * i
                self.tube((-.45 + i * .22, -l, h - .08), (-.45 + i * .22, l, h - .08), .016, 'acier', 3)

    def parabole(self, loc, rz=0, r=.38):
        with self.at(loc, rz):
            self.tube((0, 0, 0), (0, 0, .5), .03, 'metal_fonce', 4)
            with self.at((0, -.05, .55), rx=62):
                n = 8
                c = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), .12) for i in range(n)]
                for i in range(n):
                    self.face([c[i], c[(i + 1) % n], (0, 0, 0)], 'blanc_sale')
                    self.face([c[(i + 1) % n], c[i], (0, 0, -.03)], 'gris_clair')
                self.tube((0, -r * .8, .1), (0, 0, .4), .015, 'metal_fonce', 3)

    def lanterneau(self, loc, l=1.4, p=1.0, h=.3, allume=None, rz=0):
        with self.at(loc, rz):
            self.box((l, p, h), (0, 0, 0), 'metal_fonce')
            m = .07
            self.plat(-l / 2 + m, -p / 2 + m, l / 2 - m, p / 2 - m, h + .02, allume or 'verre_clair', bool(allume))
            self.plat(-.04, -p / 2 + m, .04, p / 2 - m, h + .04, 'metal_fonce')

    def edicule(self, loc, l=2.2, p=1.8, h=2.0, color='crepi', rz=0):
        """Sortie d'escalier sur le toit, porte vers -y."""
        with self.at(loc, rz):
            self.box((l, p, h), (0, 0, 0), color, sans='bt')
            self.box((l + .2, p + .2, .12), (0, 0, h), 'beton', haut='bitume', sans='')
            self.quad(-.42, .05, .42, h - .25, -p / 2 - .03, 'metal_fonce')
            self.quad(-.3, 1.1, .3, h - .4, -p / 2 - .05, 'fenetre_chaude', True)

    def cable(self, p, q, creux=.4, n=5, r=.02):
        p, q = Vector(p), Vector(q)
        pts = [p.lerp(q, i / n) - Vector((0, 0, creux * 4 * (i / n) * (1 - i / n))) for i in range(n + 1)]
        for a, c in zip(pts, pts[1:]):
            self.tube(a, c, r, 'noir', 3)

    def rampe(self, pts, h, color='metal_fonce', r=.025, lisses=2, n=3, bouts=True):
        """Garde-corps : poteaux aux points, lisses horizontales."""
        for p in pts if bouts else pts[1:-1]:
            self.tube(p, (p[0], p[1], p[2] + h), r, color, n)
        for a, c in zip(pts, pts[1:]):
            for i in range(lisses):
                k = h * (i + 1) / lisses
                self.tube((a[0], a[1], a[2] + k), (c[0], c[1], c[2] + k), r, color, n)

    # --- petits objets ----------------------------------------------------------
    def poubelle(self, loc, rz=0, color='vert_fonce'):
        with self.at(loc, rz):
            self.box((.5, .5, .85), (0, 0, .08), color)
            self.box((.56, .6, .08), (0, -.02, .93), 'gris_nuit', rx=-4)

    def carton(self, loc, s=.5, rz=0):
        self.box((s, s * .8, s * .7), loc, 'bois_clair', rz=rz)
        with self.at(loc, rz):
            self.plat(-s / 2, -.04, s / 2, .04, s * .7 + .016, 'tissu_beige')

    def buisson(self, loc, r=.5, h=.6, color='feuillage'):
        self.cyl(r, h * .6, loc, color, 6, r2=r * .95, bouts='')
        self.cyl(r * .95, h * .4, (loc[0], loc[1], loc[2] + h * .6), 'vert_fonce', 6, r2=r * .5)

    def tonneau(self, loc, color='bois', r=.32, h=.9, cercle='metal_fonce'):
        x, y, z = loc
        self.cyl(r * .85, h / 2, loc, color, 8, r2=r, bouts='')
        self.cyl(r, h / 2, (x, y, z + h / 2), color, 8, r2=r * .85, dessus='bois_clair' if color == 'bois' else 'noir')
        self.cyl(r * 1.04, .07, (x, y, z + h * .46), cercle, 8, bouts='')

    def tabouret(self, loc, color='rouge_fonce'):
        x, y, z = loc
        self.cyl(.04, .6, loc, 'metal', 4, bouts='')
        self.cyl(.19, .07, (x, y, z + .6), color, 7)
        self.cyl(.17, .03, loc, 'metal_fonce', 6)

    def palette_bois(self, loc, rz=0):
        with self.at(loc, rz):
            for y in (-.45, 0, .45):
                self.box((1.1, .1, .1), (0, y, 0), 'bois_fonce')
            for i in range(5):
                self.box((.16, 1.0, .03), (-.46 + i * .23, 0, .1), 'bois_clair')

    # --- lettres ------------------------------------------------------------------
    def texte(self, mot, h, loc, color, neon=False, e=None, saillie=.08, eteintes=(), eteint='gris', centre=True, ecart=.28, l=.56, dos=False):
        """Lettres en barres dans le plan XZ, face à -y. Renvoie la largeur."""
        e = e or h * .15
        pas = h * (l + ecart)
        larg = sum(pas * (.45 if c in 'I1! ' else 1) for c in mot) - h * ecart
        x = loc[0] - (larg / 2 if centre else 0)
        for i, c in enumerate(mot):
            w = 0 if c in 'I1! ' else h * l
            mort = i in eteintes
            for a, d in LETTRES.get(c, []):
                p, q = Vector((x + a[0] * w, a[1] * h)), Vector((x + d[0] * w, d[1] * h))
                u = (q - p).normalized()
                p, q = p - u * e / 2, q + u * e / 2
                o = Vector((u.y, -u.x)) * e / 2
                s = [p + o, q + o, q - o, p - o]
                y0, y1 = loc[1] - saillie, loc[1]
                co, ne = (eteint, False) if mort else (color, neon)
                self.face([(k.x, y0, k.y + loc[2]) for k in s], co, ne)
                if dos:
                    self.face([(k.x, y1, k.y + loc[2]) for k in s[::-1]], co, ne)
                for k in range(4 if saillie > .03 else 0):
                    m, z = s[k], s[(k + 1) % 4]
                    if z.x - m.x <= abs(z.y - m.y) + 1e-6:  # le dessous ne se voit jamais
                        self.face([(m.x, y0, m.y + loc[2]), (m.x, y1, m.y + loc[2]), (z.x, y1, z.y + loc[2]), (z.x, y0, z.y + loc[2])], co, ne)
            x += pas * (.45 if c in 'I1! ' else 1)
        return larg

    # --- sortie --------------------------------------------------------------------
    def objet(self, nom, origine=(0, 0, 0)):
        me = bpy.data.meshes.new(nom)
        o = Vector(origine)
        me.from_pydata([tuple(Vector(p) - o) for p in self.v], [], self.f)
        me.update()
        mats = []
        for ne in sorted({c[1] for c in self.c}):
            me.materials.append(clan.material(ne))
            mats.append(ne)
        uv = me.uv_layers.new(name='UVMap')
        for poly, (color, ne) in zip(me.polygons, self.c):
            i = clan._INDEX[color]
            poly.material_index = mats.index(ne)
            u = ((i % clan.GRID + .5) / clan.GRID, 1 - (i // clan.GRID + .5) / clan.GRID)
            for li in poly.loop_indices:
                uv.data[li].uv = u
        ob = bpy.data.objects.new(nom, me)
        ob.location = o
        bpy.context.collection.objects.link(ob)
        me.calc_loop_triangles()
        print(f'[clan]   {nom} : {len(me.loop_triangles)} triangles')
        return ob


def sortir(ident, dos=True):
    """Aperçu de dos en plus de l'aperçu standard, puis export."""
    if dos:
        clan.preview(ident, suffix='_dos', front=False)
    clan.export(ident)


_ = (0, 0), (1, 0), (1, 1), (0, 1), (0, .5), (1, .5)
O, X, XH, H_, M, N = _
LETTRES = {
    'A': [(O, H_), (H_, XH), (X, XH), (M, N)], 'B': [(O, H_), (H_, (.8, 1)), (M, N), (O, X), (X, N), ((.8, .5), (.8, 1))],
    'C': [(XH, H_), (H_, O), (O, X)], 'D': [(O, H_), (H_, (.6, 1)), (O, (.6, 0)), ((.6, 1), (1, .65)), ((1, .65), (1, .35)), ((1, .35), (.6, 0))],
    'E': [(O, H_), (H_, XH), (M, (.8, .5)), (O, X)], 'G': [(XH, H_), (H_, O), (O, X), (X, N), (N, (.55, .5))],
    'I': [(O, H_)], '1': [(O, H_)], 'K': [(O, H_), (M, XH), (M, X)], 'L': [(H_, O), (O, X)],
    'M': [(O, H_), (H_, (.5, .45)), ((.5, .45), XH), (XH, X)], 'N': [(O, H_), (H_, X), (X, XH)],
    'O': [(O, H_), (H_, XH), (XH, X), (X, O)], 'P': [(O, H_), (H_, XH), (XH, N), (N, M)],
    'R': [(O, H_), (H_, XH), (XH, N), (N, M), ((.4, .5), X)], 'S': [(XH, H_), (H_, M), (M, N), (N, X), (X, O)],
    'T': [(H_, XH), ((.5, 1), (.5, 0))], 'U': [(H_, O), (O, X), (X, XH)], 'V': [(H_, (.5, 0)), ((.5, 0), XH)],
    'X': [(O, XH), (H_, X)], '2': [(H_, XH), (XH, N), (N, M), (M, O), (O, X)], '4': [(H_, M), (M, N), (XH, X)],
    'F': [(O, H_), (H_, XH), (M, (.8, .5))], 'Z': [(H_, XH), (XH, O), (O, X)],
    'H': [(O, H_), (X, XH), (M, N)], '9': [(N, M), (M, H_), (H_, XH), (XH, X)], '7': [(H_, XH), (XH, (.4, 0))],
}
