"""Décor de jardin et de parking partagé par tous les quartiers. Les huit agents s'en servent sans le refaire ni le modifier."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _quartier import Quartier  # noqa: E402

q = Quartier('commun')
A = q.accessoire
# Bout à bout, le long de x
A('haie_basse', (2, 1, .6), 'basse', pieces=[('haie', -1, 0, 1, 0, .98, .6)], graine=3, note='Haie taillée, bout à bout le long de X.')
A('haie_haute', (2, 2, .8), 'haute', pieces=[('haie', -1, 0, 1, 0, 1.98, .8)], graine=4, note='Haie haute, bout à bout le long de X.')
A('cloture_bois', (2, 1.2, .12), 'basse', pieces=[('cloture', -1, 0, 1, 0, 1.2)], note='Lattes pointues, bout à bout le long de X. `cloture` est l’ancienne, abîmée.')
A('palissade', (2, 1.8, .12), 'haute', pieces=[('cloture', -1, 0, 1, 0, 1.8, 'bois', 0, .3, True)], note='Palissade pleine, bout à bout le long de X.')
A('grillage', (2, 2, .08), 'aucune', pieces=[('grillage', -1, 0, 1, 0, 2)], cases=(2, 1), note='Grillage, bout à bout le long de X. On voit et on tire à travers, mais il arrête la marche si les données le disent.')
A('muret_pierre', (2, .9, .45), 'basse', pieces=[('muret_', -1, 0, 1, 0, .8, .35)], graine=5, note='Muret couvert de dalles, bout à bout le long de X.')
A('portail', (4.4, 1.95, .55), 'haute', pieces=[('portail', 0, 0, 3.4, 1.7)], note='Grille à deux vantaux entre deux piliers, fermée.')
# Jardin
A('piscine', (8.4, .7, 4.4), 'basse', pieces=[('piscine', 0, 0)], graine=2, note='Bassin et margelle. On ne marche pas dedans.')
A('barbecue', (1, 2, .75), 'basse', pieces=[('barbecue', 0, 0)], note='Barbecue en briques, face vers +Z.')
A('boite_lettres_jardin', (.35, 1.3, .5), 'aucune', pieces=[('boite_lettres', 0, 0)], note='Boîte aux lettres sur pied, face vers +Z.')
A('niche', (1.5, 1.3, 1.65), 'basse', pieces=[('niche', 0, .1)], note='Niche et gamelle, entrée vers +Z.')
A('trampoline', (2.8, .65, 2.8), 'basse', pieces=[('trampoline', 0, 0)], note='Trampoline rond.')
A('table_jardin', (1.7, 2.4, 2.2), 'basse', pieces=[('table_jardin', 0, 0)], note='Table, quatre chaises, parasol fermé.')
A('arroseur', (.6, .35, .07), 'aucune', pieces=[('arroseur', 0, 0)], note='Arroseur. Le jet se dessine par le rendu.')
A('abri_jardin', (3, 2.75, 2.65), 'haute', pieces=[('abri', 0, 0)], note='Cabanon de bois, porte vers +Z.')
A('cypres', (1.3, 5, 1.3), 'haute', pieces=[('cypres', 0, 0)], cases=(1, 1), note='Cyprès, haut et étroit.')
A('arbuste', (1.4, 2, 1.4), 'aucune', pieces=[('arbuste', 0, 0)], cases=(1, 1), note='Arbuste rond.')
# Parking et parvis
A('chariots', (1.2, 1.15, 2.6), 'basse', pieces=[('chariots', 0, -.8, 5, 0)], note='File de caddies sous son arceau.')
A('arceaux_velos', (2.4, .85, 1.6), 'basse', pieces=[('velos', -1.15, -.35, 4, 0)], graine=8, note='Arceaux et vélos.')
A('candelabre_parvis', (.5, 3.4, .5), 'aucune', pieces=[('candelabre', 0, 0, 3.3)], cases=(1, 1), noeuds={'lumiere': (0, 0, 3.0)}, note='Lampadaire bas de parvis ou d’allée, `lumiere` au milieu de la lanterne.', attache=['lumiere'])
A('totem_zone', (1.7, 6, .4), 'haute', pieces=[('totem', 0, 0)], note='Totem lumineux de zone commerciale, deux faces.')

if __name__ == '__main__':
    q.fabriquer()
