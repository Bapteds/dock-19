# V2 : consignes par agent

Règles du jeu : `docs/V2.md`. Contrats : `docs/ARCHITECTURE.md`, « Ville entière ». Types : `src/core/types.ts`. Direction visuelle : `docs/art/v2/DIRECTION-V2.md`.
Aucun nombre en dur : tout est dans `src/data` (`TRAFFIC`, `VEHICLES`, `CROWD`, `CITY`, `ACTIONS`, `SHOPS`, `DISTRICTS`, `GANGS`...). Une clé manque : le signaler.

**Déjà fait par `architecte`** : types, données, commandes et événements, ordre du pas, modules vides branchés, migration des sauvegardes 1 et 2, plan de la ville (`src/core/world/plan.ts`), textes provisoires de l'interface. Le jeu tourne encore sur la carte de la V1, à l'identique.

**Pour tous**
- Une mission lancée du menu (`mission.sortie === null`) se joue comme en V1 : ni circulation, ni foule, ni météo qui change les chiffres, ni événement.
- Parcourir les rues avec `map.streetIds`, jamais `STREET_IDS`, dès qu'on lit `map.streets`. Contenu à montrer : `query.content(map)`.
- Relire le coût d'un pas avant de rendre : `node tools/bench.mjs`. Budget 4 ms en moyenne, tous modules compris.
- Une fonction vide d'un autre module répond `null`, rien ou une liste vide : l'appeler dès maintenant, prévoir ce cas.

## Dossiers et ordre
Cette table prime sur la ligne « Dossier » des fiches d'agent.

| Agent | Dossiers | Volume | Attend |
|---|---|---|---|
| dev-monde, passe 1 | `src/core/world/` | gros | rien |
| dev-monde, passe 2 | `src/core/world/` | gros | passe 1, `traffic.spawnVehicle` |
| dev-combat | `src/core/combat/`, **`src/core/traffic/`** | gros | voies de la passe 1 |
| dev-economie | `src/core/economy/`, **`src/core/crowd/`** | moyen | trottoirs et `walkSpots` de la passe 1 |
| dev-ia | `src/core/ai/` | moyen | passe 1 pour essayer |
| dev-sauvegarde | `src/save/`, **`src/core/city/`** | moyen | passe 1 pour les événements ; météo tout de suite |
| dev-rendu | `src/render/` | gros | rien, modèles remplacés par des boîtes |
| dev-ui | `src/ui/` | gros | passe 1 pour la carte |
| dev-son | `src/audio/` | petit | rien |
| blender-ville | `tools/blender/ville/`, `assets-raw/ville/`, `public/models/ville/` | gros | rien |
| blender-objets | `tools/blender/objets/`, `assets-raw/objets/`, `public/models/objets/` | moyen | rien |
| blender-personnages | `tools/blender/personnages/`, `assets-raw/personnages/`, `public/models/personnages/` | moyen | rien |

1. **Vague A** : dev-monde passe 1, les 3 Blender, dev-rendu, dev-son, dev-sauvegarde (météo).
2. **Vague B** : dev-combat, dev-economie, dev-ia, dev-monde passe 2, dev-ui, dev-sauvegarde (événements).
3. **Vague C** : integrateur, equilibrage, directeur-artistique.

---

## Plan de la ville
240 × 190 cases, coordonnées exactes dans `src/core/world/plan.ts` (emprises vérifiées : aucun chevauchement, rien sur une route). La Banlieue reste en (0, 0).

```
x   0        40  54        94   112                    176 190        240
z 0 +--------+---+---------+----+-----------------------+---+----------+
    | BANLIEUE   Acacias   | A  | tours, immeubles      | A |  tours   |
 14 |  (V1,      Moulin    | v  |== Boulevard Lumière ==| v |==========|
 32 |  inchangée)          | .  | tailleur  bijouterie  | . | business |
 50 |            Gare      | c  |-- Rue du Casino ------| e |----------|
 64 |                      | e  | Place du Marché       | s | casino   |
 90 +======== Grande avenue (z 90-108) =================| t |==========+
108 | parcelles du port    | n  | hangar                |   | hangar   |
126 |-- Rue des Conteneurs-| t  |-- Rue des Docks ------|   |----------|
140 | conteneurs, labyrinthe| r | business              |   | ENTREPOT |
158 |-- Quai des Brumes (z 158-172), toute la largeur ----------------|
172 | eau ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ bateau ~~~~~|
```

