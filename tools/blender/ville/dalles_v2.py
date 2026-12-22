"""Sols de la V2 : avenues, croisements, morceaux de 2 m, place, quai. Mêmes coupes que `dalles.py`."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import clan, debut, fin  # noqa: E402


def plan(z):
    return lambda x, y: (x, y, z)


def miroir(p):
    return p + [(-y1, -y0, c) for y0, y1, c in reversed(p)]


RUE = miroir([(-4, -3.72, 'gris_fonce'), (-3.72, -3.58, 'marquage'), (-3.58, -2.7, 'bitume'), (-2.7, -1.5, 'gris_nuit'), (-1.5, -.07, 'bitume')])
# caniveau, stationnement, ligne à 2 m du bord, voie avec traces de roues, axe double
AVENUE = miroir([(-6, -5.72, 'gris_fonce'), (-5.72, -4.07, 'gris_nuit'), (-4.07, -3.93, None), (-3.93, -2.75, 'bitume'), (-2.75, -1.45, 'gris_nuit'), (-1.45, -.26, 'bitume'), (-.26, -.12, 'marquage')])


def avenue(x0, x1, tirets):
    r = [(x0, -.12, x1, .12, 'bitume')]
    for y0, y1, c in AVENUE:
        if c:
            r.append((x0, y0, x1, y1, c))
            continue
        x = x0
        for a, d in tirets:
            r += [(x, y0, a, y1, 'bitume')] if a > x else []
            r.append((a, y0, d, y1, 'marquage'))
            x = d
        if x < x1:
            r.append((x, y0, x1, y1, 'bitume'))
    return r


def plaque(b, x, y):
    """Plaque d'égout."""
    b.cyl(.42, .02, (x, y, 0), 'metal_fonce', 8)
    for k in (-.14, .14):
        b.plat(x - .22, y + k - .04, x + .22, y + k + .04, .035, 'noir')


b = debut(1)
b.pave(avenue(-2, 2, [(-1.5, -.5), (.5, 1.5)]), plan(0))
fin(b, 'avenue_droite', nom='sol')

b = debut(2)
b.pave(avenue(-1, 1, [(-.5, .5)]), plan(0))
fin(b, 'avenue_bout', nom='sol')

b = debut(3)
r = [(-1.5, -6, 1.5, -5.72, 'gris_fonce'), (-1.5, 5.72, 1.5, 6, 'gris_fonce')]
n, bande = 12, .5
vide = (11.44 - n * bande) / (n - 1)
y = -5.72
for i in range(n):
    if i in (3, 8):  # peinture usée par les roues
        r += [(-1.5, y, .3, y + bande, 'marquage'), (.3, y, .9, y + bande, 'beton'), (.9, y, 1.5, y + bande, 'marquage')]
    else:
        r.append((-1.5, y, 1.5, y + bande, 'marquage'))
    if i < n - 1:
        r.append((-1.5, y + bande, 1.5, y + bande + vide, 'bitume'))
    y += bande + vide
b.pave(r, plan(0))
fin(b, 'avenue_passage', nom='sol')

for ident, xs, ys, p in (('croisement_avenue', [-6, -2.2, 2.6, 6], [-6, -1.8, 2.4, 6], (.8, 1.2)), ('croisement_mixte', [-6, -2.4, 2.2, 6], [-4, -.8, 1.9, 4], (-1.1, .7))):
    b = debut(4)
    cols = [['bitume', 'gris_nuit', 'bitume'], ['bitume', 'bitume', 'bitume'], ['gris_nuit', 'bitume', 'bitume']]
    b.pave([(xs[i], ys[j], xs[i + 1], ys[j + 1], cols[j][i]) for i in range(3) for j in range(3)], plan(0))
    plaque(b, *p)
    fin(b, ident, nom='sol')

# --- rues neuves : stationnement de 2 m côté nord (+Y), puis deux voies de 3 m séparées à 5 m du bord nord ---
# `route_droite` reste centrée : elle sert aussi à la Banlieue. Tant que `rue_droite` n'est pas dans assets.json,
# `route_bout` garde l'axe centré pour se raccorder à `route_droite`.
RUE_NEUVE = [(-4, -3.72, 'gris_fonce'), (-3.72, -3.58, 'marquage'), (-3.58, -3.1, 'bitume'), (-3.1, -1.9, 'gris_nuit'), (-1.9, -1.07, 'bitume'), (-1.07, -.93, 'axe'),
             (-.93, -.1, 'bitume'), (-.1, 1.1, 'gris_nuit'), (1.1, 1.93, 'bitume'), (1.93, 2.07, 'place'), (2.07, 3.72, 'gris_nuit'), (3.72, 4, 'gris_fonce')]


def rue_neuve(l, axe, places):
    """`axe`, `places` : tirets (x0, x1) de la ligne médiane et du stationnement, sur une longueur 2 x l."""
    r = []
    for y0, y1, c in RUE_NEUVE:
        if c not in ('axe', 'place'):
            r.append((-l, y0, l, y1, c))
            continue
        x = -l
        for a, d in (axe if c == 'axe' else places):
            r += [(x, y0, a, y1, 'bitume'), (a, y0, d, y1, 'marquage')]
            x = d
        r.append((x, y0, l, y1, 'bitume'))
    return r


NEUVE = 'rue_droite' in clan.CATALOGUE
if NEUVE:
    b = debut(5)
    b.pave(rue_neuve(2, [(-1, 1)], [(-1.5, -.5), (.5, 1.5)]), plan(0))
    fin(b, 'rue_droite', nom='sol')
