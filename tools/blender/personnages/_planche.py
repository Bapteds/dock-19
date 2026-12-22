"""Planche de contrôle : docs/art/v2/modeles-personnages.jpg. Blender -b --factory-startup -P _planche.py"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _controle import *

OUT = os.path.join(ROOT, 'docs', 'art', 'v2', 'modeles-personnages.jpg')
TMP = tempfile.mkdtemp(prefix='clan-')
W = 1800
A = ['docker_1', 'docker_2', 'docker_chef', 'famille_1', 'famille_2', 'famille_chef', 'intervention_1', 'convoyeur_1']
B = ['passant_2', 'passant_3', 'passant_docker', 'passante_3', 'passante_chic', 'homme_main_1', 'frappe_1', 'policier_1']
strips = []


def label(text, x, y, size=0.13):
    """Texte à plat face à la caméra."""
    c = bpy.data.curves.new(text, 'FONT')
    c.body, c.size, c.align_x = text, size, 'CENTER'
    o = bpy.data.objects.new(text, c)
    o.location, o.rotation_euler.x = (x, y, 0.02), math.radians(47)
    bpy.context.collection.objects.link(o)


def strip(height, meters, target, gain=1.0):
    path = os.path.join(TMP, f'{len(strips)}.png')
    shoot(path, W, height, meters, target=target)
    img = bpy.data.images.load(path)
    px = np.empty(W * height * 4, 'f4')
    img.pixels.foreach_get(px)
    px = px.reshape(height, W, 4)
    px[..., :3] = np.clip(px[..., :3] * gain, 0, 1)
    strips.append(px)


def shield(pose, obj):
    """Bouclier provisoire (0,6 x 1,1 m) au repère annoncé dans `shield_walk`."""
    p, q = pose.world('Wrist.L')
    v = [p + q @ Vector((-0.58 + h, 0.10 - x, 0.10)) for x, h in ((-0.3, 0), (0.3, 0), (0.3, 0.7), (-0.3, 0.7), (0.3, 0.8), (-0.3, 0.8), (0.3, 1.1), (-0.3, 1.1))]
    mesh = bpy.data.meshes.new('bouclier')
    mesh.from_pydata([(a, -c, b) for a, b, c in v], [], [(0, 1, 2, 3), (3, 2, 4, 5), (5, 4, 6, 7)])
    layer = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    for i, d in enumerate(layer.data):
        d.color = (0.6, 0.6, 0.58, 1) if 4 <= i < 8 else (0.03, 0.035, 0.045, 1)
    o = bpy.data.objects.new('bouclier', mesh)
    o.matrix_world = Matrix.Translation(obj.location) @ Matrix.Rotation(obj.rotation_euler.z, 4, 'Z')
    bpy.context.collection.objects.link(o)


# De près, angle du jeu.
for names in (A, B):
    scene()
    for i, n in enumerate(names):
        put(n, (i - 3.5) * 1.25, yaw=30)
        label(n + (' (V1)' if n in B[5:] else ''), (i - 3.5) * 1.25, -0.75)
    strip(420, 10.4 * 420 / W, (0, -0.15, 0.80), 1.5)

# Taille réelle : 60 px, puis 45 px (zoom normal du jeu), sans liseré.
for tall, height in ((60, 170), (45, 130)):
    scene()
    per = tall / (1.85 * math.cos(math.radians(43)) + 0.4 * math.sin(math.radians(43)))
    step = 95 / per
    for i, n in enumerate(A + B):
        clip, yaw = (('Walk', 215) if i % 3 == 2 else ('Idle_Neutral', 30))
        put(n, (i - 7.5) * step, clip=clip, yaw=yaw)
    strip(height, height / per, (0, 0, 0.9), 1.15)

# Nouveaux clips.
CLIPS = [('sit', 'passant_2', .2), ('sit', 'passante_3', .2), ('phone', 'passante_chic', .4), ('film', 'passant_3', .3),
         ('hands_up', 'convoyeur_1', .3), ('talk', 'docker_1', .2), ('talk', 'docker_2', .7), ('smoke', 'famille_1', .05),
         ('smoke', 'famille_chef', .3), ('shield_walk', 'intervention_1', .1), ('shield_walk', 'intervention_1', .6)]
scene()
for i, (c, n, t) in enumerate(CLIPS):
    x = (i - 5) * 1.2
    obj, pose = put(n, x, clip=c, phase=t, yaw=-50 if i == 10 else 30)
    if c == 'shield_walk':
        shield(pose, obj)
    label(c, x, -0.85, 0.15)
strip(380, 13.2 * 380 / W, (0, -0.15, 0.85), 1.5)

sheet = np.concatenate(strips[::-1])  # Blender compte les lignes depuis le bas
img = bpy.data.images.new('planche', W, len(sheet))
img.pixels.foreach_set(sheet.ravel())
s = bpy.context.scene
s.render.image_settings.file_format, s.render.image_settings.quality = 'JPEG', 88
img.file_format = 'JPEG'
img.filepath_raw = OUT
img.save()
