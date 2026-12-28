"""Les lieux où l'on entre (vague 5) : la Galerie, les vendeurs de voitures, la salle de sport, l'hôpital du nord, la casse, le port.

Dimensions et identifiants : docs/grande-carte/ETAT-LIEUX.md, section 7. Enseignes inventées. Ces lieux doivent se voir de loin la nuit :
grandes vitrines allumées, une enseigne au néon par bâtiment, et des pictogrammes pour les boutiques de la Galerie.
"""
import contextlib
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _quartier import Quartier  # noqa: E402
from _boite import Boite, lettre  # noqa: E402

q = Quartier('lieux')
_volume = Boite.volume


def piece(f):
    setattr(Boite, f.__name__, f)
    return f


@piece
def volume(b, *a, loin=None, **k):
    """`loin` : ce qui change dans un volume pour la version de loin."""
    return _volume(b, *a, **{**k, **((loin or {}) if b.simple else {})})


# --- aides ------------------------------------------------------------------------------------------------
@contextlib.contextmanager
def cote(b, plan, nom):
    """Repère d'un côté d'un rectangle : x depuis la gauche vu de dehors, dehors vers -y."""
    x0, y0, x1, y1 = plan
    p, a = {'avant': ((x0, y0, 0), 0), 'droite': ((x1, y0, 0), 90), 'arriere': ((x1, y1, 0), 180), 'gauche': ((x0, y1, 0), 270)}[nom]
    with b.at(p, a):
        yield


@piece
def au_mur(b, plan, nom, *pieces):
    with cote(b, plan, nom):
        for p in pieces:
            b.piece(p)


@piece
def tourne(b, loc, rz, *pieces):
    with b.at(loc, rz):
        for p in pieces:
            b.piece(p)


@piece
def bandes(b, x0, z0, x1, z1, couleurs, n, y=-.03, pente=0.0):
    """Lés de couleur, droits ou penchés."""
    w = (x1 - x0) / n
    for i in range(n):
        c = couleurs[i % len(couleurs)]
        if c:
            a, d = x0 + i * w, x0 + (i + 1) * w
            b.face([(a, y, z0), (d, y, z0), (min(x1, d + pente), y, z1), (min(x1, a + pente), y, z1)], c)


@piece
def pastille(b, x, z, genre, neon='neon_or', fond='gris_nuit', r=.75, y=-.3):
    """Enseigne carrée d'une boutique : un pictogramme au néon sur un caisson."""
    b.box((r * 2.3, abs(y) - .04, r * 2.3), (x, y / 2, z - r * 1.15), fond, sans='bd')
    yy, k = y - .05, r
    F = lambda pts, c=neon: b.forme([(x + px * k, z + pz * k) for px, pz in pts], yy, c, True)
    if genre == 'cintre':
        F([(-.85, -.4), (.85, -.4), (0, .25)])
        b.forme([(x - .5 * k, z - .27 * k), (x + .5 * k, z - .27 * k), (x, z + .1 * k)], yy - .02, fond)
        F([(-.06, .2), (.06, .2), (.06, .7), (-.06, .7)])
    elif genre == 'eclair':
        F([(-.1, -.85), (.6, .2), (.05, .15)])
        F([(-.55, -.15), (.05, -.12), (.3, .85)])
    elif genre == 'diamant':
        F([(-.8, .25), (0, -.75), (.8, .25)])
        F([(-.8, .33), (.8, .33), (.45, .7), (-.45, .7)])
    elif genre == 'couverts':
        for a in (-.42, .42):
            F([(a - .09, -.8), (a + .09, -.8), (a + .09, .8), (a - .09, .8)])
        F([(-.68, .1), (-.16, .1), (-.16, .24), (-.68, .24)])
        for a in (-.68, -.29):
            F([(a, .24), (a + .13, .24), (a + .13, .8), (a, .8)])
        F([(.5, 0), (.75, .2), (.7, .65), (.5, .8)])
    elif genre == 'fleur':
        for i in range(5):
            a = math.pi / 2 + i * math.pi * .4
            c, s = math.cos(a), math.sin(a)
            F([(.18 * c + .3 * s, .18 * s - .3 * c), (.85 * c + .22 * s, .85 * s - .22 * c), (.85 * c - .22 * s, .85 * s + .22 * c), (.18 * c - .3 * s, .18 * s + .3 * c)])
        b.disque(x, z, .24 * k, yy - .02, 'neon_or', True, n=6)
    elif genre == 'halteres':
        F([(-.55, -.08), (.55, -.08), (.55, .08), (-.55, .08)])
        for s in (-1, 1):
            for a, h in ((.55, .5), (.78, .34)):
                F([(s * a - .09, -h), (s * a + .09, -h), (s * a + .09, h), (s * a - .09, h)])


def silhouettes(b, x0, x1, z, h, genre, y):
    """Ce qu'on devine derrière une vitrine allumée."""
    w, r = x1 - x0, b.r
    if genre == 'mode':
        for i in range(max(2, round(w / 1.1))):
            a = x0 + w * (i + .5) / max(2, round(w / 1.1))
            c = r.choice(['rouge_fonce', 'petrole', 'bleu_fonce', 'violet', 'noir', 'orange'])
            b.forme([(a - .1, z), (a + .1, z), (a + .3, z + .55), (a + .24, z + 1.35), (a - .24, z + 1.35), (a - .3, z + .55)], y, c)
            b.disque(a, z + 1.52, .13, y, 'tissu_beige', n=6)
    elif genre == 'rayons':
        for k in range(3):
            b.quad(x0 + .1, z + .1 + k * .62, x1 - .1, z + .16 + k * .62, y, 'bois_fonce')
            for i in range(round(w / .55)):
                a = x0 + .15 + i * .55
                b.quad(a, z + .16 + k * .62, a + r.uniform(.25, .45), z + .16 + k * .62 + r.uniform(.2, .42), y, r.choice(['rouge', 'petrole', 'jaune', 'orange', 'vert', 'bleu', 'ardoise']))
    elif genre == 'plantes':
        for i in range(max(2, round(w / 1.6))):
            a = x0 + w * (i + .5) / max(2, round(w / 1.6))
            b.quad(a - .28, z, a + .28, z + .5, y, 'tuile_rose')
            for t, l in ((28, .8), (62, 1.15), (95, 1.3), (128, 1.1), (155, .75)):   # feuilles en éventail
                c, d = math.cos(math.radians(t)), math.sin(math.radians(t))
                m = (a + l * .55 * c, z + .5 + l * .55 * d)
                b.forme([(a, z + .45), (m[0] + .13 * d, m[1] - .13 * c), (a + l * c, z + .5 + l * d), (m[0] - .13 * d, m[1] + .13 * c)], y, 'vert_fonce')
    elif genre == 'voiture':
        for i in range(max(1, round(w / 4.6))):
            a = x0 + w * (i + .5) / max(1, round(w / 4.6))
            c = ('bleu_fonce', 'rouge_fonce', 'petrole')[i % 3] if w > 5 else r.choice(['bleu_fonce', 'rouge_fonce', 'petrole'])
            b.forme([(a - 1.7, z + .22), (a + 1.7, z + .22), (a + 1.75, z + .7), (a + 1.0, z + .85), (a + .5, z + 1.3), (a - .6, z + 1.3), (a - 1.15, z + .85), (a - 1.72, z + .78)], y, c)
            b.forme([(a - .95, z + .86), (a + .8, z + .86), (a + .42, z + 1.2), (a - .54, z + 1.2)], y - .02, 'verre_ciel')
            for k in (-1.05, 1.05):
                b.disque(a + k, z + .28, .32, y - .02, 'noir', n=8)
    elif genre == 'sport':
        for i in range(max(1, round(w / 2.2))):
            a = x0 + w * (i + .5) / max(1, round(w / 2.2))
            if i % 2:   # sac de frappe
                b.quad(a - .02, z + 1.75, a + .02, z + h, y, 'noir')
                b.forme([(a - .22, z + .5), (a + .22, z + .5), (a + .26, z + 1.75), (a - .26, z + 1.75)], y, 'rouge_fonce')
            else:       # coureur sur son tapis
                b.quad(a - .8, z, a + .7, z + .16, y, 'noir')
                b.face([(a + .55, y, z + .1), (a + .67, y, z + .1), (a + .82, y, z + 1.2), (a + .7, y, z + 1.2)], 'noir')
                b.forme([(a - .16, z + .85), (a + .1, z + .85), (a + .24, z + 1.5), (a - .06, z + 1.55)], y, 'bleu_fonce')
                b.disque(a + .16, z + 1.72, .14, y, 'noir', n=6)
                b.forme([(a + .3, z + .2), (a + .45, z + .22), (a + .1, z + .9), (a - .1, z + .88)], y, 'noir')
                b.forme([(a - .55, z + .4), (a - .42, z + .3), (a + .02, z + .86), (a - .14, z + .92)], y, 'noir')


