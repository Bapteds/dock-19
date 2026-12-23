"""Planches de contrôle du personnage du joueur : docs/art/v3/joueur/. Blender -b --factory-startup -P _planche_joueur.py"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Quaternion
from _controle import *

OUT = os.path.join(ROOT, 'docs', 'art', 'v3', 'joueur')
TMP = tempfile.mkdtemp(prefix='clan-')
W = 1800
TENUES = ['joueur_ville', 'joueur_sombre', 'joueur_costume']
HOMMES = ['homme_main_1', 'homme_main_2', 'homme_main_3']
strips = []


def label(text, x, y, size=0.12):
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


def save(name):
    sheet = np.concatenate(strips[::-1])  # Blender compte les lignes depuis le bas
    strips.clear()
    img = bpy.data.images.new('planche', W, len(sheet))
    img.pixels.foreach_set(sheet.ravel())
    bpy.context.scene.render.image_settings.quality = 90
    img.file_format, img.filepath_raw = 'JPEG', os.path.join(OUT, name)
    img.save()


def pistol(pose, obj):
    """Pistolet dans `Wrist.R`, à la place utilisée par le jeu (GRIP de src/render/characters.ts)."""
    with open(os.path.join(ROOT, 'assets-raw', 'objets', 'arme_pistolet.glb'), 'rb') as f:
        data = f.read()
    size = struct.unpack_from('<I', data, 12)[0]
    doc, blob = json.loads(data[20:20 + size]), data[28 + size:]
    prim = doc['meshes'][0]['primitives'][0]

    def read(i, code, n):
        a = doc['accessors'][i]
        v = doc['bufferViews'][a['bufferView']]
        return np.frombuffer(blob, code, a['count'] * (3 if a['type'] == 'VEC3' else 1), v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    p, q = pose.world('Wrist.R')
    grip = Quaternion((0.5, -0.5, 0.5, 0.5))
    v = [p + q @ (Vector((-0.02, 0.09, -0.03)) + grip @ Vector(c)) for c in read(prim['attributes']['POSITION'], '<f4', 3).tolist()]
    mesh = bpy.data.meshes.new('pistolet')
    mesh.from_pydata([(a, -c, b) for a, b, c in v], [], read(prim['indices'], '<u2', 3).tolist())
    layer = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for d in layer.data:
        d.color = (0.16, 0.17, 0.19, 1)
    o = bpy.data.objects.new('pistolet', mesh)
    o.matrix_world = Matrix.Translation(obj.location) @ Matrix.Rotation(obj.rotation_euler.z, 4, 'Z')
    bpy.context.collection.objects.link(o)


os.makedirs(OUT, exist_ok=True)

# 1. Debout, course, visée : une ligne par tenue.
POSES = [('debout', 'Idle_Neutral', .2, 30), ('de dos', 'Idle_Neutral', .2, 205), ('course', 'Run', .1, 60), ('course', 'Run', .35, 60),
         ('course de dos', 'Run', .6, 215), ('visée', 'Idle_Gun_Pointing', .3, 40), ('accroupi', 'crouch', .3, 40), ('assis', 'sit', .2, 30)]
for n in TENUES:
    scene()
    for i, (t, c, f, y) in enumerate(POSES):
        x = (i - 3.5) * 1.25
        obj, pose = put(n, x, clip=c, phase=f, yaw=y)
        if t in ('visée', 'accroupi'):
            pistol(pose, obj)
        label(f'{n}, {t}' if not i else t, x, -0.75)
    strip(430, 10.4 * 430 / W, (0, -0.15, 0.80))
save('1-poses.jpg')

# 2. Le même visage.
scene()
for i, n in enumerate(TENUES):
    for k, y in enumerate((0, 45, 180)):
        put(n, (i * 3 + k - 4) * 0.5, yaw=y)
strip(420, 4.6 * 420 / W, (0, 0, 1.55), pitch=12)
save('2-visage.jpg')

# 3. Avec les hommes : vue du jeu, vue de dessus, puis taille réelle (60 et 45 px).
ALL = TENUES + HOMMES + ['intervention_1', 'famille_2', 'docker_1', 'passant_2']
scene()
for i, n in enumerate(ALL):
    put(n, (i - 4.5) * 1.05, yaw=30)
    label(n, (i - 4.5) * 1.05, -0.75, 0.105)
strip(400, 10.6 * 400 / W, (0, -0.15, 0.80))
scene()
for i, n in enumerate(ALL):
    put(n, (i - 4.5) * 1.05, clip='Walk', yaw=30)
strip(240, 10.6 * 240 / W, (0, 0, 0.9), pitch=80)
for tall, height in ((60, 150), (45, 120)):
    scene()
    per = tall / (1.85 * math.cos(math.radians(43)) + 0.4 * math.sin(math.radians(43)))
    for i, n in enumerate(ALL):
        put(n, (i - 4.5) * 150 / per, clip='Run' if i % 2 else 'Idle_Neutral', yaw=215 if i % 3 == 2 else 30)
    strip(height, height / per, (0, 0, 0.9), 1.15)
save('3-avec-les-hommes.jpg')
