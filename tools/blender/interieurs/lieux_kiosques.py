"""Lieux, 4 : les trois kiosques de l'allée. Même comptoir que `lieu_kiosque`, toile plus petite pour voir ce qui est vendu, enseigne géante au sommet."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *

K = 1.5 / math.cos(math.pi / 8)
Z = 1.066


def anneau(r, z, n=8, x=0, y=0):
    return ovale(x, y, r, r, z, n)


def cote(i, dx=0.0, dy=0.0, r=1.15):
    """Point du comptoir au milieu du côté i (6 = devant, 7 = angle vu par la caméra), décalé le long et vers l'extérieur."""
    a = 2 * math.pi * i / 8
    return (r + dy) * math.cos(a) - dx * math.sin(a), (r + dy) * math.sin(a) + dx * math.cos(a)


def pose_cote(i, x0, x1, y0, y1, z0, z1, color, serre=0.0, sans='d'):
    """Bloc posé sur le côté i : x le long du comptoir, y vers le vendeur."""
    cx, cy = cote(i)
    o = bloc(cx + x0, cx + x1, cy + y0, cy + y1, z0, z1, color, sans, serre=serre)
    return tourne(o, (cx, cy, 0), 'Z', i * 45 + 90)


def base(corps, bandeau, plateau, toile):
    n = 8
    bandes([anneau(K * .84, 0), anneau(K * .84, 1.0), anneau(K, 1.0), anneau(K, 1.06), anneau(K * .56, 1.06), anneau(K * .56, 0)], corps)
    bandes([anneau(K * .848, .58), anneau(K * .848, .84)], bandeau)
    garde(clan.mesh('plateau', anneau(K * .985, 1.064) + anneau(K * .575, 1.064), [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], plateau))
    tige((0, 0, 0), (0, 0, 2.0), .08, 'laiton')
    h, b = anneau(.92, 1.86), anneau(.92, 1.75)
    for s in range(n):
        c, t = toile[s % 2], (s + 1) % n
        garde(clan.mesh('toile', [h[s], h[t], (0, 0, 2.04)], [(0, 1, 2)], c))
        garde(clan.mesh('lambrequin', [b[s], b[t], h[t], h[s]], [(0, 1, 2, 3)], c))


def lieu_kiosque_glacier():
    debut()
    base('blanc', 'rose', 'acier', ('rose', 'blanc'))
    # Bacs de glace, trois par côté, en monticules.
    gouts = {5: ('vert', 'rose', 'jaune'), 6: ('rouge', 'blanc', 'bois'), 7: ('jaune', 'rose', 'petrole'), 0: ('orange', 'blanc', 'violet'), 1: ('bois', 'rouge', 'vert')}
    for i, cs in gouts.items():
        for j, c in enumerate(cs):
            x = (j - 1) * .33
            pose_cote(i, x - .15, x + .15, -.22, .20, Z, Z + .15, c, .07)
    # Cornet géant couché sur la toile, pointe vers l'avant : gaufrette, boules, cerise, lisibles d'en haut.
    o = [garde(clan.mesh('cornet', anneau(.25, 0, 7) + [(0, 0, -.80)], [((i + 1) % 7, i, 7) for i in range(7)], 'orange')),
         bandes([anneau(.25, -.03, 7), anneau(.34, .07, 7), anneau(.25, .25, 7)], 'petrole'),
         bandes([anneau(.25, .22, 7), anneau(.27, .32, 7), anneau(.14, .48, 7)], 'jaune'),
         garde(clan.mesh('dessus', anneau(.14, .48, 7), [tuple(range(7))], 'jaune')),
         bloc(-.07, .07, -.07, .07, .46, .58, 'rouge', 'd', serre=.02)]
    for p in o:
        tourne(p, (0, 0, 0), 'X', -62)
        p.data.transform(Matrix.Translation((0, .02, 2.26)))
    livrer('lieu_kiosque_glacier', libre=True)


