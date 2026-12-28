"""Planche de contrôle des lieux, caméra du jeu : Blender -b --factory-startup -P tools/blender/interieurs/_planche_lieux.py -- <dossier> [objets dos lieux]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _planche as P
from _planche import boite, bpy, clan, debut, math, pose, rangees, rendre
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
P.SORTIE, choix = args[0], args[1:]
# Le jeu regarde les intérieurs de plus haut que la rue.
a = math.radians(50)
P.DIR = Vector((math.cos(a) * .7071, -math.cos(a) * .7071, math.sin(a)))
OBJETS = [['lieu_rayon_a', 'lieu_rayon_b', 'lieu_frais', 'lieu_caisse', 'lieu_kiosque', 'lieu_kiosque_glacier', 'lieu_kiosque_cafe', 'lieu_kiosque_fleurs', 'lieu_rideau'],
          ['lieu_portant', 'lieu_mannequin', 'lieu_mur_chaussures', 'lieu_vitrine_bijoux', 'lieu_presentoir_tech', 'lieu_table_resto', 'lieu_fourneau', 'lieu_platines', 'lieu_tapis_course', 'lieu_casiers'],
          ['lieu_ring', 'lieu_piste_danse', 'lieu_guichet', 'lieu_porte_coffre', 'lieu_brancard', 'lieu_accueil', 'lieu_podium_auto']]


def bouge(nom, piece, x, y, tourne=0, deg=0.0, haut=1.0):
    """Pose un modèle et bouge sa pièce mobile : battant tourné, rideau enroulé."""
    avant = set(bpy.data.objects)
    pose(nom, x, y, tourne)
    for o in set(bpy.data.objects) - avant:
        if o.name.startswith(piece):
            o.rotation_mode = 'XYZ'
            o.rotation_euler.z -= math.radians(deg)
            o.scale.z = haut


def ailleurs(nom, x, y, tourne=0, z=0):
    """Modèle du dossier `objets`."""
    garde, P.BRUTS = P.BRUTS, os.path.join(clan.RAW, 'objets')
    pose(nom, x, y, tourne, z)
    P.BRUTS = garde


def salon(x, y):
    salle(x, y, 13, 9, 'blanc_sale', 'gris_nuit')
    for i, v in enumerate(('voiture_sport', 'voiture_luxe_cabriolet')):
        pose('lieu_podium_auto', x + 3 + i * 5.4, y + 4.6)
        ailleurs(v, x + 3 + i * 5.4, y + 4.6, 20, .15)
    pose('lieu_accueil', x + 11.4, y + 8.2)
    pose('imm_grande_plante', x + 12.3, y + 3)


def salle(x, y, l, p, sol, mur):
    boite(x, x + l, y, y + p, -.02, 0, sol)
    boite(x - .2, x + l, y + p, y + p + .2, 0, 2.5, mur)
    boite(x - .2, x, y, y + p, 0, 2.5, mur)


def supermarche(x, y):
    salle(x, y, 11, 9, 'gris_clair', 'crepi_vert')
    for i in range(3):
        pose('lieu_frais', x + 2 + i * 3, y + 8.45)
    for j, n in enumerate(('lieu_rayon_a', 'lieu_rayon_a', 'lieu_rayon_b')):
        for i in range(2):
            pose(n, x + 3 + i * 3, y + 6.2 - j * 1.9, 180 * (i % 2))
    pose('lieu_rayon_a', x + .6, y + 4.4, 90)
    for i in range(3):
        pose('lieu_caisse', x + 5 + i * 2.2, y + 1.0)


def boite_de_nuit(x, y):
    salle(x, y, 9, 9, 'gris_fonce', 'violet')
    pose('lieu_piste_danse', x + 4.4, y + 4.4)
    pose('lieu_platines', x + 4.4, y + 7.6)
    pose('imm_bar', x + 1.0, y + 3.2, 90)
    pose('canape_b', x + 7.6, y + 8.3)
    pose('imm_banc_hall', x + 8.4, y + 4.4, -90)
    pose('lieu_table_resto', x + 7.2, y + 1.4)


def galerie(x, y):
    """Quatre boutiques sur l'allée : vêtements, bijoux, électronique, sport. Rideaux levés, un baissé."""
    boite(x, x + 20, y, y + 4, -.02, 0, 'pierre')
    fonds = (('vert_fonce', 'bois'), ('bleu_fonce', 'gris_nuit'), ('blanc_sale', 'gris_clair'), ('orange', 'bois_clair'))
    for i, (mur, sol) in enumerate(fonds):
        a = x + i * 5
        boite(a + .1, a + 4.9, y + 4, y + 9, -.02, 0, sol)
        boite(a, a + 5, y + 9, y + 9.2, 0, 2.5, mur)
        boite(a - .1, a + .1, y + 4, y + 9.2, 0, 2.5 if not i else 1.0, mur)
        for k in range(5):
            bouge('lieu_rideau', 'rideau', a + .5 + k, y + 4, 0, 0, 1 if i == 3 and k > 2 else .04)
    boite(x + 19.9, x + 20.1, y + 4, y + 9.2, 0, 1.0, 'orange')
    pose('lieu_portant', x + 1.3, y + 8.2); pose('lieu_portant', x + 3.7, y + 8.2); pose('lieu_portant', x + 1.4, y + 6.4)
    pose('lieu_mannequin', x + 3.6, y + 5.9); pose('lieu_mannequin', x + 4.3, y + 5.1)
    pose('lieu_vitrine_bijoux', x + 6.3, y + 8.3); pose('lieu_vitrine_bijoux', x + 8.6, y + 8.3); pose('lieu_vitrine_bijoux', x + 7.5, y + 6)
    pose('lieu_presentoir_tech', x + 11.4, y + 8.3); pose('lieu_presentoir_tech', x + 13.7, y + 8.3); pose('lieu_presentoir_tech', x + 12.5, y + 6)
    pose('lieu_mur_chaussures', x + 16.8, y + 8.4); pose('lieu_portant', x + 18.9, y + 6.4, -90); pose('lieu_casiers', x + 16.4, y + 5.9, 180)
    pose('lieu_kiosque_glacier', x + 3, y + 1.8); pose('lieu_kiosque_cafe', x + 9, y + 1.8); pose('lieu_kiosque_fleurs', x + 15, y + 1.8)
    pose('imm_grande_plante', x + 12, y + 2)


