"""Retouche directe des .glb de personnages : couleurs de sommets, pièces retirées ou ajoutées.

Le squelette et ses matrices sont recopiés tels quels : rien ne passe par l'import ou l'export de Blender.
Repère : celui du fichier (Three.js), pose en T, Y en haut, avant vers +Z, gauche du personnage vers +X.
"""
import json
import math
import os
import struct
import tempfile

import numpy as np

TYPES = {5126: '<f4', 5123: '<u2', 5121: 'u1', 5125: '<u4'}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def linear(color):
    c = np.array([int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Personnage:
    def __init__(self, path):
        with open(path, 'rb') as f:
            data = f.read()
        size = struct.unpack_from('<I', data, 12)[0]
        self.doc = json.loads(data[20:20 + size])
        self.bin = data[28 + size:]
        prims = [p for m in self.doc['meshes'] for p in m['primitives']]
        assert len(prims) == 1
        a = prims[0]['attributes']
        self.pos, self.nor, self.joints, self.weights, self.color = (
            self._read(a[k]) for k in ('POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0', 'COLOR_0'))
        self.tris = self._read(prims[0]['indices']).reshape(-1, 3).astype(np.int64)
        skin = self.doc['skins'][0]
        self.bones = [self.doc['nodes'][j]['name'] for j in skin['joints']]
        self.inverse = self._read(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        srgb = np.where(self.color <= 0.0031308, self.color * 12.92, 1.055 * np.maximum(self.color, 1e-9) ** (1 / 2.4) - 0.055)
        self.tag = np.array(['%02x%02x%02x' % tuple(np.rint(c * 255).astype(int)) for c in srgb])
        self.main = np.array(self.bones)[self.joints[np.arange(len(self.pos)), self.weights.argmax(1)]]
        self.part = self._parts()

    def _read(self, i):
        a = self.doc['accessors'][i]
        v = self.doc['bufferViews'][a['bufferView']]
        t, n = np.dtype(TYPES[a['componentType']]), WIDTH[a['type']]
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.ndarray((a['count'], n), t, self.bin, start, (v.get('byteStride') or t.itemsize * n, t.itemsize)).copy()

    def _parts(self):
        """Numéro de morceau de chaque sommet : maillages d'un seul tenant, par couleur d'origine."""
        keys = {}
        root = list(range(len(self.pos)))

        def find(i):
            while root[i] != i:
                root[i] = root[root[i]]
                i = root[i]
            return i

        for i, p in enumerate(np.rint(self.pos * 1e5).astype(int)):
            root[find(i)] = find(keys.setdefault((*p, self.tag[i]), i))
        for a, b, c in self.tris:
            root[find(a)] = find(b)
            root[find(b)] = find(c)
        return np.array([find(i) for i in range(len(self.pos))])

    # --- sélection : tableaux de booléens par sommet
    def of(self, *tags):
        return np.isin(self.tag, tags)

    def on(self, *bones):
        return np.array([b.split('.')[0].rstrip('0123456789') in bones or b in bones for b in self.main])

    @property
    def x(self): return np.abs(self.pos[:, 0])
    @property
    def y(self): return self.pos[:, 1]
    @property
    def z(self): return self.pos[:, 2]

    # --- retouches
    def paint(self, where, color, strict=False):
        """Peint par triangle : 2 sommets choisis suffisent, ou les 3 avec `strict` (après une coupe droite)."""
        chosen = where[self.tris].sum(1) >= (3 if strict else 2)
        used = np.zeros(len(self.pos), bool)
        used[self.tris[~chosen]] = True
        inside = np.zeros(len(self.pos), bool)
        inside[self.tris[chosen]] = True
        split = np.flatnonzero(used & inside)
        remap = np.arange(len(self.pos))
        remap[split] = len(self.pos) + np.arange(len(split))
        for k in ('pos', 'nor', 'joints', 'weights', 'color', 'tag', 'main', 'part'):
            setattr(self, k, np.concatenate([getattr(self, k), getattr(self, k)[split]]))
        self.tris[chosen] = remap[self.tris[chosen]]
        target = np.unique(self.tris[chosen])
        self.color[target] = linear(color)

    def cut(self, where, axis, value, mirror=False):
        """Coupe les triangles choisis par le plan `axis` = `value`, pour peindre des bandes droites."""
        for v in (value, -value) if mirror else (value,):
            d = self.pos[:, axis] - v
            across = where[self.tris].all(1) & (d[self.tris].min(1) < -1e-5) & (d[self.tris].max(1) > 1e-5)
            fresh, tris, made = [], [], {}

            def mid(a, b):
                key = min(a, b), max(a, b)
                if key not in made:
                    made[key] = len(self.pos) + len(fresh)
                    fresh.append((*key, d[key[0]] / (d[key[0]] - d[key[1]])))
                return made[key]

            for t in self.tris[across]:
                side = [d[i] > 0 for i in t]
                lone = next(k for k in range(3) if side.count(side[k]) == 1)
                a, b, c = (int(t[(lone + k) % 3]) for k in range(3))
                if abs(d[a]) < 1e-5:
                    tris.append((a, b, c))
                    continue
                ab, ac = mid(a, b), mid(a, c)
                tris += [(a, ab, ac), (ab, b, c), (ab, c, ac)]
            if not fresh:
                continue
            joints, weights = [], []
            for a, b, f in fresh:
                mix = {}
                for i, k in ((a, 1 - f), (b, f)):
                    for j, w in zip(self.joints[i], self.weights[i]):
                        mix[int(j)] = mix.get(int(j), 0) + float(w) * k
                best = sorted(mix.items(), key=lambda k: -k[1])[:4]
                best += [(0, 0.0)] * (4 - len(best))
                total = sum(w for _, w in best)
                joints.append([j for j, _ in best])
                weights.append([w / total for _, w in best])
            a, b, f = (np.array(c) for c in zip(*fresh))
            f = f[:, None]
            for k in ('pos', 'nor', 'color'):
                old = getattr(self, k)
                new = old[a] * (1 - f) + old[b] * f
                if k == 'nor':
                    new /= np.maximum(np.linalg.norm(new, axis=1, keepdims=True), 1e-9)
                setattr(self, k, np.concatenate([old, new.astype('<f4')]))
            self.joints = np.concatenate([self.joints, np.array(joints, self.joints.dtype)])
            self.weights = np.concatenate([self.weights, np.array(weights, '<f4')])
            for k in ('tag', 'main', 'part'):
                setattr(self, k, np.concatenate([getattr(self, k), getattr(self, k)[a]]))
            where = np.concatenate([where, np.ones(len(a), bool)])
            self.tris = np.concatenate([self.tris[~across], np.array(tris, np.int64)])

    def inflate(self, where, amount):
        """Épaissit une zone ; les normales sont moyennées par position pour ne rien déchirer."""
        _, same = np.unique(np.rint(self.pos * 1e4).astype(int), axis=0, return_inverse=True)
        same = same.ravel()
        total = np.zeros((same.max() + 1, 3))
        np.add.at(total, same, self.nor)
        n = total / np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-9)
        self.pos[where] += (n[same] * amount)[where]

    def graft(self, other, where):
        """Ajoute un morceau d'un autre personnage du même squelette."""
        assert self.bones == other.bones and np.allclose(self.inverse, other.inverse, atol=1e-3)
        tris = other.tris[where[other.tris].all(1)]
        self.tris = np.concatenate([self.tris, tris + len(self.pos)])
        for k in ('pos', 'nor', 'joints', 'weights', 'color', 'tag', 'main', 'part'):
            a, b = getattr(self, k), getattr(other, k)
            setattr(self, k, np.concatenate([a, b if k != 'part' else b + len(self.pos)]))
        self._compact()

    def surface(self, x, y, back=False):
        """Profondeur z du torse en (x, y), devant ou derrière."""
        p = self.pos[self.tris]
        a, b, c = p[:, 0], p[:, 1], p[:, 2]
        det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
        det = np.where(np.abs(det) < 1e-12, np.nan, det)
        u = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (y - a[:, 1])) / det
        v = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (x - a[:, 0]) * (b[:, 1] - a[:, 1])) / det
        hit = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        z = (a[:, 2] + u * (b[:, 2] - a[:, 2]) + v * (c[:, 2] - a[:, 2]))[hit]
        return (z.min() if back else z.max()) if len(z) else 0.05

    def drape(self, rows, color, bone='Chest', gap=0.008, flat=False):
        """Bande posée sur le devant : `rows` = (y, x gauche, x droite) de haut en bas."""
        verts = []
        for y, x0, x1 in rows:
            verts += [(x, y, max(self.surface(x + a, y + b) for a in (-0.012, 0, 0.012) for b in (-0.012, 0, 0.012)) + gap)
                      for x in (x0, x1)]
        if flat:  # même profondeur à gauche, au milieu et à droite
            depth = [max(verts[2 * i][2], verts[2 * i + 1][2], self.surface((a + b) / 2, y) + gap) for i, (y, a, b) in enumerate(rows)]
            verts = [(x, y, depth[i // 2]) for i, (x, y, _) in enumerate(verts)]
        faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(rows) - 1)]
        self.add(verts, faces, color, bone)

    def remove(self, where):
        self.tris = self.tris[~where[self.tris].all(1)]
        self._compact()

    def _compact(self):
        keep = np.unique(self.tris)
        remap = np.zeros(len(self.pos), np.int64)
        remap[keep] = np.arange(len(keep))
        self.tris = remap[self.tris]
        for k in ('pos', 'nor', 'joints', 'weights', 'color', 'tag', 'main', 'part'):
            setattr(self, k, getattr(self, k)[keep])

    def add(self, verts, faces, color, bone):
        """Pièce à facettes nettes. `bone` = nom d'os, ou fonction (point) -> {os: poids}."""
        pos, nor, joints, weights, tris = [], [], [], [], []
        for f in faces:
            p = np.array([verts[i] for i in f], float)
            n = sum(np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(p) - 1))
            n = n / max(np.linalg.norm(n), 1e-9)
            base = len(self.pos) + len(pos)
            for v in p:
                w = sorted((bone(v) if callable(bone) else {bone: 1}).items(), key=lambda k: -k[1])[:4]
                total = sum(k[1] for k in w)
                w += [(self.bones[0], 0)] * (4 - len(w))
                pos.append(v)
                nor.append(n)
                joints.append([self.bones.index(b) if k else 0 for b, k in w])
                weights.append([k / total for _, k in w])
            tris += [(base, base + i, base + i + 1) for i in range(1, len(p) - 1)]
        n = len(pos)
        self.pos = np.concatenate([self.pos, np.array(pos, '<f4')])
        self.nor = np.concatenate([self.nor, np.array(nor, '<f4')])
        self.joints = np.concatenate([self.joints, np.array(joints, self.joints.dtype)])
        self.weights = np.concatenate([self.weights, np.array(weights, '<f4')])
        self.color = np.concatenate([self.color, np.tile(linear(color), (n, 1)).astype('<f4')])
        self.tag = np.concatenate([self.tag, np.full(n, 'ajout')])
        self.main = np.concatenate([self.main, np.array([self.bones[j[0]] for j in joints])])
        self.part = np.concatenate([self.part, np.full(n, -1)])
        self.tris = np.concatenate([self.tris, np.array(tris, np.int64)])

    def rings(self, rings, colors, bone, cap=True, bottom=False):
        """Pièce tournée : anneaux de bas en haut, `colors[i]` entre les anneaux i et i + 1."""
        n = len(rings[0])
        for i in range(len(rings) - 1):
            verts = list(rings[i]) + list(rings[i + 1])
            self.add(verts, [(k, (k + 1) % n, (k + 1) % n + n, k + n) for k in range(n)], colors[i], bone)
        if cap:
            self.add(rings[-1], [tuple(range(n))], colors[-1], bone)
        if bottom:
            self.add(rings[0], [tuple(reversed(range(n)))], colors[0], bone)

    def box(self, center, size, color, bone):
        c, (x, y, z) = np.array(center), np.array(size) / 2
        v = [c + (a * x, b * y, d * z) for b in (-1, 1) for a, d in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.add(v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], color, bone)

    # --- pose et écriture
    def skinned(self, pose):
        """Sommets et normales dans une pose de `_squelette`, pour les rendus de contrôle."""
        mats = []
        for b, inv in zip(self.bones, self.inverse):
            p, q = pose.world(b)
            m = np.eye(4)
            m[:3, :3], m[:3, 3] = np.array(q.to_matrix()), p
            mats.append(m @ inv)
        m = np.einsum('vk,vkij->vij', self.weights, np.array(mats)[self.joints])
        return np.einsum('vij,vj->vi', m[:, :3, :3], self.pos) + m[:, :3, 3]

    def write(self, light=False):
        """`light` : positions au demi-millimètre, normales et poids arrondis. Invisible, et un quart plus léger."""
        pos, nor, weights = self.pos, self.nor, self.weights
        if light:
            pos, nor = np.rint(pos * 2048) / 2048, np.rint(nor * 32) / 32
            nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
            weights = np.rint(weights * 16) / 16
            weights[np.arange(len(weights)), weights.argmax(1)] += 1 - weights.sum(1)
        doc = json.loads(json.dumps(self.doc))
        doc.pop('animations', None)
        blob, views, accessors = bytearray(), [], []

        def add(rows, kind, code, limits=False, target=None):
            rows = np.ascontiguousarray(rows, np.dtype(TYPES[code]))
            blob.extend(b'\0' * (-len(blob) % 4))
            view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': rows.nbytes}
            if target:
                view['target'] = target
            views.append(view)
            acc = {'bufferView': len(views) - 1, 'componentType': code, 'count': len(rows), 'type': kind}
            if limits:
                acc['min'], acc['max'] = rows.min(0).tolist(), rows.max(0).tolist()
            blob.extend(rows.tobytes())
            accessors.append(acc)
            return len(accessors) - 1

        prim = next(p for m in doc['meshes'] for p in m['primitives'])
        prim['attributes'] = {
            'POSITION': add(pos, 'VEC3', 5126, True, 34962), 'NORMAL': add(nor, 'VEC3', 5126, target=34962),
            'JOINTS_0': add(self.joints, 'VEC4', 5121, target=34962), 'WEIGHTS_0': add(weights, 'VEC4', 5126, target=34962),
            'COLOR_0': add(self.color, 'VEC3', 5126, target=34962)}
        prim['indices'] = add(self.tris.reshape(-1, 1), 'SCALAR', 5123 if len(self.pos) < 65535 else 5125, target=34963)
        doc['skins'][0]['inverseBindMatrices'] = add(self.inverse.transpose(0, 2, 1).reshape(-1, 16), 'MAT4', 5126)
        doc['accessors'], doc['bufferViews'] = accessors, views
        blob.extend(b'\0' * (-len(blob) % 4))
        doc['buffers'] = [{'byteLength': len(blob)}]
        head = json.dumps(doc).encode()
        head += b' ' * (-len(head) % 4)
        path = os.path.join(tempfile.mkdtemp(prefix='clan-'), 'personnage.glb')
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)))
            f.write(struct.pack('<I4s', len(head), b'JSON') + head)
            f.write(struct.pack('<I4s', len(blob), b'BIN\0') + blob)
        return path


def ring(radius_x, radius_z, y, center_z, sides=8, front=0.0, tilt=0.0):
    """Anneau horizontal ; `front` avance l'avant, `tilt` le relève."""
    out = []
    for i in range(sides):
        a = -2 * math.pi * (i + 0.5) / sides
        x, z = math.cos(a) * radius_x, math.sin(a) * radius_z
        ahead = max(0, z / radius_z)
        out.append((x, y + tilt * z / radius_z, center_z + z + front * ahead))
    return out
