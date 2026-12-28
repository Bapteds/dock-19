"""La Zone commerciale : boîtes claires, auvents, enseignes hautes, station-service. Néons orange et bleus."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite  # noqa: E402
from _quartier import Quartier  # noqa: E402


def bardage(self, L, z0, z1, color='gris_clair', pas=1.5, y=-.014):
    n = max(2, round(L / pas))
    for i in range(1, n):
        self.quad(L * i / n - .03, z0, L * i / n + .03, z1, y, color)


def pompe(self, x, y, color='orange'):
    self.box((1.1, 2.6, .18), (x, y, .05), 'beton_clair')
    for k in (-.65, .65):
        self.box((.55, .62, 1.6), (x, y + k, .23), color, haut='blanc_sale')
        for s in (0, 1):
            with self.at((x, y + k, 0), 90 + 180 * s):
                self.quad(-.24, 1.15, .24, 1.6, -.29, 'neon_menthe', True)
                self.quad(-.2, .5, .2, .95, -.29, 'gris_nuit')


def auvent_station(self, x0, y0, x1, y1, h=4.6, color='orange'):
    """Auvent plat sur deux poteaux, bandeau lumineux, plafond allumé."""
    cy = (y0 + y1) / 2
    for x in (x0 + 2.2, x1 - 2.2):
        self.box((.4, .4, h), (x, cy, .05), 'blanc_sale', sans='bt')
        self.pompe(x, cy, color)
    self.bloc(x0, y0, h, x1, y1, h + .7, color, haut='zinc', sans='')
    for nom, L, rep in self.mur4(x0, y0, x1, y1):
        with rep:
            self.quad(.1, h + .1, L - .1, h + .22, -.03, 'neon_orange', True)
    for x in (x0 + 2.2, x1 - 2.2):
        self.plat2(x - 1.2, cy - .5, x + 1.2, cy + .5, h - .02)
    n = 5
    for i in range(1, n):
        a = x0 + (x1 - x0) * i / n
        self.plat(a - .06, y0 + .2, a + .06, y1 - .2, h + .72, 'metal')
    self.flaque(x0 + 3, cy + 1.2, .6, h + .73)


def plat2(self, x0, y0, x1, y1, z):
    """Panneau lumineux vu d'en dessous."""
    self.face([(x0, y0, z), (x0, y1, z), (x1, y1, z), (x1, y0, z)], 'fenetre_froide', True)


def burger(self, x, y, z, r=1.25):
    """Grand hamburger d'enseigne."""
    self.cyl(r, .3, (x, y, z), 'laiton', 10, r2=r * 1.04, bouts='b')
    self.cyl(r * 1.12, .16, (x, y, z + .3), 'vert', 10, bouts='tb')
    self.cyl(r * 1.02, .3, (x, y, z + .46), 'bois_fonce', 10, bouts='tb')
    self.cyl(r * 1.1, .12, (x, y, z + .76), 'jaune', 4, bouts='tb')
    self.cyl(r * 1.04, .34, (x, y, z + .88), 'orange', 10, r2=r * .9, bouts='b')
    self.cyl(r * .9, .36, (x, y, z + 1.22), 'orange', 10, r2=r * .45, dessus='laiton')


def pylone(self, h=12.0, mots=(('GEANT', 'rouge_fonce', 'blanc_sale'),), neon='neon_or'):
    """Enseigne haute de bord d'autoroute : deux mâts, caissons empilés, lisibles des deux côtés."""
    for x in (-1.1, 1.1):
        self.box((.34, .34, h), (x, 0, 0), 'gris_fonce', sans='b')
    self.bloc(-1.7, -.6, 0, 1.7, .6, .4, 'beton_clair', sans='b')
    z = h - 1.9
    for mot, fond, encre in mots:
        w = max(3.6, len(mot) * .84 * .95 + .5)
        self.bloc(-w / 2, -.28, z, w / 2, .28, z + 1.7, fond, sans='')
        for s in (0, 1):
            with self.at((0, 0, 0), 180 * s):
                self.texte(mot, .95, (0, -.28, z + .42), encre, encre.startswith('neon'), saillie=.03)
                self.quad(-w / 2 + .1, z + .12, w / 2 - .1, z + .2, -.31, neon, True)
        z -= 2.0


