# Assets

Source unique des identifiants, dimensions et budgets : `src/data/assets.json` (lu par le jeu, par les scripts Blender et par la compression). Les tableaux ci-dessous en sont la copie lisible.

## Règles
- 1 unité = 1 m. Origine au sol, au centre de l'emprise. Avant vers -Y dans Blender = +Z dans Three.js. Exceptions notées : armes et molotov.
- Tailles données dans le repère Three.js : x largeur, y hauteur, z profondeur. Dans Blender : (x, z, y).
- Deux matériaux seulement, créés par `clan.paint` : `palette` et `neon` (émissif). Même texture `public/models/palette.png` (8 × 8 couleurs), mêmes UV. Les couleurs ont un nom dans `tools/blender/lib/palette.json`. Les personnages gardent leurs couleurs de sommets.
- La texture n'est pas dans les `.glb`. Le rendu remplace les matériaux selon leur nom. Réglages de la texture : `flipY = false`, sRGB, filtre `Nearest`, sans mipmaps.
- Les `.glb` sont compressés en meshopt : `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`. Les positions restent en mètres, sans échelle cachée.
- Un modèle qui dépasse son budget, sa taille, ou à qui il manque un nœud obligatoire est refusé.
- Un modèle qui descend sous le sol a un champ `base` (hauteur de son point le plus bas) : `quai`, `bateau`.
- Un nœud obligatoire est un vide (`clan.empty`), sauf `toit`, `porte`, `porte_arriere`, `portiere`, `couvercle`, `roue_*` et `pattes_*`, qui sont des maillages séparés (`clan.join(nom, [...], origin=charnière)`).
- Marques, enseignes et logos inventés.

## Chaîne
```
npm run asset -- tools/blender/<dossier>/<script>.py   # Blender -> assets-raw/ -> public/models/ + manifeste
npm run asset -- --remove <id>
npm run assets                                         # palette + tous les scripts (sauf ceux qui commencent par _)
```
- Mode d'emploi des aides en tête de `tools/blender/lib/clan.py`. Aperçu de chaque modèle : `assets-raw/<dossier>/apercus/<id>.png`.
- Plusieurs agents peuvent lancer la commande en même temps. Ne modifiez jamais `manifest.json` à la main.
- `manifest.json` : `{ version, assets: { <id>: { file, category, tris, bytes, min, max, animations } } }`, `file` relatif à `public/models/`, `min`/`max` en mètres dans Three.js. Un id absent = modèle pas encore fait : boîte de la taille prévue.
- Personnages fournis : `clan.publish_existing(id, source)` les reprend sans passer par Blender, donc sans abîmer le squelette.

## Fiche de style des bâtiments
Relevée sur les anciens modèles, vérifiée dans le jeu à côté d'eux : `docs/art/grande-carte/vague4/` (`existant.jpg`, `style-jour.jpg`, `style-nuit.jpg`). La boîte de pièces applique déjà ces mesures.

| Sujet | Règle |
|---|---|
| Emprise | celle du volume gris remplacé, au mètre. Dalle de 5 cm sur toute l'emprise, murs en retrait de 0,5 à 1,2 m : rien ne touche le voisin. Hauteur à 10 % près |
| Étages | rez-de-chaussée 2,75 à 3 m (maison), 3,4 à 4,4 (immeuble, commerce), 5,2 (tour). Étages 2,6 à 2,9 m, 3,1 à 3,2 en bureaux |
| Ouvertures | fenêtre 1,2 × 1,4 à 1,8 m tous les 2,2 à 2,7 m, appui à 0,45-0,85 m. Porte de maison 1,05 × 2,15, d'immeuble 1,6 × 2,75, de garage 2,5 × 2,15. Retrait 12 à 14 cm |
| Bords | encadrement clair de 8 à 12 cm, en saillie de 7 cm. Bandeau d'étage 18 cm, corniche 32 cm, couvertine 8 cm. Soubassement 45 à 55 cm, plus sombre que le mur |
| Couleurs | trois par façade : mur, encadrement clair, un accent (volets, store, porte). Couleurs sourdes : l'éclairage du jeu les réchauffe beaucoup, un ton moyen dans l'aperçu Blender devient vif en plein jour. Jamais de blanc pur ni de noir sur une grande face |
| Usure | 2 à 4 taches ou briques à nu par mur dans les quartiers simples, 0 à 1 aux Cèdres, à la Corniche et aux Affaires. Tags : Banlieue seulement |
| Nuit | une fenêtre sur cinq allumée en `fenetre_chaude`, une sur vingt en froid. **Un seul** néon par bâtiment, sur la façade avant ; aucun sur une maison |
| Toits | toujours vus : jamais nus. Souche, antenne, fenêtre de toit sur une pente ; climatiseur, local technique, flaque, jardin sur une terrasse. Au plus un toit plat sombre sur cinq : tuiles aux Lilas, à la Vieille Ville et à la campagne, zinc clair, terrasse plantée ou en bois, verrière ailleurs |
| Tuiles | 8 rangs en marches de 7 cm, 3 tuiles sur 10 d'un autre ton, débord 40 cm, pente 35 à 45° |
| Quatre faces | on tourne autour : porte de service, descente d'eau et quelques fenêtres à l'arrière. Pas de mur aveugle sur plus d'un côté |
| Étages ouverts (vague 5) | une vraie porte (`H`, `Q`, `P`) sur `avant` au rez-de-chaussée, même rythme de fenêtres à chaque étage |

Teintes ajoutées (`tools/blender/lib/teintes.json`) : `tuile_claire`, `tuile_moyenne`, `tuile_rose`, `ocre`, `creme`, `crepi_rose`, `sauge`, `volet_bleu`, `zinc`, `verre_bleu`, `verre_ciel`, `gazon`, `eau`. Murs et toits permis par quartier : `PALETTES` dans `tools/blender/ville/_quartier.py` ; un mur hors palette est refusé.

## Quartiers : mode d'emploi
Un fichier par quartier, `tools/blender/ville/quartiers/<quartier>.py`, et personne d'autre n'y écrit. Pièces en images : `pieces-facades.jpg` et `pieces-toits-et-sol.jpg` dans `docs/art/grande-carte/vague4/`. Accessoires communs déjà faits : `quartiers/commun.py`.
```python
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from _quartier import Quartier

q = Quartier('zone')
q.batiment(
    'zone_commerce_a', remplace='bloc_commerce', graine=3, sol='trottoir', note='Magasin de meubles, auvent, réserve à quai.',
    volumes=[dict(plan=(-6.9, -4.6, 6.9, 5.6), rez=4.1, etages=1, mur='blanc_sale', socle='beton', attique=.6, usure=2,
                  facades=dict(avant='V2 v V2 V2', droite='. E .', gauche='. S', arriere='C2 . S'), style=dict(tour='zinc'),
                  toit=('terrasse', dict(creux=.5, sol='zinc')),
                  sur=dict(avant=[('enseigne', 2, 9, 3.35, 'MOBILO', .8, 'rouge_fonce', 'blanc', True)]),
                  dessus=[('clim', (3, 2, 0), 0), ('technique', -3, 2, 0, 3, 2, 1), ('flaque', 0, -1, .8, 0)])],
    pieces=[('bac', -6, -5.4, 1.8, .6, .05), ('poubelle', (6.6, -5.3, .05), 8)])
q.variante('zone_commerce_b', 'zone_commerce_a', graine=8, echange={'blanc_sale': 'volet_bleu', 'rouge_fonce': 'petrole'})
if __name__ == '__main__':
    q.fabriquer()
```
```
node tools/blender/quartier.mjs zone [ids]         # Blender, compression, fragments/zone.json. 3 s par bâtiment
node tools/blender/quartier.mjs --pose zone        # quel modèle pour chaque volume gris, sans voisins jumeaux
node tools/blender/planche-jeu.mjs --quartier=zone --sortie=captures/zone "nom=nuit x=-215 z=-60 vue=70 h=23 temps=pluie"
node tools/blender/quartier.mjs --retire zone <ids>
node tools/blender/quartier.mjs --fusion [--essai] # session principale : fragments -> assets.json et manifest.json
```
- **Repère** : celui de Blender, façade avant vers -Y, `plan` = (x0, y0, x1, y1). Dans `pieces`, z part du sol ; dans `dessus`, du toit ; dans `sur`, x part du bord gauche du mur vu de la rue.
- **Façade** : une chaîne par étage en partant du bas, la dernière se répète ; de gauche à droite vu de dehors. `V2` = deux parts de large, `f*3` = trois fois, `.` = rien. Côtés : `avant droite arriere gauche autres`, et `avd avg ard arg` pour les coins coupés (`coins`).
- **Lettres** : fenêtres `f` normale `d` large `o` petite `a` cintrée `O` ronde `F` porte-fenêtre `T` baie `N` atelier `w` bow-window ; balcons `b` barreaux `B` plein `l` loggia ; portes `P` maison `H` immeuble `S` service `G` garage `C` quai ; commerces `V` vitrine `v` porte `R` rideau `A` arcade `Q` arcade et porte ; bureaux `L` mur-rideau `h` hall `D` tambour ; `U` escalier vitré `E` grille.
- **Toits** (`toit=(genre, options)`) : `terrasse` (sol gravier, beton, bois, gazon, zinc, dalles, bitume), `deux_pans`, `quatre_pans`, `mansarde`, `monopente`, `sheds`, `berceau` (`verre=True` : verrière) ; matière tuiles, ardoises, zinc ou tole.
- **Autres pièces** : toute méthode de `_boite.py`, écrite `('nom', arguments, {options})`. Trois recettes à copier : `lilas.py`, `vieille.py`, `affaires.py`.
- **Variantes** : `echange` change des couleurs partout, y compris l'encre d'une enseigne ; `miroir=True` retourne le plan, sans enseigne écrite. Le jeu ne recolore pas : chaque variante est un fichier.
- **Refus** : plus de 3 000 triangles (`repere=True` : 6 000), emprise dépassée ou trop petite, base ailleurs qu'à 0. Le détail par pièce s'affiche. Pour alléger : moins de volets `f`, `style_arriere=dict(eco=True)` dans `facades` pour un mur peu vu, moins de `dessus`.
- **De loin** : `<id>_loin` est tiré de la même recette (150 triangles, 300 pour un repère). Rien à écrire.
- **Identifiants** : `<quartier>_<type>_<lettre>` ; `cote_` sert aux deux côtes. L'emprise des volumes gris prime sur le tableau « À faire pour la grande ville ».

