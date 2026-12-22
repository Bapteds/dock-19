"""Conteneurs à fouiller, meubles d'armurerie et de bureau, colis, chien. `couvercle` : charnière à l'arrière, s'ouvre en angle négatif."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *


def ouvert(nom, angles):
    """Aperçu de contrôle, pièces mobiles tournées autour de X, puis remise en place."""
    for piece, t in angles.items():
        bpy.data.objects[piece].rotation_euler.x = math.radians(t)
    clan.preview(nom, suffix='_ouvert')
    for piece in angles:
        bpy.data.objects[piece].rotation_euler.x = 0
    bpy.context.view_layer.update()


def creux(x0, x1, y0, y1, z0, z1, couleur, fond=None):
    """Intérieur d'une caisse ouverte sur le dessus."""
    for c in 'fblr':
        a, b, h, g = face(x0, x1, y0, y1, z0, z1, c)
        plaque((b, a, g, h), 0, 1, 0, 1, couleur, 0)
    plaque(face(x0, x1, y0, y1, 0, z0, 'u'), 0, 1, 0, 1, fond or couleur, 0)


def rebord(x, y, h, e, couleur):
    u = face(-x, x, -y, y, 0, h, 'u')
    a, b = e / (2 * x), e / (2 * y)
    for q in ((0, 1, 0, b), (0, 1, 1 - b, 1), (0, a, b, 1 - b), (1 - a, 1, b, 1 - b)):
        plaque(u, *q, couleur, 0)


def ratelier_armes():
    debut()
    # Panneau perforé entre deux montants, tablette basse.
    bloc(-.93, .93, .17, .22, .30, 1.84, 'metal_fonce')
    f = face(-.93, .93, .17, 0, .30, 1.84, 'f')
    for x in (-.91, .91):
        bloc(x - .04, x + .04, .13, .25, 0, 1.90, 'gris_nuit', 'd')
        bloc(x - .04, x + .04, -.24, .13, 0, .06, 'gris_nuit', 'db')
    bloc(-.87, .87, -.22, .17, .34, .40, 'bois', 'b')
    bloc(-.87, .87, -.22, .17, .06, .10, 'bois_fonce', 'bd')
    # Quatre emplacements : trois armes longues, un vide marqué par sa silhouette.
    def arme(z, sorte):
        y = .115
        def b(x0, x1, z0, z1, c, e=.022):
            bloc(x0, x1, y - e, y + e, z + z0, z + z1, c, 'b')
        def p(pts, c, e=.022):
            v = [(x, y - e, z + q) for x, q in pts] + [(x, y + e, z + q) for x, q in pts]
            n = len(pts)
            garde(_plein(v, n, c))
        if sorte == 'pompe':
            p([(-.72, -.09), (-.40, -.02), (-.30, -.10), (-.25, -.09), (-.26, .05), (-.40, .05), (-.72, .03)], 'bois')
            b(-.27, .02, -.03, .06, 'gris')
            b(.02, .64, .015, .05, 'gris', .014)
            b(.10, .34, -.04, .015, 'bois_clair', .026)
        elif sorte == 'assaut':
            p([(-.66, -.09), (-.36, -.01), (-.36, .06), (-.66, .05)], 'noir')
            b(-.36, -.02, -.02, .07, 'gris_fonce', .026)
            p([(-.34, -.14), (-.28, -.14), (-.22, -.02), (-.29, -.02)], 'noir')
            p([(-.06, -.17), (.02, -.19), (-.08, -.02), (-.16, -.02)], 'gris')
            b(-.02, .26, -.01, .055, 'bois', .024)
            b(.26, .56, .015, .04, 'gris', .012)
        else:
            p([(-.76, -.10), (-.40, -.03), (-.33, -.10), (-.28, -.09), (-.26, .03), (-.76, .02)], 'bois_fonce')
            b(-.28, .22, -.03, .035, 'bois_fonce')
            b(-.28, .78, .035, .06, 'metal', .012)
            b(-.24, .06, .085, .135, 'noir', .026)
            plaque(face(-.24, .061, y - .026, y + .026, z + .085, z + .135, 'r'), .1, .9, .1, .9, 'verre_clair', .002)
    for i, sorte in enumerate(('precision', 'assaut', None, 'pompe')):
        z = 1.62 - i * .32
        for x in (-.50, .18):
            bloc(x - .02, x + .02, .06, .17, z - .075, z - .045, 'laiton', 'b')
        if sorte:
            arme(z, sorte)
        else:
            V = lambda h: (z + h - .30) / 1.54
            U = lambda x: (x + .93) / 1.86
            decal(f, [(U(-.66), V(-.09)), (U(-.36), V(-.03)), (U(.52), V(-.0)), (U(.52), V(.045)), (U(-.36), V(.06)), (U(-.66), V(.05))], 'gris_nuit', .004)
    # Réglette lumineuse, boîtes sur la tablette.
    bloc(-.50, .50, .04, .20, 1.84, 1.90, 'gris_fonce')
    bloc(-.45, .45, .06, .14, 1.825, 1.842, 'fenetre_chaude', 'u', neon=True)
    for x, w, h, c in ((-.70, .26, .16, 'tissu_kaki'), (-.36, .16, .10, 'rouge_fonce'), (-.16, .16, .10, 'rouge_fonce'), (.40, .34, .13, 'bois_clair')):
        bloc(x, x + w, -.16, .06, .40, .40 + h, c, 'd')
        plaque(face(x, x + w, -.16, 0, .40, .40 + h, 'f'), .25, .75, .35, .65, 'laiton', .003)
    fusion('ratelier_armes')
    exporter('ratelier_armes')


