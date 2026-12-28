"""Le Bois et la colline : cabanes de rondins, auberge, tour de guet, carrière. Bois sombre, ardoise et mousse."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite, lettre  # noqa: E402
from _quartier import Quartier  # noqa: E402


@lettre('p', 'petite porte de cabane', lambda x0, x1, z, h, s: [((x0 + x1) / 2 - .48, z + .1, .96, min(1.95, h - .2), .1)])
def p_cabane(self, x0, x1, z, h, s):
    c, hh = (x0 + x1) / 2, min(1.95, h - .2)
    self.quad(c - .48, z + .1, c + .48, z + .1 + hh, .1, s['porte'])
    self.quad(c - .28, z + 1.15, c + .28, z + hh - .15, .08, 'fenetre_chaude', True)
    for k in (-1, 1):
        self.quad(c + k * .54 - .06, z + .1, c + k * .54 + .06, z + .2 + hh, -.03, s['tour'])
    self.quad(c - .6, z + .1 + hh, c + .6, z + .2 + hh, -.035, s['tour'])
    self.box((1.3, .5, .12), (c, -.25, z), 'bois', sans='bd')



def rondins(self, L, z0, z1, a='bois_fonce', pas=.36, y=-.02):
    """Joints de rondins couchés, bouts qui dépassent aux coins."""
    n = max(2, round((z1 - z0) / pas))
    for i in range(1, n):
        z = z0 + (z1 - z0) * i / n
        self.quad(0, z - .03, L, z + .03, y, a)
    for i in range(0, n, 2):
        z = z0 + (z1 - z0) * (i + .5) / n
        self.box((.3, .2, pas * .8), (-.05, .1, z - pas * .4), 'bois_clair', sans='bd')


def mousse(self, x, y, z, r, rx=0, rz=0, color='gazon'):
    """Plaque de mousse sur un toit."""
    with self.at((x, y, z), rz, rx):
        self.tache(0, 0, r, .1, color, 7, ex=1.7)


def table_pique(self, x=0, y=0, rz=0):
    with self.at((x, y, 0), rz):
        self.box((1.9, .8, .08), (0, 0, .72), 'bois_clair')
        for s in (-1, 1):
            self.box((1.9, .3, .07), (0, s * .75, .42), 'bois')
            self.box((.1, 1.7, .08), (s * .65, 0, .36), 'bois_fonce')
            self.tube((s * .65, -.5, 0), (s * .65, .3, .74), .05, 'bois_fonce', 4)
            self.tube((s * .65, .5, 0), (s * .65, -.3, .74), .05, 'bois_fonce', 4)


def tas_rondins(self, n=5, l=2.6, r=.24):
    for k in range(4):
        for i in range(n - k):
            self.cyl(r, l + self.r.uniform(-.2, .2), (-l / 2, (i - (n - k - 1) / 2) * r * 2.05, r + k * r * 1.75), 'bois' if (i + k) % 3 else 'bois_fonce', 7, 'x', bouts='tb', dessus='bois_clair')
    for x in (-l * .32, l * .32):
        for s in (-1, 1):
            self.box((.1, .1, 1.1), (x, s * (n * r + .1), 0), 'bois_fonce', sans='b')


def feu(self):
    for i in range(8):
        a = i * math.pi / 4
        self.box((.3, .24, .2), (math.cos(a) * .62, math.sin(a) * .62, 0), 'gris' if i % 2 else 'beton_clair', rz=i * 45)
    for i in range(3):
        self.tube((math.cos(i * 2.1) * .42, math.sin(i * 2.1) * .42, .05), (-math.cos(i * 2.1) * .1, -math.sin(i * 2.1) * .1, .4), .07, 'bois_fonce', 5)
    for i, (r, h, c) in enumerate(((.24, .55, 'neon_orange'), (.13, .78, 'neon_or'))):
        self.cyl(r, h, (0, 0, .08), c, 5, r2=0, bouts='', neon=True)
    for a in (20, 140, 260):
        with self.at((0, 0, 0), a):
            self.cyl(.2, 1.5, (-.75, -1.55, .2), 'bois', 6, 'x', bouts='tb', dessus='bois_clair')


def avion(self):
    """Petit avion tombé il y a longtemps : une aile arrachée, la queue en l'air, du lierre."""
    with self.at((0, 0, 1.0), 0, 8):
        P = [(-3.6, .3, .1), (-3.0, .62, .0), (-1.2, .72, .0), (.6, .66, .05), (3.4, .24, .3)]   # y, rayon, z
        for (y0, r0, z0), (y1, r1, z1) in zip(P, P[1:]):
            for i in range(8):
                a, c = (i + .5) * math.pi / 4, (i + 1.5) * math.pi / 4
                col = 'blanc_sale' if i in (1, 2, 5, 6) else ('rouge_fonce' if i in (0, 3, 4, 7) else 'gris_clair')
                self.face([(math.cos(a) * r0, y0, z0 + math.sin(a) * r0), (math.cos(a) * r1, y1, z1 + math.sin(a) * r1), (math.cos(c) * r1, y1, z1 + math.sin(c) * r1), (math.cos(c) * r0, y0, z0 + math.sin(c) * r0)][::-1], col)
        self.cyl(.3, .16, (0, -3.62, .1), 'gris_fonce', 8, 'y', bouts='tb')
        for a in (70, 250):
            with self.at((0, -3.74, .1), 0, 0, a):
                self.box((.2, .06, .85), (0, 0, 0), 'metal_fonce', sans='')
        self.bloc(-.5, -1.5, .5, .5, .1, 1.05, 'verre_clair', haut='blanc_sale', sans='b')
        self.box((3.9, 1.15, .13), (-2.4, -.7, .55), 'blanc_sale', sans='', ry=-5)
        self.box((.7, 1.17, .14), (-3.9, -.7, .66), 'rouge_fonce', sans='', ry=-5)
        self.box((2.0, .6, .08), (0, 3.0, .45), 'blanc_sale', sans='')
        self.face([(.04, 2.5, .5), (.04, 3.5, .5), (.04, 3.6, 1.55), (.04, 3.1, 1.55)], 'rouge_fonce')
        self.face([(-.04, 3.5, .5), (-.04, 2.5, .5), (-.04, 3.1, 1.55), (-.04, 3.6, 1.55)], 'rouge_fonce')
    self.box((3.2, 1.1, .13), (3.0, .9, .12), 'blanc_sale', sans='', rz=38, ry=6)   # l'aile arrachée
    self.pneu((1.6, -2.6, 0), 'z', .3, .18, 7)
    for x, y, r in ((-1.0, .6, .55), (.9, 1.7, .6), (-.8, 2.6, .45), (1.1, -3.1, .4)):
        self.buisson((x, y, 0), r, r * 1.3, 'feuillage' if x < 0 else 'vert_fonce')


