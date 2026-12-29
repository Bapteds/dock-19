# Décisions

## Avant la vague 0
- `.claude/agents/` et `docs/ASSETS.md` étaient cités mais absents du projet et introuvables sur la machine. Les 16 rôles ont été écrits à partir de `PROMPT.md` et de `CLAUDE.md`. `docs/ASSETS.md` est rédigé par `architecte` en vague 0.
- Le dossier n'était pas un dépôt Git : dépôt local créé, branche `main`, sans dépôt distant.
- Les sauvegardes sont dans `src/save/` et non dans `src/core`, car elles utilisent le stockage du navigateur.
- Les sons sont synthétisés avec Web Audio : aucun fichier à télécharger, aucune licence à gérer.

## Vague 0
- Planque et mission partagent un seul état et une seule carte. Phases : planque, mission, bilan.
- Une rue accueille un business, et chaque business n'existe qu'en un exemplaire.
- Les 3 emplacements du GDD demandent des objets : une protection (gilet) et deux accessoires (trousse de soins, cocktail Molotov pour l'ordre « lancer »).
- Les pièces du démontage sont un compteur à part, pas une quatrième ressource de production.
- Une contre-attaque ignorée fait perdre la rue ; le business garde son niveau et s'arrête jusqu'à la reprise.
- La police de niveau 2 arrive à pied avec deux voitures et des barrages posés : la conduite est hors V1.
- Pas de `@preact/preset-vite` : Vite compile déjà le JSX. Le test utilise le Chrome installé, aucun navigateur téléchargé.

## Vague 1
- Sans aucun homme, 3 volontaires gratuits arrivent ; sans arme, une arme commune est fournie. Le joueur n'est jamais bloqué.
- L'équipement des morts revient au stock. Seul un déserteur part avec son arme.
- Tenir la zone suffit pour prendre une rue. Éliminer le gang est facultatif.
- Les munitions en réserve sont infinies pour les ennemis, limitées pour l'équipe.
- La police combat aussi le gang.
- Les murs s'ouvrent autour de l'équipe et des ennemis visibles, au lieu de rendre tout le bâtiment transparent.
- Simplifié : la main gauche ne tient pas les armes longues en visée debout ; un homme porté est figé.

## Vague 2
- Une patrouille appelée arrive toujours : la jauge est gelée pendant son trajet. Avant, l'alarme de l'épicerie retombait sous le seuil et la police ne venait jamais.
- Au braquage, on ne part qu'avec tous les hommes debout dans la zone. Abandonner un homme à terre demande une confirmation.
- Une nouvelle partie efface l'ancienne sauvegarde dès la confirmation.
- « Enregistrer et quitter » revient au menu même si la sauvegarde est refusée, avec un avertissement.
- La fenêtre « Pendant ton absence » ne s'ouvre qu'à partir de 60 s. En dessous, les gains sont versés sans rien dire.
- En développement seulement, `window.clan` donne accès à la partie pour les essais.

## Vague 3
- À la victoire d'une prise ou d'une défense, le butin restant est ramassé d'office. Il ne donne pas d'expérience de fouille.
- La garnison tient ses abris et vise l'homme le plus exposé. Foncer à découvert est nettement moins rentable que se couvrir.
- Une cible contournée est plus facile à toucher (+25 points) et stresse 1,5 fois plus, pour les deux camps. Une cible en mouvement n'est jamais « contournée ».
- Un homme paniqué cherche d'abord un abri proche, au lieu de traverser la carte.
- Simplifié : être sur le flanc est un avantage réel, mais les robots d'essai n'y gagnent pas plus qu'en restant à couvert, car la course les expose. Deux agents ont essayé, on en reste là. Piste gardée : un ennemi cloué ne tire plus sur celui qui le fixe (elle rend aussi le rush trop fort à la Gare).
- En réserve : les portraits ne reprennent pas l'apparence des modèles 3D.
- L'épicerie se braque de nouveau après 2 minutes (4 au départ) : l'attente pesait trop. Le coffre rapporte moins en échange.
- Une nuit hors ligne rapporte environ 9 900 $ au lieu de 21 900 $, pour que les missions gardent leur intérêt.

## Ville ouverte
- Demande de Baptiste : balade libre avec actions sur place. Règles dans `docs/GDD.md`, consignes dans `docs/VILLE-OUVERTE.md`.
- Codex sert aux portraits et aux illustrations de lieux. Le reste du design ne change pas.
- En défense, chaque vague a son propre moral. Si la première craque, la suivante arrive quand même.
- En balade, l'équipe ne tire jamais d'elle-même sur quelqu'un qui n'attaque pas, ni sur un fuyard.
- 6 des 30 places en ville sont réservées à l'équipe, donc 24 autres personnes debout au plus.
- Se cacher de la police quand on est recherché réussissait 46 % du temps en simulation (cible : 70 %), 67 % depuis l'intégration finale. Rentrer à la planque réussit 78 à 100 % du temps.
- Limite connue : le rythme de réflexion de l'IA dépend de l'identifiant des unités, donc un même combat peut être plus ou moins dur d'une fois à l'autre. Les taux publiés en font la moyenne.

## Vague 4
- Image construite sur le VPS à partir du dernier commit : Docker n'est pas installé sur le Mac, le conteneur n'a donc jamais été construit.

## Intégration finale
- La police en ville fouille la rue de la dernière piste, pas celle où l'équipe se trouve vraiment. Équipe hors de vue depuis 4 s (8 avant) : elle passe à la fouille et n'envoie plus de nouvelle patrouille. Se cacher réussit ainsi 67 % du temps, on en reste là (cible : 70 %).
- En ville, les renforts entrent d'abord loin de l'équipe, jamais dans son dos. Défense des Acacias à 3 : 61 % au lieu de 55 % sur le même banc.
- Un guetteur ne réagit qu'aux bruits de sa propre rue. L'action en cours tranche si deux zones se chevauchent.
- Tant que l'épicerie n'a jamais été braquée, une flèche y mène et une phrase rappelle les gestes. Ensuite la flèche mène à la première rue à prendre.
- Le bilan montre la recherche atteinte, sur 100, et non le total cumulé pendant la sortie.
- Deux arrivées du même camp à moins de 8 s ne font qu'une annonce. Chaque entrée garde sa flèche.
- Limite connue : quand des hommes se croisent, leurs étiquettes s'échangent aussi. C'est le croisement réel, pas un tremblement.

## V2, cadrage
- La V1 est gardée sous l'étiquette Git `v1`.
- Une seule carte continue au lieu de quartiers chargés un par un (GDD, « Ville ») : c'est ce que demande la balade libre.
- Port et Centre-ville d'abord, Quartier d'affaires et Vieille ville plus tard.
- La nuit reste permanente : Baptiste aime le design actuel. Seule la météo change.
- Conduite de véhicules et police niveau 3, exclues de la V1, entrent en V2.

## V2, socle
- La Banlieue reste en haut à gauche, à ses coordonnées de la V1 : aucune sauvegarde à déplacer. Le Centre-ville est à l'est, le Port au sud sur toute la largeur.
- À l'est de l'avenue, les rues de la Banlieue restent barrées aux voitures : leurs couvertures font l'équilibre de la V1. La circulation y passe seulement à l'ouest.
- Une seule voiture au départ, choisie parmi 2 gardées. Seule la planque a un garage ; un relais peut y envoyer la voiture de retour.
- Le butin suit l'équipe, il ne se charge pas à la main dans le coffre. Le coffre d'une voiture volée contient parfois une surprise.
- Les relais s'ouvrent seuls et gratuitement avec la rue. Ni construction, ni amélioration.
- Quartier contrôlé : chef battu et au moins une rue tenue. Une ancienne partie qui tient la rue de la Gare contrôle déjà la Banlieue.
- Les deux premières rues hors Banlieue (Quai des Brumes, Boulevard Lumière) sont ouvertes dès le départ : leur difficulté suffit à les garder pour plus tard, et les 8 jalons de la V1 ne changent pas. (Remplacé depuis : le Quai s'ouvre avec « Tenir bon », le Boulevard avec la première rue du Port.)
- Les nouvelles actions se lancent seulement en ville, jamais du menu.
- 7 commerces à racketter, épicerie comprise, un ou deux par rue du Port et du Centre.
- Les nouvelles armes ne sortent pas dans le butin de la Banlieue : l'équilibre de la V1 est gardé. Chaque quartier a les siennes.
- Dortoir niveau 5 : 8 hommes au lieu de 6. Les niveaux 1 à 4 ne changent pas.
- Police niveau 3 : données prêtes, mais plafond laissé à 2 tant que son comportement n'est pas écrit.
- Le contenu de la V2 reste caché tant que la grande carte n'est pas en jeu.
- Météo, événements et guerre des gangs vont à `dev-sauvegarde`, dont la charge est faible ; la circulation à `dev-combat`, la foule à `dev-economie`.
- Direction visuelle : casino or et violet, le rose est pris par le bar ; `famille_1` porte un chapeau clair pour ne pas ressembler à `homme_main_1` ; `docker_1` porte un bonnet à la place de la crête. Pas de parapluie.
- La foule est allégée au chargement par le rendu. Les modèles `foule_*` ne sont faits que si ce résultat est laid.

## V2, partie jouée
- En ville, la rue d'un chef ne tombe pas tant qu'il est debout et se bat : la prise s'arrête à la dernière seconde. Les missions du menu gardent la règle de la V1.
- Une barrière de police s'enfonce : choc, dégâts et vitesse perdue, puis la barrière disparaît. Avant, la fuite au niveau 3 finissait toujours contre elle.
- Conducteur à terre : un passager debout prend le volant et finit le trajet.
- Les balles abîment deux fois moins les voitures (`bulletMult` 0,25) : un fourgon tombait en 7 à 9 s au niveau 3.
- Le pilote automatique évite les passages étroits, quitte à faire un détour. Les hommes sans ordre s'écartent seuls d'une voiture en feu.
- Police niveau 3 ouverte (`maxLevel` 3).
- Fourgon blindé : une voiture en travers compte comme barrage même décalée de 3,6 m.
- Les hommes d'un événement restent 15 s après le départ de l'équipe.

## V2, équilibrage et passe visuelle
- Le Quai s'ouvre avec « Tenir bon », le Boulevard avec la première rue du Port ; les parties existantes les gardent.
- Six minutes au moins entre deux contre-attaques. Police 3 : 2 tireurs et 2 boucliers.
- Casino allégé (6 hommes et un seul renfort), Parrain à 220 PV, fumée à 75 % de sa vie.
- Le Moulin garde deux guetteurs : un troisième s'entend depuis les Acacias et durcit la première rue. (Remplacé depuis : un seul guetteur, et une garnison plus forte.)
- La durée de tenue d'une rue reste à 20 s partout : les prises sont courtes mais coûtent déjà du sang.
- Un conseil à l'écran attend le calme : il ne s'ouvre ni pendant une action ni pendant une alerte.
- Bijouterie renforcée (2 tireurs, 5 vitrines à fouiller) ; la police y arrive toujours 60 s après l'entrée : partir vite avec plusieurs fouilleurs est une bonne tactique, pas un défaut.
- Parrain : un seul soldat de renfort.
- Au clavier, une voiture bloquée 0,3 s se dégage au pas ou pivote tant que la touche est tenue. Touche relâchée, l'aide s'arrête.
- Bijouterie : 4 postes pour 2 gardes, dont deux au fond, invisibles de la rue ; ils sont là même en partant du relais du Casino. Le compte à rebours additionne l'alarme et le trajet de la patrouille.

## V3, cadrage
- La V2 est gardée sous l'étiquette Git `v2`. La V3 se fait sur la branche `v3`.
- Le document ne fixe pas la durée d'une journée. Choix : 24 minutes réelles par jour de jeu, 16 de nuit et 8 de jour. Une maison cambriolée se repose donc 72 minutes de jeu.
- La V2 est toujours de nuit et Baptiste aime ce style. Le jour de la V3 est une journée couverte et pluvieuse, sombre, avec les mêmes teintes : il sert surtout aux horaires des habitants.
- Le personnage du joueur s'ajoute aux hommes. Une partie V2 garde tous ses hommes, et reçoit en plus ce personnage.
- La sortie en ville de la V2 devient le mode normal : le joueur est dans la ville, seul ou suivi. La planque reste l'écran de gestion.
- L'argent d'une partie V2 devient de l'argent propre : rien n'est perdu et rien n'est soupçonné.
- Le clic gauche attaque et les lettres déplacent : les raccourcis d'ordres de la V2 changent. Les ordres précis restent possibles pendant la pause active.
- Les 6 voitures à vendre reprennent les voitures civiles de la V2, complétées par de nouveaux modèles. Taxi, bus et camion restent dans la circulation.
- 60 images par seconde avec moins de 200 draw calls (150 en V2), comme le demande le document.

## V3, contrats
- Pas de quatrième phase : le personnage en ville est une sortie de la V2 marquée `player`, qui ne finit jamais par un bilan. Les missions du menu restent aux hommes.
- Les missions à distance vivent hors de `mission` et avancent aussi en planque et pendant une mission du menu.
- Le personnage n'est pas un `Man` de la liste : ni salaire, ni loyauté, ni dortoir, et sa mort est l'hôpital.
- Intérieurs joués à la vraie place du bâtiment, dans la même grille, plutôt que sur une carte à part. Les pièces sont du code, seuls les meubles sont des modèles.
- Effraction commence à 1 pour tous, sans tirage, et ne compte pas dans le salaire : les parties V2 gardent les mêmes prix. Elle s'affiche déjà sur les fiches des hommes.
- Touches : C s'accroupit aussi, car Ctrl+W ferme l'onglet sous Windows. En pause active, tous les raccourcis de la V2 reviennent.
- « Chaque semaine » (racket) = 3 jours de jeu, soit 72 minutes.
- Une partie commence à 21 h.
- 4 maisons, 1 boutique, et des logements d'immeubles sont à la fois cambriolables et à vendre. Une maison achetée ne se cambriole plus ; un appartement ne bloque pas le reste de l'immeuble.
- Pas de nouveau bâtiment sauf `villa`, qui remplace deux immeubles du Centre.
- Les jalons de la V3 restent cachés jusqu'à la fin de la vague 3 (`V3_OPEN`).

## V3, le personnage joué (vague 2)
- Dirigé à la main, il vise mieux qu'un homme aux mêmes compétences et encaisse 35 % de moins (`player.json`, `hands`). Avec les seules règles de la V2, un tir bien visé à 8 m sur un ennemi abrité touchait 1 fois sur 10. Les hommes et les ennemis ne changent pas.
- Pistolet, revolver, fusils : un clic tire dès 40 % de l'attente (`quickShot`), avec une chance réduite d'autant, et le réticule s'ouvre. Avant, la moitié des clics rapides ne faisait rien. Au corps à corps, un clic donné trop tôt lance le coup suivant.
- Un coup dans le vide n'alerte et n'effraie personne.
- À terre avec ses hommes : le plus proche vient le relever dès que c'est calme, même sans trousse, à 25 % de vie. Seul : on le voit tomber 2,4 s, puis l'hôpital. L'arme en main est détruite.
- En voiture, il a toujours le volant. Ses hommes montent et descendent avec lui. Suivi simple dans `ai/squad.ts`, à remplacer en vague 3.
- Devant la planque, à pied, E rentre avant de proposer une voiture garée là.
- Ses hommes et les passants s'écartent devant lui (`separate`) : arrêtés dans une porte, ils l'y bloquaient.

## V3, vague 3
- Baptiste a essayé la vague 2 et donné son accord pour la suite. Il n'aime pas le HUD et trouve tout trop gros : refonte d'après la maquette C de Codex (`docs/art/v3/hud/`), les maquettes A et B sont écartées.
- dev-joueur et dev-combat s'ajoutent à la liste de la vague : le masque, l'arrestation et les missions à distance sont dans leurs dossiers.
- En sortie avec le personnage, ses hommes relèvent aussi un compagnon à terre, une fois le calme revenu. Le chef passe en premier.
- Devant un immeuble où le joueur a un logement, E propose son bien avant de crocheter chez les voisins.
- L'hôpital est seulement le lieu du réveil : le document ne prévoit pas de soin payant.
- Sans trousse, un compagnon se relève au calme avec la même part de vie que le chef, au lieu de rester couché. La trousse en rend davantage.
- Les habitants ne peuvent plus être placés dans un meuble : 292 meubles à fouiller au lieu de 299, 16 coffres au lieu de 19.

## V3, vague 4
- Attaque à distance vue sur place : l'effectif d'en face suit la chance annoncée (`remote.json`, `foesPerMan`), sinon la scène contredisait la prévision. Si la rue est prise, les hommes à terre s'en tirent avec une blessure légère.
- Une rue prise ou défendue par une équipe envoyée compte pour les jalons. Sans cela « Chez nous » ne se débloquait jamais.
- La cible d'une équipe se choisit aussi d'un clic sur la grande carte.
- Devant un bien à vendre, E propose d'abord de crocheter, puis la fiche du bien. Devant un bien à soi, le bien passe en premier.
- Pendant l'observation, une étiquette au-dessus de la maison dit ce qu'on sait. L'icône d'appel d'un habitant se voit à travers les murs à moins de 20 m : sinon la police arrivait sans explication.
- Le rythme de la ville est dans `city.json`.

## V3, vague 5
- Un civil qui se bat s'arrête après 3 ou 4 coups si le chef ne se défend pas. Le document ne prévoyait pas de fin de bagarre. Viser ou suivre compte comme se défendre.
- On peut fuir par la fenêtre même entré par la porte. Aucun habitant ni policier n'y passe.
- Un garde somme 5 s un chef sans arme, puis frappe, puis tire. S'il est armé, rien ne change.
- Garnison et renforts sortent hors de vue, à plus de 21 m de l'équipe.
- Aucune voiture ne blesse un chef qui se rend, et le gang cesse le feu tant qu'il se rend.
- La rue des Acacias reste facile avec deux hommes (94 % en simulation, 70 % visés) : c'est la première rue, et la durcir durcissait aussi les missions du menu. Le Moulin prend le relais (16 % seul, 70 % à trois hommes).
- Gains de fin de partie : 29 % d'écart entre activités au lieu de 25 % visés, accepté.
- Hors combat, « Prendre » passe avant « Sortir par la fenêtre » devant un meuble ouvert. 8 meubles sur 292, collés à une fenêtre, se fouillent par T.
- La taille d'interface « grande » peut dépasser 5 % de l'écran : c'est le choix du joueur.
- Laissé : voitures parfois bloquées derrière une épave en balade V2 (défaut ancien), prix de l'avocat fixe quel que soit le rang, commerçant immobile pendant une menace, calcul de la part sale au retour d'absence fait par l'interface.

## V3, corrections après l'accord de Baptiste
- Quand le chef tombe, plus aucun de ses hommes ne meurt : le compte à rebours de ceux qui sont à terre s'arrête, et reprend s'il est relevé. Un mort d'avant sa chute reste mort, et le chef ne compte plus comme un allié mort dans la loyauté. Abandon par un chef debout, arrestation, balade V2, missions du menu et à distance : inchangés.
- Le coupable d'un meurtre de civil est noté au moment du coup (camp compris) : il peut quitter la carte ensuite. Un corps dû à la police, au gang ou à un civil ne coûte rien au joueur ; un corps sans coupable connu garde sa règle (+25 de recherche).

## V4, cadrage
- La V3 est gardée sous l'étiquette Git `v3`, du même nom que sa branche : écrire `refs/tags/v3` ou `refs/heads/v3` pour les distinguer. La V4 se fait sur la branche `v4`.
- V3 jugée jouable sur la partie de référence jouée en fin de V3 (ZQSD, cambriolage, blanchiment, bien acheté, équipe envoyée) et sur `npm run check`, relancé au départ de la V4.
- Durées : celles qui suivent un crime sont en secondes de `time.now`, donc en minutes réelles de partie, pause exclue (décision de Baptiste, partie 2 bis). Sans témoin, un corps est trouvé en 3 à 9 minutes, et la police force la porte à 9 minutes. « Quelques jours » (scellés, fleurs, deuil) = 5 à 10 minutes. Le jour de 24 minutes, les horaires des habitants et les règles de la V3 en jours (maison qui se repose, racket) ne changent pas.
- La mini-carte passe en bas à gauche, à 220 px. La vie, l'arme et l'argent, qui y étaient, se déplacent. La limite de 5 % de l'écran pour l'affichage en ville passe à 7 %, dont 4 % pour la mini-carte : le document fixe sa taille, et elle se masque et se réduit.
- Le clic droit sur la carte faisait marcher le personnage tout seul. Il pose maintenant une destination ; Maj + clic droit garde l'ancien déplacement automatique.
- La couleur d'accent est réservée à la flèche du joueur sur les cartes. Les commerces, biens et services prennent une autre teinte.
- `src/ui/map.tsx` devient `src/ui/map/`, retiré à `dev-ui`. Les alertes de ville (`News`) et la jauge de réputation, qui y étaient rangées, reviennent à `dev-ui`.
- `blender-ville` n'a pas de travail en V4 : pas de nouveau bâtiment, commissariat, tribunal et prison sont des intérieurs.

## V4, contrats

### Lieux publics
- Commissariat, tribunal et prison se jouent dans la grille, à leur vraie place, comme les maisons de la V3. Pas de deuxième carte. Leurs données sont `map.civics`, séparées de `map.homes` : aucune ne se cambriole.
- Commissariat dans l'immeuble `facade_1`, tribunal au pied de la tour `tour_a_0`, tous deux boulevard Lumière, avec leur porte à 4 m du milieu de la façade. L'immeuble garde ses logements : une seule grille y est ouverte à la fois.
- Prison sur le bassin du port, face au Quai des Brumes. Ces cases sont de l'eau, donc déjà infranchissables : rien ne change pour la V3, et aucun bâtiment n'est à modéliser.
- Commissariat et tribunal sont des scènes courtes, où la simulation attend un choix. La prison se joue librement. Pendant ces scènes, ni foule, ni circulation, ni police de rue ; les équipes envoyées continuent.

### Trois sortes d'habitants
- **400 habitants** (`npc/people/`) : nom, logement, métier, liens et journée sont calculés depuis une graine et l'heure, jamais sauvegardés. L'état ne garde que ce qui a changé : souvenirs, avis, mort, deuil. Quatre habitants mis à jour par pas.
- **Les 65 de la V3** (`npc/residents.ts`) en font partie, avec les mêmes identifiants : souvenirs et maisons des parties V3 restent valables.
- **La foule anonyme** (`crowd/`) complète le décor. Un habitant dehors et proche y prend la place d'un passant (`Walker.personId`), qui devient une unité seulement si on l'approche. Plafonds : 120 dans la scène, 30 unités comme en V3.

### Recherche immédiate et enquête
- La jauge de recherche punit ce qui est vu ou entendu sur le moment. L'enquête travaille plus tard, sur des indices. Un crime = un seul dossier.
- Un crime qui a déjà fait monter la jauge (`heatPaid`) ne la fait plus jamais monter. Un corps qui a un dossier et qu'on trouve plus tard n'ajoute rien à la jauge : il appelle les secours et ouvre l'enquête. L'enquête ne fait jamais monter la jauge.
- Arrêté sans dossier : choix de la V3, avocat ou peine. Arrêté avec un dossier : procès à la place, jamais les deux. Le jugement ferme ensemble tous les dossiers jugés, qui ne reviennent jamais.
- Aucune amende ne porte la perte au-delà de 20 % de la fortune totale ; l'argent sale porté, lui, est toujours saisi en entier (voir « Téléphone, vague 4 ») (`economy.fortuneOf` : argent propre, sale, sur lui, et prix payé des biens).

### Prestige
- **Gardé :** 2 hommes avec leur niveau, 1 objet, les points de réputation, les améliorations achetées, le nombre de villes quittées.
- **Perdu :** argent, biens, voitures, rues, business, planque, stocks, dossiers, contrats, relations, jalons et statistiques de la ville. Tout repart comme une partie neuve, plus dure de 20 % par ville quittée, 100 % au plus.
- Condition de départ : 3 quartiers contrôlés et les 20 biens de la carte (10 au départ ; relevé à l'équilibrage, car le prestige arrivait dès 7 à 11 h au lieu des 40 h visées). C'est un choix du joueur, jamais imposé.

### Jour, nuit et météo
- Le jour couvert et sombre de la V3 est remplacé par un vrai cycle : aube, journée, crépuscule, nuit. La nuit garde son style. Les missions du menu gardent leurs règles.
- Trois temps de plus : dégagé, nuages, orage. Ils ne sont pas tirés tant que la V4 est fermée. Température et sol mouillé : `city.skyOf`.

### Ouverture
- `V4_OPEN` (`src/core/query.ts`) est resté à `false` jusqu'à la vague 3. Il est à `true` depuis, et l'adresse `/?v4` n'existe plus.
- Une partie V3 garde toute la carte connue. Seule une partie neuve commence avec des quartiers à découvrir.
- Un squat de la V3 devient un squat « aménagé » : mêmes effets, aucun travail à refaire.
- Contrats ouverts après 3 cambriolages, sans jalon à demander : le premier doit arriver vers 30 minutes.
- `src/core/combat/` n'a pas d'agent en V4 : rien n'y est prévu, `integrateur` seul y corrige un défaut.

## V4, vague 2 : la carte
- À pied, traverser une petite rue hors passage piéton est permis avec un surcoût : en Banlieue les passages sont rares et le détour était absurde (85 m au lieu de 34).
- Sur la grande carte, un clic ouvre la fiche du lieu, le clic droit trace l'itinéraire. Près de la planque, la carte centrée sur le joueur est à moitié vide : c'est la règle du document.
- « Rez-de-chaussée » partout : les données n'ont pas d'étages.
- Tour B : la porte de cambriolage reste au milieu de la façade, la déplacer changerait les plans sauvegardés. Pour l'avocat, marqueur, porte et touche E coïncident.
- Laissé : le trajet à pied ignore les voitures garées.

## V4, vague 3 : ouverture
- L'épicerie est une épicerie de nuit, ouverte de 9 h à 3 h. Une partie commence à 21 h : le premier braquage conseillé se fait tout de suite.
- Un véhicule de secours bloqué sous les yeux du joueur ne disparaît que hors de sa vue. Depuis la vague 4 il manœuvre pour se dégager.
- L'enterrement se tient au bord de la place du Marché. Le milieu est gardé par le gang, qui tirait sur un visiteur venu armé.
- Rendre un contrat passe en touche E quand on le peut. Trahir le commanditaire ne se fait que par T, pour éviter l'accident.
- Contrat « discret » : les hommes du joueur comptent comme des témoins. L'interface dit de venir seul (G les laisse sur place).
- L'alerte de vengeance tient sur une ligne, pour que l'interface reste sous 7 % de l'écran.
- Une fenêtre qui attend une réponse (procès, arrestation) se rouvre si Chrome la ferme : au deuxième Échap, il passait outre le refus et la partie restait bloquée.

## V4, vague 4
- **Garde à vue** : une arrestation avec un dossier passe par le commissariat. L'inspecteur pose les dossiers, et c'est là qu'on choisit son avocat : le choix était déjà demandé, donc aucun clic de plus. Le tribunal suit. Une arrestation sans dossier garde l'écran de la V3.
- **Pris sur place** : se faire arrêter à moins de 14 m d'un crime qu'on a commis fait relever tous ses indices aussitôt et le fait juger avec le reste. Avant, on pouvait être arrêté sur le corps et relâché sans un mot sur le meurtre.
- **Agents d'une scène** : ils laissent passer un homme qui n'a rien à voir avec l'affaire. Revenu armé sur le lieu de son propre crime, à moins de 9 m et en vue, il est sommé puis interpellé après cinq secondes. Recherché, il l'est tout de suite, jusqu'à 14 m. Un joueur simulé qui garde son arme à la main à côté d'eux perd un quart du gain des contrats ; s'il la range, rien.
- **Secours et tirs** : l'ambulance attend 12 s de calme à l'écart. Une balle perdue sur un secouriste ne compte pas, un tir visé compte comme une attaque.
- **Véhicules de secours** : ils reculent et contournent. Sur 20 bouchons construits exprès, 5 restaient coincés, il en reste 1, contre un mur. Laissé : il finit par partir hors de vue.
- **Contrats** : un contrat réussi fait venir l'offre suivante après 90 à 140 s, si rien d'autre n'est proposé. Un contrat raté garde l'attente longue.
- **Acacias** : la garnison ne grossit que si l'on vient à plusieurs (`crowded` dans `streets.json`). Seul, rien ne change.
- **Mini-carte** : sa taille suit aussi la hauteur de l'écran.
- **Nuit** : la boutique et le receleur de la Banlieue restent ouverts jour et nuit. Le concessionnaire ferme et le dit.
- Un corps tombe toujours du côté libre, pas à travers un mur.
- Fiche d'un contrat : les rues des habitudes sont celles de la carte. Avant, elle nommait la rue du gang la plus proche, parfois fausse.
- Vengeance annoncée pendant qu'on est à la planque : l'attaque attend la prochaine sortie, et la fenêtre le dit.

## V4, vague 5
- **Sommation sur mandat** : des agents venus avec un mandat trouvent le joueur armé. Ils le tiennent en joue et lui laissent 8 secondes. S'il se rend (K) ou range son arme, il est arrêté sans un tir. S'il tire, ils répondent.
- **Rester sur le lieu de son crime** : les agents arrêtent aussi le joueur s'il porte des vêtements tachés, ou s'il est encore chez sa victime. Avant, seule une arme en main comptait : on pouvait rester dans la pièce sans que personne ne réagisse. Propre et sans arme dans la rue, il n'est pas inquiété.
- **Perquisition** : ce que la police saisit disparaît vraiment. Le corps caché quitte les lieux, les objets volés quittent le stock.
- **Repère d'un contrat** : la destination porte le nom de la cible ou du commanditaire, plus celui du carrefour voisin.
- **Contrats** : trois contrats écrits passent en Banlieue et trois commanditaires attendent au bord de leur quartier, car les patrouilles ennemies arrêtaient trop souvent le joueur du début en chemin.
- **Dossiers** : un témoin, l'arme et le corps suffisent maintenant pour un mandat. Avant, le dossier n'arrivait presque jamais au bout.

## V4, ce qui a été simplifié ou laissé (pour le bilan)

### Cibles non atteintes
- Contrats du début : ils rapportent 30 % de moins que le cambriolage pour un joueur qui garde son argent sur lui (25 % voulus). S'il rentre le déposer dès 1 000 $, ils rapportent 11 % de plus.
- Première affaire suivie par la police : vers 40 à 50 minutes, au lieu d'une heure.
- Prestige : possible en 22 à 29 heures, au lieu de 40. Il faut déjà les 20 biens de la carte ; aller plus loin demande une condition de plus ou une ville plus grande.

### Simplifié
- Commissariat et tribunal sont des scènes courtes à choix, sans déplacement libre. La prison se joue librement.
- Commissariat, tribunal et prison n'ont pas de nouveau bâtiment dehors, seulement leur intérieur. La prison est sur le bassin du port.
- Les 400 habitants sont calculés, pas tous présents en même temps : 120 personnes au plus dans la rue, 30 détaillées. Quand il n'y a plus de place pour une voiture de police, les agents arrivent à pied.
- Les intérieurs n'ont qu'un étage.
- Durées après un crime : en minutes de jeu réelles. « Quelques jours » de scellés ou de deuil font 5 à 10 minutes.

### Laissé
- L'arme relevée comme indice pendant une perquisition reste utilisable par le joueur. Seul le dossier avance.
- Deux crimes au même endroit et au même moment : les agents déjà sur place pour le premier ne traitent pas le second. L'enquête du second démarre plus tard, sans leur visite.
- La nuit, la cible d'un contrat peut être chez elle, dans une autre rue que le repère. Il faut attendre une dizaine de secondes au repère pour connaître ses heures.
- Le trajet à pied ignore les voitures garées.
- Un véhicule de secours peut rester coincé contre un mur (1 cas sur 20 bouchons construits exprès). Il part quand on ne le voit plus.
- L'épicerie reste conseillée comme premier coup tant qu'elle n'a pas été faite, même tard dans la partie.

## Téléphone, cadrage
- Branche `telephone`, partie du tag `avant-telephone` (fin de la V4).
- Les neuf systèmes demandés existent : missions d'équipe, receleurs, immobilier, voitures, enquêtes, contrats, prison, rumeurs, itinéraires.
- **Absents du jeu, donc absents du téléphone** : prêts et virements bancaires, faux papiers, conquêtes, famille du joueur, billard. Aucun bouton ne les montre.
- **Touche P** : le téléphone. En pause active, P servait à l'ordre « Monter » : cet ordre change de touche.
- Les amis, les relations et les conversations n'existaient pas : ils font partie du téléphone lui-même.

## Téléphone, contrats
- **Interrupteur** : `PHONE_OPEN` à faux, `/?tel` pour essayer. Fermé, la V4 se joue à l'identique.
- **Une commande portée par un choix est une commande ordinaire.** Mêmes contrôles, même prix, mêmes refus. Le téléphone ne donne aucun droit.
- **Un rendez-vous remplace seulement « être devant le comptoir ».** Le système rejoue sa propre règle à l'instant de l'échange, donc le prix peut avoir bougé depuis l'annonce.
- **Celui qui vient est une vraie unité dès le départ.** Aucun trajet simulé à part : sa place, ses dangers et ses retards sont réels.
- Pendant une venue, l'homme n'obéit pas aux ordres d'équipe. Rentrer à la planque ne l'attend pas : il rentre aussi.
- **Une relation, une seule source** : la loyauté pour un homme, l'opinion pour un habitant. Le téléphone ne garde que celles qui n'existaient pas.
- **Les contacts survivent au téléphone, pas les messages.** Jeté ou saisi, il emporte conversations et photos.
- Au jetable : ni répertoire, ni conversations, ni applications.
- Une partie d'avant reçoit ses hommes et les services débloqués dont elle connaît l'adresse. Une partie neuve n'a que ses hommes.
- Une ville neuve (prestige) donne un répertoire neuf.
- **Touches** : P pour le téléphone, Y pour « Monter ». Si le joueur avait déjà donné P à autre chose, il la garde et le téléphone attend une touche dans les réglages.
- **Échap** range le téléphone avant tout, même avant un dialogue ouvert par-dessus.
- **Place** : en bas à droite, 300 px. Les alertes de rue glissent à sa gauche tant qu'il est sorti.
- Une photo garde ce qu'elle montre, pas une image. L'interface la dessine.
- Famille, conquêtes, billard, prêts, virements et faux papiers n'ont ni type, ni commande.

## Téléphone, vague 2

- **À l'arrivée, l'homme rejoint l'équipe, il ne reçoit pas un ordre du joueur** (`joinSquad`). Avec un ordre « attendre », il restait sur place.
- **Une attaque en route s'annonce après 2 s**, les autres retards après 8 s. Au bout de 8 s, l'attaque était déjà finie.
- **Le temps d'arrivée est toujours écrit**, à tous les zooms. Sur la mini-carte, il se pose dessous, à côté ou dessus, jamais sur un autre repère.
- **Échap** : un appui range le téléphone, le suivant ferme la fenêtre ouverte par-dessus.
- **Alertes** : à gauche du téléphone sorti, au-dessus de lui rangé. En pause, la barre d'ordres se centre entre la mini-carte et le téléphone, sur deux rangs en grande police.
- **Appel déjà rangé** : il reste muet après un rechargement.
- **Pic de 16 ms en simulation** : il vient des conducteurs effrayés par un tir (code V4), pas du chemin. Chemin à pied 2,4 ms au pire, route 3,8 ms. Rien n'a été borné.
- **Non vu** : la cause « circulation » d'un retard. Une voiture bloquée s'affiche « bloqué ».

## Police : coupable inconnu

Règle : si personne ne t'a vu commettre un crime, la police ne sait pas que c'est toi.

- **Voir** : un passant, un habitant ou un policier, à 22 m au plus (moins par mauvais temps), sans mur entre lui et celui qui agit. La victime, celui qu'on vise et les gangs ne comptent pas. Une victime qui survit, si.
- **Recherche** : en ville, tirs, morts, accidents, explosions et vols de voiture ne la font monter que si quelqu'un les a vus. Alarmes, gérants braqués et secours attaqués : inchangés. Un conducteur chassé de sa voiture l'a vu.
- **Entendu, pas vu** : la police va voir le lieu, sans recherche. Elle ne s'en prend au joueur que s'il se trahit sur place : arme en main, vêtements tachés, encore dans la maison.
- **Dossier** : tout indice le fait avancer, seul un indice relevé qui mène au joueur le nomme. Le jeu en garde la raison (`memo.lien_<indice>`, `memo.nomme`). Sans nom : ni mandat, ni procès, et l'affaire finit classée, coupable inconnu.
- **Ce qui le nomme** : témoin qui a vu son visage, arrestation sur place, arme du crime trouvée sur lui ou chez lui, arme déjà reliée à lui, voiture recherchée où on l'arrête, objet volé revendu, vêtements tachés remarqués, geste vu devant la porte, action ratée sur un dossier.
- **Cagoule** : le crime est vu, la recherche monte, le dossier reste sans nom.
- **Vêtements tachés** : un agent les remarque à 12 m, un passant à 6 m une fois sur sept environ. Avant cela, la police n'en sait rien.
- **Témoins** : en arrivant, la police interroge ceux qui ont vu. Un sur quatre parle, un policier toujours. Un voisin qu'on ne voit pas, derrière sa fenêtre, peut lancer une rumeur : elle fait avancer le dossier sans donner de nom si personne d'autre n'était là.
- **Actions** : sans nom au dossier, corrompre l'inspecteur est refusé. Faire accuser un rival peut le faire condamner ; raté, le nom du joueur entre au dossier, et l'interface le dit avant.
- **Anciennes parties** : un dossier où rien ne menait au joueur perd son nom au chargement. Un mandat déjà signé reste.
- **Missions du menu et missions à distance** : elles gardent leur recherche d'avant.

## Retours de Baptiste pendant la vague 3 du téléphone
- **Tirer dans la rue** : un coup de feu se remarque à 45 m (22 m pour le reste) et fait venir une patrouille à lui seul. Un agent qui voit tirer crie, puis tire vers 3 s si l'arme reste en main. Cela remplace la portée unique de 22 m de « Police : coupable inconnu ».
- **Réponse selon la gravité** (`response` dans `crime.json`) : cambriolage ou vol, une voiture et deux agents pendant 45 s, sans ruban, inspecteur, technique ni scellés ; braquage et agression, un inspecteur en plus ; incendie, un ruban ; meurtre et enlèvement, tout le dispositif.
- **Entendu, pas vu** : arrêté seulement s'il reste sur place arme en main. C'est la règle, pas un défaut.
- **Visiteurs du téléphone** : amis, livreurs et acheteurs ne témoignent jamais contre le joueur.
- **Menacer un habitant** : 1 à 2 s de surprise avant qu'il réagisse. Visé, il se fige ou non selon son caractère. E propose alors les demandes avant la fouille.
- **Garage** : deux voitures dans la planque, deux dans l'allée, la cinquième n'est pas dessinée. Les biens « garage » n'ont pas d'intérieur : leurs voitures sont autour. Une voiture rangée ne se traverse pas.

## Téléphone, vague 4
- **Ouvert** : `PHONE_OPEN` à vrai. `/?tel` est accepté et ne change rien.
- **Un homme appelé ne bloque plus rien** : on rentre sans lui, on le renvoie au téléphone ou par l'ordre « repli ». S'il gêne un contrat discret, la raison le dit (`equipe_trop_pres`).
- **Patrouilles** : après un recentrage, elles fouillent la zone affichée à l'écran.
- **Circulation** : un piéton de l'équipe ou un visiteur placé devant une voiture n'est plus renversé sans raison. La mort d'un visiteur sur 54 n'a jamais été reproduite, environ 500 trajets : la cause reste inconnue.
- **Fourgon de la villa 19** : non corrigé. Interdire tout chevauchement ferme 18 cases et bouche une porte.
- **Pointes de calcul** : mettre une scène d'appel en place coûte 0,3 à 0,6 ms, rien à borner. Les vraies pointes venaient du trajet d'une voiture qu'on conduit à travers la ville (`traffic/plan.ts`) : la place autour d'un point y était recalculée une dizaine de fois. Gardée en mémoire, même résultat : 39 ms au pire avant, 20 après.
- **Touche E et voitures** : si une voiture vient de prendre la touche depuis moins d'un tiers de seconde, E fait encore l'action lue juste avant. Devant une maison à observer, voler la voiture garée passe en T.
- **Rencontrer un ami, conclure un rendez-vous** passent devant le comptoir et la porte d'à côté.
- **Prix dits avant de choisir** dans les réponses aux événements : témoin, menace, proches.
- **Vente** : sans receleur connu, la planque et l'appareil photo disent d'aller en voir un. Le vendeur se tenait à 3,4 m pour une portée de 3 m : portée à 4,5 m.
- **Piège** : il s'annonce maintenant à l'écran. Celui de la police donne 32 de recherche au lieu du minimum : avant, elle retombait à zéro avant l'arrivée de la patrouille.
- **À terre**, le joueur voit encore autour de lui : les policiers ne disparaissent plus de l'écran.
- La liste complète des défauts connus est dans `docs/BUGS.md`.
- **Arrestation avec procès** (remplace la limite à la saisie) : l'argent sale porté est perdu en entier, comme sans procès. La règle des 20 % ne borne plus que l'amende : la saisie y compte, et si elle suffit, l'amende est nulle.

## Avant la passe de réparation (25 décembre 2026)
Baptiste a listé 18 sujets « à ne pas réparer » (partie D de sa liste). Sept avaient déjà changé juste avant. Sa décision : **on les garde**.
- Le bouclier se trouve, rarement, dans le butin du Port et du Centre.
- Le repérage dit quand une maison est souvent vide.
- Photographier la cible d'un contrat donne ses heures et ses gardes.
- Menacer un rival le fait reculer 5 minutes si le clan tient plus de rues que lui.
- La vente en ligne paie 15 % de plus.
- Marco garde le volant 10 minutes.
- La saisie d'argent arrive à qui dépasse longtemps la limite de blanchiment.

À remettre comme Baptiste l'a écrit pendant les réparations : le grand sac n'a aucun effet, on retire la phrase (C3) ; une escorte accepte les rues de gang avec leur difficulté, seules les rues verrouillées sont exclues (B16).

## Travail sans validation (27 décembre 2026)

Baptiste a demandé d'aller jusqu'au bout des réparations, de la grande ville et d'« Une vraie vie » sans attendre ses essais ni son accord. Les choix faits à sa place sont dans `docs/SUITE.md`. Aucun déploiement sans sa demande.

- **Réserve (A10)** : elle est à la planque de départ. La police fouille le lieu du joueur le plus proche du crime.
- **Voiture de police (B31)** : elle peut encore renverser le joueur qui vient de tirer.
- **Grande ville** : aucun message supprimé, aucun bâtiment rétréci, aucun habitant actuel ne perd un proche, un travail ou une adresse.

### Grande ville, vague 1 : assemblage
- **Semer la police** : à pied, au niveau 3, la fuite était tombée de 58 à 38 %. La recherche baisse maintenant 1,15 fois plus vite à pied (`footDecayMult`), 1,05 fois au volant (`unseenDecayMult`, 2 avant la vague). Tout revient à moins de 10 points d'avant.
- **Abris** : trois bancs rapprochés des zones à prendre, deux au boulevard Lumière et un rue du Moulin. Aucun objet ajouté ni retiré.
- **Arbres au volant** : la coupe d'un arbre abaissé ne touche plus ce qui est posé sous son feuillage.
- **Piste d'essai** : `?piste` en développement seulement, partie en mémoire. La vraie sauvegarde n'est ni lue ni écrite.

### Grande ville, vague 1 : choix de fin
- **Réglages de départ** : Nerveux (0,22 choc de mur par 500 m, contre 0,47 en Souple et 0,56 en Arcade), direction Volant, caméra Fixe. Les autres restent dans le menu.
- **Ronds pavés** : 4 au lieu d'un par carrefour, à la demande de Baptiste.
- **Arbres au volant** : seul celui qui cache la voiture ou ses 2 prochaines secondes devient tramé. Jamais coupé.
- **Sol mouillé de jour** : plus aucun reflet de bâtiment ni de voiture. Les reflets restent la nuit.
- **Toits** : beiges quand ils sont abaissés, bleu nuit sinon. Les deux teintes se côtoient ; à unifier avec les nouveaux modèles de toits (vague 4).
- **Restes** : attentes de plus de 40 s aux croisements un peu plus fréquentes qu'avant (105 contre 89).

### Grande ville, vague 2 : fondations
- **Étages tournés avec l'immeuble** : une première version les gardait droits, pour ne pas tourner les personnages ni la souris. Refusé : porte du mauvais côté, étage qui débordait. Maintenant les gens gardent leur vraie place sur la carte ; seuls la petite grille de l'étage et son dessin sont dans le repère de l'immeuble (`ontoMap`, `ontoPlan`).
- **Autour de l'étage visité** : ce qui le cache s'abaisse, comme devant une voiture. Un logement fermé montre son plafond et une porte fermée avec un paillasson.
- **Appartements** : un seul ouvert par palier dans l'immeuble d'essai. On s'y promène, on ne le cambriole pas encore : c'est la vague 5.
- **L'équipe monte ensemble** : les hommes à moins de 9 m, sans ordre en cours, changent d'étage avec le joueur, sans temps de trajet.
- **Personne à pied sur les ponts** : ni trottoir ni passant. Le joueur peut y aller.
- **Chemins de terre** : aucune circulation. On y roule librement.
- **Autoroute d'essai** : 2 × 2 voies, sans voie d'insertion ni dépassement. La Rocade en 2 × 3 s'écrit avec `lanes: [3, 3]`.
- **Panneaux de la Rocade, tunnels, péages, côte** : laissés à la vague 3.
- **Sauvegarde** : la partie reste là où elle était (`localStorage`), car l'écriture y est finie quand la page se ferme. Ses copies de sécurité vont dans IndexedDB, et la partie elle-même si la place manque. La partie d'avant la mise à jour est gardée telle quelle à côté.
- **Quartier d'essai** : il reste dans le jeu jusqu'à la vague 3, qui le remplace par les vrais quartiers. Ses identifiants commencent par `essai_`.

### Grande ville, vague 3 : la ville vide
- **Échangeurs** : 7 en losange, gardés. À l'ouest la Rocade passe en pont au-dessus d'un rond-point ; au sud-ouest elle finit au sol, au rond-point des Fonderies ; à l'est, une seule courbe sans échangeur en feuille.
- **Écarts entre échangeurs** : 62 à 159 m, sous les 150 m souhaités. La boucle est trop courte pour 7 sorties espacées. Mesuré : aucun contresens, aucune voiture bloquée.
- **Ancienne ville** : bâtiments reculés un par un (`reculs.json`), rues redessinées en courbes. Les rues est-ouest restent à peu près parallèles.
- **Quartier d'essai** : sorti de la ville jouée. Les outils le lisent dans `tools/quartiers/essai.json`.
- **Bâti volontairement léger** : 1 à 7 % du sol selon le quartier, 17 % dans la Vieille Ville. Les plafonds (20 à 45 %) laissent la place aux vrais immeubles de la vague 4.
- **Volumes gris** (`bloc_*`) : sans porte (`blind`). Pour en remplacer un, garder son `id` et changer `asset`.
- **Croisements en courbe** : bords et voies suivent la vraie courbe des rues (`lines/knots.ts`, `lines/lanes.ts`). Avant, une voie pouvait couper le trottoir.
- **Péages** : fermés et solides. **Tunnels** : murs solides, chaussée libre, car la circulation en sort.
- **Prises de rue** : à 400 essais, 8 rues sur 9 à moins de 10 points de la vague 2. Le Boulevard était plus dur, 23 % contre 34 % : un seul poste ennemi déplacé de 7 m, (163 ; 6) vers (170 ; 6), le ramène à 36 %.
- **Rue des Acacias** : tombée de 40 % à 22 % par petites baisses, vue seulement en comparant au tout début. Corrigée en vague 4 : 40,5 % (400 essais). Toute mesure de prise se compare aux chiffres de départ : Acacias 40, Moulin 88, Gare 39, Brumes 82, Docks 67, Conteneurs 54, Lumière 37, Marché 70, Casino 46.
- **Panneau des tunnels** : « Accès réservé » au lieu de « Fermé », car la barrière est levée et la circulation y passe. Les péages disent toujours « Fermé ».
- **Grand Môle** : un sentier (`paths` de `src/data/nav.json`) guide les trajets à pied, qui coupaient le bassin tout droit.

### Grande ville, vague 4 : les quartiers
- **Validation** : Baptiste a demandé d'aller au bout sans attendre. Aucune pause pour la visite : photos envoyées au fur et à mesure.
- **Modèles** : 249 nouveaux, un fichier de données et une recette Blender par quartier, réunis par `node tools/blender/quartier.mjs --fusion`. Plus aucun volume gris. Les anciens `bloc_` restent seulement dans les `id`, pour les sauvegardes.
- **Poids** : quelques quartiers dépassent les 400 Ko visés (Vieille Ville 799, Affaires 559, Corniche 479). Accepté : les modèles se chargent par quartier.
- **Bâti léger, voulu** : 10 à 15 % du sol presque partout, 26 % dans la Vieille Ville, 1 à 4 % autour de la ville. C'est la demande « il faut que ça respire ».
- **Bâtiments répétés** : l'immeuble des Lilas sert 7 fois, un commerce des Affaires 5 fois, l'atelier des Fonderies 4 fois en 2 couleurs. À varier si ça se remarque.
- **Maisons abandonnées** : cinq au lieu d'une ou deux, gardées pour « Une vraie vie ».
- **Voiture contre un mur** : la forme de choc reste à 90 % de la voiture dessinée, comme demandé (« si je crois passer, je passe »). La carrosserie dessinée peut donc mordre jusqu'à 0,40 m, pour un camion ou un bus.
- **Murs en biais** : 43 cases percées bouchées, couverture recalculée avec les deux murs d'une jointure.
- **Recalage des sauvegardes** : toute personne, caisse ou voiture prise sous un nouveau bâtiment est reposée sur une place libre, reliée et assez large. Essai `dessous` de `check-save`.
- **Conteneurs** : la rue se prend à 68 % contre 54 % au départ (62 % avant cette vague). Laissé à `equilibrage`, vague 7.

### Grande ville, vague 5 : les bâtiments (en cours)
- **Premier immeuble** : `corniche_bloc_immeuble_1`, puis les 14 autres après essai.
- **Étage dessiné au sol** : un étage remplace le bâtiment à sa place, un seul à la fois.
- **Homme en ordre « tenir »** : il garde son étage quand le joueur monte, et revient quand on le rappelle.
- **Touche E près d'un habitant paisible** : jamais de menace par défaut, elle est sous T.
- **Sortie de l'immeuble** : les poursuivants restés dedans mettent 6 à 10 s à comprendre, sauf s'ils voient le joueur.
- **La Galerie** : 52 x 32 m et non 60 x 40, au nord des Terrasses. La taille prévue ne tenait nulle part sans effacer un parc.
- **Hôpital du nord** : il remplace le modèle d'un immeuble de bureaux des Affaires, au même endroit et sous le même identifiant.
- **Port de commerce** : au Quai au Charbon des Fonderies. La face sud du Grand Môle reste libre pour le cargo de l'histoire.
- **Coffre de la banque** : fermé pour l'instant, c'est un gros coup de la vague 6.
- **Policier à l'étage** : il monte 65 s après l'appel, ne voit pas à travers les murs, s'annonce, puis somme avant de tirer.
- **« L'ascenseur monte »** : l'annonce ne dit pas qui monte, sauf si le joueur a vu ou entendu la police. Un voisin et un policier s'annoncent de la même façon.
- **Revente d'une voiture** : jamais plus que le prix payé, et la part payée en argent sale revient en argent sale. Avant, acheter puis revendre blanchissait gratuitement.
- **Essai et vol au Salon** : garder une voiture d'essai ou voler une exposée ferme les essais et les vols pendant 3 jours de jeu (`weekDays`).
- **Rendez-vous par téléphone** : ils se tiennent dans un vrai lieu ouvert, dont le joueur n'est pas banni. Si le lieu ferme, c'est annulé sans faute.
- **Rencontrer un commanditaire** : avec un contrat en cours, cela renseigne sur la cible autant qu'une photo.
- **Bijoux, parfums et fleurs de la Galerie** : rien à acheter pour l'instant, seulement à voler. Les cadeaux à offrir viendront avec la vie des habitants (vague 6).
- **Voiture détruite pendant un essai** : ce n'est pas un vol. Le joueur paie, 5 000 $ au plus. S'il n'a pas assez, il donne tout et n'a plus d'essai avant 3 jours de jeu (`weekDays`).
- **Employé menacé d'une arme** : il décide une seule fois. Il cède environ 6 fois sur 10 selon son caractère, sinon il fuit ou appelle, sans se battre. Insister n'y change rien.
- **Podiums du Salon** : fixes, sans plateau tournant.

## Grande ville, vague 6 : choix faits avant de commencer (28/12)
Plan complet : `docs/grande-carte/ETAT-VIE.md`. Baptiste a demandé d'aller jusqu'au bout sans attendre son accord : les huit avis de l'architecte sont retenus.
- **100 lieux à cambrioler** : les 17 boutiques des nouveaux lieux comptent. 40 + 17 + 43 maisons à ouvrir.
- **Habitants** : les nouveaux viennent après les 535 actuels, qui gardent leur identité et leurs proches.
- **Quartier contrôlé** : son chef est battu, comme aujourd'hui. Tenir ses trois rues sert seulement à espacer les attaques de 30 minutes.
- **Relais des 18 rues** : des bâtiments déjà posés, aucun modèle neuf.
- **Vente aux enchères** : au marché couvert de la Vieille Ville, le soir.
- **Gangs** : d'abord les modèles existants à leurs couleurs, puis 3 tenues et le Doyen.
- **Quitter la ville** : une ancienne partie qui en avait le droit le garde, par une marque dans la sauvegarde.
- **Ordre** : les Terrasses et les Ferrailleurs d'abord, joués par `integrateur` à la place de Baptiste, puis les cinq autres quartiers. Ce que Baptiste doit juger va dans `docs/A-ESSAYER.md`.
- **Rues neuves sans business à ouvrir** (28/12) : les 18 rues des nouveaux quartiers n'ont pas de local. Elles rapportent par leur revenu, leurs commerces et leur relais. À revoir en vague 7 si tenir ces rues paraît vide.
- **Un commerce qui paie continue même si sa rue est perdue** (28/12) : l'accord est passé avec le commerçant, pas avec la rue, comme pour les 7 anciens. Il s'arrête s'il est rompu.
- **Menacer un commerçant passe sous T** (28/12) : la touche E ne menace jamais toute seule. Seule exception, gardée : viser quelqu'un puis appuyer sur E.
- **Renforts des Marquis** (28/12) : la voiture part dès l'alerte, pas à la moitié du combat, et arrive 15 à 30 s après. Sinon la prise est souvent finie avant elle. Un son et un message l'annoncent.
- **Police aux Lilas** : elle n'entre pas dans une maison en nappe, elle attend devant la porte et sous la fenêtre, puis repart quand le calme revient.
- **Secours attaqués** (29/12) : la sanction tombe seulement si le joueur vise, frappe ou percute deux fois un secouriste, un technicien, l'inspecteur ou leur voiture. Un premier choc en voiture passe pour un accident. Rien pour une balle perdue, une explosion, le gang ou la police.
- **Voler un véhicule passe sous T** (29/12), toujours, d'un seul appui. Reprendre sa voiture ou celle d'un de ses hommes reste sur E.
- **Le taxi connaît la ville** (29/12) : les lieux publics sont proposés dès le début, sans rien faire découvrir. Gangs, maisons et coups restent cachés.
- **Défendre la rue passe sur E** (29/12) dans une rue annoncée comme attaquée, avant le taxi, les passants et les commerces.
- **Un chef de quartier ne fuit jamais** (29/12) et entre toujours en scène : sa rue ne tombe pas tant qu'il n'est pas à terre. S'il reste inaccessible 60 s, il vient au joueur.
- **Le Cercle manœuvre à moins de 22 m** du joueur (29/12), pour que le contournement se voie. Plus loin, il avance par bonds.
- **Le Doyen et trois tenues de gang** (29/12) : commandés à `blender-personnages` plus tôt que prévu, car le Doyen ne se distinguait pas de ses gardes en vraie partie.
- **Difficulté mesurée avec passants et police** (29/12), comme en jeu. Buts : rue d'un chef 40 à 50 %, le Doyen 25 à 35 %.
- **Rue du Moulin** (29/12) : le but de la V3 compte (65 à 70 % avec une équipe de début), c'est une rue de début de partie.
- **Voiture des Marquis** (29/12) : elle part au premier homme en combat, en prise seulement. En défense, ils viennent à pied. Une deuxième voiture peut venir au deuxième renfort : c'est leur marque. Un message, une flèche et une étiquette l'annoncent.
- **Mouettes et Palmes sans tireur** (29/12) : avec eux, garder ces rues ne réussissait que 34 et 44 fois sur 100.
- **Avenue des Cèdres à 48 %** (29/12) : 2 points sous le but après deux réglages, gardée ainsi.
- **Ordre d'un chef caché** (29/12) : à moins de 24 m, on l'entend au bord de l'écran, direction approximative. Sa position exacte n'est jamais montrée.
- **Voiture reposée au chargement** (29/12) : elle va d'abord là où elle peut tourner, même si c'est un peu plus loin.
- **Nom du jeu : Dock 19** (29/12, choix de Baptiste). Seul le titre affiché change. Sauvegardes, paquet et dossier gardent leur ancien nom, pour ne casser aucune partie.
- **Sans témoin, la police ne sait pas** (29/12, règle de Baptiste) : aux six gros coups, plus de gérant qui voit tout d'office. Le joueur n'est nommé que si un témoin a vu son visage à lui. Un homme sans cagoule est reconnu sous son propre nom. La bijouterie est donc moins risquée si l'on reste discret.
- **Butin des coups** (29/12) : ce qui ne tient pas dans le sac reste sur place, l'œuvre rare passe d'abord. Au train, le butin va dans la camionnette de l'équipe. Achetée, elle ne perd jamais son chargement. Volée, elle reste au moins un jour de jeu.
- **La banque s'ouvre au premier quartier tenu** (29/12) : gardée ainsi. Sans aide, l'équipe de l'essai du jour 1 a perdu en 15 s. À revoir en vague 7.
- **Quitter la ville** (29/12) : 6 quartiers et 30 biens, au lieu de 3 et 20. Un droit déjà gagné reste acquis.
- **`voiture_b` s'appelle « Camionnette »** (29/12), pour ne pas la confondre avec le fourgon blindé.
- **Fuite au niveau suivi à 74,8 %** contre 77,2 % (29/12) : écart accepté, dans le hasard de la mesure.
