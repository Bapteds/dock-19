"""Armes et matériel de la V2. Origine dans la main, canon vers -Y, éjection = x négatif. Bouclier et fumigène : posés au sol."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _outils import *


def pontet(a0, a1, z, haut, color='metal_fonce'):
    barre((0, -a0, z), (0, -a1, z), .010, .006, color)
    barre((0, -a1, z), (0, -a1 - .008, haut), .010, .006, color)
    m = (a0 + a1) / 2
    barre((0, -m, haut), (0, -m - .006, z + .012), .008, .006, 'acier')


def fusil_assaut():
    debut()
    # Crosse pleine, boîtier, poignée.
    profil([(-.075, .072), (-.075, .022), (-.150, .012), (-.292, -.052), (-.292, .062), (-.150, .074)], .020, 'gris_fonce', .006)
    profil([(-.291, -.055), (-.304, -.053), (-.304, .064), (-.291, .065)], .021, 'noir', .003)
    profil([(-.085, .020), (.200, .020), (.206, .030), (.206, .078), (.190, .090), (-.070, .090), (-.088, .074)], .024, 'metal_fonce', .006)
    plaque(face(-.018, .018, -.19, .07, .05, .090, 'u'), .2, .8, .04, .96, 'noir', .001)
    profil([(-.026, .024), (.020, .024), (-.006, -.088), (-.052, -.082)], .019, 'noir', .005)
    pontet(.018, .072, -.022, .022)
    # Chargeur courbe, très visible.
    av = [(.142, .022), (.150, -.050), (.170, -.110), (.200, -.158)]
    ar = [(.152, -.182), (.118, -.126), (.096, -.056), (.090, .022)]
    profil(av + ar, .016, 'gris', .004)
    for i in range(3):
        a, z = .122 + i * .013, -.040 - i * .042
        barre((0, -(a - .030), z - .006), (0, -(a + .028), z + .008), .035, .007, 'noir')
    # Garde-main, canon, prise de gaz, cache-flamme.
    profil([(.206, .028), (.386, .034), (.392, .044), (.392, .070), (.380, .080), (.206, .084)], .022, 'noir', .006)
    for s in 'rl':
        q = face(-.022, .022, -.372, -.220, .044, .068, s)
        for k in range(3):
            plaque(q, .06 + k * .33, .28 + k * .33, .2, .8, 'metal_fonce', .001)
    tour([(.390, .010), (.540, .010)], 8, 'gris', z=.056)
    tour([(.392, .008), (.462, .008)], 6, 'metal_fonce', z=.076)
    bloc(-.010, .010, -.474, -.456, .050, .108, 'metal_fonce', 'd')
    tour([(.528, .014), (.576, .013)], 8, 'noir', z=.056)
    tour([(.570, .008), (.577, .008)], 6, 'gris', z=.056)
    # Visée arrière, levier, fenêtre d'éjection, sélecteur.
    bloc(-.014, .014, -.050, -.010, .089, .106, 'noir', 'd', serre=.003)
    plaque(face(-.024, .024, -.130, -.050, .056, .076, 'l'), 0, 1, 0, 1, 'noir', .001)
    bloc(-.034, -.024, -.066, -.052, .062, .072, 'acier', 'r')
    plaque(face(-.024, .024, -.030, .020, .040, .050, 'r'), 0, 1, 0, 1, 'acier', .001)
    fusion('arme_fusil_assaut')
    clan.empty('bouche', (0, -.579, .056))
    clan.empty('ejection', (-.028, -.090, .066))
    clan.empty('main_gauche', (0, -.300, .030))
    exporter('arme_fusil_assaut')


def precision():
    debut()
    # Monture en bois d'un seul tenant, crosse à appui-joue.
    profil([(.010, .046), (.010, .012), (-.024, -.050), (-.062, -.062), (-.082, -.030), (-.320, -.076), (-.320, .030), (-.210, .042), (-.100, .034), (-.050, .048)], .020, 'bois_fonce', .006)
    profil([(-.319, -.078), (-.334, -.076), (-.334, .032), (-.319, .033)], .021, 'noir', .003)
    profil([(.005, .010), (.150, .006), (.430, .020), (.440, .030), (.440, .044), (.005, .048)], .019, 'bois_fonce', .005)
    bloc(-.017, .017, .170, .280, .036, .056, 'cuir', 'd', serre=.004)
    # Boîtier et culasse.
    profil([(-.055, .044), (.200, .044), (.206, .052), (.206, .072), (.196, .080), (-.045, .080), (-.060, .064)], .017, 'metal_fonce', .005)
    plaque(face(-.017, .017, -.110, -.020, .056, .074, 'l'), 0, 1, 0, 1, 'noir', .001)
    barre((-.014, .012, .062), (-.034, .022, .046), .009, .009, 'acier')
    pontet(.012, .066, -.026, .012)
    bloc(-.013, .013, -.140, -.076, -.022, .012, 'metal_fonce', 'u')
    # Canon long et mince, frein de bouche.
    tour([(.200, .014), (.330, .010), (.800, .008)], 6, 'metal_fonce', z=.062)
    tour([(.786, .014), (.842, .013)], 8, 'noir', z=.062)
    for a in (.800, .820):
        bloc(-.0150, .0150, -a - .006, -a, .056, .068, 'gris', 'ud')
    # Grosse lunette : corps, bonnettes, éclat de verre, tourelle.
    z = .122
    tour([(-.075, .021), (-.020, .019), (-.010, .013), (.110, .013), (.135, .026), (.215, .026)], 8, 'noir', z=z)
    tour([(.212, .021), (.217, .021)], 8, 'verre_clair', z=z)
    tour([(-.077, .015), (-.072, .015)], 8, 'verre_clair', z=z)
    tour([(z + .010, .010), (z + .030, .010)], 6, 'gris', z=-.050, axe='z')
    for a in (.010, .092):
        bloc(-.009, .009, -a - .012, -a, .078, z - .008, 'gris_fonce', 'ud')
    # Bipied replié.
    for x in (-.014, .014):
        barre((x, -.425, .014), (x * 1.4, -.240, -.004), .008, .008, 'metal')
    fusion('arme_precision')
    clan.empty('bouche', (0, -.845, .062))
    clan.empty('ejection', (-.022, -.065, .068))
    clan.empty('main_gauche', (0, -.300, .010))
    exporter('arme_precision')


def revolver():
    debut()
    # Carcasse claire, barillet saillant, crosse en bois.
    profil([(-.040, .018), (.092, .014), (.098, .024), (.098, .066), (-.020, .070), (-.046, .050)], .013, 'acier', .003)
    profil([(-.038, .022), (.004, .018), (-.012, -.030), (-.022, -.086), (-.074, -.082), (-.060, -.030)], .018, 'bois', .006)
    tour([(.016, .0235), (.022, .0250), (.066, .0250), (.074, .021)], 12, 'acier', z=.043)
    for i in range(6):
        t = math.pi * (i + .5) / 3
        c, s = math.cos(t), math.sin(t)
        barre((.0215 * c, -.028, .043 + .0215 * s), (.0215 * c, -.0705, .043 + .0215 * s), .009, .009, 'metal_fonce', vers=(c, 0, s), bouts=False)
    # Canon épais et carter d'éjecteur.
    tour([(.094, .012), (.200, .011)], 8, 'acier', z=.056)
    profil([(.094, .024), (.182, .028), (.190, .038), (.190, .048), (.094, .048)], .008, 'metal', .002)
    tour([(.196, .007), (.2015, .007)], 6, 'noir', z=.056)
    bloc(-.003, .003, -.196, -.174, .066, .077, 'metal_fonce', 'd')
    bloc(-.006, .006, .000, .018, .068, .075, 'metal_fonce', 'd')
    # Chien, pontet, détente, vis de crosse.
    barre((0, .036, .056), (0, .058, .078), .010, .011, 'metal_fonce')
    pontet(.006, .052, -.020, .016, 'metal')
    for s in (-1, 1):
        a, b = sorted((s * .017, s * .0195))
        bloc(a, b, .022, .034, -.040, -.028, 'laiton', 'l' if s > 0 else 'r')
    fusion('arme_revolver')
    clan.empty('bouche', (0, -.202, .056))
    exporter('arme_revolver')


def couteau():
    debut()
    # Lame large, tranchant plus clair, garde et manche.
    profil([(.058, .016), (.058, -.018), (.150, -.020), (.186, -.008), (.202, .010), (.160, .018)], .0035, 'acier')
    for s in 'rl':
        q = face(-.0035, .0035, -.202, -.058, -.020, .018, s)
        p = [(.0, .02), (.64, 0), (.89, .32), (.98, .72), (.62, .34), (.0, .30)]  # u depuis la garde
        decal(q, [(1 - u, v) for u, v in reversed(p)] if s == 'r' else p, 'blanc', .0006)
        plaque(q, *((.30, .92) if s == 'r' else (.08, .70)), .66, .78, 'metal_fonce', .0008)
    bloc(-.012, .012, -.062, -.050, -.026, .022, 'laiton')
    profil([(.052, .014), (.052, -.014), (.010, -.019), (-.040, -.014), (-.084, -.020), (-.090, .012), (-.040, .016)], .0115, 'noir', .004)
    for a in (-.055, -.015, .025):
        for s in (-1, 1):
            x0, x1 = sorted((s * .0105, s * .0128))
            bloc(x0, x1, -a - .004, -a + .004, -.004, .004, 'acier', 'l' if s > 0 else 'r')
    tour([(-.098, .012), (-.086, .017)], 8, 'metal', z=-.003)
    fusion('arme_couteau')
    clan.empty('bouche', (0, -.202, .010))
    exporter('arme_couteau')


def bouclier():
    debut()
    # Plaque pliée en trois pans, coins hauts et bas coupés.
    def contour(d):
        pts = [(-.29, .055), (-.17, -.02), (.17, -.02), (.29, .055)]
        return [(x, y + d) for x, y in pts]
    z0, z1, c = .0, 1.10, .09
    def col(i, d):
        x, y = contour(d)[i]
        coin = c if i in (0, 3) else 0
        return (x, y, z0 + coin), (x, y, z1 - coin)
    v, f = [], []
    for d in (0, .028):
        for i in range(4):
            v += col(i, d)
    for i in range(3):
        a, b = 2 * i, 2 * i + 2
        f += [(a, b, b + 1, a + 1), (a + 8, a + 9, b + 9, b + 8), (a, a + 8, b + 8, b), (a + 1, b + 1, b + 9, a + 9)]
    f += [(0, 1, 9, 8), (6, 14, 15, 7)]
    garde(clan.mesh('plaque', v, f, 'gris_nuit'))
    av = contour(0)
    pans = [((av[i][0], av[i][1], 0), (av[i + 1][0], av[i + 1][1], 0), (av[i + 1][0], av[i + 1][1], 1.1), (av[i][0], av[i][1], 1.1)) for i in range(3)]
    # Bande blanche horizontale sur les trois pans.
    for p in pans:
        plaque(p, 0, 1, .475, .60, 'blanc', .003)
        plaque(p, 0, 1, .455, .475, 'gris_clair', .003)
    # Hublot blindé.
    bloc(-.160, .160, -.040, -.018, .750, .950, 'metal_fonce', 'b')
    plaque(face(-.135, .135, -.040, 0, .775, .925, 'f'), 0, 1, 0, 1, 'verre_clair', .002)
    decal(face(-.135, .135, -.040, 0, .775, .925, 'f'), [(.55, 0), (.68, 0), (.86, 1), (.73, 1)], 'fenetre_froide', .004)
    # Boulons, éraflures, renfort bas.
    for x in (-.135, .135):
        for z in (.10, .42, 1.03):
            tour([(.018, .013), (.030, .010)], 6, 'gris', x=x, z=z)
    plaque(pans[1], .04, .96, .02, .055, 'gris_fonce', .003)
    for a, b in ((.20, .20), (.30, .17), (.62, .30)):
        decal(pans[1], [(a, b), (a + .03, b), (a + .24, b + .08), (a + .22, b + .085)], 'gris_fonce', .003)
    # Poignées au dos, brassard.
    for z in (.44, .72):
        bloc(-.10, -.075, .008, .072, z, z + .03, 'noir', 'f')
        bloc(.075, .10, .008, .072, z, z + .03, 'noir', 'f')
        bloc(-.10, .10, .062, .086, z - .005, z + .035, 'cuir')
    fusion('bouclier')
    exporter('bouclier', dos=True)


def fumigene():
    debut()
    tour([(0, .034), (.008, .038), (.140, .038), (.150, .030)], 8, 'gris', axe='z')
    tour([(.085, .0395), (.112, .0395)], 8, 'blanc', axe='z', bouts=False)
    tour([(.020, .0392), (.030, .0392)], 8, 'gris_fonce', axe='z', bouts=False)
    tour([(.148, .016), (.182, .014)], 6, 'metal_fonce', axe='z')
    # Cuillère et goupille.
    bloc(-.010, .010, -.012, .030, .180, .188, 'acier')
    barre((0, .028, .184), (0, .043, .060), .018, .005, 'acier')
    tour([(.012, .017), (.016, .017)], 8, 'laiton', x=.0, z=.172, axe='x', bouts=False)
    tour([(.016, .017), (.0161, .010)], 8, 'laiton', x=.0, z=.172, axe='x', bouts=False)
    fusion('fumigene')
    exporter('fumigene')


for f in (fusil_assaut, precision, revolver, couteau, bouclier, fumigene):
    f()