def longue_vue(self):
    self.cyl(.24, .12, (0, 0, 0), 'gris_fonce', 8)
    self.cyl(.07, 1.05, (0, 0, .1), 'petrole', 6)
    self.box((.26, .3, .26), (0, 0, 1.1), 'petrole', sans='')
    with self.at((0, 0, 1.4), 0, -8):
        self.tube((0, .3, 0), (0, -.5, 0), .11, 'laiton', 7, bouts=True)


def panneau_sentier(self):
    self.box((.16, .16, 2.2), (0, 0, 0), 'bois_fonce', haut='bois_clair')
    for z, s, c in ((1.75, 1, 'bois_clair'), (1.35, -1, 'bois'), (.95, 1, 'bois_clair')):
        a, b, p = (-.15, .85, 1.1) if s > 0 else (-.85, .15, -1.1)
        self.box((b - a, .06, .26), ((a + b) / 2, -.12, z), c, sans='')
        self.quad(a + .14, z + .11, b - .14, z + .15, -.16, 'blanc_sale')


def concasseur(self):
    """Trémie, tapis roulant sur chevalets, cabine."""
    for x in (-3.6, -1.6):
        for y in (-1.0, 1.2):
            self.box((.22, .22, 3.0), (x, y, .05), 'metal_fonce', sans='bt')
    self.face([(-4.2, -1.6, 4.7), (-1.0, -1.6, 4.7), (-1.9, -.8, 3.0), (-3.3, -.8, 3.0)][::-1], 'jaune')
    self.face([(-1.0, 1.8, 4.7), (-4.2, 1.8, 4.7), (-3.3, .9, 3.0), (-1.9, .9, 3.0)][::-1], 'jaune')
    self.face([(-1.0, -1.6, 4.7), (-1.0, 1.8, 4.7), (-1.9, .9, 3.0), (-1.9, -.8, 3.0)][::-1], 'laiton')
    self.face([(-4.2, 1.8, 4.7), (-4.2, -1.6, 4.7), (-3.3, -.8, 3.0), (-3.3, .9, 3.0)][::-1], 'laiton')
    self.bloc(-4.0, -1.4, 4.3, -1.2, 1.6, 4.4, 'pierre', sans='bfdgr')
    self.bloc(-3.5, -1.0, 1.6, -1.7, 1.1, 3.0, 'rouille', sans='')
    L, an = math.hypot(6.6, 3.6), math.degrees(math.atan2(3.6, 6.6))
    with self.at((-2.0, .05, 1.2), 0, 0, -an):
        self.box((L, .9, .16), (L / 2, 0, 0), 'metal_fonce', haut='caoutchouc', sans='')
        for s in (-1, 1):
            self.box((L, .08, .3), (L / 2, s * .48, .02), 'jaune', sans='')
    for t in (.45, .85):
        x, z = -2.0 + 6.6 * t, 1.2 + 3.6 * t
        for s in (-1, 1):
            self.tube((x + .4, s * .8, 0), (x, s * .4, z), .08, 'metal_fonce', 4)
    self.box((2.2, 1.8, 2.3), (1.6, -2.4, .05), 'blanc_sale', haut='metal')
    self.quad(.8, 1.1, 2.4, 1.9, -3.33, 'verre')
    self.box((.14, .14, .3), (1.6, -2.4, 2.4), 'neon_orange', True, sans='b')


