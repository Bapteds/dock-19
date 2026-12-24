"""Fourgon utilitaire, fourgon blindé, fourgon d'intervention, camion porteur, bus. Avant vers -Y."""
import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _vehicule import *


def joint(poly, y, z0, z1, color='gris_fonce', off=.010):
    rect(poly, y - .012, y + .012, z0, z1, color, off)


def feux_avant(y, x0, x1, z0, z1, haut_cligno=.055):
    for s in (1, -1):
        a, b = sorted((s * x0, s * x1))
        bloc(a, b, y - .02, y + .10, z0, z1, 'metal_fonce', 'b')
        bloc(a + .03, b - .03, y - .034, y, z0 + haut_cligno + .015, z1 - .03, 'phare', 'b', neon=True)
        bloc(a + .03, b - .03, y - .032, y, z0 + .015, z0 + haut_cligno, 'orange', 'b')


def feux_arriere(y, x0, x1, z0, z1):
    for s in (1, -1):
        a, b = sorted((s * x0, s * x1))
        m = z0 + (z1 - z0) * .42
        bloc(a, b, y - .08, y + .015, z0, z1, 'rouge_fonce', 'f')
        bloc(a + .015, b - .015, y, y + .028, m, z1 - .03, 'neon_rouge', 'f', neon=True)
        bloc(a + .015, b - .015, y, y + .026, z0 + .04, m - .04, 'orange', 'f')


def voiture_b():
    debut()
    ess = (1.58, -1.45)
    av, ar = 2.40, -2.40
    haut = [(av - .05, .28), (av, .50), (av - .03, .98), (av - .16, 1.10), (1.66, 1.26), (1.02, 1.98), (.84, 2.05), (ar + .12, 2.05), (ar, 1.93), (ar, .50), (ar + .03, .28)]
    ret = [(-.05, 0), (-.08, 0), (-.08, -.03), (-.07, -.06), (-.03, -.05), (-.05, -.07), (-.02, -.09), (.04, -.09), (.07, -.04), (.06, 0), (.04, 0)]
    coque = caisse(haut, ess, .42, .35, .28, .93, .10, 'blanc_sale', ret)
    # Portière.
    p = Porte([(.37, 1.10, .34, .93), (1.24, 1.10, .34, .93), (1.60, 1.10, .34, .93), (1.89, .87, .34, .93)], 'blanc_sale', (coque,), fond=-.80)
    for x in (.42, -.42):
        siege(x, .56, .86, 'gris')
    volant(.42, .96, 1.14)
    n0 = len(_outils._pieces)
    _, poly = flanc(1, .93, -1.85, 2.30, .30, 1.93)
    poly([(-1.03, 1.29), (-.42, 1.29), (-.42, 1.83), (-.86, 1.83), (-1.03, 1.62)], 'verre', .006)
    poly([(-.90, 1.31), (-.76, 1.31), (-.60, 1.81), (-.74, 1.81)], 'verre_clair', .010)
    rect(poly, -1.08, -.36, .38, .47, 'crepi', .004)
    cote(1, .93, .025, -.54, -.40, 1.12, 1.16, 'noir')
    p.prend(n0)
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
    for s in (1, -1):
        fl, poly = flanc(s, .93, -1.85, 2.30, .30, 1.93)
        U = lambda y: (y + 1.85) / 4.15 if s > 0 else (2.30 - y) / 4.15
        V = lambda z: (z - .30) / 1.63
        poly([(-1.44, 1.29), (-1.15, 1.29), (-1.15, 1.61)], 'verre', .006)
        if s < 0:
            poly([(-1.03, 1.29), (-.42, 1.29), (-.42, 1.83), (-.86, 1.83), (-1.03, 1.62)], 'verre', .006)
            poly([(-.90, 1.31), (-.76, 1.31), (-.60, 1.81), (-.74, 1.81)], 'verre_clair', .010)
            joint(poly, -1.10, .34, 1.64)
            joint(poly, -.34, .34, 1.88)
            rect(poly, -1.08, -.36, .38, .47, 'crepi', .004)
            cote(s, .925, .025, -.52, -.38, 1.12, 1.16, 'noir')
        # Bande et marque inventée : un losange orange.
        rect(poly, -.24, 2.24, .98, 1.10, 'orange', .005)
        texte(fl, 'COLIS ROVA', *sorted((U(.28), U(1.98))), V(1.24), V(1.50), 'orange', .006)
        poly([(-.12, 1.37), (.03, 1.20), (.18, 1.37), (.03, 1.54)], 'orange', .006)
        joint(poly, .84, .80, 1.88)
        rect(poly, -.30, 2.10, 1.68, 1.72, 'gris', .008)
        # Boue et rouille au bas.
        poly([(-.31, .31), (.98, .31), (.98, .44), (.40, .52), (-.31, .43)], 'crepi', .004)
        poly([(2.02, .74), (2.24, .74), (2.20, .92), (2.06, .84)], 'rouille', .004)
        cote(s, .925, .03, -1.12, .99, .27, .355, 'noir')
        cote(s, .925, .025, -.26, -.22, 1.12, 1.26, 'noir')
        retro(s, .90, .995, -1.24, -1.14, 1.30, 1.56, 'noir')
    # Avant.
    y = -av
    bloc(-.46, .46, y - .012, y + .06, .66, .92, 'noir', 'b')
    for z in (.71, .78, .85):
        bloc(-.44, .44, y - .022, y - .01, z, z + .02, 'gris', 'b')
    decal(face(-.10, .10, y - .024, 0, .69, .89, 'f'), [(.5, 0), (1, .5), (.5, 1), (0, .5)], 'orange', .004)
    feux_avant(y, .49, .81, .66, .94, .045)
    pare_chocs(.93, av, ar, .30, .54, 'gris_fonce', 'RV-318', dep=.05)
    # Arrière : deux portes battantes vitrées, feux verticaux.
    dos = face(-.83, .83, 0, -ar, .55, 1.92, 'b')
    plaque(dos, .494, .506, 0, 1, 'noir', .006)
    for u0, u1 in ((.10, .44), (.56, .90)):
        plaque(dos, u0, u1, .56, .90, 'verre', .006)
        reflet(dos, u0 + .06, .58, .88, .06, .06, .010)
    plaque(dos, .08, .92, .30, .38, 'orange', .005)
    bloc(-.10, -.04, -ar, -ar + .03, .98, 1.14, 'noir', 'f')
    feux_arriere(-ar, .76, .86, .62, 1.12)
    p.fini()
    roues(ess, .925, .35)
    places([(.42, .56, .86), (-.42, .56, .86), (.42, -.40, .80), (-.42, -.40, .80), (.42, -1.35, .80), (-.42, -1.35, .80)])
    finir('voiture_b', (.65, av + .04, .82))


