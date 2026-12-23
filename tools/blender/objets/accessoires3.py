"""V3 : sac à dos, cagoule, pied-de-biche, perceuse, trousse roulée. Avant vers -Y.

Portés ou tenus : l'origine est dans la main, au centre de la tête ou au milieu des bretelles, donc le modèle descend
sous z = 0. BASE donne ce point bas au contrôle de `clan`, en attendant un champ `base` dans assets.json.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *

BASE = {'sac_dos': -.27, 'masque': -.175, 'outil_pied_de_biche': -.05, 'outil_perceuse': -.15}


def livrer(nom):
    fusion(nom)
    if nom in BASE:
        clan.CATALOGUE[nom]['base'] = BASE[nom]
    exporter(nom, dos=True)


def sac_dos():
    debut()
    # Dos du sac en y = .015, contre le porteur ; le sac part vers l'arrière (+y).
    def coupe(z, x, y0, y1, c=.045):
        return [(-x + c, y0, z), (x - c, y0, z), (x, y0 + c * .6, z), (x, y1 - c, z), (x - c, y1, z), (-x + c, y1, z), (-x, y1 - c, z), (-x, y0 + c * .6, z)]
    s = anneaux([coupe(-.27, .135, .02, .13), coupe(-.235, .160, .015, .160), coupe(.10, .150, .015, .150), coupe(.160, .115, .03, .115)], 'vert_fonce')
    peindre(s, 'noir', lambda c, n: n.z < -.5 or c.z < -.24)
    # Rabat, tapis roulé dessus, poches.
    anneaux([coupe(.085, .158, .012, .160), coupe(.175, .125, .018, .125), coupe(.195, .085, .03, .09)], 'tissu_kaki')
    tour([(-.170, .036), (.170, .036)], 6, 'tissu_beige', x=.068, z=.196, axe='x')
    bloc(-.105, .105, .155, .200, -.205, -.02, 'tissu_kaki', 'f', serre=.012)
    plaque(face(-.105, .105, .155, .190, -.205, -.02, 'b'), .10, .90, .70, .78, 'laiton', .003)
    for d in (1, -1):
        a, b = sorted((d * .150, d * .198))
        bloc(a, b, .045, .130, -.215, -.04, 'tissu_kaki', 'ld' if d > 0 else 'rd', serre=.010)
        # Sangles du rabat, bouclées sur la poche.
        barre((d * .062, .163, .095), (d * .062, .166, -.015), .022, .008, 'cuir', bouts=False)
        bloc(d * .062 - .016, d * .062 + .016, .164, .174, .005, .032, 'laiton', 'f')
        # Bretelles : par-dessus l'épaule, puis sous le bras.
        pts = [(.075, .030, .165), (.088, -.026, .205), (.108, -.050, .060), (.125, .020, -.200)]
        anneaux([[(d * (x + e), y + f, z + g) for e, f, g in ((-.022, 0, 0), (.022, 0, 0), (.022, .012, .010), (-.022, .012, .010))] for x, y, z in pts], 'cuir')
    livrer('sac_dos')


def masque():
    debut()
    # Angles depuis le visage : l'ouverture des yeux prend les deux pans de devant, un peu plus larges que les yeux.
    angles = [math.radians(t) for t in (0, 40, 72, 106, 142, 180, 218, 254, 288, 320)]
    etages = [(-.175, .112, .118, .124), (-.108, .112, .140, .124), (-.008, .142, .150, .157), (.082, .147, .152, .158), (.145, .118, .108, .149), (.176, .062, .050, .118)]
    n = len(angles)
    # Les tempes ressortent, l'arrière est ample : la mèche et le bonnet de `joueur_sombre` tiennent dessous.
    k = lambda i, z: 1.10 if i in (1, 9) and -.05 < z < .15 else 1
    anneau = lambda z, rx, av, ar: [(k(i, z) * rx * math.sin(t), -k(i, z) * (av if math.cos(t) > 0 else ar) * math.cos(t), z) for i, t in enumerate(angles)]
    rings = [anneau(*e) for e in etages]
    v = [p for r in rings for p in r]
    f = []
    for k in range(len(rings) - 1):
        for i in range(n):
            if k == 1 and i in (0, n - 1):
                continue
            f.append((k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i))
    f.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    garde(clan.mesh('cagoule', v, f, 'gris_nuit'))
    # Bord de l'ouverture : tourné vers la peau, puis liseré. Fond noir, caché dans la tête une fois porté.
    bas, haut = rings[1], rings[2]
    tourne = [bas[n - 1], bas[0], bas[1], haut[1], haut[0], haut[n - 1]]
    # L'ouverture ne prend que le milieu de l'étage.
    m = lambda p, q, t: tuple(a + (b - a) * t for a, b in zip(p, q))
    fente = [m(tourne[0], tourne[5], .16), m(tourne[1], tourne[4], .10), m(tourne[2], tourne[3], .16), m(tourne[2], tourne[3], .92), m(tourne[1], tourne[4], .84), m(tourne[0], tourne[5], .92)]
    dedans = [(x * .86, y + .040, z) for x, y, z in fente]
    for i in range(6):
        j = (i + 1) % 6
        garde(clan.mesh('tissu', [tourne[i], tourne[j], fente[j], fente[i]], [(0, 1, 2, 3)], 'gris_fonce'))
        garde(clan.mesh('bord', [fente[i], fente[j], dedans[j], dedans[i]], [(0, 1, 2, 3)], 'noir'))
    garde(clan.mesh('fond', [(-.09, -.06, -.108), (.09, -.06, -.108), (.09, -.06, -.008), (-.09, -.06, -.008)], [(0, 1, 2, 3)], 'noir'))
    # Ourlet du cou.
    o = [(x * 1.05, y * 1.05, z) for x, y, z in rings[0]]
    h = [(x * 1.05, y * 1.05, z + .024) for x, y, z in rings[0]]
    garde(clan.mesh('ourlet', o + h, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)], 'noir'))
    livrer('masque')


def pied_de_biche():
    debut()
    # Barre à six pans rouge, manche gainé, griffe fendue devant, ciseau plat derrière.
    tour([(-.100, .0125), (.455, .0125)], 6, 'rouge', bouts=False)
    tour([(-.060, .0128), (-.052, .0185), (.072, .0185), (.080, .0128)], 6, 'noir', bouts=False)
    for a in (-.030, .010, .050):
        tour([(a - .004, .0195), (a + .004, .0195)], 6, 'gris', bouts=False)
    anneaux([[(-.011, .098, -.011), (.011, .098, -.011), (.011, .098, .011), (-.011, .098, .011)], [(-.020, .148, .004), (.020, .148, .004), (.020, .148, .009), (-.020, .148, .009)]], 'acier')
    # Col de cygne : remonte puis plonge.
    col = [(.450, .000, .012), (.495, .014, .012), (.525, .016, .012), (.543, .000, .011)]
    anneaux([[(x * r, -(a + y * r * dx), z + y * r * dz) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
             for (a, z, r), (dx, dz) in zip(col, ((-.25, .97), (0, 1), (.5, .87), (.9, .4)))], 'rouge')
    for s in (1, -1):
        anneaux([[(s * x0, -.534, .000), (s * x1, -.534, .000), (s * x1, -y, .006), (s * x0, -y, .006)] if z else
                 [(s * x0, -.540, -.046), (s * x1, -.540, -.046), (s * x1, -y, -.044), (s * x0, -y, -.044)]
                 for x0, x1, y, z in ((.003, .016, .552, 1), (.009, .026, .546, 0))], 'acier')
    livrer('outil_pied_de_biche')


def perceuse():
    debut()
    # Origine dans la poignée ; corps au-dessus, batterie dessous, mèche devant.
    profil([(-.030, .034), (.030, .034), (.020, -.100), (-.036, -.100)], .021, 'gris_fonce', .007)
    profil([(-.044, -.098), (.056, -.098), (.060, -.108), (.060, -.144), (-.048, -.144)], .036, 'noir')
    plaque(face(-.036, .036, -.06, .048, -.138, -.104, 'l'), .38, .62, .35, .65, 'vert', .001)
    plaque(face(-.036, .036, -.06, .048, -.138, -.104, 'r'), .38, .62, .35, .65, 'vert', .001)
    tour([(-.088, .026), (-.078, .037), (.062, .037), (.082, .030)], 8, 'orange', z=.066)
    tour([(-.094, .022), (-.086, .024)], 8, 'noir', z=.066)
    for d in 'lr':
        q = face(-.0345, .0345, -.050, .070, .052, .080, d)
        for k in range(3):
            plaque(q, .12 + k * .13 if d == 'l' else .56 + k * .13, .18 + k * .13 if d == 'l' else .62 + k * .13, .1, .9, 'noir', .001)
    # Mandrin, mèche hélicoïdale abstraite, gâchette, poignée latérale.
    tour([(.080, .032), (.104, .032), (.134, .017)], 6, 'metal_fonce', z=.066)
    tour([(.130, .0075), (.236, .0065), (.254, .001)], 4, 'acier', z=.066)
    for i in range(2):
        a = .155 + i * .036
        barre((-.008, -a, .060), (.008, -a - .014, .072), .006, .010, 'gris', bouts=False)
    bloc(-.007, .007, -.044, -.026, -.010, .026, 'rouge', 'b', serre=.002)
    barre((-.030, -.050, .066), (-.058, -.050, .066), .024, .024, 'noir')
    bloc(.034, .058, -.064, -.040, .052, .080, 'noir', 'l', serre=.003)
    livrer('outil_perceuse')


def trousse():
    debut()
    # Cuir à moitié déroulé : le rouleau derrière, le plat devant avec ses tiges rangées.
    tour([(-.100, .025), (.100, .025)], 8, 'cuir', x=.034, z=.025, axe='x')
    bloc(-.100, .100, -.060, .034, 0, .007, 'cuir', 'b')
    plaque(face(-.100, .100, -.060, .012, 0, .007, 'u'), .03, .97, .06, 1, 'rouge_fonce', .001)
    # Passants et tiges, sans forme réelle.
    bloc(-.092, .092, -.034, -.018, .007, .012, 'cuir', 'd')
    for i, l in enumerate((.052, .058, .046, .056, .050)):
        x = -.072 + i * .036
        bloc(x - .004, x + .004, -l, .012, .008, .0145, 'acier', 'db')
        plaque(face(x - .007, x + .007, -.014, .010, 0, .0145, 'u'), 0, 1, 0, 1, ('laiton', 'noir')[i % 2], .001)
    # Lanière.
    tour([(-.012, .0265), (.012, .0265)], 8, 'bois_clair', x=.034, z=.0265, axe='x', bouts=False)
    livrer('trousse_crochets')


for f in (sac_dos, masque, pied_de_biche, perceuse, trousse):
    f()
