"""Cône de chantier : semelle de caoutchouc, deux bandes claires, pointe tronquée et salie."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ville'))
from _kit2 import debut, fin  # noqa: E402

b = debut(32)
for x in (-.15, .15):
    for y in (-.15, .15):
        b.box((.08, .08, .02), (x, y, 0), 'noir', sans='bt')
b.box((.4, .4, .035), (0, 0, .02), 'gris_nuit', haut='gris_fonce', sans='')
b.cyl(.165, .03, (0, 0, .055), 'rouge_fonce', 8, r2=.15, bouts='t')
R = lambda z: .142 - (z - .085) * .172          # rayon du cône à la hauteur z
niveaux = [(.085, 'orange'), (.23, 'blanc_sale'), (.36, 'orange'), (.45, 'blanc_sale'), (.54, 'orange'), (.665, 'rouge_fonce'), (.7, None)]
for (z0, c), (z1, _) in zip(niveaux, niveaux[1:]):
    b.cyl(R(z0), z1 - z0, (0, 0, z0), c, 8, r2=R(z1), bouts='t' if z1 == .7 else '', dessus='noir')
b.tache(.12, -.15, .035, .062, 'beton', 6)      # éclats de peinture et boue sur la semelle
b.tache(-.15, .13, .04, .062, 'bois_fonce', 6)
for rz, forme, c in ((0, [(-.03, .25), (.035, .27), (.02, .34), (-.02, .33)], 'gris_clair'), (45, [(-.04, .12), (.03, .13), (.04, .19), (-.02, .2)], 'rouille'),
                     (180, [(-.03, .38), (.03, .37), (.02, .43)], 'rouille'), (225, [(-.03, .25), (.03, .24), (.03, .32)], 'gris_clair')):
    with b.at((0, 0, 0), rz):                   # traces de pneus et de frottement
        b.face([(x, -R(z) * .924 - .015, z) for x, z in forme], c)
fin(b, 'cone', dos=True)
