"""Crée les clips absents du pack pour les deux squelettes : `crouch`, `reload`, `carry`, `long_aim`,
`crouch_long_aim` et `carried`."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'lib'))
sys.path.insert(0, HERE)
import clan
from _squelette import X, Y, Z, Rig, axes, turn
from mathutils import Vector

FPS = 30
AIM = 'Idle_Gun_Pointing'
PALM = Vector((0, 0.09, -0.035))  # creux de la main gauche dans le repère du poignet


def vec(*v):
    return Vector(v)


def right_hand(forward, up):
    """Main droite tenant une arme : canon = axe Y du poignet, dessus de l'arme = -X du poignet."""
    return axes(-up, forward)


def left_hand(fingers, thumb):
    return axes(thumb, fingers)


def bend(pose, pitch, roll=0.0, yaw=0.0, look=1.0):
    """Répartit une flexion du buste sur trois os ; `look` = part compensée par le cou et la tête."""
    q = turn(X, pitch / 3) @ turn(Z, roll / 3) @ turn(Y, yaw / 3)
    for bone in ('Abdomen', 'Torso', 'Chest'):
        pose.rotate(bone, q)
    back = turn(X, -pitch * look / 2) @ turn(Z, -roll * look / 2) @ turn(Y, -yaw * look / 2)
    for bone in ('Neck', 'Head'):
        pose.rotate(bone, back)


def crouch(rig):
    """Un genou à terre (le gauche : le pied droit est déjà devant dans la pose de visée)."""
    duration, n = 5 / 3, 50
    grip = rig.pose(AIM, 0)
    thigh = rig.limbs['UpperLeg.L'][0]
    poses = []
    for i in range(n + 1):
        phase = i / n
        breath = math.sin(2 * math.pi * phase)
        p = rig.pose(AIM, 0)
        hip = p.head('UpperLeg.L') - p.head('Body')
        p.place('Body', vec(0, 0.085 + thigh * 0.97 - hip.y + 0.006 * breath, -0.02))
        bend(p, 20 + 1.2 * breath, look=0.9)
        # Pied droit à plat devant, pied gauche sur la pointe derrière.
        p.place('Foot.R', vec(-0.12, 0.023, 0.36))
        p.orient('Foot.R', axes(turn(Y, -8) @ X, turn(Y, -8) @ Z))
        p.place('Foot.L', vec(0.15, 0.17, -0.50))
        p.orient('Foot.L', axes(X, vec(0, -0.68, 0.73)))
        p.reach('UpperLeg.R', 'LowerLeg.R', p.head('Foot.R'), vec(-0.25, 0.5, 1))
        p.reach('UpperLeg.L', 'LowerLeg.L', p.head('Foot.L'), vec(0.15, -0.6, 1))
        # Arme à deux mains, au ras d'une couverture basse (1 m).
        shoulder = p.head('UpperArm.R')
        wrist = vec(-0.07, shoulder.y + 0.045 + 0.004 * breath, shoulder.z + 0.30)
        p.hand('.R', wrist, right_hand(Z, Y), vec(-0.7, -1, 0))
        p.hand('.L', wrist + vec(0.075, -0.055, 0.0), left_hand(vec(-0.35, 0.12, 1), vec(-0.35, 1, 0)), vec(0.8, -1, 0))
        p.grip('.L', 0.9, grip)
        poses.append(p)
    return duration, poses


def curve(keys, t):
    """Interpolation lisse entre des clés (temps, valeur), sans dépassement."""
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            f = max(0, (t - t0) / (t1 - t0))
            f = f * f * (3 - 2 * f)
            return a + (b - a) * f
    return keys[-1][1]


