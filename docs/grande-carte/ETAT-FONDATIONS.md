# État des fondations avant la grande carte

Lecture du code au commit `a5c257f` (branche `reparations`). Aucun fichier du jeu n'a été modifié. D'autres agents écrivaient en même temps dans `crime`, `crowd` et `phone` : dans ces dossiers, un numéro de ligne peut avoir glissé de quelques lignes.

**Gravité.** `BLOQUANT` : le jeu plante ou devient faux dès que la carte grandit. `LENT` : ça marche mais dépasse les budgets. `FAUX` : une règle change de sens. `MINEUR` : à reprendre au passage.

**Mesuré / estimé.** Ce qui est marqué « mesuré » vient d'essais lancés hors du projet, sur ce Mac, avec le vrai code. La carte géante des essais est la ville actuelle recopiée 25 fois (1 200 × 1 000 cases). Le reste est lu dans le code ou calculé.

## 0. À faire avant la vague 1, pas après

La vague 1 va retirer des bennes, déplacer des bancs et reculer des façades. Or des choses sauvegardées dépendent de ces objets. Mesuré, en retirant de la carte tous les bancs et toutes les bennes (63 objets) :

| Ce qui change | Résultat |
|---|---|
| Fenêtre de cambriolage | 3 maisons sur 40 : `d_maison_2`, `facade_15`, `facade_12` |
| Plan intérieur complet (pièces, meubles, cachettes) | 2 maisons : `d_maison_2`, `facade_12` |
| Retirer les arbres et lampadaires, ou les voitures garées | aucune des 40 maisons ne change |

Donc, **en tout premier travail de la vague 1** :
1. Figer dans des données la porte et la fenêtre des 40 maisons, relatives au coin du bâtiment (section 4.2).
2. Donner un identifiant écrit à chaque objet du décor avant d'en retirer un (section 4.4).
3. Garder un relevé de référence (400 habitants, 40 maisons) et le comparer après chaque vague. Les scripts d'essai existent déjà, dans `/private/tmp/claude-501/s/305275674002/scratchpad/` (`exp.mjs`, `poids.mjs`, `big.mjs`). Ce dossier est temporaire : à reprendre vite en `tools/check-stability.mjs`.

---

## 1. Tout ce qui suppose une petite ville

### 1.1 L'origine en (0 ; 0) : BLOQUANT

La vieille ville garde ses coordonnées. Dans le plan elle va de x 480 à 720 et de z 780 à 970, donc le monde ira de **x -480 à 720 et de z -780 à 220**. Aujourd'hui, une position négative veut dire « hors de la carte », et la case se calcule par `cz * largeur + cx`. `map.width` ou `map.depth` apparaît sur 80 lignes dans 27 fichiers, dont 15 de `src/core`.

| Domaine | Endroits |
|---|---|
| Taille en dur | `src/core/world/plan.ts:8` (`CITY_SIZE` 240 × 190), `world/city.ts:21, 31-49, 64, 162, 193-196`, `world/map.ts:20-21, 175` |
| Type | `src/core/types.ts:459-497` : `MapDef` a `width` et `depth`, pas d'origine |
| Grille, vue, abri | `world/geometry.ts:147, 155, 163, 179, 182, 207, 245, 265, 295, 301, 320-323, 406, 432-455, 611-618, 641, 658, 668, 705` |
| Conduite | `traffic/common.ts:286` (dehors = eau, donc la voiture coule), `traffic/plan.ts:32-66, 74-83, 129, 165, 191`, `traffic/flow.ts:204` |
| Piétons | `crowd/net.ts:48, 169, 226-228, 252, 378-382, 423`, `ai/flee.ts:15-16` |
| Combat | `combat/attack.ts:209-210`, `combat/move.ts:50, 57` |
| Monde | `world/garages.ts:63-73, 191-193`, `world/ways.ts:36`, `world/patrol.ts:133`, `world/foot.ts:72, 94-96`, `world/estate.ts:81, 128-129`, `nav/index.ts:73, 237`, `nav/route.ts:40` |
| Clé de case | `world/home/interior.ts:130` : `z * 1000 + x` se trompe dès que x est négatif ou dépasse 999. Discret : le plan se construit, mais des meubles se superposent |
| Cartes | `ui/map/base.ts:44-46, 68, 82-86`, `ui/map/big.tsx:69, 116-118`, `ui/map/facts.ts:169`, `ui/phone/plan.tsx:26`, `ui/places.ts:134` |
| Rendu | `render/camera.ts:105-106, 119-120, 152, 173-174`, `render/index.ts:133-160, 581-665, 710, 762-790, 1519`, `render/city.ts:127-231, 372`, `render/skyline.ts:77-120`, `render/district.ts:16-38`, `render/water.ts:14, 56`, `render/weather.ts:98, 117`, `render/tape.ts:34`, `render/aftermath.ts:173`, `render/demo.ts:118-119` |

### 1.2 Mémoire et temps qui suivent la surface

La surface passe de 45 600 à 1 200 000 cases, soit × 26.

| Quoi | Où | Aujourd'hui | À 1 200 × 1 000 | Gravité |
|---|---|---|---|---|
| Tables de recherche de chemin (tas de 8 fois la surface) et zones | `world/geometry.ts:115-133` | environ 6 Mo | **+ 150 Mo, mesuré** | LENT |
| Reconstruction complète de la grille (début de sortie, changement de scène) | `geometry.ts:111-137` | 4 à 5 ms, mesuré | **95 à 115 ms, mesuré** : l'image se fige | LENT |
| Zones refaites quand un passage se ferme (une voiture garée suffit) | `geometry.ts:206-240, 262-291` | sous 4 ms | jusqu'à plusieurs dizaines de ms, au hasard du jeu | LENT |
| Chemin long, dans un couloir dégagé | `geometry.ts:470-576` | 0,5 à 5 ms | 5 à 8 ms pour 720 à 960 m, mesuré ; plus avec des détours | LENT |
| Chemin au volant : A* sur la carte entière, à l'angle près | `traffic/plan.ts:29-67` | 2 Mo | environ 40 Mo, et refait à chaque voiture prise ou garée (`plan.ts:69`) | LENT |
| Carte de lumière, 3 points par mètre | `render/city.ts:297-325` | environ 28 Mo | **environ 410 Mo de mémoire et 100 Mo de carte graphique** | BLOQUANT |
| Image du sol, 4 096 points au plus | `render/city.ts:236-240` | 10 points par mètre | 3 points par mètre : sol flou partout, vieille ville comprise | BLOQUANT |
| Relief des toits, 4 points par mètre | `render/skyline.ts:12, 78-94` | 1,5 Mo | 23 Mo, calculés d'un bloc au chargement | LENT |
| Masque de vue et des quartiers | `render/index.ts:133-152`, `render/district.ts:15-34` | 1 Mo | 29 Mo, et `districtAt` appelé 1,2 million de fois au démarrage | LENT |
| Ville construite d'un seul coup | `render/city.ts:485-718` | quelques secondes | tout le chargement d'un bloc | BLOQUANT |
| Décor fusionné : tous les triangles d'une matière dans un seul tampon | `render/chunks.ts:40-60, 91-111` | bien | la liste des triangles vus est recopiée à chaque bloc de 32 m qui entre : à 40 m/s, presque à chaque image | LENT |
| 32 toits à la fois | `render/city.ts:121, 774` (`MAX_ROOFS`) | une erreur arrête le chargement au 33e bâtiment dont le toit s'ouvre | dépassé dès les nouveaux immeubles : à limiter aux morceaux proches | BLOQUANT |
| Fausse ville autour de la carte | `render/city.ts:163-233` | utile | à retirer : de vrais quartiers y seront | FAUX |
| Fond des cartes : un canevas par quartier, 16 points par mètre | `ui/map/base.ts:26, 33-66` | 3 quartiers | un quartier de 300 m = 4 800 × 4 800 points, soit 92 Mo ; × 9 × 3 niveaux | BLOQUANT |
| Extension d'un quartier jusqu'à ses voisins | `ui/map/base.ts:41-47` | 3 rectangles | ne marche pas avec des contours quelconques | BLOQUANT |

