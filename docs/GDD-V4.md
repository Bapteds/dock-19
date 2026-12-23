# Document de design V4

Le code fait foi. Précisions prises en cours de route : `docs/DECISIONS.md`, « V4 ».

## 1. La carte, refaite

La règle : **la carte répond à trois questions, dans cet ordre : où suis-je, où vais-je, qu'y a-t-il autour ?**

### Mini-carte, toujours à l'écran
- En bas à gauche, environ 220 px, masquable et redimensionnable.
- Le joueur est une **flèche au centre**, de la couleur d'accent, avec un contour clair. Elle montre la direction de son regard. Rien d'autre n'utilise cette forme ni cette couleur.
- La mini-carte est **orientée comme la caméra** : le haut de l'écran est le haut de la carte, et elle tourne avec les quarts de tour. Une lettre N indique le nord. Une option la fixe au nord.
- Le nom de la rue et du quartier s'affiche dessous, et brièvement au centre de l'écran à chaque changement de quartier.
- Le zoom s'élargit en voiture selon la vitesse.
- Planque, objectif et hommes restent accrochés au bord quand ils sont hors champ, avec leur distance.

### Grande carte (Tab ou M)
- S'ouvre **centrée sur le joueur**, avec une courte pulsation sur sa position. Un bouton et la touche C recentrent à tout moment.
- Zoom à la molette vers le curseur, déplacement à la souris ou en ZQSD. Le jeu passe en pause, sauf option contraire.
- Trois niveaux de détail : ville (quartiers et contrôle), quartier (rues et lieux importants), rue (bâtiments et entrées).
- Couleur des rues selon qui les tient : joueur, chaque gang, neutre. Une rue disputée est hachurée, pour rester lisible sans se fier aux couleurs.
- Filtres : équipe et missions, biens possédés, cibles de cambriolage, commerces, receleurs, garages, contrats, police. Les choix sont mémorisés.
- Recherche par nom de rue, de lieu ou d'homme.
- Au survol : nom, propriétaire, état et actions possibles. L'envoi de l'équipe de la V3 se fait depuis cette carte.
- Le joueur peut poser 5 repères personnels, avec une icône et une note.

### Itinéraire
- Un clic droit pose une destination. Le trajet s'affiche sur les deux cartes, avec la distance.
- À pied, il prend les passages piétons et les ruelles. En voiture, il suit les routes et leur sens. Il se recalcule quand le joueur s'en écarte.
- Dans la scène, un marqueur discret signale la bonne entrée à moins de 40 m, et un indicateur au bord de l'écran donne la direction quand elle est hors champ.

### Dans un bâtiment
- La mini-carte devient le plan des pièces déjà vues, avec la sortie toujours indiquée.
- Sur la grande carte, le joueur apparaît sur le bâtiment où il se trouve, avec l'étage.

### Ce que la carte ne dit pas
- Elle n'affiche que ce que le joueur ou ses hommes savent. Un policier apparaît s'il est vu ou entendu, puis sa dernière position s'efface en quelques secondes.
- Pendant une poursuite, une zone montre où la police cherche.
- Un quartier inconnu montre ses grandes rues seulement. Les lieux se révèlent en les approchant ou en payant un informateur.

### Réalisation
- La carte est **générée à partir des données du monde**, jamais dessinée à la main : elle ne peut donc pas être fausse, et suivra les futurs quartiers.
- Le fond est dessiné une fois par quartier et par niveau de détail, puis mis en cache. Seuls les repères bougent.
- Une seule fonction convertit une position du monde vers la carte, partagée par les deux cartes et les repères.
- Coût : moins de 1 ms par image pour la mini-carte. La grande carte s'ouvre en moins de 100 ms.

## 2. Des habitants qui ont une vie

- **Emploi du temps :** domicile, travail, courses, bar, sommeil, avec un jour de repos et des imprévus. Il est calculé à partir de l'heure, donc un habitant éloigné ne coûte rien.
- **Relations :** famille, voisins, collègues. 2 à 6 liens par habitant.
- **Souvenirs :** 8 au maximum par habitant, les moins marquants s'effacent.
- **Rumeurs :** un fait se transmet par ces liens, en se déformant un peu. Il devient de la peur, du respect ou un renseignement pour la police.
- Le quartier change à vue : volets fermés, rues vides la nuit, patrouilles, commerçants qui offrent un verre.
- L'IA reste à base de règles, sans appel à une IA externe.