@lettre('K', 'grande vitrine', lambda x0, x1, z, h, s: [(x0 + .1, z + .3, x1 - x0 - .2, h - .3 - s.get('linteau', .7), .3)])
def p_grande(b, x0, x1, z, h, s):
    """Vitrine haute, du sol au linteau. `rayon` du style : ce qu'on voit derrière."""
    a, c, bas, haut = x0 + .1, x1 - .1, z + .3, z + h - s.get('linteau', .7)
    b.quad(a, bas, c, haut, .3, s['vitrine'], True)
    silhouettes(b, a + .1, c - .1, bas, haut - bas, s.get('rayon', 'mode'), .27)
    n = max(2, round((c - a) / 1.9))
    b.croix(a, bas, c - a, haut - bas, .22, s['tablette'], n, 1, .08)
    b.quad(a, haut - .75, c, haut - .68, .2, s['tablette'])


@piece
def voute(b, L, r, f, z, pas=2.2, n=8, allume=.7, arcs=3, armature='blanc_sale'):
    """Verrière en berceau, le long de x, centrée. Le soir, elle éclaire tout le toit."""
    P = [(r * math.cos(math.pi * i / n), z + f * math.sin(math.pi * i / n)) for i in range(n + 1)]
    m = 4 if b.simple else round(L / pas)
    for i, ((ay, az), (by, bz)) in enumerate(zip(P, P[1:])):
        no = (az - bz, by - ay)
        d = math.hypot(*no)
        ny, nz = -no[0] / d, no[1] / d
        if ny * (ay + by) < 0 or (abs(ay + by) < 1e-6 and nz < 0):
            ny, nz = -ny, -nz
        nz = abs(nz)
        ny = math.copysign(abs(ny), ay + by) if abs(ay + by) > 1e-6 else 0
        b.face([(-L / 2, ay, az), (-L / 2, by, bz), (L / 2, by, bz), (L / 2, ay, az)][::-1], 'metal_fonce')
        for k in range(m):
            on = b.r.random() < allume
            x0, x1 = -L / 2 + L * k / m + .06, -L / 2 + L * (k + 1) / m - .06
            q0, q1 = (ay + (by - ay) * .05 + ny * .03, az + (bz - az) * .05 + nz * .03), (ay + (by - ay) * .95 + ny * .03, az + (bz - az) * .95 + nz * .03)
            b.face([(x1, *q0), (x1, *q1), (x0, *q1), (x0, *q0)], 'fenetre_chaude' if on else b.r.choice(['verre_ciel', 'verre_bleu', 'verre_clair']), on)
        if b.simple:
            continue
        for k in range(0, m + 1, arcs):   # arcs porteurs
            x = min(max(-L / 2 + L * k / m, -L / 2 + .12), L / 2 - .12)
            b.face([(x + .12, ay + ny * .1, az + nz * .1), (x + .12, by + ny * .1, bz + nz * .1), (x - .12, by + ny * .1, bz + nz * .1), (x - .12, ay + ny * .1, az + nz * .1)], armature)
            b.face([(x + .05, ay + ny * .13, az + nz * .13), (x + .05, by + ny * .13, bz + nz * .13), (x - .05, by + ny * .13, bz + nz * .13), (x - .05, ay + ny * .13, az + nz * .13)], 'fenetre_chaude', 'veille')   # guirlande de l'arc


@piece
def eventail(b, x, r, f, z, y=0.0, n=8, bord=.32, cadre='blanc_sale', neon=None, on=True, pal=True):
    """Pignon vitré en demi-lune, face à -y : cadre, vitres, meneaux, et un tube au néon le long de l'arc."""
    arc = lambda q, k=1.0: [(x + (r - q) * math.cos(math.pi * i / 12), z + (f - q) * math.sin(math.pi * i / 12)) for i in range(13)]
    b.forme(arc(0), y, cadre)
    b.forme(arc(bord), y - .03, 'laiton' if on else 'verre_bleu', on and 'veille')   # laiton : une vitre dorée qui n'éblouit pas l'enseigne
    if b.simple:
        return
    if pal:   # palmiers du patio, en ombre
        for px, h in ((-r * .42, f * .62), (r * .3, f * .74)):
            b.quad(x + px - .07, z + .05, x + px + .07, z + h * .7, y - .05, 'bois_fonce')
            for a in (20, 75, 125, 165):
                c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
                b.forme([(x + px, z + h * .66), (x + px + 1.0 * c, z + h * .66 + .5 * s - .1), (x + px + .6 * c, z + h * .7 + .55 * s)] if c > 0 else [(x + px, z + h * .66), (x + px + .6 * c, z + h * .7 + .55 * s), (x + px + 1.0 * c, z + h * .66 + .5 * s - .1)], y - .05, 'vert_fonce')
    for i in range(1, n):
        a = x - r + 2 * r * i / n
        top = z + (f - bord) * math.sqrt(max(0, 1 - ((a - x) / (r - bord)) ** 2))
        b.quad(a - .05, z, a + .05, top, y - .07, cadre)
    w = (r - bord) * math.sqrt(1 - .45 ** 2)
    b.quad(x - w, z + f * .42, x + w, z + f * .42 + .09, y - .085, cadre)
    if neon:
        A, C = arc(.06), arc(.22)
        for i in range(12):
            b.forme([A[i], A[i + 1], C[i + 1], C[i]], y - .1, neon, True)


@piece
def tables(b, pts, couleurs=('orange', 'blanc_sale')):
    """Tables rondes sous parasol ouvert."""
    for x, y in pts:
        b.cyl(.45, .06, (x, y, .7), 'blanc_sale', 6, bouts='t')
        b.tube((x, y, 0), (x, y, 2.3), .05, 'bois', 4)
        P = [(x + 1.35 * math.cos(math.pi * i / 4), y + 1.35 * math.sin(math.pi * i / 4), 2.1) for i in range(8)]
        for i in range(8):
            b.face([P[i], P[(i + 1) % 8], (x, y, 2.75)], couleurs[i % 2])
        for a in (.6, 2.6, 4.6):
            b.box((.42, .42, .45), (x + .95 * math.cos(a), y + .95 * math.sin(a), 0), 'bois_clair')


@piece
def massif(b, x0, y0, x1, y1, z=0, n=6, bord='bois_clair', h=.35, k=1.0):
    """Carré planté de toit ou de parvis."""
    b.bloc(x0, y0, z, x1, y1, z + h, bord, haut='gazon')
    for i in range(n):
        r = b.r.uniform(.35, .6) * k
        x, y = b.r.uniform(x0 + r, x1 - r) if x1 - x0 > 2 * r else (x0 + x1) / 2, b.r.uniform(y0 + r, y1 - r) if y1 - y0 > 2 * r else (y0 + y1) / 2
        if i % 3 == 2:
            b.cyl(r * .7, r * 2.6, (x, y, z + h), 'vert_fonce', 5, r2=0, bouts='')
        else:
            b.boule((x, y, z + h + r * .5), r, ('feuillage', 'vert')[i % 2], bas='vert_fonce')


@piece
def ampoules(b, p, q, creux=.5, n=8, neon='fenetre_chaude'):
    """Guirlande entre deux points."""
    pts = [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n, p[2] + (q[2] - p[2]) * i / n - creux * 4 * (i / n) * (1 - i / n)) for i in range(n + 1)]
    for a, c in zip(pts, pts[1:]):
        b.tube(a, c, .02, 'noir', 3)
    for x, y, z in pts[1:-1]:
        b.box((.16, .16, .18), (x, y, z - .2), neon, True, sans='t')