| Bande | Emprise (x, z, largeur, profondeur) | Classe |
|---|---|---|
| Avenue ouest | 40, 0, 14, 172 | rue, prolonge celle de la V1 |
| Avenue centrale | 94, 0, 18, 172 | avenue |
| Avenue est | 176, 0, 14, 172 | rue |
| Grande avenue | 0, 90, 240, 18 | avenue |
| Boulevard Lumière | 112, 14, 128, 18 | avenue |
| Rue du Casino | 112, 50, 128, 14 | rue |
| Rue des Conteneurs, Rue des Docks | 0, 126, 94, 14 et 112, 126, 128, 14 | rue |
| Quai des Brumes | 0, 158, 240, 14 | rue ; le trottoir sud est le bord du quai |

Avenue : 3 trottoir, 2 stationnement, 4 + 4 roulement, 2 stationnement, 3 trottoir. Rue neuve : 3, 2 stationnement au nord ou à l'ouest, 3 + 3, 3. Rue de la Banlieue : 3, 2, 2 + 2, 2, 3. On roule à droite : vers -X sur la file nord, vers +X sur la file sud, vers +Z sur la file ouest, vers -Z sur la file est.

| Rue | Zone à tenir | Terrain à business | Relais | Chef |
|---|---|---|---|---|
| Boulevard Lumière | 142, 17, 12 × 12 | 130, 32 | 162, 8 | |
| Rue du Casino | 200, 53, 12 × 8 | 208, 40 | 166, 44 | Le Parrain |
| Place du Marché | 142, 71, 12 × 12 | 166, 66 | 120, 84 | |
| Rue des Docks | 140, 129, 12 × 8 | 154, 140 | 114, 120 | |
| Rue des Conteneurs | 68, 129, 12 × 8 | 8, 116 | 28, 120 | Le Contremaître |
| Quai des Brumes | 140, 161, 12 × 8 | 126, 148 | 115, 152 | |

**Placement** : la caméra plonge à 43°, une tour de 32 m masque environ 34 m de sol derrière elle, et la caméra tourne. Tours au bord nord seulement (`LANDMARKS`), jamais devant la Place du Marché ni la bijouterie. Pas de pile de conteneurs juste devant une ruelle de combat.

---

## dev-monde (`src/core/world/`)

### Passe 1 : la carte. À livrer en premier et vite, tout le monde l'attend
1. **Socle** : `city.ts` crée une `MapDef` `id: 'ville'` de 240 × 190. Recopier la Banlieue case par case depuis `BANLIEUE`, sans déplacer un objet. Poser sols, dalles, `water` (cases `eau`), bandes de `ROADS`. `getMap()` rend la ville. Remplacer partout `BANLIEUE.` par la carte courante.
2. **Voies** : `roads.ts` construit `RoadNetwork` depuis `ROADS` et `LIGHTS`. Entre deux croisements, une voie par sens ; dans un croisement, une voie par mouvement permis (tout droit, droite, gauche), en arc de 3 à 5 points. `entry` au bord de la carte ; `next` vide pour une sortie. Rien à l'est de x = 40 dans les rues de la Banlieue (`BANLIEUE_LANES_END`) : ces rues débouchent sur l'avenue ouest. Passages piétons aux croisements et devant la place. `lanes[i].id === i`. Contrôle : depuis toute voie `entry`, on atteint une sortie ; aucun point de voie sur un obstacle.
3. **Rues** : `StreetDef` complet pour les 6 rues neuves, depuis `STREET_PLAN`. Au moins 8 `enemySpawns`, 4 `reinforcementSpawns`, 5 `civilianSpawns`, 4 `patrol`, 4 `containerSpots`, `policeSpawns` à plus de 30 m de la zone.
   - Port : ruelles de conteneurs de 3 cases au moins, deux chemins vers chaque zone, tirs de 8 à 12 m.
   - Centre : lignes de tir de 20 à 30 m, abris espacés (voitures, terrasses, étals, bornes), une rue de derrière pour contourner.
4. **Lieux** : `districts`, `relays`, `sites`, `shops` (épicerie comprise : porte de `heist`), terrains, `LANDMARKS`, façades continues au Centre, `walkSpots` (80 au moins, surtout au Centre), voitures garées en plus dans les bandes de stationnement (40 environ, une berline noire devant le casino).
5. **Feux** : `feu_tricolore` par arrivée de voie. Le bras va vers +Z et les lampes regardent -X à `rot` 0.

La carte V1 disparaît à la fin de la passe. Une ancienne sauvegarde faite pendant une sortie a encore `mission.area` à 94 × 90 : `stepSortie` la remet à la taille de la carte.