def reload(rig):
    """Arme ramenée, chargeur éjecté d'un coup de poignet, main gauche à la ceinture, claque, culasse, visée."""
    duration, n = 1.5, 45
    aim = rig.pose(AIM, 0)
    shoulder_r, shoulder_l = aim.head('UpperArm.R'), aim.head('UpperArm.L')
    wrist_r, turn_r = aim.world('Wrist.R')
    wrist_l, turn_l = aim.world('Wrist.L')
    near = vec(0.05, -0.12, 0.27)  # arme devant le sternum, par rapport à l'épaule droite
    gun = [(0, wrist_r - shoulder_r), (0.22, near), (0.32, near + vec(-0.05, 0.09, 0.02)), (0.44, near),
           (0.86, near), (0.94, near + vec(0, 0.07, 0.01)), (1.04, near), (1.12, near),
           (1.24, near + vec(0, 0.0, 0.05)), (1.5, wrist_r - shoulder_r)]
    pitch = [(0, 0), (0.22, 35), (0.32, 58), (0.44, 32), (0.86, 30), (0.94, 42), (1.04, 25), (1.24, 12), (1.5, 0)]
    tilt = [(0, 0), (0.22, 20), (0.32, -35), (0.44, 25), (1.04, 25), (1.24, 10), (1.5, 0)]
    belt = vec(0.12, -0.36, 0.14)
    # Position de la main gauche : `hold` = 1 quand elle suit l'arme (décalage `offset`).
    free = [(0, wrist_l - shoulder_l), (0.40, belt), (0.54, belt), (1.24, belt), (1.5, wrist_l - shoulder_l)]
    hold = [(0, 0), (0.54, 0), (0.80, 1), (1.24, 1), (1.5, 0)]
    offset = [(0, vec(0.05, -0.24, 0)), (0.80, vec(0.05, -0.24, 0.0)), (0.92, vec(0.045, -0.09, 0.03)),
              (0.98, vec(0.045, -0.09, 0.03)), (1.10, vec(0.07, 0.07, 0.12)), (1.22, vec(0.09, 0.07, -0.04)),
              (1.5, vec(0.09, 0.07, -0.04))]
    over = [(0, 0), (0.98, 0), (1.10, 1), (1.5, 1)]
    lean = [(0, 0), (0.25, 12), (0.86, 15), (0.94, 5), (1.04, 11), (1.22, 4), (1.5, 0)]
    twist = [(0, 0), (0.44, -14), (0.54, -14), (0.86, 4), (1.22, 8), (1.5, 0)]
    dip = [(0, 0), (0.25, 0.035), (0.88, 0.045), (0.96, 0.02), (1.06, 0.035), (1.5, 0)]
    poses = []
    for i in range(n + 1):
        t = duration * i / n
        p = rig.pose(AIM, 0)
        p.place('Body', p.head('Body') - Y * curve(dip, t))
        for side in '.L', '.R':
            foot, knee = p.head('Foot' + side), aim.head('LowerLeg' + side)
            p.reach('UpperLeg' + side, 'LowerLeg' + side, foot, knee - (aim.head('UpperLeg' + side) + foot) / 2)
        bend(p, curve(lean, t), yaw=curve(twist, t), look=-0.4)
        aiming = curve([(0, 1), (0.22, 0), (1.24, 0), (1.5, 1)], t)
        rot = turn(X, -curve(pitch, t)) @ turn(Z, curve(tilt, t))
        target = p.head('UpperArm.R') + curve(gun, t)
        grip_turn = right_hand(rot @ Z, rot @ Y).slerp(turn_r, aiming)
        # Le coude repart de sa place dans la visée pour que le départ et l'arrivée soient exacts.
        elbow = aim.head('LowerArm.R') - (shoulder_r + wrist_r) / 2
        p.hand('.R', target, grip_turn, (elbow.normalized() * aiming + vec(-0.75, -1, -0.1).normalized() * (1 - aiming)))
        k = curve(hold, t)
        follow = target + rot @ curve(offset, t)
        left = (p.head('UpperArm.L') + curve(free, t)).lerp(follow, k)
        under = left_hand(rot @ vec(-0.55, 0.35, 0.75), rot @ vec(-0.3, 1, -0.2))
        above = left_hand(rot @ vec(-1, -0.15, 0.25), rot @ vec(0, 0.1, -1))
        held = under.slerp(above, curve(over, t))
        elbow = aim.head('LowerArm.L') - (shoulder_l + wrist_l) / 2
        out = curve([(0, 0), (0.4, 1), (1.24, 1), (1.5, 0)], t)
        p.hand('.L', left, turn_l.slerp(held, k), elbow.normalized() * (1 - out) + vec(0.9, -0.6, -0.4).normalized() * out)
        p.grip('.L', curve([(0, 0), (0.4, 0), (0.54, 0.85), (1.24, 0.85), (1.5, 0)], t), aim)
        # Départ et arrivée identiques à la visée, os par os.
        same = curve([(0, 1), (0.16, 0), (1.32, 0), (1.5, 1)], t)
        for side in '.L', '.R':
            for bone in 'UpperArm', 'LowerArm', 'Wrist':
                p.rot[bone + side] = p.rot[bone + side].slerp(aim.rot[bone + side], same)
        poses.append(p)
    return duration, poses


