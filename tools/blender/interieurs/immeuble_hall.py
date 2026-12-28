"""Immeubles, 1 : le hall. Boîtes aux lettres, ascenseur, escaliers, comptoir du gardien, porte vitrée, tapis, plante, applique, banquette, affichage."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *


def imm_boites_modeste():
    debut()
    x, y0, y1, z0, z1 = .95, -.10, .175, .56, 1.42
    for s in (-1, 1):
        a, b = sorted((s * .90, s * .85))
        bloc(a, b, .08, .13, 0, z0, 'metal_fonce', 'ud')
        bloc(a - .03, b + .03, .02, .17, 0, .02, 'metal_fonce', 'd')
    bloc(-x, x, y0, y1, z0, z1, 'metal', '')
    q = face(-x, x, y0, y1, z0, z1, 'f')
    n, m, ouverte, vide = 6, 3, (4, 1), (1, 0)
    for i in range(n):
        for j in range(m):
            u0, u1, v0, v1 = .012 + i * .976 / n + .006, .012 + (i + 1) * .976 / n - .006, .02 + j * .96 / m + .018, .02 + (j + 1) * .96 / m - .018
            if (i, j) in (ouverte, vide):
                plaque(q, u0, u1, v0, v1, 'noir', .003)
                decal(q, [(u0 + .02, v0), (u1 - .03, v0), (u1 - .02, v0 + .12), (u0 + .03, v0 + .15)], 'blanc', .005)
                if (i, j) == ouverte:
                    xa, za, zb = -x + 2 * x * u0, z0 + (z1 - z0) * v0, z0 + (z1 - z0) * v1
                    bloc(xa, xa + .018, y0 - .075, y0, za, zb, 'crepi_bleu', 'b')
                continue
            plaque(q, u0, u1, v0, v1, 'acier' if (i * 5 + j * 3) % 7 else 'crepi_bleu', .006)
            du = u1 - u0
            plaque(q, u0 + du * .18, u1 - du * .18, v1 - .075, v1 - .045, 'noir', .010)
            plaque(q, u0 + du * .18, u1 - du * .42, v0 + .05, v0 + .105, 'blanc', .010)
    # Tag, journaux oubliés dessus, carton de réclames dessous.
    decal(q, [(.52, .30), (.60, .72), (.62, .70), (.56, .34), (.70, .58), (.71, .54)], 'neon_rose', .014)
    pile(-.55, .04, z1, ('blanc_sale', 'jaune', 'blanc'), .26, .20, .026, 9)
    bloc(-.35, .20, -.12, .16, 0, .24, 'bois_clair', 'du')
    garde(clan.mesh('dedans', [(-.33, -.10, .19), (.18, -.10, .19), (.18, .14, .19), (-.33, .14, .19)], [(0, 1, 2, 3)], 'bois_fonce'))
    pile(-.10, .02, .19, ('rouge', 'blanc', 'jaune'), .30, .20, .02, 12)
    livrer('imm_boites_modeste')


def imm_boites_ancien():
    debut()
    x, y0, y1 = .92, -.11, .175
    bloc(-.95, .95, y0 - .045, y1, 0, .12, 'bois_fonce', 'd')
    bloc(-x, x, y0, y1, .12, .52, 'bois', 'ud')
    bas = face(-x, x, y0, y1, .12, .52, 'f')
    for i in range(3):
        plaque(bas, .03 + i * .32, .33 + i * .32, .14, .86, 'bois_clair', .006)
        plaque(bas, .175 + i * .32, .185 + i * .32, .42, .62, 'laiton', .014)
    # Tablette pour les colis.
    bloc(-.95, .95, y0 - .06, y1, .52, .57, 'bois_fonce', '')
    bloc(-x, x, y0 + .03, y1, .57, 1.52, 'bois', 'ud')
    q = face(-x, x, y0 + .03, y1, .57, 1.52, 'f')
    for i in range(5):
        for j in range(3):
            u0, u1, v0, v1 = .02 + i * .192 + .008, .02 + (i + 1) * .192 - .008, .03 + j * .315 + .015, .03 + (j + 1) * .315 - .015
            du = u1 - u0
            plaque(q, u0, u1, v0, v1, 'bois_clair', .006)
            plaque(q, u0 + du * .16, u1 - du * .16, v1 - .095, v1 - .055, 'noir', .012)
            plaque(q, u0 + du * .16, u1 - du * .16, v1 - .055, v1 - .030, 'laiton', .012)
            plaque(q, u0 + du * .34, u1 - du * .34, v0 + .05, v0 + .105, 'laiton', .012)
    # Corniche et fronton.
    anneaux([[(-x, y0 + .03, 1.52), (x, y0 + .03, 1.52), (x, y1, 1.52), (-x, y1, 1.52)], [(-.95, y0 - .03, 1.60), (.95, y0 - .03, 1.60), (.95, y1, 1.60), (-.95, y1, 1.60)]], 'bois_fonce')
    garde(clan.mesh('fronton', [(-.40, y0 + .02, 1.60), (.40, y0 + .02, 1.60), (0, y0 + .02, 1.70), (-.40, y0 + .07, 1.60), (.40, y0 + .07, 1.60), (0, y0 + .07, 1.70)],
                    [(0, 1, 2), (4, 3, 5), (1, 4, 5, 2), (3, 0, 2, 5)], 'laiton'))
    # Un colis et du courrier en attente.
    tourne(bloc(.42, .72, -.15, .02, .57, .74, 'tissu_beige', 'd'), (.57, -.06, 0), 'Z', 8)
    tourne(bloc(.55, .59, -.152, .022, .57, .744, 'rouge', 'd'), (.57, -.06, 0), 'Z', 8)
    pile(-.60, -.07, .57, ('blanc', 'blanc_sale'), .22, .12, .018, 8)
    livrer('imm_boites_ancien')


def imm_boites_luxe():
    debut()
    x, y0, y1 = .95, -.12, .20
    # Cadre de marbre, coffre laqué en retrait.
    bloc(-x, x, y0 - .06, y1, 0, .14, 'gris', 'd')
    for s in (-1, 1):
        a, b = sorted((s * .95, s * .80))
        bloc(a, b, y0 - .06, y1, .14, 1.66, 'blanc_sale', 'ud')
        plaque(face(a, b, y0 - .06, y1, .14, 1.66, 'f'), .44, .56, .03, .97, 'laiton', .006)
    bloc(-x, x, y0 - .08, y1, 1.66, 1.80, 'blanc_sale', '')
    plaque(face(-x, x, y0 - .08, y1, 1.66, 1.80, 'f'), .0, 1, .12, .26, 'laiton', .005)
    bloc(-.80, .80, y0, y1, .14, .50, 'gris_nuit', 'udlrb')
    bloc(-.80, .80, y0 - .05, y1, .50, .55, 'blanc_sale', 'lrb')
    bloc(-.80, .80, y0 + .06, y1, .55, 1.66, 'gris_nuit', 'udlr')
    q = face(-.80, .80, y0 + .06, y1, .55, 1.66, 'f')
    for i in range(5):
        for j in range(3):
            u0, u1, v0, v1 = .015 + i * .194 + .007, .015 + (i + 1) * .194 - .007, .03 + j * .285 + .012, .03 + (j + 1) * .285 - .012
            du = u1 - u0
            plaque(q, u0, u1, v0, v1, 'petrole', .006)
            plaque(q, u0 + du * .15, u1 - du * .15, v1 - .070, v1 - .045, 'laiton', .012)
            plaque(q, u0 + du * .40, u1 - du * .40, v0 + .06, v0 + .10, 'laiton', .012)
    plaque(q, .03, .97, .91, .965, 'fenetre_chaude', .008, neon=True)
    bas = face(-.80, .80, y0, y1, .14, .50, 'f')
    for i in (1, 2):
        plaque(bas, i / 3 - .003, i / 3 + .003, .06, .94, 'laiton', .006)
    # Vase et bouquet sur la tablette du haut.
    bandes([ovale(.62, .06, .045, .045, 1.80 - .001, 6), ovale(.62, .06, .06, .06, 1.80 + .0, 6)], 'laiton')
    bandes([ovale(-.60, -.10, .035, .035, .55, 6), ovale(-.60, -.10, .055, .055, .64, 6), ovale(-.60, -.10, .030, .030, .72, 6)], 'laiton', 'noir')
    for i, c in enumerate(('blanc', 'rose', 'blanc', 'rose', 'blanc')):
        a = i * 2.4
        px, py, pz = -.60 + .075 * math.cos(a), -.10 + .06 * math.sin(a), .80 + .03 * (i % 3)
        anneaux([[(px + r * dx, py + r * dy, pz + dz) for dx, dy in ((1, 0), (0, 1), (-1, 0), (0, -1))] for r, dz in ((.015, -.035), (.042, 0), (.012, .035))], c)
    for a in (.6, 2.7, 4.8):
        feuille((-.60, -.10, .72), (-.60 + .06 * math.cos(a), -.10 + .05 * math.sin(a), .80), (-.60 + .13 * math.cos(a), -.10 + .08 * math.sin(a), .79), .05, 'vert', creux=.01)
    livrer('imm_boites_luxe', [('neon', (0, y0, 1.58))])


def _gaine():
    """Gaine : deux piliers et un linteau devant, encadrement d'acier. Rend la demi-largeur du passage et sa hauteur."""
    w, h, y = .55, 2.06, -.88
    for s in (-1, 1):
        a, b = sorted((s * 1.0, s * w))
        bloc(a, b, -1.0, y, 0, 2.4, 'pierre', 'd')
        a, b = sorted((s * (w + .10), s * w))
        plaque(face(a, b, -1.0, y, 0, h, 'f'), 0, 1, 0, 1, 'metal_fonce', .012)
    bloc(-w, w, -1.0, y, h, 2.4, 'pierre', 'lr')
    f = face(-1.0, 1.0, -1.0, y, 0, 2.4, 'f')
    plaque(f, (1 - w - .10) / 2, (1 + w + .10) / 2, h / 2.4, (h + .10) / 2.4, 'metal_fonce', .012)
    for a, b in ((0, (1 - w - .10) / 2), ((1 + w + .10) / 2, 1)):
        plaque(f, a, b, 0, .06, 'gris_fonce', .008)
    # Afficheur d'étage et bouton d'appel.
    plaque(f, .40, .60, .925, .975, 'noir', .010)
    decal(f, [(.515, .935), (.545, .935), (.53, .965)], 'neon_orange', .016, neon=True)
    plaque(f, .455, .485, .935, .965, 'neon_orange', .016, neon=True)
    plaque(f, .865, .925, .42, .54, 'laiton', .010)
    plaque(f, .882, .908, .49, .52, 'fenetre_chaude', .018, neon=True)
    plaque(f, .882, .908, .44, .47, 'gris_nuit', .018)
    return w, h


