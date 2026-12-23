"""Planche de contrôle des biens du joueur, de nuit, angle de caméra du jeu.

blender -b -P tools/blender/ville/_planche_biens.py -> docs/art/v3/vague5/biens.png
En haut : dans la rue, avec le chef, à la taille de l'écran (900 px pour 26 m, puis 19,5 m). Ensuite : chaque modèle de près, avant et arrière.
"""
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import clan  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

IDS = ['bien_lanterne', 'bien_atelier', 'bien_garage', 'bien_logement']
clan.reset()
sc = bpy.context.scene
clan.material()
for n in clan.material(True).node_tree.nodes:
    if n.type == 'BSDF_PRINCIPLED':
        n.inputs['Emission Strength'].default_value = 1.6
cache = {}


def pose(ident, x, y, rz=0):
    if ident not in cache:
        avant = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(clan.RAW, clan.CATALOGUE[ident]['folder'], ident + '.glb'))
        cache[ident] = []
        for o in set(bpy.data.objects) - avant:
            if o.type == 'MESH':
                for s in o.material_slots:
                    s.material = clan.material(s.material.name.startswith('neon'))
                cache[ident].append((o.data, o.matrix_world.copy()))
            bpy.data.objects.remove(o)
    r = bpy.data.objects.new(ident, None)
    r.location, r.rotation_euler.z = (x, y, 0), math.radians(rz)
    sc.collection.objects.link(r)
    for me, m in cache[ident]:
        o = bpy.data.objects.new(ident, me)
        o.parent, o.matrix_local = r, m
        sc.collection.objects.link(o)


def lampe(x, y, z, hexa, force):
    d = bpy.data.lights.new('l', 'POINT')
    d.color, d.energy, d.shadow_soft_size = [c ** 2.2 for c in clan._hex(hexa)], force, .3
    o = bpy.data.objects.new('l', d)
    o.location = (x, y, z)
    sc.collection.objects.link(o)


def chef(x, y):
    """Repère de taille : 1,8 m, volumes simples."""
    clan.box('jambes', (.32, .2, .85), (x, y, 0), 'bleu_fonce')
    clan.box('buste', (.46, .26, .62), (x, y, .85), 'cuir')
    clan.box('tete', (.22, .22, .28), (x, y, 1.52), 'peau')


clan.box('sol', (60, 60, .1), (0, -5, -.12), 'trottoir')
for i in range(-4, 5):
    pose('trottoir', i * 4, -7.5)
    pose('rue_droite', i * 4, -13)
pose('maison_a', -9, 0)
pose('maison_b', 1.5, 0)
pose('maison_a', 12, 0)
for i, ident in enumerate(IDS[1:]):
    x = -8 + i * 6
    pose(ident, x, -6.7)
    pose('bien_lanterne', x + 1.4, -6.7)
    lampe(x + 1.55, -7.1, 1.3, '#4dff9a', 14)
chef(-5, -7.6)
for x in (-11, 10):
    pose('lampadaire', x, -8.4)
    lampe(x, -9.6, 5, '#ffb060', 520)
# Gros plans, loin de la rue.
for i, ident in enumerate(IDS):
    for k in (0, 1):
        x, y = 100 + 10 * i, 10 * k
        clan.box('sol', (9.8, 9.8, .1), (x, y, -.1), 'trottoir')
        pose(ident, x, y, 180 * k)
        lampe(x + 2, y - 3, 4, '#ffb060', 60)

w = bpy.data.worlds.new('nuit')
w.use_nodes = True
fond = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
fond.inputs[0].default_value, fond.inputs[1].default_value = (.12, .17, .34, 1), .5
sc.world = w
lune = bpy.data.lights.new('lune', 'SUN')
lune.color, lune.energy, lune.angle = (.5, .65, 1), .7, .1
o = bpy.data.objects.new('lune', lune)
o.rotation_euler = (math.radians(35), math.radians(-25), math.radians(20))
sc.collection.objects.link(o)
sc.render.engine = 'BLENDER_EEVEE'
sc.eevee.taa_render_samples = 32
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = .5
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.type, cam.data.clip_end = 'ORTHO', 400
sc.collection.objects.link(cam)
sc.camera = cam


def vue(cible, haut, l, h, elev=43, azimut=45):
    """`haut` = mètres visibles en hauteur, comme `view` dans le jeu. Rend un tableau (haut en premier)."""
    e, a = math.radians(elev), math.radians(azimut - 90)
    d = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    cam.location = Vector(cible) + d * 120
    cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    cam.data.ortho_scale = haut * max(l, h) / h
    sc.render.resolution_x, sc.render.resolution_y = l, h
    f = os.path.join(tempfile.gettempdir(), f'biens-{os.getpid()}.png')
    sc.render.filepath = f
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(f)
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, l, 4)[::-1]
    bpy.data.images.remove(im)
    os.remove(f)
    return px


rue = np.hstack([vue((-1.5, -7, .8), 26 * 600 / 900, 800, 600), vue((-1.5, -7, .8), 19.5 * 600 / 900, 800, 600)])
pres = [np.hstack([vue((100 + 10 * i, 10 * k, .95 if i == 0 else .6), 2.7, 400, 400) for i in range(4)]) for k in (0, 1)]
tout = np.vstack([rue, *pres])[::-1]
im = bpy.data.images.new('planche', tout.shape[1], tout.shape[0])
im.pixels[:] = tout.ravel()
sortie = os.path.join(clan.ROOT, 'docs', 'art', 'v3', 'vague5', 'biens.png')
im.filepath_raw, im.file_format = sortie, 'PNG'
im.save()
print('[planche]', sortie)