## 2 bis. Ce qui se passe après un crime

La règle : **le monde réagit même quand personne n'a rien vu, juste plus tard.** Tout suit une chaîne logique que le joueur peut observer, comprendre et retarder, jamais annuler gratuitement.

### Un mort sans témoin
Durées fixées par Baptiste, en **minutes réelles de partie** (pause exclue), pour une victime ordinaire. Elles varient selon la victime : une personne seule est découverte plus tard qu'un père de famille.

| Moment | Ce qui se passe |
|---|---|
| 1 minute | Téléphone qui sonne, lumière restée allumée, chien qui aboie |
| 3 minutes | Un collègue s'inquiète : il appelle, puis passe. **Il a une chance d'entrer, de trouver le corps et de prévenir la police aussitôt** |
| 3 à 6 minutes | Un proche sonne à la porte, interroge les voisins, regarde par la fenêtre. Lui aussi peut entrer |
| 6 à 9 minutes | Courrier qui déborde, odeur : les voisins se plaignent, plus vite s'il fait chaud |
| 9 minutes | Si personne n'a rien trouvé avant : signalement de disparition, la police force la porte |

- La chance d'entrer dépend du lien avec la victime, du caractère du visiteur et de la porte (fermée, forcée, clé). Le joueur peut la réduire.
- Chaque étape est jouée par un vrai habitant, avec ses liens et son emploi du temps. Si personne ne tient à la victime, personne ne vient avant l'odeur.
- Le joueur peut gagner du temps : éteindre, fermer, vider la boîte aux lettres, répondre à un message, déplacer le corps. Chaque geste est simple, et peut laisser un indice ou être vu.
- Un corps déplacé remplace la découverte par une **disparition** : avis de recherche, proches qui cherchent, enquête plus lente.

### Les secours
- Un blessé ou un corps signalé déclenche un appel, puis l'arrivée réelle de véhicules par les rues, avec sirène et temps de trajet.
- **Ambulance :** deux secouristes examinent, soignent ou constatent le décès. Un blessé évacué peut survivre, et parler à l'hôpital.
- **Police :** elle sécurise, pose un ruban, éloigne les curieux et interroge les témoins. L'inspecteur arrive ensuite, puis l'équipe technique relève les indices.
- **Pompiers** pour un incendie ou une voiture accidentée. **Dépanneuse** pour les épaves. Le corps est emporté couvert.
- La scène dure, puis se range. Une porte scellée et des fleurs restent quelques jours.
- Attaquer des secouristes fait monter la recherche au maximum et retourne tout le quartier contre le joueur.

### Les traces qui restent
- Vitre cassée, porte forcée, impacts, douilles, sang au sol (sobre) : visibles tant que personne ne répare. Un passant peut les remarquer.
- Des vêtements tachés inquiètent les gens. Se changer ou se laver suffit.
- Une arme déjà utilisée relie deux affaires entre elles.
- Un cambriolage est découvert au retour de l'habitant : cri, appel, voisins dehors, puis serrure changée.

### Le quartier après
- Journal et radio racontent l'affaire avec ce qu'on sait vraiment, parfois en se trompant.
- Voisins qui discutent sur le trottoir, proches en deuil, enterrement où le joueur peut croiser des gens importants.
- Le logement se vide, se vend moins cher, puis de nouveaux habitants arrivent. La place de la victime au travail est reprise.
- Un commerce sans patron ferme, ou passe à un héritier.

### Mise en œuvre
- Chaque crime est un petit dossier avec son horloge et sa prochaine étape. Loin du joueur, il avance en données ; s'il est proche, les personnages jouent la scène.
- 15 dossiers actifs au maximum. Les plus anciens sont résumés.
- Le joueur doit pouvoir remonter la chaîne : quand la police arrive, il sait par le dossier ou une rumeur qui l'a appelée et pourquoi.

## 2 ter. Le jour, la nuit et la météo

Demande de Baptiste, ajoutée au document. Un jour dure 24 minutes réelles. La découverte d'un crime suit les minutes du tableau de la partie 2 bis, pas des jours entiers. Les autres suites d'un crime gardent ce rythme : « quelques jours » (porte scellée, fleurs, deuil) veut dire 5 à 10 minutes réelles.

