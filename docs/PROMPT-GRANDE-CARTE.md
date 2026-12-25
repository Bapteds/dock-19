Tu es le chef d'orchestre d'un ajout au jeu : **la grande ville**. La carte devient environ 25 fois plus grande : 8 nouveaux quartiers, dont un pavillonnaire, une côte, une rivière, une autoroute qui fait le tour et une autre qui traverse. Les routes sont larges et dégagées, et **la conduite est refaite** pour être un vrai plaisir. On peut entrer dans beaucoup plus de bâtiments : appartements en étage, centre commercial, vendeurs de voitures. L'ancienne ville reste à sa place, au cœur de la nouvelle.

Tu délègues aux agents de `.claude/agents/`, tous en Opus 5.6, et tu n'écris pas le code toi-même. Dans une vague, lance tous les agents dans un seul message. Chaque consigne contient l'objectif, les sections du document concernées et le résultat attendu, car l'agent ne voit pas cette conversation.

# Étape 0 : état des lieux (toi seul)

1. Lis `CLAUDE.md`, `docs/DECISIONS.md`, `docs/BUGS.md`, les types partagés, et dans `docs/encyclopedie/` : le volume 2 (chapitres 1 à 5, 11, 19 à 23) et le volume 8 (chapitres 3, 6, 11, 20 et 21). Le code fait foi : si ce prompt le contredit, adapte ce prompt et note-le dans `docs/DECISIONS.md`.
2. S'il reste du travail non commité ou une vague en cours, arrête-toi et dis-le-moi. Sinon, pars de la branche `reparations` terminée, ou de la version la plus récente du jeu si elle y est déjà fusionnée. Lance `npm run check` ; s'il échoue, répare d'abord avec `integrateur`.
3. **Trouve tout ce qui empêche une voiture de passer.** L'encyclopédie signale des bennes en travers des rues de la Banlieue, à l'est de l'avenue de l'Ouest, et la rue de la Gare fermée par des travaux. Cherche aussi les caisses, palettes, conteneurs et barrières des autres rues. Pour chaque objet : où il est, ce qu'il bloque, et s'il sert d'abri en combat.
4. **Trouve tout ce qui suppose une petite ville** : tailles écrites en dur, grille de déplacement, « 3 quartiers », « 9 rues », entrées de la ville, distances d'apparition, durées de trajet, carte dessinée d'un bloc. Cette liste guide `architecte`.
5. **Mesure les routes et conduis 5 minutes** : largeur de chaque type de voie, d'un trottoir et d'une berline, et ce qui rend la conduite désagréable (réponse, virages, freinage, chocs, caméra). Écris les causes trouvées dans le code en dix lignes.
6. Mesure le point de départ sur ce Mac : images par seconde, draw calls, mémoire, temps de chargement, durée d'un pas de simulation, taille d'une sauvegarde.
7. Mets de côté une copie d'une vraie sauvegarde pour les essais. Pose le tag git `avant-grande-carte`, crée la branche `grande-carte` et copie la partie « Document de design » dans `docs/GDD-GRANDE-CARTE.md`.

# Vagues

**Vague 1, la conduite et les rues libres.** Sections 1 et 2, dans la ville actuelle. En parallèle : l'agent qui possède les véhicules (conduite), `dev-rendu` (caméra, effets), `dev-son` (moteur, pneus), `dev-monde` (rues dégagées et élargies) et `dev-ia` (circulation, police au volant). Puis `integrateur`. **Arrête-toi et fais-moi essayer** : une piste d'essai et la ville, avec les trois réglages de conduite, les deux façons de diriger et les deux caméras de la section 2, que je peux changer en jeu avec une touche. **C'est moi qui choisis.** On corrige jusqu'à ce que ce soit agréable : toute la suite en dépend, car la taille des routes suit la conduite retenue.

**Vague 2, les fondations.** `architecte` seul : ville découpée en morceaux, plan en données, autoroutes et ponts, listes de quartiers et de rues sans nombre fixe, étages d'immeuble, migration des sauvegardes, nouveaux modèles dans `docs/ASSETS.md`. Il lit tout le document : les types prévoient dès maintenant les sections 1 à 10.

**Vague 3, la ville vide.** Sections 3, 4 et 9. Toutes les routes, les autoroutes, la côte et les limites, avec de simples blocs gris à la place des nouveaux bâtiments. La circulation roule, les morceaux se chargent, les deux cartes marchent. Agents : `dev-monde`, `dev-rendu`, `dev-carte`, `dev-sauvegarde`. Puis `integrateur`. **Arrête-toi et fais-moi essayer** : je dois faire le tour de la ville en voiture, prendre deux échangeurs et revenir à la planque. Donne-moi les mesures du point 6, avant et après. Montre-moi aussi la ville vue de très haut : si elle ressemble encore à des rectangles rangés, refais le tracé avant de continuer.

**Vague 4, les quartiers.** Après mon accord, section 5. D'abord les agents Blender font la fiche de style et la boîte de pièces commune (scripts sans fenêtre en parallèle, un seul agent à la fois sur le MCP Blender). Ensuite, en parallèle, **un agent par quartier**, chacun dans son propre fichier de données. Puis `integrateur`. **Arrête-toi et fais-moi visiter**, avec une capture par quartier, de jour et de nuit.

**Vague 5, les bâtiments.** Après mon accord, section 6. Commence par **un seul immeuble complet** avec `dev-immobilier`, `dev-pnj`, `dev-rendu` et `blender-interieurs`, puis étends-le aux autres une fois qu'il marche. Ensuite, en parallèle : le centre commercial, les vendeurs de voitures, le port et les bâtiments de tous les jours. Puis `integrateur`. **Arrête-toi et fais-moi essayer** : cambrioler un appartement au quatrième étage, puis acheter une voiture de luxe.

**Vague 6, la vie.** Après mon accord, sections 7 et 8 : gangs et rues à prendre, habitants, police et secours, maisons, biens, commerces, gros coups, trajets, sons. Tous les agents concernés en parallèle, puis `integrateur`.

