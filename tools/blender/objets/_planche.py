"""Planches de contrôle, angle de caméra du jeu : Blender -b --factory-startup -P tools/blender/objets/_planche.py"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
import clan
from mathutils import Matrix, Vector

BRUTS = os.path.join(clan.RAW, 'objets')
SORTIE = os.path.join(clan.ROOT, 'docs', 'art', 'v2')
# Caméra du jeu : plongée de 43 degrés, vue à 45 degrés.
P = math.radians(43)
DIR = Vector((math.cos(P) * .7071, -math.cos(P) * .7071, math.sin(P)))
DROITE = Vector((.7071, .7071, 0))
HAUT = DIR.cross(DROITE)


def pose(nom, u, v, echelle=1.0, tourne=0.0, portes=None, leve=0.0):
    avant = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(BRUTS, nom + '.glb'))
    neufs = [o for o in bpy.data.objects if o not in avant]
    for o in neufs:
        if o.type == 'MESH':
            for s in o.material_slots:
                s.material = clan.material(s.material.name.startswith('neon'))
        o.rotation_mode = 'XYZ'
        for piece, axe, t in portes or ():
            if o.name.split('.')[0] == piece:
                setattr(o.rotation_euler, axe, math.radians(t))
    racine = bpy.data.objects.new('racine', None)
    bpy.context.collection.objects.link(racine)
    for o in neufs:
        if o.parent is None:
            o.parent = racine
    racine.scale = (echelle,) * 3
    racine.rotation_euler.z = math.radians(tourne)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in neufs if o.type == 'MESH' for c in o.bound_box]
    milieu = lambda d: (min(p.dot(d) for p in pts) + max(p.dot(d) for p in pts)) / 2
    # Un point du sol : v se projette avec le sinus de la plongée.
    sol = Vector((-.7071, .7071, 0))
    racine.location = DROITE * (u - milieu(DROITE)) + sol * ((v - milieu(HAUT)) / math.sin(P))
    if nom.startswith('arme'):
        racine.location += DIR * 1.2  # l'origine est dans la main : sortir l'arme du sol, sans changer le cadrage
    racine.location += DIR * leve
    return neufs


def planche(fichier, largeur, hauteur, poses, sortie=SORTIE, apres=None):
    clan.reset()
    clan.material(), clan.material(True)  # avant l'import, qui apporte des matériaux de même nom sans texture
    sc = bpy.context.scene
    for p in poses:
        pose(*p[:3], **(p[3] if len(p) > 3 else {}))
    if apres:
        apres()
    bpy.ops.mesh.primitive_plane_add(size=400)
    m = bpy.data.materials.new('sol')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (.035, .042, .06, 1)
    b.inputs['Roughness'].default_value = .9
    bpy.context.object.data.materials.append(m)
    for rot, force, c in (((48, 0, 20), 3.2, (1, .86, .68)), ((55, 0, 118), 1.5, (.5, .66, 1))):
        l = bpy.data.lights.new('l', 'SUN')
        l.energy, l.color, l.angle = force, c, .1
        o = bpy.data.objects.new('l', l)
        o.rotation_euler = [math.radians(a) for a in rot]
        sc.collection.objects.link(o)
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    fond = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    fond.inputs[0].default_value, fond.inputs[1].default_value = (.35, .45, .7, 1), .55
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type, cam.data.ortho_scale, cam.data.clip_end = 'ORTHO', max(largeur, hauteur), 500
    cam.location = DIR * 120
    cam.rotation_euler = DIR.to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x = 1920
    sc.render.resolution_y = round(1920 * hauteur / largeur)
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    sc.render.filepath = os.path.join(sortie, fichier)
    bpy.ops.render.render(write_still=True)


def v2():
    OUV = [('portiere', 'z', -60), ('porte_arriere', 'z', -100), ('roue_ag', 'z', 28), ('roue_ad', 'z', 28)]
    rangees = [
        (9.6, [('voiture_a', {}), ('voiture_b', {}), ('voiture_police', {}), ('voiture_c', {}), ('voiture_luxe', {}), ('taxi', {})]),
        (3.0, [('camion', {}), ('bus', {}), ('fourgon_blinde', {}), ('fourgon_intervention', {})]),
        (-4.2, [(n, {'portes': OUV}) for n in ('voiture_a', 'voiture_police', 'voiture_luxe', 'fourgon_blinde', 'fourgon_intervention')]),
        (-10.4, [(n, {'tourne': 180}) for n in ('voiture_a', 'voiture_c', 'voiture_luxe', 'taxi')] + [(n, {'tourne': 180, 'portes': OUV[:2]}) for n in ('fourgon_blinde', 'fourgon_intervention')]),
    ]
    L = 39.5
    planche('modeles-vehicules.jpg', L, 27.5, [(n, -L / 2 + L * (i + .5) / len(r), v, o) for v, r in rangees for i, (n, o) in enumerate(r)])

    COUV = [('couvercle', 'x', -100)]
    rangees = [
        (3.9, [('ratelier_armes', {}), ('bureau_chef', {}), ('classeur', {}), ('vitrine_bijoux', {}), ('caisse_munitions', {})]),
        (.9, [('caisse_contrebande', {}), ('caisse_contrebande', {'portes': COUV}), ('caisse_fonds', {'echelle': 1.3}), ('caisse_fonds', {'echelle': 1.3, 'portes': COUV}), ('colis', {'echelle': 1.5}), ('chien', {'echelle': 1.5})]),
        (-2.2, [('arme_fusil_assaut', {'echelle': 3, 'tourne': -45}), ('arme_precision', {'echelle': 2.7, 'tourne': -45}), ('bouclier', {'echelle': 1.5}), ('bouclier', {'echelle': 1.5, 'tourne': 180})]),
        (-4.5, [('arme_revolver', {'echelle': 6, 'tourne': -45}), ('arme_couteau', {'echelle': 6, 'tourne': -45}), ('fumigene', {'echelle': 5})]),
    ]
    L = 15
    planche('modeles-objets.jpg', L, 12.2, [(n, -L / 2 + L * (i + .5) / len(r), v, o) for v, r in rangees for i, (n, o) in enumerate(r)])


if __name__ == '__main__':
    v2()