@piece
def bolide(b, x, y, z, color, rz=0, genre='coupe', rx=0):
    """Voiture d'exposition, simple mais reconnaissable : caisse en coin, habitacle, roues, feux."""
    with b.at((x, y, z), rz, rx):
        if genre == '4x4':
            L, W, h0, h1, cab = 2.35, .98, .45, 1.1, (-.7, -.35, 2.0, 2.2, 1.85)
        elif genre == 'berline':
            L, W, h0, h1, cab = 2.45, .93, .26, .86, (-.85, -.15, 1.05, 1.75, 1.4)
        else:
            L, W, h0, h1, cab = 2.2, .95, .2, .74, (-.65, .2, .95, 1.75, 1.14)
        nez = h1 - (.24 if genre == 'coupe' else .06)
        P = [(-L, h0), (L, h0), (L, h1), (cab[0], h1), (-L, nez)]   # profil (y, z)
        b.face([(W, a, c) for a, c in P], color)
        b.face([(-W, a, c) for a, c in P[::-1]], color)
        b.face([(-W, -L, h0), (W, -L, h0), (W, -L, nez), (-W, -L, nez)], color)
        b.face([(W, L, h0), (-W, L, h0), (-W, L, h1), (W, L, h1)], color)
        b.face([(-W, -L, nez), (W, -L, nez), (W, cab[0], h1), (-W, cab[0], h1)], color)
        b.face([(-W, cab[0], h1), (W, cab[0], h1), (W, L, h1), (-W, L, h1)], color)
        w, t = W * .92, W * .72
        A, B_, C, D = (cab[0], h1), (cab[1], cab[4]), (cab[2], cab[4]), (cab[3], h1)
        if genre == 'cabriolet':
            b.plat(-t, cab[1] - .3, t, cab[3] - .3, h1 + .02, 'bois_clair')
            for s in (-.4, .4):
                b.box((.5, .22, .42), (s, .75, h1), 'bois_clair')
            b.face([(-w, A[0], A[1]), (w, A[0], A[1]), (t, -.35, 1.1), (-t, -.35, 1.1)], 'verre_ciel')
            b.face([(-w, A[0], A[1]), (-t, -.35, 1.1), (t, -.35, 1.1), (w, A[0], A[1])], 'verre')
        else:
            b.face([(-w, *A), (w, *A), (t, *B_), (-t, *B_)], 'verre')
            b.face([(-t, *B_), (t, *B_), (t, *C), (-t, *C)], color)
            b.face([(w, *D), (-w, *D), (-t, *C), (t, *C)], 'verre')
            b.face([(w, *A), (w, *D), (t, *C), (t, *B_)], 'verre')
            b.face([(-w, *D), (-w, *A), (-t, *B_), (-t, *C)], 'verre')
        R = .42 if genre == '4x4' else .34
        for sy in (-L * .63, L * .6):
            for s in (0, 1):
                with b.at((0, sy, R), 90 + 180 * s):
                    b.disque(0, 0, R, -W - .02, 'caoutchouc', n=8)
                    b.disque(0, 0, R * .55, -W - .035, 'acier', n=6)
        for s in (-1, 1):
            b.quad(s * W * .68 - .2, nez - .22, s * W * .68 + .2, nez - .08, -L - .02, 'phare', True)
        with b.at((0, 0, 0), 180):
            for s in (-1, 1):
                b.quad(s * W * .66 - .24, h1 - .2, s * W * .66 + .24, h1 - .08, -L - .02, 'neon_rouge', True)


@piece
def lueur(b, plan, nom, *rects):
    """De loin : des rectangles allumés ou colorés sur un mur (x0, z0, x1, z1, couleur[, néon])."""
    with cote(b, plan, nom):
        for i, (x0, z0, x1, z1, c, *ne) in enumerate(rects):
            b.quad(x0, z0, x1, z1, -.05 - i * .012, c, bool(ne and ne[0]))


# --- Auto des Lilas ----------------------------------------------------------------------------------------------
@piece
def halo(b, mot, h, loc, neon='neon_rose', e=None, color='blanc', saillie=.1):
    '''Lettres pleines cernées d'un néon : lisibles de jour comme de nuit, et de n'importe quel côté de la rue.'''
    e = e or h * .15
    b.texte(mot, h, loc, neon, True, e=e * 1.75, saillie=.012)
    b.texte(mot, h, (loc[0], loc[1] - .015, loc[2]), color, e=e, saillie=saillie)


@piece
def fronton_auto(b, x0, x1, y0, y1, zb, zh, zar, yar):
    """Toit en aile des années 60 : bas derrière, haut devant, sur des poteaux penchés ; l'enseigne tient dans son bord."""
    b.face([(x0, y0, zh), (x1, y0, zh), (x1, yar, zar), (x0, yar, zar)], 'zinc')
    P = lambda x, t, e=.03: (x, y0 + (yar - y0) * t, zh + (zar - zh) * t + e)
    for t0, t1, c in ((.03, .1, 'violet'), (.13, .17, 'orange'), (.2, .22, 'jaune')):   # bandes peintes, vues du ciel
        b.face([P(x0, t0), P(x1, t0), P(x1, t1), P(x0, t1)], c)
    for k in () if b.simple else (.3, .7):
        x = x0 + (x1 - x0) * k
        b.face([P(x - 1.5, .48, .05), P(x + 1.5, .48, .05), P(x + 1.5, .72, .05), P(x - 1.5, .72, .05)], 'blanc_sale')
        for i in range(2):
            b.face([P(x - 1.38 + i * 1.42, .5, .08), P(x - .04 + i * 1.42, .5, .08), P(x - .04 + i * 1.42, .7, .08), P(x - 1.38 + i * 1.42, .7, .08)], 'fenetre_chaude' if k < .5 else 'verre_ciel', k < .5)
    n = 1 if b.simple else 9
    for i in range(1, n):
        x = x0 + (x1 - x0) * i / n
        b.face([(x - .05, y0 + .1, zh + .02), (x + .05, y0 + .1, zh + .02), (x + .05, yar, zar + .02), (x - .05, yar, zar + .02)], 'metal')
    b.quad(x0, zb, x1, zh, y0, 'violet')
    b.face([(x1, y0, zb), (x1, yar, zar - .25), (x1, yar, zar), (x1, y0, zh)], 'violet')
    b.face([(x0, yar, zar - .25), (x0, y0, zb), (x0, y0, zh), (x0, yar, zar)], 'violet')
    b.face([(x1, yar, zar - .25), (x0, yar, zar - .25), (x0, yar, zar), (x1, yar, zar)], 'violet')
    b.face([(x0, y0, zb), (x0, yar, zar - .25), (x1, yar, zar - .25), (x1, y0, zb)], 'blanc_sale')
    if b.simple:
        b.quad(x0 + 2, zb + .35, x1 - 2, zh - .3, y0 - .05, 'neon_rose', True)
        return
    for z in (zb + .03, zh - .1):
        b.quad(x0 + .1, z, x1 - .1, z + .07, y0 - .03, 'neon_or', True)
    b.halo('AUTO DES LILAS', .74, ((x0 + x1) / 2, y0 - .02, zb + .24), 'neon_rose', .12)
    for x in (x0 + 1.2, (x0 + x1) / 2 - 2.4, (x0 + x1) / 2 + 2.4, x1 - 1.2):   # poteaux en V
        for s in (-.45, .45):
            b.tube((x, y0 + .55, .05), (x + s, y0 + .55, zb + .02), .07, 'orange', 5)