def fourgon(body, bas, zt, immat, creux, vitre_porte):
    """Base des deux gros fourgons (5,8 m). Renvoie les quads utiles ; l'appelant ajoute les détails puis termine."""
    W, av, ar, ess = 1.04, 2.80, -2.80, (1.92, -1.75)
    zv = zt - .10
    haut = [(av - .05, .34), (av, .56), (av - .03, 1.12), (av - .18, 1.24), (2.06, 1.40), (1.36, zv), (1.14, zt), (ar + .14, zt), (ar, zt - .14), (ar, .56), (ar + .03, .34)]
    ret = [(-.05, 0), (-.08, 0), (-.08, -.03), (-.07, -.06), (-.03, -.05), (-.05, -.08), (-.02, -.11), (.05, -.11), (.08, -.05), (.06, 0), (.04, 0)]
    coque = caisse(haut, ess, .46, .38, .34, W, .12, body, ret)
    pente = (2.06 - 1.36) / (zv - 1.40)
    bord = lambda z: 2.06 - (z - 1.40) * pente - .20
    z3 = zt - .24
    p = Porte([(.44, 1.40, .52, W), (1.34, 1.40, .52, W), (1.40 + (2.06 - .20 - 1.40) / pente, 1.40, .52, W), (z3, bord(z3), .52, W)], body, (coque,), fond=-.90, garniture='gris_fonce')
    for x in (.48, -.48):
        siege(x, .82, .98, 'gris_fonce')
    volant(.48, 1.26, 1.28)
    pb = ((-W + .10, -2.06, 1.40), (W - .10, -2.06, 1.40), (W - .10, -1.36, zv), (-W + .10, -1.36, zv))
    capot = ((-W, -(av - .18), 1.24), (W, -(av - .18), 1.24), (W, -2.06, 1.40), (-W, -2.06, 1.40))
    plaque(capot, .08, .92, .06, .92, 'noir', .004)
    plaque(capot, .092, .908, .09, .89, body, .010)
    n0 = len(_outils._pieces)
    _, poly = flanc(1, W, -2.2, 2.6, .34, zt - .1)
    v = vitre_porte
    poly(v, 'verre', .008)
    cote(1, W, .025, -.72, -.58, 1.22, 1.26, 'acier')
    p.prend(n0)
    # Bas de caisse, rétroviseurs, seconde porte dessinée.
    for s in (1, -1):
        _, poly = flanc(s, W, -2.2, 2.6, .34, zt - .1)
        if s < 0:
            poly(v, 'verre', .008)
            joint(poly, -1.40, .44, 1.80, 'noir')
            joint(poly, -.52, .44, z3, 'noir')
            cote(s, W, .025, -.72, -.58, 1.22, 1.26, 'acier')
        cote(s, W - .005, .03, -1.42, 1.25, .33, .42, 'noir')
        retro(s, W - .03, W + .065, -1.62, -1.52, 1.44, 1.74, 'noir')
    y = -av
    bloc(-.50, .50, y - .012, y + .06, .70, 1.06, 'noir', 'b')
    for z in (.76, .85, .94):
        bloc(-.48, .48, y - .022, y - .01, z, z + .025, 'gris', 'b')
    feux_avant(y, .54, .90, .72, 1.04)
    pare_chocs(W, av, ar, .34, .60, bas, immat, dep=.055)
    feux_arriere(-ar, .86, .96, .70, 1.24)
    q, fini = porte_arriere(.78, -ar, .86, zt - .24, body, (coque,), -.30, creux)
    return SimpleNamespace(W=W, av=av, ar=ar, ess=ess, zt=zt, zv=zv, pb=pb, capot=capot, porte=p, dos=q, dos_fini=fini, coque=coque)


