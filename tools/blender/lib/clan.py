"""Aides partagées des scripts Blender. Propriétaire : architecte.

En tête de chaque script (tools/blender/<dossier>/<nom>.py) :

    import os, sys
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
    import clan

    clan.reset()
    corps = clan.box('corps', (2, 1, 1), (0, 0, 0), 'beton')      # dimensions (x, y, z) Blender
    tube = clan.box('tube', (1, .05, .05), (0, -.5, .8), 'neon_rose', neon=True)
    clan.join('muret', [corps, tube])
    clan.empty('neon', (0, -.5, .8))
    clan.export('muret')      # contrôle catalogue, glb brut, aperçu

Repère Blender : Z en haut, avant du modèle vers -Y, origine au sol et au centre, 1 unité = 1 m.
Un script peut exporter plusieurs modèles : reset() puis export() pour chacun.
Lancer avec : npm run asset -- tools/blender/<dossier>/<nom>.py
"""
import json
import math
import os
import shutil

import bpy
from mathutils import Vector

LIB = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(LIB, '..', '..', '..'))
RAW = os.path.join(ROOT, 'assets-raw')
PALETTE_PNG = os.path.join(ROOT, 'public', 'models', 'palette.png')
GRID = 8  # palette de 8 x 8 couleurs

with open(os.path.join(LIB, 'palette.json'), encoding='utf-8') as f:
    PALETTE = json.load(f)
with open(os.path.join(ROOT, 'src', 'data', 'assets.json'), encoding='utf-8') as f:
    CATALOGUE = json.load(f)
_INDEX = {name: i for i, name in enumerate(PALETTE)}


