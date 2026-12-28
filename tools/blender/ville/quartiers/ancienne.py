"""Les coutures de l'ancienne ville : cinéma du boulevard, immeuble de faubourg, maisons ouvrières, maison de faubourg."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _quartier import Quartier  # noqa: E402

q = Quartier('ancienne')
ECO = dict(eco=True)

q.batiment(
    'ancienne_cinema', taille=(20, 14, 16), graine=23, tris=2200, sol='trottoir', note='Cinéma LUMIERE : avant-corps crème à gradins, marquise à ampoules, enseigne verticale, salle de brique, toit de zinc.',
    volumes=[
        dict(plan=(-9.2, -4.0, 9.2, 7.2), rez=8.0, etages=1, mur='brique', socle='pierre', hsocle=.7, attique=.3, usure=2, taches=('tuile_rose', 'brique_fonce'), descentes=False,
             facades=dict(avant='.', droite='. S .', arriere='.', gauche='. S .'), pilastres=(6, 4, 'brique_fonce', .5, .2),
             toit=('berceau', dict(f=2.2, n=6, couleurs=('zinc', 'metal', 'zinc'), mur='brique')),
             sur=dict(droite=[('panneau_mural', 3.0, 3.6, 2.6, 3.0, 'rouge_fonce', 'creme'), ('panneau_mural', 8.2, 3.6, 2.6, 3.0, 'petrole', 'orange')])),
        dict(plan=(-7.0, -6.2, 7.0, -4.0), rez=4.2, etages=2, etage=5.0, mur='creme', socle='pierre', hsocle=.4, attique=.5, descentes=False, bandeaux='pierre',
             facades=dict(avant=['V2.6 v v v V2.6', 'U1.1 .5 U1.1 .5 U1.1'], droite='.', gauche='.', arriere='.'), style=dict(boutique='rouge_fonce', tour='laiton', clair=1.0),
             corniche=dict(color='pierre', e=.24, h=.3), toit=('terrasse', dict(creux=.3, sol='zinc', couv='pierre')),
             sur=dict(avant=[('marquise', .4, 13.6, 3.7, 1.5, 'rouge_fonce', 'neon_or')])),
        dict(plan=(-3.4, -6.5, 3.4, -4.4), z=9.6, rez=2.6, etages=1, mur='creme', socle=None, attique=.5, descentes=False, facades=dict(avant='.', droite='.', gauche='.', arriere='.'),
             toit=('terrasse', dict(creux=.2, sol='zinc', couv='rouge_fonce')), sur=dict(avant=[('texte', 'LUMIERE', 1.15, (3.4, 0, 10.35), 'neon_or', True)])),
    ],
    pieces=[('bac', -8.3, -5.2, 1.2, .6, .05), ('bac', 8.3, -5.2, 1.2, .6, .05), ('technique', -5, 5.6, 8.6, 2.4, 1.8, 1.2)])

q.batiment(
    'ancienne_immeuble', taille=(15, 15.4, 12), graine=37, tris=2400, sol='trottoir', note='Immeuble de faubourg : café au rez-de-chaussée, trois étages de brique et de pierre, combles de tuiles à lucarnes.',
    volumes=[dict(plan=(-6.8, -4.8, 6.8, 4.9), rez=3.7, etages=4, etage=2.8, mur='brique', mur_rez='pierre', socle='pierre', attique=.25, usure=2, taches=('tuile_rose', 'brique_fonce'),
                  facades=dict(avant=['V2.4 v1.4 V2.4 H2 V2.4', 'f F f F f', 'f f f f f', 'f f f f f'], droite=['V . f', 'f . f', 'f . f', 'f . f'], gauche=['. . f', 'f . f', '. . f', 'f . f'], arriere=['S . . f', 'f . . f', 'f . . f', 'f . . f'],
                               style_arriere=ECO, style_gauche=ECO, style_droite=ECO),
                  style=dict(tour='creme', boutique='vert_fonce', porte='rouge_fonce', clair=.3), corniche=dict(color='creme', e=.26, h=.3),
                  toit=('quatre_pans', dict(f=2.4, n=6, debord=.3, couleurs=('tuile', 'tuile_moyenne', 'tuile'))),
                  sur=dict(avant=[('store', .3, 6.4, 3.35, 1.2, ('orange', 'creme')), ('enseigne', .6, 6.2, 3.5, 'CAFE', .5, 'vert_fonce', 'neon_or', True)]))],
    pieces=[('souche', -3.4, 1.2, 12.9, 1.3, .6, 2.0, 'brique', 3), ('souche', 3.8, 1.2, 12.9, 1.0, .6, 1.8, 'brique'), ('bac', 6.4, -5.5, 1.0, .5, .05)])

q.batiment(
    'ancienne_ouvriers', taille=(20, 8, 10), graine=51, tris=2000, sol='pierre', note='Trois maisons ouvrières de brique, une porte chacune, lucarnes, trois souches, appentis au fond.',
    volumes=[
        dict(plan=(-9.3, -3.9, 9.3, 2.6), rez=2.8, etages=2, etage=2.2, mur='brique', socle='pierre', attique=.1, usure=3, taches=('tuile_rose', 'brique_fonce', 'crepi'), bandeaux='creme',
             facades=dict(avant=['f P1.4 f P1.4 f P1.4', 'o o o o o o'], droite=['. f', 'f'], gauche=['f .', '.'], arriere=['.', '.'], style_arriere=ECO), style=dict(tour='creme', volets='vert_fonce', porte='bleu_fonce', clair=.35),
             toit=('deux_pans', dict(f=2.0, n=7, debord=.3, rive=.25, pignon='o', couleurs=('tuile', 'tuile', 'tuile_moyenne')))),
        dict(plan=(-8.7, 2.6, 8.7, 4.6), rez=2.3, etages=1, mur='crepi', socle=None, attique=.05, descentes=False, facades=dict(arriere='S o S o S o', droite='.', gauche='.'), style=dict(eco=True, porte='bois'),
             toit=('monopente', dict(f=.5, matiere='tole', couleurs=('zinc', 'metal', 'tuile_moyenne'), mur='crepi', debord=.12))),
    ],
    pieces=[('souche', -6.2, -.6, 6.0, 1.0, .6, 1.5, 'brique', 2), ('souche', 0, -.6, 6.0, 1.0, .6, 1.5, 'brique', 2), ('souche', 6.2, -.6, 6.0, 1.0, .6, 1.5, 'brique', 2)])

q.batiment(
    'ancienne_faubourg', taille=(11, 8, 10), graine=64, tris=1700, sol='pierre', note='Maison de faubourg : crépi bleu gris sur rez de pierre, pignon sur le côté, auvent, appentis de bois.',
    volumes=[
        dict(plan=(-4.4, -3.8, 3.6, 3.8), rez=3.0, etages=2, etage=2.5, mur='crepi_bleu', mur_rez='pierre', socle='pierre', attique=.1, usure=2, taches=('crepi', 'pierre'),
             facades=dict(avant=['f P1.8 f2', 'f . f'], droite=['. f', 'f f'], gauche=['f .', '. f'], arriere=['f . S', 'f . f'], style_arriere=ECO, style_gauche=ECO), style=dict(volets='rouge_fonce', porte='rouge_fonce', tour='creme', clair=.4),
             toit=('deux_pans', dict(f=2.0, n=6, debord=.35, rive=.3, pignon='O', couleurs=('tuile', 'tuile_moyenne')))),
        dict(plan=(3.6, -1.6, 5.2, 3.4), rez=2.3, etages=1, mur='creme', socle=None, attique=.05, descentes=False, facades=dict(avant='S', droite='o o'), style=ECO, toit=('monopente', dict(f=.4, matiere='tole', couleurs=('zinc', 'metal'), mur='creme', debord=.1))),
    ],
    pieces=[('souche', -2.2, .8, 6.1, .9, .6, 1.5, 'brique', 2), ('bac', -2.8, -4.3, 1.3, .5, .05)])

q.fabriquer()
