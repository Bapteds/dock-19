"""Le Salon, 4 modèles inventés : grande berline, cabriolet, grand 4 x 4, voiture de course. Avant vers -Y.

Une silhouette et deux couleurs par voiture, pour les reconnaître d'en haut. Aucun détail ne reprend la couleur de la
tôle : le jeu pourra la repeindre. `-- <identifiant>` en fin de commande Blender : un seul modèle.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _vehicule import *

CHROME = 'acier'


def miroir(s, pts):
    """Points (u, v) d'un décalque, repris de l'autre côté."""
    return trigo([(1 - u if s else u, v) for u, v in pts])


def calandre(pts, a0, a1, bord, lames, z0, z1, cadre_c=CHROME, fond='noir', barreau=CHROME, x=0):
    """Cadre massif en relief, fond sombre, lames verticales. pts = contour (x, z) ; bord = largeur du cadre."""
    petit = _outils._retrait(pts, .018)
    sans(anneaux([[(x + p, -a0, z) for p, z in pts], [(x + p, -(a1 - .02), z) for p, z in pts], [(x + p, -a1, z) for p, z in petit]], cadre_c), lambda c, n: n.y > .9)
    trou = _outils._retrait(pts, bord)
    L = max(p for p, _ in pts)
    f = face(x - L, x + L, -a1, 0, 0, 1, 'f')
    decal(f, trigo([((p + L) / (2 * L), z) for p, z in trou]), fond, .004)
    for p in lames:
        bloc(x + p - .013, x + p + .013, -a1 - .016, -a1 - .003, z0, z1, barreau, 'bud')


def disque(x, a, z, r, color, n=10, off=.005, neon=False, cote='f'):
    f = face(x - r, x + r, -a, -a, z - r, z + r, cote)
    return decal(f, [(.5 + .5 * math.cos(2 * math.pi * i / n), .5 + .5 * math.sin(2 * math.pi * i / n)) for i in range(n)], color, off, neon)


def baquet(x, a, z, color, passepoil, larg=.46, dos=.52):
    """Siège à appuie-tête et bourrelets, dessiné pour être vu d'en haut."""
    h = larg / 2
    bloc(x - h, x + h, -a - .28, -a + .22, z - .12, z, color, 'd', serre=.015)
    for s in (-1, 1):
        a0, a1 = sorted((x + s * h, x + s * (h - .075)))
        bloc(a0, a1, -a - .22, -a + .16, z - .01, z + .055, color, 'd', serre=.012)
    dossier = [[(x + p, -a + y0 + d, zz) for p, d in ((-l, 0), (l, 0), (l, .10), (-l, .10))] for zz, y0, l in ((z, .14, h), (z + dos * .7, .22, h), (z + dos, .25, h * .7))]
    anneaux(dossier, color)
    bloc(x - .10, x + .10, -a + .25, -a + .33, z + dos, z + dos + .13, color, 'd', serre=.012)
    q = ((x - h, -a - .28, z), (x + h, -a - .28, z), (x + h, -a + .14, z), (x - h, -a + .14, z))
    for v in (.30, .58, .84):
        plaque(q, .20, .80, v, v + .05, passepoil, .004)


def poignee(s, x, a, z):
    cote(s, x, .020, -a - .07, -a + .07, z - .013, z + .013, CHROME)


