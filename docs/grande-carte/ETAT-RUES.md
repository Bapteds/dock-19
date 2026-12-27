# État des lieux des rues actuelles

Étape 0, points 3 et 5. Mesuré le 27 décembre 2026 sur le code et la carte assemblée (branche `reparations`, a5c257f), pas sur les documents. Aucun fichier du jeu n'a été modifié.

Repères : 1 case = 1 m, x vers l'est, z vers le sud. « 70,18, 1x2 » = coin nord-ouest de l'objet, puis largeur x profondeur. « Bande » = la rue de façade à façade dans les données (trottoirs compris). Les numéros de ligne peuvent bouger de quelques lignes, d'autres agents travaillent dans `src/core`.

## L'essentiel

1. **32 objets fixes sont sur la chaussée**, 18 mordent une voie (4 bennes, 14 murets), 14 sont des conteneurs du Port posés sur le stationnement.
2. **Trois rues ne se traversent pas par la chaussée, avec aucun des 15 véhicules** : Acacias, Moulin, Gare. Les 9 autres rues passent toutes, bus compris. En montant sur les trottoirs, les 8 voitures et taxis passent aux Acacias, seule la compacte passe au Moulin, personne à la Gare.
3. **Aux Acacias et au Moulin, c'est la benne plus la voiture garée en face qui bloque.** Voitures garées retirées, même le bus passe entre les bennes. À la Gare, les murets seuls bloquent encore 11 véhicules sur 15.
4. **La zone à prendre EST la chaussée dans 8 rues sur 9** (tout sauf la place du Marché). Une chaussée vide veut donc dire presque aucun abri dans la zone elle-même. C'est le vrai conflit entre « rien sur la chaussée » et « les combats gardent leurs abris ».
5. **10 m de chaussée entrent dans les rues de 14 m** avec des trottoirs à 2 m et aucun stationnement. Mais la façade à façade reste à 14 m, sous les 15 m demandés. Les trois avenues ne peuvent pas recevoir 4 voies de 5 m et un terre-plein sans reculer des façades de 2 à 11 m.
6. **Un coin arrondi de 8 m avec un trottoir de 2 m ne passe pas devant un bâtiment posé à l'angle** : il doit reculer de 1,8 m sur ses deux côtés, ou avoir un pan coupé. 13 bâtiments sont concernés.

## 1. Ce qui empêche une voiture de passer

### 1.1 Les 32 objets fixes sur la chaussée

« Reste » = plus grand passage libre d'un seul tenant sur les 8 m de chaussée, voitures garées comprises. Une berline fait 1,9 m, le bus 2,5 m, mais il faut environ 1 m de plus pour se faufiler en biais.
« Où le mettre » a été cherché par le script : case libre la plus proche, à 1 m au moins de la chaussée **élargie** (trottoirs à 2 m), hors des portes et des garages, avec un passage à pied. C'est une proposition à relire à l'écran.

