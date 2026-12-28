"""Lieux, 1 : les boutiques. Rayons, frais, caisse, portant, mannequin, table d'électronique, bijoux, chaussures, kiosque, rideau de fer."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *
import _outils


def lieu_rayon_a():
    debut()
    # Gondole en gradins : chaque niveau est moins profond, toutes les boîtes se voient d'en haut.
    bloc(-1.5, 1.5, -.5, .5, 0, .16, 'gris_fonce', 'd')
    niveaux = [(.16, .50, .30), (.60, .37, .30), (1.04, .25, .28)]
    bloc(-1.44, 1.44, -.10, .10, .16, 1.48, 'blanc_sale', 'udlr')
    for x in (-1.5, 1.44):
        bloc(x, x + .06, -.12, .12, .16, 1.50, 'orange', 'd')
    tons = ['rouge', 'jaune', 'vert', 'orange', 'bleu', 'blanc', 'petrole', 'rose']
    rnd = random.Random(5)
    for k, (z, d, h) in enumerate(niveaux):
        if k:
            bloc(-1.44, 1.44, -d, d, z - .04, z, 'blanc_sale', 'lr')
        for s in (-1, 1):
            x = -1.42
            for i in range(5):
                w = .568
                hh = h * (.78 + .22 * rnd.random())
                c = tons[(i * 3 + k * 2 + (s > 0) * 4) % 8]
                a, b = sorted((s * .10, s * (d - .025)))
                bloc(x + .01, x + w - .02, a, b, z, z + hh, c, 'd' + ('b' if s < 0 else 'f'))
                x += w
    # Dessus : cartons de réserve et réglette de prix.
    bloc(-1.44, 1.44, -.16, .16, 1.46, 1.50, 'orange', 'lr')
    for a, b, h, c in ((-1.3, -.75, .22, 'bois_clair'), (-.6, -.15, .30, 'jaune'), (.0, .55, .24, 'rouge'), (.75, 1.25, .28, 'bois_clair')):
        bloc(a, b, -.14, .14, 1.50, 1.50 + h, c, 'd')
    livrer('lieu_rayon_a')


def lieu_rayon_b():
    debut()
    # Étal en pente des deux côtés, cagettes pleines ; miroir et bandeau vert au milieu.
    bloc(-1.5, 1.5, -.5, .5, 0, .42, 'bois', 'd')
    for s in (-1, 1):
        plaque(face(-1.5, 1.5, -.5, .5, 0, .42, 'f' if s < 0 else 'b'), .01, .99, .30, .85, 'bois_clair', .006)
    bloc(-1.44, 1.44, -.05, .05, .42, 1.62, 'verre_clair', 'udlr')
    for x in (-1.5, 1.42):
        bloc(x, x + .08, -.07, .07, .42, 1.62, 'bois_fonce', 'ud')
    bloc(-1.5, 1.5, -.11, .11, 1.58, 1.80, 'vert', '')
    for s in 'fb':
        q = face(-1.5, 1.5, -.11, .11, 1.58, 1.80, s)
        for u, c in ((.18, 'orange'), (.5, 'jaune'), (.82, 'rouge')):
            decal(q, [(u + .024 * math.cos(i * math.pi / 3), .5 + .32 * math.sin(i * math.pi / 3)) for i in range(6)], c, .006)
    clair = {'orange': 'jaune', 'rouge': 'orange', 'vert': 'jaune', 'jaune': 'orange', 'violet': 'rose', 'vert_fonce': 'vert', 'rouge_fonce': 'rouge'}
    tas = [['orange', 'rouge', 'vert', 'jaune'], ['violet', 'vert_fonce', 'orange', 'rouge_fonce']]
    for s in (-1, 1):
        for r, (y0, y1, z0, z1) in enumerate(((.49, .28, .44, .56), (.27, .05, .66, .80))):
            # Fond incliné de la cagette, puis quatre tas bombés.
            v = [(-1.48, s * y0, z0), (1.48, s * y0, z0), (1.48, s * y1, z1), (-1.48, s * y1, z1)]
            garde(clan.mesh('fond', v, [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], 'bois_fonce'))
            b = [(-1.48, s * y0, z0 - .10), (1.48, s * y0, z0 - .10), (1.48, s * y0, z0 + .05), (-1.48, s * y0, z0 + .05)]
            garde(clan.mesh('rebord', b, [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], 'bois_clair'))
            for i in range(4):
                a, e = -1.46 + i * .735, -1.46 + i * .735 + .70
                c = tas[r][(i + (s > 0) * 2) % 4]
                bas = [(a, s * y0, z0 + .01), (e, s * y0, z0 + .01), (e, s * y1, z1 + .01), (a, s * y1, z1 + .01)]
                m = [((a + e) / 2 + dx, s * (y0 + y1) / 2 + s * dy, (z0 + z1) / 2 + .10 + dz) for dx, dy, dz in ((-.2, .05, 0), (.03, .06, .015), (.22, -.03, .02), (-.05, -.05, .03))]
                f = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
                garde(clan.mesh('tas', bas + m, [t if s < 0 else tuple(reversed(t)) for t in f], c))
                # Quelques fruits posés dessus.
                px, py, pz = (a + e) / 2 + (.09 if i % 2 else -.10), s * (y0 + y1) / 2, (z0 + z1) / 2 + .10
                for dx, dy in ((0, 0), (.17 if i % 2 else -.15, .02)):
                    x, y = px - dx, py + dy
                    garde(clan.mesh('fruit', [(x - .075, y, pz - .02), (x, y - .075, pz - .02), (x + .075, y, pz - .02), (x, y + .075, pz - .02), (x, y, pz + .055)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], clair[c]))
    livrer('lieu_rayon_b')


def lieu_frais():
    debut()
    # Caisson blanc ouvert devant, bac bas, trois étages bleutés, lumière froide.
    bloc(-1.5, 1.5, -.5, .5, 0, .42, 'blanc', 'd')
    plaque(face(-1.5, 1.5, -.5, .5, 0, .42, 'f'), 0, 1, 0, .24, 'gris_nuit', .006)
    plaque(face(-1.5, 1.5, -.5, .5, 0, .42, 'f'), 0, 1, .55, .75, 'bleu', .006)
    bloc(-1.5, 1.5, .38, .5, .42, 2.0, 'blanc', 'd')
    plaque(face(-1.42, 1.42, .38, .5, .42, 1.84, 'f'), 0, 1, 0, 1, 'fenetre_froide', .002, neon=True)
    for s in (-1, 1):
        a, b = sorted((s * 1.5, s * 1.42))
        anneaux([[(x, -.40, .42), (x, .38, .42), (x, .38, 2.0), (x, .02, 2.0), (x, -.06, 1.80)] for x in (a, b)], 'blanc_sale')
    bloc(-1.42, 1.42, .0, .38, 1.84, 2.0, 'blanc', 'blr')
    plaque(face(-1.42, 1.42, .0, .38, 1.84, 2.0, 'f'), .02, .98, .2, .8, 'fenetre_froide', .004, neon=True)
    # Dessus : grille de ventilation, on le reconnaît d'en haut.
    d = face(-1.42, 1.42, .0, .5, 1.84, 2.0, 'u')
    for u in (.06, .38, .70):
        plaque(d, u, u + .24, .2, .8, 'metal_fonce', .004)
    lait = ['blanc', 'jaune', 'blanc', 'rose', 'petrole', 'orange', 'blanc', 'rouge']
    for k, (y0, z, h) in enumerate(((-.42, .42, .16), (-.04, .84, .24), (.06, 1.24, .24), (.14, 1.58, .18))):
        if k:
            bloc(-1.42, 1.42, y0 - .02, .38, z - .03, z, 'acier', 'blr')
        n = 6
        for i in range(n):
            a = -1.40 + i * 2.80 / n
            bloc(a + .01, a + 2.80 / n - .03, y0 + .01, min(.34, y0 + .34), z, z + h * (.8 + .2 * ((i * 3 + k) % 4) / 3), lait[(i * 3 + k * 5) % 8] if k else ('petrole', 'rouge', 'jaune', 'rose', 'vert', 'orange')[i], 'db')
    livrer('lieu_frais', [('neon', (0, .1, 1.7))])


def lieu_caisse():
    debut()
    # Long comptoir le long de +X, tapis noir garni, retour pour le caissier, voyant vert au bout.
    x0, x1 = .02, .72
    bloc(x0, x1, -1.0, 1.0, 0, .80, 'blanc_sale', 'ud')
    bloc(x0 - .03, x1 + .03, -1.0, 1.0, .80, .86, 'gris', 'd')
    q = face(x0, x1, -1.0, 1.0, 0, .80, 'r')
    plaque(q, 0, 1, .0, .14, 'gris_nuit', .006)
    plaque(q, 0, 1, .48, .70, 'orange', .006)
    plaque(face(x0, x1, -1.0, 1.0, 0, .80, 'f'), 0, 1, .48, .70, 'orange', .006)
    t = face(x0, x1, -1.0, 1.0, 0, .86, 'u')
    plaque(t, .06, .94, .46, .98, 'caoutchouc', .005)
    plaque(t, .06, .94, .02, .28, 'acier', .005)
    plaque(t, .30, .70, .33, .41, 'neon_rouge', .007, neon=True)
    # Bord de passage, barre de laiton côté client.
    barre((.97, -.95, .72), (.97, .95, .72), .05, .05, 'acier')
    for y in (-.9, .9):
        bloc(.945, .995, y - .025, y + .025, 0, .72, 'acier', 'ud')
    # Courses sur le tapis : boîtes, bouteille d'eau, ananas, pain ; sac en papier au bout.
    for a, b, c, d, h, col in ((.12, .34, .55, .72, .16, 'rouge'), (.40, .58, .48, .62, .10, 'jaune'), (.14, .30, .26, .44, .12, 'vert'), (.42, .62, .18, .34, .20, 'bleu')):
        bloc(a, b, c, d, .866, .866 + h, col, 'd')
    bloc(.20, .56, .78, .90, .866, .95, 'bois_clair', 'd', serre=.03)
    bouteille(.52, .02, .866, .26, 'fenetre_froide', .05, 'bleu')
    bloc(.18, .52, -.90, -.62, .866, 1.18, 'tissu_beige', 'du')
    garde(clan.mesh('dedans', [(.20, -.88, 1.14), (.50, -.88, 1.14), (.50, -.64, 1.14), (.20, -.64, 1.14)], [(0, 1, 2, 3)], 'bois_fonce'))
    for x, y, c in ((.28, -.78, 'vert'), (.40, -.74, 'orange')):
        bloc(x - .05, x + .05, y - .05, y + .05, 1.14, 1.20, c, 'd', serre=.02)
    # Meuble du caissier : écran, clavier, tiroir ; siège.
    bloc(-.50, x0, -.30, .16, 0, .80, 'blanc_sale', 'udr')
    bloc(-.53, x0 - .03, -.33, .19, .80, .86, 'gris', 'd')
    bloc(-.20, .10, -.30, -.25, .92, 1.16, 'gris_nuit', '')
    for s in 'fb':
        plaque(face(-.20, .10, -.30, -.25, .92, 1.16, s), .06, .94, .08, .92, 'ecran', .004, neon=True)
    bloc(-.45, -.05, -.16, .10, .86, .93, 'gris_nuit', 'd')
    plaque(face(-.45, -.05, -.16, .10, .86, .93, 'u'), .1, .6, .15, .85, 'blanc_sale', .004)
    tabouret(-.62, .55, .60, 'bleu', 'metal_fonce', .20)
    # Portique d'entrée côté caissier, voyant vert sur mât.
    bloc(-1.0, -.94, -1.0, 1.0, 0, .50, 'gris_clair', 'd')
    bloc(-1.0, -.94, -1.0, 1.0, .50, .56, 'orange', 'd')
    tige((.36, .96, .86), (.36, .96, 1.06), .04, 'metal_fonce')
    bloc(.24, .48, .92, 1.0, 1.02, 1.18, 'neon_vert', '', neon=True)
    livrer('lieu_caisse', [('neon', (.36, .96, 1.1))])


def _vetement(x, y, z, larg, lng, e, color, manches=True):
    """Vêtement pendu, vu de côté dans le rang : épaules en pente, bas évasé."""
    l = larg / 2
    r = lambda k, zz, ee: [(x - ee / 2, y - l * k, zz), (x + ee / 2, y - l * k, zz), (x + ee / 2, y + l * k, zz), (x - ee / 2, y + l * k, zz)]
    bandes([r(1.0, z - lng, e * 1.1), r(.92, z - .10, e), r(.28, z, e * .7)], color, color)


def lieu_portant():
    debut()
    # Deux barres parallèles, table basse au milieu : de haut, deux rangs d'épaules de toutes les couleurs.
    for x in (-.97, .97):
        for y in (-.26, .26):
            tige((x, y, .06), (x, y, 1.46), .035, 'laiton')
        bloc(x - .03, x + .03, -.5, .5, 0, .06, 'laiton', 'd')
        tige((x, -.26, 1.30), (x, .26, 1.30), .03, 'laiton')
    for y in (-.26, .26):
        barre((-1.0, y, 1.47), (1.0, y, 1.47), .04, .04, 'laiton')
    tons = [['rouge', 'rouge', 'blanc', 'petrole', 'jaune', 'noir', 'rose'], ['bleu_fonce', 'bleu', 'blanc_sale', 'orange', 'orange', 'tissu_beige', 'vert']]
    for k, y in enumerate((-.26, .26)):
        for i, c in enumerate(tons[k]):
            x = -.78 + i * .26
            _vetement(x, y, 1.42, .44, (.72, .95, .80)[(i // 2 + k) % 3], .15, c)
    bloc(-.94, .94, -.46, .46, .10, .16, 'bois_clair', '')
    for i, c in enumerate(('blanc', 'petrole', 'rouge_fonce', 'jaune')):
        bloc(-.80 + i * .43, -.50 + i * .43, -.14, .14, .16, .30, c, 'd', serre=.02)
    livrer('lieu_portant')


def lieu_mannequin():
    debut()
    tour([(0, .54), (.10, .54), (.12, .50)], 8, 'blanc_sale', axe='z')
    # Jambes, manteau camel ouvert sur chemise, écharpe, chapeau.
    e = lambda rx, ry, z, x=0.0, y=0.0: ovale(x, y, rx, ry, z, 8)
    for s in (-1, 1):
        anneaux([ovale(s * .085, .0, .05, .06, .16, 5), ovale(s * .085, .0, .075, .085, .62, 5)], 'gris_nuit', bouts=False)
        bloc(s * .085 - .05, s * .085 + .05, -.15, .07, .12, .19, 'cuir', 'd')
    anneaux([e(.24, .17, .52), e(.19, .13, 1.0), e(.25, .14, 1.36), e(.21, .12, 1.45), e(.07, .07, 1.50)], 'laiton')
    q = face(-.07, .07, -.165, 0, .62, 1.44, 'f')
    garde(clan.mesh('chemise', [(-.015, -.165, .80), (.015, -.165, .80), (.075, -.150, 1.40), (-.075, -.150, 1.40)], [(0, 1, 2, 3)], 'blanc'))
    garde(clan.mesh('cravate', [(-.012, -.172, .95), (.012, -.172, .95), (.022, -.160, 1.38), (-.022, -.160, 1.38)], [(0, 1, 2, 3)], 'rouge'))
    # Bras : l'un sur la hanche, l'autre le long du corps.
    for pts in (((-.25, 0, 1.38), (-.36, .02, 1.12), (-.24, -.08, .96)), ((.25, 0, 1.38), (.33, 0, 1.10), (.34, -.07, .84))):
        barre(pts[0], pts[1], .12, .12, 'laiton')
        barre(pts[1], pts[2], .10, .10, 'laiton')
    bloc(.30, .38, -.12, -.03, .74, .84, 'blanc_sale', '')
    anneaux([e(.12, .11, 1.42), e(.13, .12, 1.48), e(.08, .08, 1.53)], 'rouge')
    bloc(.03, .11, -.19, -.13, 1.08, 1.46, 'rouge', 'b')
    # Tête lisse et chapeau à large bord.
    anneaux([e(.055, .06, 1.50), e(.09, .10, 1.62), e(.085, .10, 1.74)], 'blanc_sale', bouts=False)
    anneaux([e(.19, .20, 1.73), e(.19, .20, 1.75)], 'cuir')
    anneaux([e(.11, .12, 1.75), e(.095, .10, 1.90)], 'cuir')
    bandes([e(.114, .124, 1.755), e(.111, .121, 1.795)], 'laiton')
    livrer('lieu_mannequin', libre=True)


def lieu_presentoir_tech():
    debut()
    h = .82
    for x in (-.90, .90):
        bloc(x - .05, x + .05, -.44, .44, 0, h - .06, 'gris_clair', 'ud')
    bloc(-.85, .85, -.03, .03, .20, h - .06, 'gris_clair', 'udlr')
    bloc(-1.0, 1.0, -.5, .5, h - .06, h, 'blanc', '')
    plaque(face(-1.0, 1.0, -.5, .5, h - .06, h, 'f'), 0, 1, .25, .65, 'neon_cyan', .004, neon=True)
    def ecran_(x, y, lx, ly, z, c, deg=0, leve=0):
        """Appareil à plat ou penché : châssis noir, écran allumé, deux icônes."""
        def f():
            bloc(-lx / 2, lx / 2, -ly / 2, ly / 2, 0, .022, 'noir', 'd')
            q = face(-lx / 2, lx / 2, -ly / 2, ly / 2, 0, .022, 'u')
            plaque(q, .07, .93, .06, .94, c, .003, neon=True)
            plaque(q, .16, .84, .66, .84, 'fenetre_froide', .006, neon=True)
            plaque(q, .16, .52, .18, .52, 'bleu_fonce', .006)
        n = len(_outils._pieces)
        f()
        m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(deg), 4, 'Z') @ Matrix.Rotation(math.radians(leve), 4, 'X')
        for o in _outils._pieces[n:]:
            o.data.transform(m)
    # Devant : cinq téléphones sur leurs pastilles ; derrière : deux tablettes et un ordinateur.
    for i, c in enumerate(('neon_bleu', 'neon_violet', 'ecran', 'neon_rose', 'neon_bleu')):
        x = -.80 + i * .26
        bloc(x - .09, x + .09, -.38, -.16, h, h + .03, 'gris_clair', 'd')
        ecran_(x, -.27, .10, .19, h + .034, c, 0, 14)
    for x, c in ((-.68, 'ecran'), (-.18, 'neon_violet')):
        bloc(x - .10, x + .10, .12, .26, h, h + .07, 'gris_clair', 'd')
        ecran_(x, .16, .34, .26, h + .07, c, 0, 34)
    bloc(.30, .86, -.02, .30, h, h + .025, 'acier', 'd')
    plaque(face(.30, .86, -.02, .30, h, h + .025, 'u'), .08, .92, .35, .92, 'gris_nuit', .003)
    v = [(.30, .31, h + .02), (.86, .31, h + .02), (.86, .42, h + .28), (.30, .42, h + .28)]
    garde(clan.mesh('capot', v, [(3, 2, 1, 0)], 'acier'))
    plaque(v, 0, 1, 0, 1, 'noir', .001)
    plaque(v, .04, .96, .06, .94, 'neon_bleu', .005, neon=True)
    plaque(v, .12, .50, .30, .75, 'neon_rose', .009, neon=True)
    plaque(v, .58, .88, .30, .42, 'fenetre_froide', .009, neon=True)
    # Casque audio sur son support.
    tige((.70, -.27, h), (.70, -.27, h + .20), .03, 'laiton')
    for s in (-1, 1):
        bloc(.70 + s * .085 - .025, .70 + s * .085 + .025, -.32, -.22, h + .05, h + .16, 'rouge', '')
        barre((.70 + s * .085, -.27, h + .15), (.70, -.27, h + .225), .03, .03, 'noir')
    livrer('lieu_presentoir_tech', [('neon', (0, -.3, h + .1))])


def lieu_vitrine_bijoux():
    debut()
    # Caisson sombre à filets dorés, plateau de velours incliné, arêtes de laiton : le verre se devine.
    bloc(-1.0, 1.0, -.5, .5, 0, .10, 'laiton', 'd')
    bloc(-.96, .96, -.46, .46, .10, .72, 'gris_nuit', 'ud')
    for s, n in (('f', 4), ('b', 4), ('l', 2), ('r', 2)):
        q = face(-.96, .96, -.46, .46, .10, .72, s)
        for i in range(n):
            plaque(q, (i + .06) / n, (i + .94) / n, .10, .90, 'bleu_fonce', .006)
    bloc(-1.0, 1.0, -.5, .5, .72, .78, 'laiton', '')
    v = [(-.95, -.45, .80), (.95, -.45, .80), (.95, .40, .92), (-.95, .40, .92)]
    garde(clan.mesh('velours', v, [(0, 1, 2, 3)], 'bleu_fonce'))
    garde(clan.mesh('lumiere', [(-.95, .40, .92), (.95, .40, .92), (.95, .40, 1.14), (-.95, .40, 1.14)], [(0, 1, 2, 3)], 'fenetre_chaude', neon=True))
    for x in (-.98, .98):
        for y in (-.48, .48):
            tige((x, y, .78), (x, y, 1.18), .035, 'laiton')
        tige((x, -.48, 1.18), (x, .48, 1.18), .035, 'laiton')
    for y in (-.48, .48):
        barre((-1.0, y, 1.182), (1.0, y, 1.182), .036, .036, 'laiton')
    bloc(-1.0, 1.0, .42, .50, .78, 1.18, 'gris_nuit', 'd')
    # Deux bustes à colliers, trois plateaux de bagues, montres sur coussin.
    for x, c in ((-.66, 'neon_or'), (.66, 'fenetre_froide')):
        anneaux([ovale(x, .16, .13, .07, .87, 6), ovale(x, .18, .14, .06, 1.02, 6), ovale(x, .19, .045, .04, 1.12, 6)], 'gris_nuit')
        for i in range(5):
            a = math.pi * (i + .5) / 5
            px, pz = x - .10 * math.cos(a), 1.05 - .11 * math.sin(a)
            garde(clan.mesh('perle', [(px - .02, .098, pz), (px, .098, pz - .02), (px + .02, .098, pz), (px, .098, pz + .02)], [(0, 1, 2, 3)], c, neon=True))
    for k, (u, c) in enumerate(((.10, 'neon_or'), (.39, 'fenetre_froide'), (.68, 'neon_rouge'))):
        plaque(v, u, u + .22, .06, .36, 'blanc', .012)
        for i in range(4):
            for j in range(2):
                a, b = u + .035 + i * .050, .13 + j * .13
                decal(v, [(a - .011, b), (a, b - .035), (a + .011, b), (a, b + .035)], c if (i + j) % 2 else 'neon_or', .018, neon=True)
    for i in range(3):
        a = .39 + i * .085
        plaque(v, a, a + .05, .48, .86, 'cuir', .014)
        decal(v, [(a - .006, .67), (a + .025, .58), (a + .056, .67), (a + .025, .76)], 'neon_or', .022, neon=True)
    livrer('lieu_vitrine_bijoux', [('neon', (0, .3, 1.05))])


def _chaussure(x, y, z, color, semelle='blanc', l=.40, w=.17, h=.19):
    """Chaussure de sport de profil, pointe vers la droite, dos au mur : 13 triangles."""
    p = [(-.5, 0), (.5, 0), (.24, .52), (.0, 1), (-.5, 1)]
    v = [(x + a * l, y + s * w / 2, z + b * h) for s in (-1, 1) for a, b in p]
    for f, c in (([(1, 6, 7, 2), (0, 1, 2, 3, 4), (5, 0, 4, 9)], color), ([(2, 7, 8, 3)], semelle), ([(3, 8, 9, 4)], 'noir')):
        garde(clan.mesh('chaussure', v, f, c))
    plaque(face(x - l / 2, x + l / 2, y - w / 2, y + w / 2, z, z + .045, 'f'), 0, .97, 0, 1, semelle, .003)


def lieu_mur_chaussures():
    debut()
    bloc(-1.5, 1.5, .40, .50, 0, 2.20, 'gris_nuit', 'd')
    f = face(-1.5, 1.5, .40, .50, 0, 2.20, 'f')
    plaque(f, 0, 1, .925, .985, 'orange', .006)
    decal(f, [(.40, .935), (.44, .935), (.48, .975), (.44, .975)], 'blanc', .010)
    decal(f, [(.47, .935), (.51, .935), (.55, .975), (.51, .975)], 'blanc', .010)
    tons = ['rouge', 'blanc', 'bleu', 'jaune', 'vert', 'orange', 'petrole', 'rose']
    # Quatre tablettes en gradins, une chaussure par case.
    for k, (y, z) in enumerate(((-.02, .62), (.08, 1.00), (.16, 1.38), (.22, 1.74))):
        bloc(-1.44, 1.44, y - .18, .40, z - .035, z, 'gris_fonce', 'blr')
        for i in range(4):
            x = -1.12 + i * .74 + (.10 if k % 2 else -.06)
            _chaussure(x, y, z, tons[(i * 3 + k * 2) % 8], 'noir' if (i * 3 + k * 2) % 8 == 1 else 'blanc')
    # Bac de ballons devant, boîtes empilées.
    bloc(-1.44, .30, -.48, -.10, 0, .30, 'metal_fonce', 'du')
    garde(clan.mesh('fond', [(-1.42, -.46, .22), (.28, -.46, .22), (.28, -.12, .22), (-1.42, -.12, .22)], [(0, 1, 2, 3)], 'noir'))
    for i, c in enumerate(('orange', 'blanc', 'jaune')):
        x = -1.14 + i * .56
        bandes([ovale(x, -.29, .18, .18, .24, 7), ovale(x, -.29, .17, .17, .38, 7), ovale(x, -.29, .08, .08, .46, 7)], c, c)
    for i, (h, c) in enumerate(((.0, 'orange'), (.13, 'bleu'))):
        bloc(.55 + i * .02, .98 + i * .02, -.42, -.12, h, h + .125, c, 'd')
    livrer('lieu_mur_chaussures')


def lieu_kiosque():
    debut()
    n = 8
    R = lambda r, z: ovale(0, 0, r, r, z, n)
    k = 1.5 / math.cos(math.pi / 8)
    # Comptoir à huit pans, ouvert au milieu ; vitrine basse lumineuse par les bacs colorés.
    bandes([R(k * .84, 0), R(k * .84, 1.0), R(k * .92, 1.0), R(k * .92, 1.06), R(k * .58, 1.06), R(k * .58, 0)], 'bois_clair')
    bandes([R(k * .845, .0), R(k * .845, .14)], 'gris_nuit')
    bandes([R(k * .845, .62), R(k * .845, .80)], 'orange')
    garde(clan.mesh('plateau', R(k * .92, 1.064) + R(k * .58, 1.064), [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'blanc'))
    # Sur le comptoir : bacs, tasses, bouquet, machine.
    pts = [(math.cos(2 * math.pi * i / 8) * 1.13, math.sin(2 * math.pi * i / 8) * 1.13) for i in range(8)]
    for i, c in ((6, 'rose'), (7, 'jaune'), (5, 'petrole')):
        x, y = pts[i]
        a = 2 * math.pi * i / 8 + math.pi / 2
        for s, cc in ((-1, c), (1, 'blanc_sale')):
            px, py = x + s * .16 * math.cos(a), y + s * .16 * math.sin(a)
            tourne(bloc(px - .13, px + .13, py - .13, py + .13, 1.06, 1.17, cc, 'd', serre=.04), (px, py, 0), 'Z', math.degrees(a))
    x, y = pts[2]
    bloc(x - .30, x + .30, y - .18, y + .16, 1.06, 1.48, 'acier', 'd')
    bloc(x - .22, x + .22, y - .24, y - .18, 1.12, 1.20, 'noir', '')
    # Mât et toile rayée à huit pointes : la toile est plus petite que le comptoir, on voit ce qui est vendu.
    tige((0, 0, 0), (0, 0, 2.5), .08, 'laiton')
    for s in range(n):
        a, b = R(1.18, 2.12)[s], R(1.18, 2.12)[(s + 1) % n]
        c = 'orange' if s % 2 else 'blanc'
        garde(clan.mesh('toile', [a, b, (0, 0, 2.54)], [(0, 1, 2), (0, 2, 1)], c))
        garde(clan.mesh('lambrequin', [(a[0], a[1], 1.98), (b[0], b[1], 1.98), b, a], [(0, 1, 2, 3), (3, 2, 1, 0)], c))
    tour([(2.50, .05), (2.55, .07), (2.60, .03)], 6, 'laiton', axe='z')
    for i in (1, 3, 5, 7):
        p, q = pts[i], R(1.10, 2.10)[i]
        tige((p[0] * 1.0, p[1], 1.06), (p[0] * .93, p[1] * .93, 2.12), .045, 'laiton')
    livrer('lieu_kiosque', libre=True)


def lieu_rideau():
    debut()
    # Le tablier : lames bombées, barre basse. Origine en haut, sous le coffre.
    n, z0, z1 = 11, .02, 2.16
    pts = []
    for i in range(n):
        a, b = z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n
        pts += [(.0, a), (-.028, a + (b - a) * .35), (-.028, a + (b - a) * .75)]
    pts.append((.0, z1))
    v = [(x, y, z) for y, z in pts for x in (-.465, .465)]
    f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(pts) - 1)]
    o = garde(clan.mesh('lames', v, f, 'metal'))
    peindre(o, 'gris_clair', lambda c, nn: nn.z > .3)
    garde(clan.mesh('dos', [(-.465, .012, z0), (-.465, .012, z1), (.465, .012, z1), (.465, .012, z0)], [(0, 1, 2, 3)], 'metal_fonce'))
    bloc(-.465, .465, -.045, .03, 0, .07, 'metal_fonce', '')
    bloc(-.09, .09, -.062, -.045, .02, .055, 'laiton', 'b')
    battant((0, 0, 2.16), 'rideau')
    # Coffre rond et glissières.
    anneaux([[(x, -.10, 2.18), (x, -.10, 2.34), (x, -.05, 2.40), (x, .05, 2.40), (x, .10, 2.34), (x, .10, 2.18)] for x in (-.5, .5)], 'gris_fonce')
    plaque(face(-.5, .5, -.10, .10, 2.18, 2.34, 'f'), 0, 1, .38, .62, 'orange', .0025)
    for s in (-1, 1):
        a, b = sorted((s * .5, s * .455))
        bloc(a, b, -.06, .06, 0, 2.18, 'gris_fonce', 'ud')
    livrer('lieu_rideau')


tout((lieu_rayon_a, lieu_rayon_b, lieu_frais, lieu_caisse, lieu_portant, lieu_mannequin, lieu_presentoir_tech, lieu_vitrine_bijoux, lieu_mur_chaussures, lieu_kiosque, lieu_rideau))
