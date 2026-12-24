"""Planches de contrôle V4, caméra du jeu : Blender -b --factory-startup -P tools/blender/interieurs/_planche_v4.py [-- prison tribunal commissariat reste tout dos pieces]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _planche as P
from _planche import clan, debut, piece, rangees, rendre

P.SORTIE = os.path.join(clan.ROOT, 'docs', 'art', 'v4', 'vague3')
LOTS = {
    'prison': [['grille_cellule', 'porte_grille', 'lit_superpose', 'sanitaire_cellule'], ['table_refectoire', 'telephone_mural', 'poste_controle']],
    'tribunal': [['tribune_juge', 'barre_temoin'], ['banc_public', 'table_avocat']],
    'commissariat': [['comptoir_accueil', 'bureau_police', 'tableau_enquete'], ['table_interrogatoire', 'banc_garde']],
    'reste': [['vitre_parloir', 'banc_muscu'], ['etabli_prison', 'casier_prison']],
}
choix = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['tout', 'pieces']
for nom, lignes in LOTS.items():
    if nom in choix:
        debut()
        n = max(len(l) for l in lignes)
        rangees(lignes, 4.2, n * 3.0)
        rendre(f'interieurs-essai-{nom}.jpg', n * 3.0, 7.4)
TOUT = [LOTS['prison'][0] + ['telephone_mural', 'casier_prison'],
        ['table_refectoire', 'poste_controle', 'vitre_parloir', 'banc_muscu', 'etabli_prison'],
        ['tribune_juge', 'barre_temoin', 'banc_public', 'table_avocat'],
        LOTS['commissariat'][0] + LOTS['commissariat'][1]]
if 'tout' in choix:
    debut()
    rangees(TOUT, 4.4, 17)
    rendre('interieurs-planche.jpg', 17, 13.6)
if 'dos' in choix:
    debut()
    face = P.pose
    P.pose = lambda nom, x, y: face(nom, x, y, 180)
    rangees(TOUT, 4.4, 17)
    P.pose = face
    rendre('interieurs-dos.jpg', 17, 13.6)
if 'pieces' in choix:
    debut()
    grille = [('grille_cellule', .5 + i, 2.6, 0) for i in (0, 1, 3)]
    # Cellule et couloir, puis salle d'audience, puis bureau du commissariat.
    piece(-9.6, -2.4, 4, 5, 'beton', 'crepi_vert', grille + [
        ('porte_grille', 2.02, 2.6, -70), ('lit_superpose', .6, 3.95, 0), ('sanitaire_cellule', 3.3, 4.55, 0), ('telephone_mural', .22, .8, 90), ('banc_garde', 2.6, .35, 180)])
    piece(-3.6, -3.4, 6, 7, 'bois', 'pierre', [
        ('tribune_juge', 3, 6, 0), ('barre_temoin', 3, 4.2, 180), ('table_avocat', 1.2, 3.2, 180), ('table_avocat', 4.8, 3.2, 180), ('banc_public', 1.55, 1.5, 180), ('banc_public', 4.5, 1.5, 180), ('banc_public', 1.55, .5, 180), ('banc_public', 4.5, .5, 180)])
    piece(4.4, -2.4, 5, 5, 'gris', 'crepi_bleu', [
        ('comptoir_accueil', 2.6, .8, 0), ('bureau_police', 1.1, 4.4, 0), ('tableau_enquete', 3.6, 4.6, 0), ('table_interrogatoire', 3.6, 2.6, 90), ('banc_garde', .3, 2.4, 90)])
    rendre('interieurs-pieces.jpg', 22, 14.4, (0, .4, 1.4))