**Vague 7, l'équilibre et le ressenti.** `equilibrage` fait tourner la simulation sans image avec des robots (section 8). `directeur-artistique` roule 10 minutes dans chaque quartier et sort 10 corrections, dont au moins 3 sur la conduite. Puis `integrateur` une dernière fois. À la fin, mets à jour les volumes 2 et 8 de l'encyclopédie.

Si un agent cité n'existe pas ou a changé de nom, donne son travail à celui qui possède le dossier concerné.

# Règles

- Un commit par vague. Aucun déploiement sans ma demande.
- Tests : `npm run check` une fois par vague, plus le contrôle des routes (section 1) et les robots de la vague 7.
- Les chiffres du document sont des points de départ. Ils vont dans `src/data/*.json`, jamais en dur. Tout l'aléatoire passe par le hasard à graine du jeu.
- **Toute la ville est faite avec Blender, dans le style exact du jeu actuel** (section 5). Aucun modèle téléchargé, aucun bloc gris ni forme improvisée dans le code à la fin.
- **L'ancienne ville garde ses adresses, ses prix, ses gangs et ses noms.** Seules ses bordures et la largeur de ses rues changent.
- Si la place ou la fluidité manque, réduis dans cet ordre : décor de la campagne, bâtiments dans lesquels on n'entre pas, puis le nombre d'immeubles où l'on entre (10 au moins), puis la taille d'un quartier. Jamais la fluidité, jamais les autoroutes. Dis-moi ce que tu as réduit.
- Ne me pose une question que si la réponse change le jeu et que le document ne tranche pas.
- Si un agent échoue deux fois sur le même point, simplifie et note-le dans `docs/DECISIONS.md`.

# Terminé quand

- Je traverse n'importe quelle rue d'un bout à l'autre en camion, sans rien pousser. Seule la place du Marché reste piétonne, et on peut en faire le tour.
- Conduire est amusant sans aucune mission : je prends un virage en glissant, je redresse, je repars, et j'ai envie de recommencer.
- Je traverse toute la ville à vitesse normale sans toucher un mur par manque de place.
- Au volant, je vois toujours ma voiture et la route devant, même entre deux tours.
- Je double une voiture et j'en croise une autre dans la même rue sans rien toucher.
- Vue de haut, la ville ne ressemble pas à des carrés rangés : on voit une côte, une rivière, des boulevards courbes et des quartiers de formes différentes.
- Je fais le tour complet par l'autoroute, pied au plancher, sans saccade ni bâtiment qui surgit sous mes yeux.
- Je reconnais chaque quartier sans lire son nom, et pourtant tout semble venir du même jeu que l'ancienne ville.
- Sans la carte, les panneaux suffisent pour rejoindre le Port depuis l'autre bout de la ville.
- Je clique une adresse à l'autre bout : l'itinéraire prend l'autoroute, m'annonce la bonne sortie et m'amène devant la porte.
- J'entre dans un bel immeuble, je prends l'ascenseur, je choisis un appartement, je le cambriole, un voisin m'entend, et je peux fuir par l'escalier ou l'échelle de secours.
- Je me promène dans le centre commercial aux heures d'ouverture, comme un client, et je peux y revenir la nuit pour voler.
- J'achète une voiture ordinaire chez un vendeur et une voiture de luxe chez l'autre, et je repars au volant.
- Je prends une rue dans un nouveau quartier, et une attaque annoncée me laisse le temps d'arriver.
- Ma partie actuelle se charge sans perte : même planque, mêmes rues, mêmes biens, mêmes hommes, mêmes voitures.
- 60 images par seconde sur ce MacBook Air, partout, y compris sur l'autoroute de nuit sous la pluie.

Finis par la commande pour jouer, une vue d'ensemble de la carte, les mesures avant et après, et la liste de ce qui a été simplifié.

---

# Document de design

La règle : **une grande ville donne envie de rouler, et chaque endroit donne une raison de s'arrêter.** Mieux vaut un quartier un peu plus petit qu'un quartier vide.

## 1. Des rues où l'on roule

- **Rien de fixe sur la chaussée.** Bennes, caisses, palettes, conteneurs et barrières des gangs passent sur les trottoirs, dans les cours, les ruelles et les places de parking. Cela vaut pour toutes les rues, anciennes et nouvelles.
- **Les combats gardent leurs abris.** Chaque rue à prendre garde à peu près le même nombre d'abris bas et hauts autour de sa zone. Si les taux de réussite mesurés d'une rue bougent de plus de 10 points, replace les abris au lieu de changer les ennemis.
- **La rue de la Gare rouvre.** Les travaux deviennent un chantier sur le côté, qui sert d'abri.
- **Des routes nettement plus larges**, dans les deux villes. La largeur se mesure en voitures, pour rester juste quelle que soit l'échelle :

| Voie | Voies de circulation | Largeur d'une voie | Chaussée, sans le stationnement |
|---|---|---|---|
| Petite rue | 2, ou 1 en sens unique | 5 m, soit presque 3 fois une berline | 10 m, ou 7 m en sens unique |
| Rue principale | 2, plus une voie centrale pour tourner aux carrefours | 5 m | 10 à 15 m |
| Avenue, boulevard | 4, avec un terre-plein planté | 5 m | 20 m et plus |
| Autoroute | 2 × 3 et bande d'arrêt | 5,5 m | 2 × 20 m |

  - Le stationnement a sa propre bande de 2,5 m, en plus de la chaussée. Les carrefours ont des coins arrondis d'au moins 8 m de rayon.
  - **Dans l'ancienne ville**, gagne la place dans cet ordre : objets retirés, trottoirs réduits à 2 m, stationnement d'un seul côté, sens unique, puis façades reculées de quelques mètres. Si un bâtiment bouge, tout ce qui lui est lié bouge avec lui, sauvegardes comprises. Aucune adresse ne disparaît.
  - **Je me cogne trop aujourd'hui : c'est le défaut à régler en premier.** Au moins 15 m de façade à façade dans la plus petite rue où passent les voitures. Poteaux, bancs et arbres sont à plus de 1 m du bord de la chaussée, et les légers se renversent. La forme qui sert aux chocs est environ 10 % plus petite que la voiture dessinée : si je crois passer, je passe.
  - Si une largeur ne passe vraiment pas, dis-le-moi avec la rue concernée au lieu de la laisser étroite sans rien dire.
  - Pas de rue sans issue sans place pour faire demi-tour.
