"""Immeubles, 2 : le palier et l'échelle de secours. Portes à battant séparé, paillassons, compteur, plante, vélo, fenêtre ; départ, étage et dernier palier de l'échelle."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *

W, H, E = .42, 2.10, .026  # battant : demi-largeur, hauteur, demi-épaisseur


def _cadre(color, seuil='laiton'):
    for s in (-1, 1):
        a, b = sorted((s * .50, s * (W + .006)))
        bloc(a, b, -.12, .12, 0, 2.2, color, 'd')
    bloc(-W - .006, W + .006, -.12, .12, H + .006, 2.2, color, 'lr')
    bloc(-W, W, -.09, .09, 0, .012, seuil, 'd')


def _faces():
    return [(c, face(-W, W, -E, E, .014, H, c), 1 if c == 'f' else -1) for c in 'fb']


def _u(u, sens):
    """La poignée est du côté opposé à la charnière, sur les deux faces."""
    return u if sens > 0 else 1 - u


def _plaque(q, sens, u0, u1, v0, v1, color, off=.006):
    a, b = sorted((_u(u0, sens), _u(u1, sens)))
    plaque(q, a, b, v0, v1, color, off)


def imm_porte_modeste():
    debut()
    bloc(-W, W, -E, E, .014, H, 'bleu_fonce', '')
    for c, q, s in _faces():
        plaque(q, .06, .94, .50, .97, 'crepi_bleu', .005)
        plaque(q, .06, .94, .04, .44, 'crepi_bleu', .005)
        # Bas éraflé, tôle vissée sur une ancienne effraction, trois serrures.
        plaque(q, 0, 1, 0, .10, 'metal_fonce', .009)
        if s > 0:
            decal(q, [(.16, .13), (.44, .15), (.40, .20), (.20, .19)], 'gris_clair', .010)
            _plaque(q, s, .74, .98, .38, .56, 'metal', .010)
            plaque(q, .42, .58, .845, .90, 'blanc', .010)
            plaque(q, .485, .515, .775, .792, 'noir', .010)
        for v in (.62, .70):
            _plaque(q, s, .85, .93, v, v + .032, 'acier', .012)
        y = -E if s > 0 else E
        bloc(.30, .33, *sorted((y - s * .055, y)), .96, 1.02, 'acier', '')
        bloc(.20, .34, *sorted((y - s * .075, y - s * .050)), .975, 1.005, 'acier', '')
    battant((-W, 0, 0))
    _cadre('gris', 'metal_fonce')
    # Sonnette, fil qui court.
    f = face(W + .006, .50, -.12, .12, 0, 2.2, 'f')
    plaque(f, .2, .8, .53, .57, 'blanc_sale', .010)
    plaque(f, .35, .65, .545, .56, 'rouge', .016)
    livrer('imm_porte_modeste', libre=True)


def imm_porte_ancienne():
    debut()
    bloc(-W, W, -E, E, .014, H, 'bois', '')
    for c, q, s in _faces():
        # Quatre panneaux moulurés : creux sombre, table en relief.
        for u0, u1 in ((.10, .47), (.53, .90)):
            for v0, v1 in ((.07, .40), (.50, .94)):
                plaque(q, u0, u1, v0, v1, 'bois_fonce', .004)
                plaque(q, u0 + .045, u1 - .045, v0 + .020, v1 - .020, 'bois_clair', .010)
        plaque(q, .30, .70, .435, .462, 'laiton', .012)
        plaque(q, .34, .66, .443, .454, 'noir', .016)
        y = -E if s > 0 else E
        tour([(s * -y, .025), (s * -y + .03, .020), (s * -y + .045, .042), (s * -y + .075, .030)] if s > 0 else [(-y, .025), (-y - .03, .020), (-y - .045, .042), (-y - .075, .030)], 6, 'laiton', x=.35, z=1.0, axe='a')
        _plaque(q, s, .89, .945, .40, .53, 'laiton', .006)
        if s > 0:
            plaque(q, .485, .515, .72, .735, 'laiton', .010)
    battant((-W, 0, 0))
    _cadre('bois_fonce')
    for s in (-1, 1):
        a, b = sorted((s * .47, s * .44))
        plaque(face(a, b, -.12, .12, .1, 2.16, 'f'), 0, 1, 0, 1, 'bois', .008)
    f = face(W + .006, .50, -.12, .12, 0, 2.2, 'f')
    plaque(f, .15, .85, .53, .57, 'laiton', .014)
    plaque(f, .35, .65, .543, .558, 'blanc', .020)
    livrer('imm_porte_ancienne', libre=True)


def imm_porte_luxe():
    debut()
    bloc(-W, W, -E, E, .014, H, 'gris_nuit', '')
    for c, q, s in _faces():
        for v in (.14, .34, .54, .74, .94):
            plaque(q, .06, .94, v - .003, v + .003, 'laiton', .006)
        for u in (.06, .94):
            plaque(q, u - .008, u + .008, .137, .943, 'laiton', .006)
        plaque(q, 0, 1, 0, .06, 'laiton', .006)
        x, y = .33, (-E if s > 0 else E)
        tige((x, y - s * .07, .70), (x, y - s * .07, 1.40), .034, 'laiton')
        for z in (.75, 1.35):
            tige((x, y, z), (x, y - s * .07, z), .026, 'laiton')
        if s > 0:
            plaque(q, .40, .60, .80, .88, 'laiton', .010)
            plaque(q, .485, .515, .765, .778, 'laiton', .010)
    battant((-W, 0, 0))
    _cadre('blanc_sale')
    for s in (-1, 1):
        a, b = sorted((s * .462, s * .432))
        plaque(face(a, b, -.12, .12, 0, 2.14, 'f'), 0, 1, 0, 1, 'laiton', .008)
    plaque(face(-.462, .462, -.12, .12, 2.125, 2.155, 'f'), 0, 1, 0, 1, 'laiton', .008)
    # Clavier lumineux sur le montant.
    bloc(.440, .492, -.150, -.12, 1.10, 1.26, 'noir', 'b')
    k = face(.440, .492, -.150, -.12, 1.10, 1.26, 'f')
    plaque(k, .15, .85, .70, .90, 'neon_menthe', .004, neon=True)
    for i in range(2):
        for j in range(3):
            plaque(k, .16 + i * .38, .46 + i * .38, .10 + j * .19, .22 + j * .19, 'gris', .004)
    livrer('imm_porte_luxe', [('neon', (.466, -.15, 1.24))], libre=True)


def imm_paillasson_a():
    debut()
    c = lambda d, z: [(-.375 + d, -.225 + d, z), (.375 - d, -.225 + d, z), (.375 - d, .225 - d, z), (-.375 + d, .225 - d, z)]
    bandes([c(0, 0), c(.012, .022), c(.05, .022)], 'bois_fonce', 'tissu_beige')
    q = face(-.325, .325, -.175, .175, 0, .024, 'u')
    for i in range(4):
        u = .08 + i * .22
        decal(q, [(u, .12), (u + .07, .12), (u + .17, .5), (u + .07, .88), (u, .88), (u + .10, .5)], 'cuir', .004)
    decal(q, [(.70, .05), (.92, .10), (.88, .34), (.74, .28)], 'pierre', .006)
    livrer('imm_paillasson_a')


def imm_paillasson_b():
    debut()
    c = lambda d, z: [(-.40 + d, -.25 + d, z), (.40 - d, -.25 + d, z), (.40 - d, .25 - d, z), (-.40 + d, .25 - d, z)]
    bandes([c(0, 0), c(.012, .022), c(.05, .022)], 'gris_nuit')
    bandes([c(.05, .022), c(.075, .022)], 'laiton', 'gris_nuit')
    q = face(-.325, .325, -.175, .175, 0, .024, 'u')
    decal(q, [(.5, .14), (.68, .5), (.5, .86), (.32, .5)], 'laiton', .003)
    decal(q, [(.5, .26), (.62, .5), (.5, .74), (.38, .5)], 'gris_nuit', .006)
    livrer('imm_paillasson_b')


def imm_compteur():
    debut()
    x, y0, y1, z0, z1 = .27, -.02, .10, .12, .86
    # Coffret ouvert : fond, bords, deux compteurs, disjoncteurs ; porte ouverte à gauche ; gaines.
    bloc(-x, x, y0 + .03, y1, z0, z1, 'gris_clair', 'b')
    for a, b, c, d in ((-x, x, z0, z0 + .03), (-x, x, z1 - .03, z1), (-x, -x + .03, z0 + .03, z1 - .03), (x - .03, x, z0 + .03, z1 - .03)):
        bloc(a, b, y0, y0 + .03, c, d, 'metal', 'b')
    q = face(-x + .03, x - .03, y0 + .03, y1, z0 + .03, z1 - .03, 'f')
    plaque(q, 0, 1, 0, 1, 'gris_nuit', .002)
    for i, u in enumerate((.08, .54)):
        plaque(q, u, u + .38, .52, .94, 'blanc_sale', .010)
        plaque(q, u + .05, u + .33, .74, .88, 'noir', .014)
        plaque(q, u + .08, u + .30, .78, .84, 'marquage', .018)
        plaque(q, u + .06, u + .32, .60, .64, 'rouge' if i else 'acier', .014)
    plaque(q, .08, .92, .14, .42, 'blanc_sale', .010)
    for i in range(6):
        plaque(q, .12 + i * .13, .21 + i * .13, .20, .36, 'noir', .014)
        plaque(q, .14 + i * .13, .19 + i * .13, .30 if i != 2 else .21, .35 if i != 2 else .26, 'orange' if i == 2 else 'gris_clair', .018)
    plaque(q, .84, .90, .45, .49, 'neon_vert', .014, neon=True)
    # Porte rabattue vers le palier, pictogramme jaune.
    p = [(-x, y0), (-x - .035, y0 - .078)]
    v = [(p[0][0], p[0][1], z0), (p[1][0], p[1][1], z0), (p[1][0], p[1][1], z1), (p[0][0], p[0][1], z1)]
    garde(clan.mesh('porte_coffret', v, [(0, 1, 2, 3), (0, 3, 2, 1)], 'metal'))
    # Gaines, colliers, câble qui dépasse.
    for xx, a, b, e in ((-.16, z1, 1.0, .05), (-.06, z1, 1.0, .035), (.12, z1, 1.0, .05), (.05, 0, z0, .045), (.18, 0, z0, .035)):
        bloc(xx - e / 2, xx + e / 2, .04, .09, a, b, 'metal_fonce', '')
    bloc(-.22, .20, .03, .10, .93, .95, 'acier', 'b')
    decal(face(-x, x, y0, y1, z0, z1, 'r'), [(.2, .55), (.8, .55), (.5, .72)], 'jaune', .004)
    livrer('imm_compteur', [('neon', (.2, -.05, .5))], libre=True)


def imm_plante_palier():
    debut()
    for x in (-.13, .13):
        for y in (-.13, .13):
            barre((x * .8, y * .8, .28), (x * 1.1, y * 1.1, 0), .03, .03, 'bois', bouts=False)
    tour([(.27, .19), (.31, .19)], 8, 'bois_clair', axe='z')
    bandes([ovale(0, 0, .12, .12, .31), ovale(0, 0, .165, .165, .52), ovale(0, 0, .175, .175, .52), ovale(0, 0, .175, .175, .57), ovale(0, 0, .14, .14, .57), ovale(0, 0, .135, .135, .54)], 'petrole', 'bois_fonce')
    rnd = random.Random(3)
    for i in range(9):
        a = 2 * math.pi * i / 9 * 2.0 + .2
        r, h = .035 + .055 * (i % 3) / 2, .50 - .06 * (i % 4)
        d = Vector((math.cos(a), math.sin(a), 0))
        s = Vector((-d.y, d.x, 0)) * .042
        p0, p1, p2 = d * r + Vector((0, 0, .54)), d * (r + .05) + Vector((0, 0, .54 + h * .6)), d * (r + .11) + Vector((0, 0, .56 + h))
        v = [tuple(p0 - s * .6), tuple(p0 + s * .6), tuple(p1 + s), tuple(p1 - s), tuple(p2)]
        for f, c in (([(0, 1, 2, 3), (3, 2, 4)], 'vert'), ([(3, 2, 1, 0), (4, 2, 3)], 'feuillage')):
            garde(clan.mesh('lame', v, f, c))
        # Liseré clair au milieu.
        m = [tuple(Vector(p) + d * .006) for p in (p0 - s * .15, p0 + s * .15, p1 + s * .25, p1 - s * .25, p2)]
        garde(clan.mesh('nervure', m, [(0, 1, 2, 3), (3, 2, 4)], 'jaune'))
        garde(clan.mesh('nervure', [tuple(Vector(p) - d * .012) for p in m], [(3, 2, 1, 0), (4, 2, 3)], 'jaune'))
    livrer('imm_plante_palier', libre=True)


def imm_velo_mur():
    debut()
    y, zr = -.02, .72
    roues = (-.50, .50)
    R = .33
    for x in roues:
        # Pneu et jante : anneaux vus de l'avant, chants dehors et dedans.
        n = 10
        def cercle(r, yy):
            return [(x + r * math.cos(2 * math.pi * i / n), yy, zr + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
        bandes([cercle(R, y - .022), cercle(R - .035, y - .022)], 'caoutchouc')
        bandes([cercle(R - .035, y - .022), cercle(R - .055, y - .020)], 'acier')
        bandes([cercle(R, y + .022), cercle(R, y - .022)], 'caoutchouc')
        for a in (.3, 1.35, 2.4):
            dx, dz = math.cos(a) * (R - .05), math.sin(a) * (R - .05)
            o = Vector((-dz, 0, dx)).normalized() * .007
            v = [(x - dx - o.x, y, zr - dz - o.z), (x - dx + o.x, y, zr - dz + o.z), (x + dx + o.x, y, zr + dz + o.z), (x + dx - o.x, y, zr + dz - o.z)]
            garde(clan.mesh('rayon', v, [(0, 1, 2, 3), (3, 2, 1, 0)], 'gris_clair'))
    # Cadre jaune, fourche, selle, guidon, pédalier.
    c = 'jaune'
    A = lambda x, z, yy=y: (x, yy, z)
    for p, q, e in ((A(-.36, 1.20), A(.18, 1.14), .036), (A(-.40, 1.10), A(-.04, .70), .042), (A(-.04, .70), A(.20, 1.22), .036), (A(-.04, .70), A(.50, zr), .028), (A(.17, 1.12), A(.50, zr), .028), (A(-.33, 1.26), A(-.50, zr), .034)):
        tige(p, q, e, c)
    bloc(.09, .33, y - .055, y + .055, 1.22, 1.275, 'cuir', 'd', serre=.015)
    tige((-.33, y, 1.24), (-.31, y, 1.33), .03, 'acier')
    barre((-.31, y - .20, 1.33), (-.31, y + .13, 1.33), .032, .032, 'gris_nuit')
    barre((-.31, y - .20, 1.33), (-.24, y - .20, 1.33), .038, .038, 'cuir')
    tour([(-y + .028, .08), (-y + .038, .08)], 8, 'metal_fonce', x=-.04, z=.70)
    tige((-.04, y - .045, .70), (.05, y - .045, .56), .022, 'acier')
    bloc(.01, .09, y - .125, y - .045, .545, .570, 'noir', '')
    # Support mural : planche, deux crochets, casque et antivol pendus.
    bloc(-.62, .62, .125, .165, 1.40, 1.52, 'bois', 'b')
    for x in (-.30, .30):
        tige((x, .125, 1.45), (x, y - .03, 1.42), .035, 'metal_fonce')
        tige((x, y - .03, 1.42), (x, y - .03, 1.16), .030, 'metal_fonce')
    anneaux([ovale(.52, .045, .10, .075, 1.42, 7), ovale(.52, .045, .115, .085, 1.49, 7), ovale(.52, .045, .085, .065, 1.57, 7), ovale(.52, .045, .03, .025, 1.60, 7)], 'rouge')
    n = 8
    def boucle(r, yy):
        return [(-.55 + r * .8 * math.cos(2 * math.pi * i / n), yy, 1.36 + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    bandes([boucle(.13, .09), boucle(.10, .09)], 'bleu')
    livrer('imm_velo_mur', libre=True)


def imm_fenetre_secours():
    debut()
    x, z0, z1 = .55, .42, 1.98
    # Dehors, la nuit : ciel, garde-corps et marches de l'échelle, à plat derrière la fenêtre.
    q = face(-x + .05, x - .05, .055, .07, z0, z1, 'f')
    plaque(q, 0, 1, 0, 1, 'bleu_fonce', 0)
    # Dos fermé : on le voit quand le mur est coupé côté caméra.
    plaque(face(-.60, .60, -.02, .10, z0, 2.06, 'b'), 0, 1, 0, 1, 'gris_fonce', 0)
    plaque(q, 0, 1, 0, .16, 'gris_nuit', .003)
    decal(q, [(.08, .16), (.20, .16), (.92, .92), (.80, .92)], 'metal', .006)
    for i in range(6):
        plaque(q, .15 + i * .12, .31 + i * .12, .25 + i * .115, .275 + i * .115, 'gris_clair', .009)
    for u in (.04, .34, .64, .92):
        plaque(q, u, u + .03, .10, .46, 'rouille', .012)
    plaque(q, 0, 1, .44, .475, 'rouille', .014)
    # Cadre, traverse, appui large où poser le pied.
    for s in (-1, 1):
        a, b = sorted((s * .60, s * (x - .05)))
        bloc(a, b, -.02, .10, z0 - .06, 2.06, 'blanc_sale', 'b')
    bloc(-x + .05, x - .05, -.02, .10, z1, 2.06, 'blanc_sale', 'blr')
    bloc(-.60, .60, -.10, .10, z0 - .08, z0, 'blanc_sale', 'b')
    # Châssis du bas levé derrière celui du haut : deux traverses, petits bois, poignée.
    for z in (1.18, 1.30, 1.93):
        bloc(-x + .05, x - .05, 0, .04, z, z + .05, 'blanc', 'blr')
    q2 = face(-x + .05, x - .05, .02, .04, 1.23, 1.93, 'f')
    plaque(q2, 0, 1, 0, 1, 'verre_clair', 0)
    reflets(q2, [(.10, .10, .98, .12, .20), (.32, .10, .98, .04, .20)], 'fenetre_froide', .003)
    for u in (.02, .5, .98):
        plaque(q2, u - .02, u + .02, .10, 1, 'blanc', .006)
    bloc(-.10, .10, -.04, 0, 1.20, 1.225, 'laiton', 'b')
    # Marche sous l'appui, panneau vert au-dessus.
    bloc(-.36, .36, -.10, .10, 0, .20, 'metal_fonce', 'db')
    plaque(face(-.36, .36, -.10, .10, 0, .20, 'u'), .04, .96, .12, .88, 'jaune', .004)
    bloc(-.38, .38, -.04, .10, 2.14, 2.40, 'gris_nuit', 'b')
    p = face(-.38, .38, -.04, .10, 2.14, 2.40, 'f')
    plaque(p, .03, .97, .08, .92, 'neon_vert', .003, neon=True)
    texte(p, 'SORTIE', .10, .74, .26, .74, 'vert_fonce', .008)
    decal(p, [(.80, .26), (.93, .50), (.80, .74)], 'vert_fonce', .008)
    livrer('imm_fenetre_secours', [('neon', (0, -.05, 2.27))])


# --- Échelle de secours. Mur vers +Y. Voie de passage le long du mur, volée au bord : tous les étages sont identiques et s'empilent. ---------------

FER, LATTE = 'metal_fonce', 'metal'
YM, YV, YB = .66, .02, -.66          # mur, limite entre passage et volée, bord extérieur
XA, XD = -1.30, 1.30                 # la volée part à droite (XD) et arrive à gauche (XA)


def _palier():
    """Plancher à claire-voie : passage sur toute la longueur, un repos à chaque bout ; trémie au milieu du bord."""
    # Longerons et traverses.
    for y in (YM + .02, YV, YB):
        for a, b in (((-1.98, 1.98),) if y != YB else ((-1.98, XA), (XD, 1.98))):
            bloc(a, b, y - .025, y + .025, 0, .055, FER, '')
    for x in (-1.96, XA, XD, 1.96):
        bloc(x - .025, x + .025, YB, YM, 0, .055, FER, 'fb')
    n = 5
    for i in range(n):
        y = YV + .05 + (YM - YV - .06) * i / n
        bloc(-1.94, 1.94, y, y + .085, .035, .065, LATTE, 'lr')
        for a, b in ((-1.94, XA - .03), (XD + .03, 1.94)):
            y = YB + .04 + (YV - YB - .05) * i / n
            bloc(a, b, y, y + .085, .035, .065, LATTE, 'lr')
    # Pattes scellées au mur, coulure de rouille.
    for x in (-1.6, 0, 1.6):
        bloc(x - .05, x + .05, YM, .70, 0, .12, 'rouille', 'b')


def _bords(h=1.0, serre=8):
    garde_corps((-1.97, YB), (1.97, YB), .05, h, FER, serre, 'metal', .03, (.12, .5))
    for x in (-1.97, 1.97):
        garde_corps((x, YM), (x, YB), .05, h, FER, 3, 'metal', .03, (.12, .5))


def _montee(z0, z1, n, rampes=2):
    """Volée raide à marches ajourées, deux limons, mains courantes."""
    y0, y1 = YB + .05, YV - .05
    p, q = Vector((XD, 0, z0)), Vector((XA, 0, z1))
    for y in (y0, y1):
        barre((p.x, y, p.z), (q.x, y, q.z - .06), .035, .13, FER)
    for i in range(1, n + 1):
        c = p.lerp(q, i / (n + 1))
        bloc(c.x - .12, c.x + .12, y0 + .015, y1 - .015, c.z, c.z + .03, LATTE, 'lr')
    for y in (y0, y1)[:rampes]:
        a, b = p.lerp(q, .06), p.lerp(q, .72)
        barre((a.x, y, a.z + .85), (b.x, y, b.z + .82), .035, .035, 'metal')
        for t in (.06, .28, .50, .72):
            c = p.lerp(q, t)
            tige((c.x, y, c.z), (c.x, y, c.z + .85), .024, FER)


def imm_secours_etage():
    debut()
    _palier()
    _bords()
    _montee(.05, 2.86, 11)
    livrer('imm_secours_etage')


def imm_secours_haut():
    debut()
    _palier()
    _bords(1.12, 9)
    # Barrière autour de la trémie, sauf à l'arrivée ; pot et seau oubliés là.
    garde_corps((XA + .55, YV), (XD, YV), .05, 1.0, FER, 5, 'metal', .03, (.5,))
    garde_corps((XD, YV), (XD, YB), .05, 1.0, FER, 2, 'metal', .03, (.5,))
    bandes([ovale(1.66, -.35, .10, .10, .065, 7), ovale(1.66, -.35, .15, .15, .30, 7), ovale(1.66, -.35, .12, .12, .30, 7), ovale(1.66, -.35, .12, .12, .26, 7)], 'rouille', 'bois_fonce')
    for i in range(6):
        a = i * 1.05
        d = Vector((math.cos(a), math.sin(a), 0))
        o = Vector((1.66, -.35, .27))
        feuille(o, o + d * .13 + Vector((0, 0, .22)), o + d * .22 + Vector((0, 0, .12)), .09, 'vert', creux=.02)
    livrer('imm_secours_haut')


def imm_secours_depart():
    debut()
    # Deux poteaux au bord, plots de béton, contreventement, volée du sol au premier palier.
    for x in (-1.90, 1.90):
        bloc(x - .10, x + .10, YB - .04, YB + .14, 0, .12, 'beton_clair', 'd')
        bloc(x - .04, x + .04, YB + .01, YB + .09, .12, 3.9, FER, 'd')
        tige((x, YB + .05, 3.20), (x, YM, 3.86), .05, FER)
        bloc(x - .05, x + .05, YM, .70, 3.70, 3.9, 'rouille', 'b')
    barre((-1.90, YB + .05, 2.95), (-1.05, YB + .05, 3.87), .045, .045, FER)
    barre((1.90, YB + .05, 2.95), (1.05, YB + .05, 3.87), .045, .045, FER)
    bloc(-1.90, 1.90, YB + .02, YB + .08, 3.82, 3.9, FER, 'lr')
    bloc(-2.0, 2.0, YM - .02, YM + .04, 3.82, 3.9, FER, '')
    bloc(XD - .10, XD + .22, YB, YV, 0, .10, 'beton_clair', 'd')
    _montee(.08, 3.95, 15)
    # Contrepoids au bout de son câble, plaque rouge sans texte.
    tige((.35, YM - .12, 3.84), (.35, YM - .12, 2.40), .02, 'acier')
    tour([(2.05, .11), (2.40, .11)], 7, 'rouille', x=.35, z=YM - .12, axe='z')
    bloc(1.74, 2.0, YB - .02, YB + .01, 1.55, 1.90, 'rouge', '')
    plaque(face(1.74, 2.0, YB - .02, YB + .01, 1.55, 1.90, 'f'), .12, .88, .42, .58, 'blanc', .005)
    livrer('imm_secours_depart')


tout((imm_porte_modeste, imm_porte_ancienne, imm_porte_luxe, imm_paillasson_a, imm_paillasson_b, imm_compteur, imm_plante_palier, imm_velo_mur, imm_fenetre_secours,
          imm_secours_depart, imm_secours_etage, imm_secours_haut))