def rivets(quad, points, color='gris_clair', t=.022, off=.008, larg=1.0, haut=1.0):
    for u, v in points:
        plaque(quad, u - t / larg, u + t / larg, v - t / haut, v + t / haut, color, off)


def fourgon_blinde():
    debut()
    zt = 2.46
    f = fourgon('acier', 'metal_fonce', zt, 'BC-660', 'gris_fonce',
                [(-1.26, 1.50), (-.74, 1.50), (-.74, 1.90), (-1.18, 1.90), (-1.26, 1.78)])
    # Porte arrière : serrure à volant, meurtrière, bande.
    plaque(f.dos, 0, 1, .30, .46, 'laiton', .005)
    plaque(f.dos, .28, .72, .68, .82, 'noir', .006)
    plaque(f.dos, .31, .69, .70, .80, 'verre', .010)
    bloc(-.62, -.50, -f.ar, -f.ar + .045, 1.44, 1.70, 'noir', 'f')
    for z in (1.05, 1.95):
        bloc(.66, .78, -f.ar, -f.ar + .03, z, z + .12, 'metal_fonce', 'f')
    rivets(f.dos, [(u, v) for u in (.06, .94) for v in (.08, .58, .93)], larg=1.56, haut=1.36)
    f.dos_fini()
    # Pare-brise mince dans son cadre.
    plaque(f.pb, .10, .90, .24, .80, 'metal', .006)
    plaque(f.pb, .14, .86, .32, .72, 'verre', .012)
    reflet(f.pb, .56, .34, .70, .08, .05, .016)
    rivets(f.pb, [(u, v) for u in (.05, .35, .65, .95) for v in (.10, .92)], larg=1.88, haut=1.2)
    # Flancs : bande laiton sous écusson, meurtrières, nervures boulonnées.
    for s in (1, -1):
        n0 = len(_outils._pieces)
        _, poly = flanc(s, f.W, -2.2, 2.6, .34, zt - .1)
        poly([(-1.44, 1.02), (2.72, 1.02), (2.72, 1.22), (-1.44, 1.22)], 'laiton', .005)
        for y in (-.02, 1.10):
            rect(poly, y, y + .46, 1.62, 1.86, 'noir', .006)
            rect(poly, y + .05, y + .41, 1.67, 1.81, 'verre', .010)
        poly([(.42, .96), (.62, .84), (.82, .96), (.82, 1.36), (.42, 1.36)], 'metal_fonce', .012)
        poly([(.50, 1.00), (.62, .93), (.74, 1.00), (.74, 1.28), (.50, 1.28)], 'laiton', .016)
        joint(poly, .88, .50, 2.26, 'metal', .008)
        for y in (-.36, .24, .80, .96, 1.70, 2.60):
            for z in (1.42, 2.18):
                rect(poly, y - .022, y + .022, z - .022, z + .022, 'gris_clair', .012)
        if s > 0:
            f.porte.tranche(n0)
    # Toit : trappe boulonnée, aérateur.
    bloc(-.46, .46, .0, .92, zt - .005, zt + .06, 'metal', 'd')
    t = face(-.46, .46, .0, .92, 0, zt + .06, 'u')
    rivets(t, [(u, v) for u in (.1, .5, .9) for v in (.1, .9)], 'metal_fonce', larg=.92, haut=.92, t=.03)
    bloc(-.25, .25, 1.75, 2.25, zt - .005, zt + .10, 'metal_fonce', 'd', serre=.04)
    # Coffre vu par la porte ouverte : étagère à sacs.
    bloc(-.76, -.30, .6, 2.3, .87, 1.20, 'metal_fonce', 'dl')
    for y in (.8, 1.3, 1.8):
        bloc(-.70, -.36, y, y + .34, 1.20, 1.46, 'tissu_beige', 'd', serre=.05)
    # Pare-chocs renforcé.
    for x in (-.42, .42):
        bloc(x - .05, x + .05, -f.av - .09, -f.av, .34, .78, 'metal_fonce', 'b')
    f.porte.fini()
    roues(f.ess, f.W - .005, .38, .26)
    places([(.48, .82, .98), (-.48, .82, .98)])
    finir('fourgon_blinde', (.72, f.av + .04, .90))


