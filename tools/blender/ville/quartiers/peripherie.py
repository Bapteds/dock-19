"""La Périphérie : entrepôts bas, garages, pavillons, jardins ouvriers, relais routier, panneaux de bord de route."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite  # noqa: E402
from _quartier import Quartier  # noqa: E402


def ondes(self, L, z0, z1, color, pas=2.2, y=-.014):
    n = max(2, round(L / pas))
    for i in range(1, n):
        self.quad(L * i / n - .025, z0, L * i / n + .025, z1, y, color)


def carcasse(self, x, y, rz=0, color='bleu', z=0):
    """Voiture sans roues."""
    with self.at((x, y, z), rz):
        self.bloc(-.85, -2.0, .12, .85, 2.0, .72, color, sans='b')
        self.bloc(-.72, -.7, .72, .72, 1.3, 1.2, 'gris_nuit', haut=color, sans='b')
        self.bloc(-.7, -1.95, .72, .7, -.8, .76, 'rouille' if color != 'rouille' else 'gris_fonce', sans='b')
        for s in (-1, 1):
            for v in (-1.25, 1.2):
                self.box((.06, .7, .5), (s * .84, v, .12), 'noir', sans='b')


def pile_pneus(self, x, y, n=4, z=0):
    for i in range(n):
        self.pneu((x + (.05 if i % 2 else -.03), y, z + i * .2), 'z', .36, .19, 8)


def panneau_pub(self, mode=0):
    """Panneau de bord de route, imprimé des deux côtés, éclairé d'en bas."""
    for x in (-2.7, 2.7):
        self.box((.3, .3, 3.6), (x, 0, 0), 'gris_fonce', sans='b')
        self.tube((x, 0, 2.6), (x * .6, 0, 3.2), .07, 'gris_fonce', 4)
    self.box((8.2, .4, 3.7), (0, 0, 3.0), 'gris_fonce', sans='')
    self.box((8.2, 1.7, .1), (0, 0, 2.85), 'metal', sans='')
    for s in (0, 1):
        with self.at((0, 0, 0), 180 * s):
            if mode == 0:
                self.quad(-3.95, 3.15, 3.95, 6.55, -.21, 'orange')
                self.forme([(-3.95, 3.15), (3.95, 3.15), (3.95, 4.1), (1.4, 3.75), (-1.0, 4.3), (-3.95, 3.7)], -.225, 'petrole')
                self.disque(2.5, 5.2, .85, -.225, 'jaune', n=12)
                self.texte('SOLARA', .95, (-.9, -.21, 5.1), 'blanc', saillie=.03)
                self.quad(-3.1, 4.65, 1.2, 4.75, -.23, 'blanc')
            else:
                self.quad(-3.95, 3.15, 3.95, 6.55, -.21, 'rouge_fonce')
                self.quad(-3.75, 3.35, 3.75, 6.35, -.22, 'creme')
                self.disque(-2.4, 4.85, 1.1, -.235, 'rouge', n=12)
                self.disque(-2.4, 4.85, .5, -.25, 'creme', n=10)
                self.texte('KOSMOS', .85, (1.15, -.22, 5.0), 'rouge_fonce', saillie=.03)
                self.quad(-.9, 4.1, 3.2, 4.3, -.235, 'petrole')
                self.quad(-.9, 3.75, 2.0, 3.92, -.235, 'petrole')
            for x in (-2.4, 0, 2.4):
                self.box((.5, .22, .16), (x, -.78, 2.95), 'neon_or', True, sans='b')


def potager(self):
    """Carré de potager : rangs, tuteurs, châssis, arrosoir."""
    self.bloc(-3.2, -2.4, 0, 3.2, 2.4, .12, 'bois_fonce', sans='b')
    for i, (c, h) in enumerate((('vert', .3), ('feuillage', .22), ('gazon', .4), ('vert', .22))):
        x = -2.7 + i * 1.05
        self.box((.62, 4.4, .1), (x, 0, .12), 'bois', sans='b')
        for k in range(4):
            self.box((.45, .45, h), (x, -1.7 + k * 1.15, .2), c, sans='b', rz=self.r.uniform(-30, 30), haut='rouge' if i == 2 and k % 2 else c)
    for k in range(4):
        y = -1.8 + k * 1.15
        for s in (-1, 1):
            self.box((.05, .05, 1.7), (1.6 + s * .26, y, .1), 'bois_clair', sans='bt')
        self.box((.42, .3, 1.0), (1.6, y, .35), 'feuillage', sans='b')
        self.box((.13, .13, .13), (1.45, y - .17, .8), 'rouge', sans='')
    self.bloc(2.2, -2.1, .1, 3.1, .3, .45, 'bois_clair', haut='verre_clair', sans='b')
    self.cyl(.16, .3, (2.6, 1.2, .12), 'zinc', 7)
    self.tube((2.7, 1.2, .3), (3.0, 1.2, .48), .03, 'zinc', 4)


