"""Les Terrasses : barres et tours repeintes, balcons vivants, pignons à fresques, halls orangés, château d'eau peint.

Pièces propres au quartier, ajoutées à la boîte sans la modifier. Lettres de façade :
`c` fenêtre de logement, `p` porte-fenêtre, `k` balcon coloré et ce qu'on y laisse. Les fresques sont des formes plates posées sur un mur.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _boite import Boite, lettre  # noqa: E402
from _quartier import Quartier  # noqa: E402

q = Quartier('terrasses')

# Chez chacun sa lampe : une fenêtre allumée n'a pas la couleur de la voisine.
LUEURS = ['fenetre_chaude'] * 9 + ['jaune', 'jaune', 'orange', 'orange', 'rose', 'ecran', 'ecran', 'fenetre_froide', 'phare']
LINGE = ['blanc_sale', 'rouge', 'bleu', 'jaune', 'rose', 'petrole', 'orange']


def piece(f):
    """Ajoute une pièce à la boîte, sous son nom."""
    setattr(Boite, f.__name__, f)
    return f


# ------------------------------------------------------------------ Façades
def vitre(b, x, z, w, h, s, y=-.05):
    r = b.r
    on = r.random() < s['clair']
    b.quad(x, z, x + w, z + h, y, r.choice(LUEURS) if on else r.choice(['verre', 'verre', 'verre_clair', 'verre_bleu']), on)
    k = r.random()
    if k < .16:    # store à moitié baissé
        b.quad(x, z + h * r.uniform(.35, .7), x + w, z + h, y - .02, r.choice(['tissu_beige', 'gris_clair', 'orange', 'jaune', 'volet_bleu']))
    elif k < .32:  # rideau
        b.quad(x, z, x + w * r.uniform(.2, .4), z + h, y - .02, r.choice(['tissu_beige', 'rouge', 'creme', 'petrole']))
    if not s['eco']:
        b.quad(x + w / 2 - .04, z, x + w / 2 + .04, z + h, y - .035, s['cadre'])


@lettre('c', 'fenêtre de logement')
def p_cite(b, x0, x1, z, h, s, w=None, bas=None, haut=None):
    w = min(w or s['lf'], x1 - x0 - .25)
    x, a = (x0 + x1 - w) / 2, z + (s['appui'] if bas is None else bas)
    hh = haut or s['hf']
    if s['tour'] != s['mur']:
        b.quad(x - .1, a - .1, x + w + .1, a + hh + .1, -.03, s['tour'])
    vitre(b, x, a, w, hh, s)
    if s.get('panneaux') and bas is None and z > 1:   # allège de couleur
        b.quad(x - .1, z + .04, x + w + .1, a - .1, -.03, b.r.choice(s['panneaux']))


@lettre('p', 'porte-fenêtre de logement')
def p_porte_fenetre(b, x0, x1, z, h, s):
    p_cite(b, x0, x1, z, h, s, min(1.8, x1 - x0 - .4), .12, 2.1)


@lettre('j', 'second hall, plus simple')
def p_petit_hall(b, x0, x1, z, h, s):
    c = (x0 + x1) / 2
    b.quad(c - .95, z + .05, c + .95, z + 2.85, -.03, s['tour'])
    for k in (-.8, .05):
        b.quad(c + k, z + .05, c + k + .75, z + 2.7, -.05, s['porte'])
        b.quad(c + k + .1, z + .9, c + k + .65, z + 2.55, -.07, 'fenetre_chaude', True)


@lettre('s', 'porte de service, légère')
def p_service_leger(b, x0, x1, z, h, s):
    c = (x0 + x1) / 2
    b.quad(c - .6, z + .05, c + .6, z + 2.3, -.03, 'beton')
    b.quad(c - .48, z + .05, c + .48, z + 2.15, -.05, 'metal_fonce')
    b.box((1.4, .5, .08), (c, -.25, z + 2.4), 'beton_clair', sans='bd')


@lettre('k', 'balcon de couleur')
def p_balcon_vivant(b, x0, x1, z, h, s):
    p_porte_fenetre(b, x0, x1, z, h, s)
    loge(b, x0 + .1, x1 - .1, z, s['prof'], b.r.choice(s['balcons']))
    if b.r.random() < .48:
        vie(b, x0 + .1, x1 - .1, z, s['prof'])


def loge(b, x0, x1, z, p, color, nez='beton_clair', h=.98):
    """Garde-corps plein sur sa dalle, en six faces : on ne voit jamais le dessous ni le dos."""
    b.quad(x0, z - .14, x1, z + .04, -p, nez)
    b.quad(x0, z + .04, x1, z + h, -p, color)
    b.face([(x0, 0, z - .14), (x0, -p, z - .14), (x0, -p, z + h), (x0, 0, z + h)], color)
    b.face([(x1, -p, z - .14), (x1, 0, z - .14), (x1, 0, z + h), (x1, -p, z + h)], color)
    b.plat(x0, -p, x1, 0, z + .02, 'trottoir')
    b.plat(x0, -p, x1, -p + .07, z + h, 'blanc_sale')


def vie(b, x0, x1, z, p):
    """Linge, plantes, parabole, vélo, store : un balcon habité."""
    r, k = b.r, b.r.random()
    if k < .3:
        x, y = x0 + .15, -p - .12
        b.quad(x0, z + 1.12, x1, z + 1.15, y, 'noir')
        while x < x1 - .4:
            w, h = r.uniform(.28, .5), r.uniform(.45, .95)
            b.quad(x, z + 1.12 - h, x + w, z + 1.12, y - .02, r.choice(LINGE))
            x += w + r.uniform(.06, .3)
    elif k < .6:   # jardinières débordantes
        n = max(2, round((x1 - x0) / .8))
        for i in range(n):
            a = x0 + (x1 - x0) * (i + .5) / n
            b.box((.55, .34, r.uniform(.25, .55)), (a, -p + .02, z + .9), r.choice(['feuillage', 'vert', 'vert']), haut=r.choice(['vert', 'rouge', 'rose', 'jaune']), sans='bd')
    elif k < .8:   # parabole
        with b.at((r.uniform(x0 + .4, x1 - .4), -p - .16, z + 1.0), r.choice([-28, 20]), -22):
            b.disque(0, 0, .4, 0, 'blanc_sale', n=7)
            b.face([(.4 * math.cos(-2 * math.pi * (i + .5) / 7), .02, .4 * math.sin(-2 * math.pi * (i + .5) / 7)) for i in range(7)], 'gris_clair')
            b.box((.06, .2, .06), (0, -.12, -.2), 'metal_fonce', sans='bd')
    else:          # store de toile
        c = r.choice([('orange', 'blanc_sale'), ('jaune', 'blanc_sale'), ('petrole', 'creme'), ('rouge', 'creme')])
        n = max(2, round((x1 - x0) / .7))
        for i in range(n):
            a, d = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            b.face([(a, -p - .1, z + 1.95), (d, -p - .1, z + 1.95), (d, 0, z + 2.5), (a, 0, z + 2.5)], c[i % 2])


@piece
def filants(b, x0, x1, z, dz, n, p=1.1, colors=('petrole',), cloisons=4, part=.42):
    """Balcons filants superposés, cloisons entre voisins, un peu de vie à chaque étage."""
    for i in range(n):
        a = z + i * dz
        loge(b, x0, x1, a, p, colors[i % len(colors)])
        for k in range(1, cloisons):
            x = x0 + (x1 - x0) * k / cloisons
            b.box((.07, p - .08, 1.9), (x, -p / 2, a + .02), 'blanc_sale', sans='bd')
        for k in range(cloisons):
            if b.r.random() < part:
                vie(b, x0 + (x1 - x0) * k / cloisons + .2, x0 + (x1 - x0) * (k + 1) / cloisons - .2, a, p)


@piece
def cage(b, x, z, dz, n, w=1.3, tour='blanc_sale'):
    """Cage d'escalier vitrée, de haut en bas : toujours allumée par endroits."""
    b.quad(x - w / 2 - .14, z, x + w / 2 + .14, z + n * dz, -.03, tour)
    for i in range(n):
        on = b.r.random() < .6
        b.quad(x - w / 2, z + i * dz + .14, x + w / 2, z + (i + 1) * dz - .14, -.05, 'orange' if on else 'verre_clair', on)
        b.quad(x - w / 2, z + (i + .5) * dz - .05, x + w / 2, z + (i + .5) * dz + .05, -.07, tour)