### 1.3 Boucles sur toute la ville ou tous les habitants

| Quoi | Où | Gravité |
|---|---|---|
| **La circulation se tire au sort sur toute la ville**, puis on garde la voie si elle est entre 45 et 105 m. Avec 26 fois plus de surface, 6 essais ne trouvent presque jamais : **rues vides autour du joueur** | `traffic/flow.ts:854-858`, `data/traffic.json` (`spawnMin`, `spawnMax`) | BLOQUANT |
| Chaque pas remet à zéro toutes les voies | `traffic/flow.ts:171-220` | LENT |
| Conflits entre voies calculés deux à deux au chargement (204 voies aujourd'hui, 1 500 à 2 500 demain) | `traffic/flow.ts:84-106` | LENT |
| Toutes les voies parcourues à chaque appel | `traffic/index.ts:203-212`, `traffic/calls.ts:161, 288`, `nav/route.ts:175-220`, `world/estate.ts:118-126`, `world/patrol.ts:65`, `world/armored.ts:40` | LENT |
| **« La rue la plus proche » parcourt toutes les rues et sert de réponse universelle** (81 lignes, 42 fichiers). Aucune notion de « nulle part » : un point sur l'autoroute ou aux Lilas serait dans une rue de gang | `query.ts:60-73` | FAUX, le plus répandu |
| Boucles sur toutes les rues à chaque pas ou presque | `ai/gang.ts:244`, `world/missions.ts:43-80`, `world/population.ts:26-219`, `world/sortie.ts:263, 406`, `crowd/reputation.ts:29`, `ai/drive.ts:194`, `ai/police.ts:80`, `npc/react.ts:281`, `world/spawn.ts:165-168` | LENT (9 à 27 : supportable), FAUX pour les entrées |
| Graphe des trottoirs : recherche de doublon en O(n²) | `world/roads.ts:311-343`, `crowd/net.ts:204-220, 342-349` | LENT |
| Un trajet complet gardé en mémoire par destination, sans limite | `crowd/net.ts:64-88`, `npc/people/day.ts:266-269` | LENT : 677 nœuds aujourd'hui, mesuré. Avec 10 000 nœuds et 400 destinations, 48 Mo |
| Réseau à pied : `longPath` cherche le minimum à la main | `world/geometry.ts:529-576` | LENT |
| `housed` parcourt tous les bâtiments ; `wayAt` et `buildingAt` aussi | `nav/route.ts:134`, `nav/index.ts:32, 39, 140` | LENT |
| Horaires de tous les habitants : 24 ms pour 400, mesuré ; environ 55 ms pour 900, plus avec 10 fois plus de nœuds. En une fois, à l'heure ronde | `npc/people/index.ts:109-129, 180-190` | LENT : à étaler |
| Témoins et gestes : tous les occupants, tous les commerces, chaque seconde | `npc/people/scene.ts:79, 191` | LENT |
| Marcher de trottoir en trottoir : `perStep` 4 habitants par pas | `data/people.json` | 900 vus en 11 s au lieu de 5 : acceptable |

### 1.4 Listes fixes, « 3 quartiers », « 9 rues »

| Quoi | Où | Gravité |
|---|---|---|
| Listes fermées dans les types | `types.ts:119` quartiers, `:123` gangs, `:130` rues, `:138` lieux, `:142` boutiques ; `types-v4.ts:19` voies ; `FENCE_IDS` (`types-v3.ts`), `CIVIC_IDS` | BLOQUANT |
| Plan écrit à la main | `world/plan.ts` (routes, feux, passages, rues, quartiers), `world/streets.ts:23-90` (tous les postes), `world/decor.ts`, `world/city.ts:122-130` | à garder pour la vieille ville |
| « Port » sinon « Centre » | `world/streets.ts:97` | BLOQUANT |
| Rue voisine = numéro d'avant ou d'après dans la liste | `ai/civil.ts:121-127` | FAUX |
| Teintes de quartier : deux masques, « la Banlieue est ce qui reste » | `render/district.ts:8-41`, `render/city.ts:131-134, 168-206, 621-627, 720-728`, `render/index.ts:1098`, `render/shared.ts:131` | FAUX : la campagne serait une banlieue |
| Sons | `audio/district.ts:4-74`, `audio/hours.ts:46` | FAUX |
| Interface | `ui/store.ts:80`, `ui/guide.tsx:74`, `ui/hideout.tsx:87-308`, `ui/events.ts:55`, `ui/map/draw.ts:59-199`, `ui/map/base.ts:15`, `phone/friends.ts:118` | FAUX |
| Couleur d'un gang par quartier dans la reprise d'anciennes parties | `save/migrations.ts:151` | figé, à laisser |
| Objectif « La ville est à nous » : 3 quartiers contrôlés, n'importe lesquels | `economy/milestones.ts:19`, `data/milestones.json:21` | FAUX : doit rester les 3 d'origine |
| Prestige : même compteur | `data/prestige.json:2` | FAUX : passe à 6 sur 9 et 30 biens, sauf droits acquis |
| « Rues prises » = banlieue + port + centre | `economy/milestones.ts:14-18` | FAUX |
| `allKnown` : tout est connu | `nav/known.ts:34`, `migrations.ts:134`, `milestones.ts:31` | FAUX : dévoilerait aussi les 8 nouveaux quartiers |
| Nombre d'objectifs par version, par position dans la liste | `query.ts:108-110` | MINEUR : ajouter à la fin seulement |

### 1.5 Entrées de la ville, distances, durées

**Les secours et la police n'arriveraient plus. BLOQUANT.** Une entrée est aujourd'hui « une voie qui commence au bord de la carte » (`roads.ts:131`, `entry: !origin`), et une sortie « une voie sans suite » (`traffic/calls.ts:285-292`). Quand les avenues se prolongent, la vieille ville n'a plus ni entrées ni sorties. Touchés : `traffic/calls.ts:158-173, 550`, `world/patrol.ts:65`, `world/armored.ts:40`, `crime/emergency.ts:61-67` (bouts d'une voie droite), `ai/police.ts:80`, `ai/flee.ts:32-45`.