def dino(self):
    """Dinosaure en béton d'un mini-golf fermé depuis longtemps."""
    self.bloc(-1.4, -1.9, 0, 1.4, 2.4, .3, 'beton', haut='gazon', sans='b')
    v, c = 'vert', 'vert_fonce'
    for s in (-1, 1):
        self.box((.55, .8, 1.5), (s * .5, .35, .3), c, sans='b')
        self.box((.6, 1.1, .25), (s * .5, 0, .3), v, sans='b')
        self.box((.2, .55, .2), (s * .62, -.75, 2.6), c, sans='', rx=-20)
    for (y0, z0, r0), (y1, z1, r1), k in (((2.6, .55, .1), (1.6, .95, .4), v), ((1.6, .95, .4), (.55, 1.9, .85), v), ((.55, 1.9, .85), (-.3, 2.75, .72), c), ((-.3, 2.75, .72), (-.75, 3.7, .42), v)):
        n = 8
        A = [(math.cos(2 * math.pi * (i + .5) / n) * r0, y0, z0 + math.sin(2 * math.pi * (i + .5) / n) * r0) for i in range(n)]
        D = [(math.cos(2 * math.pi * (i + .5) / n) * r1, y1, z1 + math.sin(2 * math.pi * (i + .5) / n) * r1) for i in range(n)]
        for i in range(n):
            j = (i + 1) % n
            self.face([A[i], D[i], D[j], A[j]][::-1], k if 1 < i < 6 else ('creme' if i in (6, 5) else v))
    self.box((.8, 1.0, .5), (0, -1.0, 3.75), v, sans='')
    self.box((.7, .95, .22), (0, -1.0, 3.45), c, sans='', rx=12)
    self.box((.66, .8, .1), (0, -1.05, 3.69), 'blanc', sans='')
    for s in (-1, 1):
        self.box((.12, .2, .2), (s * .4, -.75, 4.05), 'jaune', sans='')
    for y, z in ((-.45, 3.6), (.05, 3.3), (.7, 2.75), (1.4, 1.6)):
        self.face([(0, y - .25, z), (0, y + .3, z - .25), (0, y + .2, z + .3)], 'orange')
        self.face([(0, y + .3, z - .25), (0, y - .25, z), (0, y + .2, z + .3)], 'orange')
    self.tache(.6, -1.2, .35, .32, 'crepi', 6)


for f in (bardage, pompe, auvent_station, plat2, burger, pylone, dino):
    setattr(Boite, f.__name__, f)

q = Quartier('zone')
SIMPLE = dict(eco=True)
DOS = dict(style_arriere=SIMPLE, style_droite=SIMPLE, style_gauche=SIMPLE)