def _plein(v, n, c):
    from _outils import _dehors
    f = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return _dehors(clan.mesh('plein', v, f, c))


def caisse_munitions():
    debut()
    x, y, h = .42, .27, .58
    bloc(-x, x, -y, y, .05, h, 'tissu_kaki', 'u')
    for sx in (-.28, .28):
        bloc(sx - .06, sx + .06, -y, y, 0, .06, 'bois_fonce', 'u')
    rebord(x, y, h, .03, 'vert_fonce')
    creux(-x + .03, x - .03, -y + .03, y - .03, h - .10, h, 'gris_nuit')
    # Rangée de cartouches de laiton.
    for i in range(6):
        tour([(h - .10, .036), (h + .005, .036), (h + .055, .010)], 4, 'laiton', x=-.325 + i * .13, z=-.17, axe='z', bouts=False)
    bloc(-.36, .36, -.09, .0, h - .10, h - .02, 'laiton', 'd')
    # Couvercle entrouvert, posé de travers sur l'arrière.
    v0 = [(-x - .02, -.10, h + .115), (x + .02, -.10, h + .115), (x + .02, y + .02, h + .0), (-x - .02, y + .02, h + .0)]
    anneaux([v0, [(a, b + .02, c + .06) for a, b, c in v0]], 'vert_fonce')
    # Poignées, cornières, pochoir.
    for s in (1, -1):
        a, b = sorted((s * x, s * (x + .03)))
        bloc(a, b, -.10, .10, .36, .40, 'metal', 'l' if s > 0 else 'r')
        for yy in (-y, y - .06):
            a, b = sorted((s * (x - .06), s * (x + .010)))
            bloc(a, b, yy - .010, yy + .07, .05, h - .02, 'metal_fonce', 'ud' + ('l' if s > 0 else 'r'))
    q = face(-x, x, -y, y, .05, h, 'f')
    plaque(q, .22, .78, .34, .66, 'jaune', .004)
    texte(q, '7-62', .30, .70, .40, .60, 'noir', .008)
    fusion('caisse_munitions')
    exporter('caisse_munitions')