def voiture_luxe_berline():
    debut()
    C, T, W, ess, r = 'bleu_fonce', 'metal', .93, (1.62, -1.50), .36
    haut = [(2.38, .22), (2.44, .42), (2.42, .80), (2.34, .895), (.66, .955), (-1.80, .955), (-2.36, .90), (-2.44, .82), (-2.44, .42), (-2.38, .22)]
    ret = [(-.06, 0), (-.10, 0), (-.10, -.02), (-.07, -.05), (0, -.05), (0, -.05), (.06, -.05), (.09, -.03), (.09, 0), (.06, 0)]
    coque = caisse(haut, ess, .40, r, .22, W, .09, C, ret, 'caoutchouc')
    # Deux tons : capot, toit et malle argent, flancs bleu nuit. En plein jour le jeu éclaircit beaucoup : `acier` y serait blanc.
    peindre(coque, T, lambda c, n: n.z > .9 and c.z > .88 and abs(c.x) < .5 and not -.62 < -c.y < .5)
    z0, z1 = .94, 1.365
    cabine, q, vitre = serre(.72, -1.92, z0, .83, .02, -1.26, z1, .65, C, .05)
    peindre(cabine, T, lambda c, n: c.z > z1 - .001)
    d0, d1 = .54, -.42
    v = .92
    zh = z0 + (z1 - z0) * v
    h0 = .72 - .70 * v - .10
    xh = .83 - .18 * v + .004
    p = Porte([(.33, d0, d1, W), (.895, d0, d1, W), (z0 + .008, d0, d1, .834), (zh, h0, d1, xh)], C, (coque, cabine), garniture='bois_clair', creux='gris_nuit')
    for x in (.38, -.38):
        siege(x, .0, .50, 'tissu_beige', .50, .52)
    volant(.38, .42, .82)
    n0 = len(_outils._pieces)
    plaque(p.quad(2), .05, .985, .03, .97, CHROME, .003)
    plaque(p.quad(2), .10, .96, .10, .90, 'verre', .007)
    reflet(p.quad(2), .46, .10, .90, .08, .05, .011)
    poignee(1, W + .002, -.32, .74)
    cote(1, W - .004, .020, -d0, -d1, .815, .845, CHROME)
    cote(1, W - .004, .026, -d0, -d1, .36, .40, CHROME)
    p.prend(n0)
    # Vitrages : pare-brise large, lunette, toit panoramique arrière.
    plaque(q['av'], .03, .97, .03, .97, CHROME, .003)
    plaque(q['av'], .055, .945, .06, .95, 'verre', .007)
    reflet(q['av'], .54, .08, .93, .11, .10, .012)
    reflet(q['av'], .71, .08, .93, .04, .10, .012)
    essuie_glaces(q['av'])
    plaque(q['ar'], .08, .92, .08, .94, 'verre')
    reflet(q['ar'], .26, .10, .92, .12)
    plaque(q['toit'], .10, .90, .40, .95, 'noir', .004)
    plaque(q['toit'], .13, .87, .43, .67, 'verre', .008)
    plaque(q['toit'], .13, .87, .70, .92, 'verre', .008)
    decal(q['toit'], [(.52, .70), (.62, .70), (.74, .92), (.64, .92)], 'verre_clair', .012)
    # Capot : longue arête et deux filets.
    capot = ((-W, -2.34, .895), (W, -2.34, .895), (W, -.66, .955), (-W, -.66, .955))
    anneaux([[(-.16, -2.33, .89), (.16, -2.33, .89), (.27, -.74, .95), (-.27, -.74, .95)], [(-.10, -2.30, .925), (.10, -2.30, .925), (.20, -.80, .98), (-.20, -.80, .98)]], T)
    for s in (0, 1):
        decal(capot, miroir(s, [(.105, .03), (.115, .03), (.115, .96), (.105, .96)]), 'noir', .005)
        decal(capot, miroir(s, [(.29, .06), (.30, .06), (.27, .92), (.26, .92)]), 'metal_fonce', .005)
    # La calandre : un écu plus haut que le capot, posé en avant.
    ecu = [(-.27, .33), (.27, .33), (.40, .47), (.43, .86), (.33, .965), (-.33, .965), (-.43, .86), (-.40, .47)]
    calandre(ecu, 2.30, 2.50, .045, [-.30 + i * .10 for i in range(7)], .42, .905)
    profil([(2.44, .96), (2.30, .96), (2.16, 1.045), (2.36, .985)], .016, 'laiton')
    # Optiques : deux barres fines sous un sourcil chromé.
    for s in (1, -1):
        a, b = sorted((s * .46, s * .85))
        bloc(a, b, -2.448, -2.30, .60, .80, 'noir', 'b')
        for za, zb in ((.735, .775), (.645, .685)):
            bloc(a + .02, b - .02, -2.462, -2.44, za, zb, 'phare', 'b', neon=True)
        bloc(a - .01, b + .01, -2.466, -2.30, .80, .822, CHROME, 'b')
        a, b = sorted((s * .52, s * .82))
        bloc(a, b, -2.448, -2.40, .47, .53, 'orange', 'b')
    f = lame(W + .01, 2.34, 2.475, 2.12, .23, .40, CHROME, .14)
    plaque(f, .04, .96, .20, .46, 'noir', .004)
    immatriculation(f, W - .13, .23, .40, 'LS-001', .1, .9)
    # Flancs.
    for s in (1, -1):
        poly = plan(s, W)
        portes = ((2.22, d0 + JEU), (d1 - JEU, -2.30)) if s > 0 else ((2.22, -2.30),)
        for a, b in portes:
            cote(s, W - .004, .020, -a, -b, .815, .845, CHROME)
        bas = ((1.18, d0 + JEU), (d1 - JEU, -1.06)) if s > 0 else ((1.18, -1.06),)
        for a, b in bas:
            cote(s, W - .004, .026, -a, -b, .36, .40, CHROME)
        for a in ((d0, d1, -1.32) if s < 0 else (-1.32,)):
            poly(cadre(a - .006, a + .006, .47 if a == -1.32 else .33, .895), 'noir', .006)
        poignee(s, W + .002, -1.10, .74)
        # Ouïe d'aile chromée.
        for i in range(3):
            poly([(1.08 - i * .09, .55), (1.05 - i * .09, .55), (1.00 - i * .09, .74), (1.03 - i * .09, .74)], CHROME, .008)
        if s < 0:
            poignee(s, W + .002, -.32, .74)
            vitre(s, [(d0 - .02, z0 + .012), (d1 + .015, z0 + .012), (d1 + .015, zh + .005), (h0 + .02, zh + .005)], CHROME, .004)
            vitre(s, [(d0 - .09, z0 + .045), (d1 + .035, z0 + .045), (d1 + .035, zh - .03), (h0 - .02, zh - .03)], 'verre', .009)
            vitre(s, [(.16, z0 + .045), (.06, z0 + .045), (-.06, zh - .03), (.04, zh - .03)], 'verre_clair', .012)
        vitre(s, [(d1 - .03, z0 + .012), (-1.60, z0 + .012), (-1.22, zh + .005), (d1 - .03, zh + .005)], CHROME, .004)
        vitre(s, [(d1 - .055, z0 + .045), (-1.12, z0 + .045), (-1.12, zh - .03), (d1 - .055, zh - .03)], 'verre', .009)
        vitre(s, [(-1.16, z0 + .045), (-1.52, z0 + .045), (-1.22, zh - .03), (-1.16, zh - .03)], 'verre', .009)
        vitre(s, [(-.66, z0 + .045), (-.76, z0 + .045), (-.90, zh - .03), (-.80, zh - .03)], 'verre_clair', .012)
        retro(s, .80, 1.0, -.60, -.50, .965, 1.075, CHROME)
    # Poupe : deux blocs de feux hauts, jonc chromé, sorties rectangulaires.
    malle = ((-W, 1.80, .955), (W, 1.80, .955), (W, 2.36, .90), (-W, 2.36, .90))
    plaque(malle, .10, .108, .10, .98, 'noir', .005), plaque(malle, .892, .90, .10, .98, 'noir', .005)
    bloc(-.50, .50, 2.40, 2.462, .775, .805, CHROME, 'f')
    for s in (1, -1):
        a, b = sorted((s * .52, s * .86))
        bloc(a, b, 2.36, 2.455, .58, .82, CHROME, 'f')
        a, b = sorted((s * .545, s * .835))
        bloc(a, b, 2.40, 2.470, .665, .795, 'neon_rouge', 'f', neon=True)
        bloc(a, b, 2.40, 2.466, .605, .645, 'orange', 'f')
    f = lame(W + .01, -2.36, -2.48, -2.16, .23, .42, CHROME, .14)
    plaque(f, .04, .96, .12, .42, 'noir', .004)
    for x in (-.60, .60):
        bloc(x - .10, x + .10, 2.46, 2.495, .27, .34, 'gris_clair', 'f')
        plaque(face(x - .10, x + .10, 2.46, 2.495, .27, .34, 'b'), .1, .9, .16, .84, 'noir', .003)
    immatriculation(face(-.5, .5, 2.44, 2.44, .52, .74, 'b'), .5, .52, .74, 'LS-001', .1, .9, .10)
    p.fini()
    roues(ess, W + .015, r, .26, CHROME, 'metal_fonce', 9, 'bleu_fonce')
    places([(.38, .0, .50), (-.38, .0, .50), (.38, -.98, .50), (-.38, -.98, .50)])
    finir('voiture_luxe_berline', (.65, 2.45, .71))


