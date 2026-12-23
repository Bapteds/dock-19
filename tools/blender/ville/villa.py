"""Villa de luxe : deux étages de crépi clair, portique à colonnes, balcon, baies allumées, piscine sur le toit.

Double porte de 2 m centrée : elle couvre la case de porte du plan, à x = -0,5 (facade_2) comme à x = +0,5 (facade_11).
Baies de 2 m au milieu des trois autres côtés, en face de la case de fenêtre du plan.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

b = debut(77)
MUR, BLANC, PIERRE, OR = 'blanc_sale', 'blanc', 'pierre', 'laiton'
X0, Y0, X1, Y1 = -6.6, -4.2, 6.6, 5.6   # rez-de-chaussée
XE, YE = 2.8, -3.4                      # bord droit et bord avant de l'étage
H1, H2 = 3.5, 6.7                       # terrasse de droite, toit


def baie(t, n=2, allume=True, plat=True, balustre=False):
    """Grande baie encadrée de pierre ; `n` vantaux. `plat` : posée sur le mur, sans trou, bien moins chère."""
    x, z, w, h = t
    y = -.02 if plat else .12
    b.quad(x, z, x + w, z + h, y, 'fenetre_chaude' if allume else 'verre', allume)
    for a, c in ((x, x + w * .13), (x + w * .87, x + w)):
        b.quad(a, z, c, z + h, y - .02, 'tissu_beige' if allume else 'verre_clair')
    for i in range(1, n):
        m = x + w * i / n
        b.quad(m - .035, z, m + .035, z + h, y - .04, 'bois_fonce')
    b.quad(x, z + h * .76, x + w, z + h * .76 + .06, y - .04, 'bois_fonce')
    for a in (x - .09, x + w + .09):
        b.box((.18, .16, h + .1), (a, -.08, z), PIERRE, sans='bdt')
    b.box((w + .5, .26, .14), (x + w / 2, -.13, z + h + .1), BLANC, sans='d')
    if balustre:
        b.box((w + .2, .26, .1), (x + w / 2, -.13, z - .1), BLANC, sans='bd')
        for i in range(5):
            a = x + w * (i + .5) / 5
            b.quad(a - .03, z, a + .03, z + .8, -.2, OR)
        b.box((w + .1, .05, .06), (x + w / 2, -.2, z + .8), OR, sans='bdgr')


def applique(x, z):
    b.box((.16, .14, .42), (x, -.07, z), 'fenetre_chaude', True, sans='d')
    b.box((.22, .18, .06), (x, -.09, z + .42), OR, sans='bd')


def balustrade(p, q, z, h=.6, pas=1.0):
    """Muret ajouré de pierre blanche entre deux points alignés sur un axe."""
    dx, dy = q[0] - p[0], q[1] - p[1]
    L = abs(dx) + abs(dy)
    s = (.16, L) if dx == 0 else (L, .16)
    m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
    b.box((*s, .1), (*m, z), BLANC)
    b.box((s[0] + .06, s[1] + .06, .1), (*m, z + h - .1), BLANC)
    n = max(1, round(L / pas))
    for i in range(n + 1):
        gros = i in (0, n)
        e = .2 if gros else .11
        b.box((e, e, h - .2 + (.16 if gros else 0)), (p[0] + dx * i / n, p[1] + dy * i / n, z + .1), BLANC, sans='b' if gros else 'bt')


# --- parvis ----------------------------------------------------------------------
b.bloc(-7, -6, 0, 7, 6, .06, 'gris_fonce', haut='beton_clair')
b.plat(-6.8, -5.8, -2.9, -4.3, .08, 'vert_fonce')
b.plat(2.9, -5.8, 6.8, -4.3, .08, 'vert_fonce')

# --- rez-de-chaussée ---------------------------------------------------------------
porte = (5.6, .26, 2.0, 2.5)
rez = {
    'avant': [(1.0, .55, 2.5, 2.25), porte, (9.7, .55, 2.5, 2.25)],
    'droite': [(.9, .55, 1.7, 2.25), (3.2, .26, 2.0, 2.54), (6.2, .55, 2.6, 2.25)],
    'arriere': [(.9, .55, 3.2, 2.25), (5.6, .26, 2.0, 2.54), (9.1, .55, 3.2, 2.25)],
    'gauche': [(1.0, .55, 2.6, 2.25), (4.6, .26, 2.0, 2.54), (7.4, .55, 1.5, 2.25)],
}
for nom, L, rep in b.mur4(X0, Y0, X1, Y1):
    with rep:
        if nom == 'avant':
            b.mur(L, H1, rez[nom], MUR, prof=.12, socle=PIERRE, hsocle=.5, cadre=PIERRE)
        else:
            b.quad(0, 0, L, .5, 0, PIERRE)
            b.quad(0, .5, L, H1, 0, MUR)
        for i, t in enumerate(rez[nom]):
            if t is not porte:
                baie(t, 3 if t[2] > 2.3 else 2, allume=(nom, i) not in (('gauche', 2), ('droite', 0)), plat=nom != 'avant')
        b.box((L + .3, .22, .22), (L / 2, -.05, H1 - .12), BLANC, sans='d')
        if nom != 'avant':
            applique((rez[nom][0][0] + rez[nom][0][2] + rez[nom][1][0]) / 2, 1.5)
            applique((rez[nom][1][0] + rez[nom][1][2] + rez[nom][2][0]) / 2, 1.5)
        else:
            x, z, w, h = porte
            for k in (0, 1):  # deux vantaux de bois, poignées dorées, vitres hautes
                a = x + k * w / 2
                b.quad(a + .02, z, a + w / 2 - .02, z + h * .84, .1, 'bois')
                b.quad(a + .16, z + .2, a + w / 2 - .16, z + .85, .08, 'bois_fonce')
                b.quad(a + .2, z + 1.05, a + w / 2 - .2, z + 1.9, .08, 'fenetre_chaude', True)
                b.box((.06, .07, .5), (x + w / 2 + (-.1, .1)[k], .06, z + .8), OR, sans='bd')
            b.quad(x, z + h * .84, x + w, z + h, .1, 'fenetre_chaude', True)
            b.quad(x, z, x + w, z + h, .12, 'noir')
            for a in (x - .13, x + w + .13):
                b.box((.26, .14, h), (a, -.07, z), PIERRE, sans='bd')
            b.box((w + .8, .3, .2), (x + w / 2, -.15, z + h), BLANC, sans='d')
            applique(x - .62, 1.55)
            applique(x + w + .62, 1.55)

# --- étage ---------------------------------------------------------------------------
E = H1 + .14
haut = {
    'avant': [(.8, E + .55, 2.2, 1.85), (5.4, E + .1, 2.4, 2.3)],
    'droite': [(1.0, E + .1, 3.0, 2.3), (5.2, E + .1, 3.0, 2.3)],
    'arriere': [(.8, E + .55, 2.2, 1.85), (3.7, E + .55, 2.0, 1.85), (6.4, E + .55, 2.2, 1.85)],
    'gauche': [(.9, E + .55, 2.0, 1.85), (3.6, E + .55, 2.0, 1.85), (6.3, E + .55, 2.0, 1.85)],
}
for nom, L, rep in b.mur4(X0, YE, XE, Y1):
    with rep:
        b.quad(0, H1, L, H2, 0, MUR)
        for i, t in enumerate(haut[nom]):
            baie(t, 3 if t[2] > 2.3 else 2, allume=(nom, i) not in (('arriere', 1), ('gauche', 2)), balustre=t[1] > E + .3)
        b.box((L + .5, .34, .26), (L / 2, -.08, H2 - .06), BLANC, sans='d')
b.plat(X0, Y0, XE, YE, H1 + .1, 'beton_clair')

# --- portique : quatre colonnes, balcon, fronton ------------------------------------------
YC, PX = -5.45, 2.35
b.bloc(-2.8, -5.9, .06, 2.8, Y0, .24, PIERRE, haut=BLANC)
b.bloc(-1.6, -6.0, .06, 1.6, -5.9, .15, PIERRE)
b.plat(-.8, -5.85, .8, Y0, .26, 'rouge_fonce')
b.bloc(-2.75, -5.85, H1 - .2, 2.75, Y0, H1 + .1, BLANC, haut='beton_clair', sans='')
b.quad(-2.6, H1 - .1, 2.6, H1 - .03, -5.87, 'fenetre_chaude', True)
b.box((1.0, .5, .1), (0, -5.0, H1 - .3), 'fenetre_chaude', True, sans='t')
for x in (-PX, -1.35, 1.35, PX):
    for z0, z1 in ((.24, H1 - .2), (H1 + .1, H2 - .3)):
        b.box((.5, .5, .16), (x, YC, z0), BLANC)
        b.cyl(.19, z1 - z0 - .3, (x, YC, z0 + .16), BLANC, 8, r2=.16, bouts='')
        b.box((.46, .46, .14), (x, YC, z1 - .14), BLANC, sans='td')
for p, q in (((-PX + .3, YC - .2), (PX - .3, YC - .2)), ((-PX, YC + .35), (-PX, Y0)), ((PX, YC + .35), (PX, Y0))):
    balustrade(p, q, H1 + .1, .75, .52)
b.bloc(-2.75, -5.85, H2 - .3, 2.75, YE, H2 + .2, BLANC, sans='')
b.quad(-2.6, H2 - .22, 2.6, H2 - .15, -5.87, 'fenetre_chaude', True)
F, YF = 7.75, YE + .3                   # fronton à deux pans
b.face([(-2.85, -5.8, H2 + .2), (2.85, -5.8, H2 + .2), (0, -5.8, F)], MUR)
b.face([(2.85, YF, H2 + .2), (-2.85, YF, H2 + .2), (0, YF, F)], MUR)
for s in (-1, 1):
    pan = [(s * 3.0, -5.95, H2 + .2), (s * 3.0, YF, H2 + .2), (0, YF, F + .06), (0, -5.95, F + .06)]
    b.face(pan if s > 0 else pan[::-1], 'tuile')
    bord = [(s * 3.0, -5.96, H2 + .2), (0, -5.96, F + .06), (0, -5.96, F - .12), (s * 2.7, -5.96, H2 + .2)]
    b.face(bord if s < 0 else bord[::-1], BLANC)
b.disque(0, H2 + .52, .26, -5.83, OR, n=10)
b.disque(0, H2 + .52, .18, -5.85, 'fenetre_chaude', True, n=10)

# --- terrasse du premier, à droite --------------------------------------------------------
TX0, TY0, TZ = XE + .02, Y0, H1 + .1
b.plat(TX0, TY0, X1, Y1, TZ, PIERRE)
for i in range(4):
    b.plat(TX0 + .35, .75 + i * 1.1, X1 - .45, 1.7 + i * 1.1, TZ + .03, 'bois_clair')
balustrade((XE + .3, Y0), (X1, Y0), TZ, pas=1.3)
balustrade((X1, Y0), (X1, Y1), TZ, pas=1.3)
balustrade((XE + .3, Y1), (X1, Y1), TZ, pas=1.3)
b.box((2.5, .8, .4), (4.6, 4.75, TZ), BLANC)            # canapés autour d'une table de feu
b.box((2.5, .22, .4), (4.6, 5.1, TZ + .4), BLANC, sans='b')
b.box((.8, 2.0, .4), (5.75, 3.2, TZ), BLANC)
b.box((.9, .9, .35), (4.2, 3.1, TZ), 'gris_fonce')
b.plat(3.95, 2.85, 4.45, 3.35, TZ + .37, 'neon_orange', True)
b.cyl(.05, 2.1, (4.7, -1.9, TZ), OR, 5, bouts='')         # parasol, table et sièges
b.cyl(1.35, .5, (4.7, -1.9, TZ + 1.95), 'rouge_fonce', 8, r2=.05, bouts='')
b.cyl(.55, .08, (4.7, -1.9, TZ + .7), BLANC, 8)
for x, y in ((3.8, -1.9), (5.6, -1.9), (4.7, -2.8), (4.7, -1.0)):
    b.box((.42, .42, .45), (x, y, TZ), 'bois')

# --- toit : piscine, plage de bois, pergola --------------------------------------------------
Z = H2 + .06
PX0, PY0, PX1, PY1 = -5.5, -1.9, -2.5, 4.4
b.pave([(X0, YE, XE, PY0 - .5, PIERRE), (X0, PY1 + .4, XE, Y1, PIERRE), (X0, PY0 - .5, PX0 - .4, PY1 + .4, PIERRE),
        (PX1 + 1.9, PY0 - .5, XE, PY1 + .4, PIERRE)], lambda x, y: (x, y, Z))
for i in range(4):                       # lames de la plage
    a = PX1 + .4 + i * .375
    b.plat(a, PY0 - .5, a + .375, PY1 + .4, Z, ('bois_clair', 'bois')[i % 2])
b.plat(PX0, PY0, PX1, PY1, Z - .02, 'ecran', True)          # eau éclairée
b.plat(PX0 + .5, PY0 + .5, PX1 - .5, PY1 - 1.3, Z, 'petrole', True)
for y, l in ((-.9, .22), (-.35, .1), (1.5, .3)):   # reflets en biais
    b.face([(PX0 + .5, y, Z + .02), (PX1 - .5, y + .9, Z + .02), (PX1 - .5, y + .9 + l, Z + .02), (PX0 + .5, y + l, Z + .02)], 'ecran', True)
for i in range(2):                       # marches
    b.plat(PX0 + .1, PY1 - .45 - i * .4, PX1 - .1, PY1 - .15 - i * .4, Z + .015, 'neon_menthe', True)
for a in ((PX0 - .4, PY0 - .5, PX1 + .4, PY0), (PX0 - .4, PY1, PX1 + .4, PY1 + .4), (PX0 - .4, PY0, PX0, PY1), (PX1, PY0, PX1 + .4, PY1)):
    b.bloc(a[0], a[1], Z, a[2], a[3], Z + .1, BLANC)
b.plat(PX1 + 1.92, PY0 - .5, PX1 + 2.02, PY1 + .4, Z + .02, 'fenetre_chaude', True)   # trait de lumière
b.plat(TX0 + .2, .75, TX0 + .28, 5.0, TZ + .03, 'fenetre_chaude', True)
for y in (-1.1, .4, 1.9):                # transats
    b.box((1.3, .6, .22), (-1.15, y, Z), BLANC)
    with b.at((-.5, y, Z + .2), ry=-40):
        b.box((.75, .6, .08), (.36, 0, 0), BLANC, sans='')
b.box((.36, .36, .2), (-1.2, 1.15, Z), 'fenetre_chaude', True)
b.box((.36, .36, .2), (-1.2, -.35, Z), 'fenetre_chaude', True)
for x in (.55, 2.35):                    # pergola et son salon
    for y in (2.2, 5.0):
        b.box((.14, .14, 1.55), (x, y, Z), 'bois_fonce', sans='bt')
    b.box((.14, 3.3, .14), (x, 3.6, Z + 1.5), 'bois_fonce', sans='')
for i in range(6):
    b.box((2.3, .12, .1), (1.45, 2.2 + i * .56, Z + 1.64), 'bois', sans='bd')
b.plat(.7, 2.35, 2.2, 4.85, Z + .03, 'rouge_fonce')
b.box((1.4, .6, .4), (1.45, 4.55, Z), 'tissu_beige')
b.box((.7, .7, .28), (1.45, 3.3, Z), 'fenetre_chaude', True)
for p, q in (((X0, YE), (-3.1, YE)), ((X0, YE), (X0, Y1)), ((X0, Y1), (XE, Y1)), ((XE, YE), (XE, Y1))):
    balustrade(p, q, Z, .5, 1.8)
for x, y in ((-6.05, 5.05), (2.25, -2.85), (-6.05, -2.85), (2.25, .6)):
    b.box((.6, .6, .35), (x, y, Z), BLANC)
    b.cyl(.36, .75, (x, y, Z + .3), 'feuillage', 6, r2=.12, bouts='t')

# --- jardin : haies taillées, cyprès, bornes lumineuses ------------------------------------------
for s in (-1, 1):
    b.box((3.6, .45, .6), (s * 4.95, -5.72, .08), 'feuillage', haut='vert')
    b.box((.45, 1.0, .6), (s * 3.2, -5.0, .08), 'feuillage', haut='vert')
    for x, h in ((s * 6.35, 4.3), (s * 4.15, 3.2)):
        b.cyl(.2, h * .25, (x, -4.95, .1), 'vert_fonce', 6, r2=.44, bouts='')
        b.cyl(.44, h * .75, (x, -4.95, .1 + h * .25), 'feuillage', 6, r2=0, bouts='')
    b.box((.18, .18, .55), (s * 3.2, -5.85, .06), 'fenetre_chaude', True)
    b.box((.5, .3, .1), (s * 5.25, -4.75, .08), 'fenetre_chaude', True)
fin(b, 'villa', dos=True)