def _murs(dedans=None):
    for s in (-1, 1):
        a, b = sorted((s * 1.0, s * .90))
        bloc(a, b, -.88, 1.0, 0, 2.4, 'pierre', 'df')
        # Bord des murs coupés : même gris que les cloisons du jeu.
        plaque(face(a, b, -1.0, 1.0, 0, 2.4, 'u'), 0, 1, 0, 1, 'gris_nuit', .003)
    bloc(-.90, .90, .90, 1.0, 0, 2.4, 'pierre', 'dlr')
    plaque(face(-.90, .90, .90, 1.0, 0, 2.4, 'u'), 0, 1, 0, 1, 'gris_nuit', .003)
    plaque(face(-.90, .90, -1.0, -.88, 0, 2.4, 'u'), 0, 1, 0, 1, 'gris_nuit', .003)


def imm_ascenseur_ferme():
    debut()
    w, h = _gaine()
    _murs()
    for s in (-1, 1):
        a, b = sorted((s * .008, s * w))
        bloc(a, b, -.95, -.90, 0, h, 'acier', 'udb')
        q = face(a, b, -.95, -.90, 0, h, 'f')
        plaque(q, .12, .88, .06, .94, 'metal', .005)
        plaque(q, .12, .88, .47, .50, 'laiton', .010)
    bloc(-.008, .008, -.93, -.91, 0, h, 'noir', 'udlrb')
    bloc(-w, w, -.99, -.90, 0, .015, 'laiton', 'db')
    # Haut de gaine : machinerie au fond du puits, treuil et câbles.
    garde(clan.mesh('puits', [(-.90, -.88, 1.95), (.90, -.88, 1.95), (.90, .90, 1.95), (-.90, .90, 1.95)], [(0, 1, 2, 3)], 'gris_fonce'))
    plaque(face(-w, w, -1.0, -.88, 1.95, h, 'b'), 0, 1, 0, 1, 'pierre', 0)
    for s in (-1, 1):
        bloc(*sorted((s * .55, s * .47)), -.80, .82, 1.95, 2.05, 'metal_fonce', 'd')
    tour([(-.40, .24), (-.34, .24), (-.34, .17), (.10, .17), (.10, .24), (.16, .24)], 10, 'laiton', x=0, z=2.13, axe='x')
    bloc(.20, .46, -.20, .20, 2.0, 2.33, 'crepi_vert', 'd')
    plaque(face(.20, .46, -.20, .20, 2.0, 2.33, 'u'), .2, .8, .2, .8, 'metal_fonce', .005)
    for x in (-.27, -.12, .03):
        tige((x, .165, 2.13), (x, .165, 1.95), .025, 'gris_clair')
    livrer('imm_ascenseur_ferme', [('neon', (0, -1.0, 2.28))])


