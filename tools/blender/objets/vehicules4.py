"""V4 : ambulance, camion de pompiers, dépanneuse. Avant vers -Y, livrées inventées, aucun texte lisible.

Un seul modèle : CLAN_SEUL=ambulance npm run asset -- tools/blender/objets/vehicules4.py
Le jeu fait clignoter tout néon situé plus haut que `gyro_bleu` moins 20 cm : aucun autre éclairage à cette hauteur.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _vehicule import *
from utilitaires import feux_arriere, feux_avant, joint

PLAQUE = '-- ---'  # immatriculation illisible


def trait(dessine, pts, larg, color, off):
    """Ligne brisée faite de quads. dessine(points, couleur, décalage), points antihoraires."""
    for p, q in zip(pts, pts[1:]):
        dx, dy = q[0] - p[0], q[1] - p[1]
        k = larg / 2 / math.hypot(dx, dy)
        n, e = (-dy * k, dx * k), (dx * k * .4, dy * k * .4)
        dessine([(p[0] - n[0] - e[0], p[1] - n[1] - e[1]), (q[0] - n[0] + e[0], q[1] - n[1] + e[1]),
                 (q[0] + n[0] + e[0], q[1] + n[1] + e[1]), (p[0] + n[0] - e[0], p[1] + n[1] - e[1])], color, off)


def sur(x0, x1, y0, y1, z):
    """poly([(x, y)], couleur, décalage) sur une surface horizontale."""
    q = face(x0, x1, y0, y1, 0, z, 'u')
    return lambda pts, color, off=.005, neon=False: decal(q, [((x - x0) / (x1 - x0), (y - y0) / (y1 - y0)) for x, y in pts], color, off, neon)


def derriere(x0, x1, y, z0, z1):
    """poly([(x, z)], couleur, décalage) sur une face arrière ; x compté vers la droite de l'image, donc vers -x."""
    q = face(x0, x1, 0, y, z0, z1, 'b')
    return lambda pts, color, off=.005, neon=False: decal(q, [((x - x0) / (x1 - x0), (z - z0) / (z1 - z0)) for x, z in pts], color, off, neon)


def chevrons(poly, x0, x1, z0, z1, n, color, off=.005):
    """Bandes obliques qui montent vers le milieu."""
    m, p = (x0 + x1) / 2, (x1 - x0) / 2 / n
    for i in range(n):
        a = x0 + i * p
        h = min(p, m - a - p / 2)
        poly([(a, z0), (a + p / 2, z0), (a + p / 2 + h, z1), (a + h, z1)], color, off)
        b = x0 + x1 - a
        poly([(b - p / 2, z0), (b, z0), (b - h, z1), (b - p / 2 - h, z1)], color, off)


def pouls(y, z, l, h):
    """Tracé de battement de cœur, centré, long de l."""
    return [(y + l * u, z + h * v) for u, v in ((-.5, 0), (-.22, 0), (-.13, .30), (-.03, -.55), (.09, .62), (.18, 0), (.5, 0))]


def rampe(demi, y0, y1, z, h, gauche, droite, socle='gris_fonce'):
    """Rampe lumineuse posée sur un toit ; renvoie la hauteur du feu."""
    bloc(-demi, demi, y0, y1, z - .01, z + .05, socle, 'd')
    bloc(-.10, .10, y0 + .02, y1 - .02, z + .05, z + h * .8, 'gris', 'd', serre=.02)
    for x0, x1, c in ((.11, demi - .02, gauche), (-demi + .02, -.11, droite)):
        bloc(x0, x1, y0 + .01, y1 - .01, z + .05, z + h, c, 'd', neon=True, serre=.03)
    return z + h * .6


def pare_brise(x, a0, z0, a1, z1, v0=.05, v1=.94):
    q = ((-x, -a0, z0), (x, -a0, z0), (x, -a1, z1), (-x, -a1, z1))
    plaque(q, .02, .98, v0, v1, 'verre')
    reflet(q, .54, v0 + .02, v1 - .02)
    reflet(q, .70, v0 + .02, v1 - .02, .04)
    essuie_glaces(q)
    return q


# --- ambulance -----------------------------------------------------------------------------------

