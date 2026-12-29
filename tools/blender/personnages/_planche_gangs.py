"""Poses du Doyen et des trois gangs, à côté d'un garde ordinaire : docs/art/grande-carte/vague6/personnages/. Blender -b --factory-startup -P _planche_gangs.py [-- dossier]

Une ligne par personnage, à l'angle du jeu. Le Doyen a deux lignes de plus : une foulée entière de course, de profil et de dos, pour surveiller le manteau.
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _controle import *

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.join(ROOT, 'docs', 'art', 'grande-carte', 'vague6', 'personnages')
W, GAIN = 1800, 1.6
POSES = [('repos', 'Idle_Neutral', .2, 25), ('dos', 'Idle_Neutral', .2, 205), ('marche', 'Walk', .1, 55), ('marche', 'Walk', .6, 235), ('course', 'Run', .35, 55),
         ('course', 'Run', .85, 235), ('tir', 'Idle_Gun_Shoot', .3, 40), ('tir en courant', 'Run_Shoot', .3, 60), ('arme longue', 'long_aim', .2, 40), ('accroupi', 'crouch', .3, 40)]
STRIDE = [('course', 'Run', i / 10) for i in range(10)]
LINES = [('garde ordinaire', 'famille_1', POSES)] + [(n, n, POSES) for n in ('doyen_1', 'cercle_1', 'marquis_1', 'ferrailleur_1')]
LINES += [('foulée, profil', 'doyen_1', [(*s, 75) for s in STRIDE]), ('foulée, dos', 'doyen_1', [(*s, 215) for s in STRIDE])]
strips, tmp = [], tempfile.mkdtemp(prefix='clan-')


def label(text, x, y, size=0.13, align='CENTER'):
    c = bpy.data.curves.new(text, 'FONT')
    c.body, c.size, c.align_x = text, size, align
    o = bpy.data.objects.new(text, c)
    o.location, o.rotation_euler.x = (x, y, 0.02), math.radians(47)
    bpy.context.collection.objects.link(o)


for k, (title, name, poses) in enumerate(LINES):
    scene()
    for i, (word, clip, phase, yaw) in enumerate(poses):
        put(name, (i - 4.5) * 1.36 + 0.75, clip=clip, phase=phase, yaw=yaw)
        if k in (0, 5):
            label(word, (i - 4.5) * 1.36 + 0.75, -0.95)
    label(title, -7.45, 0.6, 0.15, 'LEFT')
    path = os.path.join(tmp, f'{k}.png')
    shoot(path, W, 300, 15.2 * 300 / W, target=(0, 0, 0.80), background=(0.06, 0.075, 0.105))
    img = bpy.data.images.load(path)
    px = np.empty(W * 300 * 4, 'f4')
    img.pixels.foreach_get(px)
    px = px.reshape(300, W, 4)
    px[..., :3] = np.clip(px[..., :3] * GAIN, 0, 1)
    strips.append(px)

os.makedirs(OUT, exist_ok=True)
sheet = np.concatenate(strips[::-1])  # Blender compte les lignes depuis le bas
img = bpy.data.images.new('planche', W, len(sheet))
img.pixels.foreach_set(sheet.ravel())
bpy.context.scene.render.image_settings.quality = 90
img.file_format, img.filepath_raw = 'JPEG', os.path.join(OUT, '2-poses.jpg')
img.save()
