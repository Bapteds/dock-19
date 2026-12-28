"""Le Quartier d'affaires : verre bleuté, nervures claires, halls hauts, terrasses plantées en haut, banques en pierre et parvis clairs.

Pièces propres au quartier : écrites ici, ajoutées à la boîte de pièces sous leur nom (`couronne`, `biseau`, `contrevent`, `coupole`, `portique`, `silo`...).
Budget : 560 Ko en tout. Un modèle posé plusieurs fois ne porte qu'un mot commun (BANQUE, HOTEL) ou aucun.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _quartier import Quartier  # noqa: E402
from _boite import Boite  # noqa: E402
import _kit  # noqa: E402

_kit.LETTRES['Q'] = [((0, 0), (0, 1)), ((0, 1), (1, 1)), ((1, 1), (1, 0)), ((1, 0), (0, 0)), ((.6, .3), (1.1, -.15))]
VITRES = ['verre', 'verre_bleu', 'verre_clair', 'verre_bleu']


def piece(f):
    setattr(Boite, f.__name__, f)
    return f


_volume = Boite.volume


def volume(b, *a, loin=None, **k):
    """`loin` : ce qui change dans un volume pour la version de loin (moins de façades détaillées)."""
    return _volume(b, *a, **{**k, **(loin or {} if b.simple else {})})


Boite.volume = volume


# --- pièces du quartier ----------------------------------------------------------------------------------
@piece
def couronne(b, z, r=4.6, h=7.0, n=12):
    """Couronne lumineuse du repère : lames dorées autour d'une lanterne, puis une flèche."""
    m = 4 if b.simple else n
    b.cyl(r * .5, h * .62, (0, 0, z), 'neon_or', 4 if b.simple else 8, r2=r * .3, neon=True)
    for i in range(m):
        a = 2 * math.pi * (i + .5) / m
        with b.at((0, 0, z), math.degrees(a) + 90):
            hh = h * (1 if i % 2 else .78)
            b.face([(-.16, -r, 0), (.16, -r, 0), (.16, -r * .5, hh), (-.16, -r * .5, hh)], 'neon_or', True)
            if not b.simple:
                for x, k in ((-.16, 1), (.16, -1)):
                    p = [(x, -r, 0), (x, -r * .5, hh), (x, -r * .62, 0)]
                    b.face(p if k > 0 else p[::-1], 'laiton')
    if not b.simple:
        b.anneau(r + .15, 0 + z, r + .15, z + .3, 'neon_or', 12, neon=True)
    b.tube((0, 0, z + h * .6), (0, 0, z + h + 5.5), .16, 'acier', 4)
    if not b.simple:
        b.box((.5, .5, .5), (0, 0, z + h + 5.2), 'neon_rouge', True)


@piece
def parterre(b, x0, y0, x1, y1, z=0, n=4):
    """Bac planté de terrasse, trois fois plus léger que `jardin_toit` : gazon, boules et cônes de feuillage."""
    b.bloc(x0, y0, z, x1, y1, z + .35, 'blanc_sale', haut='gazon')
    long = x1 - x0 > y1 - y0
    for i in range(n):
        t = (i + b.r.uniform(.3, .7)) / n
        x, y = (x0 + (x1 - x0) * t, (y0 + y1) / 2) if long else ((x0 + x1) / 2, y0 + (y1 - y0) * t)
        r = min(x1 - x0, y1 - y0) * b.r.uniform(.36, .5)
        if i % 3 == 1:
            b.cyl(r * .8, r * 2.6, (x, y, z + .33), 'vert_fonce', 5, r2=0, bouts='')
        else:
            b.boule((x, y, z + .35 + r * .7), r, ('feuillage', 'vert')[i % 2], bas='vert_fonce')


@piece
def jardiniere_sol(b, x, y, l=2.4, p=.5, z=.05):
    """Bac de parvis au pied d'une façade."""
    b.parterre(x - l / 2, y - p / 2, x + l / 2, y + p / 2, z, 2)


@piece
def biseau(b, x0, y0, x1, y1, H, f, nx=6, ny=5, mur='zinc', filet='fenetre_froide'):
    """Sommet taillé en biais : pan de verre qui descend vers l'avant, côtés et dos vitrés."""
    D, L = y1 - y0, x1 - x0
    S, an = math.hypot(D, f), math.degrees(math.atan2(f, D))
    with b.at((x0, y0, H), 0, an):
        b.plat(0, 0, L, S, 0, mur)
        if b.simple:
            b.plat(.6, .6, L - .6, S - .6, .06, 'verre_bleu')
        else:
            for i in range(nx):
                for j in range(ny):
                    on = b.r.random() < .16
                    b.plat(L * i / nx + .14, S * j / ny + .14, L * (i + 1) / nx - .14, S * (j + 1) / ny - .14, .05, 'fenetre_chaude' if on else b.r.choice(['verre_ciel', 'verre_bleu', 'verre_clair']), on)
            for x in (.12, L - .12):
                b.box((.16, S, .16), (x, S / 2, .02), filet, True)
    k = 1 if b.simple else 3
    e = f / k
    for s in (0, 1):
        with b.at((x1, y0, 0) if s == 0 else (x0, y1, 0), 90 if s == 0 else 270):
            m = (lambda p: p) if s == 0 else (lambda p: [(D - x, z) for x, z in p[::-1]])
            b.forme(m([(0, H), (D, H), (D, H + f)]), 0, mur)
            for i in range(k):
                z0, z1 = H + i * e + .3, H + (i + 1) * e - .1
                a, c = D * (z0 - H) / f + .7, D * (z1 - H) / f + .7
                n = 1 if b.simple else 4
                for q in range(n):
                    u0, u1 = D * q / n + .06, D * (q + 1) / n - .06
                    if u1 <= a:
                        continue
                    p = [(max(u0, a), z0), (u1, z0)] + ([(u1, z1), (max(u0, min(c, u1)), z1)] if u1 > c else [(u1, H + f * (u1 - .7) / D)]) + ([(u0, H + f * (u0 - .7) / D)] if a < u0 < c < 1e9 and u1 > c or a < u0 < c else [])
                    p = [t for i_, t in enumerate(p) if t != p[i_ - 1]]
                    b.forme(m(p), -.03, b.r.choice(VITRES))
    with b.at((x1, y1, 0), 180):
        b.quad(0, H, L, H + f, 0, mur)
        for i in range(k):
            for j in range(1 if b.simple else nx):
                w = L / (1 if b.simple else nx)
                b.quad(w * j + .06, H + i * e + .3, w * (j + 1) - .06, H + (i + 1) * e - .1, -.03, b.r.choice(VITRES))


