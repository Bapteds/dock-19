"""Planche des gros coups : Blender -b --factory-startup -P tools/blender/interieurs/_planche_coups.py -- <dossier>"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _planche as P
from _planche import boite, bpy, clan, debut, math, pose, rendre
from mathutils import Vector

P.SORTIE = sys.argv[sys.argv.index('--') + 1]
a = math.radians(50)
P.DIR = Vector((math.cos(a) * .7071, -math.cos(a) * .7071, math.sin(a)))


def etat(nom, x, y, tourne=0, ouvert=0, pris=False):
    """Pose un modèle, porte tournée et objet retiré : les trois états du jeu."""
    avant = set(bpy.data.objects)
    pose(nom, x, y, tourne)
    for o in set(bpy.data.objects) - avant:
        if o.name.startswith('porte'):
            o.rotation_mode = 'XYZ'
            o.rotation_euler.z -= math.radians(110 * ouvert)
        if o.name.startswith('objet') and pris:
            o.hide_render = True


LOTS = ('vitrine_art', 'vitrine_art_vase', 'vitrine_art_bronze', 'vitrine_art_horloge')
# De près : trois états du casier, les quatre lots.
debut()
boite(-9, 9, -6, 6, -.02, 0, 'pierre')
for i, (o, p) in enumerate(((0, 0), (1, 0), (1, 1))):
    etat('banque_casiers', -2.1 + i * 1.9, 1.1, 0, o, p)
for i, n in enumerate(LOTS):
    etat(n, -2.4 + i * 1.6, -1.3)
rendre('coups-pres.jpg', 6.6, 6.3, (0, 0, .75))
# Dans leur salle, à la distance du jeu.
debut()
boite(-6, 0, -2.5, 2.5, -.02, 0, 'gris'); boite(-6.2, 0, 2.5, 2.7, 0, 2.5, 'bleu_fonce'); boite(-6.2, -6, -2.5, 2.5, 0, 2.5, 'bleu_fonce')
for i in range(3):
    etat('banque_casiers', -5.5, 1.0 - i, 90, i == 1, i == 1)
    etat('banque_casiers', -1.5 + i - .0 - 1, 2.05, 0, i > 0, i > 1)
boite(.6, 8, -2.5, 2.5, -.02, 0, 'bois'); boite(.4, 8, 2.5, 2.7, 0, 2.5, 'rouge_fonce')
for i, n in enumerate(LOTS + ('vitrine_art_vase',)):
    etat(n, 1.6 + i * 1.35, .6 if i % 2 else -.7, 0, 0, i == 4)
rendre('coups-salle.jpg', 14.5, 11.5, (.9, 0, .6))
