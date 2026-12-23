"""Lot 1 : canapés, lits doubles, armoires, commodes, cuisines, réfrigérateur, salle d'eau, baignoire, porte."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _meubles import *


def canape_a():
    debut()
    pieds((-.84, .84), (-.38, .38), .10, .07, 'bois_fonce')
    bloc(-.93, .93, -.42, .43, .10, .27, 'crepi_vert')
    # Dossier, accoudoirs râpés.
    coussin(-.93, .93, .22, .45, .25, .85, 'crepi_vert', .05)
    for s in (-1, 1):
        a, b = sorted((s * .95, s * .72))
        coussin(a, b, -.45, .30, .12, .60, 'crepi_vert', .05)
        plaque(face(a + .05, b - .05, -.38, .12, 0, .60, 'u'), .15, .85, .05, .45, 'tissu_beige', .004)
    # Deux assises, dont une affaissée ; deux coussins de dossier.
    coussin(-.71, -.01, -.44, .20, .27, .46, 'tissu_kaki', .05)
    coussin(.01, .71, -.42, .20, .27, .42, 'tissu_kaki', .05)
    for x0, x1, z, d in ((-.70, -.01, .80, 0), (.01, .69, .76, 3)):
        tourne(coussin(x0, x1, .07, .25, .42, z, 'tissu_kaki', .05), ((x0 + x1) / 2, .16, .42), 'Y', d)
    # Scotch sur l'assise, plaid jeté sur le dossier et l'assise.
    decal(face(.01, .71, -.42, .20, .27, .42, 'u'), [(.22, .30), (.50, .24), (.54, .40), (.26, .46)], 'gris_clair', .004)
    x0, x1 = -.62, -.22
    for k, c in enumerate(('orange', 'jaune', 'orange', 'rouge_fonce', 'orange')):
        a, b = x0 + (x1 - x0) * k / 5, x0 + (x1 - x0) * (k + 1) / 5
        p = [(-.455, .29), (-.455, .425), (-.385, .475), (.03, .475), (.05, .82), (.19, .865), (.43, .865), (.462, .50)]
        garde(clan.mesh('plaid', [(x, y, z) for y, z in p for x in (a, b)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(7)], c))
    oreiller(.44, -.02, .43, .40, .38, .13, 'tissu_beige', 58, 14)
    livrer('canape_a')


def canape_b():
    debut()
    # Piètement en laiton, socle sombre.
    for x in (-1.20, 1.20):
        bloc(x - .02, x + .02, -.40, .40, 0, .12, 'laiton', 'd')
    bloc(-1.38, 1.38, -.45, .46, .12, .24, 'cuir')
    coussin(-1.38, 1.38, .27, .475, .22, .72, 'rouille', .05)
    for s in (-1, 1):
        a, b = sorted((s * 1.40, s * 1.17))
        coussin(a, b, -.475, .32, .14, .54, 'rouille', .05)
    for i in range(3):
        a = -1.16 + i * .775
        coussin(a, a + .765, -.465, .25, .24, .44, 'rouille', .06, .015)
        tourne(coussin(a + .01, a + .755, .10, .30, .40, .80, 'rouille', .06), (0, .20, .42), 'X', -7)
        # Couture et bouton.
        plaque(face(a + .06, a + .705, -.40, .19, 0, .431, 'u'), .49, .51, .02, .98, 'cuir', .008)
    # Coussins et plaid plié.
    oreiller(-.93, -.02, .45, .44, .42, .14, 'blanc', 60, -14)
    oreiller(-.60, -.08, .45, .36, .34, .12, 'petrole', 56, 8)
    oreiller(.94, -.02, .45, .44, .42, .14, 'blanc', 60, 14)
    bloc(1.15, 1.42, -.26, .04, .30, .555, 'petrole', 'd')
    plaque(face(1.15, 1.42, -.26, .04, .30, .555, 'u'), 0, 1, .12, .22, 'laiton', .004)
    livrer('canape_b')


def _couette(xm, z, y0, y1, color, bas, ep=.05):
    """Couverture qui retombe sur les côtés et au pied."""
    def r(y, zz, b):
        return [(-xm, y, b), (-xm + .015, y, zz - .035), (-xm + .09, y, zz), (0, y, zz + .012), (xm - .09, y, zz), (xm - .015, y, zz - .035), (xm, y, b)]
    return anneaux([r(y0, z - .05, bas), r(y0 + .07, z, bas - .02), r((y0 + y1) / 2 - .1, z + .015, bas + .03), r(y1 - .1, z, bas - .02), r(y1, z + ep * .3, bas + .02)], color)


def lit_double_a():
    debut()
    pieds((-.76, .76), (-.88,), .16, .08, 'bois')
    bloc(-.80, .80, -.93, .93, .14, .27, 'bois')
    # Tête de lit : deux montants, trois traverses.
    for x in (-.80, .80):
        bloc(x - .045, x + .045, .90, .975, 0, .70, 'bois', 'd')
    for z in (.30, .46, .60):
        bloc(-.76, .76, .915, .955, z, z + .10, 'bois_clair', 'lr')
    coussin(-.80, .80, -.94, .90, .27, .45, 'blanc_sale', .04)
    _couette(.85, .485, -.975, .32, 'crepi_bleu', .22)
    # Drap rabattu, oreillers, l'un de travers.
    coussin(-.835, .835, .20, .46, .30, .52, 'blanc', .03)
    oreiller(-.40, .68, .45, .66, .40, .15, 'blanc', 6, 4)
    oreiller(.41, .66, .45, .66, .40, .15, 'blanc', 8, -11)
    livrer('lit_double_a')


def lit_double_b():
    debut()
    bloc(-.90, .90, -.90, .88, 0, .10, 'noir', 'ud')
    bloc(-.93, .93, -.95, .90, .10, .32, 'rouge_fonce')
    plaque(face(-.93, .93, -.95, .90, .10, .32, 'f'), 0, 1, 0, .14, 'laiton')
    for s in 'rl':
        plaque(face(-.93, .93, -.95, .90, .10, .32, s), 0, 1, 0, .14, 'laiton')
    # Tête capitonnée, cadre en laiton.
    bloc(-.95, .95, .87, .975, 0, 1.20, 'laiton', 'd')
    capiton(-.91, .91, .40, 1.16, .865, .055, 7, 3, 'rouge_fonce')
    plaque(face(-.95, .95, .87, .975, 0, 1.20, 'u'), .02, .98, .25, .75, 'rouge_fonce', .004)
    coussin(-.90, .90, -.92, .86, .32, .52, 'blanc', .05)
    _couette(.95, .565, -.975, .20, 'blanc_sale', .20)
    # Chemin de lit et retour du drap.
    def bande(y0, y1, c, e):
        p = [(-.955 - e, .26), (-.94 - e, .535 + e), (-.86, .585 + e), (0, .597 + e), (.86, .585 + e), (.94 + e, .535 + e), (.955 + e, .26)]
        garde(clan.mesh('bande', [(x, y, z) for x, z in p for y in (y0, y1)], [(2 * i + 1, 2 * i, 2 * i + 2, 2 * i + 3) for i in range(6)], c))
    bande(-.72, -.36, 'laiton', 0)
    bande(-.66, -.42, 'rouge_fonce', .004)
    coussin(-.94, .94, .12, .36, .34, .60, 'blanc', .03)
    for s in (-1, 1):
        oreiller(s * .46, .70, .54, .80, .46, .17, 'blanc', 48, 0)
        oreiller(s * .40, .52, .55, .52, .36, .15, 'rouge_fonce', 46, -s * 8)
    oreiller(0, .38, .57, .46, .24, .15, 'laiton', 20, 0)
    livrer('lit_double_b')


def commode_a():
    debut()
    x, av, ar = .455, -.165, .25
    pieds((-.41, .41), (-.12, .20), .08, .07, 'bois_fonce')
    bloc(-x, x, av, ar, .07, .865, 'bois', 'u')
    bloc(-.475, .475, -.19, ar, .865, .90, 'bois_clair')
    f = face(-x, x, av, ar, .07, .865, 'f')
    for i, v in enumerate((.03, .27, .75)):
        plaque(f, .04, .96, v, v + .215, 'bois_clair')
        for u in (.24, .70):
            plaque(f, u, u + .06, v + .085, v + .135, 'bois_fonce', .014)
    # Tiroir coincé de travers, linge qui dépasse.
    plaque(f, .04, .96, .50, .73, 'noir')
    z0, z1 = .475, .64
    for o in (bloc(-.41, .41, -.178, .10, z0, z1, 'bois_clair', 'b'),
              plaque(face(-.41, .41, -.178, .10, z0, z1, 'u'), .04, .96, .06, 1, 'blanc_sale', .004),
              plaque(face(-.41, .41, -.178, .10, z0, z1, 'f'), .22, .29, .4, .6, 'bois_fonce', .008),
              plaque(face(-.41, .41, -.178, .10, z0, z1, 'f'), .68, .75, .4, .6, 'bois_fonce', .008),
              bloc(.02, .22, -.185, .0, .52, z1 + .012, 'rouge', 'db')):
        tourne(o, (.41, -.165, .55), 'Z', 5)
        tourne(o, (0, -.165, .55), 'Y', 2.5)
    # Napperon, traces de verre. Dessus plat : la radio s'y pose.
    t = face(-.475, .475, -.19, ar, .865, .90, 'u')
    decal(t, [(.30, .20), (.70, .20), (.80, .50), (.70, .80), (.30, .80), (.20, .50)], 'blanc_sale', .003)
    decal(t, [(.38, .32), (.62, .32), (.68, .50), (.62, .68), (.38, .68), (.32, .50)], 'tissu_beige', .006)
    livrer('commode_a')


def commode_b():
    debut()
    # Pieds galbés, corps bombé, coins en laiton.
    pieds((-.72, .72), (-.19, .21), .16, .09, 'laiton', .045)
    c = [(-.25, .14), (.20, .14), (.245, .30), (.245, .48), (.20, .70), (-.25, .70)]
    profil([(a, z) for a, z in c], .76, 'bois_fonce')
    for s in (-1, 1):
        profil([(.10, .14), (.205, .14), (.255, .30), (.255, .48), (.205, .70), (.10, .70)], .03, 'laiton', x=s * .75)
    # Marqueterie : trois losanges clairs par rangée, poignées.
    haut = ((-.71, -.246, .49), (.71, -.246, .49), (.71, -.203, .68), (-.71, -.203, .68))
    bas = ((-.71, -.246, .30), (.71, -.246, .30), (.71, -.246, .47), (-.71, -.246, .47))
    for q in (haut, bas):
        plaque(q, 0, 1, .0, 1, 'bois', .003)
        for i in range(3):
            u = (i + .5) / 3
            decal(q, [(u, .06), (u + .12, .5), (u, .94), (u - .12, .5)], 'bois_clair', .007)
            plaque(q, u - .035, u + .035, .40, .58, 'laiton', .014)
    # Dessus de marbre veiné.
    bloc(-.80, .80, -.275, .275, .70, .745, 'blanc')
    t = face(-.80, .80, -.275, .275, .70, .745, 'u')
    decal(t, [(.04, .10), (.07, .06), (.34, .62), (.52, .80), (.50, .84), (.31, .67)], 'gris_clair', .003)
    decal(t, [(.55, .10), (.58, .08), (.80, .52), (.97, .66), (.96, .71), (.77, .56)], 'gris_clair', .003)
    # Vase, plateau en laiton et coffret à bijoux.
    tour([(.745, .05), (.80, .085), (.86, .075), (.90, .035), (.95, .055)], 8, 'bleu', x=-.52, z=.04, axe='z')
    disque(-.52, .04, .042, .952, 'noir', 6)
    tour([(.745, .15), (.76, .165)], 8, 'laiton', x=.0, z=.0, axe='z')
    tour([(.76, .03), (.84, .03), (.86, .012)], 6, 'neon_or', x=-.05, z=.04, axe='z')
    tour([(.76, .028), (.81, .028)], 6, 'rose', x=.06, z=-.03, axe='z')
    bloc(.40, .64, -.10, .08, .745, .83, 'rouge_fonce', 'd', serre=.012)
    plaque(face(.412, .628, -.088, .068, 0, .83, 'u'), .15, .85, .2, .8, 'laiton', .003)
    livrer('commode_b')


def armoire_a():
    debut()
    x, av, ar, h = .455, -.16, .30, 1.80
    bloc(-x + .03, x - .03, av + .03, ar, 0, .08, 'bois_fonce', 'udb')
    bloc(-x, x, av, ar, .08, h, 'bois', '')
    bloc(-.475, .475, av - .02, ar, h, h + .035, 'bois_clair')
    f = face(-x, x, av, ar, .08, h, 'f')
    plaque(f, .03, .50, .02, .985, 'bois_clair', .012)
    plaque(f, .44, .47, .44, .58, 'metal_fonce', .022)
    # Battant entrouvert sur des vêtements.
    plaque(f, .51, .97, .02, .985, 'noir', .004)
    for i, (c, b) in enumerate((('rouge', .34), ('blanc_sale', .28), ('bleu', .40))):
        plaque(f, .52 + i * .09, .60 + i * .09, b, .90, c, .010)
    o = [bloc(.005, .43, av - .035, av - .01, .115, 1.775, 'bois_clair'),
         plaque(face(.005, .43, av - .035, av, .115, 1.775, 'f'), .05, .11, .43, .57, 'metal_fonce', .008)]
    for p in o:
        tourne(p, (.43, av - .01, 0), 'Z', 14)
    # Valise et couverture pliée sur le dessus.
    z = h + .035
    bloc(-.41, .14, -.06, .25, z, 2.0, 'cuir', 'd', serre=.012)
    t = face(-.398, .128, -.048, .238, z, 2.0, 'u')
    for u in (.18, .74):
        plaque(t, u, u + .08, 0, 1, 'laiton', .003)
    plaque(face(-.41, .14, -.06, .25, z, 2.0, 'f'), .38, .62, .35, .65, 'noir', .010)
    coussin(.18, .44, -.04, .24, z, z + .11, 'tissu_kaki', .03)
    livrer('armoire_a')


def armoire_b():
    debut()
    x, av, ar = .90, -.27, .325
    bloc(-.93, .93, av - .03, ar, 0, .14, 'bois_fonce', 'd')
    bloc(-x, x, av, ar, .14, 1.98, 'bois', 'ud')
    # Corniche à trois ressauts, fronton, dessus creux.
    bloc(-.91, .91, av - .015, ar, 1.98, 2.03, 'laiton', 'b')
    bloc(-.93, .93, av - .035, ar, 2.03, 2.09, 'bois_fonce', '')
    cadre(-.95, .95, -.325, ar, -.86, .86, -.24, .27, 2.15, 'bois')
    bloc(-.95, .95, -.325, ar, 2.09, 2.15, 'bois_fonce', 'u')
    garde(clan.mesh('dessus', [(-.86, -.24, 2.10), (.86, -.24, 2.10), (.86, .27, 2.10), (-.86, .27, 2.10)], [(0, 1, 2, 3)], 'bois_fonce'))
    anneaux([[(-.42, y, 2.15), (.42, y, 2.15), (.20, y, 2.20), (-.20, y, 2.20)] for y in (-.31, -.24)], 'laiton')
    f = face(-x, x, av, ar, .14, 1.98, 'f')
    # Pilastres.
    for u in (.015, .34, .66, .985):
        bloc(-x + 2 * x * u - .028, -x + 2 * x * u + .028, av - .03, av, .14, 1.98, 'bois_fonce', 'udb')
    # Portes à panneaux, miroir au centre.
    for k, u in enumerate((.055, .375, .70)):
        w = .245
        if k == 1:
            decal(f, [(u, .05), (u + w, .05), (u + w, .88), (u + w * .8, .95), (u + w * .2, .95), (u, .88)], 'laiton', .010)
            decal(f, [(u + .02, .07), (u + w - .02, .07), (u + w - .02, .87), (u + w * .75, .93), (u + w * .25, .93), (u + .02, .87)], 'verre_clair', .016)
            decal(f, [(u + .05, .30), (u + .08, .30), (u + .19, .74), (u + .16, .74)], 'fenetre_froide', .020)
        else:
            for a, b in ((.05, .36), (.41, .95)):
                xa, xb = -x + 2 * x * u, -x + 2 * x * (u + w)
                za, zb = .14 + 1.84 * a, .14 + 1.84 * b
                def r(d, y):
                    return [(xa + d, y, za + d), (xb - d, y, za + d), (xb - d, y, zb - d), (xa + d, y, zb - d)]
                v = r(0, av - .022) + r(.035, av - .006) + r(.06, av - .018)
                garde(clan.mesh('panneau', v, [(m + i, m + (i + 1) % 4, m + 4 + (i + 1) % 4, m + 4 + i) for m in (0, 4) for i in range(4)] + [(8, 9, 10, 11)], 'bois_clair'))
    for xx in (-.33, .33):
        bloc(xx - .02, xx + .02, av - .05, av - .025, .98, 1.14, 'laiton', 'b')
    livrer('armoire_b')


def _plaque_feu(cx, cy, z, r):
    disque(cx, cy, r, z, 'metal_fonce', 8)
    disque(cx, cy, r * .5, z + .003, 'noir', 6)


def cuisine_a():
    debut()
    x, av, ar, h = .93, -.31, .35, .80
    bloc(-x + .02, x - .02, av + .06, ar, 0, .10, 'noir', 'udb')
    bloc(-x, x, av, ar, .10, h, 'crepi_vert', 'u')
    f = face(-x, x, av, ar, .10, h, 'f')
    for i in range(3):
        u = .015 + i * .238
        plaque(f, u, u + .222, .04, .97, 'blanc_sale')
        plaque(f, u + (.185 if i % 2 == 0 else .015), u + (.205 if i % 2 == 0 else .035), .60, .82, 'metal_fonce', .014)
    # Four à gaz : porte vitrée, boutons.
    plaque(f, .735, .985, .02, .98, 'blanc', .008)
    plaque(f, .765, .955, .14, .62, 'noir', .014)
    plaque(f, .765, .955, .68, .73, 'acier', .022)
    for i in range(4):
        plaque(f, .775 + i * .048, .80 + i * .048, .83, .91, 'noir', .014)
    # Plan de travail percé d'un évier.
    a0, a1, b0, b1 = -.52, -.04, -.21, .20
    bloc(-.95, .42, -.35, ar, h, .84, 'bois_clair', 'u')
    cadre(-.95, .42, -.35, ar, a0, a1, b0, b1, .84, 'bois_clair')
    cadre(a0 - .04, a1 + .04, b0 - .04, b1 + .04, a0, a1, b0, b1, .846, 'acier')
    bac(a0, a1, b0, b1, .68, .846, 'gris_clair', 'gris')
    for i in range(3):
        o = disque(-.36, .02, .11 - i * .012, .70 + i * .03, 'blanc' if i % 2 == 0 else 'crepi_bleu', 8)
    barre((-.28, .27, .84), (-.28, .27, .94), .035, .035, 'acier', bouts=False)
    barre((-.28, .29, .935), (-.28, .06, .925), .03, .03, 'acier')
    # Table de cuisson, quatre feux, casserole.
    bloc(.42, .95, -.35, ar, h, .85, 'blanc')
    plaque(face(.42, .95, -.35, ar, h, .85, 'u'), .06, .94, .08, .90, 'gris_nuit', .003)
    for cx in (.56, .81):
        for cy in (-.17, .14):
            _plaque_feu(cx, cy, .857, .10)
    tour([(.86, .095), (.945, .10)], 8, 'rouge', x=.56, z=.14, axe='z')
    disque(.56, .14, .082, .948, 'rouge_fonce', 8)
    barre((.56, .05, .92), (.52, -.14, .93), .025, .02, 'noir')
    # Planche, pain, torchon.
    bloc(-.88, -.62, -.22, .10, .84, .86, 'bois', 'd', serre=.006)
    oreiller(-.75, -.05, .86, .11, .22, .08, 'orange', 0, 14)
    bloc(.12, .30, .10, .28, .84, .95, 'jaune', 'd', serre=.02)
    livrer('cuisine_a')


def cuisine_b():
    debut()
    x, av, ar, h = 1.43, -.31, .35, .86
    # Colonne four et rangement, à gauche.
    bloc(-1.45, -.83, av - .015, ar, .08, 2.10, 'bleu_fonce', 'd')
    bloc(-1.41, 1.41, av + .05, ar, 0, .10, 'noir', 'udb')
    c = face(-1.45, -.83, av - .015, ar, .08, 2.10, 'f')
    plaque(c, .04, .96, .02, .36, 'bleu')
    plaque(c, .04, .96, .72, .985, 'bleu')
    plaque(c, .06, .94, .385, .695, 'acier', .010)
    plaque(c, .13, .87, .42, .57, 'noir', .016)
    plaque(c, .13, .87, .60, .62, 'laiton', .024)
    plaque(c, .13, .87, .645, .68, 'verre_clair', .016)
    for v in (.32, .74):
        plaque(c, .25, .75, v, v + .015, 'laiton', .014)
    # Meubles bas.
    bloc(-.83, x, av, ar, .10, h, 'bleu_fonce', 'ul')
    f = face(-.83, x, av, ar, .10, h, 'f')
    for i in range(4):
        u = .01 + i * .248
        plaque(f, u, u + .236, .03, .97, 'bleu')
        plaque(f, u + .05, u + .19, .87, .90, 'laiton', .014)
    # Plan de marbre, évier, plaque à induction.
    a0, a1, b0, b1 = -.58, -.10, -.24, .02
    bloc(-.83, 1.45, -.35, ar, h, .91, 'blanc', 'ul')
    cadre(-.83, 1.45, -.35, ar, a0, a1, b0, b1, .91, 'blanc')
    bac(a0, a1, b0, b1, .76, .91, 'acier', 'metal_fonce')
    barre((-.34, .07, .91), (-.34, .07, 1.17), .035, .035, 'laiton', bouts=False)
    barre((-.34, .085, 1.16), (-.34, -.12, 1.16), .03, .03, 'laiton')
    q = face(.38, .98, -.29, .20, 0, .91, 'u')
    plaque(q, 0, 1, 0, 1, 'noir', .004)
    for u in (.26, .74):
        disque(.38 + .6 * u, -.14, .10, .918, 'metal_fonce', 8)
        disque(.38 + .6 * u, -.14, .085, .921, 'noir', 8)
    tour([(.92, .10), (1.04, .10)], 8, 'laiton', x=.82, z=-.12, axe='z')
    disque(.82, -.12, .08, 1.043, 'rouille', 8)
    # Crédence et placards hauts, hotte au milieu.
    plaque(face(-.83, x, 0, ar, .91, 1.45, 'f'), 0, 1, 0, 1, 'gris_clair', -.340)
    for x0, x1, n in ((-.83, .34, 2), (1.02, 1.43, 1)):
        bloc(x0, x1, .03, ar, 1.42, 2.10, 'bleu_fonce', 'l' if n == 2 else '')
        p = face(x0, x1, .03, ar, 1.42, 2.10, 'f')
        for i in range(n):
            plaque(p, (i + .03) / n, (i + .97) / n, .03, .97, 'bleu')
            plaque(p, (i + .3) / n, (i + .7) / n, .06, .09, 'laiton', .014)
    def r(a, b, c0, z):
        return [(a, c0, z), (b, c0, z), (b, ar, z), (a, ar, z)]
    anneaux([r(.36, 1.00, -.22, 1.46), r(.36, 1.00, -.22, 1.53), r(.55, .81, .08, 1.74), r(.55, .81, .08, 2.10)], 'acier')
    plaque(face(.36, 1.0, -.22, 0, 1.46, 1.53, 'f'), .35, .65, .3, .7, 'noir', .004)
    # Corbeille de fruits, blocs de couteaux.
    tour([(.91, .07), (.98, .13)], 8, 'bois_clair', x=1.22, z=-.13, axe='z', bouts=False)
    disque(1.22, -.13, .12, .965, 'bois_fonce', 8)
    for i, (dx, dy, col) in enumerate(((-.045, .02, 'orange'), (.05, .03, 'rouge'), (0, -.05, 'jaune'))):
        oreiller(1.22 + dx, -.13 + dy, .95, .085, .085, .09, col, 0, i * 30)
    livrer('cuisine_b')


def refrigerateur():
    debut()
    x, av, ar, h = .375, -.33, .35, 1.66
    bloc(-x + .02, x - .02, av + .03, ar, 0, .06, 'noir', 'udb')
    coussin(-x, x, av + .05, ar, .05, h, 'blanc_sale', .025)
    # Deux portes en saillie, congélateur en haut.
    for z0, z1 in ((.07, 1.13), (1.15, h - .01)):
        bloc(-x, x, av, av + .05, z0, z1, 'blanc', 'b')
        zc = z1 - .32 if z0 < 1 else z0 + .05
        bloc(x - .10, x - .06, av - .02, av, zc, zc + .26, 'metal_fonce', 'b')
    f = face(-x, x, av, ar, .07, h, 'f')
    # Papiers et aimants.
    for u, v, w, t, c in ((.12, .45, .20, .11, 'jaune'), (.36, .50, .17, .12, 'crepi_bleu'), (.18, .76, .24, .13, 'rose'), (.52, .80, .12, .06, 'rouge'), (.50, .40, .10, .05, 'vert')):
        decal(f, [(u, v), (u + w, v + .006), (u + w, v + t), (u, v + t - .006)], c, .005)
    # Dessus : boîtes de céréales et panier à pain.
    bloc(-.32, -.02, -.10, .10, h, 1.80, 'orange', 'd')
    plaque(face(-.32, -.02, -.10, .10, h, 1.80, 'u'), .15, .85, .2, .8, 'jaune', .003)
    anneaux([ovale(.17, .06, .11, .16, h, 6), ovale(.17, .06, .15, .20, h + .10, 6)], 'bois', bouts=False)
    disque(.17, .06, .15, h + .06, 'bois_fonce', 6)
    oreiller(.17, .04, h + .05, .15, .30, .085, 'bois_clair', 0, 12)
    livrer('refrigerateur')


def salle_eau_a():
    debut()
    # Muret carrelé commun.
    bloc(-.95, .95, .29, .40, 0, .92, 'petrole', 'db')
    bloc(-.95, .95, .27, .40, .92, .955, 'blanc_sale', '')
    m = face(-.95, .95, .29, .40, 0, .92, 'f')
    for v in (.33, .66):
        plaque(m, 0, 1, v - .008, v + .008, 'verre_clair', .003)
    # Miroir.
    bloc(-.86, -.14, .32, .37, .955, 1.20, 'bois_clair', 'd')
    q = face(-.86, -.14, .32, .37, .955, 1.20, 'f')
    plaque(q, .05, .95, .06, .90, 'fenetre_froide', .004)
    decal(q, [(.20, .06), (.30, .06), (.48, .90), (.38, .90)], 'blanc', .008)
    # Meuble et vasque.
    bloc(-.84, -.16, -.18, .29, .06, .66, 'bois_clair', 'ub')
    bloc(-.80, -.20, -.14, .29, 0, .06, 'noir', 'udb')
    f = face(-.84, -.16, -.18, .29, .06, .66, 'f')
    plaque(f, .04, .485, .05, .95, 'bois')
    plaque(f, .515, .96, .05, .95, 'bois')
    for u in (.42, .54):
        plaque(f, u, u + .04, .55, .75, 'acier', .014)
    c = lambda rx, ry, z: ovale(-.50, .02, rx, ry, z, 10, 3)
    bandes([c(.34, .24, .66), c(.40, .28, .80), c(.33, .21, .80), c(.22, .13, .69)], 'blanc', 'gris_clair')
    disque(-.50, .02, .03, .694, 'noir', 6)
    barre((-.50, .27, .80), (-.50, .27, .90), .04, .04, 'acier', bouts=False)
    barre((-.50, .29, .89), (-.50, .10, .885), .035, .03, 'acier')
    # Cuvette, abattant, réservoir.
    w = lambda rx, ry, z, d=0.0: ovale(.45, -.12 + d, rx, ry, z, 10, 2.4)
    bandes([w(.13, .17, 0, .06), w(.13, .19, .16, .05), w(.20, .275, .38), w(.20, .28, .43), w(.13, .19, .43), w(.09, .13, .30)], 'blanc', 'fenetre_froide')
    coussin(.24, .66, .12, .30, .38, .80, 'blanc', .02)
    plaque(face(.24, .66, .12, .30, 0, .80, 'u'), .42, .58, .35, .65, 'acier', .006)
    tourne(bloc(.27, .63, .075, .11, .44, .80, 'blanc_sale', 'd'), (.45, .11, .44), 'X', -5)
    # Serviette, rouleau de papier, savon.
    bloc(.74, .92, .262, .41, .52, .962, 'orange', 'db')
    plaque(face(.74, .92, .262, .41, .52, .962, 'f'), 0, 1, .10, .20, 'blanc', .003)
    tour([(.06, .055), (.17, .055)], 8, 'blanc', x=.235, z=.62, axe='x')
    bloc(-.78, -.70, .16, .24, .80, .90, 'vert', 'd')
    livrer('salle_eau_a')


def baignoire():
    debut()
    c = lambda rx, ry, z, n=12: ovale(0, 0, rx, ry, z, n, 4.5)
    # Tablier, rebord, cuve.
    bandes([c(.79, .355, 0), c(.82, .385, .06), c(.82, .385, .52), c(.875, .425, .545), c(.875, .425, .58), c(.79, .335, .58)], 'blanc')
    bandes([c(.79, .335, .58), c(.72, .285, .30), c(.62, .22, .17)], 'blanc_sale', 'gris_clair')
    disque(.48, 0, .035, .175, 'noir', 6)
    # Robinet et mitigeurs du côté droit.
    barre((.83, 0, .57), (.83, 0, .65), .05, .05, 'acier', bouts=False)
    barre((.85, 0, .635), (.66, 0, .625), .045, .035, 'acier')
    for y in (-.12, .12):
        tour([(.58, .035), (.63, .03)], 6, 'laiton', x=.83, z=y, axe='z')
    # Serviette jetée sur le bord, flacons.
    p = [(-.43, .20), (-.432, .588), (-.33, .592), (-.292, .34)]
    for a, b, k in ((-.58, -.52, 'blanc'), (-.52, -.26, 'petrole'), (-.26, -.20, 'blanc')):
        garde(clan.mesh('serviette', [(x, y, z) for y, z in p for x in (a, b)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(3)], k))
    bloc(-.62, -.55, .345, .40, .58, .65, 'vert', 'd')
    bloc(-.50, -.44, .345, .40, .58, .64, 'orange', 'd')
    livrer('baignoire')


def porte_interieure():
    debut()
    # Charnière à l'origine, battant vers +X. Chant du haut clair : la porte se lit vue de haut.
    o = bloc(0, .95, -.025, .025, 0, 2.10, 'bois', 'd')
    peindre(o, 'bois_clair', lambda c, n: n.z > .5)
    for s in 'fb':
        q = face(0, .95, -.025, .025, 0, 2.10, s)
        plaque(q, .14, .86, .08, .42, 'bois_clair')
        plaque(q, .14, .86, .50, .93, 'bois_clair')
    bloc(.78, .90, -.05, -.025, 1.0, 1.035, 'laiton', 'b')
    bloc(.78, .90, .025, .05, 1.0, 1.035, 'laiton', 'f')
    livrer('porte_interieure', cale=False)


TOUT = [canape_a, canape_b, lit_double_a, lit_double_b, armoire_a, armoire_b, commode_a, commode_b, cuisine_a, cuisine_b,
        refrigerateur, salle_eau_a, baignoire, porte_interieure]
for f in TOUT:
    f()
