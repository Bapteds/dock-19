"""Conteneurs maritimes : même maillage en trois couleurs, et une pile de travers."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _kit2 import debut, fin  # noqa: E402

for ident, c, nom, num, p2 in (('conteneur_rouge', 'brique', 'KORVA', '316', None), ('conteneur_bleu', 'bleu_fonce', 'NORDLI', '508', 'crepi_bleu'), ('conteneur_vert', 'petrole', '6142', '614', 'rouille')):
    b = debut(3)
    b.conteneur((0, 0, 0), c, nom=nom, numero=num, porte2=p2, nerv=5)
    fin(b, ident, dos=ident == 'conteneur_vert')

b = debut(4)
b.conteneur((0, 0, 0), 'petrole', nom=None, numero='614', porte2=None)
b.conteneur((0, 0, 2.6), 'blanc_sale', rz=4, nom='NORDLI', numero='90', encre='bleu_fonce', W=2.42, L=5.86, nerv=5)
fin(b, 'conteneur_pile', dos=True)
