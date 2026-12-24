"""Personnages de la V4 : secours, police en civil, justice et prison. Tirés des personnages fournis, comme `variantes.py`.

Ni croix, ni insigne, ni texte. Les objets tenus sont dans la main gauche : la droite (`Wrist.R`) reste libre pour l'arme.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from joueur import coat, collar
from variantes import clan, EYES, HANDS, HEAD_Z, P, SKIN, arms, band, base, boots, cuffs, ring, skirt, sleeves, torso, trunk, tuck

LIGHT = '#d9d9d4'  # bandes claires


def publish(p, asset_id):
    tris = len(p.tris)
    assert tris <= clan.CATALOGUE[asset_id]['tris'], f'{asset_id} : {tris} triangles'
    clan.publish_existing(asset_id, p.write(light=True))
    print(f'[clan] {asset_id} : {tris} triangles')


def legs(p):
    return p.on('UpperLeg', 'LowerLeg') & (p.y > 0.12)


def swap_head(p, name, *tags):
    """Remplace tête et cou par ceux de `name` (même squelette)."""
    other = base(name)
    neck = lambda q: q.on('Head') | (q.on('Neck') & q.of(SKIN))
    p.remove(neck(p))
    p.graft(other, neck(other) & other.of(SKIN, EYES, *tags))


def arc(rx, rz, y, half, n=13, z=HEAD_Z):
    """Anneau ouvert devant ; `half` = demi-ouverture en degrés."""
    a0 = math.radians(half)
    return [(math.sin(a) * rx, y, z + math.cos(a) * rz) for a in (a0 + (2 * math.pi - 2 * a0) * i / (n - 1) for i in range(n))]


def hood(p, color, lining):
    """Capuche relevée, serrée autour du visage."""
    tuck(p, 1.77)
    rows = [arc(0.150, 0.125, 1.465, 8, z=0.035), arc(0.118, 0.118, 1.545, 24), arc(0.128, 0.146, 1.63, 42),
            arc(0.132, 0.154, 1.72, 44), arc(0.126, 0.148, 1.79, 30), arc(0.095, 0.112, 1.850, 6), arc(0.035, 0.045, 1.878, 0)]

    def follow(v):
        k = min(1, max(0, (v[1] - 1.47) / 0.13))
        return {b: w for b, w in (('Chest', 1 - k), ('Head', k)) if w > 1e-4}
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        faces = [(i, i + n, i + n + 1, i + 1) for i in range(n - 1)]
        p.add(a + b, faces, color, follow)
        p.add(a + b, [tuple(reversed(f)) for f in faces], lining, follow)
    p.add(rows[-1][:-1], [tuple(range(n - 1))], color, 'Head')


def peaked_cap(p, color, crown, visor):
    """Casquette d'uniforme : bandeau droit, plateau large."""
    tuck(p, 1.77)
    p.rings([ring(0.123, 0.144, 1.742, HEAD_Z, 10, tilt=0.008), ring(0.124, 0.145, 1.788, HEAD_Z, 10, tilt=0.010),
             ring(0.158, 0.178, 1.832, HEAD_Z, 10, tilt=0.020), ring(0.140, 0.160, 1.852, HEAD_Z, 10, tilt=0.020)],
            [color, crown, crown], 'Head', bottom=True)
    v = [(-0.108, 1.752, 0.120), (0.108, 1.752, 0.120), (0.080, 1.722, 0.248), (-0.080, 1.722, 0.248)]
    p.add([*v, *[(x, y - 0.012, z) for x, y, z in v]],
          [(0, 3, 2, 1), (4, 5, 6, 7), (3, 7, 6, 2), (0, 4, 7, 3), (2, 6, 5, 1)], visor, 'Head')


def fire_helmet(p, shell, trim):
    """Casque de pompier : bavolet derrière, crête, visière relevée."""
    tuck(p, 1.77)
    p.rings([ring(0.150, 0.190, 1.722, HEAD_Z - 0.022, 10, tilt=0.022), ring(0.138, 0.158, 1.752, HEAD_Z, 10, tilt=0.012),
             ring(0.134, 0.156, 1.825, HEAD_Z, 10), ring(0.085, 0.105, 1.892, HEAD_Z - 0.004, 10)], [shell] * 3, 'Head', bottom=True)
    p.box((0, 1.880, HEAD_Z - 0.01), (0.030, 0.060, 0.230), trim, 'Head')
    v = [(-0.066, 1.838, 0.206), (0.066, 1.838, 0.206), (0.072, 1.772, 0.226), (-0.072, 1.772, 0.226)]
    p.add([*v, *[(x, y, z - 0.018) for x, y, z in v]],
          [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (3, 7, 6, 2), (0, 4, 7, 3), (1, 2, 6, 5)], trim, 'Head')