### Performance (toi seul touches à `geometry.ts`)
| Point chaud | Correction attendue |
|---|---|
| `gridOf` refait tout à chaque caisse ou barrage : 45 600 cases | Grille de base par carte, puis mise à jour des seules cases touchées |
| `labelZones` parcourt toute la carte à chaque changement | Zones de la carte de base ; recalcul local si un objet ferme un passage, ou report à une fois par seconde |
| `aStar` sans limite | Borne de cases ouvertes ; au-delà de 60 m, passer par les trottoirs (graphe de rues) puis A* par tronçon |
| `nearestFree` peut fouiller toute la carte | Arrêt à 25 cases |
| `findCover` : tri puis ligne de vue pour chaque menace | 12 candidats et 3 menaces au plus |
| `unitOnCell` par case | Index des unités par case, refait une fois par pas |

- `eau` : arrête la marche, ni couverture ni obstacle à la vue. Code propre à ajouter, `coverAt` l'ignore. Aujourd'hui elle compte comme `basse`.
- Véhicules arrêtés (`gare`, `abandonne`, `epave`) : cases dont le centre est dans l'emprise tournée, `basse` ou `haute` selon `ASSETS[model].cover`. Objets de `traffic.takenObjects` : cases rendues à la carte. Rien d'autre à relire tant que `gridVersion` ne bouge pas.
- Fumée : `lineOfSight` renvoie faux si le segment traverse une `smokes` et que les deux points sont à plus de `COMBAT.smoke.sightInside`.

### Passe 2 : relais, actions, police motorisée
**Relais.** À chaque pas en sortie, `mission.exitZone` = la zone ouverte la plus proche de l'équipe : `hideout.homeZone` ou `relays[].homeZone` (`query.openRelays`). Départ : `streetId` = rue du relais, sinon `introuvable` si elle n'est plus tenue. `call_men` arrive à la base de `exitZone`, et seulement si un homme en est à moins de `ACTIONS.relais.radius`, ou à la planque. Émettre `relay_opened` à la prise d'une rue hors Banlieue. Un relais perdu pendant qu'on est dedans : retour à la zone suivante, sans punition.

**Quartiers.** Rue du chef prise : `bossBeaten`, `controlled`, `district_controlled`, `chefs_battus` par l'événement. `controlled` tombe quand plus aucune rue du quartier n'est tenue. Quartier contrôlé : délai de `scheduleAttack` × `controlledAttackMult`. Le chef n'est plus posé si `bossBeaten`. `streets[].gang` donne les ennemis de la contre-attaque : `STREETS[id].gang` si c'est le gang d'origine, sinon la même taille avec les hommes simples du nouveau gang.

**Actions** (`actions.ts`), une à la fois, avec `startAction` et `endAction` :

| Action | Début | Victoire | Repli |
|---|---|---|---|
| racket | commande `racket` | `talkTime` tenu à `range` de la porte, puis tirage | plus personne à portée |
| fourgon | l'équipe arrête, vise ou touche le fourgon | arrière ouvert et caisses fouillées, équipe à plus de `actionRange` | fourgon sorti de la carte |
| entrepôt | `search_started` sur une `caisse_contrebande`, ou alerte dedans | `cratesToWin` caisses et tout le monde dehors | tous à plus de `actionRange` |
| bijouterie | `search_started` sur une `vitrine_bijoux` | `showcasesToWin` vitrines et tout le monde dehors | idem |
| livraison | commande `start_delivery` | camionnette arrêtée dans `dropoff` | temps écoulé, épave, ou abandon à plus de `actionRange` |

- **Racket** : menace = `threatSuccess + réputation × threatPerReputation`, réputation en baisse. Protection : refus sous `protectionMinReputation`, coûte `protectionInfluence`, rapporte `protectionMult`. Refus : `status: 'refuse'` jusqu'à `refuseDelay`, et 2 hommes du gang si la rue n'est pas tenue. `callInterval` plus tard, `shop_called` : `raid` hommes du gang près de la porte dès que l'équipe approche ; les battre remet le compteur. Appel ignoré : `shop_lost`. L'épicerie rackettée reste braquable, et le braquage rompt l'accord.
- **Fourgon** : `traffic.spawnVehicle` hors de vue après `armoredAt`, trajet long sur les voies `heavy`. Il s'arrête si une voiture ou deux hommes barrent sa voie pendant `stopTime`. Les 2 `convoyeur` descendent et tirent. Ouvrir : ordre `ramasser` sur une `caisse_fonds` posée derrière, `openTime`.
- **Entrepôt** : gardes en `garde` et `patrouille`, `interior` sans lumière. Sans alerte : pas de police.
- **Bijouterie** : à la première vitrine, `alarm_started`, puis jauge portée au niveau `policeLevel` après `alarmDelay`.
- **Livraison** : `dropoff` = zone de retour ou commerce à plus de `minDistance`. Prime `intactBonus` si `hp / max >= intactHpFraction`. L'argent va dans `ActionResult.money`.