BUREAU = (-11.4, -4.7, 4.2, 6.5)
ATELIER = (4.2, -3.4, 11.5, 6.5)
q.batiment(
    'vendeur_auto', taille=(24, 5.5, 14), graine=12, sol='trottoir', note='Auto des Lilas, voitures d’occasion : toit en aile, grande vitrine, atelier avec une voiture sur le toit.',
    volumes=[
        dict(plan=BUREAU, rez=3.7, etages=1, mur='creme', socle='petrole', hsocle=.3, attique=.2, usure=1, descentes=False,
             facades=dict(avant='K3 K3 v1.4 K3', gauche='. K2 . f', arriere='. o . S . f f', droite='.'), style=dict(tour='blanc_sale', rayon='voiture', linteau=.5, tablette='blanc_sale'),
             toit=('rien',), loin=dict(facades=dict(autres='.'))),
        dict(plan=ATELIER, rez=3.6, etages=1, mur='orange', socle='gris_fonce', hsocle=.5, attique=.35, usure=2, taches=('rouille', 'beton'),
             facades=dict(avant='G2 G2', droite='. N . N .', arriere='. S N .'), style=dict(tour='blanc_sale', garage='blanc_sale'), toit=('terrasse', dict(creux=.35, sol='zinc', couv='blanc_sale')),
             dessus=[('clim', (2.6 + 3.2, 4.6, 0), 0), ('tuyau', (9.6, 5.2, 0), .8), ('flaque', 9.4, 2.6, .6, 0)], loin=dict(facades=dict(autres='.'))),
    ],
    pieces=[
        ('fronton_auto', -11.9, 4.6, -6.85, 6.7, 4.25, 5.45, 4.0, 6.6),
        ('au_mur', BUREAU, 'avant', ('quad', .3, 3.95, 15.3, 4.45, .1, 'fenetre_chaude', True)),
        ('bolide', 7.9, -.7, 4.02, 'rouge', 62, 'coupe'), ('plat', 5.0, -3.0, 10.9, 1.4, 3.64, 'gris_fonce'),
        ('au_mur', ATELIER, 'avant', ('enseigne', .7, 6.6, 2.75, 'ATELIER', .7, 'gris_nuit', 'blanc', False)),
        ('au_mur', ATELIER, 'droite', ('coffret', .6, 1.2), ('clim_mur', 5.0, 2.7)),
        ('bac', -8.6, -5.6, 2.4, .6, .05), ('bac', -2.8, -5.6, 2.4, .6, .05), ('bac', 2.9, -5.6, 1.6, .6, .05),
        ('pneu', (11.7, -5.0, .15), 'z', .3), ('pneu', (11.7, -5.0, .36), 'z', .3), ('pneu', (11.66, -5.02, .57), 'z', .3), ('tonneau', (10.9, -4.2, .05), 'petrole'),
        ('plat', 4.8, -7, 11.0, -3.4, .07, 'gris_fonce'), ('plat', 7.8, -6.9, 7.95, -3.5, .09, 'marquage'),
    ],
    loin=[('fronton_auto', -11.9, 4.6, -6.85, 6.7, 4.25, 5.45, 4.0, 6.6), ('lueur', BUREAU, 'avant', (.4, .3, 6.7, 3.3, 'fenetre_chaude', True), (7.4, .3, 15.2, 3.3, 'fenetre_chaude', True)),
          ('lueur', ATELIER, 'avant', (.5, .1, 3.4, 2.3, 'blanc_sale'), (3.9, .1, 6.8, 2.3, 'blanc_sale')), ('box', (1.8, 4.2, .7), (7.9, -.7, 3.95), 'rouge', {'rz': 62}), ('box', (1.5, 1.9, .5), (7.9, -.4, 4.65), 'verre', {'rz': 62, 'haut': 'rouge'})])

# --- La Galerie ------------------------------------------------------------------------------------------------------
OUEST, EST, NORD = (-25.4, -14.3, -5.6, -4.4), (5.6, -14.3, 25.4, -4.4), (-25.4, 3.6, 25.4, 15.4)
ALLEE, ENTREE = (-25.4, -4.4, 25.4, 3.6), (-5.6, -15.1, 5.6, -4.4)
FETE = ('petrole', 'orange', 'jaune', 'creme', 'volet_bleu', 'rose')


@piece
def boutique(b, x, w, color, genre, rayon, neon, store=None):
    """Devanture de la Galerie : portique de couleur, vitrine haute, pictogramme."""
    H = 4.7
    for a in (x, x + w - .35):
        b.box((.35, .5, H), (a + .175, -.25, .05), color, sans='bd')
    b.box((w, .5, .95), (x + w / 2, -.25, H - .9), color, sans='bd')
    b.quad(x + .35, .35, x + w - .35, H - .9, -.04, 'fenetre_chaude', True)
    silhouettes(b, x + .5, x + w - .5, .35, H - 1.4, rayon, -.07)
    b.croix(x + .35, .35, w - .7, H - 1.25, -.12, 'blanc_sale', max(3, round(w / 1.7)), 1, .08)
    b.quad(x + .35, 2.75, x + w - .35, 2.83, -.13, 'blanc_sale')
    if store:
        with b.at((0, -.5, 0)):
            b.auvent(x + .1, x + w - .1, H - .95, .85, .4, store)
    b.pastille(x + w / 2, H - .3, genre, neon, 'gris_nuit', .8, -.72)


@piece
def entree_galerie(b):
    """Le grand portail : passage couvert de lumière, enseigne, demi-lune vitrée."""
    y = ENTREE[1]
    with b.at((0, y, 0)):
        if b.simple:
            b.quad(-4.3, .1, 4.3, 4.0, -.04, 'fenetre_chaude', 'veille')
            b.quad(-5.6, 4.2, 5.6, 5.8, -.06, 'petrole')
            b.quad(-4.6, 4.65, 4.6, 5.35, -.09, 'neon_or', True)
            b.eventail(0, 5.6, 3.1, 5.8, 0)
            return
        # passage de 3 m de profondeur
        for s in (-1, 1):
            b.box((1.3, .6, 4.2), (s * 4.95, .3, .05), 'blanc_sale', sans='b')
            b.quad(s * 4.95 - .3, .6, s * 4.95 + .3, 3.8, -.03, 'petrole')
            for k in range(3):
                b.box((.34, .16, .34), (s * 4.95, -.1, 1.0 + k * 1.05), 'fenetre_chaude', True, sans='d')
        b.plat(-4.3, 0, 4.3, 3.0, .08, 'pierre')
        for i in range(4):
            b.plat(-4.3, .1 + i * .75, 4.3, .4 + i * .75, .095, 'creme')
        with b.at((0, 3.0, 0)):
            b.quad(-4.3, .05, 4.3, 4.2, 0, 'fenetre_chaude', 'veille')
            silhouettes(b, -4.0, -1.9, .1, 3.4, 'plantes', -.03)
            silhouettes(b, 1.9, 4.0, .1, 3.4, 'plantes', -.03)
            for i in range(5):   # portes battantes
                b.quad(-1.7 + i * .85 - .05, .05, -1.7 + i * .85 + .05, 2.7, -.06, 'noir')
            b.quad(-1.75, 2.65, 1.75, 2.8, -.065, 'noir')
            for s in (-.13, .13):
                b.box((.05, .08, .7), (s, -.1, 1.0), 'laiton', sans='bd')
        b.face([(-4.3, 0, .05), (-4.3, 0, 4.2), (-4.3, 3.0, 4.2), (-4.3, 3.0, .05)][::-1], 'creme')
        b.face([(4.3, 0, .05), (4.3, 3.0, .05), (4.3, 3.0, 4.2), (4.3, 0, 4.2)][::-1], 'creme')
        # bandeau et enseigne
        b.box((11.9, .75, 1.7), (0, .1, 4.15), 'petrole', sans='d')
        for z in (4.2, 5.68):
            b.quad(-5.85, z, 5.85, z + .1, -.31, 'neon_or', True)
        b.halo('LA GALERIE', 1.02, (0, -.3, 4.5), 'neon_rose', .17)
        b.eventail(0, 5.6, 3.1, 5.85, 0, n=8, neon='neon_rose')


@piece
def bout_allee(b, cot):
    """Bout de l'allée : pignon vitré et porte de côté."""
    with cote(b, ALLEE, cot):
        c = 4.0
        b.eventail(c, 3.9, 3.0, 5.4, -.02, n=6, on=True, pal=False)
        if b.simple:
            b.quad(.6, .2, 7.4, 4.6, -.05, 'fenetre_chaude', True)
            return
        b.quad(.5, .15, 7.5, 4.9, -.04, 'fenetre_chaude', True)
        b.croix(.5, .15, 7.0, 4.75, -.09, 'blanc_sale', 6, 1, .1)
        b.quad(.5, 2.75, 7.5, 2.9, -.1, 'blanc_sale')
        silhouettes(b, .7, 2.7, .2, 4, 'plantes', -.06)
        b.box((3.6, .5, .22), (c, -.3, 3.0), 'orange', sans='')
        for a in (c - 1.2, c, c + 1.2):
            b.quad(a - .06, .1, a + .06, 2.75, -.12, 'noir')