def sport(x, y):
    salle(x, y, 11, 8, 'bois_clair', 'bleu_fonce')
    pose('lieu_ring', x + 7.8, y + 3.3)
    for i in range(3):
        pose('lieu_tapis_course', x + 1.0 + i * 1.3, y + 6.8)
    pose('lieu_casiers', x + 6.4, y + 7.4); pose('lieu_casiers', x + 8.4, y + 7.4)
    pose('banc_muscu', x + 1.2, y + 3); pose('banc_muscu', x + 3, y + 3)
    pose('lieu_accueil', x + 2, y + .8)


def hopital_banque(x, y):
    salle(x, y, 9, 8, 'blanc_sale', 'petrole')
    for i in range(3):
        pose('lieu_brancard', x + 1.2 + i * 2, y + 6.8)
    pose('lieu_accueil', x + 3.4, y + 3)
    pass
    x += 10.5
    salle(x, y, 9, 8, 'pierre', 'bois_fonce')
    pose('lieu_guichet', x + 2, y + 4.6); pose('lieu_guichet', x + 5, y + 4.6)
    bouge('lieu_porte_coffre', 'porte', x + 7.6, y + 7.4, 0, 70)
    pose('bureau_bois', x + 3, y + 7)
    pose('imm_grande_plante', x + .8, y + .9)


def restaurant(x, y):
    salle(x, y, 11, 8, 'bois', 'rouge_fonce')
    for i in range(3):
        for j in range(2):
            pose('lieu_table_resto', x + 2 + i * 3.3, y + 1.4 + j * 2.5, 45 * ((i + j) % 2))
    pose('lieu_fourneau', x + 3, y + 7.4); pose('lieu_fourneau', x + 6, y + 7.4)
    pose('imm_bar', x + 9.8, y + 6.6, 0)


LIEUX = {'supermarche': (supermarche, 11, 9), 'galerie': (galerie, 20, 9), 'nuit': (boite_de_nuit, 9, 9), 'sport': (sport, 11, 8), 'restaurant': (restaurant, 11, 8), 'services': (hopital_banque, 19.5, 8), 'salon': (salon, 13, 9)}
if 'objets' in choix or 'dos' in choix:
    if 'dos' in choix:
        P.pose = lambda nom, x, y: pose(nom, x, y, 180)
    debut()
    rangees(OBJETS, 6.6, 42)
    P.pose = pose
    rendre('dos-lieux.jpg' if 'dos' in choix else 'objets-lieux.jpg', 42, 16.6, (0, 0, .5))
if 'lieux' in choix:
    for nom, (f, l, p) in LIEUX.items():
        debut()
        f(-l / 2, -p / 2)
        w = (l + p) * .7071 + .8
        rendre(f'lieu-{nom}.jpg', w, w * .766 + 2.0, (0, 0, .9))
if 'kiosques' in choix:
    debut()
    boite(-9, 9, -3, 3, -.02, 0, 'pierre')
    for i, n in enumerate(('glacier', 'cafe', 'fleurs')):
        pose('lieu_kiosque_' + n, -4.4 + i * 4.4, 0)
    rendre('kiosques.jpg', 13.5, 11, (0, 0, .8))
    debut()
    salle(-3, -2.2, 6, 4.4, 'pierre', 'bois_fonce')
    pose('imm_banc_hall', 0, 1.7)
    pose('imm_table_basse', 0, .55)
    pose('imm_table_basse', 0, -1.2, 180)
    pose('fauteuil', -1.5, .5, 90)
    pose('fauteuil', 1.5, .5, -90)
    rendre('table.jpg', 7, 6, (0, 0, .4))
