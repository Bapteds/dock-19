Tu es le chef d'orchestre de la suite du jeu : **une vraie vie**. J'arrive en ville sans rien, je dors dehors, je mange ce que je trouve, puis je grimpe : un squat, un garage, une équipe, une maison que je meuble moi-même. Autour de moi, la rue vit, et la police me cherche pour de vrai.

Ce document contient **tout ce qui reste à faire après la grande carte**, en cinq parties qui s'enchaînent toutes seules. Il remplace les anciens prompts « vraie vie » et « cachette » : si tu les trouves ailleurs, ignore-les.

Tu délègues aux agents de `.claude/agents/`, tous en Opus 5.6, et tu n'écris pas le code toi-même. Dans une vague, lance tous les agents dans un seul message. Chaque consigne contient l'objectif, les sections du document concernées et le résultat attendu, car l'agent ne voit pas cette conversation.

# Quand commencer

**Seulement quand la grande carte est finie** : dernière vague terminée, enregistrée dans git sur la branche `grande-carte`, `npm run check` réussi.

- **Si la grande carte est encore en cours**, ne commence rien et n'interromps rien. Vérifie que ce document est dans `docs/PROMPT-SUITE.md` (sinon, demande-moi de l'y mettre), ajoute dans `CLAUDE.md` la ligne « Après la grande carte : lire `docs/PROMPT-SUITE.md` et l'exécuter en entier, sans attendre de relance », puis reprends la grande carte là où elle en était. Ses arrêts pour me faire essayer restent valables : c'est moi qui choisis la conduite et les caméras.
- **Dès qu'elle est finie**, enchaîne sur l'étape 0, sans me demander.

# Comment avancer sans moi

Je ne serai pas toujours là. **Ne t'arrête pas entre les vagues ni entre les parties.**

- **Le carnet de route.** Crée `docs/SUITE.md` : la liste des vagues, leur état, la prochaine action, les choix faits. Mets-le à jour à la fin de chaque vague. Ajoute son nom dans `CLAUDE.md`. Si la conversation est résumée, coupée ou relancée, relis `docs/SUITE.md`, puis seulement la partie en cours de ce document, et reprends au bon endroit.
- **À essayer.** Crée `docs/A-ESSAYER.md` : pour chaque partie finie, la commande pour jouer et 3 à 5 choses à faire, en une phrase chacune. J'essaierai quand je veux. Si je te fais une remarque, corrige-la d'abord, puis reprends.
- **Revenir en arrière.** Un commit par vague, et un tag git à la fin de chaque partie : `suite-1-vivre`, `suite-2-maison`, `suite-3-histoire`, `suite-4-rue`, `suite-5-police`.
- **Vérifier à ma place.** À la fin de chaque partie, `integrateur` lance le vrai jeu, joue la liste « Terminé quand » de la partie, prend une capture par point et corrige ce qui ne marche pas. Ne dis jamais « fait » pour un point que tu n'as pas vu marcher.
- **Arrête-toi seulement si** : `npm run check` échoue encore après deux essais de réparation, une sauvegarde serait perdue, ou il reste du travail non enregistré que tu ne reconnais pas. Dis-moi alors quoi, en trois lignes.
- **Une question ?** Choisis toi-même la solution la plus simple qui respecte le document, note-la dans `docs/DECISIONS.md`, et continue.

# Étape 0 : état des lieux (toi seul)

1. Lis `CLAUDE.md`, `docs/DECISIONS.md`, `docs/BUGS.md`, `docs/GDD-GRANDE-CARTE.md` et les types partagés. Dans `docs/encyclopedie/`, lis seulement les passages utiles à la partie en cours, au moment où tu la commences.
   Le code fait foi : si ce document le contredit, adapte le document et note-le dans `docs/DECISIONS.md`.
2. Lance `npm run check`. S'il échoue, répare d'abord avec `integrateur`.
3. **Trouve tout ce qui suppose que j'ai une planque ou une équipe** : départ de sortie, retour, dépôt de l'argent, hommes de départ, filet de sécurité, panneaux, jalons à toucher, hôpital, prison, charge du téléphone, amis, conseils. Cette liste guide `architecte` : c'est le plus gros risque du projet.
4. Regarde comment sont faits aujourd'hui l'intérieur de la planque, celui des maisons à cambrioler et celui des biens que j'achète. Note ce qui se visite à pied et ce qui n'est qu'un écran.
5. Mets de côté une copie d'une vraie sauvegarde. Pose le tag git `avant-suite`, crée la branche `suite` depuis `grande-carte`. Découpe la partie « Document de design » en six fichiers : `docs/GDD-VIVRE.md`, `docs/GDD-MAISON.md`, `docs/GDD-HISTOIRE.md`, `docs/GDD-RUE.md`, `docs/GDD-POLICE.md`, `docs/GDD-EQUILIBRE.md` (section F, valable pour toutes les parties).
6. Si un agent manque pour un domaine, crée-le sur le modèle des autres : `dev-besoins` (faim, sommeil, courses), `dev-maison` (meubles, livraison), `dev-histoire` (récit, cinématiques), `dev-evenements` (événements de rue). Si un agent cité n'existe pas ou a changé de nom, donne son travail à celui qui possède le dossier concerné.

# Les vagues

**Vague 1, les fondations.** `architecte` seul. Il lit tout le document de design et prépare les cinq parties d'un coup : types, commandes, événements, stubs qui compilent, migration des sauvegardes, trois emplacements de partie, modèles à faire dans `docs/ASSETS.md`. Règle centrale : **j'ai toujours une « base courante »**, qui peut être un simple coin de rue. Aucun système ne suppose plus qu'il existe une planque ou un homme.

**Partie 1, vivre (sections A).**
- **Vague 2.** Besoins, sommeil, nourriture, courses, cuisine, hygiène. En parallèle : `dev-besoins`, `dev-economie`, `dev-monde` (magasins), `dev-pnj` (caissiers, clients), `dev-ui`, `dev-rendu`, `dev-son`, `blender-objets`. Puis `integrateur`.

**Partie 2, chez moi (sections B).**
- **Vague 3.** Intérieurs où je marche, mode décoration, meubles qui servent. D'abord 12 meubles qui marchent de bout en bout, puis le reste du catalogue. En parallèle : `dev-maison`, `dev-immobilier`, `dev-ui`, `dev-rendu`, `blender-interieurs`, `blender-objets`. Puis `integrateur`.
- **Vague 4.** Commande au téléphone, camion et livreurs, vie à la maison, chien. Agents : `dev-maison`, celui du téléphone, `dev-monde`, `dev-pnj`, `dev-son`, `blender-objets`, `blender-personnages`. Puis `integrateur`.

**Partie 3, l'arrivée et l'histoire (sections C).**
- **Vague 5.** Création du personnage, première cinématique, chapitres 0 à 3, vie dans la rue, petits boulots. En parallèle : `dev-histoire`, `dev-besoins`, `dev-pnj`, `dev-monde`, `dev-ui`, `dev-rendu` (cinématiques), `dev-son`, `blender-personnages`. Puis `integrateur`.
- **Vague 6.** Chapitres 4 à 8, fins, liens avec les gangs et les jalons. Mêmes agents, plus `dev-ia` et `equilibrage`. Puis `integrateur`.

**Partie 4, la rue vivante (sections D).**
- **Vague 7.** Le braquage et la dépanneuse (D1, D2) : `dev-pnj`, `dev-monde`, `dev-enquete`, `dev-ui`, `dev-rendu`, `dev-son`. Puis `integrateur`.
- **Vague 8.** Événements, petites scènes, réactions, armes au sol (D3 à D6) : `dev-evenements`, les mêmes agents, celui du combat et du butin, `dev-ia`, `blender-objets`, `equilibrage`. Puis `integrateur`.

**Partie 5, la police et les cachettes (sections E).**
- **Vague 9.** La police cherche vraiment, se cacher en ville (E1 à E3) : les agents de la police, des enquêtes, du monde, de l'interface, du rendu et du son. Puis `integrateur`.
- **Vague 10.** Planque surveillée et descente (E4 à E6), mêmes agents. Puis `integrateur`.

**Vague 11, l'équilibre et le ressenti.** `equilibrage` lance les robots de la section F. `directeur-artistique` joue l'arrivée en entier, vit deux jours de jeu dans une maison meublée, puis passe 5 minutes réelles dans chaque quartier. Il sort 15 corrections : ce qui ennuie, ce qui se répète, ce qui ne se comprend pas. Répartis-les, puis `integrateur` une dernière fois. À la fin, mets à jour l'encyclopédie : un nouveau volume 9 « Vivre, la maison et l'histoire », et les volumes 1, 2, 4, 5, 6, 7 et 8 là où une règle a changé.

# Règles

- **Aucun déploiement sans ma demande.** Tout reste en local.
- Tests : `npm run check` une fois par vague, les vérifications en jeu à la fin de chaque partie, et les robots de la vague 11. Rien d'autre.
- Les chiffres du document sont des points de départ. Ils vont dans `src/data/*.json`, jamais en dur. Tout l'aléatoire passe par le hasard à graine du jeu.
- **Tous les nouveaux modèles sont faits avec Blender, dans le style exact du jeu.** Aucun modèle téléchargé. Scripts sans fenêtre en parallèle, un seul agent à la fois sur le MCP Blender.
- **On complète l'existant, on ne le refait pas en double.** Avant chaque partie, liste ce qui existe déjà.
- Les textes du jeu sont en français, courts, dans un fichier dédié. L'histoire et les répliques vont dans des fichiers de données, pour que je puisse les réécrire sans toucher au code.
- Si un agent échoue deux fois sur le même point, simplifie et note-le dans `docs/DECISIONS.md`.
- **Si la fluidité ou le temps manque**, réduis dans cet ordre : les points marqués *bonus*, le nombre de meubles, le nombre d'événements de rue, les petites scènes. Jamais l'arrivée dans la rue, la faim et le sommeil, la décoration, le camion de livraison, ni la fluidité. Dis-moi ce que tu as réduit.