@piece
def contrevent(b, L, z0, z1, n=2, color='blanc_sale', l=.5, y=-.16):
    """Croisillons de structure devant le verre."""
    for i in range(n):
        a, c = z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n
        for p, q in (((0, a), (L, c)), ((L, a), (0, c))) if n > 1 else (((0, a), (L, c)),):
            dx, dz = q[0] - p[0], q[1] - p[1]
            if dx < 0:
                p, q, dx, dz = q, p, -dx, -dz
            k = l / 2 / math.hypot(dx, dz)
            o = (-dz * k, dx * k)
            b.forme([(p[0] - o[0], p[1] - o[1]), (q[0] - o[0], q[1] - o[1]), (q[0] + o[0], q[1] + o[1]), (p[0] + o[0], p[1] + o[1])], y, color)


@piece
def ruban(b, L, zs, color='blanc_sale', e=.35, h=.5):
    """Bandeaux filants d'étage."""
    for z in zs:
        b.box((L + e * .8, e, h), (L / 2, -e / 2, z), color, sans='dgr')


@piece
def coupole(b, x, y, z, r=3.4, h=2.8, tambour=1.6, n=10):
    b.cyl(r, tambour, (x, y, z), 'pierre', 5 if b.simple else n, bouts='')
    if b.simple:
        b.cyl(r, h, (x, y, z + tambour), 'zinc', 5, r2=.4)
        return
    b.anneau(r + .04, z + tambour * .3, r + .04, z + tambour * .8, 'fenetre_chaude', n, (x, y), True)
    b.anneau(r + .3, z + tambour, r + .3, z + tambour + .22, 'blanc_sale', n, (x, y))
    q = [(r + .3, .22), (r * .92, h * .5), (r * .58, h * .85), (.45, h)]
    for i in range(3):
        b.anneau(q[i][0], z + tambour + q[i][1], q[i + 1][0], z + tambour + q[i + 1][1], ('zinc', 'metal', 'zinc')[i], n, (x, y))
    b.cyl(.45, .9, (x, y, z + tambour + h), 'neon_or', 6, neon=True)
    b.cyl(.6, .7, (x, y, z + tambour + h + .9), 'zinc', 6, r2=0)


@piece
def portique(b, l, y0, y1, h, n=6, fronton=2.4, mot=None, pierre='pierre'):
    """Perron, colonnes, entablement et fronton, au milieu de la façade. `y0` : devant des marches ; `y1` : le mur."""
    c = y0 + 1.7
    if b.simple:
        b.box((l, y1 - c, 1.0), (0, (c + y1) / 2, h), pierre)
        b.face([(-l / 2, c, h + 1), (l / 2, c, h + 1), (0, c, h + 1 + fronton)], pierre)
        for s in (-1, 1):
            p = [(s * l / 2, c, h + 1), (s * l / 2, y1, h + 1), (0, y1, h + 1 + fronton), (0, c, h + 1 + fronton)]
            b.face(p if s > 0 else p[::-1], 'zinc')
        for x in (-l * .4, 0, l * .4):
            b.box((.8, .8, h), (x, c + .5, 0), 'blanc_sale', sans='bt')
        return
    for i in range(4):
        b.bloc(-l / 2 - 1 + i * .25, y0 + i * .36, .05, l / 2 + 1 - i * .25, y1, .05 + (i + 1) * .16, 'blanc_sale' if i % 2 else 'beton_clair', sans='bd')
    for i in range(n):
        x = -l / 2 + .6 + (l - 1.2) * i / (n - 1)
        b.box((1.0, 1.0, .25), (x, c + .6, .69), 'blanc_sale')
        b.cyl(.4, h - 1.35, (x, c + .6, .94), 'blanc_sale', 7, r2=.33, bouts='')
        b.box((.95, .95, .3), (x, c + .6, h - .42), 'blanc_sale', sans='t')
    b.bloc(-l / 2, c, h - .12, l / 2, y1, h + 1.0, pierre, sans='d')
    b.bloc(-l / 2 - .25, c - .25, h + 1.0, l / 2 + .25, y1, h + 1.25, 'blanc_sale', sans='d')
    z = h + 1.25
    b.face([(-l / 2, c, z), (l / 2, c, z), (0, c, z + fronton)], pierre)
    b.disque(0, z + fronton * .36, .62, c - .04, 'laiton', n=10)
    for s in (-1, 1):
        A, Z = (s * (l / 2 + .4), z), (0, z + fronton + .22)
        p = [(A[0], c - .3, A[1]), (A[0], y1 + 1.5, A[1]), (Z[0], y1 + 1.5, Z[1]), (Z[0], c - .3, Z[1])]
        b.face(p if s > 0 else p[::-1], 'zinc')
        p = [(A[0], c - .3, A[1] - .22), (A[0], c - .3, A[1]), (Z[0], c - .3, Z[1]), (Z[0], c - .3, Z[1] - .3)]
        b.face(p if s > 0 else p[::-1], 'blanc_sale')
    if mot:
        b.texte(mot, .72, (0, c - .02, h + .02), 'neon_or', True, saillie=.03)


@piece
def eventail(b, r, f, z, y, n=8):
    """Pignon vitré d'une verrière, en éventail."""
    P = lambda k, i: (k * r * math.cos(math.pi * i / n), y, z + k * f * math.sin(math.pi * i / n))
    for i in range(1 if b.simple else n):
        on = b.r.random() < .7
        if b.simple:
            b.face([P(.93, j) for j in range(n + 1)], 'fenetre_chaude', True)
            continue
        g = .1 / n * 4
        b.face([P(.42, i + g), P(.94, i + g), P(.94, i + 1 - g), P(.42, i + 1 - g)], 'fenetre_chaude' if on else 'verre_ciel', on)
        b.face([P(.08, i + g), P(.36, i + g), P(.36, i + 1 - g), P(.08, i + 1 - g)], 'verre_ciel')


@piece
def auto(b, x, y, z, color, rz=0):
    """Voiture garée sur un toit, vue de loin seulement."""
    with b.at((x, y, z), rz):
        b.box((1.75, 4.1, .72), (0, 0, .28), color, sans='b')
        b.box((1.5, 2.1, .52), (0, .2, 1.0), 'verre', sans='b', haut=color)