def bureau_chef():
    debut()
    # Le fauteuil est côté +Y ; la face décorée regarde la porte (-Y).
    for s in (1, -1):
        a, b = sorted((s * .38, s * .88))
        bloc(a, b, -.38, .38, .06, .74, 'bois_fonce', 'du')
        bloc(a + .03, b - .03, -.35, .35, 0, .06, 'noir', 'du')
        q = face(a, b, -.38, .38, .06, .74, 'f')
        plaque(q, .10, .90, .12, .88, 'bois', .005)
        q = face(a, b, -.38, .38, .06, .74, 'b')
        for v in (.05, .37, .69):
            plaque(q, .06, .94, v, v + .27, 'bois', .005)
            plaque(q, .38, .62, v + .12, v + .16, 'laiton', .010)
    bloc(-.38, .38, -.34, -.30, .20, .74, 'bois', 'dulr')
    bloc(-.95, .95, -.45, .45, .74, .82, 'bois_fonce')
    plaque(face(-.95, .95, -.45, .45, .74, .82, 'f'), .01, .99, .30, .55, 'laiton', .003)
    d = face(-.95, .95, -.45, .45, 0, .82, 'u')
    plaque(d, .28, .72, .42, .94, 'cuir', .004)
    plaque(d, .40, .56, .52, .80, 'blanc_sale', .008)
    # Lampe de banquier.
    bloc(-.78, -.54, -.12, .06, .82, .85, 'laiton', 'd', serre=.02)
    barre((-.66, -.03, .84), (-.66, -.03, 1.12), .025, .025, 'laiton')
    def tr(x, k):
        return [(x, -.03 - .10 * k, 1.09), (x, -.03 + .10 * k, 1.09), (x, -.03 + .05 * k, 1.19), (x, -.03 - .05 * k, 1.19)]
    anneaux([tr(-.84, .8), tr(-.80, 1), tr(-.52, 1), tr(-.48, .8)], 'laiton')
    plaque(((-.50, -.10, 1.09), (-.82, -.10, 1.09), (-.82, .04, 1.09), (-.50, .04, 1.09)), 0, 1, 0, 1, 'fenetre_chaude', .004, neon=True)
    bloc(-.80, -.52, -.09, .03, 1.075, 1.092, 'fenetre_chaude', 'u', neon=True)
    # Téléphone rouge.
    bloc(.52, .76, -.12, .10, .82, .90, 'rouge', 'd', serre=.03)
    bloc(.48, .80, -.04, .03, .92, .96, 'rouge', '')
    for x in (.48, .74):
        bloc(x, x + .06, -.05, .04, .89, .93, 'rouge', 'u')
    plaque(face(.55, .73, -.09, .07, 0, .90, 'u'), .25, .75, .02, .35, 'blanc', .004)
    # Liasses de billets, cendrier.
    for px, py, z, r in ((.12, -.26, .82, .2), (.27, -.24, .82, -.1), (.19, -.25, .875, .5)):
        o = garde(clan.box('liasse', (.13, .22, .055), (px, py, z), 'vert', rot_z=r))
        o2 = garde(clan.box('bande', (.134, .06, .058), (px, py, z), 'blanc_sale', rot_z=r))
    tour([(.82, .05), (.85, .06)], 6, 'verre_clair', x=-.28, z=-.26, axe='z')
    barre((-.28, -.26, .86), (-.20, -.30, .87), .014, .014, 'bois_clair')
    fusion('bureau_chef')
    exporter('bureau_chef', dos=True)