def carry(rig):
    """Marche lourde : un homme sur l'épaule gauche, bras gauche par-dessus, main droite libre pour l'arme."""
    duration, n = 4 / 3, 40
    grip = rig.pose(AIM, 0)
    poses = []
    for i in range(n + 1):
        phase = (i / n) % 1
        p = rig.pose('Walk', phase)
        feet = {s: p.head('Foot' + s) for s in ('.L', '.R')}
        body = p.head('Body')
        # Le poids tombe à chaque appui (deux fois par cycle), hanches un peu basses.
        p.place('Body', vec(body.x * 1.6 - 0.015, body.y - 0.065, body.z - 0.02))
        # Point le plus bas des deux semelles (talon, pointe) ramené au sol à chaque image.
        low = min((p.world('Foot' + s)[0] + p.world('Foot' + s)[1] @ vec(0, y, 0.024)).y
                  for s in feet for y in (-0.03, 0.21))
        for s, foot in feet.items():
            wide = 0.03 if s == '.L' else -0.03
            p.place('Foot' + s, vec(foot.x + wide, foot.y - low + 0.003, 0.02 + (foot.z - 0.02) * 0.72))
            p.reach('UpperLeg' + s, 'LowerLeg' + s, p.head('Foot' + s), vec(wide * 4, 0.1, 1))
        bend(p, 26 + 2 * math.cos(4 * math.pi * phase), roll=7, look=0.75)
        p.rotate('Neck', turn(Z, 7))
        # Bras droit : balancement réduit, main fermée.
        swing = math.cos(2 * math.pi * phase)
        sr = p.head('UpperArm.R')
        p.hand('.R', sr + vec(-0.13, -0.33, 0.13 + 0.09 * swing),
               right_hand(vec(0.05, -0.72, 0.7), vec(0, 0.7, 0.72)), vec(-0.6, -0.2, -1))
        p.grip('.R', 1, grip)
        # Bras gauche : contourne la charge par l'extérieur, main posée dessus.
        sl = p.head('UpperArm.L')
        p.hand('.L', sl + vec(0.14, 0.19, 0.29), left_hand(vec(-0.75, 0.15, 0.6), vec(-0.6, 0, -0.75)), vec(1, -0.4, 0.3))
        p.grip('.L', 0.35, grip)
        poses.append(p)
    return duration, poses


def hold_long(p, grip, yaw, breath):
    """Arme longue à deux mains : épaule gauche en avant, crosse à l'épaule droite, canon droit devant."""
    bend(p, 4 + 0.8 * breath, yaw=-yaw, look=1)
    p.rotate('Head', turn(Z, 6))
    shoulder = p.head('UpperArm.R')
    wrist = vec(shoulder.x + 0.035, shoulder.y + 0.015 + 0.003 * breath, shoulder.z + 0.255)
    p.hand('.R', wrist, right_hand(Z, Y), vec(-0.7, -1, -0.2))
    # Origine de l'arme (repère du poignet : -0,02 0,09 -0,03), puis appui entre les deux `main_gauche`
    # (fusil à pompe : 0,335 m devant la poignée ; pistolet-mitrailleur : 0,208 m).
    support = wrist + vec(0.03, 0.02, 0.09) + vec(0.014, 0.014, 0.248)
    turned = left_hand(vec(-0.76, 0.25, 0.6), vec(0.45, 0.6, 0.5))
    p.hand('.L', support - turned @ PALM, turned, vec(0.45, -1, 0))
    p.grip('.L', 0.85, grip)