@piece
def silo(b, x0, y0, x1, y1, h=3.1, n=3):
    """Parking à étages, ouvert sur les quatre côtés : dalles, garde-corps clairs, plafonniers, voitures sur le toit."""
    b.bloc(x0 + 1.6, y0 + 1.6, .05, x1 - 1.6, y1 - 1.6, n * h - .3, 'gris_nuit', sans='bt')
    for k in range(1, n + 1):
        z = k * h
        b.bloc(x0, y0, z - .35, x1, y1, z + (.02 if k == n else 0), 'beton_clair', sans='b' if k == n else 'bt', haut='beton')
        for nom, L, rep in b.mur4(x0, y0, x1, y1):
            with rep:
                b.box((L + .3, .16, .95), (L / 2, -.07, z - .1), 'blanc_sale' if k % 2 else 'zinc', sans='bdgr' if b.simple else '')
                if not b.simple:
                    m = round(L / 9)
                    for i in range(m + 1):
                        b.box((.45, .45, h - .35), (.25 + (L - .5) * i / m, .3, z - h + (0 if k > 1 else .05)), 'beton_clair', sans='bdt')
                    for i in range(m):
                        b.quad(L * (i + .5) / m - 1.3, z - .62, L * (i + .5) / m + 1.3, z - .46, 1.5, 'fenetre_froide', True)
    if b.simple:
        return
    # rez-de-chaussée : entrée et sortie, barrières
    for k in (-1, 1):
        b.quad((x0 + x1) / 2 + k * 3.4 - 2.6, .06, (x0 + x1) / 2 + k * 3.4 + 2.6, 2.6, y0 + 1.55, 'noir')
        b.box((5.4, .3, .5), ((x0 + x1) / 2 + k * 3.4, y0 + .1, 2.35), 'jaune' if k < 0 else 'gris_nuit', sans='d')
        b.box((.35, .35, 1.1), ((x0 + x1) / 2 + k * 6.2, y0 - .3, .05), 'jaune', sans='b')
        b.box((4.6, .08, .12), ((x0 + x1) / 2 + k * 3.9, y0 - .3, .95), 'blanc_sale')
    H = n * h + .02
    m = int((x1 - x0 - 9) / 2.6)
    for r, y in ((0, y0 + .6), (1, y1 - 5.6)):
        for i in range(m + 1):
            b.plat(x0 + 1 + i * 2.6 - .05, y, x0 + 1 + i * 2.6 + .05, y + 4.8, H + .02, 'marquage')
        for i in range(m):
            if b.r.random() < .38:
                b.auto(x0 + 2.3 + i * 2.6, y + 2.4, H, b.r.choice(['rouge_fonce', 'gris_clair', 'bleu_fonce', 'blanc_sale', 'petrole', 'gris_nuit']))


@piece
def fresque(b, x, z, w, h, y=-.2):
    """Peinture murale : soleil, vagues et tours, en aplats."""
    b.quad(x, z, x + w, z + h, y, 'petrole')
    b.disque(x + w * .66, z + h * .56, h * .36, y - .02, 'orange', n=12)
    b.disque(x + w * .66, z + h * .56, h * .22, y - .04, 'jaune', n=10)
    for i, (c, k) in enumerate((('bleu_fonce', .5), ('volet_bleu', .34), ('blanc_sale', .16))):
        b.forme([(x, z), (x + w, z), (x + w, z + h * k * .7), (x + w * .72, z + h * k), (x + w * .45, z + h * k * .6), (x + w * .2, z + h * k * 1.05), (x, z + h * k * .7)], y - .06 - i * .02, c)
    for i in range(5):
        a = x + w * (.04 + i * .075)
        b.quad(a, z + h * .3, a + w * .05, z + h * (.62 + .3 * ((i * 7) % 4) / 3), y - .05, ('crepi_rose', 'rouge_fonce', 'creme')[i % 3])


@piece
def fresque_mur(b):
    """Les deux peintures du parking : côté droit et arrière."""
    with b.at((15.4, -10.6, 0), 90):
        b.box((14.2, .2, 9.0), (14.6, -.12, .3), 'beton_clair', sans='bd')
        b.fresque(7.7, .5, 13.8, 8.6, -.24)
    with b.at((15.4, 12.2, 0), 180):
        b.box((12.2, .2, 9.0), (8.2, -.12, .3), 'beton_clair', sans='bd')
        b.fresque(2.3, .5, 11.8, 8.6, -.24)


# --- les tours ------------------------------------------------------------------------------------------------
q = Quartier('affaires')
VERRE = dict(verres=('verre', 'verre_bleu', 'verre', 'verre_clair'), clair=.2, tour='gris_fonce', bord=.3)
CIEL = dict(verres=('verre_bleu', 'verre_ciel', 'verre_clair', 'verre_bleu'), clair=.17, froid=.05, tour='zinc', bord=.25)
COINS = lambda r: {'avd': r, 'avg': r, 'ard': r, 'arg': r}
FIL = lambda r, z0, z1: [('box', (.16, .14, z1 - z0), (r * .707, -.42, z0), 'neon_or', True, 'bd')]


def etage(r, z, n, coin, nx, dessus):
    """Un fût du repère : coins coupés, nervures claires, un filet lumineux dans chaque coin de devant."""
    H = z + n * 3.3
    return dict(plan=(-r, -r, r, r), z=z, rez=3.3, etages=n, etage=3.3, mur='gris_nuit', socle=None, attique=.8, coins=COINS(coin), bandeaux=None, planchers='gris_fonce', descentes=False,
                facades=dict(autres=f'L*{nx}', avd='L', avg='L', ard='L', arg='L'), style=VERRE, toit=('terrasse', dict(creux=.7, sol='gazon', couv='blanc_sale')), pilastres=(2, 2, 'blanc_sale', .5, .4),
                sur={k: FIL(coin, z + .4, H + .5) for k in ('avd', 'avg', 'ard', 'arg')}, dessus=dessus)