Finis par la commande pour jouer, dix captures (l'arrivée, une nuit dehors, le garage ouvert, le supermarché, la décoration, le camion de livraison, un braquage, la dépanneuse, une cachette, une descente), et la liste de ce qui a été simplifié.

---

# Terminé quand

**Partie 1, vivre**
- J'ai faim : je vais au supermarché, je prends dans les rayons, je paie, je rapporte mes sacs, je les range au frigo et je cuisine.
- Je me couche à 23 h, je me réveille à 7 h reposé, avec un bilan court de la nuit.
- Si je ne mange pas et ne dors pas, je le sens, puis je m'écroule. Je ne meurs jamais de ça.

**Partie 2, chez moi**
- J'achète une maison vide. Je commande un lit et un canapé au téléphone. Un camion arrive par les rues, se gare devant, deux livreurs déchargent, et je place tout où je veux.
- Je déplace, tourne, colore et revends un meuble. Je change un mur et un sol.
- Chaque meuble de base sert : je dors dans mon lit, je cuisine sur ma cuisinière, je me lave dans ma douche.
- Je vole un tableau chez quelqu'un et je l'accroche chez moi.

**Partie 3, l'arrivée et l'histoire**
- Nouvelle partie : je crée mon personnage, je vois la cinématique, je me retrouve dehors sous la pluie. Pas de planque, pas d'équipe, pas d'arme.
- Je survis, je trouve un toit, puis j'ouvre le garage. Je comprends toujours quoi faire ensuite, et j'ai plusieurs façons de le faire.
- Mon ancienne partie se charge sans rien perdre, à côté de la nouvelle.

**Partie 4, la rue vivante**
- Sans avoir rien lu, je comprends en 5 secondes comment braquer un passant. Je repars avec son argent et sa montre sans tirer une balle.
- Une voiture laissée au milieu de la rue : on klaxonne, la dépanneuse arrive par les rues et l'emporte. Je la retrouve à la fourrière. Devant la planque, plus de bouchon durable.
- En 30 minutes de balade, je vois au moins 5 événements différents. Je peux les ignorer sans être puni.
- J'abats un ennemi armé d'un fusil : l'arme tombe, je la ramasse avec E et je tire avec tout de suite.

**Partie 5, la police**
- Je casse la vue, je me cache dans une benne : les agents fouillent, passent près de moi, et peuvent repartir sans m'avoir trouvé. Si je me cache sous leurs yeux, ils viennent me chercher.
- Un mandat est signé et personne ne sait où je suis : aucune équipe ne vient droit sur moi.
- Je rentre à la planque sous les yeux d'un agent : une voiture banalisée se gare dehors. Je sors par derrière sans être vu.
- Sous mandat, je reste trop longtemps : la descente est annoncée, et je peux fuir, me cacher, me rendre ou me battre. Après, j'ai toujours ma planque et ses pièces.
- Je sais toujours si je suis vu, cherché ou caché, et **pourquoi** la police m'a retrouvé. Dans le code, plus aucun policier ne lit ma vraie position sans une raison de la section E1.

**Partout**
- Je recharge la page à n'importe quel moment et tout est là.
- 60 images par seconde sur ce MacBook Air, y compris dans ma maison pleine de meubles.

---

# Document de design

La règle de tout le document : **la vie quotidienne donne envie de réussir, elle ne punit pas.** Manger, dormir et se laver prennent quelques secondes et font du bien. Le vrai plaisir, c'est de se souvenir du carton sous la pluie quand on s'endort dans sa villa.

**Rappel des durées.** Un jour de jeu dure 24 minutes réelles : 8 de jour, 16 de nuit. Sauf mention contraire, les minutes ci-dessous sont réelles.

# A. Vivre

## A1. Les quatre besoins

| Besoin | De plein à vide | Ce qui le remonte |
|---|---|---|
| **Faim** | 30 minutes | Manger |
| **Sommeil** | 36 minutes debout, soit un jour et demi de jeu | Dormir |
| **Hygiène** | 60 minutes, plus vite sous la pluie, après un combat ou une nuit dehors | Se laver, changer de vêtements |
| **Moral** | Il glisse doucement vers un niveau qui dépend de ma vie : logement, repas, amis, réussites | Bien vivre |

Le stress actuel ne change pas : il monte et descend en quelques secondes au combat. Le moral, lui, bouge en jours.

**Ce que ça change**

| Niveau | Faim | Sommeil | Hygiène | Moral |
|---|---|---|---|---|
| Plus de 70 | Je récupère un peu plus vite | Bien reposé (A2) | On me parle mieux : 5 % sur les prix | Expérience +5 % |
| 30 à 70 | Rien | Rien | Rien | Rien |
| Moins de 30 | Ventre qui gargouille, course plus courte | Bâillements, précision et gestes −8 % | Les gens s'écartent, certains commerces me surveillent | Le stress retombe moins vite |
| Moins de 10 | Je ne cours plus, précision −10 % | La vue se trouble par moments, −15 % | Refusé dans les beaux endroits | Le personnage traîne les pieds |
| Zéro | Malaise après 5 minutes | Je m'endors sur place après 5 minutes | Rien de plus | Rien de plus |

- **Un malaise ou un endormissement ne tue jamais.** L'écran devient noir, et je me réveille au plus proche : chez moi si j'y suis, sur un banc, ou à l'hôpital avec un repas. J'y laisse 3 heures de jeu et au plus 20 % de l'argent que j'ai sur moi, 100 $ maximum. Jamais une arme ni un objet.
- **Tout s'arrête pendant** un combat, une poursuite, une mission, un procès et une cinématique. En prison, on est nourri et logé.
- **Pendant le sommeil**, la faim descend deux fois moins vite. **Jeu fermé :** rien ne descend.
- **À l'écran :** quatre petites icônes près de ma vie. Elles restent discrètes, et une seule grossit quand elle passe sous 30. Pas de message répété, pas de son en boucle. Un geste du personnage le dit mieux : main sur le ventre, bâillement.
- **Dans le menu :** besoins *Tranquilles* (deux fois plus lents, sans malaise), *Normaux*, *Réalistes* (malus plus forts). Normaux par défaut.
- **Mes hommes** n'ont pas de jauges. Un frigo plein à la planque leur donne +1 de loyauté par jour, et rien de mauvais n'arrive s'il est vide.

## A2. Dormir

### Où

| Endroit | Repos par heure de jeu | Particularité |
|---|---|---|
| Par terre, carton, banc | 6 | Froid, risque de se faire voler |
| Sac de couchage, tente | 8 | À l'abri de la pluie |
| Voiture garée, moteur coupé | 7, sieste de 4 heures au plus | Un agent peut frapper à la vitre |
| Foyer, squat, matelas | 9 | Sûr, ou presque |
| Lit simple | 11 | |
| Bon lit, lit double | 12 à 14 | Moral en plus |

- S'approcher, **E** pour « Dormir ». Je choisis mon réveil : 7 h, midi, 19 h, 23 h, ou une durée, 10 heures de jeu au plus. Une seule longue nuit par jour de jeu.
- Impossible si je suis recherché, en pleine action, ou si une attaque est annoncée. L'écran dit pourquoi.

### Ce qu'on voit
- Le personnage enlève sa veste et se couche. L'image s'assombrit, l'heure défile et le ciel change derrière la fenêtre. 5 à 8 secondes, qu'on peut passer.
- Au réveil, un bilan court : argent gagné ou dépensé, blessures, équipe, enquêtes, nouvelles du matin. Seulement ce que je peux savoir.

### Ce que ça apporte
- Le stress revient à zéro et les blessures guérissent plus vite que si le même temps était passé debout.
- **Bien reposé**, après au moins 6 heures dans un vrai lit : +5 % de précision et de vitesse des gestes (serrures, fouilles) pendant 12 minutes.
- Les hommes présents se reposent aussi.

### La ville continue
- Le temps avance **vraiment**, avec les règles normales : paies, loyers, blanchiment à minuit, business, équipes dehors, enquêtes, journées des habitants. Le résultat est le même que si j'avais attendu. N'utilise pas la règle du jeu fermé, qui paie à moitié et bloque l'horloge.
- **Rien de grave ne se règle sans moi.** Une attaque annoncée, un homme en danger, une affaire de police qui me vise, une vengeance ou un appel important me réveillent, avec le temps normal pour réagir.
- Prévois un seul point d'entrée pour me réveiller, utilisable par n'importe quel système. La descente de police (E5) et le voleur de nuit (C4) s'en servent.
- Une nuit sur six au plus, une petite chose me réveille : un orage, un bruit dans la rue, un voisin. Je peux me rendormir.
- Calcul rapide sans affichage, découpé pour ne jamais figer la page. Sauvegarde avant de se coucher et au réveil.

## A3. Manger

| Repas | Prix | Faim | Moral |
|---|---|---|---|
| Fouiller une poubelle | Gratuit | +15 | −4, une fois sur cinq mal au ventre |
| Soupe populaire, une fois par jour | Gratuit | +50 | +2 |
| Encas (barre, chips, fruit), dans la poche | 3 à 6 $ | +15 | |
| Sandwich, kebab, part de pizza, à emporter | 8 à 12 $ | +40 | +1 |
| Café | 3 $ | | Sommeil : ne descend plus pendant 4 minutes, deux par jour |
| Plat cuisiné chez soi | 4 à 9 $ d'ingrédients | +50 à +80 | +3 à +8 |
| Restaurant | 25 à 60 $ | +80 | +6, davantage avec un ami |

- On mange en 3 à 4 secondes, avec un vrai geste et l'objet en main. On peut marcher avec un encas.
- **5 encas au plus dans les poches**, hors du sac à butin. Touche libre à choisir, réglable, ou depuis « Sac et tenue » (I).
- Un repas chaud rassasie longtemps : la faim ne descend plus pendant 3 minutes.
- Pas d'alcool à gérer, sauf le verre entre amis qui existe déjà.

## A4. Faire les courses

### Où

| Magasin | Heures | Choix et prix |
|---|---|---|
| L'épicerie, rue du Moulin | 9 h à 3 h | Petit choix, 20 % plus cher |
| Le marché, place du Marché | 9 h à 14 h | Frais, donne de meilleurs plats |
| Le supermarché de la Galerie des Terrasses | 9 h à 20 h | Tout, prix normal |
| La grande surface de la zone commerciale | 8 h à 21 h | Tout, 15 % moins cher, il faut une voiture |
| Une supérette par autre quartier | 9 h à 21 h | Choix moyen |

L'épicerie sert donc à la fois de magasin et de premier coup. Si je l'ai braquée, le commerçant ne me sert plus pendant 2 jours, sauf si on ne m'a pas reconnu.

### Comment
1. J'entre, je prends un panier. Je marche dans les rayons, comme dans la vraie vie.
2. **E** devant un rayon : une petite liste avec 3 à 6 produits, leur prix et leur dessin. E ajoute, T passe au suivant.
3. Ma liste de courses s'affiche sur le côté si j'en ai fait une au téléphone.
4. À la caisse, une vraie file de clients, deux personnes au plus devant moi. Je paie, l'argent sale est accepté.
5. **Je porte mes sacs à la main.** Deux sacs au plus : je marche, je ne cours pas et je n'ai pas d'arme en main. Je les pose où je veux, ou dans le coffre, qui en contient 8.
6. À la maison, **E** devant le frigo range tout.

- **Voler dans un magasin :** glisser un produit dans la veste, 3 au plus. Caméras, vigile et clients peuvent me voir. Pris, je paie le double ou je cours. C'est un petit délit, jamais un mandat.
- Une course remplit environ 6 repas : j'y vais **tous les deux ou trois jours de jeu**, pas plus.
- **Se faire livrer les courses** au téléphone : possible quand j'ai une adresse, 15 $ de plus, par un livreur à scooter. Ainsi, plus tard, ce n'est jamais une corvée.
- Un ami ou un habitant peut être croisé dans les rayons, à ses vraies heures.

### Les produits
Douze familles suffisent : pain, pâtes et riz, conserves, œufs, viande, poisson, légumes, fruits, fromage et lait, sauces et épices, café, encas. Plus trois produits de maison : savon, lessive, croquettes. Le frais se garde 4 jours au frigo, le reste ne périme pas. Un plat périmé se jette, il ne rend pas malade par surprise.

## A5. Cuisiner

- Il faut une plaque ou une cuisinière. **E**, je choisis une recette possible avec ce que j'ai. Les autres montrent ce qui manque, et un bouton l'ajoute à la liste de courses.
- **Une petite épreuve d'adresse, facultative**, de 4 secondes : retirer la poêle au bon moment, comme la serrure du cambriolage mais plus douce. Réussie, le plat est meilleur. Ratée, il est juste normal. On peut l'ignorer.
- **Dix recettes**, de l'œuf au plat au grand plat du dimanche. J'en connais trois. Les autres viennent des amis, des voisins et du marché. Chacune a un effet différent : récupération, moral, repos.
- **Une nouvelle compétence, Cuisine**, de 1 à 10. Elle rend les plats plus nourrissants.
- Un grand plat se partage : jusqu'à 4 parts à garder au frigo, ou un repas à table avec mes hommes ou mes amis, qui s'en souviennent.

## A6. Se laver et s'habiller

- Douche ou baignoire : 5 secondes, hygiène au maximum. Elle enlève aussi les taches de sang, avec les règles actuelles. Image sobre : porte ou rideau fermés, vapeur.
- Sans maison : robinets publics (hygiène jusqu'à 40), douches municipales (5 $, jusqu'à 90), salle de sport.
- **La laverie :** 6 $, une machine de 40 secondes, des chaises, une prise pour le téléphone et des gens qui parlent. On y entend de vraies rumeurs.
- Une machine à laver chez soi fait la même chose gratuitement.
- **Miroir ou coiffeur :** changer de coiffure, de barbe, de couleur. Changer de tête aide aussi à ne pas être reconnu : le signalement de la police garde l'ancienne.

# B. Chez moi

## B1. Un vrai intérieur

- **Tout logement à moi se visite à pied** : le garage qui sert de planque, un studio, un appartement en étage, une maison, une villa. Entrer chez moi, c'est entrer dans la vraie pièce, sans écran de chargement.
- Les panneaux de gestion actuels restent accessibles partout chez moi avec les touches 1 à 8, comme aujourd'hui. Entrer dépose ce que je porte, avec les règles actuelles du retour. **Ressortir se fait par la porte**, ou par le bouton « Sortir en ville » qui ne disparaît pas.
- La planque garde ses cinq pièces (dortoir, atelier, infirmerie, armurerie, bureau) et leurs niveaux. Leur mobilier de travail évolue tout seul, comme aujourd'hui. J'ajoute mes meubles autour.
- **Un bien acheté est vide** : murs blancs, une ampoule, des traces au sol là où étaient les anciens meubles. Mes pas résonnent. Plus je meuble, moins ça résonne.
- Les plans viennent du générateur actuel des maisons, avec la même graine, donc le même plan qu'avant l'achat. Environ : studio 1 pièce et une salle d'eau, appartement 3 pièces, maison 5, villa 8.
- **« Chez moi »** est un titre que je donne à un seul logement à moi à la fois. C'est là que mes amis viennent, que le courrier arrive et que mon chien dort. J'en change quand je veux. Le logement doit être en usage « Planque », pour ne pas ajouter un sixième usage.
- **Ancienne partie :** chaque bien déjà en usage planque reçoit gratuitement un lit, un frigo, une cuisinière et une douche simples. Rien ne change pour les biens loués.
- **Bien loué :** le locataire a ses meubles. Les miens partent au garde-meuble, gratuit et sans limite, accessible depuis le mode décoration.

## B2. Décorer

**La touche « Décorer », chez moi, au calme.** Le temps s'arrête, le plafond et les murs du devant s'effacent, la vue se redresse.

| Geste | Effet |
|---|---|
| Clic sur un meuble | Le prendre |
| Glisser | Le déplacer, sur une grille de 25 cm. Il s'aligne contre les murs |
| R | Le tourner d'un quart de tour |
| Molette sur un meuble pris | Changer de couleur, parmi 4 à 6 |
| Suppr | Le ranger au garde-meuble, ou le revendre à 60 % |
| Ctrl + Z | Annuler, 20 fois |
| Alt | Placer librement, sans la grille |

- Un meuble possible est vert, un meuble impossible est rouge, **avec la raison** : « Bloque la porte », « Trop près du lit ». Le jeu vérifie que je peux toujours marcher de la porte à chaque pièce et à chaque meuble utile.
- Les petits objets se posent **sur** les meubles : lampe, radio, plante, cadre, trophée. Les tableaux, étagères et écrans vont au mur.
- **Murs et sols :** 12 peintures, 6 papiers peints, 8 sols, pièce par pièce, de 20 à 200 $. Le résultat se voit avant de payer.
- **Lumières :** chaque lampe s'allume et s'éteint avec E et se voit de la rue, la nuit. Elles sont émissives. Seules les deux plus proches éclairent vraiment.
- **Copier une pièce :** enregistrer un arrangement et le reposer ailleurs avec les meubles que j'ai. *Bonus.*
- Le mode décoration marche aussi à la souris seule, avec des boutons à l'écran.

## B3. Les meubles

**Environ 80 meubles**, en trois gammes : *Récup* (usé, pas cher), *Classique*, *Luxe*. Réutilise les modèles des maisons à cambrioler et complète avec Blender. **Un meuble sert à quelque chose, ou il rend la pièce plus belle. Souvent les deux.**

| Famille | Exemples | À quoi ça sert | Prix |
|---|---|---|---|
| Dormir | Matelas, lit simple, lit double, lit à baldaquin | Repos plus rapide | 40 à 3 500 $ |
| Cuisine | Frigo, réchaud, cuisinière, plan de travail, machine à café, table | Garder 6 à 20 repas, cuisiner, café gratuit | 60 à 2 800 $ |
| Salle de bain | Douche, baignoire, lavabo, miroir, machine à laver | Hygiène, coiffure, lessive | 80 à 2 200 $ |
| Salon | Canapé, fauteuil, télé, console, chaîne, bibliothèque, cheminée | Moral en s'asseyant, journal télévisé, musique | 50 à 4 000 $ |
| Rangement | Armoire, commode, penderie | Changer de tenue, plus de tenues | 40 à 1 500 $ |
| Bureau | Bureau, ordinateur, tableau en liège | Commander sans téléphone, voir l'histoire et les enquêtes | 80 à 2 000 $ |
| Sport | Tapis, haltères, sac de frappe, banc | Expérience au corps à corps, une séance par jour | 40 à 1 200 $ |
| Sécurité | Serrure, alarme, caméra, coffre-fort | Moins de vols (B6) | 150 à 3 000 $ |
| Cachettes | Faux mur, double fond, trappe sous le tapis | Cacher argent, arme ou butin (B6) | 400 à 5 000 $ |
| Décor | Plantes, tapis, tableaux, lampes, rideaux, aquarium, néons | Style | 10 à 6 000 $ |
| Dehors | Barbecue, transat, haie, boîte aux lettres, niche | Jardin des maisons et villas | 30 à 2 500 $ |

- **Regarder la télé :** le vrai journal du jeu, avec mes propres crimes racontés par la présentatrice.
- **Le mur des trophées.** Un objet volé peut être gardé et exposé au lieu d'être vendu : tableau, statue, télé, bouteille. Chaque gros coup, chef tombé et chapitre d'histoire laisse aussi un souvenir unique. **Mais un objet volé visible est une preuve** pendant une perquisition, avec les règles actuelles.
- **Le râtelier d'armes** montre mes vraies armes, avec la couleur de leur rareté.

**Le confort et le style.** Une seule note par logement, de 0 à 5 étoiles, avec deux conseils courts : « Il manque de la lumière », « La chambre est vide ». Elle fixe mon moral de fond, impressionne les visiteurs et ajoute jusqu'à 10 % au prix de revente. Mettre dix fois le même objet ne compte qu'une fois.

## B4. Commander au téléphone, et le camion

**Pour l'instant, les meubles s'achètent seulement en ligne.** Pas de magasin de meubles en ville.

1. Nouvelle application **« Chez Toi »** : rayons, photos des vrais modèles, couleurs, prix, note de style. Un panier, 12 meubles par commande au plus.
2. Je choisis l'adresse, parmi mes logements, et le moment : **dès que possible** (90 secondes à 3 minutes), ou une heure du jour. Livraison de 7 h à 22 h. 20 $, offerte au-dessus de 500 $.
3. L'argent propre et le sale sont acceptés. Beaucoup d'achats chers payés en sale font monter un peu le soupçon du fisc : un avertissement le dit avant de payer.
4. **Un vrai camion part de la zone commerciale**, hors de ma vue, et roule dans la circulation jusqu'à la maison. Je le suis sur la carte, et l'application donne son temps d'arrivée.
5. Il se gare devant, feux de détresse allumés. **Deux livreurs descendent**, ouvrent l'arrière, abaissent le hayon et portent les cartons, un par un, jusqu'à la porte. Un gros meuble se porte à deux.
6. Ils sonnent. J'ouvre, je signe avec **E**. Les cartons vont dans l'entrée. Un pourboire de 5 à 20 $ : ils posent chaque carton dans la bonne pièce.
7. J'ouvre les cartons en mode décoration. Le meuble se monte en 2 secondes, avec le bruit de la visseuse. En ouvrir un à la main, avec E, est possible aussi.

**Les petits imprévus**

| Cas | Ce qui se passe |
|---|---|
| Je ne suis pas là | Ils attendent 60 secondes, puis laissent les cartons sous le porche, ou reviennent plus tard si je l'ai demandé |
| Cartons laissés dehors | Un passant peut en voler un au bout de 10 minutes. Le chien, un voisin ami ou une caméra l'en empêchent |
| Appartement en étage | Les livreurs prennent l'ascenseur |
| Pas de place pour se garer | Double file avec feux de détresse. La dépanneuse ne l'enlève pas |
| Fusillade, police ou rue bloquée | Le camion attend plus loin, puis revient. Un message le dit |
| Camion bloqué 45 secondes hors de vue | Il arrive quand même |
| Camion volé ou détruit | La commande est remboursée si ce n'est pas moi |

- **Et si c'est moi le voleur ?** Des camions « Chez Toi » livrent aussi chez les autres habitants, un ou deux par jour. Je peux voler un carton sur le trottoir, ou tout le camion : 3 à 6 meubles au hasard, à garder ou à revendre. Les livreurs et les voisins réagissent comme d'habitude.
- Tant qu'une livraison est en route, une sauvegarde rechargée la reprend au bon endroit.

## B5. La vie à la maison

- **Le quotidien se voit.** S'asseoir sur chaque chaise, allumer la radio, regarder par la fenêtre, arroser une plante, ouvrir les volets. Une seule touche, E.
- **La sonnette.** Voisins qui se présentent, ami de passage, facteur, démarcheur, policier. Je regarde qui c'est avant d'ouvrir, et je peux faire semblant de ne pas être là.
- **Inviter.** Un message à un ami : il vient manger, regarder un match ou boire un café. Il visite, commente ma décoration avec une vraie remarque (« Tu dors par terre ? », « Il est d'où, ce tableau ? ») et la relation monte. Une grande **pendaison de crémaillère** réunit jusqu'à 8 amis et hommes, une fois par logement.
- **Le courrier et la facture.** Une seule facture par semaine de jeu (72 minutes), eau et courant ensemble : 15 $ pour un studio, 40 $ pour une maison, 150 $ pour une villa. Payée automatiquement. Sans argent : lumière et eau chaude coupées jusqu'au paiement, rien de plus.
- **Les voisins** sont de vrais habitants. Musique à 3 h du matin, coups de feu ou voitures à toute heure les agacent. Un service ou un plat partagé les met de mon côté : ils surveillent la maison, prennent mes colis, et disent à la police qu'ils n'ont rien vu.
- **Un chien.** Celui de la rue (C3) peut venir vivre avec moi. Panier, croquettes, promenade facultative. Il me suit en ville si je le veux, dort au pied du lit, grogne quand un intrus ou un policier approche. Il ne se bat pas, ne meurt pas et se met à l'abri pendant les combats.
- **Une photo de chaque étape.** L'album « Mon histoire », dans le téléphone et sur le bureau, garde tout seul une image de la première nuit dehors, du premier toit, du garage, de chaque chapitre et de chaque nouvelle maison. L'album ne compte jamais comme une preuve.
- *Bonus :* **vivre à deux.** Un ou une des amis adultes, à très bonne relation, peut emménager. On se croise au petit-déjeuner, on se laisse des mots, on partage les courses. Sobre, jamais obligatoire, et c'est l'autre qui choisit aussi.

## B6. Protéger la maison

- **On peut me cambrioler**, moi aussi. Seulement quand je suis absent, une fois tous les 6 jours de jeu au plus, jamais avant d'avoir un logement acheté. Un voleur entre et prend au plus 3 objets exposés ou 10 % de l'argent rangé ici, 500 $ maximum. C'est le vol de cachette actuel qui devient visible : il ne s'ajoute pas à lui.
- Serrure, alarme, caméra, chien et voisins amis font baisser ce risque, jusqu'à presque zéro. La caméra donne le visage du voleur : je peux le retrouver, reprendre mes affaires ou lui pardonner.
- **Les cachettes.** Un faux mur ou un double fond met à l'abri de l'argent sale, une arme ou des objets volés. À la perquisition ou pendant une descente (E5), la police a 15 % de chances de trouver une bonne cachette et 40 % une mauvaise, au lieu de 100 % pour ce qui traîne. C'est la réponse à « où est rangé cet objet ? » : **tout objet est rangé quelque part**, la planque par défaut.

# C. L'arrivée et l'histoire

## C1. Nouvelle partie

- **Trois emplacements de partie.** Ma partie actuelle garde le sien et n'est jamais effacée. « Nouvelle partie » en prend un autre. Chaque emplacement montre le nom, le jour, le logement et une image.
- **Créer mon personnage.** Prénom, nom, surnom facultatif, visage, peau, coiffure, barbe, corpulence, tenue de voyage, et la façon dont on parle de moi : au masculin ou au féminin. Il tourne sur le quai du port, sous un lampadaire, un cargo derrière lui. Un bouton « Au hasard ».
- **Un passé, au choix :**

| Passé | Avantage | Objet dans le sac |
|---|---|---|
| Ancien mécanicien | Débrouille +2 | Une clé à molette |
| Ancien cuisinier | Cuisine +3, deux recettes de plus | Un couteau de cuisine, qui ne sert qu'à cuisiner |
| Boxe amateur | Corps à corps +2 | Des bandes usées |
| Petit voleur repenti | Effraction +1, discrétion +1 | Des crochets |

- **Les textes s'accordent** avec ce choix : « le bleu » ou « la bleue », « Patron » ou « Patronne ». Prévois les deux formes dans les données, sans réplique oubliée. Les anciennes parties gardent le masculin.
- **Ce que l'ancien début donnait disparaît** : ni les trois hommes, ni les 150 $, ni les 20 matériaux, ni le pistolet, ni les crochets.
- « Le Patron » devient un nom **qui se gagne**. Au début, la rue m'appelle « le bleu ». Puis mon prénom. On m'appelle « Patron » à la fin du chapitre 6.
- **« J'ai déjà vécu ça »** : dès que j'ai ouvert le garage une fois, une nouvelle partie peut commencer directement là, comme l'ancien début du jeu.
- **Quitter la ville (prestige)** ne remet pas à la rue. J'arrive avec mes deux hommes et une courte scène, avec les règles actuelles. *Bonus :* une option « Repartir de zéro », dans la rue, pour 3 points de plus.

## C2. L'histoire en deux mots

Mon grand frère, **Sacha**, m'a écrit : « Viens. J'ai un garage, une chambre au-dessus, et du travail pour deux. Rue des Acacias. » J'ai fui mon pays et tout laissé derrière moi, caché à bord d'un cargo. Quand j'arrive, le garage est fermé par une chaîne qui n'est pas la sienne, et personne ne veut prononcer son nom.

Sacha réparait des voitures pour tout le monde, gangs compris. Dans un carnet, il notait tout : qui, quand, combien, pour aller où. Un jour, il a compris que toutes les lignes menaient à un seul homme, **le Doyen**, qui possède la ville sans que personne le sache. Il a déchiré le carnet en morceaux, les a confiés, et il a disparu.

**D'où je viens (demande de Baptiste, 27 décembre 2026 : « je viens d'un bateau donc j'apparais au port après avoir fuit mon pays »).** Le pays n'est jamais nommé, sa guerre ou son régime non plus : « là-bas », « chez nous ». On devine par petites touches : une photo pliée, une clé qui n'ouvre plus rien, une chanson. Sacha a fait le même voyage dix ans avant moi. Je n'ai pas de papiers, et cela compte un peu au début, sans nouvelle jauge : pas de travail déclaré ni de location au grand jour avant que quelqu'un m'aide (Mado connaît une personne), et la police me rend nerveux. Le sujet est traité avec respect : jamais moqué, ni expliqué par des moyens réels de passer une frontière.

**Le garage, je le squatte (demande de Baptiste, 27 décembre 2026 : « Je n'ai pas de planque au début du jeux, dans le lore je vais squatter le garage »).** Je n'ai aucune planque en arrivant. Sacha ne possédait pas le garage : il le louait, sans papiers, à un propriétaire que plus personne ne voit. Depuis sa disparition, le lieu est vide et fermé. Je n'en hérite pas et personne ne me le donne : j'y entre sans droit et j'y reste. Avant l'ouverture, aucun texte, repère de carte ni bouton ne dit « planque ». Après, on dit « le garage », puis « la planque » quand la bande s'y installe.

**La question qui tient le joueur :** où est Sacha ? **Celle qui arrive ensuite :** qu'est-ce que je deviens en le cherchant ?

**Les nouveaux personnages**

| Qui | Rôle | Façon de parler |
|---|---|---|
| **Sacha**, 34 ans | Mon frère. On le connaît par ses mots, ses affaires et les souvenirs des autres | Tendre, blagueur, note tout |
| **Mado**, 61 ans | Vit dehors près de la gare depuis neuf ans. Elle m'apprend la rue. Elle en sait plus qu'elle ne le dit | Sèche, drôle, jamais plaintive |
| **Milo**, 22 ans | Squatteur, petit voleur, bavard. Mon premier homme | Parle trop, surtout quand il a peur |
| **Filou** | Un chien errant, gris, une oreille cassée | |
| **Le Doyen** | Chef de la Vieille Ville. Poli, patient, généreux même | Ne menace jamais. Propose |

Les six amis, les cinq commanditaires et les trois chefs actuels gardent leur rôle, et chacun a **une** scène dans l'histoire. Nadia sert le premier café chaud, Bruno donne le premier travail, Elias soigne le premier coup, Inès tient l'appareil photo à la fin. Vérifie qu'aucun nouveau prénom n'est déjà celui d'un habitant important : si oui, renomme l'habitant.

## C3. Les chapitres

Chaque chapitre a un but clair, **au moins deux façons de l'atteindre**, une petite scène au début et à la fin. Entre les deux, je fais ce que je veux : l'histoire attend.

### Chapitre 0, l'arrivée (10 minutes)

**Cinématique d'ouverture, 75 secondes.** Nuit, pluie, la mer. Un cargo avance lentement. Dans la cale, entre deux conteneurs, mon visage, la lettre de Sacha pliée dans la main. Par une fente, les lumières de la ville grossissent. La voix de Sacha, en texte : « Tu verras, au début ça fait peur. Après, c'est chez toi. » Le cargo accoste au Port. Une grue, des voix, une lampe qui balaie le quai. Quelqu'un entrouvre la porte et souffle : « Maintenant. Cours pas, marche. » Je descends, seul sous la pluie, un sac sur l'épaule. Le titre du jeu apparaît.

Puis je joue :
1. **J'apparais sur le quai du Port, au pied du cargo.** Je sors du port en évitant la lampe du gardien : courte leçon de marche discrète, sans échec possible (s'il me voit, il crie et je pars en courant). Puis je marche jusqu'à la rue des Acacias. Le jeu m'apprend à bouger et à lire la carte. Des hommes de la rue me regardent passer.
2. Le garage. Chaîne, cadenas neuf, une affiche : « Fermé ». Ma clé n'ouvre plus. Un voisin entrouvre : « Sacha ? Connais pas. » Puis, plus bas : « Reste pas là. »
3. Deux types me bousculent et prennent mon sac. Je peux me débattre, courir ou laisser faire. Je perds le sac dans tous les cas, mais ce que je fais change la suite : un bleu, une réputation, ou 15 $ sauvés dans la chaussette.
4. Il me reste : mes vêtements, 25 $, la lettre, une photo, un vieux téléphone à 11 % de batterie, sans crédit. Mon objet du passé est resté dans ma poche.
5. Il fait froid. Sous le porche de la gare, une voix : « C'est ma place, ça, le bleu. » C'est **Mado**. Elle me donne un carton et une moitié de sandwich. Première nuit dehors.

### Chapitre 1, dehors (2 à 3 jours de jeu, 40 à 60 minutes)

**But :** tenir, et réunir 120 $ ou trouver un toit.

- Mado m'apprend la rue, une chose à la fois : où manger, où se laver, où dormir au sec, qui éviter. Voir C4.
- **Filou** me suit si je partage de la nourriture trois fois. Je lui donne un nom, ou je garde le sien.
- J'interroge le quartier sur Sacha avec la photo : cinq personnes savent un petit bout. Trois suffisent. J'apprends que le garage est gardé, et que Sacha devait 1 500 $ aux petites frappes des Acacias.
- Un soir, il pleut trop fort. Mado tousse. Je peux l'emmener à l'hôpital, où je rencontre **Elias**, ou aller lui chercher des médicaments. Elle me donne alors l'adresse d'un squat.

### Chapitre 2, un toit (30 à 45 minutes)

**But :** dormir derrière une porte qui ferme.

| Chemin | Comment |
|---|---|
| **Le squat** | Une vieille maison de la rue de la Gare. **Milo** y vit déjà et veut bien partager si je répare la porte |
| **La chambre** | Une pension modeste, 25 $ la nuit ou 60 $ les 3 jours, propre, avec douche et prise |
| **Le foyer** | Gratuit, 8 lits, ouvert de 20 h à 8 h, une place sur deux certains soirs |

- Première douche, premier miroir, première lessive. Une petite scène sans texte : je me regarde, et je souris un peu.
- Le squat de l'histoire suit les règles actuelles des squats, mais sans jauge d'expulsion avant l'ouverture du garage. Il ne demande pas que l'immobilier soit débloqué.
- Milo me donne ses vieux crochets et me montre comment entrer dans une maison vide. **Mon premier cambriolage**, à deux, avec un butin modeste et un vrai choix : prendre la montre, ou la laisser, car c'est celle d'un vieux monsieur qui m'a donné une pièce au chapitre 1.
- Milo devient mon premier homme, gratuit. Il a un vrai trait de caractère : Trouillard, et Fidèle.

### Chapitre 3, le garage (30 à 60 minutes)

**But :** ouvrir le garage de Sacha.

| Chemin | Comment | Conséquence |
|---|---|---|
| **Payer** | Rembourser 1 500 $, en plusieurs fois si besoin | Les petites frappes me tolèrent un temps |
| **Ruser** | De nuit, voler la clé dans la poche du guetteur ou couper le cadenas pendant une diversion de Milo | Personne ne sait. Ils l'apprennent 3 jours plus tard |
| **Se battre** | Chasser les trois hommes qui gardent la porte, avec ce que j'ai trouvé : batte, couteau, ou un vieux pistolet | Ils me détestent, le quartier me regarde autrement |

**Cinématique, 45 secondes.** Le rideau de fer se lève. Poussière, une voiture à moitié démontée, deux tasses sur l'établi. La lumière s'allume. Je tire le rideau derrière moi : à partir de ce soir, **je squatte le garage**. Il devient **la planque**, à sa place actuelle.

- Premier soir : un matelas par terre, un réchaud, le chien, l'électricité tirée de chez le voisin d'accord. C'est minable, ce n'est même pas à moi, et c'est chez moi.
- **Un squat à part.** Pas de jauge d'expulsion, et une descente (E5) ne me le fait jamais perdre : c'est la base du jeu, elle ne doit pas disparaître. Le côté squat se voit dans le décor (planches, bâches, rallonge) et dans ce que disent les voisins.
- **Plus tard, si je veux :** à partir du chapitre 5, je peux retrouver le propriétaire et acheter le garage pour de bon, avec de l'argent propre. Une petite scène et un jalon, jamais obligatoire. Prix fixé par `equilibrage`.
- Derrière l'établi, je trouve **la couverture du carnet de Sacha**, vide. Et un mot : « Si tu lis ça, je suis parti vite. Le carnet est en trois morceaux. Fais confiance à la vieille de la gare. »
- **À partir d'ici, le jeu actuel commence** : dortoir, recrutement, missions, blanchiment, jalons. Les règles actuelles s'appliquent, filet de sécurité compris. À la place des trois hommes offerts d'autrefois : Milo, plus deux candidats bon marché que Mado m'envoie, à 100 $ chacun.

### Chapitre 4, la bande (Banlieue)

**But :** me faire une place. L'épicerie ou un accord avec son patron, une première rue, quatre hommes.

- Mado avoue : Sacha dormait dehors à côté d'elle, il y a dix ans, à son arrivée. C'est elle qui garde le **premier tiers** du carnet. Elle ne le donne que lorsque je tiens une rue, « parce qu'avant, tu te serais fait tuer avec ».
- Il désigne le chef de bande, qui recevait ses ordres d'ailleurs.

### Chapitre 5, chez moi

**But :** un logement à mon nom, avec un lit, un frigo et une table.

- Premier achat, première livraison. Ce chapitre peut se jouer en même temps que le 4 et le 6.
- **La crémaillère.** Tous ceux qui m'ont aidé viennent. Mado reste sur le pas de la porte : elle n'est pas entrée chez quelqu'un depuis neuf ans. Je peux lui proposer une chambre, l'aider à louer un studio, ou respecter son choix de rester dehors, avec une vraie tente et un repas chaud chaque jour. Les trois sont de bonnes fins pour elle.

### Chapitre 6, les trois morceaux (Port et Centre-ville)

**But :** retrouver les deux autres tiers.

- **Au Port,** le Contremaître garde le deuxième sans savoir ce que c'est. Le prendre par la force avec la rue, le voler dans l'entrepôt, ou aider Bruno et ses collègues, qui le trouvent pour moi.
- **Au Centre,** le Parrain a acheté le troisième. Le prendre avec sa rue, le voler chez lui, ou l'échanger contre un contrat.
- Les trois morceaux réunis, sur le bureau. **Cinématique, 40 secondes :** les lignes se rejoignent sur un plan de la ville, et toutes mènent à la Vieille Ville. Le téléphone sonne. Une voix douce : « Bonsoir. Vous avez quelque chose qui m'appartient. Venez dîner. » À partir de là, on m'appelle « Patron ».

### Chapitre 7, le dîner

**But :** savoir où est Sacha.

- Un vrai dîner, chez le Doyen, sans arme. Il répond à trois de mes questions, et pas plus. Il propose un marché : le carnet contre mon frère.
- Sur la nappe, un détail : un porte-clés qui vient d'un motel de la campagne. Je peux le remarquer, ou le faire découvrir par Inès sur la photo.
- **Sacha est vivant.** Il se cache au motel depuis le premier jour. Il m'a écrit la lettre **avant** de comprendre, puis n'a pas pu me prévenir. Il m'a vu dormir dehors. Il n'a pas osé venir. Scène courte, à deux, avec trois réponses possibles : la colère, le silence, ou « Viens, on rentre ».

### Chapitre 8, la ville

**But :** décider ce qu'on fait du carnet, puis affronter le Doyen (la rue la plus dure de la Vieille Ville).

| Choix | Ce qui se passe | Récompense durable |
|---|---|---|
| **Le publier** avec Inès | Le réseau du Doyen s'effondre, la police aussi est secouée | Deux dossiers classés, réputation en forte hausse dans toute la ville |
| **Le brûler** avec Sacha | Personne ne saura. Les gangs me doivent la paix | Trêve longue avec deux gangs au choix |
| **Le garder** | Je prends la place du Doyen. Sacha ne dit rien, et c'est pire | Revenus de rue +10 %, le trône du Doyen à mettre chez moi |

**Dernière cinématique, 60 secondes.** Une nuit de pluie, le port. Un cargo accoste, quelqu'un en descend avec un sac, comme moi au premier jour. Selon ce que je suis devenu, je lui tends un carton et un sandwich, je le regarde passer, ou je remonte ma vitre.

- Après la fin, la partie continue normalement. Sacha travaille au garage : réparation et peinture moins chères, les mêmes effets qu'un atelier s'il n'y en a pas.
- **Le lien avec le départ :** quitter la ville reste possible sans avoir fini l'histoire. L'histoire ne se rejoue pas dans la ville suivante.

### Des mots de Sacha, partout
Vingt petits textes à trouver, cachés dans la ville : un mot derrière une facture, une dédicace sur un mur, une cassette dans une vieille voiture. Ils racontent dix ans de vie en ville et donnent parfois une vraie adresse utile. Aucun n'est nécessaire. Écris-les tous, 40 mots au plus chacun, sans jamais expliquer l'intrigue.

### Comment c'est écrit
- Phrases courtes. Trois répliques de suite au plus avant que je puisse agir. Aucun long texte.
- Du sec, du drôle, du tendre. Personne n'explique ce qu'il ressent. Exemple :
  > **Mado :** Neuf ans que je dors là.
  > **Moi :** Et ça va ?
  > **Mado :** Le deuxième hiver, j'ai arrêté de compter les hivers.
- La rue est montrée avec respect : des gens, pas un décor ni une blague.
- Mes réponses se choisissent parmi deux ou trois, et changent vraiment quelque chose : une aide, un prix, une scène plus tard. Le jeu s'en souvient.

## C4. Vivre dehors

La règle : **dehors, chaque petite chose est une victoire.** Et on peut toujours s'en sortir.

- **Mon coin.** Je choisis un endroit parmi une dizaine de porches, ponts et cours. C'est ma première base courante : j'y dors, j'y laisse mes affaires, j'en repars. Il s'améliore : carton, couverture, sac de couchage (25 $), tente (60 $), réchaud.
- **La consigne de la gare.** Un casier, 2 $ par jour, gratuit la première fois. Il garde l'argent et les objets que je ne veux pas risquer. C'est là qu'atterrit ce que je dépose tant que je n'ai pas de toit.
- **Le froid et la pluie.** Dormir mouillé repose deux fois moins. Un abri, un feu de palette ou une couverture règle le problème.
- **Les nuits.** Une sur quatre, il se passe quelque chose, avec un bruit qui me réveille avant : quelqu'un fouille mes affaires, un agent me demande de circuler, des fêtards passent, un inconnu dépose un café. Je perds au plus 10 $. Le chien et Mado font baisser le risque.
- **Le regard des gens.** Sale et mal habillé, les passants changent de trottoir et les vigiles me suivent. Propre, tout change. On doit sentir la différence sans la lire.

**Gagner ses premiers sous**

| Activité | Gain | Durée |
|---|---|---|
| Ramasser canettes et cuivre | 5 à 15 $ | 2 minutes en marchant |
| Laver des pare-brise au feu | 2 à 6 $ par voiture | Quelques secondes, certains refusent |
| Tendre la main | 1 à 5 $, selon l'heure, la rue et mon allure | Assis, à arrêter quand je veux |
| Décharger au port avec Bruno | 45 $ | 3 minutes, porter des caisses au bon endroit |
| Plonge au bar de Nadia | 30 $ et un repas | 2 minutes |
| Livrer des repas à pied, puis à vélo ou en voiture | 8 à 20 $ par course | 1 à 2 minutes |
| Faire les poches, voler un vélo ou un colis | 10 à 60 $ | Risqué, règles actuelles |

- **Équilibre :** un joueur qui travaille honnêtement sort de la rue en 2 à 3 jours de jeu. Un voleur va un peu plus vite, avec plus d'ennuis. `equilibrage` vérifie les deux.
- **Les petits boulots restent utiles après.** Livreur, docker, taxi avec Marco : un salaire déclaré, payé en argent propre, qui fait baisser le soupçon du fisc de 2 points par jour travaillé, un jour à la fois. Avoir un vrai travail est une très bonne couverture.
- **On ne peut pas se retrouver coincé.** La soupe populaire et le foyer sont toujours gratuits. Sans un sou et sans solution pendant 5 minutes, Mado ou un passant propose quelque chose.
- **Téléphone :** il se charge à la laverie, à la gare, dans un café, pas dans la rue. Sans crédit, je reçois sans pouvoir appeler. La recharge coûte 10 $, une seule fois.
- **Hôpital ou arrestation avant le garage :** mêmes règles, mais je ressors à la gare. Pas d'équipe gratuite, pas d'arme offerte.
- **Jalons :** sans planque, je touche mes récompenses depuis le téléphone, dans « Mon histoire ». Garde aussi ce bouton après.
- **Ajoute 8 jalons** : première nuit dehors, premier repas chaud, un toit, le garage, première nuit dans mon lit, crémaillère, maison cinq étoiles, la vérité. Récompenses modestes.

## C5. Les cinématiques

- **Faites dans le jeu**, avec ses décors et ses personnages, à la vraie heure et sous la vraie pluie quand c'est possible. Pas de vidéo.
- Une petite boîte à outils en données : plans de caméra, déplacements, gestes, regards, texte, sons, fondus. Une nouvelle scène s'écrit sans toucher au code.
- Bandes noires, sous-titres lisibles, musique dédiée. Pas de voix enregistrée, sauf des souffles et des bruits.
- **Maintenir Échap une seconde passe la scène.** Aucune ne dure plus de 75 secondes. Aucun menu, aucun appel ni aucun ennemi n'interrompt une scène, et rien ne m'attaque dans les 5 secondes qui suivent.
- Mon personnage y apparaît tel qu'il est : tenue, coiffure, blessures, chien.
- Une sauvegarde faite juste avant ou après une scène reprend au bon endroit, sans la rejouer ni la sauter.
- On peut les revoir depuis l'album.
- **Compte neuf scènes** : ouverture, première nuit, premier miroir, garage, crémaillère, carnet réuni, dîner, retrouvailles, fin. Commence par l'ouverture et le garage, soignés jusqu'au bout. Les autres peuvent être plus simples.

## C6. Suivre l'histoire

- Une seule ligne sous la mini-carte : le but du moment, en 6 mots. Elle s'éteint avec une touche.
- Un repère sur la carte quand le lieu est connu. Sinon, une indication : « Demande vers la gare ».
- Les conseils actuels (épicerie, maison, vente, rue) se taisent avant le chapitre 4, puis reprennent en accord avec l'histoire, jamais en contradiction.
- L'histoire **ne bloque presque rien.** Avant le garage, on peut déjà se promener partout, voler, travailler, se faire des amis. Seuls le recrutement, les missions à distance, les business et l'achat de biens attendent la planque.
- **Si je fais les choses dans le désordre**, l'histoire suit : une rue déjà prise, un chef déjà tombé ou une maison déjà achetée valident l'étape avec une scène adaptée.

**Dans une ancienne partie**, rien n'est enlevé : ni planque, ni hommes, ni argent. L'histoire démarre au chapitre 4 : en rangeant le garage, je trouve la couverture du carnet et une photo de Sacha. Tout ce que j'ai déjà fait compte. Une seule annonce au premier lancement : « Ta ville a une histoire », avec le choix de continuer ou de créer une nouvelle partie à côté.

# D. La rue vivante

La règle : **chaque détail doit se voir, se comprendre et donner un choix, ou bien rester un simple décor.** Rien ne doit devenir une corvée.

**Avant de commencer cette partie :**
- Essaie de braquer un passant dans le vrai jeu, comme un joueur qui n'a rien lu : avec un pistolet, à mains nues, puis dans la foule. C'est déjà possible (clic droit tenu pour viser, puis E pour « Exiger l'argent »), mais je ne l'ai jamais remarqué. Trouve pourquoi et note la cause en cinq lignes : elle guide la section D1.
- Laisse une voiture volée au milieu d'une rue, puis devant la planque. Note ce qui se passe pendant 3 minutes.
- **Les nouveaux quartiers.** Partout où ce document cite la Banlieue, le Port ou le Centre, applique la Banlieue aux Terrasses, aux Lilas et à la campagne, le Port aux Fonderies, et le Centre aux autres nouveaux quartiers. Événements et petites scènes se jouent près de moi, dans tous les quartiers. Sur l'autoroute, seulement une panne ou un accrochage sur la bande d'arrêt.
- **Avant le garage** (chapitres 0 à 3), les événements restent rares et doux : le malaise, le portefeuille, la panne, l'accrochage, la sortie de bar. Aucun pendant le chapitre 0.

## D1. Braquer les gens

La base existe. Il faut la rendre évidente, fiable et plus riche.

### Ce que le joueur doit comprendre tout seul
- Arme en main, à moins de 8 m d'un passant, une aide courte apparaît près de lui : « Clic droit : menacer ». Elle s'efface après 5 braquages réussis.
- Dès qu'il est tenu en joue, les demandes s'affichent à côté de lui avec leur touche : **E** pour la demande proposée, **T** pour la suivante.
- Le clic gauche continue de tirer. Viser quelqu'un ne tire jamais tout seul.
- Un passant visé **s'arrête et réagit selon son caractère**, d'après les chances déjà dans le jeu. La peur de la foule ne le fait plus fuir avant qu'il ait choisi.
- Si la limite de passants détaillés est atteinte, le plus ancien au calme redevient simple passant. Le jeu ne refuse jamais un braquage sans le dire.

### Ce qu'on peut demander

| Demande | Durée | Résultat |
|---|---|---|
| L'argent | 3 s | Une somme selon le quartier et l'allure de la personne |
| Les objets de valeur | 3 s | Une montre, un bijou ou un téléphone, à revendre au receleur. Parfois rien |
| Les clés de voiture | 2 s | Seulement un conducteur, à l'arrêt ou près de sa voiture : elle s'ouvre sans forcer la serrure |
| À terre | 1,5 s | Il se couche environ 40 s et ne peut ni fuir ni appeler pendant ce temps |
| Le silence | 1,2 s | Comme aujourd'hui |

Les demandes chez l'habitant (coffre, clé de la maison, départ) ne changent pas.

- **Argent d'un passant dans la rue :** environ 20 à 60 $ en Banlieue, 30 à 90 $ au Port, 60 à 180 $ au Centre. Les 90 à 290 $ actuels restent pour les habitants chez eux et les commerçants gardent leur somme, sinon la rue rapporterait plus que les vrais coups. `equilibrage` tranche.
- La personne braquée n'a plus rien pendant un jour de jeu, soit 24 minutes.

### Pour que chaque braquage soit différent
- Le geste se voit : mains levées, il fouille ses poches, tend l'argent ou le jette par terre.
- Une réplique courte selon le caractère, avec au moins 6 variantes chacun.
- Surprises rares : il n'a rien, il tente de fuir en jetant son sac, il travaille pour un gang de la rue, c'est un policier en civil (2 % au plus, avec un indice visible avant).
- Dans la foule, certains fuient, d'autres filment ou s'arrêtent. Un courageux peut s'interposer, un seul à la fois.

### Les conséquences
- Un braquage vu ou raconté ouvre une **petite affaire**, « Vol avec menace », de la même gravité et avec le même plafond qu'un vol de voiture. Rien si personne n'a vu et que la victime a promis le silence.
- La victime garde sa rancune et son souvenir, avec les règles actuelles. Elle peut reconnaître le joueur plus tard.
- Après 3 braquages dans la même rue en un jour de jeu : moins de passants, commerçants méfiants, un agent à pied qui passe plus souvent. Tout revient à la normale au bout d'un jour.

## D2. La voiture mal garée

### Quand une voiture gêne
Elle est arrêtée, sans personne dedans, et bloque une voie, un carrefour, un passage piéton ou la sortie de la planque. Une voiture rangée au bord ou sur une place n'est **jamais** enlevée. La même règle vaut pour toutes les voitures, pas seulement celles du joueur.

| Temps (réel) | Ce qui se passe |
|---|---|
| Tout de suite | Les conducteurs contournent. Sinon klaxons, avec les règles actuelles |
| 30 s | Si elle est au joueur ou volée par lui, message : « Ta voiture bloque la rue du Moulin » |
| 75 s | Quelqu'un appelle la dépanneuse. Elle part du dépôt le plus proche, hors de vue, et roule par les rues, gyrophare orange |
| À son arrivée | Le dépanneur descend, accroche, treuille en 20 s et repart avec la voiture |

- Un bouchon ne fait plus abandonner leur voiture aux conducteurs : ils contournent ou font demi-tour. Ils ne s'enfuient à pied que par peur.
- Le compte s'arrête si le joueur ou un des siens est dans la voiture ou à moins de 8 m dehors, et pendant une fusillade, une action en ville ou une poursuite. Être rentré chez soi ne l'arrête pas.
- Une seule dépanneuse d'enlèvement à la fois. Loin du joueur, l'enlèvement se fait en données, sans rien dessiner. Une voiture abandonnée par un conducteur paniqué garde sa règle actuelle, et celles d'un événement ou d'une livraison en cours ne sont pas enlevées avant la fin.
- Si la dépanneuse est elle-même bloquée 30 s hors de vue, la voiture est enlevée sans elle. **La rue doit toujours finir par se libérer.**

### Ce que le joueur peut faire
- Remonter dans la voiture : la dépanneuse repart.
- Payer le dépanneur 60 $ pour qu'il oublie.
- Le menacer comme n'importe quel passant : il laisse la voiture et s'en va.
- Voler la dépanneuse, comme un autre véhicule.

### La fourrière
- Un petit terrain clôturé avec une guérite, sur la place réservée dans les Fonderies, visible sur la carte. 
- **Voiture achetée :** 150 $, sur place ou par le téléphone. Elle n'est jamais perdue, même après des semaines sans jouer.
- **Voiture volée :** gardée un jour de jeu, puis perdue. La récupérer au guichet est possible si personne n'a signalé le vol. Si elle est recherchée, le gardien appelle la police.
- **La reprendre la nuit :** passer la clôture, éviter le gardien, forcer le portail. Une petite infiltration avec les règles existantes.
- L'argent et les objets restent dans le coffre. **Un corps dans le coffre est découvert** après 5 minutes : l'affaire s'ouvre avec la plaque comme indice. Un message prévient dès l'enlèvement : « Ta voiture part à la fourrière, avec ce qu'il y a dedans ».

## D3. Les nouveaux événements de rue

Ils s'ajoutent aux 7 événements de rue et aux 15 du téléphone, et suivent les règles actuelles des événements de rue : un seul à la fois, seulement au calme et en balade, annonce courte, repère sur la carte, aucun risque à les ignorer. Un même événement ne revient pas avant que 5 autres soient passés. Rapproche-les un peu : un toutes les 2 min 30 à 4 minutes.

| Événement | Ce qui se passe | Les choix |
|---|---|---|
| **Un malaise** | Un passant s'effondre, les gens s'arrêtent | Le soigner, appeler l'ambulance, lui faire les poches |
| **Vol à l'arraché** | Un voleur arrache un sac et court | Le rattraper, puis rendre le sac ou le garder |
| **On te vole** | Un voleur te bouscule et file avec un peu de ton argent, 10 % au plus et 200 $ maximum | Le rattraper et tout reprendre, ou laisser courir |
| **Accrochage** | Deux conducteurs descendent et se disputent, moteur tournant | Calmer, regarder, partir avec une des voitures |
| **Le portefeuille** | Un portefeuille au sol, avec le nom d'un vrai habitant | Le rapporter chez lui, ou garder l'argent et repérer l'adresse |
| **Panne de voiture** | Quelqu'un attend, capot ouvert | Aider, braquer, voler la voiture si elle redémarre |
| **Braquage d'un autre** | Deux inconnus cagoulés attaquent une boutique | Défendre le commerçant, les laisser faire, ou les dépouiller à la sortie |
| **Coupure de courant** | Une rue dans le noir pendant 3 minutes, plus souvent sous l'orage : lampadaires, enseignes et alarmes coupés | Profiter du noir pour cambrioler |
| **Contrôle routier** | Deux agents arrêtent des voitures à un carrefour, annoncés de loin | Passer, faire demi-tour, prendre une autre rue. Danger seulement si la voiture est recherchée, si tu l'es, ou s'il y a un corps dans le coffre |
| **Sortie de bar** | La nuit, un homme ivre cherche la bagarre ou son chemin | Le raccompagner, l'ignorer, se battre, le dépouiller |
| **Livraison sans surveillance** | Un livreur entre dans un immeuble, camionnette ouverte | Prendre un colis, partir avec la camionnette, passer son chemin |
| **On t'a filmé** | Après un acte vu, un passant s'éloigne avec sa vidéo | Le rattraper et exiger le silence. Sinon, elle peut mener à l'événement du téléphone sur la photo |

- Chaque choix a un effet réel sur l'argent, la réputation, les souvenirs des gens ou la police, avec les systèmes existants.
- Les personnages sont de **vrais habitants** quand c'est possible. Celui qu'on aide s'en souvient, salue, et peut donner son numéro.
- Chaque événement a au moins 2 déroulements, tirés au hasard : l'homme au malaise peut se relever seul, la panne peut être un piège, le voleur peut rendre l'argent ou se battre.
- Aucun enfant dans ces scènes, ni comme victime, ni comme auteur.

## D4. Les petites scènes de décor

Sans annonce, sans repère, sans récompense. Une toutes les 40 à 90 secondes au plus, hors combat, jouée par la foule déjà présente.

- **Matin :** camion des poubelles qui s'arrête de porte en porte, commerçant qui lève son rideau et balaie, livreur en double file, feux de détresse allumés.
- **Journée :** dispute pour une place, deux voisins qui bavardent, musicien de rue à qui on peut laisser une pièce, chien qui tire son maître.
- **Pluie :** parapluies ouverts, passants qui courent s'abriter, voiture qui éclabousse le trottoir.
- **Soir et nuit :** dispute derrière une fenêtre allumée, groupe qui rit à la sortie d'un bar, chat qui traverse, taxi qui dépose quelqu'un.

## D5. Les réactions de la vraie vie

- **Bousculer quelqu'un** en courant : il proteste, peut laisser tomber ce qu'il porte, et un bagarreur te suit quelques pas.
- **Rouler comme un fou devant la police :** feu rouge grillé ou grande vitesse, vus par un agent, donnent un signe de s'arrêter. S'arrêter coûte 40 $, 80 $ en cas de récidive. Fuir lance une recherche de niveau 1. Sans agent, rien.
- **Cogner une voiture garée** peut déclencher son alarme quelques secondes, et son propriétaire sort s'il habite là.
- **Heurter une voiture qui roule :** son conducteur descend râler, repart, ou demande 50 $. Payer évite l'appel à la police.
- **Marcher blessé ou taché :** les gens s'écartent, un coopératif propose d'appeler une ambulance.
- **Se garer devant chez quelqu'un** la nuit, moteur allumé, attire un regard à la fenêtre.
- **Rendre service** se voit : un commerçant aidé fait signe de loin, une victime évite le trottoir où tu es.

## D6. Les armes tombent au sol

Aujourd'hui, un ennemi laisse son arme seulement 10 à 50 % du temps, et il faut fouiller son corps. La nouvelle règle : **un ennemi qui tombe lâche toujours l'arme qu'il avait en main, et on peut la prendre.**

### Ce qu'on voit
- L'arme quitte sa main, tombe à côté de lui avec un bruit de métal et reste au sol. Un léger reflet la rend visible la nuit. Son nom et sa rareté s'affichent à moins de 3 m.
- Cela vaut pour les gangs, la police, les gardes, les chefs et les habitants armés. Un ennemi à mains nues ne lâche rien.
- L'arme tombe toujours à un endroit accessible : jamais dans un mur, sous une voiture ou dans l'eau.

### La ramasser
- **E**, à moins de 1,8 m, en 0,4 s, même pendant un combat. Secourir un homme à terre passe avant.
- Elle va dans un emplacement libre parmi les quatre. S'ils sont pleins, elle remplace l'arme en main, qui tombe à sa place. Si on a déjà la même arme, de même rareté ou mieux, on prend seulement ses balles.
- **Elle sert tout de suite**, avec ce qui reste dans son chargeur et une petite réserve. À la sortie suivante, ses munitions sont pleines, comme pour les autres.
- Un homme de l'équipe sans arme, ou à sec, ramasse seul celle qui est à côté de lui.
- Elle rejoint le stock au retour, et suit les règles actuelles du butin en cas de défaite. Une rue gagnée ramasse toujours tout d'office.

### Pour garder l'équilibre
- L'arme lâchée est **commune** par défaut. Les chances actuelles, de 10 à 50 %, servent maintenant à tirer une arme de meilleure rareté. Une arme n'est donnée qu'une fois : fouiller le corps donne l'argent, plus l'arme. Un chef garde en plus son objet actuel.
- Démonter une arme commune ramassée ainsi rapporte moitié moins de pièces, arrondi au-dessous. `equilibrage` vérifie que l'atelier ne devient pas gratuit.

### Les conséquences
- Une arme déjà utilisée par le joueur pour tuer, puis laissée au sol, peut être trouvée par la police et devenir un indice, avec les règles actuelles de l'arme du crime.
- Prendre l'arme d'un policier se remarque : si on est arrêté avec elle, elle relie le joueur à l'affaire de ce policier.
- Une arme oubliée disparaît à la fin de la sortie, ou après 5 minutes hors de vue. 20 armes au sol au plus, les plus anciennes et les plus loin partent d'abord.

## D7. Limites de cette partie

- Si la place manque dans la foule ou la circulation, l'événement est remis à plus tard.
- Rien ne démarre pendant une cinématique, une scène de l'histoire, une mission, un procès ou la prison.
- Une annonce au plus par événement, aucune pour une petite scène de décor. Tout se joue dans la rue, avec E et T.
- Deux réglages dans le menu : fréquence des événements (rare, normale, élevée) et fourrière (activée ou non).

# E. La police et les cachettes

La règle : **la police sait seulement ce qu'elle a appris.** Si elle me trouve, je dois pouvoir comprendre comment.

**Avant de commencer cette partie**, dresse la liste de tous les endroits du code où la police lit ma vraie position. Pour chacun : ce qui le déclenche, et s'il est justifié par un regard, un bruit ou le téléphone. L'encyclopédie en donne trois à vérifier :
- une patrouille sans lieu d'appel va là où se trouve mon équipe quand elle entre en ville ;
- les deux agents envoyés pour un mandat connaissent ma position au départ, et une équipe revient toutes les 3 à 5 minutes ;
- la zone de recherche se pose sur moi quand le niveau monte, même si personne ne m'a vu.

La police part du commissariat ou de la patrouille du secteur, comme dans la grande carte. Ne change pas ses autres chiffres : niveaux, vues, dossiers, procès, prison.

## E1. Ce que la police sait

La police garde un **dernier endroit connu** : un lieu et une heure. Il ne change que pour l'une de ces raisons :

| Raison | Ce qu'elle apprend |
|---|---|
| Un agent me voit | Ma position exacte, tant qu'il me voit |
| Un témoin appelle | L'endroit où **il** m'a vu, pas celui où je suis maintenant |
| Un bruit ou une alarme | L'endroit du bruit |
| Mon téléphone est tracé | Une zone approximative, avec les règles actuelles (niveau 2 et plus) |

- **Les patrouilles** vont au dernier endroit connu. S'il n'y en a pas, elles vont au lieu du crime. Jamais à ma position réelle.
- **La zone bleue** se pose sur le dernier endroit connu, avec sa taille et sa croissance actuelles.
- Les vagues suivantes et les barrages suivent la même règle : un barrage demande qu'un agent m'ait vu rouler dans les 10 dernières secondes.
- Quand la police me retrouve, une ligne courte dit pourquoi : « Un passant t'a reconnu », « Ton téléphone t'a trahi », « Un agent t'a vu ».

## E2. Recherché par mandat

Aujourd'hui, deux agents viennent droit sur moi. À la place, ils enquêtent.

- Après la perquisition, une équipe de deux agents vérifie **les lieux qu'elle connaît**, un par un : le dernier endroit connu, mes biens achetés (ils sont à mon nom), puis la planque si elle est connue (section E4). Un squat ou un relais n'est pas connu tant qu'on ne m'y a pas vu.
- Elle reste environ 1 minute devant chaque lieu, puis passe au suivant. Entre deux lieux éloignés, son trajet compte 90 secondes au plus. Trois lieux par passage au maximum, les plus proches du dernier endroit connu d'abord. Rien trouvé : elle repart et revient 3 à 5 minutes plus tard, comme aujourd'hui. Toujours une seule équipe à la fois.
- Si un agent me voit, la poursuite se joue comme les autres : je peux casser la vue et me cacher. Les 8 secondes pour ranger mon arme ne changent pas.
- **Avis de recherche :** tant que le mandat dure, un passant qui voit mon visage à moins de 6 m pendant 3 secondes peut me reconnaître et appeler. 10 % de chances par passant, un appel toutes les 3 minutes au plus. Cagoule ou voiture : impossible. Autre tenue : chances divisées par deux.
- Le mandat ne s'efface pas tout seul. Se cacher fait gagner du temps, ça ne règle pas l'affaire.

## E3. Se cacher en ville

### Les cachettes

| Cachette | Où | Particularité |
|---|---|---|
| Benne à ordures | Ruelles et arrière-cours | Très sûre |
| Voiture garée, allongé à l'arrière | Une voiture à moi, ou déjà ouverte | Mauvaise si la voiture est reconnue |
| Porche ou recoin sombre | Façades | Bonne la nuit, faible le jour |
| Dans un bâtiment où je peux entrer | Maison ou logement ouvert | Les habitants réagissent avec les règles actuelles |

- Entre 3 et 5 cachettes par rue, dans tous les quartiers, placées dans le décor existant, jamais sur la chaussée ni sur un passage. Sur l'autoroute, seulement l'aire de repos. Dans un immeuble où l'on entre, la cage d'escalier et le local à poubelles en sont aussi. Elles servent aussi hors poursuite.
- **E** près d'une cachette : « Se cacher », 1 seconde. **E** ou un déplacement pour sortir. Impossible en portant un corps.
- Mes hommes qui me suivent se mettent à couvert à côté s'ils le peuvent. Sinon, ils s'éloignent : ils ne restent pas debout devant ma cachette.

### Est-ce que ça marche ?
- **Un agent m'a vu entrer**, ou me voyait encore 3 secondes avant : il vient directement à la cachette.
- **Personne ne m'a vu :** je suis invisible de loin. Un agent qui fouille à moins de 4 m peut vérifier la cachette, une seule fois par agent : 10 % pour une benne ou un bâtiment, 20 % pour une voiture, 15 % la nuit et 35 % le jour pour un porche.
- Un agent qui va vérifier se tourne d'abord vers la cachette pendant 2 secondes. Je peux encore sortir et courir.
- Un passant qui m'a vu entrer peut le dire à un agent proche, avec les règles actuelles des témoins.
- Un téléphone allumé garde son défaut : la zone me suit. L'éteindre d'abord est le bon réflexe.
- Si on me trouve, on m'arrête selon les règles actuelles. On ne me tire pas dessus parce que je sors d'une benne.
- Pendant que je suis caché, la jauge baisse de 0,6 par seconde, avec les mêmes conditions qu'aujourd'hui.

### Chez un ami
Par le téléphone : « Je peux venir chez toi ? » Seulement un ami qui a un logement en ville et une bonne relation. Je dois m'y rendre moi-même. J'y suis en sécurité 5 minutes, une fois par jour de jeu. Si un agent m'a vu entrer, il vient, et l'ami perd un peu de confiance. Si les amis n'ont pas d'adresse dans le code, abandonne ce point et note-le.

## E4. La planque sous surveillance

Cela vaut pour la planque, mon logement, les biens qui servent de planque et les squats. Un coin de rue, la pension et le foyer ne sont pas surveillés : j'y suis simplement visible. Chaque lieu a son propre état.

| État | Ce que ça veut dire |
|---|---|
| **Inconnue** | La police ne sait pas. C'est l'état de départ |
| **Connue** | La police sait que ce lieu est à moi |
| **Surveillée** | Une voiture banalisée est dehors en ce moment |

### Comment elle devient connue
- Un agent me voit entrer ou sortir alors que je suis recherché.
- Mon téléphone est tracé pendant 30 secondes à l'intérieur, au niveau 2 ou plus.
- Une voiture reconnue par la police reste garée devant plus de 2 minutes pendant une recherche.
- La perquisition d'un mandat a eu lieu ici, ou c'est un bien acheté et un mandat est signé.

Elle redevient inconnue après 2 jours de jeu (48 minutes) sans m'y avoir vu, sauf pendant un mandat.

### Quand la surveillance commence
Le lieu est connu **et** je suis recherché ou sous mandat. Une voiture banalisée arrive par les rues et se gare entre 20 et 35 m, avec deux agents. Une seule surveillance à la fois dans la ville, sur le lieu où on m'a vu en dernier.

- **Elle dure 5 minutes** depuis la dernière fois qu'ils m'ont vu. Le temps compte aussi quand je suis à l'intérieur, et s'arrête pendant une mission du menu, un procès ou la prison.
- **Pendant ce temps**, ma jauge ne descend pas sous 20. Le pot-de-vin actuel reste possible et passe sous cette limite. Si je ne suis plus recherché et sans mandat, la voiture s'en va.
- **Sous mandat**, elle part au bout de 5 minutes puis revient 3 à 5 minutes plus tard. Elle remplace alors l'équipe de la section E2. Il y a donc toujours un moment pour sortir.
- **Les agents de la voiture n'entrent pas.** Ils regardent et préviennent. C'est la descente (section E5) qui entre.
- Si je sors sous leurs yeux, ils me repèrent avec les sens normaux d'un agent : distance, tenue, nuit, cagoule. Ils appellent une patrouille et me suivent. Sortir ne lance plus de patrouille automatique si personne ne me voit.
- Mes hommes entrent, sortent et travaillent normalement. La surveillance ne concerne que moi.

### Le savoir avant de se faire prendre
- **À la planque :** une ligne « Dehors » dit « Calme » ou « Une voiture est garée en face depuis 2 min », et de quel côté elle regarde.
- **En ville :** la voiture banalisée se reconnaît à un détail : deux hommes assis, moteur éteint, vitre entrouverte. Une fois vue, elle reste sur la carte.
- **Un homme resté à la planque** me prévient par téléphone : « Rentre pas maintenant, on est surveillés. »

### Sortir ou rentrer malgré eux

| Moyen | Comment ça marche |
|---|---|
| **La porte de derrière** | Gratuite, dès le début. Débouche de l'autre côté du bâtiment. Une fois sur trois, la voiture surveille ce côté : la ligne « Dehors » le dit |
| **Changer de tenue** | Ils me reconnaissent moins vite, avec les règles actuelles |
| **Caché dans une voiture** | Un de mes hommes conduit, je suis allongé à l'arrière. 85 % de chances de passer, 40 % si la voiture est reconnue |
| **Une diversion** | Un de mes hommes les occupe pendant 45 secondes. Il ne risque rien s'il est sans arme. Une fois par surveillance |
| **La relève** | À mi-temps, les agents changent : 20 secondes sans personne qui regarde |
| **Attendre** | Ils finissent par partir |
| **Aller ailleurs** | Un squat, un autre bien, un relais, chez un ami |

Les attaquer est possible et se paie comme toute attaque de policiers.

La porte de derrière existe seulement pour la planque et les maisons. Dans un immeuble, une sortie par la cour joue le même rôle si le décor le permet, sinon elle n'est pas proposée.

## E5. La descente

La surveillance est l'avertissement, la descente est le danger. La planque reste un bon refuge, mais plus un refuge sans fin.

### Quand elle arrive
Il faut que le lieu soit **connu**, que la police pense que je suis dedans (on m'y a vu entrer, ou mon téléphone y est tracé), et l'un de ces deux cas :

| Cas | Délai |
|---|---|
| Un mandat est signé | Après 3 minutes de surveillance sans m'avoir vu ressortir |
| Je suis au niveau 3 et un agent m'a vu entrer | 90 secondes après |

- Au niveau 1 ou 2 sans mandat, jamais de descente : seulement la surveillance.
- S'ils me voient ressortir, elle est annulée. Si je sors sans être vu, elle a lieu quand même, dans une planque vide.
- Une descente par jour de jeu (24 minutes) au plus, jamais avant le chapitre 4 de l'histoire ni pendant les 30 minutes qui suivent l'ouverture du garage. Si le mandat prévoit une perquisition dans ce même lieu, les deux ne font qu'une.

### Je suis toujours prévenu
- La ligne « Dehors » passe à « Ils se préparent » 45 secondes avant. Un homme à la planque ou l'avocat, si j'ai son numéro, peut prévenir 30 secondes plus tôt.
- Puis on entend les voitures. À zéro, ils frappent à la porte et entrent 5 secondes après.
- L'annonce ferme les panneaux ouverts et propose les choix. Si je dors, la descente me réveille dès l'annonce des 45 secondes, par le point d'entrée prévu en A2, avec tout le délai pour réagir. Le chien, s'il est là, grogne 10 secondes avant l'annonce.

### Mes choix

| Choix | Ce qui se passe |
|---|---|
| **Fuir par derrière** | Je me retrouve dehors, côté cour. Deux agents gardent ce côté une fois sur trois, et la ligne « Dehors » le dit |
| **Me cacher à l'intérieur** | Je reste dans une cachette de la planque. 50 % de chances de ne pas être trouvé, 35 % si on m'a vu entrer |
| **Me rendre** | Arrestation actuelle, sans combat |
| **Me battre** | Le combat a lieu devant et dans la planque, avec les hommes présents et valides. Chaque policier touché compte comme en ville |

Sans réponse, le personnage se cache. Avant l'entrée, un bouton fait disparaître **une seule** chose : l'arme du crime ou les vêtements tachés.

### L'équipe
Celle du niveau de recherche actuel, et au moins 4 agents. La fouille dure 30 secondes. Ensuite, ils repartent et la surveillance s'arrête.

### Ce que je perds
- **Ce qu'ils trouvent dans ce lieu**, avec les règles de la perquisition : arme du crime, vêtements tachés, corps, et objets volés rangés ici. Ce qui est ailleurs n'est pas touché. Ce qui est dans une cachette de la maison suit les chances de B6.
- **Argent sale rangé dans ce lieu :** 15 % au plus, et 2 000 $ maximum. Jamais l'argent propre. Si je suis arrêté, cette somme compte dans la limite de 20 % déjà prévue.
- **La porte est cassée :** 200 $ de réparation. Tant qu'elle n'est pas réparée, la prochaine descente entre sans les 5 secondes.
- **Jamais perdus :** la planque, ses pièces, mes biens, mes meubles, mon matériel, mes autres armes, mes hommes qui ne se battent pas. Un squat, lui, est perdu après une descente, sauf le garage.
- Si je suis pris, l'arrestation et le procès suivent les règles actuelles. Si je m'échappe, la poursuite continue dehors, sur le dernier endroit connu.

### Si je ne suis pas là
Elle se fait en données et un message me prévient : « Descente à la planque ». Mêmes pertes. Si je suis en ville, je peux revenir voir, ou rester loin.

## E6. Ce que je vois à l'écran

- Sous les boucliers, un seul mot avec une icône : **Vu** (un agent me regarde), **Cherché** (ils fouillent), **Caché** (je suis dans une cachette ou un lieu sûr). Rien quand je ne suis pas recherché.
- Une cachette proche se montre par une petite icône, seulement quand je suis recherché ou à moins de 3 m.
- Dans une cachette, la caméra reste sur moi et je vois les agents passer. Le son baisse un peu, on entend leurs pas.
- Quand un agent s'approche d'une cachette pour vérifier, son icône d'éveil habituelle s'affiche.
- La fiche de chaque lieu montre son état : inconnue, connue ou surveillée, et la raison.
- Un conseil, une seule fois, à la première poursuite : « Casse la vue, puis cache-toi ».

## E7. Ce qu'on ne fait pas

- Pas de descente surprise : elle est toujours annoncée, et toujours évitable.
- Pas de planque détruite ni de partie perdue à cause d'une descente.
- Pas de souffle à retenir ni de jauge en plus dans une cachette. Si je n'ai rien fait, personne ne surveille ma planque.

## E8. Limites de cette partie

- La voiture banalisée et ses agents comptent dans le nombre actuel de policiers et de voitures. Loin de moi, la surveillance se fait en données, sans rien dessiner.
- Si la voiture ne trouve pas de place ou reste bloquée 30 secondes, elle se gare à la place libre la plus proche. Elle ne bloque jamais la rue, et la dépanneuse ne l'enlève pas.
- Une descente interrompue par une sauvegarde reprend au même point, sans pertes comptées deux fois.
- Elle ne démarre jamais pendant une mission, un procès ou la prison : elle attend.
- Un agent qui cherche ne reste jamais figé devant une cachette.
- Les missions du menu gardent leurs règles.

# F. L'équilibre et la fluidité

## F1. Les robots

Sans image, sur 3 graines. Corrige les chiffres jusqu'à atteindre ces résultats.

| Ce que fait le robot | Résultat voulu |
|---|---|
| Il commence une partie et ne fait que des petits boulots | Un toit en 2 à 3 jours de jeu, le garage en 5 à 7 |
| Il commence et vole tout ce qu'il peut | Le garage en 3 à 5 jours |
| Il ne comprend rien et marche au hasard | Jamais bloqué, jamais à zéro partout plus de 5 minutes |
| Il vit normalement avec une maison équipée | Moins de 10 % de son temps réel à manger, dormir, se laver et faire les courses |
| Il joue 20 jours de jeu après le garage | Le rythme de la grande carte, à 10 % près |
| Il commande 100 livraisons, partout en ville | 100 arrivent, aucune rue bloquée plus de 90 secondes |
| Il casse la vue, puis se cache (niveau 1 ou 2, 200 essais) | 65 à 80 % de fuites réussies |
| Il se cache sous les yeux d'un agent | Moins de 10 % |
| Il reste debout dans la rue | Comme aujourd'hui (5 à 21 %) |
| Il fuit loin, à pied ou en voiture | Comme aujourd'hui (86 % et 91 %) |

Cherche aussi : personnage ou voiture figés, meuble qui enferme quelqu'un, repas ou meuble dupliqué, argent qui s'emballe, chapitre impossible à finir, sauvegarde qui perd quelque chose.

Les meubles et la vie courante sont des dépenses, pas des revenus : ils doivent absorber une partie de l'argent de la grande ville sans ralentir le départ (prestige) de plus de 2 heures.

## F2. Rester fluide

- **Limites inchangées :** 60 images par seconde, moins de 150 draw calls, 30 personnes détaillées, 120 passants, 6 lumières dynamiques, premier chargement sous 20 Mo. Les scènes, les livreurs et les clients empruntent la foule et la circulation existantes.
- **Maison :** 120 objets par logement au plus, meubles et bibelots compris, en `InstancedMesh`, avec le matériau et la palette partagés. Budget de 600 triangles par meuble, 200 par bibelot. Un seul intérieur chargé à la fois.
- **Modèles :** les 80 meubles se chargent à la demande, pas au démarrage. Les photos du catalogue sont prises automatiquement à partir des vrais modèles.
- **Sauvegarde :** un meuble tient en quelques nombres (modèle, place, angle, couleur). Moins de 3 Mo par partie. Si trois parties ne tiennent pas dans le stockage actuel du navigateur, passe à IndexedDB derrière `SaveStore`, avec reprise automatique des anciennes sauvegardes.
- Une scène ou une livraison interrompue se range seule : personne ne reste figé, aucune voiture ne reste en travers.

## F3. Ce qu'on ne fait pas

- Pas de mort de faim, de froid ou de fatigue. Pas de maladie longue. Pas d'essence.
- Pas d'enfants dans les scènes, ni à la maison.
- Pas de magasin de meubles à visiter pour l'instant, pas de construction de murs ni d'étage.
- Pas de message pour chaque geste. Une chose importante à la fois.
- Pas de drogue ni d'alcool comme solution à la rue. Rien de moqueur envers les gens qui y vivent.
- Pas de fenêtre qui coupe le jeu dehors, sauf choisir son réveil, lire le bilan du matin et les cinématiques.
- Tout reste abstrait et sobre : des règles de jeu, aucune technique réelle expliquée, aucune marque ni lieu réel.
