"""Les Fonderies : brique, tôle rouillée, verrières rougeoyantes, sodium orange, cheminées rayées."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite, Vector, lettre  # noqa: E402
from _quartier import Quartier  # noqa: E402

BRAISE = 'neon_orange'
TOLES = ('metal', 'metal', 'gris_clair', 'metal', 'zinc', 'metal', 'tuile_moyenne')
ROUILLES = ('tuile', 'tuile', 'tuile_moyenne', 'metal_fonce', 'tuile', 'rouille')
ZINCS = ('zinc', 'zinc', 'metal', 'zinc', 'gris_clair')


# --- pièces propres au quartier -----------------------------------------------------------------------------
def pan_tole(self, p0, p1, q1, q0, couleurs=TOLES, pas=2.4, rangs=2):
    """Pan en grandes tôles, certaines changées : p0-p1 l'égout vu de dehors, q0-q1 le faîte."""
    p0, p1, q1, q0 = (Vector(p) for p in (p0, p1, q1, q0))
    if self.simple:
        self.face([p0, p1, q1, q0], couleurs[0])
        return
    no = (p1 - p0).cross(q0 - p0).normalized()
    n = max(1, round((p1 - p0).length / pas))
    P = lambda a, t: p0.lerp(p1, a).lerp(q0.lerp(q1, a), t)
    for i in range(n):
        for j in range(rangs):
            c = self.r.choice(couleurs)
            self.face([P(i / n, j / rangs), P((i + 1) / n, j / rangs), P((i + 1) / n, (j + 1) / rangs), P(i / n, (j + 1) / rangs)], c)
    u = (p1 - p0).normalized() * .07
    for i in range(1, n):   # joints
        a, d = P(i / n, 0), P(i / n, 1)
        self.face([a - u, a + no * .1, d + no * .1, d - u], 'gris_clair')
        self.face([a + no * .1, a + u, d + u, d + no * .1], 'metal_fonce')


def dents(self, x0, y0, x1, y1, H, f=3.8, n=5, mur='brique', couleurs=TOLES, allume=.55):
    """Dents de scie le long de x, verre vers +x : c'est le côté que la caméra voit."""
    p = (x1 - x0) / n
    for i in range(n):
        a, c = x0 + i * p, x0 + (i + 1) * p
        h, L = c - p * .16, y1 - y0
        self.pan_tole((a, y1, H + .05), (a, y0, H + .05), (h, y0, H + f), (h, y1, H + f), couleurs)
        S = math.hypot(p * .16, f)
        with self.at((c, y0, H), 90):
            with self.at((0, 0, 0), 0, -math.degrees(math.atan2(p * .16, f))):
                self.quad(0, 0, L, S, 0, 'metal_fonce')
                m = 1 if self.simple else max(2, round(L / 2.4))
                for k in range(m):
                    on = self.r.random() < allume
                    self.quad(k * L / m + .1, .3, (k + 1) * L / m - .1, S - .2, -.03, BRAISE if on else self.r.choice(['verre', 'verre_clair', 'verre_bleu']), on)
                if not self.simple:
                    self.quad(0, S * .52, L, S * .52 + .08, -.05, 'metal_fonce')
        self.face([(a, y0, H), (c, y0, H), (h, y0, H + f)], mur)
        self.face([(c, y1, H), (a, y1, H), (h, y1, H + f)], mur)
        if not self.simple:   # couvertine claire des pignons : la dent se lit de loin
            for y, s in ((y0, -1), (y1, 1)):
                for (ax, az), (bx, bz) in (((a, H), (h, H + f)), ((h, H + f), (c, H))):
                    q = [(ax, y + s * .12, az), (bx, y + s * .12, bz), (bx, y + s * .12, bz + .3), (ax, y + s * .12, az + .3)]
                    self.face(q if s < 0 else q[::-1], 'beton_clair')
                    t = [(ax, y + s * .12, az + .3), (bx, y + s * .12, bz + .3), (bx, y - s * .2, bz + .3), (ax, y - s * .2, az + .3)]
                    self.face(t if s < 0 else t[::-1], 'beton_clair')