## Quartiers : budget
4,9 Mo en tout, accessoires communs compris. Modèles = formes et variantes ensemble. Un bâtiment pèse environ 21 octets par triangle, plus 6 Ko pour sa version de loin.

| Quartier | Volumes gris | Modèles conseillés | Poids max |
|---|---|---:|---:|
| lilas | 18 maisons, 8 immeubles, 2 commerces, 1 barre | 11 | 400 Ko |
| cedres | 12 villas, 9 maisons | 9 | 380 Ko |
| terrasses | 15 maisons, 4 barres, 4 immeubles, 1 commerce | 10 | 420 Ko |
| corniche | 12 villas, 3 immeubles, 2 hôtels, 1 commerce | 10 | 480 Ko |
| affaires | 9 commerces, 6 tours, 4 bureaux | 11 | 560 Ko |
| fonderies | 5 maisons, 2 cheminées | 4 | 130 Ko |
| vieille | 87 maisons de ville, 12 immeubles, 6 commerces, 1 monument | 20 | 800 Ko |
| zone | 8 commerces | 4 | 140 Ko |
| campagne | 16 fermes, 13 maisons | 9 | 320 Ko |
| peripherie | 9 maisons, 8 hangars, 8 commerces | 9 | 320 Ko |
| bois | 10 cabanes, 2 maisons, 1 ferme | 6 | 160 Ko |
| cote (est et ouest) | 16 cabanes, 7 maisons, 1 phare | 8 | 230 Ko |
| ancienne | 13 maisons de ville, 11 maisons, 4 immeubles, 3 commerces | 13 | 460 Ko |

Triangles à viser : maison 1 300, maison de ville **1 200** (une centaine à l'écran), commerce 1 000, villa 2 000, immeuble et tour 2 900.

## À faire pour la V2
Formes, couleurs, enseignes et détails de chaque modèle : `docs/art/v2/DIRECTION-V2.md`. Dimensions, nœuds et budgets : ce document prime. Même niveau de détail que la V1 : regarder les aperçus de `assets-raw/<dossier>/apercus/` avant de commencer. Tout modèle absent est remplacé par une boîte : livrer les premiers de chaque liste d'abord.

| Agent | Ordre de livraison |
|---|---|
| `blender-ville` | 1. `avenue_*`, `croisement_*`, `*_bout`, `dalle_*`, `quai`, `feu_tricolore`, `projecteur`, `relais` 2. `conteneur_*`, `entrepot`, `hangar`, `grue`, `bureau_port`, `bateau` 3. `tour_*`, `immeuble_c`, `casino`, `bijouterie`, `boutique_*` 4. `preteur`, `entrepot_business`, `salle_jeux` 5. accessoires |
| `blender-objets` | 1. `voiture_a`, `voiture_b`, `voiture_police` repris avec roues, portière et sièges 2. `voiture_c`, `taxi`, `voiture_luxe`, `fourgon_blinde`, `camion`, `bus`, `fourgon_intervention` 3. armes, `bouclier`, `fumigene` 4. mobilier et accessoires, `chien` en dernier |
| `blender-personnages` | 1. les 5 nouveaux passants 2. Dockers, Famille, intervention, convoyeur 3. clips `sit`, `phone`, `film`, `hands_up`, `talk`, `smoke`, `shield_walk` 4. `foule_*`, seulement si `dev-rendu` les demande |

- **Véhicules** : garder l'emprise `cells`, les phares à l'avant (+Z). Les 4 roues ont le même rayon sur un modèle : le rendu le lit dans les nœuds. Roues au sol à y=0, sans rien d'autre qui touche le sol. Sièges d'un fourgon : 2 devant, 4 derrière.
- **Couleurs de voiture** : la carrosserie peinte des modèles `voiture_a`, `voiture_b`, `voiture_c` garde une seule couleur de palette par modèle (celle d'aujourd'hui pour `voiture_a` et `voiture_b`, `petrole` pour `voiture_c`), réservée à la tôle : le rendu la remplace pour varier (`Vehicle.tint`).
- **Foule** : `dev-rendu` allège lui-même les passants au chargement. Les `foule_*` ne servent que si ce résultat est laid. 1 200 triangles au plus, 120 à l'écran. Réduire à partir du modèle complet dans Blender en gardant les poids du squelette ; contrôler qu'une marche ne déchire pas le maillage.
- **Recoloration** : couleurs de sommets seulement, par matière d'origine. Équipe et chefs doivent se distinguer de loin.
- Poids total visé pour la V2 : 12 Mo de modèles au plus (5,2 Mo en V1). Personnages : 250 Ko au plus, foule : 60 Ko au plus.

## À faire pour la V3
Rien n'est à refaire. Les 14 modules de pièces sont assemblés par le code (`src/data/homes.json`) : murs et sols sont dessinés par le rendu, il n'y a **pas** de modèle de pièce. Un meuble marqué « dos vers -Z » a sa face vers +Z. Les suffixes `_a` et `_b` couvrent les quatre niveaux (`_a` modeste et moyen, `_b` aisé et luxe).

| Agent | Ordre de livraison |
|---|---|
| `blender-interieurs` | 1. `canape_*`, `lit_double_*`, `armoire_*`, `commode_*`, `cuisine_*`, `refrigerateur`, `salle_eau_a`, `baignoire`, `porte_interieure` 2. `meuble_tv_*`, `table_repas_*`, `bureau_bois`, `bibliotheque`, `lave_linge`, `fauteuil`, `vitrine_art` 3. le reste |
| `blender-objets` | 1. `voiture_sport`, `voiture_tout_terrain` 2. `sac_dos`, `masque` 3. `outil_*`, `trousse_crochets` |
| `blender-ville` | `villa`, `panneau_a_vendre` |
| `blender-personnages` | `joueur_ville`, puis `joueur_sombre`, `joueur_costume`. En attendant : `homme_main_1` à `3`. À la livraison, demander à `equilibrage` de changer `outfits[].model` et `model` dans `player.json` |

- Réutilisés sans changement : `lit`, `etabli`, `bureau_chef`, `classeur`, `coffre_fort`, `comptoir`, `rayon`, `armoire_outils`, `caisse_butin`, `sac_butin` (sac simple). Voitures à vendre : `voiture_a`, `voiture_b`, `voiture_c`, `voiture_luxe` et les deux nouvelles.
- Poids : 9,1 Mo de modèles aujourd'hui. 1,5 Mo au plus pour la V3, dont 15 Ko par meuble, 80 Ko par voiture, 250 Ko par personnage. Le premier chargement reste sous 20 Mo.

## À faire pour la V4
Aucun bâtiment, donc rien pour `blender-ville`. Commissariat, tribunal et prison sont des pièces assemblées par le code (`world.civicLayout`) : murs, sols et portes sont dessinés par le rendu, seuls les meubles se modélisent. Dimensions, budgets et nœuds : listes plus bas.

| Agent | Ordre de livraison |
|---|---|
| `blender-interieurs` | 1. prison : `grille_cellule`, `porte_grille`, `lit_superpose`, `sanitaire_cellule`, `table_refectoire`, `telephone_mural`, `poste_controle` 2. tribunal : `tribune_juge`, `barre_temoin`, `banc_public`, `table_avocat` 3. commissariat : `comptoir_accueil`, `bureau_police`, `tableau_enquete`, `table_interrogatoire`, `banc_garde` 4. `vitre_parloir`, `banc_muscu`, `etabli_prison`, `casier_prison` |
| `blender-objets` | 1. `ambulance`, puis `brancard`, `corps_couvert`, `ruban_police`, `piquet_ruban` 2. `fleurs`, `scelle_porte`, `boite_lettres`, `verre_brise`, `douille` 3. `depanneuse`, `camion_pompiers` 4. `repere_indice`, `mallette_technique`, `avis_recherche` |
| `blender-personnages` | 1. `secouriste_1`, `inspecteur_1` 2. `gardien_1`, `detenu_1`, `detenu_2` 3. `technicien_1`, `avocat_1`, `pompier_1` |

- **Modèle absent** : un meuble, un véhicule ou un objet devient une boîte à ses dimensions, le jeu ne plante pas. Un personnage absent serait invisible : `enemies.json` garde donc un modèle existant. À la livraison, demander à `equilibrage` de changer `models` dans `enemies.json` : `secouriste` -> `secouriste_1`, et ainsi de suite, `detenu` -> `detenu_1` et `detenu_2`.
- **Réutilisés** : `lit`, `classeur`, `bureau_chef`, `voiture_police`, `camionnette`. La voiture emportée par la dépanneuse est la voiture du jeu, posée sur `plateau`.
- Sobre : ni sang visible sur les modèles, ni croix ou insigne réel, ni texte lisible.
- **Poids** : 1,5 Mo au plus pour la V4, dont 15 Ko par meuble, 80 Ko par véhicule, 250 Ko par personnage. Meubles et personnages de prison se chargent à l'entrée du lieu, pas au départ.

## À faire pour la grande ville
Prévu, **pas encore dans `assets.json`** : l'ajouter au moment de modéliser, avec ces dimensions. D'ici là, un bloc gris ou le modèle actuel le plus proche. Dimensions en mètres : largeur × hauteur × profondeur, façade vers +Z.

- Largeur et profondeur entières. Un immeuble où l'on entre fait 12 m de côté au moins : sa nappe d'étage prend son emprise exacte (`docs/grande-carte/ETAT-FONDATIONS.md`, 6.7). **Une fois joué, il ne change plus d'emprise.**
- Un modèle peut être tourné à n'importe quel angle : finir les quatre faces, pas de détail qui suppose un voisin collé.
- Un bâtiment a une version simple `<id>_loin`, 150 triangles au plus. Les repères aussi, 300 au plus.
- Chaussées, trottoirs, tabliers et parapets sont dessinés par le jeu à partir des données : pas de modèle de route.
- Poids : 5 Mo au plus pour l'ensemble, chargés par quartier. Le premier chargement reste sous 20 Mo (11,6 aujourd'hui).

**Immeubles et maisons (agent `blender-ville`)**

