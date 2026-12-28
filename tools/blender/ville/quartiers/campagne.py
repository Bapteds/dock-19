"""La Campagne : fermes de pierre et de tuiles, granges rouges, motel, moulin, silo. Pièces de ferme en plus de la boîte commune."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite  # noqa: E402
from _quartier import Quartier  # noqa: E402


# --- pièces à elles ------------------------------------------------------------------------------------------------
def porte_grange(self, x, z, w, h, color='rouge_fonce', bois='blanc_sale', ouverte=False):
    """Grande porte à deux vantaux croisillonnés, dans le repère d'un mur. `ouverte` : on voit le noir du dedans."""
    self.quad(x - w / 2 - .16, z, x + w / 2 + .16, z + h + .16, -.03, bois)
    self.quad(x - w / 2, z, x + w / 2, z + h, -.045, 'noir' if ouverte else color)
    if ouverte:
        for k in (-1, 1):
            a = x + k * (w * .75 + .1)
            self.box((w / 2, .07, h), (a, -.1, z), color, sans='bd')
            self.croise(a - w / 4, z, w / 2, h, -.145, bois)
        return
    for k in (0, 1):
        self.croise(x - w / 2 + k * w / 2, z, w / 2, h, -.06, bois)


def croise(self, x, z, w, h, y, color, e=.13):
    """Cadre et diagonale d'un vantail."""
    for a, b, c, d in ((x, z, x + w, z + e), (x, z + h - e, x + w, z + h), (x, z, x + e, z + h), (x + w - e, z, x + w, z + h), (x, z + h / 2 - e / 2, x + w, z + h / 2 + e / 2)):
        self.quad(a, b, c, d, y, color)
    for z0 in (z, z + h / 2):
        self.forme([(x, z0), (x + e, z0), (x + w, z0 + h / 2 - e), (x + w, z0 + h / 2), (x + w - e, z0 + h / 2), (x, z0 + e)], y + .004, color)


def lames(self, L, z0, z1, color='bois_fonce', pas=.7, y=-.012):
    """Joints de bardage vertical sur un mur."""
    n = max(2, round(L / pas))
    for i in range(1, n):
        self.quad(L * i / n - .025, z0, L * i / n + .025, z1, y, color)


def botte(self, x, y, z=0, r=.72, l=1.25, rz=0):
    """Botte ronde couchée."""
    with self.at((x, y, z), rz):
        self.cyl(r, l, (-l / 2, 0, r * .96), 'jaune', 9, 'x', bouts='tb', dessus='laiton')


def ballots(self, x, y, z=0, nx=4, nz=3, rz=0, s=1.0):
    """Tas de ballots carrés, en gradins."""
    with self.at((x, y, z), rz):
        for k in range(nz):
            for i in range(nx - k):
                self.box((s * 1.02, s * .9, s * .62), ((i - (nx - k - 1) / 2) * s * 1.08, self.r.uniform(-.05, .05), k * s * .63), self.r.choice(['jaune', 'jaune', 'laiton']), haut='jaune', rz=self.r.uniform(-3, 3))


def lierre(self, x0, x1, z0, z1, n=7, y=-.05):
    """Lierre sur un mur, dans son repère."""
    for i in range(n):
        a, h = x0 + (x1 - x0) * (i + .5) / n, self.r.uniform(.45, 1) * (z1 - z0)
        w = (x1 - x0) / n * .62
        self.forme([(a - w, z0), (a + w, z0), (a + w * .8, z0 + h * .7), (a + w * .1, z0 + h), (a - w * .9, z0 + h * .6)], y - .012 * (i % 3), self.r.choice(['feuillage', 'vert_fonce', 'gazon']))


def planches(self, x, z, w, h, y=-.12):
    """Fenêtre condamnée."""
    self.quad(x, z, x + w, z + h, y + .03, 'noir')
    for i, a in enumerate((.1, .42, .74)):
        self.box((w * 1.3, .04, .2), (x + w / 2, y, z + h * a), ['bois', 'bois_clair', 'bois'][i], sans='d', ry=self.r.uniform(-9, 9))


def trou(self, x, y, z, r, rx=0, rz=0):
    """Trou dans un toit : noir, bordé de chevrons."""
    with self.at((x, y, z), rz, rx):
        self.tache(0, 0, r, .1, 'noir', 7, ex=1.3)
        for k in (-.55, 0, .5):
            self.box((.1, r * 1.9, .08), (k * r, 0, .11), 'bois_fonce', sans='b')


def roue(self, x, y, z, r, e, n=10, moyeu='jaune'):
    """Roue debout, essieu le long de x."""
    self.cyl(r, e, (x - e / 2, y, z), 'caoutchouc', n, 'x', bouts='')
    for s in (-1, 1):
        with self.at((x + s * e / 2, y, z), 90 * s):
            self.disque(0, 0, r, 0, 'caoutchouc', n=n)
            self.disque(0, 0, r * .52, -.02, moyeu, n=8)


