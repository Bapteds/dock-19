# Téléphone : consignes

Règles du jeu : `docs/GDD-TELEPHONE.md`. Décisions : `docs/DECISIONS.md`, « Téléphone ». Les règles communes de `docs/V4-CONSIGNES.md` restent valables (code pur et déterministe, nombres en données, budgets, commandes lentes, ports, fichiers temporaires, rapport de 10 lignes).

## Règles propres au téléphone
- Le téléphone n'invente aucune règle : il envoie des `Command` aux systèmes existants et affiche leurs données. Ce qui lui est propre : contacts, relation, humeur, conversations, appels, réglages, batterie, surveillance du numéro.
- Une fonction n'existe que si son système existe. Sinon elle n'apparaît pas : aucun bouton vide, aucune application « bientôt ».
- Tout ce qui existait avant reste accessible par les menus.
- Un raccourci n'est pas un passe-droit : prix, durées, risques et conditions sont ceux du système appelé. Celui qui vient se déplace vraiment.
- Il n'affiche que ce que le joueur ou ses hommes savent.
- Aucune marque imitée. Aucune IA externe : répliques écrites, en français, courtes, dans un fichier de textes dédié, 4 variantes au moins pour les répliques fréquentes.
- Tout reste abstrait : des choix de jeu, sans explication de techniques réelles. Ni gore, ni torture, aucun enfant.
- Coût : moins de 1 ms par image ouvert, rien quand il est rangé. 50 messages par contact au plus, 30 photos.

## Systèmes présents dans le jeu
| Fonction du téléphone | Système existant |
|---|---|
| Équipe, envoyer et rappeler des hommes | `send_team`, `recall_team`, `squad_order`, `call_men` |
| Vendre, acheter outils et tenues | receleurs (`finance.goods`, `sell_goods`, `buy_supply`) |
| Annonces, locataires | immobilier (`estate`, `buy_property`, `accept_tenant`, `answer_tenant`, `buy_car`) |
| Garage, livraison de voiture | `garage`, `traffic.callVehicle`, `repair_vehicle`, `repaint_car`, `disguise_vehicle` |
| Avocat | `hire_lawyer`, `case_action`, `justice` |
| Contrats, vengeances | `accept_contract`, `answer_vengeance`... |
| Informateur | `buy_intel` |
| Actus | `city.news`, rumeurs de `npc` |
| Carte, itinéraire | `src/ui/map/`, `src/core/nav/`, `set_target`, `set_marker` |
| Banque | `finance`, `economy.tally`, loyers, business |
| Repérage par photo | `scout_home`, preuves de `crime` |

## Dossiers
| Agent | Dossiers |
|---|---|
| dev-telephone | `src/core/phone/`, `src/ui/phone/`, `src/data/phone.json`, `src/data/phone-texts.json` |
| architecte (vague 1) | `src/core/types*.ts`, stubs, branchement dans `sim.ts`, migration des sauvegardes, `src/app/keys.ts` |
| Les autres | leurs dossiers habituels (table de `docs/V4-CONSIGNES.md`) |

## Vagues
1. `architecte` seul : types, commandes, événements, stubs, migration.
2. Le téléphone en main : `dev-telephone`, `dev-rendu`, `dev-son`, puis `integrateur`. Arrêt : Baptiste essaie.
3. Les applications, après son accord : `dev-telephone`, `dev-pnj`, `dev-monde`, `dev-economie`, `dev-enquete`, `equilibrage`.
4. `integrateur`, 5 corrections de `directeur-artistique`, `integrateur`.

Les vagues 2 et 3 partent des stubs de la vague 1. Chaque fonction à écrire existe déjà, avec sa signature et son commentaire : remplir le corps, garder la signature. Un type, une commande ou un événement qui manque se demande dans le rapport. Tout se teste avec `/?tel` ; `PHONE_OPEN` ne passe à `true` qu'en vague 4, par `integrateur`.

À lire en premier par tous : `docs/ARCHITECTURE.md`, « Téléphone », puis `src/core/types-phone.ts`.

### Vague 2

