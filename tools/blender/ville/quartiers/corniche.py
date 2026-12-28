"""La Corniche : façades blanches, balcons filants, toits-terrasses, clubs au néon, plage, port de plaisance et grande roue."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite, lettre, rentre  # noqa: E402
from _quartier import Quartier, clan  # noqa: E402

TAU = 2 * math.pi


# --- pièces du bord de mer ------------------------------------------------------------------------------
@lettre('X', 'baie simple')
def p_baie_simple(self, x0, x1, z, h, s):
    """Baie d'hôtel : 8 triangles, derrière un balcon filant."""
    a, c, on = x0 + .28, x1 - .28, self.r.random() < s['clair']
    self.quad(a - .1, z + .1, c + .1, z + 2.42, -.03, s['tour'])
    self.quad(a, z + .14, c, z + 2.32, -.05, 'fenetre_chaude' if on else self.r.choice(['verre', 'verre_bleu', 'verre_clair']), on)
    if not s.get('second') and self.r.random() < .4:
        k = self.r.choice([a, c - (c - a) * .3])
        self.quad(k, z + .14, k + (c - a) * .3, z + 2.32, -.07, 'tissu_beige')
    self.quad((a + c) / 2 - .04, z + .14, (a + c) / 2 + .04, z + 2.32, -.08, s['cadre'])


def balcons(self, plan, zs, coins=None, prof=1.0, cotes=('avg', 'avant', 'avd'), garde='blanc_sale', nez='blanc', haut=.85, sol='pierre'):
    """Balcons filants autour d'un corps arrondi : nez de dalle clair et garde-corps d'un seul tenant."""
    poly, noms = self.contour(plan, coins)
    n, E = len(poly), rentre(poly, -prof)
    pris = [nom in cotes for nom in noms]

    def dehors(i, k):
        """Coin extérieur du côté i, au début (k = 0) ou à la fin."""
        j, p, q = (i - 1) % n if k == 0 else (i + 1) % n, poly[i], poly[(i + 1) % n]
        if pris[j]:
            return E[i] if k == 0 else E[(i + 1) % n]
        L, b = math.dist(p, q), p if k == 0 else q
        return b[0] + (q[1] - p[1]) / L * prof, b[1] - (q[0] - p[0]) / L * prof
    for z in zs:
        for i in range(n):
            if not pris[i]:
                continue
            p, q, a, c = poly[i], poly[(i + 1) % n], dehors(i, 0), dehors(i, 1)
            self.face([(*a, z), (*c, z), (*q, z), (*p, z)], sol)
            self.face([(*a, z - .2), (*c, z - .2), (*c, z + .05), (*a, z + .05)], nez)
            self.face([(*a, z + .05), (*c, z + .05), (*c, z + haut), (*a, z + haut)], garde)
            self.face([(*c, z), (*a, z), (*a, z + haut), (*c, z + haut)], garde)
            for k, (u, v) in ((0, (p, a)), (1, (c, q))):
                if not pris[(i - 1) % n if k == 0 else (i + 1) % n]:
                    self.face([(*u, z - .2), (*v, z - .2), (*v, z + haut), (*u, z + haut)], nez)
                    self.face([(*v, z), (*u, z), (*u, z + haut), (*v, z + haut)], nez)


def palme(self, x, y, z, a, l=2.3, chute=1.0, color='feuillage'):
    """Feuille pliée en deux, en trois segments qui retombent."""
    c, s = math.cos(a), math.sin(a)
    P = [(0, 0, .16), (l * .4, .32, .42), (l * .78, .3, .42 - chute * .42), (l, .02, .3 - chute)]
    for (r0, w0, z0), (r1, w1, z1) in zip(P, P[1:]):
        for k in (-1, 1):
            e = [(r0, 0, z0), (r1, 0, z1), (r1, k * w1, z1 - w1 * .55), (r0, k * w0, z0 - w0 * .55)]
            pts = [(x + c * u - s * v, y + s * u + c * v, z + h) for u, v, h in e]
            pts = [p for i, p in enumerate(pts) if math.dist(p, pts[i - 1]) > 1e-4]
            self.face(pts if k > 0 else pts[::-1], color if k > 0 else 'vert')


def palmier(self, x, y, z=0, h=7.0, pente=.8, feuilles=9, a0=0.0):
    """Tronc courbe, couronne retombante, régime de dattes."""
    P = [(x + pente * (i / 4) ** 2, y, z + h * i / 4) for i in range(5)]
    for i, (p, q) in enumerate(zip(P, P[1:])):
        self.tube(p, q, .2 - .025 * i, ('bois_clair', 'bois')[i % 2], 5)
    t = P[-1]
    for i in range(feuilles):
        a = a0 + TAU * i / feuilles + self.r.uniform(-.12, .12)
        palme(self, *t, a, self.r.uniform(2.0, 2.4), .7 + .75 * (i % 2), ('feuillage', 'vert_fonce', 'feuillage')[i % 3])
    self.boule((t[0] + .16, t[1] - .2, t[2] - .14), .2, 'orange', bas='bois_fonce')


def parasol(self, x, y, z=0, r=1.35, h=2.3, couleurs=('rose', 'blanc_sale'), n=8):
    self.tube((x, y, z), (x, y, z + h), .035, 'blanc_sale', 4)
    for i in range(n):
        a, b = TAU * i / n, TAU * (i + 1) / n
        p, q = (x + r * math.cos(a), y + r * math.sin(a), z + h - .42), (x + r * math.cos(b), y + r * math.sin(b), z + h - .42)
        self.face([p, q, (x, y, z + h + .05)], couleurs[i % 2])
        self.face([(p[0], p[1], p[2] - .14), (q[0], q[1], q[2] - .14), q, p], couleurs[(i + 1) % 2])


def transat(self, x, y, z=0, rz=0, toile='petrole'):
    """Chaise longue, tête vers +y."""
    with self.at((x, y, z), rz):
        self.box((.62, 1.25, .07), (0, -.3, .3), 'blanc_sale', haut=toile, sans='b')
        with self.at((0, .32, .3), 0, 38):
            self.box((.62, .72, .07), (0, .36, 0), 'blanc_sale', haut=toile, sans='b')
        for k in (-.25, .25):
            self.box((.06, 1.1, .3), (k, -.3, 0), 'bois_clair', sans='bt')


def cabine(self, x, y, color, z=0, w=1.5, p=1.5):
    """Cabine de bain rayée, toit à deux pentes, porte vers l'avant."""
    self.bloc(x - w / 2, y - p / 2, z + .12, x + w / 2, y + p / 2, z + 2.1, 'blanc', sans='bt')
    for i in range(3):
        a = x - w / 2 + w * (i * 2 + .5) / 6
        self.quad(a, z + .12, a + w / 6, z + 2.1, y - p / 2 - .015, color)
    self.quad(x - .36, z + .16, x + .36, z + 1.95, y - p / 2 - .03, color)
    self.quad(x - .13, z + 1.45, x + .13, z + 1.6, y - p / 2 - .045, 'blanc_sale')
    t, e, a, b = z + 2.75, z + 2.02, y - p / 2 - .18, y + p / 2 + .12
    self.face([(x + w / 2 + .14, a, e), (x + w / 2 + .14, b, e), (x, b, t), (x, a, t)], color)
    self.face([(x - w / 2 - .14, b, e), (x - w / 2 - .14, a, e), (x, a, t), (x, b, t)], color)
    self.forme([(x - w / 2, z + 2.1), (x + w / 2, z + 2.1), (x, t - .03)], y - p / 2, 'blanc_sale')
    self.face([(x + w / 2, y + p / 2, z + 2.1), (x - w / 2, y + p / 2, z + 2.1), (x, y + p / 2, t - .03)], 'blanc_sale')


