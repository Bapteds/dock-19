"""Le Doyen, et une tenue pour chacun des trois gangs des nouveaux quartiers. Tirés des personnages fournis, comme `variantes.py`.

doyen_1 : cheveux et barbe blancs, long manteau noir, écharpe bordeaux qui tombe devant et derrière.
ferrailleur_1 : salopette de travail usée, casque de chantier et gants ocre.  marquis_1 : blazer crème, pull bleu noué sur les épaules.
cercle_1 : costume noir croisé, chapeau, gants et cravate bordeaux.
Les teintes sont plus sombres que celles des gangs : l'éclairage du jeu les remonte beaucoup, en plein jour surtout.
Le signe de chaque gang est en haut du corps, devant et derrière : à 43 degrés de plongée, on voit surtout la tête et les épaules.
"""
import math
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import joueur
from joueur import collar
from variantes import HANDS, HEAD_Z, P, SKIN, arms, band, base, boots, clan, cuffs, helmet, ring, scarf, sleeves, torso, trunk, tuck

NODE = os.environ.get('NODE', 'node')


def publish(p, asset_id, tris):
    """Allégé à `tris` triangles : les quatre ensemble doivent tenir dans 400 Ko."""
    assert len(p.tris) <= clan.CATALOGUE[asset_id]['tris'], f'{asset_id} : {len(p.tris)} triangles'
    full = p.write(light=True)
    slim = full.replace('.glb', '-leger.glb')
    out = subprocess.run([NODE, os.path.join(HERE, '_allege.mjs'), full, slim, str(tris)], capture_output=True, text=True)
    if out.returncode:
        raise SystemExit(out.stderr)
    clan.publish_existing(asset_id, slim)
    print(out.stdout.strip().replace('[clan]', f'[clan] {asset_id} :'))


def long_coat(p, color, lining, top=1.15, bottom=0.25, gap=0.035):
    """Manteau jusqu'aux mollets. Chaque pan suit sa cuisse, puis en partie son mollet : le tissu ne traverse pas la jambe pliée."""
    waist, hem, z, n = (0.176, 0.128), (0.300, 0.285), 0.040, 17
    def follow(v):
        t = min(1, max(0, (top - v[1]) / (top - 0.58))) ** 0.8 * 0.90
        low = min(1, max(0, (0.62 - v[1]) / (0.62 - bottom))) * 0.45
        left = min(1, max(0, 0.5 + v[0] / 0.30))
        out = {'Hips': 1 - t}
        for side, k in (('L', left), ('R', 1 - left)):
            out['UpperLeg.' + side], out['LowerLeg.' + side] = t * k * (1 - low), t * k * low
        return {b: w for b, w in out.items() if w > 1e-4}
    def row(f, inset=0.0):
        rx, rz = (waist[i] + (hem[i] - waist[i]) * f ** 0.85 - inset for i in (0, 1))
        half = math.asin(gap * (1 + 1.6 * f) / rx)
        return [(math.sin(a) * rx, top + (bottom - top) * f, z + math.cos(a) * rz)
                for a in (half + (2 * math.pi - 2 * half) * i / (n - 1) for i in range(n))]
    # Doublure en retrait de 2 cm : au même endroit que le tissu, les deux scintilleraient (le jeu dessine les deux faces).
    steps, faces = (0, 0.2, 0.4, 0.6, 0.8, 1), [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)]
    def cloth(verts, faces, color, side):
        # Normales lisses et relevées : un pan plat vu par la tranche s'allumait d'un coup à la couleur du liseré du camp.
        start = len(p.pos)
        p.add(verts, faces, color, follow)
        n = np.c_[p.pos[start:, 0] * side, np.zeros(len(p.pos) - start), (p.pos[start:, 2] - z) * side]
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        n[:, 1] = 0.8
        p.nor[start:] = n / np.linalg.norm(n, axis=1, keepdims=True)
    for a, b in zip(steps, steps[1:]):
        cloth(row(b) + row(a), faces, color, 1)
        if a > 0.3:
            cloth(row(b, 0.022) + row(a, 0.022), [tuple(reversed(f)) for f in faces], lining, -1)


def back_drape(p, rows, color, gap=0.016):
    """Bande posée dans le dos : `rows` = (y, x gauche, x droite) de haut en bas."""
    verts = []
    for y, x0, x1 in rows:
        z = min(p.surface(x, y, True) for x in (x0, (x0 + x1) / 2, x1)) - gap
        verts += [(x0, y, z), (x1, y, z)]
    p.add(verts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(rows) - 1)], color, torso)


def gloves(p, color):
    p.paint(p.on(*HANDS) & (p.x > 0.575), color)


# --- Le Cercle
def doyen_1():
    p = base('homme_main_1')
    coat, lining, under, wine, white = '#25232d', '#5c2030', '#1b1a21', '#93293f', '#e2e1db'
    joueur.HAIR, joueur.TEMPLES, joueur.BEARD = white, '#c3c1bc', '#dedcd6'
    joueur.face(p)
    # Barbe taillée en pointe, assez longue pour se voir de haut.
    p.rings([ring(0.018, 0.016, 1.505, 0.150), ring(0.040, 0.030, 1.545, 0.140), ring(0.056, 0.044, 1.590, 0.126), ring(0.060, 0.050, 1.622, 0.118)],
            ['#e4e3de'] * 3, 'Head', bottom=True)
    p.paint(p.of('262830'), under)
    p.paint(p.of('262830') & (p.y > 1.0) & ~p.on('UpperLeg'), coat)
    p.paint(p.of('b4b4b4', '8c1820'), under)
    p.paint(p.of('242424'), '#121116')
    gloves(p, '#2b2830')
    p.inflate(p.of('262830') & (p.y > 1.02) & ~p.on('UpperLeg'), 0.018)
    long_coat(p, coat, lining)
    collar(p, '#3a3642', lining, y=1.50, height=0.070, wide=0.040)
    scarf(p, wine, tails=0)
    for s in (1, -1):
        p.drape([(1.485 - 0.075 * i, *sorted((s * 0.026, s * 0.094))) for i in range(7)], wine, torso, gap=0.022)
    back_drape(p, [(1.500 - 0.07 * i, 0.015, 0.095) for i in range(6)], wine, gap=0.030)
    return p


