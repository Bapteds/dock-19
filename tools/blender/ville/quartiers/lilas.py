"""Les Lilas : pavillons clairs, toits de tuiles, volets de couleur, jardins."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _quartier import Quartier  # noqa: E402

q = Quartier('lilas')

q.batiment(
    'lilas_maison_a', remplace='bloc_maison', graine=6, sol='gazon', note='Pavillon à étage, garage attenant à terrasse, porche, volets.',
    volumes=[
        dict(plan=(-4.4, -3.0, 1.7, 3.7), rez=2.75, etages=2, etage=.95, mur='creme', socle='pierre', hsocle=.45, attique=.1, bandeaux=None, usure=3, taches=('pierre', 'tissu_beige', 'blanc_sale'),
             facades=dict(avant=['f1.3 P', '.'], droite=['. .', '.'], gauche=['f f', '.'], arriere=['F f', '.']), style=dict(volets='vert', porte='vert_fonce', tour='blanc_sale', marquise='tuile_claire'),
             toit=('deux_pans', dict(f=2.5, axe='x', matiere='tuiles', n=8, pignon='f', velux=[(0, -1.6, .45), (1, .8, .5)])),
             sur=dict(avant=[('jardiniere', 1.75, .52)], gauche=[('coffret', 6.2, .8)], arriere=[('lampe_mur', 3.1, 2.3)])),
        dict(plan=(1.7, -2.2, 4.6, 3.4), rez=2.75, etages=1, mur='creme', socle='pierre', hsocle=.45, attique=.35, bandeaux=None, facades=dict(avant='G', droite='o .', arriere='S'), style=dict(tour='blanc_sale'),
             toit=('terrasse', dict(creux=.3, sol='gravier')), dessus=[('clim', (.0 + 3.6, 2.4, 0), 0, 1.0, .8, .6), ('tuyau', (2.4, -.8, 0), .6), ('carton', (2.5, 2.3, 0), .5, 20), ('flaque', 3.6, -.6, .5, 0)]),
    ],
    pieces=[
        ('allee', 1.8, -4.5, 4.5, -2.2, 'beton_clair'), ('allee', -.6, -4.5, .4, -3.7, 'pierre', .55),
        ('haie', -4.8, -4.15, -1.2, -4.15, .7, .5), 
        ('buisson', (-2.7, -3.45, .05), .34, .5, 'vert'), ('boite_lettres', .95, -4.2), ('poubelle', (1.35, -2.6, .05), 6), ('poubelle', (1.36, -1.95, .05), -4, 'jaune'),
        ('souche', -2.9, 1.3, 4.6, .9, .55, 2.1, 'brique'), ('antenne', (.9, .5, 6.2), .9, 20), ('parabole', (-3.9, -.4, 5.6), 25), ('pneu', (4.72, 2.9, .05)),
    ])


def veranda(x0, y0, x1, y1, h=2.35, haut=2.95):
    """Véranda contre le mur du fond (y0) : soubassement, vitres, toit de verre en pente."""
    p, n = [('bloc', x0, y0, .05, x1, y1, .5, 'blanc_sale', {'sans': 'bf'})], max(2, round((x1 - x0) / 1.3))
    p += [('face', [(x1, y1, .5), (x0, y1, .5), (x0, y1, h), (x1, y1, h)], 'verre_bleu'), ('face', [(x0, y1, .5), (x0, y0, .5), (x0, y0, haut), (x0, y1, h)], 'verre_clair'),
          ('face', [(x1, y0, .5), (x1, y1, .5), (x1, y1, h), (x1, y0, haut)], 'verre_clair'), ('face', [(x0 - .1, y0, haut), (x0 - .1, y1 + .15, h), (x1 + .1, y1 + .15, h), (x1 + .1, y0, haut)][::1], 'verre_ciel')]
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        p += [('box', (.09, .09, h - .5), (x, y1 + .02, .5), 'blanc_sale', {'sans': 'bt'}), ('tube', (x, y0, haut + .03), (x, y1 + .15, h + .03), .04, 'blanc_sale', 4)]
    return p + [('box', (x1 - x0 + .3, .14, .12), ((x0 + x1) / 2, y1 + .1, h - .06), 'blanc_sale', {'sans': ''})]


CALME = dict(clair=.13, froid=.0)
ECO = dict(eco=True)

q.batiment(
    'lilas_maison_b', taille=(13, 5.4, 10), graine=11, sol='gazon', note='Plain-pied, toit à quatre pans, garage intégré, porche.',
    volumes=[dict(plan=(-5.9, -3.6, 5.9, 4.0), rez=2.8, mur='crepi_rose', socle='pierre', hsocle=.45, attique=.1, usure=2, taches=('pierre', 'tissu_beige'),
                  facades=dict(avant='f2 f1.6 P1.6 .0.8 G2.8', droite='. o .', gauche='f f', arriere='o S f F f'), style=dict(volets='bois', porte='rouge_fonce', tour='blanc_sale', marquise='tuile_rose', **CALME),
                  toit=('quatre_pans', dict(f=2.1, couleurs=('tuile_rose', 'tuile_moyenne'), n=6)), sur=dict(avant=[('jardiniere', 1.7, .52, 1.2, 'rose')]))],
    pieces=[('allee', 2.6, -5, 5.6, -3.6, 'beton_clair'), ('allee', -.6, -5, .5, -4.3, 'pierre'), ('souche', -2.6, 1.6, 4.0, .9, .55, 1.6, 'brique'), ('parabole', (5.0, 3.2, 3.1), 200),
            ('buisson', (-4.6, -4.1, .05), .42, .7), ('buisson', (-1.5, -4.1, .05), .36, .55), ('poubelle', (6.2, -2.6, .05), 4), ('allee', -4.4, 4.0, .6, 5, 'pierre')])

q.batiment(
    'lilas_maison_c', taille=(10, 8, 10), graine=23, sol='gazon', note='Maison à étage, ardoises, véranda sur le jardin.',
    volumes=[dict(plan=(-4.3, -3.7, 4.3, 2.4), rez=2.8, etages=2, etage=2.6, mur='volet_bleu', socle='pierre', hsocle=.45, attique=.05, usure=1, bandeaux=None,
                  facades=dict(avant=['f2 P1.7 f2', 'f2 f1.7 f2'], droite=['o f', 'f f'], gauche=['f .', 'f .'], arriere=['. F2 . S', 'f f f'], style_arriere=ECO), style=dict(volets='blanc', porte='bois_fonce', tour='blanc_sale', marquise='ardoise', **CALME),
                  toit=('deux_pans', dict(f=2.3, matiere='ardoises', n=6, pignon='O', velux=[(0, -2.1, .4), (1, 1.6, .45)])), sur=dict(gauche=[('coffret', 5.2, .8)]))],
    pieces=[*veranda(-3.6, 2.4, 1.0, 4.6), ('allee', -.6, -5, .6, -4.3, 'pierre'), ('souche', 2.9, 1.0, 6.4, 1.0, .55, 1.7, 'brique'),
            ('buisson', (-3.4, -4.2, .05), .45, .8), ('buisson', (2.6, -4.2, .05), .42, .7)])

q.batiment(
    'lilas_maison_d', taille=(14, 6.6, 10), graine=31, sol='gazon', note='Longère de brique en L, aile à pignon sur rue.',
    volumes=[dict(plan=(-6.3, -.9, 6.3, 4.2), rez=2.75, mur='brique', socle='beton', hsocle=.4, attique=.1, usure=2, taches=('brique_fonce', 'tuile'),
                  facades=dict(avant='.4.6 .0.5 P1.7 f2.4 f2.6', droite='F', gauche='f', arriere='f F f . S'), style=dict(volets='blanc_sale', porte='vert_fonce', tour='beton_clair', marquise='tuile_claire', **CALME),
                  toit=('deux_pans', dict(f=2.2, n=6, pignon='O', velux=[(0, 2.4, .45), (1, -1.6, .5)]))),
             dict(plan=(-6.0, -4.3, -1.9, 1.0), rez=2.75, mur='brique', socle='beton', hsocle=.4, attique=.1, descentes=False,
                  facades=dict(avant='d', droite='f .', gauche='f .'), style=dict(volets='blanc_sale', tour='beton_clair', **CALME), toit=('deux_pans', dict(f=1.75, axe='y', n=5, pignon='O')))],
    pieces=[('allee', -.6, -5, .6, -1.6, 'pierre', .6), ('souche', 4.2, 1.7, 4.4, .9, .55, 1.4, 'brique_fonce'), ('haie', 1.4, -4.6, 6.4, -4.6, .8, .5),
            ('buisson', (2.2, -1.5, .05), .4, .6), ('allee', -3.6, 4.2, 2.6, 5, 'pierre')])

q.batiment(
    'lilas_maison_e', taille=(9, 7, 12), graine=42, sol='gazon', note='Maison étroite, pignon sur rue, bow-window, pergola au fond.',
    volumes=[dict(plan=(-3.8, -4.7, 3.8, 3.2), rez=2.8, etages=2, etage=1.1, mur='sauge', socle='pierre', hsocle=.45, attique=.05, usure=1, bandeaux=None,
                  facades=dict(avant=['w2.6 P1.7 f2.6', '.'], droite=['f o f', '.'], gauche=['. f f', '.'], arriere=['F S', '.']), style=dict(volets='rouge_fonce', porte='rouge_fonce', tour='blanc_sale', marquise='tuile_claire', **CALME),
                  toit=('deux_pans', dict(f=2.9, axe='y', n=6, pignon='f', velux=[(0, -1.0, .4), (1, 1.4, .45)])))],
    pieces=[('allee', -.6, -6, .6, -5.3, 'pierre'), ('souche', -1.6, .6, 4.6, .9, .55, 2.6, 'brique'), ('pergola', -3.2, 3.5, 1.2, 5.6, .05, 2.2), ('allee', -3.5, 3.2, 1.5, 5.9, 'bois_clair'), ('parabole', (3.9, 2.4, 3.4), 90),
            ('buisson', (2.2, -5.2, .05), .42, .7), ('poubelle', (4.15, -2.2, .05), 90)])

q.batiment(
    'lilas_maison_f', taille=(12, 9, 10), graine=57, sol='gazon', note='Maison de maître en pierre, quatre pans, lierre, deux cheminées.',
    volumes=[dict(plan=(-5.0, -3.6, 5.0, 3.9), rez=3.0, etages=2, etage=2.7, mur='pierre', socle='beton', hsocle=.5, attique=.1, usure=2, taches=('crepi', 'tissu_beige'), bandeaux='blanc_sale',
                  facades=dict(avant=['f2.2 P1.8 f2.2', 'f2.2 f1.8 f2.2'], droite=['f o', 'f f'], gauche=['. f', 'f .'], arriere=['f F S .', 'f . f'], style_arriere=ECO), style=dict(volets='volet_bleu', porte='volet_bleu', tour='blanc_sale', marquise='ardoise', **CALME),
                  toit=('quatre_pans', dict(f=2.3, matiere='ardoises', n=6)), sur=dict(gauche=[('treille', .3, 4.2, .2, 4.6)]))],
    pieces=[('allee', -.7, -5, .7, -4.3, 'pierre'), ('souche', -2.6, .3, 6.6, 1.0, .6, 1.9, 'pierre'), ('haie', -5.6, -4.5, -1.2, -4.5, .7, .5), ('haie', 1.2, -4.5, 5.6, -4.5, .7, .5),
            ('allee', -3.0, 3.9, 2.0, 5, 'pierre')])

q.batiment(
    'lilas_maison_g', taille=(13, 6.6, 10), graine=64, sol='gazon', note='Pavillon clair et son extension à toit planté, grandes baies sur le jardin.',
    volumes=[dict(plan=(-1.7, -3.6, 5.8, 3.0), rez=2.8, etages=2, etage=.9, mur='creme', socle='pierre', hsocle=.45, attique=.05, usure=2, bandeaux=None,
                  facades=dict(avant=['P2.4 f2 f2.3', '.'], droite=['f o', '.'], arriere=['f S .', '.']), style=dict(volets='volet_bleu', porte='volet_bleu', tour='blanc_sale', marquise='tuile_claire', **CALME),
                  toit=('deux_pans', dict(f=2.5, n=6, pignon='f', velux=[(0, 1.7, .5), (1, -.8, .45)]))),
             dict(plan=(-5.9, -2.0, -1.7, 4.0), rez=2.9, mur='blanc_sale', socle='beton', hsocle=.3, attique=.3, usure=0,
                  facades=dict(avant='T', gauche='. T2', arriere='T'), style=dict(tour='bois', cadre='gris_nuit', **CALME), toit=('terrasse', dict(creux=.25, sol='gazon', couv='bois')),
                  dessus=[('buisson', (-4.6, 2.6, 0), .4, .5), ('flaque', -3.2, .4, .5, .02)])],
    pieces=[('allee', -.6, -5, .6, -4.3, 'pierre'), ('souche', 3.8, .9, 4.6, .9, .55, 2.0, 'brique'), ('allee', -5.9, 4.0, 2.4, 5, 'bois_clair'),
            ('buisson', (2.4, -4.1, .05), .4, .65), ('poubelle', (6.1, -1.6, .05), 90)])

q.variante('lilas_maison_b2', 'lilas_maison_b', graine=19, miroir=True, echange={'crepi_rose': 'blanc_sale', 'bois': 'volet_bleu', 'rouge_fonce': 'volet_bleu', 'tuile_rose': 'ardoise', 'tuile_moyenne': 'gris_fonce', 'rose': 'jaune'})

q.batiment(
    'lilas_immeuble_a', taille=(16, 12, 13), graine=71, sol='trottoir', note='Petit immeuble de trois niveaux, balcons, toit de tuiles.',
    volumes=[dict(plan=(-7.1, -5.0, 7.1, 5.3), rez=3.3, etages=3, etage=2.8, mur='creme', socle='pierre', attique=.15, usure=2, mur_rez='pierre',
                  facades=dict(avant=['f2 f2 H2.6 f2 f2', 'B2.6 f1.6 f1.8 f1.6 B2.6'], droite=['. f .', 'f . f'], gauche=['f . .', 'f . f'], arriere=['f S . f', 'f f . f'], style_arriere=ECO, style_droite=ECO, style_gauche=ECO),
                  style=dict(volets='vert', porte='vert_fonce', tour='blanc_sale', balcon='crepi_rose', clair=.16, froid=0), toit=('quatre_pans', dict(f=2.7, n=6, debord=.5)), sur=dict(droite=[('coffret', 1.0, .9)]))],
    pieces=[('haie', -6.6, -5.8, -1.8, -5.8, .7, .6), ('haie', 1.8, -5.8, 6.6, -5.8, .7, .6), ('souche', -3.4, 1.4, 10.0, 1.2, .6, 2.3, 'brique'), ('souche', 3.4, -1.0, 10.4, 1.2, .6, 1.8, 'brique'), ('antenne', (0, 0, 12), 1.0, 20)])

q.batiment(
    'lilas_cafe', taille=(12, 8, 10), graine=83, sol='trottoir', note='Café-tabac du quartier, logement au-dessus, store et bancs.',
    volumes=[dict(plan=(-5.2, -3.6, 5.2, 4.1), rez=3.5, etages=2, etage=1.6, mur='creme', socle='bois_fonce', attique=.05, usure=2, bandeaux=None,
                  facades=dict(avant=['V2 v1.4 V2', '.'], droite=['f .', '.'], gauche=['. f', '.'], arriere=['S . f', '.'], style_arriere=ECO), style=dict(boutique='vert_fonce', tour='blanc_sale', volets='vert', **CALME),
                  toit=('deux_pans', dict(f=2.6, n=6, pignon='f', velux=[(0, -2.4, .45), (0, 2.2, .45)])), sur=dict(avant=[('enseigne', .4, 10.0, 3.7, 'LE MUGUET', .75, 'vert_fonce', 'blanc_sale'), ('store', .4, 10.0, 3.5, 1.2, ('vert', 'blanc_sale')), ('drapeau', 10.1, 3.9, 'rouge_fonce', 'rond', 'neon_orange')]))],
    pieces=[('souche', 3.4, 1.2, 6.0, 1.0, .6, 2.0, 'brique'), ('bac', -5.3, -4.4, 1.0, .6, .05), ('bac', 5.3, -4.4, 1.0, .6, .05), ('poubelle', (5.6, 3.2, .05), 90), ('carton', (3.6, 4.5, .05), .5, 15)])

q.batiment(
    'lilas_fournil', taille=(12, 7, 10), graine=91, sol='trottoir', note='Boulangerie-épicerie de plain-pied, toit à quatre pans, réserve à l’arrière.',
    volumes=[dict(plan=(-5.2, -3.6, 5.2, 4.1), rez=3.6, mur='crepi_rose', socle='pierre', attique=1.0, usure=2,
                  facades=dict(avant='V2.2 v1.4 V2.2', droite='V .', gauche='. f', arriere='. S f', style_arriere=ECO), style=dict(boutique='rouge_fonce', tour='blanc_sale', **CALME),
                  toit=('quatre_pans', dict(f=2.0, n=6, couleurs=('tuile_claire', 'tuile_moyenne'))), sur=dict(avant=[('enseigne', .4, 10.0, 3.55, 'PAIN', .7, 'rouge_fonce', 'jaune'), ('store', .4, 10.0, 3.35, 1.0, ('orange', 'blanc_sale'))]))],
    pieces=[('souche', 2.6, 1.8, 5.2, 1.2, .8, 1.7, 'brique'), ('bac', -5.3, -4.3, 1.0, .6, .05), ('bac', 5.3, -4.3, 1.0, .6, .05), ('carton', (-3.2, 4.5, .05), .5, 10), ('poubelle', (-5.6, 3.4, .05), 90)])

_R8 = [(3.7 * math.cos(math.pi * (i + .5) / 4), 3.7 * math.sin(math.pi * (i + .5) / 4)) for i in range(8)]
q.batiment(
    'lilas_kiosque', taille=(10, 9.6, 10), graine=5, sol='beton', tris=2500, note='Grand kiosque à musique du parc : le repère des Lilas.',
    pieces=[('cyl', 4.5, .4, (0, 0, .05), 'beton_clair', 8, {'dessus': 'pierre'}), ('cyl', 4.1, .5, (0, 0, .45), 'brique', 8, {'dessus': 'bois_clair'}), ('box', (2.2, .5, .32), (0, -4.35, .05), 'beton_clair'), ('box', (2.2, .5, .62), (0, -4.0, .05), 'beton_clair'),
            *[('tube', (x, y, .95), (x, y, 4.5), .11, 'vert_fonce', 6) for x, y in _R8],
            *[('garde_corps', [_R8[i], _R8[(i + 1) % 8]], .95, .9, 'vert_fonce') for i in range(8) if i != 5],
            *[('box', (2.7, .1, .35), ((_R8[i][0] + _R8[(i + 1) % 8][0]) / 2, (_R8[i][1] + _R8[(i + 1) % 8][1]) / 2, 4.15), 'blanc_sale', {'rz': 45 * i + 135}) for i in range(8)],
            *[('box', (.2, .2, .26), (x * 1.02, y * 1.02, 3.85), 'fenetre_chaude', True) for x, y in _R8],
            *[('face', [(_R8[i][0] * 1.2, _R8[i][1] * 1.2, 4.3), (_R8[(i + 1) % 8][0] * 1.2, _R8[(i + 1) % 8][1] * 1.2, 4.3), (_R8[(i + 1) % 8][0] * .33, _R8[(i + 1) % 8][1] * .33, 6.25), (_R8[i][0] * .33, _R8[i][1] * .33, 6.25)], ('zinc', 'metal')[i % 2]) for i in range(8)],
            *[('tube', (x * 1.2, y * 1.2, 4.32), (x * .33, y * .33, 6.27), .07, 'vert_fonce', 4) for x, y in _R8], ('cyl', 4.4, .16, (0, 0, 4.2), 'vert_fonce', 8, {'bouts': 'b'}),
            ('cyl', 1.25, .9, (0, 0, 6.2), 'blanc_sale', 8), ('cyl', 1.28, .5, (0, 0, 6.4), 'fenetre_chaude', 8, {'neon': True, 'bouts': ''}), ('fleche', 0, 0, 7.1, 1.7, 1.8, 8, {'couleurs': ('zinc', 'metal')}),
            ('cyl', .5, .5, (0, .4, .95), 'bois', 8)],
    loin=[('cyl', 4.5, .9, (0, 0, 0), 'brique', 8, {'dessus': 'bois_clair'}), *[('tube', (x, y, .9), (x, y, 4.5), .14, 'vert_fonce', 3) for x, y in _R8[::2]], ('cyl', 4.4, 1.9, (0, 0, 4.3), 'zinc', 8, {'r2': 1.2, 'bouts': 'b'}), ('cyl', 1.25, .9, (0, 0, 6.2), 'fenetre_chaude', 8, {'neon': True, 'bouts': ''}), ('cyl', 1.7, 1.8, (0, 0, 7.1), 'metal', 8, {'r2': 0, 'bouts': ''})])

# Vie des jardins et du parc
A = q.accessoire
A('lilas_potager', (3.4, 1.3, 2.4), 'aucune', graine=2, note='Deux carrés de potager, tuteurs, arrosoir.', pieces=[
    *[('box', (1.5, 2.2, .3), (x, 0, 0), 'bois', {'haut': 'bois_fonce'}) for x in (-.85, .85)],
    *[('cyl', .27, .3, (-1.15 + .6 * i, -.7 + .7 * j, .28), ('vert', 'feuillage')[(i + j) % 2], 5, {'r2': .12}) for i in range(2) for j in range(3)],
    *[('tube', (.4 + .45 * i, y, .3), (.4 + .45 * i, y, 1.3), .025, 'bois_clair', 3) for i in range(3) for y in (-.6, .5)], *[('box', (.26, .26, .7), (.4 + .45 * i, y, .3), 'feuillage', {'haut': 'vert'}) for i in range(3) for y in (-.6, .5)],
    *[('box', (.12, .12, .12), (.4 + .45 * i, y - .15, .65), 'rouge') for i in range(3) for y in (-.6, .5)]])
A('lilas_etendoir', (3.6, 1.9, 1), 'aucune', graine=6, note='Fil à linge garni entre deux poteaux.', pieces=[
    *[('tube', (x, 0, 0), (x, 0, 1.85), .045, 'metal', 5) for x in (-1.7, 1.7)], *[('box', (.07, .95, .07), (x, 0, 1.8), 'metal') for x in (-1.7, 1.7)], ('linge', -1.6, 1.6, 1.82, -.4), ('linge', -1.6, 1.6, 1.82, .4)])
A('lilas_balancelle', (2.2, 2.1, 1.4), 'basse', graine=3, note='Balancelle à deux places sous sa toile.', pieces=[
    *[('tube', (x, y, 0), (x, 0, 1.95), .04, 'metal_fonce', 4) for x in (-1.0, 1.0) for y in (-.6, .6)], ('box', (2.2, 1.2, .07), (0, 0, 1.95), 'rouge_fonce', {'sans': ''}), ('box', (1.7, .6, .14), (0, 0, .5), 'tissu_beige', {'sans': ''}),
    ('box', (1.7, .12, .6), (0, .32, .6), 'tissu_beige', {'sans': ''}), *[('tube', (x, 0, .6), (x, 0, 1.95), .02, 'acier', 3) for x in (-.8, .8)]])
A('lilas_tas_bois', (2.4, 1.5, .9), 'basse', graine=4, note='Bûches rangées sous une petite tôle.', pieces=[
    ('box', (2.1, .7, 1.3), (0, .04, .02), 'bois_fonce', {'sans': 'bg'}), *[('disque', -.88 + .43 * i + .1 * (j % 2), .22 + .32 * j, .19, y, ('bois', 'bois_clair', 'tissu_beige')[(i + j) % 3], False, 6) for y in (-.36,) for j in range(4) for i in range(5)],
    *[('box', (.09, .8, 1.35), (x, 0, 0), 'bois_fonce') for x in (-1.13, 1.13)], ('box', (2.4, .95, .06), (0, 0, 1.38), 'metal', {'sans': ''})])
A('lilas_velo', (1.7, 1.05, .5), 'aucune', graine=5, note='Vélo sur sa béquille, avant vers -X.', pieces=[
    *[('cyl', .33, .05, (x, 0, .34), 'caoutchouc', 8, {'axe': 'y', 'bouts': 'tb'}) for x in (-.52, .52)], *[('cyl', .22, .07, (x, 0, .34), 'acier', 6, {'axe': 'y', 'bouts': 'tb'}) for x in (-.52, .52)],
    ('tube', (-.52, 0, .34), (-.36, 0, .85), .025, 'rouge', 4), ('tube', (-.38, 0, .75), (.12, 0, .32), .03, 'rouge', 4), ('tube', (-.36, 0, .8), (.25, 0, .78), .025, 'rouge', 4), ('tube', (.12, 0, .32), (.28, 0, .88), .025, 'rouge', 4), ('tube', (.12, 0, .32), (.52, 0, .34), .025, 'rouge', 4),
    ('box', (.26, .14, .07), (.3, 0, .88), 'cuir', {'sans': ''}), ('box', (.07, .5, .05), (-.4, 0, .92), 'noir', {'sans': ''}), ('box', (.3, .3, .2), (-.62, 0, .75), 'bois_clair', {'sans': ''}), ('tube', (.12, 0, .3), (.2, .22, 0), .02, 'acier', 3)])


def nain(x, y, rz, habit, bonnet, k=1.0):
    return [('cyl', .17 * k, .36 * k, (x, y, 0), habit, 5, {'r2': .12 * k, 'bouts': ''}), ('box', (.2 * k, .16 * k, .16 * k), (x, y - .01, .36 * k), 'peau', {'rz': rz}), ('box', (.2 * k, .1 * k, .2 * k), (x + .07 * k * math.sin(math.radians(rz)), y - .1 * k, .24 * k), 'blanc', {'rz': rz}),
            ('cyl', .15 * k, .34 * k, (x, y, .5 * k), bonnet, 5, {'r2': 0, 'bouts': ''})]


A('lilas_nains', (3, 1.25, 2.2), 'aucune', graine=7, note='Assemblée de nains de jardin autour d’un puits miniature.', pieces=[
    ('cyl', .34, .4, (0, .2, 0), 'pierre', 7, {'dessus': 'eau'}), *[('tube', (x, .2, .3), (x, .2, .9), .03, 'bois_fonce', 3) for x in (-.3, .3)], ('cyl', .55, .32, (0, .2, .86), 'tuile_claire', 4, {'r2': 0}),
    *nain(-1.1, -.5, 20, 'bleu', 'rouge', 1.25), *nain(-.45, -.8, 0, 'vert', 'jaune'), *nain(.35, -.75, -10, 'rouge_fonce', 'bleu', 1.1), *nain(1.1, -.3, -30, 'jaune', 'rouge', 1.3), *nain(.95, .75, -60, 'petrole', 'orange', 1.15)])
A('lilas_cabane', (5.4, 7.6, 5.4), 'haute', cases=(3, 3), graine=8, note='Cabane perchée dans un vieux chêne, échelle vers +Z, lanterne.', pieces=[
    ('cyl', .55, 3.0, (0, .3, 0), 'bois_fonce', 7, {'r2': .4}), ('tube', (0, .3, 2.4), (-1.7, .9, 4.6), .2, 'bois_fonce', 5), ('tube', (0, .3, 2.6), (1.5, 1.2, 5.0), .2, 'bois_fonce', 5), ('box', (3.2, 2.8, .14), (0, -.5, 2.9), 'bois', {'sans': ''}),
    *[('tube', (x, -1.6, 2.9), (0, .1, 1.5), .06, 'bois_fonce', 3) for x in (-1.3, 1.3)],
    ('box', (2.0, 1.7, 1.5), (0, -.2, 3.04), 'bois_clair'), ('quad', -.75, 3.04, -.1, 4.3, -1.07, 'bois_fonce'), ('quad', .25, 3.5, .8, 4.1, -1.07, 'fenetre_chaude', True),
    ('face', [(-1.2, -1.3, 4.45), (1.2, -1.3, 4.45), (1.2, -.2, 5.2), (-1.2, -.2, 5.2)], 'tuile_claire'), ('face', [(1.2, .9, 4.45), (-1.2, .9, 4.45), (-1.2, -.2, 5.2), (1.2, -.2, 5.2)], 'tuile_moyenne'), ('forme', [(-1.0, 4.5), (1.0, 4.5), (0, 5.15)], -1.06, 'bois_clair'),
    ('garde_corps', [(-1.55, -1.85), (-.4, -1.85)], 3.04, .7, 'bois'), ('garde_corps', [(.5, -1.85), (1.55, -1.85)], 3.04, .7, 'bois'),
    *[('tube', (x, -2.5, 0), (x, -1.9, 3.1), .04, 'bois', 3) for x in (-.2, .4)], *[('box', (.6, .06, .06), (.1, -2.42 + .1 * i, .45 * (i + 1)), 'bois_clair') for i in range(5)],
    ('boule', (-1.6, 1.0, 5.5), 1.15, 'feuillage', False, 'vert_fonce'), ('boule', (1.4, 1.2, 5.8), 1.3, 'vert_fonce', False, 'vert_fonce'), ('boule', (0, 1.0, 6.4), 1.15, 'feuillage', False, 'vert_fonce')])
_ET = [(5.7 * math.cos(2 * math.pi * i / 14) * k, 3.7 * math.sin(2 * math.pi * i / 14) * k) for i, k in enumerate((1, .95, 1, 1.03, 1, .94, 1, 1, .95, 1, .9, .94, 1.02, .97))]
A('lilas_etang', (12.4, 1.4, 8.4), 'basse', cases=(12, 8), graine=9, note='Étang du parc : berge de pierres, nénuphars, roseaux.', pieces=[
    ('face', [(x * 1.07, y * 1.09, .06) for x, y in _ET], 'pierre'), ('face', [(x, y, .09) for x, y in _ET], 'petrole'), ('face', [(x * .9, y * .88, .11) for x, y in _ET], 'verre_bleu'),
    *[('tache', x, y, r, .13, 'petrole', 7, {'ex': 1.9}) for x, y, r in ((-1.5, .8, .6), (2.2, -1.0, .5), (.6, 2.0, .4))],
    *[('tache', x, y, .4, .15, 'vert', 6) for x, y in ((-3.2, -1.2), (-2.5, -1.7), (-3.6, -.4), (3.4, 1.2), (2.8, 1.7), (0, -2.3))], *[('box', (.16, .16, .14), (x, y, .15), 'rose') for x, y in ((-3.2, -1.2), (3.4, 1.2))],
    *[('box', (.55, .45, .34), (x, y, 0), c, {'rz': a}) for x, y, c, a in ((-5.3, 2.3, 'pierre', 20), (-4.6, 3.1, 'beton', 50), (5.2, -2.5, 'pierre', 10), (4.5, -3.2, 'beton_clair', 70), (-5.0, -2.8, 'pierre', 35), (5.1, 2.7, 'beton', 15), (.6, 3.9, 'pierre', 0), (-1.8, -3.8, 'beton_clair', 25))],
    *[('tube', (x + .22 * i, y + .15 * (i % 3), 0), (x + .26 * i, y + .15 * (i % 3), 1.0 + .16 * (i % 4)), .035, ('vert', 'feuillage')[i % 2], 3) for x, y in ((-5.6, 3.1), (4.6, 3.2), (-5.4, -3.3), (4.7, -3.5)) for i in range(3)]])


if __name__ == '__main__':
    q.fabriquer()
