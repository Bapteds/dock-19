# Architecture

## Flux
```
souris, clavier -> ui -> Command -> sim.dispatch
sim.update(dt réel) : commandes, puis 0 à 5 pas de 50 ms -> GameEvent[]
Frame { state, map, alpha, events, view, settings } -> render, ui, audio (à chaque image)
```
- `src/core/types.ts` : tous les types. `src/core/query.ts` : aides communes (`newId`, `unitById`, `distance`, `toCell`...). `src/data/index.ts` : données typées. `src/app/api.ts` : contrat entre rendu, interface, son et application.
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

## Ordre d'un pas (`src/core/sim.ts`)
1. `prevPos`, `prevHeading` copiés, `tick` et `now` avancés.
2. `stepAi` puis `stepCombat` (en mission).
3. `stepWorld`, puis `stepEconomy`.
4. Si `mission.outcome` est posé : `settleMission`, phase `bilan` (ou `planque` après une sortie sans histoire).

`ctx.events` contient les événements du pas en cours : un module voit ceux des modules passés avant lui. `ctx.lastEvents` contient ceux du pas précédent : c'est là que l'IA entend les tirs. Les événements émis par une commande vont au rendu, à l'interface et au son, mais aucun pas ne les revoit.

## Qui écrit quoi
Tout le monde peut lire. Écrire hors de sa ligne est interdit.

| Champ | Propriétaire |
|---|---|
| `time`, `phase`, `prevPos`, `prevHeading` | sim |
| `nextId` | `newId()` |
| `rng` | `ctx.rng` |
| `resources`, `men`, `recruits`, `items`, `lootPity`, `rooms`, `businesses`, `milestones`, `unlocks`, `stats`, `report`, `nextRecruitRefreshAt`, `nextPaydayAt` | economy |
| `streets`, `heist`, `police` | world |
| `mission` : création, `stage`, `elapsed`, `containers`, `props`, `objectives`, `reinforcements`, `loot`, `outcome`, `memo`, ajout dans `units` | world |
| `mission.sortie` (sauf `actions[].influence` et `.settled` : economy) | world |
| `mission.fires`, et `containers[].progress` | combat |
| `gangMorale`, de la mission ou de `sortie.fronts` | ai ; world le remet à neuf au début d'une action |
| `Unit` : tous les champs, sauf ci-dessous | combat |
| `Unit.ai` | ai |
| `Unit.life = 'parti'` (sortie de carte ou de zone, retour à la planque) | world |
| `ViewState` | ui |

Exceptions par appel de fonction : `world` paie avec `economy.spend`, tire le butin avec `economy.rollLoot` ; `ai` donne ses ordres avec `combat.giveOrder`. À la perte d'une rue, `economy` lit `streets[].owner` : un business dans une rue du gang ne produit rien.

## Qui appelle quoi
| Fonction | Appelée par |
|---|---|
| `combat.createUnit`, `ai.createAiState`, `economy.manStats`, `economy.enemyStats`, `economy.createItem`, `economy.rollLoot`, `economy.spend` | world |
| `combat.giveOrder` | ai (et combat pour les commandes) |
| `combat.estimateHit` | combat, ai, ui |
| `world.findPath`, `lineOfSight`, `coverAgainst`, `isWalkable` | combat, ai |
| `world.findCover` | ai |
| `world.coverAt` | ui, render (indicateur au survol) |
| `query.frontOf`, `query.streetAt` | tous |
| `world.placesOf` | ui (étiquettes et boutons des lieux), render |
| `world.checkOnSite` | sim |
| `sim.checkCommand` | ui, pour griser les boutons |
| `economy.*Cost`, `businessOutput`, `maxMen`, `manStats`, `dismantleYield`, `xpForNextLevel`, `world.bribeCost` | ui |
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

## Sauvegarde
`SaveFile { version, savedAt, state }`, possible à tout moment, mission comprise. Changer la forme de `GameState` = augmenter `SAVE_VERSION` et écrire la migration.
Les réglages sont à part, dans `src/app/game.ts`.

## Vérification
- Ses dossiers seulement : `npx tsc --noEmit | grep src/<dossier>`.
- `npm run check` (une fois par vague, `integrateur`) : types, règles de `src/core`, build, `captures/smoke.png` avec le Chrome installé.
- Les clés des JSON sont fixes, seules les valeurs bougent. `src/data/index.ts` et `src/data/assets.json` appartiennent à `architecte`.