**Police** : nouvelles causes de jauge : `vehicle_boarded` volé (`carTheft` ou `carTheftSeen`), `unit_run_over`, `crowd_reported`, `vehicle_exploded`, convoyeur touché. Niveau 3 : écrire l'arrivée, puis demander à `equilibrage` de passer `maxLevel` à 3. En ville, les patrouilles arrivent par une voie `entry` : `spawnVehicle` rôle `police`, 2 agents à bord, `patrolCars` au plus. Barrages : sur les voies devant l'équipe, à 40 m au moins, jamais sur une unité ; retirés à moins de 60 m hors de vue. `unseenFor` : hors de vue en voiture, la jauge baisse `unseenDecayMult` fois plus vite, sauf voiture `wanted` en vue d'un policier. `wanted` et `disguised` : `traffic` les écrit, sur demande de `world` par les événements.

Cas limites : équipe entière à bord (les zones se testent avec `unit.pos`, qui suit la voiture) ; voiture dans une zone à prendre (ne compte qu'à pied) ; `extract` à bord ; sortie quittée pendant la livraison (repli) ; véhicule de mission sauvegardé puis rechargé.

---

## dev-combat (`src/core/traffic/`, `src/core/combat/`)
D'abord la circulation, puis la conduite, puis les armes. Fichiers conseillés : `flow.ts`, `drive.ts`, `damage.ts`, `boarding.ts`.

### Circulation
- Cible : `maxVehicles × DISTRICTS[quartier].traffic`. Apparition sur une voie, entre `spawnMin` et `spawnMax` de l'équipe, hors de vue. Retrait au-delà de `despawnDistance`. Modèle tiré selon `trafficWeight`, `heavy` seulement sur les voies `heavy`.
- Mouvement le long de `lane` : distance au véhicule de devant (`gap + vitesse × headway`), arrêt au bout si `stopAt` et feu non vert, passages piétons, homme sur la voie (klaxon après `horn.after`). Croisement `priorite` : à la première arrivée. Blocage de plus de 15 s hors de vue : retirer.
- Ne trier que par voie : un tableau `lane -> véhicules` refait à chaque pas. Au-delà de `simpleBeyond`, un pas sur 4.
- Tirs dans `lastEvents` à moins de `panic.radius` : demi-tour par `opposite`, fuite, ou abandon (`driver_fled`, mode `abandonne`).

### Conduite
- `monter` : marche jusqu'à la portière (`combat/move`), serrure (`lockTime`, débrouille), `carjackTime` si un civil conduit. Voiture garée de la carte : créer le `Vehicle`, ajouter l'objet à `takenObjects`. Groupe : conducteur = meilleure débrouille, les autres suivent, `vehicule_plein` pour ceux en trop. Un homme qui en porte un autre le fait monter aussi (2 places).
- `conduire` : chemin sur les voies (A* sur `lanes`), puis ligne droite vers le point. Un `goal` hors route s'arrête au bord. `drive` : `input` prioritaire dès qu'il est non nul, `goal` effacé.
- Modèle : vitesse, accélération, angle borné par `turnRadius`, `gripMult` de la météo. Collision par 3 cercles contre la grille et les véhicules : glisser le long, perdre de la vitesse, `vehicle_crashed`. Jamais traverser un mur, jamais entrer dans l'eau ni dans un bâtiment.
- `descendre` : sous `exitMaxSpeed`, sur des cases libres, sinon attendre l'arrêt. Conducteur à terre : la voiture freine seule, un passager debout prend le volant sur ordre.
- `Unit` à bord : `pos`, `heading` suivent la voiture ; `order` `aller` ou autre = descendre d'abord. `action` : `conduit` ou `passager`.

### Dégâts
- Balle vers un occupant : `protection` d'abord (`surface: 'vehicule'`, `damageVehicle × bulletMult`), sinon l'homme. `smokeAt`, `burnTime`, explosion : `combat.hurt` autour, occupants compris, puis `epave`.
- Renverser : au-dessus de `minSpeed`, `crowd.walkersNear` puis `promote(…, 'touche')` et `combat.hurt` ; un civil esquive selon `civilianDodgeChance`. Un même corps une fois par passage.
- Tir par les fenêtres : passagers seulement, malus `driveBy`, `crouched` et couverture ignorés.

### Armes
`fumigene` (ordre `lancer`, accessoire porté), `smokes`, `bouclier` (`COMBAT.shield`, face seulement ; arme `twoHanded` refusée au départ : `objet_incompatible` à signaler à dev-economie), `couteau` dans le dos (`surprise.knifeBackMult`). Cible : `areHostile` partout, deux gangs peuvent se battre. Balle perdue près d'un passant : `promote` puis blessure.
Exporter `damageUnit` seulement par `hurt`.

**Performance** : `stepVision` et `acquire` comparent toutes les paires. Filtrer par distance avant `lineOfSight`, étaler sur 4 pas. `unitById` linéaire : table par id refaite une fois par pas.

---

## dev-economie (`src/core/crowd/`, `src/core/economy/`)

### Foule
- Cible autour de l'équipe : `DISTRICTS[quartier].walkers`, × `walkersMult` météo, × `walkersMultAtMin` si la réputation est basse. Apparition entre `spawnMin` et `spawnMax`, hors de vue ou par une porte ; retrait au-delà de `despawnDistance`. `refillPerSecond` au plus. Allure tirée de `looks`.
- Déplacement : lignes droites de trottoir en trottoir et de `walkSpots` en `walkSpots`, passages piétons au feu. Pas de `findPath`, pas de `lineOfSight` : tester la case devant (`isWalkable`). Un dixième des passants réfléchit à chaque pas ; loin (`nearDistance`), seule la position avance.
- `actions` : voir `WalkerAction`. `stay` donne les durées. Groupes : même `groupId`, côte à côte.
- Peur : foyers dans `scares`, propagés entre voisins par une grille grossière de 4 m, jamais par paires. Seuils dans `CROWD.fear`.
- Appel : un témoin effrayé, `report.chance`, `delay`, puis `crowd_reported` ; un seul par `cooldown`.
- `promote` : `world.roomFor` puis `world.spawnEnemy('passant')`, même allure, même position, `ai` en panique si touché. `promote.max` à la fois. Redevient passant après `calmDelay`, s'il est indemne et hors de vue.
- `driver_fled` : ajouter un passant qui fuit.
- Les 6 passants `Unit` de la V1 (`world/population.ts`) disparaissent quand la foule marche : le demander à dev-monde.

### Réputation
Lire les événements et appliquer `CROWD.reputation`. Tenir une rue : `heldPerMinute`, plafond `passiveMax`. Dérive vers 0 : `driftPerMinute`. Effets : `reputationMult` avec `effects`.

### Économie
- Revenus : `controlledIncomeMult` sur les rues du quartier, rackets (`SHOPS[id].incomePerMinute`, `racketMultAtMin`), pièce `bureau`. Bureau : business et rackets, pas les rues. Hors ligne : rackets compris, sans appel.
- `disguise_vehicle` (business garage en service, `disguiseCost`), `repair_vehicle`, `sell_vehicle` (`value × sellMult × hp / max`). Premier objet du garage bloqué par `garage_planque`.
- Butin : `lootWeights` du quartier ajoutés à `itemWeights`. Les 7 bases V2 gardent un poids 0 ailleurs.
- `armurerie` : réserve au départ. `bouclier` et arme à deux mains : refuser l'équipement (`objet_incompatible`).
- `gain('vente')`. Statistiques V2 : `voitures_volees`, `rackets`, etc., par les événements. `ActionResult.money` et `influence` au règlement. `armes_v2` : `fusil_assaut` et `precision` seulement. Le jalon `roi_de_la_banlieue` compte déjà la Banlieue seule.
- `answer_event` : la dépense passe par `economy.spend`, appelée par `city`.

---

## dev-ia (`src/core/ai/`)
- **Gangs** : `GANGS[streets[id].gang].ai` remplace `AI` quand la clé existe. Dockers : `groupRadius`, avancent ensemble, pas de charge isolée. Famille : `preferredRangeMult`, tireurs loin et immobiles, `garde_corps` à moins de 4 m de son chef.
- **Chefs** : `boss_engaged` à leur première action. Contremaître : appelle ses hommes puis avance derrière eux. Parrain : recule d'abri en abri, fumigène à la moitié de sa vie. Un chef ne fuit pas avant son dernier garde.
- **Police 3** : porteurs de bouclier devant, en ligne ; les autres à 2 m derrière ; `smoke` : fumigène avant d'avancer. **Motorisée** : l'agent au volant donne `conduire` vers la dernière position connue ; `descendre` à `dismountDistance` ; remonter si l'équipe part en voiture ; perdue au-delà de `loseDistance`. Voiture `disguised` : ignorée tant que rien n'est commis en vue.
- **Convoyeurs** : restent à 10 m du fourgon. **Civils promus** : ta panique actuelle.
- **Deux gangs face à face** (`city.clash`, `reglement`) : `unit.gang` différent = ennemis, `query.areHostile` le sait. Remplacer les comparaisons directes de `faction` par `areHostile` là où l'on cherche une cible. Moral : compter les siens seulement.
- Ennemi à pied près d'une voiture qui fonce : s'écarter. Ne pas courir après une voiture.
- **Performance** : `look` par paires (filtrer à `sightRange`, un quart des unités par pas) ; `flee.exits()` relit tous les bords à chaque fuite (calculer une fois par carte) ; `randomSpot` appelle `findPath` en boucle (3 essais au plus) ; `stepCivilians` événements × civils ; hors de 60 m de l'équipe, un gang calme réfléchit toutes les 2 s. Appliquer `weatherMult('sightMult')` et `noiseMult`.

---

## dev-sauvegarde (`src/core/city/`, `src/save/`)
- **Sauvegarde** : migration v2 vers v3 et `toSaved` faites, à contrôler. Vérifier qu'une partie enregistrée en voiture, en livraison, puis en plein événement se recharge. Taille d'une sauvegarde sous 300 Ko.
- **Météo** : tirage pondéré, jamais deux fois la même de suite, `weather_changed` au début de la transition, `changesAt` suivant dans `duration`. En mission du menu, `weatherMult` rend déjà 1.
- **Événements** : un à la fois, en balade seulement, délai `interval`. Ne démarre ni pendant une action, ni avec la police en route, ni dans les 5 premières minutes d'une nouvelle partie. Lieu entre `spawnMin` et `spawnMax` de l'équipe, dans une rue de `map.streetIds`. Unités par `world.spawnEnemy` (place par `roomFor`, dernier argument : leur gang), voitures par `traffic.spawnVehicle`. Rien n'a pu apparaître : retenter 30 s plus tard, sans l'annoncer.

| Événement | Réussite | Effet |
|---|---|---|
| `reglement` | un camp à terre avec l'équipe à moins de 25 m | influence, corps à fouiller |
| `recrue` | agresseurs à terre, il est debout | candidat gratuit dans `recruits` (par `economy`, sur `street_event_ended`) |
| `voiture_luxe` | montée à bord | rien de plus, la voiture suffit ; alarme et jauge |
| `vendeur` | `answer_event` | `item` ajouté par `economy.addItem` |
| `indic` | `answer_event` | caisse pleine marquée dans une rue proche |
| `agression` | agresseur à terre ou en fuite | argent, réputation |
| `descente` | le gang et la police se battent | jauge inchangée si on n'intervient pas |

- **Guerre** : `clash` entre deux gangs, rue non tenue et sans action. Loin : tirage à la fin. Près (`playDistance`) : `unitsPerSide` hommes de chaque camp, l'issue est la leur. Gagnée par l'attaquant : `world` change `streets[].gang` sur `clash_ended`.
- Premier sacrifié si ça bloque : la guerre jouée en vrai, garder le tirage.

---

## dev-rendu (`src/render/`)
Lire `DIRECTION-V2.md`, parties 1, 2, 6 et 7. Tes fichiers `traffic.ts`, `crowd.ts` et `chunks.ts` existent : les brancher sur `state.traffic.vehicles` et `state.crowd.walkers`.
- **Interpolation** : `prevPos`, `prevHeading` comme les unités. `steer` de -1 à 1, même sens que `heading` : multiplier par l'angle maximal. Voitures garées : objets de la carte moins `takenObjects`.
- **`WalkerAction` vers ta pose** : `marche` marche, `fuit` course, `filme` et `regarde` filme ou attente, `mains_levees`, `cache` accroupi, le reste attente jusqu'aux clips `sit`, `phone`, `talk`, `smoke`.
- **Lumière et brume par quartier** : Banlieue inchangée, Port `#bff5e0` et brume `#10232a`, Centre `#ffd9a0` et brume `#19162c`. Mélange sur la largeur de l'avenue, par la carte de lumière, aucune lumière dynamique en plus. Eau `#0e2a30`.
- **Lisibilité** : unité d'intervention, anneau double ; chefs, anneau à 4 crans ; guerre des gangs, anneau pointillé pour le second camp ; passants, aucun liseré. Voiture volée : liseré vert et rectangle au sol, au sol seul si elle est vide, liseré blanc au survol d'une voiture à prendre, orange pour les rivaux.
- Feux : `traffic.lightAt(junction, axis, now)`, un point émissif par mât. Météo : `city.weather`, transition continue. Eau, fumée (`smokes`), feu et explosion des voitures, phares.
- `pick` remplit `vehicle` ; `view.followVehicleId` fait suivre la caméra. Carte en blocs de 24 × 24, brouillard selon le quartier.
- Remplacer `STREET_IDS` par `map.streetIds` (zones du gang, `index.ts`). Business : l'identifiant est le nom du modèle.
- `armurerie` et `bureau` : rectangles dans `hideout.rooms`, devant l'atelier ; les meubles ne se touchent pas avec les postes debout, déplace ces postes au besoin. 8 lits au dortoir niveau 5.
- Budget : 150 appels de dessin, 60 images par seconde avec 120 passants et 36 véhicules.

## dev-ui (`src/ui/`)
Lire `DIRECTION-V2.md`, parties 6 (voiture volée) et 7 (mini-carte : couleurs, symboles, ordre de dessin).
- **Mini-carte et grande carte** (M, à libérer si déjà prise) : fond dessiné une fois dans une toile, repères par image. Clic : `renderer.focusOn`. Ne montrer que ce que l'équipe voit ou sait.
- **Véhicules** : clic droit sur une voiture = `monter`. À bord : clic = `conduire`, bouton « Descendre », jauge de carrosserie, places. Clavier ZQSD et flèches : `drive` quand les touches changent, zéro à la perte du focus, `followVehicleId`. Ces touches déplacent la caméra à pied : ne les prendre qu'avec un conducteur sélectionné.
- **Lieux** : compléter `placeLabel` et les boutons pour `relais`, `site`, `commerce`, `evenement`, `livraison`. Boutons grisés par `checkCommand`.
- **Planque** : garage (maquiller, réparer, vendre, partir avec : `vehicleId` au départ), départ depuis un relais, réputation et contrôle par quartier, rackets, 8 hommes, 20 jalons, armurerie, bureau. Tri des rues par quartier.
- **Annonces** : événements de rue, guerre, appel d'un commerçant, chef, quartier contrôlé, météo (discret). Rien de bloquant.
- Textes et icônes provisoires à revoir : `text.ts`, `report.tsx`, `icons.tsx`. Difficulté de 1 à 7 : l'échelle à 3 crans ne suffit plus.

## dev-son (`src/audio/`)
- Tirs `fusil_assaut`, `precision`, `revolver` (voix provisoires dans `SHOT_SOUND`), couteau, impacts `vehicule` et `bouclier`, ouverture des 3 nouveaux conteneurs.
- Moteurs : les 6 véhicules les plus proches, hauteur selon la vitesse. `horn`, `skid`, `vehicle_crashed`, `vehicle_exploded`, `lock_forced`, sirènes (`siren`).
- Ambiance par quartier (`query.districtAt`) : eau et métal au Port, foule et musique étouffée au Centre. Foule selon le nombre de `walkers` proches, cris sur `crowd_scared`. Pluie selon `city.weather`. Alarme sur `alarm_started`.
- `ambience.ts` lit `map.streets[mission.streetId]` : correct, garder.

---

## Blender
Formes, couleurs, enseignes et détails : `DIRECTION-V2.md`, partie 5. Dimensions, nœuds, budgets et ordre de livraison : `docs/ASSETS.md`, qui prime. Couleurs nouvelles : `petrole`, `pierre`, `neon_menthe`, `neon_or`, `neon_violet`.

- **blender-ville** : routes et sols d'abord. `quai` et `bateau` descendent sous le sol (`base`). `entrepot` et `bijouterie` : vides à l'intérieur, `toit` séparé, portes aux cases locales données. Vert, orange et bleu vifs interdits dans le décor, sauf la lampe du relais.
- **blender-objets** : les 3 véhicules existants d'abord, avec roues, portière et sièges. Réutiliser la même roue partout. Carrosseries ternes.
- **blender-personnages** : bonnets et chapeaux attachés à l'os de la tête, 60 triangles environ. `docker_1` sans crête ; `famille_1` avec chapeau clair, sinon il ressemble à `homme_main_1`.

Chaque modèle : vérifier un rendu, exporter par `npm run asset -- <script>`, ne pas toucher aux entrées des autres dans `manifest.json`.

---

## Demandes reçues pendant la vague A
À traiter en vague B par l'agent nommé. Elles complètent sa partie ci-dessus.

De dev-sauvegarde (météo, événements et guerre écrits, essayés sur la carte V1 seulement) :
- **dev-monde** : lire `clash_ended` dans `ctx.lastEvents` pour changer `streets[].gang` ; filtrer par `gang` les guetteurs et les adversaires d'une prise ; ne pas compter la police d'une `descente` dans `policeMet` ni `unseenFor` ; garantir un objet dans la caisse `city.memo.indic_caisse`.
- **dev-ia** : `vendeur`, `indic`, `recrue` et `commercant` restent sur place ; faire se battre les deux camps de `event.unitIds` (`memo.camp` = taille du premier), surtout pour `descente` (police contre gang) ; `sameSide` et le moral tiennent compte de `gang`.
- **dev-economie** : sur `street_event_ended` réussi, verser argent et influence, ajouter `event.recruit` à `recruits`, compter `evenements_saisis`. Réputation `eventHelped` lue dans `ctx.lastEvents`. Exporter `addItem` et `createRecruit(ctx)`.
- **dev-combat** : `spawnVehicle` accepte `voiture_luxe` en `ambiant` et `gare`.
- **dev-ui** : afficher `indic_x` et `indic_z` sur la carte.
- **dev-sauvegarde**, passe 2 : `src/data/city.json` reçoit le nouvel essai (30 s), la distance « sur place » (25 m), la taille minimale d'un camp (2) et le délai de début de partie (300 s). Autorisé à modifier `city.json` et son type pour ces quatre clés.

De dev-son (sons écrits, essayés sur un état factice) :
- **dev-combat** : émettre `lock_forced` au début du forçage (le son couvre `duration`) et remplir `Vehicle.siren`.
- **dev-economie** : regrouper `crowd_scared`, avec un vrai `count`.

Pour tous : le dossier temporaire est commun, chacun range ses fichiers dans un sous-dossier à son nom et ne touche pas à celui des autres.

De dev-monde (passe 1 livrée : `getMap()` rend la ville) :
- **Tous** : un feu est lié au croisement qui contient son mât ; `rot` 0 ou 2 = axe x, 1 ou 3 = axe z.
- **dev-economie** : les `walkSpots` avec `seat` sont sur le siège, donc case non marchable.
- **dev-combat** : la rue de la Gare n'a pas de voie (murets sur la chaussée). Vitesses de voie dans `plan.ts` (`LANE_SPEED`).
- Guetteurs et passants n'existent qu'à moins de 55 m de l'équipe, à cause du plafond de 30 unités.
- **equilibrage** : Conteneurs et Casino ne sont pas prenables avec l'équipe de départ, à vérifier.

De dev-rendu (rendu V2 livré, mesuré avec une foule et une circulation fabriquées) :
- **integrateur** : remplir `view.hoveredVehicle` avec `pick().vehicle` et `view.followVehicleId` quand l'équipe roule (si dev-ui ne l'a pas fait). Refaire la mesure avec la vraie simulation à 120 passants et 36 véhicules. Regarder de près : renversement, liseré orange des rivaux, portes du fourgon blindé, intérieurs de l'entrepôt et de la bijouterie, business neufs.
- **dev-monde** : varier les voitures garées de la Banlieue par la teinte ou le modèle, sans changer leur emprise ni leur couverture.
- **directeur-artistique** : l'eau du port a des taches trop marquées, façon camouflage.

