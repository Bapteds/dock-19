"""V4 : scènes de crime et leurs suites. Avant vers -Y ; ce qui se pose contre un mur a le dos vers +Y.

Sobre : ni sang, ni croix, ni texte lisible. Le ruban flotte à sa hauteur (haut à 1,05 m) : son point bas est donné ici.
"""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _outils
from _outils import *

RUBAN = 'neon_or'  # jaune clair de la palette, peint sans lumière


def ajuster(nom):
    """Amène l'emprise aux dimensions exactes du catalogue, centrée, base à z = 0."""
    lo, hi = clan.bounds()
    sx, sz, sy = clan.CATALOGUE[nom]['size']
    k = [t / (b - a) for t, a, b in zip((sx, sy, sz), lo, hi)]
    m = Matrix.Diagonal((*k, 1)) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.data.transform(m)
            o.data.update()


def livrer(nom, base=None, attaches=(), dos=False):
    fusion(nom)
    if base is None:
        ajuster(nom)
    for n, lieu in attaches:
        clan.empty(n, lieu)
    if base is not None:
        clan.CATALOGUE[nom]['base'] = base
    exporter(nom, dos)


def libre(verts, faces, color, neon=False):
    return garde(clan.mesh('libre', verts, faces, color, neon=neon))


# --- brancard et corps ---------------------------------------------------------------------------

def brancard():
    debut()
    # Tête vers l'arrière (+Y), comme `lit_medical`. Dessus du matelas plat à 0,70.
    for x in (-.27, .27):
        for y in (-.74, .74):
            tour([(x - .022, .07), (x + .022, .07)], 6, 'caoutchouc', x=y, z=.07, axe='x')
            bloc(x - .03, x + .03, y - .02, y + .02, .10, .19, 'acier', 'ud')
        barre((x, -.78, .19), (x, .78, .19), .035, .035, 'acier', bouts=False)
        barre((x, -.70, .20), (x, .52, .57), .035, .035, 'jaune', bouts=False)
        barre((x, .70, .20), (x, -.52, .57), .035, .035, 'jaune', bouts=False)
        # Ridelles rabattues.
        s = 1 if x > 0 else -1
        barre((s * .335, -.42, .66), (s * .335, .48, .66), .025, .025, 'acier')
    barre((-.27, 0, .385), (.27, 0, .385), .03, .03, 'metal_fonce', bouts=False)
    bloc(-.32, .32, -.96, .90, .57, .61, 'metal_fonce')
    bloc(-.29, .29, -.94, .88, .61, .70, 'petrole', 'd', serre=.012)
    # Drap plié au pied, oreiller mince, trois sangles.
    bloc(-.297, .297, -.95, -.66, .605, .712, 'blanc', 'd', serre=.012)
    bloc(-.21, .21, .58, .84, .69, .735, 'blanc', 'd', serre=.02)
    for y in (-.36, .02, .38):
        bloc(-.296, .296, y - .03, y + .03, .605, .708, 'orange', 'd', serre=.010)
        plaque(face(-.05, .05, y - .035, y + .035, 0, .708, 'u'), 0, 1, 0, 1, 'acier', .004)
    # Arceau de poussée à la tête, poignées au pied.
    for x in (-.27, .27):
        barre((x, .89, .58), (x, .975, .97), .03, .03, 'acier', bouts=False)
    barre((-.30, .975, .98), (.30, .975, .98), .035, .035, 'noir')
    barre((-.24, -.982, .60), (.24, -.982, .60), .03, .03, 'noir')
    livrer('brancard', attaches=[('corps', (0, -.02, .70))], dos=True)