def pignons(self, x0, y0, x1, y1, H, f=3.0, axe='x', couleurs=ROUILLES, mur='brique', debord=.35, lanterne=0, allume=.5, pas=2.6):
    """Deux pans de tôle. `lanterne` : hauteur d'un lanterneau vitré sur le faîte, qui rougeoie."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    LX, LY = (x1 - x0, y1 - y0) if axe == 'x' else (y1 - y0, x1 - x0)
    k = f / (LY / 2)
    with self.at((cx, cy, 0), 0 if axe == 'x' else 90):
        P, X = LY / 2 + debord, LX / 2 + debord
        for s in (0, 1):
            with self.at((0, 0, 0), 180 * s):
                self.pan_tole((-X, -P, H - debord * k + .06), (X, -P, H - debord * k + .06), (X, 0, H + f + .06), (-X, 0, H + f + .06), couleurs, pas)
                self.face([(LX / 2, -LY / 2, H), (LX / 2, LY / 2, H), (LX / 2, 0, H + f)], mur)
                if self.simple:
                    continue
                for q in (-1, 1):
                    a = [(X, q * P, H - debord * k - .16), (X, q * P, H - debord * k + .08), (X, 0, H + f + .1), (X, 0, H + f - .14)]
                    self.face(a if q > 0 else a[::-1], 'metal_fonce')
        if lanterne:
            w, l, z = LY * .13, LX * .36, H + f * .72
            for s in (0, 1):
                with self.at((0, 0, 0), 180 * s):
                    self.quad(-l, z, l, H + f + lanterne, -w, 'metal_fonce')
                    m = 1 if self.simple else max(2, round(2 * l / 2.6))
                    for i in range(m):
                        on = self.r.random() < allume
                        self.quad(-l + 2 * l * i / m + .1, H + f * .82 + .2, -l + 2 * l * (i + 1) / m - .1, H + f + lanterne - .15, -w - .04, BRAISE if on else 'verre_clair', on)
                    self.face([(l, -w, z), (l, w, z), (l, w, H + f + lanterne), (l, -w, H + f + lanterne)], 'metal_fonce')
                    self.face([(-l - .3, -w - .4, H + f + lanterne), (l + .3, -w - .4, H + f + lanterne), (l + .3, 0, H + f + lanterne + .5), (-l - .3, 0, H + f + lanterne + .5)], couleurs[0])


def conduit(self, pts, r=.35, color='metal', n=6):
    """Gros tuyau de point en point, une boule de raccord à chaque coude."""
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        self.tube(p, q, r, color, n, bouts=True)
        if i:
            self.box((r * 2.3,) * 3, (p[0], p[1], p[2] - r * 1.15), 'metal_fonce', sans='')


def cheminee_usine(self, h=44.0, r=2.1, rayes=6, haut=2.5):
    """Brique ceinturée, bagues rouges et blanches, échelle, quatre feux rouges."""
    n = 6 if self.simple else 12
    R = lambda z: r * (1 - .36 * z / h)
    bas = h - rayes * haut
    if not self.simple:
        self.bloc(-3, -3, 0, 3, 3, .5, 'beton')
        self.cyl(r + .5, 3.2, (0, 0, .5), 'brique_fonce', 8, r2=r + .35)
        with self.at((0, -(r + .3), 0)):   # gueule du foyer
            self.quad(-.85, .55, .85, 2.7, -.1, 'metal_fonce')
            self.quad(-.6, .8, .6, 1.5, -.14, BRAISE, True)
    k = 1 if self.simple else 4
    for i in range(k):
        a, c = bas * i / k, bas * (i + 1) / k
        self.anneau(R(a), a, R(c), c, 'brique' if i % 2 else 'tuile_moyenne', n)
        if not self.simple and i:
            self.anneau(R(a) + .09, a - .2, R(a) + .09, a + .2, 'metal_fonce', n)
            self.anneau(R(a) + .09, a + .2, R(a), a + .2, 'metal_fonce', n)
    m = 2 if self.simple else 1
    for i in range(0, rayes, m):
        a, c = bas + haut * i, bas + haut * (i + m if self.simple else i + 1)
        self.anneau(R(a), a, R(c), c, 'rouge' if (i // m) % 2 == rayes // m % 2 else 'blanc_sale', n)
    if self.simple:
        self.face([(R(h) * math.cos(2 * math.pi * (i + .5) / n), R(h) * math.sin(2 * math.pi * (i + .5) / n), h) for i in range(n)], 'noir')
        self.box((.7, .7, .6), (R(h), -R(h), h - 1), 'neon_rouge', True)
        return
    # lèvre, gueule noire et passerelle
    e = R(h) + .22
    self.anneau(e, h - .5, e, h + .1, 'metal_fonce', n)
    self.anneau(e, h + .1, R(h) - .3, h + .1, 'metal_fonce', n)
    self.anneau(R(h) - .3, h + .1, .01, h - .9, 'noir', n)
    z = bas - .6
    self.anneau(R(z), z - .15, R(z) + .9, z, 'gris', n)
    self.anneau(R(z) + .9, z + .02, R(z), z + .02, 'metal', n)
    for q in range(8):
        a, c = (2 * math.pi * (q + i) / 8 for i in (0, 1))
        p = lambda t, y: ((R(z) + .85) * math.cos(t), (R(z) + .85) * math.sin(t), y)
        self.tube(p(a, z), p(a, z + 1), .04, 'metal_fonce', 3)
        self.tube(p(a, z + 1), p(c, z + 1), .04, 'metal_fonce', 3)
    # échelle, sur le côté que la caméra voit
    with self.at((0, 0, 0), 35):
        for s in (-.3, .3):
            self.tube((s, -R(3) - .3, 3), (s, -R(h) - .25, h - .4), .05, 'gris_clair', 3)
        for i in range(12):
            z = 5 + (h - 7) * i / 11
            self.quad(-.42, z, .42, z + .12, -R(z) - .34, 'gris_clair')
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        for z in (h - .1, bas + haut * 2):
            self.box((.42, .42, .5), ((R(z) + .3) * math.cos(a), (R(z) + .3) * math.sin(a), z), 'neon_rouge', True, sans='')


def bandeau_sol(self, x0, y0, x1, y1, color='jaune'):
    """Zébra peint au sol devant une porte."""
    n = max(1, round((x1 - x0) / 1.2))
    for i in range(n):
        self.plat(x0 + (x1 - x0) * i / n, y0, x0 + (x1 - x0) * (i + .5) / n, y1, .07, color)


Boite.sheds, Boite.berceau = dents, pignons
def silo(self, x, y, r=2.2, h=14.0, z=.05, color='beton_clair', anneaux=3):
    n = 5 if self.simple else 10
    self.cyl(r, h, (x, y, z), color, n, bouts='')
    self.cyl(r, r * .5, (x, y, z + h), 'zinc', n, r2=r * .2)
    if not self.simple:
        for i in range(anneaux):
            a = z + h * (i + 1) / (anneaux + 1)
            self.anneau(r + .05, a, r + .05, a + .25, 'beton', n, (x, y))


def cuve(self, x, y, r=2.6, h=5.0, z=.05, color='tuile', bande='jaune'):
    n = 5 if self.simple else 12
    self.cyl(r, h, (x, y, z), color, n, bouts='')
    self.cyl(r + .1, .5, (x, y, z + h), 'metal', n, r2=r * .3)
    if self.simple:
        return
    self.anneau(r + .04, z + h * .62, r + .04, z + h * .74, bande, n, (x, y))
    for s in (-.25, .25):   # échelle
        self.tube((x + s, y - r - .16, z), (x + s, y - r - .16, z + h + .8), .04, 'gris_clair', 3)
    for i in range(6):
        self.quad(x - .3, z + .5 + i * h / 6, x + .3, z + .6 + i * h / 6, y - r - .2, 'gris_clair')


def horloge(self, x, z, r=1.1):
    self.disque(x, z, r + .16, -.08, 'gris_nuit', n=12)
    self.disque(x, z, r, -.12, 'fenetre_chaude', True, n=12)
    self.quad(x - .06, z, x + .06, z + r * .75, -.15, 'noir')
    self.quad(x, z - .06, x + r * .55, z + .06, -.15, 'noir')


def rond(self, x, y, r, z, color, n=8):
    self.face([(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n), z) for i in range(n)], color)


def voie(self, L=12.0):
    self.plat(-L / 2, -1.2, L / 2, 1.2, .03, 'gris')
    n = round(L / .8)
    for i in range(n):
        self.box((.26, 2.2, .1), (-L / 2 + L * (i + .5) / n, 0, .02), 'bois_fonce', sans='bdg')
    for y in (-.74, .74):
        self.box((L, .1, .16), (0, y, .06), 'acier', sans='bdg')


def bogies(self, L):
    """Châssis, roues et 12 m de voie dessous."""
    self.plat(-6, -1.2, 6, 1.2, .03, 'gris')
    for i in range(15):
        self.plat(-5.73 + i * .8, -1.1, -5.47 + i * .8, 1.1, .1, 'bois_fonce')
    for y in (-.74, .74):
        self.box((12, .1, .16), (0, y, .06), 'acier', sans='bdg')
    self.box((L, 2.3, .3), (0, 0, .75), 'gris_nuit')
    for k in (-1, 1):
        self.box((.3, .9, .4), (k * (L / 2 + .15), 0, .72), 'metal_fonce')
        for a in (-.75, .75):
            for y in (-.8, .8):
                self.cyl(.42, .12, (k * L * .33 + a, y - .06, .42), 'metal_fonce', 6, axe='y', bouts='tb')
        self.box((2.3, 1.9, .3), (k * L * .33, 0, .45), 'noir', sans='bt')


def wagon(self, color='tuile', fonce='brique_fonce', lit=False):
    """Wagon couvert, long de x."""
    L, w, z, h = 11.2, 1.35, 1.05, 2.5
    self.bogies(L)
    self.bloc(-L / 2, -w, z, L / 2, w, z + h, color, sans='bt')
    for s in (0, 1):
        with self.at((0, 0, 0), 180 * s):
            for i in range(9):
                x = -L / 2 + .1 + (L - .2) * i / 8
                if abs(x) > 1.3:
                    self.quad(x - .07, z, x + .07, z + h, -w - .05, fonce)
            self.quad(-1.25, z + .05, 1.25, z + h - .1, -w - .08, fonce)
            self.quad(-1.1, z + .2, -.05, z + h - .25, -w - .1, color)
            self.quad(.05, z + .2, 1.1, z + h - .25, -w - .1, color)
            self.quad(-3.9, z + 1.0, -2.4, z + 1.5, -w - .07, 'blanc_sale')
            self.face([(-L / 2 - .1, -w - .15, z + h), (L / 2 + .1, -w - .15, z + h), (L / 2 + .1, 0, z + h + .5), (-L / 2 - .1, 0, z + h + .5)], 'metal')
            self.face([(L / 2, -w, z + h), (L / 2, w, z + h), (L / 2, 0, z + h + .5)], color)


def wagon_plat(self):
    """Wagon plat chargé de bobines d'acier."""
    self.bogies(11.2)
    self.bloc(-5.6, -1.35, 1.05, 5.6, 1.35, 1.25, 'bois', sans='b')
    for i, r in enumerate((.98, .98, .85)):
        x = -3.6 + i * 3.4
        self.cyl(r, 1.7, (x, -.85, 1.25 + r), ('acier', 'metal', 'zinc')[i], 8, axe='y', bouts='tb')
        self.disque(x, 1.25 + r, r * .42, -.87, 'noir', n=6)
        for k in (-1, 1):
            self.box((.25, 2.2, .35), (x + k * r * .8, 0, 1.25), 'bois_fonce', sans='bfdg' if k < 0 else 'bfdg')