def cercle_1():
    p = base('homme_main_1')
    suit, wine, shirt, hat = '#2a2933', '#8a2a42', '#cfccc8', '#6b1b30'
    p.paint(p.of('262830'), suit)
    p.paint(p.of('242424'), P['noir'])
    p.paint(p.of('8c1820'), wine)
    p.paint(p.of('b4b4b4'), shirt)
    p.paint(p.of('b4b4b4') & (p.x > 0.4), wine)
    p.paint(p.of('492e18', '3e3429'), '#1b191c')
    gloves(p, wine)
    # Homburg : bord court relevé. Bordeaux, seul moyen de reconnaître le Cercle de dos et de nuit.
    tuck(p, 1.77)
    y = 1.765
    p.rings([ring(0.182, 0.205, y + 0.012, HEAD_Z, 10), ring(0.126, 0.146, y - 0.004, HEAD_Z, 10)], [hat], 'Head', cap=False, bottom=True)
    p.rings([ring(0.128, 0.146, y - 0.004, HEAD_Z, 10), ring(0.125, 0.143, y + 0.055, HEAD_Z, 10), ring(0.104, 0.126, y + 0.130, HEAD_Z, 10)],
            [P['noir'], hat], 'Head')
    p.drape([(1.405, 0.072, 0.122), (1.365, 0.072, 0.122)], wine, 'Chest', gap=0.012)
    for i in range(3):  # boutons du croisé
        for s in (1, -1):
            x, h = s * 0.050, 1.235 - 0.065 * i
            p.box((x, h, p.surface(x, h) + 0.004), (0.020, 0.020, 0.010), P['laiton'], torso)
    return p


# --- Les Marquis
def marquis_1():
    p = base('homme_main_1')
    blazer, blue, trousers, shirt = '#bfb294', '#3c59b8', '#2b3d78', '#d6d6d2'
    p.paint(p.of('262830'), blazer)
    p.paint(p.of('262830') & ((p.y < 1.0) | p.on('UpperLeg', 'LowerLeg')), trousers)
    p.paint(p.of('b4b4b4', '8c1820'), shirt)
    p.paint(p.of('242424'), '#7a4d2e')
    p.paint(p.of('492e18'), '#9a7038')
    p.paint(p.of('3e3429'), '#8a6636')
    p.paint(p.of('31251c'), '#14161b')
    # Pull posé sur les épaules : la peau du haut du dos, épaissie, puis les deux manches nouées devant.
    top = lambda q: (q.on('Chest', 'Shoulder', 'Torso', 'UpperArm') & q.of('262830') & (q.y > 1.30) & (q.x < 0.215))
    p.cut(top(p), 1, 1.335)
    p.cut(top(p), 2, 0.075)
    p.cut(top(p), 0, 0.205, mirror=True)
    where = top(p) & (p.z <= 0.0751) & (p.y >= 1.3349) & (p.x <= 0.2051)
    p.paint(where, blue, strict=True)
    p.inflate(top(p) & (p.z < 0.074) & (p.y > 1.336) & (p.x < 0.204), 0.024)
    for s in (1, -1):
        p.drape([(1.500, *sorted((s * 0.080, s * 0.170))), (1.455, *sorted((s * 0.040, s * 0.130))), (1.410, *sorted((s * 0.004, s * 0.070)))], blue, torso, gap=0.022)
        p.drape([(1.400, *sorted((s * 0.004, s * 0.058))), (1.31, *sorted((s * 0.020, s * 0.082))), (1.21, *sorted((s * 0.030, s * 0.090)))], blue, torso, gap=0.020)
    p.box((0, 1.405, p.surface(0, 1.405) + 0.026), (0.070, 0.062, 0.044), '#2f4796', 'Chest')
    return p


# --- Les Ferrailleurs
def ferrailleur_1():
    p = base('passant_1')
    rust, worn, ochre = '#6b3c17', '#4c6076', '#86491a'
    p.remove(p.of('9c977c', '7c0f1f') & p.on('Head'))
    p.paint(p.of('333f47'), worn)
    p.paint(p.of('756440', '9c977c'), rust)
    p.paint(p.of('756440', '5c4e32') & (p.y < 0.30), '#33261d')
    sleeves(p, rust)
    p.paint(p.on(*HANDS) & (p.x > 0.575), ochre)
    cuffs(p, arms, 0.500, 0.576, ochre)
    p.inflate(p.on('LowerArm') & (p.x > 0.499), 0.012)
    boots(p, '#33261d', 0.24)
    legs = lambda q: q.on('UpperLeg', 'LowerLeg') & q.of('333f47') & (q.z > 0.03)
    band(p, legs, 0.46, 0.60, '#6b4526')  # genoux rapiécés
    helmet(p, ochre)
    return p


if __name__ == '__main__':
    for make, tris in ((doyen_1, 4200), (ferrailleur_1, 3200), (marquis_1, 3300), (cercle_1, 3300)):
        publish(make(), make.__name__, tris)
