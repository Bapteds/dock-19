"""Lecture et écriture directes des .glb de personnages : pose, cinématique directe et inverse.

Rien ne passe par l'import ou l'export de Blender : les pistes sont écrites sur les os d'origine, dans leurs
repères d'origine. Seul `mathutils` est utilisé. Repère de travail = Three.js : Y en haut, avant vers +Z,
gauche du personnage vers +X. Les os pointent le long de leur axe Y.
"""
import json
import math
import os
import struct
import tempfile

from mathutils import Matrix, Quaternion, Vector

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def turn(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


def axes(x, y):
    """Rotation dont l'axe Y vaut `y` et l'axe X est au plus près de `x`."""
    y = y.normalized()
    z = x.cross(y).normalized()
    return Matrix((y.cross(z), y, z)).transposed().to_quaternion()


class Rig:
    def __init__(self, path):
        with open(path, 'rb') as f:
            data = f.read()
        size = struct.unpack_from('<I', data, 12)[0]
        self.doc = json.loads(data[20:20 + size])
        self.bin = data[28 + size:]
        self.nodes = self.doc['nodes']
        self.index = {n['name']: i for i, n in enumerate(self.nodes)}
        self.parent = {self.nodes[c]['name']: n['name'] for n in self.nodes for c in n.get('children', [])}
        self.bones = [self.nodes[i]['name'] for i in self.doc['skins'][0]['joints']]
        self.clips = {a['name']: self._clip(a) for a in self.doc['animations']}
        # Charnières des genoux et des coudes dans le repère des os, mesurées là où le membre est bien plié.
        self.limbs = {}
        for side, leg_t, arm_t in (('.R', 0.25, 0.0), ('.L', 0.75, 0.5)):
            leg, arm = self.pose('Walk', leg_t), self.pose('Walk', arm_t)
            self._calibrate(leg, 'UpperLeg' + side, 'LowerLeg' + side, 'Foot' + side)
            self._calibrate(arm, 'UpperArm' + side, 'LowerArm' + side, 'Wrist' + side)

    def _accessor(self, i):
        a = self.doc['accessors'][i]
        assert a['componentType'] == 5126 and 'sparse' not in a
        view = self.doc['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        start, stride = view.get('byteOffset', 0) + a.get('byteOffset', 0), view.get('byteStride', 4 * n)
        return [struct.unpack_from(f'<{n}f', self.bin, start + k * stride) for k in range(a['count'])]

    def _clip(self, anim):
        tracks, end = {}, 0
        for c in anim['channels']:
            s = anim['samplers'][c['sampler']]
            times = [t[0] for t in self._accessor(s['input'])]
            tracks[self.nodes[c['target']['node']]['name'], c['target']['path']] = times, self._accessor(s['output'])
            end = max(end, times[-1])
        return tracks, end

    def rest(self):
        pose = Pose(self)
        for b in self.bones:
            n = self.nodes[self.index[b]]
            x, y, z, w = n.get('rotation', (0, 0, 0, 1))
            pose.loc[b], pose.rot[b] = Vector(n.get('translation', (0, 0, 0))), Quaternion((w, x, y, z))
        return pose

    def pose(self, clip, phase):
        """Pose d'un clip d'origine ; `phase` de 0 à 1."""
        tracks, end = self.clips[clip]
        pose, t = self.rest(), phase * end
        for (bone, path), (times, values) in tracks.items():
            k = max(0, min(len(times) - 2, sum(1 for s in times if s <= t) - 1))
            if len(times) == 1:
                a = b = values[0]
                f = 0
            else:
                a, b = values[k], values[k + 1]
                f = max(0, min(1, (t - times[k]) / (times[k + 1] - times[k])))
            if path == 'translation':
                pose.loc[bone] = Vector(a).lerp(Vector(b), f)
            elif path == 'rotation':
                pose.rot[bone] = Quaternion((a[3], *a[:3])).slerp(Quaternion((b[3], *b[:3])), f)
        return pose

    def _calibrate(self, pose, upper, lower, end):
        a, b, c = pose.head(upper), pose.head(lower), pose.head(end)
        hinge = (b - a).cross(c - b).normalized()
        self.limbs[upper] = (
            (b - a).length, (c - b).length,
            pose.world(upper)[1].inverted() @ hinge, pose.world(lower)[1].inverted() @ hinge,
        )

    def write(self, clips):
        """Fichier temporaire sans maillage : os d'origine et `clips` = {nom: (durée, [poses])}."""
        nodes = json.loads(json.dumps(self.nodes))
        mesh = next(i for i, n in enumerate(nodes) if 'mesh' in n)
        assert mesh == len(nodes) - 1
        nodes.pop()
        for n in nodes:
            if mesh in n.get('children', []):
                n['children'].remove(mesh)
        blob, views, accessors, anims = bytearray(), [], [], []

        def add(rows, kind):
            views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(rows) * len(rows[0]) * 4})
            acc = {'bufferView': len(views) - 1, 'componentType': 5126, 'count': len(rows), 'type': kind}
            if kind == 'SCALAR':
                acc['min'], acc['max'] = list(rows[0]), list(rows[-1])
            for r in rows:
                blob.extend(struct.pack(f'<{len(r)}f', *r))
            accessors.append(acc)
            return len(accessors) - 1

        for name, (duration, poses) in clips.items():
            samplers, channels = [], []
            times = add([(duration * i / (len(poses) - 1),) for i in range(len(poses))], 'SCALAR')
            for bone in self.bones:
                quats = []
                for p in poses:
                    q = p.rot[bone].normalized()
                    if quats and q.dot(quats[-1]) < 0:
                        q = -q
                    quats.append(q)
                for path, kind, rows in (
                    ('translation', 'VEC3', [tuple(p.loc[bone]) for p in poses]),
                    ('rotation', 'VEC4', [(q.x, q.y, q.z, q.w) for q in quats]),
                ):
                    samplers.append({'input': times, 'output': add(rows, kind), 'interpolation': 'LINEAR'})
                    channels.append({'sampler': len(samplers) - 1,
                                     'target': {'node': self.index[bone], 'path': path}})
            anims.append({'name': name, 'samplers': samplers, 'channels': channels})
        doc = {'asset': {'version': '2.0', 'generator': 'clan'}, 'scene': 0, 'scenes': self.doc['scenes'],
               'nodes': nodes, 'animations': anims, 'accessors': accessors, 'bufferViews': views,
               'buffers': [{'byteLength': len(blob)}]}
        head = json.dumps(doc).encode()
        head += b' ' * (-len(head) % 4)
        path = os.path.join(tempfile.mkdtemp(prefix='clan-'), 'clips.glb')
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)))
            f.write(struct.pack('<I4s', len(head), b'JSON') + head)
            f.write(struct.pack('<I4s', len(blob), b'BIN\0') + blob)
        return path