q.batiment(
    'zone_grande_a', taille=(36, 8.6, 24), graine=2, sol='trottoir', note='Grande surface PRIMO : bardage clair, sas vitré sous auvent orange, quais à l’arrière, toit de zinc et lanterneaux.',
    volumes=[
        dict(plan=(-17.2, -8.6, 17.2, 11.4), rez=5.6, etages=1, mur='blanc_sale', socle='gris_clair', hsocle=.8, attique=.6, usure=0, facades=dict(avant='.4 V2 V2 .8 V2 V2 .4', droite='. S .', gauche='. E . E', arriere='C2 C2 . S . C2', **DOS), style=dict(tour='orange'),
             toit=('terrasse', dict(creux=.5, sol='zinc', couv='orange')),
             sur=dict(avant=[('bardage', 34.4, .8, 6.1), ('quad', .1, 4.1, 34.3, 4.45, -.03, 'orange')], droite=[('bardage', 20.2, .8, 6.1), ('quad', .1, 4.1, 20.1, 4.45, -.03, 'orange')], gauche=[('bardage', 20.2, .8, 6.1), ('quad', .1, 4.1, 20.1, 4.45, -.03, 'orange')], arriere=[('quad', .1, 4.9, 34.3, 5.2, -.03, 'orange')]),
             dessus=[('technique', 9.5, 4.0, 0, 4.4, 3, 1.4), ('technique', -10.5, 5.5, 0, 3.6, 2.6, 1.2), ('champ_solaire', -5.4, 3.0, 0, 3, 1), *[('lanterneau', (x, -4.6, 0), 2.6, 1.4, .35) for x in (-12, -7, 7, 12)], ('flaque', 3.6, 7.4, 1.2, 0), ('flaque', -13.5, 1.0, .9, 0)]),
        dict(plan=(-5.2, -10.6, 5.2, -8.55), rez=4.6, etages=1, mur='orange', socle=None, attique=.3, descentes=False, facades=dict(avant='h h D1.3 h h', droite='h', gauche='h'), style=dict(tablette='blanc_sale'), toit=('terrasse', dict(creux=.25, sol='gravier', couv='blanc_sale'))),
    ],
    pieces=[('lettres_toit', 'PRIMO', 0, -8.9, 5.7, 1.9, 'neon_orange'), ('chariots', -8.6, -10.6, 5, .05), ('bac', 8.6, -10.4, 2.2, .6, .05), ('bac', 12.6, -10.4, 2.2, .6, .05)])

q.batiment(
    'zone_grande_b', taille=(36, 7.6, 24), graine=6, sol='trottoir', note='Magasin de bricolage et jardin VERDO : tôle bleue, serre accolée, cour de matériaux.',
    volumes=[
        dict(plan=(-17.2, -9.6, 6.2, 11.2), rez=5.4, etages=1, mur='volet_bleu', socle='gris_clair', hsocle=.8, attique=.6, usure=0, facades=dict(avant='.4 V2 v V2 .5', droite='.', gauche='. E . S', arriere='C2 . S C2', **DOS), style=dict(tour='jaune', boutique='jaune'),
             toit=('terrasse', dict(creux=.5, sol='zinc', couv='jaune')),
             sur=dict(avant=[('bardage', 23.4, .8, 5.9, 'petrole'), ('enseigne', 5.6, 17.8, 3.75, 'VERDO', 1.15, 'jaune', 'gris_nuit', False)], gauche=[('bardage', 20.8, .8, 5.9, 'petrole')], arriere=[('bardage', 23.4, .8, 5.9, 'petrole', 2.2)]),
             dessus=[('technique', -12, 5.5, 0, 4.2, 3, 1.4), ('technique', -1, 6.5, 0, 3.2, 2.4, 1.2), *[('lanterneau', (x, -3.0, 0), 2.4, 1.4, .35) for x in (-13, -8, -3, 2)], ('flaque', -7, 3, 1.3, 0)]),
    ],
    pieces=[('bloc', 6.3, -2.0, .05, 17.2, 11.2, .7, 'blanc_sale'), ('at_serre',), *[('plants', 7.2 + i * 2.1, -9.4, i) for i in range(4)], ('bac', 3.6, -10.8, 2.2, .6, .05)],
    loin=[('box', (10.9, 13.2, 4.6), (11.75, 4.6, 0), 'verre_ciel')])


def at_serre(self):
    """Jardinerie : trois nefs de verre."""
    for k in range(3):
        x = 6.3 + k * 3.64
        self.berceau(x, -2.0, x + 3.6, 11.2, 3.2, 1.3, 4, mur='verre_clair', verre=True, allume=.18)
    for nom, L, rep in self.mur4(6.3, -2.0, 17.2, 11.2):
        if nom in ('avant', 'droite', 'arriere'):
            with rep:
                self.quad(0, .7, L, 3.25, 0, 'verre_ciel')
                n = round(L / 1.8)
                for i in range(n + 1):
                    self.quad(L * i / n - .05, .7, L * i / n + .05, 3.25, -.02, 'blanc_sale')
                self.quad(0, 3.15, L, 3.3, -.03, 'blanc_sale')
                self.quad(0, 1.0, L, 1.6, -.015, 'feuillage')