| Durée ou distance | Où | À 1 200 m |
|---|---|---|
| Équipe à distance : ligne droite, 4 m/s | `data/remote.json` (`speed`), `combat/remote/forecast.ts:186` | 5 min au lieu de 90 s : règle des 9 m/s au-delà de 200 m |
| Alerte avant l'attaque d'une rue : 120 s fixes | `data/missions.json:6` (`warning`), `world/missions.ts:91-97` | doit devenir 2 min + trajet, 5 au plus |
| Attaques espacées d'au moins 360 s entre deux rues, chaque rue toutes les 1 500 à 2 400 s | `data/missions.json:6` (`minGap`), `world/missions.ts:39-48` | avec 27 rues tenues, la file sature : une attaque toutes les 6 minutes, sans répit. À plafonner |
| Alerte d'une équipe à distance : 90 s avant la fin | `data/remote.json:8` (`alertTime`) | trop court pour la rejoindre d'un autre quartier |
| Police : 34 à 38 s sur place | `data/police.json` | venue d'un poste ou d'une patrouille de secteur |
| Secours : distance à angle droit, 11 m/s, un bord précis par service | `crime/emergency.ts:70-73`, `data/crime.json:52` | 200 s d'un bout à l'autre |
| Trajet jugé trop long : 50, 45, 64, 82 s | `traffic/calls.ts:43-46` | toujours dépassé : les véhicules se garent en route |
| Visiteurs : 45 s et 120 s | `world/visitors.ts:50` | abandon en chemin |
| Trajets du téléphone : 9 m/s, abandon à 300 s | `data/phone.json:36` | 130 s : tient, à revoir |
| Trajet d'un habitant plafonné à 1,2 h | `data/people.json` (`metersPerHour`, `travelMax`) | il se téléporterait : lui donner un travail proche ou le bus |
| Événements entre 30 et 80 m, affrontements partout | `data/city.json` | affrontements et contrats à garder surtout sous 400 m |
| Apparition 45 à 105 m, disparition à 125 m | `data/traffic.json` | à 40 m/s, 105 m = 2,6 s : à allonger vers l'avant de la voiture |
| **Un pas de simulation à 145 km/h = 2 m**, sans pas intermédiaire | `traffic/drive.ts:166-169` | on traverse un mur d'un mètre : découper le déplacement en pas de 0,5 m |

### 1.6 Identifiants fondés sur un numéro d'ordre