| Identifiant | Dimensions | Triangles | Notes |
|---|---|---:|---|
| immeuble_terrasse_a, _b | 24 × 27 × 12 | 3 000 | barre des Terrasses, 9 étages, balcons ; hall au milieu d'un long côté ; étages : 4 portes |
| immeuble_terrasse_c | 16 × 36 × 16 | 3 000 | tour des Terrasses, 12 étages |
| immeuble_ancien_a, _b, _c | 12 × 15 × 12 | 3 000 | Vieille Ville, 4 étages, arcade au rez-de-chaussée, toit à pans |
| immeuble_ancien_angle | 12 × 15 × 12 | 3 000 | le même, coin coupé, pour les places rondes |
| immeuble_corniche_a, _b | 16 × 18 × 14 | 3 000 | hôtel et logements du bord de mer, terrasses arrondies |
| tour_affaires_a, _b, _c | 20 × 45 × 20 | 3 000 | verre, socle ouvert de 5 m |
| pavillon_a à pavillon_d | 10 × 6 × 9 | 3 000 | Lilas, 4 toits différents, garage attenant sur _b et _d |
| villa_cedres_a, _b, _c | 18 × 8 × 14 | 3 000 | Cèdres, terrasse et piscine à part |
| maison_vigneron, ferme | 14 × 7 × 10 | 3 000 | campagne |
| usine_a, usine_b | 30 × 12 × 20 | 3 000 | Fonderies, toit en dents de scie |
| entrepot_fret | 36 × 9 × 18 | 3 000 | Fonderies, quais de chargement sur +Z |
| grande_surface_a, _b | 36 × 8 × 24 | 3 000 | zone commerciale |
| galerie_terrasses | 60 × 9 × 40 | 6 000 | centre commercial, toit séparé (`toit`), allée centrale vide |
| restaurant_volant | 12 × 5 × 10 | 3 000 | guichet sur +X |
| salon_auto | 24 × 7 × 18 | 3 000 | vitrine sur +Z, intérieur vide, toit séparé |
| station_service | 18 × 6 × 14 | 3 000 | auvent et boutique |
| station_lavage | 12 × 5 × 8 | 1 500 | tunnel ouvert de 4,5 m |
| motel | 30 × 6 × 9 | 3 000 | campagne, portes sur +Z |
| mairie, cinema, gare_fret, caserne, stade_tribune | 24 × 12 × 16 | 3 000 | façades seules |

**Grands repères (agent `blender-ville`)**

| Identifiant | Dimensions | Triangles | Notes |
|---|---|---:|---|
| chateau_eau | 12 × 34 × 12 | 6 000 | Terrasses, peint |
| kiosque | 8 × 6 × 8 | 2 000 | Lilas |
| cheminees_fonderie | 16 × 48 × 8 | 4 000 | deux cheminées, `fumee_1`, `fumee_2` |
| grande_roue | 30 × 34 × 8 | 6 000 | Corniche, `roue` séparée |
| manoir | 28 × 14 × 18 | 6 000 | Cèdres |
| tour_sommet | 24 × 80 × 24 | 6 000 | Affaires, la plus haute |
| cathedrale | 30 × 42 × 52 | 6 000 | Vieille Ville |
| silo | 10 × 26 × 10 | 2 500 | campagne |

**Routes et ponts (agent `blender-ville`)**

| Identifiant | Dimensions | Triangles | Notes |
|---|---|---:|---|
| pont_pile | 2 × 5 × 2 | 300 | pile sous un tablier, dessus à 4,6 m |
| pont_riviere_garde | 4 × 1,1 × 0,3 | 150 | garde-corps répété |
| glissiere | 4 × 0,8 × 0,3 | 120 | répétée, courbe par segments |
| mur_antibruit | 4 × 3 × 0,3 | 120 |  |
| portique_autoroute | 16 × 7,5 × 1 | 700 | `panneau_1`, `panneau_2` : texte posé par le jeu |
| panneau_sortie, panneau_rue | 2 × 3 × 0,2 et 1 × 2,6 × 0,1 | 150 | texte posé par le jeu |
| peage | 24 × 7 × 6 | 2 500 | 3 barrières fermées |
| tunnel_entree | 18 × 9 × 6 | 1 500 | bouche noire |
| candelabre_autoroute | 0,4 × 12 × 4 | 250 | `lampe` |
| cone, barriere_travaux | 0,4 × 0,7 × 0,4 et 2 × 1 × 0,5 | 80 |  |

**Bord de mer et ports (agent `blender-ville`)**

| Identifiant | Dimensions | Triangles | Notes |
|---|---|---:|---|
| quai_pierre, digue, ponton | 4 × 2 × 4, 4 × 3 × 4, 4 × 1 × 2 | 200 | répétés ; champ `base` négatif |
| cargo | 60 × 18 × 12 | 4 000 | `base` négatif |
| grue_portique | 20 × 28 × 12 | 3 000 |  |
| voilier, yacht | 10 × 14 × 3,5 et 18 × 7 × 5 | 1 500 | `base` négatif |
| parasol, transat, cabine_plage | 2,4 × 2,4 × 2,4 | 200 |  |
| rocher_a, _b, _c | 3 × 1,5 × 2 | 150 |  |

**Décor répété (agent `blender-objets`)**

| Identifiant | Dimensions | Triangles | Notes |
|---|---|---:|---|
| haie_basse, haie_haute | 2 × 1 × 0,6 et 2 × 2 × 0,8 | 120 | se touchent bout à bout |
| cloture_bois, grillage, muret_pierre, portail | 2 × 1,2 × 0,1 ; 2 × 2 × 0,1 ; 2 × 0,9 × 0,4 ; 4 × 2 × 0,2 | 150 |  |
| sapin, pin_parasol, cypres, peuplier, buisson | 3 × 7 × 3 | 400 |  |
| palmier | 4 × 8 × 4 | 400 | Corniche |
| champ_ble, champ_labour, vigne | 10 × 0,8 × 10 | 400 | se répète dans les deux sens |
| botte_paille, tracteur | 1,5 × 1,5 × 1,5 et 4 × 3 × 2 | 150 et 2 000 |  |
| piscine, barbecue, arroseur, niche, trampoline | 8 × 0,2 × 4 pour la piscine, 1,2 m ailleurs | 300 | jardins |
| table_terrasse, etal_marche, store | 2 × 2,4 × 2 | 300 | Vieille Ville |
| terrain_basket | 16 × 4 × 28 | 1 200 | Terrasses, sol compris |
| wagon, wagon_citerne, rail | 12 × 4 × 3 ; 12 × 4 × 3 ; 4 × 0,2 × 2 | 900, 900, 80 | Fonderies |
| epave_a, epave_b | 4,4 × 1,2 × 2 | 600 | casse |
| conteneur_pile | 6 × 7,8 × 2,4 | 300 | 3 conteneurs empilés |
| borne_essence, borne_peage | 1 × 2 × 0,6 | 200 |  |

**Véhicules (agent `blender-objets`)**

| Identifiant | Dimensions | Triangles | Notes |
|---|---|---:|---|
| voiture_grande_berline, voiture_cabriolet, voiture_grand_4x4, voiture_course | 2 × 1,5 × 5 au plus | 2 000 | Salon ; mêmes nœuds que `voiture_sport` |
| camion_semi | 2,5 × 4 × 14 | 2 000 | Fonderies et autoroute. **Plus long que le bus** : `check-streets` ne le contrôle pas, le garder sur les grandes routes |

**Hall et palier (agent `blender-interieurs`)**

| Identifiant | Dimensions | Triangles | Notes |
|---|---|---:|---|
| boites_lettres_hall | 2 × 1,4 × 0,3 | 300 | dos vers -Z |
| cabine_ascenseur | 2 × 2,4 × 2 | 400 | remplace la boîte dessinée par le code ; `porte_1`, `porte_2` |
| escalier_immeuble | 2 × 2,4 × 2 | 400 | monte vers le mur ; remplace la boîte |
| comptoir_gardien | 2 × 1,1 × 1 | 400 |  |
| porte_palier | 1 × 2,1 × 0,1 | 150 | fermée |

## Animations
Clips du pack : table de correspondance dans `assets-src/personnages/LISEZMOI.md`. Les noms d'origine sont gardés dans `animations_m` et `animations_f`. Les clips à créer s'appellent exactement `crouch` (boucle), `reload` (une fois), `carry` (marche en portant un homme, boucle), sur les os d'origine.

## Plan de la Banlieue
94 × 90 cases. Code : `src/core/world/map.ts`. Chevauchements et accès vérifiés.

| Bande | Cases |
|---|---|
| x | 0-40 parcelles, 40-43 trottoir, 43-51 route, 51-54 trottoir, 54-94 parcelles |
| z | 0-12 rangée A, 12-26 rue des Acacias, 26-38 B, 38-52 rue du Moulin, 52-64 C, 64-78 rue de la Gare, 78-90 D |

Une rue = trottoir 3 + route 8 + trottoir 3. Façades de A, B et C vers le sud (rot 0), de D vers le nord (rot 2). Coin nord-ouest (x, z) de chaque bâtiment :

| Rangée | Ouest | Est |
|---|---|---|
| A | planque (0, 0), maison_a (19, 4), maison_b (29, 4) | immeuble_a (54, 0), terrain à business (69, 2), immeuble_a (82, 0) |
| B | immeuble_b (0, 26), terrain (17, 28), maison_b (30, 30) | epicerie (57, 28), immeuble_a (82, 26) |
| C | maison_a (1, 56), maison_a (12, 56), maison_b (23, 56) | immeuble_b (54, 52), terrain (70, 54), maison_b (84, 56) |
| D | immeuble_a (0, 78), maison_a (15, 78), maison_b (26, 78) | immeuble_b (54, 78), maison_a (71, 78), immeuble_a (82, 78) |

Terrain à business : `local_vide`, remplacé par `garage` ou `bar` (même emprise, 12 × 10).
Cases locales d'un bâtiment : comptées depuis son coin arrière gauche (-x, -z dans Three.js), à partir de 0.

## Plan du Port et du Centre-ville
240 × 190 cases en tout, dans `docs/V2-CONSIGNES.md`, « Plan de la ville ».

## Liste des modèles
Écrite par `node tools/assets-doc.mjs`, ne pas modifier à la main.

### ville (`blender-ville`)

