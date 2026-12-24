"""Rendus de contrôle avec l'angle du jeu (plongée de 43 degrés, orthographique)."""
import copy
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
from mathutils import Matrix, Vector
from _maillage import Personnage
from _squelette import Rig

ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
RAW = os.path.join(ROOT, 'assets-raw', 'personnages')
_rigs = {}


def rig(body):
    """Squelette avec les clips du pack et ceux des ajouts, relus dans les fichiers publiés."""
    if body not in _rigs:
        r = Rig(os.path.join(RAW, f'animations_{body}.glb'))
        extra = copy.copy(r)
        with open(os.path.join(RAW, f'animations_ajouts_{body}.glb'), 'rb') as f:
            data = f.read()
        size = struct.unpack_from('<I', data, 12)[0]
        extra.doc, extra.bin = json.loads(data[20:20 + size]), data[28 + size:]
        r.clips.update({a['name']: extra._clip(a) for a in extra.doc['animations']})
        _rigs[body] = r
    return _rigs[body]


def body_of(name):
    return 'f' if 'passante' in name or name in ('policier_2', 'secouriste_1', 'avocat_1') else 'm'


def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def put(name, x, y=0.0, clip='Idle_Neutral', phase=0.2, yaw=0.0, props=()):
    """Personnage figé dans une pose, en (x, y) Blender. `props` = (glb, os, matrice) en plus."""
    p = Personnage(os.path.join(RAW, name + '.glb'))
    pose = rig(body_of(name)).pose(clip, phase)
    v = p.skinned(pose)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(a, -c, b) for a, b, c in v], [], p.tris.tolist())
    layer = mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    layer.data.foreach_set('color', np.c_[p.color, np.ones(len(p.color))].astype('f4').ravel())
    mesh.color_attributes.active_color = layer
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler.z = (x, y, 0), math.radians(yaw)
    bpy.context.collection.objects.link(obj)
    return obj, pose


def shoot(path, width, height, meters, target=(0, 0, 0.9), pitch=43, yaw=0, background=(0.028, 0.036, 0.055), aa='32'):
    """`meters` = hauteur couverte par l'image."""
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.ortho_scale = meters
    a, b = math.radians(pitch), math.radians(yaw)
    d = Vector((math.sin(b) * math.cos(a), -math.cos(b) * math.cos(a), math.sin(a)))
    cam.location = Vector(target) + d * 60
    cam.data.clip_end = 200
    cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    s.collection.objects.link(cam)
    s.camera = cam
    s.render.engine = 'BLENDER_WORKBENCH'
    s.display.shading.light, s.display.shading.color_type = 'STUDIO', 'VERTEX'
    s.display.render_aa = aa
    s.view_settings.view_transform = 'Standard'
    s.world = bpy.data.worlds.new('fond')
    s.world.color = background
    s.display.shading.background_type = 'WORLD'
    s.render.resolution_x, s.render.resolution_y = width, height
    s.render.filepath = path
    s.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
