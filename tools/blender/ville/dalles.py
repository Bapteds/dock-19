"""Dalles de sol : chaussée le long de X, passages, croisement, trottoirs.

Les coupes en Z (profil PROFIL) sont les mêmes pour `route_droite` et `route_passage` : tout se raccorde.
Marquages découpés dans le plan, jamais superposés : aucun scintillement.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit import B, clan  # noqa: E402

plan = lambda z: (lambda x, y: (x, y, z))
# (y0, y1, couleur) : caniveau, bande de rive, voie avec traces de roues
PROFIL = [(-4, -3.72, 'gris_fonce'), (-3.72, -3.58, 'marquage'), (-3.58, -2.7, 'bitume'), (-2.7, -1.5, 'gris_nuit'), (-1.5, -.07, 'bitume')]
PROFIL = PROFIL + [(-y1, -y0, c) for y0, y1, c in reversed(PROFIL)]


def sortir(ident):
    clan.export(ident)


# --- route_droite : 4 m, tiret central de 2 m ---
clan.reset()
b = B(1)
r = [(-2, y0, 2, y1, c) for y0, y1, c in PROFIL]
r += [(-2, -.07, -1, .07, 'bitume'), (-1, -.07, 1, .07, 'marquage'), (1, -.07, 2, .07, 'bitume')]
b.pave(r, plan(0))
b.objet('sol')
sortir('route_droite')

# --- route_passage : 3 m, bandes parallèles à X ---
clan.reset()
b = B(2)
r = [(-1.5, -4, 1.5, -3.72, 'gris_fonce'), (-1.5, 3.72, 1.5, 4, 'gris_fonce')]
N, bande = 8, .5
vide = (7.44 - N * bande) / (N - 1)
y = -3.72
for i in range(N):
    if i in (2, 5):  # peinture usée par les roues
        r += [(-1.5, y, .4, y + bande, 'marquage'), (.4, y, .9, y + bande, 'beton'), (.9, y, 1.5, y + bande, 'marquage')]
    else:
        r += [(-1.5, y, 1.5, y + bande, 'marquage')]
    if i < N - 1:
        r += [(-1.5, y + bande, 1.5, y + bande + vide, 'bitume')]
    y += bande + vide
b.pave(r, plan(0))
b.objet('sol')
sortir('route_passage')

# --- route_croisement : bitume rapiécé, plaque d'égout ---
clan.reset()
b = B(3)
xs = [-4, -1.5, 1.9, 4]
ys = [-4, -.6, 2.1, 4]
cols = [['bitume', 'bitume', 'gris_nuit'], ['bitume', 'bitume', 'bitume'], ['gris_nuit', 'bitume', 'bitume']]
r = [(xs[i], ys[j], xs[i + 1], ys[j + 1], cols[j][i]) for i in range(3) for j in range(3)]
b.pave(r, plan(0))
b.cyl(.42, .02, (.3, .8, 0), 'metal_fonce', 8, bouts='')
b.face([(.3 + .42 * x, .8 + .42 * y, .02) for x, y in ((1, .41), (.41, 1), (-.41, 1), (-1, .41), (-1, -.41), (-.41, -1), (.41, -1), (1, -.41))], 'metal_fonce')
for k in (-.14, .14):
    b.plat(.08, .8 + k - .04, .52, .8 + k + .04, .035, 'noir')
b.objet('sol')
sortir('route_croisement')

# --- trottoirs : dalles de 1 m, joints creusés dans le dessin, bordure claire ---
H, J, K = .05, .035, .2


def bordure(b, x0, x1, bord):
    """Bordure le long de X, côté -Y Blender (= +Z Three.js) ; `bord` = y extérieur."""
    b.face([(x0, bord, 0), (x1, bord, 0), (x1, bord + .03, H), (x0, bord + .03, H)], 'bordure')


def dalles(xs, ys):
    """Dalles séparées par des joints ; le joint précède chaque dalle en x et en y."""
    out = []
    for j in range(len(ys) - 1):
        out.append((xs[0], ys[j + 1] - J, xs[-1], ys[j + 1], 'gris_fonce'))
        for i in range(len(xs) - 1):
            out.append((xs[i], ys[j], xs[i] + J, ys[j + 1] - J, 'gris_fonce'))
            c = 'gris' if (i, j) in ((1, 1),) else 'trottoir'
            out.append((xs[i] + J, ys[j], xs[i + 1], ys[j + 1] - J, c))
    return out


L3 = [-1.3 + i * 2.8 / 3 for i in range(4)]
clan.reset()
b = B(4)
r = dalles([-2, -1, 0, 1, 2], L3)
r += [(-2 + i, -1.5 + .03, -1 + i, -1.3, 'bordure') for i in range(0, 4, 2)] + [(-1 + i, -1.5 + .03, i, -1.3, 'beton') for i in range(0, 4, 2)]
b.pave(r, plan(H))
bordure(b, -2, 2, -1.5)
b.face([(2, 1.5, 0), (-2, 1.5, 0), (-2, 1.5, H), (2, 1.5, H)], 'gris')
b.objet('sol')
sortir('trottoir')

# --- trottoir_coin : bordures côtés -Y (= +Z) et +X, angle abattu ---
clan.reset()
b = B(5)
LX = [-y for y in reversed(L3)]  # -1.5 .. 1.3
r = dalles(LX, L3)
b.pave(r + [(-1.5, -1.47, 1.3, -1.3, 'bordure'), (1.3, -1.3, 1.47, 1.5, 'bordure')], plan(H))
c = .12
b.face([(1.3, -1.47, H), (1.47 - c, -1.47, H), (1.47, -1.47 + c, H), (1.47, -1.3, H), (1.3, -1.3, H)], 'beton')
bordure(b, -1.5, 1.5 - c - .03, -1.5)
b.face([(1.5, -1.5 + c + .03, 0), (1.5, 1.5, 0), (1.47, 1.5, H), (1.47, -1.47 + c, H)], 'bordure')
b.face([(1.5 - c - .03, -1.5, 0), (1.5, -1.5 + c + .03, 0), (1.47, -1.47 + c, H), (1.47 - c, -1.47, H)], 'beton')
b.face([(1.5, 1.5, 0), (-1.5, 1.5, 0), (-1.5, 1.5, H), (1.47, 1.5, H)], 'gris')
b.face([(-1.5, 1.5, 0), (-1.5, -1.5, 0), (-1.5, -1.47, H), (-1.5, 1.5, H)], 'gris')
b.objet('sol')
sortir('trottoir_coin')
