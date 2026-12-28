"""Immeubles, hall : table basse des halls ancien, aisé et luxe, à poser entre deux fauteuils et la banquette `imm_banc_hall`."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _immeuble import *


def imm_table_basse():
    debut()
    def r(k, z, c=.14):
        """Rectangle aux coins coupés, en retrait de k."""
        x, y = .75 - k, .40 - k
        return [(-x + c, -y, z), (x - c, -y, z), (x, -y + c, z), (x, y - c, z), (x - c, y, z), (-x + c, y, z), (-x, y - c, z), (-x, -y + c, z)]
    # Pieds fuselés à sabots de laiton, tablette basse, ceinture de bois, filet de laiton, plateau de marbre.
    for x in (-.58, .58):
        for y in (-.27, .27):
            barre((x, y, .31), (x * 1.06, y * 1.08, .05), .05, .05, 'bois_fonce', bouts=False)
            barre((x * 1.06, y * 1.08, .06), (x * 1.075, y * 1.10, 0), .045, .045, 'laiton', bouts=False)
    bloc(-.56, .56, -.25, .25, .12, .145, 'bois', '')
    bandes([r(.07, .27), r(.07, .33), r(0, .335), r(0, .37), r(.035, .372)], 'bois_fonce')
    bandes([r(.035, .372), r(.055, .374)], 'laiton')
    garde(clan.mesh('marbre', r(.055, .374), [tuple(range(8))], 'blanc_sale'))
    plateau = face(-.69, .69, -.34, .34, 0, .374, 'u')
    for u in ([(.10, .10), (.13, .08), (.42, .62), (.40, .64)], [(.40, .64), (.42, .62), (.52, .97), (.50, .97)], [(.62, .03), (.645, .03), (.90, .55), (.885, .57)]):
        decal(plateau, u, 'gris_clair', .002)
    # Dessus : journal plié, livres, coupe de fruits, tasse sur sa soucoupe.
    tourne(bloc(-.56, -.26, -.24, .04, .374, .392, 'blanc', 'd'), (-.41, -.10, 0), 'Z', 12)
    q = face(-.56, -.26, -.24, .04, .374, .392, 'u')
    for a, b, c, d, col in ((.08, .92, .78, .92, 'gris_nuit'), (.08, .46, .14, .66, 'gris'), (.54, .92, .50, .66, 'gris_clair'), (.54, .92, .14, .40, 'gris_clair')):
        tourne(plaque(q, a, b, c, d, col, .003), (-.41, -.10, 0), 'Z', 12)
    n = 8
    bandes([ovale(.02, .06, .07, .07, .374, n), ovale(.02, .06, .155, .155, .425, n), ovale(.02, .06, .135, .135, .425, n), ovale(.02, .06, .09, .09, .392, n)], 'laiton', 'bois_fonce')
    for x, y, c in ((-.035, .03, 'orange'), (.075, .035, 'rouge'), (.02, .12, 'vert')):
        bandes([ovale(x, y, .035, .035, .392, 5), ovale(x, y, .052, .052, .418, 5), ovale(x, y, .025, .025, .45, 5)], c, c)
    for k, (c, a) in enumerate((('vert_fonce', -8), ('rouge_fonce', 6))):
        tourne(bloc(.30, .54, -.02 + k * .02, .26 - k * .02, .374 + k * .028, .402 + k * .028, c, 'd'), (.42, .12, 0), 'Z', a)
    disque(.36, -.20, .075, .377, 'blanc', 7)
    bandes([ovale(.36, -.20, .030, .030, .378, 6), ovale(.36, -.20, .044, .044, .428, 6)], 'petrole', 'bois_fonce')
    # Revues sur la tablette.
    for x, y, c, a in ((-.28, -.04, 'petrole', 10), (.22, -.06, 'orange', -14)):
        tourne(bloc(x - .13, x + .13, y - .16, y + .16, .145, .17, c, 'd'), (x, y, 0), 'Z', a)
    livrer('imm_table_basse')


tout((imm_table_basse,))