def in_left_hand(p, size, color, trim, start=0.785, handle=True):
    """Objet plat tenu à bout de bras. Pose en T : +X descendra le long de la jambe, -Y sera côté cuisse."""
    tall, thick, long = size
    y, z = 1.405, 0.035
    p.box((start + tall / 2, y, z), (tall, thick, long), color, 'Wrist.L')
    if handle:
        p.box((start + tall * 0.42, y, z), (0.022, thick + 0.012, long + 0.012), trim, 'Wrist.L')
        for s in (1, -1):
            p.box((start - 0.012, y, z + s * 0.055), (0.030, 0.018, 0.018), trim, 'Wrist.L')
        p.box((start - 0.028, y, z), (0.018, 0.020, 0.128), trim, 'Wrist.L')


# --- Secours
def secouriste_1():
    p = base('passante_2')
    white, red = P['blanc'], P['rouge_fonce']
    suit = lambda q: q.of('2b2926')
    p.paint(p.of('ba9c79', 'a3a3a3') & (p.y < 1.475) & (p.x < 0.20) & ~p.on('Neck', 'Head') & (p.y > 1.0), white)
    p.paint(p.of('a3a3a3') & (p.x < 0.3), white)
    p.paint(p.of('a3a3a3') & (p.x > 0.3), red)
    p.cut(suit(p), 1, 1.045)
    p.cut(suit(p), 0, 0.185, mirror=True)
    p.paint(suit(p), red)
    p.paint(suit(p) & (p.y >= 1.0449) & (p.x <= 0.1851), white, strict=True)
    p.paint(suit(p) & (p.y < 0.13), P['noir'])
    body = lambda q: trunk(q) & (q.x < 0.186) & q.of('2b2926', 'a3a3a3', 'ba9c79')
    band(p, body, 1.165, 1.225, red)
    p.inflate(trunk(p) & (p.y > 1.05), 0.008)
    cuffs(p, lambda q: arms(q) & suit(q), 0.38, 0.45, LIGHT)
    band(p, lambda q: legs(q) & suit(q), 0.36, 0.44, LIGHT)
    p.paint(p.of('7e6a3f'), '#33241d')
    p.rings([ring(0.076, 0.074, 1.470, 0.045, tilt=-0.02), ring(0.084, 0.084, 1.500, 0.045, tilt=-0.02),
             ring(0.068, 0.068, 1.522, 0.045, tilt=-0.015)], [red, red], 'Neck', cap=False)
    # Sac de soins : rigide, haut dans le dos.
    p.box((0, 1.265, -0.135), (0.300, 0.380, 0.150), red, 'Chest')
    p.box((0, 1.265, -0.137), (0.308, 0.055, 0.158), LIGHT, 'Chest')
    p.box((0, 1.145, -0.215), (0.210, 0.120, 0.050), '#571d20', 'Chest')
    for s in (1, -1):
        p.drape([(1.475 - 0.055 * i, *sorted((s * 0.074, s * 0.110))) for i in range(7)], '#2b2f37', torso, gap=0.018, flat=True)
    return p