def ambulance():
    debut()
    W, M, av, ar, ess = 1.0, 1.10, 2.80, -2.80, (1.98, -1.75)
    zc, zt = 2.08, 2.42
    cab = caisse([(av - .05, .36), (av, .58), (av - .03, 1.06), (av - .18, 1.18), (2.08, 1.32), (1.46, 1.98), (1.28, zc), (.66, zc), (.66, .36)],
                 ess[:1], .44, .36, .36, W, .10, 'blanc',
                 [(-.05, 0), (-.08, 0), (-.08, -.03), (-.07, -.06), (-.03, -.05), (-.05, -.07), (-.02, -.09), (0, -.09), (0, 0)])
    mod = caisse([(.72, .36), (.72, 2.30), (.62, zt), (ar + .10, zt), (ar, 2.32), (ar, .36)], ess[1:], .46, .36, .36, M, .09, 'blanc',
                 [(-.07, 0), (-.07, -.02), (-.02, -.08), (.02, -.08), (.07, -.02), (.07, 0)])
    # Portière.
    bord = lambda z: 2.08 - (z - 1.32) * .94 - .20
    p = Porte([(.46, 1.50, .82, W), (1.30, 1.50, .82, W), (1.32 + .38 / .94, 1.50, .82, W), (1.88, bord(1.88), .82, W)], 'blanc', (cab,), fond=-.85, garniture='gris')
    for x in (.46, -.46):
        siege(x, 1.0, .96, 'petrole')
    volant(.46, 1.42, 1.24)
    n0 = len(_outils._pieces)
    _, poly = flanc(1, W, -2.2, -.7, .36, 2.0)
    vitre = [(-1.42, 1.38), (-.90, 1.38), (-.90, 1.82), (-1.30, 1.82), (-1.42, 1.68)]
    poly(vitre, 'verre', .006)
    poly([(-1.26, 1.40), (-1.14, 1.40), (-1.02, 1.80), (-1.14, 1.80)], 'verre_clair', .010)
    cote(1, W, .025, -.98, -.86, 1.27, 1.31, 'noir')
    p.prend(n0)
    # Capot et pare-brise.
    capot = ((-W, -(av - .18), 1.18), (W, -(av - .18), 1.18), (W, -2.08, 1.32), (-W, -2.08, 1.32))
    plaque(capot, .08, .92, .06, .92, 'gris', .004)
    plaque(capot, .090, .910, .09, .89, 'blanc', .010)
    for s in (0, 1):
        u = lambda v: 1 - v if s else v
        d = [(u(.12), .10), (u(.24), .10), (u(.40), .86), (u(.28), .86)]
        decal(capot, d[::-1] if s else d, 'petrole', .014)
    pare_brise(W - .10, 2.08, 1.32, 1.46, 1.98)
    # Casquette profilée entre la cabine et la cellule.
    anneaux([[(-.84, -1.30, zc - .02), (.84, -1.30, zc - .02), (.98, -.70, zc - .02), (-.98, -.70, zc - .02)],
             [(-.78, -.86, 2.35), (.78, -.86, 2.35), (.92, -.70, 2.37), (-.92, -.70, 2.37)]], 'blanc')
    # Flancs.
    for s in (1, -1):
        n0 = len(_outils._pieces)
        _, poly = flanc(s, W, -2.2, -.7, .36, 2.0)
        rect(poly, -1.53, -.70, 1.02, 1.20, 'neon_menthe', .004)
        rect(poly, -1.53, -.70, .95, .985, 'petrole', .004)
        if s > 0:
            p.tranche(n0)
        else:
            poly(vitre, 'verre', .006)
            poly([(-1.26, 1.40), (-1.14, 1.40), (-1.02, 1.80), (-1.14, 1.80)], 'verre_clair', .010)
            joint(poly, -1.50, .46, 1.70)
            joint(poly, -.82, .46, 1.88)
            cote(s, W, .025, -.98, -.86, 1.27, 1.31, 'noir')
        _, poly = flanc(s, M, -.72, 2.80, .36, zt)
        # Bande menthe, filets, tracé de pouls : la livrée inventée.
        rect(poly, -.65, 2.73, 1.02, 1.34, 'neon_menthe', .005)
        rect(poly, -.65, 2.73, .95, .985, 'petrole', .005)
        rect(poly, -.65, 2.73, 1.375, 1.41, 'petrole', .005)
        trait(poly, pouls(1.28, 1.76, 1.70, .62), .055, 'petrole', .007)
        # Fenêtre dépolie allumée, porte latérale à droite, trappes.
        rect(poly, -.42, .30, 1.60, 2.10, 'noir', .005)
        rect(poly, -.38, .26, 1.64, 2.06, 'fenetre_froide', .009, neon=True)
        rect(poly, -.08, -.05, 1.64, 2.06, 'gris', .012)
        if s < 0:
            for y in (-.50, .38):
                joint(poly, y, .44, 2.22)
            cote(s, M, .02, .22, .32, 1.44, 1.48, 'noir')
        else:
            rect(poly, -.50, .30, .48, .88, 'gris_clair', .006)
            rect(poly, -.48, .28, .50, .86, 'blanc', .009)
            rect(poly, .16, .24, .66, .70, 'noir', .012)
        for y in (.52, 2.55):
            rect(poly, y, y + .12, .80, .86, 'orange', .008)
        cote(s, M - .01, .02, -.66, 1.26, .35, .42, 'gris')
        cote(s, M - .01, .02, 2.24, 2.74, .35, .42, 'gris')
        retro(s, W - .03, W + .105, -1.72, -1.62, 1.40, 1.72, 'noir')
    # Avant.
    y = -av
    bloc(-.48, .48, y - .012, y + .06, .68, .98, 'noir', 'b')
    for z in (.73, .81, .89):
        bloc(-.46, .46, y - .022, y - .01, z, z + .025, 'gris_clair', 'b')
    feux_avant(y, .52, .86, .68, .98)
    pare_chocs(W, av, ar, .34, .60, 'gris', PLAQUE, bande='neon_menthe', dep=.045)
    # Arrière : grande porte, damier oblique, deux vitres dépolies.
    feux_arriere(-ar, .86, .99, .68, 1.16)
    q, fini = porte_arriere(.78, -ar, .86, 2.20, 'blanc', (mod,), -.20, 'gris_clair')
    poly = derriere(-.78, .78, -ar, .86, 2.20)
    plaque(q, 0, 1, .02, .30, 'neon_menthe', .005)
    chevrons(poly, -.76, .76, .89, 1.26, 4, 'petrole', .009)
    for x0, x1 in ((-.68, -.08), (.08, .68)):
        poly([(x0, 1.52), (x1, 1.52), (x1, 2.04), (x0, 2.04)], 'noir', .005)
        poly([(x0 + .04, 1.56), (x1 - .04, 1.56), (x1 - .04, 2.00), (x0 + .04, 2.00)], 'fenetre_froide', .009, True)
    plaque(q, .494, .506, 0, 1, 'gris', .012)
    bloc(-.66, -.54, -ar, -ar + .03, 1.32, 1.44, 'noir', 'f')
    fini()
    # Intérieur : sol, banquette, meuble à tiroirs, plafonnier. Le milieu reste libre pour le brancard.
    peindre(mod, 'crepi_bleu', lambda c, n: n.z > .5 and .80 < c.z < .90)
    bloc(.44, .77, -.18, 2.66, .86, 1.24, 'petrole', 'dl')
    bloc(.42, .77, -.18, 2.66, 1.24, 1.30, 'crepi_bleu', 'dl')
    bloc(-.77, -.44, -.18, 2.62, .86, 1.50, 'blanc_sale', 'dr')
    f = face(-.77, -.44, -.18, 2.62, .86, 1.50, 'r')
    for i in range(3):
        for v in (.12, .55):
            plaque(f, .05 + i * .32, .31 + i * .32, v, v + .33, ('neon_menthe', 'gris_clair', 'orange')[(i + (v > .5)) % 3], .004)
    bloc(-.10, .10, .10, 2.30, 2.16, 2.20, 'fenetre_froide', 'u', neon=True)
    # Toit : pouls lisible d'en haut, climatiseur, feux de coin.
    toit = sur(-1, 1, -.60, 2.70, zt)
    toit([(-.80, .62), (.80, .62), (.80, 2.36), (-.80, 2.36)], 'neon_menthe', .004)
    trait(lambda pts, c, o: toit([(a, b) for a, b in pts], c, o), pouls(0, 1.49, 1.50, 1.05), .10, 'petrole', .008)
    bloc(-.40, .40, -.16, .44, zt - .005, zt + .09, 'gris_clair', 'd', serre=.03)
    plaque(face(-.37, .37, -.13, .41, 0, zt + .09, 'u'), .14, .86, .16, .84, 'gris', .004)
    zg = rampe(.82, -.60, -.32, zt, .19, 'neon_bleu', 'neon_rouge')
    for s, c in ((1, 'neon_bleu'), (-1, 'neon_rouge')):
        a, b = sorted((s * .78, s * .98))
        bloc(a, b, 2.52, 2.68, zt - .005, zt + .11, c, 'd', neon=True, serre=.02)
    p.fini()
    roues(ess, M - .06, .36, .26)
    places([(.46, 1.0, .96), (-.46, 1.0, .96), (.60, -.45, 1.30), (.60, -1.45, 1.30)])
    finir('ambulance', (.69, av + .04, .86), (.46, .46, zg))