def _hex(color):
    return [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def reset():
    """Scène vide. À appeler avant chaque modèle."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _palette_image():
    img = bpy.data.images.get('palette')
    if img is None:
        img = bpy.data.images.load(PALETTE_PNG)
        img.name = 'palette'
    return img


def material(neon=False):
    """Les deux seuls matériaux du jeu : `palette` et `neon` (émissif). Même texture, mêmes UV."""
    name = 'neon' if neon else 'palette'
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = 0.8
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = _palette_image()
    tex.interpolation = 'Closest'
    nodes.active = tex
    links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if neon:
        links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = 3
    return mat


def paint(obj, color, neon=False, faces=None):
    """Peint tout l'objet, ou une liste d'indices de faces, avec une couleur de palette.json."""
    if color not in _INDEX:
        raise SystemExit(f"Couleur inconnue : {color}. Voir tools/blender/lib/palette.json")
    mesh = obj.data
    mat = material(neon)
    slot = mesh.materials.find(mat.name)
    if slot < 0:
        mesh.materials.append(mat)
        slot = len(mesh.materials) - 1
    uv = mesh.uv_layers.active or mesh.uv_layers.new(name='UVMap')
    i = _INDEX[color]
    # Première couleur en haut à gauche de l'image ; Blender compte v depuis le bas.
    u, v = (i % GRID + 0.5) / GRID, 1 - (i // GRID + 0.5) / GRID
    wanted = None if faces is None else set(faces)
    for poly in mesh.polygons:
        if wanted is not None and poly.index not in wanted:
            continue
        poly.material_index = slot
        for li in poly.loop_indices:
            uv.data[li].uv = (u, v)
    return obj


def mesh(name, verts, faces, color, loc=(0, 0, 0), neon=False):
    """Maillage libre. Sommets des faces dans le sens antihoraire vus de l'extérieur."""
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    return paint(obj, color, neon)


def box(name, size, loc, color, neon=False, rot_z=0.0):
    """Boîte ; `loc` est le centre de sa face du DESSOUS."""
    x, y, h = size[0] / 2, size[1] / 2, size[2]
    v = [(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, -y, h), (x, -y, h), (x, y, h), (-x, y, h)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = mesh(name, v, f, color, loc, neon)
    obj.rotation_euler.z = rot_z
    return obj


def cylinder(name, radius, height, loc, color, sides=8, neon=False, axis='z', top=None):
    """Cylindre ou cône tronqué (`top` = rayon du haut). `loc` = centre de la base ; axis 'x', 'y' ou 'z'."""
    r2 = radius if top is None else top
    ring = [(math.cos(2 * math.pi * i / sides), math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    v = [(radius * c, radius * s, 0) for c, s in ring] + [(r2 * c, r2 * s, height) for c, s in ring]
    f = [(i, (i + 1) % sides, (i + 1) % sides + sides, i + sides) for i in range(sides)]
    f += [tuple(reversed(range(sides))), tuple(range(sides, 2 * sides))]
    if axis == 'x':
        v = [(z, x, y) for x, y, z in v]
    elif axis == 'y':
        v = [(y, z, x) for x, y, z in v]
    return mesh(name, v, f, color, loc, neon)


def empty(name, loc, parent=None):
    """Point d'attache."""
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.2
    obj.location = loc
    if parent:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def join(name, objects, origin=(0, 0, 0)):
    """Fusionne des objets sans parent, applique leurs transformations et place l'origine en `origin`."""
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    origin = Vector(origin)
    for vert in obj.data.vertices:
        vert.co -= origin
    obj.location = origin
    obj.name = obj.data.name = name
    return obj


def bevel(obj, width=0.03, segments=1):
    """Chanfrein appliqué. Coûte des triangles."""
    mod = obj.modifiers.new('chanfrein', 'BEVEL')
    mod.width, mod.segments, mod.limit_method = width, segments, 'ANGLE'
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def triangles():
    total = 0
    graph = bpy.context.evaluated_depsgraph_get()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            m = o.evaluated_get(graph).to_mesh()
            m.calc_loop_triangles()
            total += len(m.loop_triangles)
    return total


def bounds():
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type == 'MESH' for c in o.bound_box]
    if not pts:
        raise SystemExit('Aucun maillage dans la scène.')
    return (Vector(min(p[i] for p in pts) for i in range(3)), Vector(max(p[i] for p in pts) for i in range(3)))


def _check(asset_id, spec):
    errors, warnings = [], []
    tris = triangles()
    if tris > spec['tris']:
        errors.append(f"{tris} triangles, budget {spec['tris']}")
    names = {o.name for o in bpy.context.scene.objects}
    missing = [a for a in spec['attach'] if a not in names]
    if missing:
        errors.append(f"nœuds manquants : {', '.join(missing)}")
    if spec['folder'] != 'personnages':
        lo, hi = bounds()
        sx, sz, sy = spec['size']  # Three (x, y, z) -> Blender (x, z, y)
        want, got = (sx, sy, sz), hi - lo
        # Les enseignes et les toits peuvent dépasser un peu.
        slack = (0.4, 0.4, 1.0) if spec['category'] == 'batiment' else (0.05, 0.05, 0.05)
        for i, axis in enumerate('xyz'):
            if got[i] > want[i] + slack[i]:
                errors.append(f'trop grand en {axis} Blender : {got[i]:.2f} m, prévu {want[i]:.2f} m')
            elif got[i] < want[i] * 0.85 - 0.02:
                warnings.append(f'petit en {axis} Blender : {got[i]:.2f} m, prévu {want[i]:.2f} m')
        base = spec.get('base', 0)  # quai et bateau descendent sous le sol
        if spec['category'] != 'arme' and asset_id != 'molotov' and abs(lo.z - base) > 0.05:
            errors.append(f'la base est à z={lo.z:.2f}, elle doit être à {base}')
        used = {m.name for o in bpy.context.scene.objects if o.type == 'MESH' for m in o.data.materials if m}
        if used - {'palette', 'neon'}:
            errors.append(f"matériaux interdits : {', '.join(used - {'palette', 'neon'})}")
    for w in warnings:
        print(f'[clan] attention, {asset_id} : {w}')
    if errors:
        raise SystemExit(f'[clan] {asset_id} refusé : ' + ' ; '.join(errors))
    return tris


def _spec(asset_id):
    if asset_id not in CATALOGUE:
        raise SystemExit(f'Identifiant inconnu : {asset_id}. Voir docs/ASSETS.md')
    return CATALOGUE[asset_id]


def _announce(asset_id):
    """tools/asset.mjs lit ces lignes pour savoir quoi compresser."""
    print(f'@@ASSET {asset_id}', flush=True)


def export(asset_id, animations=False, render=True):
    """Contrôle, exporte assets-raw/<dossier>/<id>.glb et rend un aperçu. Interrompt le script si refusé."""
    spec = _spec(asset_id)
    tris = _check(asset_id, spec)
    folder = os.path.join(RAW, spec['folder'])
    os.makedirs(folder, exist_ok=True)
    skinned = spec['folder'] == 'personnages'
    if render:
        preview(asset_id, vertex_colors=skinned)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(folder, asset_id + '.glb'),
        export_format='GLB',
        export_yup=True,
        export_apply=not skinned,
        export_image_format='NONE',  # la palette est chargée une seule fois par le jeu
        export_animations=animations,
        export_skins=skinned,
        export_vertex_color='ACTIVE' if skinned else 'NONE',
    )
    print(f'[clan] {asset_id} : {tris} triangles')
    _announce(asset_id)


def publish_existing(asset_id, source):
    """Reprend un .glb déjà prêt (personnages fournis) sans passer par Blender : aucun os n'est touché."""
    folder = os.path.join(RAW, _spec(asset_id)['folder'])
    os.makedirs(folder, exist_ok=True)
    shutil.copyfile(source, os.path.join(folder, asset_id + '.glb'))
    _announce(asset_id)


def preview(asset_id, vertex_colors=False, suffix='', front=True):
    """Aperçu isométrique : assets-raw/<dossier>/apercus/<id><suffix>.png. L'avant (-Y) est face à la caméra."""
    lo, hi = bounds()
    center, size = (lo + hi) / 2, max((hi - lo).length, 0.1)
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new('_apercu')
    cam_data.type, cam_data.ortho_scale = 'ORTHO', size * 1.15
    cam_data.clip_start, cam_data.clip_end = size * 0.01, size * 10
    cam = bpy.data.objects.new('_apercu', cam_data)
    direction = Vector((0.7, -1, 0.8) if front else (-0.7, 1, 0.8)).normalized()
    cam.location = center + direction * size * 3
    cam.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'BLENDER_WORKBENCH'
    shading = scene.display.shading
    shading.light, shading.color_type = 'STUDIO', 'VERTEX' if vertex_colors else 'TEXTURE'
    shading.show_cavity = True
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x = scene.render.resolution_y = 640
    path = os.path.join(RAW, CATALOGUE[asset_id]['folder'], 'apercus', asset_id + suffix + '.png')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    print(f'[clan] aperçu : {path}')