def tracteur(self, caisse='rouge', moyeu='jaune'):
    self.bloc(-.42, -1.85, .75, .42, -.1, 1.45, caisse, haut='rouge_fonce', sans='')
    self.bloc(-.3, -1.93, .82, .3, -1.84, 1.38, 'gris_nuit', sans='bd')
    for k in (-.27, .27):
        self.box((.16, .05, .16), (k, -1.95, 1.12), 'phare', True, sans='bd')
    self.bloc(-.3, -1.7, .45, .3, 1.1, .8, 'gris_fonce')
    self.bloc(-.62, -.1, .75, .62, 1.35, 1.2, caisse)
    for nom, L, rep in self.mur4(-.6, -.05, .6, 1.2):   # cabine
        with rep:
            self.quad(0, 1.2, L, 2.35, 0, 'verre_ciel' if nom in ('avant', 'arriere') else 'verre_clair')
            for a in (0, L - .09):
                self.quad(a, 1.2, a + .09, 2.35, -.015, 'gris_nuit')
    self.bloc(-.74, -.2, 2.35, .74, 1.34, 2.5, caisse, sans='')
    self.tube((.3, -.7, 1.4), (.3, -.7, 2.55), .06, 'metal_fonce', 5)
    for s in (-1, 1):
        self.roue(s * .8, .75, .82, .82, .4, 11, moyeu)
        self.roue(s * .68, -1.3, .48, .48, .28, 9, moyeu)
        self.bloc(s * .8 - .24, .1, 1.62, s * .8 + .24, 1.4, 1.7, caisse, sans='b')
    self.bloc(-.5, 1.35, .55, .5, 1.75, .7, 'metal_fonce')


def vache(self, robe='blanc_sale', tache='bois_fonce', broute=False):
    self.bloc(-.34, -.75, .72, .34, .8, 1.42, robe, sans='')
    for s in (-1, 1):
        for y in (-.6, .64):
            self.bloc(s * .24 - .08, y - .08, 0, s * .24 + .08, y + .08, .75, robe, sans='bt')
        with self.at((s * .34, 0, 0), 90 * s):
            self.forme([(-.5, .95), (-.05, .85), (.12, 1.2), (-.12, 1.42), (-.55, 1.42)] if s > 0 else [(-.2, .9), (.3, .8), (.5, 1.1), (.3, 1.42), (-.1, 1.42)], -.012, tache)
    self.plat(-.2, .1, .34, .6, 1.435, tache)
    self.box((.3, .3, .16), (0, .45, .58), 'rose', sans='t')
    z = .35 if broute else 1.25
    self.tube((0, -.65, 1.15), (0, -1.0, z + .2), .19, robe, 6)
    self.bloc(-.16, -1.45, z, .16, -.9, z + .36, tache, sans='')
    self.bloc(-.14, -1.56, z + .02, .14, -1.44, z + .24, 'rose', sans='d')
    for s in (-1, 1):
        self.bloc(min(s * .16, s * .36), -1.0, z + .24, max(s * .16, s * .36), -.93, z + .34, tache, sans='')
    self.tube((0, .82, 1.35), (0, .9, .55), .03, tache, 3)


def silo_(self, x, y, r, h, n=14, bandes=5, dome=1.5, couleurs=('zinc', 'metal')):
    """Cylindre de tôle cerclé, dôme, échelle."""
    pas = h / bandes
    for i in range(bandes):
        self.anneau(r, .3 + i * pas, r, .3 + (i + 1) * pas, couleurs[i % 2], n, (x, y))
        self.anneau(r + .06, .3 + (i + 1) * pas - .1, r + .06, .3 + (i + 1) * pas + .06, 'gris_clair', n, (x, y))
        self.anneau(r + .06, .3 + (i + 1) * pas + .06, r - .05, .3 + (i + 1) * pas + .06, 'gris_clair', n, (x, y))
    self.anneau(r + .3, 0, r + .3, .3, 'beton', n, (x, y))
    self.anneau(r + .3, .3, r - .1, .3, 'beton_clair', n, (x, y))
    self.anneau(r + .1, h + .3, r * .55, h + .3 + dome * .75, 'zinc', n, (x, y))
    self.anneau(r * .55, h + .3 + dome * .75, .25, h + .3 + dome, 'metal', n, (x, y))
    self.cyl(.3, .5, (x, y, h + .2 + dome), 'rouge_fonce', 8)


def mot_courbe(self, mot, h, x, y, r, z, a0, color, neon=False, e=None):
    pas = math.degrees(h * .84 / r)
    for i, c in enumerate(mot):
        a = a0 + (i - (len(mot) - 1) / 2) * pas
        with self.at((x + r * math.sin(math.radians(a)), y - r * math.cos(math.radians(a)), z), a):
            self.texte(c, h, (0, 0, 0), color, neon, e=e, saillie=.05)


def echelle(self, x, y, z0, z1, rz=0, w=.5):
    with self.at((x, y, 0), rz):
        for k in (-w / 2, w / 2):
            self.box((.06, .06, z1 - z0), (k, 0, z0), 'gris_fonce', sans='bt')
        for i in range(round((z1 - z0) / 1.1)):
            self.quad(-w / 2, z0 + .5 + i * 1.1, w / 2, z0 + .58 + i * 1.1, -.02, 'gris_fonce')
        for i in range(round((z1 - z0) / 3.2)):   # arceaux
            z = z0 + 2.6 + i * 3.2
            self.tube((-w / 2, 0, z), (0, -.55, z), .03, 'gris_fonce', 3)
            self.tube((0, -.55, z), (w / 2, 0, z), .03, 'gris_fonce', 3)