q.batiment(
    'affaires_tour_sommet', taille=(28, 80, 28), repere=True, graine=12, sol='pierre', note='Repère : la plus haute tour, trois retraits plantés et une couronne lumineuse.',
    volumes=[
        dict(plan=(-12.8, -12.8, 12.8, 12.8), rez=5.8, etages=2, etage=3.6, mur='pierre', mur_rez='ardoise', socle=None, attique=.6, coins=COINS(3.4), bandeaux='blanc_sale', descentes=False,
             facades=dict(avant=['h h h D1.4 h h h', 'L*6'], droite=['h*4 . .', 'L*6'], gauche=['. h*4 .', 'L*6'], arriere=['S . h h R1.6 E', 'L*6'], avd=['h', 'L'], avg=['h', 'L'], ard=['h', 'L'], arg=['h', 'L']), style=dict(VERRE, tour='pierre'),
             toit=('terrasse', dict(creux=.6, sol='dalles', couv='blanc_sale')),
             dessus=[('parterre', -8.6, -12.2, 8.6, -10.4, 0, 3), ('parterre', 10.4, -8.6, 12.2, 8.6, 0, 3), ('parterre', -12.2, -8.6, -10.4, 8.6, 0, 2)]),
        etage(9.7, 9.8, 9, 2.8, 5, [('parterre', -6.4, -9.2, 6.4, -7.7, 0, 2), ('parterre', 7.7, -6.4, 9.2, 6.4, 0, 2)]),
        etage(7.2, 39.6, 6, 2.3, 4, [('parterre', -4.6, -6.8, 4.6, -5.5, 0, 1), ('parterre', 5.5, -4.6, 6.8, 4.6, 0, 1)]),
        etage(5.0, 59.5, 2, 1.8, 3, []),
    ],
    pieces=[('couronne', 66.3), ('jardiniere_sol', -7.4, -13.4, 3.0, .7, .05), ('jardiniere_sol', 7.4, -13.4, 3.0, .7, .05)],
    loin=[('couronne', 66.3)])

q.batiment(
    'affaires_tour_a', remplace='bloc_tour', graine=33, sol='beton_clair', note='Tour de verre à coins coupés, hall éclairé, retrait planté aux trois quarts, enseigne ORBIS.',
    volumes=[
        dict(plan=(-7.9, -7.6, 7.9, 7.9), rez=5.2, etages=11, etage=3.2, mur='gris_nuit', mur_rez='ardoise', socle=None, attique=.8, coins={'avd': 2.2, 'arg': 2.2}, bandeaux=None, planchers='gris_fonce', descentes=False,
             facades=dict(avant=['h h D1.4 h h', 'L*6'], avd=['h', 'L'], arg=['h', 'L'], droite=['h h . .', 'L*6'], gauche=['. h h', 'L*6'], arriere=['S . R1.6 E', 'L*4']), style=VERRE,
             toit=('terrasse', dict(creux=.7, sol='gravier', couv='zinc')), pilastres=(2, 2, 'pierre', .4, .28),
             sur=dict(avant=[('enseigne_haute', 10.2, 22.5, 34.5, 'ORBIS', 1.7)]),
             dessus=[('parterre', -7.3, -7.0, 4.6, -5.5, 0, 5), ('parterre', 6.0, -3.6, 7.3, 6.8, 0, 4), ('flaque', 5.4, -6.0, .5, 0)]),
        dict(plan=(-6.2, -5.0, 5.4, 6.9), z=37.2, rez=3.2, etages=4, etage=3.1, mur='gris_nuit', socle=None, attique=.9, coins={'avd': 2.2, 'arg': 2.2}, bandeaux=None, planchers='gris_fonce', descentes=False,
             facades=dict(autres='L*5', avd='L', arg='L'), style=VERRE, toit=('terrasse', dict(creux=.7, sol='gravier', couv='zinc')), pilastres=(2, 2, 'pierre', .4, .28),
             dessus=[('technique', .4, 3.6, 0, 5.4, 3.2, 1.5), ('champ_solaire', -4.6, -2.8, 0, 3, 1), ('mat', 3.2, 3.6, 1.5, 2.4), ('flaque', 1.6, .4, .9, 0)]),
    ],
    pieces=[('jardiniere_sol', -6.4, -8.4, 2.4, .7), ('jardiniere_sol', 5.0, -8.4, 2.4, .7), ('candelabre', -8.5, -8.5, 3.4, .05), ('candelabre', 8.5, -8.5, 3.4, .05), ('allee', -2.2, -9, 2.2, -7.6, 'pierre')])

q.batiment(
    'affaires_tour_b', taille=(26, 44, 24), graine=21, sol='pierre', note='Tour à sommet taillé en biseau, croisillons blancs, socle planté.',
    volumes=[
        dict(plan=(-12.2, -10.5, 12.2, 11.4), rez=5.4, etages=1, mur='ardoise', socle=None, attique=.6, bandeaux=None, descentes=False,
             facades=dict(avant='h h h D1.4 h h h', droite='h h h . S', gauche='. h h h', arriere='S . R1.4 . E . h'), style=dict(tour='zinc'), toit=('terrasse', dict(creux=.5, sol='dalles', couv='zinc')),
             dessus=[('parterre', -11.6, -10.0, 11.6, -8.0, 0, 5), ('parterre', 9.9, -7.8, 11.6, 10.4, 0, 3), ('parterre', -11.6, -7.8, -9.9, 10.4, 0, 2)]),
        dict(plan=(-9.2, -7.4, 9.2, 9.0), z=5.5, rez=3.2, etages=9, etage=3.2, mur='zinc', socle=None, attique=0, bandeaux=None, planchers=None, descentes=False,
             facades=dict(autres='L*6'), style=CIEL, toit=('rien',),
             sur=dict(avant=[('contrevent', 18.4, 5.6, 34.3, 2)], droite=[('contrevent', 16.4, 5.6, 34.3, 2)], gauche=[('contrevent', 16.4, 5.6, 34.3, 2)])),
    ],
    pieces=[('biseau', -9.2, -7.4, 9.2, 9.0, 34.3, 9.8), ('jardiniere_sol', -8, -11.7, 3.0, .5, .05), ('jardiniere_sol', 8, -11.7, 3.0, .5, .05)],
    loin=[('biseau', -9.2, -7.4, 9.2, 9.0, 34.3, 9.8)])

BLANC = dict(verres=('verre_bleu', 'verre', 'verre_clair', 'verre_bleu'), clair=.2, tour='blanc_sale', bord=.12)


def gradin(plan, z, n, coins, nx, ny, dessus, rez=3.2, **k):
    """Un étage en retrait de la tour ronde : façade courbe par pans, bandeaux blancs filants."""
    Ld = plan[3] - plan[1] - coins.get('avd', (0,))[0]
    La = plan[2] - plan[0] - coins.get('avd', (0,))[0] - coins.get('avg', (0,))[0]
    zs = [z + rez + 3.2 * i for i in range(n)]
    arc = {c: [('ruban', 2 * r * math.sin(math.pi / 4 / f), zs)] for c, (r, f) in coins.items()}
    return dict(dict(plan=plan, z=z, rez=rez, etages=n, etage=3.2, mur='blanc_sale', socle=None, attique=.5, coins=coins, bandeaux=None, descentes=False, style=BLANC,
                     facades=dict(avant=f'L*{nx}', droite=f'L*{ny}', gauche=f'L*{ny}', arriere=f'L*{nx + 1}', **{c: 'L' for c in coins}),
                     sur=dict(avant=[('ruban', La, zs)], droite=[('ruban', Ld, zs)], **arc), toit=('terrasse', dict(creux=.5, sol='bois', couv='blanc_sale')), dessus=dessus, loin=dict(facades=dict(avant='L')) if z else None), **k)


