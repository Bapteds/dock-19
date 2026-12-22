"""Voitures : berline usée, police inventée, taxi, compacte, coupé de luxe. Avant vers -Y."""
import os
import random
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _vehicule import *


def serre(a0, a1, z0, demi, a2, a3, z1, haut, color, bombe=.04):
    """Habitacle : renvoie le volume, les quads (avant, arrière, +x, -x) et le toit. a0 avant bas, a3 arrière haut."""
    def r(x, av, ar, z):
        return [(-x, -av, z), (x, -av, z), (x, -ar, z), (-x, -ar, z)]
    b, h = r(demi, a0, a1, z0), r(haut, a2, a3, z1)
    t = r(haut - .07, a2 - .09, a3 + .08, z1 + bombe)
    o = anneaux([b, h, t], color)
    return o, {'av': (b[0], b[1], h[1], h[0]), 'ar': (b[2], b[3], h[3], h[2]),
               'g': (b[1], b[2], h[2], h[1]), 'd': (b[3], b[0], h[0], h[3]), 'toit': (t[0], t[1], t[2], t[3])}


def auto(**kw):
    """Voiture à capot. Valeurs par défaut : la berline de la V1 ; k = allongement."""
    k = kw.get('k', 1.0)
    P = SimpleNamespace(**{**dict(
        W=.90, av=2.15 * k, ar=-2.15 * k, roues=(1.36 * k, -1.30 * k), zb=.925,
        cab=(.84 * k, -1.52 * k, .81, .16 * k, -.98 * k, 1.375, .62), coffre=True,
        vitres=((.485, .80, .485, .80), (.825, .91, .825, .885)), u_porte=(.09, .47), y_portes=(.80 * k,), poignees=(.62 * k,),
        body='tissu_beige', capot=None, malle=None, toit=None, porte=None, retro=None, jonc='metal_fonce', pc='metal', pc_bande='gris',
        nervures='noir', clignotant=('orange', False), embleme='laiton', immat='CL-407', feux=(.50, .81), feu_mort=False,
        phares=(.52, .71), calandre='h', bandeau='noir', flancs=None, sieges='cuir', echappement=True), **kw})
    W, av, ar, e = P.W, P.av, P.ar, P.W / .90
    a0, a1, demi, a2, a3, zt, haut_x = P.cab
    capot, malle, toit, porte_c = P.capot or P.body, P.malle or P.body, P.toit or P.body, P.porte or P.body
    Z = lambda z: z if z <= .46 else .46 + (z - .46) * (P.zb - .46) / .465
    c0, c1 = a0 + .02, a1 + .12

    haut = [(av - .06, .24), (av, .46), (av - .03, Z(.70)), (av - .16, Z(.80)), (c0, Z(.93))]
    ret = [(-.06, 0), (-.09, 0), (-.09, -.02), (-.07, -.05), (0, -.05)]
    if P.coffre:
        haut += [(c1, Z(.95)), (ar + .12, Z(.91))]
        ret += [(0, -.05), (.05, -.05)]
    else:
        haut += [(ar + .06, Z(.93))]
        ret += [(.04, -.05)]
    haut += [(ar + .01, Z(.80)), (ar, .46), (ar + .05, .24)]
    ret += [(.08, -.03), (.08, 0), (.05, 0)]
    coque = caisse(haut, P.roues, .40, .33, .24, W, .09, P.body, ret)
    # Joints sombres puis panneaux posés dessus.
    capot_q = ((-W, -(av - .16), Z(.80)), (W, -(av - .16), Z(.80)), (W, -c0, Z(.93)), (-W, -c0, Z(.93)))
    plaque(capot_q, .09, .91, .05, .97, 'noir', .004)
    plaque(capot_q, .102, .898, .07, .95, capot, .010)
    for u in (.27, .70):
        decal(capot_q, [(u, .12), (u + .03, .12), (u + .03 + (.5 - u) * .1, .90), (u + (.5 - u) * .1, .90)], P.nervures, .014)
    coffre_q = None
    if P.coffre:
        coffre_q = ((-W, -c1, Z(.95)), (W, -c1, Z(.95)), (W, -(ar + .12), Z(.91)), (-W, -(ar + .12), Z(.91)))
        plaque(coffre_q, .09, .91, .08, .93, 'noir', .004)
        plaque(coffre_q, .102, .898, .12, .89, malle, .010)
    # Habitacle.
    cabine, q = serre(a0, a1, P.zb, demi, a2, a3, zt, haut_x, toit)
    # Portière : le bas suit la caisse, le haut suit la vitre inclinée.
    uf, ur = P.u_porte
    m = lambda p, r, t: p + (r - p) * t
    bas = [(m(a0, a1, u)) for u in (uf, ur)]
    top = [(m(a2, a3, u)) for u in (uf, ur)]
    v = .93
    p = Porte([(.345, *bas, W), (Z(.88), *bas, W), (P.zb + .008, *bas, demi + .004),
               (m(P.zb, zt, v), m(bas[0], top[0], v), m(bas[1], top[1], v), m(demi, haut_x, v) + .004)], porte_c, (coque, cabine))
    for x in (.36, -.36):
        siege(x, min(.12, bas[1] + .40), .49, P.sieges)
    volant(.36, bas[0] - .16, .80)
    n0 = len(_outils._pieces)
    plaque(p.quad(2), .07, .94, .07, .92, 'verre', .004)
    reflet(p.quad(2), .42, .09, .90, .08, .05, .008)
    y1 = -bas[1]
    cote(1, W + .005, .02, y1 - .20, y1 - .06, Z(.79), Z(.82), 'acier')
    if P.jonc:
        cote(1, W - .005, .022, -bas[0], y1, Z(.50), Z(.54), P.jonc)
    p.prend(n0)

    plaque(q['av'], .06, .94, .08, .93, 'verre')
    reflet(q['av'], .56, .10, .91)
    reflet(q['av'], .72, .10, .91, .04)
    essuie_glaces(q['av'])
    plaque(q['ar'], .07, .93, .14, .92, 'verre')
    reflet(q['ar'], .24, .16, .90)
    for c, s in (('g', 1), ('d', -1)):
        U = (lambda u: u) if s > 0 else (lambda u: 1 - u)
        for u0, u1, w0, w1 in (P.vitres if s > 0 else ((uf + .012, ur - .015, uf + .012, ur - .015), *P.vitres)):
            pts = [(u0, .12), (u1, .12), (w1, .88), (w0, .88)]
            decal(q[c], pts if s > 0 else [(U(u), t) for u, t in reversed(pts)], 'verre')
    reflet(q['d'], .70 - .05, .14, .86, .06, .05)
    # Flancs : portes, baguette, poignées, bas de caisse, rétroviseurs.
    y0, y9 = -P.roues[0] + .43, -P.roues[1] - .43
    for s in (1, -1):
        n0 = len(_outils._pieces)
        fl, poly = flanc(s, W, y0, y9, .25, Z(.87))
        if P.flancs:
            P.flancs(s, fl, poly, y0, y9)
        for y in (P.y_portes if s > 0 else (-bas[0], y1, *P.y_portes)):
            rect(poly, y - .006, y + .006, .26, Z(.86), 'noir', .012)
        if s > 0:
            p.tranche(n0)
        for y in (P.poignees if s > 0 else (y1 - .04, *P.poignees)):
            cote(s, W + .005, .02, y - .16, y - .02, Z(.79), Z(.82), 'acier')
        cote(s, W - .005, .025, y0 - .03, y9 + .01, .245, .33, 'noir')
        if P.jonc:
            for b0, b1 in (((y0, -bas[0] - JEU), (y1 + JEU, y9)) if s > 0 else ((y0, y9),)):
                cote(s, W - .005, .022, b0, b1, Z(.50), Z(.54), P.jonc)
        yr = -bas[0] - .07
        retro(s, W - .10, W + .065, yr - .05, yr + .05, P.zb + .045, P.zb + .165, P.retro or P.body)
    # Face avant : calandre, phares, clignotants, pare-chocs, plaque.
    y = -av
    f0, f1 = P.phares
    if P.calandre == 'h':
        bloc(-.42 * e, .42 * e, y - .012, y + .06, Z(.50), Z(.70), 'noir', 'b')
        for z in (.55, .62):
            bloc(-.40 * e, .40 * e, y - .024, y - .01, Z(z), Z(z) + .022, 'acier', 'b')
        bloc(-.05, .05, y - .032, y - .01, Z(.55), Z(.65), P.embleme, 'b')
    else:
        bloc(-.31, .31, y - .030, y + .08, .47, Z(.74), 'acier', 'b')
        bloc(-.27, .27, y - .034, y, .49, Z(.70), 'noir', 'b')
        for i in range(7):
            x = -.24 + i * .08
            bloc(x - .012, x + .012, y - .042, y - .03, .49, Z(.70), 'acier', 'bud')
    for s in (1, -1):
        x0, x1 = sorted((s * .45 * e, s * .80 * e))
        bloc(x0, x1, y - .020, y + .10, Z(f0), Z(f1), 'metal_fonce', 'b')
        bloc(x0 + .03, x1 - .03, y - .034, y, Z(f0 + .025), Z(f1 - .025), 'phare', 'b', neon=True)
        x0, x1 = sorted((s * .81 * e, s * (W - .005)))
        bloc(x0, x1, y + .045, y + .20, Z(f0 + .03), Z(f1 - .04), P.clignotant[0], 'b')
    pare_chocs(W, av, ar, .27, .45, P.pc, P.immat, P.pc_bande)
    # Face arrière : feux, bandeau.
    y = -ar
    g0, g1 = P.feux[0] * e, P.feux[1] * e
    bloc(-g0, g0, y - .06, y + .010, Z(.56), Z(.76), P.bandeau, 'f')
    for s in (1, -1):
        x0, x1 = sorted((s * g0, s * g1))
        bloc(x0, x1, y - .08, y + .018, Z(.56), Z(.76), 'rouge_fonce', 'f')
        mort = P.feu_mort and s < 0
        bloc(x0 + .03, x1 - .03, y, y + .032, Z(.60), Z(.69), 'rouge_fonce' if mort else 'neon_rouge', 'f', neon=not mort)
        bloc(x0 + .03, x1 - .03, y, y + .030, Z(.70), Z(.735), 'orange', 'f')
    for x in ((.52,) if P.echappement is True else (.52, -.52)):
        tour([(ar - .06, .035), (ar + .15, .035)], 6, 'metal_fonce', x=x, z=.24)
        tour([(ar - .062, .022), (ar, .022)], 6, 'noir', x=x, z=.24)
    p.fini()
    roues(P.roues, W - .005)
    arr = a1 * .45 - .10
    places([(.36, min(.12, bas[1] + .40), .49), (-.36, min(.12, bas[1] + .40), .49), (.34, arr, .49), (-.34, arr, .49)])
    return q, capot_q, coffre_q, av


