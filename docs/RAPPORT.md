# Clan : le rapport complet

> **Document remplacé** par l'encyclopédie du jeu (`docs/encyclopedie/`), plus complète et vérifiée dans le code. Celui-ci contient des erreurs de chiffres et n'est plus mis à jour. Les défauts à jour sont dans `docs/BUGS.md`.

Deuxième version, 24 décembre 2026, mise à jour après l'assemblage du téléphone.

**Comment lire les états**
- **Corrigé** : le code est changé, essayé, et le contrôle automatique du jeu passe.
- **En partie** : c'est mieux, mais il reste quelque chose.
- **Ouvert** : le défaut est toujours là.

Recharge http://localhost:5173 : tu as tes quatre corrections et le téléphone complet. Il s'ouvre avec P, sans rien ajouter à l'adresse.

## Sommaire
1. Le jeu en bref
2. Tes quatre signalements
3. Les commandes
4. Les fonctionnalités, une par une
5. Les comportements, un par un
6. Les bugs et défauts connus
7. Ce qui a été simplifié
8. Ce que personne n'a vraiment vérifié
9. Ce qui n'est pas dans le jeu

---

# 1. Le jeu en bref

Tu pars d'un garage avec 3 hommes et tu prends la ville, rue par rue. Tu diriges ton personnage en direct, vu de haut. Tu peux agir seul, avec tes hommes, ou les envoyer travailler à ta place.

- **Une ville d'un seul tenant**, sans chargement : 3 quartiers et 9 rues à prendre.
- **Un jour dure 24 minutes réelles.** Une partie neuve commence à 21 h.
- **Tu fais ce que tu veux.** L'épicerie est conseillée comme premier coup, jamais imposée.

**La boucle :** gagner de l'argent sale, le blanchir, acheter des biens, agrandir l'équipe, prendre des rues, et gérer la police et les ennemis que tout cela attire.

| Quartier | Gang | Rues |
|---|---|---|
| La Banlieue | Les petites frappes | Acacias, Moulin, Gare |
| Le Port | Les Dockers | Quai des Brumes, Docks, Conteneurs |
| Le Centre-ville | La Famille | Boulevard Lumière, Place du Marché, Casino |

---

# 2. Tes quatre signalements

### « Je ne vois pas ma voiture dans mon garage » : corrigé
- **Cause :** elle était dessinée dehors, derrière le toit du voisin.
- **Maintenant :** deux voitures sont dans la planque, deux dans l'allée. Aux biens utilisés comme garage, elles sont garées autour. On ne passe plus à travers.
- **Il reste :** la cinquième voiture ne s'affiche pas. Devant la villa, on peut entrer de 17 cm dans un fourgon garé.

### « La police ne m'attaque pas quand je tire dans la rue » : corrigé
- **Causes :** un tir comptait presque pour rien. Les policiers déjà sur une scène ignoraient les tirs. Les passants ne les remarquaient qu'à 22 m, et ma règle « personne ne m'a vu » avait aggravé ce point.
- **Maintenant :** un tir se remarque à 45 m. Un seul tir vu fait partir une patrouille, sur place en 20 secondes environ. Un policier qui te voit tirer crie aussitôt, puis tire vers 3 secondes si tu gardes ton arme.
- **Il reste :** dans 10 à 15 % des cas, la patrouille passe en voiture sans te voir.

### « Le mec prend la fuite, je ne peux pas le menacer » : corrigé
- **Cause :** il courait 0,1 seconde après t'avoir vu.
- **Maintenant :** il reste surpris 1 à 2 secondes. « Clic droit : le menacer » s'affiche. Si tu le vises, il lève souvent les mains, selon son caractère. **E** sert alors à exiger l'argent, et ne lance plus la fouille par erreur.
- **Il reste :** les bagarreurs résistent souvent (31 % seulement lèvent les mains). C'est voulu.

### « Pour un petit cambriolage, le balisage est trop intense » : corrigé
- **Cause :** presque tous les crimes recevaient la réponse prévue pour un meurtre.
- **Maintenant :** la réponse suit la gravité.

| Crime | Réponse de la police |
|---|---|
| Vol de voiture | Un agent, 35 s |
| Cambriolage | Une voiture, deux agents, 45 s (158 avant), sans ruban |
| Braquage, agression | Un inspecteur en plus, curieux écartés, 80 s |
| Incendie | Un ruban en plus, 90 s |
| Meurtre, enlèvement | Tout : ruban, inspecteur, équipe technique, 120 s |