def imm_ascenseur_ouvert():
    debut()
    w, h = _gaine()
    _murs()
    # Vantaux rentrés, seuil de laiton.
    for s in (-1, 1):
        a, b = sorted((s * w, s * (w - .11)))
        bloc(a, b, -.95, -.90, 0, h, 'acier', 'ud')
    bloc(-w, w, -1.0, -.88, 0, .02, 'laiton', 'db')
    # Cabine : sol en damier, boiseries, miroir, main courante, bandeau lumineux.
    c = .84
    garde(clan.mesh('sol', [(-.90, -.88, .02), (.90, -.88, .02), (.90, .90, .02), (-.90, .90, .02)], [(0, 1, 2, 3)], 'pierre'))
    s0 = face(-c, c, -.82, c, 0, .02, 'u')
    for i in range(4):
        for j in range(4):
            if (i + j) % 2:
                plaque(s0, i / 4, (i + 1) / 4, j / 4, (j + 1) / 4, 'rouge_fonce', .006)
    # Faces intérieures, tournées vers la cabine.
    murs = {'fond': ((-c, c, 0), (c, c, 0), (c, c, 2.36), (-c, c, 2.36)), 'gauche': ((-c, -.86, 0), (-c, c, 0), (-c, c, 2.36), (-c, -.86, 2.36)), 'droite': ((c, c, 0), (c, -.86, 0), (c, -.86, 2.36), (c, c, 2.36))}
    for n, q in murs.items():
        plaque(q, 0, 1, 0, 1, 'bois', 0)
        plaque(q, 0, 1, 0, .06, 'laiton', .008)
        plaque(q, .06, .94, .10, .36, 'bois_clair', .008)
        plaque(q, .06, .94, .44, .90, 'verre_clair' if n == 'fond' else 'bois_clair', .008)
        plaque(q, .03, .97, .935, .985, 'fenetre_chaude', .012, neon=True)
    reflets(murs['fond'], [(.16, .46, .88, .07, .16), (.28, .46, .88, .025, .16), (.62, .46, .88, .05, .16)], off=.014)
    barre((-.74, .78, .93), (.74, .78, .93), .045, .045, 'laiton')
    for s in (-1, 1):
        a, b = sorted((s * .90, s * c))
        garde(clan.mesh('chant', [(a, -.86, 2.36), (b, -.86, 2.36), (b, .90, 2.36), (a, .90, 2.36)], [(0, 1, 2, 3)], 'gris_nuit'))
    garde(clan.mesh('chant', [(-c, c, 2.36), (c, c, 2.36), (c, .90, 2.36), (-c, .90, 2.36)], [(0, 1, 2, 3)], 'gris_nuit'))
    # Boutons d'étage.
    q = murs['droite']
    plaque(q, .70, .84, .46, .74, 'laiton', .014)
    for i in range(2):
        for j in range(4):
            plaque(q, .725 + i * .055, .755 + i * .055, .49 + j * .058, .52 + j * .058, 'neon_orange' if (i, j) == (0, 2) else 'blanc', .020, neon=(i, j) == (0, 2))
    livrer('imm_ascenseur_ouvert', [('neon', (0, 0, 2.2))])