| Objet | Rue | Position, taille | Reste | Mord une voie | Abri | Zone à prendre | Où le mettre |
|---|---|---|---|---|---|---|---|
| benne_67 | rue_acacias | 70,18, 1x2 | 3 m | oui | bas | **dans la zone** rue_acacias | 69,25 (1x2, trottoir), à 2 m de la zone |
| benne_68 | rue_acacias | 74,18, 1x2 | 3 m | oui | bas | **dans la zone** rue_acacias | 73,25 (1x2, trottoir), à 2 m de la zone |
| benne_93 | rue_moulin | 74,44, 1x2 | 3 m | oui | bas | **dans la zone** rue_moulin | 73,37 (1x2, cour), à 2 m de la zone |
| benne_94 | rue_moulin | 78,45, 1x2 | 4 m | oui | bas | **dans la zone** rue_moulin | 77,51 (1x2, trottoir), à 2 m de la zone |
| muret_97 | rue_gare | 21,68, 1x2 | 5 m | oui | bas | à 52 m de la zone rue_moulin | 19,64 (2x1, trottoir), à 51 m de la zone |
| muret_98 | rue_gare | 25,72, 1x2 | 5 m | oui | bas | à 48 m de la zone rue_gare | 25,77 (1x2, trottoir), à 48 m de la zone |
| muret_99 | rue_gare | 30,69, 1x2 | 4 m | oui | bas | à 43 m de la zone rue_gare | 29,64 (2x1, trottoir), à 43 m de la zone |
| muret_100 | rue_gare | 34,73, 1x2 | 6 m | oui | bas | à 39 m de la zone rue_gare | 33,77 (2x1, trottoir), à 39 m de la zone |
| muret_105 | rue_gare | 56,69, 1x2 | 4 m | oui | bas | à 17 m de la zone rue_gare | 55,64 (2x1, trottoir), à 17 m de la zone |
| muret_106 | rue_gare | 57,73, 1x2 | 6 m | oui | bas | à 16 m de la zone rue_gare | 53,77 (1x2, trottoir), à 20 m de la zone |
| muret_107 | rue_gare | 62,71, 1x2 | 4 m | oui | bas | à 11 m de la zone rue_gare | 63,77 (2x1, trottoir), à 9 m de la zone |
| muret_108 | rue_gare | 67,68, 1x2 | 5 m | oui | bas | à 6 m de la zone rue_gare | 68,63 (1x2, cour), à 5 m de la zone |
| muret_109 | rue_gare | 68,73, 1x2 | 6 m | oui | bas | à 5 m de la zone rue_gare | 68,77 (1x2, trottoir), à 5 m de la zone |
| muret_110 | rue_gare | 73,70, 1x2 | 3 m | oui | bas | **dans la zone** rue_gare | 72,64 (2x1, trottoir), à 2 m de la zone |
| muret_112 | rue_gare | 79,72, 1x2 | 3 m (5 m sans voitures garées) | oui | bas | **dans la zone** rue_gare | 79,77 (1x2, trottoir), à 2 m de la zone |
| muret_114 | rue_gare | 85,69, 1x2 | 2 m (4 m sans voitures garées) | oui | bas | à 1 m de la zone rue_gare | 84,64 (2x1, trottoir), à 2 m de la zone |
| muret_121 | rue_gare | 76,73, 1x2 | 4 m (6 m sans voitures garées) | oui | bas | **dans la zone** rue_gare | 76,77 (2x1, trottoir), à 2 m de la zone |
| muret_122 | rue_gare | 82,70, 1x2 | 3 m | oui | bas | **dans la zone** rue_gare | 82,63 (1x2, cour), à 2 m de la zone |
| conteneur_bleu_v269 | rue_conteneurs | 14,128, 6x3 | 6 m | non | haut | à 48 m de la zone rue_conteneurs | 20,124 (6x3, quai), à 42 m de la zone |
| conteneur_rouge_v270 | rue_conteneurs | 60,128, 6x3 | 6 m | non | haut | à 2 m de la zone rue_conteneurs | 62,124 (6x3, quai), à 2 m de la zone |
| conteneur_vert_v271 | rue_conteneurs | 82,128, 6x3 | 6 m | non | haut | à 2 m de la zone rue_conteneurs | 79,124 (6x3, quai), à 2 m de la zone |
| conteneur_bleu_v279 | rue_conteneurs | 71,128, 6x3 | 6 m | non | haut | **dans la zone** rue_conteneurs | 73,124 (6x3, quai), à 2 m de la zone |
| conteneur_vert_v280 | rue_docks | 134,128, 6x3 | 6 m | non | haut | **dans la zone** rue_docks | 150,139 (3x6, trottoir), à 2 m de la zone |
| conteneur_rouge_v281 | rue_docks | 153,128, 6x3 | 6 m | non | haut | à 1 m de la zone rue_docks | 164,124 (6x3, quai), à 12 m de la zone |
| conteneur_bleu_v282 | rue_docks | 222,128, 6x3 | 6 m | non | haut | à 68 m de la zone rue_casino | 231,117 (6x3, quai), à 59 m de la zone |
| conteneur_vert_v289 | rue_docks | 143,128, 6x3 | 6 m | non | haut | **dans la zone** rue_docks | 131,144 (6x3, quai), à 8 m de la zone |
| conteneur_rouge_v290 | quai_brumes | 20,160, 6x3 | 6 m | non | haut | à 48 m de la zone rue_conteneurs | 12,143 (6x3, quai), à 50 m de la zone |
| conteneur_bleu_v291 | quai_brumes | 74,160, 6x3 | 6 m | non | haut | à 23 m de la zone rue_conteneurs | 87,156 (6x3, quai), à 20 m de la zone |
| conteneur_vert_v292 | quai_brumes | 133,160, 6x3 | 6 m | non | haut | à 1 m de la zone quai_brumes | 152,153 (3x6, quai), à 2 m de la zone |
| conteneur_bleu_v293 | quai_brumes | 153,160, 6x3 | 6 m | non | haut | à 1 m de la zone quai_brumes | aucune place libre à moins de 24 m : à retirer, abri haut à compenser |
| conteneur_rouge_v294 | quai_brumes | 208,160, 6x3 | 6 m | non | haut | à 56 m de la zone quai_brumes | 208,156 (6x3, quai), à 56 m de la zone |
| conteneur_rouge_v295 | quai_brumes | 143,160, 6x3 | 6 m | non | haut | **dans la zone** quai_brumes | 146,156 (6x3, quai), à 2 m de la zone |

Où c'est écrit : bennes et murets dans `src/core/world/map.ts:84-116` (`FURNITURE`, décalage compté depuis le bord de la bande), conteneurs dans `src/core/world/decor.ts:110-121`.

**À la Gare**, les murets de la zone (110, 112, 114, 121, 122) peuvent former le « chantier sur le côté » : regroupés le long du trottoir sud (z 76-77, x 72-86) et dans la cour derrière `d_maison_3` (z 86 à 90), avec les bennes déjà posées aux trottoirs (74,65 et 84,76). Pour rouvrir la rue il faut aussi changer `CLOSED_ROADS` (`plan.ts:69`) **et** `BANLIEUE_LANES_END = 40` (`plan.ts:59`) : aujourd'hui aucune voie n'existe à l'est de x 54 dans les trois rues de la Banlieue.

### 1.2 Les voitures garées

91 voitures garées sont sur la chaussée, dont 23 à moins de 1,5 m du milieu d'une voie. En Banlieue elles dépassent de 0,25 m sur des voies de 2 m : tout véhicule de 2,2 m et plus les touche, même en ligne droite. Elles servent d'abri et se volent : en retirer change aussi les combats et le vol de voitures.

Deux gênent même les berlines dans un virage : `voiture_a_v505` (54,129, sortie des Conteneurs vers l'avenue de l'Ouest) et `voiture_b_v506` (170,129, avenue des Tours vers les Docks).

### 1.3 Les objets de trottoir qui accrochent les grands véhicules dans les virages

