"""Lieux, 2 : manger, danser, s'entraîner. Table, fourneau, piste, platines, tapis de course, ring, casiers."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *


def lieu_table_resto():
    debut()
    # Nappe blanche qui tombe en pans, chemin rouge, quatre couverts, bougie ; chaises rouges.
    n = 8
    garde(clan.mesh('socle', ovale(0, 0, .24, .24, .012, 8), [tuple(range(8))], 'bois_fonce'))
    tige((0, 0, 0), (0, 0, .5), .08, 'bois_fonce')
    jupe = [(.60 * math.cos(2 * math.pi * (i + .5) / n), .60 * math.sin(2 * math.pi * (i + .5) / n), .50 if i % 2 else .58) for i in range(n)]
    bandes([jupe, ovale(0, 0, .58, .58, .74, n), ovale(0, 0, .55, .55, .76, n)], 'blanc_sale', 'blanc')
    garde(clan.mesh('centre', ovale(0, 0, .24, .24, .764, 8), [tuple(range(8))], 'rouge_fonce'))
    for i in range(4):
        a = i * math.pi / 2
        x, y = .37 * math.cos(a), .37 * math.sin(a)
        disque(x, y, .125, .768, 'laiton', 7)
        disque(x, y, .10, .772, 'blanc_sale', 7)
        disque(x, y, .045, .776, ('orange', 'vert', 'rouge', 'jaune')[i], 5)
        # Verre à la droite du couvert.
        gx, gy = .33 * math.cos(a + .52), .33 * math.sin(a + .52)
        anneaux([ovale(gx, gy, .012, .012, .762, 4), ovale(gx, gy, .032, .032, .88, 4)], 'verre_clair')
    tour([(.764, .035), (.80, .03)], 6, 'laiton', axe='z')
    bloc(-.014, .014, -.014, .014, .80, .90, 'fenetre_chaude', 'd', serre=.008)
    def chaise_resto():
        for x in (-.18, .18):
            tige((x, -.18, 0), (x, -.18, .43), .035, 'bois_fonce')
            tige((x, .19, 0), (x, .19, .84), .035, 'bois_fonce')
        bloc(-.21, .21, -.21, .20, .42, .48, 'rouge', 'd')
        bloc(-.21, .21, .17, .215, .58, .87, 'rouge', 'd')
    for i in range(4):
        a = i * 90
        groupe(chaise_resto, .785 * math.sin(math.radians(a)), .785 * math.cos(math.radians(a)), -a)
    livrer('lieu_table_resto', libre=True)


def lieu_fourneau():
    debut()
    h = .90
    # Piano d'inox : fours, bandeau de boutons, tableau et étagère de casseroles.
    bloc(-1.5, 1.5, -.42, .5, .10, h, 'acier', 'd')
    bloc(-1.46, 1.46, -.36, .46, 0, .10, 'gris_nuit', 'ud')
    q = face(-1.5, 1.5, -.42, .5, .10, h, 'f')
    plaque(q, 0, 1, .82, .97, 'metal_fonce', .006)
    for i in range(5):
        plaque(q, .08 + i * .20, .11 + i * .20, .86, .93, 'rouge' if i % 3 == 0 else 'laiton', .012)
    for u0, u1 in ((.03, .34), (.36, .67)):
        plaque(q, u0, u1, .08, .76, 'metal', .006)
        plaque(q, u0 + .05, u1 - .05, .20, .56, 'noir', .010)
        plaque(q, u0 + .06, u1 - .06, .22, .34, 'neon_orange', .014, neon=True)
        tige((-1.5 + 3 * u0 + .06, -.46, .66), (-1.5 + 3 * u1 - .06, -.46, .66), .035, 'laiton')
    plaque(q, .69, .97, .08, .76, 'gris_clair', .006)
    bloc(-1.5, 1.5, .42, .5, h, 1.80, 'acier', 'd')
    bloc(-1.5, 1.5, .16, .42, 1.48, 1.52, 'metal', 'b')
    t = face(-1.5, 1.5, -.42, .5, .10, h, 'u')
    plaque(t, .02, .64, .08, .86, 'noir', .004)
    # Six feux : couronne bleue et orange, grille ; trois casseroles et une poêle.
    feux = [(-1.20 + i * .62, y) for i in range(3) for y in (-.20, .18)]
    for i, (x, y) in enumerate(feux):
        disque(x, y, .15, h + .008, 'neon_bleu', 6, neon=True)
        plaque(face(x - .21, x + .21, y - .02, y + .02, 0, h + .02, 'u'), 0, 1, 0, 1, 'gris_fonce', 0)
    for i, r, hh, c, d in ((1, .17, .22, 'laiton', 'orange'), (2, .15, .14, 'rouge', 'jaune'), (5, .16, .18, 'acier', 'vert')):
        x, y = feux[i]
        bandes([ovale(x, y, r, r, h + .02, 6), ovale(x, y, r, r, h + hh, 6), ovale(x, y, r * .82, r * .82, h + hh - .02, 6)], c, d)
    x, y = feux[4]
    bandes([ovale(x, y, .13, .13, h + .02, 6), ovale(x, y, .18, .18, h + .07, 6)], 'gris_nuit', 'orange')
    tige((x + .16, y, h + .06), (x + .38, y, h + .09), .035, 'bois_fonce')
    # Plan de travail à droite : planche, légumes, couteau, assiettes prêtes.
    bloc(.50, .98, -.32, .10, h, h + .03, 'bois_clair', 'd')
    for px, py, c in ((.62, -.05, 'rouge'), (.74, -.16, 'vert'), ):
        bloc(px - .05, px + .05, py - .05, py + .05, h + .03, h + .10, c, 'd', serre=.02)
    plaque(face(.50, .98, -.32, .10, h, h + .03, 'u'), .66, .92, .30, .38, 'blanc', .004)
    for px, py in ((1.24, -.22), (1.24, .10)):
        disque(px, py, .14, h + .012, 'blanc', 8)
        disque(px, py, .07, h + .018, 'rouge_fonce', 6)
    # Casseroles pendues sous l'étagère, piles d'assiettes dessus.
    for i, (r, c) in enumerate(((.13, 'laiton'), (.10, 'laiton'), (.12, 'acier'), (.09, 'laiton'))):
        x = -.95 + i * .36
        rond(x, 1.22, r, .34, c, 7)
        rond(x, 1.22, r * .72, .334, 'metal_fonce', 6)
        tige((x, .37, 1.22 + r), (x, .37, 1.48), .025, c)
    for x, c in ((-.8, 'blanc'), (.9, 'petrole')):
        bandes([ovale(x, .29, .12, .12, 1.52, 6), ovale(x, .29, .13, .13, 1.64, 6)], c, c)
    livrer('lieu_fourneau', [('neon', (-.6, 0, h + .1))])


def lieu_piste_danse():
    debut()
    # Cadre d'acier et 36 dalles : roses, violettes, bleues, cyan, une sur quatre éteinte. Se répète sans couture.
    bloc(-2, 2, -2, 2, 0, .085, 'gris_nuit', 'd')
    motif = ['neon_rose', 'neon_violet', None, 'neon_bleu', 'neon_cyan', 'neon_violet', None]
    n, p = 6, 4 / 6
    for i in range(n):
        for j in range(n):
            c = motif[(i * 2 + j * 3 + (i * j) % 3) % 7]
            a, b = -2 + i * p + .035, -2 + j * p + .035
            garde(clan.mesh('dalle', [(a, b, .10), (a + p - .07, b, .10), (a + p - .07, b + p - .07, .10), (a, b + p - .07, .10)], [(0, 1, 2, 3)], c or 'bleu_fonce', neon=bool(c)))
    livrer('lieu_piste_danse', [('neon', (0, 0, .1))])


def lieu_platines():
    debut()
    # Façade à barres lumineuses, plateau noir, deux platines, table de mixage, enceintes aux bouts.
    bloc(-.66, .66, -.44, .40, 0, .92, 'noir', 'd')
    q = face(-.66, .66, -.44, .40, 0, .92, 'f')
    for i, v in enumerate((.35, .62, .88, .55, .95, .70, .42, .80, .50)):
        plaque(q, .05 + i * .102, .125 + i * .102, .08, v, ('neon_rose', 'neon_violet', 'neon_cyan')[i % 3], .006, neon=True)
    bloc(-.70, .70, -.5, .46, .92, .98, 'gris_fonce', '')
    for x in (-.42, .42):
        bloc(x - .25, x + .25, -.26, .24, .98, 1.03, 'gris_clair', 'd')
        disque(x - .02, -.02, .21, 1.038, 'noir', 12)
        disque(x - .02, -.02, .075, 1.044, 'neon_orange' if x < 0 else 'neon_cyan', 8, neon=True)
        disque(x - .02, -.02, .018, 1.05, 'blanc', 5)
        tige((x + .20, .18, 1.06), (x + .10, -.06, 1.06), .025, 'laiton')
    bloc(-.14, .14, -.26, .24, .98, 1.05, 'gris_nuit', 'd')
    m = face(-.14, .14, -.26, .24, .98, 1.05, 'u')
    for i in range(3):
        plaque(m, .14 + i * .27, .26 + i * .27, .52, .90, ('neon_vert', 'neon_or', 'neon_rouge')[i], .004, neon=True)
        plaque(m, .16 + i * .27, .22 + i * .27, .10, .42, 'gris_clair', .004)
    # Enceintes : deux cônes chacune, un anneau violet.
    for s in (-1, 1):
        a, b = sorted((s * 1.0, s * .70))
        bloc(a, b, -.42, .38, 0, 1.30, 'gris_nuit', 'd')
        e = face(a, b, -.42, .38, 0, 1.30, 'f')
        for v, r in ((.30, .13), (.74, .10)):
            for k, c, o in ((1, 'neon_violet', .004), (.86, 'noir', .008), (.38, 'gris', .012)):
                decal(e, [(.5 + r * k / .30 * math.cos(2 * math.pi * i / 8), v + r * k / 1.30 * math.sin(2 * math.pi * i / 8)) for i in range(8)], c, o, neon=c.startswith('neon'))
        plaque(face(a, b, -.42, .38, 0, 1.30, 'u'), .08, .92, .06, .94, 'gris_fonce', .004)
    # Casque posé, micro.
    barre((-.10, .34, .99), (.10, .34, .99), .05, .03, 'rouge')
    for s in (-1, 1):
        bloc(s * .11 - .035, s * .11 + .035, .29, .39, .98, 1.03, 'rouge', 'd')
    livrer('lieu_platines', [('neon', (0, -.44, .6))])


def lieu_tapis_course():
    debut()
    # Le coureur regarde vers le fond (+Y) : console au fond, bande noire devant.
    bloc(-.50, .50, -1.0, .86, .04, .17, 'gris_clair', 'd')
    bloc(-.40, .40, .50, 1.0, 0, .30, 'gris_nuit', 'd', serre=.05)
    t = face(-.50, .50, -1.0, .86, .04, .17, 'u')
    plaque(t, .15, .85, .02, .80, 'caoutchouc', .005)
    for v in (.12, .28, .44, .60):
        plaque(t, .46, .54, v, v + .07, 'blanc_sale', .010)
    for u in (.03, .90):
        plaque(t, u, u + .07, .02, .80, 'orange', .006)
    for x in (-.40, .40):
        bloc(x - .05, x + .05, -.96, -.80, 0, .05, 'noir', 'u')
        barre((x, .72, .16), (x, .56, 1.12), .07, .09, 'gris_nuit')
        barre((x, .56, .94), (x, .02, .90), .055, .055, 'caoutchouc')
        barre((x, .02, .90), (x, .50, .40), .04, .04, 'metal')
    bloc(-.46, .46, .44, .64, 1.04, 1.14, 'gris_nuit', '')
    v = [(-.32, .46, 1.12), (.32, .46, 1.12), (.32, .60, 1.40), (-.32, .60, 1.40)]
    garde(clan.mesh('ecran', v, [(0, 1, 2, 3)], 'noir'))
    garde(clan.mesh('dos', [(x, y + .03, z) for x, y, z in v], [(3, 2, 1, 0)], 'gris_fonce'))
    plaque(v, .05, .95, .08, .92, 'ecran', .004, neon=True)
    decal(v, [(.12, .25), (.32, .25), (.50, .60), (.68, .38), (.88, .70), (.88, .78), (.68, .47), (.50, .70), (.30, .34), (.12, .34)], 'petrole', .008)
    plaque(v, .12, .40, .78, .86, 'neon_orange', .008, neon=True)
    # Serviette et gourde.
    bloc(-.43, -.35, .10, .36, .93, .955, 'blanc', 'd')
    garde(clan.mesh('serviette', [(-.436, .36, .62), (-.436, .10, .62), (-.436, .10, .95), (-.436, .36, .95)], [(0, 1, 2, 3)], 'blanc'))
    bouteille(.36, .53, 1.14, .20, 'bleu', .04)
    livrer('lieu_tapis_course', [('neon', (0, .5, 1.3))])


def lieu_ring():
    debut()
    # Estrade à jupe rouge et noire, tapis clair avec une étoile, trois rangs de cordes, coins de couleur.
    z, k = .46, 2.36
    bloc(-k, k, -k, k, 0, z - .06, 'gris_nuit', 'ud')
    for s in 'fblr':
        q = face(-k, k, -k, k, 0, z - .06, s)
        plaque(q, 0, 1, .55, .85, 'rouge', .006)
        for i in range(1, 6):
            plaque(q, i / 6 - .004, i / 6 + .004, .06, .55, 'gris_fonce', .006)
    bloc(-2.46, 2.46, -2.40, 2.46, z - .06, z, 'bleu_fonce', 'd')
    garde(clan.mesh('tapis', [(-2.12, -2.12, z + .008), (2.12, -2.12, z + .008), (2.12, 2.12, z + .008), (-2.12, 2.12, z + .008)], [(0, 1, 2, 3)], 'blanc_sale'))
    disque(0, 0, .92, z + .014, 'bleu', 14)
    disque(0, 0, .80, z + .019, 'blanc_sale', 14)
    pts = [((.72 if i % 2 == 0 else .30) * math.cos(math.pi / 2 + i * math.pi / 5), (.72 if i % 2 == 0 else .30) * math.sin(math.pi / 2 + i * math.pi / 5)) for i in range(10)]
    garde(clan.mesh('etoile', [(x, y, z + .025) for x, y in pts] + [(0, 0, z + .025)], [(i, (i + 1) % 10, 10) for i in range(10)], 'rouge'))
    # Poteaux, coussins d'angle, sièges des deux coins.
    p = 2.24
    coins = ((-p, -p, 'blanc'), (p, -p, 'bleu'), (p, p, 'blanc'), (-p, p, 'rouge'))
    for x, y, c in coins:
        tour([(z, .07), (1.40, .07)], 6, 'metal_fonce', x=x, z=y, axe='z')
        sx, sy = -math.copysign(1, x), -math.copysign(1, y)
        d = Vector((sx, sy, 0)).normalized()
        o = Vector((x, y, 0)) + d * .15
        l = Vector((-d.y, d.x, 0)) * .13
        a = [tuple(o + e + Vector((0, 0, zz))) for zz in (.66,) for e in (-l - d * .06, l - d * .06, l + d * .06, -l + d * .06)]
        anneaux([a, [(px, py, 1.36) for px, py, _ in a]], c)
    # Cordes : rouge, blanche, bleue ; deux tendeurs par côté.
    for i in range(4):
        (x0, y0, _), (x1, y1, _) = coins[i], coins[(i + 1) % 4]
        for h, c in ((.74, 'bleu'), (1.02, 'blanc'), (1.30, 'rouge')):
            barre((x0, y0, h), (x1, y1, h), .05, .05, c, bouts=False)
        for t in (.33, .67):
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            tige((x, y, .72), (x, y, 1.32), .03, 'gris_clair')
    for x, y, c in ((p - .50, -p + .50, 'bleu'), (-p + .50, p - .50, 'rouge')):
        tige((x, y, z), (x, y, z + .38), .05, 'metal_fonce')
        tour([(z + .36, .17), (z + .43, .17)], 7, c, x=x, z=y, axe='z')
    # Gants oubliés au milieu d'un bord, marches devant.
    for x, y in ((1.2, .5), (1.42, .62)):
        coussin(x - .09, x + .09, y - .13, y + .13, z + .01, z + .15, 'rouge', .04)
        bloc(x - .06, x + .06, y + .13, y + .22, z + .01, z + .11, 'blanc', 'd')
    for i, h in enumerate((.15, .30)):
        bloc(-.45, .45, -2.5 + i * .07, -2.36, h - .15, h, 'metal', 'db')
        plaque(face(-.45, .45, -2.5 + i * .07, -2.36, 0, h, 'u'), .03, .97, .1, .9, 'jaune', .004)
    livrer('lieu_ring')


def lieu_casiers():
    debut()
    # Six casiers hauts, un ouvert avec serviette ; banc de lattes devant.
    bloc(-1.0, 1.0, .06, .5, 0, .10, 'gris_nuit', 'd')
    bloc(-1.0, 1.0, .08, .5, .10, 1.80, 'gris_fonce', 'd')
    anneaux([[(x, .06, 1.80), (x, .5, 1.80), (x, .5, 1.90), (x, .08, 1.82)] for x in (-1.0, 1.0)], 'gris_clair')
    q = face(-1.0, 1.0, .08, .5, .10, 1.80, 'f')
    for i in range(6):
        u0, u1 = i / 6 + .008, (i + 1) / 6 - .008
        if i == 4:
            plaque(q, u0, u1, .015, .985, 'noir', .003)
            plaque(q, u0 + .02, u1 - .05, .30, .72, 'blanc', .008)
            plaque(q, u0 + .02, u1 - .05, .36, .42, 'orange', .012)
            plaque(q, u0, u1, .78, .80, 'metal', .010)
            x = -1.0 + 2 * u0
            bloc(x - .02, x + .005, -.20, .08, .125, 1.775, 'orange', 'b')
            continue
        c = 'orange' if i % 2 else 'petrole'
        plaque(q, u0, u1, .015, .985, c, .010)
        for k in range(3):
            plaque(q, u0 + .035, u1 - .035, .86 + k * .032, .875 + k * .032, 'noir', .014)
        plaque(q, u1 - .030, u1 - .015, .46, .54, 'acier', .018)
        plaque(q, u0 + .05, u1 - .05, .74, .79, 'blanc_sale', .014)
    # Sac et chaussures dessus et dessous du banc.
    for y in (-.44, -.31, -.18):
        bloc(-.92, .92, y - .055, y + .055, .42, .46, 'bois_clair', '')
    for x in (-.75, .75):
        bloc(x - .03, x + .03, -.46, -.16, 0, .42, 'metal_fonce', 'ud')
    coussin(-.70, -.18, -.44, -.18, .46, .70, 'rouge', .06)
    barre((-.56, -.31, .72), (-.32, -.31, .72), .04, .03, 'noir')
    for s in (.20, .36):
        bloc(s - .05, s + .05, -.42, -.18, 0, .09, 'blanc', 'd', serre=.015)
    bouteille(.62, -.31, .46, .22, 'bleu', .04)
    bloc(-.80, -.35, .16, .44, 1.88, 1.89, 'gris_clair', 'd')
    livrer('lieu_casiers')


tout((lieu_table_resto, lieu_fourneau, lieu_piste_danse, lieu_platines, lieu_tapis_course, lieu_ring, lieu_casiers))
