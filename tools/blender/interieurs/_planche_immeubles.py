"""Planche de contrôle des pièces d'immeuble, caméra du jeu : Blender -b --factory-startup -P tools/blender/interieurs/_planche_immeubles.py -- <dossier> [hall palier secours appart dos etage dernier]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _planche as P
from _planche import boite, bpy, clan, debut, math, pose, rangees, rendre

args = sys.argv[sys.argv.index('--') + 1:]
P.SORTIE, choix = args[0], args[1:]
LOTS = {
    'hall': [['imm_boites_modeste', 'imm_boites_ancien', 'imm_boites_luxe', 'imm_comptoir_gardien'], ['imm_ascenseur_ferme', 'imm_ascenseur_ouvert', 'imm_banc_hall', 'imm_grande_plante', 'imm_porte_hall'],
             ['imm_escalier_monte', 'imm_escalier_palier', 'imm_escalier_descend', 'imm_tableau_affichage', 'imm_applique']],
    'palier': [['imm_porte_modeste', 'imm_porte_ancienne', 'imm_porte_luxe', 'imm_fenetre_secours'], ['imm_velo_mur', 'imm_compteur', 'imm_plante_palier', 'imm_paillasson_a', 'imm_paillasson_b']],
    'appart': [['imm_cuisine_ouverte', 'imm_canape_angle', 'imm_baie_vitree', 'imm_balcon'], ['imm_bar', 'imm_piano', 'imm_oeuvre', 'imm_grand_coffre']],
}


def ouvrir(nom, x, y, deg, tourne=0, z=0):
    """Pose un modèle, battant tourné. deg > 0 : vers l'avant."""
    avant = set(bpy.data.objects)
    pose(nom, x, y, tourne, z)
    for o in set(bpy.data.objects) - avant:
        if o.name.startswith('porte'):
            o.rotation_mode = 'XYZ'
            o.rotation_euler.z -= math.radians(deg)


def etage():
    """Un hall de luxe et un palier modeste, assemblés comme dans le jeu (murs du fond entiers)."""
    # Hall : 10 x 6, porte de la rue devant.
    boite(-11.5, -1.5, -3, 3, -.02, 0, 'pierre')
    boite(-11.85, -1.15, 3, 3.35, 0, 2.5, 'petrole')
    boite(-11.85, -11.5, -3, 3.35, 0, 2.5, 'petrole')
    for a, b in ((-11.5, -7), (-6, -1.5)):
        boite(a, b, -3.35, -3, 0, 1, 'petrole')
    pose('imm_ascenseur_ouvert', -10.5, 0, 90)
    pose('imm_escalier_monte', -2.5, 0, -90)
    pose('imm_boites_luxe', -8.6, 2.78)
    pose('imm_comptoir_gardien', -4.4, 1.9)
    pose('imm_tapis_hall', -6.5, -.6)
    pose('imm_banc_hall', -6.6, 2.7)
    pose('imm_grande_plante', -11, 2.4)
    pose('imm_grande_plante', -2.1, 2.4)
    pose('imm_applique', -7.4, 2.88, 0, 1.5)
    pose('imm_applique', -5.7, 2.88, 0, 1.5)
    ouvrir('imm_porte_hall', -6.5, -3.15, -80)
    # Palier : couloir de 2 m, portes de chaque côté.
    boite(1.5, 11.5, -1, 1, -.02, 0, 'beton_clair')
    trous = [4.5, 8.5]
    def mur(y0, y1, h):
        a = 1.5
        for t in trous:
            boite(a, t - .5, y0, y1, 0, h, 'crepi_vert')
            a = t + .5
        boite(a, 11.5, y0, y1, 0, h, 'crepi_vert')
    mur(1, 1.25, 2.5)
    mur(-1.25, -1, 1)
    pose('imm_ascenseur_ferme', 2.5, 0, 90)
    pose('imm_escalier_palier', 10.5, 0, -90)
    ouvrir('imm_porte_modeste', 4.5, 1.12, -25)
    pose('imm_porte_ancienne', 8.5, 1.12)
    pose('imm_paillasson_a', 4.5, .72)
    pose('imm_paillasson_b', 8.5, .70)
    pose('imm_velo_mur', 6.5, .78, 0, .4)
    pose('imm_compteur', 5.4, .88, 0, .8)
    pose('imm_plante_palier', 7.65, .72)
    # Échelle de secours : trois étages.
    pose('imm_secours_depart', 15.4, 2.5)
    for k in range(2):
        pose('imm_secours_etage', 15.4, 2.5, 0, 3.9 + 2.8 * k)
    pose('imm_secours_haut', 15.4, 2.5, 0, 9.5)
    boite(12.9, 17.9, 3.2, 3.4, 0, 11, 'brique')


for nom, lignes in LOTS.items():
    if nom in choix:
        debut()
        n = max(len(l) for l in lignes)
        rangees(lignes, 5.2, n * 3.3)
        rendre(f'{nom}.jpg', n * 3.3, len(lignes) * 3.9 + .8)
if 'secours' in choix:
    debut()
    for i, n in enumerate(('imm_secours_haut', 'imm_secours_etage', 'imm_secours_depart')):
        pose(n, (i - 1) * 3.6, (i - 1) * 3.6)
    rendre('secours.jpg', 16, 8, (0, 0, 1.5))
if 'dos' in choix:
    debut()
    face = P.pose
    P.pose = lambda nom, x, y: face(nom, x, y, 180)
    rangees([l for k in LOTS.values() for l in k], 5.0, 16.5)
    P.pose = face
    rendre('dos.jpg', 16.5, 27)
def dernier():
    """Grand appartement du dernier étage : tableau et coffre ouverts."""
    boite(-7, 7, -3, 4, -.02, 0, 'bois')
    boite(-7.35, 7, 4, 4.35, 0, 2.5, 'pierre')
    boite(-7.35, -7, -3, 4.35, 0, 2.5, 'pierre')
    pose('cuisine_b', -5, 3.62)
    pose('imm_cuisine_ouverte', -4.8, 1.5)
    pose('imm_bar', -6.1, -1.7, 90)
    pose('imm_baie_vitree', -1.2, 3.88)
    pose('imm_baie_vitree', 1.8, 3.88)
    pose('imm_canape_angle', 1.0, .9)
    pose('meuble_tv_b', 1.0, -2.4, 180)
    pose('imm_piano', -2.2, -1.4, 20)
    ouvrir('imm_oeuvre', 4.6, 3.88, 60, 0, .9)
    ouvrir('imm_grand_coffre', 6.3, 3.5, 105)
    pose('imm_grande_plante', 3.4, 3.3)
    pose('imm_balcon', 8.5, .4, -90)


if 'etage' in choix:
    debut()
    etage()
    rendre('etage.jpg', 28, 15.5, (3.4, 0, 3.0))
if 'dernier' in choix:
    debut()
    dernier()
    rendre('dernier.jpg', 17, 12, (.6, .6, .8))