def lieu_kiosque_cafe():
    debut()
    base('bois_fonce', 'laiton', 'bois_clair', ('bois_fonce', 'blanc_sale'))
    # Machine à deux groupes sur le côté droit, tasses rangées dessus.
    pose_cote(0, -.42, .42, -.16, .22, Z, Z + .46, 'rouge')
    pose_cote(0, -.42, .42, -.26, -.16, Z + .32, Z + .46, 'acier', sans='b')
    pose_cote(0, -.40, .40, -.26, -.16, Z, Z + .02, 'gris_nuit', sans='dfblr')
    pose_cote(0, -.38, .38, -.12, .18, Z + .46, Z + .475, 'acier', sans='dfblr')

    def tasse_pleine(i, dx, r=.13):
        x, y = cote(i, dx)
        disque(x, y, r * 1.5, Z + .006, 'blanc_sale', 6)
        bandes([anneau(r * .75, Z + .01, 6, x, y), anneau(r, Z + .15, 6, x, y)], 'blanc')
        disque(x, y, r, Z + .15, 'blanc', 6)
        disque(x, y, r * .74, Z + .155, 'bois_fonce', 6)
    for i, dx in ((7, -.24), (7, .24), (6, 0), (5, .24)):
        tasse_pleine(i, dx)
    # Viennoiseries sur leur plateau.
    pose_cote(5, -.46, .02, -.20, .20, Z, Z + .03, 'blanc', sans='dfblr')
    for dx, dy in ((-.34, -.08), (-.12, -.08), (-.23, .10)):
        pose_cote(5, dx - .09, dx + .09, dy - .07, dy + .07, Z + .03, Z + .13, 'orange', .035)
    # Tasse géante au sommet, café visible d'en haut.
    bandes([anneau(.20, 2.0, 7), anneau(.38, 2.30, 7), anneau(.40, 2.60, 7), anneau(.33, 2.60, 7), anneau(.32, 2.53, 7)], 'blanc', 'bois_fonce')
    for p, q in (((.36, 0, 2.50), (.62, 0, 2.50)), ((.62, 0, 2.52), (.58, 0, 2.24)), ((.58, 0, 2.24), (.34, 0, 2.22))):
        barre(p, q, .09, .08, 'blanc', bouts=False)
    disque(0, 0, .13, 2.536, 'tissu_beige', 5)
    livrer('lieu_kiosque_cafe', libre=True)


def lieu_kiosque_fleurs():
    debut()
    base('vert_fonce', 'blanc', 'bois_clair', ('vert', 'blanc'))

    def seau(x, y, z, c, coeur, metal='acier', r=.20, h=.24, n=6):
        """Seau et bouquet : feuillage, cinq fleurs serrées."""
        bandes([anneau(r * .75, z, n, x, y), anneau(r, z + h, n, x, y)], metal)
        garde(clan.mesh('feuillage', anneau(r * 1.45, z + h + .04, n, x, y) + [(x, y, z + h + .20)], [(k, (k + 1) % n, n) for k in range(n)], 'vert'))
        for k in range(5):
            a = 2 * math.pi * k / 4 + .4
            d = r * .95 if k < 4 else 0
            px, py, pz, s = x + d * math.cos(a), y + d * math.sin(a), z + h + (.13 if k < 4 else .22), r * .80
            garde(clan.mesh('fleur', [(px - s, py, pz), (px, py - s, pz), (px + s, py, pz), (px, py + s, pz), (px, py, pz + .08)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], coeur if k == 4 else c))
    for i, c, d in ((5, 'jaune', 'orange'), (6, 'rouge', 'rose'), (7, 'blanc', 'jaune'), (0, 'violet', 'rose')):
        seau(*cote(i), Z, c, d)
    # Deux grands seaux au sol, aux angles de devant.
    for x, c, d in ((-1.24, 'rose', 'blanc'), (1.24, 'orange', 'jaune')):
        seau(x, -1.24, 0, c, d, 'petrole', .175, .42, 5)
    # Fleur géante au sommet.
    for k in range(5):
        a = 2 * math.pi * k / 5
        p = [(d * math.cos(a + b), d * math.sin(a + b), z) for d, b, z in ((.08, 0, 2.38), (.52, -.50, 2.47), (.74, 0, 2.43), (.52, .50, 2.47))]
        garde(clan.mesh('petale', p, [(0, 1, 2, 3)], 'rose'))
    bandes([anneau(.17, 2.44, 5), anneau(.11, 2.60, 5)], 'jaune', 'jaune')
    tige((0, 0, 2.0), (0, 0, 2.42), .07, 'vert')
    livrer('lieu_kiosque_fleurs', libre=True)


tout((lieu_kiosque_glacier, lieu_kiosque_cafe, lieu_kiosque_fleurs))
