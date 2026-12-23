"""Personnages de la V2, tirés des personnages fournis : recoloration et petites pièces (chapeaux, bonnets, sacs)."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'lib'))
sys.path.insert(0, HERE)
import clan
from _maillage import Personnage, ring

SKIN, EYES = 'cead86', '31251c'
P = clan.PALETTE
HANDS = 'Wrist', 'Index', 'Middle', 'Ring', 'Pinky', 'Thumb'
HEAD_Z = 0.045  # milieu du crâne


def base(name):
    return Personnage(os.path.join(clan.ROOT, 'assets-src', 'personnages', name + '.glb'))


def publish(p, asset_id):
    tris = len(p.tris)
    assert tris <= clan.CATALOGUE[asset_id]['tris'], f'{asset_id} : {tris} triangles'
    clan.publish_existing(asset_id, p.write())
    print(f'[clan] {asset_id} : {tris} triangles')


# --- pièces, toutes en pose en T
def tuck(p, limit):
    """Rentre les cheveux sous un couvre-chef."""
    up = p.on('Head') & (p.y > limit)
    p.pos[up, 1] = limit + (p.pos[up, 1] - limit) * 0.35
    p.pos[up, 0] *= 0.88
    p.pos[up, 2] = HEAD_Z + (p.pos[up, 2] - HEAD_Z) * 0.88


def fedora(p, color, band):
    tuck(p, 1.77)
    y = 1.765
    p.rings([ring(0.215, 0.235, y - 0.012, HEAD_Z, tilt=-0.012), ring(0.128, 0.146, y + 0.008, HEAD_Z)], [color], 'Head',
            cap=False, bottom=True)
    p.rings([ring(0.128, 0.146, y + 0.008, HEAD_Z), ring(0.124, 0.142, y + 0.055, HEAD_Z),
             ring(0.098, 0.122, y + 0.150, HEAD_Z, tilt=-0.012)], [band, color], 'Head')


def beanie(p, color, cuff=None):
    tuck(p, 1.77)
    p.rings([ring(0.127, 0.147, 1.715, HEAD_Z - 0.006, tilt=0.022), ring(0.131, 0.150, 1.772, HEAD_Z - 0.006, tilt=0.018),
             ring(0.118, 0.134, 1.835, HEAD_Z - 0.012), ring(0.066, 0.076, 1.895, HEAD_Z - 0.022)],
            [cuff or color, color, color], 'Head', bottom=True)


def cap(p, color, visor):
    tuck(p, 1.77)
    p.rings([ring(0.124, 0.145, 1.738, HEAD_Z, tilt=0.008), ring(0.122, 0.142, 1.80, HEAD_Z),
             ring(0.075, 0.09, 1.868, HEAD_Z - 0.005)], [color, color], 'Head', bottom=True)
    v = [(-0.112, 1.750, 0.115), (0.112, 1.750, 0.115), (0.088, 1.728, 0.262), (-0.088, 1.728, 0.262)]
    p.add([*v, *[(x, y - 0.014, z) for x, y, z in v]],
          [(0, 3, 2, 1), (4, 5, 6, 7), (3, 7, 6, 2), (0, 4, 7, 3), (2, 6, 5, 1)], visor, 'Head')


def helmet(p, color):
    """Casque de chantier : petit bord tout autour, visière courte, nervure."""
    tuck(p, 1.77)
    p.rings([ring(0.158, 0.172, 1.748, HEAD_Z, front=0.045), ring(0.133, 0.150, 1.762, HEAD_Z),
             ring(0.124, 0.142, 1.832, HEAD_Z), ring(0.07, 0.085, 1.892, HEAD_Z)], [color] * 3, 'Head', bottom=True)
    p.box((0, 1.868, HEAD_Z), (0.036, 0.066, 0.20), color, 'Head')


def scarf(p, color, tails=1.18):
    p.rings([ring(0.100, 0.098, 1.468, 0.045, tilt=-0.03), ring(0.122, 0.122, 1.505, 0.05, tilt=-0.03),
             ring(0.092, 0.095, 1.560, 0.05, tilt=-0.015)], [color, color], 'Neck', cap=False)
    if tails:
        ys = [1.485 + (tails - 1.485) * i / 4 for i in range(5)]
        for s in (1, -1):
            p.drape([(y, *sorted((s * 0.022, s * 0.078))) for y in ys], color, bone=torso, gap=0.018)


def torso(v):
    """Poids d'un point du devant ou du dos du buste."""
    levels = (('Hips', 1.0), ('Abdomen', 1.12), ('Torso', 1.26), ('Chest', 1.42))
    y = v[1]
    for (a, ya), (b, yb) in zip(levels, levels[1:]):
        if y <= yb:
            f = min(1, max(0, (y - ya) / (yb - ya)))
            return {a: 1 - f, b: f} if f else {a: 1}
    return {'Chest': 1}


