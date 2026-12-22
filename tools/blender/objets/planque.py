"""Mobilier de la planque (usé, bricolé) et petits objets : molotov, trousse de soins."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *


def lit():
    debut()
    # Sommier : palettes de récupération. Tête de lit vers l'arrière (+Y).
    for x in (-.40, 0, .40):
        bloc(x - .05, x + .05, -.95, .93, 0, .10, 'bois_fonce', 'du')
    for i in range(6):
        y = -.96 + i * .325
        bloc(-.465, .465, y, y + .24, .10, .135, 'bois_clair' if i in (1, 4) else 'bois', 'd')
    for y in (-.94, -.05, .82):
        for x in (-.42, .34):
            bloc(x, x + .08, y, y + .10, .135, .20, 'bois_fonce', 'du')
    bloc(-.465, .465, -.96, .93, .20, .235, 'bois', '')
    # Matelas taché, couverture en vrac, oreiller.
    def m(x, y0, y1, z):
        return [(-x, y0, z), (x, y0, z), (x, y1, z), (-x, y1, z)]
    anneaux([m(.42, -.92, .90, .235), m(.45, -.95, .92, .27), m(.45, -.95, .92, .37), m(.42, -.92, .89, .40)], 'blanc_sale')
    for s in 'rlf':
        plaque(face(-.45, .45, -.95, .92, .27, .37, s), 0, 1, .40, .60, 'crepi_bleu', .003)
    d = face(-.42, .42, -.92, .89, .3, .40, 'u')
    decal(d, [(.60, .62), (.78, .60), (.86, .68), (.76, .76), (.62, .73)], 'tissu_beige', .004)
    def drap(y, dz=0.0, x=.475, bas=.24):
        return [(-x, y, bas), (-x + .01, y, .40 + dz), (-.40, y, .435 + dz), (.0, y, .425 + dz * 1.8), (.40, y, .435 + dz), (x - .01, y, .40 + dz), (x, y, bas + .05)]
    anneaux([drap(-.972, .0), drap(-.60, .004, bas=.22), drap(-.20, .012, bas=.27), drap(.12, .0, bas=.21), drap(.24, .03, bas=.25), drap(.30, .0, bas=.25)], 'tissu_kaki')
    decal(((-.40, .121, .437), (.0, .121, .427), (.0, .235, .482), (-.40, .235, .467)), [(0, 0), (1, 0), (1, 1), (0, 1)], 'tissu_beige', .004)
    decal(((.0, .121, .427), (.40, .121, .437), (.40, .235, .467), (.0, .235, .482)), [(0, 0), (1, 0), (1, 1), (0, 1)], 'tissu_beige', .004)
    # Pièce cousue.
    decal(((.0, -.60, .428), (.40, -.60, .437), (.40, -.20, .449), (.0, -.20, .449)), [(.3, .3), (.8, .25), (.85, .75), (.35, .8)], 'rouge_fonce', .006)
    anneaux([[(-.28, .50, .40), (.24, .47, .40), (.27, .83, .40), (-.26, .85, .40)], [(-.30, .48, .435), (.26, .45, .435), (.29, .85, .435), (-.28, .87, .435)],
             [(-.24, .54, .505), (.20, .51, .505), (.23, .80, .505), (-.22, .81, .505)]], 'blanc')
    # Tête de lit en planches.
    for x, h, c in ((-.45, .57, 'bois'), (-.215, .60, 'bois_clair'), (.02, .55, 'bois'), (.255, .59, 'bois_fonce')):
        bloc(x, x + .215, .935, .97, .0, h, c, 'd')
    fusion('lit')
    exporter('lit')


def etabli():
    debut()
    # Piètement dépareillé.
    for x, y, c in ((-.90, -.32, 'bois'), (-.90, .28, 'bois'), (.90, .28, 'metal_fonce')):
        bloc(x - .045, x + .045, y - .045, y + .045, 0, .78, c, 'ud')
    bloc(-.93, .10, -.30, .32, .20, .235, 'bois_fonce')
    # Bidons et caisse sur la tablette.
    tour([(.235, .10), (.50, .10), (.55, .05)], 8, 'rouge', x=-.65, z=-.02, axe='z')
    bloc(-.42, -.02, -.22, .16, .235, .47, 'bois_clair', 'd')
    plaque(face(-.42, -.02, -.22, .16, .235, .47, 'f'), .2, .8, .35, .65, 'noir', .004)
    # Caisson à tiroirs.
    bloc(.36, .94, -.34, .32, .0, .78, 'bleu_fonce', 'ud')
    f = face(.36, .94, -.34, .32, 0, .78, 'f')
    for i in range(4):
        plaque(f, .06, .94, .05 + i * .235, .25 + i * .235, 'bleu', .006)
        plaque(f, .30, .70, .17 + i * .235, .20 + i * .235, 'acier', .012)
    # Plateau épais, taché.
    bloc(-1.0, 1.0, -.40, .37, .78, .86, 'bois_clair')
    t = face(-1.0, 1.0, -.40, .37, .78, .86, 'u')
    decal(t, [(.40, .25), (.50, .18), (.57, .32), (.50, .48), (.42, .42)], 'bois_fonce', .003)
    for v in (.33, .66):
        plaque(t, 0, 1, v - .006, v + .006, 'bois', .003)
    # Panneau perforé et outils accrochés.
    bloc(-1.0, 1.0, .37, .40, .60, 1.30, 'gris', 'd')
    p = face(-1.0, 1.0, .37, .40, .86, 1.30, 'f')
    plaque(p, .015, .985, .04, .96, 'tissu_beige', .003)
    def outil(u, pts, color, off=.010):
        decal(p, [(u + a / 2.0, .5 + b / .44) for a, b in pts], color, off)
    outil(.10, [(-.015, -.16), (.015, -.16), (.015, .10), (-.015, .10)], 'bois')
    outil(.10, [(-.07, .08), (.07, .08), (.07, .14), (-.07, .14)], 'metal_fonce', .016)
    outil(.27, [(-.15, -.05), (.12, -.03), (.12, .08), (-.15, .0)], 'acier')
    outil(.27, [(.11, -.06), (.19, -.06), (.19, .10), (.11, .10)], 'rouge', .016)
    for i, h in enumerate((.20, .17, .14, .11)):
        outil(.43 + i * .03, [(-.012, .12 - h), (.012, .12 - h), (.012, .12), (-.012, .12)], 'acier')
        outil(.43 + i * .03, [(-.022, .09), (.022, .09), (.022, .14), (-.022, .14)], 'metal', .016)
    outil(.555, [(-.018, -.15), (.018, -.15), (.018, .0), (-.018, .0)], 'jaune')
    outil(.555, [(-.008, .0), (.008, .0), (.008, .14), (-.008, .14)], 'metal_fonce')
    # Plan épinglé.
    plaque(p, .74, .95, .20, .84, 'blanc', .008)
    outil(.845, [(-.15, -.06), (-.02, -.06), (-.02, .06), (-.15, .06)], 'crepi_bleu', .012)
    outil(.845, [(.02, -.02), (.15, -.02), (.15, .08), (.02, .08)], 'rouge', .012)
    # Étau.
    bloc(-.86, -.66, -.36, -.12, .86, .90, 'bleu', 'd')
    bloc(-.81, -.71, -.26, -.14, .90, 1.0, 'bleu', 'd')
    bloc(-.85, -.67, -.27, -.23, .96, 1.05, 'acier')
    bloc(-.85, -.67, -.35, -.31, .93, 1.05, 'acier')
    barre((-.76, -.44, .97), (-.76, -.20, .97), .03, .03, 'metal_fonce')
    barre((-.84, -.425, .97), (-.68, -.425, .97), .015, .015, 'acier')
    # Pièces en cours : pistolet démonté, chiffon, boîte de cartouches.
    o = garde(clan.box('glissiere', (.22, .035, .03), (.06, -.10, .863), 'acier', rot_z=.3))
    o = garde(clan.box('carcasse', (.18, .03, .025), (.09, -.20, .863), 'noir', rot_z=-.2))
    decal(t, [(.66, .16), (.76, .10), (.80, .30), (.70, .36)], 'rouge_fonce', .005)
    bloc(.68, .84, .02, .16, .86, .94, 'laiton', 'd')
    # Lampe d'établi.
    barre((.38, .37, 1.18), (.38, .17, 1.20), .025, .025, 'noir')
    tour([(1.10, .075), (1.21, .03)], 6, 'orange', x=.38, z=.17, axe='z')
    tour([(1.092, .045), (1.101, .045)], 6, 'fenetre_chaude', x=.38, z=.17, axe='z', neon=True)
    fusion('etabli')
    exporter('etabli')


def armoire_outils():
    debut()
    x, av, ar = .50, -.22, .30
    for sx in (-.42, .42):
        for y in (-.14, .22):
            bloc(sx - .04, sx + .04, y - .04, y + .04, 0, .08, 'noir', 'ud')
    # Bas : tiroirs. Haut : niche ouverte, un battant rabattu de chaque côté.
    bloc(-x, x, av, ar, .08, .84, 'rouge', '')
    bloc(-x, x, .24, ar, .84, 1.80, 'rouge', 'du')
    for a in (-x, x - .03):
        bloc(a, a + .03, av, .24, .84, 1.80, 'rouge_fonce', 'udb')
    bloc(-x, x, av, ar, 1.80, 1.86, 'rouge')
    f = face(-x, x, av, ar, .08, .84, 'f')
    v = .03
    for h in (.30, .22, .20, .16):
        plaque(f, .04, .96, v, v + h, 'rouge_fonce', .005)
        plaque(f, .20, .80, v + h - .07, v + h - .03, 'acier', .012)
        v += h + .02
    # Fond et étagère.
    fond = face(-x + .03, x - .03, .24, ar, .84, 1.80, 'f')
    plaque(fond, 0, 1, 0, 1, 'gris_clair', .003)
    bloc(-x + .03, x - .03, av + .04, .24, 1.28, 1.31, 'metal_fonce', 'lrb')
    # Outils : clés, perceuse, bobines, boîtes, casque.
    for i in range(6):
        h = .40 - i * .04
        plaque(fond, .06 + i * .07, .085 + i * .07, .42 - h, .42, 'metal_fonce', .008)
        plaque(fond, .05 + i * .07, .095 + i * .07, .39, .43, 'acier', .012)
    bloc(-.44, -.16, -.10, .10, .84, .98, 'vert', 'd')
    plaque(face(-.44, -.16, -.10, .10, .84, .98, 'f'), .1, .9, .4, .6, 'blanc', .004)
    # Perceuse posée.
    bloc(.02, .28, -.10, -.02, 1.02, 1.12, 'jaune')
    bloc(.06, .13, -.09, -.03, .84, 1.02, 'noir', 'du')
    bloc(.28, .38, -.075, -.045, 1.05, 1.08, 'acier', 'l')
    for px, w, h, c in ((-.44, .17, .22, 'orange'), (-.25, .13, .30, 'bleu'), (-.10, .20, .16, 'tissu_kaki'), (.12, .14, .26, 'gris_clair'), (.28, .16, .20, 'laiton')):
        bloc(px, px + w, -.12, .12, 1.31, 1.31 + h, c, 'db')
        plaque(face(px, px + w, -.12, .12, 1.31, 1.31 + h, 'f'), .15, .85, .30, .60, 'blanc_sale', .004)
    # Battants ouverts à angle droit vers l'avant.
    for s in (1, -1):
        a, b = sorted((s * (x - .025), s * x))
        bloc(a, b, -.30, av, .86, 1.79, 'rouge')
        plaque(face(a, b, -.30, av, .86, 1.79, 'r' if s > 0 else 'l'), .2, .8, .1, .9, 'rouge_fonce', .003)
    # Dessus : jerrican et tuyau.
    bloc(-.36, -.06, -.12, .14, 1.86, 1.90, 'gris_fonce', 'd')
    bloc(.08, .36, -.10, .16, 1.86, 1.91, 'bois', 'd')
    # Danger, autocollant.
    q = face(-x, x, av, ar, .08, .84, 'r')
    decal(q, [(.30, .45), (.70, .45), (.50, .80)], 'jaune', .004)
    plaque(q, .47, .53, .52, .66, 'noir', .008)
    fusion('armoire_outils')
    exporter('armoire_outils')


def lit_medical():
    debut()
    # Roulettes et châssis en croix. Tête vers l'arrière (+Y).
    for x in (-.36, .36):
        for y in (-.78, .70):
            tour([(x - .025, .075), (x + .025, .075)], 6, 'caoutchouc', x=y, z=.075, axe='x')
            bloc(x - .035, x + .035, y - .02, y + .02, .10, .20, 'acier', 'd')
        barre((x, -.80, .20), (x, .72, .20), .045, .04, 'metal', bouts=False)
        barre((x, -.72, .20), (x, .52, .56), .04, .035, 'acier', bouts=False)
        barre((x, .64, .20), (x, -.60, .56), .04, .035, 'acier', bouts=False)
    barre((-.36, -.04, .38), (.36, -.04, .38), .035, .035, 'metal')
    bloc(-.42, .42, -.98, .96, .56, .61, 'metal')
    # Matelas en deux parties, dossier relevé.
    bloc(-.40, .40, -.96, .28, .61, .72, 'crepi_bleu', 'd', serre=.012)
    profil([(-.26, .62), (-.26, .73), (-.90, .96), (-.95, .85)], .40, 'crepi_bleu')
    profil([(-.70, .63), (-.74, .63), (-.90, .84), (-.86, .84)], .03, 'acier')
    # Drap avec tache, oreiller, sangle.
    bloc(-.415, .415, -.90, .06, .60, .735, 'blanc', 'd', serre=.012)
    s = face(-.40, .40, -.89, .05, .6, .735, 'u')
    decal(s, [(.55, .52), (.70, .48), (.80, .60), (.72, .74), (.60, .70)], 'sang', .004)
    decal(s, [(.42, .44), (.48, .42), (.50, .48), (.44, .50)], 'sang', .004)
    plaque(s, 0, 1, .92, 1.0, 'crepi_bleu', .006)
    n = Vector((0, -.338, .941))
    def os_(u, v, h):
        p = Vector((u, .28, .735)).lerp(Vector((u, .90, .96)), v) + n * h
        return tuple(p)
    anneaux([[os_(-.24, .50, -.01), os_(.24, .50, -.01), os_(.24, .94, -.01), os_(-.24, .94, -.01)], [os_(-.20, .55, .07), os_(.20, .55, .07), os_(.20, .90, .07), os_(-.20, .90, .07)]], 'blanc')
    b = 'rouge_fonce'
    bloc(-.422, .422, -.52, -.45, .60, .742, b, 'd', serre=.013)
    # Barrières latérales.
    for x in (-.45, .45):
        barre((x, -.55, .86), (x, .20, .86), .03, .03, 'acier')
        for y in (-.53, -.17, .18):
            barre((x, y, .58), (x, y, .86), .024, .024, 'acier', bouts=False)
    # Poignées au pied et à la tête.
    for y in (-.985, .975):
        barre((-.36, y, .66), (.36, y, .66), .03, .03, 'noir')
        for x in (-.34, .34):
            bloc(x - .015, x + .015, y - .012, y + .012, .58, .66, 'acier', 'ud')
    fusion('lit_medical')
    exporter('lit_medical')


def armoire_medicale():
    debut()
    x, av, ar = .45, -.21, .25
    bloc(-x + .03, x - .03, av + .03, ar - .02, 0, .08, 'gris_fonce', 'ud')
    bloc(-x, x, av, ar, .08, .70, 'blanc', 'd')
    bloc(-x, x, .20, ar, .70, 1.74, 'blanc', 'ud')
    for a in (-x, x - .03):
        bloc(a, a + .03, av, .20, .70, 1.74, 'blanc', 'udb')
    bloc(-x, x, av, ar, 1.46, 1.76, 'blanc')
    plaque(face(-x, x, .20, ar, .70, 1.46, 'f'), .03, .97, 0, 1, 'crepi_vert', .003)
    # Étagère et flacons.
    bloc(-x + .03, x - .03, av + .05, .20, 1.08, 1.10, 'gris_clair', 'lrb')
    rnd = random.Random(3)
    for z in (.70, 1.10):
        px = -.39
        while px < .30:
            w, h = rnd.choice((.08, .11, .15)), rnd.uniform(.14, .26)
            c = rnd.choice(('orange', 'blanc_sale', 'bleu', 'vert', 'rouge', 'laiton', 'rose'))
            yy = rnd.uniform(-.10, -.04)
            bloc(px, px + w, yy, yy + .12, z, z + h, c, 'db')
            plaque(face(px, px + w, yy, 0, z, z + h, 'f'), .12, .88, .25, .60, 'blanc', .004)
            if w < .12:
                bloc(px + w * .25, px + w * .75, yy + .03, yy + .09, z + h, z + h + .03, 'noir', 'db')
            px += w + .03
    # Cadres de portes vitrées et reflet.
    for a in (-.42, -.022, .378):
        bloc(a, a + .042, av - .02, av, .72, 1.45, 'acier', 'b')
    for z in (.70, 1.43):
        bloc(-.42, .42, av - .02, av, z, z + .035, 'acier', 'b')
    q = face(-.38, .38, av - .008, 0, .74, 1.43, 'f')
    for u in (.10, .62):
        decal(q, [(u, 0), (u + .03, 0), (u + .22, 1), (u + .19, 1)], 'fenetre_froide', 0)
    # Tiroirs du bas.
    f = face(-x, x, av, ar, .08, .70, 'f')
    for i in range(3):
        plaque(f, .04, .96, .05 + i * .31, .32 + i * .31, 'blanc_sale', .005)
        plaque(f, .38, .62, .23 + i * .31, .27 + i * .31, 'metal_fonce', .012)
    # Croix verte émissive en fronton.
    h = face(-x, x, av, ar, 1.46, 1.76, 'f')
    plaque(h, 0, 1, .10, .90, 'vert_fonce', .004)
    bloc(-.115, .115, av - .03, av, 1.57, 1.65, 'neon_vert', 'b', neon=True)
    bloc(-.04, .04, av - .03, av, 1.65, 1.725, 'neon_vert', 'bd', neon=True)
    bloc(-.04, .04, av - .03, av, 1.495, 1.57, 'neon_vert', 'bu', neon=True)
    # Dessus : croix peinte lisible d'en haut, boîte de gants.
    u = face(-x, x, av, ar, 1.46, 1.76, 'u')
    plaque(u, .20, .46, .41, .59, 'vert', .004)
    plaque(u, .285, .375, .22, .41, 'vert', .004)
    plaque(u, .285, .375, .59, .78, 'vert', .004)
    bloc(.12, .36, -.06, .10, 1.76, 1.82, 'crepi_bleu', 'd')
    fusion('armoire_medicale')
    exporter('armoire_medicale')


def molotov():
    debut()
    tour([(-.150, .036), (-.143, .043), (.005, .043), (.035, .034), (.062, .016), (.100, .015)], 10, 'vert_fonce', axe='z')
    tour([(-.095, .0445), (-.030, .0445)], 10, 'tissu_beige', axe='z', bouts=False)
    tour([(-.072, .0455), (-.054, .0455)], 10, 'rouge', axe='z', bouts=False)
    tour([(.082, .018), (.100, .018)], 8, 'laiton', axe='z')
    # Chiffon imbibé, bout incandescent.
    barre((0, 0, .095), (.008, -.004, .125), .022, .016, 'blanc_sale')
    decal(((.010, -.022, .045), (.034, -.012, .045), (.022, -.008, .100), (.004, -.018, .100)), [(0, 0), (1, 0), (1, 1), (0, 1)], 'blanc_sale', .003)
    tour([(.120, .010), (.132, .014), (.150, .003)], 6, 'neon_orange', x=.008, z=-.004, axe='z', neon=True)
    fusion('molotov')
    clan.empty('flamme', (.008, -.004, .138))
    exporter('molotov')


def trousse_soins():
    debut()
    def r(x, y, z):
        return [(-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    anneaux([r(.155, .055, 0), r(.175, .072, .02), r(.175, .072, .15), r(.160, .060, .195), r(.135, .038, .210)], 'rouge')
    for c in 'fb':
        q = face(-.175, .175, -.072, .072, .02, .15, c)
        if c == 'f':
            bloc(-.105, .105, -.080, -.072, .022, .148, 'rouge_fonce', 'b')
            q = face(-.105, .105, -.080, .072, .022, .148, c)
            plaque(q, .25, .75, .36, .64, 'blanc', .002)
            plaque(q, .417, .583, .64, .92, 'blanc', .002)
            plaque(q, .417, .583, .08, .36, 'blanc', .002)
        else:
            plaque(q, .35, .65, .36, .64, 'blanc', .002)
            plaque(q, .45, .55, .64, .92, 'blanc', .002)
            plaque(q, .45, .55, .08, .36, 'blanc', .002)
    # Croix sur le dessus, fermeture éclair, sangles, poignée.
    for s in 'rl':
        plaque(face(-.175, .175, -.072, .072, .02, .15, s), .42, .58, 0, 1, 'noir', .002)
    plaque(face(-.135, .135, -.038, .038, 0, .210, 'u'), .02, .98, .42, .58, 'noir', .002)
    plaque(face(-.135, .135, -.038, .038, 0, .210, 'u'), .04, .10, .36, .64, 'laiton', .004)
    for x in (-.055, .055):
        barre((x, 0, .205), (x * .85, 0, .243), .018, .012, 'noir')
    barre((-.052, 0, .243), (.052, 0, .243), .020, .014, 'noir')
    fusion('trousse_soins')
    exporter('trousse_soins')


lit()
etabli()
armoire_outils()
lit_medical()
armoire_medicale()
molotov()
trousse_soins()