- **Cycle visible :** aube, journée, crépuscule, nuit, avec une lumière propre à chaque moment. Lampadaires, néons et fenêtres s'allument le soir et s'éteignent le matin. La nuit garde le style actuel.
- **Météo plus variée :** aux temps de la V3 (pluie, averse, brume, accalmie) s'ajoutent un ciel dégagé, des nuages et un orage. Le sol sèche quand il ne pleut plus. Une température simple suit l'heure et le temps qu'il fait.
- **La ville suit :** les habitants vivent selon l'heure et s'abritent sous l'averse, les commerces ouvrent et ferment, les rues se vident la nuit.
- **Les crimes aussi :** un corps se remarque plus vite s'il fait chaud, la pluie efface les traces dehors, la nuit et la brume cachent, l'orage couvre le bruit.
- **Lisible :** l'heure, le jour et la météo se voient d'un coup d'œil, sans grossir l'affichage.

## 3. Enquêtes

- Un crime laisse des **indices** : témoin, caméra, arme, voiture, objet revendu, corps. Chacun a une force et une durée.
- Un **inspecteur** suit chaque affaire grave. Il a un nom, un caractère et une méthode : acharné, corruptible ou méthodique.
- Le joueur voit un **dossier** par affaire, dès qu'un contact l'en informe : indices connus, suspects, avancement.
- Il peut agir dessus : intimider ou payer un témoin, se débarrasser d'une arme, repeindre une voiture, faire accuser un rival, corrompre. Chaque action peut se retourner contre lui.
- Le tout reste abstrait : des choix de jeu, sans explication de techniques réelles.
- Dossier complet : mandat, perquisition d'un bien, puis arrestation.

## 4. Procès et prison

- **Procès :** 3 choix courts selon l'avocat, les indices et les témoins. Relaxe, amende ou peine.
- **Prison jouable :** un seul lieu, des séances de 10 à 20 minutes. Se faire des alliés, gagner du respect, recruter un homme rare, diriger l'équipe par téléphone, tenter une évasion ou purger sa peine.
- Le joueur peut toujours passer la peine en accéléré.
- Aucune condamnation ne retire plus de 20 % de la fortune totale.

## 5. Contrats

- Des commanditaires proposent des cibles inventées : chef de gang, homme d'affaires véreux, traître, témoin à faire quitter la ville.
- Chaque cible a une routine, des gardes, une faiblesse et un délai. Trois approches au moins : discrète, frontale, indirecte.
- Certains contrats demandent autre chose qu'un meurtre : faire peur, voler, enlever une preuve, ramener vivant.
- Refuser ou échouer a un effet sur la relation avec le commanditaire. Trahir la cible ou le commanditaire est possible.
- 12 contrats écrits, plus un générateur pour la suite.
- Les règles de la V3 restent : pas de gore, pas de torture, aucun enfant dans le jeu.

## 6. Vengeances

- Un mort a des proches. L'un d'eux peut devenir une menace : dénonciation, embuscade, tueur engagé, alliance avec un rival.
- Un avertissement précède toujours l'attaque : regard, message, voiture qui suit.
- Le joueur peut répondre autrement que par la violence : payer, s'expliquer, protéger, éloigner.
- 2 vengeances actives au maximum, pour ne pas noyer le joueur.

## 7. Squats et locations

- **Squat :** aménagement par étapes, électricité piratée en un clic, occupants à gérer, négociation ou expulsion.
- **Locataires :** 6 profils, des loyers à fixer, des impayés, des services rendus. Un locataire peut devenir informateur, recrue ou témoin.
- Une agence peut gérer les biens contre une commission, pour éviter la corvée à partir de 6 biens.

## 8. Progression longue

- **Prestige :** quitter la ville au sommet et recommencer dans une version plus dure, en gardant 2 hommes, 1 objet et des points de réputation permanents. 15 améliorations permanentes.
- 20 nouveaux jalons.
- Repères : premier contrat vers 30 minutes de V4, première affaire suivie vers 1 heure, premier prestige possible vers 40 heures de jeu total.
- Aucune activité ne dépasse les autres de plus de 25 % en gain horaire.

## 9. Performance

- 60 images par seconde sur un MacBook Air M2, moins de 200 draw calls, premier chargement sous 20 Mo.
- 400 habitants suivis en données, 120 au plus présents dans la scène.
- Une sauvegarde pèse moins de 3 Mo.

## 10. Réservé à la V5

Quartier d'affaires et Vieille ville avec le parrain final, classement par saison et comptes en ligne (ils demandent un calcul côté serveur), mobile et manette.
