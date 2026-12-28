"""Lieux de tous les jours : pile d'épaves de la casse, totem de la Galerie, sac de repas. Avant vers -Y."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _outils import *


def carcasse(z, h, color, tourne, dx, dy, longue, capot=None):
    """Voiture écrasée, sans roues ni vitres, posée de travers à la hauteur z."""
    n0 = len(_outils._pieces)
    L, W, c = longue / 2, .84, h * .52
    pts = [(L - .10, .04), (L, .12), (L - .04, c * .86), (L * .36, c), (L * .20, h - .03), (-L * .44, h), (-L * .62, c * 1.05), (-L + .04, c * .95), (-L, .14), (-L + .12, .04)]
    profil(pts, W, color, .07)
    for s in (1, -1):
        f = face(-W, W, -L, L, 0, h, 'r' if s > 0 else 'l')
        U = lambda a: (L - a) / (2 * L) if s > 0 else (L + a) / (2 * L)
        def poly(p, coul, off=.006):
            p = [(U(a), b / h) for a, b in p]
            aire = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))
            decal(f, p if aire > 0 else p[::-1], coul, off)
        # Trous des vitres et des roues, rouille.
        poly([(L * .30, c + .03), (-L * .50, c + .04), (-L * .42, h - .09), (L * .17, h - .10)], 'noir')
        poly([(-L * .06, c), (-L * .11, c), (-L * .10, h - .03), (-L * .05, h - .03)], color, .010)
        for a in (L * .62, -L * .60):
            poly([(a + .32 * math.cos(math.pi * i / 4), .10 + .26 * math.sin(math.pi * i / 4)) for i in range(5)], 'noir')
        poly([(L * .30, .10), (L * .02, .06), (-L * .10, .24), (L * .16, .34)], 'rouille', .004)
    k = W - .12
    capot_q = ((-k, -(L - .04), c * .86), (k, -(L - .04), c * .86), (k, -L * .36, c), (-k, -L * .36, c))
    plaque(capot_q, .06, .94, .08, .92, capot or 'noir', .008)
    if not capot:
        bloc(-.34, .30, -L * .72, -L * .44, c * .80, c + .07, 'metal_fonce', 'd', serre=.04)
    plaque(((-k, -L * .36, c), (k, -L * .36, c), (k, -L * .20, h - .03), (-k, -L * .20, h - .03)), .04, .96, .08, .92, 'noir', .008)
    plaque(((-k, -L * .20, h - .03), (k, -L * .20, h - .03), (k, L * .44, h), (-k, L * .44, h)), .12, .55, .20, .70, 'rouille', .008)
    nez = face(-k, k, -L + .02, 0, .10, c * .86, 'f')
    for u in (.04, .74):
        plaque(nez, u, u + .22, .42, .86, 'noir', .022)
    dos = face(-k, k, 0, L - .01, .12, c * .9, 'b')
    for u in (.02, .80):
        plaque(dos, u, u + .18, .40, .80, 'rouge_fonce', .020)
    plaque(((k, L * .62, c * 1.05), (-k, L * .62, c * 1.05), (-k, L * .44, h), (k, L * .44, h)), .06, .94, .10, .88, 'noir', .010)
    m = Matrix.Translation((dx, dy, z)) @ Matrix.Rotation(math.radians(tourne), 4, 'Z')
    for o in _outils._pieces[n0:]:
        o.data.transform(m)


def pile_epaves():
    debut()
    carcasse(0, .86, 'crepi_bleu', 0, 0, 0, 3.95)
    carcasse(.82, .84, 'jaune', 3, .02, .04, 3.70, capot='rouille')
    carcasse(1.62, .84, 'rouge', -3.5, -.02, -.05, 3.72)
    carcasse(2.42, .84, 'blanc_sale', 4, .02, .02, 3.55, capot='vert_fonce')
    # Pneu oublié sur le toit, jante posée contre.
    tour([(3.22, .30), (3.38, .30)], 10, 'caoutchouc', x=.12, z=.35, axe='z')
    garde(clan.mesh('trou', [(.12 + .16 * math.cos(math.pi * i / 4), .35 + .16 * math.sin(math.pi * i / 4), 3.386) for i in range(8)], [tuple(range(8))], 'gris_fonce'))
    fusion('pile')
    exporter('pile_epaves', dos=True)


def enseigne_galerie():
    debut()
    bloc(-1.7, 1.7, -.48, .48, 0, .40, 'beton_clair', 'd', serre=.04)
    bloc(-1.5, 1.5, -.36, .36, .40, .62, 'feuillage', 'd', serre=.05)
    for x in (-1.25, 1.25):
        bloc(x - .13, x + .13, -.16, .16, .55, 2.5, 'laiton', 'du')
    # Grand caisson, liseré lumineux tout autour.
    bloc(-2.0, 2.0, -.30, .30, 2.45, 6.05, 'petrole')
    bloc(-1.72, 1.72, -.24, .24, 2.30, 2.45, 'laiton', 'u')
    for c in 'fb':
        q = face(-2.0, 2.0, -.30, .30, 2.45, 6.05, c)
        for u0, u1, v0, v1 in ((.03, .97, .945, .965), (.03, .97, .035, .055), (.03, .05, .055, .945), (.95, .97, .055, .945)):
            plaque(q, u0, u1, v0, v1, 'fenetre_chaude', .012, True)
        # Les néons éteints sont gris en plein jour : fond presque noir pour qu'ils restent lisibles.
        plaque(q, .03, .97, .42, .965, 'gris_nuit', .006)
        texte(q, 'LA', .40, .60, .78, .90, 'fenetre_chaude', .012, True)
        texte(q, 'GALERIE', .085, .915, .47, .73, 'neon_or', .014, True)
        # Quatre rayons, quatre pastilles : assiette, chemise, écran, chariot réduits à une couleur.
        for i, coul in enumerate(('rouge', 'blanc', 'orange', 'vert')):
            u = .10 + i * .205
            plaque(q, u, u + .185, .12, .38, coul, .010)
        noir = lambda pts: decal(q, pts, 'gris_nuit', .016)
        P = lambda i, pts: noir([(.10 + i * .205 + .185 * a, .12 + .26 * b) for a, b in pts])
        plaque(q, .165, .185, .16, .34, 'blanc', .016), plaque(q, .205, .225, .16, .34, 'blanc', .016)
        P(1, [(.30, .14), (.70, .14), (.70, .84), (.30, .84)]), P(1, [(.10, .58), (.90, .58), (.78, .86), (.22, .86)])
        P(2, [(.16, .30), (.84, .30), (.84, .80), (.16, .80)]), P(2, [(.36, .14), (.64, .14), (.64, .24), (.36, .24)])
        P(3, [(.26, .22), (.74, .22), (.86, .70), (.14, .70)])
    # Sac de courses géant sur le toit : le signe qu'on lit de loin.
    anneaux([[(-w, -d, z), (w, -d, z), (w, d, z), (-w, d, z)] for w, d, z in ((.74, .26, 6.05), (.88, .30, 7.35))], 'orange')
    for s in (-1, 1):
        for (x0, z0), (x1, z1) in (((-.40, 7.30), (-.28, 7.96)), ((-.28, 7.96), (.28, 7.96)), ((.28, 7.96), (.40, 7.30))):
            barre((x0, s * .17, z0), (x1, s * .17, z1), .07, .07, 'blanc', bouts=False)
    for c in 'fb':
        q = face(-.80, .80, -.315, .315, 6.05, 7.35, c)
        q = tuple((x * (.92 if z < 7 else 1.09), y * (.83 if z < 7 else .96), z) for x, y, z in q)
        plaque(q, .06, .94, .84, .92, 'fenetre_chaude', .012, True)
        plaque(q, .20, .80, .12, .76, 'gris_nuit', .010)
        texte(q, 'G', .34, .66, .20, .68, 'neon_or', .018, True)
    fusion('totem')
    exporter('enseigne_galerie', dos=True)


def sac_repas():
    debut()
    # Poignées à l'origine, le sac pend dessous.
    sac = lambda z, w, d: [(-w, -d, z), (w, -d, z), (w, d, z), (-w, d, z)]
    anneaux([sac(-.42, .115, .075), sac(-.10, .13, .09)], 'pierre')
    q = ((-.115, -.075, -.42), (.115, -.075, -.42), (.13, -.09, -.10), (-.13, -.09, -.10))
    b = ((.115, .075, -.42), (-.115, .075, -.42), (-.13, .09, -.10), (.13, .09, -.10))
    for f in (q, b):
        plaque(f, 0, 1, .10, .22, 'rouge', .003)
        decal(f, [(.5 + .27 * math.cos(math.pi * i / 5), .60 + .20 * math.sin(math.pi * i / 5)) for i in range(10)], 'rouge', .003)
        for u in (.40, .55):
            plaque(f, u, u + .05, .47, .73, 'blanc', .005)
    plaque(face(-.13, .13, -.09, .09, -.42, -.10, 'u'), .08, .92, .10, .90, 'bois_fonce', .002)
    # Ce qui dépasse : gobelet et pain.
    tour([(-.12, .036), (-.045, .040)], 8, 'blanc', x=.065, z=.0, axe='z')
    tour([(-.045, .043), (-.035, .043)], 8, 'rouge', x=.065, z=.0, axe='z')
    barre((-.09, .02, -.14), (-.05, -.01, -.01), .05, .045, 'bois_clair')
    for y in (-.06, .06):
        for (x0, z0), (x1, z1) in (((-.06, -.10), (-.045, 0)), ((-.045, 0), (.045, 0)), ((.045, 0), (.06, -.10))):
            barre((x0, y if z0 else y * .3, z0), (x1, y if z1 else y * .3, z1), .012, .012, 'bois', bouts=False)
    fusion('sac')
    exporter('sac_repas')


for f in (pile_epaves, enseigne_galerie, sac_repas):
    f()
