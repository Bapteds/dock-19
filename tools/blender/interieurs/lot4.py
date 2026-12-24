"""Lot 4 (V4) : prison. Grille, porte de cellule, lits superposés, sanitaire, réfectoire, téléphone, guérite."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _civique import *

ACIER, CADRE = 'acier', 'crepi_bleu'


def grille_cellule():
    debut()
    # Huit barreaux au pas de 12,5 cm : les panneaux posés en ligne se raccordent.
    for i in range(8):
        barreau(-.4375 + i * .125, 0, .10, 2.12, .019, ACIER, 6)
    bloc(-.5, .5, -.06, .06, 0, .10, CADRE, 'd')
    bloc(-.5, .5, -.05, .05, 2.10, 2.20, CADRE, '')
    for z in (.80, 1.45):
        bloc(-.5, .5, -.03, .03, z, z + .05, CADRE, '')
    livrer('grille_cellule')


def porte_grille():
    debut()
    # Charnière à l'origine, battant vers +X.
    for x in (0, .89):
        bloc(x, x + .06, -.03, .03, 0, 2.20, CADRE, 'd')
    for z, e in ((0, .10), (2.12, .08), (1.45, .05)):
        bloc(.06, .89, -.03, .03, z, z + e, CADRE, 'lr')
    for i in range(6):
        barreau(.06 + .83 * (i + .5) / 6, 0, .10, 2.12, .018, ACIER, 5)
    # Serrure à gros boîtier, poignées des deux côtés, passe-plat.
    bloc(.66, .90, -.045, .045, .92, 1.16, 'metal_fonce', '')
    for s, y in (('f', -.045), ('b', .045)):
        q = face(.66, .90, -.045, .045, .92, 1.16, s)
        u = (.60, .76) if s == 'f' else (.24, .40)
        plaque(q, *u, .30, .72, 'laiton', .004)
    for y0, y1 in ((-.06, -.045), (.045, .06)):
        bloc(.70, .73, y0, y1, .96, 1.12, ACIER, '')
    bloc(.06, .66, -.035, .035, .98, 1.02, CADRE, 'lr')
    livrer('porte_grille', cale=False)


def lit_superpose():
    debut()
    x, y = .475, .975
    for a in (-1, 1):
        for b in (-1, 1):
            bloc(*sorted((a * x, a * (x - .05))), *sorted((b * y, b * (y - .05))), 0, 1.75, CADRE, 'd')
    for z, couv, pli in ((.34, 'crepi_vert', 'gris_clair'), (1.22, 'tissu_kaki', 'gris_clair')):
        bloc(-.455, .455, -.95, .95, z, z + .07, 'metal_fonce', '')
        coussin(-.42, .42, -.92, .92, z + .07, z + .19, 'blanc_sale', .03)
        coussin(-.435, .435, -.925, .28, z + .072, z + .215, couv, .03)
        plaque(face(-.41, .41, .10, .25, 0, z + .215, 'u'), 0, 1, 0, 1, pli, .003)
        oreiller(0, .70, z + .185, .62, .34, .10, 'blanc', 0, 4 if z < 1 else -6)
    # Tête et pied : barres ; échelle entre les montants du pied.
    for z in (.62, 1.68):
        bloc(-.43, .43, .935, .965, z, z + .035, CADRE, 'lrd')
    for z in (.62, .90, 1.68):
        bloc(-.43, .43, -.965, -.935, z, z + .035, ACIER, 'lr')
    # Garde-corps du lit du haut, côté tête.
    for s in (-1, 1):
        bloc(*sorted((s * .465, s * .44)), .05, .93, 1.58, 1.615, CADRE, 'b')
        bloc(*sorted((s * .465, s * .44)), .05, .085, 1.29, 1.58, CADRE, 'ud')
    livrer('lit_superpose')


def sanitaire_cellule():
    debut()
    # Meuble du fond d'un seul bloc, vasque creusée dessus, cuvette en avant.
    x0, x1, y0, y1, h = -.45, .45, .06, .40, .82
    bloc(x0, x1, y0, y1, 0, h, 'metal', 'ud')
    a0, a1, b0, b1 = -.30, .30, .11, .33
    cadre(x0, x1, y0, y1, a0, a1, b0, b1, h, ACIER)
    bac(a0, a1, b0, b1, h - .13, h, ACIER, 'metal_fonce', .05)
    disque(0, .22, .025, h - .127, 'noir', 6)
    bloc(x0, x1, .355, y1, h, 1.10, ACIER, 'd')
    q = face(x0, x1, .355, y1, h, 1.10, 'f')
    plaque(q, .06, .94, .34, .90, 'metal', .003)
    # Robinet poussoir et bec.
    bloc(-.03, .03, .20, .355, .94, .97, 'blanc_sale', 'b')
    bloc(-.02, .02, .20, .24, .90, .94, 'blanc_sale', 'u')
    rond(.16, .955, .028, .345, 'rouge', 6)
    rond(-.16, .955, .028, .345, 'bleu', 6)
    # Cuvette sans abattant.
    o = lambda rx, ry, z, y: ovale(0, y, rx, ry, z, 10, 2.3)
    bandes([o(.13, .17, 0, -.02), o(.14, .20, .20, -.05), o(.205, .245, .40, -.155), o(.205, .245, .43, -.155), o(.145, .185, .43, -.16)], ACIER)
    bandes([o(.145, .185, .43, -.16), o(.08, .10, .26, -.13)], 'metal', 'verre_clair')
    # Bouton de chasse et rouleau.
    f = face(x0, x1, y0, y1, 0, h, 'f')
    plaque(f, .43, .57, .66, .76, 'metal_fonce', .004)
    plaque(f, 0, 1, 0, .05, 'metal_fonce', .004)
    tour([(.27, .055), (.38, .055)], 7, 'blanc', x=.02, z=.60, axe='x')
    livrer('sanitaire_cellule')


def table_refectoire():
    debut()
    h = .72
    bloc(-1.45, 1.45, -.40, .40, h - .05, h, 'bois_clair', '')
    t = face(-1.45, 1.45, -.40, .40, 0, h, 'u')
    for v in (.33, .66):
        plaque(t, 0, 1, v - .006, v + .006, 'bois', .002)
    for s in (-1, 1):
        b = sorted((s * .90, s * .55))
        bloc(-1.45, 1.45, *b, .40, .45, 'bois_clair', '')
        plaque(face(-1.45, 1.45, *b, 0, .45, 'u'), 0, 1, .48, .52, 'bois', .002)
    # Deux piètements soudés : traverse au sol, pied central, bras vers les bancs.
    for x in (-1.02, 1.02):
        bloc(x - .05, x + .05, -.80, .80, 0, .06, CADRE, 'd')
        bloc(x - .05, x + .05, -.07, .07, .06, h - .05, CADRE, 'ud')
        bloc(x - .05, x + .05, -.30, .30, h - .11, h - .05, CADRE, 'u')
        for s in (-1, 1):
            bloc(x - .04, x + .04, *sorted((s * .68, s * .76)), .06, .40, CADRE, 'ud')
    bloc(-.97, .97, -.03, .03, .28, .34, CADRE, 'lrd')
    # Trois plateaux et leurs gobelets.
    for x, y, d, c, g in ((-.95, -.19, 4, 'orange', 'blanc_sale'), (.05, .19, -5, 'petrole', 'jaune'), (.98, -.18, -3, 'orange', 'blanc_sale')):
        def plateau():
            bloc(-.21, .21, -.145, .145, 0, .018, c, 'd')
            q = face(-.21, .21, -.145, .145, 0, .018, 'u')
            plaque(q, .06, .55, .10, .62, 'blanc_sale', .003)
            plaque(q, .06, .30, .70, .92, g, .003)
            plaque(q, .36, .55, .70, .92, 'vert', .003)
            disque(-.10, -.04, .045, .025, 'rouille', 5)
            anneaux([ovale(.13, .02, .03, .03, .018, 6), ovale(.13, .02, .038, .038, .08, 6)], 'blanc')
        groupe(plateau, x, y, d, h)
    livrer('table_refectoire')


def telephone_mural():
    debut()
    # Colonne, socle, auvent à deux joues, combiné raccroché à gauche. Dos vers +Y.
    bloc(-.14, .14, -.02, .175, 0, .05, 'metal_fonce', 'd')
    bloc(-.08, .08, .06, .175, .05, 1.0, 'metal', 'ud')
    bloc(-.25, .25, .13, .175, .92, 1.60, 'bleu_fonce', '')
    for s in (-1, 1):
        x0, x1 = sorted((s * .25, s * .225))
        anneaux([[(x, .13, .95), (x, -.06, 1.05), (x, -.175, 1.57), (x, .13, 1.57)] for x in (x0, x1)], 'bleu')
    bloc(-.25, .25, -.175, .13, 1.565, 1.60, 'bleu', 'b')
    # Appareil.
    bloc(-.10, .18, .0, .13, 1.02, 1.48, 'gris_fonce', 'bd')
    q = face(-.10, .18, .0, .13, 1.02, 1.48, 'f')
    plaque(q, .10, .90, .76, .93, 'ecran', .004, neon=True)
    for i in range(3):
        for j in range(3):
            plaque(q, .14 + i * .21, .29 + i * .21, .34 + j * .13, .43 + j * .13, 'blanc_sale', .004)
    plaque(q, .82, .90, .40, .66, 'laiton', .004)
    plaque(q, .30, .70, .06, .22, 'noir', .004)
    # Combiné et cordon.
    bloc(-.185, -.145, .01, .05, 1.14, 1.40, 'noir', 'b')
    for z in (1.10, 1.36):
        bloc(-.195, -.135, -.03, .05, z, z + .07, 'noir', 'b')
    barre((-.165, .02, 1.10), (-.05, .04, .90), .016, .016, 'noir', bouts=False)
    barre((-.05, .04, .90), (.02, .03, 1.02), .016, .016, 'noir', bouts=False)
    livrer('telephone_mural', [('neon', (.04, -.02, 1.41))])


def poste_controle():
    debut()
    x, y, h = 1.40, .90, .95
    r = lambda d, z: [(-x + d, -y + d, z), (x - d, -y + d, z), (x - d, y - d, z), (-x + d, y - d, z)]
    # Soubassement, sol, appui.
    bandes([r(0, 0), r(0, h)], CADRE)
    bandes([r(0, h), r(.10, h)], ACIER)
    bandes([r(.10, h), r(.10, .02)], 'gris', 'gris_fonce')
    f = face(-x, x, -y, y, 0, h, 'f')
    for s in 'flr':
        q = face(-x, x, -y, y, 0, h, s)
        plaque(q, 0, 1, .56, .70, 'jaune', .004)
        plaque(q, 0, 1, 0, .08, 'gris_nuit', .004)
    # Montants et cadre du haut, sans toit : on voit l'intérieur depuis la caméra.
    e = .07
    for a in (-1, 1):
        for b in (-1, 1):
            bloc(*sorted((a * (x - .015), a * (x - .015 - e))), *sorted((b * (y - .015), b * (y - .015 - e))), h, 2.10, 'metal_fonce', 'ud')
    for a in (-.48, .48):
        bloc(a - .03, a + .03, -y + .02, -y + .08, h, 2.10, 'metal_fonce', 'ud')
    bandes([r(.10, 2.10), r(0, 2.10), r(0, 2.20), r(.10, 2.20), r(.10, 2.10)], 'metal_fonce')
    # Reflets des vitres, avant et côtés.
    v = face(-x + .05, x - .05, -y + .05, y - .05, h, 2.10, 'f')
    reflets(v, [(.05, .12, .85, .022, .10), (.09, .12, .60, .010, .065), (.72, .20, .92, .022, .10)])
    for s in 'lr':
        reflets(face(-x + .05, x - .05, -y + .05, y - .05, h, 2.10, s), [(.25, .15, .88, .03, .16), (.33, .15, .60, .014, .10)])
    # Pupitre penché le long de la façade, touches et voyants vers le gardien.
    p = [(-1.28, -.78), (1.28, -.78), (1.28, -.28), (-1.28, -.28)]
    anneaux([[(a, b, .02) for a, b in p], [(a, b, .98 if b < -.5 else .80) for a, b in p]], 'gris_nuit')
    q = ((1.28, -.28, .80), (-1.28, -.28, .80), (-1.28, -.78, .98), (1.28, -.78, .98))
    plaque(q, .06, .30, .25, .80, 'ecran', .004, neon=True)
    plaque(q, .70, .94, .25, .80, 'ecran', .004, neon=True)
    for i in range(6):
        plaque(q, .36 + i * .05, .39 + i * .05, .55, .75, ('neon_vert', 'neon_vert', 'neon_rouge', 'neon_vert', 'neon_orange', 'neon_vert')[i], .004, neon=True)
    plaque(q, .36, .64, .20, .42, 'metal_fonce', .004)
    # Mur de moniteurs au fond, tourné vers la façade.
    bloc(-1.10, 1.10, .60, .80, 1.05, 1.85, 'noir', '')
    m = face(-1.10, 1.10, .60, .80, 1.05, 1.85, 'f')
    for i in range(4):
        for j in range(2):
            u, w = .02 + i * .245, .05 + j * .475
            c = 'ecran' if (i, j) in ((0, 1), (1, 0), (3, 1)) else 'verre_clair'
            plaque(m, u, u + .225, w, w + .425, c, .004, neon=True)
            plaque(m, u + .02, u + (.10 if (i + j) % 2 else .15), w + .05, w + (.22 if j else .16), 'verre', .008)
    for a in (-.9, .9):
        bloc(a - .05, a + .05, .68, .78, h, 1.05, 'metal_fonce', 'ud')
    # Siège du gardien.
    bloc(-.23, .23, -.10, .32, .46, .54, 'cuir', 'd')
    bloc(-.21, .21, .30, .37, .60, 1.08, 'cuir', 'd')
    bloc(-.04, .04, .07, .15, .02, .46, 'noir', 'ud')
    livrer('poste_controle', [('neon', (0, .55, 1.45))])


for f in (grille_cellule, porte_grille, lit_superpose, sanitaire_cellule, table_refectoire, telephone_mural, poste_controle):
    f()