#### dev-telephone
Fichiers : `src/core/phone/` (`commands`, `calls`, `trips`, `messages`, `contacts`, `screen`), `src/ui/phone/`, `src/data/phone.json`, `src/data/phone-texts.json`.
- `commands.ts` : `phone_power`, `phone_settings`, `phone_favorite`, `phone_call`, `phone_answer`, `phone_choice`, `phone_hang_up`, `phone_reply`, `phone_read`, `phone_erase`, `phone_cancel_trip`. Les autres restent `pas_encore_disponible`.
- `contacts.ts` : `noAnswerOf` pour un homme (en mission, blessé, mort, fâché). `gone: 'mort'` se lit sur les événements de mort du pas ; `syncMen` ne sait dire que « parti ».
- `calls.ts` : `offersOf`, `placeCall`, `answerCall`, `hangUp`, `applyChoice`, `stepCalls`, `receiveCall`. Le bruit d'une sonnerie est un `noise_made` de cause `telephone`.
- `trips.ts` : `startTrip`, `cancelTrip`, `stepTrips`. `checkTrip` et `tripPos` sont écrits.
- `messages.ts` : `addMessage`, `stepMessages` (réponses trop tard, limite de 50).
- `screen.ts` : `noticesOf`.
- `ui/phone/` : coque, accueil (heure `clockOf`, météo `skyOf`, réseau `networkOf`, batterie, notifications), contacts, appel, conversation. `act.ts` : flèches et Entrée dans `phoneKey`, étiquette d'arrivée dans `tripNote`, annonces dans `handlePhone`. Un bouton visible à la souris quand il est rangé.
- `PHONE.apps` : y mettre `contacts`, `messages`, `appels`, `reglages`, et seulement ce qui marche.
Fini quand : P sort et range ; deux gestes suffisent pour appeler un favori ; un homme appelé à la planque arrive à pied ou en voiture, se voit sur les deux cartes avec son temps, puis suit le joueur ; mort ou arrêté en route, la venue se ferme et cela se dit ; un message reçu et sa réponse survivent à un rechargement ; 4 variantes au moins par réplique fréquente ; aucune phrase dans l'état.

#### dev-rendu
Fichiers : `src/render/phone.ts` ; dans `index.ts` et `avatar.ts`, la posture (arme rangée, main levée) quand `isPhoneOut`.
- `HeldPhone.update` : un téléphone en primitives, dans la main, avec un écran émissif ; coque selon `state.phone.settings.shell`. Marche, accroupi, arrêt, à bord.
- La lueur sur son visage la nuit suit `phoneGlow(state)`. Sans nouvelle lumière dynamique : le plafond de 6 est atteint.
Fini quand : il tient le téléphone, on le voit à la hauteur de vue du jeu, de jour comme de nuit ; l'arme revient dès qu'il est rangé ; 2 appels de dessin au plus sorti, 0 rangé.

#### dev-son
Fichiers : `src/audio/phone.ts`, et ses sons dans un nouveau `phone-sounds.ts` ajouté à `sounds.ts`.
- Sonnerie selon `settings.ringtone` (`PHONE.choices.ringtone`), en boucle tant que `state.phone.call.stage` vaut `sonne` ; vibreur en silencieux ; tonalité d'un appel sortant ; message reçu, envoyé ; sortir, ranger ; touches ; grésillement d'une ligne écoutée (`phone_line_watched`).
Fini quand : chaque événement `phone_` audible a son son, la sonnerie s'arrête net quand on décroche ou qu'on refuse, rien ne reste après un rechargement, aucune sonnerie n'imite une marque.

#### integrateur
Partie avec `/?tel` : la liste de fin de dev-telephone, à la souris et au clavier. Partie sans `/?tel` : même suite d'états que le commit 82d3fff. `npm run check`, `node tools/check-save.mjs`.

### Vague 3

#### dev-telephone
Fichiers : les mêmes, plus `device.ts`, `deals.ts`, `incidents.ts`.
- `device.ts` : `stepDevice` (batterie, charge, usure, écoute), `losePhone` ; commandes `phone_use`, `phone_buy`, `phone_throw`, `phone_unlock`.
- `deals.ts` : `makeDeal`, `stepDeals` ; commandes `phone_deal`, `phone_settle`. L'échange lui-même est écrit : ne pas le contourner. Rendez-vous de la rue annulés dans `settlePhone`.
- `messages.ts` : `photoSubjects`, `takePhoto`, messages de vie, oubli des relations ; commandes `phone_photo`, `phone_send_photo`. Photographier une maison passe par `scout_home`.
- `incidents.ts` : les 15 événements, les 6 amis en 3 étapes, le téléphone d'une victime ; commandes `phone_take_victim`, `phone_answer_victim`, `phone_ask_number`.
- `index.ts` : `phoneInteractions`. `screen.ts` : `agendaOf`. `phone-texts.json` : `friends` en entier.
- `ui/phone/` : les autres applications. Elles lisent les données de leur système et envoient ses commandes ; les écrans existants restent.
Fini quand : la partie « Terminé quand » de `docs/GDD-TELEPHONE.md` se joue sans ouvrir un autre menu ; chaque événement a une suite si on refuse et si on ignore ; un événement au moins par demi-heure ; aucune application vide.