def nain(self, x, y, rz=0, c='rouge', b='bleu', z=.12):
    with self.at((x, y, z), rz):
        self.cyl(.21, .42, (0, 0, 0), b, 5, r2=.15, bouts='')
        self.box((.24, .24, .2), (0, 0, .4), 'crepi_rose', sans='bt')
        self.box((.22, .1, .26), (0, -.14, .24), 'blanc', sans='b')
        self.cyl(.19, .44, (0, 0, .58), c, 5, r2=0, bouts='')


def assemblee(self):
    """Des nains de jardin en rond autour d'un plus grand. Curiosité."""
    self.cyl(1.9, .12, (0, 0, 0), 'gazon', 12, bouts='t')
    for i in range(9):
        a = 2 * math.pi * i / 9
        self.nain(math.cos(a) * 1.45, math.sin(a) * 1.45, 360 * i / 9 - 90, ('rouge', 'jaune', 'vert', 'orange')[i % 4], ('bleu', 'petrole', 'violet')[i % 3])
    self.bloc(-.4, -.4, .12, .4, .4, .5, 'pierre', sans='b')
    self.nain(0, 0, 0, 'rouge_fonce', 'jaune', .5)
    self.box((.16, .16, .16), (.42, -.2, .5), 'neon_or', True)


for f in (ondes, carcasse, pile_pneus, panneau_pub, potager, nain, assemblee):
    setattr(Boite, f.__name__, f)

q = Quartier('peripherie')
SIMPLE = dict(eco=True)
DOS = dict(style_arriere=SIMPLE, style_droite=SIMPLE, style_gauche=SIMPLE)

q.batiment(
    'peripherie_hangar_a', remplace='bloc_hangar', graine=3, sol='beton', note='Entrepôt de grossiste : tôle claire, deux quais, bureaux accolés.',
    volumes=[
        dict(plan=(-13.4, -6.4, 9.0, 8.4), rez=5.4, etages=1, mur='gris_clair', socle='beton', hsocle=1.0, attique=.05, usure=1, taches=('rouille',), facades=dict(avant='C2 C2 S H', droite='. H', gauche='. E .', arriere='H . S .', **DOS), style=dict(rideau='orange', tour='gris_fonce'),
             toit=('deux_pans', dict(f=2.3, axe='x', matiere='tole', mur='gris_clair', pignon='.')), sur=dict(avant=[('ondes', 22.4, 1.0, 5.4, 'metal'), ('quad', .1, 4.75, 22.3, 5.1, -.03, 'orange')], arriere=[('ondes', 22.4, 1.0, 5.4, 'metal', 3.2)], droite=[('ondes', 14.8, 1.0, 5.4, 'metal', 2.9)], gauche=[('ondes', 14.8, 1.0, 5.4, 'metal', 2.9)])),
        dict(plan=(9.0, -7.4, 13.5, 2.0), rez=3.0, etages=1, mur='volet_bleu', socle='beton', attique=.35, facades=dict(avant='P f', droite='f f f', arriere='.', **DOS), toit=('terrasse', dict(creux=.3, sol='gravier')), dessus=[('clim', (.4, 2, 0), 0, 1.2, .9, .5)]),
    ],
    pieces=[('palette_bois', (11.0, 4.6, .05), 3), ('tonneau', (12.8, 4.2, .05), 'bleu'), ('bac', 12.6, -8.2, 1.4, .5, .05)])
q.variante('peripherie_hangar_b', 'peripherie_hangar_a', graine=9, miroir=True, echange={'gris_clair': 'crepi', 'orange': 'petrole', 'volet_bleu': 'brique', 'metal': 'bois_clair'})