VERRE_G = dict(tour='blanc_sale')
q.batiment(
    'galerie_terrasses', taille=(52, 9, 32), graine=21, repere=True, sol='pierre', note='La Galerie : grand portail en demi-lune, verrière le long de l’allée, six devantures de couleur, terrasse et jardins sur le toit.',
    volumes=[
        dict(plan=OUEST, rez=5.0, etages=1, mur='creme', socle='petrole', hsocle=.35, attique=1.0, descentes=False, facades=dict(autres='.'), style=VERRE_G, toit=('terrasse', dict(creux=.7, sol='bois', couv='blanc_sale')),
             dessus=[('tables', [(-22.6, -12.2), (-19.2, -11.4), (-15.6, -12.3), (-12.2, -11.5)]), ('tables', [(-20.8, -8.4), (-13.8, -8.6)], ('petrole', 'blanc_sale')), ('massif', -24.9, -6.6, -16.0, -4.9, 0, 6), ('massif', -9.4, -13.6, -8.0, -5.2, 0, 5),
                     ('ampoules', (-24.8, -13.6, 2.6), (-9.6, -13.6, 2.6), .7, 7), ('ampoules', (-24.8, -10, 2.6), (-9.6, -10, 2.6), .7, 7), ('tube', (-24.8, -13.6, 0), (-24.8, -13.6, 2.6), .05, 'bois'), ('tube', (-24.8, -10, 0), (-24.8, -10, 2.6), .05, 'bois'),
                     ('tube', (-9.6, -13.6, 0), (-9.6, -13.6, 2.6), .05, 'bois'), ('tube', (-9.6, -10, 0), (-9.6, -10, 2.6), .05, 'bois')]),
        dict(plan=EST, rez=5.0, etages=1, mur='creme', socle='petrole', hsocle=.35, attique=1.0, descentes=False, facades=dict(autres='.'), style=VERRE_G, toit=('terrasse', dict(creux=.7, sol='dalles', couv='blanc_sale')),
             dessus=[('massif', 6.6, -13.6, 14.4, -9.8, 0, 6), ('massif', 16.6, -13.6, 24.8, -9.8, 0, 6), ('massif', 11.0, -8.2, 24.8, -5.0, 0, 7), ('lanterneau', (15.5, -11.7, 0), 1.4, 2.4, .5, 'fenetre_chaude')]),
        dict(plan=NORD, rez=5.0, etages=1, mur='blanc_sale', socle='gris_fonce', attique=.9, facades=dict(arriere='C1.4 C1.4 . S . E . R1.4 . S . f f', droite='. f S .', gauche='. E f .'), style=dict(tour='zinc'), descentes=False,
             toit=('terrasse', dict(creux=.6, sol='zinc', couv='blanc_sale')), loin=dict(facades=dict(autres='.')),
             dessus=[('champ_solaire', -23.6, 6.0, 0, 5, 3), ('technique', -9.0, 11.6, 0, 5.4, 3.2, 1.3), ('clim', (-3.6, 12.6, 0), 0, 1.8, 1.4, 1.0), ('clim', (-1.2, 12.6, 0), 0, 1.8, 1.4, 1.0), ('gaine', [(-6.2, 11.0, .3), (2.8, 11.0, .3), (2.8, 6.4, .3)], .45),
                     ('lanterneau', (-3.6, 7.2, 0), 2.6, 1.6, .45, 'fenetre_chaude'), ('lanterneau', (6.4, 7.2, 0), 2.6, 1.6, .45, None), ('lanterneau', (11.0, 7.2, 0), 2.6, 1.6, .45, 'fenetre_chaude'), ('massif', 14.6, 5.0, 24.6, 9.4, 0, 6), ('edicule', (19.6, 12.6, 0), 3.0, 2.2, 1.9, 'creme'),
                     ('flaque', 8.2, 12.2, 1.1, 0), ('flaque', -14.5, 13.2, .8, 0)]),
        dict(plan=ALLEE, rez=5.2, etages=1, mur='blanc_sale', socle=None, attique=.2, descentes=False, facades=dict(autres='.'), toit=('rien',)),
        dict(plan=(-5.6, -11.9, 5.6, -4.4), rez=5.6, etages=1, mur='blanc_sale', socle=None, attique=.2, descentes=False, facades=dict(autres='.'), toit=('rien',)),
    ],
    pieces=[
        ('tourne', (0, -.4, 0), 0, ('voute', 50.8, 4.0, 3.2, 5.4, 2.75, 8, .72)),
        ('tourne', (0, -8.1, 0), 90, ('voute', 13.9, 5.6, 3.1, 5.8, 2.75, 8, .72)),
        ('face', [(-5.6, -15.05, 5.8), (-5.6, -11.9, 5.8), (-5.6, -11.9, 4.2), (-5.6, -15.05, 4.2)], 'petrole'), ('face', [(5.6, -15.05, 4.2), (5.6, -11.9, 4.2), (5.6, -11.9, 5.8), (5.6, -15.05, 5.8)], 'petrole'),
        ('entree_galerie',), ('bout_allee', 'droite'), ('bout_allee', 'gauche'),
        ('au_mur', OUEST, 'avant', ('boutique', .5, 6.0, 'petrole', 'couverts', 'plantes', 'neon_orange', ('orange', 'blanc_sale')), ('boutique', 7.0, 6.0, 'rose', 'cintre', 'mode', 'neon_rose'), ('boutique', 13.5, 5.9, 'jaune', 'eclair', 'rayons', 'neon_cyan')),
        ('au_mur', EST, 'avant', ('boutique', .4, 5.9, 'bleu_fonce', 'diamant', 'mode', 'neon_cyan'), ('boutique', 6.8, 6.0, 'orange', 'halteres', 'sport', 'neon_vert'), ('boutique', 13.3, 6.0, 'vert_fonce', 'fleur', 'plantes', 'neon_rose', ('vert_fonce', 'blanc_sale'))),
        ('au_mur', OUEST, 'gauche', ('bandes', .4, .4, 9.5, 5.6, FETE, 7, -.03, .9)), ('au_mur', EST, 'droite', ('bandes', .4, .4, 9.5, 5.6, FETE[::-1], 7, -.03, .9)),
        ('au_mur', NORD, 'droite', ('bandes', 8.6, 3.6, 11.4, 5.6, FETE, 3)), ('au_mur', NORD, 'arriere', ('bandes', .5, 4.9, 50.3, 5.6, FETE, 22)),
        ('bac', -22.4, -15.4, 2.6, .7, .05), ('bac', -9.0, -15.4, 2.6, .7, .05), ('bac', 9.0, -15.4, 2.6, .7, .05), ('bac', 22.2, -15.4, 2.6, .7, .05),
        ('candelabre', -6.7, -15.6, 3.4, .05), ('candelabre', 6.7, -15.6, 3.4, .05),
        ('poubelle', (25.0, 15.75, .05), 0), ('allee', -4.3, -16, 4.3, -15.1, 'creme'),
    ],
    loin=[
        ('tourne', (0, -.4, 0), 0, ('voute', 50.8, 4.0, 3.2, 5.4, 2.3, 4, .75)), ('tourne', (0, -8.1, 0), 90, ('voute', 13.9, 5.6, 3.1, 5.8, 2.3, 4, .75)), ('entree_galerie',), ('bout_allee', 'droite'), ('bout_allee', 'gauche'),
        ('lueur', OUEST, 'avant', (.5, .1, 6.5, 4.7, 'petrole'), (7.0, .1, 13.0, 4.7, 'rose'), (13.5, .1, 19.4, 4.7, 'jaune'), (.9, .4, 6.1, 3.7, 'fenetre_chaude', True), (7.4, .4, 12.6, 3.7, 'fenetre_chaude', True), (13.9, .4, 19.0, 3.7, 'fenetre_chaude', True)),
        ('lueur', EST, 'avant', (.4, .1, 6.3, 4.7, 'bleu_fonce'), (6.8, .1, 12.8, 4.7, 'orange'), (13.3, .1, 19.3, 4.7, 'vert_fonce'), (.8, .4, 5.9, 3.7, 'fenetre_chaude', True), (7.2, .4, 12.4, 3.7, 'fenetre_chaude', True), (13.7, .4, 18.9, 3.7, 'fenetre_chaude', True)),
        ('plat', 6.6, -13.6, 24.8, -9.8, 6.05, 'gazon'), ('plat', -24.9, -13.8, -7.0, -6, 6.05, 'bois_clair'), ('plat', -23.8, 5.2, -15.6, 10, 6.0, 'bleu_fonce')])

# --- Le Salon ----------------------------------------------------------------------------------------------------------
SALON = (-11.5, -7.6, 11.5, 8.4)


@lettre('X', 'salle d’exposition ouverte', lambda x0, x1, z, h, s: [(x0, z + .12, x1 - x0, h - .12, 5.4)])
def p_expo(b, x0, x1, z, h, s):
    '''Vraie profondeur derrière la vitre : sol clair, fond allumé, trois voitures sur leurs socles.'''
    w, D, bas = x1 - x0, 5.4, z + .13
    b.plat(x0, 0, x1, D, bas, 'blanc_sale')
    for i in range(1, 6):
        b.plat(x0 + w * i / 6 - .03, 0, x0 + w * i / 6 + .03, D, bas + .015, 'gris_clair')
    b.quad(x0, bas, x1, z + h, D - .02, 'ardoise')
    for i in range(6):   # fond de panneaux lumineux
        b.quad(x0 + w * i / 6 + .12, bas + .5, x0 + w * (i + 1) / 6 - .12, z + h - .3, D - .06, 'fenetre_chaude' if i % 2 else 'fenetre_froide', 'veille')
    n = 7
    for i in range(n + 1):   # vitrage : montants fins
        a = x0 + w * i / n
        b.box((.09, .09, h - .1), (min(max(a, x0 + .05), x1 - .05), .08, bas), 'metal_fonce', sans='bt')
    b.quad(x0, bas, x1, bas + .16, .02, 'metal_fonce')
    for k, (c, genre, rz) in enumerate((('jaune', 'cabriolet', 38), ('rouge', 'coupe', 24), ('blanc_sale', '4x4', 40))):
        a, y = x0 + w * (k + .5) / 3, 2.55
        b.cyl(2.35, .16, (a, y, bas), 'gris_fonce', 12, dessus='gris_clair')
        b.anneau(2.42, bas + .03, 2.36, bas + .17, 'neon_cyan', 12, (a, y), True)
        b.bolide(a, y, bas + .17, c, rz, genre)