---

# 3. Les commandes

Lettres données pour un clavier AZERTY. Tout se change dans les réglages.

### Ton personnage
| Touche | Action |
|---|---|
| Z Q S D ou flèches | Bouger |
| Souris, clic gauche, clic droit | Regarder, attaquer, viser ou menacer |
| Maj | Courir |
| C ou Ctrl | S'accroupir, sans bruit |
| E, T | Agir, voir l'action suivante |
| 1 à 4, R | Choisir une arme, recharger |
| A, H | Lancer ou utiliser l'accessoire, se soigner |
| N, I | Cagoule, sac et tenue |
| K | Se rendre |
| F, G, V, B | Équipe : suivez-moi, tenez, attaquez, repli |
| W, X, molette | Tourner la caméra, zoomer |
| Tab, U | Grande carte, mini-carte |
| O | Affaires : contrats, dossiers, journal |
| P | Téléphone |
| Espace | Pause active |

### En pause, ou avec tes hommes seuls
Tu sélectionnes à la souris et tu donnes des ordres au clic droit : aller, se couvrir, tirer, clouer au sol, lancer, soigner, porter, fouiller, recharger, feu libre, halte, monter en voiture (Y), repli. Les ordres passent même quand le jeu est arrêté.

---

# 4. Les fonctionnalités, une par une

## 4.1 Ton personnage
- **Compétences de 1 à 20 :** tir, corps à corps, discrétion, débrouille, effraction. Elles montent quand tu t'en sers.
- **Dirigé à la main**, il vise mieux qu'un homme de même niveau et encaisse 35 % de dégâts en moins.
- **Seul**, tu es discret et tu gardes tout. **En équipe**, tu es plus fort, mais plus voyant, et chaque homme prend sa part.
- **À terre avec tes hommes :** le plus proche te relève dès que c'est calme.
- **À terre seul :** tu te réveilles à l'hôpital, sans l'argent sale que tu portais ni l'arme en main.
- **Jamais perdus dans ce cas :** l'argent propre, les biens et l'équipement rangé.

## 4.2 Le combat
- Temps réel, avec pause quand tu veux.
- **Couverture :** basse, 40 % de chances en moins d'être touché ; haute, 65 %. Prise de côté, elle ne sert plus.
- **Blessures :** la jambe ralentit, le bras fait mal viser, le torse saigne.
- **Un homme à terre a 60 secondes.** Tu peux le soigner ou le porter.
- **Armes :** mains nues, couteau, batte, pistolet, revolver, pistolet-mitrailleur, fusil à pompe, fusil d'assaut, fusil de précision.
- **Équipement :** gilet, gilet lourd, trousse, Molotov, fumigène, bouclier.
- **Butin en 5 raretés.** Un objet légendaire est garanti après 250 coffres ou chefs au plus. Les doublons se démontent en pièces, qui servent à changer un bonus.

## 4.3 Ton équipe
- **3 hommes au départ, 8 au maximum** avec le dortoir au niveau 5.
- Chacun a ses compétences, 2 traits de caractère et une loyauté de 0 à 100.
- **La paie tombe toutes les 10 minutes.** Un homme mal payé perd sa loyauté. Sous 20, il peut partir avec son arme.
- **3 hommes au maximum** suivent ton personnage.

### Les envoyer travailler
Depuis la carte ou le téléphone, 3 missions à la fois, en mode prudent ou agressif. Tu vois avant l'envoi les chances, la durée, le gain et le risque.

| Mission | Durée de base | Gain de base |
|---|---|---|
| Attaquer une rue | 4 min | 450 à 900 $ |
| Défendre une rue | 3 min | 60 à 160 $ |
| Racketter | 2 min | 200 à 350 $ |
| Cambrioler | 5 min | 220 à 440 $ |
| Escorter | 3 min 30 | 190 à 340 $ |
| Surveiller | 4 min | Des renseignements |

Si ça tourne mal, tu reçois une alerte et tu peux les rejoindre. La scène devient alors un vrai combat.

## 4.4 La planque
Cinq pièces, 5 niveaux chacune :
- **Dortoir :** plus d'hommes, plus loyaux.
- **Atelier :** plus de pièces au démontage, bonus moins chers à changer.
- **Infirmerie :** guérison plus rapide.
- **Armurerie :** jusqu'à 50 % de munitions en plus.
- **Bureau :** jusqu'à 20 % de revenus en plus.