def tour_guet(self, loin=False):
    H = 10.4
    P = [(-1.9, -1.9), (1.9, -1.9), (1.9, 1.9), (-1.9, 1.9)]
    Q = [(x * .74, y * .74) for x, y in P]
    for (x, y), (u, v) in zip(P, Q):
        self.tube((x, y, 0), (u, v, H), .14, 'bois_fonce', 4)
    if not loin:
        for i in range(4):
            j = (i + 1) % 4
            for a, c in ((.02, .36), (.36, .68), (.68, 1)):
                f = lambda k, t: (P[k][0] + (Q[k][0] - P[k][0]) * t, P[k][1] + (Q[k][1] - P[k][1]) * t, H * t)
                self.tube(f(i, a), f(j, c), .07, 'bois', 4)
                self.tube(f(i, c), f(j, c), .08, 'bois', 4)
    self.box((4.6, 4.6, .2), (0, 0, H), 'bois_clair', sans='')
    if not loin:
        self.garde_corps([(-2.2, -2.2), (2.2, -2.2), (2.2, 2.2), (-2.2, 2.2), (-2.2, -2.2)], H + .2, 1.0, 'bois')
    self.box((2.7, 2.7, 2.2), (0, 0, H + .2), 'bois', sans='bt')
    for nom, L, rep in self.mur4(-1.35, -1.35, 1.35, 1.35):
        with rep:
            self.quad(.25, H + 1.2, L - .25, H + 2.1, -.03, 'fenetre_chaude' if nom == 'avant' else 'verre', nom == 'avant')
            if not loin:
                self.croix(.25, H + 1.2, L - .5, .9, -.05, 'bois_fonce', 3)
    self.quatre_pans([(-1.35, -1.35), (1.35, -1.35), (1.35, 1.35), (-1.35, 1.35)], H + 2.4, 1.3, .6, 'ardoises', ('vert_fonce', 'ardoise'), 3)
    self.cyl(.19, .42, (0, 0, H + 3.7), 'neon_rouge', 6, neon=True)
    if not loin:
        for k in (-.3, .3):
            self.tube((k + 2.35, -2.0, 0), (k + 1.7, -2.35, H + .2), .05, 'bois_clair', 4)
        for i in range(12):
            t = (i + .5) / 12
            self.box((.62, .05, .08), (2.35 - .65 * t, -2.0 - .35 * t - .03, (H + .2) * t), 'bois_clair', sans='')


for f in (rondins, mousse, table_pique, tas_rondins, feu, avion, longue_vue, panneau_sentier, concasseur, tour_guet):
    setattr(Boite, f.__name__, f)

q = Quartier('bois')
SIMPLE = dict(eco=True)
DOS = dict(style_arriere=SIMPLE, style_droite=SIMPLE, style_gauche=SIMPLE)