q.batiment(
    'affaires_tour_c', taille=(28, 34, 22), graine=8, sol='pierre', note='Tour en gradins : façade courbe par pans, bandeaux blancs, trois terrasses plantées.',
    volumes=[
        gradin((-13.2, -9.5, 13.2, 10.4), 0, 3, {'avd': (6, 3), 'avg': (3, 2)}, 5, 4,
               [('parterre', -9.6, -9.0, 6.0, -7.2, 0, 4), ('parterre', 11.2, -3.0, 12.7, 9.0, 0, 3), ('parterre', -12.7, -6.6, -10.5, -5.9, 0, 1)], rez=5.2,
               facades=dict(avant=['h h D1.2 h h', 'L*5'], droite=['h h h .', 'L*4'], gauche=['. S h h', 'L*4'], arriere=['S . R1.4 . E', 'L*6'], avd=['h', 'L'], avg=['h', 'L'])),
        gradin((-13.2, -5.2, 10.6, 10.4), 11.7, 3, {'avd': (6, 3)}, 5, 3, [('parterre', -12.7, -4.7, 3.4, -3.1, 0, 3), ('parterre', 8.4, 1.4, 10.1, 9.4, 0, 2), ('parterre', -12.7, -3.0, -11.0, 9.4, 0, 2)]),
        gradin((-10.6, -1.6, 7.8, 10.4), 21.4, 3, {'avd': (5, 3)}, 4, 2, [('parterre', -9.8, -.8, -4.4, .8, 0, 2), ('parterre', -3.6, -1.0, 2.2, .6, 0, 2), ('technique', 2.0, 7.2, 0, 6.0, 3.0, 1.4), ('flaque', -5, 6, .8, 0)]),
    ],
    pieces=[('jardiniere_sol', -8, -10.7, 2.6, .5, .05), ('jardiniere_sol', 4.6, -10.7, 2.6, .5, .05)])

# --- bureaux, banque, hôtel --------------------------------------------------------------------------------------
CHIC = dict(cadre='gris_nuit', tour='blanc_sale', tablette='laiton', boutique='gris_nuit', clair=.35, verres=('verre_bleu', 'verre_clair', 'verre'), bord=.4)
PIERRE = dict(verres=('verre', 'verre_bleu', 'verre_clair'), clair=.24, tour='blanc_sale', bord=.5)

q.batiment(
    'affaires_bureaux_a', taille=(38, 22, 18), graine=5, sol='pierre', note='Deux ailes de pierre de hauteurs différentes, réunies par un atrium à verrière ; terrasse plantée sur la plus basse.',
    volumes=[
        dict(plan=(-18.3, -8.1, -5.6, 8.2), rez=4.2, etages=6, etage=3.0, mur='pierre', socle='gris_fonce', attique=.7, bandeaux='blanc_sale', style=PIERRE,
             facades=dict(avant=['h h . h h', 'L . L2 . L'], gauche=['h h . h h .', 'L . L2 . L2 . L'], droite=['.', 'L . L'], arriere=['S . E . h', 'L . L2 . L']),
             toit=('terrasse', dict(creux=.7, sol='zinc', couv='blanc_sale')), dessus=[('edicule', (-14.6, 5.4, 0), 4.4, 2.6, 2.0, 'zinc'), ('champ_solaire', -16.4, -5.0, 0, 3, 1), ('parterre', -8.2, -7.4, -6.2, 7.0, 0, 3)], loin=dict(facades=dict(avant='L . L', gauche='L . L'))),
        dict(plan=(5.6, -8.1, 18.3, 8.2), rez=4.2, etages=4, etage=3.0, mur='pierre', socle='gris_fonce', attique=.7, bandeaux='blanc_sale', style=PIERRE,
             facades=dict(avant=['h h . h h', 'L . L2 . L'], droite=['h h . h h .', 'L . L2 . L2 . L'], gauche=['.', 'L . L'], arriere=['h . S . R', 'L . L2 . L']),
             toit=('terrasse', dict(creux=.7, sol='bois', couv='blanc_sale')), dessus=[('parterre', 6.2, -7.5, 17.7, -5.7, 0, 5), ('parterre', 16.0, -5.2, 17.7, 7.4, 0, 3), ('pergola', 8.0, 1.0, 13.0, 5.6)], loin=dict(facades=dict(avant='L . L', droite='L . L'))),
        dict(plan=(-5.6, -6.2, 5.6, 7.0), rez=5.0, etages=4, etage=3.2, mur='zinc', socle=None, attique=.2, bandeaux=None, descentes=False, style=dict(CIEL, clair=.4),
             facades=dict(avant=['h D1.6 h', 'L*5'], arriere=['h h h', 'L*5']), toit=('berceau', dict(f=3.4, n=6, verre=True, allume=.25)), loin=dict(facades=dict(avant='L'), toit=('berceau', dict(f=3.4, n=4, verre=True, allume=0)))),
    ],
    pieces=[('jardiniere_sol', -12, -8.6, 3, .5, .05), ('jardiniere_sol', 12, -8.6, 3, .5, .05)])

ANCIEN = dict(cadre='gris_fonce', tour='blanc_sale', lf=1.5, hf=2.3, appui=.9, clair=.22, porte='bois_fonce')
q.batiment(
    'affaires_banque', taille=(28, 17, 20), graine=17, sol='pierre', note='Banque ancienne en pierre : perron, six colonnes, fronton, toit de zinc et coupole éclairée.',
    volumes=[dict(plan=(-13.0, -5.8, 13.0, 9.2), rez=5.4, etages=2, etage=3.8, mur='pierre', socle='gris_clair', hsocle=.9, attique=.7, corniche=dict(color='blanc_sale', e=.42, h=.5, modillons=0), bandeaux='blanc_sale', 
                  facades=dict(avant=['a a . H2 . a a', 'f f f f . f f f f'], droite=['a a a a', 'f f f f'], gauche=['f f f f', 'f f f f'], arriere=['E f . S . f', 'f f f f f'], style_droite=dict(second=False), style_arriere=dict(eco=True)),
                  style=ANCIEN, toit=('mansarde', dict(f=1.9, retrait=1.9, f2=0, matiere='ardoises', couleurs=('zinc', 'metal'), n=3)), descentes=False)],
    pieces=[('portique', 13.6, -9.7, -5.7, 6.2, 6, 2.3, 'BANQUE'), ('coupole', 0, 1.8, 11.8, 3.4, 2.4, 1.3), ('souche', -9.5, 6, 11.8, 1.2, .6, 1.3, 'pierre', 3), ('candelabre', -9.2, -8.8, 3.4, .05), ('candelabre', 9.2, -8.8, 3.4, .05)],
    loin=[('portique', 13.6, -9.7, -5.7, 6.2, 6, 2.3), ('coupole', 0, 1.8, 11.8, 3.4, 2.4, 1.3)])