De dev-monde (passe 2 livrée, essayée en simulation avec équipe invincible) :
- **equilibrage** : passer `police.maxLevel` à 3. `ACTIONS.fourgon.lifetime` ne sert pas.
- **dev-rendu** : teinter les fourgons garés de la Banlieue selon `MapObject.id`.
- **integrateur** : un pas isolé à 45 ms non expliqué dans `world`, et un premier pas de foule à 45 ms. À trouver sur la vraie partie. Tester la caisse de l'indic et la descente. Aucune action n'a été jouée à difficulté réelle.

De dev-ia (livré, essayé en simulation) :
- **equilibrage** : la Famille gagne 32 fois sur 32 contre un robot de niveau 10 au marché et au casino. Le Parrain n'utilise sa fumée que dans moins de la moitié des combats. Constantes en tête de `styles.ts`, `drive.ts`, `feud.ts`, `police.ts`, à passer dans `src/data` si besoin.
- **integrateur** : essayer à l'écran les gangs avec circulation active, brume et averse, la percussion et les barrages.

De dev-combat (circulation et conduite livrées) :
- **integrateur** : dans `sortie.ts`, utiliser `takeVehicle(ctx, id, pose, crew)`, conducteur d'abord. Prévoir un pas à blanc au chargement (premier pas à 54 ms, code à froid). Conduite au clic : environ 14 chocs légers sur 142 m, à juger à l'écran. Camion et bus se coincent dans les rues étroites de la Banlieue.
- **dev-economie** : refuser bouclier et arme à deux mains (`objet_incompatible`).