def _boule(x, y, z, r=.10):
    tour([(z, r * .5), (z + .03, r * .5)], 6, 'laiton', x=x, z=y, axe='z')
    tour([(z + .03, r * .45), (z + .03 + r * .55, r), (z + .03 + r * 1.3, r * .92), (z + .03 + r * 1.9, r * .35)], 8, 'fenetre_chaude', x=x, z=y, axe='z', neon=True)


def _rampe_volee(x, y0, y1, h, n, haut, main='laiton', fer='metal_fonce', un_sur=1):
    """Garde-corps qui suit une volée : un barreau par marche, main courante en pente."""
    d, r = (y1 - y0) / n, h / n
    for i in range(0, n, un_sur):
        y = y0 + (i + .5) * d
        tige((x, y, (i + 1) * r), (x, y, (i + .5) * r + r / 2 + haut - .04), .028, fer)
    barre((x, y0 + .02, r + haut - .03), (x, y1 - .02, h + haut - .03), .06, .05, main)


def imm_escalier_monte():
    debut()
    n, h, y0, y1 = 9, 1.56, -.74, 1.0
    volee(-.86, .86, y0, y1, h, n, 'pierre', 'blanc_sale', 'rouge_fonce')
    # Première marche élargie, limons, garde-corps.
    bloc(-1.0, 1.0, -1.0, y0 + .10, 0, .10, 'blanc_sale', 'd')
    plaque(face(-1.0, 1.0, -1.0, y0, 0, .10, 'u'), .22, .78, .18, 1, 'rouge_fonce', .006)
    for s in (-1, 1):
        x = s * .93
        profil([(-y0 + .02, 0), (-y0 + .02, .26), (-y1, h + .10), (-y1, 0)], .07, 'blanc_sale', x=x)
        _rampe_volee(x, y0 + .06, y1, h + .02, n, .80)
        bloc(x - .07, x + .07, y0 - .16, y0 - .02, .10, 1.06, 'bois_fonce', 'd')
        bloc(x - .07, x + .07, y0 - .16, y0 - .02, 1.06, 1.10, 'laiton', 'd')
        _boule(x, y0 - .09, 1.10, .07)
    fleche(0, -.86, .112, .20, .34, 'laiton')
    livrer('imm_escalier_monte', [('neon', (0, y0 - .09, 1.2))])


