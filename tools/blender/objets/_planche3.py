"""Planches de contrôle V3 : Blender -b --factory-startup -P tools/blender/objets/_planche3.py"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _planche import *

V3 = os.path.join(clan.ROOT, 'docs', 'art', 'v3', 'objets')
os.makedirs(V3, exist_ok=True)
OUV = [('portiere', 'z', -60), ('roue_ag', 'z', 28), ('roue_ad', 'z', 28)]


def ranger(rangees, L):
    return [(n, -L / 2 + L * (i + .5) / len(r), v, o) for v, r in rangees for i, (n, o) in enumerate(r)]


# Les deux nouvelles, de face, ouvertes, de dos, puis à côté des quatre autres voitures du concessionnaire.
L = 24.5
planche('1-voitures.jpg', L, 17.4, ranger([
    (4.6, [('voiture_sport', {'echelle': 1.45}), ('voiture_sport', {'echelle': 1.45, 'portes': OUV}), ('voiture_sport', {'echelle': 1.45, 'tourne': 180})]),
    (-.9, [('voiture_tout_terrain', {'echelle': 1.4}), ('voiture_tout_terrain', {'echelle': 1.4, 'portes': OUV}), ('voiture_tout_terrain', {'echelle': 1.4, 'tourne': 180})]),
    (-6.3, [(n, {'echelle': .8}) for n in ('voiture_a', 'voiture_b', 'voiture_c', 'voiture_luxe', 'voiture_sport', 'voiture_tout_terrain')]),
], L), V3)

T = {'tourne': -45}
L = 15
planche('2-accessoires.jpg', L, 10.4, ranger([
    (2.9, [('sac_dos', {'leve': 2, 'echelle': 5}), ('sac_dos', {'leve': 2, 'echelle': 5, 'tourne': 180}), ('masque', {'leve': 2, 'echelle': 6}), ('masque', {'leve': 2, 'echelle': 6, 'tourne': 45}), ('masque', {'leve': 2, 'echelle': 6, 'tourne': 180})]),
    (-.6, [('outil_pied_de_biche', {'echelle': 5, **T, 'leve': 2}), ('outil_perceuse', {'echelle': 7, **T, 'leve': 2}), ('outil_perceuse', {'echelle': 7, 'tourne': 100, 'leve': 2})]),
    (-3.6, [('trousse_crochets', {'echelle': 9}), ('trousse_crochets', {'echelle': 9, 'tourne': 60}), ('trousse_soins', {'echelle': 5}), ('sac_butin', {'echelle': 4})]),
], L), V3)

# Portés par un homme du jeu, suivis par leur os. Places dans la pose de repos du squelette (z en haut, avant -y).
TETE, DOS = Vector((0, -.043, 1.587 + .128)), Vector((0, .080, 1.330))


def porter():
    """Le corps garde la pose du fichier : on voit si le sac et la cagoule suivent bien."""
    for u, tourne, qui in ((-2.2, 0, 'joueur_ville'), (0, 180, 'joueur_costume'), (2.2, 0, 'joueur_sombre')):
        avant = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(clan.RAW, 'personnages', qui + '.glb'))
        neufs = [o for o in bpy.data.objects if o not in avant]
        for o in [o for o in neufs if o.type == 'MESH' and not o.vertex_groups]:
            neufs.remove(o)
            bpy.data.objects.remove(o)
        m = bpy.data.materials.new('peau')
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        c = m.node_tree.nodes.new('ShaderNodeVertexColor')
        m.node_tree.links.new(c.outputs[0], b.inputs['Base Color'])
        for o in neufs:
            if o.type == 'MESH':
                for s in o.material_slots:
                    s.material = m
        arm = next(o for o in neufs if o.type == 'ARMATURE')
        bpy.context.view_layer.update()
        for nom, ici, os_ in (('masque', TETE, 'Head'), ('sac_dos', DOS, 'Chest')):
            suivi = arm.matrix_world @ arm.pose.bones[os_].matrix @ arm.data.bones[os_].matrix_local.inverted() @ arm.matrix_world.inverted()
            for o in pose(nom, 0, 0):
                if o.parent and o.parent.name.startswith('racine'):
                    o.parent.matrix_world = suivi @ Matrix.Translation(ici)
                    if o.parent not in neufs:
                        neufs.append(o.parent)
        pivot = bpy.data.objects.new('pivot', None)
        bpy.context.collection.objects.link(pivot)
        for o in neufs:
            if o.parent is None:
                o.parent = pivot
        pivot.location = DROITE * u * .8 - Vector((-.7071, .7071, 0)) * 1.0
        pivot.rotation_euler.z = math.radians(tourne)


planche('3-portes.jpg', 5.6, 2.6, [], V3, porter)