def skirt(p, color, top=1.03, bottom=0.60, waist=(0.174, 0.132), hem=(0.235, 0.205), z=0.05):
    """Bas de manteau : suit le bassin en haut, les cuisses en bas. Les cuisses cachées prennent sa couleur."""
    p.cut(p.on('UpperLeg'), 1, bottom + 0.04)
    p.paint((p.y > bottom + 0.039) & (p.y < top + 0.02) & p.on('UpperLeg', 'Hips', 'Abdomen'), color, strict=True)
    def follow(v):
        t = min(1, max(0, (top - v[1]) / (top - bottom))) * 0.9
        left = min(1, max(0, 0.5 + v[0] / 0.26))
        return {k: w for k, w in (('Hips', 1 - t), ('UpperLeg.L', t * left), ('UpperLeg.R', t * (1 - left))) if w > 1e-4}

    def at(f):
        return ring(waist[0] + (hem[0] - waist[0]) * f, waist[1] + (hem[1] - waist[1]) * f, top + (bottom - top) * f, z, sides=10)
    rings = [at(1), at(0.5), at(0)]
    p.rings(rings, [color, color], follow, cap=False)
    p.rings([list(reversed(r)) for r in rings], [color, color], follow, cap=False)  # intérieur


def satchel(p, color, strap, side=1):
    """Sac à l'épaule, contre la hanche ; bandoulière en travers du buste."""
    p.box((side * 0.245, 0.93, 0.05), (0.10, 0.20, 0.27), color, 'Hips')
    p.box((side * 0.247, 1.00, 0.05), (0.115, 0.07, 0.285), strap, 'Hips')
    for back in (False, True):
        n, w, verts = 6, 0.02, []
        for i in range(n + 1):
            f = i / n
            x, y = side * (0.185 - 0.29 * f), 1.03 + 0.45 * f
            z = p.surface(max(-0.13, min(0.13, x)), y, back) + (-0.012 if back else 0.012)
            verts += [(x - side * w, y - w, z), (x + side * w, y + w, z)]
        flip = back != (side < 0)
        faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)]
        p.add(verts, [tuple(reversed(f)) if flip else f for f in faces], strap, torso)


def shirt(p, tie, white, top=1.50, low=1.20, width=0.062):
    """V de chemise et cravate, posés sur la veste."""
    ys = [top + (low - top) * i / 4 for i in range(5)]
    p.drape([(y, -width * (1 - i / 4) - 0.001, width * (1 - i / 4) + 0.001) for i, y in enumerate(ys)], white, torso, flat=True)
    p.drape([(y, -0.016 - 0.002 * i, 0.016 + 0.002 * i) for i, y in enumerate(ys)], tie, torso, gap=0.014, flat=True)


def boots(p, color, top, swell=0.012):
    legs = p.on('LowerLeg', 'Foot', 'PT')
    p.cut(legs, 1, top)
    low = p.on('LowerLeg', 'Foot', 'PT') & (p.y <= top + 1e-4)
    p.paint(low, color, strict=True)
    shaft = p.on('LowerLeg', 'Foot', 'PT') & (p.y <= top + 1e-4) & (p.y > 0.1)
    p.inflate(shaft, swell)


def band(p, where, y0, y1, color):
    """Bande droite en travers du buste. `where` = fonction, relue après chaque coupe."""
    p.cut(where(p), 1, y0)
    p.cut(where(p), 1, y1)
    p.paint(where(p) & (p.y >= y0 - 1e-4) & (p.y <= y1 + 1e-4), color, strict=True)