def imm_escalier_descend():
    debut()
    x, y0, y1 = .86, -.80, .92
    descente(-x, x, y0, y1)
    # Bordure de pierre et garde-corps sur trois côtés, passage libre devant.
    for s in (-1, 1):
        a, b = sorted((s * x, s * 1.0))
        bloc(a, b, -1.0, 1.0, 0, .10, 'blanc_sale', 'd')
        garde_corps((s * .93, -.90), (s * .93, .94), .10, .90, 'metal_fonce', 8, 'laiton', .03, (.12,))
        bloc(s * .93 - .05, s * .93 + .05, -.97, -.87, .10, 1.05, 'bois_fonce', 'd')
        bloc(s * .93 - .06, s * .93 + .06, -.98, -.86, 1.05, 1.10, 'laiton', 'd')
        # Main courante basse qui plonge avec les marches.
        barre((s * .80, y0 + .05, .62), (s * .66, y1 - .05, .06), .045, .045, 'laiton')
    bloc(-x, x, .92, 1.0, 0, .10, 'blanc_sale', 'dlr')
    garde_corps((-.93, .95), (.93, .95), .10, .90, 'metal_fonce', 9, 'laiton', .03, (.12,))
    # Seuil et flèche vers le bas.
    bloc(-x, x, -1.0, y0, 0, .02, 'pierre', 'dlrb')
    fleche(0, -.60, .03, .34, .40, 'laiton')
    livrer('imm_escalier_descend')


def imm_escalier_palier():
    debut()
    n, h, y0, y1 = 9, 1.56, -.80, 1.0
    # Gauche : la volée qui monte. Droite : la trémie qui descend.
    volee(-.90, -.09, y0, y1, h, n, 'pierre', 'blanc_sale')
    bloc(-1.0, 1.0, -1.0, y0, 0, .02, 'pierre', 'd')
    profil([(-y0, 0), (-y0, .22), (-y1, h + .06), (-y1, 0)], .05, 'blanc_sale', x=-.95)
    _rampe_volee(-.95, y0 + .02, y1, h, n, .82, un_sur=2)
    descente(.09, .90, y0, .92, .022)
    # Limon et garde-corps du milieu, qui suit la montée.
    profil([(-y0, 0), (-y0, .22), (-y1, h + .06), (-y1, 0)], .06, 'blanc_sale', x=-.03)
    _rampe_volee(-.03, y0 + .02, y1, h, n, .82)
    for x in (-.95, -.03):
        bloc(x - .05, x + .05, y0 - .12, y0 - .02, .02, 1.02, 'bois_fonce', 'd')
        bloc(x - .06, x + .06, y0 - .13, y0 - .01, 1.02, 1.07, 'laiton', 'd')
    bloc(.90, 1.0, y0, 1.0, .02, .10, 'blanc_sale', 'd')
    bloc(.03, .90, .92, 1.0, .02, .10, 'blanc_sale', 'dr')
    garde_corps((.95, y0 + .02), (.95, .95), .10, .90, 'metal_fonce', 7, 'laiton', .03, ())
    garde_corps((.06, .95), (.95, .95), .10, .90, 'metal_fonce', 5, 'laiton', .03, ())
    bloc(.90, 1.0, y0 - .12, y0 - .02, .02, 1.02, 'bois_fonce', 'd')
    bloc(.89, 1.0, y0 - .13, y0 - .01, 1.02, 1.07, 'laiton', 'd')
    barre((.84, y0 + .10, .62), (.76, .84, .06), .04, .04, 'laiton')
    # Flèches : claire vers le haut, laiton vers le bas.
    fleche(-.495, -.90, .032, .18, .32, 'laiton')
    fleche(.495, y0 + .03, .034, .34, .34, 'laiton')
    livrer('imm_escalier_palier')