class Pose:
    def __init__(self, rig):
        self.rig, self.loc, self.rot = rig, {}, {}

    def world(self, bone):
        if bone not in self.loc:  # nœud CharacterArmature : identité
            return Vector((0, 0, 0)), Quaternion()
        p, q = self.world(self.rig.parent[bone])
        return p + q @ self.loc[bone], q @ self.rot[bone]

    def head(self, bone):
        return self.world(bone)[0]

    def place(self, bone, position):
        p, q = self.world(self.rig.parent[bone])
        self.loc[bone] = q.inverted() @ (position - p)

    def orient(self, bone, rotation):
        self.rot[bone] = self.world(self.rig.parent[bone])[1].inverted() @ rotation

    def rotate(self, bone, rotation):
        """Tourne l'os autour de sa tête ; `rotation` est dans le repère du monde."""
        self.orient(bone, rotation @ self.world(bone)[1])

    def reach(self, upper, lower, target, pole):
        """Membre à deux os : la fin de `lower` arrive sur `target`, l'articulation part vers `pole`."""
        l1, l2, hinge1, hinge2 = self.rig.limbs[upper]
        a = self.head(upper)
        line = target - a
        d = max(abs(l1 - l2) + 1e-3, min(line.length, (l1 + l2) * 0.998))
        u = line.normalized()
        side = (pole - u * pole.dot(u)).normalized()
        along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
        joint = a + u * along + side * math.sqrt(max(0, l1 * l1 - along * along))
        end = a + u * d
        hinge = (joint - a).cross(end - joint).normalized()
        self.orient(upper, axes(hinge, joint - a) @ axes(hinge1, Y).inverted())
        self.orient(lower, axes(hinge, end - joint) @ axes(hinge2, Y).inverted())
        return (end - target).length

    def hand(self, side, target, rotation, pole):
        """Poignet en `target`, orienté ; l'avant-bras prend la moitié de la torsion."""
        lower, wrist = 'LowerArm' + side, 'Wrist' + side
        self.reach('UpperArm' + side, lower, target, pole)
        local = self.world(lower)[1].inverted() @ rotation
        twist = 2 * math.atan2(local.y, local.w)
        twist = (twist + math.pi) % (2 * math.pi) - math.pi
        self.rot[lower] = self.rot[lower] @ Quaternion(Y, twist / 2)
        self.orient(wrist, rotation)

    def grip(self, side, amount, source):
        """Ferme les doigts comme la main droite de `source` (en miroir à gauche)."""
        for bone in self.rot:
            if bone.endswith(side) and bone.startswith(('Index', 'Middle', 'Ring', 'Pinky', 'Thumb')):
                q = source.rot[bone[:-2] + '.R'].copy()
                if side == '.L':
                    q = Quaternion((q.w, q.x, -q.y, -q.z))
                self.rot[bone] = self.rot[bone].slerp(q, amount)
