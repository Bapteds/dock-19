"""Butin et police : coffre-fort, caisse, sac, barrage. Charnières à l'origine de `porte` et `couvercle`."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *


def ouvert(nom, piece, axe, angle):
    """Aperçu de contrôle, pièce mobile ouverte, puis remise en place."""
    obj = bpy.data.objects[piece]
    setattr(obj.rotation_euler, axe, math.radians(angle))
    clan.preview(nom, suffix='_ouvert')
    setattr(obj.rotation_euler, axe, 0)
    bpy.context.view_layer.update()


def creux(x0, x1, y0, y1, z0, z1, couleur, cotes):
    """Parois intérieures d'une cavité : faces de la boîte tournées vers l'intérieur."""
    for c in cotes:
        if c == 'd':
            plaque(face(x0, x1, y0, y1, 0, z0, 'u'), 0, 1, 0, 1, couleur, 0)
            continue
        a, b, h, g = {'f': face(x0, x1, y0, y1, z0, z1, 'f'), 'b': face(x0, x1, y0, y1, z0, z1, 'b'), 'l': face(x0, x1, y0, y1, z0, z1, 'l'),
                      'r': face(x0, x1, y0, y1, z0, z1, 'r'), 'u': face(x0, x1, y0, y1, z0, z1, 'u')}[c]
        plaque((b, a, g, h), 0, 1, 0, 1, couleur, 0)


def coffre_fort():
    debut()
    x, av, ar = .39, -.29, .40
    # Coque : devant ouvert, cavité visible une fois la porte ouverte.
    for sx in (-.30, .30):
        for sy in (-.20, .31):
            bloc(sx - .07, sx + .07, sy - .07, sy + .07, 0, .06, 'noir', 'ud')
    bloc(-x, x, av, ar, .05, 1.0, 'metal_fonce', 'f')
    f = face(-x, x, av, ar, .05, 1.0, 'f')
    for u0, u1, v0, v1 in ((0, .11, 0, 1), (.89, 1, 0, 1), (.11, .89, 0, .09), (.11, .89, .91, 1)):
        plaque(f, u0, u1, v0, v1, 'gris', 0)
    c0, c1 = -x + .11 * 2 * x, -x + .89 * 2 * x
    z0, z1 = .05 + .09 * .95, .05 + .91 * .95
    creux(c0, c1, av, .30, z0, z1, 'gris_nuit', 'blrud')
    # Contenu : liasses, lingots, étagère.
    bloc(c0, c1, -.20, .30, .52, .55, 'gris_clair', 'lrb')
    for i, (px, h) in enumerate(((-.26, .12), (-.12, .20), (.02, .08))):
        bloc(px, px + .12, -.16, .10, z0, z0 + h, 'vert', 'db')
        plaque(face(px, px + .12, -.16, .10, z0, z0 + h, 'f'), .35, .65, 0, 1, 'blanc_sale', .004)
        plaque(face(px, px + .12, -.16, .10, z0, z0 + h, 'u'), .35, .65, 0, 1, 'blanc_sale', .004)
    for i, (px, pz) in enumerate(((-.24, .55), (-.12, .55), (-.18, .61))):
        bloc(px, px + .10, -.17, .05, pz, pz + .06, 'jaune', 'db', serre=.012)
    bloc(.05, .24, -.15, .10, .55, .64, 'rouge_fonce', 'db')
    d = face(-x, x, av, ar, .05, 1.0, 'u')
    plaque(d, .06, .94, .06, .94, 'gris', .004)
    fusion('coffre_fort')
    # Porte : plaquée devant le cadre, charnière à gauche, sur l'arête arrière de la porte.
    p0, p1 = av - .065, av - .002
    porte = bloc(-x, x, p0, p1, .06, .99, 'gris_fonce')
    q = face(-x, x, p0, p1, .06, .99, 'f')
    plaque(q, .07, .93, .06, .94, 'gris', .003)
    plaque(q, .10, .90, .085, .915, 'metal_fonce', .006)
    b = face(-x, x, p0, p1, .06, .99, 'b')
    plaque(b, .14, .86, .12, .88, 'gris', .001)
    for v in (.25, .5, .75):
        plaque(b, .04, .12, v - .03, v + .03, 'acier', .001)
    for z in (.18, .78):
        tour([(z, .020), (z + .11, .020)], 6, 'acier', x=-x, z=p0 + .012, axe='z')
    # Volant à trois branches et cadran.
    y = -p0
    tour([(y, .035), (y + .055, .030)], 8, 'acier', x=.08, z=.50)
    for i in range(3):
        t = math.pi / 2 + i * 2 * math.pi / 3
        barre((.08, -(y + .040), .50), (.08 + .15 * math.cos(t), -(y + .040), .50 + .15 * math.sin(t)), .026, .024, 'laiton', vers=(0, 1, 0))
    tour([(y, .065), (y + .025, .055)], 10, 'noir', x=.08, z=.76)
    plaque(face(.05, .11, p0 - .025, 0, .73, .79, 'f'), .4, .6, .3, 1.2, 'blanc', .002)
    plaque(q, .16, .42, .80, .86, 'laiton', .009)
    fusion('porte', (-x, p1, 0))
    ouvert('coffre_fort', 'porte', 'z', -110)
    exporter('coffre_fort')


def caisse_butin():
    debut()
    x, y, h = .43, .33, .56
    ep = .035
    bloc(-x, x, -y, y, .04, h, 'bois', 'u')
    for sx in (-.30, .30):
        bloc(sx - .05, sx + .05, -y, y, 0, .05, 'bois_fonce', 'u')
    # Rebord et cavité.
    u = face(-x, x, -y, y, 0, h, 'u')
    for a, b, c, d in ((0, 1, 0, .055), (0, 1, .945, 1), (0, .04, .055, .945), (.96, 1, .055, .945)):
        plaque(u, a, b, c, d, 'bois_clair', 0)
    i0, i1, j0, j1 = -x + .04 * 2 * x, -x + .96 * 2 * x, -y + .055 * 2 * y, -y + .945 * 2 * y
    creux(i0, i1, j0, j1, .30, h, 'bois_fonce', 'fblr')
    plaque(face(i0, i1, j0, j1, 0, .30, 'u'), 0, 1, 0, 1, 'tissu_beige', 0)
    # Contenu : liasses, boîte de munitions, bocal.
    for px, py, r in ((-.30, -.14, .2), (-.14, -.10, -.15), (-.26, .10, -.3)):
        o = garde(clan.box('liasse', (.13, .20, .08), (px, py, .30), 'vert', rot_z=r))
        peindre(o, 'blanc_sale', lambda c, n: abs(n.x) > .9)
    bloc(.04, .22, -.20, -.02, .30, .42, 'rouge', 'd')
    bloc(.26, .37, -.18, .06, .30, .38, 'tissu_kaki', 'd')
    bloc(.02, .34, .08, .22, .30, .36, 'acier', 'd')
    # Planches, montants et cornières.
    for s in 'fb':
        q = face(-x, x, -y, y, .04, h, s)
        for v in (.33, .66):
            plaque(q, 0, 1, v - .015, v + .015, 'bois_fonce', .003)
        plaque(q, .30, .70, .40, .60, 'jaune', .006)
        texte(q, 'X-7', .40, .60, .43, .57, 'noir', .010)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx, by = sorted((sx * (x - .07), sx * (x + .012))), sorted((sy * (y - .07), sy * (y + .012)))
            bloc(*bx, *by, .03, h - .004, 'metal_fonce', 'du')
        q = face(-x, x, -y, y, .04, h, 'r' if sx > 0 else 'l')
        plaque(q, .30, .70, .58, .70, 'noir', .004)
    fusion('caisse_butin')
    # Couvercle : charnière sur son arête arrière basse.
    z = h + .004
    bloc(-.45, .45, -.345, .345, z, z + .10, 'bois_clair')
    t = face(-.45, .45, -.345, .345, z, z + .10, 'u')
    for v in (.25, .5, .75):
        plaque(t, 0, 1, v - .012, v + .012, 'bois_fonce', .003)
    for u0 in (.10, .78):
        bloc(-.45 + u0 * .9, -.45 + (u0 + .12) * .9, -.357, .353, z + .012, z + .114, 'metal_fonce', 'd')
    bloc(-.05, .05, -.375, -.345, z - .05, z + .06, 'laiton', 'b')
    fusion('couvercle', (0, .345, z))
    ouvert('caisse_butin', 'couvercle', 'x', -105)
    exporter('caisse_butin')


def sac_butin():
    debut()
    def coupe(x, r, bas=0.0):
        pts = [(-.10, 0), (.10, 0), (.165, .06), (.165, .17), (.10, .255), (-.10, .255), (-.165, .17), (-.165, .06)]
        return [(x, y * r, bas + z * r) for y, z in pts]
    s = anneaux([coupe(-.295, .70, .03), coupe(-.25, .97), coupe(0, 1.0), coupe(.25, .97), coupe(.295, .70, .03)], 'tissu_kaki')
    peindre(s, 'noir', lambda c, n: abs(n.x) > .5)
    # Fermeture entrouverte, liasses qui dépassent.
    bloc(-.23, .23, -.018, .018, .245, .262, 'noir', 'd')
    decal(face(-.12, .14, -.06, .06, 0, .256, 'u'), [(0, .5), (.25, .05), (.75, .05), (1, .5), (.75, .95), (.25, .95)], 'noir', .008)
    for x, y, r, h in ((-.05, -.01, .3, .31), (.03, .012, -.25, .33), (.09, -.005, .5, .30)):
        o = garde(clan.box('liasse', (.055, .045, h - .20), (x, y, .20), 'vert', rot_z=r))
        o.rotation_euler.x = r * .4
        peindre(o, 'blanc_sale', lambda c, n: n.z > .9)
    # Sangles et poignées.
    for x in (-.15, .16):
        r = 1.03
        c = [(y * r, z * r + .002) for y, z in ((.10, 0), (.165, .06), (.165, .17), (.10, .255))]
        for s in (1, -1):
            for (ya, za), (yb, zb) in zip(c[1:], c[2:]):
                q = ((x - .02, s * ya, za), (x + .02, s * ya, za), (x + .02, s * yb, zb), (x - .02, s * yb, zb))
                plaque(q if s < 0 else (q[1], q[0], q[3], q[2]), 0, 1, 0, 1, 'cuir', .002)
    for s in (1, -1):
        barre((-.15, s * .104, .248), (-.09, s * .075, .335), .028, .014, 'cuir')
        barre((.16, s * .104, .248), (.10, s * .075, .335), .028, .014, 'cuir')
        barre((-.095, s * .075, .334), (.105, s * .075, .334), .028, .014, 'cuir')
    # Poche latérale.
    bloc(-.09, .10, -.180, -.155, .05, .16, 'vert_fonce', 'b')
    bloc(-.01, .02, -.186, -.180, .12, .15, 'laiton', 'b')
    fusion('sac_butin')
    exporter('sac_butin', dos=True)


def barrage_police():
    debut()
    # Deux chevalets.
    for x in (-1.12, 1.12):
        for s in (1, -1):
            barre((x, s * .27, .03), (x, s * .03, .97), .07, .05, 'metal_fonce')
        bloc(x - .05, x + .05, -.30, .30, 0, .05, 'noir', 'd')
        barre((x, -.17, .40), (x, .17, .40), .05, .04, 'metal_fonce')
        # Sac de lest.
        bloc(x - .13, x + .13, -.12, .12, .05, .17, 'tissu_kaki', 'd', serre=.03)
    # Lisse haute : « POLICE » ; lisse basse : bandes obliques.
    bloc(-1.40, 1.40, -.085, .085, .66, .94, 'blanc')
    bloc(-1.34, 1.34, -.05, .05, .32, .48, 'blanc')
    for c in 'fb':
        q = face(-1.40, 1.40, -.085, .085, .66, .94, c)
        plaque(q, .30, .70, 0, 1, 'bleu_police', .005)
        texte(q, 'POLICE', .335, .665, .20, .80, 'blanc', .010)
        for u in (.02, .11, .20, .72, .81, .90):
            decal(q, [(u, 0), (u + .045, 0), (u + .075, 1), (u + .03, 1)], 'bleu_police', .005)
        q = face(-1.34, 1.34, -.05, .05, .32, .48, c)
        for i in range(8):
            u = .02 + i * .122
            decal(q, [(u, 0), (u + .06, 0), (u + .09, 1), (u + .03, 1)], 'rouge', .005)
    # Feu bleu.
    bloc(-.09, .09, -.075, .075, .94, .985, 'noir', 'd')
    tour([(.985, .062), (1.06, .058), (1.10, .035)], 8, 'neon_bleu', axe='z', neon=True)
    for x in (-1.12, 1.12):
        bloc(x - .045, x + .045, -.04, .04, .94, 1.0, 'orange', 'd')
    fusion('barrage_police')
    clan.empty('gyro_bleu', (0, 0, 1.04))
    exporter('barrage_police')


coffre_fort()
caisse_butin()
sac_butin()
barrage_police()