| Identifiant | Où | Dans la sauvegarde ? |
|---|---|---|
| Bâtiment `facade_<n>`, `<modèle>_<n>` | `world/city.ts:122-124` | oui, partout |
| Objet `<modèle>_<compteur>`, `<modèle>_v<longueur de la liste>` | `world/map.ts:84`, `world/city.ts:130` | oui : `traffic.takenObjects`, `vehicle.memo.objet`, photos |
| Bien `bien_01` à `bien_20` | `world/estate.ts:131` | oui |
| Entrée `<bâtiment>:<n>` | `world/ways.ts:73` | oui (`nav`) |
| Voie et carrefour = position dans la liste | `world/roads.ts:107-113` | oui : `vehicle.lane.id`, `route`, `memo.voie`. Le décalage des feux aussi (`id * 11`) |
| Lieu de passage = position dans la liste | `map.walkSpots`, `Walker.spot` | non (la foule n'est pas gardée), mais change les promenades |
| Meuble = position dans le plan | `interior.ts:149` | oui : fouilles |
| Pièce = position dans le plan | `nav.rooms` | oui |
| Rang d'une maison ouverte, d'un habitant | `render/city.ts`, `roster.ts:72` | non, mais ordonne les liens |

---

## 2. Ce qui suppose des angles droits

Le mot `axis` apparaît sur 115 lignes dans 28 fichiers.

### Dans la simulation

| Quoi | Où | Travail |
|---|---|---|
| Rectangles droits et quarts de tour pour tout | `types.ts` : `CellRect` et `QuarterTurn` dans les bâtiments, objets, rues (bande, zones, entrée, sortie, places de police), planque, relais, maisons, biens, voies, carrefours, passages, quartiers | garder pour l'ancien, ajouter une forme libre à côté |
| Rues | `world/roads.ts` en entier (343 lignes) : bandes, croisements, arcs, dalles, feux, lampadaires, trottoirs | générateur neuf ; l'ancien reste pour la vieille ville |
| Feux par axe x ou z | `traffic/lights.ts`, `traffic/flow.ts:93-96`, `crowd/net.ts:157`, `render` (`signal`) | phase par branche |
| Passages piétons | `crowd/net.ts:145, 260-290` | segment orienté au lieu d'un rectangle |
| Façade, porte, enseigne | `world/city.ts:150-161`, `world/estate.ts:61-92`, `world/ways.ts:23-71` | angle libre |
| Plan intérieur | `world/home/interior.ts:43-170` : cloisons sur les cases | le plan reste droit **dans son repère**, voir 5.6 |
| Champ de circulation arrondi à 8 directions | `traffic/plan.ts:60-61` | angle réel |
| Mur oblique = escalier de cases | `world/geometry.ts` | correct pour marcher et voir, à 0,5 m près |
| Choc de voiture : direction tirée des cases | `traffic/common.ts` (`touch`) | **une voiture qui longe un mur oblique accrocherait à chaque marche.** Il faut de vrais segments |
| Abri cherché dans 4 directions | `geometry.ts:636-752` (`coverCode`, `bestAround`) | 8 directions, ou normale du mur |
| Une seule voie par sens | `Lane.opposite`, `traffic/flow.ts` (dépassement en face) | voies parallèles : `left`, `right`, changement de voie |
| Itinéraire à pied : rectangles de voie | `nav/route.ts:45-58` | utiliser le graphe des trottoirs |
| Départ des secours | `crime/emergency.ts:63-66` | entrée explicite |

### Dans le rendu et l'interface

Dalles de route (`render/city.ts:127-300`), ville factice autour (`163-233`), lumière au pied des murs (`LightMap`), relief des toits (`skyline.ts:110-111`, table de 4 angles), eau en rectangles (`render/water.ts`), fond des cartes (`ui/map/base.ts:60-107`), voies et zones (`ui/map/draw.ts`), ruban de police.

### Déjà prêt

Bonne nouvelle, le cœur de la circulation accepte les courbes : `Lane.points` est une ligne brisée, avec `pointAt`, `headingAt`, `project`. La physique des voitures est libre. Les voitures garées de biais sont déjà posées dans la grille (`geometry.ts:186-200`), même méthode à prendre pour un bâtiment oblique. Les trajets de piétons sont des lignes brisées. `EntranceDef.heading` et `Placed.rotY` sont libres.

---

## 3. Sauvegarde

### 3.1 Ce qui pèse aujourd'hui

Pire cas de `tools/check-save.mjs`, mesuré : **2,31 Mo**.

| Poste | Ko | Part | Détail |
|---|---|---|---|
| Téléphone | 1 603 | 69 % | 3 000 messages (60 contacts × 50) : 1 502 ; contacts et historique : 90 ; photos : 5 |
| Habitants | 472 | 20 % | 400 × 8 souvenirs : 463 ; rumeurs : 9 |
| Dossiers | 147 | 6 % | 15 affaires de 8,6 Ko : 129 ; traces : 11 ; archives : 7 |
| Sortie en cours | 54 | 2 % | 30 personnes de 1,6 Ko : 49 ; conteneurs : 3 |
| Ville | 14 | 1 % | journal : 7, et sa copie `memo.presse` : 7 |
| Maisons, biens, hommes, reste | 19 | 1 % | |

**Le gros poste est le téléphone, pas les habitants.** Les vraies parties de `tools/saves` pèsent 5 à 100 Ko.

### 3.2 Avec 900 habitants

Sans rien changer : habitants 1,05 Mo, listes plus longues environ 0,02 Mo, soit **environ 2,9 Mo**. La limite tiendrait de justesse, sans aucune place pour les meubles et les étages du chantier suivant.

**Proposition : réécrire en abrégé au moment d'enregistrer** (`toSaved`) et déplier à la lecture (`decode`). L'état en jeu ne change pas, aucun autre module n'est touché.

| Mesure | Avant | Après | Comment |
|---|---|---|---|
| 900 habitants | 1,11 Mo | **0,35 Mo** (mesuré sur un exemple) | souvenir = liste de 7 valeurs, dates à 0,1 s, poids à 0,01 |
| 3 000 messages | 1,42 Mo | **1,01 Mo** (mesuré sur un exemple) | message = liste de valeurs ; les champs vides disparaissent |
| Messages lus de plus de 3 jours, au-delà de 20 par contact | | 0,4 à 0,5 Mo au total | à valider par Baptiste : cela retire de vieux messages |
| Copie du journal | 7 Ko | 0 | ne garder que les numéros |
| Maison ou bien jamais touché | 60 o | 0 | `complete()` le recrée déjà |
| Meubles à venir | | 0,02 Mo pour 1 000 meubles | 5 nombres, environ 20 caractères chacun |

**Cible au pire cas : environ 1,8 Mo sans perdre un message, environ 1,2 Mo en retirant les vieux messages lus** (calculé à partir des tailles ci-dessus). Reste donc plus d'1 Mo pour la suite. Attention : `check-save.mjs` exige une relecture identique. L'arrondi doit se faire une fois, dans l'état attendu comme dans l'état écrit.

### 3.3 Le vrai plafond est le navigateur

`src/save/local.ts` écrit dans `localStorage`, environ 5 millions de caractères au total, et garde chaque partie en double (`clan.precedente.`). Deux copies de 2,31 Mo en prennent déjà 4,6. S'y ajoutent la copie « avant conversion » demandée, et trois emplacements dans le chantier suivant : **impossible sans IndexedDB**.

- IndexedDB derrière `SaveStore` dès la version 7, avec reprise automatique des clés actuelles, qui ne sont effacées qu'après relecture réussie.
- L'écriture à la fermeture de la page doit rester immédiate (`local.ts:130`). Garder donc `localStorage` pour **une seule** partie, la courante, en abrégé ; IndexedDB reçoit les copies et les autres emplacements. Au chargement, la plus récente gagne.

### 3.4 Lié à une position ou à un bâtiment

Les coordonnées de la vieille ville ne bougent pas : **rien n'est à décaler en bloc.** Seul compte ce qui touche un bâtiment reculé, un objet retiré ou le réseau de voies refait.

| À traiter en version 7 | Champs |
|---|---|
| **À recalculer** | `mission.area` : le rectangle de l'ancienne carte entière y est écrit (`world/sortie.ts:81`). Sans reprise, une partie chargée en pleine sortie reste enfermée dans l'ancien cadre |
| **À compléter, sinon plantage** | `streets`, `districts`, `shops`, `sites`, `fences`, gangs, et `mission.sortie.fronts` pour les nouvelles rues : `frontOf` rendrait `undefined` (`query.ts:56`). `complete()` ne les remplit pas aujourd'hui |
| **À rattacher à la voie la plus proche** | `traffic.vehicles[].lane.id`, `route`, `memo.voie`, `accord`, `chemin`, `rejoint`, `objet`. La circulation ambiante n'est pas gardée ; restent équipe, police et secours |
| **À poser sur la case libre la plus proche** | `mission.units` : `pos`, `prevPos`, ordres, `ai.home`, `lastSeen` ; véhicules et leur but ; conteneurs, objets, feux, fumées ; `npc.bodies` ; `crime.traces`, `cases`, `calls` ; `remote.missions` ; `city.events`, affrontement ; `phone.trips`, `deals`, `incidents` ; `nav.target`, repères, zone de recherche |
| **Avec le bâtiment s'il recule** | `exitZone`, `captureZone`, `sortie.dropoff`, places de garage, traces et corps en intérieur, maison ouverte (`homes.active`) |
| **Par identifiant, rien à faire si les identifiants sont figés** | `homes.list`, `estate.list`, `businesses`, `people.list`, `nav.places`, `nav.rooms`, contacts, contrats, dossiers |
| **À réinterpréter** | `nav.allKnown` devient « l'ancienne ville est connue » : remplir `nav.districts` et `nav.places` avec les 3 quartiers, puis passer à faux |
| **Droits acquis** | noter dans la partie que « La ville est à nous » et le prestige ont été atteints avant l'agrandissement |

---

## 4. Graine et stabilité

Tous les tirages partent d'un texte (l'identifiant), jamais de la partie. C'est solide **tant que l'identifiant et la liste autour ne bougent pas**.

### 4.1 Les habitants : BLOQUANT, mesuré

| Ajout à la carte | Habitants inchangés sur 400 | Ce qui change |
|---|---|---|
| **Un seul immeuble** | **16** | 26 disparaissent, 357 changent de proches, 115 de travail |
| **Un seul commerce** | **136** | 246 changent de proches, 83 de travail, 48 de lieu habituel |

Causes dans `src/core/npc/people/roster.ts` : logements remplis tour par tour puis coupés à 400 (`62-88`), travail distribué chacun son tour (`91-97`), lieux habituels tirés dans toute la liste (`98-102`), liens tirés de proche en proche (`119-139`). Le modèle, donc le prénom, dépend du quartier, lui-même déduit de la rue la plus proche (`73`, `166`) : une rue neuve plus proche suffit à changer un nom.