def imm_comptoir_gardien():
    debut()
    x, h = .92, 1.04
    # Corps en L : façade de bois, soubassement et filet de laiton, tablette de marbre.
    bloc(-x, x, -.42, -.10, 0, h, 'bois', 'ud')
    bloc(-x, -x + .30, -.10, .44, 0, .74, 'bois', 'udf')
    q = face(-x, x, -.42, -.10, 0, h, 'f')
    plaque(q, 0, 1, 0, .10, 'gris_nuit', .008)
    plaque(q, 0, 1, .10, .125, 'laiton', .010)
    for i in range(4):
        plaque(q, .03 + i * .24, .25 + i * .24, .20, .90, 'bois_clair', .006)
        plaque(q, .06 + i * .24, .22 + i * .24, .27, .83, 'bois', .010)
    bloc(-.95, .95, -.475, -.08, h, h + .05, 'blanc_sale', '')
    bloc(-.95, -x + .32, -.08, .47, .74, .78, 'blanc_sale', '')
    z = h + .05
    # Petit écran de surveillance, de biais : quatre images, visibles du gardien et du dessus.
    def ecran():
        bloc(-.09, .09, -.05, .07, 0, .02, 'gris_nuit', 'd')
        bloc(-.20, .20, -.02, .03, .03, .20, 'gris_nuit', '')
        q = face(-.20, .20, -.02, .03, .03, .20, 'b')
        plaque(q, .04, .96, .06, .94, 'noir', .003)
        for i in range(2):
            for j in range(2):
                plaque(q, .07 + i * .45, .48 + i * .45, .10 + j * .42, .48 + j * .42, 'ecran', .006, neon=True)
        plaque(face(-.20, .20, -.02, .03, .03, .20, 'f'), .3, .7, .4, .6, 'gris_fonce', .003)
    groupe(ecran, -.08, -.24, -62, z)
    # Lampe, sonnette, registre, courrier.
    tour([(z, .06), (z + .02, .055)], 7, 'laiton', x=-.70, z=-.24, axe='z')
    tige((-.70, -.24, z + .02), (-.70, -.24, z + .13), .022, 'laiton')
    bandes([ovale(-.70, -.24, .115, .085, z + .11, 7), ovale(-.70, -.24, .055, .045, z + .21, 7)], 'neon_vert', 'laiton', neon=True)
    tour([(z, .05), (z + .012, .05), (z + .04, .026)], 7, 'laiton', x=-.32, z=-.36, axe='z')
    t = face(-.95, .95, -.475, -.08, 0, z, 'u')
    plaque(t, .74, .90, .16, .76, 'rouge_fonce', .006)
    plaque(t, .75, .817, .22, .70, 'blanc', .012)
    plaque(t, .823, .89, .22, .70, 'blanc', .012)
    # Côté gardien : tableau de clés, tasse, chaise.
    k = face(-.10, x, -.12, -.10, .50, h - .06, 'b')
    plaque(k, .10, .90, .1, .95, 'bois_fonce', .006)
    for i in range(5):
        plaque(k, .17 + i * .15, .20 + i * .15, .30, .70, 'laiton', .012)
    tasse(-.80, .10, .78, 'blanc', .08, .034)
    pile(-.78, .32, .78, ('bleu', 'tissu_beige'), .20, .24, .025)
    def chaise_gardien():
        tour([(0, .20), (.03, .18)], 5, 'metal_fonce', axe='z')
        tige((0, 0, .03), (0, 0, .46), .05, 'metal_fonce')
        bloc(-.20, .20, -.18, .18, .46, .53, 'cuir', '')
        bloc(-.18, .18, .15, .20, .60, 1.0, 'cuir', '')
        tige((0, .17, .50), (0, .17, .62), .05, 'metal_fonce')
    groupe(chaise_gardien, .32, .27, 180 + 180)
    livrer('imm_comptoir_gardien', [('neon', (-.08, -.24, z + .12))])


def imm_porte_hall():
    debut()
    w, h, e = .42, 2.10, .028
    # Battant : cadre de fer, vitre à reflets, ferronnerie, plaque de pied, longue poignée.
    for a, b in ((-w, -w + .09), (w - .09, w)):
        bloc(a, b, -e, e, .012, h, 'gris_nuit', '')
    for z0, z1 in ((.012, .32), (.98, 1.06), (h - .09, h)):
        bloc(-w + .09, w - .09, -e, e, z0, z1, 'gris_nuit', 'lr')
    for c in 'fb':
        plaque(face(-w, w, -e, e, .012, .32, c), .08, .92, .15, .88, 'laiton', .006)
        for z0, z1 in ((.32, .98), (1.06, h - .09)):
            q = face(-w + .09, w - .09, -.006, .006, z0, z1, c)
            plaque(q, 0, 1, 0, 1, 'verre_clair', 0)
            reflets(q, [(.10, .02, .98, .14, .22), (.34, .02, .98, .05, .22)], 'fenetre_froide', .003)
            # Volutes droites : losange et barreaux.
            for u in (.25, .75):
                plaque(q, u - .018, u + .018, 0, 1, 'gris_nuit', .014)
            m = (z1 - z0) / (2 * w - .18)
            for s in (-1, 1):
                decal(q, [(.5 - .03, .5 + s * .30), (.5 - .28, .5), (.5 - .22, .5), (.5 + .0, .5 + s * .26)][::s], 'laiton', .016)
                decal(q, [(.5 + .03, .5 + s * .30), (.5 + .0, .5 + s * .26), (.5 + .22, .5), (.5 + .28, .5)][::s], 'laiton', .016)
        s = -1 if c == 'f' else 1
        tige((w - .045, s * .075, .80), (w - .045, s * .075, 1.45), .032, 'laiton')
        for z in (.84, 1.41):
            tige((w - .045, 0, z), (w - .045, s * .075, z), .024, 'laiton')
    battant((-w, 0, 0))
    # Cadre de pierre et imposte.
    for s in (-1, 1):
        a, b = sorted((s * .50, s * (w + .005)))
        bloc(a, b, -.12, .12, 0, 2.2, 'blanc_sale', 'd')
    bloc(-w - .005, w + .005, -.12, .12, h + .005, 2.2, 'blanc_sale', 'lr')
    bloc(-w, w, -.10, .10, 0, .012, 'laiton', 'd')
    livrer('imm_porte_hall')