def wagon_citerne(self):
    self.bogies(11.2)
    self.cyl(1.25, 10.2, (-5.1, 0, 2.4), 'gris_nuit', 10, axe='x', bouts='tb')
    for x in (-3.4, 0, 3.4):
        with self.at((x, 0, 2.4), 90, 90):
            self.anneau(1.3, -.15, 1.3, .15, 'orange' if x == 0 else 'metal_fonce', 10)
    self.cyl(.5, .4, (0, 0, 3.55), 'metal_fonce', 8)
    self.rampe([(-2, -.6, 3.5), (2, -.6, 3.5)], .5, 'jaune', .03, 1, 3)


def cargo(self):
    """Vraquier à quai : son origine est au bord du quai, la coque flotte devant (-y)."""
    with self.at((0, -5.6, 0)):
        P = [(-15, -2.6), (-13.6, -3.6), (9, -3.6), (15.2, 0), (9, 3.6), (-13.6, 3.6), (-15, 2.6)]
        n = len(P)
        for i in range(n):
            (ax, ay), (bx, by) = P[i], P[(i + 1) % n]
            for z0, z1, c in ((-1.2, -.3, 'rouge_fonce'), (-.3, 1.9, 'gris_nuit'), (1.9, 2.3, 'blanc_sale')):
                k = lambda z: .93 + .07 * (z + 1.2) / 3.5
                self.face([(ax * k(z0), ay * k(z0), z0), (bx * k(z0), by * k(z0), z0), (bx * k(z1), by * k(z1), z1), (ax * k(z1), ay * k(z1), z1)], c)
        self.face([(x * .99, y * .99, 2.05) for x, y in P], 'tuile')
        self.bloc(-13.4, -2.8, 2.05, -9.6, 2.8, 5.0, 'blanc_sale', sans='b')
        self.bloc(-13.0, -2.4, 5.0, -10.2, 2.4, 7.0, 'blanc_sale', sans='b')
        self.box((3.3, 5.3, .18), (-11.6, 0, 7.0), 'orange', sans='')
        for s, L in ((0, 1), (1, 1)):   # vitres de la passerelle
            with self.at((-11.6, 0, 0), 180 * s):
                self.quad(-1.2, 5.6, 1.2, 6.5, -2.43, 'fenetre_chaude', True)
                for x in (-1.2, 0, 1.0):
                    self.quad(x - .25, 3.2, x + .25, 3.7, -2.83, 'fenetre_chaude', True)
        with self.at((-10.2, -2.4, 0), 90):
            self.quad(.3, 5.6, 4.5, 6.5, -.03, 'verre_clair')
        self.cyl(.7, 2.2, (-12.4, 0, 7.1), 'rouge_fonce', 8, dessus='noir')
        for i, (x, c, d) in enumerate(((-6.6, 'petrole', 'orange'), (-3.6, 'rouge_fonce', None), (-.6, 'bleu_fonce', 'jaune'), (2.4, 'tuile', 'petrole'), (5.4, 'metal', None))):
            self.box((2.6, 5.8, 2.4), (x, 0, 2.05), c)
            for y in (-2.0, 0, 2.0):
                self.quad(x - .1, 2.1, x + .1, 4.4, -2.93, 'gris_nuit') if y else None
            if d:
                self.box((2.5, 5.7, 2.3), (x + .1, .1, 4.5), d)
        self.tube((10.5, 0, 2), (10.5, 0, 7.6), .12, 'jaune', 4)
        self.tube((10.5, 0, 7.2), (7.4, 0, 5.8), .08, 'jaune', 4)
        self.box((.3, .3, .34), (10.5, 0, 7.6), 'neon_rouge', True, sans='b')
        for x in (-12, 11):   # amarres
            self.tube((x, 2.6, 2.2), (x + (2 if x > 0 else -1), 5.7, .5), .05, 'tissu_beige', 3)


def carcasse(self, loc, rz=0, color='rouge', rx=0, ecrase=1.0):
    """Voiture sans roues ni vitres."""
    with self.at(loc, rz, rx):
        k = ecrase
        self.box((1.75, 4.1, .5 * k), (0, 0, 0), color, haut=color, sans='')
        self.box((1.5, .9, .06), (0, -1.45, .5 * k), 'noir', sans='b')   # moteur à nu
        z, h = .5 * k, .5 * k
        p = [(-.8, -.85, z), (.8, -.85, z), (.8, 1.35, z), (-.8, 1.35, z), (-.65, -.3, z + h), (.65, -.3, z + h), (.65, 1.0, z + h), (-.65, 1.0, z + h)]
        for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            self.face([p[i] for i in f], 'noir')
        self.face([p[i] for i in (4, 5, 6, 7)], color)
        for a in (-1, 1):
            self.quad(a * .6 - .18, .2 * k, a * .6 + .18, .2 * k + .2, -2.07, 'verre_clair')
            for y in (-1.3, 1.3):
                self.box((.12, .7, .4), (a * .85, y, 0), 'noir', sans='bt')
        self.plat(-.5, 1.42, .3, 1.95, z + .02, 'rouille')