q.batiment(
    'bois_cabane_a', remplace='bloc_cabane', graine=3, sol='gazon', note='Cabane de rondins, perron couvert, poêle.',
    volumes=[dict(plan=(-2.6, -1.1, 2.3, 2.1), rez=2.05, etages=1, mur='bois', socle='pierre', hsocle=.25, attique=.05, descentes=False, facades=dict(avant='p f', droite='f', arriere='. o', gauche='.', **DOS), style=dict(porte='vert_fonce', tour='bois_clair', cadre='bois_clair', appui=.75, hf=.9, clair=.5, marquise='bois_fonce'),
                  toit=('deux_pans', dict(f=1.05, axe='x', matiere='tuiles', couleurs=('ardoise', 'gris_fonce'), n=3, mur='bois', pignon='.', debord=.35)),
                  sur=dict(droite=[('rondins', 3.2, .25, 2.1)], gauche=[('rondins', 3.2, .25, 2.1)], arriere=[('rondins', 4.9, .25, 2.1)]))],
    pieces=[('allee', -2.6, -2.3, 2.3, -1.1, 'bois_clair', .3), ('tuyau', (1.5, .9, 2.5), .8, .13, 'metal_fonce'), ('mousse', -1.0, -.45, 2.5, .5, 31), ('ballots_bois',), ('buisson', (-2.6, 2.3, .05), .35, .5)])


def ballots_bois(self):
    for k in range(3):
        for i in range(5):
            self.cyl(.11, .5, (2.32, -.75 + i * .23, .2 + k * .22), 'bois_clair' if (i + k) % 2 else 'bois', 6, 'x', bouts='t', dessus='bois_clair')


Boite.ballots_bois = ballots_bois
q.batiment(
    'bois_cabane_b', remplace='bloc_cabane', graine=9, sol='gazon', note='Cabane de planches au toit de mousse, grande avancée sur poteaux.',
    volumes=[dict(plan=(-2.2, -.7, 2.4, 2.1), rez=2.1, etages=1, mur='bois_fonce', socle=None, attique=.05, descentes=False, facades=dict(avant='f p', gauche='f', arriere='.', droite='.', **DOS), style=dict(porte='rouge_fonce', tour='bois_clair', cadre='bois_clair', appui=.8, hf=.8, clair=.4), toit=('rien',),
                  sur=dict(droite=[('rondins', 2.8, .1, 2.1, 'noir')], arriere=[('rondins', 4.6, .1, 2.1, 'noir')]))],
    pieces=[('monopente', -2.4, -2.1, 2.6, 2.2, 2.35, .7, 'tole', ('gazon', 'vert_fonce'), 'bois_fonce', .1), ('box', (.16, .16, 2.4), (-2.2, -2.0, .05), 'bois', {'sans': 'bt'}), ('box', (.16, .16, 2.4), (2.4, -2.0, .05), 'bois', {'sans': 'bt'}), ('allee', -2.3, -2.2, 2.5, -.7, 'bois'), ('tonneau', (-1.9, -1.5, .07)), ('box', (1.3, .4, .42), (1.2, -1.3, .07), 'bois_clair')])

q.batiment(
    'bois_maison_a', remplace='bloc_maison', graine=14, sol='gazon', note='Chalet : pierre en bas, bois en haut, long balcon, ardoises.',
    volumes=[dict(plan=(-4.1, -2.9, 4.1, 3.7), rez=2.5, etages=2, etage=2.0, mur='bois', mur_rez='pierre', socle=None, attique=.05, bandeaux='bois_fonce', facades=dict(avant=['f P d', 'F F F'], droite=['f f', 'f .'], gauche=['. G .', '. f'], arriere=['S f', 'f f'], **DOS), style=dict(volets='vert_fonce', porte='bois_fonce', tour='bois_clair', cadre='blanc_sale', garage='bois_fonce', hf=1.2, appui=.7),
                  toit=('deux_pans', dict(f=1.6, axe='y', matiere='tuiles', couleurs=('ardoise', 'gris_fonce'), n=5, mur='bois', pignon='.', debord=.6, rive=.9)))],
    pieces=[('balcon_bois',), ('souche', 2.2, 1.6, 4.9, .8, .6, 1.5, 'pierre', 1), ('allee', -.8, -4.4, .8, -3.0, 'pierre', .5), ('buisson', (3.6, -3.7, .05), .5, .7), ('buisson', (-3.7, -3.8, .05), .4, .6, 'vert_fonce')])


