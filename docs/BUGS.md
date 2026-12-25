# Défauts connus

Liste mise à jour le 25 décembre 2026, après la correction d'une quarantaine de défauts trouvés en écrivant l'encyclopédie. Elle couvre tout le jeu, de la V1 au téléphone.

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
| Un ami qui vient **à pied** par la rue d'un gang peut s'y faire tirer dessus, sans avertissement. En voiture, le gang le laisse passer, sauf s'il s'arrête plus de 6 secondes | Appel loin de la planque | Gênant | Simulation |
| Un homme appelé arrive parfois avec un peu de vie en moins | 5 trajets sur 46 | Mineur | Simulation, cause non trouvée |
| « Il vient à toi dans 5 secondes » reste bloqué sur 5 pendant un embouteillage | Livraison, rendez-vous | Mineur | Vu en jeu |
| On peut manquer un appel important : il sonne 12 secondes, puis il faut lire le message ou rappeler | Appel pendant une action | Mineur | Vu en jeu |
| Le témoin répond « Je vais y réfléchir » pendant que le jeu annonce qu'il a pris l'argent | Payer un témoin | Mineur | Vu en jeu |
| On peut vendre à la main au receleur un objet resté à la planque | Vente | Mineur | Vu en jeu |
| « Prendre » reste proposé pour un objet déjà photographié | Photo d'un objet | Mineur | Vu en jeu |
| Une trêve ne protège que du gang qui l'a signée. Un autre gang venu attaquer la même rue tire quand même, sans que ce soit expliqué | Trêve | Mineur | Vu en jeu |
| Une patrouille envoyée par un piège s'éloigne d'abord, et arrive après 20 à 25 secondes | Rendez-vous piégé par la police | Mineur | Vu en jeu |
| L'écran propose de demander le numéro de presque chaque passant connu | Dans la rue | Mineur | Vu en jeu |
| Certains cambrioleurs ont des demi-heures sans événement : téléphone saisi ou déchargé | Longue partie | Mineur | Simulation, repris |
| La cause « circulation » d'un retard n'a jamais été vue. L'écran dit « bloqué » | Venue en voiture | Mineur | Repris |

## Ouverts : police et crimes
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Sans rien faire, arme en main, il a 5 à 10 secondes entre « Te rendre » et les tirs | Arrivée d'une patrouille | Mineur | Vu en jeu |
| Dès que le joueur possède un bien, la planque n'est plus jamais perquisitionnée : sa réserve n'y risque rien | Mandat contre lui | Gênant | Lecture du code |
| Aucune caméra ne donne d'indice à la police, alors que la conception en prévoit | Enquête | Mineur | Lecture du code |
| Deux crimes au même endroit : les agents venus pour le premier ignorent le second, traité plus tard | Rare | Mineur | Repris |
| Un véhicule de secours peut rester coincé contre un mur, puis disparaît quand on ne le voit plus | 1 bouchon sur 20 faits exprès | Mineur | Simulation, repris |
| Pendant la prise d'une rue, une balle perdue près d'une ambulance fait parfois monter la recherche au maximum | Prise de rue | Mineur | Repris ; en grande partie corrigé en V4 |
| Un voisin crie « Au secours » ou « Police ! » sans raison visible | Cambriolage | Mineur | Vu en jeu, cause non cherchée |

## Ouverts : maisons
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Un habitant qui dort derrière un mur n'entend pas le téléphone. Dans la même pièce, il se réveille aussitôt | Appel pendant un vol | Mineur | Vu en jeu, voulu |
| 8 meubles sur 292, collés à une fenêtre, se fouillent avec T au lieu de E | Cambriolage | Mineur | Repris |
| « Fourgon blindé en vue » s'affiche alors qu'on est dans une maison | Cambriolage | Mineur | Vu en jeu |
| Un commerçant reste immobile pendant qu'on le menace | Racket | Mineur | Repris |

## Ouverts : ville et voitures
| Ce que voit le joueur | Quand | Gravité | Comment on le sait |
|---|---|---|---|
| Une voiture laissée dans la rue devant la planque crée un bouchon : les conducteurs abandonnent leur voiture | Voiture mal garée | Gênant | Vu en jeu |
| Devant la villa 19, on entre de 17 cm dans un fourgon garé | Villa 19 | Mineur | Simulation. Corriger fermait une porte : laissé |
| La cinquième voiture d'un garage n'est pas dessinée | Plus de quatre voitures | Mineur | Repris, voulu |
| Le trajet conseillé à pied passe à travers des voitures garées | Itinéraire | Mineur | Repris |
| Un visiteur est mort en chemin une fois sur 54, sans explication. Jamais revu en 500 trajets | Rare | Mineur | Simulation. Une cause possible est corrigée, pas certain que ce soit elle |
| Le blessé couché dans une voiture garde son compte à rebours figé à 1:00 | Transport d'un blessé | Mineur | Vu en jeu |
| Des voitures restent parfois bloquées derrière une épave | Balade | Mineur | Repris de la V2 |
| Une petite saccade peut arriver quand on fait traverser la ville à une voiture | Trajet long | Mineur | Simulation : 20 ms au pire, 39 avant correction |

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
- Une partie de plus de trois jours de jeu, jouée à la main.
- Le jeu sur une machine plus lente que ce MacBook, ou dans un autre navigateur que Chrome.