- **Traverser en voiture ne lance rien.** Tant que je roule sans tirer, le gang d'une rue me regarde passer, même dans la zone à prendre. Si je m'arrête plus de 6 secondes, si je descends ou si je tire, les règles habituelles reprennent. C'est la règle qui existe déjà pour les amis appelés au téléphone. Elle ne s'applique pas si ce gang est déjà en combat contre moi.
- **Ce qui peut encore bloquer un moment** : un accident, un barrage de police, une voiture arrêtée, un combat. La circulation contourne ou change de route.
- **Un contrôle automatique** fait passer le gabarit du bus dans toutes les voies, tous les virages et tous les carrefours, et vérifie que chaque adresse est accessible. Il est ajouté à `npm run check` et échoue si un objet dépasse sur la chaussée.

## 2. Une conduite agréable

La conduite actuelle ne plaît pas. **Ne la règle pas au chiffre près : refais-la.** Le modèle visé est celui d'un jeu d'arcade vu de haut : simple à prendre en main, nerveux, avec des glissades que l'on contrôle. Pas une simulation, et toujours sans moteur physique.

### Ce qui gêne sûrement aujourd'hui
D'après l'encyclopédie, à vérifier en jouant : la voiture perd 60 % de sa vitesse par seconde dès qu'on lâche l'accélérateur, elle roule lentement (54 km/h pour une berline), les virages s'élargissent dès 25 km/h, le dérapage n'est qu'un bruit et une trace, le moindre écart hors de la route coûte 40 % de vitesse, et la caméra regarde trop peu loin devant.

### Ce que je dois ressentir

| Moment | Résultat voulu |
|---|---|
| J'appuie | La voiture part tout de suite. Une berline atteint 50 km/h en 2 secondes |
| Je lâche | Elle continue sur son élan et ralentit doucement, environ 12 % par seconde |
| Je tourne | L'avant répond en moins d'un dixième de seconde, puis la direction se durcit avec la vitesse. Pas de volant tout ou rien |
| Virage de rue à 45 km/h | Il passe sans freiner, dans sa voie |
| Je freine fort (S) | Elle plonge, reste droite et s'arrête net |
| Frein à main (Maj) | L'arrière part en glissade. Je tiens l'angle avec la direction et l'accélérateur, et un léger redressement automatique évite le tête-à-queue |
| Je sors de la glissade | La voiture raccroche et relance franchement |
| Je frôle un mur | Elle glisse le long en perdant un peu de vitesse. Elle ne colle pas et ne s'arrête pas. Seul un choc de face l'arrête |
| Poubelle, cône, panneau, clôture légère | Ça vole, et je continue |
| Herbe, trottoir, terre | Plus de glisse et 15 à 25 % de vitesse en moins, sans freinage brutal |
| Je suis coincé | Marche arrière franche, qui tourne facilement |

- **Vitesses en ville :** environ 1,35 fois celles d'aujourd'hui, soit 73 km/h pour une berline et 103 pour une sportive. Les distances de sécurité des passants, les dégâts et les chocs sont réglés à nouveau pour rester justes : rouler plus vite ne doit pas rendre la ville injouable.
- **Chaque modèle a son caractère** : la compacte est vive, la berline équilibrée, le coupé et la sportive glissent et poussent fort, le tout-terrain ignore l'herbe, le fourgon est lourd mais stable, le camion pousse les voitures. On doit reconnaître la voiture sans la voir.
- La pluie fait glisser davantage, sans rendre la voiture impossible à tenir.

### Diriger dans une vue de haut
Quand la voiture vient vers moi, gauche et droite semblent inversées. C'est souvent ce qui rend ce genre de conduite pénible. Fais essayer les deux façons, avec un réglage dans le menu :

- **Volant :** Z accélère, Q et D tournent la voiture, comme aujourd'hui.
- **Direction :** je pousse vers un côté de l'écran avec ZQSD, et la voiture s'y dirige toute seule en braquant. Pousser à l'opposé freine, puis recule.

### La caméra au volant
Aujourd'hui, les bâtiments cachent la voiture et la route, et le petit trou rond qui s'ouvre autour de la voiture ne suffit pas : on voit la voiture, pas où elle va. La règle : **au volant, rien ne cache jamais la voiture ni les 2 prochaines secondes de route.**

- **Vue plus plongeante :** en montant en voiture, la caméra se redresse en douceur et regarde presque d'en haut, à environ 65 à 70 degrés du sol. Elle revient à la vue habituelle quand je descends. Une vue plus haute cache moins de route et garde le relief des façades.
- **Bâtiments abaissés :** ceux qui se trouvent entre la caméra et la route s'abaissent à hauteur d'un rez-de-chaussée, sur toute la longueur visible de la rue, avec un bord propre. Ils remontent une fois passés. Ce couloir remplace le trou rond en voiture. Même chose pour les arbres, enseignes, ponts et grues.
- **Transition :** 0,3 seconde, en avance sur la voiture selon sa vitesse, sans clignoter. Un bâtiment abaissé garde ses murs pour les chocs, les tirs et la vue des gens, et son ombre ne change pas. Il ne montre ni ses pièces ni ses habitants. Si l'abaissement échoue deux fois, rends ces bâtiments presque transparents à la place, sur le même couloir.
- **Recul et avance :** elle recule avec la vitesse et se décale vers l'avant. La voiture reste dans le tiers de l'écran opposé à sa direction. Pas de secousse permanente, pas d'à-coup dans les virages ni au demi-tour. La molette garde la priorité jusqu'à ce que je descende.
- **Deux caméras à essayer**, avec une touche pour passer de l'une à l'autre :
  - **Fixe**, réglage de départ : elle ne tourne jamais seule, même en virage. W et X la tournent à la main d'un quart de tour, comme aujourd'hui.
  - **Qui suit** : elle tourne lentement pour garder l'avant de la voiture vers le haut de l'écran. Rotation douce, avec un temps de retard, et rien sous 15 km/h. La mini-carte tourne avec elle.
