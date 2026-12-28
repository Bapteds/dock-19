"""Les deux côtes : cabanons de pêcheurs peints, maisons blanches aux volets bleus, le phare. Barques, casiers, tentes."""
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



def clins(self, L, z0, z1, color='metal', pas=.3, y=-.014):
    """Planches couchées d'un mur."""
    n = max(2, round((z1 - z0) / pas))
    for i in range(1, n):
        z = z0 + (z1 - z0) * i / n
        self.quad(.02, z - .018, L - .02, z + .018, y, color)


def bouee(self, x, z, r=.34, y=-.06):
    """Bouée de sauvetage accrochée à un mur."""
    n = 10
    for i in range(n):
        a, c = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        self.forme([(x + math.cos(t) * k, z + math.sin(t) * k) for t, k in ((a, r), (c, r), (c, r * .55), (a, r * .55))], y, 'rouge' if (i // 2) % 2 else 'blanc')


def coque(self, l=4.2, w=1.5, h=.62, dehors='bleu', dedans='bois_clair', lisse='blanc_sale', inverse=False):
    """Barque : étrave vers -y. `inverse` : retournée, quille en l'air."""
    S = [(-.5, .02, .28), (-.32, .72, .1), (0, 1, 0), (.34, .92, .03), (.5, .7, .08)]
    f = (lambda x, y, z: (x, y, h - z + .19)) if inverse else (lambda x, y, z: (x, y, z))
    for (a, ka, za), (b, kb, zb) in zip(S, S[1:]):
        for s in (-1, 1):
            q = [f(s * w / 2 * ka, a * l, h + za * .6), f(s * w / 2 * kb, b * l, h + zb * .6), f(s * w / 2 * kb * .6, b * l, .02 + zb * .3), f(s * w / 2 * ka * .6, a * l, .02 + za * .3)]
            d = s > 0
            if inverse:
                d = not d
            self.face(q if not d else q[::-1], dehors)
            if not inverse:
                self.face(q[::-1] if not d else q, dedans)
                i = [f(s * (w / 2 * ka - .1 * ka), a * l, h + za * .6 + .03), f(s * (w / 2 * kb - .1), b * l, h + zb * .6 + .03), f(s * w / 2 * kb, b * l, h + zb * .6 + .03), f(s * w / 2 * ka, a * l, h + za * .6 + .03)]
                self.face(i if s < 0 else i[::-1], lisse)
        q = [f(-w / 2 * ka * .6, a * l, .02 + za * .3), f(-w / 2 * kb * .6, b * l, .02 + zb * .3), f(w / 2 * kb * .6, b * l, .02 + zb * .3), f(w / 2 * ka * .6, a * l, .02 + za * .3)]
        self.face(q[::-1] if inverse else q, dehors)
        if not inverse:
            self.face([(x, y, z + .03) for x, y, z in q[::-1]], dedans)
    y = l / 2
    q = [f(-w / 2 * .7, y, h + .05), f(w / 2 * .7, y, h + .05), f(w / 2 * .42, y, .04), f(-w / 2 * .42, y, .04)]
    for k in (q, q[::-1]):
        self.face(k, dehors if k is q else dedans)
    if inverse:
        self.box((.08, l * .8, .1), (0, .1, h + .14), 'bois_fonce')
    else:
        for y, k in ((-.6, .78), (.7, .9)):
            self.box((w * k, .28, .05), (0, y, h * .68), 'bois', sans='')
        for s in (-1, 1):
            self.tube((s * .3, -1.0, h * .8), (s * .42, 1.5, h * .92), .035, 'bois_clair', 4)


def casiers(self):
    for i, (x, y, z, rz) in enumerate(((-.55, 0, 0, 4), (.45, .1, 0, -8), (-.1, .05, .5, 14))):
        with self.at((x, y, z), rz):
            self.box((.85, .6, .46), (0, 0, 0), 'bois_fonce', haut='bois', sans='')
            for k in (-.28, 0, .28):
                self.box((.07, .64, .5), (k, 0, -.01), 'bois_clair', sans='')
    for x, y, c in ((.95, -.45, 'orange'), (1.2, -.2, 'blanc'), (-1.1, -.4, 'rouge')):
        self.boule((x, y, .2), .2, c)


def filets(self):
    """Filets de pêche mis à sécher."""
    for x in (-1.6, 0, 1.6):
        self.box((.12, .12, 2.0), (x, 0, 0), 'bois_fonce', sans='b')
    self.tube((-1.75, 0, 1.92), (1.75, 0, 1.92), .05, 'bois', 4)
    for k in range(2):
        a = -1.55 + k * 1.6
        for i in range(6):
            x = a + i * .26
            self.tube((x, -.05, 1.9), (x + self.r.uniform(-.1, .1), -.28, .35 + .2 * (i % 2)), .014, 'vert_fonce', 3)
        for z in (.7, 1.05, 1.4, 1.7):
            self.tube((a, -.05 - (1.9 - z) * .15, z), (a + 1.3, -.05 - (1.9 - z) * .15, z - .05), .014, 'petrole', 3)
        self.boule((a + .3, -.3, .38), .12, 'orange')
        self.boule((a + 1.0, -.3, .5), .12, 'orange')


def tente(self, toile='orange', bord='jaune'):
    L, w, h = 2.8, 2.1, 1.35
    for s in (-1, 1):
        q = [(s * w / 2, -L / 2, 0), (s * w / 2, L / 2, 0), (0, L / 2, h), (0, -L / 2, h)]
        self.face(q if s > 0 else q[::-1], toile)
        self.face([(p[0] * .3 + s * .012, p[1], h - (h - p[2]) * .3 + .012) for p in (q if s > 0 else q[::-1])], bord)
    self.face([(w / 2, L / 2, 0), (-w / 2, L / 2, 0), (0, L / 2, h)], toile)
    self.face([(-w / 2, -L / 2, 0), (w / 2, -L / 2, 0), (0, -L / 2, h)], bord)
    self.face([(-.42, -L / 2 - .015, 0), (.42, -L / 2 - .015, 0), (0, -L / 2 - .015, h * .86)], 'noir')
    for x, y in ((-1.5, -1.7), (1.5, -1.7), (-1.5, 1.7), (1.5, 1.7)):
        self.tube((0, math.copysign(L / 2, y), h), (x, y, 0), .012, 'blanc_sale', 3)


def caravane(self):
    P = [(-2.0, .5), (-2.2, 1.2), (-1.85, 2.35), (1.6, 2.45), (2.1, 1.6), (2.0, .5)]   # x, z vus de côté
    for (a, za), (b, zb) in zip(P, P[1:]):
        self.face([(a, 1.0, za), (b, 1.0, zb), (b, -1.0, zb), (a, -1.0, za)][::-1], 'blanc_sale')
    self.forme([(x, z) for x, z in P[::-1]], -1.0, 'blanc_sale')
    with self.at((0, 0, 0), 180):
        self.forme([(-x, z) for x, z in P], -1.0, 'blanc_sale')
    for s in (0, 1):
        with self.at((0, 0, 0), 180 * s):
            self.quad(-2.02, .75, 2.0, 1.0, -1.015, 'orange')
            self.quad(-1.5, 1.35, -.5, 1.95, -1.02, 'fenetre_chaude' if not s else 'verre', not s)
            self.quad(.9, 1.35, 1.6, 1.95, -1.02, 'verre')
            self.disque(.1, .33, .33, -1.0, 'caoutchouc', n=10)
            self.disque(.1, .33, .15, -1.02, 'gris_clair', n=8)
    self.quad(.0, .55, .7, 2.05, -1.03, 'petrole')
    self.bloc(-.3, -.9, .1, .5, .9, .6, 'gris_fonce', sans='bt')
    self.tube((-2.0, 0, .55), (-3.0, 0, .45), .06, 'gris_fonce', 4)
    self.box((.12, .12, .5), (-2.9, 0, 0), 'gris_fonce', sans='b')
    for x in (-1.9, 1.3):   # auvent
        self.box((.06, .06, 2.0), (x, -2.6, 0), 'acier', sans='b')
    n = 6
    for i in range(n):
        a, c = -1.95 + 3.3 * i / n, -1.95 + 3.3 * (i + 1) / n
        self.face([(a, -2.7, 1.98), (c, -2.7, 1.98), (c, -1.0, 2.3), (a, -1.0, 2.3)], 'orange' if i % 2 else 'blanc_sale')
        self.face([(c, -2.7, 1.97), (a, -2.7, 1.97), (a, -1.0, 2.29), (c, -1.0, 2.29)], 'tissu_beige')


def menhir(self, h=3.0):
    P = [(-.7, -.4), (.5, -.55), (.75, .3), (-.3, .55)]
    k, t = .62, .12
    for i in range(4):
        a, b = P[i], P[(i + 1) % 4]
        m = lambda p, s, z: (p[0] * s + t * z / h, p[1] * s, z)
        self.face([m(a, 1, 0), m(b, 1, 0), m(b, .92, h * .55), m(a, .92, h * .55)], 'gris_clair' if i % 2 else 'beton_clair')
        self.face([m(a, .92, h * .55), m(b, .92, h * .55), m(b, k, h * (.94 if i in (0, 3) else 1)), m(a, k, h * (.94 if i in (1, 0) else 1))], 'beton_clair' if i % 2 else 'pierre')
    self.face([(p[0] * k + t, p[1] * k, h * .97) for p in P], 'gazon')
    self.quad(-.35, .5, .2, .95, -.56, 'gazon')
    self.buisson((.6, -.6, 0), .3, .35, 'gazon')


def epave(self):
    """Carcasse d'un vieux bateau de pêche échoué, membrures à nu."""
    with self.at((0, 0, .19), 0, 0, -14):
        S = [(-5.2, .1, 2.6), (-3.6, 1.25, 1.9), (-1.2, 1.75, 1.55), (1.4, 1.75, 1.5), (3.8, 1.45, 1.6), (5.0, 1.1, 1.8)]
        for i, ((a, wa, ha), (b, wb, hb)) in enumerate(zip(S, S[1:])):
            for s in (-1, 1):
                for z0, z1, c in ((0, .5, 'bois_fonce'), (.5, 1, 'petrole')):
                    if s > 0 and z0 and i in (1, 3) or (s < 0 and z0 and i == 2):   # bordé arraché
                        continue
                    k = lambda w, z: s * w * (.45 + .55 * z)
                    q = [(k(wa, z0), a, ha * z0), (k(wb, z0), b, hb * z0), (k(wb, z1), b, hb * z1), (k(wa, z1), a, ha * z1)]
                    self.face(q if s > 0 else q[::-1], c)
                    self.face(q[::-1] if s > 0 else q, 'bois')
        for i in range(8):   # membrures
            y = -3.6 + i * 1.1
            w = 1.62 - .06 * abs(i - 4)
            for s in (-1, 1):
                self.tube((s * w * .42, y, .1), (s * w * .98, y, 1.75), .08, 'bois_clair' if i % 3 else 'bois', 4)
        self.box((.24, 10.0, .24), (0, 0, 0), 'bois_fonce', sans='b')
        self.box((1.7, 2.0, 1.6), (0, 3.2, .9), 'blanc_sale', haut='rouille', sans='b')
        self.quad(-.55, 1.6, .55, 2.15, 2.19, 'noir')
        self.tube((0, .6, .3), (.5, .2, 4.4), .1, 'bois_clair', 5)
        self.tube((.3, .4, 2.6), (1.9, -1.4, 1.9), .06, 'bois', 4)


def phare_(self, loin=False):
    n, R = (8 if loin else 14), [2.75, 2.5, 2.3, 2.12, 1.96, 1.82]
    H = 17.0
    if not loin:
        self.cyl(3.25, .5, (0, 0, .05), 'pierre', n, dessus='beton_clair')
    for i in range(5):
        self.cyl(R[i], H / 5, (0, 0, .4 + i * H / 5), 'blanc' if i % 2 == 0 else 'rouge', n, r2=R[i + 1], bouts='')
    z = .4 + H
    if loin:
        self.cyl(2.4, .3, (0, 0, z), 'gris_fonce', n)
        self.cyl(1.25, 2.3, (0, 0, z + .3), 'phare', n, neon=True)
        self.cyl(1.7, 1.6, (0, 0, z + 2.6), 'rouge_fonce', n, r2=0, bouts='')
        return
    self.cyl(1.85, .5, (0, 0, z - .5), 'blanc_sale', n, r2=2.5, bouts='')
    self.cyl(2.5, .22, (0, 0, z), 'gris_fonce', n, dessus='gris_clair', bouts='tb')
    c = [(math.cos(2 * math.pi * i / 10) * 2.4, math.sin(2 * math.pi * i / 10) * 2.4) for i in range(11)]
    self.garde_corps(c, z + .22, 1.0, 'blanc_sale')
    self.cyl(1.45, .6, (0, 0, z + .22), 'rouge', n)
    self.cyl(1.2, 1.2, (0, 0, z + .8), 'phare', 10, neon=True)
    self.cyl(1.2, .7, (0, 0, z + 2.0), 'neon_or', 10, neon=True)   # couleur vive : c'est elle qui donne le halo de nuit
    for i in range(10):
        a = 2 * math.pi * (i + .5) / 10
        self.box((.09, .09, 1.95), (math.cos(a) * 1.28, math.sin(a) * 1.28, z + .8), 'noir', sans='bt')
    self.cyl(1.65, .16, (0, 0, z + 2.72), 'gris_fonce', n, bouts='tb')
    self.cyl(1.55, 1.35, (0, 0, z + 2.88), 'rouge_fonce', n, r2=.25)
    self.boule((0, 0, z + 4.35), .26, 'laiton')
    self.tube((0, 0, z + 4.5), (0, 0, z + 5.6), .04, 'metal_fonce', 4)
    # Porte, perron et petites fenêtres.
    self.box((1.5, .7, 2.5), (0, -2.65, .4), 'blanc_sale', haut='rouge_fonce', sans='bd')
    self.quad(-.5, .55, .5, 2.6, -3.02, 'petrole')
    self.quad(-.32, 1.7, .32, 2.35, -3.04, 'fenetre_chaude', True)
    self.box((1.9, .5, .3), (0, -3.2, .05), 'beton_clair')
    for i, (a, zz) in enumerate(((0, 5.2), (120, 7.6), (0, 11.4), (240, 9.6), (90, 13.6))):
        with self.at((0, 0, 0), a):
            r = R[0] + (R[5] - R[0]) * (zz - .4) / H
            self.box((.7, .3, 1.0), (0, -r + .02, zz), 'gris_fonce', sans='bd')
            self.quad(-.24, zz + .12, .24, zz + .86, -r - .15, 'fenetre_chaude' if i % 2 == 0 else 'verre', i % 2 == 0)


def mouton(self, broute=False):
    self.box((.62, 1.0, .5), (0, .05, .42), 'blanc_sale', sans='')
    self.box((.5, .8, .16), (0, .05, .9), 'blanc', sans='b')
    self.box((.72, .8, .34), (0, .05, .5), 'blanc_sale', sans='')
    self.box((.26, .4, .28), (0, -.62, .3 if broute else .78), 'gris_nuit', sans='')
    self.box((.44, .12, .08), (0, -.5, .5 if broute else .98), 'gris_nuit', sans='')
    for x in (-.2, .2):
        for y in (-.3, .4):
            self.box((.1, .1, .44), (x, y, 0), 'gris_nuit', sans='bt')


for f in (mouton, clins, bouee, coque, casiers, filets, tente, caravane, menhir, epave, phare_):
    setattr(Boite, f.__name__, f)

q = Quartier('cote')
SIMPLE = dict(eco=True)
DOS = dict(style_arriere=SIMPLE, style_droite=SIMPLE, style_gauche=SIMPLE)

q.batiment('cote_phare', remplace='bloc_phare', repere=True, graine=1, sol='pierre', note='Le phare rouge et blanc, lanterne allumée la nuit. Repère de la côte.', pieces=[('phare_',)], loin=[('phare_', True)])

q.batiment(
    'cote_cabane_a', remplace='bloc_cabane', graine=4, sol='bois_clair', note='Cabanon de pêcheur bleu, bouée, casiers devant.',
    volumes=[dict(plan=(-2.5, -1.3, 2.4, 2.1), rez=2.15, etages=1, mur='volet_bleu', socle='bois_fonce', hsocle=.2, attique=.05, descentes=False, facades=dict(avant='f p', droite='f', arriere='. o', gauche='.', **DOS), style=dict(porte='blanc', tour='blanc', cadre='blanc', hf=.9, appui=.85, clair=.35, marquise='zinc'),
                  toit=('deux_pans', dict(f=.95, axe='x', matiere='zinc', mur='volet_bleu', bois='blanc', pignon='.', debord=.3)),
                  sur=dict(avant=[('clins', 4.9, .2, 2.2)], droite=[('clins', 3.4, .2, 2.2)], gauche=[('clins', 3.4, .2, 2.2), ('bouee', 1.7, 1.4)], arriere=[('clins', 4.9, .2, 2.2)]))],
    pieces=[('box', (.8, .55, .42), (-1.7, -1.95, .05), 'bois_fonce', {'haut': 'bois'}), ('boule', (-.95, -2.0, .22), .18, 'orange'), ('boule', (2.2, -2.1, .22), .18, 'rouge')])
q.variante('cote_cabane_b', 'cote_cabane_a', graine=12, miroir=True, echange={'volet_bleu': 'rouge_fonce', 'metal': 'brique_fonce', 'zinc': 'ardoise'})
q.variante('cote_cabane_c', 'cote_cabane_a', graine=21, echange={'volet_bleu': 'blanc_sale', 'blanc': 'petrole', 'metal': 'gris_clair', 'bois_clair': 'bois'})

q.batiment(
    'cote_maison_a', remplace='bloc_maison', graine=6, sol='gazon', note='Maison blanche basse, volets bleus, ardoises, deux souches.',
    volumes=[dict(plan=(-4.4, -2.8, 4.4, 3.4), rez=2.7, etages=2, etage=.8, mur='blanc_sale', socle='pierre', hsocle=.5, attique=.05, bandeaux=None, usure=2, taches=('pierre',), chaines='pierre',
                  facades=dict(avant=['f P f', '.'], droite=['f .', '.'], gauche=['f f', '.'], arriere=['S f f', '.'], **DOS), style=dict(volets='volet_bleu', porte='bleu', tour='pierre', cadre='blanc', marquise='ardoise'),
                  toit=('deux_pans', dict(f=2.4, axe='x', matiere='tuiles', couleurs=('ardoise', 'gris_fonce'), n=6, pignon='O', velux=[(0, 2.3, .4), (0, -2.3, .4)])))],
    pieces=[('souche', -3.9, .3, 5.2, .6, 1.0, 1.3, 'pierre', 2), ('allee', -.6, -4.4, .6, -2.9, 'pierre', .5), ('buisson', (-2.4, -3.4, .05), .5, .6, 'violet'), ('buisson', (2.5, -3.4, .05), .55, .65, 'rose'), ('bac', 4.0, 3.9, .8, .5, .05)])

q.batiment(
    'cote_vivier', taille=(12, 5, 9), graine=8, sol='bois_clair', note='Le Vivier : buvette de bord de mer, comptoir ouvert, terrasse de planches.',
    volumes=[dict(plan=(-5.4, -.6, 3.2, 3.8), rez=2.8, etages=1, mur='blanc', socle='bleu', hsocle=.5, attique=.1, facades=dict(avant='V v V', droite='f .', gauche='f .', arriere='S . o', **DOS), style=dict(tour='bleu', boutique='bleu', cadre='bleu'),
                  toit=('deux_pans', dict(f=1.3, axe='x', matiere='zinc', mur='blanc', bois='bleu', pignon='.')), sur=dict(avant=[('store', .2, 8.4, 2.75, 1.2, ('bleu', 'blanc'))], gauche=[('bouee', 3.2, 1.6)]))],
    pieces=[('lettres_toit', 'LE VIVIER', -1.1, .1, 2.6, .62, 'neon_cyan'), ('table_jardin', -3.6, -3.0, 10, .05), ('table_jardin', 2.4, -2.9, 25, .05), ('garde_corps', [(-5.8, -.8), (-5.8, -4.3), (-2.0, -4.3)], .05, .9, 'blanc'), ('garde_corps', [(.4, -4.3), (5.8, -4.3), (5.8, 1.6)], .05, .9, 'blanc'), ('tonneau', (4.4, .6, .05), 'bleu')])

A = q.accessoire
A('cote_barque', (1.6, 1.0, 4.3), 'basse', cases=(2, 4), pieces=[('coque',)], note='Barque bleue et ses rames, étrave vers +Z.')
A('cote_barque_rouge', (1.6, 1.0, 4.3), 'basse', cases=(2, 4), pieces=[('coque', 4.2, 1.5, .62, 'rouge_fonce', 'bois_clair', 'blanc')], note='Barque rouge.')
A('cote_barque_retournee', (1.6, 1.0, 4.3), 'basse', cases=(2, 4), pieces=[('coque', 4.2, 1.5, .62, 'petrole', 'bois', 'blanc', True)], note='Barque retournée sur le sable.')
A('cote_casiers', (2.8, 1.05, 1.2), 'basse', pieces=[('casiers',)], note='Casiers à homards et flotteurs.')
A('cote_filets', (3.6, 2.05, .6), 'aucune', cases=(3, 1), pieces=[('filets',)], graine=5, note='Filets mis à sécher sur des piquets.')
A('cote_tente', (3.2, 1.4, 3.5), 'basse', cases=(2, 3), pieces=[('tente',)], note='Tente orange, entrée vers +Z.')
A('cote_tente_verte', (3.2, 1.4, 3.5), 'basse', cases=(2, 3), pieces=[('tente', 'vert_fonce', 'tissu_kaki')], note='Tente verte.')
A('cote_caravane', (5.4, 2.6, 3.9), 'haute', cases=(5, 3), pieces=[('caravane',)], note='Caravane blanche et son auvent rayé, porte vers +Z.')
A('cote_menhir', (1.8, 3.1, 1.6), 'haute', cases=(1, 1), pieces=[('menhir',)], note='Pierre levée. Curiosité de la côte sauvage.')
A('cote_mouton', (.8, 1.1, 1.4), 'aucune', cases=(1, 1), pieces=[('mouton',)], note='Mouton debout.')
A('cote_mouton_broute', (.8, 1.1, 1.4), 'aucune', cases=(1, 1), pieces=[('mouton', True)], note='Mouton qui broute.')
A('cote_epave', (3.9, 4.8, 10.8), 'haute', cases=(4, 10), pieces=[('epave',)], note='Vieux bateau de pêche échoué, membrures à nu. Curiosité de la côte ouest.')

if __name__ == '__main__':
    q.fabriquer()