def pompier_1():
    p = base('frappe_2')
    dark, yellow = '#2b303b', '#d3b23a'
    p.remove(p.of('492e18') & (p.y < 1.705) & (p.z < -0.03) & (p.x < 0.07))  # queue de cheval
    p.paint(p.of('969083', '3c4250'), dark)
    sleeves(p, dark)
    p.inflate(trunk(p) & (p.y > 1.04) & p.of('969083'), 0.024)
    p.paint(p.on(*HANDS) & p.of(SKIN) & (p.x > 0.575), '#4a3427')
    cuffs(p, arms, 0.37, 0.44, yellow)
    band(p, lambda q: trunk(q) & q.of('969083'), 1.245, 1.315, yellow)
    boots(p, P['noir'], 0.27)
    band(p, lambda q: legs(q) & q.of('3c4250'), 0.35, 0.42, yellow)
    skirt(p, dark, top=1.07, bottom=0.80, waist=(0.196, 0.156), hem=(0.216, 0.180))
    follow = lambda v: {'Hips': 1}
    p.rings([ring(0.2085, 0.1725, 0.868, 0.05, 10), ring(0.2060, 0.1690, 0.925, 0.05, 10)], [yellow], follow, cap=False)
    p.rings([ring(0.110, 0.108, 1.475, 0.04, tilt=-0.02), ring(0.112, 0.112, 1.545, 0.04, tilt=-0.02),
             ring(0.090, 0.090, 1.550, 0.04, tilt=-0.02)], [dark, dark], 'Neck', cap=False)
    fire_helmet(p, P['rouge'], '#c9a13f')
    return p


# --- Enquête
def inspecteur_1():
    p = base('homme_main_1')
    trench, inside, suit, shirt, tie = '#a8916c', '#5d4f3c', '#3b3f49', '#d4d4cf', '#37506e'
    swap_head(p, 'homme_main_3', '3e3429', '704104')
    p.paint(p.of('3e3429'), '#6d6a66')
    p.paint(p.of('704104'), '#6d6a66')
    front = lambda q: q.of('262830') & trunk(q)
    p.cut(front(p), 0, 0.085, mirror=True)
    p.paint(p.of('262830'), suit)
    p.paint(p.of('262830') & (p.y > 1.0) & ~p.on('UpperLeg') & ~((p.x <= 0.0851) & (p.z > 0.06)), trench, strict=True)
    p.paint(p.of('b4b4b4', '8c1820'), shirt)
    p.paint(p.of('b4b4b4') & (p.x > 0.4), trench)
    p.paint(p.of('242424'), '#3a2a20')
    p.inflate(p.of('262830') & (p.y > 1.02) & (p.x > 0.084) & ~p.on('UpperLeg'), 0.018)
    ys = [1.505 - 0.045 * i for i in range(8)]
    p.drape([(y, -0.058 + 0.005 * i, 0.058 - 0.005 * i) for i, y in enumerate(ys)], shirt, torso, gap=0.008, flat=True)
    p.drape([(1.468, -0.024, 0.024), (1.432, -0.016, 0.016)], tie, torso, gap=0.018, flat=True)  # nœud descendu
    p.drape([(1.432 - 0.05 * i, -0.016 - 0.003 * i + 0.006 * (i > 2), 0.016 + 0.003 * i + 0.006 * (i > 2)) for i in range(6)],
            tie, torso, gap=0.015, flat=True)
    coat(p, trench, inside, bottom=0.55)
    collar(p, trench, inside, height=0.055, wide=0.028)
    return p


def technicien_1():
    p = base('passant_1')
    white, glove = '#dcdeda', '#5d8296'
    p.remove(p.of('9c977c', '7c0f1f') & p.on('Head'))
    p.paint(p.of('756440', '333f47', '9c977c', '5c4e32'), white)
    p.paint(p.of(SKIN) & ~p.on('Head', 'Neck', *HANDS), white)
    p.paint(p.of('756440') & (p.y < 0.13), '#aeb4b6')
    p.paint(p.of('5c4e32'), '#7c8488')
    sleeves(p, white)
    p.inflate(trunk(p) & (p.y > 1.02), 0.014)
    p.paint(p.on(*HANDS) & (p.x > 0.575), glove)
    p.drape([(1.44 - 0.055 * i, -0.007, 0.007) for i in range(8)], '#9aa1a4', torso, gap=0.012)
    # Masque de protection sur le bas du visage.
    skin = lambda q: q.on('Head') & q.of(SKIN)
    p.cut(skin(p), 1, 1.668)
    p.cut(skin(p), 2, 0.075)
    mask = skin(p) & (p.y <= 1.6681) & (p.z >= 0.0749)
    p.paint(mask, '#9fc0cc', strict=True)
    p.inflate(skin(p) & (p.y <= 1.66) & (p.z >= 0.08), 0.008)
    hood(p, white, '#aab0b2')
    in_left_hand(p, (0.215, 0.095, 0.330), '#2f343d', '#8a909a')
    return p


