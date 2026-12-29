# Défauts connus

Liste mise à jour le 27 décembre 2026 au soir, après l'assemblage de la grande ville vide. Elle couvre tout le jeu, de la V1 au téléphone.

- **Gravité** : bloquant (on ne peut plus jouer normalement), gênant (on le remarque et cela énerve), mineur (petit détail).
- **Comment on le sait** : vu en jeu (dans Chrome, touches et souris), simulation (le jeu tourne sans écran, beaucoup de fois), lecture du code, ou repris (écrit dans un document d'une vague passée, pas revérifié).
- Aucun défaut bloquant connu n'est ouvert.

## Ouverts : débuter une partie
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Au premier braquage de l'épicerie, l'homme du gang prévient avant de tirer. Mais si le débutant tire ou frappe en premier, il n'y a plus de sommation et il peut tomber très vite | Premières minutes | Gênant | Lecture du code |
| Deux coups tirés en l'air suffisent pour le niveau 2 de recherche | Toute la partie | Mineur | Vu en jeu |
| À deux ou trois, la première rue à prendre est trop facile | Rue des Acacias | Mineur | Simulation, repris |

## Ouverts : téléphone
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Un ami qui vient **à pied** par la rue d'un gang peut s'y faire tirer dessus, sans avertissement. En voiture, le gang le laisse passer, même arrêté dans un bouchon. Mais s'il renverse un homme du gang, on lui tire dessus : 1 mort sur 6 venues en rue bloquée | Appel loin de la planque | Gênant | Simulation |
| Un homme appelé arrive parfois avec un peu de vie en moins | 5 trajets sur 46, revu pendant la longue partie | Mineur | Simulation, cause non trouvée |
| Quelqu'un qu'on n'a pas pu joindre rappelle parfois un à deux jours de jeu plus tard (24 à 48 minutes) | Longue partie | Mineur | Simulation. C'est un réglage, pas changé |
| On peut manquer un appel important : il sonne 12 secondes, puis il faut lire le message ou rappeler | Appel pendant une action | Mineur | Vu en jeu |
| On peut vendre à la main au receleur un objet resté à la planque | Vente | Mineur | Vu en jeu |
| Une patrouille envoyée par un piège s'éloigne d'abord, et arrive après 20 à 25 secondes | Rendez-vous piégé par la police | Mineur | Vu en jeu |
| Certains cambrioleurs ont des demi-heures sans événement : téléphone saisi ou déchargé | Longue partie | Mineur | Simulation, repris |

## Ouverts : police et crimes
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Sans rien faire, arme en main, il a 5 à 10 secondes entre « Te rendre » et les tirs | Arrivée d'une patrouille | Mineur | Vu en jeu |
| Une voiture de police peut renverser le joueur s'il a tiré dans les 10 dernières secondes. Règle écrite, à trancher par Baptiste | Poursuite | Gênant | Simulation : 10 fois sur 36 |
| Aucune caméra ne donne d'indice à la police, alors que la conception en prévoit | Enquête | Mineur | Lecture du code |
| Un véhicule de secours peut rester coincé contre un mur, puis disparaît quand on ne le voit plus | 1 bouchon sur 20 faits exprès | Mineur | Simulation, repris |
| Pendant la prise d'une rue, une balle perdue près d'une ambulance fait parfois monter la recherche au maximum | Prise de rue | Mineur | Repris ; en grande partie corrigé en V4 |
| Un voisin crie « Au secours » ou « Police ! » sans raison visible | Cambriolage | Mineur | Vu en jeu, cause non cherchée |

## Ouverts : maisons
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Un habitant qui dort derrière un mur n'entend pas le téléphone. Dans la même pièce, il se réveille aussitôt | Appel pendant un vol | Mineur | Vu en jeu, voulu |

## Ouverts : grande ville
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| La police poursuit mal sur l'autoroute. Trois poursuites : une fois elle a suivi de près, a doublé, est partie à 480 m, puis est revenue par la sortie suivante ; une fois elle a suivi à 186 m puis s'est arrêtée sur la voie au moins 90 s ; une fois elle s'est arrêtée avant l'entrée, dès la vue perdue | Fuite par la Rocade | Gênant | Vu en jeu. À régler avec `equilibrage`, vague 7 |
| Loin de toute route (champs de l'ouest et du nord, bois du nord-est) ou posé sur la chaussée de la Rocade, un repère n'a aucun trait à suivre à pied. En voiture, le trait existe | Campagne | Mineur | Vu en jeu et simulation |
| Hors d'une rue, le premier et le dernier morceau du trait vont tout droit, parfois à travers une maison ou une mare | Départ dans une cour ou un pré | Mineur | Vu en jeu |
| Une carrosserie large mord encore de 0,5 à 1,75 m sur le bord dans 8 virages, le pire vers (-364 ; 23). Le milieu des voies ne quitte plus jamais la chaussée | Circulation | Mineur | Simulation |
| La sortie de la Rocade à l'ouest, vers (-385 ; -170), fait des files : jusqu'à 19 s d'attente | Bretelles chargées | Mineur | Vu en jeu et simulation |
| Au sud du Grand Môle, la mini-carte est noire là où l'écran montre la mer | Bord de carte | Mineur | Vu en jeu |
| Le temps restant affiche encore « 5 s » à 1 m du but | Fin de trajet en voiture | Mineur | Vu en jeu |
| Sur la grande carte, la bande d'une rue à prendre est droite alors que la rue est courbe | Carte | Mineur | Vu en jeu |
| Après « Revenir à une ancienne partie », l'annonce « La ville s'est agrandie » revient, car la partie est convertie de nouveau | Rare | Mineur | Vu en jeu, voulu |

## Ouverts : ville et voitures
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Un passant de la foule peut encore traverser une voiture laissée sur le trottoir ou arrêtée dans la rue. Jamais une voiture garée du décor | Partout, rare | Mineur | Simulation : 0,1 à 0,2 % du temps de marche |
| La cinquième voiture d'un garage n'est pas dessinée | Plus de quatre voitures | Mineur | Repris, voulu |
| Un visiteur est mort en chemin une fois sur 54, sans explication. Jamais revu en 500 trajets | Rare | Mineur | Simulation. Une cause possible est corrigée, pas certain que ce soit elle |
| Une épave cernée par des voitures abandonnées peut rester sur place, et dans une rue étroite un camion de secours en travers ne repart que hors de vue | Accident | Mineur | Simulation |
| Une petite saccade peut arriver quand on fait traverser la ville à une voiture | Trajet long | Mineur | Simulation : 20 ms au pire, 39 avant correction |
| Sur un écran Retina en qualité haute, l'image est à la limite de la carte graphique : elle peut saccader | Partout | Mineur | Mesuré dans Chrome |
| Au volant, les arbres devant la route n'ont plus que leur tronc, mais leur ombre reste entière : une avenue plantée paraît nue | Grande Avenue surtout | Mineur | Vu en jeu, voulu (`src/render/lower.ts`). À trancher par `directeur-artistique` |
| Trop de ronds pavés identiques aux croisements, trois sur le seul grand croisement de l'avenue Centrale | Partout | Mineur | Vu en jeu. `dev-rendu` doit en garder 4 ou 5 |
| La circulation attend encore longtemps aux croisements : 36 arrêts de plus de 80 s et 4 de plus de 2 minutes par essai, contre 47 et 23 avec les anciennes rues ; mais 105 de plus de 40 s, contre 89 | Rues chargées | Mineur | Simulation |
| Les longs véhicules prennent rarement un virage large : ils vont presque toujours tout droit | Circulation | Mineur | Simulation : 2 à 3 virages en 24 heures de véhicule |
| Après un choc à 100 km/h, la sportive est restée coincée 40 s entre un immeuble et une voiture | Avenue de l'Ouest | Mineur | Vu une fois en jeu, conduite par un robot. Jamais revu en 16 passages au même endroit |
| Sur la grande carte, les coins arrondis des rues sont en escalier de 1 m | Carte de près | Mineur | Vu en jeu |
| Une deuxième voiture ne suit qu'au bout de 15 secondes environ : tes hommes courent d'abord derrière toi | Départ à deux voitures | Mineur | Vu en jeu, règle d'avant |
| L'écran blanc figé vu par Baptiste n'a jamais été reproduit | Rare | Gênant | Cause possible : une horloge qui recule. Garde ajoutée, lien non prouvé |
| Fermer le jeu pendant un bilan ou au poste peut perdre les suites du dernier instant | Rare | Mineur | Lecture du code |

## Ouverts : combats et argent
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Le bouclier est peut-être trop fort : de face, un tir qui touchait à 53 % ne touche plus qu'à 4 %. De côté ou de dos, il ne sert à rien | Fusillade | Mineur | Calcul. Un combat vu en jeu : aucun dégât de face |
| Un même combat peut être plus facile ou plus dur d'une fois à l'autre, sans raison visible | Missions du menu | Mineur | Simulation, repris |
| Se cacher de la police réussit 2 fois sur 3, un peu moins que voulu | Recherché avec une équipe | Mineur | Simulation, repris |
| Les contrats du début rapportent 30 % de moins que le cambriolage si l'on garde son argent sur soi | Première heure | Mineur | Simulation, repris |
| Recommencer dans une nouvelle ville est possible en 22 à 29 heures au lieu de 40 | Fin de partie | Mineur | Simulation, repris |
| La cible d'un contrat peut être chez elle, la nuit, dans une autre rue que le repère | Contrat de nuit | Mineur | Repris |
| Un seul objet cher épuise l'argent du jour du receleur | Vente | Mineur | Repris |

## Corrigés le 27 décembre 2026 : nouvelle conduite et rues libres
Vu en jeu, sauf mention contraire.
- Murets sur la chaussée de la rue de la Gare : il n'y en a plus. Les 12 rues se traversent.
- Conteneurs et abribus découpés en noir au volant, derrière un arbre abaissé : la coupe d'un arbre ne touche plus que l'arbre. Vu de jour, de nuit et à pied.
- Places perdues des garages `bien_16` (2) et `bien_19` (3) : rendues. Simulation.
- Voitures garées déplacées de 2 m à chaque chargement : elles ne bougent plus. Simulation.
- Croisement bloqué par une voiture déjà passée : la suivante peut partir. Simulation.
- Voiture arrêtée sur la Grande Avenue : la circulation la double par l'autre file. Simulation.

## Corrigés le 25 décembre 2026
« Vu en jeu » veut dire revu dans Chrome après la correction. Certaines situations ont été préparées pour aller plus vite.

### Débuter, conseils et textes
| Ce que voyait le joueur | Gravité | Comment on le sait |
|---|---|---|
| Un débutant était mis à terre en dix secondes à l'épicerie. L'homme du gang le prévient maintenant, même s'il est armé | Gênant | Simulation |
| Deux conseils se contredisaient, et l'épicerie restait conseillée toute la partie | Gênant | Vu en jeu |
| La carte mettait l'épicerie en avant même fermée, de 3 h à 9 h | Mineur | Vu en jeu, à 21 h et à 3 h |
| Au volant, le conseil disait P pour descendre au lieu de Y | Mineur | Relu dans le code |
| L'aide parlait des touches 1 à 6 pour choisir un homme : c'est 1 à 9 | Mineur | Relu dans le code |
| L'infobulle de tir donnait « Cible en mouvement » comme un défaut, sans effet réel | Mineur | Relu dans le code |
| En pause, la chance de toucher annoncée pour le joueur n'était pas celle de l'ordre | Mineur | Vu en jeu |

### Police, enquêtes et arrestation
| Ce que voyait le joueur | Gravité | Comment on le sait |
|---|---|---|
| Une voiture de police le renversait alors qu'il restait immobile. Elle freine maintenant | Gênant | Vu en jeu : arrêtée à 5,7 m, aucune blessure |
| Un seul vol de voiture montait à 88 % d'enquête. Un petit délit seul s'arrête à 55 % | Gênant | Simulation |
| Avoir un procès protégeait l'argent sale en poche. Tout est maintenant saisi, comme dans une arrestation simple | Gênant | Vu en jeu : 5 000 $ sur lui, 0 $ après |
| On apprenait trop tard qu'un témoin allait parler. La fiche dit dans combien de temps | Gênant | Vu en jeu |
| L'arme jetée, ou prise comme preuve, restait utilisable | Gênant | Simulation |
| La perquisition voyait des objets rangés ailleurs | Gênant | Simulation |
| Un petit dossier rendait l'arrestation gratuite | Gênant | Simulation |
| Repeindre une voiture dans un dossier ne la repeignait pas | Mineur | Simulation |
| On pouvait payer pour rien un inspecteur qui n'accepte jamais | Mineur | Simulation |
| À l'hôpital, la protection et l'accessoire perdus n'étaient pas dits | Mineur | Vu en jeu |

### Maisons et habitants
| Ce que voyait le joueur | Gravité | Comment on le sait |
|---|---|---|
| Les étiquettes d'action cachaient l'habitant menacé | Gênant | Vu en jeu |
| On ne savait pas quand une maison est vide. Le repérage le dit : « souvent vide de 9 h à 18 h » | Gênant | Vu en jeu |
| Cambrioler n'apprenait jamais l'effraction | Gênant | Simulation |
| Le bruit fait avant d'entrer n'était entendu par personne | Mineur | Vu en jeu |
| Un client dans une boutique ouverte était pris pour un voleur | Gênant | Vu en jeu |
| Un corps qui n'était pas de lui était mis à son nom par les témoins | Gênant | Simulation |
| Un coffre ouvert par l'habitant ouvrait aussi les autres. Et le son de la perceuse manquait sur le deuxième | Mineur | Simulation. Le son n'a pas été écouté |

### Rues, équipes et gangs
| Ce que voyait le joueur | Gravité | Comment on le sait |
|---|---|---|
| Partir loin puis revenir vidait une rue de ses gardes, chef compris | Gênant | Simulation |
| L'écran d'une défense annonçait trop peu d'ennemis | Gênant | Vu en jeu |
| Une prise par le menu était plus dure qu'en ville sans le dire | Mineur | Vu en jeu |
| Aucun bouton n'envoyait surveiller une rue depuis sa fiche sur la carte | Mineur | Vu en jeu |
| Le téléphone et la carte ne demandaient pas le même jalon pour envoyer une équipe. Le téléphone dit maintenant lequel il faut | Mineur | Vu en jeu |
| Une descente de police perdue comptait comme réussie | Mineur | Simulation |
| L'alarme de la bijouterie annonçait 26 secondes au lieu de 60 | Mineur | Simulation |
| Le bouclier ne se trouvait nulle part. Il tombe au Port et au Centre | Mineur | Équipé et vu en jeu, pas encore trouvé en jouant |

### Argent, biens et contrats
| Ce que voyait le joueur | Gravité | Comment on le sait |
|---|---|---|
| Les étapes du fisc étaient mal expliquées : contrôle, gel, puis saisie | Gênant | Vu en jeu : contrôle, gel, saisie annoncée, retour au gel |
| L'amélioration « Doigts de fée » et le contact au commissariat n'avaient aucun effet | Gênant | Simulation |
| Trahir un commanditaire pouvait rapporter moins que tenir parole, et l'écran l'annonçait mal | Gênant | Vu en jeu |
| S'expliquer puis payer une vengeance réussissait à coup sûr | Mineur | Calcul : 93 % maintenant |
| Le dossier d'un contrat s'ouvrait là où l'on rendait compte, pas sur les lieux | Mineur | Simulation |

### Téléphone
| Ce que voyait le joueur | Gravité | Comment on le sait |
|---|---|---|
| Un ami en voiture se faisait abattre en traversant la rue d'un gang | Gênant | Simulation |
| Un message couvrait le titre de l'application ouverte. Il passe dans la barre du haut | Mineur | Vu en jeu |
| Le chauffeur, la vente en ligne et la pression par photo ne faisaient pas ce qu'ils annonçaient | Gênant | Simulation |

## Corrigés à la fin du téléphone
| Ce que voyait le joueur | Gravité | Comment on le sait |
|---|---|---|
| Le jeu plantait, rarement, pendant une arrestation | Bloquant | Simulation : 12 plantages sur 12 avant, aucun après |
| Un homme appelé par téléphone empêchait de rentrer à la planque ou de finir un contrat, sans raison claire | Gênant | Simulation. Le renvoi par téléphone est vu en jeu, la raison affichée ne l'est pas |
| Téléphone éteint, les patrouilles fouillaient hors de la zone affichée | Gênant | Simulation : 40 sur 40 avant, aucune après |
| Le téléphone d'une victime disparaissait sans un mot | Mineur | Vu en jeu |
| Un visiteur ou un homme pouvait être renversé par une voiture qui l'avait devant elle | Gênant | Simulation : 6 sur 29 avant, aucun sur 294 après |
| La touche E volait une voiture à la place de l'action qu'on venait de lire | Gênant | Lecture du code ; observer une maison à côté d'une voiture est vu en jeu |
| Rencontrer un ami : E menaçait le commerçant au lieu de lui parler | Gênant | Vu en jeu |
| Le vendeur s'arrêtait trop loin : on ne pouvait pas conclure | Gênant | Vu en jeu |
| Un rendez-vous piégé n'était jamais annoncé, et le piège de la police ne faisait rien | Gênant | Vu en jeu |
| À terre, les policiers disparaissaient de l'écran | Gênant | Vu en jeu |
| Le prix n'était pas dit avant de payer un témoin ou une menace | Gênant | Vu en jeu |
| Sans receleur connu, le jeu disait qu'ils étaient sur la carte, ou proposait la photo sans personne à qui l'envoyer | Gênant | Relu dans le code |
| Sans téléphone, le bouton d'achat cachait l'alerte d'une attaque | Mineur | Place mesurée à l'écran, pas revu avec une vraie alerte |
| Le sac affichait les places prises et libres à l'envers ; la touche I ne le refermait pas | Mineur | Relu dans le code |
| « Ce sera l'hôpital » s'affichait alors que la prison suivait | Mineur | Vu en jeu |

## Jamais vérifié à l'écran
- Les corrections du 25 décembre marquées « Simulation ».
- La raison « ton propre homme est trop près » pendant un contrat discret : vue seulement en simulation.
- Treize des quinze événements du téléphone n'ont pas été joués du début à la fin dans Chrome lors de cette dernière passe. En simulation, tous finissent.
- Une partie de plus de trois jours de jeu, jouée à la main. Un robot a joué 3 fois 20 jours, sans écran.
- Le jeu sur une machine plus lente que ce MacBook, ou dans un autre navigateur que Chrome.

## Longue partie : 3 fois 20 jours de jeu
Un robot a joué trois parties de 20 jours, sans écran : sorties, vols, combats, police, procès, biens, téléphone, sauvegardes. **Aucun plantage.**

| Bug trouvé | État |
|---|---|
| Un personnage courait sur place derrière une voiture, sans la contourner | Réparé, vu en jeu : il descend d'une voiture, passe de l'autre côté et arrive en 5 secondes, à l'ordre comme au clavier |
| Une personne faisait un saut de plusieurs mètres quand une voiture se garait contre elle | Réparé, simulation. Aucun saut vu en jeu en quittant une voiture |
| Les suites d'une sortie (rancune d'un témoin, réputation) pouvaient se perdre si la sauvegarde tombait au même instant | Réparé, simulation : la partie s'écrit un pas après la fin de la sortie |

Notés, pas changés :
- Un rappel manqué sonne un à deux jours plus tard. C'est un réglage.
- Fermer le jeu pendant un bilan ou au poste peut perdre les suites du dernier pas.
- Un homme appelé perd parfois un peu de vie en route.
- Le robot n'a jamais réussi le fourgon blindé. On ne sait pas si le coup est trop dur ou si le robot le joue mal.

## Passe de réparation : état de la liste de Baptiste
Tri du 25 décembre 2026, sur le commit `6176e59`. Rien n'est noté « réparé » sans vérification. La colonne « État final » est complète depuis le 27 décembre 2026.

### A. Défauts graves (vague 2)
| N° | Au tri | Constat | État final |
|---|---|---|---|
| A1 | En partie | L'ami suit, repart et libère sa place, mais ne se bat pas après « Rejoins-moi » | Réparé, vu en jeu : l'ami arrive mains nues, tire sur le gang, suit, puis repart au bout de 4 minutes |
| A2 | En partie | Il rappelle et un événement démarre, mais le choix reste proposé quand aucun événement n'est possible | Réparé, vu en jeu : il rappelle moins de 15 secondes après avoir raccroché |
| A3 | En partie | Même verrou partout, mais le téléphone cache les rues verrouillées sans raison et la carte laisse les surveiller | Réparé, vu en jeu : mêmes rues et mêmes raisons au téléphone et sur la carte |
| A4 | En partie | Les éveillés entendent. Un dormeur jamais (0 sur 27). Un appui raté sur la serrure n'est entendu par personne | Réparé, vu en jeu : porte forcée vers 1 h, 2 maisons sur 7 se sont réveillées |
| A5 | En partie | Expérience donnée, mais répétable sur la même porte et absente du bilan de sortie | Réparé, vu en jeu. Une sortie seul n'a pas de bilan : le gain s'affiche maintenant en rentrant, « Tu progresses en effraction » |
| A6 | En partie | Client aussi dans l'arrière-boutique ; arme sortie ou fouille : réaction après 1,3 à 2 s | Réparé, vu en jeu : client tant qu'il a les mains vides, et l'appel à la police part en une seconde dès que l'arme est sortie dans la boutique |
| A7 | En partie | Mort causée par un autre : corrigé. Victime du joueur morte plus tard : nommé sans avoir été vu ; -12 de réputation même cagoulé | Réparé, vu en jeu : passant frappé devant un témoin, réputation inchangée avec la cagoule, -6 sans |
| A8 | Déjà corrigé | Un seul coffre ouvert, vérifié dans les 3 bâtiments à deux coffres | Déjà réparé avant la passe, vu en jeu : un coffre ouvert, l'autre reste à demander |
| A9 | En partie | Petit dossier réglé. Un procès reste plus avantageux pour un joueur pauvre ou qui n'a que de l'argent sale | Réparé, vu en jeu : après la relaxe, l'écran demande avocat ou courte peine |
| A10 | En partie | Réserve trouvée dans toute planque achetée ; planque de départ jamais fouillée si on a un bien ; arme saisie dans la rue à 15 m | Réparé, vu en jeu. La police fouille le lieu du joueur le plus proche du crime, planque comprise. Avec un bien au loin et un crime près de la planque : « Perquisition : La planque », l'arme rangée dans la réserve est saisie. Crime près du bien : « Perquisition : Hangar de l'Est ». Choix fait sans attendre Baptiste : la réserve reste à la planque de départ |
| A11 | En partie | L'arme disparaît, mais il manque la confirmation, et un raté (10 %) la laisse utilisable | Réparé, vu en jeu : confirmation, puis l'arme n'est plus au stock |
| A12 | Déjà corrigé | Bouton grisé avec la raison, rien n'est pris | Déjà réparé avant la passe, vu en jeu : bouton grisé, « Il n'accepte jamais d'argent » |
| A13 | Présent | 51 voitures immobiles plus de 30 s et 10 abandons sans danger, sur 15 parties de 3 minutes | Réparé, vu en jeu : 7 à 10 secondes d'attente, puis elles doublent ou font demi-tour |
| A14 | Présent | 24 voitures sur 848 immobiles trop longtemps ; une ambulance en travers 79 s | Réparé, vu en jeu : la rue ne reste plus bouchée, et la dépanneuse emporte l'épave quand elle peut l'approcher. Reste : dans une rue étroite, un camion de secours en travers ne repart que hors de vue, et une épave cernée par des voitures abandonnées peut rester sur place |
| A15 | Déjà corrigé | 6 essais sur 6 : survivants et chef reviennent, blessures gardées, même après sauvegarde | Déjà réparé avant la passe, vu en jeu : le chef blessé revient avec la même vie |
| A16 | En partie | Plus de faillite en prudent, mais gains des quartiers modestes baissés, horloger ramené à 180 $, risque de faillite non affiché en agressif | Réparé, vu en jeu : risque de faillite affiché en agressif (100 % pour l'horloger), aucun en prudent |

### B. Défauts plus légers (vague 3)
| N° | Au tri | Constat | État final |
|---|---|---|---|
| B1 | En partie | Réglé pour les amis ; un choix reste caché chez l'informateur, peut-être chez un homme ou le médecin | Réparé, vu en jeu : chez l'informateur, « Autre chose » montre les trois choix cachés, puis revient au début |
| B2 | En partie | Blessé : juste. Après une dette : encore « fâché » | Réparé, simulation seulement |
| B3 | Présent | 22 tirages ratés sur 60 notés « Tu as aidé » | Réparé, simulation seulement |
| B4 | Présent | La réplique est choisie avant le tirage | Réparé, simulation seulement : la réplique suit le résultat du tirage |
| B5 | Déjà corrigé | Tous saisis à l'arrestation, un indice chacun | Déjà réparé avant la passe |
| B6 | Présent | Rien ne compare avec la galerie | Réparé, simulation seulement |
| B7 | Présent | 19 passants nommés sur 35 affichent le choix | Réparé, vu en jeu : aucun des 18 passants approchés ne le propose sans raison, et le choix revient quand la personne sait quelque chose de neuf |
| B8 | En partie | « Dans la circulation » s'affiche, mais l'estimation reste figée 9 à 22 s avant | Réparé, simulation seulement : le temps annoncé monte dès que la voiture ralentit, figé 4 secondes au pire |
| B9 | Présent | La clé impose la couleur suivante | Réparé, vu en jeu : la couleur se choisit au garage du téléphone comme pendant l'appel, et la voiture la prend |
| B10 | Déjà corrigé | Lecture du code | Déjà réparé avant la passe |
| B11 | Présent | 0 témoin entendu et 0 inspecteur sur 60 pour le second crime | Réparé, simulation seulement |
| B12 | Déjà corrigé | Lecture du code | Déjà réparé avant la passe |
| B13 | En partie | Repeinte si l'action réussit. Ratée (15 %), 180 $ perdus sans pouvoir réessayer | Réparé, vu en jeu : action ratée, la voiture change quand même de couleur et n'est plus recherchée |
| B14 | Déjà corrigé | Écran et vagues réelles font le même calcul | Déjà réparé avant la passe |
| B15 | En partie | Gang actuel affiché ; difficulté d'origine, et renforts absents de l'alerte et du panneau en ville | Réparé, vu en jeu : la vraie difficulté est sur la carte, à la planque et dans le calcul des équipes. Les rues qui n'ont pas changé de gang gardent la leur |
| B16 | Présent | Les rues de gang ouvertes sont refusées : à remettre | Réparé, vu en jeu : escorte envoyée depuis la carte dans la rue d'un gang |
| B17 | Déjà corrigé | Attente tenue après 12 autres missions | Déjà réparé avant la passe |
| B18 | Déjà corrigé | Le butin suit la rue attaquée | Déjà réparé avant la passe |
| B19 | Déjà corrigé | Bouton « Faire surveiller », mission jouée | Déjà réparé avant la passe |
| B20 | Présent | Seul « Exiger » le fait réagir | Réparé, vu en jeu : visé, le commerçant se baisse et le passant lève les mains. Quand il cède à la menace du racket, mains nues, il panique et se baisse aussi |
| B21 | Présent | L'entrée ne lit pas l'état de la porte | Réparé, vu en jeu : « Entrer, la porte est ouverte », sans refaire la serrure |
| B22 | En partie | 3 meubles inaccessibles avec E, 9 autres depuis la moitié des places | Réparé, vu en jeu dans une maison : ses 4 meubles se fouillent avec E, la fenêtre passe sous T. Les autres maisons : simulation seulement |
| B23 | Présent | Le texte ne regarde pas s'il était déjà là | Réparé, simulation seulement |
| B24 | Présent | Plus large : après une alarme, la serrure n'est jamais changée (15 minutes testées) | Réparé, vu en jeu : après une alarme, la serrure change dès que l'équipe est partie, et la clé ne sert plus |
| B25 | Présent | Le filtre se fait par emplacement, pas par objet | Réparé, vu en jeu : fiche d'un cocktail Molotov légendaire à 4 bonus, sans effet inutile |
| B26 | Présent | 8 logements sur 175 ont un doublon | Réparé, simulation seulement |
| B27 | En partie | Aucune voiture traversée ; le tracé mord encore le bord dans 51 trajets sur 352, de 26 cm au pire | Réparé, simulation seulement |
| B28 | Présent | 17 cm reproduits. Les piétons ne sont pas repoussés par les voitures garées | Réparé, simulation seulement, passants compris : aucun dans une voiture garée du décor sur 1 029 minutes de marche. Reste : ils peuvent encore traverser une voiture laissée sur le trottoir ou arrêtée dans la rue, 0,1 à 0,2 % du temps |
| B29 | Présent | Seule la distance au fourgon est regardée | Réparé, vu en jeu : dans une maison, ni message, ni étiquette, ni repère sur la mini-carte |
| B30 | Impossible à confirmer | La simulation seule reste sous 11 ms : à mesurer dans le navigateur avant de toucher | Réparé en partie. Cause trouvée : une matière se préparait en route, au premier néon posé ou au premier crime, et l'image se figeait. Elle est prête d'avance maintenant. Reste : rien ne prouve que c'était la saccade de Baptiste, et un écran Retina en qualité haute est à la limite de la carte graphique |
| B31 | En partie | 0 renversé sur 108 s'il est immobile ou se rend. 10 sur 36 s'il a tiré dans les 10 s : règle écrite, à trancher par Baptiste | Reste : pas modifié. Une voiture de police peut renverser le joueur s'il a tiré dans les 10 dernières secondes. Baptiste décidera |
| B32 | En partie | Vol : 27 au plus, un seul témoin. Double compte encore possible pour un crime grave | Réparé, simulation seulement |
| B33 | En partie | Bon si on est seul. Avec deux hommes, ils tirent d'eux-mêmes et annulent l'avertissement, qui dit seulement « Là-bas ! » | Réparé, vu en jeu avec deux hommes : ils ne tirent pas, le garde dit « Éloigne-toi, ou il frappe » et laisse 12 secondes |
| B34 | En partie | Rue libre : jamais touché. Arrêté dans un bouchon chez un gang, il redevient une cible après 6 s | Reste : arrêté dans un bouchon, il n'est plus une cible, mais un visiteur sur 6 meurt encore en rue bloquée s'il renverse un homme du gang (simulation) |
| B35 | En partie | Étiquettes bonnes. Plusieurs conseils affichés en même temps | Réparé, vu en jeu : un seul conseil à la fois pendant les 50 premières secondes, pause comprise |

### C. Textes (vague 3)
| N° | Au tri | Constat | État final |
|---|---|---|---|
| C1 | En partie | 60 s annoncées, les 26 s d'alarme non dites | Réparé, vu en jeu |
| C2 | En partie | Manquent le bouclier, la compétence de tir et la voiture | Réparé, vu en jeu : bouclier, compétence de tir et voiture sont cités. Reste : la précision de l'arme ne l'est pas |
| C3 | Présent | Phrase affichée, et un effet ajouté par erreur (15 %) à retirer | Réparé, vu en jeu |
| C4 | Présent |  | Réparé, vu en jeu |
| C5 | Déjà corrigé |  | Déjà réparé avant la passe |
| C6 | Déjà corrigé |  | Déjà réparé avant la passe |
| C7 | Présent | La règle est bien l'arrêt du temps en voiture ; rien ne le dit | Réparé, vu en jeu |
| C8 | En partie | Témoin et arme justes. Accuser et corrompre annoncent plus que la baisse immédiate | Réparé, vu en jeu |
| C9 | Déjà corrigé |  | Déjà réparé avant la passe |
| C10 | Déjà corrigé |  | Déjà réparé avant la passe |
| C11 | Déjà corrigé |  | Déjà réparé avant la passe |
| C12 | Présent |  | Réparé, vu en jeu |
| C13 | Présent |  | Réparé, vu en jeu |
| C14 | Présent | Rien ne parle des autres gangs | Réparé, vu en jeu |
| C15 | Déjà corrigé |  | Déjà réparé avant la passe |
| C16 | En partie | Le chef est cité, mais rien ne dit avant 19 s qu'il doit tomber | Réparé, vu en jeu |
| C17 | En partie | Le total est juste, la raison n'est dite qu'à leur arrivée | Réparé, vu en jeu |
| C18 | En partie | Dit pour la prise, pas pour le braquage du menu | Réparé, vu en jeu |
| C19 | Présent | Le texte pousse à attendre pour rien | Réparé, vu en jeu |
| C20 | Présent | L'écran n'écoute pas les pertes de réputation | Réparé, vu en jeu pour un civil blessé ou tué et des secours attaqués. « Corps découvert » ne s'affiche presque jamais : en V4, un corps trouvé par l'enquête ne retire pas de réputation |

## Conduite et chocs, grande ville (28 décembre 2026)
Restes connus, mesurés par `node tools/drive-bench/murs.mjs` (600 chocs) et `node tools/drive-bench/autoroute.mjs`.

| N° | Constat | Mesure | État |
|---|---|---|---|
| D1 | Carrosserie dessinée dans le mur | 0,17 m le plus souvent, 0,40 m au pire, pour le camion et le bus. La forme de choc, elle, n'entre jamais de plus de 0,06 m | Reste : largeur de choc gardée exprès à 90 % (`driving.bodyScale`), pour passer là où l'on croit passer |
| D2 | Voiture prise dans une poche étroite | 2 essais sur 600 : elle tourne sur place sans ressortir en 2,5 s | Reste |
| D3 | Contresens au pilote automatique | 14 m en tout sur 20 trajets d'autoroute vers n'importe où. `autoroute.mjs` sort en erreur pour cela, avant comme après la nouvelle forme de choc | Reste |
| D4 | Poussée de côté au pied d'une rampe de pont, prise de biais | 4 essais sur 400 faits exprès contre ces pieds, 0,69 m au pire (17 et 1,38 m avant) | Réparé en partie |
| D5 | Taxi et bus à la file, arrêtés plus de 60 s dans l'ancienne ville | Voie 61, croisement 13 : taxi en (189 ; -20), bus derrière en (191 ; -29). 1 fois sur 6 essais de 6 minutes (`circulation.mjs --zone tout`), avant les dernières retouches de `src/core/traffic` | Reste, cause non cherchée |

- **Image figée après une ancienne maison puis un appartement** : présent dans la version de la vague 5 (`1b274ff`). Observer un appartement juste après une ancienne maison arrête le dessin (`src/render/lookout.ts`). Corrigé le 28/12 dans le travail de la vague 6. En attendant, recharger la page suffit.