@piece
def plante(b, x, y, l=2.4, z=.05):
    """Bac de pied d'immeuble, en trois boîtes : les arbustes ronds coûtent trop cher ici."""
    b.box((l, .6, .45), (x, y, z), 'bois', haut='bois_fonce', sans='b')
    for i, (k, h, c) in enumerate(((-.28, .5, 'feuillage'), (.06, .75, 'vert'), (.34, .45, 'vert_fonce'))):
        b.box((l * .3, .42, h), (x + l * k, y, z + .42), c, haut=('vert', 'feuillage', 'rose')[i], sans='b')


@piece
def terrasse_plantee(b, x0, y0, x1, y1, z=0, arbres=1):
    """Carrés de terre et arbustes sur un toit."""
    b.bloc(x0, y0, z, x1, y1, z + .3, 'bois_clair', haut='gazon')
    n = max(2, round(max(x1 - x0, y1 - y0) / 1.6))
    long = x1 - x0 >= y1 - y0
    for i in range(n):
        t = (i + .5) / n
        x, y = (x0 + (x1 - x0) * t, (y0 + y1) / 2 + b.r.uniform(-.4, .4)) if long else ((x0 + x1) / 2 + b.r.uniform(-.4, .4), y0 + (y1 - y0) * t)
        b.box((b.r.uniform(.6, 1.1), b.r.uniform(.6, 1.1), b.r.uniform(.3, .8)), (x, y, z + .3), b.r.choice(['feuillage', 'vert_fonce', 'vert']), haut=b.r.choice(['vert', 'feuillage', 'rose', 'jaune']), rz=b.r.uniform(0, 60))
    for i in range(arbres):
        b.arbuste(x0 + (x1 - x0) * (i + .7) / (arbres + .4), y0 + (y1 - y0) * (i + .7) / (arbres + .4), z + .3, 1.8)


@piece
def dos_peint(b, L, z0, z1, couleurs, linge=5):
    """Arrière d'une barre : bandes de couleur derrière les fenêtres, linge aux étages."""
    for x, w, c in ((L * .1, 2.9, 0), (L * .5, 6.4, 1), (L * .9, 2.9, 0)):
        b.quad(x - w / 2, z0, x + w / 2, z1, -.018, couleurs[c])
    for i in range(0 if b.simple else linge):
        x, z = L * (.1 + .16 * b.r.choice([0, 1.5, 2.5, 3.5, 5])), z0 + 2.7 * b.r.randrange(1, 7) + .55
        for k in range(4):
            b.quad(x - 1 + k * .5, z - b.r.uniform(.5, .9), x - .62 + k * .5, z, -.25, b.r.choice(LINGE))


@piece
def auvent_hall(b, x, z=3.0, w=4.2, p=1.9, color='orange', numero=None):
    """Auvent de hall : la lumière orangée tombe sur le seuil."""
    b.box((w, p, .2), (x, -p / 2, z), color, sans='bd', haut='blanc_sale')
    b.box((w - .3, p - .3, .04), (x, -p / 2, z - .05), 'neon_orange', True, sans='td')
    for k in (-1, 1):
        b.box((.14, .14, z), (x + k * (w / 2 - .2), -p + .2, 0), 'metal_fonce', sans='bt')
    if numero:
        b.texte(numero, .8, (x, -p - .01, z + .3), 'blanc_sale', saillie=.02, e=.14, dos=True)


# ------------------------------------------------------------------ Fresques. Repère du mur : x de 0 à L, z du sol au toit.
def dans(L, x):
    return min(max(x, .03), L - .03)


@piece
def au_mur(b, plan, cote, nom, *a, **k):
    """Une garniture sur un côté d'un volume, visible de loin aussi."""
    x0, y0, x1, y1 = plan
    p, an, L = {'avant': ((x0, y0), 0, x1 - x0), 'droite': ((x1, y0), 90, y1 - y0), 'arriere': ((x1, y1), 180, x1 - x0), 'gauche': ((x0, y1), 270, y1 - y0)}[cote]
    with b.at((*p, 0), an):
        getattr(b, nom)(L, *a, **k)


def vagues(b, L, z, n, haut, color, y, creux=.5, phase=0.0, bas=None):
    """Bande de vagues à crêtes rondes, pleine jusqu'en bas."""
    m = n * 4
    pts = [(L * i / m, z + haut * abs(math.sin(math.pi * (i / 4 + phase))) ** creux) for i in range(m + 1)]
    b.forme([(0, bas or 0), (L, bas or 0)] + pts[::-1], y, color)


@piece
def fresque_portrait(b, L, z0, z1, fond='petrole', peau='bois', cheveux='bleu_fonce'):
    """Un profil de femme dont la chevelure devient jardin."""
    b.quad(0, z0, L, z1, -.03, fond)
    b.disque(L * .58, z0 + 10.6, L * .4, -.045, 'jaune', n=8 if b.simple else 18)
    U = 13.2
    P = lambda pts: [(dans(L, (x - .245) * U), z0 + z * U) for x, z in pts]
    face = [(.29, 0), (.585, 0), (.565, .15), (.655, .185), (.715, .225), (.712, .275), (.748, .30), (.725, .325), (.75, .355), (.72, .385), (.8, .415), (.806, .44), (.715, .55), (.722, .60), (.685, .70), (.5, .74), (.3, .66), (.27, .3)]
    if b.simple:
        b.forme(P([(.29, 0), (.58, 0), (.8, .43), (.68, .7), (.3, .66)]), -.06, peau)
        b.forme([(0, z0 + 6), (L * .55, z0 + 9), (L * .95, z0 + 14), (L * .7, z1 - 1), (L * .1, z1 - 2)], -.075, cheveux)
        return
    b.forme(P(face), -.06, peau)
    b.forme(P([(.245, .1), (.33, .16), (.4, .36), (.44, .52), (.6, .62), (.69, .67), (.72, .74), (.8, .86), (.79, 1.0), (.88, 1.12), (.8, 1.26), (.86, 1.4), (.7, 1.5), (.62, 1.44), (.5, 1.54), (.36, 1.44), (.245, 1.5)]), -.075, cheveux)
    b.forme(P([(.60, .515), (.70, .50), (.71, .52), (.61, .54)]), -.075, 'noir')        # paupière
    b.forme(P([(.60, .575), (.71, .575), (.70, .595), (.61, .60)]), -.075, cheveux)      # sourcil
    b.forme(P([(.67, .31), (.748, .30), (.725, .325), (.75, .355), (.68, .345)]), -.075, 'rouge')
    b.disque(*P([(.455, .33)])[0], .55, -.09, 'orange', n=8)
    b.disque(*P([(.455, .33)])[0], .26, -.105, fond, n=6)
    for (x, z), r, c in zip([(.36, .80), (.57, .90), (.42, 1.08), (.68, 1.10), (.32, 1.30), (.56, 1.32), (.74, 1.36)], [1.05, 1.25, .95, 1.1, 1.15, 1.3, .7], ['rose', 'orange', 'jaune', 'rouge', 'orange', 'rose', 'jaune']):
        x, z = P([(x, z)])[0]
        x = min(max(x, r + .1), L - r - .1)
        for i in range(5):   # pétales
            a = 2 * math.pi * i / 5 + r
            b.disque(x + math.cos(a) * r * .56, z + math.sin(a) * r * .56, r * .47, -.09 - .002 * i, c, n=5)
        b.disque(x, z, r * .3, -.108, 'creme' if c != 'jaune' else 'rouge_fonce', n=6)
    for x, z, a in [(.30, .98, 60), (.50, .74, 30), (.72, .95, -10), (.48, 1.20, 100), (.76, 1.22, 40), (.44, 1.42, 70)]:
        feuille(b, L, *P([(x, z)])[0], 2.0, .5, a, 'vert', -.085)