def grille(q, u0, u1, v0, v1, nu, nv, e, off, color='gris'):
    """Grillage : barres plates devant la vitre."""
    for i in range(nu):
        u = u0 + (u1 - u0) * (i + .5) / nu
        plaque(q, u - e, u + e, v0, v1, color, off)
    for i in range(nv):
        v = v0 + (v1 - v0) * (i + .5) / nv
        plaque(q, u0, u1, v - e * 1.6, v + e * 1.6, color, off + .002)


def fourgon_intervention():
    debut()
    zt = 2.46
    vitre = [(-1.30, 1.44), (-.62, 1.44), (-.62, 2.04), (-1.06, 2.04), (-1.30, 1.76)]
    f = fourgon('noir', 'gris_fonce', zt, 'UI-114', 'gris_nuit', vitre)
    # Porte arrière grillagée.
    for u0, u1 in ((.08, .46), (.54, .92)):
        plaque(f.dos, u0, u1, .52, .88, 'verre', .006)
        grille(f.dos, u0, u1, .52, .88, 3, 2, .008, .012)
    plaque(f.dos, 0, 1, .02, .24, 'bleu_fonce', .005)
    bloc(-.66, -.58, -f.ar, -f.ar + .035, 1.30, 1.46, 'gris_clair', 'f')
    f.dos_fini()
    plaque(f.pb, .03, .97, .06, .94, 'verre', .006)
    grille(f.pb, .03, .97, .06, .94, 8, 4, .006, .030)
    n0 = len(_outils._pieces)
    _, poly = flanc(1, f.W, -2.2, 2.6, .34, zt - .1)
    for y in (-1.12, -.94, -.76):
        rect(poly, y - .01, y + .01, 1.44, 2.02 if y > -1.1 else 1.95, 'gris', .016)
    rect(poly, -1.30, -.62, 1.66, 1.69, 'gris', .018)
    f.porte.prend(n0)
    for s in (1, -1):
        n0 = len(_outils._pieces)
        fl, poly = flanc(s, f.W, -2.2, 2.6, .34, zt - .1)
        rect(poly, -1.44, 1.27, .42, 1.12, 'bleu_fonce', .005)
        poly([(1.27, .90), (2.72, .90), (2.72, 1.12), (1.27, 1.12)], 'bleu_fonce', .005)
        rect(poly, -1.44, 2.72, 1.12, 1.16, 'gris_clair', .008)
        for y in (-.18, 1.20):
            rect(poly, y, y + 1.10, 1.48, 2.04, 'verre', .006)
            q = face(-f.W, f.W, y, y + 1.10, 1.48, 2.04, 'r' if s > 0 else 'l')
            grille(q, 0, 1, 0, 1, 5, 2, .010, .014)
        joint(poly, 1.06, .46, 2.2, 'gris_fonce')
        cote(s, f.W, .025, .84, .98, 1.26, 1.30, 'gris')
        if s > 0:
            f.porte.tranche(n0)
    # Toit : numéro lisible d'en haut, trappe, antenne.
    texte(((-.80, .85, zt), (.80, .85, zt), (.80, 1.95, zt), (-.80, 1.95, zt)), '14', .22, .78, .06, .94, 'blanc', .008)
    bloc(-.36, .36, -.15, .55, zt - .005, zt + .06, 'gris_fonce', 'd', serre=.03)
    barre((.70, 2.35, zt - .02), (.74, 2.45, zt + .23), .02, .02, 'gris')
    # Rampe lumineuse au-dessus de la cabine.
    y0, y1 = -1.06, -.78
    bloc(-.74, .74, y0, y1, zt + .02, zt + .07, 'gris_fonce')
    for x in (-.5, .5):
        bloc(x - .06, x + .06, y0 + .04, y1 - .04, zt - .03, zt + .03, 'gris_fonce', 'ud')
    bloc(-.13, .13, y0 + .02, y1 - .02, zt + .07, zt + .16, 'gris', 'd', serre=.02)
    for x0, x1, c in ((.14, .72, 'neon_bleu'), (-.72, -.14, 'neon_rouge')):
        bloc(x0, x1, y0 + .01, y1 - .01, zt + .07, zt + .20, c, 'd', neon=True, serre=.03)
    # Pare-buffle.
    y = -f.av - .085
    for x in (-.80, -.34, .34, .80):
        barre((x, y, .36), (x, y, 1.10), .05, .05, 'metal_fonce')
    for z in (.62, .84, 1.08):
        barre((-.84, y - .004, z), (.84, y - .004, z), .045, .045, 'metal_fonce')
    # Bancs de l'équipe.
    for s in (1, -1):
        a, b = sorted((s * .42, s * .77))
        bloc(a, b, -.1, 2.5, 1.10, 1.18, 'gris', 'b')
    f.porte.fini()
    roues(f.ess, f.W - .005, .38, .26)
    places([(.48, .82, .98), (-.48, .82, .98), (.58, -.50, 1.18), (-.58, -.50, 1.18), (.58, -1.60, 1.18), (-.58, -1.60, 1.18)])
    finir('fourgon_intervention', (.72, f.av + .04, .90), (.43, .92, zt + .14))