def mur_four(self, L=3.5, e=.8, tops=(3.6, 4.2, 3.9, 3.4)):
    """Un pan du vieux four, brique cassée en haut. Dehors vers -y."""
    n = len(tops) - 1
    X = [-L / 2 + L * i / n for i in range(n + 1)]
    for i in range(n):
        a, c, za, zc = X[i], X[i + 1], tops[i], tops[i + 1]
        self.face([(a, -e / 2, 0), (c, -e / 2, 0), (c, -e / 2, zc), (a, -e / 2, za)], 'brique')
        self.face([(c, e / 2, 0), (a, e / 2, 0), (a, e / 2, za), (c, e / 2, zc)], 'brique_fonce')
        self.face([(a, -e / 2, za), (c, -e / 2, zc), (c, e / 2, zc), (a, e / 2, za)], 'tuile_rose')
    for x, z, s in ((X[-1], tops[-1], 1), (X[0], tops[0], -1)):
        f = [(x, -e / 2, 0), (x, e / 2, 0), (x, e / 2, z), (x, -e / 2, z)]
        self.face(f if s > 0 else f[::-1], 'brique')
    for z in (.9, 2.3):
        self.quad(-L / 2, z, L / 2, z + .16, -e / 2 - .04, 'rouille')
    for i in range(9):
        a, c = self.r.uniform(-L / 2 + .1, L / 2 - .5), self.r.uniform(.2, 2.9)
        self.quad(a, c, a + .4, c + .18, -e / 2 - .02, self.r.choice(['tuile_rose', 'brique_fonce', 'noir']))
    for i in range(4):
        self.box((.4, .22, .18), (self.r.uniform(-1.4, 1.4), -e / 2 - self.r.uniform(.2, .4), 0), 'brique', rz=self.r.uniform(0, 90))


def ferraille(self, r=1.7, h=1.5):
    """Tas de chutes : butte sombre, tôles, poutrelles et pneus plantés dedans."""
    n = 9
    P = [(r * k * math.cos(2 * math.pi * i / n), r * k * math.sin(2 * math.pi * i / n), 0) for i in range(n) for k in [self.r.uniform(.72, 1)]]
    Q = [(x * .5 + self.r.uniform(-.2, .2), y * .5 + self.r.uniform(-.2, .2), h * self.r.uniform(.4, .7)) for x, y, _ in P]
    for i in range(n):
        j = (i + 1) % n
        self.face([P[i], P[j], Q[j], Q[i]], ('tuile', 'gris_fonce', 'metal_fonce')[i % 3])
    self.face(Q, 'metal_fonce')
    for i in range(16):
        a, d = 2.4 * i, r * .75 * math.sqrt((i + .5) / 16)
        s = (self.r.uniform(.5, 1.2), .07, self.r.uniform(.35, .7)) if i % 3 else (.14, .14, 1.5)
        self.box(s, (d * math.cos(a), d * math.sin(a), h * (.5 - .45 * d / r)), ('metal', 'tuile_moyenne', 'gris', 'tuile', 'zinc', 'metal_fonce', 'petrole')[i % 7], sans='b', rz=self.r.uniform(0, 180), ry=self.r.uniform(-55, 55), rx=self.r.uniform(-30, 30))


def touffe(self, n=11, r=.9):
    """Herbes hautes : lames vues des deux côtés."""
    for i in range(n):
        a, d, h = 2.4 * i, r * math.sqrt((i + .5) / n), self.r.uniform(.35, .85)
        with self.at((d * math.cos(a), d * math.sin(a), 0), self.r.uniform(0, 180), self.r.uniform(-14, 14)):
            c = ('tissu_kaki', 'vert_fonce', 'jaune', 'feuillage')[i % 4]
            for s in (0, 180):
                with self.at((0, 0, 0), s):
                    self.forme([(-.16, 0), (.16, 0), (.05, h), (-.09, h * .8)], 0, c)


for f in (pan_tole, dents, pignons, conduit, cheminee_usine, bandeau_sol, silo, cuve, horloge, rond, voie, bogies, cargo, wagon, wagon_plat, wagon_citerne, carcasse, mur_four, ferraille, touffe):
    setattr(Boite, f.__name__, f)


@lettre('X', "haute verrière d'atelier, cintrée")
def p_verriere(self, x0, x1, z, h, s):
    w = min(3.0, x1 - x0 - .7)
    c, a, on = (x0 + x1) / 2, z + 1.3, self.r.random() < s.get('braise', .5)
    hh = h - 2.9
    e = BRAISE if on else 'verre'
    self.quad(c - w / 2 - .16, a - .12, c + w / 2 + .16, a + hh, -.03, s['tour'])
    self.arc(c, a + hh, w / 2 + .16, -.03, s['tour'], rz=.98, n=6)
    self.quad(c - w / 2, a, c + w / 2, a + hh, -.05, e, on)
    self.arc(c, a + hh, w / 2, -.05, e, on, rz=.82, n=6)
    for _ in range(3):   # carreaux cassés ou repeints
        i, j = self.r.randrange(4), self.r.randrange(3)
        self.quad(c - w / 2 + w * i / 4, a + hh * j / 3, c - w / 2 + w * (i + 1) / 4, a + hh * (j + 1) / 3, -.06, self.r.choice(['verre_clair', 'noir', 'verre_bleu']))
    self.croix(c - w / 2, a, w, hh, -.08, 'gris_nuit', 4, 3, .07)
    self.quad(c - w / 2, a + hh - .04, c + w / 2, a + hh + .04, -.08, 'gris_nuit')
    self.box((w + .5, .2, .14), (c, -.1, a - .26), s['tour'], sans='bdgr')


@lettre('Y', 'grand portail coulissant, entrouvert', lambda x0, x1, z, h, s: [((x0 + x1) / 2 - min(5.0, x1 - x0 - .6) / 2, z + .05, min(5.0, x1 - x0 - .6), min(5.0, h - 1.2), .3)])
def p_portail(self, x0, x1, z, h, s):
    w, hh, c = min(5.0, x1 - x0 - .6), min(5.0, h - 1.2), (x0 + x1) / 2
    x = c - w / 2
    self.quad(x, z + .05, x + w, z + .05 + hh, .28, 'noir')
    self.quad(x + w * .42, z + .05, x + w * .58, z + hh, .26, s.get('fente', BRAISE), True)
    k = s.get('portail', 'vert_fonce')
    for a, d in ((x - .1, x + w * .44), (x + w * .56, x + w + .1)):
        self.quad(a, z + .05, d, z + hh, .16, k)
        for t in (.1, .52, .9):
            self.quad(a, z + hh * t, d, z + hh * t + .14, .13, 'metal_fonce')
        self.quad(a + .3, z + hh * .62, d - .3, z + hh * .82, .13, 'verre_clair')
    self.box((w + 1.2, .22, .3), (c, -.11, z + hh + .05), 'metal_fonce', sans='bd')
    for s_ in (-1, 1):
        self.danger(c + s_ * (w / 2 + .22) - .11, z + .05, z + 1.6, l=.22)
    self.box((.9, .3, .16), (c, -.3, z + hh + .55), 'metal_fonce', sans='d')
    self.box((.74, .22, .06), (c, -.3, z + hh + .49), BRAISE, True, sans='td')


