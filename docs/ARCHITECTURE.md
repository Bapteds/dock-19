# Architecture

## Flux
```
souris, clavier -> ui -> Command -> sim.dispatch
sim.update(dt réel) : commandes, puis 0 à 5 pas de 50 ms -> GameEvent[]
Frame { state, map, alpha, events, view, settings } -> render, ui, audio (à chaque image)
```
- `src/core/types.ts` : tous les types (ceux de la V3 sont écrits dans `types-v3.ts`, à importer depuis `types.ts`). `src/core/query.ts` : aides communes (`newId`, `unitById`, `distance`, `toCell`...). `src/data/index.ts` : données typées. `src/app/api.ts` : contrat entre rendu, interface, son et application.
- `src/app/game.ts` relie déjà tous les modules : remplir les stubs suffit. Ne changez pas une signature exportée. Des fonctions en plus sont permises, mais les autres agents ne les connaissent pas.
- `src/core` compile sans DOM (`tsconfig.core.json`). `Math.random`, `Date.now` et Three.js y font échouer `npm run check`.

## Planque et mission
Un seul `GameState`, une seule carte, trois phases :

| Phase | Contenu | Sortie |
|---|---|---|
| `planque` | Gestion. `mission` est null, il n'y a aucune `Unit`. Le rendu montre la planque sans toit et place les hommes sur `map.hideout.idleSpots`. | `start_mission` |
| `mission` | Mission ou sortie en ville. `world` crée `mission` et ses unités à partir des `Man`. | `world` pose `mission.outcome` |
| `bilan` | Temps arrêté, mission figée à l'écran, `report` rempli. | `close_report` |

- `Man` = l'homme durable. `Unit` = son corps en combat, lié par `manId`, jeté à la fin. `settleMission` reporte les conséquences sur `Man`.
- Le temps, les business et les paies avancent aussi en mission. Les contre-attaques sont gelées (`world` décale `attack.at`), sauf en balade.
- La pause fige les pas, pas les commandes. `sim` seul change `phase` et `paused`.
- Commandes d'`economy`, `start_mission` et `pay_bribe` : en planque seulement. Exception en ville : `collect`, `upgrade_business` et `build_business`, devant le local (`world.checkOnSite`).
- Défense : lancer `start_mission` `defense` entre l'alerte et l'assaut. Assaut ignoré = rue perdue.
- Fin : prise et défense finissent sur place. Braquage : tous les hommes debout dans `exitZone`, ou `extract`. Un homme à terre hors de la zone est abandonné et meurt, sauf en prise ou défense gagnée. Porté jusqu'à la zone, il est sauvé.
- `extract` au braquage sert à partir sans les blessés à terre. Refus : `personne_dans_la_zone`, puis `equipe_hors_zone` tant qu'un homme debout peut encore rejoindre la zone. Un homme enfermé sans chemin ne bloque pas. L'interface grise le bouton avec la raison, via `checkCommand`.
- En fin de mission, `world` peut passer en `mort` un homme à terre qui n'a pas été ramené.
- En défense, `gang_broken` ne fait fuir que les hommes présents : la vague suivante arrive à l'heure, `world` remet alors `gangMorale` à neuf, et la défense est gagnée quand toutes les vagues sont venues et qu'il ne reste que des hommes à terre ou en fuite.
- La jauge de police ne baisse pas tant qu'une patrouille est en route (`mission.memo.police_a`).
- `settleMission` finit par `stepMilestones` : le bilan annonce les jalons gagnés par la mission.

## Sortie en ville
Règles du jeu : `docs/GDD.md`, « Ville ouverte ». Travail par agent : `docs/VILLE-OUVERTE.md`.

Une sortie est une `mission` avec `sortie` rempli, sur toute la carte (`area`), dont `exitZone` est la planque (`map.hideout.homeZone`). L'action en cours prend la place de la balade dans les mêmes champs :

| | En balade | Pendant une action |
|---|---|---|
| `mission.kind` | `sortie` | `braquage`, `prise` ou `defense` |
| `mission.streetId` | rue où se trouve l'équipe (`streetAt`) | rue de l'action, fixe |
| `objectives`, `captureZone` | vide, null | comme une mission |
| `stage` | `approche` au calme, `action` en alerte | `approche` ou `action`, jamais `fuite` |
| `sortie.actionStartedAt` | null | `elapsed` au début |

```
planque -start_mission sortie-> balade -> action -> balade -> ... -extract-> bilan, ou planque si rien de notable
```
- `mission.sortie !== null` : on est en ville. `mission.kind` : ce qu'on y fait. `mission.outcome` reste null jusqu'au retour.
- Début d'une action : `world` change les champs, émet `action_started`. Fin : `world` ajoute un `ActionResult` à `sortie.actions`, remet la balade, émet `action_ended`. `economy` règle chaque résultat une fois (`settled`), au même pas, sinon dans `settleMission`.
- `mission_started`, `mission_ended` : une fois par sortie. `mission_ended.quiet` : pas de bilan, `sim` revient en `planque`.
- `mission.loot` traverse les actions et n'est versé qu'au retour. Défaite : perdu.
- Moral et renforts du gang : toujours par `frontOf(mission, streetId)`. Rue d'une unité non jouée : `unit.ai.streetId`, jamais `mission.streetId`.
- `call_men` ajoute des unités, `send_home` les passe en `parti`. Une unité de l'équipe n'est jamais retirée de `mission.units` : c'est ainsi qu'un homme rentré ne ressort pas et que le bilan le retrouve.
- `world` peut retirer de `mission.units` les autres unités parties, ou mortes et fouillées, loin de l'équipe : ne pas garder un `Unit` d'un pas à l'autre, seulement son id.

## Ville entière (V2)
Consignes par agent et plan de la ville : `docs/V2-CONSIGNES.md`. Emprises : `src/core/world/plan.ts`.