@piece
def lame(b, z0, z1, plan, r, color='blanc', mot=None, neon='neon_rose', fil='neon_cyan'):
    '''Grande dalle arrondie au-dessus de la vitrine ; un fil de lumière en souligne le bord.'''
    P, _ = b.contour(plan, {'avd': (r, 1 if b.simple else 4), 'avg': (r, 1 if b.simple else 4)})
    n = len(P)
    for i in range(n):
        p, c = P[i], P[(i + 1) % n]
        b.face([(*p, z0), (*c, z0), (*c, z1), (*p, z1)], color)
        if min(p[1], c[1]) < plan[1] + r + .1:
            u = (c[0] - p[0], c[1] - p[1])
            d = math.hypot(*u)
            o = (u[1] / d * .04, -u[0] / d * .04)
            b.face([(p[0] + o[0], p[1] + o[1], z0 + .05), (c[0] + o[0], c[1] + o[1], z0 + .05), (c[0] + o[0], c[1] + o[1], z0 + .17), (p[0] + o[0], p[1] + o[1], z0 + .17)], fil, True)
    b.face([(*p, z1) for p in P], 'blanc_sale')
    b.face([(*p, z0) for p in P[::-1]], 'blanc_sale')
    if mot:
        b.quad(-4.9, z0 + .22, 4.9, z1 - .06, plan[1] - .03, 'gris_nuit')
        b.halo(mot, .7, (0, plan[1] - .035, z0 + .34), neon, .13, saillie=.07)
        with b.at((0, plan[3], 0), 180):   # et côté mer
            b.quad(-4.9, z0 + .22, 4.9, z1 - .06, -.02, 'gris_nuit')
            b.halo(mot, .7, (0, -.025, z0 + .34), neon, .13, saillie=.05)


q.batiment(
    'salon_auto', taille=(24, 7, 18), graine=5, sol='creme', note='Le Salon, voitures de luxe : trois voitures en vraie profondeur derrière la vitrine, dalle blanche arrondie, enseigne rose.',
    volumes=[dict(plan=SALON, rez=4.75, etages=1, mur='blanc_sale', socle='ardoise', hsocle=.13, attique=.1, coins={'avd': (2.6, 3), 'avg': (2.6, 3)}, descentes=False,
                  facades=dict(avant='X', avd='.', avg='.', droite='. K2 K2 . .', gauche='. . . K2', arriere='S . R1.4 . K2 K2'), style=dict(bord=0, tour='blanc_sale', tableau='ardoise', tablette='metal_fonce', vitrine='fenetre_chaude', rayon='voiture', linteau=.9),
                  toit=('rien',), loin=dict(coins=None, facades=dict(autres='.')))],
    pieces=[
        ('lame', 4.85, 6.05, (-11.95, -8.85, 11.95, 8.9), 3.4, 'blanc', 'LE SALON'),
        ('massif', -10.6, 5.4, -2.2, 8.0, 6.05, 6, 'blanc_sale', .15, .55), ('massif', -11.0, -3.4, -8.9, 4.4, 6.05, 5, 'blanc_sale', .15, .55),
        ('bloc', -6.6, -4.6, 6.05, 6.6, -.6, 6.22, 'metal_fonce'), *[('plat', -6.45 + i * 2.6, -4.45, -4.0 + i * 2.6, -.75, 6.26, 'fenetre_chaude' if i % 2 else 'verre_ciel', bool(i % 2)) for i in range(5)],
        ('bloc', 2.4, 2.8, 6.05, 9.6, 6.6, 6.6, 'zinc', {'haut': 'metal'}), *[('plat', 2.8 + i * 1.1, 3.2, 3.5 + i * 1.1, 6.2, 6.63, 'metal_fonce') for i in range(6)],
        ('au_mur', SALON, 'droite', ('bandes', .3, .15, 2.6, 4.75, ('bois', None), 7)), ('au_mur', SALON, 'gauche', ('bandes', .6, .15, 9.0, 4.75, ('bois', None), 23)),
        ('au_mur', SALON, 'droite', ('bandes', 13.2, .15, 15.8, 4.75, ('bois', None), 7)),
        ('bac', -10.4, -8.3, 2.2, .7, .05), ('bac', 10.4, -8.3, 2.2, .7, .05), ('allee', -2, -9, 2, -7.6, 'pierre'),
    ],
    loin=[('lame', 4.85, 6.05, (-11.95, -8.85, 11.95, 8.9), 3.4, 'blanc'), ('quad', -4.2, 5.2, 4.2, 5.85, -8.9, 'neon_rose', True), ('lueur', SALON, 'avant', (1.5, .2, 21.5, 4.8, 'fenetre_froide', 'veille')), ('lueur', SALON, 'droite', (3, .3, 10, 4, 'fenetre_chaude', True)),
          *[('quad', x - 1.9, .3, x + 1.9, 1.4, -7.75, c) for x, c in ((-6.2, 'jaune'), (0, 'rouge'), (6.2, 'gris'))]])

# --- La salle de sport ---------------------------------------------------------------------------------------------------
SPORT = (-9.5, -6.3, 9.5, 6.6)


@piece
def gants(b, L, z0, z1):
    '''Fresque du pignon : deux gants de boxe qui se touchent.'''
    m, c = L / 2, (z0 + z1) / 2
    b.quad(.5, z0, L - .5, z1, -.03, 'petrole')
    b.bandes(.5, z0, L - .5, z1, (None, 'volet_bleu'), 9, -.04, 0)
    for s, col in ((-1, 'rouge'), (1, 'jaune')):
        F = lambda pts, k, y: b.forme([(m + s * px, c + pz) for px, pz in (pts if s > 0 else pts[::-1])], y, k)
        F([(.1, -.35), (.45, -.95), (1.9, -1.0), (2.3, -.6), (2.3, .65), (1.7, 1.1), (.6, 1.05), (.12, .5)], col, -.06)
        F([(.75, -.15), (1.7, -.3), (1.75, .2), (.9, .32)], 'rouge_fonce' if s < 0 else 'orange', -.075)
        F([(2.3, -.75), (3.1, -.8), (3.1, .8), (2.3, .8)], 'blanc_sale', -.06)
        F([(3.1, -.62), (4.6, -.7), (4.6, .7), (3.1, .62)], 'bois', -.06)
    for a in range(5):
        t = math.radians(30 + a * 30)
        p, d = (math.cos(t), math.sin(t)), (-math.sin(t) * .09, math.cos(t) * .09)
        b.forme([(m + p[0] * 1.35 - d[0], c + p[1] * 1.35 - d[1]), (m + p[0] * 1.9, c + p[1] * 1.9), (m + p[0] * 1.35 + d[0], c + p[1] * 1.35 + d[1])], -.06, 'creme')


@piece
def haltere(b, x, z, k=1.0, neon='neon_vert'):
    '''Haltère au néon, debout sur l'auvent.'''
    b.quad(x - 1.5 * k, z - .1 * k, x + 1.5 * k, z + .1 * k, 0, neon, True)
    for s in (-1, 1):
        for a, h in ((.85, .8), (1.15, .6), (1.42, .36)):
            b.box((.2 * k, .16, 2 * h * k), (x + s * a * k, 0, z - h * k), neon, True, sans='d')