def plants(self, x, y, i=0):
    self.box((1.5, 3.2, .5), (x + .5, y + 1.6, .05), 'bois', haut='gazon')
    for k in range(4):
        self.box((1.2, .5, .3), (x + .5, y + .5 + k * .75, .55), ('rose', 'jaune', 'blanc_sale', 'rouge', 'violet')[(i + k) % 5] if k % 2 else 'vert', sans='b')


Boite.at_serre, Boite.plants = at_serre, plants

q.batiment(
    'zone_commerce_a', remplace='bloc_commerce', graine=3, sol='trottoir', note='Magasin de meubles MOBILO, auvent, réserve à quai.',
    volumes=[dict(plan=(-6.9, -4.6, 6.9, 5.4), rez=4.0, etages=1, mur='blanc_sale', socle='beton', attique=.5, usure=1, facades=dict(avant='V2 v V2 V2', droite='. E .', gauche='. S', arriere='C2 . S', **DOS), style=dict(tour='zinc'), toit=('terrasse', dict(creux=.45, sol='zinc')),
                  sur=dict(avant=[('enseigne', 2, 9, 3.3, 'MOBILO', .8, 'rouge_fonce', 'blanc', True)]), dessus=[('clim', (3, 2, 0), 0, 1.2, .9, .5), ('clim', (1, 2.4, 0), 0, 1.2, .9, .5), ('lanterneau', (-3.4, 0, 0), 2.2, 1.3, .3), ('flaque', 0, -1.6, .8, 0)])],
    pieces=[('bac', -6, -5.4, 1.8, .6, .05), ('poubelle', (6.6, -5.3, .05), 8)])
q.batiment(
    'zone_commerce_b', remplace='bloc_commerce', graine=8, sol='trottoir', note='Bowling STRIKE : façade orange, quille géante sur le toit.',
    volumes=[dict(plan=(-6.9, -4.6, 6.9, 5.4), rez=3.6, etages=1, mur='orange', socle='gris_nuit', attique=.4, usure=1, facades=dict(avant='R1.4 v V2 .', droite='. S', gauche='. E', arriere='. S E', **DOS), style=dict(tour='blanc_sale'), toit=('terrasse', dict(creux=.35, sol='gravier')),
                  sur=dict(avant=[('enseigne', 3.6, 12.4, 2.95, 'STRIKE', .8, 'gris_nuit', 'neon_bleu', True)]), dessus=[('clim', (4, 3, 0), 0, 1.2, .9, .5), ('flaque', -3, 2.4, .7, 0)])],
    pieces=[('bac', 5.6, -5.4, 1.8, .6, .05), ('velos', -6.2, -5.7, 3, .05), ('technique', 1.0, 2.4, 3.65, 3, 2, .8)])

q.batiment(
    'zone_station', taille=(20, 6, 15), graine=5, sol='beton', note='Station-service SOLAR : auvent éclairé, quatre pompes, boutique au fond, gonflage.',
    volumes=[dict(plan=(-7.6, 2.0, 7.6, 7.0), rez=3.4, etages=1, mur='blanc_sale', socle='orange', hsocle=.6, attique=.45, usure=0, facades=dict(avant='V v V V', droite='f', gauche='. S', arriere='o . E', **DOS), style=dict(tour='orange', clair=.6), toit=('terrasse', dict(creux=.35, sol='gravier', couv='orange')),
                  sur=dict(avant=[('enseigne', 5.0, 10.2, 2.85, 'SOLAR', .5, 'orange', 'blanc_sale')]), dessus=[('clim', (4, 4.6, 0), 0, 1.2, .9, .5), ('clim', (-4.4, 5, 0), 0, 1.2, .9, .5)])],
    pieces=[('auvent_station', -7.6, -6.4, 7.6, .2), ('box', (.6, .5, 1.4), (9.2, 3.0, .05), 'rouge'), ('poubelle', (8.7, 5.6, .05), 4, 'orange'), ('tonneau', (9.0, 6.4, .05), 'bleu'), ('box', (1.6, .7, 1.1), (-8.8, 3.2, .05), 'jaune')],
    loin=[('box', (15.2, 6.6, .7), (0, -3.1, 4.6), 'orange', {'sans': ''}), ('box', (.6, .6, 4.6), (-5.4, -3.1, 0), 'blanc_sale'), ('box', (.6, .6, 4.6), (5.4, -3.1, 0), 'blanc_sale')])