def aile(self, L=6.4, a0=20, toile=True):
    """Quatre ailes de moulin, dans le plan xz, autour de l'origine."""
    for i in range(4):
        with self.at((0, 0, 0), 0, 0, a0 + 90 * i):
            self.box((.16, .14, L), (0, 0, .2), 'bois_fonce', sans='b')
            if toile and i != 2:
                for s in (0, 1):
                    with self.at((0, 0, 0), 180 * s):
                        self.quad(-.05 if s else .05, 1.4, -1.15 if s else 1.15, L, -.02, 'tissu_beige') if not s else self.quad(-1.15, 1.4, -.05, L, -.02, 'crepi')
            for k in range(6):
                z = 1.4 + k * (L - 1.5) / 5
                self.box((1.3, .07, .07), (.6, -.05, z), 'bois', sans='')
            self.box((.07, .07, L - 1.4), (1.2, -.05, 1.4), 'bois', sans='')


def charpente(self, x0, y0, x1, y1, h, n=3, color='bois_fonce'):
    """Poteaux d'un hangar ouvert."""
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        for y in (y0, y1):
            self.box((.24, .24, h), (x, y, 0), color, sans='bt')
            self.tube((x, y, h - 1), (x, y + (.9 if y == y0 else -.9), h - .05), .07, color, 4)
        self.box((.2, y1 - y0, .22), (x, (y0 + y1) / 2, h - .22), color, sans='')


def epouvantail(self):
    self.box((.1, .1, 1.9), (0, 0, 0), 'bois_fonce', sans='b')
    self.box((1.7, .1, .1), (0, 0, 1.3), 'bois', sans='')
    self.box((.56, .3, .75), (0, 0, .75), 'bleu_fonce', sans='')
    for s in (-1, 1):
        self.box((.5, .22, .22), (s * .52, 0, 1.24), 'bleu_fonce', sans='')
        self.box((.2, .12, .12), (s * .86, 0, 1.28), 'jaune', sans='')
    self.boule((0, 0, 1.72), .24, 'tissu_beige')
    self.cyl(.42, .05, (0, 0, 1.86), 'bois', 9, bouts='tb')
    self.cyl(.24, .26, (0, 0, 1.9), 'bois', 8, r2=.18)
    self.box((.6, .06, .06), (.0, -.17, 1.42), 'rouge', sans='')


def puits(self):
    self.cyl(.95, .85, (0, 0, 0), 'pierre', 10, bouts='')
    self.anneau(1.02, .85, 1.02, .97, 'beton_clair', 10)
    self.anneau(1.02, .97, .68, .97, 'beton_clair', 10)
    self.anneau(.68, .97, .68, .5, 'gris', 10)
    self.cyl(.68, .02, (0, 0, .5), 'noir', 10)
    for s in (-1, 1):
        self.box((.14, .14, 2.0), (s * .92, 0, .2), 'bois', sans='bt')
    self.tube((-.9, 0, 1.75), (.9, 0, 1.75), .09, 'bois_clair', 6)
    self.box((.26, .26, .3), (0, 0, 1.15), 'bois_clair', haut='noir')
    self.tube((0, 0, 1.45), (0, 0, 1.75), .02, 'noir', 3)
    self.deux_pans(-.95, -.7, .95, .7, 2.05, .6, 'x', .2, .2, 'tuiles', None, 3, 'bois', pignon='.')


def enseigne_motel(self):
    """Grande flèche lumineuse au bord de la route, deux faces."""
    for x in (-1.3, 1.1):
        self.box((.26, .26, 8.6), (x, 0, 0), 'petrole', sans='b')
    self.bloc(-2.3, -.24, 5.7, 1.7, .24, 7.9, 'rouge_fonce', sans='')
    self.bloc(-2.0, -.2, 4.2, 1.4, .2, 5.3, 'blanc_sale', sans='')
    self.bloc(-1.7, -.16, 3.2, .9, .16, 3.8, 'petrole', sans='')
    for s in (0, 1):
        with self.at((-.3, 0, 0), 180 * s):
            self.texte('MOTEL', .95, (0, -.24, 6.3), 'neon_rose', True, saillie=.1)
            for z in (5.85, 7.7):
                self.quad(-1.85, z, 1.85, z + .07, -.27, 'neon_or', True)
            self.texte('LUNA', .62, (0, -.2, 4.45), 'rouge_fonce', saillie=.03)
            self.quad(-1.1, 3.42, 1.1, 3.56, -.19, 'neon_menthe', True)
    # Croissant de lune en haut.
    for s in (0, 1):
        with self.at((-.1, 0, 0), 180 * s):
            k = 1 if s == 0 else -1
            P = [(math.cos(math.radians(a)) * .75, math.sin(math.radians(a)) * .75) for a in range(60, 301, 60)]
            Q = [(math.cos(math.radians(a)) * .62 + .3, math.sin(math.radians(a)) * .62) for a in range(60, 301, 60)]
            for (a, b), (c, d) in zip(zip(P, P[1:]), zip(Q, Q[1:])):
                pts = [(a[0] * k, a[1]), (b[0] * k, b[1]), (d[0] * k, d[1]), (c[0] * k, c[1])]
                self.forme([(x, 8.75 + z) for x, z in (pts if k > 0 else pts[::-1])], -.12, 'neon_or', True)
    self.bloc(-1.5, -.6, 0, 1.3, .6, .35, 'pierre', haut='feuillage')


