"""V3 : sportive basse à moteur central, gros tout-terrain à galerie. Avant vers -Y, dessins inventés.

Le jeu repeint la couleur la plus étendue du nœud `caisse` : aucun détail ne reprend une nuance de la carrosserie,
sinon il jurerait sur une voiture repeinte. Le dessous est en `caoutchouc` pour que le noir ne l'emporte pas.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _vehicule import *


def serre(a0, a1, z0, demi, a2, a3, z1, haut, color, bombe):
    """Habitacle : quads (av, ar, toit) et fonction vitre(côté, [(a, z)], couleur, décalage) sur les flancs inclinés."""
    def r(x, av, ar, z):
        return [(-x, -av, z), (x, -av, z), (x, -ar, z), (-x, -ar, z)]
    b, h = r(demi, a0, a1, z0), r(haut, a2, a3, z1)
    t = r(haut - .07, a2 - .09, a3 + .08, z1 + bombe)
    o = anneaux([b, h, t], color)

    def vitre(s, pts, couleur='verre', off=.006):
        uv = []
        for a, z in pts:
            v = (z - z0) / (z1 - z0)
            av, ar = a0 + (a2 - a0) * v, a1 + (a3 - a1) * v
            u = (av - a) / (av - ar)
            uv.append((u if s > 0 else 1 - u, v))
        return decal((b[1], b[2], h[2], h[1]) if s > 0 else (b[3], b[0], h[0], h[3]), trigo(uv), couleur, off)
    return o, {'av': (b[0], b[1], h[1], h[0]), 'ar': (b[2], b[3], h[3], h[2]), 'toit': t}, vitre


def trigo(p):
    aire = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))
    return p if aire > 0 else p[::-1]


def sans(obj, test):
    """Retire les faces cachées dont test(centre, normale) est vrai."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if test(f.calc_center_median(), f.normal)], context='FACES')
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def plan(s, x):
    """poly([(a, z)], couleur, décalage) sur le flanc vertical, des deux côtés."""
    _, poly = flanc(s, x, -1, 1, 0, 1)
    return lambda pts, color, off=.005: poly(trigo([(-a, z) for a, z in pts]), color, off)


def cadre(a0, a1, z0, z1):
    return [(a0, z0), (a1, z0), (a1, z1), (a0, z1)]


def aile(s, c, zc, ri, ro, x0, x1, color, bas, n=6):
    """Élargisseur : arc en relief au-dessus de la roue."""
    t0 = math.asin((bas - zc) / ri)
    rings = []
    for i in range(n + 1):
        t = t0 + (math.pi - 2 * t0) * i / n
        P = lambda x, r: (s * x, -(c - r * math.cos(t)), zc + r * math.sin(t))
        rings.append([P(x0, ri), P(x0, ro), P(x1 - .03, ro), P(x1, ri)])
    return sans(anneaux(rings, color), lambda c, n: n.x * s < -.9)


def lame(W, coin, bout, fond, z0, z1, color, biseau=.16):
    """Pare-chocs aux coins coupés, signe de `bout` = avant ou arrière. Renvoie le quad de sa face."""
    ring = lambda z: [(-W, -fond, z), (-W, -coin, z), (-W + biseau, -bout, z), (W - biseau, -bout, z), (W, -coin, z), (W, -fond, z)]
    sans(anneaux([ring(z0), ring(z1)], color), lambda c, n: n.y * bout > .5)
    k = W - biseau
    return face(-k, k, -bout, -bout, z0, z1, 'f' if bout > 0 else 'b')


def immatriculation(q, demi, z0, z1, mot, v0=.12, v1=.88, haut=.09):
    m = (v0 + v1) / 2
    u, v = .21 / (2 * demi), haut / 2 / (z1 - z0)
    plaque(q, .5 - u, .5 + u, m - v, m + v, 'blanc_sale', .006)
    texte(q, mot, .5 - u * .79, .5 + u * .79, m - v * .6, m + v * .6, 'noir', .010)