def balcon_bois(self):
    self.box((8.2, 1.0, .14), (0, -3.4, 2.4), 'bois_fonce', sans='')
    self.garde_corps([(-4.05, -2.95), (-4.05, -3.85), (4.05, -3.85), (4.05, -2.95)], 2.54, .9, 'bois_clair')
    for x in (-4.0, 0, 4.0):
        self.tube((x, -2.9, 1.7), (x, -3.75, 2.4), .07, 'bois_fonce', 4)


Boite.balcon_bois = balcon_bois
q.batiment(
    'bois_auberge', remplace='bloc_ferme', graine=22, sol='pierre', note="L'auberge du Cerf : pierre et pans de bois, terrasse couverte, une lanterne dehors.",
    volumes=[
        dict(plan=(-8.3, -2.6, 3.0, 4.2), rez=2.8, etages=2, etage=1.3, mur='pierre', socle='bois_fonce', hsocle=.4, attique=.05, bandeaux=None, usure=2, facades=dict(avant=['d P d d', '.'], droite=['.', '.'], gauche=['f f', '.'], arriere=['S . f f', '.'], **DOS), style=dict(volets=None, porte='rouge_fonce', tour='bois_fonce', clair=.6),
             toit=('deux_pans', dict(f=2.5, axe='x', matiere='tuiles', n=6, mur='bois', pignon='f', velux=[(0, -2.2, .4), (0, 1.8, .4)])),
             sur=dict(avant=[('lanterne', 2.3, 2.2), ('enseigne', 4.6, 8.8, 2.85, 'AU CERF', .5, 'vert_fonce', 'laiton')])),
        dict(plan=(3.0, -1.6, 8.3, 4.0), rez=2.9, etages=1, mur='bois', socle='pierre', hsocle=.5, attique=.05, descentes=False, facades=dict(avant='T T', droite='f f', arriere='.', **DOS), style=dict(tour='bois_fonce', clair=.6), toit=('deux_pans', dict(f=1.5, axe='x', matiere='tuiles', n=4, mur='bois', pignon='.'))),
    ],
    pieces=[('souche', -5.6, 1.6, 5.2, 1.1, .7, 1.7, 'pierre'), ('table_pique', 5.2, -3.4), ('table_pique', -6.4, -3.9, 5), ('tonneau', (-.4, -3.1, .05)), ('tonneau', (.4, -3.2, .05)), ('bac', 2.2, -3.0, 1.2, .5, .05, 'bois')])

q.batiment(
    'bois_tour', taille=(6, 14.6, 6), repere=True, graine=2, sol='gazon', note='Tour de guet des pompiers, tout en bois, lampe allumée la nuit. Repère du bois.',
    pieces=[('tour_guet',)], loin=[('tour_guet', True)])
q.batiment('bois_concasseur', taille=(10, 5.2, 7), graine=2, sol='beton', note='Concasseur de la carrière : trémie, tapis, cabine.', pieces=[('concasseur',)], loin=[('box', (3, 3, 4.6), (-2.6, 0, 0), 'jaune'), ('box', (2.2, 1.8, 2.3), (1.6, -2.4, 0), 'blanc_sale'), ('tube', (-2, 0, 1.3), (4.6, 0, 4.8), .4, 'metal_fonce', 4)])

A = q.accessoire
A('bois_table', (2.0, .85, 1.9), 'basse', pieces=[('table_pique',)], note='Table de pique-nique et ses bancs.')
A('bois_rondins', (3.0, 1.9, 2.7), 'haute', pieces=[('tas_rondins',)], graine=3, note='Tas de rondins entre des piquets.')
A('bois_feu', (3.6, .95, 3.8), 'aucune', pieces=[('feu',)], note='Feu de camp allumé et trois troncs pour s’asseoir.')
A('bois_avion', (9.4, 3.4, 7.9), 'basse', cases=(7, 7), pieces=[('avion',)], graine=6, note="Avion de tourisme tombé dans la forêt, repris par le lierre. Curiosité.")
A('bois_longue_vue', (.6, 1.7, 1.0), 'aucune', cases=(1, 1), pieces=[('longue_vue',)], note='Longue-vue de belvédère, vers +Z.')
A('bois_panneau', (1.9, 2.3, .4), 'aucune', cases=(1, 1), pieces=[('panneau_sentier',)], note='Poteau de sentier à trois flèches.')

if __name__ == '__main__':
    q.fabriquer()