def voiture_luxe_cabriolet():
    debut()
    C, CUIR, W, ess, r = 'blanc_sale', 'rouge', .88, (1.30, -1.26), .33
    haut = [(2.00, .23), (2.08, .36), (2.05, .58), (1.90, .70), (1.30, .785), (.66, .825), (-1.05, .835), (-1.75, .80), (-2.05, .68), (-2.09, .40), (-2.00, .24)]
    ret = [(-.12, 0), (-.18, 0), (-.18, -.03), (-.13, -.05), (0, -.06), (0, -.055), (0, -.055), (.08, -.06), (.16, -.05), (.16, 0), (.12, 0)]
    coque = caisse(haut, ess, .37, r, .22, W, .16, C, ret, 'caoutchouc')
    d0, d1 = .50, -.40
    # Habitacle creusé, puis la portière dans l'épaisseur qui reste.
    percer((coque,), bloc(-.70, .70, -.62, .72, .34, 1.3, 'cuir'))
    p = Porte([(.27, d0, d1, W), (.765, d0, d1, W), (.822, d0, d1, .76)], C, (coque,), fond=.60, garniture=CUIR, ep=.055, creux='cuir')
    n0 = len(_outils._pieces)
    poignee(1, W + .002, -.30, .68)
    cote(1, W - .004, .018, -d0, -d1, .30, .335, CHROME)
    p.prend(n0)
    for x in (.35, -.35):
        baquet(x, -.06, .44, CUIR, 'blanc')
        # Arceau chromé et bosse derrière chaque tête.
        barre((x - .17, .51, .80), (x - .17, .51, 1.06), .035, .035, CHROME, bouts=False)
        barre((x + .17, .51, .80), (x + .17, .51, 1.06), .035, .035, CHROME, bouts=False)
        barre((x - .187, .51, 1.06), (x + .187, .51, 1.06), .035, .035, CHROME)
        sans(anneaux([[(x - l, y, zb), (x - l * .62, y, zh), (x + l * .62, y, zh), (x + l, y, zb)] for y, l, zb, zh in ((.80, .21, .80, .985), (1.15, .19, .80, .95), (1.78, .09, .77, .80))], C), lambda c, n: n.z < -.9)
        plaque(((x + .21, .80, .80), (x - .21, .80, .80), (x - .13, .80, .985), (x + .13, .80, .985))[::-1], .1, .9, .1, .9, CUIR, .004)
    # Tableau de bord en bois, console, volant.
    anneaux([[(-.70, -.70, zb), (.70, -.70, zb), (.70, -.50, zb), (-.70, -.50, zb)] if zb < .7 else [(-.70, -.70, zb), (.70, -.70, zb), (.70, -.58, zb - .03), (-.70, -.58, zb - .03)] for zb in (.60, .84)], 'bois_clair')
    for x in (.26, .44):
        disque(x, .545, .71, .06, 'blanc', 8, .004, cote='b')
    bloc(-.07, .07, -.52, .34, .34, .56, 'bois_clair', 'd', serre=.01)
    barre((0, -.20, .56), (0, -.17, .68), .03, .03, CHROME)
    volant(.35, .36, .72, .17)
    # Banquette à bagages, tapis clair.
    bloc(-.68, .68, .46, .62, .34, .62, CUIR, 'd', serre=.01)
    # Pare-brise bas, cerclé de chrome.
    A, B, za, zb = .74, .36, .82, 1.165
    vit = [[(-x, -a, z), (x, -a, z), (x, -(a - .03), z), (-x, -(a - .03), z)] for x, a, z in ((.72, A, za), (.60, B, zb))]
    anneaux(vit, 'verre_clair')
    q = (vit[0][0], vit[0][1], vit[1][1], vit[1][0])
    reflet(q, .55, .08, .93, .12, .10, .006)
    for s in (1, -1):
        barre((s * .72, -A + .01, za), (s * .60, -B + .01, zb), .05, .045, CHROME, bouts=False)
    barre((-.625, -B + .01, zb), (.625, -B + .01, zb), .045, .045, CHROME)
    # Pont arrière en bois verni, entre les bosses.
    pont = ((-.125, .74, .837), (.125, .74, .837), (.10, 1.76, .80), (-.10, 1.76, .80))
    plaque(pont, -.10, 1.10, .0, 1.02, CHROME, .006)
    plaque(pont, 0, 1, .04, .98, 'bois_clair', .012)
    for u in (.30, .64):
        plaque(pont, u, u + .06, .04, .98, 'bois_fonce', .016)
    # Capot long : jonc central, ouïes.
    for (a0, y0), (a1, y1) in (((1.90, .70), (1.30, .785)), ((1.30, .785), (.78, .818))):
        barre((0, -a0, y0), (0, -a1, y1), .035, .022, CHROME, bouts=False)
    capot = ((-W, -1.30, .785), (W, -1.30, .785), (W, -.66, .825), (-W, -.66, .825))
    for s in (0, 1):
        for i in range(3):
            v = .12 + i * .20
            decal(capot, miroir(s, [(.24, v), (.38, v - .04), (.38, v + .05), (.24, v + .09)]), 'noir', .006)
        decal(((-W, -1.90, .70), (W, -1.90, .70), (W, -1.30, .785), (-W, -1.30, .785)), miroir(s, [(.17, .05), (.18, .05), (.19, .98), (.18, .98)]), 'metal', .005)
    # Visage : bouche ovale, phares ronds cerclés.
    bouche = [(-.30, .34), (.30, .34), (.44, .44), (.40, .55), (.26, .60), (-.26, .60), (-.40, .55), (-.44, .44)]
    calandre(bouche, 1.98, 2.115, .030, (-.26, -.13, 0, .13, .26), .385, .555)
    for s in (1, -1):
        sans(tour([(1.86, .125), (2.085, .125), (2.105, .105)], 10, CHROME, x=s * .57, z=.565), lambda c, n: n.y > .9)
        disque(s * .57, 2.105, .565, .10, 'phare', 10, .004, True)
        a, b = sorted((s * .52, s * .66))
        bloc(a, b, -2.085, -2.0, .345, .39, 'orange', 'b')
    f = lame(W - .01, 1.92, 2.13, 1.76, .23, .31, CHROME, .22)
    immatriculation(face(-.6, .6, -2.13, -2.13, .20, .34, 'f'), .6, .20, .34, 'CB-017', 0, 1, .10)
    for s in (1, -1):
        poly = plan(s, W)
        for a in ((d0, d1) if s < 0 else ()):
            poly(cadre(a - .006, a + .006, .27, .765), 'gris', .006)
        for a, b in (((.90, d0 + JEU), (d1 - JEU, -.86)) if s > 0 else ((.90, -.86),)):
            cote(s, W - .004, .018, -a, -b, .30, .335, CHROME)
        if s < 0:
            poignee(s, W + .002, -.30, .68)
        # Ouïe derrière la roue avant.
        poly([(.88, .50), (.62, .50), (.58, .66), (.80, .66)], 'noir', .006)
        poly([(.84, .565), (.63, .565), (.62, .595), (.825, .595)], CHROME, .010)
        retro(s, .74, .95, -.64, -.55, .86, .945, CHROME)
        # Feux ronds, sorties d'échappement dans le bas de caisse.
        sans(tour([(-1.90, .115), (-2.10, .115)], 10, CHROME, x=s * .57, z=.585), lambda c, n: n.y < -.9)
        disque(s * .57, -2.10, .585, .092, 'neon_rouge', 10, .006, True, 'b')
        sans(tour([(-2.04, .045), (-2.14, .045)], 8, CHROME, x=s * .42, z=.365), lambda c, n: n.y < -.9)
        disque(s * .42, -2.14, .365, .032, 'noir', 6, .003, cote='b')
    # Pare-chocs à la même hauteur que la berline : à 30 cm du sol, son ombre se hachure dans le jeu.
    lame(W - .01, -1.94, -2.13, -1.80, .22, .31, CHROME, .22)
    immatriculation(face(-.6, .6, 2.09, 2.09, .44, .60, 'b'), .6, .44, .60, 'CB-017', 0, 1, .11)
    p.fini()
    roues(ess, W + .012, r, .24, CHROME, 'gris_fonce', 10, 'rouge')
    places([(.35, -.06, .44), (-.35, -.06, .44), (.30, -.54, .62), (-.30, -.54, .62)])
    finir('voiture_luxe_cabriolet', (.57, 2.11, .565))