def feuille(b, L, x, z, l, w, a, color, y, nervure=None):
    """Feuille pointue de longueur `l`, inclinée de `a` degrés."""
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    pts = [(0, 0), (.3, -w * .8), (.6, -w * .75), (1, 0), (.6, w * .75), (.3, w * .8)]
    T = lambda u, v: (dans(L, x + u * l * c - v * s), z + u * l * s + v * c)
    b.forme([T(u, v) for u, v in pts], y, color)
    if nervure:
        b.forme([T(.04, -.05), (T(.92, 0)), T(.04, .05)], y - .012, nervure)


@piece
def fresque_grues(b, L, z0, z1, fond='creme'):
    """Trois grues blanches devant un grand soleil, sur des vagues."""
    b.quad(0, z0, L, z1, -.03, fond)
    b.disque(L * .5, z0 + (z1 - z0) * .60, L * .41, -.045, 'orange', n=8 if b.simple else 20)
    if b.simple:
        b.quad(0, z0, L, z0 + (z1 - z0) * .24, -.06, 'petrole')
        return
    b.disque(L * .5, z0 + (z1 - z0) * .60, L * .30, -.055, 'jaune', n=16)
    for z, haut, n, c, y, f in ((5.6, .9, 4, 'volet_bleu', -.06, .1), (3.9, 1.0, 3, 'petrole', -.075, .35), (2.0, .9, 4, 'bleu_fonce', -.09, 0)):
        vagues(b, L, z0 + z, n, haut, c, y, phase=f, bas=z0)
    for x, z, k, m in ((.40, .74, 1.25, 1), (.66, .55, 1.0, 1), (.30, .45, .8, 1)):
        x, z = L * x, z0 + (z1 - z0) * z
        T = lambda pts: [(dans(L, x + u * k * m), z + v * k) for u, v in pts]
        b.forme(T([(-1.6, -.25), (-.3, -.35), (.9, .05), (2.5, .55), (2.6, .7), (.7, .35), (-.4, .25)]), -.09, 'blanc')      # corps et cou
        b.forme(T([(-.5, .1), (.5, .15), (.1, 1.6), (-.9, 3.0), (-1.2, 1.7)]), -.10, 'blanc_sale')                          # aile haute
        b.forme(T([(-1.2, 1.7), (-.9, 3.0), (-1.7, 2.5), (-1.75, 1.8)]), -.115, 'noir')
        b.forme(T([(-.4, -.2), (-1.0, -1.7), (.3, -2.4), (.6, -.1)]), -.10, 'blanc')                                         # aile basse
        b.forme(T([(-1.0, -1.7), (-.6, -2.4), (.3, -2.4)]), -.115, 'noir')
        b.forme(T([(2.45, .5), (3.2, .72), (2.55, .74)]), -.10, 'rouge')
        b.forme(T([(-1.6, -.25), (-2.9, -.45), (-2.9, -.3), (-1.5, -.1)]), -.10, 'gris_nuit')


@piece
def fresque_carpe(b, L, z0, z1, fond='bleu_fonce'):
    """Une carpe qui remonte le mur entre les nénuphars."""
    H = z1 - z0
    b.quad(0, z0, L, z1, -.03, fond)
    S = lambda t: (L * .5 + L * .17 * math.sin(t * 5.2 + .4), z0 + H * (.16 + .66 * t))
    larg = lambda t: L * .235 * math.sin(math.pi * min(1, .1 + t * .92)) ** .8 * (1.0 if t > .25 else .55 + 1.8 * t)
    n = 4 if b.simple else 12

    def ruban(t0, t1, k0, k1, m, color, y):
        g, d = [], []
        for i in range(m + 1):
            t = t0 + (t1 - t0) * i / m
            (x, z), (xx, zz) = S(t), S(t + .01)
            u = math.hypot(xx - x, zz - z)
            nx, nz = -(zz - z) / u, (xx - x) / u
            w = larg(t)
            g.append((dans(L, x + nx * w * k0), z + nz * w * k0))
            d.append((dans(L, x + nx * w * k1), z + nz * w * k1))
        for i in range(m):
            b.forme([d[i], d[i + 1], g[i + 1], g[i]], y, color)
    if not b.simple:
        for x, z, r in ((.24, .30, 1.5), (.8, .80, 1.7), (.22, .9, 1.2)):   # ronds dans l'eau
            x, r = L * x, min(r, L * x - .1, L * (1 - x) - .1)
            b.disque(x, z0 + H * z, r, -.04, 'petrole', n=12)
            b.disque(x, z0 + H * z, r * .8, -.05, fond, n=12)
        for s in (-1, 1):   # nageoires
            for t, l in ((.62, 2.9), (.36, 1.8)):
                x, z = S(t)
                b.forme([(dans(L, x + s * a), z + c) for a, c in ((.6, -.5), (1.2 + l * .7, -l), (1.0 + l * .8, -l * .45), (.6, .7))][::s], -.055, 'orange')
    x, z = S(0)
    b.forme([(dans(L, x + a), z + c) for a, c in ((-.5, .8), (-2.6, -2.3), (-1.0, -1.7), (.1, -2.9), (.9, -1.5), (2.4, -1.9), (.5, .8))], -.06, 'orange')
    ruban(0, 1, 1, -1, n, 'blanc_sale', -.07)
    ruban(.55, .85, .95, -.5, 1 if b.simple else 4, 'orange', -.085)
    ruban(.16, .4, .5, -.95, 1 if b.simple else 3, 'orange', -.085)
    if b.simple:
        return
    ruban(.88, .97, .7, -.7, 2, 'rouge', -.095)
    for s in (-1, 1):
        x, z = S(.93)
        b.disque(x + s * 1.0, z, .24, -.11, 'noir', n=6)
    for x, z, r, c in ((.14, .12, 1.3, 'vert'), (.8, .10, 1.7, 'crepi_vert'), (.84, .47, 1.2, 'vert'), (.15, .62, 1.0, 'crepi_vert')):   # nénuphars
        x, z, r = L * x, z0 + H * z, min(r, L * x - .05, L * (1 - x) - .05)
        b.forme([(x, z)] + [(x + r * math.cos(a), z + r * math.sin(a)) for a in [math.radians(20 + 320 * i / 9) for i in range(10)]], -.10, c)
        b.disque(x - r * .2, z + r * .15, r * .32, -.115, 'rose', n=5)


@piece
def fresque_mosaique(b, L, z0, z1, cols=3, couleurs=('creme', 'orange', 'petrole', 'jaune', 'rouge', 'volet_bleu', 'bleu_fonce')):
    """Quarts de cercle en damier, comme un carrelage géant."""
    n = max(2, round((z1 - z0) / (L / cols)))
    w, h = L / cols, (z1 - z0) / n
    if b.simple:
        for j in range(3):
            b.quad(0, z0 + (z1 - z0) * j / 3, L, z0 + (z1 - z0) * (j + 1) / 3, -.03, couleurs[1 + j])
        return
    for j in range(n):
        for i in range(cols):
            f, a, c = b.r.sample(couleurs, 3)
            x, z, k = i * w, z0 + j * h, b.r.randrange(4)
            b.quad(x, z, x + w, z + h, -.03, f)
            ox, oz, d = [(x, z, 0), (x + w, z, 90), (x + w, z + h, 180), (x, z + h, 270)][k]
            for m, (r, col) in enumerate(((1.0, a), (.55, c))):
                b.forme([(ox, oz)] + [(ox + r * w * math.cos(math.radians(d + 18 * t)), oz + r * h * math.sin(math.radians(d + 18 * t))) for t in range(6)], -.045 - .015 * m, col)


