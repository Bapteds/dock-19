"""Planche-contact de la V4 : docs/art/v4/vague3/personnages-v4.jpg. Blender -b --factory-startup -P _planche_v4.py [-- dossier]"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _controle import *

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.join(ROOT, 'docs', 'art', 'v4', 'vague3')
TMP = tempfile.mkdtemp(prefix='clan-')
W = 1800
NEW = ['secouriste_1', 'inspecteur_1', 'gardien_1', 'detenu_1', 'detenu_2', 'technicien_1', 'avocat_1', 'pompier_1']
OLD = ['passant_2', 'policier_1', 'convoyeur_1', 'docker_1', 'docker_chef', 'famille_1', 'joueur_costume', 'passante_chic']
strips = []


def label(text, x, y, size=0.13):
    c = bpy.data.curves.new(text, 'FONT')
    c.body, c.size, c.align_x = text, size, 'CENTER'
    o = bpy.data.objects.new(text, c)
    o.location, o.rotation_euler.x = (x, y, 0.02), math.radians(47)
    bpy.context.collection.objects.link(o)


def strip(height, meters, target, gain=1.5, **more):
    path = os.path.join(TMP, f'{len(strips)}.png')
    shoot(path, W, height, meters, target=target, **more)
    img = bpy.data.images.load(path)
    px = np.empty(W * height * 4, 'f4')
    img.pixels.foreach_get(px)
    px = px.reshape(height, W, 4)
    px[..., :3] = np.clip(px[..., :3] * gain, 0, 1)
    strips.append(px)


# De face, puis de dos, à l'angle du jeu.
for yaw, tag in ((30, True), (205, False)):
    scene()
    for i, n in enumerate(NEW):
        put(n, (i - 3.5) * 1.25, yaw=yaw)
        if tag:
            label(n, (i - 3.5) * 1.25, -0.75)
    strip(420 if tag else 370, 10.4 * (420 if tag else 370) / W, (0, -0.15 if tag else 0, 0.80))

# Clips du jeu : le maillage doit suivre sans se déchirer.
CLIPS = [('Walk', .1), ('Run', .35), ('crouch', .3), ('Interact', .5), ('sit', .2), ('talk', .2), ('phone', .4), ('Death', 1), ('hands_up', .3)]
for part in (NEW[:4], NEW[4:]):
    for n in part:
        scene()
        for i, (c, t) in enumerate(CLIPS):
            put(n, (i - 4) * 1.4, clip=c, phase=t, yaw=60 if c in ('Walk', 'Run') else 30)
            if n == NEW[0]:
                label(c, (i - 4) * 1.4, -0.80, 0.14)
        strip(300, 12.8 * 300 / W, (0, -0.1 if n == NEW[0] else 0, 0.80))

# Taille réelle, avec ceux qu'il ne faut pas confondre.
for tall, height in ((60, 150), (45, 120)):
    scene()
    per = tall / (1.85 * math.cos(math.radians(43)) + 0.4 * math.sin(math.radians(43)))
    for i, n in enumerate(NEW + OLD):
        put(n, (i - 7.5) * 105 / per, clip='Walk' if i % 3 == 2 else 'Idle_Neutral', yaw=215 if i % 3 == 2 else 30)
    strip(height, height / per, (0, 0, 0.9), 1.15)

os.makedirs(OUT, exist_ok=True)
sheet = np.concatenate(strips[::-1])  # Blender compte les lignes depuis le bas
img = bpy.data.images.new('planche', W, len(sheet))
img.pixels.foreach_set(sheet.ravel())
bpy.context.scene.render.image_settings.quality = 90
img.file_format, img.filepath_raw = 'JPEG', os.path.join(OUT, 'personnages-v4.jpg')
img.save()
