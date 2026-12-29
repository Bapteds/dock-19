"""Gros coups : mur de petits coffres de la banque, trois lots de la vente aux enchères dans la vitrine d'art."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *
from _meubles import vitrine


def banque_casiers():
    debut()
    x, av, ar, z0, z1 = .5, -.33, .40, .10, 1.50
    bloc(-x, x, av + .05, ar, 0, z0, 'gris_nuit', 'udb')
    # Coque d'acier, filet de laiton en haut et en bas : il file d'un casier à l'autre.
    bloc(-x, x, av, ar, z0, 1.54, 'metal_fonce', 'fd')
    bloc(-x, x, av - .02, ar, 1.54, 1.60, 'gris', 'd')
    plaque(face(-x, x, av - .02, ar, 1.54, 1.60, 'f'), 0, 1, .2, .8, 'laiton', .004)
    plaque(face(-x, x, av - .02, ar, 1.54, 1.60, 'u'), 0, 1, .05, .14, 'laiton', .004)
    # Grille de 4 sur 6 ; le grand casier prend deux colonnes et deux rangs, à hauteur de main.
    w, h = 2 * x / 4, (z1 - z0) / 6
    gx0, gx1, gz0, gz1 = -w, w, z0 + 3 * h, z0 + 5 * h
    f = ((-x, av, z0), (x, av, z0), (x, av, 1.54), (-x, av, 1.54))
    H = 1.54 - z0
    for u0, u1, v0, v1 in ((0, .25, 0, 1), (.75, 1, 0, 1), (.25, .75, 0, (gz0 - z0) / H), (.25, .75, (gz1 - z0) / H, 1)):
        plaque(f, u0, u1, v0, v1, 'gris_nuit', 0)
    for i in range(4):
        for j in range(6):
            if i in (1, 2) and j in (3, 4):
                continue
            a, b = -x + i * w + .012, z0 + j * h + .014
            bloc(a, a + w - .024, av - .022, av, b, b + h - .022, 'acier' if (i + j) % 2 else 'gris_clair', 'bd' if j else 'bdlr')
            c = a + w * .5 - .012
            plaque(((c - .03, av - .022, b + .05), (c + .03, av - .022, b + .05), (c + .03, av - .022, b + .13), (c - .03, av - .022, b + .13)), 0, 1, 0, 1, 'laiton', .004)
    # Cavité doublée de velours : rouge et vide une fois le plateau pris.
    c0, c1, d0, d1, fond = gx0 + .012, gx1 - .012, gz0 + .012, gz1 - .008, .12
    q = lambda *p, col: garde(clan.mesh('creux', list(p), [(0, 1, 2, 3)], col))
    q((c0, av, d0), (c1, av, d0), (c1, fond, d0), (c0, fond, d0), col='rouge_fonce')
    q((c0, fond, d0), (c1, fond, d0), (c1, fond, d1), (c0, fond, d1), col='noir')
    q((c0, av, d0), (c0, fond, d0), (c0, fond, d1), (c0, av, d1), col='gris_nuit')
    q((c1, fond, d0), (c1, av, d0), (c1, av, d1), (c1, fond, d1), col='gris_nuit')
    q((c0, fond, d1), (c1, fond, d1), (c1, av, d1), (c0, av, d1), col='gris_nuit')
    fusion('banque_casiers')
    # Plateau : liasses, lingots, collier. Tout près du bord, pour se voir d'en haut.
    y0, y1 = av + .015, av + .33
    bloc(c0 + .02, c1 - .02, y0, y1, d0 + .004, d0 + .05, 'laiton', 'db')
    t = d0 + .05
    for k in range(3):
        a = c0 + .04 + k * .072
        b = bloc(a, a + .062, y0 + .02, y0 + .17, t, t + (.07, .11, .05)[k], 'vert', 'db')
        plaque(face(a, a + .062, y0 + .02, y0 + .17, t, t + (.07, .11, .05)[k], 'u'), 0, 1, .38, .62, 'blanc', .003)
        plaque(face(a, a + .062, y0 + .02, y0 + .17, t, t + (.07, .11, .05)[k], 'f'), .36, .64, 0, 1, 'blanc', .003)
    for a, z in ((c1 - .21, t), (c1 - .12, t), (c1 - .165, t + .05)):
        bloc(a, a + .08, y0 + .02, y0 + .17, z, z + .05, 'neon_or', 'db', serre=.012)
    for k in range(4):
        a = c0 + .07 + k * .11
        bloc(a - .022, a + .022, y0 + .22, y0 + .265, t, t + .05, ('rouge', 'blanc', 'petrole', 'blanc')[k], 'db', serre=.012)
    fusion('objet', (0, y0, d0))
    # Grand casier : cadre de laiton, poignée, serrure ronde ; charnière à gauche.
    p0, p1 = av - .055, av - .003
    a, b, c, d = gx0 + .008, gx1 - .008, gz0 + .010, gz1 - .006
    bloc(a, b, p0, p1, c, d, 'gris_fonce')
    q = face(a, b, p0, p1, c, d, 'f')
    plaque(q, .04, .96, .04, .96, 'laiton', .002)
    plaque(q, .075, .925, .075, .925, 'acier', .004)
    plaque(q, .14, .86, .66, .84, 'gris_nuit', .007)
    plaque(q, .18, .60, .71, .79, 'blanc_sale', .010)
    rond(b - .15, c + .16, .065, p0 - .008, 'laiton', 8)
    rond(b - .15, c + .16, .035, p0 - .012, 'noir', 6)
    bloc(a + .07, a + .10, p0 - .035, p0, c + .08, c + .24, 'laiton', 'b')
    plaque(face(a, b, p0, p1, c, d, 'b'), .10, .90, .10, .90, 'gris_clair', .002)
    fusion('porte', (a, p1, 0))
    livrer_coffre('banque_casiers')


def livrer_coffre(nom, points=()):
    """Pièces déjà fondues, chacune à sa place : taille exacte puis export."""
    for p, xyz in points:
        clan.empty(p, xyz)
    recaler(nom)
    clan.export(nom)


def lot(nom, velours, dessin):
    debut()
    vitrine(velours)
    fusion(nom)
    dessin()
    fusion('objet', (0, 0, .895))
    livrer_coffre(nom, [('neon', (0, 0, 1.55))])


def vitrine_art_vase():
    def vase():
        n = 9
        r = lambda k, z: ovale(0, 0, k, k, z, n)
        # Pied, panse, col évasé : bandes bleues et blanches, filets d'or.
        bandes([r(.085, .895), r(.075, .93)], 'neon_or')
        bandes([r(.075, .93), r(.155, 1.06)], 'bleu')
        bandes([r(.155, 1.06), r(.185, 1.17), r(.165, 1.28)], 'blanc')
        bandes([r(.165, 1.28), r(.075, 1.37)], 'bleu')
        bandes([r(.075, 1.37), r(.065, 1.44)], 'blanc')
        bandes([r(.065, 1.44), r(.125, 1.52)], 'bleu')
        bandes([r(.125, 1.52), r(.095, 1.522), r(.05, 1.46)], 'neon_or', 'noir')
        # Fleurs peintes tout autour de la panse.
        for i in range(n):
            a = 2 * math.pi * i / n
            c, s = math.cos(a), math.sin(a)
            k = .197 * math.cos(math.pi / n)
            p, u = Vector((c * k, s * k, 1.165)), Vector((-s, c, 0)) * .046
            haut, dedans = Vector((0, 0, .06)), Vector((c, s, 0))
            garde(clan.mesh('fleur', [tuple(p - haut - dedans * .010), tuple(p + u), tuple(p + haut - dedans * .008), tuple(p - u)], [(0, 1, 2, 3)], 'bleu'))
    lot('vitrine_art_vase', 'bleu_fonce', vase)


def vitrine_art_bronze():
    def cheval():
        c = 'rouille'
        # Terrasse de marbre noir, plaque dorée devant et derrière.
        bloc(-.19, .13, -.11, .11, .895, .965, 'noir', 'd', serre=.012)
        for s in 'fb':
            plaque(face(-.19, .13, -.11, .11, .895, .965, s), .3, .7, .25, .75, 'neon_or', .004)
        avant = set(bpy.context.scene.objects)

        def coupe(px, pz, ang, la, ha):
            """Section du corps : quatre points autour d'un axe incliné de `ang` dans le plan XZ."""
            s, k = math.sin(math.radians(ang)), math.cos(math.radians(ang))
            return [(px - s * u * -1, y, pz + k * u) for y, u in ((0, -ha), (la, 0), (0, ha), (-la, 0))]
        # Corps cabré : croupe, ventre, poitrail, encolure, tête ; un seul volume.
        anneaux([coupe(-.13, 1.13, -60, .035, .045), coupe(-.085, 1.17, -50, .062, .075), coupe(.0, 1.25, -42, .055, .062), coupe(.065, 1.33, -48, .058, .075),
                 coupe(.095, 1.42, -75, .036, .055), coupe(.115, 1.51, -70, .026, .040)], c)
        anneaux([coupe(.085, 1.535, 10, .028, .036), coupe(.15, 1.50, 28, .024, .030), coupe(.205, 1.455, 35, .016, .020)], c)
        # Crinière et queue plus claires, oreilles.
        for q in ([(.045, 0, 1.37), (.005, 0, 1.42), (.055, 0, 1.56), (.095, 0, 1.58)], [(-.14, 0, 1.17), (-.21, 0, 1.12), (-.20, 0, .985), (-.155, 0, 1.06)]):
            for s in (-1, 1):
                v = [(a, s * .012, z) for a, _, z in q]
                garde(clan.mesh('crin', v, [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], 'laiton'))
        # Jambes : arrière plantées, avant repliées.
        for s in (-1, 1):
            y = s * .040
            for p, q, e in (((-.10, y, 1.15), (-.045, y, 1.06), .050), ((-.045, y, 1.07), (-.085, y, .96), .032),
                            ((.075, y, 1.31), (.17, y, 1.32 + s * .02), .036), ((.165, y, 1.33 + s * .02), (.165, y, 1.21 + s * .02), .026)):
                barre(p, q, e, e, c, vers=(0, 1, 0), bouts=False)
        # Un cran plus grand et plus épais que nature : il se lit de loin, derrière les montants.
        for o in set(bpy.context.scene.objects) - avant:
            o.data.transform(Matrix.Translation((-.03, 0, .955)) @ Matrix.Diagonal((1.28, 1.55, 1.10, 1)) @ Matrix.Translation((0, 0, -.955)))
    lot('vitrine_art_bronze', 'vert_fonce', cheval)