def serre(self, L=9.0, l=5.0):
    """Serre tunnel : verre, rangs de légumes en ombre, porte."""
    self.bloc(-l / 2, -L / 2, 0, l / 2, L / 2, .3, 'pierre', sans='bt')
    self.berceau(-l / 2, -L / 2, l / 2, L / 2, .3, 2.3, 6, mur='verre_clair', verre=True, allume=0)
    for s in (0, 1):
        with self.at((0, 0, 0), 180 * s):
            for a in range(1, 6):
                t = math.pi * a / 6
                self.quad(math.cos(t) * l / 2 - .04, .3, math.cos(t) * l / 2 + .04, .3 + 2.3 * math.sin(t), -L / 2 - .02, 'blanc_sale')
            self.quad(-.5, .1, .5, 2.15, -L / 2 - .04, 'verre_ciel')
            for a in (-.55, .47):
                self.quad(a, .1, a + .08, 2.2, -L / 2 - .06, 'blanc_sale')
            self.quad(-l * .42, .3, -.6, .8, -L / 2 - .03, 'feuillage')


def abreuvoir(self):
    self.bloc(-1.1, -.4, 0, 1.1, .4, .6, 'beton_clair', sans='bt')
    self.bloc(-1.1, -.4, .6, 1.1, .4, .601, 'beton_clair', sans='bfdgr')
    self.plat(-.95, -.27, .95, .27, .615, 'eau')
    self.box((.1, .1, 1.2), (.0, .5, 0), 'metal_fonce', sans='b')
    self.tube((0, .5, 1.1), (0, .1, 1.05), .05, 'metal_fonce', 4)


def tas(self, r=2.6, h=2.0, color='pierre', c2='crepi'):
    """Tas de gravier à facettes, avec quelques blocs."""
    n = 11
    P = [(math.cos(2 * math.pi * i / n) * r * self.r.uniform(.88, 1), math.sin(2 * math.pi * i / n) * r * self.r.uniform(.88, 1), 0) for i in range(n)]
    M = [(p[0] * .52 + self.r.uniform(-.15, .15), p[1] * .52 + self.r.uniform(-.15, .15), h * self.r.uniform(.55, .7)) for p in P]
    for i in range(n):
        j = (i + 1) % n
        self.face([P[i], P[j], M[j], M[i]], color if i % 3 else c2)
        self.face([M[i], M[j], (.1, -.1, h)], c2 if i % 4 == 0 else color)
    for i in range(5):
        a = i * 1.3
        self.box((.5, .4, .35), (math.cos(a) * r * .8, math.sin(a) * r * .8, 0), c2, rz=i * 37)


def bloc_pierre(self):
    for s, p, rz in (((1.9, 1.2, 1.1), (0, 0, 0), 6), ((1.3, 1.1, .8), (.15, .05, 1.1), -14)):
        self.box(s, p, 'pierre', haut='creme', rz=rz)
        with self.at(p, rz):
            for i in range(3):
                self.quad(-s[0] / 2 + .2 + i * .45, .15, -s[0] / 2 + .25 + i * .45, s[2] - .1, -s[1] / 2 - .012, 'crepi')


for f in (porte_grange, croise, lames, botte, ballots, lierre, planches, trou, roue, tracteur, vache, silo_, mot_courbe, echelle, aile, charpente, epouvantail, puits, enseigne_motel, serre, abreuvoir, tas, bloc_pierre):
    setattr(Boite, f.__name__, f)

q = Quartier('campagne')
SIMPLE = dict(eco=True)
DOS = dict(style_arriere=SIMPLE, style_droite=SIMPLE, style_gauche=SIMPLE)