b = debut(5)
if NEUVE:
    b.pave(rue_neuve(1, [(-.5, .5)], [(-.5, .5)]), plan(0))
else:
    b.pave([(-1, y0, 1, y1, c) for y0, y1, c in RUE] + [(-1, -.07, -.5, .07, 'bitume'), (-.5, -.07, .5, .07, 'marquage'), (.5, -.07, 1, .07, 'bitume')], plan(0))
fin(b, 'route_bout', nom='sol')

# --- trottoir_bout : même dessin que `trottoir`, 2 dalles de large ---
H, J = .05, .035
b = debut(6)
ys = [-1.3 + i * 2.8 / 3 for i in range(4)]
r = [(-1, -1.47, 0, -1.3, 'bordure'), (0, -1.47, 1, -1.3, 'beton')]
for j in range(3):
    r.append((-1, ys[j + 1] - J, 1, ys[j + 1], 'gris_fonce'))
    for x in (-1, 0):
        r += [(x, ys[j], x + J, ys[j + 1] - J, 'gris_fonce'), (x + J, ys[j], x + 1, ys[j + 1] - J, 'trottoir')]
b.pave(r, plan(H))
b.face([(-1, -1.5, 0), (1, -1.5, 0), (1, -1.47, H), (-1, -1.47, H)], 'bordure')
b.face([(1, 1.5, 0), (-1, 1.5, 0), (-1, 1.5, H), (1, 1.5, H)], 'gris')
fin(b, 'trottoir_bout', nom='sol')

# --- dalle_place : 6 grands pavés décalés, joints larges ---
b = debut(7)
J = .05
r = []
for (y0, y1), rang in zip(((-2, -.7), (-.7, .7), (.7, 2)), ([(-2, .4, 'crepi'), (.4, 2, 'crepi')], [(-2, -.7, 'pierre'), (-.7, 2, 'crepi')], [(-2, .9, 'crepi'), (.9, 2, 'beton_clair')])):
    r.append((-2, y1 - J, 2, y1, 'trottoir'))
    for x0, x1, c in rang:
        r += [(x0, y0, x0 + J, y1 - J, 'trottoir'), (x0 + J, y0, x1, y1 - J, c)]
b.pave(r, plan(H))
for _, L, rep in b.mur4(-2, -2, 2, 2):
    with rep:
        b.quad(0, 0, L, H, 0, 'beton')
fin(b, 'dalle_place', nom='sol')

# --- dalle_quai : deux grandes dalles de béton, joints larges (pas de tache : le motif se répéterait) ---
b = debut(8)
J = .08
b.pave([(-2, 2 - J, 2, 2, 'gris_fonce'), (-2, -2, -2 + J, 2 - J, 'gris_fonce'), (-2 + J, -2, .3, 2 - J, 'gris'), (.3, -2, .3 + J, 2 - J, 'gris_fonce'),
        (.3 + J, -2, 2, .2, 'gris'), (.3 + J, .2, 2, .2 + J, 'gris_fonce'), (.3 + J, .2 + J, 2, 2 - J, 'beton')], plan(0))
fin(b, 'dalle_quai', nom='sol')

# --- quai : poutre de couronnement, mur en retrait, pneu ---
b = debut(9)
D = clan.CATALOGUE['quai']['size'][2]  # 2 m ; à 3 m, le dessus couvre aussi le premier rang derrière la bordure
AR = D - 1  # bord arrière si l'eau est à -1 ; tout est recentré à la fin
b.pave([(-2, -.88, -1.1, -.6, 'jaune'), (-1.1, -.88, -.7, -.6, 'beton'), (-.7, -.88, .9, -.6, 'jaune'), (.9, -.88, 1.15, -.6, 'beton'), (1.15, -.88, 2, -.6, 'jaune'),
        (-2, -.6, 0, AR - .08, 'beton'), (0, -.6, 2, AR - .08, 'gris'), (-2, AR - .08, 2, AR, 'gris_fonce')], plan(0))
b.face([(-2, -1, -.12), (2, -1, -.12), (2, -.88, 0), (-2, -.88, 0)], 'bordure')
b.quad(-2, -.45, 2, -.12, -1, 'beton')
b.face([(-2, -.78, -.45), (2, -.78, -.45), (2, -1, -.45), (-2, -1, -.45)], 'gris_fonce')
b.quad(-2, -1.15, 2, -.45, -.78, 'gris')
b.quad(-2, -1.6, 2, -1.15, -.78, 'gris_nuit')  # ligne de marée
for x, h in ((-1.6, .35), (.35, .25), (1.5, .4)):
    b.face([(x, -1.005, -.12 - h), (x + .12, -1.005, -.12 - h * .8), (x + .2, -1.005, -.12), (x - .05, -1.005, -.12)], 'gris')
for s in (-1, 1):  # bouts, visibles aux extrémités du quai
    p = [(2 * s, -1, -.45), (2 * s, -.78, -.45), (2 * s, -.78, -1.6), (2 * s, AR, -1.6), (2 * s, AR, 0), (2 * s, -.88, 0), (2 * s, -1, -.12)]
    b.face(p if s > 0 else p[::-1], 'gris')
with b.at((-.4, -.78, -.88), rx=90):
    b.pneu((0, 0, 0), r=.36, e=.2)
for x in (-.5, -.3):
    b.tube((x, -1.02, -.12), (x + (.03 if x < -.4 else -.03), -.96, -.56), .022, 'metal', 3)
b.v = [(x, y - (D - 2) / 2, z) for x, y, z in b.v]
fin(b, 'quai', nom='sol')