q.batiment(
    'zone_volant', taille=(13, 7, 11), graine=7, sol='beton', note='BIG LULU : restaurant au volant, hamburger géant sur le toit, guichet à droite, terrasse.',
    volumes=[dict(plan=(-4.8, -2.2, 4.4, 4.8), rez=3.3, etages=1, mur='orange', socle='rouge', hsocle=.7, attique=.5, usure=0, facades=dict(avant='V v V', droite='d .', gauche='V .', arriere='S . E', **DOS), style=dict(tour='blanc_sale', clair=1), toit=('terrasse', dict(creux=.4, sol='gravier', couv='blanc_sale')),
                  sur=dict(avant=[('store', .2, 9.0, 3.15, 1.0, ('rouge', 'blanc_sale')), ('enseigne', 1.4, 7.8, 3.2, 'BIG LULU', .5, 'rouge_fonce', 'neon_or', True)], droite=[('store', .4, 3.4, 2.7, .8, ('rouge', 'blanc_sale'))]), dessus=[('clim', (3, 3.6, 0), 0, 1.2, .9, .5), ('tuyau', (-3.4, 3.4, 0), .9, .25)])],
    pieces=[('burger', -.2, 1.2, 4.9, 1.35), ('cyl', .3, 1.6, (-.2, 1.2, 3.4), 'gris_fonce', 6), ('table_jardin', -4.6, -4.0, 10, .05, 'rouge'), ('bac', 2.6, -4.6, 2.2, .6, .05), ('box', (.7, .3, 1.7), (5.6, -3.6, .05), 'rouge_fonce')])

q.batiment(
    'zone_lavage', taille=(13, 5, 8), graine=9, sol='beton', note='Station de lavage : trois boxes ouverts, brosses bleues.',
    pieces=[*[('bloc', -6.1 + k * 4.0, -2.9, .05, -5.8 + k * 4.0, 3.2, 3.4, 'blanc_sale') for k in range(4)], ('bloc', -6.1, 3.0, .05, 6.2, 3.3, 3.4, 'volet_bleu'), ('box', (12.8, 7.0, .5), (0, .1, 3.4), 'petrole', {'haut': 'zinc', 'sans': ''}), ('quad', -6.2, 3.52, 6.2, 3.64, -3.43, 'neon_bleu', True),
            *[('cyl', .42, 2.5, (-5.2 + k * 4.0 + d, .6, .1), 'bleu' if k % 2 == 0 else 'rouge', 8) for k in range(3) for d in (0, 2.7)], *[('flaque', -3.9 + 4 * k, -1.4, .8, .07) for k in range(3)], ('texte', 'LAVAGE', .75, (0, -3.42, 4.05), 'blanc_sale')],
    loin=[('box', (12.3, 6.0, 3.4), (0, .1, 0), 'blanc_sale'), ('box', (12.8, 7.0, .5), (0, .1, 3.4), 'petrole', {'haut': 'zinc'})])

A = q.accessoire
A('zone_enseigne_a', (5.2, 12.1, 1.3), 'haute', cases=(3, 1), pieces=[('pylone', 12.0, (('PRIMO', 'orange', 'blanc'), ('VERDO', 'petrole', 'jaune')), 'neon_orange')], note='Enseigne haute à deux caissons.')
A('zone_enseigne_b', (4.6, 10.1, 1.3), 'haute', cases=(3, 1), pieces=[('pylone', 10.0, (('SOLAR', 'gris_nuit', 'neon_orange'),), 'neon_bleu')], note='Enseigne haute de la station.')
A('zone_dino', (2.9, 4.4, 5.1), 'haute', cases=(3, 4), pieces=[('dino',)], note='Dinosaure de béton d’un mini-golf disparu. Curiosité de la zone.')

if __name__ == '__main__':
    q.fabriquer()