| Objet | Position | Véhicules touchés |
|---|---|---|
| arbre_v374 | 193,61 | fourgon ordinaire et tous les plus grands |
| benne_78 | 41,50 | camion, bus, pompiers, dépanneuse |
| muret_51 | 41,13 | camion, bus, pompiers |
| projecteurs v558, v560, v580, v582 | 51,119 ; 51,151 ; 187,119 ; 187,151 | camion, bus, pompiers, dépanneuse |
| projecteurs v639, v646 | 65,137 ; 201,137 | camion, bus, pompiers |
| conteneur_vert_v271 | 82,128 | camion, bus, pompiers, dépanneuse |
| arbre_v372 | 122,61 | bus, pompiers |
| palettes_v288, borne_v376, arbre_v373, conteneur_rouge_v200, projecteurs v559, v581, v637, v642, v651 | 196,138 ; 202,61 ; 172,61 ; 54,152 ; 42,144 ; 178,144 ; 36,128 ; 123,137 ; 36,160 | bus |
| facade_16 (bâtiment) | 190,64 | bus |

### 1.4 Ce qui tombera sur la chaussée dès qu'on réduit les trottoirs à 2 m

Le mobilier de trottoir est presque partout sur le troisième mètre, qui devient de la chaussée. Il faut le déplacer en même temps que le bord.

