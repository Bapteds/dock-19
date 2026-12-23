"""Lot 2 : meubles télé, tables de repas, bureau, bibliothèque, lave-linge, fauteuil, vitrine d'art."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _meubles import *


def meuble_tv_a():
    debut()
    pieds((-.72, .72), (-.18, .19), .12, .06, 'bois_fonce', .035)
    bloc(-.78, .78, -.23, .25, .11, .42, 'bois', 'u')
    bloc(-.80, .80, -.25, .25, .42, .46, 'bois_clair', '')
    f = face(-.78, .78, -.23, .25, .11, .42, 'f')
    plaque(f, .03, .36, .08, .92, 'bois_clair')
    plaque(f, .64, .97, .08, .92, 'bois_clair')
    plaque(f, .39, .61, .08, .92, 'noir')
    plaque(f, .40, .60, .12, .42, 'gris_fonce', .010)
    plaque(f, .57, .59, .22, .32, 'neon_vert', .014, neon=True)
    for u in (.32, .65):
        plaque(f, u, u + .03, .42, .58, 'metal_fonce', .012)
    # Téléviseur à tube : caisse épaisse, cul effilé.
    z0, z1 = .48, .98
    def r(a, b, c, d, y):
        return [(a, y, c), (b, y, c), (b, y, d), (a, y, d)]
    anneaux([r(-.42, .30, z0, z1, -.20), r(-.42, .30, z0, z1, -.03), r(-.26, .14, z0 + .04, z1 - .12, .22)], 'gris_fonce')
    for x in (-.36, .24):
        bloc(x - .04, x + .04, -.18, .10, .46, z0, 'noir', 'ud')
    q = face(-.42, .30, -.20, 0, z0, z1, 'f')
    plaque(q, .03, .80, .06, .94, 'noir', .004)
    decal(q, [(.08, .12), (.75, .12), (.77, .5), (.75, .88), (.08, .88), (.06, .5)], 'fenetre_froide', .012, neon=True)
    decal(q, [(.14, .66), (.30, .82), (.24, .84), (.12, .74)], 'blanc', .016, neon=True)
    for v in (.74, .56):
        decal(q, [(.86, v), (.93, v), (.95, v + .06), (.93, v + .12), (.86, v + .12), (.84, v + .06)], 'acier', .010)
    for v in (.12, .22, .32, .42):
        plaque(q, .84, .96, v, v + .04, 'noir', .008)
    # Antenne et cassettes.
    bloc(-.11, -.01, -.13, -.05, z1, 1.0, 'noir', 'd')
    barre((-.07, -.09, 1.0), (-.34, -.05, 1.10), .016, .016, 'acier')
    barre((-.05, -.09, 1.0), (.22, -.05, 1.10), .016, .016, 'acier')
    for i, c in enumerate(('rouge', 'noir', 'crepi_bleu')):
        o = bloc(.45, .70, -.12, .04, .46 + i * .04, .496 + i * .04, c, 'd')
        tourne(o, (.57, -.04, 0), 'Z', (6, -9, 14)[i])
    livrer('meuble_tv_a', [('neon', (-.10, -.22, .73))])


def meuble_tv_b():
    debut()
    bloc(-.88, .88, -.16, .19, 0, .07, 'laiton', 'ud')
    bloc(-.95, .95, -.225, .225, .07, .42, 'noir', '')
    f = face(-.95, .95, -.225, .225, .07, .42, 'f')
    for i in range(4):
        plaque(f, .008 + i * .248, .240 + i * .248, .05, .90, 'gris_nuit')
    plaque(f, 0, 1, .91, .97, 'laiton', .006)
    plaque(face(-.95, .95, -.225, .225, .07, .42, 'u'), .01, .99, .03, .97, 'gris_nuit', .003)
    # Écran plat.
    bloc(-.30, .30, -.03, .12, .42, .445, 'metal_fonce', 'd')
    bloc(-.06, .06, .03, .07, .445, .60, 'metal_fonce', 'ud')
    bloc(-.82, .82, .02, .07, .50, 1.40, 'noir', '')
    q = face(-.82, .82, .02, .07, .50, 1.40, 'f')
    plaque(q, .015, .985, .03, .975, 'bleu', .005, neon=True)
    decal(q, [(.015, .03), (.985, .03), (.985, .36), (.70, .52), (.44, .30), (.24, .46), (.015, .28)], 'petrole', .009, neon=True)
    decal(q, [(.68, .66), (.74, .60), (.80, .66), (.80, .76), (.74, .82), (.68, .76)], 'fenetre_froide', .009, neon=True)
    # Barre de son, console, manette, livres et boule en laiton.
    bloc(-.42, .42, -.14, -.05, .42, .485, 'metal_fonce', 'd')
    bloc(-.86, -.58, -.15, .05, .42, .47, 'blanc', 'd')
    plaque(face(-.86, -.58, -.15, .05, .42, .47, 'f'), .1, .3, .3, .7, 'neon_cyan', .003, neon=True)
    bloc(.56, .86, -.14, .06, .42, .455, 'rouge_fonce', 'd')
    bloc(.60, .84, -.11, .05, .455, .485, 'blanc_sale', 'd')
    tour([(.485, .025), (.53, .05), (.575, .025)], 6, 'laiton', x=.72, z=-.03, axe='z')
    livrer('meuble_tv_b', [('neon', (0, 0, .95))])


def _chaise(cx, cy, deg, bois, assise, h, pieds_avant=True, z=.44, l=.40):
    """Chaise, dossier vers +Y local, tournée puis posée."""
    k = l / 2
    o = [bloc(-k, k, -k, k, z - .04, z + .02, assise, 'd', serre=.012),
         bloc(-k, k, k - .035, k, h - .24, h, bois, 'd')]
    for s in (-1, 1):
        a, b = sorted((s * k, s * (k - .04)))
        o.append(bloc(a, b, k - .04, k, 0, h - .24, bois, 'ud' if pieds_avant else 'udl' if s > 0 else 'udr'))
        if pieds_avant:
            o.append(bloc(a, b, -k, -k + .04, 0, z - .04, bois, 'ud'))
    for p in o:
        tourne(p, (0, 0, 0), 'Z', deg)
        p.data.transform(Matrix.Translation((cx, cy, 0)))


def table_repas_a():
    debut()
    _chaise(-.54, -.02, 90, 'bois_clair', 'rouge_fonce', .80, l=.42)
    _chaise(.54, .03, -90, 'bois_clair', 'rouge_fonce', .80, l=.42)
    # Table et nappe à carreaux.
    for x in (-.44, .44):
        for y in (-.38, .38):
            bloc(x - .03, x + .03, y - .03, y + .03, 0, .66, 'bois', 'ud')
    bloc(-.50, .50, -.44, .44, .66, .70, 'bois', 'u')
    bloc(-.51, .51, -.45, .45, .58, .705, 'blanc_sale', 'd', serre=.008)
    t = face(-.502, .502, -.442, .442, 0, .705, 'u')
    for u in (.12, .37, .63, .88):
        plaque(t, u - .045, u + .045, 0, 1, 'rouge', .003)
    for v in (.14, .38, .62, .86):
        plaque(t, 0, 1, v - .05, v + .05, 'rouge', .005)
    # Deux assiettes, bouteille, tasse, cendrier.
    for x, y in ((-.27, -.04), (.27, .05)):
        disque(x, y, .125, .714, 'blanc')
        disque(x, y, .075, .718, 'blanc_sale', 6)
    tour([(.70, .04), (.76, .04), (.80, .016)], 6, 'vert_fonce', x=.02, z=.22, axe='z')
    tour([(.70, .035), (.775, .04)], 6, 'crepi_bleu', x=.0, z=-.24, axe='z')
    disque(0, -.24, .03, .778, 'bois_fonce', 6)
    livrer('table_repas_a')


def table_repas_b():
    debut()
    h = .70
    for x in (-.86, 0, .86):
        _chaise(x, .625, 0, 'bois_fonce', 'rouge_fonce', .85, False, l=.44)
        _chaise(x, -.625, 180, 'bois_fonce', 'rouge_fonce', .85, False, l=.44)
    # Long plateau aux angles coupés, deux piètements.
    def r(d, z):
        a, b, c = 1.40 - d, .56 - d, .14
        return [(-a, -b + c, z), (-a + c, -b, z), (a - c, -b, z), (a, -b + c, z), (a, b - c, z), (a - c, b, z), (-a + c, b, z), (-a, b - c, z)]
    bandes([r(.03, h - .06), r(0, h - .03), r(0, h)], 'bois', 'bois')
    for x in (-.80, .80):
        bloc(x - .10, x + .10, -.10, .10, .06, h - .06, 'bois_fonce', 'ud')
        bloc(x - .16, x + .16, -.34, .34, 0, .07, 'bois_fonce', 'd')
    t = face(-1.40, 1.40, -.56, .56, 0, h, 'u')
    plaque(t, .02, .98, .37, .63, 'blanc_sale', .004)
    plaque(t, .02, .98, .40, .60, 'rouge_fonce', .007)
    # Six couverts.
    for x in (-.86, 0, .86):
        for y in (-.38, .38):
            disque(x, y, .135, h + .005, 'laiton', 6)
            disque(x, y, .105, h + .009, 'blanc', 6)
    # Chandelier éteint.
    tour([(h + .006, .10), (h + .03, .03)], 6, 'neon_or', axe='z')
    barre((-.30, 0, h + .045), (.30, 0, h + .045), .035, .03, 'neon_or', bouts=False)
    for x in (-.28, 0, .28):
        bloc(x - .022, x + .022, -.022, .022, h + .06, h + .15, 'blanc', 'd')
    livrer('table_repas_b')


def bureau_bois():
    debut()
    h = .76
    # Deux caissons, tiroirs vers l'avant, voile au fond.
    for s in (-1, 1):
        a, b = sorted((s * .76, s * .34))
        bloc(a, b, -.35, .36, 0, h - .05, 'bois', 'ud')
        f = face(a, b, -.35, .36, 0, h - .05, 'f')
        plaque(f, 0, 1, 0, .09, 'bois_fonce', .010)
        for i in range(3):
            plaque(f, .07, .93, .13 + i * .29, .38 + i * .29, 'bois_clair')
            plaque(f, .38, .62, .24 + i * .29, .29 + i * .29, 'laiton', .014)
    bloc(-.34, .34, .28, .34, .15, h - .05, 'bois_fonce', 'udlr')
    bloc(-.34, .34, -.33, .20, h - .16, h - .05, 'bois_fonce', 'ulr')
    bloc(-.80, .80, -.40, .40, h - .05, h, 'bois_fonce', '')
    # Sous-main en cuir vert, filet doré.
    t = face(-.80, .80, -.40, .40, 0, h, 'u')
    plaque(t, .04, .96, .08, .92, 'laiton', .003)
    plaque(t, .05, .95, .10, .90, 'vert_fonce', .006)
    # Dossiers empilés, feuille, stylo.
    for i, (c, d) in enumerate((('tissu_beige', 4), ('rouge_fonce', -7), ('tissu_beige', 10))):
        tourne(bloc(-.70, -.42, -.12, .24, h + .006 + i * .035, h + .036 + i * .035, c, 'd'), (-.56, .06, 0), 'Z', d)
    decal(t, [(.40, .20), (.55, .16), (.58, .62), (.43, .66)], 'blanc', .009)
    decal(t, [(.58, .24), (.60, .24), (.63, .56), (.61, .56)], 'noir', .012)
    # Téléphone.
    bloc(.08, .30, .12, .30, h, h + .07, 'noir', 'd', serre=.03)
    barre((.05, .21, h + .095), (.33, .21, h + .095), .05, .04, 'noir')
    disque(.19, .15, .035, h + .078, 'blanc', 6)
    # Lampe de banquier, abat-jour vert émissif.
    x, y = .56, .12
    tour([(h, .10), (h + .03, .085)], 8, 'laiton', x=x, z=y, axe='z')
    barre((x, y + .02, h + .03), (x, y + .02, 1.16), .03, .03, 'laiton', bouts=False)
    def r(px, e):
        return [(px, y - .13 + e, 1.06), (px, y - .08 + e / 2, 1.17), (px, y, 1.20), (px, y + .08 - e / 2, 1.17), (px, y + .13 - e, 1.06)]
    anneaux([r(x - .20, .0), r(x + .20, .0)], 'neon_vert', neon=True)
    livrer('bureau_bois', [('neon', (x, y, 1.08))])


# Suites de huit teintes voisines de la palette : un seul quad montre huit dos de livres.
_LIVRES = [('crepi_bleu', 'rouille'), ('rouge', 'bleu'), ('bleu_fonce', 'sang'), ('brique', 'crepi'), ('rouge', 'vert_fonce'), ('violet', 'tissu_kaki')]


def bibliotheque():
    debut()
    x, av, ar, h = .95, -.215, .225, 1.96
    for a in (-x, -.02, x - .04):
        bloc(a, a + .04, av, ar, 0, h, 'bois', 'udb')
    bloc(-x, x, ar - .03, ar, 0, h, 'bois_fonce', 'udlr')
    bloc(-x, x, av - .01, ar, h, h + .04, 'bois_clair', '')
    bloc(-x + .04, x - .04, av + .012, ar, 0, .10, 'bois_fonce', 'dblr')
    n, k = 5, 0
    pas = (h - .10) / n
    rnd = random.Random(7)
    for i in range(n):
        z = .10 + i * pas
        if i:
            bloc(-x + .04, x - .04, av + .01, ar - .03, z - .03, z, 'bois_clair', 'lrb')
        for x0, x1 in ((-x + .05, -.03), (.03, x - .05)):
            c = x0
            for l in ((.44, .30, .10) if (i + k) % 3 else (.26, .46)):
                e = rnd.uniform(.23, .30)
                y0 = av + rnd.uniform(.03, .07)
                b = min(c + l, x1)
                if l == .10:  # petit objet entre deux rangées
                    bloc(c + .01, b - .01, y0, y0 + .10, z, z + .13, ('laiton', 'blanc', 'petrole')[i % 3], 'db')
                else:
                    p, d = _LIVRES[(k * 2 + i) % len(_LIVRES)]
                    bloc(c, b, y0, ar - .04, z, z + e, 'blanc_sale', 'dbf')
                    rayures(face(c, b, y0, 0, z, z + e, 'f'), p, d, envers=k % 2 == 1)
                    plaque(face(c, b, y0, 0, z, z + e, 'f'), 0, 1, .74, .79, 'laiton', .003)
                c = b + .015
                k += 1
    # Livres couchés sur le dessus, buste miniature.
    for i, (a, b, c, d) in enumerate(((-.78, -.44, 'rouge_fonce', 6), (-.76, -.46, 'bleu', -8))):
        tourne(bloc(a, b, -.12, .12, h + .04 + i * .05, h + .09 + i * .05, c, 'd'), (-.6, 0, 0), 'Z', d)
    tourne(bloc(.42, .74, -.12, .12, h + .04, h + .10, 'vert_fonce', 'd'), (.6, 0, 0), 'Z', -12)
    bloc(-.10, .16, -.10, .12, h + .04, h + .14, 'bois', 'd', serre=.015)
    livrer('bibliotheque')


def lave_linge():
    debut()
    x, h = .315, .70
    bloc(-x + .03, x - .03, -.26, .30, 0, .04, 'noir', 'udb')
    coussin(-x, x, -.30, .325, .03, h, 'blanc', .02)
    f = face(-x, x, -.30, .325, .03, h, 'f')
    plaque(f, .02, .98, .80, .97, 'gris_clair', .004)
    plaque(f, .06, .34, .84, .94, 'blanc', .008)
    decal(f, [(.55, .84), (.62, .84), (.65, .885), (.62, .94), (.55, .94), (.52, .885)], 'metal_fonce', .010)
    plaque(f, .74, .92, .85, .92, 'noir', .008)
    # Hublot.
    tour([(.295, .20), (.325, .175)], 10, 'acier', x=0, z=.30, axe='a')
    rond(0, .30, .145, -.330, 'verre', 10)
    decal(((-.14, -.330, .16), (.14, -.330, .16), (.14, -.330, .44), (-.14, -.330, .44)), [(.30, .52), (.62, .80), (.48, .86), (.22, .66)], 'verre_clair', .003)
    # Panier ajouré et linge.
    def r(a, b, z):
        return [(-a, -b, z), (a, -b, z), (a, b, z), (-a, b, z)]
    bandes([r(.22, .16, h), r(.27, .21, h + .13), r(.24, .18, h + .13), r(.22, .16, h + .08)], 'crepi_bleu', 'bleu_fonce')
    oreiller(-.09, .03, h + .07, .28, .26, .12, 'blanc', 6, 20)
    oreiller(.12, -.05, h + .06, .24, .22, .11, 'orange', -6, -14)
    oreiller(.08, .10, h + .07, .22, .16, .11, 'jaune', 8, 30)
    livrer('lave_linge')


def fauteuil():
    debut()
    pieds((-.32, .32), (-.32, .32), .14, .07, 'bois_fonce', .04)
    bloc(-.37, .37, -.37, .37, .13, .27, 'petrole')
    # Dossier haut à oreilles, légèrement penché.
    tourne(coussin(-.36, .36, .20, .37, .22, .95, 'petrole', .07), (0, .28, .25), 'X', -5)
    for s in (-1, 1):
        a, b = sorted((s * .425, s * .27))
        coussin(a, b, -.40, .28, .14, .57, 'petrole', .045)
        a, b = sorted((s * .385, s * .295))
        tourne(coussin(a, b, .06, .26, .54, .88, 'petrole', .04), (0, .28, .25), 'X', -5)
    coussin(-.265, .265, -.425, .20, .25, .45, 'petrole', .05, .025)
    oreiller(.02, .08, .44, .36, .32, .12, 'laiton', 62, -10)
    # Clous dorés sur la façade.
    for s in (-1, 1):
        plaque(face(s * .347 - .06, s * .347 + .06, -.40, 0, .16, .50, 'f'), .1, .9, .06, .12, 'laiton', .006)
    livrer('fauteuil')


def vitrine_art():
    debut()
    # Socle laqué, soubassement en laiton.
    bloc(-.36, .36, -.36, .36, 0, .06, 'laiton', 'ud')
    bloc(-.40, .40, -.40, .40, .06, .78, 'bois_fonce', 'd')
    for s in 'fblr':
        plaque(face(-.40, .40, -.40, .40, .06, .78, s), .10, .90, .10, .88, 'bois', .004)
    plaque(face(-.40, .40, -.40, .40, .06, .78, 'f'), .36, .64, .44, .56, 'laiton', .010)
    t = face(-.40, .40, -.40, .40, 0, .78, 'u')
    plaque(t, .06, .94, .06, .94, 'phare', .005, neon=True)
    # Cage de verre : arêtes en laiton, reflets, dessus ouvert à la vue.
    e = .022
    for x in (-.40, .40 - e):
        for y in (-.40, .40 - e):
            bloc(x, x + e, y, y + e, .78, 1.67, 'laiton', 'ud')
        bloc(x, x + e, -.40, .40, 1.67, 1.70, 'laiton', '')
    for y in (-.40, .40 - e):
        bloc(-.40 + e, .40 - e, y, y + e, 1.67, 1.70, 'laiton', 'lr')
    for s in 'fr':
        decal(face(-.39, .39, -.39, .39, .80, 1.67, s), [(.08, .30), (.15, .30), (.46, .97), (.39, .97)], 'verre_clair', 0)
    decal(face(-.39, .39, -.39, .39, .80, 1.685, 'u'), [(.05, .62), (.05, .52), (.48, .95), (.38, .95)], 'verre_clair', 0)
    # Coussin de présentation.
    coussin(-.20, .20, -.20, .20, .785, .90, 'rouge_fonce', .04)
    fusion('vitrine_art')
    # Objet : coupe ancienne à deux anses, sertie. Origine à sa base.
    tour([(.895, .10), (.93, .085), (.96, .03), (1.03, .03), (1.09, .12), (1.24, .15)], 8, 'neon_or', axe='z')
    disque(0, 0, .125, 1.243, 'bois_fonce')
    for s in (-1, 1):
        barre((s * .13, 0, 1.21), (s * .22, 0, 1.18), .025, .025, 'neon_or')
        barre((s * .22, 0, 1.19), (s * .10, 0, 1.06), .025, .025, 'neon_or')
    for i in range(4):
        a = math.pi / 2 * i
        c, s = math.cos(a), math.sin(a)
        p, n = Vector((c * .132, s * .132, 1.165)), Vector((-s, c, 0)) * .03
        v = [tuple(p - n), tuple(p - Vector((0, 0, .04))), tuple(p + n), tuple(p + Vector((0, 0, .04)))]
        garde(clan.mesh('gemme', v, [(3, 0, 1), (3, 1, 2)], 'rouge' if i % 2 else 'petrole'))
    fusion('objet', (0, 0, .895))
    clan.empty('neon', (0, 0, 1.55))
    recaler('vitrine_art')
    clan.export('vitrine_art')


TOUT = [meuble_tv_a, meuble_tv_b, table_repas_a, table_repas_b, bureau_bois, bibliotheque, lave_linge, fauteuil, vitrine_art]
for f in TOUT:
    f()