q.batiment(
    'affaires_hotel', taille=(34, 24, 16), graine=9, sol='pierre', note="Hôtel d'affaires : pierre claire, angle arrondi, balcons filants, toit de zinc à lucarnes, enseigne verticale.",
    volumes=[dict(plan=(-16.2, -6.4, 16.2, 7.3), rez=4.4, etages=6, etage=2.95, mur='blanc_sale', mur_rez='pierre', socle='gris_fonce', attique=.4, coins={'avd': (3.4, 3)}, corniche=dict(color='pierre', e=.4, h=.4), bandeaux='pierre',
                  facades=dict(avant=['V V V D1.4 V V V', '. L . L . L . L . L . L . L .'], avd=['h', 'L'], droite=['V V .', '. L . L .'], gauche=['. S V', '. L . L . L .'], arriere=['R S . E . h h', '. L . L . L . L . L . L .']), style=dict(CHIC, tour='pierre', bord=.2, clair=.3, verres=('verre', 'verre_clair', 'verre_bleu')),
                  sur=dict(avant=[('ruban', 28.8, [4.35 + 2.95 * i for i in range(5)], 'pierre', .8, .16), ('ruban', 28.8, [5.25 + 2.95 * i for i in range(5)], 'gris_nuit', .82, .07), ('enseigne_haute', 27.6, 8.8, 15.6, 'HOTEL', 1.3)]),
                  lucarnes=dict(avant=5, style=dict(mur='blanc_sale', y=.5, prof=1.2)), toit=('mansarde', dict(f=2.8, retrait=1.5, f2=0, matiere='ardoises', couleurs=('zinc', 'metal'), n=4)), descentes=False)],
    pieces=[('souche', -8, 3, 22.4, 1.4, .6, 1.2, 'pierre', 3), ('lanterneau', (4, 2, 22.3), 5, 2.4, .6), ('jardiniere_sol', -9.5, -7.2, 3, .5, .05), ('jardiniere_sol', 8, -7.2, 3, .5, .05)])

# --- galerie, parking, commerces, café -----------------------------------------------------------------------------

def aile(x0, x1, dehors, dedans, dessus):
    return dict(plan=(x0, -9.4, x1, 9.8), rez=4.5, etages=2, etage=3.9, mur='pierre', socle='gris_fonce', attique=.7, bandeaux='blanc_sale', descentes=False, style=CHIC,
                facades={'avant': ['V V v V', 'L . L2 . L'], 'arriere': ['h S h .', 'L . L2 . L'], dehors: ['V V . V V', 'L2 . L2 . L2'], dedans: ['.', '.']}, toit=('terrasse', dict(creux=.7, sol='gazon', couv='blanc_sale')), dessus=dessus, loin=dict(facades={'avant': ['V', 'L . L'], dehors: 'L . L'}))

q.batiment(
    'affaires_galerie', taille=(44, 12, 22), graine=14, sol='pierre', note='Passage couvert : grande nef vitrée entre deux ailes de boutiques aux toits plantés.',
    volumes=[aile(-21.2, -6.6, 'gauche', 'droite', [('parterre', -20.4, -8.6, -8, -6.8, 0, 3), ('parterre', -20.4, 6.8, -12, 8.8, 0, 3), ('lanterneau', (-14, 0, 0), 5, 2.4, .7)]),
             aile(6.6, 21.2, 'droite', 'gauche', [('parterre', 8, -8.6, 20.4, -6.8, 0, 3), ('parterre', 18.4, -6, 20.4, 8.6, 0, 4), ('lanterneau', (13, 1, 0), 5, 2.4, .7)]),
             dict(plan=(-6.6, -8.4, 6.6, 9.0), rez=6.6, etages=1, mur='metal_fonce', socle=None, attique=.2, bandeaux=None, descentes=False, style=CHIC, facades=dict(avant='h h D1.4 h h', arriere='h h h h h'), toit=('berceau', dict(f=4.6, n=8, verre=True, allume=.35)), loin=dict(facades=dict(avant='h'), toit=('berceau', dict(f=4.6, n=4, verre=True, allume=.35))))],
    pieces=[('eventail', 6.4, 4.4, 6.9, -8.45), ('texte', 'GALERIE', .9, (0, -8.6, 5.75), 'neon_or', True, {'saillie': .03}), ('jardiniere_sol', -13, -10.2, 3, .6, .05), ('jardiniere_sol', 13, -10.2, 3, .6, .05)],
    loin=[('eventail', 6.4, 4.4, 6.9, -8.45)])

q.batiment(
    'affaires_parking', taille=(42, 13, 26), graine=6, sol='beton_clair', note='Parking à étages ouvert, voitures et ombrières solaires sur le toit, tour d’escalier vitrée, peinture murale sur le côté et à l’arrière.',
    volumes=[dict(plan=(15.6, -12.2, 20.2, -7.4), rez=3.1, etages=4, etage=3.0, mur='pierre', socle=None, attique=.4, bandeaux=None, descentes=False, style=dict(CHIC, clair=.8), facades=dict(avant=['H', 'U'], droite=['h', 'L'], gauche='.', arriere='.'), loin=dict(facades={}),
                  toit=('terrasse', dict(creux=.3, sol='zinc')), sur=dict(avant=[('enseigne_haute', 4.0, 8.9, 11.9, 'P', 2.2)]))],
    pieces=[('silo', -20.2, -10.6, 15.4, 12.2)] + [('champ_solaire', x, .8, 9.35, 3, 1) for x in (-13, -4)] + [('fresque_mur',)],
    loin=[('silo', -20.2, -10.6, 15.4, 12.2)])