def cuffs(p, where, x0, x1, color):
    """Bande autour des deux manches."""
    p.cut(where(p), 0, x0, mirror=True)
    p.cut(where(p), 0, x1, mirror=True)
    p.paint(where(p) & (p.x >= x0 - 1e-4) & (p.x <= x1 + 1e-4), color, strict=True)


def sleeves(p, color, end=0.575):
    """Bras nus couverts jusqu'au poignet."""
    arms = lambda q: ~q.on('Neck', 'Head', *HANDS[1:]) & (q.y > 1.3) & (q.y < 1.53) & (q.x > 0.09) & q.of(SKIN)
    p.cut(arms(p), 0, end, mirror=True)
    p.paint(arms(p) & (p.x <= end + 1e-4), color, strict=True)
    p.inflate(p.on('UpperArm', 'LowerArm') & (p.x > 0.30) & (p.x <= end + 1e-4), 0.010)


def trunk(p):
    """Buste, sans le cou ni la tête ni les bras."""
    return (p.y > 1.0) & (p.y < 1.56) & (p.x < 0.30) & ~p.on('Neck', 'Head', 'UpperLeg', 'LowerArm')


def arms(p):
    return p.on('UpperArm', 'LowerArm', 'Shoulder', 'Wrist') & (p.x > 0.18)


REFLECT = P['blanc']


# --- Le Port
def docker_1():
    p = base('frappe_1')
    orange, dark = '#b8652f', '#263238'
    p.remove(p.of('7c0f1f'))
    p.paint(p.of('7d2734'), '#3b2a20')
    p.paint(p.of('af8749'), '#cead86')
    p.paint(p.of(SKIN) & (p.y < 0.9), P['petrole'])
    p.paint(p.of('333f47'), P['petrole'])
    p.paint(p.of('b4b4b4'), dark)
    p.paint(p.of('b4b4b4') & p.on('UpperLeg', 'LowerLeg'), P['petrole'])
    p.paint(p.of('242424') & (p.y > 0.9), orange)
    sleeves(p, orange)
    vest = lambda q: trunk(q) & (q.of('242424') | q.of('b4b4b4'))
    p.inflate(trunk(p) & (p.y > 1.02), 0.022)
    band(p, vest, 1.20, 1.285, REFLECT)
    cuffs(p, arms, 0.38, 0.45, REFLECT)
    boots(p, P['noir'], 0.27)
    beanie(p, '#2f4a55', '#3b5b66')
    return p


def docker_2():
    p = base('frappe_2')
    blue = '#456079'
    p.remove(p.of('492e18') & (p.y < 1.705) & (p.z < -0.03) & (p.x < 0.07))  # queue de cheval
    p.paint(p.of('3c4250', '969083'), blue)
    sleeves(p, blue)
    p.inflate(trunk(p) & (p.y > 1.04) & p.of('969083'), 0.02)
    p.paint(p.on(*HANDS) & p.of(SKIN) & (p.x > 0.575), P['jaune'])
    band(p, lambda q: trunk(q) & q.of('969083'), 1.20, 1.275, REFLECT)
    boots(p, P['noir'], 0.27)
    beanie(p, P['jaune'])
    return p


def docker_chef():
    p = base('homme_main_2')
    coat = '#b08a2c'
    p.paint(p.of('343a46') & (p.y > 0.9), coat)
    p.paint(p.of('2c3448'), '#263238')
    p.paint(p.of(SKIN) & (p.y < 0.9), '#263238')
    p.inflate(trunk(p), 0.022)
    band(p, lambda q: trunk(q) & q.of('343a46'), 1.19, 1.28, REFLECT)
    cuffs(p, arms, 0.38, 0.45, REFLECT)
    boots(p, P['noir'], 0.46, 0.02)
    skirt(p, coat, top=1.06, bottom=0.80, waist=(0.195, 0.155), hem=(0.215, 0.180))
    helmet(p, P['jaune'])
    return p