**Solution : deux promotions.**
1. La première est construite exactement comme aujourd'hui, avec les listes de la vieille ville marquées `origin: true` et un effectif figé de 400.
2. La seconde ajoute 500 places avec les seules nouvelles listes. Les numéros suivent, jamais mêlés.
3. Quelques liens et emplois entre les deux sont ajoutés **après**, sans rien retirer. Un ancien habitant peut gagner un proche, jamais en perdre un.
4. `streetId` et `districtId` des 75 bâtiments actuels sont écrits dans les données, plus calculés.

### 4.2 Les plans de maison

Le plan part de la porte et de la fenêtre, choisies comme « la première case dont le dehors est libre » (`world/estate.ts:81-101`). Un objet devant une façade change donc la maison entière (section 0). Le code a déjà dû corriger un cas à la main (`interior.ts:18`, `MOVED`).

**Solution :** porte et fenêtre des 40 maisons écrites en données, relatives au bâtiment. Une façade qui recule emporte tout. Attention : un bâtiment dont la **taille** change change de plan ; reculer, oui, rétrécir, non. Ne plus toucher `HOMES.modules`, `plans`, `roomArea` et le poids des tailles : les nouveaux types de logement ont leurs propres tables. Ajouter au plan un numéro de version de générateur, écrit avec chaque bâtiment.

### 4.3 Rues et adresses

`streetAt` choisit la rue la plus proche : une rue neuve à la frontière capterait des maisons, biens et services existants (`estate.ts:105, 131, 141`). Les Terrasses, les Fonderies et la Corniche touchent la vieille ville. Même solution : adresse écrite pour tout ce qui existe.

### 4.4 Objets et ordre des listes

Retirer un objet décale le numéro de tous les suivants du même modèle. Solution : une fois pour toutes, écrire l'identifiant actuel dans les données ; un objet retiré laisse son numéro inutilisé. Règle générale : **on n'insère jamais au milieu d'une liste, on n'y réutilise jamais un nom.**

### 4.5 Ce qui peut changer sans gêner

Les tirages futurs (prochain événement, prochain contrat) dépendent de listes plus longues : normal. Les promenades des habitants changent un peu, sans rien casser. Exception : les horaires des 65 habitants des maisons cambriolables, que le joueur a pu noter, doivent rester ; ils viennent de `residents.ts` et ne dépendent pas de la carte.

---

## 5. Proposition de fondations pour la vague 2

Principe : **la vieille ville garde son code et ses données ; le neuf arrive à côté et les deux produisent les mêmes objets** (`Lane`, trottoirs, carrefours, bâtiments). Tailles des travaux : petit (un ou deux fichiers), moyen (un module), gros (plusieurs modules).

### 5.1 Origine et accès à la carte

- **Choix :** `MapDef` reçoit `x0` et `z0`. Quatre fonctions dans `query.ts` : `inMap(map, x, z)`, `cellIndex(map, cx, cz)`, `cellAt(map, x, z)`, `groundAt(map, x, z)`. Plus aucun calcul de case ailleurs.
- **Écarté :** décaler toute la ville vers les positifs. Il faudrait convertir chaque position de chaque sauvegarde, et le document l'interdit.
- **Coût :** moyen, environ 80 lignes dans 27 fichiers, mécanique. **Risque :** faible, en gardant d'abord `x0 = z0 = 0` puis en passant à -480 et -780 avec du vide autour.

### 5.2 Grille et morceaux de 100 m

- **Choix :** la ville entière reste une grille d'un mètre, mais en octets (`Uint8Array`, cases et sol : **2,4 Mo en tout**), jamais modifiée. Tout ce qui bouge (zones, chemins, vues, voitures garées, champ de conduite) vit dans **une fenêtre glissante de 256 × 256 m** autour du joueur, recentrée quand il approche à moins de 64 m du bord. Coût d'une reconstruction : celui d'aujourd'hui, 4 à 5 ms.
- La fenêtre couvre la distance de disparition des véhicules (125 m). Au-delà, personne n'a besoin de cases : on se déplace sur le réseau de rues.
- **Morceau** `ChunkDef { ix, iz, buildings, objects, lanes, walkEdges, spots }`, de 100 m, index construit au démarrage. Un bâtiment à cheval appartient au morceau de son centre, et figure dans la liste « touche » des autres.
- **Affichage :** à 145 km/h, 3 s font 120 m. La vue la plus large montre environ 90 m autour du centre. Il faut donc environ 210 m d'avance : **25 à 36 morceaux présents**, plus vers l'avant. Lumière : 300 × 300 points par morceau, soit 26 Mo sur la carte graphique pour 36, et environ 100 Mo de mémoire si l'on garde les deux copies de calcul actuelles (à libérer une fois le morceau peint). Sol en modèles 3D faits par Blender, sans grande image.
- **Écarté :** morceaux aussi dans la simulation, avec chargement différé des cases. 2,4 Mo ne le justifient pas.
- **Coût :** gros pour le rendu, moyen pour la simulation. **Risque :** une scène ou une équipe hors de la fenêtre. Règle : tout ce qui est joué en détail est dans la fenêtre ; le reste est en données, comme les équipes à distance.

### 5.3 Rues en courbes

```ts
interface StreetLine {            // data/quartiers/<id>.json
  id: string; name: string; districtId: DistrictId | null;   // null : autoroute
  kind: 'petite' | 'principale' | 'avenue' | 'autoroute' | 'bretelle' | 'chemin';
  points: Vec2[];                 // milieu de la chaussée, lissé puis coupé tous les 2 m
  level: (0 | 1)[] | 0;           // par point ; un changement = une rampe
  profile: { lanes: [forward: number, back: number]; laneWidth: number; median: number;
             parking: 'aucun' | 'gauche' | 'droite' | 'deux'; walk: [left: number, right: number] };
  speed: number; heavy: boolean;
}
interface JunctionDef {           // écrit, pas deviné
  id: string; center: Vec2; outline: Vec2[]; control: 'feux' | 'priorite' | 'rond_point' | 'insertion';
  arms: { streetId: string; end: 'debut' | 'fin'; phase: 0 | 1 | 2 }[];
}
```

- **Choix :** ces lignes produisent les mêmes `Lane` qu'aujourd'hui, décalées du milieu. `Lane` gagne `level`, `left`, `right` (voies de même sens), `streetId` et un `id` texte. Un feu a une **phase** ; `axis` disparaît des échanges et reste interne à l'ancien générateur.
- **La même donnée sert à tout :** voies, trottoirs, cases du sol, cartes, noms de rue, et un fichier exporté pour le script Blender. Une seule source, sinon la route dessinée et la route jouée divergent.
- Bâtiment oblique : `BuildingPlacement` gagne `angle` (radians, facultatif). Posé dans la grille comme les voitures de biais, **plus ses 4 côtés en segments** pour les chocs de voiture et l'abri.
- **Contrôle automatique :** le gabarit du bus suit chaque voie et chaque virage ; toute case bloquée est nommée. À faire tôt, il guide le tracé.
- **Écarté :** courbes exactes calculées pendant le jeu. Des segments de 2 m donnent moins de 2 cm d'écart pour un rayon de 30 m.
- **Coût :** gros. **Risque : le plus élevé du chantier**, surtout les carrefours. Parade : dessiner d'abord un seul quartier d'essai avec un rond-point, une fourche et un croisement à 60 degrés.

