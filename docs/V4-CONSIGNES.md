# V4 : consignes

Règles du jeu : `docs/GDD-V4.md`. Décisions : `docs/DECISIONS.md`, « V4 ». Types : toujours importés depuis `src/core/types.ts`.

## Règles communes
- Le code existant fait foi. V1, V2 et V3 doivent continuer de marcher, et une partie V3 se charge sans perte.
- `src/core` : pur, déterministe, 20 Hz, aléatoire par `rng.ts`, nombres dans `src/data/*.json`, jamais en dur. L'interface n'agit que par des `Command`.
- Un stub répond `null`, `false`, `0` ou une liste vide : l'appeler sans attendre. Ne pas changer une signature exportée.
- La carte et l'interface n'affichent que ce que le joueur ou ses hommes savent.
- Violence sobre : ni gore, ni torture, aucun enfant. Enquête, crochetage, blanchiment : choix de jeu abstraits, sans technique réelle.
- Budgets : 60 images/s sur MacBook Air M2, moins de 200 draw calls, premier chargement sous 20 Mo, 4 ms par pas de simulation, sauvegarde sous 3 Mo.
- N'écrire que dans ses dossiers. Aucun commit, `git stash`, `checkout` ou `reset`. Seul `architecte` lance `npm install`.
- Fichiers temporaires dans `/private/tmp/claude-501/s/305275674002/scratchpad/<nom de l'agent>/`. Pour un essai dans Chrome : un port libre vérifié et son propre profil. Ne jamais toucher aux serveurs des ports 5173, 5183, 5191 et 5194, ni aux processus d'un autre projet.
- N'arrêter que les processus qu'on a lancés. Ne rien supprimer qu'on n'a pas créé.
- Commandes lentes : découper en parties indépendantes, lancées en même temps dans un seul appel, sans surcharger la machine (d'autres agents l'utilisent). Un script de mesure vise une minute environ, plus seulement si le résultat en a besoin pour être fiable. Aucune vérification supprimée ni réduite pour aller plus vite.
- Vérification : une fois, à la fin, `npx tsc --noEmit` filtré sur ses dossiers. `npm run check` est réservé à `integrateur` (et à `architecte` en vague 1).
- Rapport final : 10 lignes maximum (fait, manquant, demandes aux autres). Dire franchement ce qui n'a pas été vérifié.

## Dossiers qui changent
Les autres restent ceux de `docs/V3-CONSIGNES.md`, « Dossiers ».

| Agent | Dossiers |
|---|---|
| dev-carte | `src/ui/map/`, `src/core/nav/` |
| dev-ui | `src/ui/` sauf `src/ui/map/` |
| dev-enquete | `src/core/crime/` |
| dev-contrats | `src/core/contracts/` |

Table complète, par vague. Un fichier n'a qu'un propriétaire. Elle prime sur la fiche de l'agent. `*` : agent à ajouter à la vague 3.

