"""Les Cèdres : villas blanches à grandes baies, maisons de pierre et d'ardoise, toits de tuiles, chalet de bois, manoir. Lumières basses la nuit."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _quartier import Quartier  # noqa: E402

q = Quartier('cedres')
SOBRE = dict(volets=None, eco=True)   # murs qu'on voit peu


def spots(*xy, z=.05):
    """Projecteurs au pied des murs : ils éclairent la façade et le sol autour."""
    return [('box', (.34, .2, .16), (x, y, z), 'fenetre_chaude', True) for x, y in xy]


# --- Villa moderne : boîte blanche en porte-à-faux sur un rez-de-chaussée de verre, garage de bois à toit planté ---------------------------------
q.batiment(
    'cedres_villa_moderne', taille=(22, 7.4, 15), graine=5, sol='pierre', note='Villa blanche à grandes baies, étage en porte-à-faux, garage double à toit planté.',
    volumes=[
        dict(plan=(-10.2, -3.4, 5.2, 6.2), rez=3.1, mur='blanc_sale', socle=None, attique=.45, bandeaux=None, descentes=False,
             facades=dict(avant='T2.4 T2.4 T2.2 P1.7 .3', gauche='T2 . T2', arriere='T2.4 T2.4 T2.4 S', droite='.'), style=dict(tour='gris_fonce', cadre='noir', clair=.36, marquise='blanc_sale', porte='bois'),
             toit=('terrasse', dict(creux=.4, sol='bois', couv='blanc')),
             dessus=[('garde_corps', [(-9.9, 5.9), (4.9, 5.9)], 0, 1.0, 'gris_fonce', True), ('garde_corps', [(4.9, 5.9), (4.9, -3.1)], 0, 1.0, 'gris_fonce', True), ('table_jardin', 3.0, 2.2, 90)]),
        dict(plan=(-10.7, -5.4, .6, 4.0), z=3.15, rez=3.15, mur='blanc', socle=None, attique=.5, bandeaux=None, descentes=False,
             facades=dict(avant='T3 T3 .3', gauche='. T2 .', arriere='T2 . T2', droite='. T1.6 .'), style=dict(tour='gris_fonce', cadre='noir', clair=.4),
             toit=('terrasse', dict(creux=.45, sol='zinc', couv='blanc')), dessus=[('champ_solaire', -8.6, -1.6, 0, 3, 2), ('lanterneau', (-1.6, 1.0, 0), 1.6, 1.6, .3, 'fenetre_chaude'), ('clim', (-9.2, 2.6, 0), 0)]),
        dict(plan=(5.2, -6.2, 10.5, 4.4), rez=3.0, mur='bois_clair', socle='gris_fonce', hsocle=.25, attique=.4, bandeaux=None, descentes=False,
             facades=dict(avant='G G', droite='. o o .', arriere='S .'), style=dict(tour='gris_fonce', garage='gris_fonce', cadre='noir'),
             toit=('terrasse', dict(creux=.3, sol='gazon', couv='blanc')), dessus=[('buisson', (6.4, 2.6, 0), .5, .6), ('buisson', (9.2, -4.4, 0), .45, .5, 'vert'), ('buisson', (8.6, 3.0, 0), .55, .7, 'vert')]),
    ],
    pieces=[('bloc', -10.7, -5.4, 3.02, .6, -3.4, 3.16, 'gris_fonce', {'sans': ''}), ('box', (.24, .24, 3.0), (-10.3, -5.1, .05), 'gris_fonce'), ('box', (.24, .24, 3.0), (-4.6, -5.1, .05), 'gris_fonce'),
            ('bac', -7.6, -6.8, 2.8, .7, .05, 'gris_fonce'), ('allee', 5.4, -7.4, 10.3, -6.2, 'beton_clair'), *spots((-10.5, -6.0), (-5.2, -6.0), (4.4, -5.9), (-10.9, 2.0), (-3, 6.7))])

# --- Maison de maître : pierre blonde, chaînes d'angle, avant-corps à fronton, ardoises et lucarnes ----------------------------------------------
q.batiment(
    'cedres_maitre', taille=(19, 12.6, 14), graine=8, sol='pierre', note='Maison de maître en pierre et ardoise, avant-corps, perron, lucarnes, jardin d’hiver.',
    volumes=[
        dict(plan=(-7.6, -4.4, 6.4, 5.2), rez=3.5, etages=2, etage=3.1, mur='pierre', socle='beton_clair', hsocle=.6, attique=.3,
             facades=dict(avant=['f f .1 . .1 f f', 'f f .1 . .1 f f'], droite=['.', 'f . f'], gauche=['f . f', 'f . f'], arriere=['F f S f F', 'f*5'], style_gauche=dict(volets=None), style_droite=SOBRE, style_arriere=SOBRE),
             style=dict(volets='blanc_sale', tour='blanc_sale', lf=1.1, hf=1.75, appui=.7, clair=.3), corniche=dict(color='blanc_sale', e=.34, h=.34), chaines='blanc_sale',
             toit=('quatre_pans', dict(f=3.7, debord=.4, matiere='ardoises', n=6)), lucarnes=dict(avant=2, style=dict(y=.7, prof=1.7, l=1.15, h=1.35, mur='blanc_sale', toit='ardoise'))),
        dict(plan=(-2.6, -5.5, 1.4, -4.4), rez=3.5, etages=2, etage=3.1, mur='pierre', socle='beton_clair', hsocle=.6, attique=.35,
             facades=dict(avant=['P', 'F1']), style=dict(tour='blanc_sale', lf=1.3, hf=1.8, marquise='zinc', porte='vert_fonce', clair=.9), chaines='blanc_sale', descentes=False,
             toit=('deux_pans', dict(f=1.5, axe='y', debord=.3, rive=.3, matiere='ardoises', n=3, pignon='.', bois='blanc_sale'))),
        dict(plan=(6.4, -3.0, 9.1, 3.6), rez=2.9, mur='blanc_sale', socle='beton_clair', hsocle=.5, attique=.15, bandeaux=None, descentes=False,
             facades=dict(avant='h', droite='h*3', arriere='h'), style=dict(tour='blanc_sale'), toit=('monopente', dict(f=.01, matiere='zinc', debord=.1))),
    ],
    pieces=[('souche', -6.4, .4, 9.2, .8, 1.5, 2.9, 'pierre', 3), ('souche', 5.2, .4, 9.2, .8, 1.5, 2.9, 'pierre', 3), ('box', (3.4, 1.5, .18), (-.6, -6.15, .05), 'beton_clair'),
            *spots((-7.2, -5.2), (-3.2, -6.4), (2.0, -6.4), (6.0, -5.2), (-8.3, .4))])

# --- Villa méditerranéenne : crépi crème, tuiles, patio devant, arcades, tour d'angle, garage couvert d'une pergola -------------------------------
q.batiment(
    'cedres_villa_tuiles', taille=(21, 8.8, 16), graine=12, sol='pierre', note='Villa à toits de tuiles autour d’un patio, arcades, petite tour, garage double sous une pergola.',
    volumes=[
        dict(plan=(-5.4, -1.2, 4.6, 6.6), rez=3.3, etages=2, etage=2.8, mur='creme', socle='pierre', hsocle=.4, attique=.15, bandeaux=None,
             facades=dict(avant=['A Q A', 'F f F'], droite=['.', '. f'], gauche=['.', 'f .'], arriere=['F F S', 'f f f'], style_arriere=SOBRE, style_droite=SOBRE),
             style=dict(volets='vert_fonce', tour='blanc_sale', boutique='bois_fonce', porte='bois_fonce', clair=.3), toit=('quatre_pans', dict(f=1.7, debord=.5, n=6)),
             sur=dict(avant=[('jardiniere', 5.0, 4.0, 1.4, 'rose')])),
        dict(plan=(-9.7, -6.6, -5.4, 5.4), rez=3.0, mur='creme', socle='pierre', hsocle=.4, attique=.15, bandeaux=None,
             facades=dict(avant='a', droite='. f f', gauche='f . f f', arriere='o'), style=dict(volets='vert_fonce', tour='blanc_sale', clair=.35), toit=('deux_pans', dict(f=1.5, axe='y', debord=.4, n=5, pignon='.')),
             sur=dict(gauche=[('treille', 4.6, 7.4, .2, 2.7)])),
        dict(plan=(-6.6, 2.2, -2.9, 5.9), z=5.4, rez=1.9,  mur='blanc_sale', socle=None, attique=.1, bandeaux=None, descentes=False, facades=dict(avant='a', droite='a', gauche='.', arriere='.'),
             style=dict(tour='creme', appui=.2, hf=1.0, clair=.9), toit=('quatre_pans', dict(f=1.1, debord=.35, n=3))),
        dict(plan=(4.6, -3.6, 9.8, 5.0), rez=2.9, mur='blanc_sale', socle='pierre', hsocle=.4, attique=.4, bandeaux=None, descentes=False,
             facades=dict(avant='G G', droite='. o .', arriere='S'), style=dict(tour='creme', garage='bois'), toit=('terrasse', dict(creux=.35, sol='dalles', couv='tuile_claire')),
             dessus=[('pergola', 5.4, -2.6, 9.0, 1.6, 0, 2.1), ('buisson', (9.0, 4.2, 0), .5, .8)]),
    ],
    pieces=[('souche', 2.6, 4.4, 6.8, .9, .6, 1.5, 'creme'), ('allee', 4.8, -7.8, 9.7, -3.6, 'creme'), ('muret_', -5.2, -7.2, -1.6, -7.2, .6, .3, .05, 'creme', 'tuile_claire', False), ('muret_', 1.6, -7.2, 4.4, -7.2, .6, .3, .05, 'creme', 'tuile_claire', False),
            ('cypres', -4.6, -6.2, .05, 4.2, .5), ('cyl', .75, .55, (-.2, -4.6, .05), 'pierre', 8, {'dessus': 'eau'}), ('cyl', .16, .9, (-.2, -4.6, .5), 'creme', 6), *spots((-5.0, -4.2), (3.9, -4.2), (-9.9, -7.2), (-3.4, -2.0), (3.4, -2.0))])

# --- Chalet contemporain : pierre en bas, bois en haut, grand pignon vitré sur la rue --------------------------------------------------------------
q.batiment(
    'cedres_chalet', taille=(16, 9.2, 14), graine=19, sol='bois', note='Chalet contemporain, pignon de verre, balcon filant, toit de zinc débordant.',
    volumes=[
        dict(plan=(-6.6, -4.6, 6.6, 5.6), rez=3.0, etages=2, etage=2.5, mur='bois_clair', mur_rez='pierre', socle=None, attique=.05, bandeaux='bois_fonce', descentes=False,
             facades=dict(avant=['T2 P1.4 T2', '.'], droite=['f . f', 'd . d'], gauche=['. T1.4 .', 'd . d'], arriere=['S . F F', '. d d .'], style_arriere=SOBRE),
             style=dict(tour='bois_fonce', cadre='bois_fonce', clair=.4, marquise='bois_fonce'), toit=('deux_pans', dict(f=3.5, axe='y', debord=.9, rive=1.3, matiere='zinc', pignon='.', velux=[(0, 1.2, .5), (0, -2.4, .5), (1, .5, .5)]))),
    ],
    pieces=[*[('forme', [(a, 3.35), (b, 3.35), (b, 5.45 + 3.5 * (1 - abs(b) / 6.6) - .45), (a, 5.45 + 3.5 * (1 - abs(a) / 6.6) - .45)], -4.68, c, n) for a, b, c, n in ((-5.2, -2.7, 'verre_bleu', False), (-2.6, -.08, 'fenetre_chaude', True), (.08, 2.6, 'fenetre_chaude', True), (2.7, 5.2, 'verre', False))],
            *[('box', (.14, .1, h), (x, -4.72, 3.3), 'bois_fonce') for x, h in ((-5.27, 2.3), (-2.65, 3.75), (0, 5.1), (2.65, 3.75), (5.27, 2.3))], ('box', (10.5, .1, .14), (0, -4.72, 5.3), 'bois_fonce'),
            ('bloc', -6.6, -6.0, 2.95, 6.6, -4.6, 3.12, 'bois_fonce', {'sans': ''}), ('garde_corps', [(-6.5, -5.9), (6.5, -5.9)], 3.12, 1.0, 'bois_fonce', True), *[('box', (.2, .2, 2.9), (x, -5.8, .05), 'bois_fonce') for x in (-6.4, 6.4)],
            ('souche', 3.6, 1.6, 6.4, 1.3, .8, 2.7, 'pierre', 2), ('box', (1.6, .8, 1.3), (-7.1, 1.4, .05), 'bois', {'haut': 'bois_clair'}), ('table_jardin', 7.1, -1.2, 90), *spots((-5.6, -6.4), (5.6, -6.4), (-7.3, 4), (7.3, 3.4))])

# --- Le manoir : corps central, deux ailes, quatre tourelles, perron -------------------------------------------------------------------------------
ARD = dict(matiere='ardoises')


def tour(x, y, n, r=2.3, rez=4.2, etage=3.6):
    k = r * .586
    return dict(plan=(x - r, y - r, x + r, y + r), rez=rez, etages=n, etage=etage, mur='pierre', socle='beton_clair', hsocle=.7, attique=.35, coins={c: k for c in ('avg', 'avd', 'ard', 'arg')}, bandeaux='blanc_sale', descentes=False,
                facades=dict(avant=['f'] * n, avg=['f', 'f', 'f'], avd=['f', 'f', 'f'], autres='.', style_avant=dict(eco=True), style_avg=dict(eco=True), style_avd=dict(eco=True)), style=dict(tour='blanc_sale', lf=.8, hf=1.9, appui=.9, clair=.45),
                toit=('rien',))


q.batiment(
    'cedres_manoir', taille=(36, 19.5, 22), repere=True, graine=27, sol='pierre', note='Le manoir : corps central à fronton, deux ailes, quatre tourelles, perron, terrasse.',
    volumes=[
        dict(plan=(-7.4, -5.4, 7.4, 7.6), rez=4.4, etages=3, etage=3.6, mur='pierre', socle='beton_clair', hsocle=.8, attique=.4,
             facades=dict(avant=['f . f', 'F . F', 'f . f'], arriere=['F F S F F', 'f*5', 'f . f . f'], droite=['.', '.', 'f f'], gauche=['.', '.', 'f f'], style_arriere=SOBRE, style_droite=SOBRE, style_gauche=SOBRE),
             style=dict(tour='blanc_sale', lf=1.25, hf=2.1, appui=.8, clair=.42), corniche=dict(color='blanc_sale', e=.4, h=.4), chaines='blanc_sale',
             toit=('mansarde', dict(f=3.2, retrait=1.7, n=5, **ARD)), lucarnes=dict(avant=0, droite=2, style=dict(y=.7, prof=1.2, l=1.1, h=1.5, mur='blanc_sale', toit='ardoise'))),
        dict(plan=(-3.0, -7.4, 3.0, -5.4), rez=4.4, etages=3, etage=3.6, mur='pierre', socle='beton_clair', hsocle=.8, attique=.4, descentes=False,
             facades=dict(avant=['a H1.5 a', 'F F F', 'f f f']), style=dict(tour='blanc_sale', lf=1.05, hf=2.2, clair=.8, porte='vert_fonce'), corniche=dict(color='blanc_sale', e=.35, h=.4),
             toit=('deux_pans', dict(f=2.4, axe='y', debord=.35, rive=.3, n=4, bois='blanc_sale', **ARD))),
        *[dict(plan=(x0, -3.6, x1, 6.2), rez=4.2, etages=2, etage=3.6, mur='pierre', socle='beton_clair', hsocle=.7, attique=.35,
               facades=dict(avant=['F F F', 'f f f'], arriere=['F . F', 'f . f'], **{cote: ['f . f', 'f . f']}, autres='.', style_arriere=SOBRE, **{'style_' + cote: SOBRE}), style=dict(tour='blanc_sale', lf=1.2, hf=2.0, clair=.4),
               corniche=dict(color='blanc_sale', e=.32, h=.34), toit=('quatre_pans', dict(f=3.6, debord=.4, n=6, **ARD)), lucarnes=dict(avant=2, style=dict(y=.7, prof=1.7, l=1.1, h=1.4, mur='blanc_sale', toit='ardoise')))
          for x0, x1, cote in ((-15.4, -7.4, 'gauche'), (7.4, 15.4, 'droite'))],
        tour(-7.6, -5.6, 3), tour(7.6, -5.6, 3), tour(-15.4, -3.6, 2, 2.2), tour(15.4, -3.6, 2, 2.2),
    ],
    loin=[('cyl', r, h, (x, y, z), 'ardoise', 6, {'r2': 0, 'bouts': ''}) for x, y, z, r, h in ((-7.6, -5.6, 11.7, 2.75, 6.2), (7.6, -5.6, 11.7, 2.75, 6.2), (-15.4, -3.6, 8.1, 2.65, 5.4), (15.4, -3.6, 8.1, 2.65, 5.4))],
    pieces=[*[('box', (7.6 - i * .9, 1.6 - i * .45, .16), (0, -8.2 + i * .22, .05 + i * .16), 'beton_clair') for i in range(3)], *[('box', (.6, .6, 1.1), (x, -9.2, .05), 'blanc_sale', {'haut': 'beton_clair'}) for x in (-4.2, 4.2)],
            *[('boule', (x, -9.2, 1.5), .42, 'feuillage', {'bas': 'vert_fonce'}) for x in (-4.2, 4.2)],
            ('souche', -4.6, 3.6, 17.4, 1.7, .8, 1.9, 'pierre', 3), ('souche', 4.6, 3.6, 17.4, 1.7, .8, 1.9, 'pierre', 3), ('souche', -11.4, 2.6, 10.6, 1.4, .8, 2.6, 'pierre', 2), ('souche', 11.4, 2.6, 10.6, 1.4, .8, 2.6, 'pierre', 2),
            *[('fleche', x, y, z, r, h) for x, y, z, r, h in ((-7.6, -5.6, 11.7, 2.75, 6.2), (7.6, -5.6, 11.7, 2.75, 6.2), (-15.4, -3.6, 8.1, 2.65, 5.4), (15.4, -3.6, 8.1, 2.65, 5.4))],
            ('haie', -13.6, -7.4, -5.6, -9.0, .7, .7, .05), ('haie', 5.6, -9.0, 13.6, -7.4, .7, .7, .05),
            *spots((-10, -8.9), (10, -8.9), (-5.2, -8.6), (5.2, -8.6), (-13.2, -6.6), (13.2, -6.6), (-17.6, -5.8), (17.6, -5.8), (-2.6, -8.9), (2.6, -8.9), (0, 8.4))])

# --- Pavillon du gardien, au bord des allées ---------------------------------------------------------------------------------------------------------
q.batiment(
    'cedres_gardien', taille=(8, 6.4, 7), graine=31, sol='pierre', note='Pavillon de gardien, pierre et ardoise, lumière toujours allumée.',
    volumes=[dict(plan=(-3.1, -2.5, 3.1, 2.7), rez=2.9, mur='pierre', socle='beton_clair', hsocle=.45, attique=.2, bandeaux=None, descentes=False, chaines='blanc_sale',
                  facades=dict(avant='f P f', droite='f', gauche='f', arriere='o S'), style=dict(tour='blanc_sale', volets=None, clair=.95, porte='vert_fonce', marquise='ardoise', lf=1.0), toit=('quatre_pans', dict(f=2.6, debord=.45, n=5, **ARD)))],
    pieces=[('souche', 1.9, .8, 3.8, .7, .5, 1.9, 'pierre', 1), ('box', (.5, .3, .5), (3.3, -2.2, 2.4), 'metal_fonce'), ('bac', -2.0, -3.0, 1.3, .5, .05, 'blanc_sale'), *spots((2.4, -3.0), (-3.6, 1.4))])

# --- L'orangerie : salon de thé du Jardin des Ifs ------------------------------------------------------------------------------------------------------
q.batiment(
    'cedres_orangerie', taille=(14, 6.6, 9), graine=23, sol='pierre', note='Orangerie devenue salon de thé : pavillon à verrière, deux ailes vitrées. Enseigne discrète.',
    volumes=[
        dict(plan=(-3.2, -3.9, 3.2, 3.4), rez=4.0, mur='blanc_sale', socle='pierre', hsocle=.4, attique=.15, bandeaux=None, descentes=False,
             facades=dict(avant='. v2 .', arriere='S'), style=dict(tour='vert_fonce', boutique='vert_fonce'), toit=('berceau', dict(f=2.2, n=6, verre=True, allume=.35)),
             sur=dict(avant=[('enseigne', 1.6, 4.8, 3.1, None, .36, 'vert_fonce', 'neon_or', True)])),
        *[dict(plan=(x0, -3.2, x1, 2.9), rez=3.5, mur='blanc_sale', socle='pierre', hsocle=.4, attique=.3, bandeaux=None, descentes=False,
               facades=dict(avant='T T', **{c: 'T T'}, arriere='f f', style_arriere=SOBRE), style=dict(tour='vert_fonce', cadre='vert_fonce', clair=.55), toit=('terrasse', dict(creux=.25, sol='zinc', couv='blanc'))) for x0, x1, c in ((-6.6, -3.2, 'gauche'), (3.2, 6.6, 'droite'))],
    ],
    pieces=[*spots((-4, -4.0), (4, -4.0), (-1.6, -4.3), (1.6, -4.3))])

# --- Jardins -------------------------------------------------------------------------------------------------------------------------------------------
A = q.accessoire
A('cedres_cedre', (8.4, 9.6, 8), 'haute', cases=(1, 1), note='Cèdre : tronc fort, branches en plateaux décalés, cime plate.', pieces=[
    ('tube', (0, 0, 0), (.2, 0, 4.4), .36, 'bois_fonce', 6), ('tube', (.2, 0, 4.4), (-.1, .1, 8.4), .2, 'bois_fonce', 5),
    *[('cyl', r, h, (x, y, z), c, 7, {'r2': r * .74, 'bouts': 'tb', 'dessus': d}) for x, y, z, r, h, c, d in (
        (1.1, -.6, 2.9, 2.95, .55, 'vert_fonce', 'feuillage'), (-1.5, .9, 3.9, 2.6, .55, 'feuillage', 'vert_fonce'), (.9, 1.0, 5.0, 2.6, .5, 'vert_fonce', 'feuillage'), (-.9, -.9, 5.9, 2.25, .5, 'feuillage', 'vert_fonce'), (.5, .2, 7.0, 2.0, .5, 'vert_fonce', 'feuillage'), (-.2, .1, 8.2, 1.35, .6, 'feuillage', 'feuillage'))]])
A('cedres_if', (1, 2.6, 1), 'basse', cases=(1, 1), note='If taillé : une boule sur un cône, dans un bac de pierre.', pieces=[
    ('box', (.95, .95, .5), (0, 0, 0), 'blanc_sale', {'haut': 'bois_fonce'}), ('cyl', .52, 1.35, (0, 0, .45), 'feuillage', 8, {'r2': .16}), ('boule', (0, 0, 2.05), .5, 'feuillage', {'bas': 'vert_fonce'})])
A('cedres_lumiere', (.3, .75, .3), 'aucune', cases=(1, 1), note='Lumière basse de jardin.', pieces=[
    ('box', (.12, .12, .4), (0, 0, 0), 'gris_nuit', {'sans': 'bt'}), ('box', (.24, .24, .28), (0, 0, .4), 'neon_orange', True, {'sans': 'bt'}), ('box', (.32, .32, .07), (0, 0, .68), 'gris_nuit')])
A('cedres_bassin', (14.8, .7, 6.8), 'basse', graine=4, note='Grand bassin de nage, éclairé sous la margelle la nuit.', pieces=[
    ('piscine', 0, 0, 13.8, 6), *[('plat', x0, y0, x1, y1, .172, 'neon_cyan', True) for x0, y0, x1, y1 in ((-6.7, 2.72, 6.7, 2.86), (-6.7, -2.86, 6.7, -2.72), (-6.76, -2.7, -6.62, 2.7), (6.62, -2.7, 6.76, 2.7))],
    ('box', (.7, 1.6, .3), (-6.9, 0, .12), 'blanc_sale')])
A('cedres_piscine', (8.4, .7, 4.4), 'basse', graine=2, note='Petite piscine éclairée la nuit, à la place de `piscine`.', pieces=[
    ('piscine', 0, 0), *[('plat', x0, y0, x1, y1, .172, 'neon_cyan', True) for x0, y0, x1, y1 in ((-3.6, 1.55, 3.6, 1.68), (-3.6, -1.68, 3.6, -1.55), (-3.68, -1.55, -3.55, 1.55), (3.55, -1.55, 3.68, 1.55))]])
A('cedres_tennis', (12, .1, 12), 'aucune', note='Demi-court en terre battue : deux se font face, le filet au milieu, du côté +Z.', pieces=[
    ('bloc', -6, -6, 0, 6, 6, .05, 'tuile_moyenne', {'sans': 'b'}), ('plat', -4.3, -6, 4.3, 3.2, .06, 'tuile_claire'),
    *[('plat', x0, y0, x1, y1, .075, 'blanc_sale') for x0, y0, x1, y1 in ((-4.3, 3.1, 4.3, 3.2), (-4.3, -6, -4.2, 3.1), (4.2, -6, 4.3, 3.1), (-3.3, -6, -3.2, 3.1), (3.2, -6, 3.3, 3.1), (-3.2, -1.1, 3.2, -1), (-.05, -6, .05, -1.1))]])
A('cedres_filet', (10, 1.1, .12), 'basse', cases=(10, 1), note='Filet de tennis, le long de X.', pieces=[
    ('bloc', -4.9, -.02, .1, 4.9, .02, .92, 'gris_nuit'), ('bloc', -4.9, -.04, .92, 4.9, .04, 1.0, 'blanc_sale'), *[('box', (.12, .12, 1.1), (x, 0, 0), 'vert_fonce') for x in (-4.94, 4.94)]])
A('cedres_rosiers', (3, .8, 1.1), 'aucune', cases=(3, 1), graine=6, note='Plate-bande de rosiers.', pieces=[
    ('box', (3, 1.0, .18), (0, 0, 0), 'pierre', {'haut': 'bois_fonce'}), *[('buisson', (x, y, .15), .3, .55, 'feuillage' if i % 2 else 'vert') for i, (x, y) in enumerate(((-1.1, .1), (-.4, -.1), (.35, .12), (1.1, -.05)))],
    *[('box', (.2, .2, .18), (x, y, .62), c) for x, y, c in ((-1.2, -.05, 'rose'), (-.95, .2, 'rose'), (-.45, .05, 'rouge'), (-.3, -.22, 'blanc_sale'), (.3, .0, 'rose'), (.5, .2, 'rouge'), (1.05, -.2, 'blanc_sale'), (1.2, .1, 'rose'))]])
A('cedres_parterre', (8, 1.6, 8), 'aucune', graine=9, note='Broderie de buis à la française, un if au milieu.', pieces=[
    ('plat', -3.9, -3.9, 3.9, 3.9, .03, 'creme'), *[('bloc', *b, 'feuillage', {'haut': 'vert', 'sans': 'b'}) for k in (-1, 1) for j in (-1, 1) for b in (
        (min(k * .8, k * 3.9), min(j * 3.55, j * 3.9), 0, max(k * .8, k * 3.9), max(j * 3.55, j * 3.9), .45), (min(k * 3.55, k * 3.9), min(j * .8, j * 3.55), 0, max(k * 3.55, k * 3.9), max(j * .8, j * 3.55), .45),
        (min(k * .8, k * 1.15), min(j * 1.15, j * 3.55), 0, max(k * .8, k * 1.15), max(j * 1.15, j * 3.55), .45), (min(k * .8, k * 3.55), min(j * .8, j * 1.15), 0, max(k * .8, k * 3.55), max(j * .8, j * 1.15), .45))],
    *[('plat', min(k * 1.3, k * 3.4), min(j * 1.3, j * 3.4), max(k * 1.3, k * 3.4), max(j * 1.3, j * 3.4), .12, 'rose' if k == j else 'violet') for k in (-1, 1) for j in (-1, 1)],
    ('cyl', .55, 1.5, (0, 0, 0), 'feuillage', 8, {'r2': .1})])
A('cedres_transats', (3, .9, 2.1), 'basse', note='Deux bains de soleil et une table basse.', pieces=[
    *[p for x in (-.95, .95) for p in (('box', (.7, 1.35, .1), (x, -.3, .3), 'blanc_sale'), ('box', (.7, .75, .1), (x, .6, .36), 'blanc_sale', {'rx': 40}), ('box', (.6, 1.2, .3), (x, -.3, 0), 'bois', {'sans': 'bt'}))], ('cyl', .25, .4, (0, 0, 0), 'bois_clair', 6)])
A('cedres_grille', (10, 4.0, 1.0), 'haute', cases=(10, 1), note='Grille du manoir : deux piliers à lanterne, deux vantaux, toujours fermée.', pieces=[
    *[p for x in (-4.3, 4.3) for p in (('box', (1.0, 1.0, 3.0), (x, 0, 0), 'pierre'), ('box', (1.2, 1.0, .18), (x, 0, 3.0), 'blanc_sale', {'sans': ''}), ('box', (.36, .36, .5), (x, 0, 3.18), 'fenetre_chaude', True, {'sans': 'bt'}), ('cyl', .34, .3, (x, 0, 3.68), 'noir', 4, {'r2': .04}))],
    *[('bloc', x0, -.04, z, x1, .04, z + .1, 'gris_nuit') for x0, x1 in ((-3.75, -.05), (.05, 3.75)) for z in (.15, 1.5)],
    *[('box', (.06, .06, 2.0 + .75 * (1 - abs(x) / 3.75)), (x, 0, .1), 'gris_nuit', {'sans': 'b', 'haut': 'laiton'}) for x in [(i + .5) * 7.5 / 18 - 3.75 for i in range(18)]]])
A('cedres_pavillon', (6, 5.2, 6), 'aucune', note='Pavillon de bois au bord de l’eau, une lanterne au milieu.', pieces=[
    ('cyl', 2.95, .16, (0, 0, 0), 'bois', 8, {'dessus': 'bois_clair'}), *[('box', (.16, .16, 2.7), (2.5 * math.cos(a), 2.5 * math.sin(a), .16), 'blanc_sale') for a in [math.pi / 4 * (i + .5) for i in range(8)]],
    ('cyl', 2.95, 1.5, (0, 0, 2.86), 'ardoise', 8, {'r2': .9, 'bouts': 'b'}), ('cyl', .9, .3, (0, 0, 4.3), 'blanc_sale', 8, {'bouts': ''}), ('cyl', 1.05, .6, (0, 0, 4.6), 'ardoise', 8, {'r2': 0, 'bouts': 'b'}), ('box', (.3, .3, .4), (0, 0, 2.3), 'fenetre_chaude', True, {'sans': ''}),
    ('box', (2.6, .5, .45), (0, 1.9, .16), 'bois_fonce')])

if __name__ == '__main__':
    q.fabriquer()