### 5.4 Niveaux 0 et 1 pour les ponts

- **Choix :** `level` sur les voies, les véhicules et les personnes à pied (0 par défaut, absent des anciennes parties). Le tablier d'un pont est une **nappe** : une petite grille à lui, avec sa place, son angle et son niveau. Les rampes sont les seuls points de passage.
- Chocs, tirs, vues, dégâts et trottoirs comparent d'abord le niveau. Endroits à revoir : `traffic/common.ts` (`touch`, `solid`), `lineOfSight` (63 lignes, 39 fichiers, mais une seule fonction à changer si les personnes sont passées au lieu de leurs positions), `combat/attack.ts`, les recherches « qui est à moins de X mètres ».
- **Repli prévu :** le même carrefour déclaré en `rond_point`, tout au sol. Rien d'autre ne change, il suffit de le garder possible dans les données.
- **Coût :** moyen. **Risque :** moyen ; un oubli laisse tirer à travers un pont.

### 5.5 Chemins à deux étages

1. **Le réseau :** nœuds = carrefours, liaisons = rues avec leur **durée**. Un pour les voitures, un pour les piétons (sans autoroute). Quelques centaines de nœuds : moins d'1 ms avec un vrai tas.
2. **Le détail :** la recherche sur les cases d'aujourd'hui, **dans la fenêtre seulement**, jusqu'au prochain point du réseau.

- Remplace `longPath`, `streetPath` sur la carte entière et `drive()` de `nav`. La circulation suit déjà ses voies.
- **Interdire tout recours à la carte entière** : si le détail échoue, on répond « pas de chemin » et l'appelant choisit une autre destination.
- Trajets d'habitants : 64 routes complètes en mémoire au plus, les plus anciennes sortent.
- Apparition de la circulation : tirage parmi les voies des morceaux entre 45 et 160 m, plus loin devant une voiture rapide.
- Entrées et sorties : liste écrite `gates` (commissariat, hôpital, caserne, tunnels, péages) au lieu de « voie au bord ». **À faire avant de prolonger la première avenue.**
- **Coût :** moyen. **Risque :** faible à moyen.

### 5.6 Étages d'immeuble

- **Identifiants :** logement `<immeuble>/<étage>/<porte>`, par exemple `terrasses_barre_2/7/c`. Attention, les anciens logements s'appellent déjà `<immeuble>/<n>` : ils gardent ce nom.
- **Choix :** un étage est une **nappe**, la même notion que le pont. Son plan est toujours droit dans son propre repère, posé et tourné à la place de l'immeuble. Une seule nappe intérieure à la fois. `Unit.floor` vaut 0 par défaut ; `homes.active` gagne `floor`.
- **Pourquoi la nappe :** un appartement tourné de 30 degrés dans la grille du monde aurait des cloisons en escalier et des portes d'un mètre bouchées. Dans son repère, le générateur actuel marche sans changement.
- **Les 40 maisons actuelles gardent leur méthode** (posées dans la grille de la ville). Aucun plan ne bouge.
- Passer d'un étage à l'autre : l'escalier ou l'ascenseur est un point, comme une porte. Un poursuivant est en données jusqu'à ce qu'il arrive.
- **Sert au chantier suivant :** « chez moi » à l'étage, meubles, balcon, cage d'escalier comme cachette. Prévoir dès maintenant dans la nappe une liste d'objets ajoutés, vide, et ne supposer nulle part que la planque existe (le mot `hideout` est dans 30 fichiers de `src/core` : passer par une fonction `baseOf(state)`).
- **Coût :** gros. **Risque :** moyen ; une ligne de vue ou un tir qui ignore l'étage. Même contrôle que les ponts, donc à écrire une seule fois.

### 5.7 Listes ouvertes et un fichier par quartier

- **Choix :** `DistrictId`, `StreetId`, `GangId`, `WayId`, `ShopId`, `SiteId`, `FenceId` deviennent `string`. Les listes viennent des données, vérifiées au démarrage : doublon, référence absente, rue sans quartier. Le compilateur ne signale plus une faute de frappe : c'est le prix, et cette vérification le remplace.
- Un quartier a `gangId: string | null`, un **contour**, `origin: boolean`, ses teintes, ses sons. `streetAt` devient « rue ou rien » à partir des contours et des rues ; `zoneAt` donne toujours un quartier ou « hors quartier ». Les 42 fichiers appelants sont à relire un par un : que faire quand il n'y a pas de rue ?
- **Fichiers :** `src/data/quartiers/<id>.json` avec rues, bâtiments, logements, biens, commerces, postes de gang, lieux de promenade. Chaque identifiant est écrit en entier, préfixé par le quartier (`lilas_maison_12`). Un agent par quartier peut travailler sans gêner les autres. Les fichiers communs : `reseau.json` (autoroutes, ponts, routes entre quartiers) et `ville.json` (contour, mer, limites).
- **La vieille ville** devient aussi un fichier, **exporté une fois du code actuel**, donc identique par construction.
- Prévoir dans les types : fourrière aux Fonderies, stations, aire de repos, points de taxi, 3 à 5 renfoncements par rue.
- **Coût :** moyen. **Risque :** faible pour les données, moyen pour `streetAt`.

### 5.8 Ordre de travail

Le jeu reste jouable après chaque étape.

| Étape | Contenu | Le jeu, à la fin |
|---|---|---|
| **0. Avant la vague 1** | portes, fenêtres, adresses et identifiants figés ; relevé de référence | identique |
| **1** | `x0`, `z0` et fonctions d'accès ; cases en octets ; puis origine déplacée, du vide autour | identique, bords plus loin |
| **2** | fenêtre glissante, réseau de rues, circulation par morceaux, entrées écrites | identique, plus rapide |
| **3** | listes ouvertes, « rue ou rien », deux promotions d'habitants ; sauvegarde version 7, abrégé, IndexedDB | identique, anciennes parties reprises |
| **4** | rues en courbes, phases de feux, bâtiments obliques, contrôle du bus, dans **un quartier d'essai** relié à la vieille ville | un quartier de plus |
| **5** | rendu, lumière, sol et cartes par morceaux | tout s'affiche en roulant |
| **6** | niveaux et ponts, un échangeur d'essai, vitesse d'autoroute en petits pas | un pont |
| **7** | nappes d'étage, un immeuble d'essai | un immeuble |
| **Ensuite, vague 3** | les 8 quartiers vides en blocs gris | la ville entière |

