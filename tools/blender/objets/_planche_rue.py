"""Contrôle de jour : poubelle, cône et panneau parmi les accessoires actuels, angle de caméra du jeu.

blender -b -P _planche_rue.py -- [largeur de vue en m] [sortie.jpg] [quarts de tour de la caméra]
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
import clan
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
vue = float(args[0]) if args else 9
sortie = args[1] if len(args) > 1 else os.path.join(clan.RAW, 'objets', 'apercus', '_planche_rue.jpg')
tour = int(args[2]) if len(args) > 2 else 0
clan.reset()
sc = bpy.context.scene
clan.material()
clan.material(True)


def pose(ident, x, y, rot=0.0, z=0.05):
    avant = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(clan.RAW, clan.CATALOGUE[ident]['folder'], ident + '.glb'))
    neufs = set(bpy.data.objects) - avant
    r = bpy.data.objects.new(ident, None)
    sc.collection.objects.link(r)
    for o in neufs:
        for s in getattr(o, 'material_slots', []):
            s.material = clan.material(s.material.name.startswith('neon'))
        if o.parent is None:
            o.parent = r
    r.location, r.rotation_euler.z = (x, y, z), math.radians(rot)


for i in range(-3, 4):
    pose('trottoir', i * 4, 1.5, z=0)
    pose('dalle_place', i * 4, 5, z=0)
    pose('route_droite', i * 4, -4, z=0)
pose('borne', -3.1, .6)
pose('poubelle', -2.2, .7)
pose('banc', -.7, 1.3)
pose('panneau', .8, .6)
pose('borne', 1.6, .6)
pose('benne', 3.0, 1.4)
pose('cone', 1.9, -.7, 12, z=0)
pose('cone', 2.8, -.9, 50, z=0)
pose('cloture', -3.3, 2.6)
pose('panneau_a_vendre', -1.9, 2.6)
pose('distributeur', .7, 2.6)
pose('poubelle', 1.7, 2.6, 90)
pose('muret', 3.4, 2.8)

w = bpy.data.worlds.new('jour')
w.use_nodes = True
f = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
f.inputs[0].default_value, f.inputs[1].default_value = (.62, .74, .9, 1), .75
sc.world = w
s = bpy.data.lights.new('soleil', 'SUN')
s.color, s.energy, s.angle = (1, .94, .84), 3.2, .02
o = bpy.data.objects.new('soleil', s)
o.rotation_euler = (math.radians(42), math.radians(18), math.radians(25))
sc.collection.objects.link(o)

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.type, cam.data.ortho_scale, cam.data.clip_end = 'ORTHO', vue, 200
e, a = math.radians(43), math.radians(-45 + 90 * tour)
d = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
cam.location = Vector((.1, 1.2, .5)) + d * 60
cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.engine = 'BLENDER_EEVEE'
sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 90
sc.render.filepath = sortie
bpy.ops.render.render(write_still=True)
print('[planche]', sortie)