q.batiment(
    'affaires_commerce_a', taille=(22, 7, 14), graine=3, sol='pierre', note='Boutiques chics en pierre et laiton, terrasse de bois plantée et pavillon de verre sur le toit.',
    volumes=[dict(plan=(-10.3, -5.6, 10.3, 6.2), rez=4.3, etages=1, mur='pierre', socle='gris_fonce', attique=.8, bandeaux=None, corniche=dict(color='blanc_sale', e=.3, h=.36), style=CHIC, descentes=False,
                  facades=dict(avant='V2 V2 v V2 V2', droite='V2 V2', gauche='h . h', arriere='h2 . S . h2'), toit=('terrasse', dict(creux=.8, sol='bois', couv='blanc_sale')),
                  sur=dict(avant=[('marquise', .6, 20.0, 3.45, 1.2, 'gris_nuit')]), dessus=[('parterre', -9.7, -5.0, -.4, -3.4, 0, 4), ('parterre', -9.7, 3.8, -4, 5.6, 0, 2)]),
             dict(plan=(1.4, -3.2, 8.8, 4.6), z=4.3, rez=3.0, etages=1, mur='gris_nuit', socle=None, attique=.3, bandeaux=None, descentes=False, style=dict(CHIC, clair=.5), facades=dict(autres='L*4'), toit=('terrasse', dict(creux=.3, sol='zinc', couv='zinc')))],
    pieces=[('jardiniere_sol', -8.2, -6.3, 2, .5, .05), ('jardiniere_sol', 8.2, -6.3, 2, .5, .05)])

q.batiment(
    'affaires_commerce_b', taille=(20, 11, 15), graine=11, sol='pierre', note='Grand magasin à deux niveaux : angles arrondis, pierre sombre et laiton, pavillon de zinc et verrière.',
    volumes=[dict(plan=(-9.2, -6.2, 9.2, 6.9), rez=4.3, etages=2, etage=3.5, mur='ardoise', socle=None, attique=.6, coins={'avd': (3.6, 3), 'avg': (3.6, 3)}, bandeaux='laiton', style=dict(CHIC, tour='blanc_sale', bord=.3), descentes=False,
                  facades=dict(avant=['V V v V V', 'L*5'], avd=['h', 'L'], avg=['h', 'L'], droite=['V V V', 'L . L . L'], gauche=['h . h', 'L . L . L'], arriere=['S . h . h', 'L2 . L2 . L2']), toit=('terrasse', dict(creux=.6, sol='zinc', couv='blanc_sale')),
                  sur=dict(avant=[('store', .3, 4.6, 3.5, 1.0, ('laiton', 'blanc_sale')), ('store', 6.6, 10.9, 3.5, 1.0, ('laiton', 'blanc_sale'))]),
                  dessus=[('parterre', -8.6, 4.4, 8.6, 6.2, 0, 5)]),
             dict(plan=(-5.0, -3.4, 5.0, 3.4), z=7.8, rez=1.4, etages=1, mur='zinc', socle=None, attique=.1, bandeaux=None, descentes=False, style=dict(CHIC, clair=.6), facades=dict(autres='L*4'), toit=('quatre_pans', dict(f=1.5, debord=.3, matiere='ardoises', couleurs=('zinc', 'metal'), n=3)))],
    pieces=[('jardiniere_sol', -6, -6.9, 2, .5, .05), ('jardiniere_sol', 6, -6.9, 2, .5, .05)])

q.batiment(
    'affaires_cafe', taille=(16, 7, 16), graine=4, sol='bois_clair', note='Pavillon de verre à huit pans, toit de zinc et lanternon, terrasse de bois : café et déjeuner.',
    volumes=[dict(plan=(-5.4, -5.0, 5.4, 5.8), rez=3.5, etages=1, mur='gris_nuit', socle=None, attique=.3, coins=COINS(3.1), bandeaux=None, descentes=False, style=CHIC,
                  facades=dict(avant='h v h', droite='h h', gauche='h h', arriere='S h', avd='h', avg='h', ard='h', arg='h'), toit=('quatre_pans', dict(f=2.0, debord=1.1, matiere='ardoises', couleurs=('zinc', 'metal'), n=2, reste=.22)))],
    pieces=[('cyl', 1.1, .8, (0, .4, 5.7), 'neon_or', 8, {'neon': True}), ('cyl', 1.5, .7, (0, .4, 6.5), 'zinc', 8, {'r2': .1}), ('texte', 'CAFE', .8, (0, -5.6, 3.85), 'neon_or', True, {'saillie': .03})]
    + [('jardiniere_sol', -7.3, -2, .6, 4.4, .05), ('jardiniere_sol', -2.6, -7.5, 2.4, .5, .05), ('jardiniere_sol', 2.8, -7.5, 2.4, .5, .05)])

# --- parvis : bassins, sculpture, cour japonaise, rampe, passerelle ----------------------------------------------------
@piece
def bassin(b, l=11.6, p=4.6):
    """Miroir d'eau : bord de pierre éclairé par-dessous, trois jets."""
    b.bloc(-l / 2, -p / 2, 0, l / 2, p / 2, .42, 'blanc_sale', sans='bt')
    for nom, L, rep in b.mur4(-l / 2, -p / 2, l / 2, p / 2):
        with rep:
            b.quad(.1, .06, L - .1, .14, -.02, 'fenetre_froide', True)
            b.plat(0, 0, L, .5, .43, 'blanc_sale')
    b.plat(-l / 2 + .5, -p / 2 + .5, l / 2 - .5, p / 2 - .5, .3, 'petrole')
    for i in range(3):
        x = (i - 1) * l * .28
        b.tache(x, 0, .85, .33, 'verre_ciel', 8)
        b.cyl(.16, 1.1 + .5 * (i == 1), (x, 0, .32), 'fenetre_froide', 5, r2=.03, bouts='')


@piece
def anneaux(b):
    """Sculpture de parvis : deux grands anneaux croisés et une bille dorée, sur un socle."""
    b.box((2.6, 2.6, .5), (0, 0, 0), 'blanc_sale')
    for rz, r, c, z in ((25, 1.75, 'rouge_fonce', 2.35), (115, 1.25, 'laiton', 2.6)):
        with b.at((0, 0, z), rz, 0, 18):
            P = [(r * math.cos(2 * math.pi * i / 10), 0, r * math.sin(2 * math.pi * i / 10)) for i in range(11)]
            for p, k in zip(P, P[1:]):
                b.tube(p, k, .17, c, 4)
    b.boule((0, 0, 2.5), .5, 'neon_or', True)