# --- fermes : 18 x 7 x 10 -----------------------------------------------------------------------------------------
q.batiment(
    'campagne_ferme_a', remplace='bloc_ferme', graine=11, sol='gazon', note='Longère de pierre, toit de tuiles, étable de bois accolée et plus basse.',
    volumes=[
        dict(plan=(-8.3, -3.7, 2.6, 3.5), rez=2.75, etages=2, etage=.8, mur='pierre', socle='beton', hsocle=.4, attique=.1, bandeaux=None, usure=3, taches=('crepi', 'tissu_beige'),
             facades=dict(avant=['f P f f', '.'], droite=['.', '.'], gauche=['f f', '.'], arriere=['f . S f', '.'], **DOS), style=dict(volets='vert_fonce', porte='vert_fonce', tour='blanc_sale'),
             toit=('deux_pans', dict(f=2.9, axe='x', matiere='tuiles', n=6, pignon='f', velux=[(0, 2.4, .4)])), sur=dict(avant=[('lierre', .3, 2.2, .1, 3.1, 5)])),
        dict(plan=(2.6, -2.9, 8.3, 3.1), rez=3.0, etages=1, mur='bois', socle='pierre', hsocle=.7, attique=.1, descentes=False, facades=dict(droite='o o', arriere='o .'),
             toit=('deux_pans', dict(f=1.7, axe='x', matiere='tole', couleurs=('rouille', 'tuile'), mur='bois', pignon='.')),
             sur=dict(avant=[('lames', 5.7, .7, 3.1), ('porte_grange', 2.9, .05, 2.8, 2.5, 'bois_fonce', 'bois_clair', True)])),
    ],
    pieces=[('souche', -5.6, .5, 5.7, 1.0, .6, 1.5, 'brique'), ('antenne', (.4, .3, 6.5), .9, 20), ('ballots', 7.0, -4.05, .05, 2, 2, 0, .8), ('tonneau', (3.2, -3.7, .05)), ('bac', -7.2, -4.2, 1.6, .5, .05),
            ('allee', -5.6, -4.9, -4.4, -3.7, 'pierre')])

q.batiment(
    'campagne_ferme_b', remplace='bloc_ferme', graine=23, sol='gazon', note="Ferme en équerre : corps de logis crépi à étage, aile d'ardoise, préau.",
    volumes=[
        dict(plan=(-8.3, -4.2, -1.4, 4.2), rez=2.8, etages=2, etage=1.3, mur='creme', socle='pierre', hsocle=.5, attique=.1, bandeaux=None, usure=2, taches=('pierre', 'crepi'),
             facades=dict(avant=['P f', '.'], droite=['f . .', '.'], gauche=['f f f', '.'], arriere=['f o', '.'], **DOS), style=dict(volets='rouge_fonce', porte='rouge_fonce', tour='blanc_sale'),
             toit=('deux_pans', dict(f=2.7, axe='y', matiere='tuiles', couleurs=('ardoise', 'gris_fonce'), n=6, pignon='f'))),
        dict(plan=(-1.4, .2, 8.3, 4.2), rez=2.9, etages=1, mur='creme', socle='pierre', hsocle=.5, attique=.1, usure=1, taches=('pierre',), descentes=False,
             facades=dict(avant='. S f G', droite='f', arriere='o . o .', **DOS), style=dict(garage='rouge_fonce', volets='rouge_fonce'),
             toit=('deux_pans', dict(f=1.6, axe='x', matiere='tuiles', couleurs=('ardoise', 'gris_fonce'), n=4, pignon='.'))),
    ],
    pieces=[('souche', -6.2, 1.6, 5.4, .9, .6, 1.7, 'brique'), ('parabole', (-2.4, -4.3, 4.2), 25), ('allee', -.9, -4.6, 8.4, .1, 'pierre'), ('tonneau', (.2, -.4, .07)), ('ballots', 2.6, -3.9, .07, 3, 2, 8, .8), ('bac', -4.0, -4.6, 1.6, .5, .05), ('arbuste', 7.6, -3.9, .07, 2.2)])

q.batiment(
    'campagne_grange_a', remplace='bloc_ferme', graine=5, sol='bois_clair', note='Grande grange rouge à portes blanches, toit de tôle, foin à la porte du grenier.',
    volumes=[dict(plan=(-8.3, -4.1, 8.3, 4.1), rez=3.6, etages=1, mur='rouge_fonce', socle='pierre', hsocle=.45, attique=.1, facades=dict(gauche='. S .', droite='.', arriere='N . N', **DOS), style=dict(tour='blanc_sale'), usure=0,
                  toit=('deux_pans', dict(f=3.0, axe='x', matiere='tole', couleurs=('rouille', 'tuile'), mur='rouge_fonce', bois='blanc_sale', pignon='.')),
                  sur=dict(avant=[('lames', 16.6, .45, 3.7, 'brique_fonce', 1.0), ('porte_grange', 4.6, .05, 3.4, 3.0), ('porte_grange', 11.6, .05, 3.4, 3.0, 'brique_fonce', 'blanc_sale', True)],
                           droite=[('lames', 8.2, .45, 3.7, 'brique_fonce', 1.0), ('porte_grange', 4.1, 3.9, 1.5, 1.6, 'jaune')], gauche=[('porte_grange', 4.1, 3.9, 1.5, 1.6, 'brique_fonce')]))],
    pieces=[('lanterneau', (-3.4, 0, 6.6), 1.0, 1.0, .5), ('lanterneau', (3.4, 0, 6.6), 1.0, 1.0, .5), ('botte', 7.4, -4.35, .05, .6, 1.1, 0), ('palette_bois', (-.2, -4.4, .05), 4)])

