"""Planche de contrôle de la villa et du panneau, de nuit, angle de caméra du jeu.

blender -b -P tools/blender/ville/_planche_villa.py -> docs/art/v3/villa/planche.jpg
Rangée du haut : `facade_2` (rot 0) et `facade_11` (rot 2). En bas : les deux autres quarts de tour, la façade, puis le panneau recto et verso.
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

clan.reset()
sc = bpy.context.scene
clan.material()
for n in clan.material(True).node_tree.nodes:
    if n.type == 'BSDF_PRINCIPLED':
        n.inputs['Emission Strength'].default_value = 1.0
cache = {}


def pose(ident, x, y, rot=0):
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
    r.location, r.rotation_euler.z = (x, y, 0), rot * math.pi / 2
    sc.collection.objects.link(r)
    for me, m in cache[ident]:
        o = bpy.data.objects.new(ident, me)
        o.parent, o.matrix_local = r, m
        sc.collection.objects.link(o)


def lampe(x, y, z, hexa, force):
    d = bpy.data.lights.new('l', 'POINT')
    d.color, d.energy, d.shadow_soft_size = [c ** 2.2 for c in clan._hex(hexa)], force, .4
    o = bpy.data.objects.new('l', d)
    o.location = (x, y, z)
    sc.collection.objects.link(o)


def decor(cx, rot):
    """Une villa à sa place : trottoir et rue devant, voisins de style connu, panneau là où `estate.ts` le met."""
    s = -1 if rot == 2 else 1
    P = lambda x, y: (cx + s * x, s * y)
    clan.box('sol', (64, 40, .1), (cx, 0, -.12), 'trottoir')
    for i in range(-4, 5):
        pose('trottoir', *P(i * 4, -7.5), rot)
        pose('rue_droite', *P(i * 4, -13), rot)
    pose('villa', cx, 0, rot)
    pose('panneau_a_vendre', *P(2.5, -6.6), rot)
    pose('immeuble_c', *P(-19, 1), rot)
    pose('boutique_a', *P(14.5, 1), rot)
    pose('voiture_luxe', *P(-4.5, -10.6), rot + 1)
    for x in (-8, 8):
        pose('lampadaire', *P(x, -7), rot)
        lampe(*P(x, -8.6), 5, '#ffd9a0', 420)
    clan.box('porte', (.9, .9, .02), (*P(-.5 * s, -6.5), .08), 'neon_vert', neon=True)  # case devant la porte du plan


decor(0, 0)
decor(120, 2)
clan.box('sol', (20, 20, .1), (240, 0, -.1), 'trottoir')
pose('panneau_a_vendre', 239.4, 0)
pose('panneau_a_vendre', 240.6, 0, 2)
lampe(241, -3, 4, '#ffd9a0', 200)

w = bpy.data.worlds.new('nuit')
w.use_nodes = True
fond = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
fond.inputs[0].default_value, fond.inputs[1].default_value = (.12, .17, .34, 1), .62
sc.world = w
lune = bpy.data.lights.new('lune', 'SUN')
lune.color, lune.energy, lune.angle = (.5, .65, 1), .9, .1
o = bpy.data.objects.new('lune', lune)
o.rotation_euler = (math.radians(35), math.radians(-25), math.radians(20))
sc.collection.objects.link(o)
sc.render.engine = 'BLENDER_EEVEE'
sc.eevee.taa_render_samples = 32
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = .3
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.type, cam.data.clip_end = 'ORTHO', 400
sc.collection.objects.link(cam)
sc.camera = cam


def vue(cible, large, l, h, quart=0, elev=43, azimut=45):
    """Rend une image et la rend en tableau (haut en premier)."""
    e, a = math.radians(elev), math.radians(azimut - 90 + 90 * quart)
    d = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    cam.location = Vector(cible) + d * 120
    cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    cam.data.ortho_scale = large
    sc.render.resolution_x, sc.render.resolution_y = l, h
    f = os.path.join(tempfile.gettempdir(), f'villa-{os.getpid()}.png')
    sc.render.filepath = f
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(f)
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, l, 4)[::-1]
    bpy.data.images.remove(im)
    os.remove(f)
    return px


haut = np.hstack([vue((0, -1, 3), 34, 1000, 760), vue((120, 1, 3), 34, 1000, 760)])
bas = np.hstack([vue((0, 0, 3.4), 24, 560, 560, 3), vue((0, 0, 3.4), 24, 560, 560, 1), vue((0, 0, 3.7), 15, 480, 560, 0, 8, 0), vue((240, 0, .9), 3.3, 400, 560, 0, 20, 10)])
tout = np.vstack([haut, bas])[::-1]
im = bpy.data.images.new('planche', tout.shape[1], tout.shape[0])
im.pixels[:] = tout.ravel()
sortie = os.path.join(clan.ROOT, 'docs', 'art', 'v3', 'villa', 'planche.jpg')
im.filepath_raw, im.file_format = sortie, 'JPEG'
im.save()
print('[planche]', sortie)