def classeur():
    debut()
    bloc(-.38, .38, -.08, .29, .04, 1.36, 'gris', 'd')
    bloc(-.34, .34, -.05, .26, 0, .05, 'noir', 'du')
    q = face(-.38, .38, -.08, .29, .04, 1.36, 'f')
    for i in range(4):
        v = .025 + i * .243
        if i == 2:
            continue
        plaque(q, .05, .95, v, v + .225, 'metal', .006)
        plaque(q, .36, .64, v + .12, v + .15, 'noir', .012)
        plaque(q, .40, .60, v + .165, v + .20, 'blanc_sale', .010)
    # Tiroir ouvert et dossiers.
    z = .04 + 1.32 * .511
    plaque(q, .05, .95, .511, .736, 'noir', .004)
    bloc(-.34, .34, -.27, -.08, z, z + .20, 'metal_fonce', 'bu')
    bloc(-.35, .35, -.295, -.27, z - .01, z + .285, 'metal', '')
    f = face(-.35, .35, -.295, 0, z, z + .285, 'f')
    plaque(f, .36, .64, .50, .60, 'noir', .006)
    for i, (h, c) in enumerate(((.27, 'tissu_beige'), (.25, 'tissu_beige'), (.28, 'rouge_fonce'), (.26, 'tissu_beige'))):
        y = -.255 + i * .044
        bloc(-.31, .31, y, y + .024, z + .10, z + h, c, 'd')
    # Pile de dossiers et boîte d'archives sur le dessus.
    bloc(-.30, .02, -.05, .25, 1.36, 1.41, 'tissu_beige', 'd')
    bloc(-.27, .0, -.03, .24, 1.41, 1.44, 'blanc_sale', 'd')
    bloc(.08, .32, -.05, .25, 1.36, 1.50, 'bois_clair', 'd')
    plaque(face(.08, .32, -.05, 0, 1.36, 1.50, 'f'), .25, .75, .3, .7, 'blanc_sale', .004)
    fusion('classeur')
    exporter('classeur')


def vitrine_bijoux():
    debut()
    # Socle noir à filets de laiton.
    bloc(-.90, .90, -.35, .35, 0, .08, 'noir', 'd')
    bloc(-.93, .93, -.38, .38, .08, .66, 'noir', 'd')
    q = face(-.93, .93, -.38, .38, .08, .66, 'f')
    for u in (.03, .355, .68):
        plaque(q, u, u + .29, .14, .84, 'laiton', .004)
        plaque(q, u + .008, u + .282, .17, .81, 'gris_nuit', .008)
    bloc(-.945, .945, -.395, .395, .62, .67, 'laiton', '')
    # Plateau éclairé, coussins et bijoux.
    plaque(face(-.90, .90, -.36, .36, 0, .672, 'u'), 0, 1, 0, 1, 'fenetre_froide', .002, neon=True)
    for x, c in ((-.60, 'rouge_fonce'), (0, 'bleu_fonce'), (.60, 'rouge_fonce')):
        bloc(x - .22, x + .22, -.26, .20, .674, .74, c, 'd', serre=.04)
        a = x
        for t in range(6):
            u, w = math.radians(200 + t * 28), math.radians(200 + (t + 1) * 28)
            P = lambda t, r: (a + r * math.cos(t), .02 + r * math.sin(t), .746)
            garde(clan.mesh('collier', [P(u, .11), P(u, .14), P(w, .14), P(w, .11)], [(0, 1, 2, 3)], 'laiton'))
        tour([(.745, .034), (.785, .040), (.80, .022)], 5, 'neon_or', x=x, z=-.115, axe='z', neon=True)
    # Cage de verre : arêtes de laiton, dessus incliné vers le client, vitre en reflets seulement.
    zf, zb = .92, 1.08
    c = {(sx, sy): (sx * .92, sy * .37, zf if sy < 0 else zb) for sx in (-1, 1) for sy in (-1, 1)}
    for k, p in c.items():
        barre((p[0], p[1], .66), p, .025, .025, 'laiton', bouts=False)
    for a, b in (((-1, -1), (1, -1)), ((-1, 1), (1, 1)), ((-1, -1), (-1, 1)), ((1, -1), (1, 1))):
        barre(c[a], c[b], .03, .03, 'laiton')
    bloc(-.92, .92, .355, .37, .67, 1.07, 'noir', 'd')
    dessus = (c[(-1, -1)], c[(1, -1)], c[(1, 1)], c[(-1, 1)])
    for u in (.12, .20, .66):
        decal(dessus, [(u, .02), (u + .035, .02), (u + .135, .98), (u + .10, .98)], 'verre_clair', .002)
    # Impact dans la vitrine, réparé au ruban adhésif.
    decal(dessus, [(.40, .42), (.56, .36), (.57, .44), (.41, .50)], 'tissu_beige', .006)
    decal(dessus, [(.45, .28), (.49, .28), (.51, .60), (.47, .60)], 'tissu_beige', .008)
    fusion('vitrine_bijoux')
    clan.empty('neon', (0, 0, .80))
    exporter('vitrine_bijoux')