@lettre('Z', 'porte de bois coulissante sur un quai de 1,1 m')
def p_coulisse(self, x0, x1, z, h, s):
    c, a = (x0 + x1) / 2, z + 1.12
    self.quad(c - 1.7, a, c + 1.7, a + 2.9, -.03, s['tour'])
    self.quad(c - 1.55, a, c + 1.55, a + 2.75, -.05, 'noir')
    self.quad(c - .5, a + .05, c - .1, a + 2.7, -.06, BRAISE, True)
    for k, d in ((-1.6, -.5), (-.1, 1.6)):
        self.box((d - k, .08, 2.8), (c + (k + d) / 2, -.1, a), 'vert_fonce', sans='bdt')
        self.quad(c + k + .1, a + 1.3, c + d - .1, a + 1.45, -.16, 'bois')
    self.box((4.6, .12, .16), (c, -.1, a + 2.9), 'metal_fonce', sans='bd')


q = Quartier('fonderies')
BRIQUE = dict(tour='beton_clair', cadre='gris_nuit', clair=.3)
PAUVRE = dict(tour='beton', cadre='gris_nuit', clair=.25, eco=True)

# --- bâtiments ------------------------------------------------------------------------------------------------
_spec = q._spec
q._spec = lambda r: {**_spec(r), **({'base': r['base']} if 'base' in r else {})}   # un bateau descend sous le sol

q.batiment(
    'fonderies_halle_a', taille=(38, 13.5, 24), graine=11, tris=2600, sol='beton', note='Halle de coulée en brique, cinq dents de scie vitrées vers +X, verrières rougeoyantes, grand portail.',
    volumes=[
        dict(plan=(-18.4, -10.2, 18.0, 11.4), rez=8.6, etages=1, mur='brique', socle='beton', hsocle=.8, attique=.5, usure=5, taches=('brique_fonce', 'tuile_rose', 'brique_fonce'), descentes=False,
             facades=dict(avant='X X Y1.5 X X X X', droite='X Y1.6 X X', arriere='. . X S . . .', gauche='. . .'), style=dict(BRIQUE, braise=.7),
             pilastres=(5, 3, 'brique_fonce', .7, .3), toit=('sheds', dict(f=4.2, n=5, couleurs=TOLES, allume=.55))),
    ],
    pieces=[('bandeau_sol', -8.7, -12, -3.3, -10.4),
            ('conduit', [(-15, 11.4, 1.2), (-15, 11.4, 11.2), (-15, 8, 11.2)], .5, 'tuile_moyenne'), ('conduit', [(-12.8, 11.6, .1), (-12.8, 11.6, 9.6), (-12.8, 9, 9.6)], .35),
            ('technique', -9.4, -4, 11.3, 2.6, 2.2, 1.6, 'metal')])

q.batiment(
    'fonderies_halle_b', taille=(36, 14, 20), graine=5, tris=2000, sol='beton', note='Laminoir : tôle sur soubassement de brique, toit rouillé, lanterneau qui rougeoie sur le faîte.',
    volumes=[
        dict(plan=(-17.4, -8.2, 13.2, 9.4), rez=4.4, etages=2, etage=3.6, mur='metal', mur_rez='brique_fonce', socle='beton', hsocle=.5, attique=.2, usure=4, taches=('tuile', 'tuile_moyenne', 'rouille'), descentes=False, bandeaux='metal_fonce',
             facades=dict(avant=['N N Y2 N N S', 'N N N . N N'], droite=['. .', 'N N'], arriere=['. . S . N . .', '. . N . . .'], gauche=['Y2 .', '. . .']), style=dict(BRIQUE, tour='metal_fonce', clair=.35),
             toit=('berceau', dict(f=3.0, couleurs=ROUILLES, mur='metal', lanterne=1.5, allume=.7)),
             sur=dict(avant=[('texte', 'ACIER', 1.25, (17.8, 0, 5.5), 'blanc_sale', {'saillie': .04})])),
        dict(plan=(13.2, -6.4, 17.4, 7.0), rez=4.2, etages=1, mur='brique', socle='beton', hsocle=.5, attique=.3, descentes=False, facades=dict(avant='S', droite='N N . N', arriere='E'), style=BRIQUE,
             toit=('monopente', dict(f=.8, matiere='tole', couleurs=('tuile', 'metal_fonce'), mur='brique'))),
    ],
    pieces=[('bandeau_sol', -10.4, -9.9, -5, -8.4), ('conduit', [(15.4, 2, 4.6), (15.4, 2, 9.4), (11, 2, 9.8)], .45, 'zinc'), ('conduit', [(15.4, -2.4, 4.4), (15.4, -2.4, 8), (12.8, -2.4, 8)], .3, 'tuile_moyenne'),
            ('tuyau', (-12, 3, 9.6), 3.2, .4, 'metal'), ('tuyau', (-9.6, 3, 9.6), 2.6, .4, 'tuile_moyenne')])

q.batiment(
    'fonderies_entrepot_a', taille=(32, 9, 18), graine=9, tris=1800, sol='beton', note='Entrepôt à quatre quais de chargement en façade, auvent, bureau d’angle vitré, toit de zinc clair.',
    volumes=[
        dict(plan=(-15.4, -6.6, 15.4, 8.4), rez=6.4, etages=1, mur='metal', socle='beton', hsocle=1.1, attique=.2, usure=3, taches=('zinc', 'tuile', 'zinc'), descentes=False,
             facades=dict(avant='C C C C S.6 N', droite='Y1.4 . .', arriere='. . . S . . .', gauche='. . .'), style=dict(BRIQUE, tour='metal_fonce', portail='orange', fente='fenetre_chaude'),
             toit=('berceau', dict(f=2.0, couleurs=ZINCS, mur='metal', pas=3.0)),
             sur=dict(avant=[('quad', 0, 5.3, 30.8, 5.75, -.04, 'orange'), ('texte', '07', 1.5, (27.8, 0, 4.0), 'blanc_sale', {'saillie': .04})],
                      droite=[('quad', 0, 5.3, 15, 5.75, -.04, 'orange')])),
    ],
    pieces=[('box', (22, 1.8, .16), (-4.2, -7.4, 5.0), 'metal_fonce', {'sans': ''})] + [('box', (.9, .24, .1), (-12.4 + i * 5.4, -8.1, 4.9), BRAISE, True, {'sans': 't'}) for i in range(4)]
           + [('lanterneau', (-11 + i * 5.5, -3 if i % 2 else 3.8, 7.7), 1.8, 1.3, .3) for i in range(5)] + [('plat', -15.1 + i * 5.45, -8.9, -14.9 + i * 5.45, -6.8, .07, 'jaune') for i in range(5)])