Les étapes 1 à 3 ne changent rien à l'écran : c'est voulu, et cela se vérifie en comparant au relevé de référence. Les étapes 4 et 6 portent le plus de risque. Si le temps manque, 6 peut se replier sur les ronds-points et 7 passer après la vague 3.

### 5.9 Questions à trancher par Baptiste

1. **Vieux messages.** Peut-on ne garder que 20 messages lus par contact au bout de 3 jours ? Sans cela la sauvegarde tient aussi, avec moins de marge.
2. **Façades reculées.** Un bâtiment peut reculer sans dommage. S'il doit rétrécir, son intérieur changera. Accepte-t-on une rue plus étroite plutôt que cela ?
3. **Anciens habitants.** Certains gagneront un proche ou un collègue dans les nouveaux quartiers. Aucun ne perdra rien. D'accord ?

### 5.10 Non vérifié

- Temps d'image et mémoire réels du rendu à 25 morceaux : calculés, pas mesurés.
- Durée des recherches de chemin dans une vraie grande ville : l'essai répète la même ville, et seuls les trajets est-ouest ont abouti. Les points d'essai au sud étaient inaccessibles, sans doute à cause du bassin en bas de chaque copie.
- Nombre de voies et de nœuds de la future ville : ordre de grandeur.
- Limite exacte de `localStorage` : variable selon le navigateur.

## 6. Fait à la vague 2