def camion():
    debut()
    W, av, arr = 1.12, 3.72, 1.86
    ess = (2.72, -2.20)
    # Cabine avancée.
    haut = [(av - .04, .42), (av, .70), (av - .02, 1.36), (av - .30, 2.24), (av - .52, 2.40), (arr + .10, 2.40), (arr, 2.28), (arr, .42)]
    ret = [(-.05, 0), (-.08, 0), (-.08, 0), (-.08, -.06), (-.04, -.10), (.04, -.10), (.05, -.05), (.05, 0)]
    cab = caisse(haut, (ess[0],), .56, .46, .42, W, .12, 'vert_fonce', ret)
    p = Porte([(1.12, 3.30, 2.02, W), (1.42, 3.30, 2.02, W), (1.60, 3.30, 2.02, W), (2.14, 3.18, 2.02, W)], 'vert_fonce', (cab,), fond=-.95, garniture='gris_fonce')
    for x in (.52, -.52):
        siege(x, 2.44, 1.40, 'gris')
    volant(.52, 3.02, 1.62, .20)
    n0 = len(_outils._pieces)
    _, poly = flanc(1, W, -3.6, -1.9, .42, 2.3)
    vitre = [(-3.22, 1.48), (-2.16, 1.48), (-2.16, 2.06), (-3.12, 2.06)]
    poly(vitre, 'verre', .006)
    poly([(-2.80, 1.50), (-2.64, 1.50), (-2.50, 2.04), (-2.66, 2.04)], 'verre_clair', .010)
    cote(1, W, .025, -2.26, -2.10, 1.32, 1.36, 'noir')
    p.prend(n0)
    pb = ((-W + .10, -(av - .02), 1.36), (W - .10, -(av - .02), 1.36), (W - .10, -(av - .30), 2.24), (-W + .10, -(av - .30), 2.24))
    plaque(pb, .03, .97, .06, .92, 'verre')
    reflet(pb, .56, .08, .90)
    reflet(pb, .72, .08, .90, .04)
    essuie_glaces(pb)
    for s in (1, -1):
        _, poly = flanc(s, W, -3.6, -1.9, .42, 2.3)
        if s < 0:
            poly(vitre, 'verre', .006)
            poly([(-2.80, 1.50), (-2.64, 1.50), (-2.50, 2.04), (-2.66, 2.04)], 'verre_clair', .010)
            joint(poly, -3.30, 1.12, 1.62, 'noir')
            joint(poly, -2.02, 1.12, 2.14, 'noir')
            rect(poly, -3.30, -2.02, 1.11, 1.135, 'noir', .010)
            cote(s, W, .025, -2.26, -2.10, 1.32, 1.36, 'noir')
        rect(poly, -3.58, -3.30, .80, .90, 'orange', .010)
        # Grands rétroviseurs sur bras.
        barre((s * (W - .06), -3.42, 1.96), (s * (W + .06), -3.52, 1.96), .03, .03, 'noir')
        retro(s, W + .005, W + .10, -3.57, -3.49, 1.52, 2.00, 'noir')
        # Réservoir, garde-boue, longeron.
        tour([(-1.05, .26), (.15, .26)], 8, 'metal' if s > 0 else 'metal_fonce', x=s * .82, z=.62)
        bloc(*sorted((s * .84, s * 1.16)), 1.60, 1.66, .28, .92, 'noir', serre=0)
        bloc(*sorted((s * .84, s * 1.16)), 2.76, 2.80, .28, .92, 'noir')
        bloc(*sorted((s * .84, s * 1.16)), 1.60, 2.80, .92, .955, 'noir')
    y = -av
    bloc(-.62, .62, y - .015, y + .06, .84, 1.20, 'noir', 'b')
    for z in (.90, .99, 1.08):
        bloc(-.60, .60, y - .026, y - .012, z, z + .03, 'metal', 'b')
    feux_avant(y, .68, .98, .74, 1.04)
    # Châssis et caisse fermée.
    bloc(-.42, .42, -1.9, 3.68, .56, .92, 'noir')
    x, y0, y1, z0, z1 = 1.17, -1.70, 3.74, .97, 3.08
    bloc(-x, x, y0, y1, z0, z1, 'blanc_sale')
    # Cadre métallique de la caisse.
    for sx in (-1, 1):
        for yy in (y0, y1):
            a, b = sorted((sx * (x - .07), sx * (x + .015)))
            c, d = sorted((yy, yy + (.08 if yy == y0 else -.08)))
            bloc(a, b, c - (.015 if yy == y0 else 0), d + (.015 if yy == y1 else 0), z0, z1 + .01, 'metal', 'd')
        a, b = sorted((sx * (x - .05), sx * (x + .015)))
        bloc(a, b, y0, y1, z0 - .04, z0 + .09, 'metal_fonce')
        fl, poly = flanc(sx, x, y0, y1, z0, z1)
        rect(poly, y0 + .09, y1 - .09, 1.30, 1.46, 'vert_fonce', .006)
        texte(fl, 'NORDLI', .20, .80, .44, .76, 'bleu_fonce', .008)
        for i in range(5):
            yy = y0 + .9 + i * .9
            rect(poly, yy - .012, yy + .012, 1.10, 3.02, 'gris_clair', .005)
        bloc(*sorted((sx * (x - .05), sx * (x + .015))), y0, y1, z1 - .07, z1 + .01, 'metal', 'd')
    toit = face(-x, x, y0, y1, z0, z1, 'u')
    for v in (.2, .4, .6, .8):
        plaque(toit, .05, .95, v - .006, v + .006, 'gris_clair', .005)
    decal(toit, [(.62, .66), (.80, .63), (.86, .72), (.74, .78), (.60, .74)], 'beton', .004)
    # Déflecteur de toit.
    anneaux([[(-.80, -3.10, 2.38), (.80, -3.10, 2.38), (.80, -2.05, 2.38), (-.80, -2.05, 2.38)], [(-.76, -2.35, 2.86), (.76, -2.35, 2.86), (.76, -2.06, 2.86), (-.76, -2.06, 2.86)]], 'vert_fonce')
    # Arrière : deux battants, barres de fermeture, feux bas.
    d = face(-x, x, y0, y1, z0, z1, 'b')
    plaque(d, .495, .505, .06, .95, 'noir', .006)
    for u in (.22, .40, .60, .78):
        bloc(-x + u * 2 * x - .018, -x + u * 2 * x + .018, y1, y1 + .035, z0 + .10, z1 - .10, 'metal', 'f')
    for u in (.36, .56):
        bloc(-x + u * 2 * x, -x + (u + .10) * 2 * x, y1 + .02, y1 + .05, 1.70, 1.76, 'noir', 'f')
    bloc(-1.10, 1.10, 3.62, 3.74, .50, .68, 'gris_fonce')
    feux_arriere(3.72, .72, 1.08, .70, .93)
    q = face(-.2, .2, 0, 3.74, .52, .66, 'b')
    plaque(q, 0, 1, 0, 1, 'blanc_sale', .006)
    texte(q, 'ND-845', .1, .9, .2, .8, 'noir', .010)
    # Pare-chocs avant.
    Y = lambda d: -(av + d)
    ring = lambda z: [(-W + .01, Y(-.24), z), (-W + .01, Y(-.04), z), (-W + .16, Y(.05), z), (W - .16, Y(.05), z), (W - .01, Y(-.04), z), (W - .01, Y(-.24), z)]
    anneaux([ring(.36), ring(.66)], 'gris_fonce')
    q = face(-.2, .2, Y(.05), 0, .44, .58, 'f')
    plaque(q, 0, 1, 0, 1, 'blanc_sale', .006)
    texte(q, 'ND-845', .1, .9, .2, .8, 'noir', .010)
    p.fini()
    roues(ess, W - .01, .46, .30)
    places([(.52, 2.44, 1.40), (-.52, 2.44, 1.40)])
    finir('camion', (.83, av + .04, .92))