@piece
def fresque_feuilles(b, L, z0, z1, fond='jaune'):
    """Grandes feuilles qui montent du sol, un oiseau rouge posé dedans."""
    H = z1 - z0
    b.quad(0, z0, L, z1, -.03, fond)
    F = [(.12, .02, .52, 78, 'petrole'), (.88, .0, .55, 102, 'bleu_fonce'), (.5, .0, .72, 88, 'vert_fonce'), (.25, .0, .44, 58, 'vert'), (.72, .02, .42, 124, 'crepi_vert'), (.45, .36, .5, 68, 'petrole'), (.55, .40, .44, 112, 'vert')]
    for i, (x, z, l, a, c) in enumerate(F[:3] if b.simple else F):
        feuille(b, L, L * x, z0 + H * z, H * l, L * .17, a, c, -.045 - .012 * i, None if b.simple else 'creme')
    if b.simple:
        return
    b.disque(L * .74, z0 + H * .84, L * .13, -.04, 'orange', n=14)
    x, z = L * .5, z0 + H * .56
    T = lambda pts: [(dans(L, x + u), z + v) for u, v in pts]
    b.forme(T([(-.7, -1.4), (.3, -1.0), (.9, .2), (.8, 1.2), (.2, 1.6), (-.4, 1.2), (-.8, 0)]), -.15, 'rouge')
    b.forme(T([(-.7, -1.4), (-1.3, -3.6), (-.7, -3.8), (-.1, -1.2)]), -.145, 'rouge_fonce')
    b.forme(T([(-.8, .1), (-.5, -1.2), (.3, -.6), (.2, .7)]), -.165, 'bleu')
    b.forme(T([(.7, .8), (1.5, .75), (.75, 1.25)]), -.165, 'jaune')
    b.disque(x + .4, z + 1.1, .13, -.17, 'noir', n=5)


@piece
def fresque_bandes(b, L, z0, z1, couleurs=('orange', 'jaune', 'creme', 'volet_bleu', 'petrole'), pente=.32):
    """Bandes obliques, du rouge du couchant au bleu : la tour se repère à sa tranche."""
    n = len(couleurs)
    b.quad(0, z0, L, z1, -.03, couleurs[0])
    if b.simple and z1 - z0 < 12:
        return b.quad(0, (z0 + z1) / 2, L, z1, -.05, couleurs[-2])
    d, h = L * pente, (z1 - z0) / n
    for i in range(1, n):
        a = z0 + i * h
        b.forme([(0, a - d / 2), (L, a + d / 2), (L, z1), (0, z1)], -.03 - .012 * i, couleurs[i])


@piece
def fresque_disque(b, L, z0, z1):
    """Un vinyle et ses ondes : l'atelier de musique."""
    c, z, r = L * .5, (z0 + z1) / 2, min(L * .4, (z1 - z0) * .46)
    b.quad(0, z0, L, z1, -.03, 'bleu_fonce')
    if b.simple:
        return b.disque(c, z, r, -.05, 'orange')
    for i, (k, col) in enumerate(((1, 'orange'), (.88, 'noir'), (.6, 'gris_nuit'), (.36, 'jaune'), (.1, 'noir'))):
        b.disque(c, z, r * k, -.045 - .012 * i, col, n=16 if i < 3 else 10)
    for s in (-1, 1):
        for i in range(5):
            h = (z1 - z0) * (.14 + .12 * ((i * 2) % 3))
            x = c + s * (r + .35 + i * .42)
            if .15 < x < L - .15:
                b.quad(x - .11, z - h, x + .11, z + h, -.05, ('rose', 'jaune', 'orange')[i % 3])


@piece
def lueurs_loin(b, L, z0, z1, n=8):
    """De loin, la nuit : quelques fenêtres de plus, de plusieurs couleurs."""
    for i in range(n):
        x, z = b.r.uniform(.5, L - 1.7), z0 + 2.7 * b.r.randrange(int((z1 - z0) / 2.7)) + .9
        b.quad(x, z, x + 1.2, z + 1.3, -.09, LUEURS[(i * 5) % len(LUEURS)], True)


# ------------------------------------------------------------------ Château d'eau
@piece
def chateau_eau(b, R=5.75):
    """Fût en vrille, cuve évasée où tournent des vagues au couchant. Deux lignes de crête restent allumées la nuit."""
    T, n = math.tau, 8 if b.simple else 24
    P = [(0, 2.9), (1.2, 2.25), (18.2, 1.95), (24.4, R), (30.6, R), (31.2, R - .25)]

    def rayon(z):
        for (a, r), (c, s) in zip(P, P[1:]):
            if z <= c:
                return r + (s - r) * (z - a) / (c - a)
        return P[-1][1]
    pt = lambda t, z, e=0: (math.cos(t) * (rayon(z) + e), math.sin(t) * (rayon(z) + e), z)

    def coupe(poly, z, dessus):
        out = []
        for i, (t, a) in enumerate(poly):
            u, c = poly[i - 1]
            if (a > z) != (c > z):
                k = (z - c) / (a - c)
                out.append((u + (t - u) * k, z))
            if (a >= z) == dessus or a == z:
                out.append((t, a))
        return [p for i, p in enumerate(out) if math.dist(p, out[i - 1]) > 1e-4]

    def nappe(m, bords, couleurs, z0, z1, e=0.0, neon=False, coudes=()):
        """Bandes entre les courbes `bords`, sur `m` facettes, coupées aux coudes du profil."""
        for i in range(m):
            t0, t1 = T * i / m, T * (i + 1) / m
            for f, g, c in zip(bords, bords[1:], couleurs):
                poly = [(t0, f(t0)), (t1, f(t1)), (t1, g(t1)), (t0, g(t0))]
                poly = coupe(coupe(poly, z0, True), z1, False) if min(p[1] for p in poly) < z0 or max(p[1] for p in poly) > z1 else poly
                morceaux = [poly]
                for z in coudes:
                    morceaux = [p for q_ in morceaux for p in ((coupe(q_, z, True), coupe(q_, z, False)) if len(q_) > 2 and min(k[1] for k in q_) < z < max(k[1] for k in q_) else (q_,))]
                for p in morceaux:
                    if len(p) > 2:
                        b.face([pt(t, z, e) for t, z in p], c, neon)
    # Fût : rubans qui montent en tournant
    pas, tours = (10.8, 1) if b.simple else (5.4, 2)
    m = 5 if b.simple else 12
    rub = [lambda t, k=k: k * pas / 3 + tours * pas * t / T - tours * pas for k in range(0, 18 + 3 * tours)]
    nappe(m, rub, [('creme', 'orange', 'petrole')[k % 3] for k in range(len(rub) - 1)], .9, 18.2, coudes=() if b.simple else (1.2,))
    b.anneau(3.3, 0, 3.3, .5, 'beton', 12)
    b.anneau(3.3, .5, 2.4, 1.0, 'beton_clair', 12)
    # Cuve : le ciel, puis la mer
    o = lambda z, h, k, f: (lambda t: z + h * math.sin(k * t + f) + h * .35 * math.sin(2 * k * t + f * 2))
    B = [lambda t: 18.2, o(20.6, .7, 3, 0), o(22.6, .9, 3, .9), o(24.6, 1.0, 3, 1.7), o(26.3, .9, 3, 2.6), o(27.9, .8, 3, 3.3), o(29.3, .5, 3, 4.1), lambda t: 30.6]
    C = ['bleu_fonce', 'petrole', 'volet_bleu', 'blanc_sale', 'rose', 'orange', 'jaune']
    if b.simple:
        nappe(n, [B[0], B[2], B[4], B[5], B[7]], ['bleu_fonce', 'volet_bleu', 'rose', 'orange'], 18.2, 30.6, coudes=(24.4,))
        b.cyl(R - .25, 1.6, (0, 0, 30.6), 'zinc', 8, r2=1)
        return
    nappe(n, B, C, 18.2, 30.6, coudes=(24.4,))
    for f, c in ((B[3], 'neon_cyan'), (B[5], 'neon_orange')):
        nappe(n, [f, lambda t, f=f: f(t) + .13], [c], 18.3, 30.5, .06, True)
    # Trois grands oiseaux blancs devant le couchant
    for j in range(3):
        c = T * (j + .22) / 3
        for pts, col in (([(-.30, 28.4), (-.03, 27.6), (.03, 27.6), (.02, 28.1), (-.12, 28.75)], 'blanc'), ([(-.03, 27.6), (.05, 27.35), (.33, 28.9), (.14, 28.7), (.02, 28.1)], 'blanc'), ([(-.30, 28.4), (-.12, 28.75), (-.24, 29.0)], 'noir'), ([(.14, 28.7), (.33, 28.9), (.25, 29.15)], 'noir')):
            b.face([pt(c + t, z, .07) for t, z in pts], col)
    # Couronne, coupole, lanterne
    b.anneau(R + .3, 30.6, R + .3, 31.0, 'blanc_sale', 20)
    b.anneau(R + .3, 31.0, R - .5, 31.05, 'beton_clair', 20)
    for k in range(2):
        b.anneau(R + .2, 31.5 + .45 * k, R + .2, 31.56 + .45 * k, 'metal_fonce', 16)
        b.anneau(R + .2, 31.56 + .45 * k, R + .2, 31.5 + .45 * k, 'metal_fonce', 16)
    for i in range(14):
        t = T * (i + .5) / 14
        b.box((.07, .07, 1.0), (math.cos(t) * (R + .2), math.sin(t) * (R + .2), 31.0), 'metal_fonce', sans='bt')
    for i, (r0, z0, r1, z1) in enumerate(((R - .5, 31.0, 3.6, 32.1), (3.6, 32.1, 1.0, 32.8))):
        for k in range(16):
            a, c = T * k / 16, T * (k + 1) / 16
            b.face([(r0 * math.cos(a), r0 * math.sin(a), z0), (r0 * math.cos(c), r0 * math.sin(c), z0), (r1 * math.cos(c), r1 * math.sin(c), z1), (r1 * math.cos(a), r1 * math.sin(a), z1)], ('zinc', 'metal')[k % 2])
    b.cyl(1.0, .8, (0, 0, 32.7), 'fenetre_chaude', 8, neon=True)
    b.cyl(1.25, .5, (0, 0, 33.5), 'orange', 8, r2=.1, bouts='b')
    b.tube((0, 0, 33.8), (0, 0, 34.2), .06, 'metal_fonce', 4)
    b.box((.22, .22, .26), (0, 0, 34.2), 'neon_rouge', True, sans='b')
    # Pied : porte de service, échelle à crinoline, projecteurs vers la cuve, bancs ronds
    with b.at((0, -2.28, 0)):
        b.box((1.5, .5, 2.7), (0, 0, .4), 'blanc_sale', sans='bd')
        b.quad(-.55, .5, .55, 2.75, -.27, 'orange')
        b.quad(-.35, 1.7, .35, 2.45, -.29, 'fenetre_chaude', True)
        b.box((1.7, .9, .4), (0, -.2, 0), 'beton_clair', sans='bd')
    for x in (-.28, .28):
        b.tube((2.42, x, 1), (2.15, x, 18.4), .035, 'metal_fonce', 3)
        b.tube((2.15, x, 18.4), (R + .3, x, 24.4), .035, 'metal_fonce', 3)
        b.tube((R + .3, x, 24.4), (R + .3, x, 31.4), .035, 'metal_fonce', 3)
    for i in range(24):
        z = 1.4 + i * 1.25
        r = rayon(z) + (.12 if z < 24.4 else .3)
        b.face([(r, -.28, z), (r, .28, z), (r, .28, z + .08), (r, -.28, z + .08)], 'metal_fonce')
    for i in range(4):
        t = T * (i + .5) / 4
        with b.at((math.cos(t) * 5.0, math.sin(t) * 5.0, 0), math.degrees(t) + 90):
            b.box((2.6, .5, .45), (0, 0, .05), 'beton_clair', haut='bois_clair')
            b.box((.5, .3, .3), (0, 1.0, .05), 'metal_fonce')
            b.plat(-.2, .9, .2, 1.1, .37, 'neon_or', True)