# --- maisons : 10 x 6,5 x 9 ------------------------------------------------------------------------------------------
q.batiment(
    'campagne_maison_a', remplace='bloc_maison', graine=8, sol='gazon', note='Petite maison de pierre, porche de bois, cheminée sur le pignon.',
    volumes=[dict(plan=(-4.4, -2.6, 4.3, 3.6), rez=2.75, etages=2, etage=.7, mur='pierre', socle='beton', hsocle=.4, attique=.1, bandeaux=None, usure=2, taches=('crepi', 'tissu_beige'),
                  facades=dict(avant=['f P f', '.'], droite=['f .', '.'], gauche=['. f', '.'], arriere=['S . f', '.'], **DOS), style=dict(volets='volet_bleu', porte='bois', tour='blanc_sale'),
                  toit=('deux_pans', dict(f=2.6, axe='x', matiere='tuiles', n=6, pignon='f', velux=[(1, 1.4, .45)])))],
    pieces=[('souche', 3.7, .5, 5.0, .6, .9, 1.2, 'brique', 1), ('pergola', -2.2, -4.2, 2.2, -2.9, .05, 2.3), ('allee', -2.4, -4.4, 2.4, -2.6, 'bois_clair'), ('bac', 3.4, -3.1, 1.4, .5, .05, 'bois'), ('ballots', -3.9, 4.05, .05, 2, 2, 0, .7)])

q.batiment(
    'campagne_maison_b', remplace='bloc_maison', graine=17, sol='gazon', note='Maison crépie à étage, pan de bois au premier, appentis à bois.',
    volumes=[
        dict(plan=(-4.4, -3.2, 1.8, 3.6), rez=2.8, etages=2, etage=1.4, mur='creme', socle='pierre', hsocle=.5, attique=.1, bandeaux=None, colombages='bois_fonce', usure=1, taches=('pierre',),
             facades=dict(avant=['P f', '.'], droite=['f .', '.'], gauche=['f f', '.'], arriere=['F f', '.'], **DOS), style=dict(porte='vert_fonce', tour='bois_fonce', marquise='tuile_claire'),
             toit=('deux_pans', dict(f=2.0, axe='y', matiere='tuiles', n=5, pignon='f'))),
        dict(plan=(1.8, -1.4, 4.4, 3.4), rez=2.3, etages=1, mur='bois', socle='pierre', hsocle=.3, attique=.05, descentes=False, facades=dict(droite='o', arriere='.'), toit=('monopente', dict(f=.7, matiere='tole', couleurs=('rouille', 'tuile'), mur='bois', debord=.2)), sur=dict(avant=[('porte_grange', 1.3, .05, 1.7, 2.0, 'bois_fonce', 'bois_clair')])),
    ],
    pieces=[('souche', -3.0, 1.6, 5.3, .8, .6, 1.4, 'brique', 1), ('table_jardin', 3.4, -3.0, 20, .05), ('allee', -3.4, -4.4, -2.3, -3.2, 'pierre', .5), ('buisson', (.6, -3.7, .05), .45, .6), ('buisson', (1.5, -3.8, .05), .38, .5, 'vert')])

q.batiment(
    'campagne_abandon', remplace=None, taille=(10, 6.5, 9), graine=31, sol='gazon', note='Maison abandonnée : fenêtres condamnées, toit crevé, lierre. Sans lumière.',
    volumes=[dict(plan=(-4.4, -3.0, 4.3, 3.6), rez=2.8, etages=2, etage=.8, mur='crepi', socle='pierre', hsocle=.45, attique=.1, bandeaux=None, usure=3, taches=('brique', 'pierre', 'brique'), descentes=False,
                  facades=dict(droite=['. S', '.']), style=dict(tour='beton'),
                  toit=('deux_pans', dict(f=2.6, axe='x', matiere='tuiles', couleurs=('tuile', 'bois_fonce'), n=6, mur='crepi', pignon='.')),
                  sur=dict(avant=[('planches', 1.0, .85, 1.2, 1.4), ('planches', 6.2, .85, 1.2, 1.4), ('quad', 3.6, .05, 4.7, 2.25, -.03, 'noir'), ('box', (1.0, .06, 2.1), (3.75, -.35, .05), 'bois_fonce', {'rz': 62, 'sans': 'b'}), ('lierre', 6.0, 8.6, .1, 3.6, 7)],
                           gauche=[('planches', 2.4, .85, 1.2, 1.4), ('lierre', .2, 2.6, .1, 5.0, 6)], arriere=[('planches', 2.0, .85, 1.2, 1.4), ('planches', 5.6, .85, 1.2, 1.4), ('lierre', 3.4, 5.4, .1, 3.3, 5)]))],
    pieces=[('trou', 1.7, -1.35, 5.5, .95, 38.5), ('trou', -2.6, 1.7, 5.42, .7, -38.5), ('souche', -2.9, .4, 5.8, .9, .6, 1.2, 'brique_fonce', 0), ('box', (1.6, .12, .06), (2.6, -3.9, .05), 'bois', {'rz': 24}), ('box', (1.3, .12, .06), (1.7, -4.1, .05), 'bois_fonce', {'rz': -12}),
            ('buisson', (-3.6, -3.7, .05), .6, .8), ('buisson', (3.9, 4.0, .05), .55, .8, 'gazon'), ('buisson', (-1.2, -3.9, .05), .4, .5, 'gazon')])