# --- cabines avancées ----------------------------------------------------------------------------

def bras_retro(s, W, y, z0, z1):
    barre((s * (W - .06), y + .10, z1 - .04), (s * (W + .02), y, z1 - .04), .03, .03, 'noir')
    retro(s, W - .03, W + .065, y - .05, y + .03, z0, z1, 'noir')


def nez(W, av, z0, z1, color, bande):
    """Pare-chocs avant d'un camion et plaque illisible."""
    Y = lambda d: -(av + d)
    ring = lambda z: [(-W + .01, Y(-.24), z), (-W + .01, Y(-.04), z), (-W + .16, Y(.05), z), (W - .16, Y(.05), z), (W - .01, Y(-.04), z), (W - .01, Y(-.24), z)]
    anneaux([ring(z0), ring(z1)], color)
    k = W - .16
    q = face(-k, k, Y(.05), 0, z0, z1, 'f')
    chevrons(lambda pts, c, o: decal(q, [((x + k) / (2 * k), z) for x, z in pts], c, o), -k + .02, k - .02, .12, .88, 4, bande, .004)
    plaque(q, .5 - .2 / k / 2 * 1.3, .5 + .2 / k / 2 * 1.3, .16, .84, 'blanc_sale', .010)
    texte(q, PLAQUE, .5 - .1 / k, .5 + .1 / k, .25, .75, 'noir', .014)