# --- La Famille
def famille_1():
    p = base('homme_main_1')
    p.paint(p.of('262830'), '#1a1c22')
    p.paint(p.of('242424'), P['noir'])
    p.paint(p.of('8c1820'), P['noir'])
    p.paint(p.of('b4b4b4'), P['blanc'])
    p.paint(p.of('492e18'), '#2a1f19')
    fedora(p, '#d3c9b4', P['noir'])
    return p


def famille_2():
    p = base('homme_main_3')
    suit, wine = '#666b75', '#7a2430'
    hat = p.of('5c402c') & p.on('Head')
    p.remove(hat)
    p.paint(p.of('463022', '969083', '5c4e32', '756440', '5c402c'), suit)
    p.paint(p.of('3f3f3f', '242424'), P['noir'])
    sleeves(p, suit)
    p.paint(p.of('3e3429'), '#33302e')
    shirt(p, wine, P['blanc'], top=1.51, low=1.17, width=0.07)
    p.drape([(1.40, 0.075, 0.118), (1.365, 0.075, 0.118)], wine, 'Chest', gap=0.012)
    fedora(p, '#8d9199', wine)
    return p


def famille_chef():
    p = base('homme_main_1')
    wine = '#80222f'
    p.paint(p.of('262830'), '#d2c3a2')
    p.paint(p.of('242424'), P['cuir'])
    p.paint(p.of('8c1820'), P['noir'])
    p.paint(p.of('b4b4b4'), '#2a2626')
    p.paint(p.of('492e18'), '#9a9a9a')
    p.paint(p.of('3e3429'), '#7d7d7d')
    scarf(p, wine, tails=1.02)
    return p


# --- Police 3 et convoi
def intervention_1():
    p = base('policier_1')
    p.paint(p.of('223e78'), '#1b1d22')
    p.paint(p.of('312e2b'), '#24272e')
    p.paint(p.of(SKIN), '#1b1d22')
    p.paint(p.of('312e2b') & p.on('Head', 'Neck'), '#2b2f37')
    p.paint(p.of('161616'), '#7f8690')  # visière : seul éclat de la tenue
    p.inflate(p.of('312e2b') & trunk(p), 0.018)
    p.inflate(p.of('312e2b') & p.on('Head') & (p.y > 1.60), 0.008)
    return p


def convoyeur_1():
    p, other = base('policier_1'), base('homme_main_3')
    p.remove(p.on('Head', 'Neck') & (p.y > 1.47))
    p.graft(other, other.on('Head', 'Neck') & other.of(SKIN, EYES, '3e3429'))
    grey, green = '#777c84', '#3c5a45'
    p.paint(p.of('223e78'), grey)
    p.paint(p.of('312e2b') & (p.y > 1.0), green)
    p.paint(p.of('312e2b') & (p.y <= 1.0), P['gris_fonce'])
    p.paint(p.of('312e2b') & p.on(*HANDS), P['noir'])
    p.paint(p.of('312e2b') & (p.y < 0.24), P['noir'])
    p.inflate(p.of('312e2b') & trunk(p), 0.012)
    cap(p, green, P['noir'])
    satchel(p, '#cdbf9f', P['cuir'])
    return p


# --- Passants
def passant_2():
    p = base('passant_1')
    coat = '#a8957a'  # tissu_beige éclairci : il se perdait sur le trottoir
    p.remove(p.of('9c977c', '7c0f1f') & p.on('Head'))
    p.paint(p.of('756440', '333f47') & (p.y > 0.9), coat)
    p.paint(p.of('9c977c'), coat)
    p.paint(p.of('333f47') & ~trunk(p), '#3b3a3d')
    p.paint(p.of('756440') & p.on(*HANDS), '#cead86')
    p.paint(p.of('756440') & (p.y < 0.3), P['cuir'])
    p.paint(p.of('5c4e32'), P['noir'])
    sleeves(p, coat)
    p.inflate(trunk(p) & (p.y > 1.02), 0.012)
    skirt(p, coat)
    scarf(p, '#a34b3c', tails=1.22)
    return p