- **À pied**, la vue ne change pas, sauf si le même système d'abaissement est clairement plus lisible que le trou rond : montre-moi alors les deux.
- Vérifie en roulant dans les quatre directions, collé aux façades, sous un pont, entre les plus hautes tours, de nuit et sous la pluie.

### Trois réglages à comparer
**Souple** (stable, pardonne tout), **Nerveux** (réponse vive, glissades au frein à main), **Arcade** (glissades faciles, relance forte). Celui que je choisis devient le réglage normal. Les deux autres restent dans le menu s'ils ne coûtent rien.

### Ce qu'on voit et ce qu'on entend
- **Voiture :** la caisse penche dans les virages, plonge au freinage et se cabre au départ. Roues qui tournent et braquent, fumée et traces de pneus en glissade, feux de freinage.
- **Son :** moteur qui monte et passe ses rapports, pneus, chocs légers et forts bien différents, vent sur l'autoroute.
- Une aide discrète, désactivable, garde la voiture dans sa voie quand je ne touche pas la direction.

### Les autres conducteurs
- La circulation, la police, les gangs et les amis utilisent les mêmes voitures, avec une conduite plus sage. Ils suivent de vraies trajectoires courbes, sans tourner sur place.
- La circulation me laisse de la place : elle se serre quand j'arrive vite derrière et réagit à mes appels de klaxon.
- La police me suit de près sans être impossible à semer. `equilibrage` retrouve les taux de fuite actuels.
- Conduire au clic, avec les ordres, reste possible et suit la même voie.

### La piste d'essai
Un petit terrain de test, seulement pour le développement : ligne droite, slalom, épingle, carrefour, mur à frôler, rue entre deux tours, herbe, circulation. Un script y mesure départ, freinage, virage et glissade pour chaque modèle, et les compare au tableau ci-dessus. Un robot moyen traverse aussi la ville 50 fois, dans la circulation : moins d'un choc contre un mur par trajet de 500 m.

## 3. Le plan

La ville fait environ **1 200 m d'ouest en est et 1 000 m du nord au sud**, contre 240 sur 190 aujourd'hui. **Elle ne doit pas être carrée.** Elle a grandi autour d'une rivière, d'une baie et d'une vieille ville ronde.

Voici le tracé, en mètres depuis le coin nord-ouest, vers l'est puis vers le sud. Relie les points par des **courbes douces**. À 30 m près, tu peux les ajuster pour que ça roule bien.

| Élément | Points de passage (est, sud) |
|---|---|
| La côte, d'ouest en est | 0,900 ; 90,945 ; 200,935 ; 330,985 ; 470,962 ; 600,970 ; 720,966 ; 800,915 ; 890,850 ; 965,765 ; 1025,690 ; 1100,625 ; 1200,600 |
| La rivière, du nord à la mer | 462,0 ; 498,80 ; 452,165 ; 455,270 ; 440,380 ; 462,490 ; 440,600 ; 452,720 ; 458,850 ; 462,965 |
| La Rocade | 98,935 ; 108,800 ; 92,640 ; 98,480 ; 140,300 ; 235,150 ; 400,112 ; 560,140 ; 720,155 ; 890,150 ; 1030,250 ; 1082,400 ; 1080,560 |
| La Transversale | 93,610 ; 230,632 ; 400,612 ; 520,490 ; 640,462 ; 780,488 ; 930,468 ; 1085,455 |
| Les Cèdres, contour | 175,290 ; 225,205 ; 325,160 ; 425,185 ; 438,285 ; 395,365 ; 280,385 ; 185,365 |
| Les Lilas, contour | 145,440 ; 265,410 ; 385,392 ; 432,465 ; 405,560 ; 300,592 ; 185,560 ; 128,505 |
| La zone commerciale, contour | 150,655 ; 260,685 ; 400,668 ; 415,725 ; 280,748 ; 152,728 |
| Les Fonderies, contour | 145,762 ; 280,775 ; 425,752 ; 440,850 ; 432,930 ; 330,962 ; 200,912 ; 140,850 |
| La Vieille Ville, contour | 590,195 ; 672,228 ; 706,310 ; 672,392 ; 590,428 ; 508,392 ; 474,310 ; 508,228 |
| Le Quartier d'affaires, contour | 745,205 ; 870,205 ; 990,300 ; 1030,405 ; 900,432 ; 765,445 ; 728,330 |
| Les Terrasses, contour | 490,540 ; 620,505 ; 735,540 ; 752,640 ; 715,745 ; 600,762 ; 488,738 ; 472,630 |
| La Corniche, contour | 800,540 ; 925,510 ; 1040,495 ; 1062,590 ; 985,665 ; 925,775 ; 835,868 ; 748,905 ; 745,790 ; 790,690 |
| Ancienne ville | de 480 à 720 vers l'est, de 780 à 970 vers le sud |

**Le dessin des rues, quartier par quartier :**
- **La Vieille Ville** est ronde : deux boulevards en cercle autour de la cathédrale, et des rues étroites qui partent en étoile.
- **Les Lilas et les Cèdres** ont des boucles, des courbes et des impasses. Aucune longue ligne droite.
- **Les Terrasses** s'organisent autour d'une grande boucle, avec les immeubles posés de biais dans la verdure.
- **La Corniche** épouse la baie : une promenade en arc de cercle et des rues qui descendent vers l'eau.
- **Le Quartier d'affaires** est le seul en damier, mais incliné, et coupé par un grand boulevard en diagonale.
- **Les Fonderies** suivent les quais et une voie ferrée courbe.