# --- lieux ---------------------------------------------------------------------------------------------------------
q.batiment(
    'campagne_motel', taille=(30, 5, 10), graine=41, sol='trottoir', note='Motel LUNA : dix chambres de plain-pied sous une galerie, réception vitrée au bout, café.',
    volumes=[
        dict(plan=(-14.3, -2.4, 7.6, 4.3), rez=3.1, etages=1, mur='creme', socle='rouge_fonce', hsocle=.5, attique=.3, bandeaux=None, usure=2, facades=dict(avant='P1 f1 f1 P1 P1 f1 f1 P1 P1 f1 f1 P1', gauche='. f', arriere='o . o . o . o', style_avant=SIMPLE, **DOS),
             style=dict(porte='petrole', tour='blanc_sale', clair=.3), toit=('deux_pans', dict(f=1.3, axe='x', matiere='tuiles', n=4, debord=.5, pignon='.', mur='creme'))),
        dict(plan=(7.6, -4.2, 14.3, 4.2), rez=3.7, etages=1, mur='blanc_sale', socle='rouge_fonce', hsocle=.5, attique=.6, usure=0, facades=dict(avant='V1.6 v1', droite='V V .', arriere='S .', **DOS), style=dict(tour='petrole', boutique='petrole'),
             toit=('terrasse', dict(creux=.4, sol='gravier', couv='petrole')), sur=dict(avant=[('enseigne', .6, 6.1, 3.45, 'RECEPTION', .62, 'petrole', 'blanc_sale')]), dessus=[('clim', (2.4 + 8, 2.2, 0), 0), ('technique', 11.5, -1.0, 0, 2.2, 1.6, .9)]),
    ],
    pieces=[('box', (22.2, 1.9, .14), (-3.3, -3.4, 2.75), 'petrole', {'sans': ''}), *[('box', (.14, .14, 2.7), (-14.0 + 3.05 * i, -4.2, .05), 'blanc_sale', {'sans': 'bt'}) for i in range(8)],
            ('box', (.9, .75, 1.75), (6.7, -3.0, .05), 'rouge', {'sans': 'bd'}), ('quad', 6.35, .75, 7.05, 1.65, -3.4, 'neon_cyan', True), ('bac', 13.0, -4.7, 1.8, .5, .05), ('bac', 8.6, -4.7, 1.4, .5, .05)])

q.batiment(
    'campagne_silo', taille=(12, 26, 10), repere=True, graine=3, sol='beton', note='Le silo : deux cylindres de tôle, élévateur, passerelle, feu rouge. Repère de la campagne.',
    volumes=[dict(plan=(-5.4, -4.2, -.6, -.6), rez=3.2, etages=1, mur='blanc_sale', socle='beton', facades=dict(avant='G', gauche='f'), style=dict(garage='vert_fonce'), toit=('monopente', dict(f=.8, mur='blanc_sale')))],
    pieces=[('silo_', 1.6, .4, 3.7, 19.4, 14, 5, 2.0), ('silo_', -3.6, 2.6, 1.95, 13.2, 10, 3, 1.2, ('blanc_sale', 'zinc')),
            ('anneau', 3.74, 15.2, 3.74, 17.6, 'vert_fonce', 14, (1.6, .4)), ('mot_courbe', 'VERNET', 1.5, 1.6, .4, 3.76, 15.65, 36, 'blanc_sale'),
            ('box', (1.0, 1.0, 23.2), (-1.7, .6, .05), 'gris_clair', {'haut': 'metal'}), ('box', (1.6, 1.6, 1.5), (-1.7, .6, 23.2), 'rouge_fonce', {'sans': ''}),
            ('tube', (-1.5, .6, 24.0), (1.5, .4, 21.9), .22, 'gris_clair', 6), ('tube', (-1.9, .8, 23.6), (-3.5, 2.5, 14.8), .2, 'gris_clair', 6), ('echelle', 1.1, -3.38, .3, 19.6, -8),
            ('mat', -1.7, .6, 24.6, 1.1), ('garde_corps', [(-5.6, -4.7), (-5.6, -.4)], .05), ('tuyau', (5.2, 3.4, .05), 2.2, .4, 'zinc')],
    loin=[('cyl', 3.7, 21, (1.6, .4, 0), 'zinc', 8), ('cyl', 1.95, 14.4, (-3.6, 2.6, 0), 'blanc_sale', 7), ('box', (1.0, 1.0, 24.6), (-1.7, .6, 0), 'gris_clair'), ('box', (.3, .3, .4), (-1.7, .6, 25.6), 'neon_rouge', True)])