def ampoules(self, p, q, creux=.7, n=6, couleurs=('fenetre_chaude',), fil='noir'):
    """Guirlande entre deux points."""
    A = [tuple(p[k] + (q[k] - p[k]) * i / n - (creux * 4 * (i / n) * (1 - i / n) if k == 2 else 0) for k in range(3)) for i in range(n + 1)]
    for a, b in zip(A, A[1:]):
        self.tube(a, b, .018, fil, 3)
    for i, a in enumerate(A[1:-1]):
        self.box((.15, .15, .19), (a[0], a[1], a[2] - .21), couleurs[i % len(couleurs)], True, sans='')


def coque(self, l, w, z0, z1, color, pont='bois_clair', liston='blanc_sale', y0=0.0, fuite=.62):
    """Coque de bateau le long de y, proue vers -y, posée sur l'eau à `z0`."""
    T = [(-w / 2, l / 2), (w / 2, l / 2), (w / 2, -l * .1), (w * .32, -l * .34), (0, -l / 2), (-w * .32, -l * .34), (-w / 2, -l * .1)]
    B = [(x * fuite, y * (.86 if y < 0 else .97)) for x, y in T]
    n = len(T)
    for i in range(n):
        j = (i + 1) % n
        # Sens antihoraire vu de dessus : arrière, droite, proue, gauche. Les points vont en sens horaire, d'où l'ordre inverse.
        a, b, c, d = T[i], T[j], B[j], B[i]
        zi, zj = [z1 + (.28 if p[1] < -l * .2 else 0) for p in (a, b)]
        m = lambda t, u, k: tuple(t[q] + (u[q] - t[q]) * k for q in (0, 1))
        self.face([(a[0], a[1] + y0, zi), (b[0], b[1] + y0, zj), (*[v + o for v, o in zip(m(b, c, .28), (0, y0))], zj - (zj - z0) * .28), (*[v + o for v, o in zip(m(a, d, .28), (0, y0))], zi - (zi - z0) * .28)], liston)
        self.face([(*[v + o for v, o in zip(m(a, d, .28), (0, y0))], zi - (zi - z0) * .28), (*[v + o for v, o in zip(m(b, c, .28), (0, y0))], zj - (zj - z0) * .28), (c[0], c[1] + y0, z0), (d[0], d[1] + y0, z0)], color)
    self.face([(x, y + y0, z1 - .06 + (.28 if y < -l * .2 else 0)) for x, y in T[::-1]], pont)


for f in (balcons, palmier, parasol, transat, cabine, ampoules, coque):
    setattr(Boite, f.__name__, f)


# --- la grande roue -------------------------------------------------------------------------------------
MOYEU, RAYON, NACELLES = 17.6, 13.9, 16