# ------------------------------------------------------------------ Barres et tours
CITE = dict(tour='blanc_sale', cadre='blanc_sale', lf=1.35, hf=1.35, appui=.9, clair=.36, porte='orange')
BA = (-15.4, -4.75, 15.4, 5.3)


def barre(ident, graine, mur, balcons, panneaux, fresques, porte, note, dos, sol='gravier', dessus=(), **k):
    fr = [('au_mur', BA, cote, nom, .5, 22.2) for cote, nom in fresques.items()] + [('au_mur', BA, 'arriere', 'dos_peint', 3.3, 22.2, dos)]
    q.batiment(
        ident, taille=(32, 24.5, 12), graine=graine, sol='trottoir', note=note,
        volumes=[dict(plan=BA, rez=3.3, etages=8, etage=2.7, mur=mur, socle='beton', attique=.6, usure=0, bandeaux=None, descentes=False,
                      facades=dict(avant=['c1.3 c h1.3 h H.9 h h1.3 c c1.3', 'k1.3 c k1.3 c ..9 c k1.3 c k1.3'], droite='.', gauche='.', arriere=['c . s c c . c', 'c1.2 c1.2 c c c1.2 c1.2'], style_arriere=dict(eco=True, panneaux=panneaux)),
                      style={**CITE, 'tour': mur, 'balcons': balcons, 'panneaux': panneaux, 'porte': porte, 'prof': 1.05},
                      toit=('terrasse', dict(creux=.5, sol=sol)),
                      sur=dict(avant=[('cage', 15.4, 3.4, 2.7, 7), ('auvent_hall', 15.4, 3.05, 5.4, 1.6, porte)]),
                      dessus=[('edicule', (-7.5, 2.2, 0), 3.2, 2.6, 1.5, mur), ('edicule', (7.5, 2.2, 0), 3.2, 2.6, 1.5, mur), ('parabole', (-12.8, -2.9, .2), 25), ('parabole', (3.4, -3.4, .2), -20), ('flaque', .5, 1.5, .8, .02), *dessus])],
        pieces=fr + [('plante', -9.4, -5.45, 3), ('plante', 9.4, -5.45, 3)],
        loin=fr + [('au_mur', BA, 'avant', 'lueurs_loin', 3.3, 22, 7), ('au_mur', BA, 'arriere', 'lueurs_loin', 3.3, 22, 5)], **k)


barre('terrasses_barre_a', 5, 'blanc_sale', ['orange', 'jaune', 'orange', 'creme'], ['orange', 'jaune', 'creme'], dict(gauche='fresque_portrait', droite='fresque_grues'), 'orange',
      'Barre blanche, balcons orange et jaunes, grand hall éclairé au milieu. Pignons : le profil au jardin, les trois grues.', ('jaune', 'orange'),
      dessus=[('champ_solaire', -4.2, -2.0, 0, 3, 1)])
barre('terrasses_barre_b', 12, 'creme', ['petrole', 'volet_bleu', 'petrole', 'blanc_sale'], ['petrole', 'volet_bleu', 'ocre'], dict(gauche='fresque_carpe', droite='fresque_mosaique'), 'petrole',
      'Barre crème, balcons bleu pétrole, potager sur le toit. Pignons : la carpe, le carrelage géant.', ('volet_bleu', 'petrole'), sol='gazon',
      dessus=[('terrasse_plantee', -4.8, -3.4, 4.6, -.6, 0, 2), ('table_ronde', 12.0, -1.6, 0)])