# --- Justice
def avocat_1():
    p = base('passante_2')
    suit, robe = '#414863', '#17181d'
    p.paint(p.of('2b2926'), suit)
    p.paint(p.of('2b2926') & (p.y < 0.13), P['noir'])
    p.paint(p.of('a3a3a3'), P['blanc'])
    p.paint(p.of('7e6a3f'), '#7a5a34')
    band(p, lambda q: q.of('2b2926') & (q.x < 0.25), 1.085, 1.115, robe)
    # Robe pliée sur l'avant-bras gauche : elle pend du côté extérieur, rabat blanc par-dessus.
    def follow(v):
        k = min(1, max(0, (v[0] - 0.50) / 0.14))
        return {b: w for b, w in (('LowerArm.L', 1 - k), ('Wrist.L', k)) if w > 1e-4}
    def loop(x, up, down, fore, back):  # section autour du bras, dans le plan YZ
        y, z = 1.425, 0.03
        return [(x, y + up, z + fore * 0.6), (x, y + up * 0.7, z + fore), (x, y - down, z + fore * 0.8), (x, y - down, z - back * 0.8),
                (x, y + up * 0.7, z - back), (x, y + up, z - back * 0.6)]
    rows = [loop(0.345, 0.050, 0.050, 0.062, 0.062), loop(0.375, 0.074, 0.060, 0.090, 0.090), loop(0.50, 0.080, 0.056, 0.105, 0.110),
            loop(0.585, 0.082, 0.040, 0.118, 0.120)]
    p.rings(rows, [robe] * 3, follow, cap=True, bottom=True)
    # Pan qui retombe jusqu'au bout des doigts.
    top, end = loop(0.585, 0.082, -0.045, 0.118, 0.120), loop(0.835, 0.086, -0.052, 0.140, 0.128)
    p.rings([top, end], [robe], follow, cap=True, bottom=True)
    p.box((0.700, 1.514, 0.035), (0.190, 0.008, 0.062), P['blanc'], 'Wrist.L')
    in_left_hand(p, (0.215, 0.030, 0.300), '#b8925a', P['cuir'], start=0.755, handle=False)
    p.box((0.862, 1.405, 0.035), (0.200, 0.018, 0.312), P['blanc'], 'Wrist.L')
    return p


# --- Prison
def gardien_1():
    p = base('policier_1')
    top, trousers, dark = '#8799ac', '#3d4858', '#2a323f'
    p.remove(p.on('Head', 'Neck') & (p.y > 1.47))
    head = base('homme_main_3')
    p.graft(head, head.on('Head', 'Neck') & head.of(SKIN, EYES, '3e3429', '704104'))
    p.paint(p.of('704104'), '#33302e')
    p.paint(p.of('223e78', '312e2b') & (p.y > 1.0), top)
    p.paint(p.of('223e78', '312e2b') & (p.y <= 1.0), trousers)
    p.paint(p.of('312e2b') & (p.y < 0.24), P['noir'])
    p.paint(p.of('312e2b') & p.on(*HANDS), '#cead86')
    band(p, lambda q: (q.y > 0.9) & (q.y < 1.15) & (q.x < 0.25) & q.of('223e78', '312e2b'), 0.995, 1.045, P['noir'])
    p.box((0, 1.020, p.surface(0, 1.02) + 0.006), (0.050, 0.040, 0.014), P['laiton'], 'Hips')
    cuffs(p, lambda q: arms(q) & q.of('223e78'), 0.50, 0.545, dark)
    # Épaulettes et cravate.
    top_of = lambda q: q.on('Shoulder', 'UpperArm', 'Chest') & q.of('223e78', '312e2b') & (q.y > 1.44) & (q.x > 0.08) & (q.x < 0.24)
    for axis, value in ((2, 0.0), (2, 0.062), (0, 0.105), (0, 0.205)):
        p.cut(top_of(p), axis, value, mirror=axis == 0)
    p.paint(top_of(p) & (p.nor[:, 1] > 0) & (p.z > -1e-4) & (p.z < 0.0621) & (p.x > 0.1049) & (p.x < 0.2051), dark, strict=True)
    p.drape([(1.475, -0.020, 0.020), (1.445, -0.014, 0.014), (1.36, -0.022, 0.022), (1.27, -0.026, 0.026), (1.20, -0.026, 0.026), (1.17, -0.003, 0.003)],
            dark, torso, gap=0.012, flat=True)
    peaked_cap(p, dark, '#323c4a', P['noir'])
    # Trousseau : anneau et clés, pendus devant la hanche droite.
    x, y = -0.112, 0.955
    z = p.surface(x, 0.95) + 0.016
    for dx, dy, size in ((0, 0.030, (0.068, 0.011, 0.012)), (0, -0.030, (0.068, 0.011, 0.012)), (0.030, 0, (0.011, 0.068, 0.012)), (-0.030, 0, (0.011, 0.068, 0.012))):
        p.box((x + dx, y + dy, z), size, P['acier'], 'Hips')
    for i, c in enumerate((P['laiton'], P['acier'], P['laiton'])):
        p.box((x + 0.023 * (i - 1), y - 0.070 - 0.012 * (i == 1), z + 0.004), (0.016, 0.080, 0.010), c, 'Hips')
    return p