q.batiment(
    'salle_sport', taille=(20, 7, 14), graine=9, sol='trottoir', note='LE RING, salle de sport : toit en dents de scie vitrées, coureurs en vitrine, haltère au néon vert, fresque de gants.',
    volumes=[dict(plan=SPORT, rez=4.5, etages=1, mur='brique', socle='gris_fonce', attique=.2, usure=1, taches=('brique_fonce', 'crepi'), bandeaux=None,
                  facades=dict(avant='K2.4 K2.4 v1.5 K2.4', droite='.', gauche='. N2 . N2 .', arriere='S . N . N . E'), style=dict(tour='blanc_sale', rayon='sport', linteau=1.2, tablette='gris_nuit', cadre='gris_nuit'),
                  toit=('sheds', dict(f=2.1, n=4, couleurs=('zinc', 'metal'), mur='brique', allume=.75)), loin=dict(facades=dict(autres='.'), toit=('sheds', dict(f=2.1, n=4, couleurs=('zinc', 'metal'), mur='brique', allume=1))))],
    pieces=[
        ('au_mur', SPORT, 'avant', ('box', (19.2, .3, 1.05), (9.5, -.15, 3.5), 'gris_nuit', {'sans': 'd'}), ('quad', .1, 3.52, 18.9, 3.6, -.33, 'neon_vert', True), ('halo', 'LE RING', .68, (6.2, -.31, 3.74), 'neon_vert', .12), ('box', (3.2, .66, .16), (11.75, -.36, 3.3), 'jaune', {'sans': ''})),
        ('tourne', (4.4, -6.75, 0), 0, ('haltere', 1.2, 4.05, .62)),
        ('au_mur', SPORT, 'droite', ('gants', 12.9, .9, 4.3)), ('au_mur', SPORT, 'gauche', ('clim_mur', 6.0, 3.2), ('coffret', .8, 1.1)),
        ('au_mur', SPORT, 'arriere', ('quad', 7.0, 3.45, 12.4, 4.35, -.03, 'gris_nuit'), ('halo', 'LE RING', .6, (9.7, -.035, 3.6), 'neon_vert', .11), ('clim_mur', 5.0, 3.3), ('tag', 9.2, .7, 2.4, 1.2, ('jaune', 'petrole', 'orange'))),
        ('bac', -7.6, -6.75, 2.6, .4, .05), ('bac', 7.0, -6.75, 2.6, .4, .05), ('poubelle', (9.7, 5.6, .05), 90),
    ],
    loin=[('lueur', SPORT, 'avant', (.5, .3, 9.6, 3.3, 'fenetre_chaude', True), (13.0, .3, 18.4, 3.3, 'fenetre_chaude', True), (0, 3.5, 19, 4.5, 'gris_nuit'), (3.6, 3.75, 8.8, 4.3, 'blanc'), (13.5, 3.7, 16.5, 4.35, 'neon_vert', True)),
          ('lueur', SPORT, 'droite', (.5, .9, 12.4, 4.3, 'petrole'), (3.8, 1.7, 6.4, 3.5, 'rouge'), (6.5, 1.7, 9.1, 3.5, 'jaune'))])

# --- L'hôpital du nord ------------------------------------------------------------------------------------------------------
SOINS, TOUR, ACCUEIL = (-18.4, -1.6, 18.4, 8.4), (-3.2, -3.4, 3.2, -1.6), (-12.6, -7.4, 3.2, -1.6)


@lettre('j', 'fenêtre de chambre')
def p_chambre(b, x0, x1, z, h, s):
    '''Fenêtre large et légère : cadre, vitre, meneau, panneau de couleur dessous.'''
    a, c, on = x0 + .22, x1 - .22, b.r.random()
    b.quad(a - .1, z + .28, c + .1, z + h - .3, -.03, s['cadre'])
    b.quad(a, z + .38, c, z + .82, -.05, b.r.choice(s['allege']))
    k = 'fenetre_chaude' if on < .22 else 'fenetre_froide' if on < .34 else b.r.choice(('verre', 'verre_bleu', 'verre'))
    b.quad(a, z + .9, c, z + h - .4, -.05, k, on < .34)
    m = a + (c - a) * .62
    b.quad(m - .04, z + .9, m + .04, z + h - .4, -.07, s['cadre'])
    if .34 < on < .5:
        b.quad(a, z + h - .4 - .7, m - .04, z + h - .4, -.065, 'tissu_beige')


@piece
def croix_lumiere(b, x, z, r=1.9, neon='neon_cyan'):
    '''Croix lumineuse : caisson blanc, croix pleine, halo. Bleue : aucun emblème réel.'''
    k = r * .36
    b.box((2 * r + .7, .3, 2 * r + .7), (x, -.15, z - r - .35), 'blanc', sans='d')
    b.quad(x - k, z - r, x + k, z + r, -.34, neon, True)
    for s in (-1, 1):
        a, c = sorted((x + s * k, x + s * r))
        b.quad(a, z - k, c, z + k, -.34, neon, True)


@piece
def urgences(b, x0, x1, y0, y1, h=4.0):
    '''Auvent des urgences : dalle épaisse, bord rouge allumé, sas vitré dessous, couloir hachuré au sol.'''
    b.bloc(x0, y0, h, x1, y1, h + .95, 'rouge', sans='', haut='blanc_sale')
    b.quad(x0 + .1, h + .03, x1 - .1, h + .12, y0 - .03, 'neon_rouge', True)
    if b.simple:
        b.quad(x0 + 1.4, h + .3, x1 - 1.4, h + .75, y0 - .04, 'neon_menthe', True)
        return
    b.texte('URGENCES', .62, ((x0 + x1) / 2, y0 - .02, h + .2), 'blanc', False, e=.12, saillie=.07)
    b.face([(x0 + .5, y0 + .4, h - .02), (x0 + .5, y1, h - .02), (x1 - .5, y1, h - .02), (x1 - .5, y0 + .4, h - .02)], 'fenetre_froide', True)
    for x in (x0 + .5, x1 - .5):
        b.box((.4, .4, h - .05), (x, y0 + .7, .05), 'blanc_sale', sans='bt')
        b.quad(x - .2, .05, x + .2, .75, y0 + .48, 'jaune')
    b.plat(x0 + .9, y0 + .1, x1 - .9, y1, .07, 'gris_fonce')
    n = 7
    for i in range(n):
        a = x0 + 1.2 + (x1 - x0 - 2.8) * i / n
        b.face([(a, y0 + .3, .09), (a + .35, y0 + .3, .09), (a + .85, y0 + 1.3, .09), (a + .5, y0 + 1.3, .09)], 'jaune')
    c, w = (x0 + x1) / 2, 4.6
    b.quad(c - w / 2 - .2, .05, c + w / 2 + .2, 3.4, y1 - .04, 'gris_nuit')
    b.quad(c - w / 2, .15, c + w / 2, 3.2, y1 - .07, 'fenetre_froide', True)
    b.croix(c - w / 2, .15, w, 3.05, y1 - .1, 'gris_nuit', 4, 1, .1)
    b.quad(c - w / 2, 2.4, c + w / 2, 2.5, y1 - .11, 'gris_nuit')
    for k in (-1, 1):
        b.quad(c + k * w / 4 - .5, .9, c + k * w / 4 + .5, 1.15, y1 - .11, 'rouge')