q.batiment(
    'campagne_moulin', taille=(9, 14, 9), graine=7, sol='gazon', note='Le vieux moulin : tour de pierre, calotte de bois, ailes arrêtées dont une sans toile.',
    pieces=[('cyl', 3.3, 8.2, (0, .5, .05), 'pierre', 12, {'r2': 2.5, 'bouts': ''}), ('anneau', 3.42, .05, 3.36, .7, 'beton', 12, (0, .5)), ('anneau', 2.62, 8.05, 2.62, 8.35, 'bois_fonce', 12, (0, .5)), ('fleche', 0, .5, 8.3, 2.75, 2.6, 10, 'ardoises', ('bois', 'bois_fonce'), 'metal_fonce'),
            ('box', (1.3, .5, 2.3), (0, -2.62, .05), 'bois_fonce', {'sans': 'bd'}), ('box', (1.7, .7, .2), (0, -2.65, 2.35), 'beton_clair', {'sans': 'd'}), ('box', (.8, .4, 1.0), (0, -2.3, 5.0), 'noir', {'sans': 'bd'}), ('box', (1.0, .5, .12), (0, -2.35, 4.88), 'beton_clair'),
            ('box', (.4, 2.4, .4), (0, -2.6, 8.7), 'bois_fonce'), ('ailes_pose',), ('box', (1.6, 1.6, .22), (2.7, -3.2, .05), 'pierre', {'rz': 20}), ('cyl', .75, .28, (-2.9, -3.3, .05), 'beton_clair', 10), ('buisson', (3.0, 3.5, .05), .6, .8), ('buisson', (-3.3, 3.0, .05), .5, .7, 'vert_fonce'), ('dalle', .1, .1)],
    loin=[('cyl', 3.3, 8.2, (0, .5, 0), 'pierre', 8, {'r2': 2.5, 'bouts': ''}), ('cyl', 2.75, 2.6, (0, .5, 8.2), 'bois', 8, {'r2': 0}), ('ailes_pose', False)])


def ailes_pose(self, pres=True):
    with self.at((0, -3.75, 8.9)):
        if pres:
            self.aile(4.9, 24)
        else:
            for i in range(4):
                with self.at((0, 0, 0), 0, 0, 24 + 90 * i):
                    self.quad(-.1, .3, 1.2, 4.9, 0, 'bois')


Boite.ailes_pose = ailes_pose

q.batiment(
    'campagne_foin', taille=(14, 6, 9), graine=12, sol='beton', tris=1200, note='Hangar à foin ouvert sur quatre côtés, bottes empilées, toit de tôle.',
    pieces=[('charpente', -6.2, -3.7, 6.2, 3.7, 4.2, 3), ('deux_pans', -6.4, -3.9, 6.4, 3.9, 4.2, 1.6, 'x', .3, .3, 'tole', ('zinc', 'metal'), 8, 'bois', {'pignon': '.'}),
            *[('botte', x, y, .05 + z, .78, 1.5, 90) for x, y, z in [(-5, -.6, 0), (-3.4, -.6, 0), (-1.8, -.6, 0), (-.2, -.6, 0), (-4.2, -.6, 1.35), (-2.6, -.6, 1.35), (-1.0, -.6, 1.35), (-3.4, -.6, 2.7)]],
            ('ballots', 4.2, 2.4, .05, 3, 4, 0, 1.0)],
    loin=[('box', (12.4, 7.4, 3.4), (0, 0, 0), 'jaune'), ('deux_pans', -6.4, -3.9, 6.4, 3.9, 4.2, 1.6, 'x', .3, .3, 'tole', ('zinc', 'metal'), 8, 'bois')])

# --- accessoires -------------------------------------------------------------------------------------------------------
A = q.accessoire
A('campagne_tracteur', (2.05, 2.6, 3.75), 'haute', pieces=[('tracteur',)], note='Tracteur rouge, avant vers +Z.')
A('campagne_vache', (.75, 1.65, 2.5), 'basse', cases=(1, 2), pieces=[('vache',)], note='Vache qui regarde, tête vers +Z.')
A('campagne_vache_broute', (.75, 1.5, 2.5), 'basse', cases=(1, 2), pieces=[('vache', 'bois', 'blanc_sale', True)], note='Vache rousse qui broute.')
A('campagne_serre', (5.1, 2.7, 9.2), 'haute', pieces=[('serre',)], graine=2, note='Serre tunnel vitrée, portes aux deux bouts.')
A('campagne_bottes', (3.4, 2.8, 1.5), 'haute', pieces=[('botte', -.8, 0, 0, .74, 1.4, 90), ('botte', .8, 0, 0, .74, 1.4, 90), ('botte', 0, 0, 1.3, .74, 1.4, 90)], note='Trois bottes rondes empilées.')
A('campagne_puits', (2.5, 2.9, 2.1), 'basse', pieces=[('puits',)], note='Puits couvert de tuiles.')
A('campagne_epouvantail', (1.95, 2.2, .85), 'aucune', cases=(1, 1), pieces=[('epouvantail',)], note='Épouvantail en chapeau.')
A('campagne_abreuvoir', (2.25, 1.25, 1.0), 'basse', pieces=[('abreuvoir',)], note='Abreuvoir de béton et sa pompe.')
A('campagne_enseigne_motel', (4.1, 9.6, 1.25), 'haute', cases=(3, 1), pieces=[('enseigne_motel',)], note='Grande enseigne lumineuse MOTEL LUNA, deux faces.')
A('campagne_tas', (5.3, 2.1, 5.3), 'haute', pieces=[('tas',)], graine=4, note='Tas de gravier.')
A('campagne_blocs', (2.1, 2.0, 1.5), 'haute', pieces=[('bloc_pierre',)], note='Blocs de pierre taillée, empilés.')

if __name__ == '__main__':
    q.fabriquer()
