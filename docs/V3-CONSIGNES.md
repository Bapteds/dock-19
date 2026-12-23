# V3 : consignes par agent

Règles du jeu : `docs/GDD-V3.md`. Contrats : `docs/ARCHITECTURE.md`, « Personnage et ville (V3) » et « Qui écrit quoi ». Types : `src/core/types-v3.ts`, toujours importés depuis `src/core/types.ts`. Aucun nombre en dur : `PLAYER`, `HOMES`, `GOODS`, `NPC`, `FINANCE`, `ESTATE`, `REMOTE`, `CLOCK`, `ACTIONS.collecte`.

**Déjà fait par `architecte`** : types, données, commandes, refus, événements, ordre du pas, stubs branchés, migration des sauvegardes 1 à 3, contrôle direct (déplacement et prévision), sortie du personnage et son retour, sac, armes emportées, générateur d'intérieurs, 40 maisons, 20 biens, services, horloge. Avec les stubs, le jeu V2 se joue à l'identique.

**Pour tous**
- Un stub répond `null`, `false`, `0`, une liste vide ou `pas_encore_disponible` : l'appeler dès maintenant, prévoir ce cas. Ne pas changer une signature exportée.
- Trois sortes de mission, à ne pas confondre : `sortie === null` (menu, règles de la V1), `sortie.player === false` (balade V2, hommes seuls), `sortie.player === true` (le personnage est en ville). Sans personnage, la V3 ne change aucun chiffre.
- Le personnage est l'unité dont `manId === PLAYER_ID` (`player.playerUnit(state)`). Il n'est jamais dans `state.men`. `query.manById(PLAYER_ID)` rend sa fiche.
- `checkX` est pure et sert à griser les boutons ; `applyX` commence par elle. La phase est déjà vérifiée par `sim`, jamais la distance ni le lieu.
- Pas de jalon ni de déblocage V3 visible avant l'ouverture : `V3_OPEN` dans `src/core/query.ts`, que seul `integrateur` passe à `true`, à la fin de la vague 3.
- Budget : `node tools/bench.mjs`, 4 ms par pas en moyenne tous modules compris (0,2 ms aujourd'hui).

## Dossiers

Cette table prime sur la ligne « Dossier » des fiches d'agent. Un fichier n'a qu'un propriétaire.

| Agent | Vague | Dossiers |
|---|---|---|
| dev-joueur | 2, puis 3 | `src/core/player/`, `src/core/combat/direct.ts` |
| dev-rendu | 2, puis 3 | `src/render/` |
| dev-ui | 2, puis 3 | `src/ui/`, `src/app/keys.ts`, `src/app/control.ts` |
| integrateur | fin de 2 et de 3 | `src/app/game.ts`, `src/app/api.ts`, `src/core/sim.ts`, `src/core/query.ts`, `src/main.ts` |
| dev-combat | 3 | `src/core/combat/` sauf `direct.ts` ; surtout `remote/` |
| dev-monde | 3 | `src/core/world/`, dont `home/`, `estate.ts`, `racket.ts` |
| dev-pnj | 3 | `src/core/npc/`, `src/core/crowd/` |
| dev-ia | 3 | `src/core/ai/`, dont `squad.ts` |
| dev-economie | 3 | `src/core/economy/`, dont `finance.ts` |
| dev-immobilier | 3 | `src/core/property/`, `src/core/traffic/` |
| dev-sauvegarde | 3 | `src/save/`, `src/core/city/` |
| dev-son | 3 | `src/audio/` |
| blender-interieurs, -objets, -ville, -personnages | 3 (possible dès la 2) | leurs dossiers |
| equilibrage | 3, après les autres | `src/data/*.json`, valeurs seulement, sauf `assets.json` |

---

## Vague 2 : le personnage en ville
But : marcher, courir, viser, tirer, frapper, conduire. dev-joueur, dev-rendu et dev-ui en parallèle, puis integrateur.

### dev-joueur
`stepPlayer` déplace déjà le personnage. Reste à faire :

| Fonction | Travail |
|---|---|
| `combat/direct.ts` `stepDirect` | Attaque. Arme à feu : tant que `intent.attack`, tirer si `readyToFire`. Cible = l'unité hostile ou visée la plus proche du curseur (`PLAYER.aimAssist`), sinon tir vers `intent.aim`. Mêlée : `engage` à portée, sinon un coup dans le vide. Une arme sans tir automatique demande un nouvel appui : garder le dernier `attack` dans `player.memo`. Choisir `unit.action`, `aimingAt`, `crouched`. |
| `player_weapon` | Range l'arme en main avec ses cartouches dans `player.magazines`, sort l'autre, met `man.equipment.arme` et `unit.weapon` d'accord, émet `weapon_drawn`. Délai de sortie : `cooldown`. |
| `player_reload`, `player_accessory` | Par les fonctions de `src/core/combat` : `startReload`, ordre `lancer`, soin. |
| Bruit | Émettre `noise_made` cause `pas` au plus deux fois par seconde, rayon `PLAYER.noise`, rien sous 1 m. |
| `interactionsOf` | Voiture à portée (`order` `monter`), blessé (`soigner`, `porter`), conteneur (`ramasser`), lieux (`world.placesOf`), base (`extract`). Trié par distance, dix au plus. |
| Défaite | À terre : un homme présent peut le relever (`soigner`, `porter`). Mort : hôpital, argent sur lui et arme en main perdus (l'objet quitte `items` par `economy`, à demander si la fonction manque). |

- **Appelle** : `combat/attack.ts` (`readyToFire`, `shoot`, `engage`, `startReload` : lecture et appel, jamais de modification), `computeHit`, `world.isWalkable`, `economy.createItem`.
- **Émet** : `player_out`, `player_back`, `player_status`, `weapon_drawn`, `noise_made`.
- **À ne pas toucher sans le dire** : `movePlayer` doit rester une fonction pure et continue de `dt`, sinon l'affichage diverge.
- **Fini quand** : on tire, on recharge, on change d'arme et on frappe avec les mêmes chances de toucher qu'un homme à compétence égale ; à terre puis mort, la partie revient à la planque sans bilan et `enter_city` est refusé jusqu'à `until`.

### dev-rendu (caméra, visée)
| Quoi | Comment |
|---|---|
| Corps du personnage | `createPredictor()` (`src/core/player`), un seul par rendu, `update` une fois par image avant la caméra. Sa pose remplace l'interpolation de cette unité ; vitesse des pas = `velocity`. Tir, arme et blessures : comme les autres unités. |
| Caméra | Si `view.control === 'direct'` : centre sur la pose prédite, avance vers `player.intent.aim` de 15 % de l'écart, 3 m au plus. En pause active : caméra libre de la V2. À bord : suivre la voiture, comme en V2. |
| `groundAt`, `cameraYaw` | Déjà écrites. `groundAt` doit suivre la caméra de l'image affichée. |
| Visée | Réticule au sol, ligne de tir et portée ; arc de l'arme de mêlée. Pas de `pick` par image. |
| Effacement | Toits et murs entre la caméra et le personnage. |

- **Fini quand** : à 60 images/s, une touche déplace le corps à l'image suivante, sans secousse contre un mur ni recul quand on s'arrête ; moins de 200 draw calls en ville.

### dev-ui (affichage du personnage)
| Quoi | Comment |
|---|---|
| Entrée en ville | Bouton principal de la planque : `enter_city` avec 0 à 3 hommes et une voiture. Les missions du menu restent à côté. Les raisons de refus viennent de `checkCommand`. |
| Clavier et souris | `view.control === 'direct'` : `actionOf(settings.keys, e.code)`. Garder les touches enfoncées, calculer `moveOf(droite, haut, renderer.cameraYaw())`, viser avec `renderer.groundAt`, envoyer `player_intent` si `intentChanged`. Recalculer aussi quand la caméra tourne. `blur`, menu ouvert, champ de texte : intention au repos. `preventDefault` sur Tab, Espace, flèches et clic droit. |
| `'ordres'` | Exactement le code d'aujourd'hui dans `input.ts` : lettres d'ordres, sélection, clic droit. Le passage d'un mode à l'autre vide `selectedUnitIds` et `pendingOrder`. En pause, le personnage peut recevoir un ordre V2 comme les autres. |
| Au volant | Si `playerUnit().vehicleId !== null` : les touches de direction envoient `drive` au lieu de `player_intent`, E = `order` `descendre`. |
| Affichage | Vie, blessures, arme et cartouches, 4 emplacements, argent sur lui, recherche, action proposée par `interactionsOf` avec la touche. Moins d'éléments qu'en V2. |
| Réglages | Liste de `KEY_ACTION_IDS` et `KEY_LABELS`, nouvelle touche par `rebind`, retour aux touches de départ, lettre affichée par `keyNames`. |

- **Fini quand** : on joue 5 minutes seul en ville sans toucher la souris pour se déplacer, en AZERTY et en QWERTY, et la pause active redonne tous les raccourcis V2.

### integrateur, fin de vague 2
Branche ce qui manque, joue une sortie complète (à pied, tir, mêlée, voiture, retour, défaite), une mission du menu et une balade V2, charge une sauvegarde V2. `npm run check`, `node tools/bench.mjs`.

---

## Vague 3 : tout le reste

### Règles communes de la vague 3
- Tous les agents travaillent en même temps dans le même dossier. N'écrire que dans ses dossiers (table plus haut). Relire un fichier d'un autre juste avant de s'appuyer dessus : il a pu changer.
- `npx tsc --noEmit` une fois à la fin, en ne corrigeant que ses propres dossiers. Pas de `npm run check`, pas de `npm install`, aucun commit, aucun déploiement, `V3_OPEN` reste `false`.
- Pour essayer avec `V3_OPEN` à `true` : passer par une copie dans son dossier temporaire, jamais dans le projet.
- La machine est partagée : un seul Chrome et un seul serveur par agent, sur un port libre à soi (pas 5173, 5183 ni 5191). Fermer ses propres processus par leur numéro, jamais par un filtre de nom : d'autres projets tournent.
- Un script de mesure ou de contrôle finit en une minute environ, sauf si un résultat fiable demande plus. Des vérifications indépendantes se lancent ensemble, sans saturer la machine. Ne sauter aucune vérification pour autant.
- Le dossier temporaire est partagé : chaque agent travaille dans un sous-dossier à son nom, copies du projet comprises.
- Ne jamais effacer un fichier qu'on n'a pas créé sans l'avoir lu ; dans le doute, le signaler.
- Violence sobre, aucun enfant. Crochetage abstrait, blanchiment en simple curseur, sans méthode réelle. La partie 10 de GDD-V3 est pour la V4 : ne rien en commencer.

### Refonte du HUD (demande de Baptiste)
« Je n'aime pas et je trouve tout trop gros. » Modèle : `docs/art/v3/hud/C.png`, dessiné par Codex, à réduire encore.
- En ville, au plus 5 % de l'écran à 1440 × 900, centre vide. Textes de 11 à 13 px, 15 px au plus pour un chiffre clé. Aucun grand panneau : texte posé sur l'image, ombre douce, léger dégradé dans les coins.
- Ivoire et laiton discret. Vert = équipe et vie, bleu = police, ambre = argent sale, vert pâle = argent propre.
- Bas gauche : anneau de vie de 44 px autour du portrait, arme et cartouches, argent sale et propre, hommes en anneaux de 20 px. Bas droite : mini-carte ronde de 130 px. Haut droite : heure et trois crans de police.
- Ce qui ne sert pas maintenant disparaît : emplacements d'arme montrés 2 s au changement, recherche seulement si elle existe, conseils courts et effacés seuls. L'action [E] s'affiche près du personnage.
- Même style et même réduction pour la planque, la carte, les menus, le bilan et les étiquettes posées sur la ville. Un réglage « Taille de l'interface » (petite par défaut, moyenne, grande).


### dev-joueur
- `wear` (en ville : refus `en_vue` si `npc.isWatched`), `drop_good`, `carry_body`, `drop_body`, `trunk_body` par `npc.placeBody` ; `player_caught` lu dans `ctx.lastEvents` : `status` `arrete`, jeu en attente du choix ; `surrender`.
- `choose_sentence` : `avocat` paie en argent propre par `economy.payFrom(…, 'propre')`, `peine` met `prison` jusqu'à `until`. Les deux finissent par `world.endOuting(ctx)`, `status` posé avant : `settlePlayer` ne doit alors pas mettre `hopital`. Loyauté perdue pendant la peine : `economy` lit `player_status`.
- `interactionsOf` réunit `world.homeInteractions`, `npc.npcInteractions`, `property.propertyInteractions` et les services (`map.services`).
- Ouvre `move` dans un intérieur : rien à faire, la grille suffit.
- **Fini quand** : chaque action de la partie 1 et 4 du document part de la touche E ou d'une touche dédiée ; aucune situation ne laisse le joueur sans suite (à terre, arrêté, en prison, sans argent, sans arme).

### dev-ia
- `ai/squad.ts` : `squad_order` écrit `mission.sortie.squad` et émet `squad_ordered` ; `stepSquad` donne des ordres par `combat.giveOrder` aux hommes qui n'en ont pas, 2 pensées par seconde et par homme. `suivre` : derrière lui, jamais dans sa ligne de tir, monte dans sa voiture. `tenir`, `attaquer`, `repli` (vers `exitZone`). Un ordre précis du joueur passe avant, jusqu'à sa fin.
- Police : reconnaissance par `npc.recognition(state)` ; un joueur recherché non armé est arrêté, pas abattu : au contact (`PLAYER.arrest`), émettre `player_caught`.
- Ne pas conduire les unités `ai.role === 'habitant'` (déjà exclues).
- **Fini quand** : trois hommes suivent à pied et en voiture à travers la ville sans se perdre, et un policier arrête un joueur qui se rend.

### dev-combat
`src/core/combat/remote/`, seul à écrire `state.remote`.

| Fonction | Travail |
|---|---|
| `forecast` | Chance = force des hommes (`REMOTE.kinds[kind].skill`, arme, vie, traits) contre la difficulté de la cible ; durée = aller, action, retour. Pure, sans tirage. |
| `send_team` | Refus : `trop_de_missions` (3), `homme_indisponible` (`economy.isManAvailable`, homme déjà en ville), `deja_fait`, `verrouille`. Émet `team_sent`. |
| `stepRemote` | Un calcul par seconde de jeu (`tick % 20`). Issue tirée une seule fois, à la fin de `action`, avec la chance affichée. `team_alert` au plus une fois, `REMOTE.alertTime` secondes avant une issue qui serait un échec. |
| Passage en temps réel | Personnage à moins de `joinRange` et phase `action` : `world.roomFor`, une `Unit` par homme avec `health[i]`, ennemis = `opposition` × effectif prévu, `live = true`, `unitIds`. Pas de place : rester simplifié. Tant que `live`, `opposition`, `health` et `progress` sont relus sur les unités, aucun tirage. |
| Retour au simplifié | Au-delà de `leaveRange`, ou sortie finie : relire les unités une dernière fois, les retirer, `live = false`. L'issue dépend alors de l'état atteint : jamais mieux ni pire que ce que le joueur a vu. |
| Résultats | Argent par `economy.addDirty`, objets par `economy.addItem`, rue prise ou défendue par `world` (`team_done` lu dans `ctx.events`), blessés et morts par `economy` (`lost` et `health`). |

- Missions du menu : `stepRemote` continue en simplifié, jamais `live`.
- **Fini quand** : trois missions tournent pendant que le joueur est en ville, sur 200 tirages le taux de réussite colle à la prévision à 5 points près, et entrer puis sortir du rayon ne change ni les morts ni le butin.

### dev-monde
| Quoi | Travail |
|---|---|
| `home/index.ts` | `scout_home` (faits de `HOME_FACTS` à 25, 50, 75, 100 %), `enter_home` (4 façons), `lock_try` (`needleAt`), fouille, prise (`player.addGood`), alarme, radio, `stop_task`. |
| Cycle d'un intérieur | `homes.active` créé quand on commence à entrer, `enteredBy` posé quand la porte cède et `revision++`, puis `npc.populateHome`. Effacé quand plus aucune unité de l'équipe n'est dans `interior` ni sur le seuil. Refus d'une deuxième maison tant que l'une est active. Habitants encore dedans : `parti`. |
| Butin | Tiré à l'ouverture du meuble avec `ctx.rng`. Argent : `economy.addDirty(…, 'coup')`. Un `coffre` demande `perceuse`, ou un habitant qui a obéi (`demand_met` `coffre`). |
| Bruit | `noise_made`, rayon déjà réduit par la nuit (`clockOf`), la pluie (`city.weather`) et la radio. |
| Alarme et appel | `home_alarm` et `call_stopped { done: true }` posent `policeAt` ; à l'heure dite, patrouille par le code de police existant. |
| `racket.ts` | `collect_racket` : somme libre, `shops[].wealth` baisse, trop demander émet `racket_broken`. Semaine = 3 jours de jeu (`CLOCK.weekDays`). |
| `turf.ts` `openBases` | Ajoute les biens de `property.hideoutsOf(state)` : `homeZone` et `vehicleSpawn` de leur `PropertyDef`. |
| `estate.ts` | Les villas `facade_2` et `facade_11` prennent le modèle `villa` quand il existe. |

- **Intérieurs** : règles dans « Contrat d'intérieur » d'`ARCHITECTURE.md`. `interior.ts` marche déjà pour les 40 maisons ; l'enrichir maintenant ou jamais.
- **Fini quand** : un cambriolage se joue entier, par la porte et par la fenêtre, dans une maison de chaque niveau ; ressortir puis revenir donne le même plan ; une sauvegarde au milieu se recharge au même point.

### dev-pnj
| Fonction | Travail |
|---|---|
| `residentsOf`, `residentsAtHome` | Graine = identifiant de la maison, jamais `ctx.rng`. Horaires de `NPC.jobs`, exceptions du jour tirées de la maison et du jour. |
| `populateHome` | `world.spawnEnemy('habitant', …)` avec `ai.role = 'habitant'`, sur les `spots` du plan, endormis la nuit. Un `Mind` par unité. |
| `stepNpc` | Complet sous 40 m, simplifié jusqu'à 100 m, rien au-delà. Une pensée toutes les `thinkInterval`, décalées. Perception (cône, lumière, bruit) -> `suspicion` -> `mode` -> `reaction` selon le caractère. Agit par `combat.giveOrder`. |
| `demand` | Passant : `crowd.promote(…, 'vise')` d'abord. Commerce : le commerçant de `world`. Argent par `economy.addDirty`, clé par `player.giveKey`. |
| Témoins, souvenirs | `descriptions` (visage, tenue, voiture avec plaque), `recognition`, `grudges`. |
| Corps | Seul à créer un `Body`, sur `unit_died` d'un civil ou d'un habitant. `body_found` quand un vivant le voit ; `world` fait monter la recherche, `crowd` la réputation. |

- Remplace la réaction de `crowd` seulement pour une unité qui a un `Mind`.
- **Émet** `mind_changed` avec sa `cause` à chaque changement : c'est elle qui explique au joueur pourquoi il est repéré.
- **Fini quand** : chaque caractère montre au moins trois réactions, une cause s'affiche à chaque alerte, un appel coupé n'amène pas la police, et 12 habitants coûtent moins de 0,5 ms par pas.

### dev-economie
- `finance.ts` : receleurs (`taste`, `rate`, plafond du jour), `buy_supply` par `player.giveSupply`, blanchiment à chaque changement de `clockOf(now).day` dans la limite de `FINANCE.launder` et de `property.launderCapacity`, soupçon et ses trois étapes, avocat, saisie par `property.seizeProperty`. Sur place : `map.services`, refus `hors_de_portee`.
- **Bourses** : `payFrom(…, 'libre')` pour hommes, armes, pots-de-vin, salaires, pièces de la planque ; `'propre'` pour biens, voitures neuves, avocat, business légaux. Remplacer `pay` et `spend` un par un, sans changer le prix.
- Argent d'un coup : racket, braquages, cambriolages, missions -> `addDirty`. Business légaux : `resources.money`. Une partie V2 sans argent sale paie exactement comme avant.
- Part des hommes présents (`PLAYER.share`) : retirée au retour, cause `part`. Loyauté en prison. `maxMen` + `property.extraBeds`. Statistiques des 15 jalons, sauf les trois écrites ailleurs (voir « Qui écrit quoi »). `vehiclePrices` : une voiture achetée se revend à son prix, pas à celui d'une volée.
- **Fini quand** : un coup de 500 $ sales peut devenir propre, puis payer un bien ; dépasser la limite mène au gel puis à la saisie ; aucun achat n'est possible avec la mauvaise bourse.

### dev-immobilier
- `property/` : les 12 commandes, loyers, trois types de locataires, squat (un seul), usages exclusifs, offres du concessionnaire. Tout achat par `economy.payFrom`, tout loyer en argent propre.
- `hideoutsOf`, `extraBeds`, `garagePlaces`, `launderCapacity`, `seizeProperty` : lues par `world`, `economy`, `traffic`. Un bien gelé (`finance.targetId`) ne rapporte rien et refuse `bien_gele`.
- Une maison achetée ne se cambriole plus : `world` lit `estate.list[].tenure`. Un studio ou un appartement ne bloque pas les autres logements de l'immeuble.
- `traffic/` : places par garage (`StoredVehicle.place`) au lieu de `TRAFFIC.garage.size` seul, voiture achetée jamais recherchée (`origin`, déjà gardé à l'aller et au retour), repeinte = `disguised`. Corps dans un coffre : garder l'id de la voiture.
- **Fini quand** : on achète, rénove, loue, vend chaque type de bien ; une villa sert de base de départ ; une voiture achetée survit à une sortie et à un rechargement avec sa plaque et sa couleur.

### dev-sauvegarde
- `clockOf` est écrite. Reste : horaires de la ville (circulation et foule moins denses la nuit, par une fonction à exposer dans `city`), météo du jour couverte et pluvieuse.
- `toSaved` : habitants d'une maison active gardés, `player.intent` au repos (fait). Vérifier une sauvegarde en plein cambriolage, en prison, avec trois missions parties.
- `applyOffline` (economy) ne fait avancer ni missions à distance ni loyers : à dire dans l'écran de retour, ne pas l'ajouter.
- **Fini quand** : les sauvegardes 1 à 4 se chargent à la planque, en ville, au volant et dans une maison.

### dev-rendu
- **Intérieur actif** : cacher le modèle du bâtiment, garder un sol et des murs bas dessinés par le code depuis `world.interiorOf` (emprise extérieure, `walls`, `doors`), poser les meubles en `InstancedMesh`. Murs côté caméra coupés à 1 m. Tout libérer quand `homes.active` redevient null. 30 draw calls au plus.
- Un meuble fouillé (`searches[].opened`) s'entrouvre ou change de teinte ; `objet` d'une vitrine caché une fois pris.
- Lumière du jour : `clockOf(now).light`, ciel couvert, mêmes teintes. Pièces éclairées si quelqu'un est éveillé.
- `noise_made` : cercle au sol. `Mind` : icône et geste. Corps porté, sac, masque, tenue (`PLAYER.outfits`). Panneaux à vendre sur `PropertyDef.sign`. Services : un repère lumineux.
- **Fini quand** : on lit la pièce, les portes et les meubles à fouiller au premier regard, sous 200 draw calls.

### dev-ui
- Carte et équipe (Tab) : cibles, `forecast` avant l'envoi, prudent ou agressif, suivi, rappel, alerte avec bouton « y aller ».
- Repérage, crochetage (`needleAt`), fouille avec choix et place du sac (`bagRoom`), compte à rebours `policeAt`, répliques de `NPC.barks`, raison de l'alerte.
- Argent sale et propre partout, jamais un seul total. Receleur, blanchiment, soupçon, biens, locataires, concessionnaire, avocat ou peine, hôpital.
- Tutoriel des 25 premières minutes : premier cambriolage, vente, blanchiment.
- **Fini quand** : chaque commande de `V3Command` a un chemin à l'écran et chaque refus une phrase.

### dev-son
Pas selon l'allure, serrure (`lock_result`), porte, fouille, alarme, appel, répliques courtes sans voix, vente, `team_alert`. Ambiance de jour, intérieur étouffé, radio.

### Blender
Listes et ordre : `docs/ASSETS.md`, « À faire pour la V3 ». Modèle absent = boîte à ses dimensions : personne n'attend.

### integrateur, puis equilibrage
- integrateur : passe `V3_OPEN` à `true`, joue du premier cambriolage au premier bien, vérifie que rien de la partie 10 n'a été commencé.
- equilibrage : premier cambriolage 10 min, blanchiment 25 min, bien 1 h 30, villa 15 h ; aucune activité à plus de 25 % des autres en gain horaire. Mesure à noter dans `docs/EQUILIBRAGE.md`.

## Règles communes de la vague 5 (ressenti)
Les règles communes de la vague 3 restent valables, sauf `V3_OPEN`, maintenant à `true` : on n'y touche plus. En plus :
- Référence : `docs/art/v3/CORRECTIONS.md`, captures dans `docs/art/v3/vague5/avant/`. « Lu » y veut dire supposé : à vérifier dans le code avant de corriger.
- Chacun fait ses corrections, dans l'ordre donné, et rien d'autre. Un autre défaut se signale dans le rapport.
- `src/data/*.json` appartient à `equilibrage`. Un autre agent peut seulement y ajouter une clé nouvelle dont il a besoin, par une petite édition, après avoir relu le fichier, et le dit dans son rapport. Il ne change jamais une valeur existante.
- Le HUD ne grossit pas : au plus 5 % de l'écran en ville à 1440 × 900, textes de 11 à 13 px.
- Une correction visible se regarde à l'écran avant d'être annoncée faite, avec une capture « après » du même moment que la capture « avant », dans `docs/art/v3/vague5/apres/`, même nom de fichier. Le rapport sépare ce qui a été vu, ce qui a été mesuré et ce qui n'a pas été vérifié.
- Le code des autres bouge pendant la vague : une erreur hors de ses dossiers se relit une fois, puis se signale.
- Les sauvegardes V1, V2 et V3 doivent toujours se charger. Champ manquant : valeur par défaut à la lecture.
- Modèles des biens à soi (correction 9), identifiants fixés : `bien_lanterne`, `bien_atelier`, `bien_garage`, `bien_logement`, dans `public/models/ville/`. Tant qu'un modèle manque, le rendu n'affiche rien à sa place et ne plante pas.