def voiture_sport():
    debut()
    C, W, ess, r = 'rouge', .92, (1.38, -1.30), .32
    haut = [(2.10, .17), (2.20, .34), (2.13, .50), (1.80, .665), (.98, .80), (-1.42, .845), (-2.10, .865), (-2.19, .81), (-2.20, .40), (-2.10, .20)]
    ret = [(-.12, 0), (-.18, 0), (-.18, -.01), (-.06, -.035), (0, -.045), (0, -.05), (.04, -.05), (.07, -.03), (.07, 0), (.05, 0)]
    coque = caisse(haut, ess, .35, r, .17, W, .11, C, ret, 'caoutchouc')
    z0, z1 = .80, 1.155
    cabine, q, vitre = serre(1.02, -1.50, z0, .80, .20, -.60, z1, .57, C, .045)
    # Portière longue, une seule de chaque côté.
    d0, d1, h0, h1 = .78, -.42, .19, -.30
    zh = z0 + (z1 - z0) * .93
    p = Porte([(.26, d0, d1, W), (.752, d0, d1, W), (z0 + .008, d0, d1, .804), (zh, h0, h1, .80 - .23 * .93 + .004)], C, (coque, cabine), garniture='gris_fonce', creux='gris_nuit')
    for x in (.36, -.36):
        siege(x, -.02, .36, 'bois_clair', dos=.46)
    volant(.36, .46, .68, .15)
    n0 = len(_outils._pieces)
    plaque(p.quad(2), .08, .94, .08, .92, 'verre', .004)
    reflet(p.quad(2), .40, .10, .90, .09, .05, .008)
    cote(1, W + .003, .018, .24, .38, .665, .695, 'noir')
    p.prend(n0)
    # Pare-brise, toit amovible noir, volets sur le moteur : la signature vue d'en haut.
    plaque(q['av'], .05, .95, .05, .95, 'verre')
    reflet(q['av'], .54, .07, .93, .11)
    reflet(q['av'], .71, .07, .93, .04)
    essuie_glaces(q['av'])
    plaque(q['toit'], .07, .93, .10, .90, 'noir', .005)
    plaque(q['ar'], .10, .90, .04, .97, 'noir', .004)
    plaque(q['ar'], .15, .85, .80, .94, 'verre_clair', .008)
    P = _outils._pose(q['ar'], .022)
    for i in range(6):
        v = .10 + i * .115
        barre(P(.13, v), P(.87, v), .075, .016, 'gris_fonce', vers=(0, .3, 1))
    # Capot : panneau, deux ouïes ; nez : optiques fines et penchées.
    capot = ((-W, -1.80, .665), (W, -1.80, .665), (W, -.98, .80), (-W, -.98, .80))
    for u in (.135, .855):
        plaque(capot, u, u + .01, .02, .97, 'noir', .005)
    for s in (0, 1):
        t = lambda pts: trigo([(1 - u if s else u, v) for u, v in pts])
        decal(capot, t([(.24, .34), (.42, .26), (.42, .52), (.27, .66)]), 'noir', .006)
        for k in (.36, .48):
            decal(capot, t([(.25, k), (.42, k - .06), (.42, k - .02), (.255, k + .04)]), 'gris_fonce', .011)
    nez = ((-W, -2.13, .50), (W, -2.13, .50), (W, -1.80, .665), (-W, -1.80, .665))
    for s in (0, 1):
        t = lambda pts: trigo([(1 - u if s else u, v) for u, v in pts])
        decal(nez, t([(.125, .30), (.375, .10), (.375, .42), (.125, .84)]), 'noir', .006)
        decal(nez, t([(.145, .40), (.355, .20), (.355, .36), (.145, .68)]), 'phare', .012, neon=True)
        decal(nez, t([(.085, .42), (.115, .38), (.115, .78), (.085, .80)]), 'orange', .008)
    decal(nez, [(.48, .35), (.5, .22), (.52, .35), (.5, .60)], 'laiton', .008)
    # Prise d'air avant et lame au ras du sol.
    bloc(-.66, .66, -2.212, -2.10, .22, .40, 'noir', 'b')
    for x in (-.36, .36):
        bloc(x - .012, x + .012, -2.222, -2.21, .22, .40, C, 'bud')
    immatriculation(face(-.66, .66, -2.212, -2.1, .22, .40, 'f'), .66, .22, .40, 'RX-901', .1, .9)
    lame(W + .01, 2.02, 2.25, 1.85, .145, .195, 'noir', .20)
    # Flancs.
    for s in (1, -1):
        poly = plan(s, W)
        # Entrée d'air derrière la porte.
        poly([(-.47, .70), (-.80, .70), (-.80, .36), (-.62, .36)], 'noir', .005)
        for i in range(3):
            z = .44 + i * .085
            e = -.62 + (z - .36) / .34 * .15
            poly([(e, z), (-.80, z - .015), (-.80, z + .010), (e + .01, z + .025)], 'metal', .010)
        cote(s, W - .02, .05, -1.01, .92, .165, .25, 'noir')
        if s < 0:
            for a in (d0, d1):
                poly(cadre(a - .006, a + .006, .26, .745), 'noir', .008)
            vitre(s, [(d0 - .10, z0 + .035), (d1 + .06, z0 + .035), (h1 + .03, zh - .015), (h0 - .02, zh - .015)])
            vitre(s, [(.20, z0 + .035), (.08, z0 + .035), (-.10, zh - .015), (-.02, zh - .015)], 'verre_clair', .010)
            cote(s, W + .003, .018, .24, .38, .665, .695, 'noir')
        vitre(s, [(d1 - .07, z0 + .035), (-1.16, z0 + .035), (-.80, 1.03), (h1 - .07, zh - .015)])
        aile(s, ess[0], r, .35, .435, W - .13, W + .035, C, .235)
        aile(s, ess[1], r, .35, .465, W - .13, W + .045, C, .235)
        retro(s, .80, 1.0, -.93, -.84, .855, .945, 'noir')
    # Poupe : panneau noir, barre de feux continue, extracteur, deux sorties centrales.
    y = 2.20
    bloc(-.80, .80, y - .06, y + .012, .56, .79, 'noir', 'f')
    for s in (1, -1):
        a, b = sorted((s * .07, s * .77))
        bloc(a, b, y, y + .030, .665, .735, 'neon_rouge', 'f', neon=True)
        a, b = sorted((s * .62, s * .77))
        bloc(a, b, y, y + .026, .60, .64, 'orange', 'f')
    immatriculation(face(-.80, .80, y, y + .012, .40, .60, 'b'), .80, .40, .60, 'RX-901', .1, .75, .085)
    lame(W - .02, -2.05, -2.25, -1.90, .19, .37, 'noir', .14)
    for x in (-.50, -.32, .32, .50):
        bloc(x - .012, x + .012, 2.24, 2.262, .16, .33, 'gris_fonce', 'f')
    for x in (-.10, .10):
        tour([(-2.20, .055), (-2.268, .055)], 8, 'acier', x=x, z=.29)
        tour([(-2.20, .038), (-2.270, .038)], 8, 'noir', x=x, z=.29)
    # Aileron discret, de la couleur de la caisse.
    profil([(-2.075, .955), (-2.225, .980), (-2.225, 1.000), (-2.12, .985)], .74, C)
    for x in (-.56, .56):
        bloc(x - .016, x + .016, 2.10, 2.18, .84, .975, 'noir', 'ud')
    p.fini()
    roues(ess, W + .015, r, .27, 'laiton')
    places([(.36, -.02, .36), (-.36, -.02, .36), (.30, -.42, .40), (-.30, -.42, .40)])
    finir('voiture_sport', (.62, 2.17, .57))