#### dev-pnj
Fichiers : `src/core/npc/phone.ts`.
- `glowNotice` : `PHONE.glow.noticeMult` quand `phoneGlow` vaut 1 et que `lightAt` est sous `PHONE.glow.darkUnder`. Importer depuis `../phone/read`.
- `personAnswer` (`whereIs`, `PersonState.fate`, opinion), `personMood`, `givesNumber`, `rumorLines` (vraies rumeurs de gens déjà rencontrés), `lifeMessage`. Une sonnerie s'entend déjà par `noise_made` : régler la réaction à la cause `telephone`.
Fini quand : toutes ces fonctions sont pures, un habitant endormi ou mort ne décroche pas, l'écran allumé dans une maison sombre se remarque plus vite, et rien de tout cela ne coûte quand le téléphone est rangé.

#### dev-monde
Fichiers : `src/core/world/arrivals.ts` (`startVisitor`, `meetingSpot`), `src/core/world/phone.ts`.
- `startVisitor` : un ami ou un livreur, `faction` « equipe » et `manId` null ; en voiture, par `traffic.callVehicle`. Respecter `roomFor`.
- `openIncident`, `incidentResult`, `closeIncident` : la scène de chaque événement qui se passe dans la rue, et le piège d'un rendez-vous (`Deal.trap`). `policeCalls` : patrouilles en retard, sans en donner la place exacte.
- Trêve : lire `phone.pactWith` avant de programmer une attaque ou un renfort du gang. `ai/` n'a pas d'agent dans cette vague : la paix se fait par ce que `world` envoie.
Fini quand : personne n'apparaît sous les yeux du joueur, tout ce qui est créé repart, 30 unités debout au plus, et un appelé arrive depuis n'importe quel quartier.

#### dev-economie
Fichiers : `src/core/economy/phone.ts`.
- `stepLedger` (seul à écrire `phone.ledger`), `weekStatement`, `marketOffers`, `checkCare`, `careFor`.
Fini quand : entrées moins sorties égale la variation de `resources.money` sur 7 jours simulés ; l'argent sale n'y paraît jamais ; un soin par téléphone n'est ni moins cher ni plus rapide sans raison ; un outil a le même prix au comptoir et livré.

#### dev-enquete
Fichiers : `src/core/crime/phone.ts`.
- `tapRisk`, `overhear`, `traceZone` (`PHONE.trace`), `seizePhone` (indices de genre `telephone`, déjà dans `crime.json` et l'interface), `photoValue`, `victimPhoneOf`, `stallDiscovery`, `relativeWarns`.
Fini quand : un téléphone allumé resserre la zone pendant une forte recherche et l'éteindre la rend ; un message effacé avant l'arrestation n'est pas un indice ; un crime n'est toujours puni qu'une fois ; répondre à un proche décale la découverte au plus une fois par appel.

#### equilibrage
Fichiers : valeurs de `src/data/phone.json`, jamais les clés. Vérifier par des parties simulées : rythme des événements et des messages, usure avant écoute, jetable rentable mais pas toujours, livraison jamais meilleure en tout que le comptoir.

### Vague 3 : règles de la vague
- Baptiste peut jouer pendant la vague avec la version construite de `dist/` : personne ne lance `npm run build` ni `npm run check`, et personne n'écrit dans `dist/`. Ne pas toucher au port 5173.
- `src/data/phone.json` et `phone-texts.json` : `dev-telephone` seul ajoute ou renomme des clés. Un autre agent qui a besoin d'une clé la lit avec un repli dans son code et la demande dans son rapport. `equilibrage` change des valeurs, jamais des clés, et seulement après les autres.
- Depuis la vague 2, un crime que personne n'a vu ne désigne plus le joueur (`docs/DECISIONS.md`, « Police : coupable inconnu »). Le téléphone respecte cette règle : photo, écoute, traçage ou téléphone saisi ne nomment le joueur que s'ils le relient vraiment au crime.
- Absents du jeu, donc absents du téléphone : prêts, virements, faux papiers, conquêtes, famille du joueur, billard.
- Tout se teste avec `/?tel` ; `PHONE_OPEN` reste à false. Aucun commit.