| Rue | Objets avec collision en plus | Lampadaires et feux (sans collision aujourd'hui) | Voitures garées |
|---|---|---|---|
| Acacias / Moulin / Gare | 2 murets / 1 muret et 1 benne / 0 | 12 / 12 / 12 | 9 / 10 / 4 |
| Avenue de l'Ouest | 3 murets, 1 benne, 4 projecteurs | 7 | 2 |
| Avenue Centrale | 4 projecteurs, 1 bitte | 24 | 10 |
| Avenue des Tours | 4 projecteurs | 15 | 5 |
| Grande Avenue | 8 arbres | 36 | 17 |
| Boulevard Lumière | 11 arbres, 4 bornes | 18 | 16 |
| Rue du Casino | 10 arbres, 6 bornes | 14 | 7 |
| Conteneurs / Docks / Quai | 6 / 8 / 14 projecteurs, 1 bitte au Quai | 0 / 0 / 3 | 2 / 3 / 6 |

Avec un trottoir de 2 m et la règle « à plus de 1 m de la chaussée », **seule la case contre la façade reste permise**. Elle est aussi celle des portes. Les arbres d'alignement du Boulevard et du Casino iront donc sur le terre-plein ou dans des retraits.

### 1.5 Ce qui se pose en cours de partie

- Voitures de police (5x2) et barrages : `policeCarSlots` et `roadblockSlots`, `map.ts:248-252` et `streets.ts`, puis `patrol.ts:114-116`. Sur la chaussée exprès, et provisoires. À élargir, sinon on passera à côté.
- Caisses des gangs : aucune ne tombe sur la chaussée aujourd'hui. `rue_gare` 90,77 et `quai_brumes` 165,159 sont sur un trottoir.
- Aucune barrière de gang n'existe dans le code. Aucune palette ni caisse fixe sur la chaussée.
- La circulation « sur rails » **traverse** les objets fixes et les voitures garées sans les voir (`traffic/flow.ts:548`, `obstacle` ne regarde que les véhicules hors rails et les gens). Les accrochages des bus sont donc visibles à l'écran mais sans choc. Le joueur, lui, se cogne.

## 2. Largeurs

### 2.1 Rue par rue, aujourd'hui

« Libre » = chaussée la plus étroite, objets et voitures garées déduits. Trottoirs : 3 m partout, sauf le côté eau du Quai (le quai de 3 m).

| Rue | Bande x,z, taille | Chaussée | Voies | Stationnement | Façade à façade min. | Libre min. (où) |
|---|---|---|---|---|---|---|
| Acacias | 0,12 94x14 | 8 | 2 x 2 m | 2 + 2 | 14 | 3 (70,19) |
| Moulin | 0,38 94x14 | 8 | 2 x 2 m | 2 + 2 | 14 | 3 (74,45) |
| Gare (fermée) | 0,64 94x14 | 8 | 2 x 2 m prévues | 2 + 2 | 14 | 2 (85,71) |
| Casino | 112,50 128x14 | 8 | 2 x 3 m | 2 au nord | 14 | 6 |
| Conteneurs | 0,126 94x14 | 8 | 2 x 3 m | 2 au nord | aucun bâtiment au sud | 6 |
| Docks | 112,126 128x14 | 8 | 2 x 3 m | 2 au nord | 14 | 6 |
| Quai des Brumes | 0,158 240x14 | 8 | 2 x 3 m | 2 au nord | 17 (bateau) | 6 |
| Avenue de l'Ouest | 40,0 14x172 | 8 | 2 x 3 m | 2 à l'ouest | 15 | 6 |
| Avenue des Tours (`avenue_est`) | 176,0 14x172 | 8 | 2 x 3 m | 2 à l'ouest | 14 | 6 |
| Grande Avenue | 0,90 240x18 | 12 | 2 x 4 m | 2 + 2 | 22 | 8 |
| Boulevard Lumière | 112,14 128x18 | 12 | 2 x 4 m | 2 + 2 | 18 | 8 |
| Avenue Centrale | 94,0 18x172 | 12 | 2 x 4 m | 2 + 2 | 18 | 8 |

La place du Marché n'a pas de chaussée. On en fait le tour par quatre rues ouvertes.

### 2.2 Les véhicules

Largeur x longueur ; rayon de braquage, en mètres. « Marge » = ce qui reste au total dans une voie de 2, 3 et 4 m, puis de 5 m.

| Véhicule | Taille | Braquage | Marge 2 m | 3 m | 4 m | 5 m |
|---|---|---|---|---|---|---|
| voiture_c (compacte) | 1,75 x 3,8 | 4 | 0,25 | 1,25 | 2,25 | 3,25 |
| voiture_a, taxi, voiture_police | 1,9 x 4,4 à 4,6 | 4,5 | 0,10 | 1,10 | 2,10 | 3,10 |
| voiture_luxe | 1,95 x 4,8 | 4,8 | 0,05 | 1,05 | 2,05 | 3,05 |
| voiture_b (fourgon) | 1,95 x 4,9 | 5,5 | 0,05 | 1,05 | 2,05 | 3,05 |
| voiture_sport / tout_terrain | 2 x 4,5 / 4,7 | 4,8 / 5 | 0 | 1,00 | 2,00 | 3,00 |
| fourgon_blinde, fourgon_intervention, ambulance | 2,2 x 5,8 | 6,5 / 6 / 5,8 | -0,20 | 0,80 | 1,80 | 2,80 |
| depanneuse | 2,2 x 6,6 | 6,5 | -0,20 | 0,80 | 1,80 | 2,80 |
| camion | 2,4 x 7,6 | 8,5 | -0,40 | 0,60 | 1,60 | 2,60 |
| camion_pompiers | 2,4 x 7,8 | 7,5 | -0,40 | 0,60 | 1,60 | 2,60 |
| bus | 2,5 x 10,6 | 10 | -0,50 | 0,50 | 1,50 | 2,50 |

Une voie d'aujourd'hui fait 1,05 à 2,1 berlines. La cible de 5 m en fait 2,6.

### 2.3 Combien de mètres manquent

Le manque se compte de façade à façade, avec des trottoirs à 2 m. Cible petite rue : 14 m sans stationnement (10 + 4), 16,5 m avec un côté, et jamais moins de 15 m. Cible principale : 14 m sans stationnement ni voie centrale, 16,5 m avec un côté, 21,5 m avec les deux (15 + 2,5 + 4). Cible avenue : 24 m sans stationnement (20 + 4), 26,5 m avec un côté, 29 m avec deux.

Moyens 1 à 5 dans l'ordre demandé : objets, trottoirs 2 m, stationnement, sens unique, façades. Le moyen 2 rapporte 2 m partout.

| Rue | Classe proposée | Manque minimum | Avec un stationnement | Complet | Moyens |
|---|---|---|---|---|---|
| Acacias | petite | 1 m (règle des 15 m) | 2,5 | 2,5 | 1 + 2 + **aucun** stationnement donnent 10 m de chaussée. Ou 4 : sens unique 7 m et un stationnement (13,5 m). 5 pour atteindre 15 m |
| Moulin | petite | 1 m | 2,5 | 2,5 | comme Acacias |
| Gare | petite | 1 m | 2,5 | 2,5 | comme Acacias, plus la réouverture |
| Casino | petite | 1 m | 2,5 | 2,5 | 1 (rien) + 2 + aucun stationnement, ou 4. 5 facile seulement au nord entre deux bâtiments |
| Avenue de l'Ouest | principale | 0 | 1,5 | 6,5 | 2 suffit pour 10 m sans stationnement |
| Avenue des Tours | principale | 1 m | 2,5 | 7,5 | 2 pour 10 m, 5 pour la voie centrale |
| Conteneurs | principale | 0 (rien au sud) | 0 | 0 | élargir vers le sud, 18 m de quai |
| Docks | principale | 1 m | 2,5 | 7,5 | 2 pour 10 m, puis reculer au nord (4 à 12 m derrière) |
| Quai | principale | 0 | 0 | 4,5 | 2, puis reculer au nord. Rien à gagner côté eau |
| Grande Avenue | avenue | 2 m | 4,5 | 7 | 1 et 2 donnent 18 m. Façades à reculer ensuite |
| Boulevard Lumière | avenue | 6 m | 8,5 | 11 | 1 et 2 donnent 14 m. Reculer au nord (hors carte, z négatif) |
| Avenue Centrale | avenue | 6 m | 8,5 | 11 | 1 et 2 donnent 14 m |

**Les largeurs qui ne passent vraiment pas, à dire à Baptiste :**

- **Avenue Centrale** en 4 voies. À l'ouest il n'y a que 1 à 3 m derrière trois des quatre immeubles, à l'est 0 à 2 m derrière les boutiques. Proposition : la classer en rue principale, 14 m de chaussée = 2 x 5 m et 4 m de voie centrale, sans toucher un seul bâtiment.
- **Grande Avenue** en 4 voies de 5 m : il manque 2 m sans aucun stationnement. Avec ce qui existe, 18 m = 4 x 4 m et un terre-plein de 2 m. Il faut choisir : voies de 4 m, ou `hangar_5` et `hangar_6` reculés de 2 m vers le sud (ils sont collés à la rue des Docks, donc rétrécis ou les Docks décalés).
- **Boulevard Lumière** en 4 voies : possible seulement en reculant les 7 bâtiments du nord de 6 à 11 m, vers z négatif. C'est du terrain vide aujourd'hui.
- **Stationnement dans les trois rues de la Banlieue et au Casino** : impossible à double sens sans reculer les façades.

### 2.4 L'effet en chaîne dans la Banlieue

`b_immeuble_1`, `b_immeuble_2` (z 26 à 38), `c_immeuble_1` (z 52 à 64) et `d_immeuble_1/2/3` (z 78 à 90) occupent toute la profondeur de leur îlot. Aucun ne peut reculer seul : il touche la rue suivante. La seule solution propre est de pousser vers le nord, où il n'y a rien.

| But | Rangée C (z 52-64) | Rangée B (z 26-38) | Rangée A (z 0-12, planque) |
|---|---|---|---|
| 15 m partout, sans stationnement | -1 m | -2 m | -3 m |
| 17 m partout, stationnement d'un côté | -3 m | -6 m | -9 m |

La rangée D et la Grande Avenue ne bougent pas. Tout ce qui est dans ces rangées suit : mobilier, cours, zones, postes, voies, trois carrefours de l'avenue de l'Ouest, et les positions sauvegardées. **Les identifiants, eux, ne changent pas.**

### 2.5 Les coins de 8 m

Avec un coin de 8 m et un trottoir de 2 m tout du long, le bâtiment d'angle doit être à 3,8 m des deux chaussées. Retrait actuel nul sur au moins un angle : `a_immeuble_1`, `a_immeuble_2`, `b_maison_1`, `b_immeuble_2`, `c_immeuble_1`, `d_immeuble_2`, `d_immeuble_3`, `facade_2`, `facade_3`, `facade_8`, `facade_12`, `facade_16`, `bureau_port_7`. Un pan coupé au rez-de-chaussée évite de les déplacer. Deux rues larges aident : le retrait nécessaire ne dépend que du trottoir et du rayon.

### 2.6 Ce qui est lié à chaque bâtiment qui pourrait reculer

« Derrière » = mètres libres derrière lui, dans l'axe de la rue citée. Chaque bâtiment a une adresse. « Portes » compte les entrées `<bâtiment>:<n>`.

| Bâtiment | Rue (derrière) | Portes, intérieur | Bien, garage, service |
|---|---|---|---|
| planque | Acacias N (bord de carte) | 1, planque | zone de repli, 4 places de garage, sortie de prison |
| a_maison_1 | Acacias N (4) | 2, logement | |
| a_maison_2 | Acacias N (4), Ouest (2) | 2, logement | bien_10, 1 garage sur le trottoir (40.1, 6.5) |
| a_immeuble_1 | Acacias N (bord), Ouest (3) | 2, logement | bien_01 |
| lot_acacias | Acacias N (2) | 1 | terrain de commerce rue_acacias |
| a_immeuble_2 | Acacias N (bord), Centrale (1) | 2, logement | bien_05 |
| b_immeuble_1 | Acacias S, Moulin N (0) | 2, logement | |
| lot_moulin | Moulin N (2) | 1 | terrain rue_moulin |
| b_maison_1 | Moulin N (4), Ouest (1) | 2, logement | |
| epicerie | Moulin N (2), Ouest (13) | 2 | commerce, braquage |
| b_immeuble_2 | Acacias S, Moulin N (0), Centrale (13) | 3, logement | bien_03, receleur_banlieue |
| c_maison_1, c_maison_3 | Gare N (4) | 2, logement | c_maison_3 : ami du téléphone |
| c_maison_2 | Gare N (4) | 2, logement | bien_11, 1 garage |
| c_immeuble_1 | Moulin S, Gare N (0), Ouest (2) | 3, logement | bien_06, boutique_banlieue |
| lot_gare | Gare N (2) | 1 | terrain rue_gare |
| c_maison_4 | Gare N (4), Centrale (2) | 2, logement | bien_12, 1 garage |
| d_immeuble_1 | Gare S, Grande Avenue N (0) | 2, logement | bien_02 |
| d_maison_1, d_maison_3 | Gare S (4) | 2, logement | |
| d_maison_2 | Gare S (4), Ouest (3) | 2, logement | bien_13, 1 garage |
| d_immeuble_2 | Gare S, Grande Avenue N (0), Ouest (3) | 3, logement | bien_07, hôpital, ami du téléphone |
| d_immeuble_3 | Gare S, Grande Avenue N (0), Centrale (3) | 2, logement | bien_04 |
| tour_a_0 | Boulevard N (bord) | 3, logement | tribunal |
| facade_0 | Boulevard N (2 puis bord) | 2, logement | bien_08 |
| facade_1 | Boulevard N (2 puis bord) | 3, logement | commissariat |
| relais_boulevard_lumiere | Boulevard N (8) | 2 | relais |
| facade_2 | Boulevard N (2), Tours E (2) | 2 | bien_19, 3 garages sur trottoir (206.6,16 ; 191,15.1 ; 188.9,4.5) |
| tour_b_1 | Boulevard N (bord) | 3, logement | avocat, intérieur recalé à la main en x 213 (`home/interior.ts:18`) |
| tour_a_2 | Boulevard N (bord) | 2, logement | bien_09 |
| facade_3, facade_4 | Boulevard S (2), facade_3 aussi Centrale (0) | 2, commerce | |
| lot_boulevard_lumiere, tailleur | Boulevard S (0) | 1 | terrain ; commerce tailleur |
| facade_7 | Boulevard S (4), Tours O (10) | 2 | bien_15, 2 garages |
| facade_8 | Boulevard S (2), Tours E (2) | 2, commerce | |
| facade_9, facade_10 | Boulevard S (0) | 2, commerce | |
| facade_11 | Boulevard S (6) | 2 | bien_20, 3 garages |
| facade_5, facade_6 | Casino N (2, 0) | 2, commerce | |
| bijouterie | Casino N (0) | 2 | gros coup |
| relais_rue_casino | Casino N (4), Tours O (6) | 2 | relais |
| horloger | Casino N (2), Tours E (8) | 2 | commerce |
| lot_rue_casino | Casino N (0) | 1 | terrain |
| facade_12 | Casino S, Centrale E (2) | 3, commerce | boutique_centre |
| facade_13 | Centrale E (0) | 2, commerce | |
| lot_place_marche | Casino S (2), Tours O (0) | 1 | terrain place_marche |
| facade_16 | Casino S (4), Tours E (6) | 3, commerce | receleur_centre |
| facade_17 | Tours E (6) | 2, commerce | |
| casino_3 | Casino S (2) | 2 | |
| facade_18 | Casino S (10) | 2, commerce | |
| relais_place_marche | Grande Avenue N (0) | 2 | relais |
| facade_15 | Tours O (0) | 2, commerce | bien_16, 2 garages |
| facade_19, facade_20, facade_21 | Grande Avenue N (2) | 3 / 2 / 2, commerce | facade_19 : concessionnaire |
| hangar_5, hangar_6 | Grande Avenue S (0), Docks N (4) | 2 / 3 | bien_17, bien_18, 6 garages chacun ; hangar_6 : receleur_port |
| lot et relais Conteneurs | Conteneurs N (8, 12) | 1 / 2 | terrain, relais |
| relais_rue_docks, cantine | Docks N (12, 10) | 2 | relais ; commerce |
| lot_rue_docks, entrepot_port | Docks S (0, 2) | 1 / 2 | terrain ; gros coup |
| relais, lot, bar_marins du Quai | Quai N (12, 8, 0) | 2 / 1 / 1 | relais, terrain, commerce |
| bureau_port_7 | Quai N (10), Tours O (0) | 1 | bien_14, 2 garages dont 1 sur trottoir (176,147.4) |

Les places de garage, portes, ruelles et sorties sont **calculées** à partir du bâtiment (`garages.ts`, `ways.ts`, `estate.ts`) : elles suivent toutes seules. Les biens gardent leur numéro `bien_XX` tant que l'ordre des listes de `estate.ts:13-60` ne change pas.

### 2.7 Sauvegardes (`SAVE_VERSION = 6`, `types.ts:35`, migrations dans `src/save/migrations.ts`)

- **Rien à faire** si l'identifiant reste : biens, logements, garages (contenu), lieux connus et GPS, habitants (`<bâtiment>/<logement>:<rang>`), PNJ, commerces, sites, contrats par bâtiment, téléphone.
- **À décaler** si un bâtiment ou une rangée bouge, car stockés en x,z : `mission.area`, `exitZone`, unités (`pos`, `prevPos`, `path`, `order`, `ai.home`, `lastSeen`), `mission.containers[].cell`, `traffic.vehicles[].pos`, `remote.missions[].pos` et `from`, `nav.search` et `nav.markers`, `crime.cases`, `traces`, `calls[].pos`, cible de contrat (`routine[].pos`), `dropoff`, vengeances, `phone.trips` et positions des messages. Une seule fonction « ancienne position vers nouvelle position » par rangée suffit.
- **Piège 1 :** `traffic.takenObjects` garde des identifiants d'objets numérotés dans l'ordre de la liste (`benne_67`, `voiture_a_v505`). Retirer ou ajouter un objet au milieu décale tous les suivants : des voitures volées réapparaissent, d'autres disparaissent. **Déplacer un objet sur place dans la liste ne change rien. Ajouter toujours à la fin**, ou donner des identifiants fixes et migrer une fois.
- **Piège 2 :** les noms `facade_n` viennent de l'ordre de `FACADES` (`decor.ts:12`). Ne jamais insérer.
- **Piège 3 :** les numéros d'entrée `<bâtiment>:<n>` suivent l'ordre d'ajout (`ways.ts:66-92`). Une porte bouchée par un déplacement décale les suivantes.
- Identifiants écrits en dur ailleurs : `data/phone-texts.json:10-11`, `data/people.json:23`, `data/contracts.json:85`, `civicplan.ts:18-22`, `home/interior.ts:18`.

## 3. Comment la ville est construite

### 3.1 Où sont les données

| Quoi | Où |
|---|---|
| Taille de la carte (240 x 190), rues, voies, feux, vitesses, eau, quartiers, zones, terrains, commerces, repères | `src/core/world/plan.ts:8` taille, `:39` `ROADS`, `:59` fin des voies de la Banlieue, `:61` feux, `:69` rues fermées, `:71` vitesses, `:73` passages, `:78` eau, `:80-155` quartiers, rues, sites, commerces, repères |
| Banlieue : bâtiments, mobilier, cours, zones et postes, dalles | `src/core/world/map.ts:30-57`, `:84`, `:120`, `:205`, `:143-156` |
| Reste de la ville : façades, labyrinthes de conteneurs, décor, voitures garées, intérieurs | `src/core/world/decor.ts:12`, `:31`, `:90`, `:158`, `:177` |
| Postes des 6 rues neuves | `src/core/world/streets.ts:23-90` |
| Assemblage : remplit `cells` et `ground` case par case | `src/core/world/city.ts:46-150` |
| Voies, carrefours, virages, passages, dalles, feux, lampadaires, graphe des piétons | `src/core/world/roads.ts` |
| Portes, ruelles, bords de rue | `src/core/world/ways.ts` |
| Biens, logements, services | `src/core/world/estate.ts:13-60` |
| Garages | `src/core/world/garages.ts` |
| Stationnement | pas de données propres : ce sont des voitures posées (`FURNITURE`, `PARKED`), le reste de la chaussée hors des voies |
| Abris | pas de données propres : `cover` de chaque asset (basse, haute, aucune), écrit dans `cells`, lu par `geometry.ts` |

Grille : `cells` (libre, basse, haute, mur, eau) et `ground` (route, trottoir, cour, intérieur, place, quai, eau), rangées en `z * largeur + x`. Une case est entièrement pleine ou vide : un objet tourné de 30 degrés n'existe pas pour elle.

### 3.2 Ce qui suppose des angles droits ou une taille fixe

**Types** : `types.ts:283` `CellRect`, `:286` `QuarterTurn`, `:308` rotation des objets, `:322` bande de rue, `:333-334` places de police ; `types-v4.ts:31` bande, `:33` axe x ou z.

**Rues et carte** (`src/core/world/`)
- `plan.ts:26-32` : voies = décalages fixes dans la bande.
- `roads.ts:9` trottoir de 3 m en dur, `:29` chaussée = bande - 6, `:56` passages, `:67` tronçons, `:94` virage = arc entre deux axes, `:174`, `:183`, `:207-261` dalles (`=== 12` pour une avenue), `:226` et `:293` limites 90 et 94 de la Banlieue en dur, `:271-295` feux et lampadaires, `:311` graphe piéton.
- `city.ts:33`, `:46` et `:64` (quai de z 108 à 172 en dur), `:150-160` façade en quatre directions ; `map.ts:19-24`, `:143-156`, `:248-252`.
- `estate.ts:61`, `:84-141` ; `ways.ts:12-28`, `:39`, `:59-92` ; `garages.ts:76` ; `civicplan.ts:22` (prison dans l'eau, 56,172) ; `patrol.ts:114-116` barrage 1x3 ou 3x1 ; `foot.ts:117` ; `visitors.ts:111` ; `population.ts:60`.

**Collisions, chemins, abris**
- `geometry.ts:20-21` 8 directions, `:54-132` tableaux de la taille de la carte, `:192-197` véhicules tournés mais marqués sur des cases, `:428` lignes de vue case par case, `:461` marche en ligne droite, `:633` et `:654` abri = l'une des 4 cases voisines.
- `traffic/common.ts:10-14` véhicule = cercles alignés, `:225` et `:238` choc contre des cases (donc un mur oblique ferait des marches d'escalier), `:284` sol sous la roue ; `player/move.ts:125-133` glissade par axe.

**Circulation**
- `traffic/plan.ts:29-60` sens de voie arrondi à 8 directions, `:151` recherche sur points entiers ; `traffic/flow.ts:75`, `:93` axe x ou z pour les feux ; `traffic/lights.ts:8` feux en deux temps ; `traffic/calls.ts:164` ; `nav/route.ts:10`, `:25`, `:47-53` ; `nav/index.ts:32`.
- `crime/emergency.ts:62-70` secours arrivant par les deux bouts d'une bande, trajet « à angle droit ». `data/crime.json:52` nomme les avenues d'arrivée.
- Déjà prêt pour les courbes : les voies sont des suites de points (`map.roads.lanes`), et la conduite tourne librement.

**Piétons** : `crowd/net.ts:13`, `:157` passage orienté x ou z, `:226-243` trame de 5 m sur la place, `:269-271`.

**Distances à un rectangle** : `query.ts:60-70` (`streetAt`, `districtAt`), `contracts/generator.ts:25`, `contracts/work.ts:259`, `npc/people/scene.ts:163`, `crime/aftermath.ts:17`.

**Rendu** : `render/city.ts:127-235` prolongement des rues hors carte (trottoir de 3 et avenue de 12 en dur), `:236-286` sol peint dans **une seule** texture pour toute la carte, `:300` carte de lumière, `:516-750` rotation par quarts de tour ; `render/skyline.ts:64-118` ; `render/index.ts:133-160` masque d'une donnée par case ; `render/aftermath.ts:184`, `:194` ; `render/live.ts:80`, `:146`, `:187` ; `render/lookout.ts:126` ; `render/water.ts:13-58` eau au sud seulement ; `render/shared.ts:11`.

**Cartes et son** : `ui/map/base.ts:76-88` (3 et 6 en dur, un rectangle par rue), `ui/map/draw.ts:60-78`, `:136-162` noms de rue à plat ou debout ; `ui/map/facts.ts:174`, `:222` ; `ui/remote.tsx:47` ; `audio/sirens.ts:66-68`.

## 4. Abris autour des 9 zones, à conserver

Nombre d'objets bas / hauts. « Fixes à déplacer » = objets de la partie 1.1 comptés à 6 m, hors voitures garées. La référence à tenir est la colonne « à 6 m » : la zone elle-même va se vider.

| Rue | Zone x,z, taille | Dans la zone | À 6 m | À 12 m | Fixes à déplacer à 6 m | Voitures garées à 6 m | Cases libres à couvert à 12 m (bas / haut / mur) |
|---|---|---|---|---|---|---|---|
| Acacias | 66,15 10x8 | 4 / 0 | **13 / 4** | 19 / 5 | 2 bas | 4 / 1 | 122 / 29 / 87 |
| Moulin | 70,41 10x8 | 3 / 2 | **9 / 7** | 15 / 10 | 2 bas | 1 / 3 | 81 / 77 / 96 |
| Gare | 74,67 10x8 | 5 / 1 | **12 / 1** | 18 / 1 | 7 bas | 1 / 1 | 85 / 14 / 140 |
| Quai | 140,161 12x8 | 1 / 1 | **8 / 3** | 11 / 6 | 3 hauts | 0 / 0 | 47 / 74 / 58 |
| Docks | 140,129 12x8 | 1 / 2 | **5 / 5** | 7 / 8 | 3 hauts | 0 / 0 | 27 / 118 / 75 |
| Conteneurs | 68,129 12x8 | 0 / 1 | **6 / 9** | 9 / 21 | 3 hauts | 0 / 0 | 34 / 227 / 0 |
| Boulevard | 142,17 12x12 | 7 / 1 | **12 / 3** | 14 / 5 | 0 | 4 / 0 | 92 / 28 / 99 |
| Casino | 200,53 12x8 | 5 / 0 | **11 / 1** | 14 / 3 | 0 | 3 / 0 | 91 / 12 / 104 |
| Place du Marché | 142,71 12x12 | 3 / 0 | **14 / 3** | 28 / 6 | 0 | 0 / 0 | 224 / 19 / 48 |

- Avec les emplacements de 1.1, les abris fixes restent à 6 m sauf aux **Docks** (2 conteneurs partent à 8 et 12 m) et au **Quai** (1 sans place). Là, il faut remettre 2 et 1 abris hauts plus près : pile de caisses contre une façade, ou élargir du côté libre et garder les conteneurs hors de la bande.
- Au Boulevard et au Casino, bornes et arbres comptent beaucoup : les déplacer (1.4) touche autant les combats que les bennes.
- **Choix conseillé pour les zones** : garder les mêmes mesures mais les décaler ou les agrandir pour couvrir un trottoir et une cour, là où les abris iront. Les postes des ennemis (`PLANS`, `streets.ts`) sont comptés depuis le bord de la bande : ceux entre 2 et 12 m seront debout sur la chaussée.
- Les taux de réussite par rue ne sont pas mesurés ici, seulement les abris.

## 5. Le contrôle réutilisable

`/private/tmp/claude-501/s/305275674002/scratchpad/grande-carte/rues/controle-rues.mjs`. **Ce dossier est temporaire : à copier dans `tools/` ou `scripts/` par un agent autorisé**, puis à brancher sur `npm run check`.

```
node controle-rues.mjs --projet /Users/baptiste/Desktop/game-solo
  --rapide        sans les parties C et D : 1,5 s au lieu de 33 s
  --sans-garees   seulement ce qui est fixe
  --strict        échoue s'il reste un blocage ou un objet sur la chaussée
  --vehicules bus,camion      --json resultat.json
```

Il lit la carte assemblée : suites de points des voies (n'importe quel angle), cases, objets. Il devra lire les nouvelles formes quand la grille ne sera plus la vérité des chocs. Le gabarit est la vraie taille, pas la forme réduite de 10 % prévue.

À côté : `inventaire.mjs` (bâtiments au bord, liens, mobilier, garages, emplacements proposés), `resultat.txt`, `resultat-sans-garees.txt`, `inventaire.txt`.

### Résultat actuel

| Contrôle | Résultat | Sans voitures garées |
|---|---|---|
| A. 204 voies, traversées et virages existants x 15 véhicules (3 060 passages) | **182 bloqués**, dont 109 pour des véhicules admis dans la rue | 49 |
| B. 24 voies et virages absents (est de la Banlieue, Gare) x 15 (360) | **272 bloqués** | 226 |
| C. Traverser les 12 rues au volant, sans marche arrière (180) | **45 impossibles** sur la chaussée, 36 même par les trottoirs | 11, puis 7 |
| D. 92 virages existants au volant, bus | 45 sur la chaussée, 32 en montant sur le trottoir, 15 impossibles | 52, 38, 2 |
| D. 92 virages existants au volant, camion | 82, 5, 5 | 89, 3, 0 |
| D. 92 virages existants au volant, les 8 voitures (fourgon ordinaire compris) | tous passent | tous passent |
| F. Objets fixes sur la chaussée | **32** | 32 |
| G. Adresses à plus de 15 m d'une voie | **10** | 10 |

- A et B suivent le trajet « sur rails » de la circulation (l'avant suit la voie, l'arrière traîne). C et D cherchent un vrai trajet au volant avec le rayon de braquage du véhicule.
- Par véhicule en A : bus 45, pompiers 33, camion 31, dépanneuse 24, fourgon blindé, fourgon d'intervention et ambulance 12 chacun, fourgon ordinaire 3, luxe, taxi, police, sport et tout-terrain 2 chacun, berline et compacte 0.
- **Tous les virages sont plus serrés que le braquage du bus et du camion** (92 sur 92), et 20 sur 92 pour une berline. Le bus mord le trottoir dans 52 virages (jusqu'à 1,96 m) et la voie d'en face dans 50 (jusqu'à 2,65 m).
- Adresses loin d'une voie : `lot_acacias` 25,5 m, `lot_gare` 25 m, `d_immeuble_1`, `d_maison_1`, `d_maison_3` 19,5 m, `c_maison_1/2/3` 18,5 m, `facade_14` 17,5 m (place du Marché, normal), `d_maison_2` 16 m. Rouvrir la Gare et prolonger les voies de la Banlieue règle les 9 premières.

**Limites.** C et D avancent par pas de 0,8 m et 6 degrés : un passage très juste peut être déclaré bloqué à tort, à 0,2 m près. Le détail de chaque endroit bloquant est dans `resultat.txt`, section « Ce qui bloque ». Rien n'a été conduit dans le jeu : la prise en main (réponse, freinage, caméra) du point 5 reste à faire.

## 6. À trancher avant de commencer

1. Petites rues : double sens sans stationnement (14 m, sous la règle des 15 m), sens unique avec stationnement (13,5 m), ou rangées poussées vers le nord de 3 ou 9 m. Conseil : pousser de 3 m, double sens, sans stationnement dans la rue, voitures dans les cours.
2. Avenue Centrale en rue principale à voie centrale, et Grande Avenue en 4 voies de 4 m : accord de Baptiste nécessaire, car plus étroit que sa demande.
3. Boulevard : reculer les 7 bâtiments du nord vers z négatif.
4. Zones à prendre : les laisser sur la chaussée, ou les étendre aux trottoirs et cours.
5. Voitures garées : 91 à retirer ou à remettre dans des bandes de 2,5 m. Combien doivent rester à voler ?