def paille(x, y, z, n, rnd, rx, ry):
    """Brins qui dépassent."""
    for i in range(n):
        a = rnd.uniform(0, math.pi)
        px, py = x + rnd.uniform(-rx, rx), y + rnd.uniform(-ry, ry)
        d = Vector((math.cos(a), math.sin(a), 0)) * .09
        e = Vector((-d.y, d.x, 0)) * .16
        p = Vector((px, py, z))
        garde(clan.mesh('brin', [tuple(p - d - e), tuple(p - d + e + Vector((0, 0, .01))), tuple(p + d + Vector((0, 0, .05)))], [(0, 2, 1)] if (e.cross(d)).z > 0 else [(0, 1, 2)], 'jaune' if i % 3 else 'laiton'))


def caisse_contrebande():
    debut()
    rnd = random.Random(4)
    x, y, h = .87, .42, .84
    bloc(-x, x, -y, y, .10, h, 'bois', 'u')
    for sx in (-.58, 0, .58):
        bloc(sx - .07, sx + .07, -y, y, 0, .10, 'bois_fonce', 'u')
    rebord(x, y, h, .045, 'bois_clair')
    creux(-x + .045, x - .045, -y + .045, y - .045, .62, h, 'bois_fonce', 'laiton')
    # Paille, bouteilles et colis plats.
    paille(0, 0, .625, 14, rnd, .70, .28)
    for px in (-.58, -.38):
        tour([(-.26, .055), (.02, .055), (.10, .020), (.20, .020)], 6, 'vert_fonce', x=px, z=.70)
        tour([(.17, .024), (.21, .024)], 5, 'rouge', x=px, z=.70)
    for px, py, z in ((.18, -.10, .63), (.52, -.08, .63), (.34, -.09, .73)):
        bloc(px - .14, px + .14, py - .20, py + .20, z, z + .10, 'tissu_beige', 'd')
        plaque(face(px - .14, px + .14, py - .20, py + .20, z, z + .10, 'u'), .42, .58, 0, 1, 'bleu_fonce', .003)
    # Planches, cerclages de métal, marque au pochoir.
    for s in 'fb':
        q = face(-x, x, -y, y, .10, h, s)
        for v in (.34, .67):
            plaque(q, 0, 1, v - .012, v + .012, 'bois_fonce', .003)
        for u in (.16, .84):
            plaque(q, u - .025, u + .025, 0, 1, 'metal_fonce', .007)
        plaque(q, .36, .64, .38, .63, 'bois_clair', .004)
        texte(q, 'K-9', .42, .58, .41, .60, 'noir', .008)
    for s in 'lr':
        q = face(-x, x, -y, y, .10, h, s)
        for v in (.34, .67):
            plaque(q, 0, 1, v - .012, v + .012, 'bois_fonce', .003)
        plaque(q, .32, .68, .72, .82, 'noir', .006)
    for sx in (-1, 1):
        for sy in (-1, 1):
            a, b = sorted((sx * (x - .07), sx * (x + .015)))
            c, d = sorted((sy * (y - .07), sy * (y + .015)))
            bloc(a, b, c, d, .08, h - .004, 'bois_fonce', 'du')
    fusion('caisse_contrebande')
    # Couvercle.
    z = h + .004
    bloc(-.89, .89, -.44, .44, z, z + .10, 'bois_clair')
    t = face(-.89, .89, -.44, .44, z, z + .10, 'u')
    for v in (.25, .5, .75):
        plaque(t, 0, 1, v - .010, v + .010, 'bois_fonce', .003)
    for u in (.16, .84):
        bloc(-.89 + (u - .025) * 1.78, -.89 + (u + .025) * 1.78, -.448, .448, z - .0, z + .112, 'metal_fonce', 'd')
    # Brins coincés sous le bord avant.
    for px in (-.35, -.05, .22, .60):
        garde(clan.mesh('brin', [(px, -.441, z + .002), (px + .05, -.441, z + .002), (px + .06 * (1 if px < 0 else -1), -.449, z - .13)], [(0, 2, 1)], 'jaune'))
    fusion('couvercle', (0, .44, z))
    ouvert('caisse_contrebande', {'couvercle': -100})
    exporter('caisse_contrebande')


