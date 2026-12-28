"""Immeubles, 3 : ce qui distingue un appartement d'une maison. Îlot de cuisine, canapé d'angle, baie, balcon, bar, piano, toile et coffre du dernier étage."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *


def imm_cuisine_ouverte():
    debut()
    h = .92
    # Îlot : meuble sombre, plateau de marbre qui déborde vers les tabourets.
    bloc(-1.32, 1.32, -.20, .78, 0, .10, 'gris_nuit', 'ud')
    bloc(-1.36, 1.36, -.24, .82, .10, h - .05, 'petrole', 'ud')
    bloc(-1.40, 1.40, -.56, .85, h - .05, h, 'blanc_sale', '')
    f = face(-1.36, 1.36, -.24, .82, .10, h - .05, 'f')
    for i in range(7):
        plaque(f, .02 + i * .14, .02 + i * .14 + .118, .05, .95, 'bois', .006)
    b = face(-1.36, 1.36, -.24, .82, .10, h - .05, 'b')
    for i in range(4):
        plaque(b, .015 + i * .245, .245 + i * .245, .04, .96, 'verre', .005)
        plaque(b, .06 + i * .245, .20 + i * .245, .84, .87, 'laiton', .010)
    t = face(-1.40, 1.40, -.56, .85, 0, h, 'u')
    # Évier et robinet, plaque et casserole, planche, fruits, bouteille et verres.
    plaque(t, .10, .32, .52, .86, 'acier', .004)
    plaque(t, .115, .305, .55, .83, 'gris_fonce', .008)
    tige((-.80, .76, h), (-.80, .76, h + .25), .03, 'laiton')
    tige((-.80, .76, h + .24), (-.80, .57, h + .22), .03, 'laiton')
    plaque(t, .60, .86, .52, .90, 'noir', .005)
    for u, v in ((.67, .62), (.79, .62), (.67, .80)):
        disque(-1.40 + 2.8 * u, -.56 + 1.41 * v, .085, h + .009, 'gris', 7)
    bandes([ovale(.81, .57, .09, .09, h + .01, 7), ovale(.81, .57, .10, .10, h + .13, 7), ovale(.81, .57, .085, .085, h + .13, 7), ovale(.81, .57, .08, .08, h + .09, 7)], 'rouge', 'orange')
    bloc(-.30, .06, .22, .48, h, h + .025, 'bois_clair', 'd')
    bloc(-.24, -.10, .28, .42, h + .025, h + .075, 'jaune', 'd', serre=.03)
    bandes([ovale(-.85, -.18, .07, .07, h, 7), ovale(-.85, -.18, .16, .16, h + .09, 7), ovale(-.85, -.18, .14, .14, h + .09, 7), ovale(-.85, -.18, .10, .10, h + .05, 7)], 'bleu', 'bleu_fonce')
    for dx, dy, c in ((-.05, .03, 'orange'), (.05, .02, 'rouge'), (0, -.05, 'vert')):
        anneaux([ovale(-.85 + dx, -.18 + dy, .03, .03, h + .05, 4), ovale(-.85 + dx, -.18 + dy, .055, .055, h + .10, 4), ovale(-.85 + dx, -.18 + dy, .02, .02, h + .145, 4)], c, bouts=False)
    bouteille(.40, -.10, h, .28, 'vert_fonce', .042, 'laiton')
    for x in (-.80, 0, .80):
        tabouret(x, -.68, .68, 'cuir', 'laiton', .165)
    livrer('imm_cuisine_ouverte')


def imm_canape_angle():
    debut()
    c, d = 'pierre', 'tissu_beige'
    for x, y in ((-1.32, -.02), (-1.32, .86), (1.32, .86), (1.32, -.86), (.48, -.86)):
        bloc(x - .025, x + .025, y - .025, y + .025, 0, .12, 'bois_fonce', 'ud')
    bloc(-1.37, 1.37, -.02, .92, .11, .25, d)
    bloc(.44, 1.37, -.92, -.02, .11, .25, d, 'b')
    # Dossiers en L, accoudoir à gauche.
    coussin(-1.40, 1.40, .70, .95, .22, .72, c, .05)
    coussin(1.16, 1.40, -.95, .72, .22, .72, c, .05)
    coussin(-1.40, -1.17, -.04, .74, .14, .56, c, .05)
    # Assises : deux droites, l'angle, la méridienne.
    for x0, x1, y0, y1 in ((-1.16, -.38, -.05, .70), (-.37, .41, -.05, .70), (.42, 1.15, -.05, .70), (.42, 1.15, -.94, -.06)):
        coussin(x0, x1, y0, y1, .24, .44, c, .05, .012)
    for x0, x1 in ((-1.15, -.39), (-.36, .40), (.43, 1.12)):
        tourne(coussin(x0, x1, .56, .74, .40, .78, c, .05), (0, .65, .42), 'X', -7)
    tourne(coussin(1.02, 1.19, -.86, -.10, .40, .77, c, .05), (1.1, 0, .42), 'Y', 6)
    # Coussins vifs, plaid jeté au bout.
    oreiller(-.90, .42, .45, .42, .40, .13, 'petrole', 58, -10)
    oreiller(-.56, .38, .45, .34, .32, .12, 'orange', 54, 12)
    oreiller(.80, .42, .45, .42, .40, .13, 'orange', 58, -24)
    x0, x1 = .55, .99
    for k, col in enumerate(('petrole', 'blanc', 'petrole')):
        a, b = x0 + (x1 - x0) * k / 3, x0 + (x1 - x0) * (k + 1) / 3
        p = [(-.952, .20), (-.952, .415), (-.90, .462), (-.42, .475)]
        garde(clan.mesh('plaid', [(x, y, z) for y, z in p for x in (a, b)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(3)], col))
    livrer('imm_canape_angle')


def imm_baie_vitree():
    debut()
    x, h = 1.45, 2.40
    # Cadre fin, rail, deux grands vantaux décalés.
    bloc(-x, x, -.04, .10, 0, .06, 'gris_nuit', 'b')
    bloc(-x, x, -.04, .10, 2.20, 2.28, 'gris_nuit', 'b')
    for s in (-1, 1):
        a, b = sorted((s * x, s * (x - .06)))
        bloc(a, b, -.04, .10, .06, 2.20, 'gris_nuit', 'udb')
    q = face(-x + .06, x - .06, .05, .06, .06, 2.20, 'f')
    plaque(face(-x, x, -.04, .10, 0, 2.28, 'b'), 0, 1, 0, 1, 'gris_fonce', 0)
    # La ville au loin : ciel du soir, deux rangs d'immeubles, fenêtres allumées.
    plaque(q, 0, 1, 0, 1, 'bleu_fonce', 0)
    plaque(q, 0, 1, .30, .56, 'bleu', .002)
    for k, (u0, u1, v, c) in enumerate(((0, .10, .46, 0), (.10, .19, .58, 0), (.22, .33, .50, 0), (.36, .44, .66, 0), (.47, .60, .47, 0), (.62, .70, .60, 0), (.74, .86, .52, 0), (.89, 1, .64, 0))):
        plaque(q, u0, u1, .16, v, 'verre', .004)
        for i in range(3 if k % 2 else 2):
            u, w = u0 + .018 + .035 * ((i * 2 + k) % 2), v - .07 - i * .075
            plaque(q, u, u + .016, w, w + .026, 'fenetre_chaude', .007, neon=True)
    decal(q, [(0, 0), (1, 0), (1, .24), (.70, .30), (.55, .20), (.30, .28), (.14, .19), (0, .26)], 'gris_nuit', .009)
    # Vantaux : celui de droite est entrouvert.
    for a, b, y in ((-1.39, .04, .0), (.14, 1.39, -.035)):
        for c, d in ((a, a + .05), (b - .05, b)):
            bloc(c, d, y, y + .035, .06, 2.20, 'metal_fonce', 'udb')
        g = face(a + .05, b - .05, y + .01, y + .02, .06, 2.20, 'f')
        reflets(g, [(.14, .04, .96, .10, .22), (.31, .04, .96, .03, .22)], 'verre_clair', .0)
    bloc(.17, .20, -.075, -.035, .95, 1.25, 'laiton', 'b')
    # Tringle et rideaux tirés sur les côtés, plis en accordéon.
    barre((-x, -.06, 2.36), (x, -.06, 2.36), .035, .035, 'laiton')
    for s in (-1, 1):
        n = 6
        pts = [(s * (1.44 - i * .055), -.085 + (.03 if i % 2 else -.012)) for i in range(n + 1)]
        v = [(px, py, z) for px, py in pts for z in (.03, 2.35)]
        for i in range(n):
            f = (2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1)
            quad = [v[k] for k in (f if s < 0 else tuple(reversed(f)))]
            garde(clan.mesh('rideau', quad, [(0, 1, 2, 3)], 'blanc_sale' if i % 2 else 'pierre'))
    livrer('imm_baie_vitree', [('neon', (0, .04, 1.2))], libre=True)


def imm_balcon():
    debut()
    x = 1.45
    # Dalle, lattes de bois, garde-corps sur trois côtés, panneaux pleins et colorés en bas.
    bloc(-x, x, -.80, .80, 0, .10, 'beton_clair', 'd')
    t = face(-x + .06, x - .06, -.74, .80, 0, .10, 'u')
    for i in range(7):
        plaque(t, 0, 1, i / 7 + .010, (i + 1) / 7 - .010, 'bois_clair' if i % 3 else 'bois', .008)
    garde_corps((-x + .03, -.77), (x - .03, -.77), .10, 1.0, 'metal_fonce', 5, 'bois', .035, ())
    for s in (-1, 1):
        xx = s * (x - .03)
        garde_corps((xx, .78), (xx, -.77), .10, 1.0, 'metal_fonce', 3, 'bois', .035, ())
        for a, b in ((-.72, -.02), (.04, .74)):
            bloc(xx - .010, xx + .010, a, b, .22, .92, 'orange', 'dufb')
    for i in range(4):
        a = -1.38 + i * .70
        bloc(a, a + .64, -.78, -.76, .22, .92, 'orange', 'dulr')
    # Table ronde, deux chaises, tasse et cendrier.
    disque(0, .02, .16, .118, 'metal_fonce', 7)
    tige((0, .02, .11), (0, .02, .78), .04, 'metal_fonce')
    bandes([ovale(0, .02, .29, .29, .775, 9), ovale(0, .02, .29, .29, .815, 9)], 'blanc', 'blanc')
    bandes([ovale(-.10, -.05, .032, .032, .815, 5), ovale(-.10, -.05, .038, .038, .90, 5)], 'rouge', 'bois_fonce')
    def siege():
        for a in (-.18, .18):
            for b, zz in ((-.18, .43), (.18, .80)):
                tige((a, b * 1.1, 0), (a, b, zz), .032, 'metal_fonce')
        bloc(-.20, .20, -.21, .18, .42, .46, 'bois_clair', 'd')
        bloc(-.20, .20, .165, .195, .60, .82, 'bois_clair', 'd')
    groupe(siege, -.68, .06, 80, .10)
    groupe(siege, .70, .02, -96, .10)
    # Jardinière fleurie accrochée devant.
    bloc(-.50, .50, -.74, -.56, .10, .34, 'rouille', 'd')
    for i in range(6):
        px, k = -.40 + i * .16, i % 3
        anneaux([ovale(px, -.65, .095, .10, .32, 4), ovale(px, -.65, .03, .03, .50 + .03 * k, 4)], ('vert', 'rouge', 'vert_fonce')[k], bouts=False)
    livrer('imm_balcon')


def imm_bar():
    debut()
    # Meuble du fond : bas plein, niche éclairée, deux étagères, couronnement.
    x = .95
    bloc(-x, x, .44, .80, 0, .88, 'bois_fonce', 'udb')
    bloc(-x, x, .42, .80, .88, .92, 'blanc_sale', 'b')
    q = face(-x, x, .44, .80, 0, .88, 'f')
    for i in range(4):
        plaque(q, .02 + i * .245, .245 + i * .245, .08, .95, 'bois', .005)
    for s in (-1, 1):
        a, b = sorted((s * x, s * .88))
        bloc(a, b, .50, .80, .92, 1.92, 'bois_fonce', 'udb')
    bloc(-x, x, .46, .80, 1.90, 2.0, 'bois_fonce', 'b')
    fond = face(-.88, .88, .72, .80, .92, 1.90, 'f')
    plaque(fond, 0, 1, 0, 1, 'verre', 0)
    for v in (.02, .38, .70):  # lumière derrière les bouteilles
        plaque(fond, .02, .98, v, v + .07, 'neon_orange', .004, neon=True)
    for z in (1.24, 1.56):
        bloc(-.88, .88, .54, .72, z, z + .025, 'laiton', 'blr')
    k = 0
    for z, n, h in ((.92, 7, .27), (1.265, 8, .25), (1.585, 7, .25)):
        for i in range(n):
            if (i * 2 + k) % 5 in (1, 3) or (i, k) == (6, 4):
                continue
            c = ('vert_fonce', 'orange', 'rouille', 'verre_clair', 'rouge', 'jaune', 'bleu')[(i * 3 + k) % 7]
            w, hh = .034 + .006 * ((i + k) % 2), h - .05 * ((i * 2 + k) % 3) / 2
            px = -.76 + i * 1.52 / (n - 1)
            bloc(px - w, px + w, .60 - w, .60 + w, z, z + hh * .62, c, 'db')
            bloc(px - w * .4, px + w * .4, .60 - w * .4, .60 + w * .4, z + hh * .62, z + hh, c, 'dbu')
        k += 2
    # Comptoir devant : façade capitonnée, plateau de marbre, repose-pieds.
    bloc(-x + .03, x - .03, -.42, -.10, 0, 1.03, 'bois_fonce', 'ud')
    capiton(-.86, .86, .16, .92, -.422, .045, 5, 1, 'rouge_fonce')
    bloc(-x, x, -.50, -.06, 1.03, 1.08, 'gris_nuit', '')
    plaque(face(-x, x, -.50, -.06, 1.03, 1.08, 'f'), 0, 1, .3, .7, 'laiton', .003)
    tige((-.86, -.50, .16), (.86, -.50, .16), .035, 'laiton')
    # Shaker, seau à glace.
    bloc(.14, .22, -.28, -.20, 1.08, 1.28, 'acier', 'db', serre=.012)
    bandes([ovale(.55, -.24, .07, .07, 1.08, 6), ovale(.55, -.24, .09, .09, 1.22, 6)], 'laiton', 'fenetre_froide')
    for px in (-.45, .45):
        tabouret(px, -.64, .76, 'rouge_fonce', 'laiton', .16)
    livrer('imm_bar', [('neon', (0, .7, 1.4))])


def imm_piano():
    debut()
    # Caisse : contour vu de haut, courbe à droite, clavier devant.
    c = [(-.78, -.42), (.78, -.42), (.80, .0), (.72, .28), (.44, .44), (.30, .66), (.12, .90), (-.30, .95), (-.78, .92)]
    r = lambda k, z, cx=0, cy=.25: [(cx + (x - cx) * k, cy + (y - cy) * k, z) for x, y in c]
    anneaux([r(.97, .58), r(1, .62), r(1, .92)], 'gris_nuit')
    z = .92
    # Table d'harmonie dorée, cadre et cordes.
    garde(clan.mesh('table', r(.90, z + .004), [tuple(range(9))], 'laiton'))
    garde(clan.mesh('cadre_fer', [(-.68, -.10, z + .009), (.66, -.10, z + .009), (.62, .10, z + .009), (-.68, .10, z + .009)], [(0, 1, 2, 3)], 'bois'))
    for i in range(8):
        a, b = -.62 + i * .155, -.62 + i * .085
        y1 = .84 - max(0, i - 3) * .115
        garde(clan.mesh('corde', [(a, .10, z + .010), (a + .014, .10, z + .010), (b + .014, y1, z + .010), (b, y1, z + .010)], [(0, 1, 2, 3)], 'fenetre_chaude'))
    # Clavier : joues, touches blanches et noires, pupitre et partition.
    bloc(-.80, .80, -.62, -.42, .58, .74, 'gris_nuit', 'b')
    for s in (-1, 1):
        a, b = sorted((s * .80, s * .70))
        bloc(a, b, -.62, -.42, .74, .90, 'gris_nuit', 'db')
    t = face(-.70, .70, -.61, -.42, .58, .74, 'u')
    plaque(t, 0, 1, 0, .92, 'blanc', .006)
    for i in range(14):
        if i % 7 not in (2, 6):
            plaque(t, (i + .72) / 14, (i + 1.28) / 14, .38, .92, 'noir', .014)
    for i in range(1, 7):
        plaque(t, i / 7 - .0015, i / 7 + .0015, 0, .38, 'gris', .010)
    v = [(-.36, -.30, z), (.36, -.30, z), (.36, -.18, z + .28), (-.36, -.18, z + .28)]
    garde(clan.mesh('pupitre', v, [(0, 1, 2, 3), (3, 2, 1, 0)], 'gris_fonce'))
    for u0, u1 in ((.24, .49), (.51, .76)):
        plaque(v, u0, u1, .10, .92, 'blanc', .006)
        for k in range(3):
            plaque(v, u0 + .03, u1 - .03, .26 + k * .20, .32 + k * .20, 'gris', .010)
    # Couvercle levé, charnière à gauche, béquille.
    a = math.radians(38)
    lid = [(-.78 + (x + .78) * math.cos(a), y, z + .03 + (x + .78) * math.sin(a)) for x, y in [p for p in c if p[1] > -.2] + [(-.78, -.06)]]
    lid = [(-.78 + (x + .78) * math.cos(a) * .80, y, z + .03 + (x + .78) * math.sin(a) * .66) for x, y in ((-.78, -.06), (.79, -.06), (.72, .28), (.44, .44), (.30, .66), (.12, .90), (-.30, .95), (-.78, .92))]
    haut = [(x - .012, y, zz + .028) for x, y, zz in lid]
    anneaux([lid, haut], 'gris_nuit')
    garde(clan.mesh('dessous', [(x + .004, y, zz - .006) for x, y, zz in reversed(lid)], [tuple(range(8))], 'gris_fonce'))
    tige((.52, .10, z), (.38, .10, z + .52), .024, 'laiton')
    # Pieds, pédales, banquette.
    for x, y in ((-.68, -.34), (.68, -.34), (-.10, .74)):
        anneaux([[(x + i * w, y + j * w, zz) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for zz, w in ((.03, .03), (.58, .055))], 'gris_nuit', bouts=False)
        bloc(x - .035, x + .035, y - .035, y + .035, 0, .05, 'laiton', 'd')
    bloc(-.12, .12, -.32, -.28, .10, .58, 'gris_nuit', 'ud')
    for x in (-.07, 0, .07):
        bloc(x - .015, x + .015, -.40, -.32, .08, .10, 'laiton', 'b')
    coussin(-.38, .38, -.95, -.68, .42, .52, 'rouge_fonce', .03)
    for x in (-.33, .33):
        for y in (-.91, -.72):
            bloc(x - .02, x + .02, y - .02, y + .02, 0, .43, 'gris_nuit', 'ud')
    livrer('imm_piano', libre=True)


def imm_oeuvre():
    debut()
    # La toile, dessinée d'abord : elle devient le battant.
    x0, x1, z0, z1, y0, y1 = -.85, .85, .02, 1.12, -.055, -.02
    bloc(x0, x1, y0, y1, z0, z1, 'laiton', '')
    q = face(x0 + .035, x1 - .035, y0, y1, z0 + .035, z1 - .035, 'f')
    plaque(q, 0, 1, 0, 1, 'blanc_sale', .003)
    # Composition inventée : un soleil, trois collines courbes, un trait noir.
    decal(q, [(0, 0), (1, 0), (1, .30), (.80, .42), (.58, .38), (.36, .20), (.16, .16), (0, .22)], 'petrole', .006)
    decal(q, [(0, .22), (.16, .16), (.36, .20), (.50, .32), (.34, .52), (.18, .56), (0, .46)], 'orange', .006)
    decal(q, [(.50, .32), (.58, .38), (.80, .42), (1, .30), (1, .62), (.86, .70), (.68, .60)], 'rouge_fonce', .006)
    decal(q, [(.62 + .115 * math.cos(t * math.pi / 5), .74 + .18 * math.sin(t * math.pi / 5)) for t in range(10)], 'jaune', .009)
    decal(q, [(.10, .66), (.125, .64), (.30, .92), (.28, .95)], 'noir', .009)
    decal(q, [(.20, .62), (.44, .74), (.43, .77), (.19, .65)], 'noir', .009)
    decal(q, [(.72, .10), (.92, .16), (.91, .19), (.71, .13)], 'blanc', .009)
    battant((x0, y1, 0))
    # Derrière : coffre encastré, porte d'acier, volant et clavier.
    bloc(-.34, .34, -.012, .10, .30, .86, 'metal_fonce', 'b')
    c = face(-.34, .34, -.012, .10, .30, .86, 'f')
    plaque(c, .07, .93, .08, .92, 'acier', .003)
    disque_v = [(.42 + .13 * math.cos(t * math.pi / 4 + .39), .5 + .16 * math.sin(t * math.pi / 4 + .39)) for t in range(8)]
    decal(c, disque_v, 'laiton', .005)
    decal(c, [(.42 + (u - .42) * .55, .5 + (v - .5) * .55) for u, v in disque_v], 'metal_fonce', .007)
    plaque(c, .68, .84, .40, .62, 'noir', .005)
    # Ancrage au mur et réglette lumineuse au-dessus.
    bloc(-.85, -.80, -.02, .10, .02, 1.12, 'bois_fonce', 'b')
    bloc(.80, .85, -.02, .10, .02, 1.12, 'bois_fonce', 'b')
    bloc(-.80, .80, -.01, .10, .02, .06, 'bois_fonce', 'blr')
    bloc(-.80, .80, -.01, .10, 1.08, 1.12, 'bois_fonce', 'blr')
    tige((0, .08, 1.16), (0, -.07, 1.27), .025, 'laiton')
    bloc(-.36, .36, -.10, -.045, 1.24, 1.30, 'laiton', 'd')
    garde(clan.mesh('tube', [(-.34, -.10, 1.238), (-.34, -.045, 1.238), (.34, -.045, 1.238), (.34, -.10, 1.238)], [(0, 1, 2, 3)], 'phare', neon=True))
    plaque(face(-.36, .36, -.10, -.045, 1.24, 1.30, 'f'), .04, .96, .10, .50, 'phare', .003, neon=True)
    livrer('imm_oeuvre', [('neon', (0, -.08, 1.24))])


def imm_grand_coffre():
    debut()
    x, h, yf = .455, 1.66, -.30
    # Battant : plaque épaisse, filets de laiton, volant à cinq branches, charnières.
    bloc(-x + .035, x - .035, yf - .07, yf, .10, h - .06, 'gris_fonce', '')
    q = face(-x + .035, x - .035, yf - .07, yf, .10, h - .06, 'f')
    for u0, u1, v0, v1 in ((.07, .93, .05, .062), (.07, .93, .938, .95), (.07, .09, .062, .938), (.91, .93, .062, .938)):
        plaque(q, u0, u1, v0, v1, 'laiton', .005)
    xc, zc = 0, .92
    tour([(-yf + .07, .075), (-yf + .10, .055)], 7, 'laiton', x=xc, z=zc)
    for i in range(5):
        a = 2 * math.pi * i / 5 + math.pi / 2
        barre((xc, yf - .105, zc), (xc + .20 * math.cos(a), yf - .105, zc + .20 * math.sin(a)), .030, .030, 'laiton', vers=(0, 1, 0))
    bandes([[(xc + r * math.cos(2 * math.pi * i / 10), yy, zc + r * math.sin(2 * math.pi * i / 10)) for i in range(10)] for r, yy in ((.215, yf - .09), (.215, yf - .12), (.180, yf - .12))], 'laiton')
    plaque(q, .34, .66, .74, .82, 'noir', .006)
    bloc(-.10, .10, yf - .075, yf - .07, 1.21, 1.30, 'noir', 'b')
    # Dos du battant : pênes.
    for z in (.45, .85, 1.25):
        bloc(x - .16, x - .09, yf, yf + .03, z, z + .06, 'acier', 'f')
    battant((-x + .035, yf, 0))
    # Caisse ouverte devant : parois épaisses, dedans clair.
    bloc(-.475, .475, -.32, .40, 0, .06, 'noir', 'd')
    for a, b in ((-x, -x + .06), (x - .06, x)):
        bloc(a, b, yf, .39, .06, h, 'gris_nuit', 'ud')
    bloc(-x + .06, x - .06, .33, .39, .06, h, 'gris_nuit', 'udlr')
    bloc(-x + .06, x - .06, yf, .33, .06, .12, 'gris_nuit', 'dblr')
    bloc(-.475, .475, -.32, .40, h - .06, h + .04, 'gris_nuit', '')
    for s in (-1, 1):
        plaque(face(-x, x, yf, .39, .06, h, 'r' if s > 0 else 'l'), .08, .92, .06, .92, 'gris_fonce', .005)
    plaque(face(-.475, .475, -.32, .40, 0, h + .04, 'u'), .10, .90, .12, .88, 'gris_fonce', .004)
    # Clavier lumineux sur le bandeau du haut.
    b = face(-.475, .475, -.32, .40, h - .06, h + .04, 'f')
    plaque(b, .40, .60, .25, .75, 'noir', .003)
    plaque(b, .43, .50, .38, .62, 'neon_vert', .006, neon=True)
    plaque(b, .52, .57, .38, .62, 'neon_rouge', .006, neon=True)
    # Étagères : lingots, liasses, écrins.
    w = x - .06
    for z in (.62, 1.10):
        bloc(-w, w, -.22, .33, z, z + .03, 'acier', 'blr')
    for i in range(3):
        for j in range(2):
            a = -.34 + i * .235 + j * .10
            if j == 0 or i < 2:
                bloc(a, a + .20, -.14, .08, .12 + j * .09, .205 + j * .09, 'neon_or', 'db', serre=.022)
    for i in range(3):
        k = 3 - i
        bloc(-.34 + i * .24, -.14 + i * .24, -.12, .02, .65, .65 + .07 * k, 'vert', 'db')
        plaque(face(-.34 + i * .24, -.14 + i * .24, -.12, .02, .65, .65 + .07 * k, 'f'), .38, .62, 0, 1, 'blanc_sale', .004)
    bloc(-.32, -.04, -.12, .10, 1.13, 1.22, 'rouge_fonce', 'db')
    bloc(.06, .32, -.10, .10, 1.13, 1.36, 'bois', 'db')
    plaque(face(.06, .32, -.10, .10, 1.13, 1.36, 'f'), .40, .60, .35, .65, 'laiton', .004)
    livrer('imm_grand_coffre', [('neon', (0, -.33, h))])


tout((imm_cuisine_ouverte, imm_canape_angle, imm_baie_vitree, imm_balcon, imm_bar, imm_piano, imm_oeuvre, imm_grand_coffre))