def imm_tapis_hall():
    debut()
    c = lambda d, z: [(-.80 + d, -1.84 + d, z), (.80 - d, -1.84 + d, z), (.80 - d, 1.84 - d, z), (-.80 + d, 1.84 - d, z)]
    bandes([c(0, 0), c(.12, .012)], 'bleu_fonce')
    bandes([c(.12, .012), c(.18, .012)], 'laiton')
    bandes([c(.18, .012), c(.24, .012)], 'bleu_fonce')
    bandes([c(.24, .012), c(.27, .012)], 'laiton', 'petrole')
    # Trois médaillons.
    for y in (-1.02, 0, 1.02):
        garde(clan.mesh('medaillon', [(0, y - .42, .016), (.36, y, .016), (0, y + .42, .016), (-.36, y, .016)], [(0, 1, 2, 3)], 'laiton'))
        garde(clan.mesh('medaillon', [(0, y - .33, .020), (.28, y, .020), (0, y + .33, .020), (-.28, y, .020)], [(0, 1, 2, 3)], 'bleu_fonce'))
    # Franges aux deux bouts.
    for s in (-1, 1):
        a, b = sorted((s * 1.84, s * 1.90))
        garde(clan.mesh('frange', [(-.78, a, .004), (.78, a, .004), (.78, b, .004), (-.78, b, .004)], [(0, 1, 2, 3)], 'pierre'))
    livrer('imm_tapis_hall')


def imm_grande_plante():
    debut()
    # Pot clair cerclé de laiton, terre, stipe, dix palmes retombantes et trois jeunes.
    bandes([ovale(0, 0, .22, .22, 0), ovale(0, 0, .30, .30, .44), ovale(0, 0, .32, .32, .44), ovale(0, 0, .32, .32, .52), ovale(0, 0, .27, .27, .52), ovale(0, 0, .26, .26, .47)], 'blanc_sale', 'bois_fonce')
    bandes([ovale(0, 0, .256, .256, .18), ovale(0, 0, .268, .268, .24)], 'laiton')
    anneaux([ovale(0, 0, .07, .07, .46, 6), ovale(.02, .01, .05, .05, .90, 6), ovale(-.01, .02, .06, .06, 1.38, 6)], 'bois', bouts=False)
    rnd = random.Random(7)
    lim = .49
    for e, (n, z, monte, bout, l, w) in enumerate(((7, 1.36, .22, -.34, .47, .17), (6, 1.40, .46, .10, .47, .17), (5, 1.42, .66, .52, .34, .15), (3, 1.42, .52, .88, .10, .12))):
        for i in range(n):
            a = 2 * math.pi * (i + e * .43) / n + rnd.uniform(-.15, .15)
            d = Vector((math.cos(a), math.sin(a), 0))
            c = Vector((-.01, .02, z))
            p1, p2 = c + d * l * .62 + Vector((0, 0, monte)), c + d * l + Vector((0, 0, bout + rnd.uniform(-.03, .03) * (e < 3)))
            feuille(c, p1, p2, w, ('vert_fonce', 'vert', 'vert')[(i + e) % 3], creux=.05)
    # Petites feuilles au pied.
    for i in range(5):
        a = 2 * math.pi * i / 5 + .3
        d = Vector((math.cos(a), math.sin(a), 0))
        feuille(d * .06 + Vector((0, 0, .48)), d * .22 + Vector((0, 0, .72)), d * .34 + Vector((0, 0, .62)), .10, 'vert', creux=.02)
    livrer('imm_grande_plante', libre=True)