# Barre à redans, 44 m : six étages, puis quatre et un toit-jardin
B1, B2 = (-21.4, -4.6, 3.0, 5.3), (3.0, -3.4, 21.4, 5.3)
FR = [('au_mur', B1, 'gauche', 'fresque_feuilles', .5, 19.6), ('au_mur', B2, 'droite', 'fresque_mosaique', .5, 11.5), ('au_mur', (B1[0], B1[1], B1[2], B1[3]), 'droite', 'fresque_bandes', 11.9, 19.6)]
q.batiment(
    'terrasses_barre_c', taille=(44, 21.5, 12), graine=21, sol='trottoir', note='Longue barre à redans, balcons filants. Le bas des deux corps porte un toit-jardin avec serre et ruches. Pignon : les grandes feuilles.',
    volumes=[
        dict(plan=B1, rez=3.3, etages=7, etage=2.65, mur='ocre', socle='beton', attique=.55, bandeaux=None, descentes=False,
             facades=dict(avant=['c c c c h h1.6 H ..4', 'p c p p c p'], arriere=['c c s c c', 'c c c c c'], droite='.', gauche='.', style_arriere=dict(eco=True)), style={**CITE, 'porte': 'rouge'},
             toit=('terrasse', dict(creux=.5, sol='dalles')), sur=dict(avant=[('filants', .3, 24.1, 3.3, 2.65, 6, 1.0, ('blanc_sale', 'orange'), 4, .42), ('auvent_hall', 21.4, 3.0, 4.6, 1.4, 'rouge')]),
             dessus=[('edicule', (-9, 2.2, 0), 3.4, 2.6, 2.0, 'ocre'), ('champ_solaire', -19.6, -2.0, 0, 3, 1), ('parabole', (-3, -3, .2), 20), ('antenne', (0, 3.4, 0), 2.2, 10), ('flaque', -4.4, .6, .9, .02)]),
        dict(plan=B2, rez=3.3, etages=4, etage=2.65, mur='creme', socle='beton', attique=.7, bandeaux=None, descentes=False,
             facades=dict(avant=['c c j c c', 'p c c p'], arriere=['c c s c c', 'c c c'], droite='.', style_arriere=dict(eco=True)), style={**CITE, 'porte': 'rouge'},
             toit=('terrasse', dict(creux=.6, sol='bois')), sur=dict(avant=[('filants', .3, 18.1, 3.3, 2.65, 3, 1.0, ('orange', 'blanc_sale'), 3, .42), ('auvent_hall', 9.2, 3.0, 4.2, 1.4, 'rouge')]),
             dessus=[('terrasse_plantee', 4.2, -2.8, 9.6, .4, 0, 1), ('terrasse_plantee', 11.2, -2.8, 20.6, -1.0, 0, 2), ('serre', 17.8, 2.6), ('table_ronde', 13.0, 1.6, 0), ('ruches', 5.4, 3.6)]),
    ],
    pieces=FR + [('plante', -18.4, -5.3, 3), ('plante', 19, -4.3, 3)],
    loin=FR[:2] + [('au_mur', B1, 'avant', 'lueurs_loin', 3.3, 19, 2), ('au_mur', B2, 'avant', 'lueurs_loin', 3.3, 11, 1)])


@piece
def serre(b, x, y, z=0, l=4.6, p=3.0):
    """Petite serre éclairée."""
    with b.at((x - l / 2, y - p / 2, z)):
        b.berceau(0, 0, l, p, 1.3, 1.1, 5, mur='verre_ciel', verre=True, allume=.7)
        for nom, L, rep in b.mur4(0, 0, l, p):
            with rep:
                b.quad(0, 0, L, 1.3, 0, 'verre_ciel')
                b.quad(0, 0, L, .4, -.02, 'bois')


@piece
def ruches(b, x, y, z=0):
    for i, c in enumerate(('jaune', 'volet_bleu', 'blanc_sale', 'orange')):
        b.box((.55, .55, .75), (x + i * .95, y, z + .15), c, sans='b', haut='metal')


# Tour : douze niveaux, tranches peintes en bandes
TO = (-7.9, -7.7, 7.9, 7.65)
FT = [('au_mur', TO, 'gauche', 'fresque_bandes', .5, 34.2)]
q.batiment(
    'terrasses_tour_a', taille=(18, 38, 18), graine=8, sol='trottoir', note='Tour de douze étages, balcons au milieu, tranche peinte du couchant au bleu, hall éclairé.',
    volumes=[dict(plan=TO, rez=3.9, etages=12, etage=2.7, mur='blanc_sale', socle='beton', attique=.8, bandeaux=None, descentes=False,
                  facades=dict(avant=['h h H1.2 h h', 'c1.2 k1.5 k1.5 c1.2'], droite=['c . . c', 'c1.2 c1.2 c1.2'], arriere=['c c s c', 'c1.2 k1.6 c1.2'], gauche='.', style_droite=dict(eco=True), style_arriere=dict(eco=True)),
                  style={**CITE, 'balcons': ['volet_bleu', 'petrole', 'volet_bleu', 'jaune'], 'panneaux': ['volet_bleu', 'creme', 'petrole'], 'porte': 'petrole', 'prof': 1.05},
                  toit=('terrasse', dict(creux=.7, sol='dalles')), sur=dict(avant=[('auvent_hall', 7.9, 3.3, 5.6, 1.2, 'petrole')]),
                  dessus=[('technique', 1.8, 2.8, 0, 6, 4, 2), ('mat', 4.8, 5.8, 0, 2.6), ('terrasse_plantee', -6.8, -6.6, -4.2, 6.6, 0, 2), ('parabole', (3, -5.8, .3), 30), ('parabole', (5.2, -5.8, .3), -10), ('flaque', -1, -2.6, 1, .02)])],
    pieces=FT + [('plante', -6, -8.35), ('plante', 6, -8.35)],
    loin=FT + [('au_mur', TO, c, 'lueurs_loin', 3.9, 34, 4) for c in ('avant', 'droite', 'arriere')])

# ------------------------------------------------------------------ Petits immeubles
IM = (-7.4, -4.9, 7.4, 5.9)


def immeuble(ident, graine, mur, rez, balcons, porte, toit, dessus, note, fresque, H):
    fr = [('au_mur', IM, 'gauche', fresque, 3.6, H)]
    q.batiment(
        ident, taille=(16, 18.4, 13), graine=graine, sol='trottoir', note=note,
        volumes=[dict(plan=IM, rez=3.4, etages=5, etage=2.7, mur=mur, mur_rez=rez, socle='beton', attique=.5, usure=1, descentes=False,
                      facades=dict(avant=['c1.2 c H1.2 c c1.2', 'k1.3 c ..8 c k1.3'], droite=['c . c', 'c c1.2 c'], gauche=['c . c', '.'], arriere=['c s . c', 'c c c c'], style_arriere=dict(eco=True), style_droite=dict(eco=True)),
                      style={**CITE, 'balcons': balcons, 'panneaux': None, 'porte': porte, 'prof': 1.1}, toit=toit,
                      sur=dict(avant=[('cage', 7.4, 3.5, 2.7, 4), ('auvent_hall', 7.4, 3.05, 3.6, 1.3, porte)]), dessus=dessus)],
        pieces=fr + [('plante', -5.2, -5.7), ('plante', 5.2, -5.7)],
        loin=fr + [('au_mur', IM, 'avant', 'lueurs_loin', 3.4, 14, 5), ('au_mur', IM, 'droite', 'lueurs_loin', 3.4, 14, 3)])


immeuble('terrasses_immeuble_a', 27, 'volet_bleu', 'blanc_sale', ['blanc_sale', 'rouge', 'blanc_sale'], 'rouge', ('quatre_pans', dict(f=2.0, debord=.5, matiere='tuiles', couleurs=('tuile_rose', 'tuile_moyenne'), n=6)),
         [('souche', -3.4, .8, .6, 1.0, .6, 1.9, 'creme'), ('souche', 3.8, .8, .6, 1.0, .6, 1.9, 'creme'), ('antenne', (.6, .4, 2.0), 1.6, 20)],
         'Petit immeuble bleu de quatre étages, toit de tuiles roses.', 'fresque_mosaique', 14.2)

# ------------------------------------------------------------------ Commerces
GA = (-14.4, -4.4, 14.4, 6.3)


@piece
def bandeau_boutique(b, x0, x1, z, mot, fond, encre='blanc_sale', neon=False, h=.8, store=None):
    b.box((x1 - x0, .16, h), ((x0 + x1) / 2, -.08, z), fond, sans='bd')
    if mot:
        b.texte(mot, h * .6, ((x0 + x1) / 2, -.17, z + h * .2), encre, neon, saillie=.02)
    if store:
        b.store(x0 + .1, x1 - .1, z - .02, 1.3, store, .5)