def voiture_luxe_4x4():
    debut()
    C, N, W, ess, r = 'vert_fonce', 'noir', .90, (1.52, -1.46), .42
    haut = [(2.30, .40), (2.36, .58), (2.36, 1.06), (2.30, 1.14), (1.02, 1.19), (-2.30, 1.19), (-2.36, 1.12), (-2.36, .58), (-2.30, .40)]
    ret = [(-.04, 0), (-.06, 0), (-.06, -.02), (-.05, -.05), (0, -.05), (.03, -.05), (.05, -.03), (.05, 0), (.04, 0)]
    coque = caisse(haut, ess, .49, r, .40, W, .07, C, ret, 'caoutchouc')
    z0, z1 = 1.17, 1.745
    cabine, q, vitre = serre(1.02, -2.30, z0, .86, .56, -2.20, z1, .77, C, .05)
    d0, d1, v = .86, -.10, .93
    zh = z0 + (z1 - z0) * v
    h0 = 1.02 - .46 * v - .05
    p = Porte([(.50, d0, d1, W), (1.128, d0, d1, W), (z0 + .008, d0, d1, .864), (zh, h0, d1, .86 - .09 * v + .004)], C, (coque, cabine), garniture='cuir', creux='gris_nuit')
    for x in (.40, -.40):
        siege(x, .20, .86, 'bois_clair', .50, .54)
    volant(.40, .64, 1.18)
    n0 = len(_outils._pieces)
    plaque(p.quad(2), .02, 1, .02, 1, N, .003)
    plaque(p.quad(2), .10, .95, .08, .90, 'verre', .007)
    reflet(p.quad(2), .40, .08, .90, .10, .06, .011)
    poignee(1, W + .002, .02, .98)
    cote(1, W - .004, .024, -d0, -d1, .60, .65, CHROME)
    p.prend(n0)
    # Tout le vitrage forme un bandeau noir ; toit vitré en deux panneaux.
    plaque(q['av'], .03, .97, .03, .97, N, .003)
    plaque(q['av'], .06, .94, .08, .93, 'verre', .007)
    reflet(q['av'], .54, .10, .91, .11, .08, .012)
    essuie_glaces(q['av'])
    plaque(q['toit'], .16, .84, .06, .95, N, .004)
    for a, b in ((.09, .46), (.50, .92)):
        plaque(q['toit'], .19, .81, a, b, 'verre', .008)
        decal(q['toit'], [(.50, a), (.60, a), (.70, b), (.60, b)], 'verre_clair', .012)
    # Capot plat à deux bossages.
    capot = ((-W, -2.30, 1.14), (W, -2.30, 1.14), (W, -1.02, 1.19), (-W, -1.02, 1.19))
    for s in (1, -1):
        x0, x1 = sorted((s * .22, s * .62))
        anneaux([[(x0, -2.24, 1.13), (x1, -2.24, 1.13), (x1, -1.12, 1.175), (x0, -1.12, 1.175)], [(x0 + .05, -2.16, 1.18), (x1 - .05, -2.16, 1.18), (x1 - .05, -1.20, 1.215), (x0 + .05, -1.20, 1.215)]], C)
    for s in (0, 1):
        decal(capot, miroir(s, [(.075, .02), (.085, .02), (.085, .97), (.075, .97)]), N, .005)
    # Face droite : large calandre chromée à lames horizontales, optiques carrées.
    cal = [(-.46, .66), (.46, .66), (.50, .72), (.50, 1.06), (.46, 1.12), (-.46, 1.12), (-.50, 1.06), (-.50, .72)]
    calandre(cal, 2.30, 2.42, .05, (), 0, 0)
    for z in (.775, .875, .975):
        bloc(-.44, .44, -2.442, -2.42, z - .02, z + .02, CHROME, 'b')
    disque(0, 2.442, .875, .07, 'laiton', 6, .006)
    for s in (1, -1):
        a, b = sorted((s * .52, s * .85))
        bloc(a, b, -2.385, -2.30, .74, 1.05, N, 'b')
        a, b = sorted((s * .55, s * .82))
        bloc(a, b, -2.400, -2.38, .90, 1.02, 'phare', 'b', neon=True)
        bloc(a, b, -2.396, -2.38, .78, .85, 'gris_clair', 'b')
        a, b = sorted((s * .62, s * .80))
        bloc(a, b, -2.375, -2.30, .655, .70, 'orange', 'b')
    f = lame(W + .02, 2.32, 2.45, 2.02, .42, .63, 'gris_fonce', .12)
    plaque(f, .22, .78, .06, .50, CHROME, .004)
    immatriculation(f, W - .10, .42, .63, 'GT-440', .30, 1, .10)
    for s in (1, -1):
        poly = plan(s, W)
        for c in ess:
            aile(s, c, r, .485, .575, W - .05, .965, N, .42, 6)
        a, b = sorted((s * .78, s * .965))
        bloc(a, b, -.92, .86, .34, .40, CHROME, 'l' if s > 0 else 'r')
        plaque(face(a, b, -.92, .86, .34, .40, 'u'), .15, .85, .03, .97, N, .004)
        poly(cadre(.94, -.88, .40, .49), N, .004)
        for a, b in (((.94, d0 + JEU), (d1 - JEU, -.88)) if s > 0 else ((.94, -.88),)):
            cote(s, W - .004, .024, -a, -b, .60, .65, CHROME)
        for a in ((d0, d1, -.98) if s < 0 else (-.98,)):
            poly(cadre(a - .006, a + .006, .86 if a == -.98 else .50, 1.128), N, .008)
        if s < 0:
            poignee(s, W + .002, .02, .98)
            vitre(s, [(d0 - .01, z0 + .012), (d1, z0 + .012), (d1, zh), (h0 + .01, zh)], N, .004)
            vitre(s, [(d0 - .10, z0 + .06), (d1 + .05, z0 + .06), (d1 + .05, zh - .05), (h0 - .03, zh - .05)], 'verre', .009)
            vitre(s, [(.42, z0 + .06), (.30, z0 + .06), (.18, zh - .05), (.30, zh - .05)], 'verre_clair', .012)
        vitre(s, [(d1 - .015, z0 + .012), (-2.22, z0 + .012), (-2.14, zh), (d1 - .015, zh)], N, .004)
        vitre(s, cadre(d1 - .06, -.94, z0 + .06, zh - .05), 'verre', .009)
        vitre(s, cadre(-1.02, -1.58, z0 + .06, zh - .05), 'verre', .009)
        vitre(s, [(-1.66, z0 + .06), (-2.15, z0 + .06), (-2.10, zh - .05), (-1.66, zh - .05)], 'verre', .009)
        vitre(s, [(-.36, z0 + .06), (-.48, z0 + .06), (-.60, zh - .05), (-.48, zh - .05)], 'verre_clair', .012)
        poignee(s, W + .002, -.84, .98)
        # Prise d'air d'aile.
        poly([(1.00, .92), (.92, .92), (.92, 1.06), (1.00, 1.06)], CHROME, .008)
        retro(s, .84, 1.0, -.98, -.87, 1.21, 1.38, CHROME)
        # Barres de toit chromées, sur trois pieds.
        x = s * .665
        barre((x, -.46, 1.895), (x, 2.10, 1.895), .05, .045, CHROME)
        for y in (-.38, .82, 2.02):
            bloc(x - .025, x + .025, y - .06, y + .06, 1.74, 1.88, N, 'ud')
    for y in (.22, 1.42):
        barre((-.66, y, 1.888), (.66, y, 1.888), .09, .03, CHROME, bouts=False)
    # Hayon : lunette noire, feux en colonne, jonc chromé.
    plaque(q['ar'], .03, .97, .05, .96, N, .003)
    plaque(q['ar'], .09, .91, .12, .88, 'verre', .007)
    reflet(q['ar'], .60, .14, .86, .12, .08, .012)
    bloc(-.66, .66, 2.14, 2.30, 1.735, 1.775, C, 'f', serre=.01)
    bloc(-.60, .60, 2.35, 2.385, .985, 1.03, CHROME, 'f')
    for s in (1, -1):
        a, b = sorted((s * .66, s * .84))
        bloc(a, b, 2.30, 2.385, .70, 1.11, N, 'f')
        a, b = sorted((s * .685, s * .815))
        bloc(a, b, 2.36, 2.400, .87, 1.085, 'neon_rouge', 'f', neon=True)
        bloc(a, b, 2.36, 2.396, .73, .83, 'orange', 'f')
        bloc(s * .60 - .09, s * .60 + .09, 2.44, 2.465, .43, .49, CHROME, 'f')
    f = lame(W + .02, -2.32, -2.45, -2.05, .42, .62, 'gris_fonce', .12)
    immatriculation(face(-.6, .6, 2.36, 2.36, .72, .90, 'b'), .6, .72, .90, 'GT-440', 0, 1, .11)
    p.fini()
    roues(ess, .955, r, .29, CHROME, N, 7, 'vert_fonce')
    places([(.40, .20, .86), (-.40, .20, .86), (.40, -.70, .86), (-.40, -.70, .86)])
    finir('voiture_luxe_4x4', (.68, 2.40, .96))