PRISON, PRISON_DARK, TEE = '#ad7a55', '#85593c', '#cfcfc8'


def detenu_1():
    p = base('homme_main_3')
    p.remove(p.of('5c402c') & p.on('Head'))
    p.paint(p.of('463022', '969083', '5c4e32', '756440', '5c402c'), PRISON)
    p.paint(p.of('3f3f3f'), '#6f747c')
    p.paint(p.of('242424'), TEE)
    p.remove(p.of('704104'))
    p.paint(p.of('3e3429'), '#2c231e')
    sleeves(p, PRISON)
    p.drape([(1.525 - 0.028 * i, -0.044 + 0.0105 * i, 0.044 - 0.0105 * i) for i in range(5)], TEE, torso, gap=0.010, flat=True)
    cuffs(p, lambda q: q.on('LowerArm') & q.of(SKIN), 0.535, 0.574, PRISON_DARK)
    band(p, lambda q: trunk(q) & q.of('463022', '969083', '5c402c'), 1.035, 1.065, PRISON_DARK)
    return p


def detenu_2():
    p = base('frappe_1')
    ink = '#4d5d68'
    p.remove(p.of('7c0f1f'))
    p.remove((p.of('242424') & ((p.y > 1.53) | p.on('Neck', 'Head'))))  # col relevé
    p.paint(p.of('7d2734'), '#55473c')  # crâne rasé
    p.paint(p.of('af8749'), '#cead86')
    p.paint(p.of('333f47'), PRISON)
    p.paint(p.of('b4b4b4'), TEE)
    p.paint(p.of('b4b4b4') & p.on('UpperLeg', 'LowerLeg'), PRISON)
    p.paint(p.of('242424') & (p.y > 0.9), PRISON)
    p.paint(p.of('242424') & (p.y < 0.3), '#6f747c')
    p.paint(p.of('242424') & (p.y < 0.03), TEE)
    p.paint((p.y > 0.10) & (p.y < 0.9) & p.on('UpperLeg', 'LowerLeg') & ~p.of('242424'), PRISON)
    # Manches roulées au-dessus du coude, revers épais.
    sleeves(p, PRISON, end=0.37)
    cuffs(p, lambda q: q.on('UpperArm', 'LowerArm') & q.of(SKIN), 0.33, 0.37, PRISON_DARK)
    p.inflate(p.on('UpperArm', 'LowerArm') & (p.x > 0.329) & (p.x < 0.3701), 0.010)
    # Tatouages : bandes et chevrons sans signification.
    skin = lambda q: q.on('LowerArm', 'UpperArm') & q.of(SKIN) & (q.x > 0.375) & (q.x < 0.58)
    for a, b in ((0.415, 0.432), (0.445, 0.485), (0.500, 0.512)):
        cuffs(p, skin, a, b, ink)
    face = lambda q: q.on('Head') & q.of(SKIN)
    p.cut(face(p), 1, 1.632)
    p.cut(face(p), 2, 0.050)
    p.paint(face(p) & (p.y <= 1.6321) & (p.z >= 0.0499), '#55473c', strict=True)
    return p


if __name__ == '__main__':
    for make in (secouriste_1, inspecteur_1, gardien_1, detenu_1, detenu_2, technicien_1, avocat_1, pompier_1):
        publish(make(), make.__name__)