q.batiment(
    'fonderies_gare_fret', taille=(42, 10, 14), graine=17, tris=2200, sol='beton', note='Halle de la gare de fret : quai couvert en façade, portes et arcades de brique, horloge, enseigne FRET.',
    volumes=[
        dict(plan=(-20.4, -2.6, 20.4, 6.4), rez=5.0, etages=1, mur='brique', socle='beton_clair', hsocle=1.1, attique=.3, usure=3, taches=('brique_fonce', 'tuile_rose'), descentes=False,
             facades=dict(avant='N Z N Z P1.2 Z N Z N', droite='N N', arriere='. S . . N . . G .', gauche='. .'), style=dict(BRIQUE, tour='creme', clair=.4),
             toit=('berceau', dict(f=2.4, couleurs=('tuile', 'tuile', 'tuile_moyenne', 'tuile'), mur='brique', pas=3.4))),
        dict(plan=(-3.2, -3.0, 3.2, 1.5), z=5.0, rez=3.0, etages=1, mur='brique', socle=None, attique=.1, descentes=False, facades=dict(avant='.'), toit=('deux_pans', dict(f=1.7, axe='y', matiere='ardoises', n=4, pignon='.', debord=.3, rive=.3)),
             sur=dict(avant=[('horloge', 3.2, 6.9)])),
    ],
    pieces=[('bloc', -20.4, -5.8, 0, 20.4, -2.6, 1.1, 'beton', {'haut': 'beton_clair', 'sans': 'b'}), ('box', (40.8, .3, .08), (0, -5.6, 1.1), 'jaune'),
            ('pan_tole', (-20.4, -6.6, 4.5), (20.4, -6.6, 4.5), (20.4, -2.6, 5.3), (-20.4, -2.6, 5.3), ZINCS, 3.4, 1), ('box', (40.8, .1, .3), (0, -6.6, 4.3), 'vert_fonce', {'sans': ''}),
            ('texte', 'GARE DE FRET', .95, (11.6, -6.68, 4.75), BRAISE, True, {'dos': True}), ('box', (10.4, .08, .12), (11.6, -6.6, 4.62), 'metal_fonce')]
           + [('box', (.18, .18, 3.3), (-19.4 + i * 6.46, -6.2, 1.1), 'vert_fonce', {'sans': 'bt'}) for i in range(7)] + [('box', (.8, .22, .1), (-16.2 + i * 6.46, -5.4, 4.42), BRAISE, True, {'sans': 't'}) for i in range(6)]
           + [('carton', (-13.4, -4.4, 1.1), 1.1, 10), ('carton', (-12.3, -4.1, 1.1), .8, 40), ('tonneau', (7.2, -4.2, 1.1), 'petrole', .35, 1.0), ('tonneau', (8, -4.0, 1.1), 'rouille', .35, 1.0), ('palette_bois', (14.6, -4.3, 1.1), 8)])

q.batiment(
    'fonderies_atelier_a', taille=(16, 9.8, 12), graine=21, tris=1500, sol='beton', note='Atelier de brique à deux pignons, verrières cintrées, souche, enseigne FORGE.',
    volumes=[
        dict(plan=(-7.4, -4.8, 0, 5.4), rez=5.2, etages=1, mur='brique', socle='beton', attique=.2, usure=3, taches=('brique_fonce', 'tuile_rose'), descentes=False, facades=dict(avant='X X', arriere='. S', gauche='. . .'), style=dict(BRIQUE, braise=.9),
             toit=('deux_pans', dict(f=2.2, axe='y', matiere='tuiles', couleurs=('tuile', 'tuile_moyenne'), n=4, debord=.3, rive=.3, pignon='O'))),
        dict(plan=(0, -4.8, 7.4, 5.4), rez=5.2, etages=1, mur='brique', socle='beton', attique=.2, usure=2, taches=('brique_fonce', 'tuile_rose'), descentes=False, facades=dict(avant='Y', arriere='. .', droite='X . X'), style=dict(BRIQUE, braise=.7, portail='petrole'),
             toit=('deux_pans', dict(f=2.2, axe='y', matiere='tuiles', couleurs=('tuile', 'tuile_moyenne'), n=4, debord=.3, rive=.3, pignon='O'))),
    ],
    pieces=[('souche', -3.6, 3.2, 5.8, 1.1, .8, 3.6, 'brique_fonce', 1), ('bandeau_sol', 1.6, -5.8, 5.8, -4.9), ('enseigne', -7, -.6, 5.0, None)][:2] + [('palette_bois', (-6, -5.5, .05), 4), ('tonneau', (-1.2, -5.5, .05), 'bleu_fonce', .33, .95), ('clim', (.2, 2, 5.6), 90)])
q.variante('fonderies_atelier_b', 'fonderies_atelier_a', graine=33, note='Atelier de brique : variante crépi sable, tôles de zinc, portail rouge.', echange={'brique': 'crepi', 'brique_fonce': 'tuile_rose', 'tuile_rose': 'pierre', 'tuile': 'metal', 'tuile_moyenne': 'zinc', 'petrole': 'rouge_fonce'})

q.batiment(
    'fonderies_bureaux', taille=(18, 14, 13), graine=8, tris=2200, sol='trottoir', note="Bureaux de l'usine : trois niveaux de brique, horloge, lettres orange FONDERIES sur le toit.",
    volumes=[
        dict(plan=(-8.3, -5.4, 8.3, 5.8), rez=3.8, etages=3, etage=3.1, mur='brique', mur_rez='crepi', socle='beton', attique=.7, usure=2, taches=('brique_fonce', 'tuile_rose'),
             facades=dict(avant=['N N H N N', 'd*5'], droite=['. . N', 'd . .'], arriere=['S . . .', '. . d .'], gauche=['. N', 'd . d'], style_arriere=dict(eco=True), style_gauche=dict(eco=True), style_droite=dict(eco=True)), style=dict(BRIQUE, tour='creme', hf=1.9, appui=.6),
             pilastres=(5, 3, 'brique_fonce', .5, .2), corniche=dict(color='creme', e=.34, h=.34),
             toit=('terrasse', dict(creux=.5, sol='zinc', couv='creme')), dessus=[('lettres_toit', 'FONDERIES', 0, -4.7, 0, 1.75, BRAISE), ('technique', -4.4, 2.2, 0, 3, 2.2, 1.5), ('flaque', 4, 2, .8, 0), ('clim', (1.4, 3, 0))]),
    ],
    pieces=[('bac', -5, -6.05, 2.4, .5, .05), ('bac', 5, -6.05, 2.4, .5, .05)])