q.batiment(
    'peripherie_garage', remplace='bloc_commerce', graine=5, sol='beton', note='Garage : deux baies ouvertes, pneus, carcasse sur le côté, enseigne au néon.',
    volumes=[dict(plan=(-7.1, -2.6, 4.6, 5.2), rez=3.9, etages=1, mur='blanc_sale', socle='bleu', hsocle=.9, attique=.4, usure=3, facades=dict(avant='R1.4 R1.4 v P', droite='. S', gauche='. H', arriere='H . o', **DOS), style=dict(rideau='bleu', ouvre=[.55, .15], tour='gris_fonce'), toit=('terrasse', dict(creux=.35, sol='gravier')),
                  sur=dict(avant=[('enseigne', 2.2, 9.4, 3.42, 'GARAGE', .62, 'bleu', 'neon_orange', True)]), dessus=[('tuyau', (-3, 2, 0), 1.0, .25), ('clim', (3, 3, 0), 0, 1.2, .9, .5)])],
    pieces=[('pile_pneus', 5.4, -1.4, 4, .05), ('pile_pneus', 6.2, -1.9, 2, .05), ('carcasse', 6.1, 2.7, 6, 'rouille', .05), ('tonneau', (5.2, 5.2, .05), 'bleu'), ('tonneau', (3.4, -3.2, .05), 'rouge'), ('box', (1.3, .5, .9), (1.6, -3.0, .05), 'rouge')])

q.batiment(
    'peripherie_relais', remplace='bloc_commerce', graine=11, sol='beton', note='LE RELAIS : restaurant de routiers, longue baie allumée, toit en appentis.',
    volumes=[dict(plan=(-7.0, -3.0, 5.4, 4.8), rez=3.0, etages=1, mur='brique', socle='blanc_sale', hsocle=.6, attique=.05, usure=2, facades=dict(avant='T P T T', droite='f f', gauche='f .', arriere='S . o f', **DOS), style=dict(tour='blanc_sale', clair=.9, porte='rouge_fonce'),
                  toit=('deux_pans', dict(f=1.6, axe='x', matiere='tole', mur='brique', bois='blanc_sale', pignon='.', debord=.5)), sur=dict(avant=[('quad', .1, 2.82, 12.3, 2.94, -.04, 'neon_orange', True)]))],
    pieces=[('lettres_toit', 'LE RELAIS', -.8, -2.2, 3.4, .95, 'neon_orange'), ('table_jardin', -5.4, -4.4, 10, .05, 'rouge'), ('tuyau', (3.6, 2.4, 3.6), 1.0, .22), ('bac', 6.4, -2, 1.4, .6, .05), ('poubelle', (6.4, 3.4, .05), 4)])

q.batiment(
    'peripherie_maison_a', remplace='bloc_maison', graine=4, sol='gazon', note='Pavillon crépi, garage en sous-sol, perron, tuiles brunes.',
    volumes=[dict(plan=(-4.3, -2.8, 4.3, 3.6), rez=2.6, etages=2, etage=1.1, mur='crepi', socle='brique', hsocle=.6, attique=.05, bandeaux=None, usure=2, facades=dict(avant=['f P G', '.'], droite=['f .', '.'], gauche=['f o', '.'], arriere=['S f f', '.'], **DOS), style=dict(volets='volet_bleu', porte='bois_fonce', garage='blanc_sale'),
                  toit=('deux_pans', dict(f=2.2, axe='x', matiere='tuiles', couleurs=('brique_fonce', 'bois_fonce'), n=5, mur='crepi', pignon='F', velux=[(1, -2.2, .4)])))],
    pieces=[('souche', -2.8, 1.5, 4.8, .8, .6, 1.4, 'brique'), ('allee', 1.6, -4.4, 4.0, -2.9, 'beton_clair', .6), ('haie', -4.8, -4.2, -1.4, -3.8, .8, .05), ('parabole', (4.4, 1.6, 3.2), 90)])
q.variante('peripherie_maison_b', 'peripherie_maison_a', graine=16, miroir=True, echange={'crepi': 'blanc_sale', 'volet_bleu': 'rouge_fonce', 'brique': 'beton', 'brique_fonce': 'ardoise', 'bois_fonce': 'gris_fonce'})

