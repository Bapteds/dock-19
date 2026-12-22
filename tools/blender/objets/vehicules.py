"""Berline usée, fourgon, voiture de police inventée. Avant vers -Y."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *


def passage(c, r, zc, bas, n=7):
    """Arc de passage de roue, de l'arrière vers l'avant."""
    t0 = math.asin((bas - zc) / r)
    return [(c - r * math.cos(t), zc + r * math.sin(t)) for t in (t0 + (math.pi - 2 * t0) * i / n for i in range(n + 1))]


def caisse(haut, roues, r, zc, bas, demi, chanfrein, color, retraits):
    """Coque : contour de côté avec passages de roue, bords supérieurs adoucis.
    haut = [(a, z)] de l'avant bas à l'arrière bas ; retraits = [(da, dz)] du bord latéral pour chaque point."""
    dessous = []
    for c in sorted(roues):
        dessous += passage(c, r, zc, bas)
    milieu = list(haut) + dessous
    bord = [(a + da, z + dz) for (a, z), (da, dz) in zip(haut, retraits)] + dessous
    k = demi - chanfrein
    coque = anneaux([[(x, -a, z) for a, z in p] for x, p in ((-demi, bord), (-k, milieu), (k, milieu), (demi, bord))], color)
    # Dessous et passages de roue dans l'ombre.
    lim = max(z for _, z in dessous) + .001
    return peindre(coque, 'noir', lambda c, n: abs(n.x) < .3 and c.z < lim and (n.z < -.3 or any(abs(-c.y - w) < r * 1.02 for w in roues) and abs(c.y) < max(a for a, _ in haut) - .06))


def roue(x, a, r, large, jante, enjoliveur=True):
    """Pneu chanfreiné, jante à branches du côté extérieur."""
    s = 1 if x > 0 else -1
    dehors, dedans = x, x - s * large
    e = [(dedans, r * .94), (dehors - s * .035, r), (dehors, r * .90)]
    tour(e, 14, 'caoutchouc', x=-a, z=r, axe='x')
    tour([(dehors - s * .01, r * .66), (dehors + s * .008, r * .60)], 10, jante, x=-a, z=r, axe='x')
    q = face(-dehors - .001, dehors + .001, -a - r, -a + r, 0, 2 * r, 'r') if s > 0 else face(dehors - .001, 1, -a - r, -a + r, 0, 2 * r, 'l')
    if s > 0:
        q = face(-1, dehors + .001, -a - r, -a + r, 0, 2 * r, 'r')
    if enjoliveur:
        for i in range(5):
            t = 2 * math.pi * i / 5 + .3
            c, d = math.cos(t), math.sin(t)
            P = lambda m, l: (.5 + (c * m - d * l) / 2, .5 + (d * m + c * l) / 2)
            decal(q, [P(.22, -.05), P(.50, -.12), P(.50, .12), P(.22, .05)], 'noir', .011)
    else:
        decal(q, [(.5 + .17 * math.cos(math.pi * i / 3), .5 + .17 * math.sin(math.pi * i / 3)) for i in range(6)], 'rouille', .011)


def serre(a0, a1, z0, demi, a2, a3, z1, haut, color, bombe=.04):
    """Habitacle : renvoie les quads (avant, arrière, gauche, droite) et le rectangle du toit. a0 avant bas, a3 arrière haut."""
    def r(x, av, ar, z):
        return [(-x, -av, z), (x, -av, z), (x, -ar, z), (-x, -ar, z)]
    b, h = r(demi, a0, a1, z0), r(haut, a2, a3, z1)
    t = r(haut - .07, a2 - .09, a3 + .08, z1 + bombe)
    anneaux([b, h, t], color)
    return {'av': (b[0], b[1], h[1], h[0]), 'ar': (b[2], b[3], h[3], h[2]),
            'l': (b[1], b[2], h[2], h[1]), 'r': (b[3], b[0], h[0], h[3]), 'toit': (t[0], t[1], t[2], t[3])}


def reflet(q, u, v0, v1, larg=.10, pente=.10, off=.012):
    decal(q, [(u, v0), (u + larg, v0), (u + larg + pente, v1), (u + pente, v1)], 'verre_clair', off)


def essuie_glaces(q):
    for u in (.16, .50):
        decal(q, [(u, .13), (u + .03, .10), (u + .30, .26), (u + .29, .30)], 'noir', .016)


def berline(k, body, capot, coffre, toit, police=False):
    """Trois volumes. k = allongement."""
    rnd = random.Random(7)
    roues = (-1.30 * k, 1.36 * k)
    av, ar = 2.15 * k, -2.15 * k
    haut = [(av - .06, .24), (av, .46), (av - .03, .70), (av - .16, .80), (.86 * k, .93), (-1.40 * k, .95), (ar + .12, .91), (ar + .01, .80), (ar, .46), (ar + .05, .24)]
    ret = [(-.06, 0), (-.09, 0), (-.09, -.02), (-.07, -.05), (0, -.05), (0, -.05), (.05, -.05), (.08, -.03), (.08, 0), (.05, 0)]
    caisse(haut, roues, .40, .33, .24, .90, .09, body, ret)
    capot_q = ((-.90, -(av - .16), .80), (.90, -(av - .16), .80), (.90, -.86 * k, .93), (-.90, -.86 * k, .93))
    coffre_q = ((-.90, 1.40 * k, .95), (.90, 1.40 * k, .95), (.90, -(ar + .12), .91), (-.90, -(ar + .12), .91))
    # Joints sombres puis panneaux posés dessus.
    plaque(capot_q, .09, .91, .05, .97, 'noir', .004)
    plaque(capot_q, .102, .898, .07, .95, capot, .010)
    for u in (.27, .70):
        decal(capot_q, [(u, .12), (u + .03, .12), (u + .03 + (.5 - u) * .1, .90), (u + (.5 - u) * .1, .90)], 'noir' if not police else 'gris_clair', .014)
    plaque(coffre_q, .09, .91, .08, .93, 'noir', .004)
    plaque(coffre_q, .102, .898, .12, .89, coffre, .010)
    # Habitacle.
    q = serre(.84 * k, -1.52 * k, .925, .81, .16 * k, -.98 * k, 1.375, .62, toit)
    plaque(q['av'], .06, .94, .08, .93, 'verre')
    reflet(q['av'], .56, .10, .91)
    reflet(q['av'], .72, .10, .91, .04)
    essuie_glaces(q['av'])
    plaque(q['ar'], .07, .93, .14, .92, 'verre')
    reflet(q['ar'], .24, .16, .90)
    for c, s in (('l', 1), ('r', -1)):
        U = (lambda u: u) if s > 0 else (lambda u: 1 - u)
        for u0, u1, w0, w1 in ((.10, .455, .10, .455), (.485, .80, .485, .80), (.825, .91, .825, .885)):
            pts = [(u0, .12), (u1, .12), (w1, .88), (w0, .88)]
            if s < 0:
                pts = [(U(u), v) for u, v in reversed(pts)]
            decal(q[c], pts, 'verre')
        reflet(q[c], U(.30) - .05, .14, .86, .06, .05)
    # Flancs : portes, baguette, poignées, bas de caisse, rétroviseurs.
    y0, y1 = -.93 * k, .87 * k
    for s, c in ((1, 'l'), (-1, 'r')):
        cote = 'r' if s > 0 else 'l'
        fl = face(-.90, .90, y0, y1, .25, .87, cote)
        U = (lambda y: (y - y0) / (y1 - y0)) if s > 0 else (lambda y: (y1 - y) / (y1 - y0))
        if police:
            plaque(fl, 0, 1, .26, .90, 'bleu_police', .005)
            for i in range(12):
                plaque(fl, i / 12, (i + 1) / 12, .14, .26, 'jaune' if i % 2 else 'bleu_fonce', .005)
            texte(fl, 'POLICE', .10, .90, .36, .74, 'blanc', .016)
        elif s > 0:
            plaque(fl, *sorted((U(-.10), U(.62))), .03, .97, 'gris', .005)  # portière de récupération
        for y in (-.60 * k, .10, .80 * k):
            u = U(y)
            plaque(fl, u - .006, u + .006, .02, .98, 'noir', .012)
        for y in (-.06, .62 * k):
            x = s * .905
            bloc(min(x, x + s * .02), max(x, x + s * .02), y - .16, y - .02, .79, .82, 'acier', 'l' if s > 0 else 'r')
        x = s * .895
        bloc(min(x, x + s * .025), max(x, x + s * .025), -.92 * k, .86 * k, .245, .33, 'noir', 'l' if s > 0 else 'r')
        if not police:
            bloc(min(x, x + s * .022), max(x, x + s * .022), -.90 * k, .85 * k, .50, .54, 'metal_fonce', 'l' if s > 0 else 'r')
        x0, x1 = sorted((s * .80, s * .965))
        bloc(x0, x1, -.70 * k, -.60 * k, .97, 1.09, body if not police else 'noir', serre=.01)
        plaque(face(x0, x1, -.70 * k, -.60 * k, .98, 1.08, 'b'), .15, .85, .15, .85, 'verre_clair', .004)
        for a in roues:
            roue(s * .895, a, .33, .24, 'acier' if not police else 'gris_clair', police or not (s < 0 and a > 0))
    # Face avant : calandre, phares, clignotants, pare-chocs, plaque.
    y = -av
    bloc(-.42, .42, y - .012, y + .06, .50, .70, 'noir', 'b')
    for z in (.55, .62):
        bloc(-.40, .40, y - .024, y - .01, z, z + .022, 'acier', 'b')
    bloc(-.05, .05, y - .032, y - .01, .55, .65, 'laiton' if not police else 'bleu_police', 'b')
    for s in (1, -1):
        x0, x1 = sorted((s * .45, s * .80))
        bloc(x0, x1, y - .020, y + .10, .52, .71, 'metal_fonce', 'b')
        bloc(x0 + .03, x1 - .03, y - .034, y, .545, .685, 'phare', 'b', neon=True)
        x0, x1 = sorted((s * .81, s * .895))
        bloc(x0, x1, y + .045, y + .20, .55, .67, 'neon_orange' if police else 'orange', 'b')
    pc = 'noir' if police else 'metal'
    for sens, bout in ((1, av), (-1, -ar)):
        Y = lambda d: -sens * (bout + d)
        ring = lambda z: [(-.89, Y(-.22), z), (-.89, Y(-.04), z), (-.76, Y(.045), z), (.76, Y(.045), z), (.89, Y(-.04), z), (.89, Y(-.22), z)]
        anneaux([ring(.27), ring(.45)], pc)
        qf = face(-.76, .76, Y(.045), -Y(.045), .27, .45, 'f') if sens > 0 else face(-.76, .76, -Y(.045), Y(.045), .27, .45, 'b')
        plaque(qf, .02, .98, .40, .60, 'noir' if not police else 'gris', .003)
        plaque(qf, .36, .64, .12, .88, 'blanc_sale', .006)
        texte(qf, 'CL-407' if not police else 'PL-027', .39, .61, .28, .72, 'noir', .009)
    # Face arrière : feux, bandeau.
    y = -ar
    bloc(-.50, .50, y - .06, y + .010, .56, .76, 'noir' if not police else 'bleu_police', 'f')
    for s in (1, -1):
        x0, x1 = sorted((s * .50, s * .81))
        bloc(x0, x1, y - .08, y + .018, .56, .76, 'rouge_fonce', 'f')
        # Berline : feu arrière droit cassé.
        mort = not police and s < 0
        bloc(x0 + .03, x1 - .03, y, y + .032, .60, .69, 'rouge_fonce' if mort else 'neon_rouge', 'f', neon=not mort)
        bloc(x0 + .03, x1 - .03, y, y + .030, .70, .735, 'orange', 'f')
    tour([(ar - .06, .035), (ar + .15, .035)], 6, 'metal_fonce', x=.52, z=.24)
    tour([(ar - .062, .022), (ar, .022)], 6, 'noir', x=.52, z=.24)
    return q, capot_q, coffre_q, av


def voiture_a():
    debut()
    # Capot et portière de récupération, rouille : une épave qui roule.
    q, capot, coffre, av = berline(1.0, 'tissu_beige', 'brique', 'tissu_beige', 'tissu_beige')
    for quad, u, v, t in ((capot, .74, .30, .07), (coffre, .22, .5, .09), (q['toit'], .75, .22, .10), (q['toit'], .22, .80, .07)):
        r = random.Random(int(u * 100))
        decal(quad, [(u + t * (.6 + .5 * r.random()) * math.cos(i * math.pi / 3), v + 1.4 * t * (.6 + .5 * r.random()) * math.sin(i * math.pi / 3)) for i in range(6)], 'rouille', .016)
    for s, c in ((1, 'r'), (-1, 'l')):
        for y0, y1 in ((.90, 1.68), (-1.74, -.96)):
            f = face(-.90, .90, y0, y1, .70, .80, c)
            decal(f, [(.12, .35), (.88, .35), (.70, .80), (.30, .62)], 'rouille', .004)
    # Toit ouvrant scotché et antenne tordue.
    plaque(q['toit'], .22, .78, .28, .58, 'verre', .006)
    plaque(q['toit'], .46, .54, .24, .62, 'gris_clair', .012)
    barre((.70, 1.62, .94), (.74, 1.80, 1.36), .014, .014, 'acier')
    fusion('voiture_a')
    clan.empty('phare_g', (.625, -av - .04, .615))
    clan.empty('phare_d', (-.625, -av - .04, .615))
    exporter('voiture_a', dos=True)


def voiture_police():
    debut()
    k = 4.6 / 4.4
    q, capot, coffre, av = berline(k, 'blanc', 'blanc', 'bleu_police', 'blanc', police=True)
    # Capot : chevron bleu et jaune. Toit et coffre : numéro lisible d'en haut.
    decal(capot, [(.34, .10), (.5, .22), (.66, .10), (.66, .42), (.5, .54), (.34, .42)], 'bleu_police', .016)
    decal(capot, [(.34, .46), (.5, .58), (.66, .46), (.66, .54), (.5, .66), (.34, .54)], 'jaune', .016)
    plaque(q['toit'], .10, .90, .50, .92, 'bleu_police', .006)
    texte(q['toit'], '027', .24, .76, .57, .85, 'blanc', .012)
    texte(coffre[2:] + coffre[:2], 'POLICE', .20, .80, .30, .66, 'blanc', .016)
    # Rampe lumineuse.
    y0, y1 = .10, .32
    for x in (-.40, .40):
        bloc(x - .05, x + .05, y0 + .03, y1 - .03, 1.38, 1.46, 'noir', 'ud')
    bloc(-.60, .60, y0, y1, 1.45, 1.49, 'noir')
    bloc(-.11, .11, y0 + .02, y1 - .02, 1.49, 1.57, 'gris_clair', 'd', serre=.01)
    for x0, x1, c in ((.12, .59, 'neon_bleu'), (-.59, -.12, 'neon_rouge')):
        bloc(x0, x1, y0 + .01, y1 - .01, 1.49, 1.59, c, 'd', neon=True, serre=.02)
        for i in (1, 2):
            x = x0 + (x1 - x0) * i / 3
            bloc(x - .008, x + .008, y0 + .002, y1 - .002, 1.49, 1.597, 'noir', 'd')
    # Pare-buffle, projecteur, antennes.
    y = -av
    for x in (-.30, .30):
        barre((x, y - .065, .28), (x, y - .065, .76), .045, .04, 'noir')
    for z in (.50, .74):
        barre((-.38, y - .068, z), (.38, y - .068, z), .035, .035, 'noir')
    for x in (-.45, .45):
        barre((x, 1.50 * k, .94), (x, 1.62 * k, 1.42), .014, .014, 'noir')
    fusion('voiture_police')
    clan.empty('gyro_bleu', (.36, .21, 1.56))
    clan.empty('gyro_rouge', (-.36, .21, 1.56))
    clan.empty('phare_g', (.625, -av - .04, .615))
    clan.empty('phare_d', (-.625, -av - .04, .615))
    exporter('voiture_police', dos=True)


def voiture_b():
    debut()
    roues = (-1.45, 1.58)
    av, ar = 2.40, -2.40
    haut = [(av - .05, .28), (av, .50), (av - .03, .98), (av - .16, 1.10), (1.66, 1.26), (1.02, 1.98), (.84, 2.05), (ar + .12, 2.05), (ar, 1.93), (ar, .50), (ar + .03, .28)]
    ret = [(-.05, 0), (-.08, 0), (-.08, -.03), (-.07, -.06), (-.03, -.05), (-.05, -.07), (-.02, -.09), (.04, -.09), (.07, -.04), (.06, 0), (.04, 0)]
    caisse(haut, roues, .42, .35, .28, .93, .10, 'blanc_sale', ret)
    # Capot, pare-brise.
    capot = ((-.93, -(av - .16), 1.10), (.93, -(av - .16), 1.10), (.93, -1.66, 1.26), (-.93, -1.66, 1.26))
    plaque(capot, .08, .92, .06, .92, 'noir', .004)
    plaque(capot, .092, .908, .09, .89, 'blanc_sale', .010)
    plaque(capot, .30, .70, .66, .80, 'noir', .014)
    pb = ((-.83, -1.66, 1.26), (.83, -1.66, 1.26), (.83, -1.02, 1.98), (-.83, -1.02, 1.98))
    plaque(pb, .02, .98, .05, .93, 'verre')
    reflet(pb, .54, .07, .91)
    reflet(pb, .70, .07, .91, .04)
    essuie_glaces(pb)
    toit = ((-.83, -.84, 2.05), (.83, -.84, 2.05), (.83, 2.28, 2.05), (-.83, 2.28, 2.05))
    for v in (.12, .30, .48, .66, .84):
        plaque(toit, .04, .96, v, v + .025, 'gris_clair', .005)
    # Galerie de toit : échelle et tubes.
    for y in (-.40, .60, 1.70):
        bloc(-.76, .76, y - .025, y + .025, 2.09, 2.12, 'metal_fonce')
        for x in (-.72, .72):
            bloc(x - .025, x + .025, y - .025, y + .025, 2.04, 2.10, 'metal_fonce', 'ud')
    for x in (.18, .54):
        bloc(x - .025, x + .025, -.62, 2.00, 2.12, 2.17, 'bois_clair', 'd')
    for i in range(8):
        y = -.48 + i * .33
        bloc(.20, .52, y - .02, y + .02, 2.13, 2.155, 'bois_clair', 'lr')
    for x, c in ((-.30, 'orange'), (-.42, 'gris_clair'), (-.54, 'orange')):
        tour([(-1.95, .045), (.55, .045)], 6, c, x=x, z=2.165)
    # Flancs.
    for s, c in ((1, 'r'), (-1, 'l')):
        y0, y1 = -1.85, 2.30
        fl = face(-.93, .93, y0, y1, .30, 1.93, c)
        U = (lambda y: (y - y0) / (y1 - y0)) if s > 0 else (lambda y: (y1 - y) / (y1 - y0))
        V = lambda z: (z - .30) / 1.63
        def poly(pts, color, off):
            p = [(U(y), V(z)) for y, z in pts]
            decal(fl, p if s > 0 else p[::-1], color, off)
        # Vitre de cabine, en suivant la pente du pare-brise.
        poly([(-1.44, 1.29), (-.42, 1.29), (-.42, 1.83), (-.98, 1.83)], 'verre', .006)
        poly([(-.90, 1.31), (-.76, 1.31), (-.60, 1.81), (-.74, 1.81)], 'verre_clair', .010)
        # Bande et marque inventée : un losange orange.
        poly([(-.24, .98), (2.24, .98), (2.24, 1.10), (-.24, 1.10)], 'orange', .005)
        texte(fl, 'COLIS ROVA', *sorted((U(.28), U(1.98))), V(1.24), V(1.50), 'orange', .006)
        poly([(-.12, 1.37), (.03, 1.20), (.18, 1.37), (.03, 1.54)], 'orange', .006)
        # Joints de portes, rail de porte coulissante.
        for y, z0, z1 in ((-1.10, .34, 1.27), (-.34, .34, 1.88), (.84 if s < 0 else -.33, .80, 1.88)):
            poly([(y - .012, z0), (y + .012, z0), (y + .012, z1), (y - .012, z1)], 'gris_fonce', .010)
        poly([(-.30, 1.68), (2.10, 1.68), (2.10, 1.72), (-.30, 1.72)], 'gris', .008)
        # Boue et rouille au bas.
        poly([(-1.08, .31), (.98, .31), (.98, .44), (.40, .52), (-.30, .43), (-1.08, .50)], 'crepi', .004)
        poly([(2.02, .74), (2.24, .74), (2.20, .92), (2.06, .84)], 'rouille', .004)
        x = s * .925
        sans = 'l' if s > 0 else 'r'
        bloc(min(x, x + s * .03), max(x, x + s * .03), -1.12, .99, .27, .36, 'noir', sans)
        bloc(min(x, x + s * .025), max(x, x + s * .025), -.52, -.38, 1.12, 1.16, 'noir', sans)
        bloc(min(x, x + s * .025), max(x, x + s * .025), -.28, -.24, 1.10, 1.26, 'noir', sans)
        x0, x1 = sorted((s * .90, s * .995))
        bloc(x0, x1, -1.42, -1.32, 1.30, 1.56, 'noir', serre=.01)
        for a in roues:
            roue(s * .925, a, .35, .24, 'metal', True)
    # Avant.
    y = -av
    bloc(-.46, .46, y - .012, y + .06, .66, .92, 'noir', 'b')
    for z in (.71, .78, .85):
        bloc(-.44, .44, y - .022, y - .01, z, z + .02, 'gris', 'b')
    decal(face(-.10, .10, y - .024, 0, .69, .89, 'f'), [(.5, 0), (1, .5), (.5, 1), (0, .5)], 'orange', .004)
    for s in (1, -1):
        x0, x1 = sorted((s * .49, s * .81))
        bloc(x0, x1, y - .02, y + .10, .66, .94, 'metal_fonce', 'b')
        bloc(x0 + .03, x1 - .03, y - .034, y, .73, .91, 'phare', 'b', neon=True)
        bloc(x0 + .03, x1 - .03, y - .032, y, .675, .715, 'orange', 'b')
    for sens, bout in ((1, av), (-1, -ar)):
        Y = lambda d: -sens * (bout + d)
        ring = lambda z: [(-.92, Y(-.20), z), (-.92, Y(-.04), z), (-.78, Y(.05), z), (.78, Y(.05), z), (.92, Y(-.04), z), (.92, Y(-.20), z)]
        anneaux([ring(.30), ring(.54)], 'gris_fonce')
        qf = face(-.78, .78, Y(.05), -Y(.05), .30, .54, 'f') if sens > 0 else face(-.78, .78, -Y(.05), Y(.05), .30, .54, 'b')
        plaque(qf, .36, .64, .25, .82, 'blanc', .005)
        texte(qf, 'RV-318', .39, .61, .37, .70, 'noir', .009)
    # Arrière : deux portes battantes vitrées, feux verticaux.
    dos = face(-.83, .83, 0, -ar, .55, 1.92, 'b')
    plaque(dos, .494, .506, 0, 1, 'noir', .006)
    for u0, u1 in ((.10, .44), (.56, .90)):
        plaque(dos, u0, u1, .56, .90, 'verre', .006)
        reflet(dos, u0 + .06, .58, .88, .06, .06, .010)
    plaque(dos, .08, .92, .30, .38, 'orange', .005)
    bloc(-.10, -.04, -ar, -ar + .03, .98, 1.14, 'noir', 'f')
    for s in (1, -1):
        x0, x1 = sorted((s * .76, s * .86))
        bloc(x0, x1, -ar - .08, -ar + .015, .62, 1.12, 'rouge_fonce', 'f')
        bloc(x0 + .015, x1 - .015, -ar, -ar + .028, .84, 1.09, 'neon_rouge', 'f', neon=True)
        bloc(x0 + .015, x1 - .015, -ar, -ar + .026, .66, .80, 'orange', 'f')
    fusion('voiture_b')
    clan.empty('phare_g', (.65, -av - .04, .82))
    clan.empty('phare_d', (-.65, -av - .04, .82))
    exporter('voiture_b', dos=True)


voiture_a()
voiture_police()
voiture_b()