def echelle(x, a0, a1, z, pas, color='acier', ep=.05, haut=.07):
    """Échelle à plat : deux montants, barreaux."""
    for s in (1, -1):
        bloc(s * x - ep / 2, s * x + ep / 2, -a0, -a1, z, z + haut, color)
    n = round((a0 - a1) / pas)
    for i in range(n):
        y = -a0 + (i + .5) * (a0 - a1) / n
        bloc(-x + ep / 2, x - ep / 2, y - .02, y + .02, z + .015, z + haut - .015, 'gris_clair', 'lrd')


# --- pompiers ------------------------------------------------------------------------------------

def camion_pompiers():
    debut()
    R = 'rouge_fonce'
    W, B, av, arr, ar, ess = 1.12, 1.16, 3.82, 1.34, -3.84, (2.78, -2.25)
    zc, zt = 2.50, 2.48
    cab = caisse([(av - .04, .42), (av, .70), (av - .02, 1.36), (av - .24, 2.34), (av - .42, zc), (arr + .10, zc), (arr, 2.40), (arr, .42)],
                 ess[:1], .56, .46, .42, W, .12, R,
                 [(-.05, 0), (-.08, 0), (-.08, 0), (-.08, -.06), (-.04, -.10), (.04, -.10), (.05, -.05), (.05, 0)])
    caisse([(1.26, .48), (1.26, 2.40), (1.18, zt), (ar + .08, zt), (ar, 2.40), (ar, .48)], ess[1:], .56, .46, .48, B, .06, R,
           [(-.05, 0), (-.05, -.02), (-.01, -.06), (.01, -.06), (.05, -.02), (.05, 0)])
    p = Porte([(1.12, 3.44, 2.44, W), (1.44, 3.44, 2.44, W), (1.62, 3.44, 2.44, W), (2.24, 3.30, 2.44, W)], R, (cab,), fond=-.95, garniture='gris_fonce')
    for x in (.52, -.52):
        siege(x, 2.80, 1.38, 'gris_fonce')
    volant(.52, 3.26, 1.60, .20)
    v1 = [(-3.36, 1.50), (-2.54, 1.50), (-2.54, 2.14), (-3.24, 2.14)]
    eclat = [(-3.00, 1.52), (-2.86, 1.52), (-2.70, 2.12), (-2.84, 2.12)]
    n0 = len(_outils._pieces)
    _, poly = flanc(1, W, -3.7, -1.3, .42, 2.4)
    poly(v1, 'verre', .006)
    poly(eclat, 'verre_clair', .010)
    cote(1, W, .025, -2.68, -2.52, 1.34, 1.38, 'acier')
    p.prend(n0)
    pare_brise(W - .10, av - .02, 1.36, av - .24, 2.34, .06, .93)
    for s in (1, -1):
        n0 = len(_outils._pieces)
        _, poly = flanc(s, W, -3.7, -1.3, .42, 2.4)
        # Bande claire continue de la cabine à l'arrière.
        rect(poly, -3.70, -1.39, 1.17, 1.27, 'blanc', .005)
        if s > 0:
            p.tranche(n0)
        else:
            poly(v1, 'verre', .006)
            poly(eclat, 'verre_clair', .010)
            joint(poly, -3.44, 1.12, 1.62, 'noir')
            joint(poly, -2.44, 1.12, 2.24, 'noir')
            rect(poly, -3.44, -2.44, 1.105, 1.13, 'noir', .010)
            cote(s, W, .025, -2.68, -2.52, 1.34, 1.38, 'acier')
        # Seconde rangée : porte dessinée.
        poly([(-2.28, 1.50), (-1.52, 1.50), (-1.52, 2.14), (-2.28, 2.14)], 'verre', .006)
        poly([(-2.02, 1.52), (-1.90, 1.52), (-1.74, 2.12), (-1.86, 2.12)], 'verre_clair', .010)
        joint(poly, -1.43, .50, 2.24, 'noir')
        joint(poly, -2.36, 1.12, 2.24, 'noir')
        cote(s, W, .025, -1.66, -1.50, 1.34, 1.38, 'acier')
        bloc(*sorted((s * .80, s * (W + .01))), -2.16, -1.42, .40, .47, 'acier')
        bras_retro(s, W, -3.62, 1.56, 2.10)
        # Coffres à rideau.
        _, poly = flanc(s, B, -1.26, 3.84, .48, zt)
        rect(poly, -1.20, 3.78, 1.17, 1.27, 'blanc', .005)
        rect(poly, -1.20, 3.78, 2.26, 2.34, 'jaune', .005)
        for y0, y1, z0 in ((-1.10, .16, .62), (.28, 1.54, .62), (1.66, 2.84, 1.36), (2.94, 3.70, .62)):
            rect(poly, y0, y1, z0, 2.16, 'noir', .008)
            rect(poly, y0 + .04, y1 - .04, z0 + .04, 2.12, 'acier', .012)
            n = round((2.08 - z0) / .32)
            for i in range(1, n):
                z = z0 + .04 + (2.08 - z0) * i / n
                rect(poly, y0 + .04, y1 - .04, z - .009, z + .009, 'metal', .015)
            m = (y0 + y1) / 2
            rect(poly, m - .16, m + .16, z0 + .07, z0 + .11, 'noir', .018)
        # Raccords d'eau en laiton, feux de gabarit.
        for y in (1.72, 2.78):
            rect(poly, y - .03, y + .03, 1.06, 1.12, 'orange', .008)
        for z in (.76, .98):
            tour([(s * (B - .01), .062), (s * (B + .035), .055)], 6, 'laiton', x=.22, z=z, axe='x')
    # Face avant.
    y = -av
    bloc(-.60, .60, y - .015, y + .06, .84, 1.20, 'noir', 'b')
    for z in (.90, .99, 1.08):
        bloc(-.58, .58, y - .026, y - .012, z, z + .03, 'acier', 'b')
    feux_avant(y, .66, .98, .76, 1.08)
    nez(W, av - .01, .36, .66, 'blanc', 'rouge')
    # Arrière : rideau, chevrons, feux, crochets d'échelle.
    d = derriere(-B, B, -ar, .48, zt)
    R4 = lambda x0, x1, z0, z1, c, o: d([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], c, o)
    R4(-.74, .74, 1.16, 2.24, 'noir', .006)
    R4(-.70, .70, 1.20, 2.20, 'acier', .010)
    for i in range(1, 6):
        R4(-.70, .70, 1.20 + i * .167 - .009, 1.20 + i * .167 + .009, 'metal', .013)
    R4(-.18, .18, 1.24, 1.28, 'noir', .016)
    R4(-.80, .80, .72, 1.08, 'jaune', .006)
    chevrons(d, -.80, .80, .72, 1.08, 4, 'rouge', .010)
    feux_arriere(-ar - .01, .90, 1.06, .70, 1.20)
    bloc(-1.08, 1.08, 3.66, 3.86, .36, .56, 'blanc')
    R5 = face(-.2, .2, 0, 3.86, .39, .53, 'b')
    plaque(R5, 0, 1, 0, 1, 'blanc_sale', .004)
    texte(R5, PLAQUE, .12, .88, .2, .8, 'noir', .008)
    # Toit : marchepied strié, coffres, tuyau roulé, tourelle.
    t = sur(-B, B, -1.2, 3.8, zt)
    for s in (1, -1):
        a, b = sorted((s * .62, s * 1.04))
        t([(a, -1.10), (b, -1.10), (b, 3.70), (a, 3.70)], 'metal_fonce', .004)
        for i in range(6):
            yy = -.85 + i * .78
            t([(a + .04, yy), (b - .04, yy), (b - .04, yy + .05), (a + .04, yy + .05)], 'metal', .007)
    bloc(.64, 1.02, -.95, .55, zt, zt + .20, 'metal', 'd', serre=.02)
    bloc(-1.02, -.64, .20, 1.70, zt, zt + .20, 'metal', 'd', serre=.02)
    tour([(zt, .20), (zt + .13, .20)], 10, 'tissu_beige', x=-.82, z=-.55, axe='z')
    tour([(zt + .13, .09), (zt + .134, .09)], 8, 'rouge', x=-.82, z=-.55, axe='z')
    # Échelle repliée sur sa couronne, qui repose au-dessus de la cabine.
    tour([(zt - .01, .52), (zt + .12, .48)], 12, 'gris_fonce', z=2.72, axe='z')
    for s in (1, -1):
        bloc(*sorted((s * .30, s * .44)), 2.42, 3.08, zt + .10, 2.90, 'metal_fonce', 'd', serre=.02)
    for a, h in ((2.30, zc), (-.60, zt)):
        for s in (1, -1):
            bloc(s * .34 - .03, s * .34 + .03, -a - .03, -a + .03, h - .01, 2.80, 'metal_fonce', 'ud')
        bloc(-.42, .42, -a - .035, -a + .035, 2.74, 2.80, 'metal_fonce')
    echelle(.36, 2.62, -3.72, 2.80, .42)
    echelle(.25, 2.42, -3.30, 2.96, .50, 'blanc_sale', .045, .06)
    barre((-.30, -2.60, 2.90), (.30, -2.60, 2.90), .06, .06, 'jaune')
    zg = rampe(.92, -3.30, -3.02, zc, .20, 'neon_bleu', 'neon_rouge')
    p.fini()
    roues(ess, W - .01, .46, .30, 'blanc_sale')
    places([(.52, 2.80, 1.38), (-.52, 2.80, 1.38), (.52, 1.80, 1.38), (-.52, 1.80, 1.38)])
    finir('camion_pompiers', (.82, av + .04, .96), (.52, 3.16, zg))