## 4.5 Les rues et les gangs
- Pour prendre une rue, tu entres dans sa zone et tu la tiens 20 secondes. Éliminer tout le monde n'est pas obligatoire.
- Une rue rapporte de l'argent et peut accueillir un business.
- **Le gang contre-attaque**, avec 2 minutes d'alerte et au moins 6 minutes entre deux attaques. Si personne ne vient défendre, la rue est perdue.
- **Un chef par quartier.** Le battre et tenir une rue te donne le contrôle du quartier.
- Une rue du Port ou du Centre ouvre un relais, un local où commencer et finir une sortie.
- Les gangs se battent aussi entre eux.

## 4.6 Les business
Cinq types, 10 niveaux, un seul exemplaire de chacun. Ils produisent aussi quand tu ne joues pas : moitié du rythme, 8 heures au maximum.

| Business | Prix en argent | Blanchiment par jour au début |
|---|---|---|
| Garage | 600 $ | 500 $ |
| Bar | 900 $ | 550 $ |
| Prêteur sur gages | 1 400 $ | 650 $ |
| Entrepôt | 1 700 $ | 750 $ |
| Salle de jeux | 2 600 $ | 1 000 $ |

Il faut aussi des matériaux et de l'influence.

## 4.7 Les cambriolages
1. **Repérer.** Observe la maison pour connaître ses habitants, leurs horaires, l'alarme et le butin probable.
2. **Entrer.** Porte forcée (rapide, bruyante), crochetage (discret, petite épreuve d'adresse), fenêtre ou clé.
3. **Fouiller.** Chaque meuble prend quelques secondes et ton sac est limité. Le bruit est dessiné au sol.
4. **Gérer l'habitant.** Le menacer, exiger l'argent, obtenir le silence, le faire partir.
5. **Sortir** avant la police si l'alarme ou un appel est parti. Une fenêtre peut servir de fuite.
6. **Revendre** chez un receleur : le Brocanteur, le Marin ou la Galeriste (à débloquer). Leurs prix et leurs goûts changent.

Les logements ont quatre niveaux, de modeste à luxe. Il n'y a plus rien à voler pendant 3 jours de jeu dans une maison cambriolée, et sa serrure est renforcée dès que le vol est connu. Il y a 13 sortes d'objets, de la montre à l'œuvre rare.

## 4.8 Les autres coups
- **Épicerie de nuit :** ouverte de 9 h à 3 h, à refaire après 2 minutes.
- **Passant ou commerce :** vise, puis exige l'argent.
- **Racket :** 7 commerces. Menace, ou propose ta protection. Trop demander ruine le commerçant ou le pousse vers la police.
- **Fourgon blindé :** il roule vraiment en ville, avec 2 convoyeurs.
- **Entrepôt du Port** et **bijouterie**, avec alarme.
- **Livraison :** 420 $, et 250 $ de plus si le fourgon est intact.
- **Événements de rue :** bagarre entre gangs, homme à recruter, voiture de luxe, vendeur d'armes, indic, commerçant agressé, descente chez un rival.

## 4.9 Les voitures
- Tu peux voler et conduire presque tout. 4 places, 6 dans un fourgon.
- Les passagers tirent par les fenêtres. La carrosserie protège, puis fume, puis explose.
- **6 modèles à vendre**, neufs, en argent propre.
- Une voiture volée reste recherchée tant qu'elle n'est pas repeinte (180 $).

## 4.10 Argent sale et argent propre
- Les coups rapportent de l'argent **sale**. Il paie les hommes, les armes et les pots-de-vin.
- Les biens et les voitures neuves demandent de l'argent **propre**.
- Tes business et tes locations blanchissent un montant limité par jour, contre 20 %.
- **Si tu dépasses, le soupçon monte :** contrôle, puis bien gelé, puis bien saisi. Un avocat le fait redescendre plus vite.
- L'argent sale gardé à la planque peut être volé ou saisi.

## 4.11 L'immobilier
**20 biens à vendre.** Un seul usage à la fois : planque, atelier, garage, logement de l'équipe ou location.

| Bien | Prix de base |
|---|---|
| Studio | 6 500 $ |
| Appartement | 14 000 $ |
| Maison | 28 000 $ |
| Local commercial | 40 000 $ |
| Entrepôt | 65 000 $ |
| Villa | 200 000 $ |

- **6 profils de locataires :** tranquille, exigeant, curieux, fauché, bavard, débrouillard. Ils paient, se plaignent, partent ou remarquent des choses. L'un d'eux peut devenir informateur, recrue ou témoin.
- **Une agence** peut tout gérer contre une commission.
- **Squat :** un seul à la fois, à aménager par étapes. L'expulsion menace avec le temps.

## 4.12 La carte
- **Mini-carte** en bas à gauche, orientée comme la caméra. Tu es la flèche au centre.
- **Grande carte** avec filtres, recherche, 5 repères personnels et envoi d'équipe.
- **Clic droit :** itinéraire, avec distance.
- **À l'intérieur**, elle devient le plan des pièces déjà vues.
- Un quartier inconnu se découvre en marchant ou en payant un informateur.

## 4.13 Jour, nuit et météo
- Aube, journée, crépuscule et nuit, chacun avec sa lumière.
- **7 temps :** pluie, averse, brume, accalmie, ciel dégagé, nuages, orage.
- La pluie efface les traces, la brume cache, l'orage couvre le bruit, et la chaleur fait découvrir un corps plus vite.

## 4.14 Contrats et vengeances
- **5 commanditaires, 12 contrats écrits**, puis des contrats créés par le jeu.
- **Objectifs :** éliminer, faire peur, voler, faire disparaître une preuve, ramener vivant, faire quitter la ville.
- **3 approches :** discrète, frontale, indirecte. Pour la discrète, tes hommes comptent comme des témoins : viens seul.
- Tu peux trahir la cible ou le commanditaire.
- **Vengeance :** un proche d'une victime peut te dénoncer, te tendre une embuscade, payer un tueur ou s'allier à un rival. Un avertissement vient toujours avant. Tu peux payer, t'expliquer, protéger ou aider à partir. Deux au maximum en même temps.

## 4.15 Enquêtes, procès et prison
- Chaque affaire a un **dossier** avec ses indices : témoin, arme, voiture, objet revendu, corps, trace, vêtement, téléphone.
- **Tu peux agir :** intimider ou payer un témoin, te débarrasser de l'arme, repeindre la voiture, accuser un rival, corrompre l'inspecteur. Chaque action peut se retourner contre toi.
- **Dossier complet et à ton nom :** mandat, perquisition, puis arrestation.
- **Procès en 3 choix**, avec 3 avocats possibles : relaxe, amende ou prison.
- **Prison jouable :** te faire des alliés, gagner du respect, travailler, appeler l'équipe, recruter, t'évader. Tu peux aussi passer la peine en accéléré.
- Une condamnation ne prend jamais plus de 20 % de ta fortune.

## 4.16 Le téléphone (P)
Le jeu continue quand il est sorti : tu marches lentement, sans courir ni tirer. Un coup reçu le range.

| Application | À quoi elle sert |
|---|---|
| Contacts, Appels | Appeler, voir l'humeur et la relation |
| Messages | Répondre en un clic, ajouter un lieu à la carte |
| Équipe | Voir, envoyer et rappeler tes hommes |
| Banque | Argent propre, entrées et dépenses. Le sale est dans une note cachée |
| Photo | Repérer une maison, confirmer une cible, garder un moyen de pression. 30 photos |
| Marché noir | Outils et reventes, avec rendez-vous ou livraison. Parfois un piège |
| Annonces | Voitures, biens et objets volés. Vendre en ligne attire plus la police |
| Garage | Retrouver une voiture et se la faire amener |
| Carte, Agenda, Actus | La carte, tes échéances, les nouvelles du quartier |
| Contrats | Offres qui s'effacent après lecture |
| Radio de police | À acheter (1 200 $). Annonce patrouilles et appels, avec un peu de retard |
| Réglages | Sonnerie, silencieux, fond d'écran, coque, acheter ou jeter un téléphone |

### Qui tu peux appeler
Tes hommes, tes amis, un receleur, un avocat, un médecin (250 $), un mécanicien, un informateur, un rival. Celui qui vient fait vraiment le trajet, visible sur la carte.

### Tes six amis
Tu les croises dans la rue avant d'avoir leur numéro. Chacun a une histoire en 3 étapes.

| Ami | Où le croiser | Ce qu'il t'apporte |
|---|---|---|
| Nadia, serveuse | Bar des Marins | Les adresses d'un quartier |
| Marco, chauffeur | Épicerie | Il vient te chercher en voiture |
| Elias, infirmier | L'hôpital, en Banlieue | Des soins gratuits |
| Rita, boxeuse | Une maison de la Banlieue | Du progrès au corps à corps |
| Inès, photographe | Kiosque | Une meilleure réputation |
| Bruno, docker | Cantine du Port | Une trêve de 8 minutes avec les Dockers |

**Paliers de relation :** 40 pour un service, 65 pour une aide au combat, 85 pour un cadeau ou une mission.

### Les 15 événements
Un homme encerclé, un ami endetté, un commerçant qui te prévient de la police, un rival qui veut te voir seul, un inconnu qui a ta photo, un faux numéro utile, une avance sur salaire, un ami en panne, un receleur pressé, une rue mal gardée, une belle voiture, un avocat qui annonce une perquisition, une menace, un témoin qui hésite, le proche d'une victime.

Il y en a environ 1,7 par demi-heure. Tu peux toujours refuser ou ignorer, avec une conséquence.

### Le téléphone comme danger
- **Écoute :** à force de traiter des affaires dessus, ton numéro est surveillé. Des signes te préviennent. Jette-le.
- **Traçage :** très recherché (niveau 2 ou plus), un téléphone allumé fait suivre la zone de recherche. Éteins-le.
- **Jetable :** 60 $, 10 appels, sans répertoire ni applications.
- **Arrêté**, tu le perds. Ce qu'il contient peut devenir un indice.
- **Téléphone d'une victime :** réponds à ses proches pour gagner du temps, ou éveille leurs doutes.

## 4.17 Progression
- **55 jalons**, de « Premier coup » à « Une légende ».
- **Prestige :** avec 3 quartiers contrôlés et les 20 biens, tu peux quitter la ville. Tu gardes 2 hommes, 1 objet et des points permanents, et tu recommences dans une ville 20 % plus dure. **15 améliorations** à acheter.

---

# 5. Les comportements, un par un

## 5.1 Les habitants
Le jeu suit 400 habitants, avec un nom, un logement, un métier, des proches et un emploi du temps.

| Caractère | Face à toi |
|---|---|
| Peureux | Se cache ou s'enfuit. Face à une arme pointée, il obéit presque toujours |
| Coopératif | Obéit presque toujours |
| Courageux | Appelle la police, se bat parfois |
| Bagarreur | Se bat |
| Malin | Fait souvent semblant d'obéir |

- **Trois états visibles :** calme, méfiant, alerté. Un méfiant va d'abord vérifier.
- **Surpris**, il a 1 à 2 secondes d'arrêt. Le bagarreur réagit le plus vite, le peureux le plus lentement.
- **L'appel à la police** prend 5 secondes et tu peux l'interrompre.
- **Un civil qui se bat** s'arrête après 3 ou 4 coups si tu ne te défends pas.
- **Mémoire :** jusqu'à 8 souvenirs. Une ancienne victime te reconnaît. Les nouvelles circulent entre proches et se déforment.
- **La nuit et sous l'averse**, les rues se vident.

## 5.2 La foule
- Jusqu'à 120 passants dans la rue, dont 6 détaillés à la fois.
- Devant une arme : regarder, filmer, lever les mains, fuir ou appeler. La panique se transmet, puis retombe.
- **Réputation par quartier**, de -100 (terreur) à +100 (respect). Le respect donne moins de témoins et de meilleurs prix. La terreur facilite le racket, mais attire plus d'appels.

## 5.3 La police sur le moment

| Niveau | Recherche | Ce qui arrive |
|---|---|---|
| 1 | 20 | Une voiture, 2 agents |
| 2 | 45 | 2 voitures, fusils à pompe, barrages |
| 3 | 75 | Unité d'intervention, boucliers, fumigènes |

- **Personne ne t'a vu, la police ne sait pas que c'est toi.** Un crime non vu ne fait pas monter la recherche. L'enquête peut avancer, mais sans ton nom, donc sans mandat.
- **Entendu mais pas vu :** elle vient vérifier. Elle t'arrête si tu te trahis : arme en main, vêtements tachés, ou encore dans la maison.
- **Avec une cagoule :** la recherche monte, mais le dossier reste sans nom.
- **Arme rangée aussitôt :** tu es arrêté, le plus souvent sans tir. **Arme gardée :** ils tirent vers 3 secondes.
- **Elle cherche où elle t'a vu**, pas où tu es vraiment.

### Tes chances après un seul incident
Mesuré en début de partie avec des robots, qui réagissent mieux qu'un humain.

| | À pied | En voiture | Si tu restes sur place |
|---|---|---|---|
| Un tir vu | 86 % | 91 % | 5 à 21 % |
| Un meurtre devant témoins | 81 % | 82 % | 0 à 1 % |

## 5.4 La police qui enquête
- **3 caractères d'inspecteur :** acharné (rapide, incorruptible), corruptible, méthodique.
- **Une chance sur quatre** qu'un témoin parle à la police sur place, quel que soit leur nombre. Un policier qui a vu parle toujours.
- **Ce qui met ton nom au dossier :** un témoin de ton visage, une arrestation sur place, l'arme du crime sur toi, une voiture recherchée, un objet revendu, des vêtements tachés, une action ratée.
- **Sans nom**, l'affaire finit classée.
- **Avec un mandat**, les agents te laissent 8 secondes pour te rendre avant de tirer.

## 5.5 Après un meurtre sans témoin

| Temps réel | Ce qui se passe |
|---|---|
| 1 min | Le téléphone sonne, la lumière reste allumée |
| 3 min | Un collègue passe, et entre parfois |
| 3 à 6 min | Un proche sonne, regarde, peut entrer |
| 6 à 9 min | Les voisins se plaignent |
| 9 min si tu ne fais rien | La police force la porte |

- En simulation, le corps est trouvé vers 5 minutes en général. Avec quatre gestes pour gagner du temps, vers 11 min 30.
- Viennent ensuite l'ambulance, la police, l'inspecteur, puis les techniciens. Le corps est emporté couvert.
- Suivent les scellés, les fleurs, l'enterrement, puis de nouveaux habitants.

## 5.6 Les gangs
- Ils se couvrent, contournent, appellent des renforts et fuient quand leur moral casse.
- Ils ne te poursuivent pas loin de leur rue.
- Un garde te somme pendant 5 secondes si tu n'as pas d'arme, puis frappe, puis tire.
- **Petites frappes :** peu organisées. **Dockers :** groupés, fusils à pompe. **La Famille :** tireurs précis.

## 5.7 Tes hommes
- Ils te suivent, s'écartent devant toi et te relèvent au calme.
- En balade, ils ne tirent jamais les premiers sur quelqu'un qui n'attaque pas.
- Un homme paniqué cherche un abri proche.
- **Appelés au téléphone**, ils viennent à pied ou en voiture. Un homme peut être absent, blessé, en mission ou fâché.

## 5.8 La circulation
- Les voitures respectent les feux, les distances et les passages piétons, et klaxonnent.
- Aux coups de feu, elles font demi-tour, fuient ou sont abandonnées.
- Les secours contournent les bouchons.

## 5.9 Comment ça marche : du crime à l'arrestation

### Étape 1 : qui t'a vu ?
Quand tu tires, frappes ou renverses quelqu'un, le jeu cherche qui pouvait te voir.
- **Il faut être assez près :** 22 m pour un geste, 45 m pour un coup de feu, un peu moins par mauvais temps. Un mur bloque la vue.
- **Comptent :** les passants, les habitants éveillés et les policiers.
- **Ne comptent pas :** les gangs, tes visiteurs du téléphone et la personne que tu vises. Mais une victime qui survit peut parler.

### Étape 2 : ce que le témoin retient
- **Ton visage** à moins de 9 m, **ta tenue** à moins de 16 m, et ta voiture.
- Ce souvenir s'efface peu à peu. Cagoule et changement de tenue brouillent la description.

### Étape 3 : l'alerte
- **Un habitant** met 5 secondes à appeler. Tu peux l'arrêter pendant ce temps.
- **Un passant** effrayé appelle parfois, après 6 à 14 secondes.
- **Quelqu'un a seulement entendu :** la police va voir le lieu, mais tu n'es pas recherché.
- **Quelqu'un t'a vu :** ta recherche monte et la patrouille part.

### Étape 4 : la zone de recherche
C'est la zone dessinée sur la carte quand la police te perd de vue.
1. Elle apparaît autour du dernier endroit où un policier t'a vu, avec 24 m de rayon.
2. Elle grandit de 1,2 m par seconde, jusqu'à 90 m.
3. Un agent à pied sur deux y cherche après 20 secondes environ, les autres gardent la rue. Ils y vont tous si ton téléphone est suivi. Chacun choisit un point, plutôt près du centre et loin de ses collègues, y va, regarde, puis passe au suivant.
4. Si un policier te revoit, la zone se recentre sur toi.
5. **Téléphone allumé, à partir du niveau 2 :** la zone est presque deux fois plus petite et grandit moins vite. Après 20 secondes, elle te suit toutes les 10 secondes, avec un décalage. Elle ne donne jamais ta position exacte.
6. **Pour t'échapper :** éteins le téléphone, sors de la zone et casse les lignes de vue. La recherche commence à baisser après 4 secondes hors de vue, sauf si une patrouille est déjà en route.

### Étape 5 : la scène de crime
1. La première voiture vient par les vraies rues.
2. Les agents sécurisent le lieu et interrogent ceux qui ont vu. Il y a une chance sur quatre que quelqu'un parle, quel que soit leur nombre. Un policier parle toujours.
3. Pour une affaire grave, l'inspecteur est appelé 30 secondes après la police et arrive à 55 secondes au plus tôt, l'équipe technique à 75 secondes au plus tôt.
4. Si tu reviens armé ou taché sur les lieux, tu peux être arrêté.

### Étape 6 : le dossier
Chaque indice ajoute des points. À 100, avec ton nom, le mandat est signé.

| Indice | Points | Combien de temps il compte |
|---|---|---|
| Témoin | 35 | 30 min |
| Arme | 35 | Toujours |
| Corps | 30 | Toujours |
| Voiture | 25 | 40 min |
| Vêtement taché | 20 | Toujours |
| Téléphone | 20 | Toujours |
| Objet revendu | 15 | 30 min |
| Trace au sol | 10 | 8 min |

Exemple : un témoin, l'arme et le corps font 100. Sans rien qui mène à toi, il n'y a pas de mandat.

### Les rumeurs
Un habitant raconte ce qu'il sait à ses proches, toutes les 45 à 120 secondes environ. À chaque fois, le récit se déforme un peu. Une rumeur peut arriver à la police et faire avancer un dossier, mais elle ne suffit pas à donner ton nom si personne ne t'a vu.

### Quand les événements arrivent

| Événement | Rythme en temps réel |
|---|---|
| Événement de rue | Toutes les 3 à 5 minutes |
| Combat entre gangs | Toutes les 9 à 15 minutes |
| Événement au téléphone | Le premier vers 10 minutes, puis toutes les 13 à 21 minutes |
| Changement de météo | Toutes les 1 min 30 à 8 minutes : l'orage est le plus court, le ciel dégagé le plus long |
| Contre-attaque sur une rue | Au moins 6 minutes entre deux, avec 2 minutes d'alerte |

Un événement au téléphone attend en général que tu sortes d'une situation tendue.

---

> **Tous les autres systèmes** sont expliqués de la même façon dans `docs/GUIDE.md`, en 35 chapitres.

# 6. Les bugs et défauts connus

Liste vérifiée après l'assemblage. **Aucun bug connu n'empêche de jouer.** La liste détaillée, avec la façon dont chaque défaut a été trouvé, est dans `docs/BUGS.md`.

## Gênants, encore ouverts
| Ce que tu vois | État |
|---|---|
| Une voiture de police peut te renverser si tu as tiré dans les 10 dernières secondes. Immobile ou mains en l'air, tu ne risques rien | Ouvert : c'est une règle, à trancher |
| Un ami appelé à pied peut se faire tirer dessus en traversant la rue d'un gang | Ouvert. En voiture, le gang le laisse passer, même arrêté dans un bouchon, sauf s'il tire ou renverse un des leurs |
| Au premier braquage de l'épicerie, le garde prévient avant de tirer. Si tu attaques le premier, il n'y a plus de sommation et tu peux tomber très vite | Ouvert |
| Un écran blanc figé, vu une fois, jamais reproduit | Cause possible : une horloge qui recule. Garde ajoutée, lien non prouvé |
| Après des tirs, la patrouille passe parfois en voiture sans te voir (10 à 15 %) | Ouvert |

## Mineurs, encore ouverts

**Téléphone**
- Un appel sonne 12 secondes : on peut le manquer en pleine action.
- Un rappel manqué peut sonner un à deux jours de jeu plus tard.
- Un homme appelé arrive parfois avec un peu de vie en moins.
- Téléphone saisi ou déchargé, tu peux passer une demi-heure sans événement.

**Police et crimes**
- Deux tirs en l'air suffisent pour le niveau 2 de recherche.
- Un véhicule de secours peut rester coincé contre un mur, puis part hors de ta vue.
- Un voisin crie parfois « Police ! » sans raison visible.

**Maisons et ville**
- La cinquième voiture du garage ne s'affiche pas.
- Un passant peut encore traverser une voiture laissée sur le trottoir.
- Une épave cernée par des voitures abandonnées peut rester sur place, et un camion de secours en travers d'une rue étroite ne repart que hors de ta vue.
- Sur un écran Retina en qualité haute, l'image est à la limite de la carte graphique.
- Fermer le jeu pendant un bilan ou au poste peut faire perdre les suites du dernier instant.
- Un visiteur est mort en chemin une fois, sans explication trouvée.

**Combats et argent**
- Un même combat peut être plus ou moins dur d'une fois à l'autre.
- Un seul objet cher peut vider le budget du jour d'un receleur.
- La nuit, la cible d'un contrat peut être chez elle, ailleurs que sur le repère.

## Équilibrage à surveiller
- **Rue des Acacias :** trop facile à deux ou trois.
- **Contrats du début :** 30 % moins rentables que les cambriolages si tu gardes ton argent sur toi.
- **Première affaire sérieuse :** vers 40 à 50 minutes, au lieu d'une heure.
- **Quitter la ville :** possible en 22 à 29 heures, au lieu de 40.

## Corrigés pendant la passe de réparation, fin décembre 2026
Les 71 lignes de ta liste ont un état final dans `docs/BUGS.md`. Ce que tu remarqueras le plus :
- Une voiture mal garée devant la planque ne bloque plus la rue : les autres doublent ou font demi-tour.
- Un ami appelé en renfort suit, se bat, puis repart.
- La nuit, un dormeur peut entendre qu'on force sa porte.
- Dans une boutique ouverte, sans arme, tu es un client.
- Une équipe prudente ne ruine plus un commerçant.
- Être arrêté avec un petit dossier n'est jamais plus avantageux que sans.
- La police fouille ton lieu le plus proche du crime, planque de départ comprise.
- Un robot a joué trois fois 20 jours, sans aucun plantage.

## Corrigés pendant l'assemblage
- Le plantage rare pendant une arrestation.
- Un homme appelé au téléphone qui t'empêchait de rentrer ou de finir un contrat.
- Téléphone éteint, la police cherchait hors de la zone dessinée.
- Le téléphone d'une victime disparaissait sans te prévenir.
- **E** volait la voiture d'à côté, ou menaçait le commerçant au lieu de parler à ton ami.
- Le vendeur d'un rendez-vous s'arrêtait trop loin pour conclure.
- Un rendez-vous piégé n'était jamais annoncé.
- À terre, tu ne voyais plus les policiers.
- Le prix n'était pas indiqué avant de payer un témoin.

---

# 7. Ce qui a été simplifié

- **Intérieurs :** un seul étage.
- **Commissariat et tribunal :** de courtes scènes à choix. Seule la prison se joue librement. Aucun n'a de bâtiment propre dehors.
- **« Quelques jours »** de deuil ou de scellés durent 5 à 10 minutes réelles.
- **Les 400 habitants** sont calculés, mais pas tous visibles en même temps.
- **Un ami qui vient te chercher** te laisse le volant.
- **Une photo** retient ce qu'elle montre, pas une vraie image.
- **Marché noir :** ni armes ni faux papiers, car rien dans le jeu n'en fixe encore la vente.
- **Absents du téléphone :** prêts, virements, famille, conquêtes et billard.

---

# 8. Ce que personne n'a vraiment vérifié

- **Aucun humain n'a joué une longue partie.** Le rythme et la difficulté viennent surtout de robots.
- **Les sons** n'ont jamais été écoutés. Ils sont créés par le code.
- **13 des 15 événements du téléphone** n'ont pas été joués du début à la fin à l'écran. En simulation, tous se terminent.
- **Quitter la ville** a surtout été testé en simulation.
- **Un autre ordinateur ou un autre navigateur** que Chrome sur ton MacBook.
- **La mise en ligne** n'a jamais été faite.

**Ce qui a été vérifié à la fin :** une partie neuve d'environ 12 minutes, tes quatre signalements, le téléphone d'un bout à l'autre et les anciennes sauvegardes. Le jeu tient 60 images par seconde et se charge en 11,5 Mo.

---

# 9. Ce qui n'est pas dans le jeu

- Le Quartier d'affaires, la Vieille ville et le parrain final.
- Le classement et les comptes en ligne.
- Le jeu sur mobile et à la manette.
- La descente de police de niveau 4 sur la planque.