**Les règles du tracé :**
- Les rues sont des courbes en données, pas des cases d'une grille. Bâtiments, trottoirs, piétons, collisions, abris, circulation et cartes acceptent **n'importe quel angle**. Vérifie-le dès la vague 2 : c'est là que se cache le plus gros du travail.
- Hors du Quartier d'affaires et de l'ancienne ville, pas plus de 120 m de rue parfaitement droite, et peu de carrefours à angle droit. Varie : ronds-points, fourches, places, trois branches.
- Les bords des quartiers se fondent les uns dans les autres : parc, quai, talus, boulevard. Jamais un rectangle entouré de vide.
- **L'ancienne ville est droite et le reste**, mais ses quatre côtés sont cassés : avenues qui partent en courbe, quais, petits parcs et bâtiments de biais autour. De haut, son cadre ne doit plus se voir.
- La rivière se traverse par cinq ponts, dont celui de la Transversale et celui de la Rocade. Les autres sont au sol, sans rien dessous.

- **Dans le code, l'ancienne ville garde le même point de départ et ses coordonnées**, sauf les façades reculées pour élargir une rue. La nouvelle ville s'étend autour, en positions négatives si besoin. C'est ce qui protège les sauvegardes.
- Les avenues existantes se prolongent : avenue de l'Ouest, avenue Centrale et avenue des Tours vers le nord, Grande Avenue vers les Fonderies et la Corniche. Le bâti qui gêne au bord de l'ancienne ville est contourné, jamais une adresse supprimée.
- Un boulevard de bord de mer relie les Fonderies, le Port et la Corniche.
- Deux chemins au moins relient chaque quartier à ses voisins, sans passer par l'autoroute.
- **Les limites sont naturelles** : mer, forêt, rivière, colline, voie ferrée. Les routes qui sortent de la carte finissent par un tunnel ou un péage fermé. Jamais de mur invisible en pleine route.

## 4. Les autoroutes

| Route | Tracé | Voies |
|---|---|---|
| **La Rocade** | Une grande boucle irrégulière autour de la ville, de la côte ouest à la Corniche, sans angle | 2 × 3, terre-plein au milieu |
| **La Transversale** | D'ouest en est, en grande courbe entre les quartiers du haut et ceux du bas | 2 × 3 |
| **Quatre routes de sortie** | Vers les bords de la carte, à travers la campagne | 2 × 1 |

- **Neuf échangeurs** : Fonderies, Lilas, Cèdres, sortie nord, Vieille Ville, Affaires nord, Affaires est, Corniche et Terrasses, plus les deux nœuds où la Rocade croise la Transversale. Bretelles longues, voie d'insertion, panneaux 150 m et 60 m avant.
- **Les ponts.** Le jeu est plat aujourd'hui. Ajoute seulement un numéro de niveau aux voies, 0 au sol et 1 sur un pont, pour qu'une voiture passe au-dessus d'une autre sans la toucher. Vues, tirs, collisions et piétons respectent ce niveau. Pas d'étages ailleurs. Quand je suis sous un pont, il devient transparent comme un toit.
- **Si les ponts échouent deux fois**, prends la solution simple : l'échangeur devient un grand rond-point au sol où l'autoroute ralentit. Note-le et continue.
- **Vitesse :** sur autoroute, la vitesse maximale de chaque voiture est multipliée par 1,4 par rapport à la ville. Une berline y roule à environ 100 km/h et une sportive à 145. La circulation y roule à 75 km/h, à droite, et double. Aucune courbe ne demande de freiner à fond : 120 m de rayon au moins.
- **Vue :** la caméra de la section 2 recule encore un peu, pour voir un obstacle au moins 2 secondes avant de l'atteindre.
- **Collisions :** à cette vitesse, une voiture ne doit jamais traverser un mur ou une autre voiture entre deux calculs. Un choc à fond met la voiture hors d'usage, mais ne tue pas d'un coup un joueur en bonne santé.
- **À pied :** les passants n'y vont jamais. Moi, je peux, à mes risques. L'itinéraire à pied ne l'emprunte pas.
- **À y trouver :** une station-service, une aire de repos, des voitures en panne sur la bande d'arrêt, des camions la nuit. Les barrages de police sont possibles, annoncés de plus loin.

## 5. Les nouveaux quartiers

Chacun se reconnaît à ses couleurs, sa hauteur, sa lumière, son bruit et un grand repère visible de loin.

| Quartier | Ambiance | Repère | Dessin des rues |
|---|---|---|---|
| **Les Terrasses** | Grands immeubles d'habitation, parkings, terrains de sport, petits commerces | Le château d'eau peint | Barres d'immeubles, allées larges |
| **Les Lilas** | Quartier pavillonnaire : maisons avec jardin, garage, boîte aux lettres, haies basses, barbecue, chiens, arroseurs | Le kiosque du petit parc | Rues courbes et calmes, impasses avec rond-point |
| **Les Fonderies** | Usines, entrepôts, gare de fret, casse auto, port de commerce, fumée et néons orange | Les deux cheminées | Longues rues droites pour les camions |
| **La Corniche** | Plage, promenade, hôtels, boîtes de nuit, port de plaisance | La grande roue | Une promenade courbe et des ruelles vers la mer |
| **Les Cèdres** | Villas, jardins, haies, portails, silence, rondes de vigiles | Le manoir | Grandes propriétés, allées privées, rues bordées d'arbres |
| **Le Quartier d'affaires** | Tours de verre, banques, parkings, vide la nuit | La tour la plus haute | Damier incliné, passages sous les tours |
| **La Vieille Ville** | Pavés, petites places, arcades, restaurants, marché couvert | La cathédrale | Rues en cercles et en étoile, étroites mais roulantes, souvent à sens unique |
| **La campagne** | Champs, bois, ferme, motel, carrière, maisons isolées | Le silo | Routes sinueuses, chemins de terre |

