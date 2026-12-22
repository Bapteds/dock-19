# Ville ouverte : consignes par agent

Règles du jeu : `docs/GDD.md`, « Ville ouverte ». Modèle : `docs/ARCHITECTURE.md`, « Sortie en ville ». Lis les deux avant ta partie.
Valeurs : `MISSIONS.sortie` (`missions.json`) et `STREETS[id].watch`. Aucun nombre en dur.

**Déjà fait par `architecte`** : types, commandes, `sim`, migration v1 vers v2, `src/core/world/sortie.ts` (départ, retour, `call_men`, `send_home`, `defend_now`, `placesOf`, `checkOnSite`, `notable`, `policeMet`). On peut déjà sortir, marcher et rentrer, dans une ville vide.

**Pour tous** : une mission lancée du menu (`mission.sortie === null`) se comporte exactement comme avant. Pour essayer sans attendre l'interface, dans la console en développement :
```js
const s = clan.sim().state
clan.api.dispatch({ type: 'start_mission', kind: 'sortie', streetId: 'rue_acacias', manIds: s.men.map((m) => m.id) })
```

| Agent | Besoin | Volume |
|---|---|---|
| dev-monde | indispensable | gros |
| dev-ia | indispensable | moyen |
| dev-economie | indispensable | petit |
| dev-ui | indispensable | gros |
| dev-rendu | indispensable | petit |
| dev-son | utile | petit |
| dev-sauvegarde | contrôle | très petit |
| dev-combat | rien à faire | |

