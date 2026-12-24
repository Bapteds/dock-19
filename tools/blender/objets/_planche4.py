"""Planches de contrôle V4 : Blender -b --factory-startup -P tools/blender/objets/_planche4.py -- [vehicules] [accessoires]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _planche import *

V4 = os.path.join(clan.ROOT, 'docs', 'art', 'v4', 'vague3')
os.makedirs(V4, exist_ok=True)
OUV = [('portiere', 'z', -60), ('porte_arriere', 'z', -100), ('roue_ag', 'z', 28), ('roue_ad', 'z', 28)]
CHOIX = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['vehicules', 'accessoires']


def ranger(rangees, L):
    return [(n, -L / 2 + L * (i + .5) / len(r), v, o) for v, r in rangees for i, (n, o) in enumerate(r)]


def charger():
    """La berline du jeu sur `plateau`, le brancard et le corps couvert à leur place."""
    def attache(porteur, noeud, nom, u, v, **o):
        neufs = pose(porteur, u, v, **o)
        vide = next(x for x in neufs if x.name.split('.')[0] == noeud)
        bpy.context.view_layer.update()
        lieu = vide.matrix_world.copy()
        for x in pose(nom, 0, 0):
            if x.parent and x.parent.name.startswith('racine'):
                x.parent.matrix_world = lieu
    attache('depanneuse', 'plateau', 'voiture_a', 7.2, -7.4)


if 'vehicules' in CHOIX:
    L = 26
    planche('objets-1-vehicules.jpg', L, 23, ranger([
        (7.4, [('ambulance', {}), ('ambulance', {'portes': OUV}), ('ambulance', {'tourne': 180, 'portes': OUV[1:]})]),
        (.2, [('camion_pompiers', {}), ('camion_pompiers', {'portes': OUV}), ('camion_pompiers', {'tourne': 180})]),
    ], L) + [('depanneuse', -8.6, -7.2, {}), ('depanneuse', -.6, -7.2, {'tourne': 180})], V4, charger)

if 'accessoires' in CHOIX:
    def scene():
        """Brancard chargé et ruban tendu, assemblés comme le rendu le fera."""
        def groupe(u, v, lot):
            base = DROITE * u + Vector((-.7071, .7071, 0)) * (v / math.sin(P))
            for nom, x, y, z, t in lot:
                for o in pose(nom, 0, 0):
                    if o.parent and o.parent.name.startswith('racine'):
                        o.parent.location = base + Vector((x, y, z))
                        o.parent.rotation_euler.z = math.radians(t)
        groupe(-3.9, 1.7, [('brancard', 0, 0, 0, 0), ('corps_couvert', 0, -.02, .70, 0)])
        groupe(3.3, 2.7, [('piquet_ruban', x, 0, 0, 0) for x in (-2, 0, 2)] + [('ruban_police', x, 0, 0, 0) for x in (-1, 1)])

    L = 12
    planche('objets-2-accessoires.jpg', L, 10.4, ranger([
        (1.9, [('brancard', {}), ('brancard', {'tourne': 180})]),
    ], 4.2) + ranger([
        (-1.1, [('corps_couvert', {}), ('fleurs', {'echelle': 2.4}), ('boite_lettres', {'echelle': 1.5}), ('boite_lettres', {'echelle': 1.5, 'tourne': 180}), ('scelle_porte', {'echelle': 1.9, 'leve': 1})]),
        (-3.6, [('avis_recherche', {'echelle': 3, 'leve': 1}), ('mallette_technique', {'echelle': 2.8}), ('repere_indice', {'echelle': 4}), ('verre_brise', {'echelle': 1.7}), ('douille', {'echelle': 9})]),
    ], L), V4, scene)