| Agent | Vague | Dossiers et fichiers |
|---|---|---|
| dev-carte | 2 | tout `src/ui/`, `src/app/keys.ts`, `src/app/control.ts`, `src/core/nav/`, `src/data/nav.json` (`dev-ui` n'est pas là en vague 2) |
| dev-carte | 3 | `src/ui/map/`, `src/core/nav/`, `src/data/nav.json` |
| dev-monde `*` | 2, 3 | `src/core/world/`, `src/data/civics.json` |
| dev-rendu `*` | 2, 3 | `src/render/` |
| dev-joueur `*` | 3 | `src/core/player/`, `src/core/justice/`, `src/data/justice.json` |
| dev-pnj | 3 | `src/core/npc/` dont `people/`, `src/core/crowd/`, `src/data/people.json` |
| dev-enquete | 3 | `src/core/crime/`, `src/data/crime.json` |
| dev-contrats | 3 | `src/core/contracts/`, `src/data/contracts.json` |
| dev-immobilier | 3 | `src/core/property/`, `src/data/estate.json` |
| dev-ia | 3 | `src/core/ai/`, `src/core/traffic/` |
| dev-economie | 3 | `src/core/economy/`, `src/data/prestige.json`, `src/data/milestones.json` |
| dev-sauvegarde | 3 | `src/save/`, `src/core/city/`, `src/data/city.json`, `src/data/news.json`, `tools/check-save.mjs` et `tools/saves/` |
| dev-ui | 3 | `src/ui/` sauf `map/`, `src/app/keys.ts`, `src/app/control.ts` |
| dev-son | 3 | `src/audio/` |
| blender-interieurs, -personnages, -objets | 3 | leurs dossiers de `tools/blender/`, `assets-raw/`, `public/models/` |
| equilibrage | 3, après les autres | `src/data/*.json`, valeurs seulement ; `src/data/enemies.json` `models` à la livraison des personnages ; `docs/EQUILIBRAGE.md` |
| integrateur | fin de 2 et de 3 | `src/app/` (sauf `keys.ts` et `control.ts` : dev-carte en vague 2, dev-ui en vague 3), `src/main.ts`, `src/core/sim.ts`, `src/core/query.ts`, `src/core/combat/` |

`src/core/types*.ts`, `src/data/index.ts`, `src/data/assets.json` et la configuration : `architecte`, donc personne pendant les vagues.

## Inventaire de la carte de la V3
1. Un seul fichier, `src/ui/map.tsx` (603 lignes), dessine la mini-carte et la grande carte sur un canvas, 20 fois par seconde.
2. Fond tiré des données (`MapDef` : `ground`, `roads.lanes`, `water`, `buildings`) à 5 px par mètre, mis en cache une fois. À garder : la carte est déjà générée, pas dessinée à la main.
3. Repères refaits à chaque dessin (`blips`) : lieux, services, biens, événements, missions à distance, voitures, ennemis vus (effacés en 3 s), police vue, équipe.
4. **On s'y perd d'abord à cause de l'orientation** : nord fixe en haut, alors que la caméra est isométrique et tourne par quarts de tour. « Haut » à l'écran n'est jamais « haut » sur la carte. Aucun N.
5. **Le joueur est un rond vert**, comme ses hommes et presque de la même taille, sans direction du regard. Groupé avec eux, il disparaît dans un rond chiffré. La planque est verte aussi.
6. La mini-carte est ronde, environ 130 px, en bas à droite, 84 m de large, sans nom de rue ni de quartier, sans distance au bord, même zoom en voiture. Près du bord de la ville, le joueur n'y est plus au centre.
7. La grande carte montre toujours toute la ville : ni zoom, ni déplacement, ni recentrage, ni recherche, ni filtre. Au survol, un simple nom.
8. Seules les 9 rues à prendre ont un nom ; avenues et transversales n'en ont pas. L'accent doré sert aux services, aux biens et aux événements à la fois.
9. Toutes les rues ennemies ont la même teinte orange, seul un petit emblème distingue les gangs. Seule une rue disputée est rayée.
10. Aucun itinéraire : le clic droit fait marcher l'équipe (`moveTo`). Dans un bâtiment, aucun plan. Tout est visible dès le début, rien n'est à découvrir.

---

## Déjà fait par `architecte`
Types, commandes, refus, événements, données de départ, ordre du pas, stubs branchés, migration des sauvegardes 1 à 4 vers 5, `src/ui/map/` découpé à l'identique, conversion monde vers carte, voies nommées, 123 portes en données, emplacement des lieux publics, heure, température, ciel et sol mouillé, refus et textes des refus. Avec les stubs, la V3 se joue à l'identique (vérifié : même suite sur 7 parties de 10 minutes).

## À lire par tous
- Contrats : `docs/ARCHITECTURE.md`, « Ville vivante (V4) », « Qui écrit quoi », « Qui appelle quoi ». Choix : `docs/DECISIONS.md`, « V4, contrats ».
- **`V4_OPEN` reste à `false`** (ouvert depuis la vague 3)**.** Tout effet de la V4 dans un ancien fichier (tirage, texte, calcul) est derrière `V4_OPEN`. Pour essayer : `npm run dev -- --port <libre>` puis `/?v4`, ou `openV4()` dans un script. La carte n'est jamais derrière.
- **Événements** : un module qui passe avant `crime`, `justice` et `contracts` (`player`, `ai`, `npc`, `traffic`, `crowd`, `world`) lit leurs événements dans `ctx.lastEvents`. Les suivants dans `ctx.events`. Un événement émis par une commande n'est vu par aucun pas : si un autre module doit y réagir, noter la demande dans `memo` et agir à l'étape suivante.
- **Aléatoire** : `ctx.rng` pour ce qui arrive ; graine = identifiant, avec `createRng`, pour ce qui se recalcule. Jamais `ctx.rng` dans une fonction de lecture.
- **Nombre manquant** : ajouter une clé à son propre fichier de données et la lire par un import direct (`import crime from '../../data/crime.json'`), sans toucher `src/data/index.ts`. Ne pas renommer ni retirer une clé.
- **Champ d'état manquant** : `memo` du bloc concerné. Rien d'autre n'est ajouté à l'état pendant la vague.
- **Temps** : secondes de `time.now`. Les heures ne servent qu'aux horaires, par `clockOf` et `nextHour`.
- **Phases** : à la planque, il n'y a pas d'unités. Dossiers, secours, contrats et vengeances avancent quand même, en données. Rien ne s'arrête parce que le joueur est loin.
- **Pause des lieux publics** : si `query.civicOf(state)` n'est pas null, ni passant, ni voiture, ni patrouille.
- **Copie, étape par étape** : quand on fait jouer une scène par des unités, prévoir que le joueur parte, tue, ou recharge au milieu. Une unité disparue ne bloque jamais la suite : l'heure prévue prend le relais.

---

# Vague 2 : la carte
dev-carte, dev-monde et dev-rendu en parallèle, puis integrateur. La carte sort pour elle-même : elle doit aider un joueur de la V3, sans rien de la V4 autour. Repères : l'inventaire plus haut, point par point.

### dev-monde (vague 2)
| Quoi | Travail |
|---|---|
| `world/ways.ts` | `buildEntrances` part de la porte connue, sinon du milieu de la façade. Vérifier les 75 bâtiments : bonne façade, point libre, atteignable à pied. Portes arrière et portes de service en plus. |
| Ruelles et cours | Données pour l'itinéraire à pied : passages libres entre bâtiments. `roads.ts` `buildWalkGraph` ne connaît que trottoirs et passages. Exposer dans `world/index.ts` ce que `nav.graphOf` lira, par une fonction à créer, `walkLinks(map)`, à écrire en premier : dev-carte commence sans elle, avec les trottoirs. |
| Pièces vues | `interiorOf` donne déjà les pièces : vérifier que `rooms` porte un rectangle par pièce. |

- **Pièges** : `map.entrances` et `map.ways` ne sont pas sauvegardés, mais les identifiants le sont (`nav.target`, `nav.places`) : ne pas changer ceux qui existent. Ne pas toucher à l'ordre de `FACADES` ni d'`estate.ts`. La grille de jeu ne change pas.
- **Fini quand** : `world.findPath` relie la planque à chaque entrée principale, sur les trois quartiers ; chaque voie a un nom ; `node tools/check-save.mjs` passe.

### dev-carte (vague 2)
| Fonction | Travail |
|---|---|
| `nav/route.ts` `graphOf`, `findRoute` | À pied : trottoirs, passages, ruelles. En voiture : `map.roads`, dans le sens des voies, puis fin à pied (`walkFrom`). Graphe construit une fois par carte, hors de l'état. |
| `nav/index.ts` `stepNav` | Itinéraire recalculé quand le joueur s'écarte de `NAV.offRoute`, change de mode ou que la cible bouge, au plus une fois par seconde. Arrivée sous `arriveRange` : `target_reached`, destination effacée. Lieux découverts sous `discoverRange`, quartier découvert en y entrant, pièces vues dans une maison active. |
| Zone de recherche | Tant que la police cherche : centre = dernière position où elle l'a vu, rayon qui grandit (`NAV.search`). Lire `police`, `ai.lastSeen` et `ctx.events`. Elle ne doit rien dire que le joueur ne puisse déduire. |
| `isPlaceKnown`, `isDistrictKnown` | `allKnown`, sinon les listes. Toujours connus : planque, biens possédés, base d'une mission. |
| Commandes | `set_target`, `set_marker` (5 au plus, note de 40 caractères, `newId`), `remove_marker`, `buy_intel` par `economy.payFrom(…, 'libre')`. |
| `ui/map/` | Partie 1 du document en entier. Remplacer les calculs de `draw.ts` et `canvas.tsx` par `toMap` et `fromMap`. |
| Reste de l'interface | Mini-carte en bas à gauche, 220 px ; vie, arme et argent se décalent. Nom de la rue dessous. Réglages de `Settings.map`. Indicateur au bord de l'écran vers la destination. |

- **Appelle** : `renderer.cameraYaw()`, `renderer.project`, `world.interiorOf`, `player.playerUnit`, `cars.moveTo` (Maj + clic droit garde l'ancien déplacement automatique).
- **Émet** : `target_changed`, `target_reached`, `place_found`, `district_found`.
- **Pièges** : la caméra tourne en douceur, donc lire `cameraYaw()` à chaque dessin. Fond gardé en cache par quartier et par niveau, jamais redessiné à chaque image. La flèche dorée est réservée au joueur : changer la couleur des services et des biens. Styles de la carte dans un fichier à elle, `src/ui/map/map.css`, car `style.css` revient à `dev-ui` en vague 3. `buy_intel` et `set_target` marchent aussi à la planque. Filtres `contrats` et `police` : présents, vides pour l'instant.
- **Fini quand** : dans une ville inconnue, on ouvre la carte, on trouve la planque en une seconde, on pose une destination et on y arrive sans rouvrir la carte, à pied puis en voiture, dans les quatre orientations de caméra ; mini-carte sous 1 ms par image, grande carte ouverte en moins de 100 ms ; une partie V3 ne perd rien de vue.

### dev-rendu (vague 2)
| Quoi | Travail |
|---|---|
| Marqueur d'entrée | À moins de `NAV.entranceRange` de la destination : marqueur discret au sol devant la bonne porte (`EntranceDef.pos`, `heading`). Rien au-delà, rien si la destination est un point. |
| Itinéraire dans la scène | Aucune ligne au sol : la carte suffit. |
| `cameraYaw` | Doit rendre l'angle de l'image affichée, animation du quart de tour comprise. |

- **Fini quand** : le marqueur se voit sous la pluie sans attirer l'œil, coûte 1 draw call et disparaît à l'arrivée.

### integrateur (vague 2)
Branche ce qui manque dans `game.ts` (réglages, pause à l'ouverture de la grande carte), `npm run check`, `node tools/bench.mjs`, `node tools/check-save.mjs`. Joue 10 minutes d'une partie V3 et d'une partie neuve. `V4_OPEN` reste à `false`.

---

# Vague 3 : la ville vivante
Tous en parallèle, puis integrateur, puis equilibrage.

### dev-pnj
| Fonction | Travail |
|---|---|
| `everyone`, `personOf`, `peopleOf` | 400 habitants tirés de graines fixes. Les 65 de `residents.ts` d'abord, avec leurs identifiants. Les autres dans les immeubles et les tours (`PEOPLE.dwellings`). Résultats gardés hors de l'état, refaits si `generation` change. |
| `linksOf` | 2 à 6 liens réciproques : famille (même logement), voisins, collègues. |
| `scheduleOf`, `whereIs` | Sans trou, de minuit à minuit. Repos, courses, bar, imprévus tirés de l'habitant et du jour. Les horaires des 65 restent ceux de `NPC.jobs` : le repérage d'une maison en dépend. |
| `peopleNear` | Appelée chaque seconde, pas chaque pas. Index par quartier et par heure, jamais 400 calculs d'un coup. |
| `tell`, rumeurs | 8 souvenirs, le moins marquant s'efface. Une rumeur passe par les liens, perd de la vérité (`truthLoss`), puis devient peur, respect ou renseignement : `rumor_spread`. Quartier : `crowd.addReputation`. |
| `setFate`, remplaçants | Mort, disparu, à l'hôpital, en prison. Après `replace.after`, un nouvel habitant : `generation + 1`, sans souvenirs. |
| `moodOf`, `isOpen` | Humeur d'après la réputation et les souvenirs récents. Heures de `PEOPLE.open`, fermé si le patron est mort (`setFate`) ou si `aftermath.closedUntil` court. |
| `bodies.ts` | V4 ouverte et `crime.caseOfBody` non null : ne plus tirer de découverte ici. |
| `senses.ts` | `crime.stainMult`, `economy.legacyBonus('suspicion_temoin')`. Orage : bruit couvert, déjà dans `city.json`. |
| `crowd/` | Une part des passants proches devient des habitants (`personId`, vrai nom, vrai trajet). Abri si `city.needsShelter`. Rues vidées si `moodOf` est bas. |

- **Appelle** : `city.clockOf`, `nextHour`, `needsShelter`, `crowd.addReputation`, `crime.addClue` (rumeur vers la police).
- **Émet** : `person_fate`, `rumor_spread`, `person_acts`.
- **Pièges** : un enfant n'existe pas, « famille » veut dire adultes. Une fonction de lecture ne tire jamais dans `ctx.rng`. Un passant devenu quelqu'un garde son identifiant quand il devient une unité : `mission.memo` ou une table de `people.memo`, sinon sa mort ne serait pas reliée à lui. Ne pas dépasser 30 unités.
- **Fini quand** : suivre un habitant de 7 h à minuit montre une journée logique ; un acte devant témoin revient sous forme de rumeur dans le quartier voisin en quelques minutes ; avec 400 habitants, `npc` et `crowd` coûtent moins de 1 ms par pas ; `people` pèse moins de 600 Ko après 10 heures simulées.

### dev-enquete
| Fonction | Travail |
|---|---|
| `stepCrime`, ouverture | Lit `ctx.events` : `unit_died`, `unit_down`, vols, tirs, `home_alarm`, `vehicle_boarded`. Un dossier par crime, pas par coup de feu. Morts d'une mission du menu : pas de dossier. Témoin : `signale` tout de suite. |
| Découverte | Table `discovery.after`, corrigée par `aloneMult`, `familyMult`, `city.smellMult`. Chaque étape demande un vrai habitant : `npc.linksOf` et `whereIs`. Sans lien, on saute à l'odeur. |
| `enterChance` | Lien × caractère × porte × gestes, borné par `enter.max`. Calculée quand l'étape est prévue, tirée une seule fois à l'arrivée. S'il entre : `trouve` et police appelée. |
| `scene_gesture` | Sur place, une fois chacun. Retarde (`gestureDelay`) ou réduit `enterChance`, et peut laisser un indice (`gestureClue`). |
| Corps déplacé | Introuvable (coffre, eau, bien du joueur) : `missing`, disparition au lieu de découverte. Rue : `discovery.street`. Coffre : `trunk`. |
| Secours | `callEmergency` : heure d'arrivée d'après la distance. Proche du joueur : `traffic.callVehicle`, unités `world.spawnEnemy('secouriste', 'civil', …)` avec `ai.role = 'secours'`, conduites par `combat.giveOrder`. Ordre : ambulance et police, inspecteur, technique, départ, scène rangée. Attaqués : `emergency_attacked`. |
| Traces | `addTrace` sur tirs, vitre, porte forcée, corps. Dehors, `city.washRate` les efface. Réparées après `fixAfter`. Un passant qui en voit une : `npc.tell`. |
| Vêtements, armes | `stain` après un coup au contact, effacé par `wash_clothes` ou `wear`. `weapons` : une arme déjà servie relie deux dossiers. |
| Enquête | Une avancée toutes les 90 à 180 s. Indices relevés, suspects, `progress`. À 100 : mandat, perquisition (bien au plus fort lien), puis arrestation par la police de la V3. Froide après `coldAfter`. |
| `case_action` | Six actions, une fois par indice, réussite ou retour de flamme (`backfire`). Coûts par `economy.payFrom`. |
| Suites | Scellés, fleurs, deuil, enterrement (lieu : place du Marché, à l'heure prévue), logement vidé, commerce fermé, puis `npc.setFate` et remplaçant. `publishNews` à la découverte, au verdict, à l'enterrement. |

- **Appelle** : `npc.personOf`, `linksOf`, `whereIs`, `tell`, `setFate` ; `world.doorState`, `spawnEnemy`, `roomFor` ; `traffic.callVehicle` ; `city.publishNews`, `smellMult`, `washRate`.
- **Émet** : tous les événements `// --- crime ---`.
- **Pièges** : `heatPaid` devient vrai dès qu'un `heat_changed` (`mort`, `tir`, `temoin`, `corps`, `cambriolage`, `vol`) accompagne le crime ; ensuite, plus jamais de recherche pour lui. Le dossier ne montre que ce que le joueur sait (`known`) ; `byPlayer` ne s'affiche jamais. Le corps d'un ennemi tombé dans une guerre de gangs ne déclenche pas quatre véhicules : au-delà de 3 morts au même endroit, un seul dossier. Au plus 2 véhicules de secours réels à la fois. Abstrait : aucun conseil réel.
- **Fini quand** : une victime ordinaire sans témoin est trouvée entre 3 et 9 minutes, sur 200 tirages, et la police force la porte à 9 minutes au plus tard ; chaque geste retarde de façon visible ; après 20 crimes, 15 dossiers au plus ; un crime vu ne fait monter la recherche qu'une fois ; le dossier dit qui a appelé et pourquoi ; sauvegarder au milieu d'une scène de secours puis recharger la finit.

### dev-contrats
| Fonction | Travail |
|---|---|
| Offres | Après 3 cambriolages (`CONTRACTS.start`), 3 propositions au plus à la fois. 12 contrats écrits (3 fournis en exemple), puis un générateur qui combine but, cible, faiblesse, quartier. |
| Cible | Routine d'après l'heure, gardes, faiblesse. Loin : en données. Proche : unités `cible` (`ai.role = 'cible'`) et `garde_prive`. |
| Approches | `discrete` : observer, puis agir seul. `frontale` : affronter les gardes. `indirecte` : utiliser la faiblesse (payer un garde, menacer, faire peur). Les trois possibles sur chaque contrat. |
| Buts | `eliminer`, `faire_peur` (par `npc.demand`), `voler` (`player.addGood`), `enlever_preuve`, `ramener` vivant au `dropoff`, `faire_partir`. |
| Fin | `close_contract` sur place, argent sale par `economy.addDirty(…, 'coup')`. Relation : réussite, refus, échec, trahison. |
| Vengeances | Sur `person_fate` mort et `case_closed` : proche choisi par `npc.linksOf`. Colère, avertissement, attaque. Toujours un avertissement, `vengeance.warningTime` secondes avant. |

- **Émet** : `contract_*`, `target_fact`, `client_changed`, `vengeance_*`.
- **Pièges** : la mort de la cible est vue par `crime`, qui ouvre le dossier : ne pas l'ouvrir deux fois. La cible n'est pas l'un des 400 habitants. Commanditaires et cibles inventés, sans ressemblance réelle. 2 vengeances au plus. Pas d'enfant ni de menace sur un proche enfant.
- **Fini quand** : 12 contrats écrits se finissent chacun par les trois approches ; un contrat non meurtrier rapporte autant qu'un autre ; chaque vengeance a prévenu avant de frapper et se règle sans violence.

### dev-joueur `*`
| Fonction | Travail |
|---|---|
| `justice/` `facesTrial`, `open_trial` | Arrêté et `crime.chargeable` non vide : procès. `Trial.charge` = `crime.chargeOf` - avocat. |
| Procès | Trois questions, effet et risque de `JUSTICE.choices`. Verdict par seuils. Amende : 20 % de `economy.fortuneOf` au plus. Puis `crime.closeCases`. |
| `player/arrest.ts` | `choose_sentence` refusé (`mauvaise_phase`) si `facesTrial`. Après le verdict, `status` devient `libre` ou `prison` par le code existant. |
| Prison jouable | `enter_prison` : `world.enterCivic('prison')`, détenus et gardiens en unités (`ai.role`), conduits d'ici. Alliés, respect, travail, téléphone (`send_team` permis), homme rare, évasion. |
| `serve_time` | La ville avance sans lui, par pas ordinaires accélérés : demander à `integrateur` la boucle dans `sim`. Prévoir une fonction pure qui dit combien de secondes restent. |
| Tenue tachée | `wear` prévient `crime` ; interactions des lieux publics ajoutées à `interactionsOf` (déjà branché). |

- **Émet** : `trial_*`, `prison_*`, `player_status`.
- **Pièges** : pendant `arrete`, la simulation est arrêtée : tout se fait par commandes. Mourir ou être à terre en prison : infirmerie, pas l'hôpital. `extract` et les portes des maisons n'existent pas en prison. Recharger en pleine séance rend au même endroit.
- **Fini quand** : une arrestation avec dossier mène au procès, et sans dossier au choix de la V3 ; aucune sentence ne prend plus de 20 % de la fortune, sur 200 procès ; une séance de prison se joue 10 minutes sans impasse et peut toujours être quittée.

### dev-monde `*` (vague 3)
| Fonction | Travail |
|---|---|
| `civics.ts` `civicLayout` | Pièces de `civics.json`, dans les rectangles de `CivicDef`. Commissariat 12 × 10 cases, tribunal 12 × 12, prison 34 × 15 : cellules, réfectoire, cour, parloir, atelier, infirmerie, poste. Mêmes règles que les maisons : sol d'un seul tenant, accès à chaque meuble. |
| `enterCivic`, `leaveCivic` | Sortie du personnage seul, grille ouverte par `geometry.overrides`, aucune patrouille ni attaque de rue. `free` : dehors, devant la porte. |
| `doorState` | Porte forcée, laissée ouverte, fenêtre par laquelle on est entré. Réparée quand l'habitant rentre. |
| `police.ts` | V4 ouverte : un `body_found` dont `crime.caseOfBody` existe ne monte pas la recherche. `emergency_attacked` : recherche au maximum (`CRIME.emergency.attackHeat`), cause `secours`. `prison_changed` `evasion` : cause `evasion`. Lire ces deux-là dans `ctx.lastEvents`. |
| Commerces | Fermés si `npc.isOpen` est faux : ni achat, ni racket, ni braquage à l'ancienne. Serrure changée après un cambriolage découvert. |

- **Pièges** : la prison dépasse dans l'eau, ses cases restent des obstacles tant que `sortie.civic` n'est pas `prison`. Le plan n'est jamais sauvegardé : même identifiant, même plan.
- **Fini quand** : les trois lieux se parcourent, `node tools/check-save.mjs` passe, une ville ouverte sans crime garde exactement la recherche de la V3.

### dev-ia
| Fonction | Travail |
|---|---|
| `traffic/calls.ts` | `callVehicle` : le véhicule entre par la voie donnée, hors de vue, roule jusqu'au bord le plus proche, sirène, feux grillés avec prudence, voitures qui se rangent. `dismissVehicle` le fait repartir. Jamais de disparition à l'écran. |
| Dépanneuse | Emporte l'épave (`Vehicle` retiré par `traffic`). |
| Police de scène | Tenir un périmètre, écarter les curieux, interroger (`person_acts`). |
| Voitures de contrat | Filature d'une vengeance : à distance, visible, jamais collée. |
| Perquisition | Deux policiers entrent dans un bien, puis repartent. |

- **Pièges** : `ai` ne pense pas pour les rôles `secours`, `gardien`, `detenu`, `cible` (`LED_ELSEWHERE`). Deux secours au même endroit ne se bloquent pas. Orage et brume : visions déjà réduites par `city.weatherMult`.
- **Fini quand** : sur 30 appels dans les trois quartiers, chaque véhicule arrive en moins de 90 secondes de jeu et repart ; `traffic` coûte moins de 0,8 ms par pas.

### dev-immobilier
- `property/tenancy.ts` : `squat_works` (étapes de `ESTATE.squat.stages`), `squat_power`, `squat_occupants`, `set_rent`, `tenant_service`, `set_agency`. Impayés (`owed`), rôles (`tenant_role`), commission de l'agence.
- `candidate()` : 6 profils, déjà filtrés par `V4_OPEN`. `propertyPrices` × `crime.crimePriceMult` × (1 + `economy.legacyBonus('prix_biens')`).
- Un squat pris avant l'ouverture a `squat: null` : le traiter comme `amenage`.
- **Appelle** : `economy.payFrom`, `npc.tell` (service rendu, expulsion), `crowd.addReputation`.
- **Émet** : `squat_changed`, `rent_missed`, `tenant_role`, `agency_changed`.
- **Fini quand** : 6 biens se gèrent en une action par jour avec l'agence ; chaque profil se comporte différemment ; les loyers d'une partie V3 ne changent pas tant que `rentShare` vaut 1.

### dev-economie
- `economy/legacy.ts` : `buy_upgrade`, `canLeave` (`PRESTIGE.require`), points, `carryOver` (2 hommes avec niveau et traits, 1 objet, effets de départ), `hardness` appliquée aux prix et à `enemyStats`.
- Les 20 jalons et leurs compteurs dans `tally.ts` ; `biens_loues` et `lieux_decouverts` se lisent dans l'état.
- Effets des améliorations dans ses calculs : `influence`, `prix_receleur`, `blanchiment`, `loyaute`, `prix_avocat`. Les autres agents appliquent les leurs : `suspicion_temoin` (dev-pnj), `effraction` (dev-monde), `prix_biens` (dev-immobilier), `info_enquete` (dev-enquete), `places_garage` (dev-immobilier), `carte_connue` (dev-carte).
- Loyers et agence : argent propre. Contrats : `addDirty`.
- **Pièges** : `leave_city` avec un homme parti en mission ou en prison : refus. Les objets portés par les 2 hommes ne passent pas, sauf l'objet choisi. `nextId` de la ville neuve au-dessus de tout identifiant gardé.
- **Émet** : `upgrade_bought`, `city_left`.
- **Fini quand** : quitter la ville puis rejouer 10 minutes marche, avec les bons hommes, l'objet et les effets ; les 35 anciens jalons ne bougent pas.

### dev-sauvegarde
- **Règles de météo** (`city/climate.ts`, `city.json`) : transitions, poids des trois temps selon l'heure, séchage, température. Fenêtres et lampadaires : `skyOf(state).lamps`. Orage : tonnerre et bruit couvert.
- `city/news.ts` : titres variés selon les faits, délai `NEWS.delay`, erreurs du journal (`wrongChance`), une nouvelle de ville par jour. Aucune nouvelle sans fait réel.
- `src/save/` : champs ajoutés pendant la vague, à la demande des autres, dans `complete`. Taille : 10 heures simulées avec 400 habitants.
- **Pièges** : missions du menu, météo figée comme avant. `ctx.rng` seulement derrière `V4_OPEN`.
- **Fini quand** : `node tools/check-save.mjs` passe, avec au moins 5 nouvelles parties V4 dans `tools/saves/` (en prison, pendant un procès, secours sur place, contrat en cours, après un prestige) ; la sauvegarde la plus lourde fait moins de 3 Mo.

### dev-rendu `*` (vague 3)
| Quoi | Travail |
|---|---|
| Lumière du jour | `city.skyOf` : hauteur et cap du soleil, ombres, couleur selon `phase`, nuages, brume. La nuit garde son image actuelle, captures à l'appui. |
| Fenêtres, lampadaires, néons | `skyOf(state).lamps`. Fenêtres émissives, sans lumière dynamique de plus. Volets fermés si `npc.moodOf` est très bas. |
| Sol | Mouillé selon `wet`, reflets qui s'effacent en séchant. |
| Suites d'un crime | `state.crime.traces`, ruban (`emergency.tapeRadius`), corps couvert, brancard, scellé, fleurs, `crime.signsOf`. Instanciés, chargés à la demande. |
| Lieux publics | `world.civicLayout` comme les maisons : sol, murs bas, meubles instanciés. Prison : murs d'enceinte et cour à ciel ouvert, sur le bassin. |
| `city_left` | Vider les caches d'unités, de corps, de traces. |

- **Pièges** : modèle absent, rien ne plante (boîte ; personnage : modèle de `enemies.json`). Réflexions et pluie déjà lourdes : compter les draw calls à midi par temps clair, où l'on voit le plus loin.
- **Fini quand** : aube, midi, crépuscule et nuit se distinguent sur une capture sans lire l'heure ; 60 images/s et moins de 200 draw calls au centre-ville à midi avec 120 passants.

### dev-carte (vague 3)
- Filtres `contrats` (`contracts.contractMarks`) et `police` (barrages, zone de recherche). Lieux de crime connus (`crime.knownCases`). Plan des lieux publics (`civicLayout`). Suivre un homme ou un habitant connu en destination.
- `isPlaceKnown` : l'amélioration `carte_connue` ouvre tout.
- **Fini quand** : chaque commande `NavCommand` a un chemin à l'écran, aucun élément n'apparaît sans que le joueur le sache.

### dev-ui
| Écran | Contenu |
|---|---|
| Heure et météo | Heure, jour, temps et température en une ligne en haut à droite, sans agrandir l'affichage. |
| Dossiers | Un par affaire connue : étapes, qui a appelé, indices connus, suspects, avancement, actions de `CRIME.actions` avec coût et risque. |
| Contrats | Offres, brief, faits connus de la cible, approche, délai, relation des 5 commanditaires, trahir. |
| Procès, prison | Trois questions, une à la fois, avec l'effet attendu. En prison : relation des détenus, respect, préparation, « passer la peine ». |
| Vengeance | L'avertissement se remarque, les quatre réponses avec leur prix. |
| Squat, locataires, agence | Étapes, loyer, impayés, services. |
| Prestige | 15 améliorations, conditions, ce qui est gardé et perdu, double confirmation avant de quitter la ville. |
| Journal | `city.news`, court, avec le lien vers le dossier. |
| Alertes | `news.tsx`, `reputation.tsx` sont à toi, sortis de l'ancienne carte. |

- **Pièges** : `src/ui/map/` s'importe seulement par `./map`. Rien de la V4 visible si `V4_OPEN` est faux. HUD en ville : 7 % de l'écran au plus, carte comprise.
- **Fini quand** : chaque commande de `V4Command` (sauf `NavCommand`) a un chemin à l'écran, chaque refus une phrase, chaque événement important une trace.

### dev-son
Sirènes selon la distance et le véhicule, téléphone qui sonne dans une maison (`crime.signsOf`), chien, foule qui murmure sur un trottoir, radio (nouvelles), tribunal, prison, orage, matin et midi. `ambience.ts` : trois temps à régler. **Fini quand** : le lieu, l'heure et le temps se reconnaissent les yeux fermés, sans coupure entre deux ambiances.

### Blender
Listes, ordre et budgets : `docs/ASSETS.md`, « À faire pour la V4 ». Modèle absent = boîte, personne n'attend. Aucun commit, un seul Blender par agent.

### integrateur (vague 3)
Passe `V4_OPEN` à `true`. Ajoute à `sim.ts` l'accéléré de `serve_time` demandé par dev-joueur. Branche les demandes des rapports. Joue : premier contrat, meurtre sans témoin suivi jusqu'au bout, arrestation et procès, prison, squat, prestige. `npm run check`, `node tools/bench.mjs` (moins de 4 ms), `node tools/check-save.mjs`. Vérifie que rien de la partie 10 n'est commencé.

### equilibrage (vague 3)
Après integrateur. Repères de la partie 8 : premier contrat vers 30 minutes, première affaire suivie vers 1 heure, premier prestige possible vers 40 heures. Aucune activité à plus de 25 % des autres en gain horaire. Découverte d'un crime : le tableau de la partie 2 bis, mesuré sur 500 victimes.