def phare(av, x=.625, z=.615):
    return (x, av + .04, z)


def voiture_a():
    debut()
    # Capot et portière de récupération, rouille : une épave qui roule.
    q, capot, coffre, av = auto(capot='brique', porte='gris', feu_mort=True)
    for quad, u, v, t in ((capot, .74, .30, .07), (coffre, .22, .5, .09), (q['toit'], .75, .22, .10), (q['toit'], .22, .80, .07)):
        r = random.Random(int(u * 100))
        decal(quad, [(u + t * (.6 + .5 * r.random()) * math.cos(i * math.pi / 3), v + 1.4 * t * (.6 + .5 * r.random()) * math.sin(i * math.pi / 3)) for i in range(6)], 'rouille', .016)
    for c in ('r', 'l'):
        for y0, y1 in ((.90, 1.68), (-1.74, -.96)):
            f = face(-.90, .90, y0, y1, .70, .80, c)
            decal(f, [(.12, .35), (.88, .35), (.70, .80), (.30, .62)], 'rouille', .004)
    # Toit ouvrant scotché et antenne tordue.
    plaque(q['toit'], .22, .78, .28, .58, 'verre', .006)
    plaque(q['toit'], .46, .54, .24, .62, 'gris_clair', .012)
    barre((.70, 1.62, .94), (.74, 1.80, 1.36), .014, .014, 'acier')
    finir('voiture_a', phare(av))