q.batiment(
    'terrasses_galerie', taille=(30, 6.9, 14), graine=9, sol='pierre', note='Petite galerie du quartier : laverie, boulangerie, fruits, coiffeur. Verrière au milieu, terrasse plantée.',
    volumes=[
        dict(plan=(-14.4, -4.4, -4.6, 6.3), rez=4.1, etages=1, mur='creme', socle='beton', attique=.7, usure=1, facades=dict(avant='V2 v V2', gauche='. d .', arriere='. s . E'), style=dict(tour='blanc_sale', vitrine='fenetre_froide', boutique='petrole'),
             toit=('terrasse', dict(creux=.5, sol='zinc')), sur=dict(avant=[('bandeau_boutique', .5, 9.3, 3.15, 'LAVERIE', 'petrole')]), dessus=[('clim', (-11, 3.4, 0), 0), ('tuyau', (-8, 4.4, 0), 1.0, .2), ('tuyau', (-7, 4.4, 0), 1.0, .2), ('flaque', -9, -1, .8, .02)]),
        dict(plan=(-4.6, -3.6, 4.6, 6.3), rez=4.5, etages=1, mur='ocre', socle='beton', attique=.6, facades=dict(avant='V v1.2 V', arriere='. s .'), style=dict(tour='blanc_sale', boutique='rouge_fonce'),
             toit=('deux_pans', dict(f=1.5, axe='y', matiere='tuiles', couleurs=('tuile_rose', 'tuile_moyenne'), n=4, debord=.3, rive=.3, pignon='.')), sur=dict(avant=[('bandeau_boutique', .5, 8.7, 3.3, 'PAIN', 'rouge_fonce', 'jaune', False, .9, ('orange', 'creme'))])),
        dict(plan=(4.6, -4.4, 14.4, 6.3), rez=4.1, etages=1, mur='volet_bleu', socle='beton', attique=.7, usure=1, facades=dict(avant='V v V v V', droite='V2 . d', arriere='E s . .'), style=dict(tour='blanc_sale', boutique='bleu_fonce'),
             toit=('terrasse', dict(creux=.5, sol='gazon')), sur=dict(avant=[('bandeau_boutique', .4, 5.0, 3.15, 'FRUITS', 'vert', 'blanc_sale', False, .8, ('vert', 'creme')), ('bandeau_boutique', 5.4, 9.4, 3.15, 'COIF', 'rose')]),
             dessus=[('terrasse_plantee', 5.4, 1.4, 13.4, 5.4, 0, 1)])],
    pieces=[('etal', 6.0, -5.5), ('etal', 8.0, -5.6), ('plante', -13.2, -5.3, 1.8), ('plante', 3.4, -4.7, 1.5), ('banc_', 1.2, -5.4), ('banc_', 12.0, -5.6), ('poubelle', (-4.6, -5.0, .05), 5)])


@piece
def etal(b, x, y, z=.05):
    """Cagettes de fruits en gradins."""
    for i in range(3):
        for k in range(2):
            b.box((.55, .5, .18), (x - .6 + i * .6, y - .25 + k * .52, z + .45 + k * .22), 'bois_clair', haut=b.r.choice(['orange', 'rouge', 'jaune', 'vert', 'violet']), sans='b')
    b.box((1.8, 1.0, .45), (x, y, z), 'bois', sans='bt')


@piece
def banc_(b, x, y, z=.05):
    b.box((1.7, .5, .08), (x, y, z + .42), 'bois_clair', sans='b')
    b.box((1.4, .35, .42), (x, y, z), 'beton', sans='bt')


SN = (-6.2, -1.6, 6.2, 5.4)
q.batiment(
    'terrasses_snack', taille=(15, 6.1, 12), graine=4, sol='bois_clair', note='Snack : comptoir ouvert sur la terrasse, enseigne orange, guirlande, tables.',
    volumes=[dict(plan=SN, rez=3.9, etages=1, mur='creme', socle='petrole', hsocle=.9, attique=.6, usure=1, facades=dict(avant='V2.25 v V2.25', droite='. d', gauche='. .', arriere='E . s'), style=dict(tour='orange', boutique='petrole', tablette='orange'),
                  toit=('terrasse', dict(creux=.45, sol='zinc', couv='orange')), sur=dict(avant=[('bandeau_boutique', .2, 12.2, 3.0, None, 'petrole'), ('store', .3, 12.1, 2.95, 1.6, ('orange', 'creme'), .5)]),
                  dessus=[('lettres_toit', 'SNACK', -.6, -1.0, -.3, 1.25, 'neon_orange'), ('gaine', [(3.6, 3.6, 0), (3.6, 3.6, 1.2), (3.6, 4.8, 1.2)]), ('clim', (-3.8, 3.4, 0), 0), ('flaque', .5, 3, .7, .02)])],
    pieces=[('table_ronde', -4.4, -4.0), ('table_ronde', -.6, -4.5), ('table_ronde', 3.4, -3.9), ('guirlande', -7.0, 7.0, -5.75, -1.7), ('plante', -6.0, -5.6, 2.2), ('plante', 6.0, -5.6, 2.2), ('poubelle', (6.9, .6, .05), 4)])


@piece
def table_ronde(b, x, y, z=.05):
    b.cyl(.55, .06, (x, y, z + .72), 'blanc_sale', 7)
    b.box((.1, .1, .72), (x, y, z), 'metal_fonce', sans='bt')
    for i in range(3):
        a = i * 2.1 + .4
        b.box((.42, .42, .45), (x + math.cos(a) * .95, y + math.sin(a) * .95, z), b.r.choice(['orange', 'petrole', 'jaune']), sans='b', rz=math.degrees(a))


@piece
def guirlande(b, x0, x1, y0, y1, z=3.1):
    """Ampoules entre quatre poteaux et la façade."""
    for x in (x0, 0, x1):
        b.tube((x, y0, 0), (x, y0, z), .05, 'bois_fonce', 4)
    for (ax, ay), (cx, cy) in (((x0, y0), (0, y0)), ((0, y0), (x1, y0)), ((x0, y0), (x0 + 1, y1)), ((x1, y0), (x1 - 1, y1))):
        b.cable((ax, ay, z), (cx, cy, z), .35, 3, .015)
        for i in range(1, 5):
            t = i / 5
            b.box((.14, .14, .16), (ax + (cx - ax) * t, ay + (cy - ay) * t, z - .18 - .35 * 4 * t * (1 - t)), 'fenetre_chaude', True, sans='tb')


# La curiosité : l'atelier de musique, au fond de sa cour
AT = (-4.4, -2.7, 4.4, 3.5)
q.batiment(
    'terrasses_atelier', taille=(10, 5, 8), graine=6, sol='pierre', note="Atelier de musique caché au fond d'une cour : verrière allumée, vinyle peint, enseigne rose, ampli et chaises dehors.",
    volumes=[dict(plan=AT, rez=3.5, etages=1, mur='volet_bleu', socle='bleu_fonce', attique=.35, facades=dict(avant='T1.9 S1 .1.9', droite='.', gauche='o o', arriere='E . o'), style=dict(tour='creme', clair=.9),
                  toit=('sheds', dict(f=1.5, n=2, matiere='zinc', mur='volet_bleu', allume=.8)), sur=dict(avant=[('note_neon', 7.5, 1.5), ('lampe_mur', 6.4, 2.9, 'neon_rouge')]))],
    pieces=[('au_mur', AT, 'droite', 'fresque_disque', .3, 3.7), ('ampli', -3.0, -3.3), ('ampli', -1.9, -3.25, .7), ('tabouret_', .4, -3.4, 'orange'), ('tabouret_', 1.4, -3.6, 'jaune'), ('plante', 3.5, -3.3, 1.6), ('tube', (-4.7, -3.8, 0), (-4.7, -3.8, 2.9), .05, 'bois_fonce', 4), ('tube', (4.7, -3.8, 0), (4.7, -3.8, 2.9), .05, 'bois_fonce', 4), ('ampoules', -4.7, 4.7, -3.8, 2.9)],
    loin=[('au_mur', AT, 'droite', 'fresque_disque', .3, 3.7)])


@piece
def note_neon(b, x, z):
    """Deux croches en tube rose."""
    for k in (-.4, .4):
        b.disque(x + k - .14, z, .2, -.1, 'neon_rose', True, n=7, ez=.75)
        b.quad(x + k, z, x + k + .08, z + 1.2, -.1, 'neon_rose', True)
    b.forme([(x - .4, z + 1.05), (x + .48, z + 1.2), (x + .48, z + 1.42), (x - .4, z + 1.27)], -.1, 'neon_rose', True)


@piece
def ampli(b, x, y, h=1.0):
    b.box((.8, .5, h), (x, y, .05), 'noir', sans='b')
    b.disque(x, .05 + h * .45, h * .3, y - .27, 'gris', n=8)
    b.disque(x, .05 + h * .45, h * .14, y - .29, 'orange', n=6)