**Bâtiments et gros décors** (fichiers `ville/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `planque` | 16 × 12 | 16 × 5 × 12 | 3000 | mur | `toit`, `enseigne`, `piece_dortoir`, `piece_atelier`, `piece_infirmerie` | Garage miteux. Intérieur ouvert et vide : murs de 0,3 m au bord extérieur, sol à y=0. Porte de façade ouverte de 4 m au centre (cases locales 6 à 9). `toit` = objet séparé (maillage) que le rendu cache. |
| `epicerie` | 12 × 10 | 12 × 4,5 × 10 | 3000 | mur | `toit`, `enseigne`, `neon` | Épicerie de nuit. Intérieur ouvert et vide : murs de 0,3 m au bord extérieur. Vitrine en façade, porte de 2 m au centre (cases locales 5 et 6). Porte arrière de 1 m, case locale 9 du mur arrière. `toit` = objet séparé. Enseigne cyan. |
| `local_vide` | 12 × 10 | 12 × 5 × 10 | 3000 | mur | `enseigne` | Terrain à business non construit : local fermé, rideau baissé, tags. |
| `garage` | 12 × 10 | 12 × 5 × 10 | 3000 | mur | `enseigne`, `neon` | Business garage. Rideau de fer entrouvert, pneus, enseigne orange. Remplace `local_vide`. |
| `bar` | 12 × 10 | 12 × 5,5 × 10 | 3000 | mur | `enseigne`, `neon` | Business bar. Néon rose, auvent. Remplace `local_vide`. |
| `maison_a` | 8 × 8 | 8 × 6 × 8 | 3000 | mur | - | Pavillon, toit à deux pentes, une fenêtre allumée. |
| `maison_b` | 10 × 8 | 10 × 7 × 8 | 3000 | mur | - | Pavillon plus large, porche, garage fermé. |
| `immeuble_a` | 12 × 12 | 12 × 12 × 12 | 3000 | mur | - | Petit immeuble de 4 étages, balcons, quelques fenêtres allumées. |
| `immeuble_b` | 14 × 12 | 14 × 15 × 12 | 3000 | mur | - | Immeuble de 5 étages, commerce fermé au rez-de-chaussée. |
| `entrepot` | 24 × 16 | 24 × 8 × 16 | 3000 | mur | `toit`, `enseigne`, `neon` | Coup signature du Port. Intérieur ouvert et vide : murs de 0,3 m au bord extérieur, sol à y=0. Porte de façade de 4 m au centre (cases locales 10 à 13). Porte arrière de 2 m, cases locales 2 et 3 du mur arrière. `toit` = objet séparé (maillage). Tôle ondulée, numéro peint, lampe rouge au-dessus de la porte. |
| `hangar` | 20 × 14 | 20 × 9 × 14 | 3000 | mur | `enseigne` | Hangar fermé, tôle rouillée, deux portes coulissantes en façade, lanterneaux `neon_menthe` éteints sauf un. `DOCK 9` au pochoir. |
| `bureau_port` | 10 × 8 | 10 × 7 × 8 | 3000 | mur | `neon` | Capitainerie : deux étages, escalier extérieur, vitres éclairées, petit mât. |
| `conteneur_rouge` | 3 × 6 | 2,5 × 2,6 × 6 | 300 | haute | - | Conteneur maritime, long de Z, portes côté +Z. Tôle nervurée, numéro inventé. |
| `conteneur_bleu` | 3 × 6 | 2,5 × 2,6 × 6 | 300 | haute | - | Même modèle, bleu. |
| `conteneur_vert` | 3 × 6 | 2,5 × 2,6 × 6 | 300 | haute | - | Même modèle, couleur `petrole` : le vert vif est réservé à l'équipe. |
| `conteneur_pile` | 3 × 6 | 2,5 × 5,2 × 6 | 600 | mur | - | Deux conteneurs empilés, couleurs différentes, celui du haut un peu de travers. |
| `grue` | 6 × 6 | 6 × 20 × 16 | 3000 | mur | `neon` | Grue de quai sur portique. Pieds dans l'emprise 6 × 6, flèche et contrepoids au-dessus de 8 m qui peuvent dépasser en Z (flèche vers +Z, l'eau). `neon` = feu rouge au sommet. |
| `bateau` | 8 × 26 | 8 × 11 × 26 | 3000 | mur | `neon` | Petit cargo à quai, avant vers +Z. Posé dans l'eau : coque de y=-1,2 à y=2, passerelle à l'arrière, hublots éclairés, quelques conteneurs sur le pont. |
| `tour_a` | 14 × 14 | 14 × 26 × 14 | 3000 | mur | `neon` | Tour de bureaux, façade vitrée, bandes de fenêtres allumées, enseigne lumineuse verticale. Rez-de-chaussée avec hall éclairé. |
| `tour_b` | 16 × 14 | 16 × 32 × 14 | 3000 | mur | `neon` | Tour en deux volumes décalés, antenne avec feu rouge, grand panneau lumineux. |
| `immeuble_c` | 14 × 12 | 14 × 18 × 12 | 3000 | mur | `neon` | Immeuble bourgeois en pierre, 5 étages, balcons filants, commerce éclairé au rez-de-chaussée. |
| `casino` | 26 × 16 | 26 × 13 × 16 | 3000 | mur | `enseigne`, `neon` | Casino de La Famille, fermé : marquise à double rang d'ampoules `neon_or`, vitres `neon_violet`, colonnes, tapis `rouge_fonce`, enseigne LE GRAND SEPT. Or et violet, pas de rose : il est pris par le bar. |
| `bijouterie` | 14 × 10 | 14 × 5 × 10 | 3000 | mur | `toit`, `enseigne`, `neon` | Coup signature du Centre-ville. Intérieur ouvert et vide : murs de 0,3 m au bord extérieur. Vitrines en façade, porte de 2 m au centre (cases locales 6 et 7). Porte arrière de 1 m, case locale 12 du mur arrière. `toit` = objet séparé. |
| `boutique_a` | 10 × 8 | 10 × 6 × 8 | 3000 | mur | `enseigne`, `neon` | Boutique à un étage, vitrine éclairée, store rayé. Enseigne sans texte lisible : sert à plusieurs commerces. |
| `boutique_b` | 8 × 8 | 8 × 6 × 8 | 3000 | mur | `enseigne`, `neon` | Boutique étroite, vitrine d'angle, néon cyan. |
| `preteur` | 12 × 10 | 12 × 5 × 10 | 3000 | mur | `enseigne`, `neon` | Business prêteur sur gages : grilles, vitrine pleine, trois boules dorées. Remplace `local_vide`. |
| `entrepot_business` | 12 × 10 | 12 × 6 × 10 | 3000 | mur | `enseigne`, `neon` | Business entrepôt : quai de chargement, rideau large, palettes. Remplace `local_vide`. |
| `salle_jeux` | 12 × 10 | 12 × 5,5 × 10 | 3000 | mur | `enseigne`, `neon` | Business salle de jeux : façade noire, porte étroite, deux dés géants, filet `neon_violet`. Vert limité aux points des dés. Remplace `local_vide`. |
| `relais` | 8 × 6 | 8 × 4,5 × 6 | 2000 | mur | `enseigne`, `neon` | Petit local du clan : rideau de fer, porte de service, lampe verte (`neon`) allumée par le rendu quand le relais est ouvert. |
| `villa` | 14 × 12 | 14 × 8 × 12 | 3000 | mur | - | Villa de deux étages, crépi clair, colonnes, balcon, grandes baies allumées. Prend la place de `immeuble_c` à deux endroits du Centre. |
| `bloc_maison` | 10 × 9 | 10 × 6,5 × 9 | 200 | mur | - | Volume gris en attendant le vrai modèle. Maison avec son toit. |
| `bloc_villa` | 14 × 11 | 14 × 7 × 11 | 200 | mur | - | Volume gris en attendant le vrai modèle. Villa dans son jardin. |
| `bloc_ville` | 8 × 11 | 8 × 10 × 11 | 200 | mur | - | Volume gris en attendant le vrai modèle. Maison de ville, étroite et haute. |
| `bloc_immeuble` | 16 × 13 | 16 × 16 × 13 | 200 | mur | - | Volume gris en attendant le vrai modèle. Immeuble de cinq étages. |
| `bloc_barre` | 32 × 12 | 32 × 23 × 12 | 200 | mur | - | Volume gris en attendant le vrai modèle. Barre de logements. |
| `bloc_tour` | 18 × 18 | 18 × 54 × 18 | 200 | mur | - | Volume gris en attendant le vrai modèle. Tour de bureaux. |
| `bloc_bureaux` | 24 × 17 | 24 × 30 × 17 | 200 | mur | - | Volume gris en attendant le vrai modèle. Immeuble de bureaux. |
| `bloc_commerce` | 15 × 12 | 15 × 5 × 12 | 200 | mur | - | Volume gris en attendant le vrai modèle. Commerce avec réserve. |
| `bloc_hotel` | 28 × 14 | 28 × 25 × 14 | 200 | mur | - | Volume gris en attendant le vrai modèle. Hôtel du bord de mer. |
| `bloc_hangar` | 28 × 18 | 28 × 9 × 18 | 200 | mur | - | Volume gris en attendant le vrai modèle. Hangar. |
| `bloc_usine` | 36 × 22 | 36 × 14 × 22 | 200 | mur | - | Volume gris en attendant le vrai modèle. Halle d'usine. |
| `bloc_magasin` | 46 × 28 | 46 × 8 × 28 | 200 | mur | - | Volume gris en attendant le vrai modèle. Grande surface. |
| `bloc_ferme` | 18 × 10 | 18 × 7 × 10 | 200 | mur | - | Volume gris en attendant le vrai modèle. Ferme ou grange. |
| `bloc_cabane` | 6 × 5 | 6 × 3,5 × 5 | 200 | mur | - | Volume gris en attendant le vrai modèle. Cabane, abri de jardin. |
| `bloc_monument` | 20 × 34 | 20 × 30 × 34 | 200 | mur | - | Volume gris en attendant le vrai modèle. Cathédrale, ou autre grand monument. |
| `bloc_phare` | 7 × 7 | 7 × 24 × 7 | 200 | mur | - | Volume gris en attendant le vrai modèle. Phare. |
| `bloc_cheminee` | 5 × 5 | 5 × 38 × 5 | 200 | mur | - | Volume gris en attendant le vrai modèle. Cheminée d'usine. |
| `affaires_tour_a` | 18 × 18 | 18 × 54 × 18 | 3000 | mur | - | Tour de verre à coins coupés, hall éclairé, retrait planté aux trois quarts, enseigne ORBIS. |
| `lilas_maison_a` | 10 × 9 | 10 × 6,5 × 9 | 3000 | mur | - | Pavillon à étage, garage attenant à terrasse, porche, volets. |
| `vieille_immeuble_a` | 16 × 13 | 16 × 16 × 13 | 3000 | mur | - | Immeuble à arcades, 4 niveaux et combles, toit de tuiles. Porte d'immeuble au milieu de la façade. |

**Dalles de sol** (fichiers `ville/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `route_droite` | 4 × 8 | 4 × 0 × 8 | 60 | aucune | - | Route le long de X, bandes au milieu et aux bords. Surface à y=0, sans épaisseur. |
| `rue_droite` | 4 × 8 | 4 × 0 × 8 | 60 | aucune | - | Rue neuve le long de X, ligne médiane décalée de 1 m, ligne de stationnement. Surface à y=0, sans épaisseur. |
| `route_passage` | 3 × 8 | 3 × 0 × 8 | 60 | aucune | - | Même route, passage piéton (bandes parallèles à X). |
| `route_croisement` | 8 × 8 | 8 × 0 × 8 | 60 | aucune | - | Croisement, sans marquage central. |
| `trottoir` | 4 × 3 | 4 × 0,05 × 3 | 150 | aucune | - | Trottoir le long de X, bordure côté +Z. Dessus à y=0,05. |
| `trottoir_coin` | 3 × 3 | 3 × 0,05 × 3 | 150 | aucune | - | Coin de trottoir, bordures côtés +Z et +X. |
| `quai` | 4 × 3 | 4 × 1,6 × 3 | 200 | aucune | - | Bord de quai le long de X. Dessus à y=0, mur vertical côté +Z (l'eau) jusqu'à y=-1,6, bordure jaune usée, pneu de défense. L'eau est dessinée par le rendu à y=-1,2. |
| `avenue_droite` | 4 × 12 | 4 × 0 × 12 | 80 | aucune | - | Avenue le long de X : axe double au milieu, bandes de stationnement à 2 m des bords. Surface à y=0. |
| `avenue_passage` | 3 × 12 | 3 × 0 × 12 | 80 | aucune | - | Même avenue, passage piéton (bandes parallèles à X). |
| `croisement_avenue` | 12 × 12 | 12 × 0 × 12 | 60 | aucune | - | Croisement de deux avenues, sans marquage central. |
| `croisement_mixte` | 12 × 8 | 12 × 0 × 8 | 60 | aucune | - | Croisement d'une rue le long de X (8 en Z) et d'une avenue le long de Z (12 en X). |
| `route_bout` | 2 × 8 | 2 × 0 × 8 | 60 | aucune | - | Même rue, morceau de 2 m, pour finir un tronçon. |
| `avenue_bout` | 2 × 12 | 2 × 0 × 12 | 60 | aucune | - | Même avenue, morceau de 2 m. |
| `trottoir_bout` | 2 × 3 | 2 × 0,05 × 3 | 150 | aucune | - | Même trottoir, morceau de 2 m, bordure côté +Z. Dessus à y=0,05. |
| `dalle_place` | 4 × 4 | 4 × 0,05 × 4 | 150 | aucune | - | Pavés de la Place du Marché. Dessus à y=0,05. |
| `dalle_quai` | 4 × 4 | 4 × 0 × 4 | 100 | aucune | - | Béton du port, joints, taches, rails en option. Surface à y=0. |

**Accessoires** (fichiers `ville/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `lampadaire` | 1 × 1 | 0,4 × 5,5 × 1,8 | 400 | aucune | `lumiere` | Mât au centre de la case, bras vers +Z au-dessus de la route. Ampoule orange. N'arrête ni la marche ni les balles. |
| `abribus` | 4 × 2 | 3,8 × 2,5 × 1,6 | 400 | haute | `neon` | Dos plein côté -Z, panneau publicitaire lumineux. |
| `banc` | 2 × 1 | 1,8 × 0,9 × 0,7 | 400 | basse | - | Banc en bois et métal. |
| `arbre` | 1 × 1 | 2,6 × 5 × 2,6 | 400 | haute | - | Tronc dans la case, feuillage qui peut déborder au-dessus de 2 m. |
| `arbre_avenue` | 1 × 1 | 2,8 × 7 × 2,8 | 400 | haute | - | Arbre d'alignement : tronc nu jusqu'à 2,6 m, houppier haut et étroit, grille au pied. Posé par le rendu à la place d'`arbre` le long des grandes rues. |
| `arbre_jardin` | 1 × 1 | 3,4 × 4,2 × 3,4 | 400 | haute | - | Arbre bas et large, deux troncs. Posé par le rendu à la place d'`arbre` dans les cours et les jardins. |
| `massif` | 2 × 1 | 2 × 0,6 × 0,8 | 400 | aucune | - | Arbustes bas, herbes et fleurs pour les terre-pleins et les jardins. N'arrête rien. |
| `cloture` | 2 × 1 | 2 × 1,1 × 0,2 | 400 | basse | - | Clôture basse de jardin, au centre de la case en Z. |
| `distributeur` | 1 × 1 | 0,9 × 1,9 × 0,8 | 400 | haute | `neon` | Distributeur de boissons éclairé. |
| `muret` | 2 × 1 | 2 × 1 × 0,5 | 400 | basse | - | Muret en béton. |
| `benne` | 2 × 1 | 1,9 × 1,2 × 1 | 400 | basse | - | Benne à ordures fermée. |
| `bitte` | 1 × 1 | 0,6 × 0,7 × 0,6 | 200 | basse | - | Bitte d'amarrage en fonte. |
| `projecteur` | 1 × 1 | 1,6 × 8 × 0,8 | 400 | basse | `lumiere` | Mât du Port à 4 lampes carrées `neon_menthe`, tournées vers +Z. Socle en béton de 0,8 m. `lumiere` = vide au milieu des lampes : le rendu y centre la flaque de lumière. |
| `palettes` | 2 × 2 | 1,8 × 1,1 × 1,8 | 400 | basse | - | Pile de palettes et caisses bâchées. |
| `barils` | 2 × 1 | 1,8 × 1,1 × 0,9 | 400 | basse | - | Barils groupés, un couché. |
| `etal_marche` | 3 × 2 | 2,8 × 2,6 × 1,8 | 400 | basse | - | Étal de marché, bâche rayée, cagettes, ampoule. Client côté +Z. |
| `terrasse` | 3 × 3 | 2,8 × 2,5 × 2,8 | 400 | basse | - | Table ronde, 3 chaises, parasol toujours fermé (ouvert, il cache les hommes). |
| `kiosque` | 3 × 3 | 3 × 3,3 × 3 | 400 | haute | `neon` | Kiosque à journaux éclairé, comptoir côté +Z. |
| `fontaine` | 8 × 8 | 7,6 × 3,2 × 7,6 | 400 | basse | `neon` | Fontaine ronde, bassin de 0,8 m, éclairage cyan sous l'eau. |
| `feu_tricolore` | 1 × 1 | 0,4 × 4,6 × 1,6 | 400 | aucune | `rouge`, `orange`, `vert` | Mât au centre de la case, boîtier au bout du bras vers +Z. Les feux regardent -X : ils s'adressent aux voitures qui arrivent par -X. `rouge`, `orange`, `vert` = vides au centre de chaque lampe, éteinte dans le modèle : le rendu allume un point émissif. N'arrête ni la marche ni les balles. |
| `borne` | 1 × 1 | 0,3 × 0,9 × 0,3 | 120 | basse | - | Borne en fonte : ferme la place aux voitures. |
| `panneau_a_vendre` | 0 × 0 | 0,8 × 1,6 × 0,1 | 120 | aucune | - | Panneau sur piquet, pictogramme de maison. Face vers +Z. |
| `bien_lanterne` | 0 × 0 | 0,7 × 2 × 0,4 | 400 | aucune | - | Bien au joueur : lanterne verte émissive sur une potence. Prend la place de `panneau_a_vendre`, lisible de tous les côtés. |
| `bien_atelier` | 0 × 0 | 1,2 × 1,1 × 0,8 | 400 | aucune | - | Bien au joueur, usage atelier : pile de pneus, établi, caisse à outils, étau, lampe. Face vers +Z. |
| `bien_garage` | 0 × 0 | 1,2 × 1,5 × 0,8 | 400 | aucune | - | Bien au joueur, usage garage : rideau de fer entrouvert sur un cadre autoportant, bidon et cale. Ne touche pas la façade. Face vers +Z. |
| `bien_logement` | 0 × 0 | 1,2 × 0,9 × 0,8 | 400 | aucune | - | Bien au joueur, usage logement : deux chaises face à face, caisse servant de table, cendrier. Face vers +Z. |
| `abri_jardin` | 3 × 3 | 3 × 2,75 × 2,65 | 400 | haute | - | Cabanon de bois, porte vers +Z. |
| `arbuste` | 1 × 1 | 1,4 × 2 × 1,4 | 400 | aucune | - | Arbuste rond. |
| `arceaux_velos` | 3 × 2 | 2,4 × 0,85 × 1,6 | 400 | basse | - | Arceaux et vélos. |
| `arroseur` | 1 × 1 | 0,6 × 0,35 × 0,07 | 400 | aucune | - | Arroseur. Le jet se dessine par le rendu. |
| `barbecue` | 1 × 1 | 1 × 2 × 0,75 | 400 | basse | - | Barbecue en briques, face vers +Z. |
| `boite_lettres_jardin` | 1 × 1 | 0,35 × 1,3 × 0,5 | 400 | aucune | - | Boîte aux lettres sur pied, face vers +Z. |
| `candelabre_parvis` | 1 × 1 | 0,5 × 3,4 × 0,5 | 400 | aucune | `lumiere` | Lampadaire bas de parvis ou d’allée, `lumiere` au milieu de la lanterne. |
| `chariots` | 2 × 3 | 1,2 × 1,15 × 2,6 | 400 | basse | - | File de caddies sous son arceau. |
| `cloture_bois` | 2 × 1 | 2 × 1,2 × 0,12 | 400 | basse | - | Lattes pointues, bout à bout le long de X. `cloture` est l’ancienne, abîmée. |
| `cypres` | 1 × 1 | 1,3 × 5 × 1,3 | 400 | haute | - | Cyprès, haut et étroit. |
| `grillage` | 2 × 1 | 2 × 2 × 0,08 | 400 | aucune | - | Grillage, bout à bout le long de X. On voit et on tire à travers, mais il arrête la marche si les données le disent. |
| `haie_basse` | 2 × 1 | 2 × 1 × 0,6 | 400 | basse | - | Haie taillée, bout à bout le long de X. |
| `haie_haute` | 2 × 1 | 2 × 2 × 0,8 | 400 | haute | - | Haie haute, bout à bout le long de X. |
| `muret_pierre` | 2 × 1 | 2 × 0,9 × 0,45 | 400 | basse | - | Muret couvert de dalles, bout à bout le long de X. |
| `niche` | 2 × 2 | 1,5 × 1,3 × 1,65 | 400 | basse | - | Niche et gamelle, entrée vers +Z. |
| `palissade` | 2 × 1 | 2 × 1,8 × 0,12 | 400 | haute | - | Palissade pleine, bout à bout le long de X. |
| `piscine` | 9 × 5 | 8,4 × 0,7 × 4,4 | 400 | basse | - | Bassin et margelle. On ne marche pas dedans. |
| `portail` | 5 × 1 | 4,4 × 1,95 × 0,55 | 400 | haute | - | Grille à deux vantaux entre deux piliers, fermée. |
| `table_jardin` | 2 × 3 | 1,7 × 2,4 × 2,2 | 400 | basse | - | Table, quatre chaises, parasol fermé. |
| `totem_zone` | 2 × 1 | 1,7 × 6 × 0,4 | 400 | haute | - | Totem lumineux de zone commerciale, deux faces. |
| `trampoline` | 3 × 3 | 2,8 × 0,65 × 2,8 | 400 | basse | - | Trampoline rond. |

### objets (`blender-objets`)

**Accessoires** (fichiers `objets/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `barrage_police` | 3 × 1 | 2,8 × 1,1 × 0,6 | 400 | basse | `gyro_bleu` | Barrière mobile de police, bandes et feu bleu. |
| `caisse_enregistreuse` | 1 × 1 | 0,5 × 0,45 × 0,45 | 400 | basse | - | Objet seul, origine sous l'objet : le rendu le pose sur le comptoir à y=1,05. |
| `coffre_fort` | 1 × 1 | 0,8 × 1 × 0,8 | 400 | basse | `porte` | `porte` = objet séparé (maillage), charnière à son origine, tourne sur Y pour s'ouvrir. |
| `caisse_butin` | 1 × 1 | 0,9 × 0,7 × 0,7 | 400 | basse | `couvercle` | Caisse à fouiller dans les rues. `couvercle` = objet séparé, charnière à son origine. |
| `sac_butin` | 0 × 0 | 0,6 × 0,35 × 0,35 | 400 | aucune | - | Sac de sport, posé sur un corps à fouiller ou porté. |
| `comptoir` | 3 × 1 | 3 × 1,05 × 0,8 | 400 | basse | - | Comptoir d'épicerie, face client vers +Z. |
| `rayon` | 3 × 1 | 3 × 1,8 × 0,8 | 400 | haute | - | Rayonnage garni, deux faces. |
| `frigo` | 2 × 1 | 2 × 2 × 0,8 | 400 | haute | `neon` | Vitrine réfrigérée éclairée, face vers +Z. |
| `lit` | 1 × 2 | 0,95 × 0,6 × 1,95 | 400 | basse | - | Dortoir. Un par homme possible. |
| `etabli` | 2 × 1 | 2 × 1,3 × 0,8 | 400 | basse | - | Atelier. Établi, étau, outils. |
| `armoire_outils` | 1 × 1 | 1 × 1,9 × 0,6 | 400 | haute | - | Atelier, niveaux 3 et plus. |
| `lit_medical` | 1 × 2 | 0,95 × 1 × 2 | 400 | basse | - | Infirmerie. Brancard à roulettes. |
| `armoire_medicale` | 1 × 1 | 0,9 × 1,8 × 0,5 | 400 | haute | - | Infirmerie, niveaux 3 et plus. Croix verte émissive. |
| `molotov` | 0 × 0 | 0,09 × 0,3 × 0,09 | 400 | aucune | `flamme` | Origine au milieu : tenu en main et lancé. |
| `trousse_soins` | 0 × 0 | 0,35 × 0,25 × 0,15 | 400 | aucune | - | Sacoche rouge à croix blanche. |
| `bouclier` | 0 × 0 | 0,6 × 1,1 × 0,14 | 400 | aucune | - | Bouclier d'intervention, face extérieure vers +Z, hublot, posé au sol à l'origine. Tenu de la main gauche. |
| `fumigene` | 0 × 0 | 0,09 × 0,2 × 0,09 | 200 | aucune | - | Grenade fumigène, base à y=0. |
| `ratelier_armes` | 2 × 1 | 1,9 × 1,9 × 0,5 | 400 | haute | - | Armurerie. Râtelier mural avec armes longues. |
| `caisse_munitions` | 1 × 1 | 0,9 × 0,8 × 0,6 | 300 | basse | - | Armurerie, niveaux 3 et plus. |
| `bureau_chef` | 2 × 1 | 1,9 × 1,2 × 0,9 | 400 | basse | - | Bureau : table, lampe, téléphone, billets. |
| `classeur` | 1 × 1 | 0,8 × 1,5 × 0,6 | 200 | haute | - | Bureau, niveaux 3 et plus. |
| `vitrine_bijoux` | 2 × 1 | 1,9 × 1,1 × 0,8 | 400 | basse | `neon` | Vitrine de bijouterie éclairée. Fouillée comme une caisse. |
| `caisse_contrebande` | 2 × 1 | 1,8 × 1 × 0,9 | 400 | basse | `couvercle` | Caisse de l'entrepôt du port. `couvercle` = maillage séparé, charnière à son origine. |
| `caisse_fonds` | 1 × 1 | 0,9 × 0,8 × 0,7 | 300 | basse | `couvercle` | Malle métallique du fourgon blindé. `couvercle` = maillage séparé, charnière à son origine. |
| `colis` | 0 × 0 | 0,6 × 0,4 × 0,4 | 120 | aucune | - | Colis de livraison, posé au sol. |
| `chien` | 0 × 0 | 0,3 × 0,65 × 0,95 | 400 | aucune | `pattes_av`, `pattes_ar` | Facultatif, premier sacrifié. Corps fixe, `pattes_av` et `pattes_ar` = maillages séparés, origine à la hanche : le rendu les balance. |
| `masque` | 0 × 0 | 0,3 × 0,35 × 0,3 | 250 | aucune | - | Cagoule simple. Origine au centre de la tête, fixée par le rendu sur l'os `Head`. |
| `sac_dos` | 0 × 0 | 0,4 × 0,5 × 0,25 | 250 | aucune | - | Grand sac porté dans le dos. Origine au milieu des bretelles, fixé sur l'os `Chest`. Le sac simple est `sac_butin`. |
| `outil_pied_de_biche` | 0 × 0 | 0,08 × 0,08 × 0,7 | 150 | aucune | - | Origine à la poignée, bout vers +Z, comme une arme. |
| `outil_perceuse` | 0 × 0 | 0,12 × 0,25 × 0,35 | 250 | aucune | - | Origine à la poignée, mèche vers +Z, comme une arme. |
| `trousse_crochets` | 0 × 0 | 0,2 × 0,05 × 0,12 | 120 | aucune | - | Petite trousse roulée, tenue en main. |
| `poubelle` | 1 × 1 | 0,55 × 1 × 0,55 | 400 | basse | - | Poubelle de trottoir en métal, à huit pans, chapeau sur montants. Vole quand une voiture la touche. |
| `cone` | 1 × 1 | 0,4 × 0,7 × 0,4 | 400 | aucune | - | Cône de chantier orange à deux bandes claires. N'arrête rien, vole quand une voiture le touche. |
| `panneau` | 1 × 1 | 0,6 × 1,8 × 0,3 | 400 | aucune | - | Petit panneau de rue sur pied : disque rouge et bleu, plaquette à flèche, sans texte. Face vers +Z. Vole quand une voiture le touche. |
| `ruban_police` | 0 × 0 | 2 × 1,05 × 0,05 | 60 | aucune | - | Section de ruban de 2 m, bandes claires, sans texte lisible. Le rendu l'étire entre deux `piquet_ruban`. |
| `piquet_ruban` | 0 × 0 | 0,3 × 1,1 × 0,3 | 80 | aucune | - | Piquet sur socle. |
| `brancard` | 1 × 2 | 0,7 × 1 × 2 | 350 | aucune | `corps` | Brancard roulant. `corps` = vide où le rendu allonge le blessé ou pose `corps_couvert`. |
| `corps_couvert` | 0 × 0 | 0,6 × 0,35 × 1,9 | 150 | aucune | - | Forme allongée sous un drap clair. Ni visage, ni sang. |
| `fleurs` | 0 × 0 | 0,6 × 0,45 × 0,5 | 200 | aucune | `neon` | Bouquets et deux bougies émissives au pied d'un mur. |
| `scelle_porte` | 0 × 0 | 0,9 × 0,3 × 0,03 | 40 | aucune | - | Bande de scellé, posée par le rendu en travers d'une porte. |
| `repere_indice` | 0 × 0 | 0,15 × 0,18 × 0,12 | 30 | aucune | - | Petit chevalet jaune des relevés, sans chiffre. Instancié. |
| `mallette_technique` | 0 × 0 | 0,45 × 0,35 × 0,2 | 120 | aucune | - | Mallette ouverte de l'équipe technique. |
| `douille` | 0 × 0 | 0,06 × 0,02 × 0,02 | 12 | aucune | - | Douille, posée par poignées. Instanciée. |
| `verre_brise` | 0 × 0 | 0,9 × 0,03 × 0,5 | 60 | aucune | - | Éclats au sol sous une fenêtre. |
| `boite_lettres` | 0 × 0 | 0,4 × 1,15 × 0,35 | 150 | aucune | `courrier` | Boîte aux lettres sur pied. `courrier` = maillage séparé, journaux et lettres qui débordent, caché par défaut. |
| `avis_recherche` | 0 × 0 | 0,3 × 0,42 × 0,02 | 20 | aucune | - | Affiche : silhouette grise, lignes illisibles. Collée par le rendu sur un mur ou un lampadaire. |

**Armes** (fichiers `objets/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `arme_pistolet` | 0 × 0 | 0,05 × 0,16 × 0,24 | 600 | aucune | `bouche`, `ejection` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. |
| `arme_fusil_pompe` | 0 × 0 | 0,06 × 0,2 × 0,95 | 600 | aucune | `bouche`, `ejection`, `main_gauche` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. |
| `arme_pm` | 0 × 0 | 0,07 × 0,32 × 0,5 | 600 | aucune | `bouche`, `ejection`, `main_gauche` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. |
| `arme_batte` | 0 × 0 | 0,08 × 0,08 × 0,85 | 600 | aucune | `bouche` | Origine à la poignée, bout de la batte vers l'avant. `bouche` = bout de la batte. |
| `arme_fusil_assaut` | 0 × 0 | 0,07 × 0,28 × 0,88 | 600 | aucune | `bouche`, `ejection`, `main_gauche` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. |
| `arme_precision` | 0 × 0 | 0,07 × 0,24 × 1,18 | 600 | aucune | `bouche`, `ejection`, `main_gauche` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. Lunette. |
| `arme_revolver` | 0 × 0 | 0,05 × 0,17 × 0,29 | 600 | aucune | `bouche` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. Pas de douille éjectée. |
| `arme_couteau` | 0 × 0 | 0,04 × 0,05 × 0,3 | 300 | aucune | `bouche` | Origine à la poignée, pointe vers l'avant. `bouche` = pointe. |

**Véhicules** (fichiers `objets/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `voiture_a` | 2 × 5 | 1,9 × 1,45 × 4,4 | 2000 | basse | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Berline usée, avant vers +Z. À reprendre pour la V2, même allure. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `voiture_b` | 2 × 5 | 1,95 × 2,2 × 4,9 | 2000 | haute | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4`, `siege_5`, `siege_6` | Fourgon utilitaire. À reprendre pour la V2, même allure. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `voiture_police` | 2 × 5 | 1,9 × 1,6 × 4,6 | 2000 | basse | `gyro_bleu`, `gyro_rouge`, `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Voiture de police inventée, sans logo réel. Rampe lumineuse émissive. À reprendre pour la V2, même allure. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `voiture_c` | 2 × 5 | 1,75 × 1,5 × 3,8 | 2000 | basse | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Compacte. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `voiture_luxe` | 2 × 5 | 1,95 × 1,3 × 4,8 | 2000 | basse | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Coupé de luxe, sombre, chromes, feux fins. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `taxi` | 2 × 5 | 1,9 × 1,65 × 4,6 | 2000 | basse | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `neon`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | `neon` = lanternon allumé sur le toit. Livrée jaune et noire inventée. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `camion` | 3 × 8 | 2,4 × 3,1 × 7,6 | 2000 | haute | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2` | Camion porteur, caisse fermée. Avenues et port seulement. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `bus` | 3 × 11 | 2,5 × 3,1 × 10,6 | 2000 | haute | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2` | Bus de ville, vitres éclairées, girouette lumineuse sans texte lisible. Avenues seulement. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `fourgon_blinde` | 3 × 6 | 2,2 × 2,6 × 5,8 | 2000 | haute | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `porte_arriere`, `siege_1`, `siege_2` | Fourgon de transport de fonds. `porte_arriere` = maillage séparé, charnière à gauche. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `fourgon_intervention` | 3 × 6 | 2,2 × 2,7 × 5,8 | 2000 | haute | `gyro_bleu`, `gyro_rouge`, `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `porte_arriere`, `siege_1`, `siege_2`, `siege_3`, `siege_4`, `siege_5`, `siege_6` | Fourgon noir de l'unité d'intervention, rampe lumineuse, sans logo réel. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `voiture_sport` | 2 × 5 | 2 × 1,2 × 4,5 | 2000 | basse | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Sportive basse inventée, deux portes, aileron discret. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `voiture_tout_terrain` | 2 × 5 | 2 × 1,9 × 4,7 | 2000 | haute | `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Gros tout-terrain inventé, haut, galerie de toit. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `ambulance` | 3 × 6 | 2,2 × 2,6 × 5,8 | 2000 | haute | `gyro_bleu`, `gyro_rouge`, `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `porte_arriere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Ambulance inventée : caisse blanche, bande menthe, rampe lumineuse émissive, sans croix ni logo réel. `porte_arriere` = maillage séparé. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `camion_pompiers` | 3 × 8 | 2,4 × 3,1 × 7,8 | 2000 | haute | `gyro_bleu`, `gyro_rouge`, `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `siege_1`, `siege_2`, `siege_3`, `siege_4` | Camion de pompiers : rouge sombre, échelle repliée sur le toit, rampe lumineuse. Avenues et rues larges. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |
| `depanneuse` | 3 × 7 | 2,2 × 2,5 × 6,6 | 2000 | haute | `gyro_bleu`, `gyro_rouge`, `phare_g`, `phare_d`, `roue_ag`, `roue_ad`, `roue_rg`, `roue_rd`, `portiere`, `plateau`, `siege_1`, `siege_2` | Dépanneuse à plateau, orange passé, gyrophares. `plateau` = vide où le rendu pose la voiture emportée. `gyro_bleu` et `gyro_rouge` y sont orange. Roues = 4 maillages séparés, origine au centre de l'essieu, axe sur X. `portiere` = maillage séparé, porte avant gauche, charnière à l'avant sur son origine, s'ouvre en tournant sur Y. `siege_N` = vides à hauteur d'assise, regard vers l'avant ; `siege_1` = conducteur, avant gauche. |

### personnages (`blender-personnages`)

**Personnages** (fichiers `personnages/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `homme_main_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `homme_main_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `homme_main_3` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `frappe_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `frappe_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `policier_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `policier_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Source fournie. Arme sur l'os `Wrist.R`. |
| `passant_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `passante_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Source fournie. Arme sur l'os `Wrist.R`. |
| `passante_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Source fournie. Arme sur l'os `Wrist.R`. |
| `docker_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `frappe_1`. Docker : un bonnet remplace la crête, gilet orange passé à bande claire, pantalon `petrole`. Arme sur l'os `Wrist.R`. |
| `docker_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `frappe_2`. Docker : bleu de travail, gants et bonnet `jaune`, bottes noires. Arme sur l'os `Wrist.R`. |
| `docker_chef` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `homme_main_2`. Contremaître, chef du Port : ciré jaune sombre, bande claire, bottes noires peintes (1,03 d'échelle au plus). Arme sur l'os `Wrist.R`. |
| `famille_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `homme_main_1`. La Famille : costume noir et chapeau clair à bande noire, obligatoire pour ne pas ressembler à `homme_main_1`, un homme du joueur. Arme sur l'os `Wrist.R`. |
| `famille_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `homme_main_3`. La Famille : costume gris, manches peintes, chapeau, cravate et pochette bordeaux. Arme sur l'os `Wrist.R`. |
| `famille_chef` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `homme_main_1`. Le Parrain du Centre : costume crème, écharpe bordeaux. Arme sur l'os `Wrist.R`. |
| `intervention_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `policier_1`. Unité d'intervention : tout noir, casque, aucun bleu. Arme sur l'os `Wrist.R`. |
| `convoyeur_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `policier_1`. Convoyeur de fonds : uniforme gris et vert sourd, casquette à la place du casque. Arme sur l'os `Wrist.R`. |
| `passant_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `passant_1`. Manteau `tissu_beige`, écharpe, sans le chapeau de cow-boy. Arme sur l'os `Wrist.R`. |
| `passant_3` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `homme_main_3`. Survêtement gris clair à bande blanche, casquette changée. Arme sur l'os `Wrist.R`. |
| `passant_docker` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `frappe_2`. Ouvrier du port : bleu passé, gilet jaune pâle sans bande, mains vides. Arme sur l'os `Wrist.R`. |
| `passante_3` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Recoloration de `passante_1`. Manteau rouge sombre, sac clair. Arme sur l'os `Wrist.R`. |
| `passante_chic` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Recoloration de `passante_2`. Tenue `violet`, bijou `laiton`. Pas de noir : il la confondrait avec la Famille. Arme sur l'os `Wrist.R`. |
| `foule_passant_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passant_1` pour la foule : même silhouette, mêmes couleurs, même squelette m, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `foule_passant_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passant_2` pour la foule : même silhouette, mêmes couleurs, même squelette m, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `foule_passant_3` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passant_3` pour la foule : même silhouette, mêmes couleurs, même squelette m, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `foule_passant_docker` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passant_docker` pour la foule : même silhouette, mêmes couleurs, même squelette m, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `foule_passante_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passante_1` pour la foule : même silhouette, mêmes couleurs, même squelette f, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `foule_passante_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passante_2` pour la foule : même silhouette, mêmes couleurs, même squelette f, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `foule_passante_3` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passante_3` pour la foule : même silhouette, mêmes couleurs, même squelette f, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `foule_passante_chic` | 0 × 0 | 1,85 × 1,85 × 0,6 | 1200 | aucune | - | Version légère de `passante_chic` pour la foule : même silhouette, mêmes couleurs, même squelette f, 1 200 triangles au plus. Le rendu en cuit les animations. |
| `joueur_ville` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Personnage du joueur : même visage et même carrure dans les trois tenues. Blouson de cuir, jean, baskets. Squelette m, dérivé des sources fournies. Arme sur l'os `Wrist.R`. |
| `joueur_sombre` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Personnage du joueur : même visage et même carrure dans les trois tenues. Bonnet, sweat noir, gants. Squelette m, dérivé des sources fournies. Arme sur l'os `Wrist.R`. |
| `joueur_costume` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Personnage du joueur : même visage et même carrure dans les trois tenues. Costume gris, col ouvert, manteau long. Squelette m, dérivé des sources fournies. Arme sur l'os `Wrist.R`. |
| `secouriste_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Recoloration de `passante_2`. Combinaison blanche et `rouge_fonce`, bandes claires, sac dans le dos. Sans croix. Arme sur l'os `Wrist.R`. |
| `pompier_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `passant_docker`. Veste sombre à bandes jaunes, casque. Arme sur l'os `Wrist.R`. |
| `technicien_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `passant_2`. Combinaison blanche à capuche, gants, mallette peinte dans la main gauche. Arme sur l'os `Wrist.R`. |
| `inspecteur_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `passant_2`. Imperméable `tissu_beige` ouvert, cravate desserrée, sans uniforme. Arme sur l'os `Wrist.R`. |
| `avocat_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Recoloration de `passante_chic`. Tailleur sombre, robe d'avocate sur le bras, dossier. Arme sur l'os `Wrist.R`. |
| `gardien_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `policier_1`. Uniforme gris bleu, casquette, trousseau. À ne pas confondre avec la police. Arme sur l'os `Wrist.R`. |
| `detenu_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `passant_3`. Tenue de prison unie, orange passé, sans numéro lisible. Arme sur l'os `Wrist.R`. |
| `detenu_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Recoloration de `frappe_1`. Même tenue, manches retroussées, tatouages abstraits. Arme sur l'os `Wrist.R`. |

**Animations** (fichiers `personnages/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `animations_m` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | 24 clips du pack pour le squelette m. |
| `animations_ajouts_m` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Clips à créer pour le squelette m : `crouch`, `reload`, `carry`. V2 : `sit` (assis sur un banc ou en voiture, boucle), `phone` (téléphone à l'oreille, boucle), `film` (téléphone tendu devant soi, boucle), `hands_up` (mains levées, boucle), `talk` (discute debout, boucle), `smoke` (fume debout, boucle), `shield_walk` (avance bouclier au bras gauche, boucle, squelette m seulement). Garder les clips déjà présents. |
| `animations_f` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | 24 clips du pack pour le squelette f. |
| `animations_ajouts_f` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Clips à créer pour le squelette f : `crouch`, `reload`, `carry`. V2 : `sit` (assis sur un banc ou en voiture, boucle), `phone` (téléphone à l'oreille, boucle), `film` (téléphone tendu devant soi, boucle), `hands_up` (mains levées, boucle), `talk` (discute debout, boucle), `smoke` (fume debout, boucle), `shield_walk` (avance bouclier au bras gauche, boucle, squelette m seulement). Garder les clips déjà présents. |

### interieurs (`blender-interieurs`)

**Accessoires** (fichiers `interieurs/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `lit_double_a` | 2 × 2 | 1,7 × 0,7 × 1,95 | 400 | basse | - | Lit double simple, couverture unie. Tête vers -Z. Modeste et moyen (le lit simple est `lit`). |
| `lit_double_b` | 2 × 2 | 1,9 × 1,2 × 1,95 | 400 | basse | - | Grand lit, tête capitonnée, coussins. Tête vers -Z. Aisé et luxe. |
| `canape_a` | 2 × 1 | 1,9 × 0,85 × 0,9 | 400 | basse | - | Canapé fatigué, deux places. Face vers +Z. Modeste et moyen. |
| `canape_b` | 3 × 1 | 2,8 × 0,8 × 0,95 | 400 | basse | - | Canapé bas en cuir, trois places. Aisé et luxe. |
| `fauteuil` | 1 × 1 | 0,85 × 0,95 × 0,85 | 300 | basse | - | Fauteuil. Face vers +Z. |
| `meuble_tv_a` | 2 × 1 | 1,6 × 1,1 × 0,5 | 300 | basse | `neon` | Vieux téléviseur sur meuble bas. Écran émissif bleu pâle. |
| `meuble_tv_b` | 2 × 1 | 1,9 × 1,4 × 0,45 | 300 | basse | `neon` | Grand écran plat, meuble laqué. Écran émissif. |
| `table_repas_a` | 2 × 1 | 1,5 × 0,8 × 0,9 | 400 | basse | - | Petite table et deux chaises rentrées. |
| `table_repas_b` | 3 × 2 | 2,8 × 0,85 × 1,7 | 400 | basse | - | Longue table de réception, six chaises, chandelier éteint. |
| `cuisine_a` | 2 × 1 | 1,9 × 0,95 × 0,7 | 400 | basse | - | Plan de travail, évier, plaque. Dos vers -Z. |
| `cuisine_b` | 3 × 1 | 2,9 × 2,1 × 0,7 | 400 | haute | - | Cuisine équipée : four, hotte, placards hauts. Dos vers -Z. |
| `refrigerateur` | 1 × 1 | 0,75 × 1,8 × 0,7 | 150 | haute | - | Réfrigérateur. Dos vers -Z. |
| `commode_a` | 1 × 1 | 0,95 × 0,9 × 0,5 | 200 | basse | - | Commode à tiroirs, un tiroir de travers. Dos vers -Z. |
| `commode_b` | 2 × 1 | 1,6 × 0,95 × 0,55 | 350 | basse | - | Commode marquetée, dessus de marbre, vase. |
| `armoire_a` | 1 × 1 | 0,95 × 2 × 0,6 | 150 | haute | - | Penderie simple. Dos vers -Z. |
| `armoire_b` | 2 × 1 | 1,9 × 2,2 × 0,65 | 300 | haute | - | Grande armoire à moulures. Dos vers -Z. |
| `bibliotheque` | 2 × 1 | 1,9 × 2,1 × 0,45 | 400 | haute | - | Rayonnages pleins de livres. Dos vers -Z. |
| `bureau_bois` | 2 × 1 | 1,6 × 1,2 × 0,8 | 400 | basse | `neon` | Bureau ancien, lampe émissive verte, dossiers. Face vers +Z. Moyen à luxe (le bureau simple est `etabli`). |
| `salle_eau_a` | 2 × 1 | 1,9 × 1,2 × 0,8 | 400 | basse | - | Un seul bloc : lavabo, miroir et cuvette. Dos vers -Z. |
| `baignoire` | 2 × 1 | 1,75 × 0,65 × 0,85 | 300 | basse | - | Baignoire. Long côté contre le mur, vers -Z. |
| `lave_linge` | 1 × 1 | 0,65 × 0,9 × 0,65 | 200 | basse | - | Machine à laver, panier de linge dessus. |
| `plante` | 1 × 1 | 0,7 × 1,5 × 0,7 | 250 | aucune | - | Plante en pot. N'arrête pas la marche. |
| `lampadaire_salon` | 1 × 1 | 0,4 × 1,7 × 0,4 | 150 | aucune | `lumiere` | Lampe sur pied, abat-jour émissif orange. N'arrête pas la marche. |
| `tapis` | 2 × 2 | 1,9 × 0,02 × 1,9 | 20 | aucune | - | Tapis, posé au sol au milieu de la pièce. |
| `vitrine_art` | 1 × 1 | 0,8 × 1,7 × 0,8 | 300 | basse | `objet`, `neon` | Vitrine éclairée avec un objet précieux. `objet` = maillage séparé, caché une fois volé. |
| `statue` | 1 × 1 | 0,7 × 1,9 × 0,7 | 400 | haute | - | Buste sur socle. |
| `tableau_mural` | 0 × 0 | 1,2 × 0,9 × 0,06 | 60 | aucune | - | Cadre doré, dos vers -Z. Accroché par le rendu à 1,5 m sur un mur haut. |
| `boitier_alarme` | 0 × 0 | 0,25 × 0,35 × 0,08 | 60 | aucune | `neon` | Boîtier mural, voyant émissif. Accroché par le rendu à 1,4 m près de la porte. |
| `radio` | 0 × 0 | 0,35 × 0,2 × 0,15 | 100 | aucune | `neon` | Petit poste, posé par le rendu sur un meuble bas. Cadran émissif. |
| `porte_interieure` | 1 × 1 | 0,95 × 2,1 × 0,1 | 60 | aucune | - | Battant seul, charnière à son origine, au bord gauche. Le rendu l'ouvre à 100 degrés. |
| `comptoir_accueil` | 3 × 1 | 2,9 × 1,15 × 0,8 | 400 | basse | `neon` | Commissariat, accueil. Vitre basse, sonnette, lampe. Face public vers +Z. |
| `bureau_police` | 2 × 1 | 1,6 × 1,2 × 0,8 | 400 | basse | `neon` | Bureau d'inspecteur : écran émissif, tasses, piles de dossiers. Face vers +Z. |
| `tableau_enquete` | 2 × 1 | 1,9 × 1,9 × 0,4 | 300 | haute | - | Panneau sur pieds, photos et fils rouges, sans texte lisible. Face vers +Z. |
| `table_interrogatoire` | 2 × 2 | 1,5 × 0,8 × 1,7 | 300 | basse | - | Table nue et deux chaises face à face, lampe au-dessus non comprise. |
| `banc_garde` | 2 × 1 | 1,9 × 0,5 × 0,5 | 150 | basse | - | Banc métallique fixé au mur, dos vers -Z. Garde à vue, attente, parloir. |
| `grille_cellule` | 1 × 1 | 1 × 2,2 × 0,12 | 200 | aucune | - | Panneau de barreaux d'une case, posé en ligne pour fermer une cellule. On voit à travers. La grille de jeu le compte comme un mur bas. |
| `porte_grille` | 1 × 1 | 0,95 × 2,2 × 0,12 | 200 | aucune | - | Battant de barreaux, charnière à son origine, au bord gauche, comme `porte_interieure`. |
| `tribune_juge` | 4 × 2 | 3,8 × 2 × 1,8 | 400 | haute | - | Estrade du juge, bois sombre, trois fauteuils hauts, balance sculptée. Face vers +Z. |
| `barre_temoin` | 1 × 1 | 0,95 × 1,1 × 0,9 | 200 | basse | - | Barre arrondie, face vers +Z. |
| `banc_public` | 3 × 1 | 2,9 × 1 × 0,7 | 250 | basse | - | Banc d'église à dossier, face vers +Z. Répété par `InstancedMesh`. |
| `table_avocat` | 2 × 1 | 1,9 × 0,85 × 0,8 | 250 | basse | - | Table et chaise, dossiers empilés. Face vers +Z. |
| `lit_superpose` | 1 × 2 | 0,95 × 1,75 × 1,95 | 300 | haute | - | Lits superposés en métal, tête vers -Z. |
| `sanitaire_cellule` | 1 × 1 | 0,9 × 1,1 × 0,8 | 250 | basse | - | Cuvette et lavabo en inox, un seul bloc. Dos vers -Z. |
| `table_refectoire` | 3 × 2 | 2,9 × 0,8 × 1,8 | 350 | basse | - | Longue table et deux bancs soudés. |
| `telephone_mural` | 1 × 1 | 0,5 × 1,6 × 0,35 | 150 | aucune | `neon` | Téléphone à pièces sur colonne, voyant émissif. Dos vers -Z. |
| `vitre_parloir` | 2 × 1 | 1,9 × 2 × 0,7 | 300 | haute | - | Tablette, vitre et combinés des deux côtés. |
| `banc_muscu` | 1 × 2 | 1 × 1,2 × 1,8 | 300 | basse | - | Banc et haltères, cour. |
| `etabli_prison` | 2 × 1 | 1,9 × 1 × 0,9 | 300 | basse | - | Établi d'atelier boulonné, outils peints au mur non compris. |
| `casier_prison` | 1 × 1 | 0,8 × 1,9 × 0,5 | 150 | haute | - | Deux casiers métalliques. Dos vers -Z. |
| `poste_controle` | 3 × 2 | 2,8 × 2,2 × 1,8 | 400 | haute | `neon` | Guérite vitrée du gardien, pupitre et écrans émissifs. Face vers +Z. |