def voiture_tout_terrain():
    debut()
    C, W, ess, r = 'tissu_kaki', .88, (1.40, -1.34), .42
    haut = [(2.12, .42), (2.16, .62), (2.15, 1.02), (2.08, 1.10), (1.00, 1.17), (-2.04, 1.17), (-2.10, 1.10), (-2.10, .62), (-2.08, .42)]
    ret = [(-.04, 0), (-.05, 0), (-.05, -.02), (-.04, -.04), (0, -.05), (.03, -.05), (.05, -.02), (.05, 0), (.04, 0)]
    coque = caisse(haut, ess, .50, r, .42, W, .06, C, ret, 'caoutchouc')
    z0, z1 = 1.15, 1.69
    cabine, q, vitre = serre(.98, -2.05, z0, .84, .70, -1.98, z1, .75, C, .04)
    peindre(cabine, 'blanc_sale', lambda c, n: c.z > z1 - .01)
    d0, d1, h0 = .80, -.16, .60
    zh = z0 + (z1 - z0) * .93
    p = Porte([(.52, d0, d1, W), (1.115, d0, d1, W), (z0 + .008, d0, d1, .844), (zh, h0, d1, .84 - .09 * .93 + .004)], C, (coque, cabine), garniture='gris_fonce', creux='gris_nuit')
    for x in (.40, -.40):
        siege(x, .16, .84, 'cuir', dos=.52)
    volant(.40, .58, 1.16)
    n0 = len(_outils._pieces)
    plaque(p.quad(2), .10, .93, .10, .90, 'verre', .004)
    reflet(p.quad(2), .40, .12, .88, .10, .06, .008)
    cote(1, W + .003, .022, -.03, .11, 1.02, 1.06, 'noir')
    cote(1, W - .004, .022, -d0, -d1, .60, .66, 'noir')
    p.prend(n0)
    # Pare-brise droit, capot plat à bosse, ouïes.
    plaque(q['av'], .05, .95, .10, .92, 'verre')
    reflet(q['av'], .54, .12, .90, .10, .07)
    essuie_glaces(q['av'])
    capot = ((-W, -2.08, 1.10), (W, -2.08, 1.10), (W, -1.00, 1.17), (-W, -1.00, 1.17))
    for u in (.09, .90):
        plaque(capot, u, u + .012, .03, .97, 'noir', .005)
    for u in (.16, .70):
        plaque(capot, u, u + .14, .56, .80, 'noir', .006)
        for k in (.62, .70):
            plaque(capot, u + .01, u + .13, k, k + .03, 'metal_fonce', .010)
    anneaux([[(-.26, -2.04, 1.09), (.26, -2.04, 1.09), (.26, -1.04, 1.16), (-.26, -1.04, 1.16)], [(-.21, -1.98, 1.135), (.21, -1.98, 1.135), (.21, -1.10, 1.195), (-.21, -1.10, 1.195)]], C)
    # Face avant : barre noire, phares ronds, trois lames.
    bloc(-.80, .80, -2.175, -2.10, .72, 1.00, 'noir', 'b')
    for z in (.77, .85, .93):
        bloc(-.40, .40, -2.190, -2.17, z - .014, z + .014, 'metal', 'b')
    for s in (1, -1):
        sans(tour([(2.16, .125), (2.205, .115)], 10, 'acier', x=s * .60, z=.86), lambda c, n: n.y > .9)
        f = face(s * .60 - .09, s * .60 + .09, -2.205, 0, .77, .95, 'f')
        decal(f, [(.5 + .5 * math.cos(math.pi * i / 5), .5 + .5 * math.sin(math.pi * i / 5)) for i in range(10)], 'phare', .006, neon=True)
        a, b = sorted((s * .70, s * .82))
        bloc(a, b, -2.185, -2.10, .655, .705, 'orange', 'b')
    # Pare-chocs, treuil, arceau.
    f = lame(W, 2.17, 2.29, 2.00, .46, .64, 'noir', .12)
    tour([(-.17, .045), (.17, .045)], 6, 'metal', x=-2.27, z=.665, axe='x')
    immatriculation(f, W - .12, .46, .64, 'TB-640', .1, .9)
    for x in (-.34, .34):
        barre((x, -2.315, .50), (x, -2.315, 1.03), .05, .05, 'gris_fonce', bouts=False)
    barre((-.365, -2.315, 1.03), (.365, -2.315, 1.03), .05, .05, 'gris_fonce')
    barre((-.34, -2.315, .80), (.34, -2.315, .80), .035, .035, 'gris_fonce', bouts=False)
    # Flancs : ailes et bas de caisse noirs, marchepied, vitres.
    for s in (1, -1):
        poly = plan(s, W)
        for c in ess:
            aile(s, c, r, .495, .585, W - .05, .955, 'noir', .44, 5)
        a, b = sorted((s * .78, s * .955))
        bloc(a, b, -.80, .75, .36, .42, 'noir', 'l' if s > 0 else 'r')
        plaque(face(a, b, -.80, .75, .36, .42, 'u'), .10, .90, .05, .95, 'metal', .004)
        poly(cadre(.84, -.78, .42, .51), 'noir', .004)
        for a in ((d0, d1) if s < 0 else ()):
            poly(cadre(a - .006, a + .006, .52, 1.115), 'noir', .008)
        poly(cadre(-.93, -.942, .90, 1.115), 'noir', .008)
        poly(cadre(-.226, -.238, .52, 1.115), 'noir', .008)
        for b0, b1 in (((d1 - JEU, -.76),) if s > 0 else ((d0 + .02, -.76),)):
            cote(s, W - .004, .022, -b0, -b1, .60, .66, 'noir')
        z2, z3 = 1.215, zh - .035
        if s < 0:
            vitre(s, [(d0 - .06, z2), (d1 + .05, z2), (d1 + .05, z3), (h0 - .02, z3)])
            vitre(s, [(.36, z2), (.24, z2), (.12, z3), (.24, z3)], 'verre_clair', .010)
            cote(s, W + .003, .022, -.03, .11, 1.02, 1.06, 'noir')
        vitre(s, cadre(-.27, -.98, z2, z3))
        vitre(s, cadre(-1.10, -1.90, z2, z3))
        vitre(s, [(-1.30, z2), (-1.42, z2), (-1.54, z3), (-1.42, z3)], 'verre_clair', .010)
        cote(s, W + .003, .022, .78, .92, 1.02, 1.06, 'noir')
        retro(s, .82, 1.0, -.93, -.84, 1.20, 1.36, 'noir')
    # Prise d'air haute, côté droit.
    barre((-.87, -1.10, 1.08), (-.87, -.93, 1.18), .08, .08, 'noir')
    barre((-.87, -.94, 1.14), (-.80, -.68, 1.74), .07, .07, 'noir', bouts=False)
    bloc(-.86, -.74, -.76, -.62, 1.72, 1.84, 'noir', serre=.01)
    # Arrière : roue de secours, feux verticaux, échelle, pare-chocs.
    plaque(q['ar'], .07, .93, .12, .90, 'verre')
    reflet(q['ar'], .66, .14, .88, .10, .06)
    x, z = -.12, .95
    sans(tour([(-2.09, .37), (-2.26, .38), (-2.30, .33)], 12, 'caoutchouc', x=x, z=z), lambda c, n: n.y < -.9)
    sans(tour([(-2.28, .25), (-2.33, .22)], 10, 'blanc_sale', x=x, z=z), lambda c, n: n.y < -.9)
    decal(face(x - .07, x + .07, 0, 2.33, z - .07, z + .07, 'b'), [(.25, 0), (.75, 0), (1, .5), (.75, 1), (.25, 1), (0, .5)], 'noir', .006)
    for s in (1, -1):
        a, b = sorted((s * .70, s * .85))
        bloc(a, b, 2.02, 2.125, .72, 1.06, 'noir', 'f')
        a, b = sorted((s * .72, s * .83))
        bloc(a, b, 2.10, 2.145, .88, 1.03, 'neon_rouge', 'f', neon=True)
        bloc(a, b, 2.10, 2.140, .75, .85, 'orange', 'f')
    lame(W, -2.12, -2.22, -1.98, .44, .60, 'noir', .10)
    m = ((.72, 2.22, .46), (.36, 2.22, .46), (.36, 2.22, .58), (.72, 2.22, .58))
    plaque(m, 0, 1, .08, .92, 'blanc_sale', .006)
    texte(m, 'TB-640', .10, .90, .28, .72, 'noir', .010)
    for x in (.42, .64):
        barre((x, 2.15, .66), (x, 2.08, 1.76), .03, .03, 'metal', bouts=False)
    for i in range(4):
        t = i / 3.6 + .08
        barre((.42, 2.15 - .07 * t, .66 + 1.1 * t), (.64, 2.15 - .07 * t, .66 + 1.1 * t), .03, .025, 'metal', bouts=False)
    # Galerie chargée.
    zg, zr = 1.765, 1.855
    for x in (-.66, .66):
        barre((x, -.52, zr), (x, 1.90, zr), .035, .035, 'noir', bouts=False)
        for y in (-.50, .69, 1.88):
            bloc(x - .018, x + .018, y - .018, y + .018, 1.70, zr, 'noir', 'ud')
    for y in (-.52, 1.90):
        barre((-.675, y, zr), (.675, y, zr), .035, .035, 'noir')
    for i in range(5):
        y = -.25 + i * .48
        bloc(-.66, .66, y - .025, y + .025, zg - .02, zg, 'metal_fonce', 'dlr')
    bloc(-.60, -.06, .92, 1.72, zg, 1.895, 'bois', 'd')
    f = face(-.60, -.06, .92, 1.72, zg, 1.895, 'u')
    for v in (.24, .72):
        plaque(f, 0, 1, v, v + .06, 'bois_fonce', .004)
    for y in (1.02, 1.36):
        bloc(.14, .54, y, y + .26, zg, 1.890, 'rouge', 'd', serre=.02)
        plaque(face(.16, .52, y + .02, y + .24, zg, 1.890, 'u'), .30, .70, .38, .62, 'rouge_fonce', .004)
    tour([(-.56, .062), (.56, .062)], 6, 'tissu_beige', x=.45, z=zg + .062, axe='x')
    # Rampe de quatre projecteurs éteints.
    for x in (-.48, -.16, .16, .48):
        bloc(x - .11, x + .11, -.60, -.52, 1.735, 1.880, 'noir', 'd', serre=.01)
        plaque(face(x - .11, x + .11, -.60, -.52, 1.735, 1.880, 'f'), .14, .86, .16, .84, 'blanc', .006)
    p.fini()
    roues(ess, .94, r, .28, 'blanc_sale')
    places([(.40, .16, .84), (-.40, .16, .84), (.40, -.72, .84), (-.40, -.72, .84)])
    finir('voiture_tout_terrain', (.60, 2.19, .86))


for f in (voiture_sport, voiture_tout_terrain):
    f()
