"""Planches de contrôle : quartier de nuit, angle de caméra du jeu. blender -b -P _planche.py -- port|centre [sortie.jpg]"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import clan  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
quoi = args[0]
sortie = args[1] if len(args) > 1 else os.path.join(clan.ROOT, 'docs', 'art', 'v2', f'modeles-{quoi}.jpg')
clan.reset()
sc = bpy.context.scene
cache = {}
clan.material()  # créés avant tout import : sinon ceux des .glb, sans texture, prendraient leur nom
for n in clan.material(True).node_tree.nodes:
    if n.type == 'BSDF_PRINCIPLED':
        n.inputs['Emission Strength'].default_value = 1.0


def pose(ident, x, y, rot=0, z=0):
    """`rot` en quarts de tour. Relit le .glb brut et remet les deux matériaux du jeu."""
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
    r.location, r.rotation_euler.z = (x, y, z), rot * math.pi / 2
    sc.collection.objects.link(r)
    for me, m in cache[ident]:
        o = bpy.data.objects.new(ident, me)
        o.parent, o.matrix_local = r, m
        sc.collection.objects.link(o)


def lampe(x, y, z, hexa, force, r=.4, rayon=None):
    d = bpy.data.lights.new('l', 'SPOT' if rayon else 'POINT')
    d.color, d.energy, d.shadow_soft_size = [c ** 2.2 for c in clan._hex(hexa)], force, r
    if rayon:
        d.spot_size, d.spot_blend = math.radians(rayon), .6
    o = bpy.data.objects.new('l', d)
    o.location = (x, y, z)
    sc.collection.objects.link(o)


def sol(ident, x0, y0, nx, ny, pas, rot=0):
    for i in range(nx):
        for j in range(ny):
            pose(ident, x0 + i * pas[0], y0 + j * pas[1], rot)


if quoi == 'port':
    vue, cible, menthe = 52, (2, 0, 2), '#bff5e0'
    sol('dalle_quai', -38, -10, 21, 13, (4, 4))
    for i in range(21):
        pose('quai', -38 + i * 4, -13)
    clan.box('eau', (120, 60, .1), (0, -44, -1.3), 'verre')
    pose('entrepot', -14, 14)
    pose('hangar', 12, 16)
    pose('bureau_port', 23, 3)
    pose('grue', 3, -8)
    pose('bateau', -14.5, -19.5, 1)
    for i, (c, x, y, r) in enumerate((('rouge', -20, -3, 0), ('bleu', -16.6, -3, 0), ('vert', -13.2, -3, 0), ('pile', -9.5, -2.6, 0), ('vert', 10, 0, 1), ('rouge', 10, 3.2, 1), ('pile', 16.5, 1, 0), ('bleu', 12, -7, 1), ('pile', -23.5, -2, 0))):
        pose('conteneur_' + c, x, y, r)
    for x, y in ((-6, 3), (8, 6.4), (-25, 4), (17, -8.5)):
        pose('projecteur', x, y)
        lampe(x, y - 1.2, 7.3, menthe, 1500, .5)
    for x in (-24, -16, -8, 8, 16, 24):
        pose('bitte', x, -12.6)
    pose('palettes', -3.5, 0.5)
    pose('palettes', 6.4, -4)
    pose('barils', -4.5, 5)
    pose('barils', 19.5, -4.5)
    pose('garage', 33, 14)
    lampe(-14, 5.2, 3.4, '#ff3030', 60)
    lampe(23, -2.5, 4, '#ffc873', 120)
else:
    vue, cible, menthe = 64, (0, 2, 6), None
    ambre = '#ffd9a0'
    for i in range(24):  # avenue le long de X, trottoirs, rue de la Banlieue au nord-est
        x = -46 + i * 4
        pose('avenue_passage' if i == 8 else 'avenue_droite', x - (.5 if i == 8 else 0), -9)
        pose('trottoir', x, -1.5)
        pose('trottoir', x, -16.5, 2)
    pose('avenue_bout', -12, -9)
    sol('dalle_place', -44, 2, 24, 9, (4, 4))
    sol('dalle_place', -44, -20, 24, 3, (4, -4))
    pose('casino', -16, 9)
    pose('bijouterie', 5, 6)
    pose('boutique_a', 18, 5)
    pose('boutique_b', 28, 5)
    pose('tour_a', -36, 9)
    pose('tour_b', -8, 27)
    pose('immeuble_c', 8, 22)
    pose('preteur', 24, 18)
    pose('relais', 38, 5)
    pose('epicerie', 40, 17)
    # la place, au sud de l'avenue
    pose('fontaine', 2, -26)
    for x, y, r in ((-7, -21.5, 0), (-7, -25, 0), (-7, -29, 0)):
        pose('etal_marche', x, y, r)
    for x, y in ((11, -22), (14.5, -24.5), (11, -27)):
        pose('terrasse', x, y, 0)
    pose('kiosque', -13, -22)
    pose('salle_jeux', 27, -25)
    pose('entrepot_business', -25, -25)
    for i in range(12):
        pose('borne', -11 + i * 2.2, -18.6)
    pose('feu_tricolore', -11, -2.4)
    pose('feu_tricolore', -16, -15.6, 2)
    for x in (-30, -20, -4, 6, 16, 26, 36):
        pose('lampadaire', x, -1)
        lampe(x, -2.6, 5, ambre, 420)
    for x, y in ((-10, -20), (6, -20.5), (16, -20), (-3, -32)):
        pose('lampadaire', x, y)
        lampe(x, y - 1.2, 5, ambre, 420)
    lampe(-4, 0, 3, '#ffd35a', 350)
    lampe(5, -.3, 2.4, '#bfe0ff', 160)
    lampe(2, -26, 3.4, '#7fd6c8', 120)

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

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.type, cam.data.ortho_scale, cam.data.clip_end = 'ORTHO', vue * 16 / 10, 400
e = math.radians(43)
d = Vector((math.cos(e) * math.sqrt(.5), -math.cos(e) * math.sqrt(.5), math.sin(e)))
cam.location = Vector(cible) + d * 150
cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.film_transparent = True
sc.render.engine = 'BLENDER_EEVEE'
sc.eevee.taa_render_samples = 32
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = .3
sc.render.resolution_x, sc.render.resolution_y = 1920, 1200
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 88
sc.render.filepath = sortie
bpy.ops.render.render(write_still=True)
print('[planche]', sortie)