def imm_applique():
    debut()
    # Platine, deux bras, deux abat-jour en cornet.
    anneaux([[(x * k, .10 - i * .025, .25 + z * k) for x, z in ((-.05, -.13), (.05, -.13), (.05, .13), (-.05, .13))] for i, k in ((0, 1), (1, .8))], 'laiton')
    for s in (-1, 1):
        x = s * .10
        barre((0, .08, .20), (x, -.02, .16), .022, .022, 'laiton')
        tour([(.14, .018), (.19, .032)], 6, 'laiton', x=x, z=-.02, axe='z')
        bandes([ovale(x, -.02, .030, .038, .19, 7), ovale(x, -.02, .060, .078, .50, 7)], 'fenetre_chaude', neon=True)
        garde(clan.mesh('dessus', ovale(x, -.02, .060, .078, .495, 7), [tuple(range(7))], 'phare', neon=True))
    tour([(0, .010), (.05, .028), (.11, .018)], 5, 'laiton', x=0, z=.06, axe='z')
    livrer('imm_applique', [('lumiere', (0, -.05, .4))], libre=True)


def imm_banc_hall():
    debut()
    for x in (-.78, .78):
        for y in (-.19, .19):
            barre((x, y, .20), (x * 1.06, y * 1.15, 0), .035, .035, 'laiton', bouts=False)
    bloc(-.88, .88, -.24, .24, .18, .24, 'bois_fonce', '')
    coussin(-.90, .90, -.26, .26, .24, .455, 'rouge_fonce', .06)
    # Capitons : pointes douces en damier, boutons de laiton.
    nx, ny = 8, 2
    x0, x1, y0, y1, z = -.83, .83, -.19, .19, .457
    v, f = [], []
    for i in range(nx):
        for j in range(ny):
            a, b = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            c, d = y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            k = len(v)
            v += [(a, c, z), (b, c, z), (b, d, z), (a, d, z), ((a + b) / 2, (c + d) / 2, .50)]
            f += [(k + m, k + (m + 1) % 4, k + 4) for m in range(4)]
    garde(clan.mesh('capiton', v, f, 'rouge_fonce'))
    for i in range(1, nx):
        x = x0 + (x1 - x0) * i / nx
        garde(clan.mesh('bouton', [(x - .018, 0, .475), (x, -.018, .475), (x + .018, 0, .475), (x, .018, .475)], [(0, 1, 2, 3)], 'laiton'))
    livrer('imm_banc_hall')


def imm_tableau_affichage():
    debut()
    # Cadre de métal, liège, avis punaisés, un plan, une annonce à languettes.
    def r(d, y):
        return [(-.60 + d, y, d), (.60 - d, y, d), (.60 - d, y, .95 - d), (-.60 + d, y, .95 - d)]
    v = r(0, .03) + r(.012, -.03) + r(.045, -.028) + r(.05, .0)
    garde(clan.mesh('cadre', v, [(k + i, k + (i + 1) % 4, k + 4 + (i + 1) % 4, k + 4 + i) for k in (0, 4, 8) for i in range(4)], 'bois_fonce'))
    q = face(-.55, .55, .0, 0, .05, .90, 'f')
    plaque(q, 0, 1, 0, 1, 'bois_clair', 0)
    for u, v0, w, h, p, c, traits in ((.05, .50, .24, .42, .02, 'blanc', 4), (.34, .58, .20, .34, -.02, 'jaune', 2), (.60, .46, .34, .46, 0, 'blanc_sale', 0), (.07, .08, .20, .34, -.03, 'rose', 2), (.62, .07, .16, .30, .02, 'fenetre_froide', 2)):
        decal(q, [(u, v0), (u + w, v0 + p), (u + w - p / 2, v0 + h + p), (u - p / 2, v0 + h)], c, .004)
        for i in range(traits):
            plaque(q, u + w * .15, u + w * (.85 - .2 * (i % 2)), v0 + h * (.72 - i * .17), v0 + h * (.77 - i * .17), 'gris', .008)
        plaque(q, u + w * .5 - .014, u + w * .5 + .014, v0 + h * .90, v0 + h * .90 + .035, 'rouge', .012)
    # Plan d'évacuation, bandeau rouge de l'avis, languettes découpées.
    plaque(q, .64, .90, .52, .78, 'crepi_vert', .008)
    plaque(q, .70, .73, .52, .78, 'blanc', .012)
    plaque(q, .64, .90, .62, .66, 'blanc', .012)
    plaque(q, .05, .285, .84, .885, 'rouge', .008)
    plaque(q, .34, .58, .20, .46, 'blanc', .004)
    plaque(q, .38, .54, .32, .42, 'petrole', .008)
    for i in range(5):
        if i != 3:
            plaque(q, .345 + i * .048, .385 + i * .048, .09, .20, 'blanc', .004)
    livrer('imm_tableau_affichage')


tout((imm_boites_modeste, imm_boites_ancien, imm_boites_luxe, imm_ascenseur_ferme, imm_ascenseur_ouvert, imm_escalier_monte, imm_escalier_descend, imm_escalier_palier,
          imm_comptoir_gardien, imm_porte_hall, imm_tapis_hall, imm_grande_plante, imm_applique, imm_banc_hall, imm_tableau_affichage))