@piece
def jardin_sec(b):
    """Gravier peigné, trois rochers dans la mousse, lanterne de pierre."""
    b.plat(-4, -3, 4, 3, .04, 'blanc_sale')
    for i in range(8):
        b.plat(-3.9, -2.75 + i * .76, 3.9, -2.6 + i * .76, .055, 'beton_clair')
    for x, y, r in ((-2.2, .8, 1.0), (1.2, -1.0, 1.25), (2.5, 1.7, .75)):
        b.anneau(r + .55, .07, r + .4, .07, 'beton_clair', 8, (x, y))
        b.anneau(r + .3, .07, r, .07, 'blanc', 8, (x, y))
        b.tache(x, y, r, .085, 'gazon', 9)
        b.cyl(r * .55, r * .9, (x, y, .08), 'gris', 5, r2=r * .3)
        b.cyl(r * .3, r * .4, (x + r * .5, y - r * .3, .08), 'gris_clair', 5, r2=r * .16)
    b.box((.5, .5, .15), (-2.9, -1.9, .05), 'gris_clair')
    b.cyl(.14, .7, (-2.9, -1.9, .2), 'gris_clair', 6)
    b.box((.42, .42, .36), (-2.9, -1.9, .9), 'fenetre_chaude', True)
    b.cyl(.48, .3, (-2.9, -1.9, 1.26), 'gris', 4, r2=.08)


@piece
def torii(b):
    for x in (-1.6, 1.6):
        b.cyl(.19, 3.3, (x, 0, 0), 'rouge', 6, r2=.15, bouts='')
        b.cyl(.27, .35, (x, 0, 0), 'gris_nuit', 6)
    b.box((3.9, .2, .26), (0, 0, 2.5), 'rouge')
    b.box((.3, .16, .5), (0, 0, 2.76), 'gris_nuit')
    b.box((4.0, .3, .26), (0, 0, 3.25), 'rouge')
    for s in (-1, 1):
        b.box((2.25, .46, .16), (s * 1.08, 0, 3.52), 'gris_nuit', ry=-s * 5)


@piece
def erable(b):
    b.tube((0, 0, 0), (.15, 0, 1.6), .13, 'bois_fonce', 5)
    b.tube((.15, 0, 1.5), (-.7, .3, 2.5), .07, 'bois_fonce', 4)
    for x, y, z, r, c in ((.4, 0, 2.6, 1.1, 'rouge_fonce'), (-.75, .35, 2.85, .8, 'rouge'), (.1, -.6, 3.2, .75, 'rouge'), (.6, .6, 3.4, .6, 'orange')):
        b.boule((x, y, z), r, c, bas='rouge_fonce')


@piece
def tremie(b):
    """Entrée de parking souterrain : la rampe s'assombrit entre deux murets, sous une dalle plantée."""
    for i, c in enumerate(('beton', 'trottoir', 'bitume', 'gris_nuit', 'noir')):
        b.plat(-2.5, -5.4 + i * 1.2, 2.5, -4.2 + i * 1.2, .06, c)
    for s in (-1, 1):
        x0, x1 = (2.5, 2.9) if s > 0 else (-2.9, -2.5)
        b.bloc(x0, -5.4, 0, x1, .4, .9, 'beton_clair', sans='b')
        b.bloc(x0, -5.4, .9, x1, .4, 1.0, 'blanc_sale', sans='b')
        b.box((.3, .12, .12), ((x0 + x1) / 2, -5.45, .6), 'neon_or', True)
    b.bloc(-2.9, .4, 0, 2.9, 5.4, 2.7, 'beton_clair', sans='bt')
    b.bloc(-3.0, .1, 2.7, 3.0, 5.5, 3.0, 'blanc_sale', haut='gazon', sans='')
    b.quad(-2.5, .06, 2.5, 2.3, .38, 'noir')
    b.quad(-2.0, 2.05, 2.0, 2.15, .34, 'fenetre_froide', True)
    for i in range(8):
        b.quad(-2.5 + i * .625, 2.32, -1.875 + i * .625, 2.62, .36, 'jaune' if i % 2 else 'noir')
    b.box((1.2, .2, 1.2), (2.2, .2, 3.0), 'bleu', sans='b')
    b.texte('P', .8, (2.2, .09, 3.2), 'fenetre_froide', True, saillie=.04)
    b.boule((-1.6, 3, 3.3), .7, 'feuillage', bas='vert_fonce')
    b.boule((.4, 4, 3.2), .5, 'vert', bas='vert_fonce')


@piece
def passerelle(b, L=15.8):
    """Passage vitré entre deux bâtiments : on marche dessous."""
    b.box((L, 3.2, .4), (0, 0, 5.4), 'blanc_sale', sans='')
    b.box((L, 3.3, .3), (0, 0, 8.5), 'zinc', sans='')
    for x in (-L / 2 + 1.2, L / 2 - 1.2):
        for y in (-1.3, 1.3):
            b.tube((x, y, 0), (x, y * .8, 5.4), .16, 'blanc_sale', 5)
    b.box((L, 1.0, .05), (0, 0, 5.34), 'fenetre_chaude', True, sans='t')
    for s in (0, 1):
        with b.at((0, 0, 0), 180 * s):
            for i in range(6):
                a = -L / 2 + L * i / 6
                on = i % 3 != 1
                b.quad(a + .08, 5.8, a + L / 6 - .08, 8.5, -1.5, 'fenetre_chaude' if on and i % 2 else 'verre_ciel', bool(on and i % 2))
                b.box((.14, .14, 2.7), (a + .07, -1.53, 5.8), 'blanc_sale', sans='bt')


q.accessoire('affaires_bassin', (11.7, 2, 4.7), 'basse', pieces=[('bassin',)], cases=(12, 5), note="Miroir d'eau de parvis, trois jets, bord éclairé.")
q.accessoire('affaires_sculpture', (3.5, 4.2, 2.7), 'haute', pieces=[('anneaux',)], cases=(3, 3), note='Sculpture de parvis : deux anneaux croisés et une bille lumineuse.')
q.accessoire('affaires_jardin_sec', (8, 1.6, 6), 'aucune', pieces=[('jardin_sec',)], graine=5, note='Jardin sec japonais : gravier peigné, rochers, mousse, lanterne.')
q.accessoire('affaires_torii', (4.6, 3.9, .6), 'aucune', pieces=[('torii',)], cases=(5, 1), note='Portique rouge japonais. On passe dessous.')
q.accessoire('affaires_erable', (2.8, 4, 2.4), 'haute', pieces=[('erable',)], cases=(1, 1), note='Érable rouge.')
q.accessoire('affaires_rampe', (6, 4.3, 11), 'haute', pieces=[('tremie',)], note='Entrée de parking souterrain, ouverte vers +Z. On ne descend pas.')
q.accessoire('affaires_passerelle', (15.8, 9, 3.4), 'aucune', pieces=[('passerelle',)], cases=(9, 4), note='Passerelle vitrée à 5,4 m de haut, le long de X, entre deux bâtiments. On passe dessous.')

if __name__ == '__main__':
    q.fabriquer()