def long_aim(rig):
    duration, n = 2.0, 60
    grip = rig.pose(AIM, 0)
    poses = []
    for i in range(n + 1):
        breath = math.sin(2 * math.pi * i / n)
        p = rig.pose(AIM, 0)
        hold_long(p, grip, 42, breath)
        poses.append(p)
    return duration, poses


def crouch_long_aim(rig):
    """Bassin et jambes de `crouch`, image par image."""
    duration, poses = crouch(rig)
    grip = rig.pose(AIM, 0)
    for i, p in enumerate(poses):
        hold_long(p, grip, 42, math.sin(2 * math.pi * i / (len(poses) - 1)))
    return duration, poses


def carried(rig):
    """Homme plié sur l'épaule gauche du porteur : bassin sur l'épaule, jambes devant, buste et bras derrière.

    `Body` reste à l'origine du personnage, avant du porteur vers +Z : poser l'origine sur l'épaule suffit.
    """
    duration, n = 4 / 3, 40
    grip = rig.pose(AIM, 0)
    poses = []
    for i in range(n + 1):
        phase = i / n
        # Deux secousses par cycle (un appui par pied), en retard sur le pas ; un roulis par cycle.
        jolt = lambda late: math.cos(4 * math.pi * (phase - late))
        roll = lambda late: math.sin(2 * math.pi * (phase - late))
        p = rig.rest()
        p.orient('Body', turn(Y, -8) @ turn(X, -4 + 1.2 * jolt(0.05)) @ axes(-X, -Z))
        p.place('Body', vec(0, 0, 0))
        for bone, fold, late in (('Abdomen', 22, 0.08), ('Torso', 24, 0.10), ('Chest', 14, 0.12)):
            p.rotate(bone, turn(X, -fold + 1.0 * jolt(late)) @ turn(Z, 1.2 * roll(late)))
        p.rotate('Neck', turn(X, 2.5 * jolt(0.16)) @ turn(Z, 2 * roll(0.16)))
        p.rotate('Head', turn(X, -6 + 3.5 * jolt(0.2)) @ turn(Z, 3 * roll(0.2)))
        for s, k in (('.L', -1), ('.R', 1)):  # la gauche du porté est à droite du porteur
            hip = p.head('UpperLeg' + s)
            # Jambes presque tendues, sous la main gauche du porteur ; le genou ne plie que dans son sens.
            slack = 0.970 + 0.008 * jolt(0.1 + 0.03 * k)
            aim = vec(-0.03 * k - 0.05 + 0.015 * roll(0.12), -0.60 + 0.02 * jolt(0.12), 0.80).normalized()
            foot = hip + aim * (sum(rig.limbs['UpperLeg' + s][:2]) * slack)
            p.reach('UpperLeg' + s, 'LowerLeg' + s, foot, vec(0.1 * k, -0.4, -1))
            shin = (foot - p.head('LowerLeg' + s)).normalized()
            p.place('Foot' + s, foot)
            p.orient('Foot' + s, axes(-X, shin + vec(0, 0, -0.5)))
            arm = p.head('UpperArm' + s)
            wrist = arm + vec(0.05 * k + 0.03 * roll(0.2), -0.40, -0.05 + 0.03 * jolt(0.2 + 0.03 * k))
            down = vec(0.04 * roll(0.26), -1, 0.05 + 0.08 * jolt(0.26))
            turned = left_hand(down, vec(0, 0, 1)) if s == '.L' else axes(vec(0, 0, -1), down)
            p.hand(s, wrist, turned, vec(0.3 * k, 0, -1))
            p.grip(s, 0.3, grip)
        poses.append(p)
    return duration, poses


for body in 'm', 'f':
    rig = Rig(os.path.join(clan.ROOT, 'assets-src', 'personnages', f'animations_{body}.glb'))
    clips = {'crouch': crouch(rig), 'reload': reload(rig), 'carry': carry(rig),
             'long_aim': long_aim(rig), 'crouch_long_aim': crouch_long_aim(rig), 'carried': carried(rig)}
    clan.publish_existing(f'animations_ajouts_{body}', rig.write(clips))