q.batiment(
    'fonderies_cantine', taille=(14, 5, 10), graine=14, tris=1500, sol='beton_clair', note='Cantine des Fondeurs : brique peinte, grande vitrine, enseigne orange, tables dehors.',
    volumes=[
        dict(plan=(-6.4, -1.4, 6.4, 4.4), rez=3.5, etages=1, mur='crepi', socle='brique', hsocle=.9, attique=.2, usure=1, facades=dict(avant='V v V V', droite='T', arriere='S . . .', gauche='.'), style=dict(BRIQUE, tour='creme', boutique='rouge_fonce'), descentes=False,
             toit=('monopente', dict(f=.9, matiere='zinc', mur='crepi', debord=.35)), sur=dict(avant=[('store', .3, 12.5, 3.2, 1.3, ('orange', 'creme'))])),
    ],
    pieces=[('texte', 'CANTINE', .85, (0, -1.6, 3.75), BRAISE, True, {'dos': True}), ('box', (6.4, .1, .1), (0, -1.5, 3.65), 'metal_fonce'), ('souche', 4.4, 3, 3.7, .8, .6, 1.8, 'brique', 1), ('tuyau', (-3.4, 2.4, 4.1), 1.2, .2)]
           + [('bac', -6.4, -4.6, 1.0, .5, .05), ('bac', 6.4, -4.6, 1.0, .5, .05)])

SILOS = [('silo', -6.2, 1.8, 2.35, 13.5), ('silo', -1.4, 1.8, 2.35, 13.5), ('silo', 3.4, 1.8, 2.35, 13.5)]
q.batiment(
    'fonderies_silos', taille=(18, 20, 12), graine=6, tris=1500, sol='beton', note='Trois silos à sable, tour de l’élévateur, deux cuves et leurs tuyaux. Sans porte.',
    volumes=[dict(plan=(5.9, .2, 8.7, 3.4), rez=3.2, etages=1, z=0, mur='brique', socle='beton', attique=13.8, descentes=False, facades=dict(avant='S'), toit=('deux_pans', dict(f=.8, axe='x', matiere='tole', pignon='.', debord=.2, rive=.2)))],
    pieces=SILOS + [('bloc', -8.2, .9, 15.0, 6, 2.7, 16.9, 'metal', {'haut': 'zinc'}), ('quad', -7.8, 15.6, 5.8, 16.3, .88, 'verre_clair'), ('quad', -5.4, 15.6, -3.2, 16.3, .86, BRAISE, True), ('quad', .6, 15.6, 2.8, 16.3, .86, BRAISE, True),
                    ('cuve', -5.6, -3.4, 2.1, 4.2, .05, 'tuile'), ('cuve', .4, -3.4, 2.1, 4.8, .05, 'metal', 'orange'), ('conduit', [(-3.5, -3.4, 1), (-1.7, -3.4, 1)], .22, 'jaune'), ('conduit', [(2.5, -3.4, 1.2), (6.6, -3.4, 1.2), (6.6, .4, 1.2)], .25, 'metal'),
                    ('conduit', [(.4, -3.4, 5.2), (.4, -3.4, 6.4), (.4, -.4, 6.4)], .25, 'tuile_moyenne'), ('garde_corps', [(-8.2, .9), (6, .9)], 16.9, .9), ('bloc', 5.0, -5.6, 0, 8.6, -4.2, 1.2, 'beton', {'sans': 'b'})]
           + [('box', (.3, .3, .3), (7.3, 1.8, 17.9), 'neon_rouge', True)],
    loin=SILOS + [('bloc', -8.2, .9, 15.0, 6, 2.7, 16.9, 'metal'), ('cuve', -5.6, -3.4, 2.1, 4.2, .05, 'tuile'), ('cuve', .4, -3.4, 2.1, 4.8, .05, 'metal')])

for ident, r, *a in (('fonderies_cheminee_a', 3, 46, 2.3, 6, 2.6),):
    q.batiment(ident, taille=(6, a[0], 6), graine=r, tris=1000, sol='beton', note=f'Cheminée à bagues rouges et blanches, feux rouges. La fumée sort au centre, à {a[0]},2 m. Sans porte.', pieces=[('cheminee_usine', *a)], loin=[('cheminee_usine', *a)])

# --- accessoires ------------------------------------------------------------------------------------------------
A = q.accessoire
A('fonderies_sodium', (2.4, 5.6, .7), 'aucune', cases=(1, 1), note='Lampadaire au sodium, crosse vers +X.', pieces=[
    ('box', (.5, .5, .35), (0, 0, 0), 'beton', {'sans': 'b'}), ('tube', (0, 0, .3), (0, 0, 5.3), .07, 'metal_fonce', 5), ('tube', (0, 0, 5.3), (1.3, 0, 5.5), .05, 'metal_fonce', 4),
    ('box', (1.1, .6, .14), (1.5, 0, 5.36), 'metal_fonce', {'sans': 'b'}), ('box', (1.0, .5, .2), (1.5, 0, 5.16), BRAISE, True, {'sans': 't'})])
A('fonderies_projecteur', (2.6, 5.9, .9), 'basse', cases=(1, 1), note='Mât de la gare : quatre projecteurs orange vers +Z.', pieces=[
    ('box', (.8, .8, .8), (0, 0, 0), 'beton', {'sans': 'b'}), ('tube', (-.18, 0, .7), (-.18, 0, 5.4), .06, 'metal_fonce', 4), ('tube', (.18, 0, .7), (.18, 0, 5.4), .06, 'metal_fonce', 4), ('box', (2.5, .16, .14), (0, 0, 4.4), 'metal_fonce')]
  + [('box', (.56, .34, .7), (-.93 + i * .62, -.1, 4.55), 'metal_fonce', {'rx': 20}) for i in range(4)] + [('quad', -1.17 + i * .62, 4.6, -.69 + i * .62, 5.2, -.4, BRAISE, True) for i in range(4)])
A('fonderies_rail', (12, .25, 2.4), 'aucune', cases=(12, 2), note='Voie ferrée, 12 m le long de X, bout à bout. Un wagon a la sienne.', pieces=[('voie',)])
A('fonderies_wagon', (12, 4.2, 3), 'haute', graine=2, note='Wagon couvert, long de X.', pieces=[('wagon',)])
A('fonderies_wagon_plat', (12, 3.4, 3), 'haute', graine=2, note='Wagon plat, bobines d’acier.', pieces=[('wagon_plat',)])
A('fonderies_wagon_citerne', (12, 4.3, 2.6), 'haute', graine=2, note='Wagon-citerne.', pieces=[('wagon_citerne',)])
A('fonderies_cargo', (30.4, 10.5, 9.7), 'aucune', cases=(1, 1), base=-1.2, note='Petit cargo chargé, amarré. Posé au bord du quai : son origine est la bordure, la coque est devant (+Z), dans l’eau.', pieces=[('cargo',)])
A('fonderies_conteneurs_a', (2.8, 7.9, 6.1), 'haute', cases=(3, 6), graine=3, note='Trois conteneurs empilés, longs de Z.', pieces=[('conteneur', (0, 0, 0), 'rouge_fonce', {'nerv': 3, 'detail': False}), ('conteneur', (.1, .04, 2.62), 'petrole', 1, {'nerv': 3, 'detail': False}), ('conteneur', (-.06, 0, 5.24), 'orange', -1, {'nerv': 3, 'detail': False})])
A('fonderies_conteneurs_b', (2.8, 5.3, 6.1), 'haute', cases=(3, 6), graine=4, note='Deux conteneurs empilés, longs de Z.', pieces=[('conteneur', (0, 0, 0), 'metal', {'nerv': 3, 'detail': False}), ('conteneur', (.08, -.04, 2.62), 'tuile_moyenne', 2, {'nerv': 3, 'detail': False})])
A('fonderies_portique', (3.6, 9.5, 15), 'aucune', cases=(1, 1), note='Portique roulant au-dessus de deux voies, travée le long de Z. On passe dessous.', pieces=[
    ('tube', (s * 1.5, y, .4), (s * .5, y, 7.8), .16, 'jaune', 4) for y in (-6.8, 6.8) for s in (-1, 1)] + [('box', (3.4, .5, .5), (0, y, 0), 'metal_fonce') for y in (-6.8, 6.8)]
  + [('box', (1.5, 14.6, .9), (0, 0, 7.8), 'jaune', {'sans': ''}), ('box', (1.52, 14.62, .18), (0, 0, 7.8), 'noir'), ('box', (2, 1.8, .7), (0, -1.6, 8.7), 'metal_fonce'), ('box', (1.3, 1.4, 1.5), (0, 4.6, 6.2), 'gris_clair'), ('quad', -.5, 6.7, .5, 7.4, 3.88, 'fenetre_chaude', True),
     ('tube', (0, -1.6, 7.8), (0, -1.6, 4.6), .05, 'noir', 3), ('box', (1.6, .4, .4), (0, -1.6, 4.3), 'orange', {'sans': ''}), ('box', (.6, .3, .2), (0, -6, 7.6), BRAISE, True, {'sans': 't'}), ('box', (.24, .24, .3), (0, 7, 8.7), 'neon_rouge', True)])