def voiture_police():
    debut()

    def livree(s, fl, poly, y0, y1):
        plaque(fl, 0, 1, .26, .90, 'bleu_police', .005)
        for i in range(12):
            plaque(fl, i / 12, (i + 1) / 12, .14, .26, 'jaune' if i % 2 else 'bleu_fonce', .005)
        texte(fl, 'POLICE', .10, .90, .36, .74, 'blanc', .016)
    q, capot, coffre, av = auto(k=4.6 / 4.4, body='blanc', malle='bleu_police', retro='noir', jonc=None, pc='noir', pc_bande=None, nervures='gris_clair',
                                clignotant=('neon_orange', False), embleme='bleu_police', immat='PL-027', bandeau='bleu_police', flancs=livree, sieges='gris_fonce')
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
    # Pare-buffle, antennes.
    y = -av
    for x in (-.30, .30):
        barre((x, y - .065, .28), (x, y - .065, .76), .045, .04, 'noir')
    for z in (.50, .74):
        barre((-.38, y - .068, z), (.38, y - .068, z), .035, .035, 'noir')
    k = 4.6 / 4.4
    for x in (-.45, .45):
        barre((x, 1.50 * k, .94), (x, 1.62 * k, 1.42), .014, .014, 'noir')
    finir('voiture_police', phare(av), (.36, -.21, 1.56))