- **Trois rues à prendre par quartier**, sauf aux Lilas et à la campagne, qui n'appartiennent à personne.
- **Les Lilas** sont le quartier des cambriolages : pas de gang, mais des voisins qui se connaissent, se saluent, regardent par la fenêtre et appellent vite. La journée, beaucoup de maisons sont vides.
- Chaque quartier contient au moins : une place ou un parc, un lieu où s'arrêter manger ou boire, des parkings, des ruelles et des cours, et une curiosité cachée.
- Densité : façades presque continues en ville, plus d'air aux Cèdres et aux Fonderies, très peu de bâtiments à la campagne.
- **Les pièces se réutilisent.** Une boîte d'environ 60 éléments (murs, toits, vitrines, balcons, clôtures, panneaux, végétation) assemblés et colorés par quartier, plus les repères. On ne modélise pas 1 000 bâtiments un par un, mais deux bâtiments identiques ne se touchent jamais.
- **Prévois la place** d'une fourrière dans les Fonderies, et de recoins et cours dans chaque rue pour de futures cachettes. Ils arriveront dans d'autres mises à jour : ne les développe pas.

### Tout avec Blender, dans le même style
- **Avant de modéliser**, l'agent Blender ouvre les scripts et les modèles actuels et fait une planche de l'existant : proportions, taille des portes et fenêtres, épaisseur des bords, couleurs, usure, néons. Il en tire une fiche de style d'une page dans `docs/ASSETS.md`. Tous les agents la suivent.
- **Tout vient de Blender** : bâtiments, routes, trottoirs, ponts, échangeurs, panneaux, végétation, quais, bateaux, voitures, intérieurs, repères. Par scripts dans `tools/blender/`, comme aujourd'hui, avec les mêmes unités, noms et dimensions déclarés dans `docs/ASSETS.md`.
- **Les routes courbes et le sol** sont fabriqués par un script Blender à partir des données du plan, morceau par morceau. Les chocs et les itinéraires lisent les mêmes données : ce qu'on voit est toujours ce qu'on touche.
- **Même matière :** le low-poly soigné du jeu, son matériau partagé, sa palette unique et son matériau pour les néons. Un quartier se distingue par le choix des couleurs **dans cette palette**. S'il manque des teintes, ajoutes-en quelques-unes sans changer les anciennes.
- **Budgets actuels :** 3 000 triangles pour un bâtiment, 2 000 pour un véhicule, 400 pour un accessoire. Un grand repère peut monter à 6 000. Chaque bâtiment a une version simple pour le loin.
- **Contrôle du style :** une première capture avec trois nouveaux bâtiments posés à côté de trois anciens, vus par la caméra du jeu, de jour et de nuit. Si on devine lesquels sont nouveaux, corrige avant de produire la suite. Montre-moi cette capture au début de la vague 4, puis continue sans attendre.

## 6. Des bâtiments de la vraie vie

Aujourd'hui, on n'entre que dans 40 bâtiments, toujours au rez-de-chaussée. Les habitants des étages existent déjà en données : on leur donne enfin une porte.

### Les immeubles et leurs appartements
- **15 immeubles** où l'on entre, de 3 à 12 étages : modestes aux Terrasses, anciens dans la Vieille Ville, beaux au Centre et à la Corniche, de luxe au Quartier d'affaires, avec un grand appartement au dernier étage.
- **Le chemin :** la porte de l'immeuble, le hall (boîtes aux lettres avec les noms, ascenseur, escalier), puis le palier avec 2 à 4 portes, puis l'appartement.
- **Entrer dans l'immeuble :** la porte s'ouvre le jour. La nuit, il faut la forcer, la crocheter, avoir la clé ou suivre un habitant qui rentre. Les plus beaux ont un gardien dans le hall : il laisse passer une tenue correcte, pas une cagoule ni une arme.
- **Choisir son étage :** l'ascenseur propose les étages dans une petite liste et fait un peu de bruit. L'escalier est silencieux et se monte en courant.
- **60 appartements cambriolables**, soit 4 par immeuble, avec les règles des maisons : repérage, serrure, alarme, fouille, sac, habitants endormis ou absents. Les autres portes restent fermées : « Personne ne répond ».
- **Ce qui change par rapport à une maison :** les voisins de palier et du dessous entendent à travers les murs, une porte ouverte se remarque dans le couloir, et la police arrive par le hall.
- **Sortir :** ascenseur, escalier ou échelle de secours côté cour. Si la police est dans le hall, l'échelle et le parking restent possibles. On ne saute pas par une fenêtre en étage.
- **Les studios et appartements à vendre** de la nouvelle ville sont dans ces immeubles : on entre vraiment chez soi, et on peut cambrioler son voisin de palier, à ses risques.

**Comment le faire simplement.** Pas de monde en 3D à étages. Un seul étage existe à la fois, dessiné à l'emplacement de l'immeuble : quand je monte, il remplace le hall. Hall, palier et appartements sont assemblés par une graine liée à l'adresse, comme les maisons. Hommes, police et habitants changent d'étage par l'escalier ou l'ascenseur, avec un temps de trajet. Quelqu'un qui est à un autre étage que moi continue en données. La mini-carte indique l'étage.

### Les centres commerciaux
- **La Galerie des Terrasses**, un grand centre de plain-pied où l'on entre : une allée centrale, une fontaine, 10 boutiques (vêtements, électronique, bijoux, sport, supermarché, restaurants), un parking, des vigiles et beaucoup de monde.
- **Le jour :** acheter des vêtements et du matériel avec les règles des boutiques, manger, croiser des habitants, semer quelqu'un dans la foule, braquer une boutique au milieu des témoins.
- **La nuit :** rideaux baissés, deux vigiles qui font leur ronde, alarmes. Chaque boutique se vole comme une boutique actuelle.
- **Une zone commerciale** plus simple entre les Lilas et les Fonderies : quatre grandes surfaces, un restaurant avec service au volant, une station de lavage. Une seule grande surface s'ouvre.