@piece
def tabouret_(b, x, y, c):
    b.cyl(.2, .5, (x, y, .05), c, 6)


@piece
def ampoules(b, x0, x1, y, z, n=9):
    b.cable((x0, y, z), (x1, y, z), .4, 4, .015)
    for i in range(1, n):
        t = i / n
        b.box((.13, .13, .16), (x0 + (x1 - x0) * t, y, z - .18 - 1.6 * t * (1 - t)), ('fenetre_chaude', 'orange', 'rose')[i % 3], True, sans='t')


# ------------------------------------------------------------------ Terrains et jardins
@piece
def cercle(b, x, y, r, color, z, e=.12, n=20, demi=None):
    """Ligne courbe peinte au sol. `demi` : (premier, dernier) angle en degrés."""
    a, c = demi or (0, 360)
    for i in range(n):
        t, u = math.radians(a + (c - a) * i / n), math.radians(a + (c - a) * (i + 1) / n)
        b.face([(x + k * math.cos(v), y + k * math.sin(v), z) for k, v in ((r - e, t), (r, t), (r, u), (r - e, u))], color)


@piece
def terrain_peint(b, l, p, genre):
    """Sol de sport peint en grands aplats, puis ses lignes. Long de y."""
    X, Y = l / 2, p / 2
    fond, clef = ('petrole', 'orange') if genre == 'basket' else ('vert', 'vert_fonce')
    b.plat(-X, -Y, X, Y, .02, 'beton')
    x, y = X - .8, Y - .12   # les buts et les paniers se posent juste derrière la ligne
    b.plat(-x, -y, x, y, .03, fond)
    if genre == 'basket':
        b.face([(3.4 * math.cos(math.tau * i / 16), 3.4 * math.sin(math.tau * i / 16), .04) for i in range(16)], 'jaune')
        for s in (-1, 1):
            b.face([(6.0 * math.cos(math.pi * i / 10), s * (-y + 6.0 * math.sin(math.pi * i / 10)), .038) for i in range(11)][::s], 'volet_bleu')
            b.plat(-2.4, min(s * y, s * (y - 5.6)), 2.4, max(s * y, s * (y - 5.6)), .046, clef)
            b.cercle(0, s * -y, 6.0, 'blanc', .055, n=10, demi=(0, 180) if s > 0 else (180, 360))
            b.plat(-2.4, s * (y - 5.6) - .06, 2.4, s * (y - 5.6) + .06, .058, 'blanc')
    else:
        for i in range(0, 6, 2):
            b.plat(-x, -y + 2 * y * i / 6, x, -y + 2 * y * (i + 1) / 6, .036, clef)
        for s in (-1, 1):
            b.cercle(0, s * -y, 4.6, 'blanc', .055, n=8, demi=(0, 180) if s > 0 else (180, 360))
    b.cercle(0, 0, 2.4 if genre == 'basket' else 3.0, 'blanc', .055, n=16)
    b.plat(-x, -.06, x, .06, .05, 'blanc')
    for s in (-1, 1):
        b.plat(s * x - .06, -y, s * x + .06, y, .05, 'blanc')
        b.plat(-x, s * y - .06, x, s * y + .06, .05, 'blanc')


@piece
def panier(b):
    """Panier de rue, planche vers l'avant."""
    b.box((.5, .5, .15), (0, .55, 0), 'beton')
    b.tube((0, .55, 0), (0, .55, 3.0), .09, 'metal_fonce', 5)
    b.tube((0, .55, 2.9), (0, -.35, 3.35), .07, 'metal_fonce', 4)
    b.box((1.8, .06, 1.1), (0, -.38, 2.9), 'blanc')
    for z, w, h in ((3.05, .6, .42),):
        for x0, z0, x1, z1 in ((-w / 2, z, w / 2, z + .05), (-w / 2, z + h, w / 2, z + h + .05), (-w / 2, z, -w / 2 + .05, z + h), (w / 2 - .05, z, w / 2, z + h)):
            b.quad(x0, z0, x1, z1, -.43, 'orange')
    b.anneau(.24, 3.02, .24, 3.1, 'orange', 8, (0, -.68))
    b.anneau(.24, 3.1, .19, 3.1, 'orange', 8, (0, -.68))
    b.anneau(.14, 2.62, .23, 3.02, 'blanc_sale', 6, (0, -.68))


@piece
def but(b, l=3.0, h=2.0, p=1.0):
    """But de foot en salle, ouvert vers l'avant."""
    for x in (-l / 2, l / 2):
        b.box((.1, .1, h), (x, -p / 2 + .05, 0), 'blanc', sans='b')
        b.tube((x, -p / 2 + .05, h), (x, p / 2 - .05, .05), .035, 'gris_clair', 3)
    b.box((l + .1, .1, .1), (0, -p / 2 + .05, h), 'blanc')
    for i in range(1, 6):
        x = -l / 2 + l * i / 6
        b.tube((x, -p / 2 + .05, h), (x, p / 2 - .05, .05), .014, 'blanc_sale', 3)
    for k in (.1, .4, .7):
        y, z = p / 2 - .05 - (p - .1) * k, h * k + .05
        b.tube((-l / 2, y, z), (l / 2, y, z), .014, 'blanc_sale', 3)


@piece
def ping_pong(b):
    for x in (-.75, .75):
        b.box((.3, 1.1, .68), (x, 0, 0), 'beton', sans='bt')
    b.box((2.74, 1.52, .1), (0, 0, .68), 'volet_bleu')
    b.plat(-1.3, -.02, 1.3, .02, .795, 'blanc')
    b.box((.05, 1.6, .16), (0, 0, .78), 'metal', sans='b')


@piece
def carre_potager(b):
    """Bac de légumes : salades, tomates tuteurées, fleurs."""
    b.box((3.0, 1.2, .4), (0, 0, 0), 'bois', haut='bois_fonce', sans='b')
    for i in range(5):
        x, k = -1.2 + i * .6, (i * 2) % 5
        if k in (1, 4):
            b.box((.3, .7, .75), (x, 0, .4), 'vert_fonce', sans='b', haut='vert')
            for y in (-.36, .1):
                b.box((.13, .06, .13), (x, y, .7 + y * .3), 'rouge', sans='bd')
        else:
            for y in (-.32, .28):
                b.box((.4, .4, .22), (x, y, .4), ('vert', 'violet', 'feuillage')[k % 3], sans='b', rz=30, haut='vert' if k else 'jaune')


A = q.accessoire
A('terrasses_sol_basket', (15, .06, 26), 'aucune', pieces=[('terrain_peint', 15, 26, 'basket')], note='Sol de basket peint, long de Z. On marche dessus. Un `terrasses_panier` derrière chaque bout.')
A('terrasses_sol_foot', (18, .06, 30), 'aucune', pieces=[('terrain_peint', 18, 30, 'foot')], note='Terrain de foot en salle, long de Z. On marche dessus. Un `terrasses_but` derrière chaque bout.')
A('terrasses_panier', (1.8, 4.0, 1.75), 'basse', cases=(1, 1), pieces=[('panier',)], note='Panier de basket de rue, planche vers +Z.')
A('terrasses_but', (3.1, 2.1, 1.0), 'basse', pieces=[('but',)], cases=(3, 1), note='But de foot en salle, ouvert vers +Z.')
A('terrasses_ping_pong', (2.74, .95, 1.6), 'basse', pieces=[('ping_pong',)], note='Table de ping-pong en béton.')
A('terrasses_potager', (3, 1.2, 1.2), 'basse', pieces=[('carre_potager',)], note='Bac de légumes des jardins partagés.')

# ------------------------------------------------------------------ Repère
q.batiment('terrasses_chateau_eau', taille=(12, 34, 12), graine=2, repere=True, sol='pierre', note="Le château d'eau peint : fût en vrille, vagues au couchant, trois oiseaux. Deux lignes de crête restent allumées la nuit.",
           volumes=[], pieces=[('chateau_eau',)], loin=[('chateau_eau',)])

if __name__ == '__main__':
    if '--poids' in sys.argv:   # détail du poids par pièce, sans rien écrire
        for r_ in q.recettes.values():
            r_['tris'], r_['repere'] = 1, False
    q.fabriquer()