`dev-combat` : le seul changement (repli vers la rue de l'unité) est fait dans `orders.ts`. Après la vague : `equilibrage` pour les valeurs, `integrateur` pour jouer une sortie complète.

---

## dev-monde (`src/core/world/`)
Tout se passe dans `sortie.ts`, avec des retouches dans `missions.ts`, `police.ts`, `spawn.ts`, `geometry.ts`.

### 1. Actions
Deux fonctions à écrire. `endMission` est déjà détournée vers `endSortie` en ville : fais-la passer par `endAction` quand `kind !== 'sortie'` et qu'il reste un homme debout.

`startAction(ctx, mission, kind, streetId)` : pose `kind`, `streetId`, `captureZone` (null au braquage), `objectives`, `sortie.actionStartedAt = elapsed`. Supprime les notes de l'action précédente (`tenue` à 0 ; `dispute`, `vague`, `vague_finie`, `braquage_a`, `alarme`, `sorti_de_zone` effacées avec `delete`, jamais `undefined`). Remet le front de la rue à neuf (`gangMorale`, `reinforcements`). Émet `action_started`.

`endAction(ctx, mission, outcome)` : applique les conséquences sur la rue ou l'épicerie (mêmes règles que `endMission`), ajoute l'`ActionResult` (`influence: 0`, `settled: false`), revient à `kind: 'sortie'`, `objectives: []`, `captureZone: null`, `actionStartedAt: null`, front sans renforts. Émet `action_ended`. Ne touche ni à `outcome`, ni à `loot`, ni aux hommes.

| Action | Début | Victoire | Repli |
|---|---|---|---|
| braquage | `search_started` sur la caisse ou le coffre, et `heist.availableAt` passé | caisse ouverte et plus aucun homme debout dans `heist.interior` | tous les hommes debout à plus de `actionRange` de la porte |
| prise | en balade, un homme debout dans la `captureZone` d'une rue du gang ; `prise_rue` et la rue débloquées | `tenir_zone` rempli | `inActionRange` faux |
| défense | `attack.at` passé, en balade, `inActionRange` vrai | `repousser_vagues` rempli | `inActionRange` faux : rue perdue |

- Une seule action à la fois. Fouiller la caisse pendant une prise : la prise finit en `repli`, le braquage commence. Pendant une défense : pas d'action, mais jauge, alarme et délai de l'épicerie quand même.
- Équipe entière à terre pendant une action : `endAction('defaite')`, puis `endSortie('defaite')`. `extract` pendant une action : `endAction('repli')`, puis `endSortie`.
- Braquage : fin, quel que soit le résultat, `heist.availableAt = now + cooldown` ; `heist.done` en victoire. L'objectif `sortir` compte les hommes debout sortis de l'épicerie, avec son propre texte dans `objectiveText`. Jamais de `stage` `fuite` en ville. Un coffre resté fermé peut encore être ouvert après, sans nouvelle action ni nouvelle récompense.
- Prise : `garrisonDelay` secondes après le début, si `!front.deployed`, le reste de la garnison (`gang` moins `watch`) arrive hors de vue par `enemySpawns`, `reinforcementSpawns` à défaut. Rôle `garde`, sauf ceux arrivés par les renforts : `assaut`. Pose `deployed`. `eliminer_gang` n'est pas rempli avant leur arrivée. `reinforcements.left = reinforcementWaves` au début.
- `sweepLoot` en ville : seulement les `caisse` dont la case est dans `containerSpots` de cette rue, et les `corps` dont l'unité a `ai.streetId` égal à cette rue. Pas `streetAt` : certaines caisses de cour tombent plus près de la rue voisine. Jamais l'épicerie.
- `gang_broken` et `reinforcements_called` : agir sur `frontOf(mission, e.streetId)`, ou la rue de l'unité qui appelle. Partout ailleurs, remplacer `mission.reinforcements` par `frontOf(mission, mission.streetId).reinforcements`.

### 2. Contre-attaques en balade
`stepStreets` : `attack.at += dt` seulement si `mission && (!mission.sortie || actionStartedAt !== null)`. Sinon l'alerte et l'heure courent. À l'heure : `inActionRange` lance la défense, sinon `loseStreet`.

### 3. Population
- Au départ, dans chaque rue du gang : `watch` aux premiers `enemySpawns`, un `garde` puis une `patrouille` en alternance ; et, si `cratesReadyAt <= now`, `STREETS[id].containers` caisses. La première caisse ouverte pose `cratesReadyAt = now + crateRefill`.
- Épicerie : caisse, coffre et épicier (`memo.epicier`) dès le départ si `heist.availableAt <= now`. Sinon vide ; regarnie à l'heure dite, quand personne de l'équipe n'y est ni ne la voit.
- `civilians` passants, sur les `civilianSpawns` des trois rues. Un parti est remplacé après `civilianRefill`, au calme.
- Guetteurs tombés ou enfuis : `front.refillAt = elapsed + watchRefill`, puis remplacés à leur poste si la rue est toujours au gang et sans action.
- **Hors de vue** : aucun homme debout à moins de `COMBAT.vision.range` avec `lineOfSight`. Vaut pour toute apparition et tout retrait, sauf `call_men`.
- `maxUnits` debout. Avant une arrivée du gang ou de la police, retirer les passants hors de vue ; un groupe trop grand arrive incomplet, jamais vide.
- Nettoyage : au-delà de `cleanupDistance` de toute l'équipe, retirer unités non jouées parties, corps fouillés, conteneurs ouverts ; voitures et barrages quand il n'y a plus de police debout. Jamais une unité de l'équipe, ni un civil dont `reportIn` court.
- Piège : le cache de `gridOf` compare des longueurs. Retirer un objet et en ajouter un autre donnerait une grille périmée. Ajoute un compteur (`memo.grille`) augmenté à chaque retrait et compare-le aussi.
- `spawnEnemy` et `spawnGroup` : paramètre `streetId`, transmis à `createAiState(ctx, role, home, streetId)`. Pour l'ancrage de `freeSpot` en ville : `map.hideout.entrance`.

### 4. Calme, police, blessés
- `stage` revient à `approche` en balade après `calmDelay` sans ennemi debout en mode `combat` ni patrouille en route. Sinon les hommes courent et tirent à vue pour toujours.
- `stepPolice` : en ville, pas de sortie anticipée en `approche`. Dès le niveau 1, une patrouille arrive et cherche l'équipe, dans la rue de `mission.streetId`. Au niveau 0, effacer les notes `police_vagues_*` : la prochaine recherche repart à neuf.
- Baisse de la jauge en balade : `MISSIONS.sortie.heatDecay`. Pendant une action : `perSecondMission`.
- Homme à terre dans `exitZone`, ou porté par un homme qui y est : `parti`, avec `unit_left`. Il est sauvé.
- `stepDepartures` : inchangé.

### Réussi quand
- Une sortie enchaîne braquage, prise des Acacias, défense par `defend_now`, retour : `mission.outcome` null jusqu'au bout, trois entrées dans `sortie.actions`.
- Prise abandonnée puis reprise : la garnison ne sort pas deux fois.
- 20 minutes de balade simulées : jamais plus de `maxUnits` debout, `mission.units` reste sous 60, aucun ennemi n'apparaît en vue.
- Une seule rue menacée et personne dessus : perdue à l'heure, sans arrêter la sortie.
- Entrer dans l'épicerie sans rien fouiller ne déclenche rien.

**Tu fournis** : événements `action_*`, `sortie.actions`, unités avec le bon `ai.streetId`. **Tu reçois** : rien d'indispensable. Sans le travail de `dev-ia`, les guetteurs suivent la ronde de la mauvaise rue : normal.

---

## dev-ia (`src/core/ai/`)
1. **Rue de l'unité** : remplacer chaque `b.mission.streetId` par `u.ai.streetId` (`gang.ts` : `routine`, `guardStep`, `assaultGoal` ; `civil.ts` : `thinkCivil` ; `police.ts` : `patrol`). Exception, la police en ville suit l'équipe : ses rondes et `dispatch` utilisent `mission.streetId`. `assaultGoal` : `mission.captureZone` seulement si `mission.streetId === u.ai.streetId`.
2. **Un moral par rue** : `stepMorale` et `callForHelp` traitent chaque rue à part, avec `frontOf(mission, streetId)` et les hommes de cette rue. `memo.rompu` et `memo.appele` ne concernent que la rue. `gang_broken` porte déjà `streetId`. L'exclusion des appels en défense ne vaut que pour la rue défendue. `world` peut remettre `gangMorale` à neuf : une débandade passée ne doit pas en empêcher une nouvelle parmi les nouveaux venus.
3. **Rue prise** : sur `street_captured` dans `lastEvents`, en ville, les survivants de cette rue fuient (`startFlee`).
4. **Après une action** : un `assaut` dont la rue n'a plus d'action en cours fait la ronde de sa rue au lieu de viser la zone. Un garde qui a perdu la trace revient à son poste.
5. **Poursuite bornée** : en ville, un homme du gang ne s'éloigne pas à plus de `MISSIONS.sortie.actionRange` du centre de la zone de sa rue ; au-delà, il abandonne et rentre. Rien n'empêche alors de rejoindre la planque.
6. **Police qui repart** : en ville, au niveau 0 et hors combat, les agents quittent la carte par le `policeSpawns` le plus proche avec l'ordre `fuir`. `world` les retire à l'arrivée.
7. **Épicier** : ne panique qu'avec `mission.kind === 'braquage'`, déjà le cas. Entrer en client ne l'effraie pas.
8. **Passants** : choisir la prochaine étape dans leur rue, parfois dans la rue voisine.

**Réussi quand** : en ville, les guetteurs de la Gare restent à la Gare quand l'équipe est aux Acacias ; casser le moral d'une rue ne fait pas fuir l'autre ; semer le gang est possible en courant ; en mission lancée du menu, une même graine donne la même partie qu'avant.
**Tu fournis** : `gang_broken`, `reinforcements_called`, départ des agents. **Tu reçois** : `ai.streetId`, posé par `world` (par défaut, la rue de la mission).

---

## dev-economie (`src/core/economy/`)
1. **`settleActions(ctx)`**, appelée à chaque pas par `stepMission` et au début de `settleMission`. Pour chaque `sortie.actions` non `settled` :
   - `victoire` : influence de l'action (mêmes valeurs que `influenceOf`) versée par `gain(..., 'mission')` et notée dans `action.influence` ; `braquages_reussis`, `rues_prises` ou `rues_defendues` ; loyauté `victory` et expérience `missionWon` pour chaque homme de l'équipe pas mort et encore dehors ;
   - défense non gagnée : `rues_perdues`, et loyauté `retreat` si `repli` ;
   - braquage ou prise en `repli` : rien. En `defaite`, la fin de sortie s'en charge.
   - puis `settled = true`.
2. **Bilan** : `report.influence` = somme des `actions[].influence`, sans la verser une seconde fois. `report.actions` est déjà copié, après le règlement.
3. **Rue perdue en balade** : `street_lost` compte dans `rues_perdues` aussi en ville, sauf si `sortie.actions` contient une défense non `settled` de cette rue, déjà comptée au point 1. Attention à l'ordre dans `stepEconomy`.
4. **Pas d'entraînement gratuit** : en ville, `discretion` ne monte que si un gang ou un policier debout est à moins de `MISSIONS.sortie.stealthXpRange` de l'homme (aujourd'hui, zéro en ville). `shotFired` ne donne rien quand `targetId` est null.
5. **`fuites_police_2`** : fait. Ne compte en ville que si `sortie.policeMet`.
6. `downedBefore` reconstruit les victimes depuis `mission.units` : vérifie qu'un retrait par `world` ne fait rien compter deux fois.

**Réussi quand** : deux braquages dans une sortie donnent deux fois l'influence et `braquages_reussis` + 2, tout de suite ; le jalon « premier coup » tombe en ville ; le butin n'arrive qu'au retour ; une sauvegarde entre `action_ended` et le retour ne paie rien deux fois.
**Tu reçois** : `sortie.actions` de `world`. Pour essayer avant lui, ajoute une entrée à la main dans l'état.

---

## dev-sauvegarde (`src/save/`)
La migration `1` est écrite et essayée sur un état fabriqué. Contrôle-la avec une vraie sauvegarde v1 en planque, en mission et en bilan. Vérifie qu'une sortie se recharge en balade et en pleine action, et que la copie précédente, encore en v1, se relit.

Forme v2 : `streets[id].cratesReadyAt` = 0 ; `mission.sortie` = null ; `mission.units[].ai.streetId` = `mission.streetId` ; `report.actions` = [].

**Réussi quand** : aucune partie v1 n'est refusée. Rien à changer si tout passe.

---

## dev-ui (`src/ui/`)
Mot affiché : « balade » et « sortir en ville ». Jamais « sortie », déjà pris par la zone de sortie des missions.

1. **Départ** : dans le panneau « La Banlieue », première carte, « Sortir en ville ». Choix des hommes avec l'écran de préparation existant (`Prep.kind` peut redevenir `MissionKind`), sans ennemis ni objectif : trois lignes disent où agir et que le butin compte au retour. À proposer aussi dans « À faire » quand rien d'urgent.
2. **Bandeau en balade** (`mission.kind === 'sortie'`) : nom de la rue (`mission.streetId`), « Pas repérés » ou « En alerte », butin porté avec « à ramener à la planque ». Pas de liste d'objectifs. Pendant une action, le bandeau actuel sert tel quel. Le moral se lit par `frontOf(m, m.streetId)`.
3. **Lieux** : `placesOf(state)` donne tout. Étiquette sur chaque lieu proche de l'écran ; flèche de bord seulement pour la planque et pour une rue menacée. `overlay.ts` : `objective` et l'étiquette « Sortie » ne valent que hors ville ; en ville, `exitZone` s'appelle « Planque ». Au braquage en ville, une fois la caisse vidée, le but est la porte de l'épicerie.
4. **Boutons du lieu**, quand `near`, dans un seul panneau en bas ; Entrée déclenche le premier :

| Lieu | Boutons |
|---|---|
| planque | « Rentrer » (`extract`), « Appeler un homme » (`call_men`, avec choix), « Renvoyer » la sélection (`send_home`) |
| epicerie | « Vider la caisse », « Percer le coffre » : ordre `ramasser` sur le conteneur. Fermée : « L'épicier se méfie encore 2:10 » (`heist.availableAt`) |
| local | « Récolter 120 $ », « Améliorer », ou les business à ouvrir : mêmes commandes et mêmes prix qu'en planque, `businessId` obligatoire |
| rue | gang : « Entre dans la zone pour prendre la rue », ou le jalon demandé si elle est verrouillée. Menacée : compte à rebours et « Défendre maintenant » (`defend_now`) |

   Raisons de refus par `checkCommand`, textes de `hors_de_portee` et `pas_au_calme` déjà dans `text.ts`.
5. **Rentrer** : confirmation seulement si un homme à terre est abandonné ou si une action est en cours. Pas de confirmation pour un retour tranquille.
6. **Alerte de contre-attaque** : `AttackAlert` aussi en balade, avec « Voir » (`focusOn` la rue) au lieu de « Défendre ».
7. **Annonces** : `action_started` avec `MISSION_NAMES`, `action_ended` avec `OUTCOMES`, courtes. `mission_ended` `quiet` : un simple message « De retour à la planque ». `mission_stage` : pas de « On sort ! » en ville.
8. **Équipe** : un homme `parti` en ville est « Rentré » ; la carte se grise, les numéros ne bougent pas.
9. **Bilan** d'une sortie : liste de `report.actions` (nom, lieu, résultat) au-dessus du butin.

**Réussi quand** : on sort, on récolte, on braque, on rentre sans ouvrir un menu ; aucun bouton du lieu ne couvre l'équipe ou la barre d'ordres ; les missions du menu gardent leur écran.
**Tu reçois** : `placesOf` et toutes les commandes, déjà en place. `action_*` arrive avec `dev-monde` ; en attendant, change `mission.kind` à la main.

---

## dev-rendu (`src/render/`)
1. **Départ** : en ville, pas de visite guidée vers l'objectif (`startMissionView`) ; caméra sur l'équipe. `mission.id` ne change pas pendant la sortie : rien ne se recadre au début d'une action.
2. **Zones au sol** : en ville, dessiner `map.hideout.entrance` au lieu de `exitZone`, trop grande. Zones des rues du gang visibles en balade à moins de 40 m de l'équipe, discrètes, et `captureZone` comme aujourd'hui pendant une prise ou une défense.
3. **Toit de l'épicerie** : en ville, ouvert seulement si l'équipe ou la souris y est, même pendant le braquage.
4. **Unités retirées** : `world` enlève des unités et des conteneurs en cours de route. Libérer instances, animations et `deaths` de tout id disparu, sans fondu visible.
5. **Business construit en ville** : la ville se reconstruit en plein jeu. Mesurer ; au-delà de 100 ms, étaler ou limiter à la parcelle.
6. **Retour sans bilan** : passage direct de `mission` à `planque`, à vérifier (caméra, effets, pluie).

**Réussi quand** : 60 images par seconde et moins de 150 draw calls avec 30 unités réparties dans les trois rues ; 10 minutes de balade sans fuite de mémoire.
**Tu reçois** : `mission.sortie`, `map.hideout.entrance`, déjà en place.

---

## dev-son (`src/audio/`)
1. **Tension** : balade au calme 0,08, en alerte 0,3, plus la contre-attaque annoncée. Pendant une action, les valeurs actuelles.
2. **Événements** : `action_started` comme `mission_started`, sans `forgetMission`. `action_ended` : victoire `progres`, sinon `depart` ; `street_captured` et `street_defended` sonnent déjà, ne pas doubler. `mission_started` de `kind` `sortie` : discret. `mission_ended` avec `quiet` : ni fanfare ni défaite, juste la porte ou rien.
3. **Sirènes** : `updatePolice` vise le centre de `mission.area`, c'est-à-dire toute la carte en ville. Viser les `policeSpawns` de la rue `mission.streetId`.
4. **Ambiance** : rien d'autre. Les voix lointaines sont déjà atténuées par la distance.

**Réussi quand** : une balade calme de 5 minutes ne fatigue pas, et un braquage en ville sonne comme un braquage.
**Tu reçois** : `action_*` avec `dev-monde` ; le reste est en place.
