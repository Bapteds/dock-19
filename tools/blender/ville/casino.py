"""Casino « Le Grand Sept », fermé : angle arrondi en 6 pans, marquise à double rang d'ampoules, vitres violettes."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, sortir  # noqa: E402

b = debut(777)
X0, Y0, X1, Y1, R, H, ZT = -12.0, -6.0, 11.2, 7.4, 6.0, 11.0, 10.3
CX, CY, RM = X1 - R, Y0 + R, 7.4
arc = lambda r, k: (CX + r * math.cos(math.radians(-90 + 15 * k)), CY + r * math.sin(math.radians(-90 + 15 * k)))
PAN = 2 * R * math.sin(math.radians(7.5))
HM0, HM1 = 3.75, 5.6
VIO, OR = 'neon_violet', 'neon_or'

# (nom, origine, angle, longueur) des murs, dans le sens de parcours vu de dehors
murs = [('avant', (X0, Y0), 0, CX - X0)] + [(f'pan{k}', arc(R, k), 7.5 + 15 * k, PAN) for k in range(6)]
murs += [('droite', (X1, CY), 90, Y1 - CY), ('arriere', (X1, Y1), 180, X1 - X0), ('gauche', (X0, Y1), 270, Y1 - Y0)]


def vitre(x, z0, w, z1, neon=VIO, n=2):
    b.box((w + .24, .06, z1 - z0 + .24), (x + w / 2, -.03, z0 - .12), 'noir', sans='bd')
    b.quad(x, z0, x + w, z1, -.075, neon, True)
    for i in range(1, n):
        b.quad(x + w * i / n - .05, z0, x + w * i / n + .05, z1, -.095, 'noir')
    b.quad(x, z0 + (z1 - z0) * .72, x + w, z0 + (z1 - z0) * .72 + .09, -.095, 'noir')


for nom, o, a, L in murs:
    with b.at((*o, 0), a):
        pan = nom.startswith('pan')
        b.pave([(0, 0, L, .9, 'ardoise'), (0, .9, L, HM1, 'noir' if pan else 'pierre'), (0, HM1, L, H, 'pierre')], lambda x, z: (x, 0, z))
        if pan:
            k = int(nom[3])
            # entrée : portes dorées au milieu, vitres sombres sur les bords
            if k in (1, 2, 3, 4):
                b.quad(.12, .1, L - .12, 3.0, -.02, 'fenetre_chaude', True)
                b.quad(L / 2 - .05, .1, L / 2 + .05, 3.0, -.04, 'laiton')
                b.quad(.12, 2.4, L - .12, 2.5, -.04, 'laiton')
                b.quad(.12, .1, L - .12, .4, -.04, 'laiton')
                for x in (L / 2 - .2, L / 2 + .14):
                    b.quad(x, 1.0, x + .06, 1.7, -.055, 'noir')
            else:
                b.quad(.2, 1.1, L - .2, 3.2, -.02, VIO, True)
                b.quad(L / 2 - .04, 1.1, L / 2 + .04, 3.2, -.04, 'noir')
            # grande baie courbe à l'étage
            b.quad(.06, 6.2, L - .06, 9.5, -.02, VIO, True)
            b.quad(-.02, 6.2, .1, 9.5, -.05, 'noir')
            b.quad(0, 8.5, L, 8.6, -.05, 'noir')
            if k % 2 == 0:  # silhouettes de joueurs
                b.forme([(.4, 6.2), (1.1, 6.2), (1.0, 7.0), (.85, 7.1), (.9, 7.35), (.62, 7.35), (.66, 7.1), (.5, 7.0)], -.05, 'noir')
            b.box((L + .06, .16, .3), (L / 2, -.06, 5.85), 'pierre', sans='bd', haut='blanc_sale')
            b.box((L + .06, .2, .5), (L / 2, -.07, 9.75), 'pierre', sans='d', haut='blanc_sale')
        else:
            b.box((L, .12, .26), (L / 2, -.06, 5.7), 'blanc_sale', sans='bdgr')
            b.box((L, .16, .36), (L / 2, -.08, 9.85), 'blanc_sale', sans='bdgr')
        if nom == 'avant':
            for x in (.9, 4.3, 7.7):
                vitre(x + .2, 6.4, 2.2, 9.4)
                vitre(x + .2, 1.3, 2.2, 4.6, 'fenetre_chaude', 3)
            for i in range(4):  # colonnes engagées
                b.box((.55, .3, H), (.55 + i * 3.4, -.15, 0), 'pierre', sans='bd')
            for i in range(3):  # trois lames d'or au-dessus de la marquise
                b.box((.36, .34, H - 5.2), (13.0 + i * .95, -.17, 5.6), 'laiton', sans='bd')
                b.quad(12.94 + i * .95, 5.8, 13.06 + i * .95, H + .3, -.355, OR, True)
            b.quad(12.4, 1.2, 15.4, 3.3, -.02, 'noir')
            for i in range(2):  # affiches
                b.quad(12.6 + i * 1.4, 1.35, 13.8 + i * 1.4, 3.15, -.04, 'rouge_fonce')
                b.disque(13.2 + i * 1.4, 2.45, .36, -.055, OR, True, n=6)
        elif nom == 'droite':
            vitre(3.4, 6.4, 2.2, 9.4)
            vitre(3.9, 1.3, 2.0, 4.6, 'fenetre_chaude', 3)
            for x in (2.9, 6.9):
                b.box((.55, .3, H), (x, -.15, 0), 'pierre', sans='bd')
        elif nom == 'arriere':
            for i in range(5):
                x = 1.4 + i * 4.4
                b.quad(x, 6.6, x + 1.6, 9.0, -.02, 'verre')
                b.quad(x + .75, 6.6, x + .85, 9.0, -.04, 'noir')
            b.rideau((3, 0, 4, 3.2), prof=-.02)
            b.porte((10, 0, 1.2, 2.3), 'metal_fonce', prof=-.02)
            b.lampe_mur(10.6, 2.8)
            b.gaine([(16, -.12, .8), (16, -.12, H - 1)], .26)
            b.descente(22.6, H - .4)
        elif nom == 'gauche':
            for i in range(3):
                x = 1.6 + i * 4.2
                b.quad(x, 6.6, x + 1.6, 9.0, -.02, 'fenetre_chaude' if i == 1 else 'verre', i == 1)
                b.quad(x + .75, 6.6, x + .85, 9.0, -.04, 'noir')
                b.box((2.2, .07, 2.4), (x + .8, -.035, 1.5), 'crepi', sans='bd')

# --- marquise ---
Po = [(.4, -RM)] + [arc(RM, k) for k in range(7)] + [(CX + RM, 2.6)]
Pi = [(.4, Y0)] + [arc(R, k) for k in range(7)] + [(X1, 2.6)]
for (p, q), (i, j) in zip(zip(Po, Po[1:]), zip(Pi, Pi[1:])):
    b.face([(*p, HM0), (*q, HM0), (*q, HM1), (*p, HM1)], 'noir')
    b.face([(*p, HM1), (*q, HM1), (*j, HM1 + .12), (*i, HM1 + .12)], 'gris_nuit')
    b.face([(*i, HM0), (*j, HM0), (*q, HM0), (*p, HM0)], 'laiton')
    L, a = math.dist(p, q), math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
    with b.at((*p, 0), a):
        for z in (HM0, HM1 - .1):
            b.box((L + .04, .08, .12), (L / 2, -.02, z), 'laiton', sans='dgr')
b.face([(.4, Y0, HM0), (.4, -RM, HM0), (.4, -RM, HM1), (.4, Y0, HM1)], 'noir')
b.face([(CX + RM, 2.6, HM0), (X1, 2.6, HM0), (X1, 2.6, HM1), (CX + RM, 2.6, HM1)], 'noir')
AP = RM * math.cos(math.radians(7.5))
DR = CX - .4
CORDE = 2 * RM * math.sin(math.radians(7.5))


def point(s, d=.07):
    """Point et angle sur le bandeau de la marquise, à la distance s de son extrémité gauche."""
    if s <= DR:
        return .4 + s, -RM - d, 0
    k = int((s - DR) // CORDE)
    if k > 5:
        return CX + RM + d, CY + s - DR - 6 * CORDE, 90
    a, u = 7.5 + 15 * k, s - DR - (k + .5) * CORDE
    r = math.radians(a)
    return CX + u * math.cos(r) + (AP + d) * math.sin(r), CY + u * math.sin(r) - (AP + d) * math.cos(r), a


total = DR + 6 * CORDE + 2.6
n = int(total / .5)
for rang, z in enumerate((HM0 + .22, HM1 - .28)):
    for i in range(n):
        x, y, a = point((i + .5) * total / n, .03)
        mort = (i + rang * 3) % 7 == 4  # une ampoule sur sept
        with b.at((x, y, z), a):
            b.quad(-.09, -.09, .09, .09, 0, 'gris' if mort else OR, not mort)
b.lettres_chemin('LE GRAND SEPT', .82, HM0 + .5, point, OR, e=.17, saillie=.1, depart=DR + 3 * CORDE - 4.15)
for k in (0, 1.5, 3, 4.5, 6):  # colonnes sous la marquise
    p = arc(RM - .35, k)
    b.cyl(.17, HM0, (*p, 0), 'laiton', 6, bouts='')
    b.cyl(.27, .3, (*p, 0), 'noir', 6)

# --- tapis, poteaux et cordons, dans l'axe de l'angle ---
b.bloc(-13, -8, 0, 13, 8, .05, 'beton_clair')
with b.at((CX, CY, 0), 45):
    b.plat(-1.25, -9.6, 1.25, -R, .075, 'rouge_fonce')
    for s in (-1, 1):
        b.plat(s * 1.2 - .06, -9.6, s * 1.2 + .06, -R, .09, 'laiton')
        for y in (-7.9, -9.2):
            b.cyl(.05, .95, (s * 1.5, y, .05), 'laiton', 5)
            b.cyl(.15, .05, (s * 1.5, y, .05), 'laiton', 6)
        b.tube((s * 1.5, -7.9, .9), (s * 1.5, -8.55, .68), .035, 'rouge_fonce', 3)
        b.tube((s * 1.5, -8.55, .68), (s * 1.5, -9.2, .9), .035, 'rouge_fonce', 3)
for x in (-10.0, -6.6, -3.2):
    b.box((.7, .7, .55), (x - .15, -7.1, .05), 'noir', haut='bois_fonce')
    b.cyl(.36, 1.1, (x - .15, -7.1, .55), 'feuillage', 6, r2=.08)

# --- toit ---
e = .3
Wo = [(X0, Y0)] + [arc(R, k) for k in range(7)] + [(X1, Y1), (X0, Y1)]
Wi = [(X0 + e, Y0 + e)] + [arc(R - e, k) for k in range(7)] + [(X1 - e, Y1 - e), (X0 + e, Y1 - e)]
b.face([(*p, ZT) for p in Wi], 'gris_nuit')
for i in range(len(Wo)):
    j = (i + 1) % len(Wo)
    b.face([(*Wo[i], H), (*Wo[j], H), (*Wi[j], H), (*Wi[i], H)], 'blanc_sale')
    b.face([(*Wi[i], H), (*Wi[j], H), (*Wi[j], ZT), (*Wi[i], ZT)], 'crepi')
b.box((9, 5, 1.0), (-6, 3.2, ZT), 'gris_fonce', haut='gris_nuit')
b.clim((-8.4, 3.4, ZT + 1), 0, 1.8, 1.3, .8)
b.clim((-5.6, 3.4, ZT + 1), 0, 1.8, 1.3, .8)
b.clim((2.2, 4.6, ZT), 0, 2, 1.5, 1.1)
b.gaine([(1.2, 4.6, ZT), (-1.5, 4.6, ZT)], .5)
b.lanterneau((-7, -2.8, ZT), 3.4, 1.8, .4)
b.flaque(-1, -1.8, 1, ZT)
b.edicule((7.6, 5.2, ZT), 2.4, 2, 1.7, 'crepi')
# le grand 7, sur le toit, face à l'angle
with b.at((CX, CY, ZT), 45):
    b.box((2.6, .3, .5), (0, -3.6, 0), 'noir')
    # Caisson noir, seule la face avant éclaire : vu de dos, un 7 lumineux passe pour une flèche de repère.
    b.texte('7', 1.9, (0, -3.6, .75), 'noir', e=.4, saillie=.195, dos=True, l=.62)
    b.texte('7', 1.9, (0, -3.8, .75), OR, True, e=.34, saillie=.02, l=.62)
    for x in (-.5, .5):
        b.tube((x, -3.3, 2.2), (x, -2.2, 0), .05, 'metal_fonce', 3)
b.objet('corps')
r = math.radians(45)
clan.empty('enseigne', (CX + (RM + .3) * math.sin(r), CY - (RM + .3) * math.cos(r), 4.7))
clan.empty('neon', (CX + (RM + .3) * math.sin(r), CY - (RM + .3) * math.cos(r), 4.0))
sortir('casino')