q.batiment(
    'peripherie_baraque', taille=(6.4, 3.4, 4.4), graine=8, sol='beton', note='Casse-croûte : remorque jaune, volet levé, guirlande, deux mange-debout.',
    pieces=[('bloc', -2.6, -.2, .5, 2.4, 1.9, 2.7, 'jaune', {'haut': 'blanc_sale'}), ('bloc', -2.5, .3, .05, 2.3, 1.4, .5, 'gris_fonce', {'sans': 'bt'}), ('quad', -2.1, 1.25, 1.2, 2.35, -.23, 'fenetre_chaude', True), ('quad', -2.6, .62, 2.4, .95, -.23, 'rouge'), ('box', (3.5, .5, .08), (-.45, -.45, 1.18), 'blanc_sale', {'sans': ''}), ('box', (3.5, 1.3, .08), (-.45, -.75, 2.5), 'rouge', {'sans': '', 'rx': 14}),
            ('texte', 'FRITES', .5, (-.1, -.2, 2.78), 'neon_orange', True), ('quad', 1.5, .8, 2.2, 2.4, -.23, 'blanc_sale'), ('tuyau', (1.7, 1.2, 2.6), .5, .13), *[('cyl', .34, .06, (x, -1.6, 1.05), 'blanc_sale', 8, {'bouts': 'tb'}) for x in (-1.6, .9)], *[('cyl', .05, 1.0, (x, -1.6, .05), 'acier', 5) for x in (-1.6, .9)], ('tonneau', (2.8, .6, .05), 'rouge')],
    loin=[('bloc', -2.6, -.2, 0, 2.4, 1.9, 2.7, 'jaune', {'haut': 'blanc_sale'}), ('quad', -2.1, 1.25, 1.2, 2.35, -.23, 'fenetre_chaude', True)])

q.batiment(
    'peripherie_eau', taille=(9, 22, 9), repere=True, graine=1, sol='gazon', note="Le château d'eau, rayé de bleu, feu rouge au sommet. Repère de la périphérie.",
    pieces=[('chateau_eau',)], loin=[('chateau_eau', True)])


def chateau_eau(self, loin=False):
    n = 8 if loin else 14
    self.cyl(1.7, 13.0, (0, 0, .05), 'beton_clair', n, r2=1.35, bouts='')
    self.cyl(1.35, 2.6, (0, 0, 13.0), 'beton_clair', n, r2=4.1, bouts='')
    self.cyl(4.1, 1.5, (0, 0, 15.6), 'blanc_sale', n, bouts='')
    self.cyl(4.1, .9, (0, 0, 17.1), 'volet_bleu', n, bouts='')
    self.cyl(4.1, .9, (0, 0, 18.0), 'blanc_sale', n, bouts='')
    self.cyl(4.25, .25, (0, 0, 18.9), 'gris_fonce', n, bouts='tb')
    self.cyl(4.1, 1.1, (0, 0, 19.15), 'zinc', n, r2=.7, dessus='zinc')
    self.cyl(.18, .4, (0, 0, 21.3), 'neon_rouge', 6, neon=True)
    if loin:
        return
    self.cyl(.7, 1.0, (0, 0, 20.2), 'blanc_sale', 8, dessus='gris_fonce')
    for z in (4.2, 8.4):
        self.cyl(1.72 - z * .027, .22, (0, 0, z), 'beton', n, bouts='tb')
    self.quad(-.5, .1, .5, 2.2, -1.72, 'bleu')
    self.box((1.4, .5, .12), (0, -1.75, 2.3), 'beton', sans='')
    for i in range(16):
        self.box((.5, .06, .06), (1.5 - i * .012, 0, 3.0 + i * .6), 'metal', sans='', rz=90)
    for s in (-1, 1):
        self.tube((1.62, s * .26, 2.6), (1.42, s * .26, 13.0), .035, 'metal', 4)
    for i in range(4):
        with self.at((0, 0, 0), i * 90 + 45):
            self.quad(-.3, 16.0, .3, 16.7, -4.13, 'gris_fonce')
    self.garde_corps([(math.cos(2 * math.pi * i / 10) * 1.6, math.sin(2 * math.pi * i / 10) * 1.6) for i in range(11)], 20.0, .8, 'metal')


Boite.chateau_eau = chateau_eau
A = q.accessoire
A('peripherie_pub_a', (8.3, 6.8, 1.8), 'aucune', cases=(6, 1), pieces=[('panneau_pub', 0)], note='Panneau publicitaire SOLARA, des deux côtés.')
A('peripherie_pub_b', (8.3, 6.8, 1.8), 'aucune', cases=(6, 1), pieces=[('panneau_pub', 1)], note='Panneau publicitaire KOSMOS.')
A('peripherie_potager', (6.4, 1.8, 4.8), 'aucune', pieces=[('potager',)], graine=4, note='Carré de potager.')
A('peripherie_nains', (3.8, 1.7, 3.8), 'aucune', pieces=[('assemblee',)], note='Assemblée de nains de jardin. Curiosité.')
A('peripherie_epave', (1.8, 1.1, 4.0), 'basse', cases=(2, 4), pieces=[('carcasse', 0, 0, 0, 'petrole', -.12)], note='Carcasse de voiture sans roues.')

if __name__ == '__main__':
    q.fabriquer()