def roue(self):
    """Ce qui tourne, autour du moyeu : deux cercles, rayons, nacelles et tubes de couleur."""
    n, Z, R = 28, MOYEU, RAYON
    P = lambda r, k, m=n: (r * math.cos(TAU * k / m), Z + r * math.sin(TAU * k / m))
    for y in (-1.15, 1.15):
        for k in range(n):
            (ax, az), (bx, bz) = P(R - .55, k), P(R - .55, k + 1)
            self.tube((ax, y, az), (bx, y, bz), .14, 'blanc', 3)
        s = -1 if y < 0 else 1
        for k in range(n):   # tubes lumineux, des deux côtés
            (ax, az), (bx, bz), (cx, cz), (dx, dz) = P(R - .75, k), P(R - .75, k + 1), P(R - .32, k + 1), P(R - .32, k)
            q = [(ax, y + s * .17, az), (dx, y + s * .17, dz), (cx, y + s * .17, cz), (bx, y + s * .17, bz)]
            self.face(q if s < 0 else q[::-1], 'neon_rose' if (k // 2) % 2 else 'neon_cyan', True)
        for k in range(16):
            (ax, az), (bx, bz) = P(.7, k, 16), P(R - .7, k, 16)
            if k % 2:
                continue
            c, d = math.cos(TAU * k / 16), math.sin(TAU * k / 16)
            q = [(r * c - e * d, y + s * .12 - s * .5 * (1 - r / R), Z + r * d + e * c) for r, e in ((2.2, -.11), (R - 1.2, -.11), (R - 1.2, .11), (2.2, .11))]
            self.face(q if s < 0 else q[::-1], 'neon_violet' if k % 4 else 'neon_or', True)
        self.cyl(1.1, .3, (0, y * .62 + (.15 if s > 0 else -.15), Z), 'petrole', 10, axe='y', bouts='tb')
        if s < 0:
            self.disque(0, Z, .75, y * .62 - .34, 'neon_rose', True, n=10)
    for k in range(NACELLES):
        x, z = P(R - .55, k, NACELLES)
        self.tube((x, -1.15, z), (x, 1.15, z), .08, 'blanc_sale', 4)
        c = ('petrole', 'rose', 'blanc_sale', 'volet_bleu')[k % 4]
        self.box((1.5, 1.5, .7), (x, 0, z - 1.95), c, sans='t')
        self.box((1.4, 1.4, .62), (x, 0, z - 1.25), 'fenetre_chaude' if k % 3 == 0 else 'verre_ciel', k % 3 == 0, sans='bt')
        self.cyl(1.08, .5, (x, 0, z - .63), c, 6, r2=0, bouts='')


def socle_roue(self):
    """Ce qui reste au sol : pieds, plateau, quai d'embarquement, guichet."""
    self.bloc(-14.9, -3.9, 0, 14.9, 3.9, .12, 'pierre', sans='b')
    self.bloc(-7.5, -3.2, .12, 7.5, 3.2, .55, 'bois', haut='bois_clair', sans='b')
    for y in (-2.9, 2.9):
        for x in (-8.2, 8.2):
            self.tube((x, y, .1), (0, y * .5, MOYEU), .3, 'blanc', 5)
            self.box((1.5, 1.3, .7), (x, y, .1), 'beton_clair', sans='b')
        self.tube((-4.9, y * .8, 7.1), (4.9, y * .8, 7.1), .14, 'blanc_sale', 4)
    self.tube((0, -2.0, MOYEU), (0, 2.0, MOYEU), .5, 'metal_fonce', 8, bouts=True)
    for i in range(3):
        self.box((3.6, .4, .15), (-3.2, -3.4 - .02 * i, .12 + i * .14), 'beton_clair', sans='b')
    self.garde_corps([(-7.3, -3.05), (-5.2, -3.05)], .55, 1.0, 'blanc_sale')
    self.garde_corps([(-1.2, -3.05), (7.3, -3.05)], .55, 1.0, 'blanc_sale')
    # Guichet
    self.bloc(9.6, -3.2, .12, 12.4, -.8, 2.6, 'blanc', sans='bt')
    with self.at((9.6, -3.2, 0)):
        self.quad(.3, 1.15, 2.5, 2.1, -.02, 'fenetre_chaude', True)
        self.box((2.6, .3, .08), (1.4, -.15, 1.05), 'petrole')
        self.enseigne(-.1, 2.9, 2.35, None, .5, 'petrole', 'neon_rose', True)
    self.cyl(2.05, .8, (11, -2, 2.75), 'rose', 8, r2=.1)
    for x in (-12.6, -10.2):
        self.bac(x, -2.6, 1.6, .7, .12, 'blanc_sale')
    for x in (-14.3, 14.3):
        self.candelabre(x, -3.3, 3.4, .12, 'blanc_sale')


def roue_loin(self):
    """300 triangles pour la silhouette : cercle, rayons, pieds, néons."""
    n, Z, R = 16, MOYEU, RAYON
    P = lambda r, k: (r * math.cos(TAU * k / n), Z + r * math.sin(TAU * k / n))
    self.bloc(-14.9, -3.9, 0, 14.9, 3.9, .5, 'pierre', sans='b')
    for k in range(n):
        (ax, az), (bx, bz), (cx, cz), (dx, dz) = P(R - .9, k), P(R - .9, k + 1), P(R, k + 1), P(R, k)
        q = [(ax, -.9, az), (dx, -.9, dz), (cx, -.9, cz), (bx, -.9, bz)]
        c = 'neon_rose' if k % 2 else 'neon_cyan'
        self.face(q, c, True)
        self.face([(x, .9, z) for x, _, z in q[::-1]], c, True)
        if k % 4 == 0:
            self.tube((0, 0, Z), (bx, 0, bz), .14, 'blanc_sale', 3)
        self.box((1.4, 1.4, 1.6), (dx, 0, dz - 2.0), ('petrole', 'rose', 'blanc_sale')[k % 3], sans='bt') if k % 2 else None
    for x in (-8.2, 8.2):
        for y in (-2.9, 2.9):
            self.tube((x, y, .1), (0, y * .5, Z), .32, 'blanc', 3)


for f in (roue, socle_roue, roue_loin):
    setattr(Boite, f.__name__, f)


class Corniche(Quartier):
    """En plus du commun : objets posés sur l'eau (`base` négative), budget des bateaux, et la roue dans son propre nœud."""

    def _spec(self, r):
        s = super()._spec(r)
        if r['genre'] == 'accessoire':
            s['tris'] = r.get('tris', 400)
        if 'base' in r:
            s['base'] = r['base']
        return s

    def _monte(self, r, simple):
        if simple and 'volumes_loin' in r:
            r = {**r, 'volumes': r['volumes_loin']}
        super()._monte(r, simple)
        if r.get('mobile') and not simple:
            b = Boite(r.get('graine', 1))
            b.piece((r['mobile'],))
            b.objet('roue', (0, 0, MOYEU))


q = Corniche('corniche')
BLANC = dict(tour='blanc_sale', cadre='blanc', porte='petrole', garde='blanc_sale', balcon='blanc_sale', clair=.3)

# --- villas -----------------------------------------------------------------------------------------------
q.batiment(
    'corniche_villa_a', remplace='bloc_villa', graine=5, sol='pierre', note='Villa blanche à deux cubes, terrasse en bois et pergola, grandes baies.',
    volumes=[
        dict(plan=(-6.3, -3.6, 1.6, 4.6), rez=3.0, etages=2, etage=2.9, mur='blanc', socle='pierre', hsocle=.3, attique=.45, bandeaux=None,
             facades=dict(avant=['T2 P1.3', 'T1.6 X1.2'], droite=['.', '.'], gauche=['o . f', 'X . f'], arriere=['S f f', 'f . f'], style_arriere=dict(eco=True), style_gauche=dict(eco=True)), style=BLANC,
             toit=('terrasse', dict(creux=.4, sol='dalles')), dessus=[('champ_solaire', -4.6, 1.4, 0, 2, 1)]),
        dict(plan=(1.6, -2.4, 6.3, 4.0), rez=3.0, etages=1, mur='creme', socle='pierre', hsocle=.3, attique=.3, bandeaux=None,
             facades=dict(avant='T', droite='X X', arriere='f'), style=BLANC,
             toit=('terrasse', dict(creux=.25, sol='bois', couv='blanc_sale')),
             dessus=[('pergola', 2.4, .6, 5.6, 3.4, 0, 2.2, 'blanc_sale'), ('garde_corps', [(1.7, -2.2), (6.1, -2.2), (6.1, 3.8)], 0, .9, 'blanc_sale', True), ('transat', 4.2, -.7, 0, 175, 'rose')]),
    ],
    pieces=[('balcons', (-6.3, -3.6, 1.6, 4.6), [3.0], None, 1.1, ('avant',)), ('allee', -.9, -5.5, .5, -3.6, 'creme'), ('bac', -5.2, -5.0, 2.2, .6, .05, 'blanc_sale'), ('bac', 4.0, -2.9, 2.4, .5, .05, 'blanc_sale'), ('cypres', 6.4, -4.6, .05, 3.4, .4)])

q.batiment(
    'corniche_villa_b', remplace='bloc_villa', graine=11, sol='pierre', note='Villa rose à tuiles, galerie à arcades, fenêtres cintrées, tourelle basse.',
    volumes=[
        dict(plan=(-6.2, -2.6, 3.4, 4.7), rez=3.1, etages=2, etage=2.6, mur='crepi_rose', socle='pierre', hsocle=.35, attique=.05, bandeaux='blanc_sale',
             facades=dict(avant=['A A Q', 'a a a a'], droite=['.', 'f'], gauche=['f f', 'f f'], arriere=['S f f', 'f f f'], style_arriere=dict(eco=True), style_gauche=dict(eco=True)), style={**BLANC, 'volets': 'petrole', 'vitrine': 'fenetre_chaude', 'boutique': 'petrole', 'mur_rez': 'crepi_rose'},
             toit=('quatre_pans', dict(f=1.5, debord=.45, couleurs=('tuile_rose', 'tuile_claire'), n=4)), sur=dict(gauche=[('treille', 2.4, 4.6, .3, 3.4)])),
        dict(plan=(3.4, -3.6, 6.3, 1.6), rez=3.1, etages=1, mur='creme', socle='pierre', hsocle=.35, attique=.05, bandeaux=None,
             facades=dict(avant='d', droite='. f', arriere='f'), style={**BLANC, 'volets': 'petrole'}, toit=('quatre_pans', dict(f=1.1, debord=.35, couleurs=('tuile_rose', 'tuile_claire'), n=3))),
    ],
    pieces=[('souche', -3.6, 2.6, 5.9, .8, .5, 1.1, 'creme'), ('allee', .8, -5.5, 2.4, -2.6, 'creme'), ('bac', -4.4, -3.2, 1.8, .5, .05, 'blanc_sale')])

q.batiment(
    'corniche_villa_c', remplace='bloc_villa', graine=17, sol='pierre', note='Villa « paquebot » : angle arrondi, hublots, garde-corps blancs, toit de zinc clair.',
    volumes=[
        dict(plan=(-3.0, -3.7, 6.0, 4.5), rez=3.0, etages=2, etage=2.8, mur='blanc_sale', socle='volet_bleu', hsocle=.45, attique=.4, bandeaux='volet_bleu', coins={'avd': (3.0, 3)},
             facades=dict(avant=['P1.4 T2', 'X X'], avd=['X', 'X'], droite=['. O', 'X O'], gauche=['.', 'f .'], arriere=['S . f', 'f f .'], style_arriere=dict(eco=True), style_gauche=dict(eco=True)), style=BLANC,
             toit=('terrasse', dict(creux=.35, sol='zinc', couv='blanc')), dessus=[('lanterneau', (2.8, .6, .02), 2.0, 1.4, .35)]),
        dict(plan=(-6.2, -2.6, -3.0, 4.0), rez=3.0, etages=1, mur='volet_bleu', socle='pierre', hsocle=.3, attique=.3, bandeaux=None, facades=dict(avant='G', gauche='O O', arriere='f'), style={**BLANC, 'garage': 'blanc_sale'},
             toit=('terrasse', dict(creux=.25, sol='bois', couv='blanc')), dessus=[('parasol', -4.6, .9, 0, 1.2, 2.1, ('petrole', 'blanc_sale')), ('transat', -4.6, -1.0, 0, 175)]),
    ],
    pieces=[('balcons', (-3.0, -3.7, 6.0, 4.5), [3.0], {'avd': (3.0, 3)}, .85, ('avant', 'avd', 'droite')), ('allee', -6.0, -5.5, -3.3, -2.6, 'creme'), ('bac', 1.6, -5.0, 2.4, .5, .05, 'volet_bleu'), ('antenne', (4.6, 3.6, 6.1), 1.2, 20)])

# --- immeubles et hôtels ----------------------------------------------------------------------------------------
R3 = {'avd': (3.2, 2), 'avg': (3.2, 2)}
IMM = (-6.9, -5.4, 6.9, 5.9)
q.batiment(
    'corniche_immeuble_a', remplace='bloc_immeuble', graine=23, sol='pierre', note='Immeuble du bord de mer, angles arrondis, balcons filants, dernier étage en retrait planté.',
    volumes=[
        dict(plan=IMM, rez=3.5, etages=4, etage=2.8, mur='blanc', mur_rez='creme', socle='pierre', attique=.5, bandeaux=None, coins=R3,
             facades=dict(avant=['h H1.2 h', 'X*3'], avd=['.', 'X'], avg=['.', 'X'], droite=['. f .', 'X f f'], gauche=['f . .', 'f f X'], arriere=['S . R1.4', 'f . . f'], style_arriere=dict(eco=True), style_droite=dict(eco=True), style_gauche=dict(eco=True)), style=BLANC,
             toit=('terrasse', dict(creux=.35, sol='dalles', couv='blanc')),
             dessus=[('bac', -2.6, -4.6, 2.4, .6, 0, 'petrole'), ('bac', 2.6, -4.6, 2.4, .6, 0, 'petrole')]),
        dict(plan=(-5.0, -3.0, 5.0, 5.4), z=11.9, rez=2.9, etages=1, mur='creme', socle=None, attique=.35, bandeaux=None,
             facades=dict(avant='T T T', autres='X', arriere='f f', style_arriere=dict(eco=True)), style=BLANC, toit=('terrasse', dict(creux=.3, sol='gazon', couv='blanc')),
             dessus=[('technique', 2.4, 2.6, 0, 3.0, 2.2, .6)]),
    ],
    pieces=[('balcons', IMM, [6.3, 9.1], R3, .95), ('balcons', IMM, [3.5], R3, .95, ('avg', 'avant', 'avd'), 'petrole'), ('bac', -4.6, -6.1, 1.6, .5, .05, 'blanc_sale'), ('bac', 4.6, -6.1, 1.6, .5, .05, 'blanc_sale')])

HOT = (-12.8, -5.4, 12.8, 6.2)
q.batiment(
    'corniche_hotel_a', remplace='bloc_hotel', graine=31, sol='pierre', volumes_loin=[dict(plan=HOT, rez=4.3, etages=4, etage=4.35, mur='blanc', mur_rez='creme', attique=.6, facades=dict(avant=['h h h', 'X*5'], droite='X X', gauche='X X', arriere='f f f'), toit=('terrasse', dict(sol='dalles', couv='blanc'))),
                  dict(plan=(-6.4, -3.6, 6.4, 5.6), z=19.0, rez=3.2, etages=1, mur='creme', attique=.6, facades=dict(avant='T'), toit=('terrasse', dict(sol='gazon', couv='blanc')))],
    note='Grand hôtel arrondi, balcons filants, couronne en gradins, enseigne MIRAGE rose.',
    volumes=[
        dict(plan=HOT, rez=4.3, etages=6, etage=2.9, mur='blanc', mur_rez='creme', socle='pierre', attique=.6, bandeaux=None, coins={'avd': (4.2, 3), 'avg': (4.2, 3)}, descentes=False,
             facades=dict(avant=['h D1.5 h', 'X*7'], avd=['h', 'X'], avg=['h', 'X'], droite=['. h', 'X X'], gauche=['h .', 'X X'], arriere=['S . R1.4 . S', 'f . . . f'], style_arriere=dict(eco=True), style_droite=dict(eco=True), style_gauche=dict(eco=True)), style=BLANC,
             toit=('terrasse', dict(creux=.45, sol='dalles', couv='blanc')),
             dessus=[('parasol', 9.4, -2.6, 0, 1.3, 2.2, ('rose', 'blanc_sale')), ('piscine', -9.6, 3.0, 4.0, 3.4), ('clim', (10.0, 4.4, 0), 0)]),
        dict(plan=(-6.4, -3.6, 6.4, 5.6), z=19.0, rez=3.2, etages=1, mur='creme', socle=None, attique=.6, bandeaux=None, descentes=False, coins={'avd': (2.4, 2), 'avg': (2.4, 2)},
             facades=dict(avant='T T T', avd='X', avg='X', autres='X'), style=BLANC, toit=('terrasse', dict(creux=.4, sol='gazon', couv='blanc')), dessus=[('technique', 0, 2.8, 0, 4.4, 2.6, 1.2), ('buisson', (-4.4, 1.0, 0), .6, .8)]),
    ],
    pieces=[('balcons', HOT, [4.4 + 2.9 * i for i in range(5)], {'avd': (4.2, 3), 'avg': (4.2, 3)}, .95), ('lettres_toit', 'MIRAGE', 0, -3.0, 22.6, 1.9, 'neon_rose'),
            ('allee', -2.4, -7, 2.4, -5.4, 'creme')])

HOB, HOB2 = (-13.0, -1.6, 13.0, 6.2), (-13.0, -5.6, -5.2, -1.6)
q.batiment(
    'corniche_hotel_b', remplace='bloc_hotel', graine=37, sol='pierre', volumes_loin=[dict(plan=(-13.0, -5.4, 13.0, 6.2), rez=4.2, etages=2, etage=5.9, mur='creme', mur_rez='blanc_sale', attique=.5, facades=dict(avant=['h h', 'X*5'], droite='X X', gauche='X X'), toit=('terrasse', dict(sol='bois', couv='blanc'))),
                  dict(plan=(-13.0, -2.4, 9.0, 6.2), z=10.6, rez=4.4, etages=2, etage=4.4, mur='blanc', attique=.5, facades=dict(avant='X*4'), toit=('terrasse', dict(sol='dalles', couv='blanc'))),
                  dict(plan=(-13.0, -.2, 1.4, 6.2), z=19.95, rez=2.95, etages=1, mur='creme', attique=.5, facades=dict(avant='T'), toit=('terrasse', dict(sol='gazon', couv='blanc')))],
    note="Hôtel en gradins vers la mer, terrasses plantées, enseigne d'angle AZUR turquoise.",
    volumes=[
        dict(plan=(-13.0, -5.4, 13.0, 6.2), rez=4.2, etages=3, etage=2.95, mur='creme', mur_rez='blanc_sale', socle='pierre', attique=.5, bandeaux=None, descentes=False,
             facades=dict(avant=['h H1.4 h', 'X*7'], droite=['f . f', 'X X'], gauche=['. f f', 'X X'], arriere=['S . R . S', 'f . . . f'], style_arriere=dict(eco=True), style_droite=dict(eco=True), style_gauche=dict(eco=True)), style={**BLANC, 'boutique': 'petrole'},
             toit=('terrasse', dict(creux=.4, sol='bois', couv='blanc')),
             dessus=[('jardin_toit', -12.4, -5.0, -6.0, -4.0, 0, 1), ('jardin_toit', 5.4, -5.0, 12.4, -4.0, 0, 1), ('parasol', 2.6, -3.9, 0, 1.2, 2.2, ('petrole', 'blanc_sale'))]),
        dict(plan=(-13.0, -2.4, 9.0, 6.2), z=10.6, rez=2.95, etages=3, etage=2.95, mur='blanc', socle=None, attique=.5, bandeaux=None, descentes=False,
             facades=dict(avant='X*6', droite='X', gauche='X X', arriere='f . . f', style_arriere=dict(eco=True)), style=BLANC, toit=('terrasse', dict(creux=.4, sol='dalles', couv='blanc')),
             dessus=[('jardin_toit', 2.6, -2.0, 8.4, -.9, 0, 1), ('clim', (6.0, 4.4, 0), 0)]),
        dict(plan=(-13.0, -.2, 1.4, 6.2), z=19.95, rez=2.95, etages=1, mur='creme', socle=None, attique=.5, bandeaux=None, descentes=False,
             facades=dict(avant='T*4', droite='X', gauche='X', arriere='f*4', style_arriere=dict(eco=True)), style=BLANC, toit=('terrasse', dict(creux=.4, sol='gazon', couv='blanc')), dessus=[('technique', -7.6, 3.6, 0, 4.2, 2.6, 1.2)]),
    ],
    pieces=[('balcons', (-13.0, -5.4, 13.0, 6.2), [4.2, 7.15], None, .95, ('avant',), 'verre_ciel'), ('balcons', (-13.0, -2.4, 9.0, 6.2), [13.55, 16.5], None, .95, ('avant',), 'verre_ciel'), ('lettres_toit', 'AZUR', -6.0, .4, 23.0, 1.7, 'neon_cyan'),
            ])

# --- clubs, restaurant, buvette -------------------------------------------------------------------------------------
PISTE = [('plat', -3.6 + 1.2 * i, -2.4 + 1.2 * j, -2.5 + 1.2 * i, -1.3 + 1.2 * j, .06, ('neon_rose', 'neon_violet', 'neon_cyan')[(i + 2 * j) % 3], True) for i in range(6) for j in range(3) if (i * 3 + j) % 4 != 1]
q.batiment(
    'corniche_club_a', remplace='bloc_commerce', graine=41, sol='pierre', note='Boîte de nuit LAGON : façade courbe, tubes roses et turquoise, piste lumineuse sur le toit.',
    volumes=[
        dict(plan=(-6.8, -4.6, 6.8, 5.4), rez=3.6, etages=1, mur='volet_bleu', socle='gris_nuit', attique=.5, bandeaux=None, coins={'avd': (2.6, 3), 'avg': (2.6, 3)},
             facades=dict(avant='. D2 .', avd='h', avg='h', droite='O O .', gauche='. O O', arriere='S . R'), style={**BLANC, 'tour': 'blanc_sale', 'tablette': 'gris_nuit'},
             sur=dict(avant=[('enseigne', .1, 8.3, 3.0, 'LAGON', 1.05, 'gris_nuit', 'neon_cyan', True, 'neon_rose')]),
             toit=('terrasse', dict(creux=.5, sol='bois', couv='blanc')),
             dessus=[*PISTE, ('box', (5.2, .7, 1.1), (-1.0, 4.2, 0), 'petrole', {'haut': 'laiton'}), ('tube', (-6.0, -3.0, 0), (-6.0, -3.0, 1.95), .05, 'blanc_sale'), ('tube', (6.0, -3.0, 0), (6.0, -3.0, 1.95), .05, 'blanc_sale'), ('tube', (-6.0, 4.4, 0), (-6.0, 4.4, 1.95), .05, 'blanc_sale'), ('tube', (6.0, 4.4, 0), (6.0, 4.4, 1.95), .05, 'blanc_sale'),
                     ('ampoules', (-6.0, -3.0, 1.9), (6.0, 4.4, 1.9), .4, 6), ('ampoules', (6.0, -3.0, 1.9), (-6.0, 4.4, 1.9), .4, 6), ('tabouret', (-1.4, 3.4, 0), 'rose')])],
    pieces=[('bac', -5.6, -5.4, 1.8, .6, .05, 'petrole'), ('bac', 5.6, -5.4, 1.8, .6, .05, 'petrole')])
q.batiment(
    'corniche_club_b', remplace='bloc_commerce', graine=43, sol='pierre', note='Club ROSA : pavillon blanc à verrière, voiles roses, grande enseigne sur mât.',
    volumes=[
        dict(plan=(-6.6, -4.0, 6.6, 5.4), rez=3.45, etages=1, mur='blanc', socle='rose', attique=.1, bandeaux=None,
             facades=dict(avant='h h D1.6 h h', droite='O O .', gauche='O O .', arriere='S . f'), style={**BLANC, 'tablette': 'rose'},
             toit=('berceau', dict(f=1.25, n=5, verre=True, allume=.45)),
             sur=dict(avant=[('marquise', .2, 13.0, 3.2, 1.3, 'blanc_sale', 'neon_rose')]))],
    pieces=[('lettres_toit', 'ROSA', 0, -4.5, 3.4, 1.4, 'neon_rose'), ('bac', -5.4, -5.3, 1.8, .6, .05, 'rose'), ('bac', 5.4, -5.3, 1.8, .6, .05, 'rose')])
q.batiment(
    'corniche_resto', remplace='bloc_commerce', graine=47, sol='bois_clair', note='Restaurant de poissons, store rayé, terrasse couverte de voiles, toit de tuiles roses.',
    volumes=[
        dict(plan=(-6.6, -1.6, 6.6, 5.3), rez=3.4, etages=1, mur='creme', socle='petrole', attique=.05, bandeaux=None,
             facades=dict(avant='V2 v V2', droite='f .', gauche='. f', arriere='S . f', style_arriere=dict(eco=True), style_droite=dict(eco=True), style_gauche=dict(eco=True)), style={**BLANC, 'boutique': 'petrole', 'volets': 'petrole'},
             toit=('quatre_pans', dict(f=1.5, debord=.4, couleurs=('tuile_rose', 'tuile_claire'), n=4)),
             sur=dict(avant=[('store', .2, 13.0, 3.0, 1.0, ('petrole', 'blanc_sale')), ('drapeau', 6.6, 3.0, 'petrole', 'rond', 'neon_cyan')]))],
    pieces=[('table_jardin', -4.8, -3.9, 0, .05, None), ('table_jardin', 4.8, -3.9, -5, .05, None), ('parasol', -4.8, -3.9, .05, 1.4, 2.4, ('petrole', 'blanc_sale')), ('parasol', 4.8, -3.9, .05, 1.4, 2.4, ('petrole', 'blanc_sale')),
            ('garde_corps', [(-7.3, -5.8), (-1.6, -5.8)], .05, .9, 'blanc_sale'), ('garde_corps', [(1.6, -5.8), (7.3, -5.8)], .05, .9, 'blanc_sale'), ('ampoules', (-7.2, -5.7, 2.9), (7.2, -5.7, 2.9), .5, 7), ('tube', (-7.2, -5.7, 0), (-7.2, -5.7, 3), .05, 'blanc_sale'), ('tube', (7.2, -5.7, 0), (7.2, -5.7, 3), .05, 'blanc_sale'), ('souche', 4.0, 3.4, 4.2, .8, .5, 1.2, 'creme')])


def buvette(self):
    """Cabane de plage sur pilotis, comptoir ouvert vers la mer, toit de palme."""
    for x in (-3.4, 0, 3.4):
        for y in (-2.4, 2.4):
            self.tube((x, y, 0), (x, y, .75), .14, 'bois_fonce', 5)
    self.bloc(-3.95, -2.95, .6, 3.95, 2.95, .75, 'bois', haut='bois_clair')
    self.bloc(-2.4, -.2, .75, 2.4, 2.4, 3.1, 'blanc_sale', sans='bt')
    with self.at((-2.4, -.2, 0)):
        self.quad(.3, 1.75, 4.5, 2.85, -.02, 'fenetre_chaude', True)
        self.quad(.3, 1.35, 4.5, 1.72, -.03, 'petrole')
        self.box((4.6, .55, .1), (2.4, -.28, 1.72), 'bois_clair')
        for i in range(5):
            self.box((.12, .12, .3), (.8 + i * .75, -.2, 1.82), ('vert', 'orange', 'verre_ciel', 'rose', 'laiton')[i], sans='b')
        self.enseigne(.7, 4.1, 2.95, None, .42, 'petrole', 'neon_cyan', True)
    with self.at((2.4, 2.4, 0), 180):
        self.quad(.6, .8, 1.5, 2.7, -.02, 'petrole')
    for i, (r0, z0, r1, z1) in enumerate(((4.3, 2.95, 2.9, 3.75), (3.1, 3.65, .02, 4.9))):   # palmes en deux rangs
        for k in range(8):
            a, b = TAU * (k + .5) / 8, TAU * (k + 1.5) / 8
            s = .7
            self.face([(r0 * math.cos(a), r0 * s * math.sin(a), z0), (r0 * math.cos(b), r0 * s * math.sin(b), z0), (r1 * math.cos(b), r1 * s * math.sin(b), z1), (r1 * math.cos(a), r1 * s * math.sin(a), z1)], ('tissu_beige', 'bois_clair')[(k + i) % 2])
    for x in (-3.5, 3.5):
        self.tube((x * .95, -2.5, .75), (x * .8, -1.6, 3.2), .07, 'bois', 4)
    for i in range(4):
        self.tabouret((-1.8 + i * 1.2, -1.35, .75), 'rose')
    self.bloc(-.9, -3.0 + .02, 0, .9, -2.9, .3, 'bois', sans='b')
    self.ampoules((-3.5, -2.8, 2.9), (3.5, -2.8, 2.9), .3, 6, ('neon_rose', 'fenetre_chaude', 'neon_cyan'))


setattr(Boite, 'buvette', buvette)
q.batiment('corniche_buvette', taille=(8, 5, 6), graine=3, sol='bois_clair', note='Buvette de plage sur pilotis, comptoir ouvert. Sans porte : `blind`.', volumes=[], pieces=[('buvette',)],
           loin=[('bloc', -3.9, -2.9, 0, 3.9, 2.9, .7, 'bois'), ('bloc', -2.4, -.2, .7, 2.4, 2.4, 3.1, 'blanc_sale'), ('cyl', 3.6, 1.9, (0, 0, 3.0), 'tissu_beige', 8, {'r2': .2}), ('quad', -2.0, 1.75, 2.0, 2.85, -.25, 'fenetre_chaude', True)])

q.batiment('corniche_grande_roue', taille=(30, 34, 8), graine=9, repere=True, sol='pierre', note='La grande roue, 16 nacelles. Nœud `roue` : ce qui tourne, axe Y de Blender (Z dans le jeu), centre à 17,6 m. Sans porte : `blind`.', attache=['roue'],
           mobile='roue', pieces=[('socle_roue',)], loin=[('roue_loin',)])

# --- plage, promenade, port --------------------------------------------------------------------------------------------
A = q.accessoire
A('corniche_palmier', (4.6, 7.8, 4.4), 'haute', [1, 1], [('palmier', -.4, 0, 0, 7.0, .8, 9), ('cyl', .5, .12, (-.4, 0, 0), 'pierre', 6)], graine=4, note='Palmier haut, tronc courbe.')
A('corniche_parasol', (2.9, 2.4, 3.0), 'aucune', [3, 3], [('parasol', 0, .3), ('transat', -1.05, 0, 0, 4), ('transat', 1.05, 0, 0, -5, 'rose'), ('box', (.4, .4, .35), (0, -.5, 0), 'bois_clair')], note='Parasol rose et deux transats, face à la mer vers +Z.')
A('corniche_parasol_bleu', (2.9, 2.4, 3.0), 'aucune', [3, 3], [('parasol', 0, .3, 0, 1.35, 2.3, ('petrole', 'blanc_sale')), ('transat', -1.05, 0, 0, -6, 'jaune'), ('transat', 1.05, 0, 0, 7), ('box', (.4, .4, .35), (0, -.5, 0), 'petrole')], note='Le même en turquoise.')
A('corniche_cabines', (6.6, 2.8, 1.9), 'haute', [7, 2], [('cabine', -2.4, 0, 'petrole'), ('cabine', -.8, 0, 'rose'), ('cabine', .8, 0, 'jaune'), ('cabine', 2.4, 0, 'bleu'), ('bloc', -3.25, -.9, 0, 3.25, .8, .12, 'bois_clair', {'sans': 'b'})], note='Quatre cabines de bain rayées, portes vers +Z.')


def poste(self):
    """Poste de secours : chaise haute couverte, échelle, bouée, fanion."""
    for x in (-1, 1):
        for y in (-1, 1):
            self.tube((x * 1.15, y * 1.15, 0), (x * .95, y * .95, 2.2), .09, 'blanc_sale', 4)
    self.bloc(-1.25, -1.45, 2.1, 1.25, 1.25, 2.25, 'bois', haut='bois_clair')
    self.bloc(-1.05, -.3, 2.25, 1.05, 1.1, 4.0, 'rouge', sans='bt')
    with self.at((-1.05, -.3, 0)):
        self.quad(.25, 2.8, 1.85, 3.7, -.02, 'fenetre_chaude', True)
        self.quad(.85, 2.35, 1.25, 2.72, -.03, 'blanc')
        self.quad(.95, 2.25, 1.15, 2.82, -.035, 'blanc')
    self.box((2.7, 2.6, .12), (0, .15, 4.0), 'blanc', rx=-6)
    self.garde_corps([(-1.2, -.3), (-1.2, -1.4), (1.2, -1.4), (1.2, -.3)], 2.25, .8, 'blanc_sale')
    for k in (-.3, .3):
        self.tube((k, -2.0, 0), (k, -1.45, 2.2), .05, 'blanc_sale', 4)
    for i in range(5):
        self.box((.62, .06, .05), (0, -1.93 + i * .1, .35 + i * .38), 'blanc_sale')
    self.tube((1.0, .9, 4.0), (1.0, .9, 5.4), .03, 'acier', 4)
    self.box((.7, .03, .42), (1.35, .9, 4.95), 'vert')
    self.pneu((-1.12, .4, 3.1), 'x', .34, .12, 8)


def filet(self):
    """Terrain de volley : deux poteaux, filet, lignes de corde."""
    for x in (-4.4, 4.4):
        self.tube((x, 0, 0), (x, 0, 2.5), .06, 'petrole', 5)
        self.tube((x, 0, 2.4), (x * 1.09, 0, 0), .015, 'blanc_sale', 3)
    for z in (1.5, 2.4):
        self.box((8.8, .04, .08), (0, 0, z), 'blanc_sale')
    for i in range(1, 11):
        self.quad(-4.4 + .8 * i - .012, 1.5, -4.4 + .8 * i + .012, 2.4, 0, 'gris_clair')
    for z in (1.8, 2.1):
        self.quad(-4.4, z, 4.4, z + .025, 0, 'gris_clair')
    for x0, y0, x1, y1 in ((-4.1, -8, 4.1, -7.9), (-4.1, 7.9, 4.1, 8), (-4.1, -8, -4, 8), (4, -8, 4.1, 8)):
        self.plat(x0, y0, x1, y1, .03, 'bleu')
    self.boule((1.6, -2.4, .16), .16, 'blanc_sale')
    self.plat(-4.1, -8, -4.05, -7.95, 0, 'bleu')


def ber(self, w, bas, ys, z):
    """Ber de mise au sec : traverses, longerons, béquilles contre la coque."""
    for y in ys:
        self.box((w + .5, .28, .26), (0, y, 0), 'bois_fonce', sans='b')
        self.box((bas * .7, .3, z - .26), (0, y, .26), 'bois', sans='bt')
        for k in (-1, 1):
            self.tube((k * (w * .5 + .1), y, .2), (k * w * .43, y, z + .85), .07, 'petrole', 4)


Boite.ber = ber


def ponton(self):
    """Dix mètres de ponton : planches, pieux, bornes éclairées, taquets."""
    self.bloc(-1.2, -5, -.12, 1.2, 5, .08, 'bois_fonce', sans='bt')
    for i in range(20):
        self.plat(-1.2, -5 + i * .5, 1.2, -4.54 + i * .5, .08, ('bois_clair', 'bois')[i % 3 == 1])
    self.plat(-1.2, -5, 1.2, 5, .05, 'bois_fonce')
    for x in (-1.3, 1.3):
        for y in (-3.4, 3.4):
            self.cyl(.15, 1.3, (x, y, -.4), 'bois_fonce', 6, dessus='blanc_sale')
    for y in (-4.4, 1.0):
        self.box((.22, .22, .8), (1.0, y, .08), 'blanc_sale', sans='b')
        self.box((.24, .24, .14), (1.0, y, .72), 'neon_cyan', True, sans='bt')


def voilier(self):
    with self.at((0, 0, 2.0), 0):
        self.coque(9.6, 3.0, -1.4, -.1, 'petrole')
        self.bloc(-.75, -1.6, -.15, .75, 1.6, .35, 'blanc', sans='b')
        for k in (-1, 1):
            with self.at((k * .75, 0, 0), 90 * k):
                self.quad(-1.1, -.02, 1.1, .2, -.02, 'verre')
        self.tube((0, -.9, .2), (0, -.9, 11.0), .07, 'acier', 5)
        self.tube((0, -.9, 1.35), (0, 3.4, 1.25), .06, 'acier', 4)
        self.box((.34, 4.0, .34), (0, 1.3, 1.36), 'blanc_sale')   # grand-voile ferlée
        self.tube((-.9, -.9, 6.6), (.9, -.9, 6.6), .035, 'acier', 4)
        for p in ((0, -4.7, .2), (0, 4.6, 0), (-1.35, -.4, 0), (1.35, -.4, 0)):
            self.tube(p, (0, -.9, 10.8), .012, 'gris_clair', 3)
        self.face([(0, -4.6, .5), (.12, -4.5, .5), (0, -1.1, 9.6)], 'blanc_sale')
        self.face([(.12, -4.5, .5), (0, -4.6, .5), (0, -1.1, 9.6)], 'blanc_sale')
        self.box((.8, 1.4, .3), (0, 3.4, -.15), 'bois', sans='b')
        self.box((.12, .12, .14), (0, -.9, 11.0), 'phare', True)
    self.ber(3.0, 1.9, (-2.0, 2.6), .6)


def yacht(self):
    with self.at((0, 0, 2.0), 0):
        self.coque(17.0, 4.8, -1.4, .5, 'blanc', 'bois_clair', 'blanc_sale')
        self.bloc(-1.95, -3.6, .4, 1.95, 4.8, 1.9, 'blanc', sans='b')
        self.bloc(-1.6, -2.0, 1.9, 1.6, 3.4, 3.2, 'blanc', sans='b')
        for x0, y0, x1, y1, z, on in ((-1.95, -3.6, 1.95, 4.8, .85, True), (-1.6, -2.0, 1.6, 3.4, 2.25, False)):
            for nom, L, rep in self.mur4(x0, y0, x1, y1):
                with rep:
                    self.quad(.25, z, L - .25, z + .6, -.02, 'fenetre_chaude' if on and nom != 'avant' else 'verre', on and nom != 'avant')
        self.bloc(-1.9, -2.6, 3.2, 1.9, 4.6, 3.32, 'blanc_sale')
        self.box((3.7, .06, .08), (0, 4.62, 1.75), 'neon_cyan', True)
        for k in (-1, 1):
            self.box((.06, 8.2, .07), (k * 2.0, .6, .45), 'neon_cyan', True)
            self.garde_corps([(k * 1.5, -5.4), (k * .3, -8.0)], .75, .7, 'acier')
        self.tube((0, 1.0, 3.3), (0, 1.6, 5.2), .1, 'blanc_sale', 4)
        self.boule((-.8, 1.6, 3.6), .32, 'blanc_sale')
        self.box((2.6, 1.3, .3), (0, 6.6, .45), 'petrole', haut='blanc_sale')
        self.transat(-.8, -5.0, .75, 180)
        self.box((4.0, .9, .14), (0, 8.75, -.9), 'bois_clair')
    self.ber(4.8, 2.8, (-4.4, 0.6, 5.6), .6)


def canot(self):
    with self.at((0, 0, 1.42), 0):
        self.coque(5.2, 2.0, -1.4, -.45, 'rose', 'blanc_sale')
        self.box((1.5, .5, .3), (0, .4, -.5), 'blanc')
        self.box((1.5, .5, .3), (0, 1.5, -.5), 'blanc')
        self.face([(-.8, -.5, -.4), (.8, -.5, -.4), (.6, -.1, .15), (-.6, -.1, .15)], 'verre_ciel')
        self.box((.4, .5, .8), (0, 2.6, -.9), 'gris_nuit')


def epave(self):
    """Vieux chalutier échoué, couché sur le flanc, une lanterne encore allumée."""
    with self.at((0, 0, -.35), 0, 0, 0):
        with self.at((0, 0, 0), 0, 4, -17):
            self.coque(9.4, 3.4, -.3, 1.7, 'rouille', 'bois', 'volet_bleu')
            self.bloc(-1.1, 1.0, 1.6, 1.1, 3.4, 3.5, 'blanc_sale', sans='b')
            for nom, L, rep in self.mur4(-1.1, 1.0, 1.1, 3.4):
                with rep:
                    self.quad(.3, 2.5, L - .3, 3.15, -.02, 'noir')
                    self.tache(L * .5, 1.95, .3, .03, 'rouille', 6, sol=False)
            self.box((2.6, 2.8, .12), (0, 2.2, 3.5), 'rouille')
            self.tube((0, -1.2, 1.6), (.15, -1.0, 6.2), .1, 'bois_fonce', 5)
            self.tube((0, -1.1, 4.4), (.2, -4.2, 4.9), .06, 'bois_fonce', 4)
            self.box((.24, .24, .34), (.2, -4.1, 4.4), 'fenetre_chaude', True, sans='')
            for z, y in ((.5, -1.6), (.8, .6), (.45, 2.6)):   # bordé crevé
                with self.at((1.45, y, 0), 90, 0, 0):
                    self.forme([(-.5, z), (.4, z - .15), (.6, z + .4), (0, z + .6), (-.4, z + .4)], -.18, 'noir')
    for x, y, r in ((2.6, -2.6, .8), (-2.4, 2.8, .7), (2.2, 3.4, .6)):
        self.cyl(r, .5, (x, y, -.02), 'pierre', 6, r2=r * .3)
    self.plat(-.2, -.2, .2, .2, 0, 'bois')


def feu(self):
    """Feu de camp : cercle de pierres, bûches, flammes, deux troncs pour s'asseoir."""
    for i in range(5):
        a = TAU * i / 5
        self.box((.3, .26, .22), (.6 * math.cos(a), .6 * math.sin(a), 0), 'beton', rz=math.degrees(a), sans='b')
    for a in (.3, 1.8):
        self.tube((-.45 * math.cos(a), -.45 * math.sin(a), .1), (.45 * math.cos(a), .45 * math.sin(a), .22), .08, 'bois_fonce', 3)
    self.cyl(.28, .75, (0, 0, .15), 'neon_orange', 5, r2=0, neon=True, bouts='')
    self.cyl(.16, .5, (.18, -.12, .15), 'neon_or', 5, r2=0, neon=True, bouts='')
    self.tube((-1.4, -1.0, .2), (-1.2, .9, .2), .22, 'bois', 5, bouts=True)
    self.tube((1.0, 1.3, .2), (-.6, 1.65, .2), .22, 'bois_clair', 5, bouts=True)


def guirlande(self):
    """Un mât et huit mètres d'ampoules jusqu'au mât suivant."""
    self.tube((-4, 0, 0), (-4, 0, 3.7), .06, 'blanc_sale', 5)
    self.cyl(.17, .3, (-4, 0, 0), 'petrole', 6)
    self.boule((-4, 0, 3.75), .12, 'petrole')
    self.ampoules((-4, 0, 3.6), (4, 0, 3.6), .75, 7, ('fenetre_chaude', 'neon_rose', 'fenetre_chaude', 'neon_cyan'))


def ecran(self):
    """Écran du cinéma en plein air."""
    self.bloc(-5, -.2, 1.5, 5, .2, 6.6, 'blanc_sale', sans='')
    self.quad(-4.7, 1.8, 4.7, 6.3, -.24, 'ecran', True)
    self.disque(1.4, 4.6, .75, -.26, 'fenetre_chaude', True, n=10)
    self.forme([(-4.7, 1.8), (4.7, 1.8), (4.7, 2.7), (2.2, 3.4), (-.4, 2.7), (-2.6, 3.7), (-4.7, 2.9)], -.27, 'petrole')
    for x in (-4.2, 0, 4.2):
        self.tube((x, 0, 0), (x, 0, 1.6), .14, 'metal_fonce', 5)
        self.tube((x, 1.7, 0), (x, .2, 4.6), .09, 'metal_fonce', 4)
    for x in (-5.4, 5.4):
        self.box((.6, .5, 1.5), (x, -.1, 0), 'gris_nuit', sans='b')
        self.disque(x, 1.0, .2, -.37, 'gris', n=8)
        self.disque(x, .5, .22, -.37, 'gris', n=8)


for f in (poste, filet, ponton, voilier, yacht, canot, epave, feu, guirlande, ecran):
    setattr(Boite, f.__name__, f)
A('corniche_poste_secours', (3.05, 5.5, 3.6), 'haute', [3, 3], [('poste',)], note='Poste de secours sur pieds, échelle vers +Z.')
A('corniche_filet', (9.7, 2.5, 16.1), 'aucune', [10, 16], [('filet',)], note='Terrain de volley, filet et lignes. On passe dessous.')
A('corniche_ponton', (2.9, 1.4, 10), 'aucune', [3, 10], [('ponton',)], base=-.4, note='Dix mètres de ponton de plage, bout à bout le long de Z, jusqu’au bord de l’eau.')
A('corniche_voilier', (3.6, 13.2, 9.8), 'haute', [3, 10], [('voilier',)], tris=700, note='Voilier au sec sur son ber, proue vers +Z.')
A('corniche_yacht', (5.4, 7.3, 18), 'haute', [5, 18], [('yacht',)], tris=900, note='Yacht blanc au carénage, lisse lumineuse, proue vers +Z.')
A('corniche_canot', (2.1, 1.7, 5.7), 'basse', [2, 6], [('canot',)], note='Petit canot rose à moteur, tiré sur le sable.')
A('corniche_epave', (6.4, 6.6, 10), 'haute', [4, 9], [('epave',)], base=-1.02, graine=6, tris=700, note='Vieux chalutier échoué, une lanterne encore allumée : la curiosité de la crique.')
A('corniche_feu', (2.7, .95, 2.9), 'aucune', [2, 2], [('feu',)], note='Feu de camp et deux troncs.')
A('corniche_guirlande', (8.3, 3.9, .4), 'aucune', [8, 1], [('guirlande',)], note='Mât et guirlande de 8 m, bout à bout le long de X.')
A('corniche_ecran', (11.5, 6.7, 2.2), 'haute', [12, 1], [('ecran',)], note='Écran de cinéma en plein air, image vers +Z.')

if __name__ == '__main__':
    q.fabriquer()