### Les vendeurs de voitures
| Vendeur | Où | Ce qu'il vend |
|---|---|---|
| **L'ancien vendeur** | Grande Avenue, comme aujourd'hui | Le même choix qu'aujourd'hui |
| **Auto des Lilas** | Zone commerciale | Voitures ordinaires et d'occasion : moins chères, un peu abîmées |
| **Le Salon** | La Corniche | Voitures de luxe et de sport, derrière une grande vitrine |
| **La casse** | Fonderies | Rachète les épaves et vend des voitures très usées, contre de l'argent propre |

- Ajoute **4 modèles inventés** au Salon : une grande berline, un cabriolet, un grand 4 × 4 et une voiture de course. De 25 000 à 90 000 $, en argent propre, chacun avec une vraie différence de conduite.
- Chez les deux nouveaux vendeurs, les voitures exposées se voient, on en fait le tour, et on peut essayer la voiture 2 minutes avec le vendeur à côté. Ne pas la rendre est un vol.
- La nuit, les voitures exposées peuvent être volées : vitrine, alarme, gardien. Au Salon, une seule voiture par semaine de jeu, pour garder l'équilibre.

### Le port
- L'ancien Port ne change pas. **Le port de commerce** le prolonge à l'ouest, le long des Fonderies : cargo à quai, grues, montagnes de conteneurs, camions qui entrent et sortent, poste de garde.
- **Le port de plaisance** est à la Corniche : pontons, voiliers, yachts en décor, club-house.
- Les conteneurs restent dans leurs cours : ils ne bloquent plus une rue.

### Les autres bâtiments de tous les jours

| On peut entrer, et il s'y passe quelque chose | Vus de l'extérieur, avec des gens et des horaires |
|---|---|
| Supermarché, restaurant, boîte de nuit, salle de sport, hôtel, station-service, banque, hôpital | Mairie, église, cinéma, bibliothèque, caserne, gare, bureaux, laverie, coiffeur, stade, musée, usine |

- **Chaque lieu où l'on entre sert à quelque chose** avec les systèmes existants : acheter, manger pour calmer son stress, se soigner, rencontrer un commanditaire, blanchir, voler. À l'hôtel, on loue une chambre qui sert de base pour la journée.
- Un lieu sans usage reste une façade : pas de grande pièce vide.
- Les façades vivent : lumières selon l'heure, rideaux, livraisons, employés qui arrivent et repartent, enseignes la nuit.
- Aucune école ni lieu pour enfants, puisqu'il n'y a pas d'enfants dans le jeu.

## 7. Ce qu'on y fait

### Les gangs
Les trois gangs actuels gardent leurs quartiers. Trois nouveaux arrivent, avec un chef par quartier. Ils réutilisent les comportements existants, avec leurs couleurs, leurs tenues et une habitude bien visible.

| Gang | Quartiers | Leur habitude | Difficulté des rues |
|---|---|---|---|
| **Les Ferrailleurs** | Terrasses, Fonderies | Nombreux, au contact, se replient vers une seconde ligne | 3, 3, 4 puis 4, 5, 6 |
| **Les Marquis** | Corniche, Cèdres | Discrets, rapides, arrivent en voiture en renfort | 5, 6, 7 puis 6, 7, 8 |
| **Le Cercle** | Affaires, Vieille Ville | Peu nombreux, très équipés, bien coordonnés | 7, 8, 9 puis 8, 9, 10 |

- Le chef de la Vieille Ville, **le Doyen**, est le dernier et le plus dur du jeu.
- Une rue de difficulté 8 à 10 rapporte de 19 à 24 $ par minute. Le calcul des missions à distance est prolongé jusqu'à 10.
- **Ordre d'ouverture :** les Terrasses après la première rue prise, les Fonderies et la Corniche après une rue du Port, les Cèdres et les Affaires après un quartier contrôlé, la Vieille Ville après trois quartiers contrôlés. **Toute la ville est visitable dès le début** : seule la prise des rues est verrouillée.
- La guerre des gangs oppose surtout des voisins.

### Tenir plus de rues sans courir partout
- L'écart de 6 minutes entre deux attaques reste, **quel que soit le nombre de rues**. Un quartier dont je tiens les trois rues est attaqué au plus une fois toutes les 30 minutes.
- L'alerte passe de 2 minutes à **2 minutes plus le temps de trajet en voiture** depuis l'endroit où je suis, avec 5 minutes au plus.
- Le relais ouvert avec chaque rue prise vaut aussi pour les nouveaux quartiers.

### Les lieux

| | Aujourd'hui | Après |
|---|---|---|
| Rues à prendre | 9 | 27 |
| Maisons et boutiques à cambrioler | 40 | 100, dont 25 pavillons aux Lilas |
| Appartements à cambrioler, en étage | 0 | 60, dans 15 immeubles |
| Vendeurs de voitures | 1 | 4 |
| Biens à acheter | 20 | 40 |
| Commerces qui peuvent payer | 7 | 19 |
| Receleurs | 3 | 6 |
| Gros coups | 3 | 6 |

- Les trois nouveaux gros coups suivent les règles de l'entrepôt et de la bijouterie : le **train de fret** (Fonderies), le **coffre de la banque** (Affaires), la **vente aux enchères** (Vieille Ville).
- Les villas des Cèdres sont les maisons les plus riches et les mieux gardées. La campagne offre des maisons isolées : peu de témoins, police plus lente.
- Services proches : au moins un hôpital, une boutique et un garage ou parking public dans la moitié nord, et autant dans la moitié sud.

### Se déplacer sans corvée
- **Le taxi**, par le téléphone ou en arrêtant un taxi libre : il emmène vers un lieu déjà découvert, pour 20 à 80 $ selon la distance. Le trajet se regarde ou se passe, et le temps du jeu avance d'autant. Impossible si je suis recherché, en action, blessé grave, ou avec un corps.
- Une voiture garée est montrée sur la carte. Un de mes hommes peut me l'amener, avec les règles actuelles.

## 8. Ce que la distance change ailleurs