# --- dépanneuse ----------------------------------------------------------------------------------

def depanneuse():
    debut()
    O = 'orange'
    W, av, arr, ess = 1.03, 3.22, 1.40, (2.38, -1.95)
    zc, zp = 2.18, .98
    cab = caisse([(av - .05, .42), (av, .66), (av - .02, 1.14), (av - .16, 1.26), (2.82, 1.34), (2.38, 2.06), (2.22, zc), (arr + .10, zc), (arr, 2.08), (arr, .42)],
                 ess[:1], .52, .42, .42, W, .11, O,
                 [(-.05, 0), (-.08, 0), (-.08, -.03), (-.07, -.06), (-.04, -.05), (-.05, -.08), (-.02, -.10), (.04, -.10), (.05, -.05), (.05, 0)])
    p = Porte([(1.02, 2.62, 1.60, W), (1.34, 2.62, 1.60, W), (1.96, 2.24, 1.60, W)], O, (cab,), fond=-.86, garniture='gris_fonce')
    for x in (.48, -.48):
        siege(x, 1.94, 1.18, 'cuir')
    volant(.48, 2.36, 1.42, .18)
    vitre = [(-2.52, 1.40), (-1.70, 1.40), (-1.70, 1.90), (-2.22, 1.90)]
    eclat = [(-2.16, 1.42), (-2.02, 1.42), (-1.90, 1.88), (-2.04, 1.88)]
    n0 = len(_outils._pieces)
    _, poly = flanc(1, W, -3.2, -1.4, .42, 2.1)
    poly(vitre, 'verre', .006)
    poly(eclat, 'verre_clair', .010)
    cote(1, W, .025, -1.84, -1.70, 1.28, 1.32, 'noir')
    p.prend(n0)
    capot = ((-W, -(av - .16), 1.26), (W, -(av - .16), 1.26), (W, -2.82, 1.34), (-W, -2.82, 1.34))
    plaque(capot, .10, .90, .10, .90, 'noir', .004)
    plaque(capot, .112, .888, .18, .82, 'rouille', .010)
    pare_brise(W - .10, 2.82, 1.34, 2.38, 2.06)
    # Crochet stylisé sur les portières.
    crochet = [(-2.10, 1.27), (-2.10, 1.19), (-2.18, 1.13), (-2.13, 1.07), (-2.04, 1.09), (-2.02, 1.14)]
    for s in (1, -1):
        n0 = len(_outils._pieces)
        _, poly = flanc(s, W, -3.2, -1.4, .42, 2.1)
        rect(poly, -2.62, -1.45, 1.05, 1.24, 'blanc_sale', .004)
        trait(poly, crochet, .035, 'noir', .010)
        if s > 0:
            p.tranche(n0)
        else:
            poly(vitre, 'verre', .006)
            poly(eclat, 'verre_clair', .010)
            joint(poly, -2.62, 1.02, 1.36, 'noir')
            joint(poly, -1.60, 1.02, 1.96, 'noir')
            rect(poly, -2.62, -1.60, 1.01, 1.03, 'noir', .010)
            cote(s, W, .025, -1.84, -1.70, 1.28, 1.32, 'noir')
        # Usure, marchepied, rétroviseur.
        poly([(-3.12, .70), (-2.95, .66), (-2.92, .86), (-3.06, .94)], 'rouille', .006)
        poly([(-1.80, .46), (-1.46, .46), (-1.46, .64), (-1.62, .58)], 'crepi', .006)
        bloc(*sorted((s * .78, s * (W + .02))), -1.84, -1.42, .38, .46, 'metal_fonce')
        bras_retro(s, W + .01, -2.76, 1.40, 1.80)
        # Coffre à outils sous le plateau, réservoir, bavette.
        a, b = sorted((s * .66, s * 1.04))
        bloc(a, b, -1.16, .62, .46, .84, O if s > 0 else 'metal_fonce', 'u')
        _, poly = flanc(s, 1.04, -1.16, .62, .46, .84)
        for y0, y1 in ((-1.10, -.30), (-.24, .56)):
            rect(poly, y0, y1, .50, .80, 'noir', .004)
            rect(poly, y0 + .015, y1 - .015, .515, .785, O if s > 0 else 'metal', .008)
            rect(poly, y0 + .34, y0 + .46, .68, .72, 'acier', .012)
        bloc(*sorted((s * .74, s * 1.04)), 2.46, 2.49, .22, .84, 'noir')
    # Avant.
    y = -av
    bloc(-.50, .50, y - .012, y + .06, .74, 1.04, 'noir', 'b')
    for z in (.79, .87, .95):
        bloc(-.48, .48, y - .022, y - .01, z, z + .025, 'metal', 'b')
    feux_avant(y, .56, .88, .72, 1.02)
    nez(W, av, .34, .62, 'gris_fonce', 'jaune')
    # Châssis et plateau, tôle larmée, chemins de roulement clairs.
    y0, y1 = -1.26, 3.28
    bloc(-.42, .42, -1.45, 3.10, .52, .86, 'noir')
    bloc(-1.04, 1.04, y0, y1, .86, zp, 'metal_fonce')
    t = sur(-1.04, 1.04, y0, y1, zp)
    for s in (1, -1):
        a, b = sorted((s * .52, s * .98))
        t([(a, y0 + .10), (b, y0 + .10), (b, y1 - .06), (a, y1 - .06)], 'metal', .004)
        for i in range(14):
            yy = y0 + .24 + i * .31
            t([(a + .05, yy), (b - .05, yy), (b - .05, yy + .06), (a + .05, yy + .06)], 'gris_clair', .008)
        # Longerons orange, bout rayé jaune et noir.
        a, b = sorted((s * 1.035, s * 1.09))
        bloc(a, b, y0, y1, .84, zp + .06, O)
        _, poly = flanc(s, 1.09, y0, y1, .84, zp + .06)
        rect(poly, 2.30, 3.26, .85, zp + .05, 'jaune', .004)
        for i in range(5):
            yy = 2.34 + i * .19
            poly([(yy, .85), (yy + .08, .85), (yy + .13, zp + .05), (yy + .05, zp + .05)], 'noir', .008)
        for yy in (-.80, .70, 2.05):
            rect(poly, yy, yy + .10, .90, .97, 'orange' if yy > 2 else 'blanc_sale', .006)
        # Rampes repliées contre le bout du plateau.
        a, b = sorted((s * .54, s * .96))
        bloc(a, b, y1 - .02, y1 + .02, .44, .92, 'acier')
        q = face(a, b, 0, y1 + .02, .44, .92, 'b')
        for i in range(4):
            plaque(q, .08, .92, .10 + i * .22, .19 + i * .22, 'metal_fonce', .004)
    # Treuil et câble au milieu.
    tour([(-.20, .085), (.20, .085)], 8, 'gris', x=-1.02, z=zp + .10, axe='x')
    for x in (-.24, .24):
        bloc(x - .03, x + .03, -1.14, -.90, zp, zp + .20, 'noir', 'd', serre=.01)
    t([(-.018, -.94), (.018, -.94), (.018, 1.30), (-.018, 1.30)], 'acier', .010)
    t([(-.07, 1.28), (.07, 1.28), (.07, 1.46), (-.07, 1.46)], 'jaune', .012)
    # Arceau de protection derrière la cabine.
    yy = -1.33
    for x in (-.92, .92):
        bloc(x - .05, x + .05, yy - .04, yy + .04, .86, 1.98, O, 'd')
    for z in (1.30, 1.66):
        bloc(-.87, .87, yy - .025, yy + .025, z, z + .05, 'metal_fonce', 'lr')
    bloc(-.97, .97, yy - .045, yy + .045, 1.90, 2.00, O)
    for x in (-.55, -.18, .18, .55):
        bloc(x - .02, x + .02, yy - .02, yy + .02, .98, 1.90, 'metal_fonce', 'ud')
    q = face(-.97, .97, 0, yy + .045, 1.90, 2.00, 'b')
    for u in (.10, .84):
        plaque(q, u, u + .06, .2, .8, 'jaune', .006)
    # Arrière : traverse, feux, fourche de levage repliée.
    bloc(-.50, .50, 3.14, 3.26, .56, .84, 'gris_fonce')
    q = face(-.2, .2, 0, 3.26, .63, .77, 'b')
    plaque(q, 0, 1, 0, 1, 'blanc_sale', .006)
    texte(q, PLAQUE, .12, .88, .2, .8, 'noir', .010)
    for s in (1, -1):
        a, b = sorted((s * .30, s * .48))
        bloc(a, b, 3.25, 3.285, .62, .78, 'neon_rouge', 'f', neon=True)
    bloc(-.07, .07, 2.40, 3.22, .34, .46, 'metal_fonce')
    bloc(-.44, .44, 3.14, 3.26, .33, .43, 'jaune')
    # Rampe orange, projecteur.
    zg = rampe(.70, -2.10, -1.84, zc, .21, 'neon_orange', 'neon_orange')
    p.fini()
    roues(ess, W, .42, .28, 'blanc_sale')
    clan.empty('plateau', (0, 1.2, zp))
    places([(.48, 1.94, 1.18), (-.48, 1.94, 1.18)])
    finir('depanneuse', (.72, av + .04, .90), (.40, 1.97, zg))


SEUL = os.environ.get('CLAN_SEUL', '').split(',')
for f in (ambulance, camion_pompiers, depanneuse):
    if SEUL == [''] or f.__name__ in SEUL:
        f()