- **Carte** : `getMap()` rend encore celle de la V1 (`id: 'banlieue'`). `dev-monde` la remplace par `id: 'ville'`. `map.streets` a toujours les 9 rues ; `map.streetIds` dit lesquelles existent. `query.content(map)` cache business, pièces et jalons de la V2 tant que la ville n'est pas là.
- **Bases** : planque, et un relais par rue tenue hors Banlieue (`query.openRelays`). `mission.exitZone` = la plus proche. Tout le code de la V1 qui lit `exitZone` reste juste.
- **Gangs** : `streets[].gang` pour une rue, `unit.gang` pour un homme. Deux gangs différents sont ennemis (`areHostile`). La faction reste `gang`.
- **Quartiers** : `districts[].controlled` = chef battu et au moins une rue tenue.

### Ville en données (`src/data/ville/`)
Les identités sont dans les sauvegardes. Elles sont écrites, jamais déduites de ce qui entoure. `world/town.ts` lit les fichiers et refuse de démarrer sur un identifiant en double ou retiré.
- `batiments.json` : place, adresse (`street`, `district`, `way`), porte et fenêtre comptées depuis le coin du bâtiment, numéros des autres portes. Reculer un bâtiment = changer `at`. Dans le code : `BuildingPlacement.streetId`, `districtId`, `wayId`. Pour l'adresse d'une maison, d'un bien, d'un commerce ou d'un service, lire son champ, pas `streetAt`, réservé à un point quelconque.
- `objets.json` : mobilier, voitures garées, feux, éclairage. Déplacer = garder l'identifiant. Retirer = l'écrire dans `retired`. Ajouter = `<modèle>_v<next>`, puis `next` + 1. Une rue élargie ou nouvelle ne pose ni ne déplace ses mâts toute seule.
- `promenades.json` : lieux de promenade des 400 premiers, à leur place d'origine. Ne change plus.
- `WalkSpot.id` est stable, l'index dans `map.walkSpots` ne l'est pas : ne jamais sauvegarder l'index.
- Habitants : la première promotion (`people.count`) ne lit que les bâtiments `origin: true` et leurs portes de départ (`seat`). La seconde (`people.second.count`, 0 aujourd'hui) habite les bâtiments nouveaux et travaille partout ; un ancien peut y gagner `oldLinks` proches. Un bâtiment d'origine ne change pas de rôle dans `people.places`.
- Contrôle : `node tools/check-stability.mjs`, après tout changement de carte, d'habitants ou de maisons.

### Grande ville : fondations (vague 2)
Mode d'emploi complet, avec exemples : `docs/grande-carte/ETAT-FONDATIONS.md`, section 6.
- **Repère** : la carte commence en (`map.x0` ; `map.z0`), négatifs. Une case se lit par `cellAt`, `groundAt`, `cellIndex`, `inMap` (`query.ts`), jamais par un calcul à la main.
- **Fenêtre** : ce qui bouge dans la grille ne vit que dans 384 m autour du joueur (`world/window.ts`). Hors d'elle, on suit le réseau de rues ou on reste en données.
- **Listes ouvertes** : `DistrictId`, `StreetId`, `GangId`, `ShopId`, `SiteId`, `FenceId` sont des textes. Listes et contrôle au démarrage : `core/lists.ts`. `streetAt` et `districtAt` peuvent rendre null.
- **Rues** : écrites dans `src/data/quartiers/`, posées par `world/lines/`. Voies, trottoirs, sol, cartes et rendu lisent la même donnée, `map.laid`.
- **Biais** : `MapObject.angle` s'ajoute à `rot`. `rect` est l'emprise avant le biais ; ses cases : `cellsOf`. `map.slants` donne le vrai mur aux voitures.
- **Niveaux** : `Vec2.level`, absent au sol, 1 et 2 sur un pont, 10 et plus dans un immeuble. Toute comparaison entre deux êtres passe d'abord par `apart` (`world/deck.ts`). Une position se recopie entière, `level` compris.
- **Étages** : `map.towers`, `world/sheet.ts`, commande `take_floor`, état `homes.sheet`, présent seulement quand le personnage est dedans. L'étage tourne avec l'immeuble : positions en repère de la carte, plan en repère de l'immeuble (`ontoMap`, `ontoPlan`), cases non entières (`toCell`, `cellCenter`).
- **Affichage** : morceaux de 100 m (`render/sectors.ts`), ponts à part (`render/bridge.ts`).

### Conduite de la grande ville : contrats
- `Vehicle.slip`, `spin`, `hold` : 0 par défaut, absents des anciennes sauvegardes, donc `v.slip ?? 0`. `hold` est l'adhérence arrière perdue. À remettre à 0 en passant de la conduite libre aux voies, et inversement.
- Réglage : commande `set_drive_style` (`souple`, `nerveux`, `arcade`), gardé dans `traffic.driveStyle`, lu par `traffic.driveStyleOf(state)`. Valeurs : `TRAFFIC.driving`. Fiches : `grip`, `slide`, `offroad`, `mass`, `civil` dans `vehicles.json`.
- Affichage : `Settings.drive` (façon de diriger, caméra), lu par `driveSettings(settings)`. Touches `camera_voiture` (L) et `diriger` (J), réservées dans `LATER`.
- Bancs : `node tools/drive-bench/banc.mjs` (12 cibles), `node tools/check-streets.mjs` (rues ; pas encore dans `npm run check`).

### Circulation (`src/core/traffic`)
- Une voiture garée de la carte est un `MapObject`. Dès qu'on la prend : son id va dans `traffic.takenObjects` et un `Vehicle` la remplace. Les deux ne coexistent jamais.
- Le conducteur civil n'est pas une unité : `seats[0]` null et mode `circule` ou `fuite`. Une unité à bord a `vehicleId` rempli et figure dans `seats` : toujours les deux ensemble.
- Véhicule arrêté et vide (`gare`, `abandonne`, `epave`) : dans la grille, donc obstacle et couverture. Les autres n'y sont pas ; c'est la voiture qui évite, freine ou renverse. `gridVersion` prévient `world`.
- Conduite : ordre `conduire` (clic) ou commande `drive` (clavier), qui l'emporte tant qu'une touche est enfoncée.
- `lightAt` est une fonction pure du temps, appelée aussi par le rendu.
- Butin : `mission.loot` suit l'équipe, à pied ou en voiture. `Vehicle.trunk` = ce qui traînait dans la voiture, versé une fois à la montée.
- Fin de sortie : `world.endSortie` appelle `storeVehicle` pour la voiture de l'équipe dans la zone de retour, puis `traffic` se vide.

### Foule (`src/core/crowd`)
Un `Walker` n'a ni vie ni chemin calculé et n'est pas dans `mission.units`. Règle de promotion : `crowd.promote` le remplace par une `Unit` `passant` à la même place dans quatre cas seulement, `touche`, `temoin`, `vise`, `role`. Elle passe par `world.roomFor` (30 unités debout au plus) : sans place, il reste un passant et rien ne se passe. Redevenu calme et hors de vue, il revient dans la foule.
Un passant peut appeler la police sans être promu : `crowd_reported`.

### Vie de la ville (`src/core/city`)
Météo, événements, guerre des gangs. `weatherMult` vaut 1 sous la pluie ordinaire et en mission du menu. Un événement n'empêche jamais une action.

### Sauvegarde
`toSaved` retire la foule et la circulation ordinaire : elles se recréent. Restent les véhicules volés, occupés, ou qui ont un rôle. Un module ne doit donc jamais supposer qu'un passant ou une voiture ordinaire survit à un rechargement.

## Personnage et ville (V3)
Travail par agent : `docs/V3-CONSIGNES.md`.

### Le personnage et les trois phases
Rien n'est ajouté aux phases de la V2. Le personnage en ville est une sortie avec `sortie.player === true` :

```
planque -enter_city-> mission (sortie, player) -extract à une base-> planque
                                               -mort-> planque, status hopital jusqu'à `until`
                                               -arrêté-> choix -> planque, status libre ou prison
```
- Jamais de `bilan` : `sim.finishMission` passe directement à la planque, même après une prise de rue. Une action finie en ville rend la balade, comme en V2. Il peut donc rester en ville sans limite.
- La planque est l'écran de gestion ; le temps y avance. À l'hôpital ou en prison, on y est aussi, et `enter_city` est refusé.
- `enter_city.propertyId` (facultatif) : bien de `property.hideoutsOf` dont on part, `streetId` étant alors sa rue ; absent, la base est choisie par `streetId`, comme avant. `src/core/player` (dev-joueur) refuse un bien hors de cette liste et transmet le champ à `world.checkOuting` et `startOuting` ; `src/core/world` (dev-monde) en tire la zone de retour et le point de départ ; `src/ui` (dev-ui) propose le choix à l'écran.
- Missions du menu et balade V2 : inchangées, avec les hommes seuls. Le personnage n'y va pas. `isManAvailable(PLAYER_ID)` est faux.
- Missions à distance : dans `state.remote`, hors de `state.mission`. Elles avancent en planque, en ville et pendant une mission du menu. Seuls la pause et le bilan les arrêtent. `isManAvailable` est faux pour un homme parti (`query.isAway`).
- Sa fiche est `state.player.man`, numéro `PLAYER_ID` (-1). Il ne prend ni place au dortoir, ni salaire, ni loyauté, et ne meurt jamais pour de bon.

### Contrôle direct
```
touches, souris -> ui -> player_intent (quand il change) -> sim : player.intent -> stepPlayer -> movePlayer(…, 50 ms)
                                                       rendu : createPredictor -> movePlayer(…, alpha × 50 ms)
```
- `movePlayer` (`src/core/player/move.ts`) est pure et continue en `dt`. Le rendu repart à chaque image du dernier état simulé : la réponse vient à l'image suivante et l'erreur ne s'accumule pas. Une petite correction amortie efface les sauts.
- `isDirect` : à pied, debout, sans ordre. Un ordre V2 (monter, soigner, porter…) suit le chemin normal de `combat` ; bouger ou attaquer l'annule. Au volant : commande `drive` de la V2.
- L'attaque passe par `combat/direct.ts`, appelé par `stepUnit` à la place des ordres, avec les mêmes règles que les autres. Seuls écarts, tous dans `PLAYER.hands` : `computeHit` (tireur ou cible en contrôle direct) et `damageUnit`. L'événement `melee` a `targetId: null` pour un coup dans le vide.
- Touches : `src/app/keys.ts`, enregistrées dans `Settings.keys`. `ViewState.control` choisit entre le jeu de touches direct et celui de la V2 : en pause active, tous les raccourcis et la sélection à la souris de la V2 reviennent.
- Touche E : un seul classement, dans `src/core/player/rank.ts` (`rankOffers` trie, `mainOffer` choisit). L'interface le réutilise avec ses propres offres, elle ne trie rien elle-même.

### Contrat d'intérieur
- Un intérieur est joué à la vraie place du bâtiment : `HomeDef.interior` = son emprise moins un mur d'une case. Pas de deuxième carte, pas de chargement de zone.
- `world.interiorOf(map, homeId)` rend toujours le même plan, tiré de l'identifiant. 14 modules (`homes.json`), de 2 × 2 à 9 × 9 cases, tournés librement. L'emprise est coupée par des cloisons d'une case, avec une porte d'une case par cloison : toutes les pièces communiquent. Jamais de cloison devant la porte ou la fenêtre.
- Meubles : dos au mur (`rot` = sens de la face), au centre, ou accrochés. Chaque pose garde le sol d'un seul tenant et un accès à chaque meuble à fouiller. `spots` : lits, sièges, postes, pour les habitants.
- Grille : `geometry.overrides` creuse le bâtiment et pose cloisons (`mur`) et meubles (`cover`) quand `homes.active.enteredBy` n'est pas null. Chemins, vues, couverture et balles suivent sans autre code. Porte ouverte ; fenêtre ouverte dans la grille seulement si on est entré par elle. Sinon l'équipe en sort par `enter_home` `fenetre` envoyé de l'intérieur (`memo.par_fenetre`) : la grille reste fermée, ni habitant ni police n'y passent. Changer `homes.active` ou `revision` refait la grille.
- Rendu : lit le même plan. Un seul intérieur actif, `state.homes.active`.
- Les listes d'`estate.ts` et `interior.ts` donnent des identifiants et des plans déjà dans les sauvegardes : ajouter à la fin, ne pas réordonner. Portes et fenêtres : « Ville en données ».

### Argent
`resources.money` = argent propre. Argent sale = `finance.dirty` (planque) + `player.cash` (sur lui). Il ne change que par `economy.addDirty`, `payFrom` et `depositHaul`. En sortie du personnage, l'argent de `mission.loot` passe dans ses poches à chaque pas ; objets et matériaux restent dans `mission.loot` jusqu'au retour.

### Heure
`city.clockOf(now)` : pure. Un jour = 1 440 s, dont 960 de nuit (19 h à 7 h). Une partie commence à 21 h. « Chaque semaine » = 3 jours de jeu.

## Ville vivante (V4)
Travail par agent : `docs/V4-CONSIGNES.md`. Types : `src/core/types-v4.ts`, importés depuis `types.ts`. Durées : en secondes de `time.now`, sauf les horaires, en heures de `clockOf`.

`V4_OPEN` (`query.ts`) vaut `true` depuis la vague 3 : la ville vivante est ouverte à toutes les parties. `openV4(false)` redonne les règles de la V3, pour les outils de comparaison seulement. Un tirage ou un effet de la V4 ajouté dans un ancien fichier reste derrière `V4_OPEN`.

### Carte et navigation
- `map.ways` : 13 voies nommées. `map.entrances` : portes de chaque bâtiment, la principale a l'identifiant du bâtiment, les autres `<bâtiment>:<n>`. Conteneurs, grues et bateau n'en ont pas. `map.civics` : lieux publics.
- `nav.toMap(vue, position)` et `nav.fromMap` : la seule conversion entre monde et carte, pour les deux cartes, les repères du bord et le rendu. `MapView.yaw` = `renderer.cameraYaw()`, ou 0 pour le nord fixe. `headingOnMap` tourne une flèche, `pinToEdge` colle un repère au bord.
- `state.nav` : destination, itinéraire, 5 repères, lieux et quartiers connus, pièces vues, zone de recherche. Itinéraire recalculé par `stepNav`, jamais sauvegardé. `allKnown` : partie venue de la V3, tout est connu.
- Réglages d'affichage : `Settings.map`, hors de la partie.
- `src/ui/map/` : le reste de l'interface n'importe que `src/ui/map` (index).

### Habitants
- Fonctions pures : `npc.everyone`, `personOf`, `linksOf`, `scheduleOf`, `whereIs`, `peopleNear`, `moodOf`, `isOpen`. `state.people.list` ne contient que ceux qui ont changé.
- Identifiants : les habitants de la V3 gardent `<maison>:<rang>`. Les autres : `<bâtiment>/<logement>:<rang>`, plus `~<génération>` pour un remplaçant.
- Dans la scène : `Walker.personId`, puis unité par `crowd.promote` comme les autres passants.
- `npc.warmPeople(state)` calcule les 400 journées d'avance. `app/game.ts` l'appelle au début et au chargement d'une partie, pour éviter un à-coup en jeu.

### Crimes et enquêtes
```
acte -> crime.stepCrime ouvre un CaseFile (cache) -> étapes de découverte -> signale (secours) -> enquete -> mandat -> juge | classe
                                                  corps déplacé -> disparition -> enquete
```
- `stepCrime` lit lui-même `ctx.events` : personne n'a à déclarer un meurtre ou un vol joué normalement. `openCase` sert aux crimes mis en scène par un autre module (contrat, vengeance).
- Un crime, une punition : `heatPaid` devient vrai au premier `heat_changed` causé par ce crime. Ensuite, ni `world/police.ts` ni `crime` n'ajoutent de recherche pour lui. Un corps avec dossier est trouvé par `crime`, plus par `npc/bodies.ts`.
- Loin du joueur, dossier et secours sont des heures. Près de lui, un habitant, un véhicule et des unités `ai.role === 'secours'` jouent l'étape.
- Véhicules de service (`traffic/calls.ts`) : l'épave portée est à la hauteur `memo.hauteur`, `memo.remorque` désigne son camion ; elle n'est plus un obstacle. Un véhicule qui doit repartir et reste bloqué plus de 40 s disparaît, avec son équipe, dès que le joueur ne les voit plus.
- Pris sur place : `inquiry.redHanded` lit `player_caught`, relève tous les indices du crime voisin et le rend jugeable. Il passe avant `justice.startCustody`.
- Agent d'une scène : tant que `ai.role` vaut `secours`, l'attaquer est une attaque de secours. `ai/scene.ts` (`spotChief`) le fait passer à `police` quand il interpelle.
- Ruban de police : les passants font demi-tour devant une scène de crime (`crowd/common.ts`, `underTape`).

### Lieux publics
- `world.civicLayout(id)` : plan pur, jamais sauvegardé. `world.enterCivic` ouvre une sortie du personnage avec `sortie.civic` ; la grille se creuse par `geometry.overrides`, comme une maison. `query.civicOf(state)` : le lieu en cours. `sim` n'appelle alors ni `stepTraffic` ni `stepCrowd`.
- Procès : `player.status` reste `arrete`, donc la simulation est arrêtée ; seules les commandes agissent. Prison : `status` `prison`, la simulation tourne.
- « Passer la peine » : tant que `justice.serveTimeLeft(state) > 0`, `sim.update` joue `JUSTICE.prison.serve.steps` pas ordinaires par appel. Rien n'est sauté : paie, équipes et enquêtes suivent leur cours.

### Changer de ville
`leave_city` : `economy` vérifie, `sim` crée une partie neuve, `economy.carryOver` y écrit ce qui est gardé, puis tout le contenu de `state` est remplacé. L'objet `state` reste le même. Rendu, interface et son vident leurs caches sur `city_left`, et `app/game.ts` sauvegarde aussitôt.

## Téléphone
Règles : `docs/GDD-TELEPHONE.md`. Travail par agent : `docs/TELEPHONE-CONSIGNES.md`, « Vagues ». Types : `src/core/types-phone.ts`, importés depuis `types.ts`. Commandes et événements commencent par `phone_`.

`PHONE_OPEN` (`query.ts`) vaut `true` depuis la vague 4. `/?tel` reste accepté, sans effet. `openPhone(false)` le ferme dans les outils : aucune étape, commandes refusées (`verrouille`), touche P sans effet, rien à l'écran. Une partie d'avant reçoit un téléphone et ses contacts au chargement (`save/migrations.ts`).

### Flux
```
touche P, clic -> Command phone_* -> sim.checkPhone -> phone.applyPhoneCommand -> state.phone
                                          choix ou réponse qui porte une commande -> sim.applyCommand (ses contrôles, ses prix)
stepPhone, après stepEconomy : lit tous les événements du pas -> state.phone, événements phone_* -> interface, son, rendu
```
- **Aucun droit en plus.** Un `CallChoice` d'effet `commande` porte la commande d'un autre système. `sim` la contrôle avec `checkCommand`, puis la joue comme si son écran l'avait envoyée. Une commande réservée à la planque reste donc refusée en ville.
- **Rendez-vous.** Quand un système exige d'être sur place, un `Deal` porte ses termes. `deals.dealCommand` dit quelle commande il vaut, `checkDeal` et `settleDeal` la passent au système avec le comptoir venu à lui : `applyFinanceCommand(ctx, commande, comptoir)`, `applyPropertyCommand(ctx, commande, true)`. Seule la condition « être devant » tombe. Prix, verrou, horaires, plafond du jour et bourse sont ceux du système, recontrôlés à l'instant de l'échange ; `Deal.quote` n'est qu'une annonce.
- **Venues.** `world.startArrival` met l'homme dans la ville depuis la même base que `call_men`, à pied ou dans une voiture du garage. Tant que `unit.memo.venue` est posé, `ai/squad.ts` ne le dirige pas et il ne compte ni pour la zone de retour, ni pour le droit de rentrer : `phone/trips.ts` le conduit avec `combat.giveOrder`. `world.endArrival` rend la main à `ai`, ou le fait rentrer. Sa place sur la carte est la sienne (`phone.tripPos`). Fin de sortie : `recallArrivals` les ramène, voiture comprise.
- **Après la venue.** `unit.memo.appele` reste sur l'homme : il suit le joueur, mais rentrer ne l'attend pas (`spawn.isOnHisOwn`). On le renvoie au téléphone (« Rentre te planquer ») ou par l'ordre « repli ».
- **Téléphone d'une victime.** Son affaire découverte ou classée, il est jeté et `phone_victim` `perdu` le dit, dès que la ligne est libre.
- **Piège.** `scenes.springTrap` : un gang entre et charge, ou la police reçoit `trapHeat` de recherche. L'interface dit « C'était un piège » sur `phone_deal_changed` `piege`.
- **Contacts.** `Contact.id` = `contactIdOf(ref)`, un texte stable. Nom, lieu et état se lisent chez leur propriétaire. `phone.relationOf` : loyauté pour un homme, opinion pour un habitant, relation du commanditaire pour un client, `Contact.relation` pour les autres. Un homme mort ou parti garde sa fiche et sa conversation (`gone`).
- **Textes.** L'état garde un `TextRef` (clé, variante tirée une fois, paramètres). `phone.phoneText` rend la phrase de `src/data/phone-texts.json`.
- **En main.** `player.intentOf(state)` retire course, visée et attaque, `playerSpeed(state, …)` ralentit : la simulation et l'affichage prévu lisent les mêmes. `stepOut` le range sur un coup, une arrestation, une chute, un ordre qui demande ses mains.

### Coût
Rangé : `stepPhone` ne parcourt que ce qui est en cours, le répertoire se relit une fois par seconde, l'interface ne rend rien et `render/phone.ts` sort tout de suite. Sorti : moins de 1 ms par image. Un chemin (`nav.findRoute`) au plus une fois par seconde et par venue.

### À l'écran
En bas à droite, 19 rem (300 px), variable CSS `--telephone`. La mini-carte reste en bas à gauche. Sorti, `<html data-telephone>` est posé et les alertes de rue (`.coin`) glissent à gauche du téléphone, à la même hauteur : `src/ui/phone/phone.css`. Rangé, elles reviennent au bord. Un appel reçu quand il est rangé s'annonce dans `.coin`, jamais au centre.
Toute touche passe d'abord par `ui/phone/act.ts` (`phoneKey`) : Échap range le téléphone avant de fermer quoi que ce soit d'autre.

### Pièges
- Créer l'état du téléphone ne prend ni `newId` ni `ctx.rng`.
- `call_started` existe déjà : c'est un témoin qui appelle la police. Le téléphone du joueur émet `phone_call_started`.
- Les événements émis par une commande ne sont vus d'aucun pas. `stepPhone` lit l'état, pas un `phone_` venu d'une commande.
- La sortie du joueur finit : `phone.settlePhone` range le téléphone et vide `trips`. Les rendez-vous de la rue sont à annuler là aussi.

## Ordre d'un pas (`src/core/sim.ts`)
1. `prevPos`, `prevHeading` copiés (unités, véhicules, passants), `tick` et `now` avancés.
2. `stepPlayer`, `stepAi` (en mission, finit par `stepSquad`), `stepNpc`, `stepTraffic`, `stepCombat` (en mission), `stepRemote`, `stepCrowd`.
3. `stepWorld` (dont `stepHomes`), **V4** `stepCrime`, `stepJustice`, `stepContracts`, puis `stepCity`, `stepProperty`, `stepEconomy` (dont `stepFinance`), `stepPhone` (si `PHONE_OPEN`) et `stepNav`. `stepPeople` (V4) passe juste après `stepNpc`.
4. Si `mission.outcome` est posé : `settlePlayer`, `settleMission`, phase `bilan` (ou `planque` après une sortie sans histoire ou celle du personnage).

`ctx.events` contient les événements du pas en cours : un module voit ceux des modules passés avant lui. `ctx.lastEvents` contient ceux du pas précédent : c'est là que l'IA entend les tirs. Les événements émis par une commande vont au rendu, à l'interface et au son, mais aucun pas ne les revoit.

Conséquence en V4 : `world`, `crowd`, `npc`, `ai` et `player` passent avant `crime`, `justice` et `contracts`. Ils lisent donc leurs événements dans `ctx.lastEvents` ; `city`, `property`, `economy` et `nav` les lisent dans `ctx.events`. Et si un autre module doit réagir au résultat d'une commande, elle note la demande dans `memo` et c'est l'étape suivante qui agit et émet.

## Qui écrit quoi
Tout le monde peut lire. Écrire hors de sa ligne est interdit.

| Champ | Propriétaire |
|---|---|
| `time`, `phase`, `prevPos`, `prevHeading` | sim |
| `nextId` | `newId()` |
| `rng` | `ctx.rng` |
| `resources`, `men`, `recruits`, `items`, `lootPity`, `rooms`, `businesses`, `milestones`, `unlocks`, `stats`, `report`, `nextRecruitRefreshAt`, `nextPaydayAt` | economy |
| `streets`, `heist`, `sites`, `shops`, `jobs`, `police`, `districts` (sauf `reputation`) | world |
| `districts[].reputation`, `crowd` | crowd, par `addReputation` |
| `garage` | traffic y range une voiture (`storeVehicle`) et l'en sort au départ ; economy la maquille, la répare, la vend |
| `traffic`, `Unit.vehicleId`, et `pos`, `heading` d'une unité à bord | traffic |
| `city` | city |
| `mission` : création, `stage`, `elapsed`, `containers`, `props`, `objectives`, `reinforcements`, `loot`, `outcome`, `memo`, ajout dans `units` | world |
| `mission.sortie` (sauf `actions[].influence` et `.settled` : economy ; `actions[].money` est rempli par world, versé par economy) | world |
| `mission.fires`, `mission.smokes`, et `containers[].progress` | combat |
| `gangMorale`, de la mission ou de `sortie.fronts` | ai ; world le remet à neuf au début d'une action |
| `Unit` : tous les champs, sauf ci-dessous | combat |
| `Unit.ai` | ai |
| `Unit.life = 'parti'` (sortie de carte ou de zone, retour à la planque) | world |
| `ViewState` | ui, sauf `control` : app |
| **V3** `player` (sauf ci-dessous), `Unit.pos`, `heading` et `crouched` du personnage sous contrôle direct | player |
| `player.cash`, `finance` | economy, `finance.ts` |
| `player.bag`, `supplies`, `keys` | player, `bag.ts` ; les autres appellent `addGood`, `takeGoods`, `giveSupply`, `giveKey`, `dropKey` |
| `player.man.skills` (expérience) | economy, comme pour les hommes |
| `stats.hospitalisations`, `stats.arrestations` | player ; toutes les autres : economy |
| `mission.sortie.squad` | ai, `squad.ts` |
| `remote` | combat, `remote/` |
| `homes`, `shops[].wealth`, `shops[].nextDueAt` | world |
| `npc`, `Unit.ai` d'un habitant | npc |
| `estate` | property |
| `garage[].place`, `.origin`, `.plate`, et ajout d'une voiture achetée | property ; `traffic` les garde à l'aller et au retour |
| `Settings.keys` | ui, par `updateSettings` |
| **V4** `nav` | nav |
| `people` | npc, `people/` ; les autres appellent `tell` et `setFate` |
| `crime` | crime ; les autres appellent `openCase`, `addClue`, `addTrace`, `callEmergency`, `closeCases` |
| `justice` | justice |
| `contracts` | contracts |
| `legacy` | economy, `legacy.ts` |
| `city.news` | city, `news.ts` ; les autres appellent `publishNews` |
| `city.weather.wet` | city, `climate.ts` |
| `mission.sortie.civic` | world, `civics.ts` |
| `estate.agency`, `PropertyState.squat`, `rentShare`, `Tenant.owed`, `role` | property, `tenancy.ts` |
| `Walker.personId` | crowd, avec les noms donnés par `npc.peopleNear` |
| `Unit.ai` des rôles `secours`, `gardien` et `detenu`, `cible` | crime, justice, contracts |
| `Settings.map` | ui, `map/` |
| **Téléphone** `phone` (sauf ci-dessous) | phone |
| `phone.ledger` | economy, `phone.ts` |
| `Unit.memo.venue` | world, `arrivals.ts` |

Exceptions par appel de fonction : `world` paie avec `economy.spend`, tire le butin avec `economy.rollLoot` ; `ai` donne ses ordres avec `combat.giveOrder`, et `phone` aux hommes en route. À la perte d'une rue, `economy` lit `streets[].owner` : un business dans une rue du gang ne produit rien.

## Qui appelle quoi
| Fonction | Appelée par |
|---|---|
| `combat.createUnit`, `ai.createAiState`, `economy.manStats`, `economy.enemyStats`, `economy.createItem`, `economy.rollLoot`, `economy.spend` | world |
| `combat.giveOrder` | ai (et combat pour les commandes), phone pour une venue |
| `combat.estimateHit` | combat, ai, ui |
| `world.findPath`, `lineOfSight`, `coverAgainst`, `isWalkable` | combat, ai |
| `world.findCover` | ai |
| `world.coverAt` | ui, render (indicateur au survol) |
| `query.frontOf`, `query.streetAt` | tous |
| `world.placesOf` | ui (étiquettes et boutons des lieux), render |
| `world.checkOnSite` | sim |
| `world.spawnEnemy`, `world.roomFor` | crowd, city |
| `world.addHeat` | world ; les autres modules émettent leur événement, `world` le lit |
| `traffic.spawnVehicle`, `emptyVehicle`, `storeVehicle` | world, city |
| `traffic.damageVehicle`, `traffic.checkVehicleOrder` | combat |
| `traffic.lightAt` | traffic, crowd, render |
| `combat.hurt` | traffic |
| `crowd.promote`, `crowd.walkersNear` | combat, traffic, ai, city |
| `crowd.addReputation`, `reputationMult` | crowd, economy, world |
| `city.weatherMult` | ai, combat, traffic, crowd |
| `query.content`, `openRelays`, `districtAt`, `vehicleById` | tous |
| `sim.checkCommand` | ui, pour griser les boutons |
| `player.playerUnit`, `isDirect`, `bagRoom`, `hasSupply` | tous |
| `player.createPredictor` | render |
| `player.interactionsOf` | ui ; réunit `homeInteractions`, `npcInteractions`, `propertyInteractions` |
| `world.checkOuting`, `startOuting`, `endOuting` | player |
| `world.interiorOf`, `homeById` | npc, render, ui |
| `world.needleAt` | ui |
| `npc.populateHome` | world, une fois la porte ouverte |
| `npc.recognition`, `isWatched`, `lightAt` | ai, player, ui |
| `npc.placeBody` | player, traffic |
| `combat.forecast` | ui |
| `economy.payFrom`, `canPay`, `addDirty`, `dirtyOf` | world, player, npc, combat/remote, property ; ui pour les deux lectures |
| `property.hideoutsOf` | world |
| `property.extraBeds`, `launderCapacity`, `seizeProperty` | economy |
| `property.garagePlaces` | traffic, ui |
| `city.clockOf` | tous |
| `economy.*Cost`, `businessOutput`, `maxMen`, `manStats`, `dismantleYield`, `xpForNextLevel`, `world.bribeCost` | ui |
| **V4** `nav.toMap`, `fromMap`, `headingOnMap`, `pinToEdge` | ui, render |
| `nav.wayAt`, `entrancesOf`, `targetPos`, `isPlaceKnown`, `isDistrictKnown` | ui, render, contracts |
| `nav.findRoute` | nav, traffic (entrée des secours) |
| `npc.tell`, `setFate` | crime, contracts, justice, property |
| `npc.isOpen` | world (commerces), economy (receleurs), ui |
| `npc.moodOf` | crowd, render, audio |
| `crime.signsOf` | render, audio |
| `crime.stainMult` | npc, `senses.ts` |
| `crime.crimePriceMult` | property |
| `crime.chargeable`, `chargeOf`, `closeCases` | justice |
| `justice.facesTrial` | player, `arrest.ts` ; ui |
| `justice.startCustody` | `sim.ts`, à la fin d'une sortie arrêtée |
| `contracts.habitOf` | ui |
| `world.enterCivic`, `leaveCivic`, `civicLayout` | justice ; le plan : render, ui aussi |
| `world.doorState` | crime |
| `traffic.callVehicle`, `dismissVehicle` | crime, contracts |
| `city.skyOf` | render, ui, audio |
| `city.smellMult`, `washRate` | crime |
| `city.needsShelter` | npc, crowd |
| `city.nextHour` | npc, contracts |
| `city.publishNews` | crime, justice, contracts |
| `economy.legacyBonus`, `hardness` | tous ; valent 0 dans la première ville |
| `economy.fortuneOf` | justice, ui |
| `property.agencyCommission` | property, ui |
| **Téléphone** `phone.isPhoneOut`, `phonePace`, `phoneGlow`, `pactWith` (`phone/read.ts`, sans dépendance) | player, combat, npc, world, ai, render, audio, ui |
| `phone.settlePhone`, `losePhone` | player, fin de sortie et arrestation |
| `phone.newPhone`, `seedContacts` | sim, save |
| `phone.contactById`, `relationOf`, `noAnswerOf`, `offersOf`, `checkRequest`, `checkTrip`, `tripPos`, `appsOf`, `noticesOf`, `phoneText` | ui |
| `world.checkArrival`, `startArrival`, `endArrival`, `startVisitor`, `meetingSpot`, `openIncident`, `incidentResult`, `closeIncident`, `policeCalls` | phone ; `policeCalls` : ui aussi |
| `npc.personAnswer`, `personMood`, `givesNumber`, `lifeMessage`, `rumorLines` | phone ; `rumorLines` : ui aussi |
| `npc/phone.glowNotice` | npc, `senses.ts` |
| `crime.tapRisk`, `overhear`, `seizePhone`, `photoValue`, `victimPhoneOf`, `stallDiscovery`, `relativeWarns` | phone |
| `crime.traceZone` | nav, `search` |
| `economy.careFor`, `checkCare`, `applyFinanceCommand(…, at)`, `property.applyPropertyCommand(…, met)` | phone, `deals.ts` |
| `economy.weekStatement`, `marketOffers` | ui |
| `economy.applyOffline` | app, après chargement et au retour en planque d'une absence de 60 s ou plus (onglet caché, veille). En mission, un retour met en pause, sans gain. |

Déroulés à plusieurs :
- **Ennemi** : `world` appelle `enemyStats`, `createAiState`, `createUnit`, tire `dropItem` selon `dropChance` (l'arme qu'il porte ; pour un `boss`, null, car `rollLoot('boss')` s'en charge), puis l'ajoute à `mission.units`.
- **Fouille** : ordre `ramasser` -> `combat` approche, remplit `progress`, émet `search_finished` -> `world` ouvre dans le même pas (`rollLoot`), ajoute à `mission.loot`, émet `container_opened`. Pour un `corps` : `rollLoot('corps')` ou `'boss'`, plus `dropItem`.
- **Corps** : sur `unit_down` ou `unit_died` d'un ennemi, `world` ajoute un conteneur `corps`.
- **Renforts** : `ai` émet `reinforcements_called` -> `world` programme la vague. La police arrive selon `police.level`, sans appel.
- **Recherche** : `world` lit `shot` (avec `noise`), `unit_down`, `unit_died`, `witness_reported`, et `visible` ou `ai.lastSeen` des policiers pour `unseenFor`.
- **Fuite** : `ai` donne `fuir` avec un point au bord -> `combat` déplace -> `world` pose `parti` et émet `unit_left`. Moral cassé : `ai` émet `gang_broken` une fois.
- **Trait `panique`** et **`tir_spontane`** : appliqués par `combat` aux hommes du joueur.
- **Expérience** : `stepEconomy` lit `shot`, `melee`, `unit_down`, `unit_healed`, `container_opened`. `settleMission` compte la fin de mission (rues, braquages, police) avec `mission.kind` et `outcome`, car `extract` agit hors d'un pas.
- **Statistiques** : `economy` seul les écrit. `rues_tenues` et `hommes_max` se lisent dans l'état.
- **Verrous** : `unlocks` ouvre rues, business, pièces et actions. Le dortoir et le braquage sont toujours ouverts.

## Qui émet quoi
Les événements sont groupés par émetteur dans `types.ts` (`// --- combat ---`, etc.). Un module n'émet que les siens. Exception : `mission_ended` et `street_*` viennent de `world`, y compris en planque pour `street_lost` et `street_attack_warning`.

## Repère et unités
- Sol x (est), z (sud), y vers le haut, 1 unité = 1 m, comme Three.js. La simulation est plate, à y = 0.
- Case (cx, cz) = [cx, cx+1[ × [cz, cz+1[, centre à +0,5. `toCell`, `cellCenter`. Index de grille : `cz * width + cx`.
- `heading` et `rotation.y` : même angle. 0 = +Z, π/2 = +X. Direction = (sin h, cos h).
- `rot` = quarts de tour, `rotation.y = rot × π/2`. `rect` est l'emprise déjà tournée ; le modèle se pose à `rectCenter(rect)`.
- Obstacle `basse` : on voit et tire par-dessus. `haute` et `mur` : bloquent la vue, mais on se penche aux coins.
- Probabilités de 0 à 1, jauges de 0 à 100, durées en secondes de jeu. Modificateurs : voir `STAT_MOD_IDS`.
- Conteneurs : `corps` se traverse, les autres comptent comme `basse`. Modèles : `caisse_enregistreuse` (posée sur le comptoir, y = 1,05), `coffre_fort`, `caisse` -> `caisse_butin`, `corps` -> `sac_butin`.

## Sauvegarde sur le disque
`SaveFile { version, savedAt, state }`, possible à tout moment, mission comprise. Changer la forme de `GameState` = augmenter `SAVE_VERSION` et écrire la migration.
Version 4 : `player`, `remote`, `homes`, `npc`, `finance`, `estate` ajoutés ; l'argent de la V2 reste dans `resources.money`, donc propre ; une balade V2 en cours se finit avec ses hommes seuls.
Version 5 : `nav`, `people`, `crime`, `justice`, `contracts`, `legacy`, `city.news`, `weather.wet`, `sortie.civic` et les champs des biens et locataires ajoutés. Une partie V3 garde toute la carte connue (`nav.allKnown`).
Version 6 : `phone`. Une partie d'avant reçoit un téléphone neuf ; ses hommes, et les services débloqués dont elle connaît l'adresse, sont déjà au répertoire.
Version 7 : quartiers, rues et gangs en listes ouvertes, positions possibles en négatif, écriture abrégée (`src/save/compact.ts`). La partie reste dans `localStorage`, pour une écriture finie quand la page se ferme ; ses copies vont dans IndexedDB (`src/save/vault.ts`, base `clan`), et elle aussi si `localStorage` est plein. Au chargement, la plus récente gagne. La partie d'avant la conversion est gardée : `clan.avant-v7.<emplacement>.<date>`.
`homes.sheet` et `homes.added` sont facultatifs : pas de nouvelle version.
Un champ ajouté à un bloc existant ne change pas la version : valeur par défaut dans `complete` (`src/save/migrations.ts`), à demander à `dev-sauvegarde`.
Moins de 3 Mo avec 400 habitants : ne jamais sauvegarder ce qui vient d'une graine ou de l'heure (fiche, liens, journée, plan, itinéraire). Pire cas prévu : 400 habitants changés avec 8 souvenirs, environ 530 Ko. Téléphone plein (60 contacts, 50 messages chacun) : 1,6 Mo de plus, soit 2,3 Mo en tout.
Contrôle : `node tools/check-save.mjs`, sur les vraies parties de `tools/saves/`.
Les réglages sont à part, dans `src/app/game.ts`.

## Performance
Budget : 4 ms par pas en moyenne, foule, circulation et habitants compris. Moins de 200 draw calls en V3. Mesure : `node tools/bench.mjs [minutes]`. Référence avant la V2 : 0,03 ms en moyenne, 0,15 ms au 99e centile, sur la carte de la V1.
Points chauds et responsable de chacun : `docs/V2-CONSIGNES.md` (géométrie : dev-monde ; vision et acquisition : dev-combat ; perception et fuite : dev-ia). Règle commune : jamais de comparaison par paires entre passants ou véhicules, jamais de `findPath` pour un passant.

## Vérification
- Ses dossiers seulement : `npx tsc --noEmit | grep src/<dossier>`.
- `npm run check` (une fois par vague, `integrateur`) : types, règles de `src/core`, build, `captures/smoke.png` avec le Chrome installé.
- Les clés des JSON sont fixes, seules les valeurs bougent. `src/data/index.ts` et `src/data/assets.json` appartiennent à `architecte`.
