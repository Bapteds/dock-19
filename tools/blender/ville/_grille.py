"""Contrôle : assemble des aperçus en une image. blender -b -P _grille.py -- sortie.jpg colonnes taille id1 id2 ..."""
import os
import sys

import bpy
import numpy as np

a = sys.argv[sys.argv.index('--') + 1:]
AP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'assets-raw', 'ville', 'apercus')
cols, T, ids = int(a[1]), int(a[2]), a[3:]
rows = -(-len(ids) // cols)
W = np.ones((rows * T, cols * T, 4), np.float32)
for i, f in enumerate(ids):
    im = bpy.data.images.load(os.path.normpath(os.path.join(AP, f + '.png')))
    im.scale(T, T)
    p = np.array(im.pixels[:], np.float32).reshape(T, T, 4)
    r, c = rows - 1 - i // cols, i % cols
    W[r * T:(r + 1) * T, c * T:(c + 1) * T, :3] = (p[..., :3] * p[..., 3:]) ** .75 + .2 * (1 - p[..., 3:])
o = bpy.data.images.new('o', cols * T, rows * T)
o.pixels = W.ravel()
o.file_format = 'JPEG'
o.filepath_raw = a[0]
o.save()
