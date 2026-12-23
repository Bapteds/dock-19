"""Planches de contrôle, angle de caméra du jeu : Blender -b --factory-startup -P tools/blender/interieurs/_planche.py"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
import clan
from mathutils import Vector

BRUTS = os.path.join(clan.RAW, 'interieurs')
SORTIE = os.path.join(clan.ROOT, 'docs', 'art', 'v3', 'meubles')
# Caméra du jeu : plongée de 43 degrés, vue à 45 degrés.
P = math.radians(43)
DIR = Vector((math.cos(P) * .7071, -math.cos(P) * .7071, math.sin(P)))
DROITE, SOL = Vector((.7071, .7071, 0)), Vector((-.7071, .7071, 0))


def pose(nom, x, y, tourne=0.0, z=0.0):
    """tourne = 0 : dos vers +Y. 90 : dos vers -X."""
    if not os.path.exists(os.path.join(BRUTS, nom + '.glb')):
        print('absent', nom)
        return
    avant = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(BRUTS, nom + '.glb'))
    neufs = [o for o in bpy.data.objects if o not in avant]
    racine = bpy.data.objects.new('racine', None)
    bpy.context.collection.objects.link(racine)
    for o in neufs:
        if o.type == 'MESH':
            for s in o.material_slots:
                s.material = clan.material(s.material.name.startswith('neon'))
                s.material.use_backface_culling = True
        if o.parent is None:
            o.parent = racine
    racine.location, racine.rotation_euler.z = (x, y, z), math.radians(tourne)


def boite(x0, x1, y0, y1, z0, z1, c):
    clan.box('mur', (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, z0), c)


def rendre(fichier, largeur, hauteur, centre=(0, 0, 0)):
    sc = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -.03))
    m = bpy.data.materials.new('sol')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value, b.inputs['Roughness'].default_value = (.035, .042, .06, 1), .9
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
    cam.location = Vector(centre) + DIR * 120
    cam.rotation_euler = DIR.to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = 1920, round(1920 * hauteur / largeur)
    sc.render.image_settings.file_format, sc.render.image_settings.quality = 'JPEG', 88
    sc.render.filepath = os.path.join(SORTIE, fichier)
    bpy.ops.render.render(write_still=True)


def debut():
    os.makedirs(SORTIE, exist_ok=True)
    clan.reset()
    clan.material()
    # Dans le jeu, l'émissif montre la couleur exacte de la palette, sans lumière.
    b = next(n for n in clan.material(True).node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for lien in list(b.inputs['Base Color'].links):
        clan.material(True).node_tree.links.remove(lien)
    b.inputs['Base Color'].default_value, b.inputs['Emission Strength'].default_value = (0, 0, 0, 1), 1


def rangees(lignes, pas, largeur):
    """Chaque ligne se répartit sur la largeur de l'image."""
    haut = (len(lignes) - 1) / 2
    for j, noms in enumerate(lignes):
        for i, n in enumerate(noms):
            u, v = -largeur / 2 + largeur * (i + .5) / len(noms), (haut - j) * pas - .6
            p = DROITE * u + SOL * v
            pose(n, p.x, p.y)


def piece(x, y, l, p, sol, mur, meubles):
    """Pièce de contrôle : deux murs au fond, deux murets coupés devant."""
    boite(x, x + l, y, y + p, -.02, 0, sol)
    boite(x - .15, x + l, y + p, y + p + .15, 0, 2.4, mur)
    boite(x - .15, x, y, y + p, 0, 2.4, mur)
    for nom, a, b, r, *z in meubles:
        pose(nom, x + a, y + b, r, *z)


if __name__ == '__main__':
    debut()
    rangees([['canape_a', 'canape_b', 'fauteuil', 'lit_double_a', 'lit_double_b'],
             ['armoire_a', 'armoire_b', 'commode_a', 'commode_b', 'bibliotheque', 'refrigerateur'],
             ['cuisine_a', 'cuisine_b', 'salle_eau_a', 'baignoire', 'lave_linge', 'porte_interieure'],
             ['meuble_tv_a', 'meuble_tv_b', 'table_repas_a', 'table_repas_b', 'bureau_bois', 'vitrine_art'],
             ['plante', 'lampadaire_salon', 'tapis', 'statue', 'tableau_mural', 'boitier_alarme', 'radio']], 4.2, 17)
    rendre('1-tous-les-meubles.jpg', 17, 15.5)
    if '--tout' in sys.argv:
        debut()
        piece(-7.2, -2.6, 6, 6, 'bois_fonce', 'crepi', [
            ('canape_a', 3, .6, 180), ('meuble_tv_a', 3, 5.7, 0), ('tapis', 3, 3, 0), ('lampadaire_salon', 5.6, 5.6, 0), ('fauteuil', 5.4, 3, -90),
            ('commode_a', 1, 5.75, 0), ('radio', 1, 5.75, 0, .9), ('armoire_a', .35, 4.4, 90), ('table_repas_a', .8, 2.6, 0), ('plante', .5, .6, 0), ('tableau_mural', 5, 5.96, 0, 1.4)])
        piece(1.2, -2.6, 6, 6, 'bois', 'petrole', [
            ('canape_b', 3, .6, 180), ('meuble_tv_b', 3, 5.75, 0), ('tapis', 3, 3, 0), ('lampadaire_salon', 5.6, 5.6, 0), ('fauteuil', 5.4, 3, -90),
            ('commode_b', 1, 5.7, 0), ('bibliotheque', .25, 3.8, 90), ('vitrine_art', .5, 2.2, 90), ('statue', .5, .6, 90), ('tableau_mural', 5, 5.96, 0, 1.4)])
        rendre('2-pieces-de-controle.jpg', 18.5, 12.6, (0, .4, 1.5))