def vitrine_art_horloge():
    def horloge():
        # Caisse en pupitre : les deux cadrans regardent vers le haut, la caméra les lit de chaque côté.
        bloc(-.21, .21, -.17, .17, .895, .935, 'bois_fonce', 'd')
        bloc(-.19, .19, -.15, .15, .935, .96, 'neon_or', 'd')
        x, y0, y1, z0, z1 = .16, .135, .045, .96, 1.40
        anneaux([[(-x, -y0, z0), (x, -y0, z0), (x, y0, z0), (-x, y0, z0)], [(-x, -y1, z1), (x, -y1, z1), (x, y1, z1), (-x, y1, z1)]], 'bois')
        bloc(-.18, .18, -.06, .06, z1, 1.43, 'neon_or', 'd')
        bloc(-.10, .10, -.045, .045, 1.43, 1.50, 'bois_fonce', 'd', serre=.03)
        tour([(1.50, .035), (1.54, .045), (1.585, .012)], 6, 'neon_or', axe='z')
        L = math.hypot(z1 - z0, y0 - y1)
        for s in (-1, 1):
            # Repère du panneau incliné : u vers la droite de qui le regarde, v vers le haut, n vers lui.
            u, v = Vector((-s, 0, 0)), Vector((0, -s * (y0 - y1), z1 - z0)) / L
            n, o = u.cross(v), Vector((0, s * y0, z0))
            pt = lambda a, b, d: tuple(o + u * a + v * b + n * d)
            rd = lambda b, r, d, col, k: garde(clan.mesh('cadran', [pt(r * math.cos(2 * math.pi * i / k), b + r * math.sin(2 * math.pi * i / k), d) for i in range(k)], [tuple(range(k))], col))
            rd(.285, .145, .006, 'neon_or', 12)
            rd(.285, .120, .011, 'blanc', 12)
            for i in range(4):
                a = math.pi / 2 * i
                ca, sa = math.cos(a), math.sin(a)
                garde(clan.mesh('heure', [pt(ca * p - sa * q, .285 + sa * p + ca * q, .014) for p, q in ((.085, -.009), (.110, -.009), (.110, .009), (.085, .009))], [(0, 1, 2, 3)], 'gris_nuit'))
            for deg, l, w in ((150, .062, .014), (65, .090, .010)):
                ca, sa = math.cos(math.radians(deg)), math.sin(math.radians(deg))
                garde(clan.mesh('aiguille', [pt(ca * p - sa * q, .285 + sa * p + ca * q, .017) for p, q in ((-.02, 0), (0, -w), (l, 0), (0, w))], [(0, 1, 2, 3)], 'noir'))
            # Balancier dans sa fenêtre.
            garde(clan.mesh('fenetre', [pt(a, b, .006) for a, b in ((-.055, .025), (.055, .025), (.055, .125), (-.055, .125))], [(0, 1, 2, 3)], 'noir'))
            rd(.070, .032, .010, 'neon_or', 7)
    lot('vitrine_art_horloge', 'violet', horloge)


tout((banque_casiers, vitrine_art_vase, vitrine_art_bronze, vitrine_art_horloge))