def bus():
    debut()
    W, av, ar, ess = 1.19, 5.22, -5.22, (2.90, -2.60)
    zm, zt = 1.22, 2.90
    bas = caisse([(av - .04, .34), (av, .60), (av, zm), (ar, zm), (ar, .60), (ar + .04, .34)], ess, .58, .48, .34, W, .10, 'violet',
                 [(-.06, 0), (-.10, 0), (-.10, 0), (.10, 0), (.10, 0), (.06, 0)])
    h = [(av, zm), (av - .10, 2.62), (av - .34, zt), (ar + .24, zt), (ar, 2.66), (ar, zm)]
    haut = anneaux([[(x, -a, z) for a, z in p] for x, p in (
        (-W, [(a + da, z + dz) for (a, z), (da, dz) in zip(h, r)]) if x_ == -1 else (-W + .10, h) if x_ == -.9 else (W - .10, h) if x_ == .9 else (W, [(a + da, z + dz) for (a, z), (da, dz) in zip(h, r)])
        for r in ([(-.10, 0), (-.09, -.04), (-.02, -.10), (.02, -.10), (.10, -.04), (.10, 0)],) for x_ in (-1, -.9, .9, 1))], 'blanc_sale')
    # Porte du conducteur, devant la roue avant.
    pz = [(.46, 4.86, 3.98, W), (1.20, 4.86, 3.98, W), (1.26, 4.86, 3.98, W), (2.46, 4.86, 3.98, W)]
    p = Porte(pz, 'blanc_sale', (bas, haut), fond=-.95, garniture='gris')
    siege(.62, 4.16, 1.20, 'bleu_fonce')
    volant(.62, 4.76, 1.46, .22)
    n0 = len(_outils._pieces)
    _, poly = flanc(1, W, -5.1, 5.1, .34, 2.7)
    rect(poly, -4.86, -3.98, .46, zm, 'violet', .004)
    rect(poly, -4.77, -4.07, 1.36, 2.36, 'verre', .006)
    poly([(-4.60, 1.38), (-4.44, 1.38), (-4.24, 2.34), (-4.40, 2.34)], 'verre_clair', .010)
    cote(1, W, .025, -4.20, -4.06, 1.24, 1.28, 'noir')
    p.prend(n0)
    # Face avant : grand pare-brise, girouette lumineuse illisible, calandre.
    pb = ((-W + .10, -av, zm), (W - .10, -av, zm), (W - .10, -(av - .10), 2.62), (-W + .10, -(av - .10), 2.62))
    plaque(pb, .01, .99, .03, .98, 'noir', .005)
    plaque(pb, .03, .97, .06, .72, 'verre', .010)
    plaque(pb, .494, .506, .06, .72, 'noir', .014)
    reflet(pb, .60, .08, .70, .08, .08, .015)
    essuie_glaces(pb)
    plaque(pb, .12, .88, .77, .94, 'phare', .012, neon=True)
    for i, (u, w) in enumerate(((.17, .05), (.25, .10), (.38, .04), (.45, .14), (.62, .07), (.72, .10))):
        plaque(pb, u, u + w, .81, .90, 'noir', .016)
    y = -av
    bloc(-.60, .60, y - .012, y + .04, .76, .96, 'noir', 'b')
    for z in (.81, .88):
        bloc(-.58, .58, y - .022, y - .01, z, z + .02, 'gris', 'b')
    feux_avant(y, .68, 1.02, .74, 1.02)
    pare_chocs(W, av, ar, .36, .62, 'gris_fonce', 'BU-931', dep=.05)
    # Vitrages chauds, montants noirs, silhouettes de sièges.
    for s in (1, -1):
        fl, poly = flanc(s, W, -5.1, 5.1, .34, 2.7)
        for b0, b1 in ((-5.08, 5.08),) if s < 0 else ((-5.08, -4.88), (-3.96, 5.08)):
            rect(poly, b0, b1, zm - .03, zm + .03, 'gris_clair', .007)
        portes = () if s > 0 else ((-4.90, -3.80), (-.55, .75))
        travees = [(-3.72 + i * 1.23, -3.72 + i * 1.23 + 1.15) for i in range(7)] if s > 0 else [(-3.62, -2.16), (-2.08, -.68), (.88, 2.08), (2.16, 3.42), (3.50, 4.76)]
        for a, b in travees:
            rect(poly, a - .03, b + .03, 1.42, 2.40, 'noir', .004)
            rect(poly, a + .03, b - .03, 1.48, 2.34, 'fenetre_chaude', .008, neon=True)
            for c in (a + .20, a + .72):
                rect(poly, c, c + .30, 1.48, 1.80, 'bois', .011)
            rect(poly, a + .03, b - .03, 2.12, 2.15, 'noir', .011)
        for a, b in portes:
            rect(poly, a, b, .44, 2.46, 'noir', .008)
            m = (a + b) / 2
            for c, d in ((a + .05, m - .025), (m + .025, b - .05)):
                rect(poly, c, d, .56, 2.38, 'fenetre_chaude', .012, neon=True)
                rect(poly, c, d, 1.18, 1.24, 'noir', .015)
        for yy in (-1.9, .2, 1.6, 4.5):
            rect(poly, yy, yy + .10, .84, .92, 'orange', .008)
        # Rétroviseurs sur bras.
        barre((s * (W - .12), -av + .06, 2.52), (s * (W - .02), -av - .06, 2.42), .035, .035, 'noir')
        bloc(*sorted((s * (W - .05), s * (W + .06))), -av - .09, -av - .02, 1.98, 2.44, 'noir')
    # Arrière : lunette, grille moteur, feux, ligne.
    d = face(-W + .10, W - .10, 0, -ar, .62, 2.62, 'b')
    plaque(d, .10, .90, .52, .88, 'noir', .005)
    plaque(d, .13, .87, .55, .85, 'fenetre_chaude', .010, neon=True)
    plaque(d, .22, .78, .06, .24, 'noir', .006)
    for v in (.10, .15, .20):
        plaque(d, .24, .76, v - .008, v + .008, 'gris', .010)
    feux_arriere(-ar, .90, 1.05, .70, 1.14)
    # Toit : climatiseurs et trappes.
    for a0, a1, w, z in ((3.7, 2.7, .55, .10), (.6, -1.0, .70, .16), (-3.1, -3.9, .50, .10)):
        bloc(-w, w, -a0, -a1, zt - .005, zt + z, 'metal', 'd', serre=.05)
        plaque(face(-w + .05, w - .05, -a0 + .05, -a1 - .05, 0, zt + z, 'u'), .12, .88, .15, .85, 'metal_fonce', .004)
    toit = face(-W + .1, W - .1, -av + .34, -ar - .24, 0, zt, 'u')
    for v in (.27, .74):
        plaque(toit, .02, .98, v - .003, v + .003, 'gris_clair', .005)
    p.fini()
    roues(ess, W - .01, .48, .30)
    places([(.62, 4.16, 1.20), (-.62, 3.40, 1.10)])
    finir('bus', (.85, av + .04, .90))


if __name__ == '__main__':  # `vehicules4.py` reprend les aides de ce fichier
    for f in (voiture_b, fourgon_blinde, fourgon_intervention, camion, bus):
        f()