def passant_3():
    p = base('homme_main_3')
    grey, pale = '#5f656e', '#a9adb2'  # l'éclairage des personnages pousse les tons clairs vers le blanc
    p.remove(p.of('5c402c') & p.on('Head'))
    p.paint(p.of('463022', '969083', '5c4e32', '756440', '5c402c'), grey)
    p.paint(p.of('3f3f3f', '242424'), pale)
    p.paint(p.of('704104'), '#cead86')
    sleeves(p, grey)
    # Bande claire le long des jambes et des manches.
    legs = lambda q: q.on('UpperLeg', 'LowerLeg', 'Hips') & q.of('756440', '5c4e32')
    p.cut(legs(p), 0, 0.15, mirror=True)
    p.paint(legs(p) & (p.x > 0.1499), pale, strict=True)
    top = lambda q: q.on('UpperArm', 'LowerArm', 'Shoulder') & (q.x > 0.17)
    for z in (0.045, 0.085):
        p.cut(top(p), 2, z)
    p.paint(top(p) & (p.z >= 0.0449) & (p.z <= 0.0851) & (p.nor[:, 1] > 0) & (p.x < 0.576), pale, strict=True)
    p.drape([(1.50 - 0.09 * i, -0.012, 0.012) for i in range(6)], pale, torso)
    cap(p, P['ardoise'], P['noir'])
    return p


def passant_docker():
    p = base('frappe_2')
    blue = '#64788c'
    p.paint(p.of('3c4250', '969083'), blue)
    sleeves(p, blue)
    vest = lambda q: trunk(q) & q.of('969083')
    p.cut(vest(p), 0, 0.17, mirror=True)
    p.paint(vest(p) & (p.x <= 0.1701), '#cfc07e', strict=True)
    p.inflate(vest(p) & (p.y > 1.04) & (p.x < 0.18), 0.010)
    p.paint(p.of('7d2734', 'c46228'), P['cuir'])
    return p


def passante_3():
    p = base('passante_1')
    coat = '#86303a'
    p.paint(p.of('a3a3a3'), coat)
    p.paint(p.of('8f5832'), '#3a3338')
    p.paint(p.of('7e6a3f'), '#3a271d')
    p.cut(p.of('ba9c79') & (p.x > 0.10) & ~p.on('Head'), 0, 0.565, mirror=True)
    p.paint(p.of('ba9c79') & (p.x > 0.10) & (p.y > 1.3) & ~p.on('Head') & (p.x < 0.5651), coat, strict=True)
    p.inflate(p.on('UpperArm', 'LowerArm') & (p.x > 0.24) & (p.x < 0.5651), 0.010)
    p.paint(p.of('8f5832') & (p.y > 1.03), coat)
    skirt(p, coat, top=1.10, bottom=0.62, waist=(0.158, 0.124), hem=(0.235, 0.205), z=0.05)
    satchel(p, '#d8c9a8', '#8a7657')
    return p


def passante_chic():
    p = base('passante_2')
    violet, brass = '#6b5086', '#c79a4c'
    p.paint(p.of('2b2926'), violet)
    p.paint(p.of('2b2926') & (p.y < 0.13), '#3a2c48')
    p.paint(p.of('a3a3a3'), P['blanc_sale'])
    p.paint(p.of('7e6a3f'), '#5a2e1e')
    band(p, lambda q: q.of('2b2926') & (q.x < 0.25), 1.085, 1.13, brass)
    p.rings([ring(0.078, 0.078, 1.478, 0.05, tilt=-0.03), ring(0.088, 0.09, 1.492, 0.055, tilt=-0.035),
             ring(0.070, 0.072, 1.512, 0.05, tilt=-0.025)], [brass, brass], 'Neck', cap=False)
    p.drape([(1.465, -0.022, 0.022), (1.415, -0.014, 0.014)], brass, 'Chest', gap=0.014)
    return p


if __name__ == '__main__':  # `joueur.py` reprend les pièces sans tout reconstruire
    for make in (passant_2, passant_3, passant_docker, passante_3, passante_chic, docker_1, docker_2, docker_chef,
                 famille_1, famille_2, famille_chef, intervention_1, convoyeur_1):
        publish(make(), make.__name__)