CLAIR = dict(cadre='blanc', tour='blanc_sale', allege=('volet_bleu', 'petrole', 'verre_ciel', 'volet_bleu'), bord=.3, clair=.4)
q.batiment(
    'hopital_nord', taille=(38, 17, 18), graine=31, sol='pierre', tris=3000, note='Hôpital du nord : longue aile blanche à panneaux bleus, tour vitrée à croix bleue, auvent rouge des urgences, héliport.',
    volumes=[
        dict(plan=SOINS, rez=4.2, etages=4, etage=2.95, mur='blanc_sale', mur_rez='volet_bleu', socle='gris_fonce', attique=.7, bandeaux='blanc', descentes=False,
             facades=dict(avant=['f f . . . . . . . . f', 'j*5 .2.2 j*5'], droite=['f S f', 'j . j'], gauche=['f . f', 'j . j'], arriere=['S . R1.6 f . f f . S', 'j*10'], style_avant=dict(eco=True)), style=CLAIR,
             toit=('terrasse', dict(creux=.6, sol='dalles', couv='blanc')), loin=dict(facades=dict(avant='.', droite='. L .', gauche='. L .', arriere='. L4 .'), toit=('terrasse', dict(sol='dalles', couv='blanc'))),
             dessus=[('heliport', 12.6, 3.5, .5, 4.2), ('cyl', 4.3, .5, (12.6, 3.5, 0), 'beton_clair', 12, {'bouts': ''}), ('technique', -13.6, 5.2, 0, 5, 3, 1.5), ('clim', (-8.6, 5.6, 0), 0, 1.8, 1.4, 1.0), ('clim', (-6.2, 5.6, 0), 0, 1.8, 1.4, 1.0), ('champ_solaire', -16.4, .4, 0, 5, 1), ('flaque', 4.6, 6.0, .9, 0)]),
        dict(plan=TOUR, rez=4.2, etages=5, etage=2.45, z=0, mur='petrole', socle=None, attique=.2, bandeaux=None, descentes=False, facades=dict(avant=['.', '.'], autres=['.', 'L']), style=dict(CLAIR, tour='blanc'), toit=('terrasse', dict(creux=.15, sol='zinc', couv='blanc')), loin=dict(facades=dict(autres='.'))),
        dict(plan=ACCUEIL, rez=3.9, etages=1, mur='blanc_sale', socle=None, attique=.6, descentes=False, facades=dict(avant='h h D1.7 h h', gauche='h h', droite='. .', arriere='.'), style=dict(CLAIR, bord=.25, tablette='petrole'), toit=('terrasse', dict(creux=.4, sol='dalles', couv='blanc')),
             dessus=[('massif', -11.9, -6.8, -4.6, -2.4, 0, 6, 'blanc_sale'), ('massif', -3.6, -6.8, 2.4, -4.4, 0, 5, 'blanc_sale')], loin=dict(facades=dict(autres='.'))),
    ],
    pieces=[
        ('au_mur', TOUR, 'avant', ('croix_lumiere', 3.2, 12.9, 1.95)), ('quad', -2.7, 4.7, 2.7, 9.9, -3.43, 'fenetre_froide', True), ('croix', -2.7, 4.7, 5.4, 5.2, -3.47, 'blanc', 4, 3, .1),
        ('au_mur', ACCUEIL, 'avant', ('box', (7.6, .16, .95), (7.9, -.08, 3.72), 'petrole', {'sans': 'd'}), ('halo', 'HOPITAL', .6, (7.9, -.17, 3.9), 'neon_cyan', .1, 'blanc', .07)),
        ('urgences', 6.0, 17.6, -8.75, -1.6), ('mat', -17.4, 7.4, 13.1, 3.2),
        ('candelabre', -14.4, -8.4, 3.4, .05), ('massif', -18.6, -8.6, -13.2, -2.4, .05, 5, 'blanc_sale'), ('bac', 4.6, -8.2, 1.6, .7, .05),
    ],
    loin=[('au_mur', TOUR, 'avant', ('croix_lumiere', 3.2, 12.9, 1.95)), ('urgences', 6.0, 17.6, -8.75, -1.6), ('lueur', ACCUEIL, 'avant', (.4, .2, 15.4, 3.4, 'fenetre_chaude', True)), ('lueur', TOUR, 'avant', (.5, 4.7, 5.9, 9.9, 'fenetre_froide', True)),
          *[('lueur', SOINS, 'avant', (.6, z, 14.8, z + 1.6, 'verre_bleu'), (22, z, 36.2, z + 1.6, 'verre_bleu')) for z in (5.1, 8.05, 11.0)], ('plat', -11.9, -6.8, 2.4, -2.4, 4.52, 'gazon'), ('plat', 9.4, .5, 15.8, 6.5, 13.8, 'gris_fonce')])

# --- La casse -----------------------------------------------------------------------------------------------------------------
CASSE = (-2.2, -1.3, 1.9, 1.75)


@piece
def bureau_casse(b):
    '''Tout ce qui s'accroche au vieux bungalow : tôle, enjoliveurs, tuyau de poêle, enseigne, pneus.'''
    x0, y0, x1, y1 = CASSE
    b.face([(x0 - .2, y0 - .55, 2.78), (x1 + .2, y0 - .55, 2.78), (x1 + .2, y1 + .15, 2.5), (x0 - .2, y1 + .15, 2.5)], 'rouille')
    for i in range(0 if b.simple else 7):
        x = x0 - .1 + i * .68
        b.face([(x, y0 - .55, 2.8), (x + .3, y0 - .55, 2.8), (x + .3, y1 + .15, 2.52), (x, y1 + .15, 2.52)], ('metal', 'tuile')[i % 2])
    b.quad(x0 - .2, 2.62, x1 + .2, 2.78, y0 - .55, 'brique_fonce')
    b.box((3.3, .12, .8), (-.15, y0 - .5, 2.66), 'gris_nuit', sans='')
    if b.simple:
        b.quad(-1.3, 2.86, 1.0, 3.26, y0 - .6, 'neon_orange', True)
        return
    b.halo('CASSE', .5, (-.15, y0 - .565, 2.81), 'neon_orange', .085, saillie=.04)
    b.tube((1.3, 1.1, 2.4), (1.3, 1.1, 3.35), .1, 'metal_fonce', 5)
    b.cyl(.18, .12, (1.3, 1.1, 3.35), 'rouille', 6)
    for i in range(3):
        b.pneu((2.1, -.35, .15 + i * .2), 'z', .3)
    b.pneu((-1.2, .8, 2.75), 'z', .3)
    with b.at((x1, y0, 0), 90):   # enjoliveurs en trophées
        for i, (a, z) in enumerate(((.5, 1.3), (1.15, 1.75), (.6, 2.1), (1.75, 1.25), (2.35, 1.9))):
            b.disque(a, z, .2, -.03, 'acier', n=7)
            b.disque(a, z, .08, -.045, ('noir', 'rouge_fonce')[i % 2], n=5)


q.batiment(
    'casse_bureau', taille=(5, 3.5, 4), graine=4, sol='bitume', tris=800, note='Bureau de la casse : vieux bungalow, toit de tôle, enseigne orange, enjoliveurs aux murs, pneus.',
    volumes=[dict(plan=CASSE, rez=2.4, etages=1, z=.05, mur='volet_bleu', socle='rouille', hsocle=.4, attique=.05, usure=2, taches=('rouille', 'crepi'), descentes=False,
                  facades=dict(avant='f1.2 S', gauche='f', droite='.', arriere='. o'), style=dict(tour='crepi', lf=1.1, hf=1.0, appui=1.0, clair=1, porte='rouille'), toit=('rien',), loin=dict(z=0, facades=dict(autres='.')))],
    pieces=[('bureau_casse',), ('poubelle', (-2.25, 1.5, .05), 0, 'metal')], loin=[('bureau_casse',), ('lueur', CASSE, 'avant', (.4, 1.0, 1.7, 2.0, 'fenetre_chaude', True), (2.5, .2, 3.5, 2.2, 'rouille'))])

# --- La guérite du port ---------------------------------------------------------------------------------------------------------
@piece
def guerite(b):
    '''Guérite vitrée sur ses quatre faces, rayée rouge et blanc, gyrophare.'''
    r = .8
    P = (-r, -r, r, r)
    b.bloc(-.9, -.9, 0 if b.simple else .05, .9, .9, .2, 'jaune', haut='beton')
    for i, (nom, L, rep) in enumerate(b.mur4(*P)):
        with rep:
            b.quad(0, .2, L, 2.35, 0, 'blanc_sale')
            if not b.simple:
                b.bandes(0, .3, L, .95, ('rouge', None), 6, -.015, .2)
            b.quad(.12, 1.1, L - .12, 2.15, -.02, 'fenetre_chaude', True)
            if b.simple:
                continue
            b.quad(L / 2 - .03, 1.1, L / 2 + .03, 2.15, -.035, 'blanc_sale')
            if i == 0:   # gardien assis, en ombre
                b.forme([(.4, 1.1), (1.0, 1.1), (.95, 1.5), (.45, 1.5)], -.03, 'bleu_fonce')
                b.disque(.7, 1.67, .15, -.03, 'bois', n=6)
            if i == 1:   # porte
                b.quad(.35, .2, L - .35, 2.2, -.03, 'petrole')
                b.quad(.45, 1.15, L - .45, 2.05, -.045, 'fenetre_chaude', True)
            if i == 3:
                b.quad(.2, .35, L - .2, .8, -.03, 'gris_nuit')
                b.texte('PORT', .26, (L / 2, -.03, .45), 'blanc', saillie=.02)
    b.bloc(-.98, -.98, 2.35, .98, .98, 2.52, 'rouge', haut='blanc_sale', sans='')
    b.cyl(.13, .22, (.45, .45, 2.52), 'neon_orange', 6, neon=True)
    if not b.simple:
        b.tube((-.6, .6, 2.5), (-.6, .6, 2.8), .02, 'noir', 3)
        b.box((.5, .3, .05), (0, -.93, 1.05), 'metal', sans='d')


q.batiment('port_guerite', taille=(2, 2.8, 2), graine=2, sol='beton', tris=400, note='Guérite du port : vitrée, rayée rouge et blanc, gyrophare orange.', pieces=[('guerite',)], loin=[('guerite',)])

if __name__ == '__main__':
    q.fabriquer()