def taxi():
    debut()

    def damier(s, fl, poly, y0, y1):
        n = 16
        for r in range(2):
            for i in range(r, n, 2):
                w = (y1 - y0) / n
                rect(poly, y0 + i * w, y0 + (i + 1) * w, .56 + r * .075, .635 + r * .075, 'noir', .005)
    k = 4.6 / 4.4
    q, capot, coffre, av = auto(k=k, body='jaune', cab=(.84 * k, -1.55 * k, .81, .20 * k, -1.02 * k, 1.44, .64), pc='gris_fonce', pc_bande=None,
                                embleme='noir', immat='TX-512', flancs=damier, sieges='gris_fonce', bandeau='noir')
    texte(coffre[2:] + coffre[:2], '512', .36, .64, .28, .68, 'noir', .016)
    t = q['toit']
    # Lanternon : socle noir, bloc blanc chaud.
    bloc(-.34, .34, .02, .28, 1.475, 1.505, 'noir', 'd')
    bloc(-.30, .30, .05, .25, 1.505, 1.645, 'phare', 'd', neon=True, serre=.03)
    plaque(t, .12, .88, .66, .72, 'noir', .005)
    clan.empty('neon', (0, .15, 1.58))
    finir('taxi', phare(av))


def voiture_c():
    debut()
    q, capot, _, av = auto(W=.815, av=1.85, ar=-1.85, roues=(1.17, -1.17), cab=(.74, -1.77, .735, .12, -1.40, 1.43, .58), coffre=False,
                           vitres=((.52, .86, .52, .84),), u_porte=(.09, .485), y_portes=(), poignees=(), body='petrole', pc='metal_fonce', pc_bande=None,
                           embleme='acier', immat='PT-206', feux=(.56, .85), sieges='gris')
    # Ouïes du montant arrière, trappe de toit, becquet, essuie-glace de hayon.
    for s, c in ((1, 'g'), (-1, 'd')):
        for i in range(4):
            u = .875 + i * .022
            pts = [(u, .16), (u + .010, .16), (u + .006, .70 - i * .06), (u - .004, .70 - i * .06)]
            decal(q[c], pts if s > 0 else [(1 - a, b) for a, b in reversed(pts)], 'noir', .006)
    plaque(q['toit'], .32, .68, .42, .60, 'noir', .006)
    plaque(q['toit'], .345, .655, .435, .585, 'metal_fonce', .010)
    bloc(-.54, .54, 1.30, 1.50, 1.435, 1.47, 'petrole', 'd')
    decal(q['ar'], [(.46, .15), (.50, .15), (.68, .55), (.66, .57)], 'noir', .016)
    finir('voiture_c', phare(av, .57))


def voiture_luxe():
    debut()
    q, capot, coffre, av = auto(W=.91, av=2.345, ar=-2.345, roues=(1.52, -1.42), zb=.82, cab=(.52, -1.80, .80, -.20, -1.16, 1.215, .61),
                                vitres=((.665, .90, .665, .85),), u_porte=(.09, .635), y_portes=(), poignees=(), body='noir', jonc='acier', pc='acier', pc_bande='noir',
                                nervures='acier', retro='acier', immat='VS-007', phares=(.60, .71), calandre='v', bandeau='acier', feux=(.40, .85),
                                sieges='rouge_fonce', echappement=2)
    # Filet chromé : ligne de ceinture sur toute la longueur, encadrement des vitres, arête du capot.
    for s in (1, -1):
        for a0, a1 in ((2.12, .57), (-1.72, -2.20)):
            cote(s, .90, .016, -a0, -a1, .715, .735, 'acier')
        c = q['g' if s > 0 else 'd']
        for u0, u1, v0, v1 in ((.02, .98, .93, .985),):
            plaque(c, u0, u1, v0, v1, 'acier', .010)
        for a in (1.52, -1.42):
            cote(s, .895, .018, -a - .50, -a - .42, .50, .53, 'acier')
    plaque(q['av'], .015, .05, .03, .96, 'acier', .008)
    plaque(q['av'], .95, .985, .03, .96, 'acier', .008)
    plaque(capot, .488, .512, .06, .95, 'acier', .018)
    bloc(-.012, .012, -2.22, -2.14, .70, .79, 'acier', 'd', serre=.004)
    finir('voiture_luxe', phare(av, z=.60))


for f in (voiture_a, voiture_police, voiture_c, voiture_luxe, taxi):
    f()
