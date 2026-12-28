"""Lieux, 3 : banque, hôpital, accueil, vendeur de voitures. Guichet, porte du coffre, lit de soins, banque d'accueil, socle d'exposition."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *


def lieu_guichet():
    debut()
    # Comptoir de bois et de marbre, piliers, barreaux de laiton avec deux passages, fronton à pièces d'or.
    bloc(-1.5, 1.5, -.34, .30, 0, .98, 'bois', 'ud')
    q = face(-1.5, 1.5, -.34, .30, 0, .98, 'f')
    plaque(q, 0, 1, 0, .12, 'gris_nuit', .008)
    for i in range(4):
        plaque(q, .025 + i * .24, .235 + i * .24, .20, .90, 'vert_fonce', .006)
        for v in (.20, .885):
            plaque(q, .025 + i * .24, .235 + i * .24, v, v + .015, 'laiton', .010)
    bloc(-1.5, 1.5, -.5, .5, .98, 1.05, 'blanc_sale', '')
    for x in (-1.41, 0, 1.41):
        bloc(x - .09, x + .09, -.12, .10, 1.05, 1.74, 'bois', 'ud')
        plaque(face(x - .09, x + .09, -.12, .10, 1.05, 1.74, 'f'), .25, .75, .06, .94, 'bois_clair', .006)
    bloc(-1.5, 1.5, -.20, .18, 1.74, 2.0, 'bois_fonce', '')
    f = face(-1.5, 1.5, -.20, .18, 1.74, 2.0, 'f')
    plaque(f, 0, 1, .06, .16, 'laiton', .006)
    plaque(face(-1.5, 1.5, -.20, .18, 1.74, 2.0, 'u'), .01, .99, .08, .92, 'vert_fonce', .004)
    # Pièces d'or au fronton, visibles aussi du dessus.
    for x in (-.75, .75):
        decal(f, [((x + 1.5) / 3 + .040 * math.cos(i * math.pi / 5), .56 + .42 * math.sin(i * math.pi / 5)) for i in range(10)], 'neon_or', .010)
        decal(f, [((x + 1.5) / 3 + .022 * math.cos(i * math.pi / 5), .56 + .24 * math.sin(i * math.pi / 5)) for i in range(10)], 'laiton', .014)
        disque(x, -.01, .14, 2.0 - .004 + .010, 'neon_or', 10)
    for x0 in (-1.32, .09):
        # Barreaux, sauf au passage du milieu.
        for i in range(7):
            x = x0 + .06 + i * .185
            z = 1.38 if i in (2, 3, 4) else 1.05
            tige((x, 0, z), (x, 0, 1.74), .028, 'laiton')
        barre((x0 + .40, 0, 1.38), (x0 + .84, 0, 1.38), .035, .035, 'laiton')
        # Sous le passage : bac creux, billets.
        c = x0 + .615
        plaque(face(c - .20, c + .20, -.30, .10, 0, 1.05, 'u'), 0, 1, 0, 1, 'laiton', .004)
        plaque(face(c - .17, c + .17, -.27, .07, 0, 1.05, 'u'), 0, 1, 0, 1, 'noir', .008)
        bloc(c - .10, c + .10, -.18, -.06, 1.05, 1.11, 'vert', 'd')
        plaque(face(c - .10, c + .10, -.18, -.06, 1.05, 1.11, 'u'), .40, .60, 0, 1, 'blanc_sale', .004)
        # Lampe de banquier et registre côté employé.
        tige((x0 + .22, .28, 1.05), (x0 + .22, .28, 1.24), .03, 'laiton')
        bloc(x0 + .08, x0 + .36, .22, .34, 1.22, 1.29, 'vert', '', serre=.03)
        bloc(c + .16, c + .46, .16, .36, 1.05, 1.08, 'rouge_fonce', 'd')
    livrer('lieu_guichet')


def lieu_porte_coffre():
    debut()
    n, r, zc, y = 12, .86, 1.16, -.10
    def cercle(k, yy):
        return [(k * math.cos(2 * math.pi * (i + .5) / n), yy, zc + k * math.sin(2 * math.pi * (i + .5) / n)) for i in range(n)]
    # Battant rond et épais : couronne de laiton, volant, boulons, pênes sur la tranche.
    bandes([cercle(r * .93, .16), cercle(r * .93, y), cercle(r, y), cercle(r, y - .10), cercle(r * .90, y - .16)], 'acier')
    garde(clan.mesh('fond_porte', cercle(r * .93, .16), [tuple(reversed(range(n)))], 'metal_fonce'))
    bandes([cercle(r * .90, y - .16), cercle(r * .80, y - .16)], 'laiton')
    bandes([cercle(r * .80, y - .16), cercle(r * .74, y - .12)], 'metal_fonce', 'metal')
    for i in range(6):
        a = 2 * math.pi * i / 6 + .26
        x, z = .52 * math.cos(a), zc + .52 * math.sin(a)
        bloc(x - .04, x + .04, y - .16, y - .12, z - .04, z + .04, 'laiton', 'b')
    bandes([[(k * math.cos(2 * math.pi * i / 8), yy, zc + k * math.sin(2 * math.pi * i / 8)) for i in range(8)] for k, yy in ((.16, y - .12), (.12, y - .27))], 'laiton', 'laiton')
    for i in range(5):
        a = 2 * math.pi * i / 5 + math.pi / 2
        barre((0, y - .23, zc), (.36 * math.cos(a), y - .23, zc + .36 * math.sin(a)), .07, .06, 'laiton', vers=(0, 1, 0), bouts=False)
    battant((-r, y, 0))
    # Mur d'acier percé d'un rond, seuil, gonds ; fond noir derrière la porte.
    cote = []
    for i in range(n):
        a = 2 * math.pi * (i + .5) / n
        k = 1 / max(abs(math.cos(a)), abs(math.sin(a)) * 1.0)
        cote.append((max(-1.0, min(1.0, math.cos(a) * k)), max(0, min(2.4, zc + math.sin(a) * k * 1.24))))
    haut = [(x, -.12, z) for x, z in cote]
    trou = cercle(r * 1.03, -.12)
    v = haut + trou + cercle(r * .97, .30)
    f = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [(i + n, (i + 1) % n + n, (i + 1) % n + 2 * n, i + 2 * n) for i in range(n)]
    garde(clan.mesh('mur', v, f, 'gris_fonce'))
    garde(clan.mesh('noir', cercle(r * .97, .30), [tuple(range(n))], 'noir'))
    for s in (-1, 1):
        q = ((-1.0, .5, 0), (-1.0, -.12, 0), (-1.0, -.12, 2.4), (-1.0, .5, 2.4)) if s < 0 else ((1.0, -.12, 0), (1.0, .5, 0), (1.0, .5, 2.4), (1.0, -.12, 2.4))
        plaque(q, 0, 1, 0, 1, 'gris_fonce', 0)
    plaque(face(-1.0, 1.0, -.12, .5, 0, 2.4, 'b'), 0, 1, 0, 1, 'gris_fonce', 0)
    plaque(face(-1.0, 1.0, -.12, .5, 0, 2.4, 'u'), 0, 1, 0, 1, 'gris', 0)
    plaque(face(-1.0, 1.0, -.12, .5, 0, 2.4, 'u'), .05, .95, .30, .70, 'laiton', .004)
    for z in (.70, 1.50):
        bloc(-.99, -.86, -.26, -.12, z, z + .22, 'laiton', 'b')
    bloc(-.62, .62, -.5, -.12, 0, .06, 'metal', 'db')
    plaque(face(-.62, .62, -.5, -.12, 0, .06, 'u'), .04, .96, .12, .30, 'jaune', .004)
    livrer('lieu_porte_coffre')


def lieu_brancard():
    debut()
    # Lit de soins : roulettes, châssis blanc, dossier relevé, drap, couverture bleue, barrières, potence à fiche.
    for x in (-.36, .36):
        for y in (-.78, .72):
            tour([(x - .025, .065), (x + .025, .065)], 6, 'caoutchouc', x=y, z=.065, axe='x')
            tige((x, y, .10), (x, y, .36), .05, 'metal')
    bloc(-.42, .42, -.94, .92, .34, .44, 'gris_clair', '')
    coussin(-.44, .44, -.94, .30, .44, .62, 'blanc', .04)
    # Dossier relevé.
    d = coussin(-.44, .44, .28, .96, .44, .60, 'blanc', .04)
    tourne(d, (0, .28, .46), 'X', 22)
    oreiller(0, .66, .74, .60, .34, .12, 'fenetre_froide', 22)
    # Couverture : dessus, deux retombées, revers clair.
    bandes_x = [(-.462, .40), (-.462, .60), (-.42, .636), (.42, .636), (.462, .60), (.462, .40)]
    v = [(x, y, z) for y in (-.965, .06) for x, z in bandes_x]
    garde(clan.mesh('couverture', v, [(i, i + 1, i + 7, i + 6) for i in range(5)], 'bleu'))
    garde(clan.mesh('pied', [(-.462, -.965, .40), (.462, -.965, .40), (.42, -.965, .636), (-.42, -.965, .636)], [(0, 1, 2, 3)], 'bleu'))
    plaque(((-.42, -.06, .636), (.42, -.06, .636), (.42, .12, .636), (-.42, .12, .636)), 0, 1, 0, 1, 'blanc', .010)
    # Croix claire sur la couverture : on reconnaît l'hôpital d'en haut.
    for a, b, c, e in ((-.07, .07, -.66, -.24), (-.21, .21, -.52, -.38)):
        garde(clan.mesh('croix', [(a, c, .646), (b, c, .646), (b, e, .646), (a, e, .646)], [(0, 1, 2, 3)], 'blanc'))
    # Têtière, pied de lit, barrières.
    bloc(-.46, .46, .94, 1.0, .30, 1.0, 'petrole', 'd')
    bloc(-.46, .46, -1.0, -.965, .30, .74, 'petrole', 'd')
    plaque(face(-.46, .46, -1.0, -.965, .30, .74, 'f'), .32, .68, .28, .78, 'blanc', .006)
    for v0 in (.40, .54, .66):
        plaque(face(-.46, .46, -1.0, -.965, .30, .74, 'f'), .37, .60, v0, v0 + .05, 'gris', .010)
    for s in (-1, 1):
        x = s * .48
        for z in (.70, .84):
            tige((x, -.30, z), (x, .46, z), .03, 'acier')
        for y in (-.30, .08, .46):
            tige((x, y, .42), (x, y, .855), .03, 'acier')
    livrer('lieu_brancard')


def lieu_accueil():
    debut()
    # Banque claire à bouts ronds, bandeau bleu-vert lumineux, plan de travail bas derrière.
    def contour(x, a, b, z, n=5):
        """Demi-cercles aux deux bouts, dans le sens antihoraire."""
        r = (b - a) / 2
        c = (a + b) / 2
        out = []
        for k in range(n):
            t = -math.pi / 2 + math.pi * k / (n - 1)
            out.append((x - r + r * math.cos(t), c + r * math.sin(t), z))
        for k in range(n):
            t = math.pi / 2 + math.pi * k / (n - 1)
            out.append((-x + r + r * math.cos(t), c + r * math.sin(t), z))
        return out
    bandes([contour(1.40, -.42, .02, 0), contour(1.40, -.42, .02, .12)], 'gris_nuit')
    bandes([contour(1.44, -.46, .06, .12), contour(1.44, -.46, .06, 1.0)], 'blanc')
    bandes([contour(1.45, -.468, .068, .30), contour(1.45, -.468, .068, .62)], 'petrole')
    bandes([contour(1.455, -.472, .072, .64), contour(1.455, -.472, .072, .69)], 'ecran', neon=True)
    bandes([contour(1.5, -.5, .10, 1.0), contour(1.5, -.5, .10, 1.06)], 'bois_clair', 'bois_clair')
    # Bureau derrière, écran, clavier, siège.
    bloc(-1.20, 1.20, .06, .5, .70, .75, 'blanc_sale', '')
    for x in (-1.16, 1.12):
        bloc(x, x + .04, .10, .48, 0, .70, 'gris_clair', 'ud')
    def ecran():
        bloc(-.10, .10, -.05, .06, 0, .03, 'gris_nuit', 'd')
        bloc(-.24, .24, -.015, .02, .06, .36, 'gris_nuit', '')
        plaque(face(-.24, .24, -.015, .02, .06, .36, 'b'), .04, .96, .06, .94, 'ecran', .004, neon=True)
        plaque(face(-.24, .24, -.015, .02, .06, .36, 'f'), .35, .65, .40, .60, 'petrole', .004)
    groupe(ecran, -.45, .22, 16, .75)
    groupe(ecran, .55, .22, -16, .75)
    for x in (-.45, .55):
        plaque(face(x - .20, x + .20, .33, .46, 0, .75, 'u'), 0, 1, 0, 1, 'gris', .006)
    # Dessus : fleurs, sonnette, dépliants, gel et bocal.
    z = 1.062
    bandes([ovale(-1.08, -.20, .07, .07, z, 6), ovale(-1.08, -.20, .10, .10, z + .06, 6)], 'petrole', 'bois_fonce')
    for i, c in enumerate(('jaune', 'blanc', 'jaune', 'rose', 'blanc')):
        a = i * 2.4
        px, py = -1.08 + .075 * math.cos(a) * (i > 0), -.20 + .075 * math.sin(a) * (i > 0)
        garde(clan.mesh('fleur', [(px - .05, py, 1.165), (px, py - .05, 1.165), (px + .05, py, 1.165), (px, py + .05, 1.165), (px, py, 1.20)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], c))
    for a in (.8, 2.4, 4.0, 5.6):
        o = Vector((-1.08, -.20, z + .05))
        dd = Vector((math.cos(a), math.sin(a), 0))
        feuille(o, o + dd * .09 + Vector((0, 0, .05)), o + dd * .17 + Vector((0, 0, .02)), .07, 'vert', creux=.01)
    tour([(z, .06), (z + .012, .06), (z + .045, .03)], 7, 'laiton', x=.05, z=-.26, axe='z')
    for i, c in enumerate(('orange', 'bleu', 'vert')):
        bloc(.72 + i * .16, .84 + i * .16, -.30, -.12, z - .002, z + .03, c, 'd')
        plaque(face(.72 + i * .16, .84 + i * .16, -.30, -.12, z - .002, z + .03, 'u'), .15, .85, .55, .80, 'blanc', .004)
    livrer('lieu_accueil', [('neon', (0, -.47, .66))])


def lieu_podium_auto():
    debut()
    # Socle à coins coupés, liseré lumineux tout autour, damier discret, deux traces de roues, rampe devant.
    x, y, c = 2.0, 3.0, .45
    def r(k, z, a=0.0):
        X, Y = x - k, y - k
        return [(-X + c, -Y + a, z), (X - c, -Y + a, z), (X, -Y + c + a, z), (X, Y - c, z), (X - c, Y, z), (-X + c, Y, z), (-X, Y - c, z), (-X, -Y + c + a, z)]
    bandes([r(0, 0), r(0, .05)], 'gris_nuit')
    bandes([r(.0, .05), r(.02, .10)], 'fenetre_chaude', neon=True)
    bandes([r(.02, .10), r(.05, .15), r(.22, .15)], 'laiton')
    bandes([r(.22, .15), r(.26, .15)], 'noir', 'gris_fonce')
    # Rayons autour du centre : le dessus se lit de loin.
    for i in range(12):
        a, b = 2 * math.pi * i / 12, 2 * math.pi * (i + .5) / 12
        p = [(k * math.cos(t) * .60, k * math.sin(t), .154) for t, k in ((a, .9), (a, 2.45), (b, 2.45), (b, .9))]
        garde(clan.mesh('rayon', p, [(0, 1, 2, 3)], 'gris'))
    disque(0, 0, .52, .158, 'laiton', 14)
    disque(0, 0, .46, .162, 'gris_nuit', 14)
    # Rampe striée.
    for i in range(4):
        a = -1.2 + i * .62
        garde(clan.mesh('strie', [(a, -2.74, .156), (a + .38, -2.74, .156), (a + .38, -2.60, .156), (a, -2.60, .156)], [(0, 1, 2, 3)], 'jaune'))
    livrer('lieu_podium_auto', [('neon', (0, -3.0, .08))], libre=True)


tout((lieu_guichet, lieu_porte_coffre, lieu_brancard, lieu_accueil, lieu_podium_auto))