def caisse_fonds():
    debut()
    x, y, h = .42, .32, .60
    bloc(-x, x, -y, y, .04, h, 'metal', 'u')
    bloc(-x + .03, x - .03, -y + .03, y - .03, 0, .04, 'noir', 'u')
    rebord(x, y, h, .035, 'acier')
    creux(-x + .035, x - .035, -y + .035, y - .035, .40, h, 'gris_nuit')
    # Liasses rangées, sac scellé.
    for i in range(3):
        for j in range(2):
            px, py = -.355 + i * .145, -.25 + j * .24
            bloc(px, px + .13, py, py + .22, .40, .52 if (i + j) % 2 else .56, 'vert', 'd')
            top = .52 if (i + j) % 2 else .56
            plaque(face(px, px + .13, py, py + .22, .40, top, 'u'), 0, 1, .36, .64, 'blanc_sale', .003)
    bloc(.10, .36, -.22, .22, .40, .57, 'tissu_beige', 'd', serre=.06)
    plaque(face(.16, .30, -.16, .16, 0, .57, 'u'), .2, .8, .3, .7, 'laiton', .003)
    # Nervures, cornières claires, bande de laiton.
    for s in 'fblr':
        q = face(-x, x, -y, y, .04, h, s)
        plaque(q, 0, 1, .34, .50, 'laiton', .004)
        plaque(q, 0, 1, .06, .12, 'metal_fonce', .006)
    for sx in (-1, 1):
        for sy in (-1, 1):
            a, b = sorted((sx * (x - .05), sx * (x + .012)))
            c, d = sorted((sy * (y - .05), sy * (y + .012)))
            bloc(a, b, c, d, .03, h - .004, 'acier', 'du')
        a, b = sorted((sx * x, sx * (x + .028)))
        bloc(a, b, -.12, .12, .42, .46, 'noir', 'l' if sx > 0 else 'r')
    fusion('caisse_fonds')
    z = h + .004
    def r(k, zz):
        return [(-k, -k + .10, zz), (k, -k + .10, zz), (k, k - .10, zz), (-k, k - .10, zz)]
    anneaux([r(.435, z), r(.435, z + .12), r(.385, z + .17)], 'metal')
    bloc(-.10, .10, -.10, .10, z + .165, z + .185, 'metal_fonce', 'd')
    for px in (-.24, .24):
        bloc(px - .045, px + .045, -.355, -.330, z - .09, z + .07, 'acier', 'b')
        bloc(px - .018, px + .018, -.362, -.354, z - .05, z, 'noir', 'b')
    fusion('couvercle', (0, .335, z))
    ouvert('caisse_fonds', {'couvercle': -100})
    exporter('caisse_fonds')


def colis():
    debut()
    x, y, h = .295, .195, .37
    bloc(-x, x, -y, y, 0, h, 'tissu_beige', 'd')
    # Croix de ruban et nœud.
    for s, w in (('f', .06), ('b', .06), ('u', .06)):
        plaque(face(-x, x, -y, y, 0, h, s), .5 - w, .5 + w, 0, 1, 'rouge_fonce', .004)
    for s in 'lru':
        q = face(-x, x, -y, y, 0, h, s)
        plaque(q, *((0, 1, .41, .59) if s == 'u' else (.41, .59, 0, 1)), 'rouge_fonce', .005)
    for s in (1, -1):
        a = [(0, -.03, h + .006), (0, .03, h + .006)]
        b = [(s * .10, -.05, h + .03), (s * .10, .05, h + .03)]
        v = [a[0], b[0], b[1], a[1]] if s > 0 else [a[1], b[1], b[0], a[0]]
        garde(clan.mesh('noeud', v + v, [(0, 1, 2, 3), (7, 6, 5, 4)], 'rouge'))
    # Étiquette, coin froissé.
    q = face(-x, x, -y, y, 0, h, 'u')
    plaque(q, .64, .92, .66, .92, 'blanc_sale', .005)
    plaque(q, .67, .86, .77, .81, 'noir', .008)
    q = face(-x, x, -y, y, 0, h, 'f')
    decal(q, [(.0, .0), (.16, 0), (.10, .16), (0, .24)], 'cuir', .004)
    fusion('colis')
    exporter('colis')


