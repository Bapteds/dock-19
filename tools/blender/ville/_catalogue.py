"""Planche des pièces de la boîte : une image par pièce, faces arrière invisibles (une face à l'envers fait un trou).
    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/ville/_catalogue.py
Images dans assets-raw/ville/apercus/pieces/. N'exporte et ne déclare rien. Propriétaire : blender-ville."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from _boite import FACADE, Boite, clan  # noqa: E402

MUR = dict(murs='creme')
lettres = {}
for c, v in FACADE.items():
    haut = c in 'PHVvRAQGSCDhE'
    lettres[f'{c}_' + v[2].replace(' ', '_').replace("'", '_')] = dict(
        volumes=[dict(plan=(-3, -2, 3, 2), rez=4.0 if haut else 3.0, etages=1 if haut else 2, etage=2.8, mur='creme', mur_rez='pierre', attique=.4, facades=dict(avant=[f'{c} {c}'] if haut else ['.', f'{c} {c}'], autres='.'), style=dict(volets='vert_fonce' if c in 'fFa' else None))])
V = lambda **k: dict(plan=(-5, -3.5, 5, 3.5), rez=3, etages=1, mur='creme', attique=.2, facades=dict(autres='f f'), **k)
toits = {
    'toit_deux_pans_tuiles': [V(toit=('deux_pans', dict(f=2.6, velux=[(0, -1.5, .5)], solaires=[(0, 1.5, .5)])))],
    'toit_deux_pans_y_ardoises': [V(toit=('deux_pans', dict(f=2.6, axe='y', matiere='ardoises')))],
    'toit_quatre_pans_zinc': [V(toit=('quatre_pans', dict(f=2.2, matiere='zinc')))],
    'toit_quatre_pans_coins': [V(coins={'avd': 1.5, 'avg': 1.5}, toit=('quatre_pans', dict(f=2.2, reste=.35)))],
    'toit_mansarde_lucarnes': [V(toit=('mansarde', dict(f=2.4)), lucarnes=dict(avant=3, droite=2))],
    'toit_monopente': [V(toit=('monopente', dict(f=1.6)))],
    'toit_sheds': [V(toit=('sheds', dict(f=2.0, n=3)))],
    'toit_berceau_tole': [V(toit=('berceau', dict(f=2.4)))],
    'toit_berceau_verre': [V(toit=('berceau', dict(f=2.4, verre=True)))],
    'terrasse_bois_garde_verre': [V(toit=('terrasse', dict(sol='bois')), dessus=[('garde_corps', [(-4.5, -3), (4.5, -3), (4.5, 3)], 0, 1.2, {'verre': True}), ('pergola', -4, -1, -1, 2), ('table_jardin', 2, 0)])],
    'terrasse_plantee': [V(toit=('terrasse', dict(sol='dalles')), dessus=[('jardin_toit', -4.5, -3, 4.5, 0, 0, 2), ('technique', -2, 1.7, 0, 3, 1.8, 1.3), ('champ_solaire', 1, 1.4, 0, 2, 1)])],
    'terrasse_heliport': [V(toit=('terrasse', dict(sol='beton')), dessus=[('heliport', 0, 0, 0, 2.8), ('mat', 4, 2.6, 0, 4)])],
    'terrasse_lettres': [V(toit=('terrasse', dict(sol='zinc')), dessus=[('lettres_toit', 'HOTEL', 0, -2, 0, 1.4)])],
    'colombages_corniche_chaines': [dict(plan=(-5, -3.5, 5, 3.5), rez=3.2, etages=2, mur='creme', mur_rez='pierre', attique=.4, facades=dict(autres='f f'), colombages='bois_fonce', chaines='pierre', corniche=dict(modillons=1), usure=3)],
    'garnitures': [dict(plan=(-5, -3.5, 5, 3.5), rez=3.6, etages=2, mur='creme', attique=.4, facades=dict(avant=['V v V', 'b . B'], droite='.', autres='.'), sur=dict(
        avant=[('enseigne', .4, 6, 3.1, 'CAFE'), ('store', .4, 3.4, 2.9), ('drapeau', 9.4, 3.6), ('lanterne', 6.6, 2.6)],
        droite=[('panneau_mural', 3.5, 4.2), ('treille', .4, 1.8, .5, 3.2), ('marquise', 4, 6.4, 2.7), ('gouttiere', 6.6, 6.2)]))],
}
sol = {
    'sol_jardin': [('pelouse', -5, -4, 5, 4, .05, 4), ('haie', -5, 4, 5, 4, 1.2), ('cloture', -5, -4, -1.8, -4), ('portail', 0, -4), ('muret_', 1.8, -4, 5, -4), ('piscine', -1.2, 1.5, 5, 2.4), ('abri', 3.6, 2, 2.2, 1.8), ('barbecue', 3.6, -1), ('trampoline', -3.2, -1.8), ('niche', 1.6, -1.6), ('allee', -.6, -3.8, .6, -.4, 'pierre', .55)],
    'sol_parking': [('dalle', 14, 10), ('places', -6, -4, 4), ('chariots', 4.8, 1), ('velos', -5, 3), ('grillage', -6.5, 4.8, 6.5, 4.8), ('candelabre', 0, 3.4), ('totem', 6, -3.6, 5)],
    'sol_plantes': [('cypres', -3, 0), ('sapin_', 0, 0), ('arbuste', 2.6, 0), ('bac', 4.6, 0), ('fleche', -5.6, 0, 0, 1.4, 4)],
}
os.makedirs(os.path.join(clan.RAW, 'ville', 'apercus', 'pieces'), exist_ok=True)
bpy.context.scene.display.shading.show_backface_culling = True
voulus = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for nom, volumes, pieces in [(k, v['volumes'], ()) for k, v in lettres.items()] + [(k, v, ()) for k, v in toits.items()] + [(k, (), v) for k, v in sol.items()]:
    if voulus and not any(nom.startswith(x) for x in voulus):
        continue
    clan.reset()
    bpy.context.scene.display.shading.show_backface_culling = True
    b = Boite(4)
    try:
        for v in volumes:
            b.volume(**v)
        for p in pieces:
            b.piece(p)
        b.objet('corps')
    except Exception as e:   # la planche dit aussi quelles pièces cassent
        import traceback
        traceback.print_exc()
        print(f'PIECE CASSEE {nom} : {e}')
        continue
    clan.CATALOGUE[nom] = dict(folder='ville', size=[1, 1, 1])
    clan.preview(nom, suffix='')
    chemin = os.path.join(clan.RAW, 'ville', 'apercus')
    os.replace(os.path.join(chemin, nom + '.png'), os.path.join(chemin, 'pieces', nom + '.png'))
    if nom.startswith('toit'):
        clan.preview(nom, suffix='', front=False)
        os.replace(os.path.join(chemin, nom + '.png'), os.path.join(chemin, 'pieces', nom + '_dos.png'))
    print(f'PIECE {nom} {clan.triangles()}')
