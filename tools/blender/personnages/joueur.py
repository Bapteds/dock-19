"""Personnage du joueur, trois tenues : même tête (cheveux noirs tirés en arrière, tempes grises, barbe courte), même carrure.

joueur_ville : blouson de cuir à col de mouton. joueur_sombre : bonnet, sweat noir, gants. joueur_costume : manteau long ouvert.
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from variantes import HANDS, HEAD_Z, SKIN, arms, base, cuffs, publish, ring, sleeves, torso, trunk, tuck

HAIR, TEMPLES, BEARD = '#1d1b1f', '#5c5a58', '#40362f'


def face(p):
    """La tête du joueur remplace celle de la base."""
    head = base('frappe_2')
    head.remove(head.of('492e18') & (((head.y < 1.705) & (head.z < -0.03)) | ((head.y < 1.65) & (head.z < 0.02))) & (head.x < 0.07))  # queue de cheval
    neck = lambda q: q.on('Head') | (q.on('Neck') & q.of(SKIN))
    p.remove(neck(p))
    p.graft(head, neck(head))
    lip = base('homme_main_3')
    p.graft(lip, lip.of('704104'))
    p.paint(p.of('492e18'), HAIR)
    p.paint(p.of('3e3429'), HAIR)
    p.paint(p.of('704104'), BEARD)
    skin = lambda: p.on('Head') & p.of(SKIN, 'b99c79')
    p.cut(skin(), 1, 1.632)
    p.cut(skin(), 2, 0.050)
    p.cut(skin(), 2, 0.088)
    p.paint(skin() & (p.y <= 1.6321) & (p.z >= 0.0499), BEARD, strict=True)
    p.paint(skin() & (p.y >= 1.6319) & (p.y < 1.72) & (p.z >= 0.0499) & (p.z <= 0.0881), BEARD, strict=True)
    p.inflate(p.on('Head') & p.of(SKIN, 'b99c79') & (p.y < 1.631) & (p.z > 0.052), 0.005)
    for i in np.unique(p.part[p.of('492e18')]):  # mèches basses des côtés
        if p.y[p.part == i].max() < 1.755:
            p.paint(p.part == i, TEMPLES)


def collar(p, color, inner, y=1.50, height=0.075, wide=0.030):
    """Col épais ouvert devant : visible de haut, il cerne la tête."""
    n, half = 11, math.radians(38)
    def arc(rx, rz, h, drop=0.0):
        out = []
        for i in range(n):
            a = half + (2 * math.pi - 2 * half) * i / (n - 1)  # 0 = devant
            ahead = max(0, math.cos(a))
            out.append((math.sin(a) * rx, h - drop * ahead, 0.035 + math.cos(a) * rz))
        return out
    rows = [arc(0.118, 0.100, y - 0.03, 0.07), arc(0.118 + wide, 0.100 + wide, y + 0.005, 0.09),
            arc(0.112 + wide, 0.094 + wide, y + height, 0.09), arc(0.092, 0.080, y + height - 0.004, 0.08), arc(0.082, 0.076, y - 0.02, 0.05)]
    for k in range(4):
        v = rows[k] + rows[k + 1]
        p.add(v, [(i, i + n, i + n + 1, i + 1) for i in range(n - 1)], color if k < 3 else inner, 'Chest')
    for i, flip in ((0, False), (n - 1, True)):
        f = tuple(range(5))
        p.add([r[i] for r in rows], [f if flip else tuple(reversed(f))], color, 'Chest')


def joueur_ville():
    p = base('frappe_1')
    leather, fleece, jean, tee = '#694431', '#d8c8a8', '#40597c', '#c9c9c4'
    old = p.of('242424') & ((p.y > 1.53) | p.on('Neck', 'Head'))  # col relevé d'origine
    p.tris = p.tris[~old[p.tris].any(1)]
    p._compact()
    face(p)
    p.paint(p.of(SKIN) & (p.y < 0.9), jean)
    p.paint(p.of('333f47'), jean)
    p.paint(p.of('b4b4b4'), tee)
    p.paint(p.of('b4b4b4') & p.on('UpperLeg', 'LowerLeg'), jean)
    p.paint(p.of('242424') & (p.y > 0.9), leather)
    p.paint(p.of('b4b4b4') & trunk(p) & ((p.z < 0.09) | (p.x > 0.10)), '#4a2c1c')  # ceinture du blouson
    p.paint(p.of('242424') & (p.y < 0.3), '#d9d9d4')
    p.paint(p.of('242424') & (p.y < 0.035), '#8a909a')
    sleeves(p, leather)
    p.inflate(p.of('242424') & trunk(p), 0.016)
    p.inflate(p.of(SKIN) & p.on('Shoulder', 'UpperArm', 'LowerArm', 'Chest') & (p.x > 0.11) & (p.x < 0.577) & (p.y > 1.3), 0.016)
    cuffs(p, arms, 0.535, 0.576, '#4a2c1c')
    collar(p, fleece, '#b9a785', y=1.515, height=0.065)
    return p


def bonnet(p, color, cuff):
    """Bonnet de laine : revers épais, calotte ronde un peu tombante derrière."""
    tuck(p, 1.75)
    z = HEAD_Z - 0.006
    p.rings([ring(0.116, 0.134, 1.722, z, 10, tilt=0.022), ring(0.128, 0.147, 1.728, z, 10, tilt=0.022),
             ring(0.129, 0.148, 1.772, z, 10, tilt=0.022), ring(0.120, 0.138, 1.779, z, 10, tilt=0.020),
             ring(0.112, 0.132, 1.825, z - 0.010, 10, tilt=0.008), ring(0.080, 0.100, 1.868, z - 0.030, 10, tilt=-0.004),
             ring(0.030, 0.040, 1.884, z - 0.048, 10, tilt=-0.004)], [cuff, cuff, cuff, color, color, color], 'Head', bottom=True)


def joueur_sombre():
    p = base('homme_main_2')
    top, hood, trousers, black = '#262930', '#31353e', '#454b57', '#15161a'
    face(p)
    p.remove(p.of('2c3448') | (p.y < 0.9))
    legs = base('homme_main_3')
    p.graft(legs, legs.of('5c4e32', '756440', '3f3f3f', '242424'))
    p.paint(p.of('343a46'), top)
    p.paint(p.of('5c4e32', '756440'), trousers)
    p.paint(p.of('3f3f3f'), black)
    p.paint(p.of('242424'), '#6a707b')
    p.paint(p.on(*HANDS) & p.of(SKIN), black)
    p.inflate(p.of('343a46') & (p.y > 1.40) & (p.z < 0.0) & (p.x < 0.13), 0.022)  # capuche dans le dos
    p.paint(p.of('343a46') & (p.y > 1.40) & (p.z < 0.0) & (p.x < 0.13), hood)
    for s in (1, -1):
        p.drape([(1.475 - 0.03 * i, *sorted((s * 0.030, s * 0.041))) for i in range(5)], '#8a909a', torso, gap=0.010)
    bonnet(p, '#5a606b', '#6b727e')
    return p


def coat(p, color, lining, top=1.15, bottom=0.50, gap=0.075):
    """Pans du manteau, ouverts devant ; chacun suit sa cuisse."""
    waist, hem, z, n = (0.158, 0.106), (0.270, 0.235), 0.045, 13
    def follow(v):
        t = min(1, max(0, (top - v[1]) / (top - bottom))) ** 0.8 * 0.92
        left = min(1, max(0, 0.5 + v[0] / 0.24))
        return {k: w for k, w in (('Hips', 1 - t), ('UpperLeg.L', t * left), ('UpperLeg.R', t * (1 - left))) if w > 1e-4}
    def row(f):
        rx, rz = (waist[i] + (hem[i] - waist[i]) * f for i in (0, 1))
        half = math.asin(gap * (1 + 0.5 * f) / rx)
        return [(math.sin(a) * rx, top + (bottom - top) * f, z + math.cos(a) * rz)
                for a in (half + (2 * math.pi - 2 * half) * i / (n - 1) for i in range(n))]
    rows = [row(f) for f in (0, 0.33, 0.67, 1)]
    for a, b in zip(rows, rows[1:]):
        faces = [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)]
        p.add(b + a, faces, color, follow)
        p.add(b + a, [tuple(reversed(f)) for f in faces], lining, follow)


def joueur_costume():
    p = base('homme_main_1')
    over, suit, shirt = '#434a5a', '#9298a1', '#dcdcd8'
    face(p)
    front = lambda: p.of('262830') & trunk(p)
    p.cut(front(), 0, 0.085, mirror=True)
    p.paint(p.of('262830'), suit)
    p.paint(p.of('262830') & (p.y > 1.0) & ~p.on('UpperLeg') & ~((p.x <= 0.0851) & (p.z > 0.06)), over, strict=True)
    p.paint(p.of('b4b4b4'), shirt)
    p.paint(p.of('8c1820'), shirt)
    p.drape([(1.525 - 0.03 * i, -0.034 + 0.008 * i, 0.034 - 0.008 * i) for i in range(5)], '#cead86', torso, gap=0.006, flat=True)  # col ouvert
    p.paint(p.of('242424'), '#2b1f19')
    p.inflate(p.of('262830') & (p.y > 1.02) & (p.x > 0.084) & ~p.on('UpperLeg'), 0.018)
    coat(p, over, '#2c313c')
    collar(p, over, '#2c313c', height=0.05, wide=0.022)
    return p


if __name__ == '__main__':
    for make in (joueur_ville, joueur_sombre, joueur_costume):
        publish(make(), make.__name__)