def chien():
    debut()
    B = 'bois_fonce'
    def coupe(a, x, z0, z1):
        m = (z0 + z1) / 2
        return [(-x * .6, -a, z0), (x * .6, -a, z0), (x, -a, m), (x * .6, -a, z1), (-x * .6, -a, z1), (-x, -a, m)]
    # Corps : poitrail profond, taille fine. Avant = tête.
    anneaux([coupe(-.31, .085, .34, .50), coupe(-.20, .125, .31, .52), coupe(.02, .11, .31, .50), coupe(.17, .14, .25, .53), coupe(.25, .085, .32, .54)], B)
    # Cou, collier, tête, museau.
    anneaux([coupe(.17, .075, .40, .55), coupe(.29, .062, .49, .62)], B)
    anneaux([coupe(.205, .086, .415, .595), coupe(.245, .084, .445, .620)], 'rouge')
    anneaux([coupe(.23, .066, .49, .62), coupe(.29, .075, .475, .63), coupe(.37, .060, .48, .60)], B)
    anneaux([coupe(.36, .042, .48, .56), coupe(.47, .032, .485, .535)], 'cuir')
    bloc(-.018, .018, -.480, -.465, .515, .540, 'noir', 'b')
    # Oreilles pointues, yeux.
    for s in (1, -1):
        a = [(s * .02, -.29, .61), (s * .07, -.28, .60), (s * .045, -.25, .60)]
        garde(_plein_cone(a, (s * .055, -.285, .648 + .01), 'noir'))
        plaque(face(s * .036 - .011, s * .036 + .011, -.372, 0, .565, .585, 'f'), 0, 1, 0, 1, 'laiton', .002)
    # Queue levée.
    anneaux([[(-.022, .29, .45), (.022, .29, .45), (.022, .30, .50), (-.022, .30, .50)], [(-.016, .39, .52), (.016, .39, .52), (.016, .37, .555), (-.016, .37, .555)],
             [(-.006, .43, .61), (.006, .43, .61), (.006, .42, .62), (-.006, .42, .62)]], B)
    fusion('chien')

    def pattes(nom, a, z, plie):
        for s in (1, -1):
            x = s * .092
            def c(aa, zz, l, p):
                return [(x - l, -aa - p, zz), (x + l, -aa - p, zz), (x + l, -aa + p, zz), (x - l, -aa + p, zz)]
            anneaux([c(a, z + .05, .034, .055), c(a - plie, .20, .024, .028), c(a + plie * .1, .045, .020, .022)], B)
            bloc(x - .026, x + .026, -a - .055, -a + .028, 0, .048, 'cuir', 'd')
        fusion(nom, (0, -a, z))
    pattes('pattes_av', .17, .36, .012)
    pattes('pattes_ar', -.25, .40, .045)
    ouvert('chien', {'pattes_av': 25, 'pattes_ar': -25})
    exporter('chien')


def _plein_cone(base, pointe, c):
    from _outils import _dehors
    return _dehors(clan.mesh('cone', [*base, pointe], [(0, 1, 2), (0, 1, 3), (1, 2, 3), (2, 0, 3)], c))


for f in (ratelier_armes, caisse_munitions, bureau_chef, classeur, vitrine_bijoux, caisse_contrebande, caisse_fonds, colis, chien):
    f()