| Système | À adapter |
|---|---|
| **Police** | Elle n'arrive plus du bord de la carte, trop loin, mais d'un commissariat ou d'une patrouille du secteur, hors de ma vue. Les délais actuels en ville (34 s) ne bougent pas. À la campagne : le double |
| **Poursuites** | Une voiture sur autoroute ne sème pas la police juste parce qu'elle sort de la zone chargée. `equilibrage` vise les taux de fuite actuels en voiture, à 5 points près |
| **Secours** | Un hôpital, une caserne et un dépôt de dépannage par moitié de ville. Les trajets restent entre 25 et 80 secondes |
| **Équipes à distance** | Au-delà de 200 m, l'équipe prend une voiture : trajet compté par les rues à 9 m par seconde, 90 secondes au plus par sens |
| **Visiteurs du téléphone** | Même vitesse qu'aujourd'hui, mais un ami loin annonce son vrai temps d'arrivée, et peut refuser au-delà de 2 minutes |
| **Habitants** | 900 au lieu de 400. Ceux des 60 appartements ont une vraie adresse, un étage et une porte. La plupart vivent, travaillent et sortent dans leur quartier ou le voisin. Leur journée reste calculée, sans coût quand ils sont loin |
| **Contrats, événements, livraisons** | Ils utilisent toute la ville, mais de préférence à moins de 400 m de moi ou d'une de mes bases |
| **Butin, réputation, foule, circulation** | Chaque nouveau quartier a ses propres réglages, sur le modèle des trois actuels |

**La progression.**
- Les jalons actuels gardent leurs conditions et leurs récompenses. « La ville est à nous » parle toujours des trois quartiers d'origine. Ajoute 12 jalons pour la grande ville.
- **Quitter la ville (prestige)** demande maintenant 6 quartiers contrôlés sur 9 et 30 biens sur 40. Une partie qui remplissait déjà les anciennes conditions au moment de la mise à jour garde le droit de partir.
- Objectif : premier départ vers 40 heures, contre 22 à 29 aujourd'hui.
- Aucune activité ne dépasse les autres de plus de 25 % en gain horaire. Posséder 27 rues ne doit pas rendre l'argent inutile.
- Les robots de la vague 7 jouent 20 jours de jeu sur 3 graines. Cherche : voiture ou personnage figé, morceau de ville jamais libéré, attaque impossible à rejoindre, argent qui s'emballe, sauvegarde qui perd quelque chose.

## 9. S'y retrouver

- **Panneaux :** quartiers et sorties sur les autoroutes, nom de rue à chaque carrefour. Lisibles à la vitesse où l'on roule.
- **Grande carte :** un niveau de zoom de plus pour voir toute la ville. Les autoroutes sont les traits les plus épais et leurs sorties ont un nom.
- **Itinéraire en voiture :** il choisit le trajet le plus **rapide**, donc souvent l'autoroute, et affiche le temps estimé. L'écran annonce la prochaine sortie. À pied, il choisit toujours le plus court.
- **Mini-carte :** elle s'élargit sur l'autoroute, jusqu'à environ 300 m.
- **Découverte :** autoroutes et grandes avenues sont connues dès le début. Un nouveau quartier se révèle en y entrant, comme aujourd'hui. Dans une ancienne partie, l'ancienne ville garde ce qui était connu, et les nouveaux quartiers sont à découvrir.
- **Au premier lancement après la mise à jour**, une seule annonce : « La ville s'est agrandie », avec la carte ouverte sur l'ensemble.

## 10. Rester fluide

Une ville 25 fois plus grande ne doit pas coûter 25 fois plus. **On ne paie que ce qui est près du joueur.**

- **Morceaux de 100 m sur 100 m environ**, chargés et libérés selon la position, la direction et la vitesse. À 145 km/h, le morceau suivant doit être prêt au moins 3 secondes avant d'être visible. Le travail est réparti sur plusieurs images, jamais fait d'un coup.
- **Au loin**, des silhouettes simples et les grands repères. Aucun bâtiment n'apparaît d'un coup à l'écran.
- Décor fixe fusionné par morceau, objets répétés en `InstancedMesh`, un seul matériau et une seule palette comme aujourd'hui.
- **Limites inchangées :** 30 personnes détaillées, 120 passants, 36 voitures en circulation, 64 véhicules dessinés, 6 lumières dynamiques, moins de 150 draw calls. Sur autoroute, les voitures apparaissent plus loin, hors de vue.
- **Les chemins** se calculent en deux temps : d'abord le réseau de rues, puis le détail autour de chacun. Un trajet d'un bout à l'autre se calcule en moins de 4 ms par image, étalé si besoin. La petite saccade connue des longs trajets doit disparaître.
- **Loin du joueur**, tout avance en données, avec le même résultat.
- **Un seul intérieur chargé à la fois**, comme aujourd'hui : une maison, un étage d'immeuble ou le centre commercial. Pendant ce temps, la rue autour continue, simplifiée. Entrer ou changer d'étage prend moins d'une demi-seconde.
- **Pas de simulation :** moins de 8 ms en moyenne, 20 ms au pire.
- Premier chargement sous 20 Mo. La mémoire ne monte pas quand on roule 20 minutes sans s'arrêter.

### Les sauvegardes
- Une sauvegarde pèse moins de 3 Mo. Le plan de la ville n'y est jamais : seulement ce qui a changé.
- Une ancienne partie se charge sans perte, même faite en pleine sortie. Si une voiture ou un personnage se trouve sur un emplacement modifié, il est décalé vers la place libre la plus proche.
- La version d'avant est gardée de côté lors de la première conversion, sous un autre nom, pour pouvoir revenir en arrière.

## 11. Ce qu'on ne fait pas

- Pas d'écran de chargement entre les quartiers ni en entrant dans un bâtiment.
- Pas d'essence, de péage payant ni de limite de vitesse à respecter.
- Pas d'avion, de bateau ni de train à conduire. Ils existent en décor.
- Pas de quartier copié-collé pour remplir. Un vide voulu, comme un champ ou un parc, vaut mieux.
- Rien des futures mises à jour (événements de rue, fourrière, cachettes, surveillance) : elles viendront après, sur cette carte.
- Tout reste abstrait et sobre, sans marque ni lieu réel.