def corps_couvert():
    debut()
    # Coupes de la tête (+Y) aux pieds : (y, demi-largeur haute, hauteur, demi-largeur au sol).
    coupes = [(-.95, .17, .06, .26), (-.90, .14, .28, .27), (-.80, .15, .31, .29), (-.64, .16, .20, .27), (-.34, .17, .20, .28), (-.04, .18, .21, .29),
              (.24, .21, .24, .30), (.48, .22, .25, .29), (.61, .16, .205, .27), (.70, .12, .27, .25), (.84, .11, .27, .24), (.95, .12, .06, .22)]
    rings = []
    for i, (y, h, z, s) in enumerate(coupes):
        w = .012 if i % 2 else -.022  # plis du drap au sol
        rings.append([(-s - w, y, 0), (-h - .035, y, z * .62), (-h * .55, y, z * .97), (h * .55, y, z), (h + .035, y, z * .62), (s + w, y, 0)])
    n = 6
    v = [p for r in rings for p in r]
    f = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(len(rings) - 1) for i in range(n - 1)]
    f += [tuple(range(n))[::-1], tuple(range(len(v) - n, len(v)))]
    o = libre(v, [t[::-1] if len(t) == 4 else t for t in f], 'blanc')
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(q.normal.z * q.calc_area() for q in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    peindre(o, 'blanc_sale', lambda c, n: abs(c.x) > .20 and c.z < .12)
    livrer('corps_couvert')


# --- périmètre -----------------------------------------------------------------------------------

def ruban_police():
    debut()
    # Deux faces, léger creux au milieu ; les bouts sont à la même hauteur pour enchaîner les sections.
    n, larg = 7, .10
    haut = lambda u: 1.05 - .055 * (1 - (2 * u - 1) ** 2)
    onde = lambda u: .018 * math.sin(2 * math.pi * u)
    def bande(u0, u1, biais, color, off):
        for s in (1, -1):
            pt = lambda u, v: (-1 + 2 * u, onde(u) - s * off, haut(u) - larg * (1 - v))
            q = [pt(u0, 0), pt(u1, 0), pt(min(1, u1 + biais), 1), pt(min(1, u0 + biais), 1)]
            libre(q, [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], color)
    for i in range(n):
        bande(i / n, (i + 1) / n, 0, RUBAN, .002)
        bande((i + .30) / n, (i + .52) / n, .025, 'noir', .005)
    livrer('ruban_police', base=.90)


def piquet_ruban():
    debut()
    tour([(0, .15), (.05, .13)], 7, 'caoutchouc', axe='z')
    # Fût orange à deux bagues claires.
    for z0, z1, c in ((.05, .42, 'orange'), (.42, .56, 'blanc'), (.56, .90, 'orange'), (.90, 1.06, 'blanc')):
        tour([(z0, .024), (z1, .024)], 5, c, axe='z', bouts=False)
    tour([(1.06, .040), (1.10, .028)], 5, 'noir', axe='z')
    livrer('piquet_ruban')


def scelle_porte():
    debut()
    # Deux bandes croisées, étiquette et cachet. Dos ouvert, posé contre la porte.
    for s in (1, -1):
        d = Vector((.86, 0, s * .22)).normalized()
        n = Vector((-d.z, 0, d.x)) * .036
        y = -.004 if s > 0 else 0
        c = Vector((0, 0, .15))
        a, b = c - d * .432, c + d * .432
        pts = [a - n, b - n, b + n, a + n]
        av = [(p.x, y - .009, p.z) for p in pts]
        libre(av + [(p.x, .013, p.z) for p in pts], [(0, 1, 2, 3), (3, 2, 6, 7), (1, 0, 4, 5)], RUBAN)
        # Filet sombre au milieu de la bande.
        libre([(p.x, y - .0105, p.z) for p in (a - n * .28, b - n * .28, b + n * .28, a + n * .28)], [(0, 1, 2, 3)], 'noir')
    bloc(-.115, .115, -.016, .013, .075, .225, 'blanc', 'b')
    q = face(-.115, .115, -.016, 0, .075, .225, 'f')
    for v, u in ((.74, .56), (.52, .50), (.30, .44)):
        plaque(q, .08, u, v, v + .08, 'gris', .001)
    decal(q, [(.79 + .16 * math.cos(t), .46 + .245 * math.sin(t)) for t in (2 * math.pi * i / 6 for i in range(6))], 'rouge', .001)
    livrer('scelle_porte')


# --- recueillement -------------------------------------------------------------------------------

def bouquet(x, y, tourne, penche, papier, fleurs, r=.085, h=.30, n=4):
    """Cornet de papier et boules de fleurs, couché contre le mur."""
    n0 = len(_outils._pieces)
    ring = [(r * math.cos(2 * math.pi * i / 5), r * math.sin(2 * math.pi * i / 5), h * .62) for i in range(5)]
    libre([(0, 0, 0)] + ring, [(0, (i + 1) % 5 + 1, i + 1) for i in range(5)], papier)
    libre([(px * 1.30, py * 1.30, h * .68) for px, py, _ in ring], [(0, 1, 2, 3, 4)], 'vert_fonce')
    for i in range(n):
        # Corolles à cinq pétales tournées vers l'extérieur, cœur doré.
        t = 2 * math.pi * i / (n - 1) + .4
        k = 0 if i == n - 1 else 1
        c = Vector((k * r * .78 * math.cos(t), k * r * .78 * math.sin(t), h * (.72 if k else .80)))
        axe = Vector((.75 * k * math.cos(t), .75 * k * math.sin(t), 1)).normalized()
        a = axe.cross(Vector((math.sin(t), -math.cos(t), .1))).normalized()
        b = axe.cross(a)
        e = r * (.60 if k else .66)
        P = lambda u, q, z: tuple(c + (a * math.cos(u) + b * math.sin(u)) * q + axe * z)
        libre([P(2 * math.pi * j / 5, e, e * .28) for j in range(5)] + [P(0, 0, 0)], [(j, (j + 1) % 5, 5) for j in range(5)], fleurs[i % len(fleurs)])
        libre([P(2 * math.pi * j / 3, e * .30, e * .24) for j in range(3)], [(0, 1, 2)], 'jaune' if fleurs[0] != 'jaune' else 'rouge_fonce')
    m = Matrix.Translation((x, y, .012)) @ Matrix.Rotation(tourne, 4, 'Z') @ Matrix.Rotation(penche, 4, 'X')
    for o in _outils._pieces[n0:]:
        o.data.transform(m)


def fleurs():
    debut()
    # Mur derrière (+Y) : un bouquet debout, deux qui s'appuient de côté.
    bouquet(-.02, .10, 0, -.16, 'blanc_sale', ('blanc', 'rose'), .115, .44, 6)
    bouquet(-.10, .02, .95, -.62, 'tissu_beige', ('jaune', 'orange'), .095, .36, 5)
    bouquet(.10, .02, -.95, -.58, 'crepi_bleu', ('violet', 'blanc'), .095, .36, 5)
    # Bougies : verre coloré, flamme émissive.
    for x, y, h, c in ((-.075, -.185, .10, 'rouge'), (.065, -.205, .075, 'blanc_sale')):
        tour([(0, .030), (h, .034)], 5, c, x=x, z=y, axe='z')
        tour([(h + .002, .016), (h + .055, .002)], 3, 'neon_orange', x=x, z=y, axe='z', neon=True, bouts=False)
    # Petit mot plié, sans texte.
    libre([(-.04, -.235, .004), (.03, -.245, .004), (.035, -.16, .05), (-.03, -.15, .05)], [(0, 1, 2, 3)], 'blanc')
    livrer('fleurs', attaches=[('neon', (0, -.17, .15))])


# --- traces et relevés ---------------------------------------------------------------------------

def repere_indice():
    debut()
    # Chevalet plié en deux : deux plaques épaisses, un point noir.
    e = .010
    for s in (1, -1):
        y = lambda v: s * v
        a = [(-.075, y(-.060), 0), (.075, y(-.060), 0), (.060, y(-.006), .18), (-.060, y(-.006), .18)]
        b = [(p[0], p[1] + s * e, p[2]) for p in a]
        f = [(0, 1, 2, 3), (5, 4, 7, 6), (1, 5, 6, 2), (4, 0, 3, 7), (3, 2, 6, 7)]
        libre(a + b, f if s > 0 else [t[::-1] for t in f], RUBAN)
        q = (a[0], a[1], a[2], a[3]) if s > 0 else (a[1], a[0], a[3], a[2])
        decal(q, [(.5, .28), (.70, .52), (.5, .76), (.30, .52)], 'noir', .001)
    livrer('repere_indice')


def mallette_technique():
    debut()
    # Coque ouverte, couvercle debout derrière.
    x, y0, y1, h = .225, -.10, .07, .10
    bloc(-x, x, y0, y1, 0, h, 'metal', 'ud')
    plaque(face(-x, x, y0, y1, 0, h, 'u'), 0, 1, 0, 1, 'acier', 0)
    plaque(face(-x, x, y0, y1, 0, h, 'u'), .035, .965, .08, .92, 'noir', .002)
    bloc(-x, x, .065, .10, h, .35, 'metal')
    q = face(-x, x, .065, .10, h, .35, 'f')
    plaque(q, .035, .965, .05, .93, 'gris_nuit', .002)
    # Dans le couvercle : gants, règle, sachets.
    plaque(q, .08, .30, .18, .78, 'neon_menthe', .004)
    plaque(q, .36, .62, .30, .78, 'blanc_sale', .004)
    plaque(q, .36, .62, .62, .78, 'rouge', .006)
    plaque(q, .68, .92, .18, .30, RUBAN, .004)
    plaque(q, .68, .92, .40, .78, 'gris', .004)
    # Dans la mousse : flacons, pinceau, rouleau, lampe.
    for px, c in ((-.17, 'petrole'), (-.115, 'orange')):
        bloc(px - .02, px + .02, -.055, -.015, h, h + .055, 'blanc_sale', 'db')
        bloc(px - .013, px + .013, -.048, -.022, h + .055, h + .075, c, 'db')
    bloc(-.06, .06, -.055, -.040, h, h + .012, 'bois_clair', 'db')
    bloc(.06, .10, -.062, -.033, h, h + .014, 'noir', 'db')
    tour([(h, .036), (h + .028, .036)], 5, RUBAN, x=.160, z=-.015, axe='z')
    bloc(-.06, .09, .000, .030, h, h + .022, 'gris_clair', 'db')
    # Fermoirs et poignée.
    f = face(-x, x, y0, y1, 0, h, 'f')
    for u in (.18, .74):
        plaque(f, u, u + .08, .62, .96, 'laiton', .003)
    plaque(f, .40, .60, .50, .66, 'noir', .004)
    livrer('mallette_technique')


def douille():
    debut()
    # Couchée le long de x, culot à gauche, bouche ouverte sombre.
    r = [(-.03, .010), (.03, .0085)]
    o = anneaux([[(x, a * k, .010 + b * k) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for x, k in r], 'laiton')
    peindre(o, 'noir', lambda c, n: n.x > .9)
    peindre(o, 'bois_fonce', lambda c, n: n.x < -.9)
    livrer('douille')


def verre_brise():
    debut()
    rnd = random.Random(11)
    couleurs = ('verre_clair', 'fenetre_froide', 'blanc', 'fenetre_froide', 'gris_clair')
    # Éclats plus gros près du mur (+Y), miettes devant. Quelques-uns se dressent.
    for i in range(40):
        gros = i < 11
        x = rnd.uniform(-.38, .38) if gros else rnd.uniform(-.43, .43)
        y = rnd.uniform(-.02, .17) if gros else rnd.uniform(-.23, .20)
        r, t = (rnd.uniform(.045, .078) if gros else rnd.uniform(.014, .030)), rnd.uniform(0, 6.28)
        n = 4 if gros and i % 2 else 3
        leve = .024 if i in (2, 5, 8) else .004
        pts = []
        for j in range(n):
            a = t + 2 * math.pi * (j + rnd.uniform(-.28, .28)) / n
            k = r * rnd.uniform(.65, 1.15)
            pts.append((max(-.45, min(.45, x + k * math.cos(a))), max(-.25, min(.25, y + k * math.sin(a))), .003 + i * .0002 + (leve if j == 0 else 0)))
        libre(pts, [tuple(range(n))], couleurs[i % 5])
    # Un éclat debout donne l'épaisseur prévue et accroche la lumière.
    libre([(-.10, .19, 0), (-.02, .20, 0), (-.05, .205, .03), (-.10, .20, 0), (-.02, .21, 0)], [(0, 1, 2), (4, 3, 2)], 'verre_clair')
    livrer('verre_brise')


# --- rue -----------------------------------------------------------------------------------------

def boite_lettres():
    debut()
    # Le courrier d'abord : un maillage à part, que le jeu montre ou cache.
    tour([(.03, .044), (.205, .044)], 6, 'blanc_sale', x=-.085, z=.925, axe='a')
    tour([(.03, .040), (.185, .040)], 6, 'gris_clair', x=.010, z=.918, axe='a')
    barre((-.085, -.10, .925), (-.085, -.13, .925), .082, .082, 'rouge', bouts=False)
    # Lettres coincées en éventail, qui pendent hors de la boîte.
    for x, z, a, d, c in ((.095, .945, .185, -.050, 'blanc'), (.060, .985, .200, -.030, 'tissu_beige'), (-.030, 1.010, .190, -.015, 'blanc'), (-.075, 1.035, .165, .010, 'crepi_bleu')):
        libre([(x - .055, -a, z + d), (x + .055, -a + .02, z + d + .006), (x + .055, -.02, z), (x - .055, -.02, z)], [(0, 1, 2, 3)], c)
    # Lettres et journal tombés au pied.
    for x, y, c in ((.115, -.135, 'blanc'), (-.115, -.150, 'gris_clair'), (.135, .040, 'blanc_sale')):
        libre([(x - .065, y - .03, .006), (x + .045, y - .05, .006), (x + .065, y + .03, .006), (x - .045, y + .05, .006)], [(0, 1, 2, 3)], c)
    fusion('courrier')
    # Pied et caisse arrondie, ouverture sombre devant.
    bloc(-.09, .09, -.04, .14, 0, .03, 'gris_fonce', 'd')
    bloc(-.028, .028, .032, .088, .03, .84, 'bois_fonce', 'ud')
    y0, y1 = -.045, .185
    c = [(-.155, .84), (.155, .84), (.155, 1.02), (.115, 1.105), (0, 1.14), (-.115, 1.105), (-.155, 1.02)]
    caisse = anneaux([[(x, y, z) for x, z in c] for y in (y0, y1)], 'bleu')
    peindre(caisse, 'noir', lambda q, n: n.y < -.5)
    # Cadre de façade : volet rabattu en bas, casquette, bande claire.
    libre([(-.150, y0 - .055, .865), (.150, y0 - .055, .865), (.150, y0 - .002, .905), (-.150, y0 - .002, .905)], [(0, 1, 2, 3)], 'bleu_fonce')
    bloc(-.155, .155, y0 - .012, y0, .84, .90, 'bleu_fonce', 'b')
    libre([(-.155, y0 - .004, 1.03), (.155, y0 - .004, 1.03), (.115, y0 - .004, 1.105), (0, y0 - .004, 1.14), (-.115, y0 - .004, 1.105)], [(0, 1, 2, 3, 4)], 'bleu')
    for cote_ in 'lr':
        q = face(-.155, .155, y0, y1, .84, 1.02, cote_)
        plaque(q, .10, .90, .30, .52, 'blanc_sale', .002)
    # Drapeau levé : quelqu'un attend une réponse.
    bloc(.158, .172, .06, .08, .96, 1.15, 'laiton', 'd')
    bloc(.158, .174, .08, .15, 1.09, 1.15, 'rouge', '')
    livrer('boite_lettres', dos=True)


def avis_recherche():
    debut()
    # Feuille au coin décollé, portrait en silhouette, lignes illisibles. Dos au mur (+Y).
    y = .008
    v = [(-.15, y, 0), (.09, y, 0), (.15, -.010, .012), (.15, y, .075), (.15, y, .42), (-.15, y, .42)]
    libre(v, [(0, 1, 3, 4, 5), (1, 2, 3)], 'blanc')
    q = face(-.15, .15, y, y, 0, .42, 'f')
    plaque(q, .18, .82, .36, .80, 'gris_clair', .002)
    decal(q, [(.42, .58), (.58, .58), (.61, .68), (.5, .765), (.39, .68)], 'gris_fonce', .004)
    decal(q, [(.27, .36), (.73, .36), (.62, .54), (.38, .54)], 'gris_fonce', .0035)
    plaque(q, .12, .88, .86, .94, 'rouge', .002)
    plaque(q, .12, .80, .25, .29, 'gris', .002)
    plaque(q, .12, .66, .16, .20, 'gris', .002)
    livrer('avis_recherche')


SEUL = os.environ.get('CLAN_SEUL', '').split(',')
for f in (brancard, corps_couvert, ruban_police, piquet_ruban, fleurs, scelle_porte, boite_lettres, verre_brise, douille, repere_indice, mallette_technique, avis_recherche):
    if SEUL == [''] or f.__name__ in SEUL:
        f()