Le mode d'emploi de la vague 3. Ce qui est écrit ici remplace la section 5 là où elles diffèrent. Le quartier d'essai (`src/data/quartiers/essai.json`) contient un exemple vrai de chaque chose ; un quartier complet avec gang, rue à prendre et commerce est dans `docs/grande-carte/exemple-quartier.json` (il n'est pas dans le jeu, seulement dans le contrôle).

### 6.1 Tailles

| | |
|---|---|
| Carte (`MAP`, `core/world/plan.ts`) | x de -730 à 970, z de -1 030 à 220 : 1 700 × 1 250 m. La vieille ville garde (0 ; 0) à (240 ; 190) |
| Mer | tout ce qui est au sud de z = 173. La côte du plan reste à dessiner |
| Cases et sol | 2 125 000 cases, 2 octets chacune : **4,25 Mo**, jamais modifiés |
| Fenêtre de simulation | 384 × 384 m autour du joueur (`world/window.ts`). Chemins au détail, vues, voitures garées : seulement dedans |
| Morceaux d'affichage | 17 × 13 de 100 m. 5 × 5 au plus en mémoire : prêts à 118 m de la caméra, préparés à 172, retirés à 200 |
| Convertir le plan du document | x = est du plan - 480, z = sud du plan - 780 (le plan mesure depuis le coin de l'ancienne taille, le bord a reculé de 250 m) |

### 6.2 Un quartier

Un fichier `src/data/quartiers/<id>.json` (`QuarterData`, `core/types.ts`), ajouté **à la fin** de la liste de `quartiers/index.ts`. Tout identifiant commence par celui du quartier et ne change plus : il est dans les sauvegardes. Le jeu refuse de démarrer sur un doublon ou une référence absente, et dit laquelle.

```json
{
  "id": "lilas", "name": "Les Lilas",
  "streets": [], "junctions": [], "buildings": [], "objects": [],
  "district": {
    "contour": [[-335, -340], [-215, -370], [-95, -388], [-48, -315]],
    "look": "banlieue", "gang": null, "walkers": 30, "traffic": 0.7,
    "looks": {"passant_1": 20, "passante_1": 20}, "controlledIncomeMult": 1, "controlledAttackMult": 1, "lootWeights": {}
  }
}
```

- `district` absent : des routes entre quartiers (`reseau.json`), on y est « hors de la ville ».
- `streetAt(map, p)` rend une rue **à prendre**, ou null. La plupart des lieux n'en ont pas : pour écrire où l'on est, `placeAt` ou `placeOf`.
- Rue à prendre : `fronts`, avec `after` pour le jalon qui l'ouvre. Les guetteurs ne se postent que si le joueur arrive de plus de 55 m : `spawn` et `exit` doivent donc être loin de `capture`.
- Gangs, commerces : `gangs`, `shops`, voir l'exemple. Pas encore écrits par quartier : maisons à cambrioler, biens, receleurs, services et lieux publics (`world/estate.ts` ne connaît que la vieille ville).

### 6.3 Une rue

```json
{"id": "lilas_courbe", "name": "Rue Courbe", "kind": "petite", "points": [[36, -74], [66, -66, 28], [80, -104, 34], [112, -100]], "laneWidth": 5, "walk": [2, 2]}
```

- `points` : le milieu de la chaussée, les deux bouts compris. Entre deux, un point est **le coin à arrondir** ; son troisième nombre est le rayon (le plus grand possible s'il manque). La rue ne passe donc pas par le coin.
- Genres : `petite`, `principale`, `avenue`, `autoroute`, `bretelle`, `chemin`. Tout ce qui n'est pas écrit vient de `src/data/rues.json` : `lanes` (`[aller, retour]` ; `[1, 0]` = sens unique ; `[3, 3]` pour la Rocade), `laneWidth`, `median` et `medianKind` (`plante`, `peint`, `glissiere`), `parking`, `walk`, `verge`, `speed`, `heavy`, `lamps`.
- Gauche et droite se comptent dans le sens des points.
- **Rase campagne** : `"walk": [0, 0], "verge": [2.5, 2.5], "lamps": 0`. Un `chemin` est en terre, sans voie de circulation : on y roule librement, personne n'y passe tout seul.
- **Relier à la vieille ville** : `"raccord": {"debut": "avenue_ouest:nord"}`, les largeurs doivent être les mêmes. Entre deux rues en ligne : `"<rue>:fin"`. Un bout sans raccord ni croisement est une sortie de la carte : des voitures y entrent.
- **Pas d'épingle** : le bus doit tourner. 28 m de rayon passent dans l'essai, 120 m au moins sur une autoroute.
- Une rue s'arrête à chaque croisement. Une avenue avec trois croisements est donc quatre `streets` de même `name`.

### 6.4 Un croisement

Écrit, jamais deviné. Deux rues qui se coupent sans croisement ni pont sont une erreur.

```json
{"id": "lilas_t", "center": [36, -74], "control": "priorite", "arms": [
  {"street": "lilas_ouest", "end": "fin"}, {"street": "lilas_ouest_haut", "end": "debut"}, {"street": "lilas_courbe", "end": "debut", "yields": true}]}
```

- Tous les bouts sont **au centre**. N'importe quel angle ; essayé jusqu'à 60 degrés entre deux bras. Plus serré, `check-streets` tranche : écarter le dernier point ou faire un rond-point.
- `priorite` : `yields` sur ceux qui cèdent. `feux` : `phase` 0, 1 ou 2, la même pour deux bras qui passent ensemble. `noWalk` : sans passage piéton.
- **Rond-point** : `"control": "rond_point", "ring": [17, 8]` (bord de la chaussée, bord de l'îlot). L'îlot se décore avec un objet posé au centre. Jamais de feux ni de `yields` : l'anneau est toujours prioritaire.
- Deux croisements : garder une trentaine de mètres entre eux (jugé à l'œil, non mesuré), sinon les files se rejoignent.

### 6.5 Un bâtiment de biais, un objet

```json
{"id": "lilas_maison_12", "asset": "maison_b", "at": [72.5, -62.5], "angle": 212, "street": "lilas_courbe"}
```

- `at` : son centre. `angle` : vers où regarde sa façade, 0 = sud, 90 = est, 180 = nord, 270 = ouest. `street` : la rue de son adresse. `blind` : sans porte. `smoker` : quelqu'un fume devant.
- Ne pas les placer à la main : `node tools/place.mjs rue=lilas_courbe cote=droite modele=maison_a,maison_b recul=4 ecart=3` écrit le JSON, façade vers la rue, là où rien ne gêne.
- **Dans le code** : `rect` est l'emprise **avant** le biais et peut ne pas être entière. Ne jamais la parcourir case par case : `cellsOf(map, o)`. Devant sa porte : `frontPoint(o, mètres)`. Sa rotation : `turnOf(o)`.
- Une voiture se cogne au vrai mur (`map.slants`), un piéton aux cases.

### 6.6 Un pont, un échangeur

```json
{"id": "essai_pont", "name": "Pont du Nord", "kind": "principale", "points": [[142, -246], [142, -454]], "walk": [0, 0], "verge": [0, 0], "lamps": 0, "pont": [22, 90, 118, 186]}
```

- `pont` : mètres depuis le début où la rampe monte, où le tablier commence, où il finit, où la rampe touche le sol. Tablier à 5,2 m : **65 m de rampe au moins**. Le pied de rampe reste hors du croisement.
- Ce qui passe dessous croise le tablier **entre le deuxième et le troisième nombre**. La rue du dessous s'écrit normalement.
- La rivière se traverse au sol, sans `pont` : rien ne passe dessous.
- **Échangeur en losange** : l'exemple complet est dans `essai.json` (`essai_ech_*`, `essai_auto_*`, quatre `bretelle`). La bretelle qui arrive porte `yields`. L'autoroute se coupe en `streets` à chaque échangeur, mais sa glissière et ses lignes continuent.
- Personne ne marche sur un pont, une autoroute ou une bretelle, sauf le joueur et ceux qui le suivent.
- **Dans le code** : `Vec2.level` vaut 1 sur la rampe, 2 sur le tablier, rien au sol. Pour savoir si deux êtres peuvent se voir ou se toucher : `apart(a, b)` (`world/deck.ts`), avant toute distance. Hauteur à dessiner : `heightOf(map, p)`.
- Reste à faire en vague 3 : voies d'insertion, dépassement de la circulation, panneaux, péages ou tunnels aux bouts. Sur l'autoroute d'essai, dont les bouts sont des sorties, un ordre vers l'autre sens fait rouler à contresens ; une Rocade fermée n'aura pas ce cas, à vérifier.

### 6.7 Une nappe d'étage

```json
{"id": "essai_tour_2", "asset": "immeuble_b", "at": [146.5, -82], "angle": 157, "street": "essai_est_rond", "tower": {"floors": 4, "flats": 2, "open": "a", "level": "moyen"}}
```

- `floors` : étages au-dessus du hall. `flats` : portes par palier, 1 à 4. `open` : celles qui s'ouvrent ; les autres sont pleines et répondent « Personne ne répond ». `level` : `modeste`, `moyen`, `aise`, `luxe`. L'immeuble a 12 m de côté au moins.
- Un logement s'appelle `<immeuble>/<étage>/<porte>`, par exemple `essai_tour_2/3/a`. Son plan vient de ce nom : ne pas renommer, ne pas changer `flats` ni le modèle une fois joué.
- Un seul étage existe à la fois (`homes.sheet`). Ceux qui y sont portent `pos.level = INSIDE + étage` ; `apart` les sépare de la rue. `isWalkable`, `findPath`, `lineOfSight`, `findCover` et `freeSpot` choisissent la bonne grille **si le `level` de la position suit** : recopier une position avec `{ ...pos }`, jamais `{ x, z }`.
- **L'étage a l'angle de son immeuble**, dans la simulation comme à l'écran. Personnages, tirs, clics et caméra restent en vraies positions de la carte. Le plan (`interior`, `flats`, `rect`, `shut`) est dans le repère droit de l'immeuble : passer par `ontoMap(tower, p)` et `ontoPlan(tower, p)`. `stairs.at`, `lift.at`, `exit.at` et `door` sont déjà sur la carte.
- **À l'étage, une `Cell` n'est pas entière** : c'est la case dont `cellCenter(cell)` est le centre. Toujours passer par `toCell` et `cellCenter`, jamais `Math.floor` ni un indice de tableau. Pour marcher case par case : `footing`, `gridCell`, `neighbours` (`src/core/world`).
- La porte du hall est au milieu du côté de la porte de la rue. `check-quarter` le vérifie, et que chacun reste dans les murs. Deux immeubles d'essai : `essai_tour_2` (157 degrés, 4 étages) et `essai_immeuble_5` (194 degrés, 3 étages).
- Commande : `{ type: 'take_floor', towerId, floor, by }`, `floor: null` pour la rue. L'équipe à moins de 9 m suit.
- Plan : `sheetLayout(tower, floor)` (`world/sheet.ts`). `homes.added` recevra les objets posés par le joueur : la grille les compte déjà, le dessin pas encore.
- **Pas encore là** (vague 5) : cambrioler ou habiter un appartement, habitants et gardien, boîtes aux lettres, liste d'étages, échelle de secours, poursuivants qui montent. Un ennemi s'arrête à la porte de la rue.

### 6.8 Contrôles

| Commande | Durée | Ce qu'elle dit |
|---|---|---|
| `node tools/check-streets.mjs --strict` | 7 s | le bus passe partout, virages, bretelles et ponts compris ; chaque adresse est accessible ; la case qui gêne est nommée |
| `node tools/check-quarter.mjs [quartier.json]` | 2 s | le quartier se joue : portes, gang, rue prise, sauvegarde, étages montés et redescendus |
| `node tools/check-stability.mjs` | | aucune identité de la vieille ville n'a bougé |
| `node tools/check-save.mjs` | | les vraies parties se rechargent |
| `node tools/shots.mjs --sortie=dossier "nom=place x=110 z=-95 vue=60 h=13"` | 15 s | des captures n'importe où ; `carte=1`, `telephone=1`, `temps=pluie` |
| `node tools/measure.mjs --comparer=docs/grande-carte/MESURES.md` | 4 à 8 min | fluidité, seul sur la machine |

Avant de finir un quartier : `check-streets --strict`, `check-quarter`, puis des captures regardées.