A('fonderies_tuyaux', (8.1, 5.3, 2), 'aucune', cases=(1, 1), note='Tuyaux sur portiques, 8 m le long de X, bout à bout. On passe dessous.', pieces=[
    ('tube', (-4.02, -.45, 4.5), (4.02, -.45, 4.5), .34, 'zinc', 8), ('tube', (-4.02, .4, 4.4), (4.02, .4, 4.4), .24, 'tuile_moyenne', 6), ('tube', (-4.02, 0, 5.0), (4.02, 0, 5.0), .14, 'jaune', 5)]
  + [('box', (.18, .18, 4.1), (x, y, 0), 'metal_fonce', {'sans': 'bt'}) for x in (-2.6, 2.6) for y in (-.8, .8)] + [('box', (.2, 1.9, .2), (x, 0, 3.98), 'metal_fonce', {'sans': ''}) for x in (-2.6, 2.6)] + [('box', (.3, .82, .82), (x, -.45, 4.09), 'metal_fonce', {'sans': ''}) for x in (-3.9, 1.2)])
A('fonderies_epaves', (2.6, 2.8, 4.8), 'haute', graine=3, note='Trois carcasses empilées.', pieces=[('carcasse', (0, 0, 0), 2, 'rouge_fonce', 0, .85), ('carcasse', (.1, .05, .88), -5, 'tuile_moyenne', 0, .8), ('carcasse', (-.08, -.05, 1.7), 6, 'bleu_fonce', 3)])
A('fonderies_epaves_b', (2.6, 2, 4.8), 'haute', graine=5, note='Deux carcasses empilées et des pneus.', pieces=[('carcasse', (0, 0, 0), -3, 'vert_fonce', 0, .85), ('carcasse', (.05, .1, .88), 8, 'creme', -2)] + [('pneu', (.4, -1.3, 1.5 + i * .2)) for i in range(2)])
A('fonderies_toles', (3.4, 1.1, 1.8), 'basse', graine=4, note='Tôles et poutrelles empilées sur cales.', pieces=[('box', (.2, 1.6, .16), (x, 0, 0), 'bois_fonce') for x in (-1.2, 1.2)]
  + [('box', (3.1, 1.4, .13), ((i % 2) * .16 - .08, (i % 3) * .08 - .08, .16 + i * .15), ('metal', 'zinc', 'tuile_moyenne', 'metal', 'acier')[i], {'rz': (i % 3 - 1) * 2}) for i in range(5)] + [('box', (3.2, .16, .16), (0, -.35 + i * .32, .93), 'tuile') for i in range(3)])
A('fonderies_ferraille', (4.2, 2.5, 4.2), 'basse', graine=8, note='Tas de chutes de métal.', pieces=[('ferraille', 2.1, 1.7)])
A('fonderies_herbes', (1.9, .9, 1.8), 'aucune', cases=(1, 1), graine=2, note='Touffe d’herbes hautes de friche.', pieces=[('touffe',)])
A('fonderies_four_a', (4.2, 4.4, 1.5), 'haute', cases=(4, 1), graine=2, note='Un des huit côtés du vieux four, dehors vers +Z.', pieces=[('mur_four', 3.95)])
A('fonderies_brasero', (.8, 1.4, .8), 'basse', cases=(1, 1), note='Bidon où brûlent des palettes.', pieces=[
    ('cyl', .32, .85, (0, 0, 0), 'tuile', 8, {'dessus': 'noir'}), ('quad', -.12, .3, .12, .5, -.33, BRAISE, True)] + [('box', (.3, .3, .42), (x, y, .8), BRAISE, True, {'sans': 'b', 'rz': 20 * i}) for i, (x, y) in enumerate(((0, 0), (.12, .1), (-.1, .06)))])
A('fonderies_enseigne_casse', (5.4, 5.2, .6), 'aucune', cases=(1, 1), note='Panneau CASSE au néon orange, deux faces.', pieces=[('box', (.2, .2, 3.4), (x, 0, 0), 'metal_fonce', {'sans': 'b'}) for x in (-2.2, 2.2)]
  + [('box', (5.2, .2, 1.7), (0, 0, 3.4), 'tuile', {'sans': ''}), ('texte', 'CASSE', 1.05, (0, -.1, 3.72), BRAISE, True, {'saillie': .1}), ('disque', 0, 4.25, .5, .12, 'metal')])
A('fonderies_poste', (4.4, 3.2, 2.8), 'haute', cases=(3, 3), note='Poste de garde du quai de commerce, barrière levée.', pieces=[('box', (2.2, 2.2, 1.1), (-.8, 0, 0), 'brique', {'sans': 'b'}), ('box', (2.1, 2.1, 1.2), (-.8, 0, 1.1), 'fenetre_chaude', True, {'sans': 'bt'})]
  + [('box', (.16, .16, 1.2), (-.8 + x, y, 1.1), 'gris_nuit', {'sans': 'bt'}) for x in (-1.02, 1.02) for y in (-1.02, 1.02)] + [('box', (2.7, 2.7, .2), (-.8, 0, 2.3), 'orange', {'sans': ''}), ('box', (.4, .4, 1.1), (.9, -.8, 0), 'jaune')]
  + [('tube', (.9 + i * .22, -.8, 1.0 + i * .4), (1.1 + i * .22, -.8, 1.4 + i * .4), .07, 'rouge' if i % 2 else 'blanc_sale', 4) for i in range(5)])

if __name__ == '__main__':
    q.fabriquer()