def voiture_luxe_course():
    debut()
    C, N, W, ess, r = 'orange', 'noir', .94, (1.42, -1.34), .33
    haut = [(2.18, .13), (2.27, .22), (2.22, .36), (1.90, .56), (1.06, .755), (-1.20, .79), (-2.10, .80), (-2.20, .74), (-2.20, .34), (-2.06, .16)]
    # Ailes plus hautes que le capot : le bord remonte.
    ret = [(-.20, 0), (-.30, 0), (-.28, .02), (-.10, .055), (0, .03), (0, .02), (.05, .02), (.08, .01), (.08, 0), (.06, 0)]
    coque = caisse(haut, ess, .36, r, .13, W, .26, C, ret, N)
    z0, z1 = .765, 1.015
    cabine, q, vitre = serre(1.20, -1.10, z0, .70, .36, -.42, z1, .47, C, .035)
    d0, d1, v = .84, -.26, .92
    zh = z0 + (z1 - z0) * v
    h0 = 1.20 - .84 * v - .03
    p = Porte([(.22, d0, d1, W), (.74, d0, d1, W), (z0 + .03, d0, d1, .704), (zh, h0, d1, .70 - .23 * v + .004)], C, (coque, cabine), garniture=N, creux='gris_nuit')
    for x in (.34, -.34):
        siege(x, .10, .32, N, .44, .44)
    volant(.34, .56, .62, .14)
    n0 = len(_outils._pieces)
    plaque(p.quad(2), .10, .97, .04, .97, 'verre', .004)
    reflet(p.quad(2), .48, .06, .95, .08, .05, .008)
    p.prend(n0)
    # Bulle sombre ; bande blanche double du nez à l'aileron.
    plaque(q['av'], .04, .96, .03, .98, 'verre')
    reflet(q['av'], .52, .05, .96, .11, .10, .010)
    reflet(q['av'], .70, .05, .96, .04, .10, .010)
    for a, b, za, zb in ((2.215, 1.90, .362, .56), (1.90, 1.21, .56, .72)):
        b_ = ((-.5, -a, za), (.5, -a, za), (.5, -b, zb), (-.5, -b, zb))
        for u in (.26, .60):
            plaque(b_, u, u + .14, 0, 1, 'blanc', .007)
    for u0, u1 in ((.20, .36), (.64, .80)):
        plaque(q['toit'], u0, u1, 0, 1, 'blanc', .006)
    # Prise d'air sur le toit et arête dorsale.
    anneaux([[(-.17, -.02, 1.03), (.17, -.02, 1.03), (.13, -.02, 1.125), (-.13, -.02, 1.125)], [(-.17, .45, 1.02), (.17, .45, 1.02), (.10, .45, 1.10), (-.10, .45, 1.10)], [(-.05, 1.70, .78), (.05, 1.70, .78), (.02, 1.70, .87), (-.02, 1.70, .87)]], N)
    f = ((-.17, -.02, 1.03), (.17, -.02, 1.03), (.13, -.02, 1.125), (-.13, -.02, 1.125))
    plaque(f, .10, .90, .16, .88, 'gris_fonce', .004)
    # Capot moteur : ajours de part et d'autre de l'arête.
    plaque(q['ar'], .06, .94, .05, .97, N, .004)
    for i in range(4):
        w = .16 + i * .20
        for u0, u1 in ((.12, .40), (.60, .88)):
            plaque(q['ar'], u0, u1, w, w + .07, 'gris', .009)
    pont = ((-.68, 1.20, .79), (.68, 1.20, .79), (.68, 2.10, .80), (-.68, 2.10, .80))
    for u0, u1 in ((.06, .40), (.60, .94)):
        plaque(pont, u0, u1, .10, .62, N, .005)
        for w in (.20, .34, .48):
            plaque(pont, u0 + .03, u1 - .03, w, w + .05, 'gris', .010)
    # Nez : sorties d'air du capot, optiques en lame, deux narines.
    nez = ((-W, -1.90, .56), (W, -1.90, .56), (W, -1.06, .755), (-W, -1.06, .755))
    for s in (0, 1):
        decal(nez, miroir(s, [(.17, .18), (.33, .10), (.33, .44), (.20, .62)]), N, .008)
        for k in (.26, .40):
            decal(nez, miroir(s, [(.185, k), (.33, k - .06), (.33, k), (.19, k + .06)]), 'gris', .013)
    av = ((-.68, -2.22, .36), (.68, -2.22, .36), (.68, -1.90, .56), (-.68, -1.90, .56))
    for s in (0, 1):
        decal(av, miroir(s, [(-.10, .20), (.21, .04), (.21, .44), (-.10, .92)]), N, .010)
        decal(av, miroir(s, [(-.07, .36), (.19, .14), (.19, .30), (-.07, .70)]), 'phare', .018, neon=True)
    bloc(-.70, .70, -2.262, -2.10, .17, .33, N, 'b')
    for x in (-.32, .32):
        bloc(x - .014, x + .014, -2.272, -2.255, .17, .33, C, 'bud')
    immatriculation(face(-.70, .70, -2.262, -2.1, .17, .33, 'f'), .70, .17, .33, 'VX-90', .1, .9)
    lame(W + .03, 2.02, 2.30, 1.86, .085, .125, N, .26)
    for s in (1, -1):
        poly = plan(s, W)
        # Grande bouche derrière la porte, filet blanc.
        poly([(-.31, .72), (-.92, .72), (-.92, .30), (-.56, .30)], N, .006)
        for i in range(3):
            z = .39 + i * .10
            poly([(-.56 + (z - .30) * .52, z), (-.92, z - .02), (-.92, z + .012), (-.545 + (z - .30) * .52, z + .032)], 'gris', .011)
        cote(s, W - .02, .065, -1.04, .94, .10, .17, N)
        poly(cadre(1.03, .88, .21, .245), 'blanc', .006)
        if s < 0:
            for a in (d0, d1):
                poly(cadre(a - .006, a + .006, .22, .74), N, .008)
            vitre(s, [(d0 - .06, z0 + .03), (d1 + .03, z0 + .03), (d1 + .03, zh - .01), (h0 - .02, zh - .01)])
            vitre(s, [(.30, z0 + .03), (.20, z0 + .03), (.06, zh - .01), (.16, zh - .01)], 'verre_clair', .010)
        vitre(s, [(d1 - .05, z0 + .03), (-.86, z0 + .03), (-.44, zh - .01), (d1 - .05, zh - .01)])
        aile(s, ess[0], r, .355, .395, W - .12, W + .035, N, .20)
        aile(s, ess[1], r, .355, .395, W - .12, W + .045, N, .20)
        barre((s * .68, -.88, .79), (s * .90, -.80, .88), .03, .025, N, bouts=False)
        retro(s, .84, 1.0, -.84, -.74, .85, .925, N)
        # Aileron sur deux cols de cygne, joues hautes.
        x = s * .52
        anneaux([[(x + k, 1.92, .79), (x + k, 2.08, .79), (x + k, 2.20, 1.075), (x + k, 2.06, 1.075)] for k in (-.016, .016)], N)
        a, b = sorted((s * .94, s * .965))
        bloc(a, b, 1.95, 2.29, .98, 1.145, C)
    anneaux([[(x, 1.97, 1.075), (x, 2.27, 1.105), (x, 2.27, 1.13), (x, 2.05, 1.115)] for x in (-.94, .94)], N)
    aileron = ((.94, 2.05, 1.115), (-.94, 2.05, 1.115), (-.94, 2.27, 1.13), (.94, 2.27, 1.13))
    for u in (.40, .53):
        plaque(aileron, u, u + .07, 0, 1, 'blanc', .005)
    # Poupe : lame de feux, sorties d'échappement hautes, extracteur.
    bloc(-.80, .80, 2.14, 2.212, .52, .75, N, 'f')
    for s in (1, -1):
        a, b = sorted((s * .20, s * .78))
        bloc(a, b, 2.18, 2.232, .675, .715, 'neon_rouge', 'f', neon=True)
        a, b = sorted((s * .66, s * .78))
        bloc(a, b, 2.18, 2.232, .57, .675, 'neon_rouge', 'f', neon=True)
        tour([(-2.16, .062), (-2.265, .062)], 8, CHROME, x=s * .13, z=.60)
        disque(s * .13, -2.265, .60, .044, 'sang', 6, .003, cote='b')
    immatriculation(face(-.80, .80, 2.2, 2.2, .36, .50, 'b'), .80, .36, .50, 'VX-90', .1, 1, .085)
    lame(W - .02, -2.02, -2.27, -1.90, .15, .34, N, .16)
    for x in (-.60, -.30, 0, .30, .60):
        bloc(x - .014, x + .014, 2.24, 2.30, .10, .32, 'gris', 'f')
    p.fini()
    roues(ess, W + .02, r, .29, 'gris_clair', N, 5, 'orange')
    places([(.34, .10, .32), (-.34, .10, .32), (.30, -.34, .36), (-.30, -.34, .36)])
    finir('voiture_luxe_course', (.62, 2.19, .47))


if __name__ == '__main__':
    choix = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for f in (voiture_luxe_berline, voiture_luxe_cabriolet, voiture_luxe_4x4, voiture_luxe_course):
        if not choix or f.__name__ in choix:
            f()
