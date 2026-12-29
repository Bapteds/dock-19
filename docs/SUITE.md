# Carnet de route

À relire en premier si la conversation est résumée, coupée ou relancée. Ensuite, lire seulement la partie en cours du document concerné.

**29/12 : changement de Mac.** Lire d'abord `docs/REPRENDRE-NOUVEAU-MAC.md`. La vague 7 a été arrêtée avant tout résultat, elle est à relancer.

## Ordre des chantiers
1. **Réparations** (branche `reparations`) : vague 4, la longue partie, puis bilan.
2. **Grande ville** : `docs/PROMPT-GRANDE-CARTE.md`, vagues 1 à 7 (branche `grande-carte`).
3. **Une vraie vie** : `docs/PROMPT-SUITE.md`, vagues 1 à 11 (branche `suite`).

## Consigne de Baptiste, 27 décembre 2026
« Je ne serai pas devant mon mac donc tu te démerde de A a Z, et tu vas jusqu'au bout meme si y'a des endroits ou l'on te demande d'attendre ma validation ok ? »

- Aucun arrêt pour essai ou accord, y compris le choix de la conduite et des caméras de la grande ville : choisir, noter ici et dans `docs/DECISIONS.md`, laisser les autres choix dans le menu, continuer.
- Toujours valable : aucun déploiement, un commit par vague, agents en Opus 5.6, `npm run check` une fois par vague, ne jamais dire « fait » sans l'avoir vu marcher.
- S'arrêter seulement si `npm run check` échoue après deux réparations, si une sauvegarde serait perdue, ou s'il y a du travail non enregistré inconnu.
- « montre des screens de temps en temps stp » : lui envoyer 2 à 4 captures à chaque vague ou étape visible (il suit à distance).
- Ce qu'il doit essayer va dans `docs/A-ESSAYER.md`.

## Retour de Baptiste sur la ville, 27 décembre 2026
« c'est trop carré et compact je trouve fin espace faut que ça respire » : règle écrite dans `docs/GDD-GRANDE-CARTE.md`, section 0. À citer dans **chaque** consigne de rues, de quartiers et de bâtiments, vague 1 comprise. La copie du document de design n'est donc plus identique au prompt.

« mais surtout des zones autour de la ville comme dans la vrai vie genre » : même section, « Des zones autour de la ville ». La carte passe d'environ 1 200 × 1 000 m à **1 700 × 1 250 m**. ETAT-FONDATIONS et ses calculs de mémoire sont faits pour l'ancienne taille : `architecte` doit prendre la nouvelle à la vague 2.

## État
| Chantier | Vague | État |
|---|---|---|
| Réparations | 1 à 3 | Commitées (`fd9ee0c`, `4f57fae`, `e66fd92`) |
| Réparations | 4, longue partie | Finie et commitée ; tag `reparations-finies` |
| Grande ville | étape 0 | Finie (`9129090`) : `docs/grande-carte/MESURES.md`, `tools/measure.mjs`, branche et tag posés |
| Grande ville | étape 0 bis | Finie : identités écrites dans `src/data/ville/`, `tools/check-stability.mjs`, contrats de la conduite |
| Grande ville | vague 1 | Finie : rues élargies, conduite, caméra, sons ; jugée et corrigée |
| Grande ville | vague 2 | Finie : fondations, quartier d'essai, pont, étages, sauvegarde version 7 |
| Grande ville | vague 3 | Finie : ville entière tracée, assemblée, jouée 40 minutes, mesurée. Blocs gris à la place des bâtiments |
| Grande ville | vague 4 | En cours : les quartiers |
| Une vraie vie | étape 0 | À faire après la grande ville |

Vague 2, étape par étape. Mode d'emploi pour la suite : `docs/grande-carte/ETAT-FONDATIONS.md`, section 6.
- Étape 1, origine : carte de 1 700 × 1 250 m, vieille ville aux mêmes coordonnées, 4,25 Mo de cases.
- Étape 2, fenêtre : 384 m autour du joueur, réseau de rues, entrées et sorties écrites.
- Étape 3, listes ouvertes et sauvegarde version 7 : les vraies parties version 6 se rechargent, copie gardée.
- Étape 4, rues en courbe : quartier d'essai au nord avec rond-point, fourche, croisement à 60 degrés, 42 bâtiments de biais, chemin de terre.
- Étape 5, affichage par morceaux de 100 m : ville, lumière, sol, grande carte, mini-carte, carte du téléphone.
- Étape 6, ponts : un échangeur en losange au-dessus d'une autoroute, sans repli.
- Étape 7, étages : deux immeubles d'essai où l'on entre (4 et 3 étages), escalier, ascenseur, appartements ouverts. L'étage a l'angle de l'immeuble. Captures : `docs/art/grande-carte/vague2/`.

## Prochaine action
1. Fait en vague 4, pas encore commité : boîte de pièces et fiche de style (`docs/ASSETS.md`), format des parcelles (`docs/grande-carte/QUARTIERS.md`), rue des Acacias revenue à 40 %, `npm run assets` branché sur les quartiers.
2. En cours : huit agents `blender-ville`, un par quartier (vieille, affaires, corniche, terrasses, lilas, cedres, fonderies, tour de la ville), consigne `docs/grande-carte/CONSIGNE-QUARTIER.md` ; `dev-rendu` sur le chargement (4,0 s vers 2,5 s), les modèles par quartier, les berges, la pelouse sur pavés.
3. Ensuite : regarder chaque quartier, `node tools/blender/quartier.mjs --fusion`, contrôles, `integrateur`, une photo de jour et de nuit par quartier à Baptiste, commit, puis vague 5 sans attendre.

## Demandes de Baptiste du 27 décembre, le soir
- « Je n'ai pas de planque au début du jeux, dans le lore je vais squatter le garage » : écrit dans `docs/PROMPT-SUITE.md` (C2, chapitre 3, E5). À faire dans « Une vraie vie » ; le jeu actuel démarre encore avec la planque.
- « Dommage qu'il reste le gros bloc carré en bas non ? essaye d'un peu changer ça » : l'intérieur de l'ancienne ville peut changer aussi (rues, quai, bâtiments), en gardant identités, adresses, habitants et combats. Confié à `dev-monde`, vague 3. À vérifier sur la vue de haut avant le commit.
- « je viens d'un bateau donc j'apparais au port après avoir fuit mon pays » : écrit dans `docs/PROMPT-SUITE.md`, C1 à C3 (cargo, quai du Port, pays jamais nommé, dernière scène au port). Le quai d'arrivée est réservé dès la vague 3 de la carte.
- Il veut entrer dans les immeubles et choisir son étage : prévu, 15 immeubles, vague 5. En faire plus si la fluidité le permet.

## Retours des agents de quartier (vague 4), à donner à `integrateur` ou `dev-monde`
- Finis : affaires (26 bâtiments, 559 Ko), cedres (19 bâtiments, 378 Ko).
- Fini : corniche (38 bâtiments, 479 Ko). Demandes : pontons praticables et bateaux sur la mer (`dev-monde` : `reseau.json`, `check-streets.mjs`) ; faire tourner le nœud `roue` de `corniche_grande_roue`, axe Z, centre à 17,6 m (`dev-rendu`) ; tables devant ROSA et le restaurant.
- Fini : vieille (157 bâtiments, 799 Ko). À juger en jeu : portes à l'allée gênée ; 4 abris à la prise Tisserands (vague 6).
- En cours chez `dev-monde` : plantage de `openScene` dans une rue hors état, bateaux et pontons sur la mer, lampadaire du manoir.
- Finis : fonderies (414 Ko), terrasses (26 bâtiments, 420 Ko). Les 31 volumes gris d'`ancienne.json` sont confiés à l'agent des Fonderies ; fumée, grande roue et réverbères à `dev-rendu`.
- Finis : campagne, periphérie, zone, bois et les deux côtes (1 199 Ko). Cinq maisons abandonnées gardées pour la suite. Demandé à `dev-rendu` : faisceau du phare, arbres dans les cours, trou d'eau ; à `dev-monde` : trottoirs des sorties de ville.
- Fini : lilas (47 bâtiments, 400 Ko). Lampes de porche invisibles la nuit ; l'immeuble sert sept fois.
- Assemblage fait : 249 modèles fusionnés (4,77 Mo, 16,1 Mo pour tout le jeu), plus aucun volume gris. Rues, stabilité, core, tsc, check-partout passent.
- **Vague 5, en cours.** Contrat : `docs/grande-carte/ETAT-IMMEUBLES.md` (premier immeuble : `corniche_bloc_immeuble_1`, 14 autres listés). Étape 0 : `equilibrage` (nombres) et `dev-monde` (fonctions). Étape 1 : tous les agents du tableau en parallèle. Étape 2 : un parcours joué, puis les 14 autres ; ensuite centre commercial, vendeurs de voitures, port, lieux de tous les jours. `dev-rendu` corrige les à-coups et le chargement, `blender-interieurs` fait les pièces `imm_*`.
- **Immeubles** : les 15 et les 15 biens sont posés, 535 habitants dans le vrai jeu (400 + 135 en immeuble ; `check-stability` en attend 835 car il en ajoute 300 pour son essai). Restent le rapport de `dev-monde` (hall, hauteurs), l'agent qui voit à travers le mur (`dev-ia`), l'annonce « L'ascenseur monte » (`dev-ui`), le cambriolage joué (`integrateur`).
- **Immeubles, simulation finie** (`dev-monde`) : biens lus, halls meublés, hauteurs `STOREYS` transmises à `dev-rendu`, `check-immeuble --groupe=` (14 s au calme). Pire pas encore à 13 ms au lieu de 8, à cause de `routeTo` dans `src/core/crowd/net.ts` : confié à `dev-economie`. `imm_table_basse` demandée à `blender-interieurs`, à poser ensuite par `dev-monde`.
- **Meubles des lieux** : les 23 `lieu_*` sont publiés, trois kiosques en plus en cours.
- **Police à l'étage** (`dev-ia`, fini) : ne voit plus à travers les murs, s'annonce, entre, somme avant de tirer. Annonce à l'écran 12 s avant (`dev-ui`, fini). Reste : annoncer aussi l'habitant qui rentre (`dev-pnj`).
- **Vendeurs de voitures** (`dev-immobilier`, fini, pas encore branché) : `integrateur` route les commandes dans `sim.ts` après l'essai du cambriolage, `architecte` ajoute `papers` et prépare `VenueCommand`, `dev-economie` ferme la revente qui blanchit, `dev-ui` fait le panneau, `dev-rendu` dessine `displayCars`.
- Scripts d'essai de la vague 5 copiés dans `docs/grande-carte/outils/essais-vague5/` (à lancer depuis leur dossier d'origine du scratchpad, chemins à adapter sinon).
- **28/12, 21 h** : le Mac a dormi de midi à 21 h, agents relancés. Les 7 vrais bâtiments sont posés, hôtel compris (535 habitants). Petits lieux jouables en simulation. Gel de l'interface chez PRIMO corrigé (`dev-carte`). Ouvert : essai de voiture qui finit en `volee`, photos de PRIMO, cambriolage joué par `integrateur`. La Galerie attend PRIMO validé à l'écran.
- **Cambriolage joué en vrai, validé** (`integrateur`), captures dans `docs/art/grande-carte/vague5/parcours/`. Restes distribués : portraits des hommes à un autre étage et gardien (`dev-ui`), « Un passant » (`dev-enquete`), `reputation.ts` (`dev-economie`), `friends.ts` (`dev-telephone`), scellé (`integrateur`).
- **PRIMO et Auto des Lilas vus à l'écran**, la Galerie est lancée (`dev-monde`). Petits lieux : boutons (`dev-ui`), gens (`dev-pnj`), camions du port (`dev-combat`), `gains` et source de blanchiment (`architecte` puis `equilibrage` et `dev-economie`).
- **Lieux et vendeurs joués en vraie partie** (`dev-ui`), captures `ui-*.jpg`. Ouverts : taxi encastré au départ d'un essai (`dev-combat`), alarme du vendeur à mains nues (`dev-pnj`), prix de la casse (`dev-immobilier`). Pas encore vus : achat au Salon, « Argent propre seulement », `en_vue`, `bien_occupe`, commander par la vitre, se laver quand on est sale, réglage du blanchiment enregistré, entrée de nuit par effraction chez PRIMO. À faire jouer par `integrateur`.
- **Pour la vague 6** : aux rendez-vous par téléphone, personne n'attend vraiment sur place, l'arrivée du joueur suffit. À faire : l'ami ou le commanditaire assis à une table (`dev-pnj`), et la remise d'un contrat au LAGON (`dev-contrats`).
- **Galerie posée et vue à l'écran** (`dev-monde`), contrôles passés. En cours : une couleur par boutique (`dev-rendu`), achat de vêtements, sacs et téléphone jetable (`dev-economie`). Bijoux, parfums et fleurs : on regarde ou on vole, l'achat de **cadeaux** à offrir à un ami vient en vague 6.
- **À surveiller avant le commit** : `check-save`, groupe `coupures`, a planté une fois au chargement (`map` indéfini dans `homeWindow`, `src/core/world/index.ts:374`), puis passé seul. Peut-être un import croisé, à rejouer plusieurs fois sur le code figé et sur la version construite.
- **Nombres encore dans le code, à sortir en début de vague 6** (`equilibrage`, puis le propriétaire) : `CEDES` et `CALLS` de `src/core/npc/react.ts` vers `HOMES.venue.yields` ; durées et distances de `src/core/traffic/port.ts` vers une clé `port` de `traffic.json` ; `SHELVES` de `src/core/economy` vers `lieux.json` ; retirer `friends.barTime`, inutile.
- **Pour la vague 7, vols de voitures à la chaîne** : ni délai ni baisse de prix au garage comme à la casse.
- **Pour la vague 7, équilibre du stress** : hors danger il baisse de 4 par seconde (`src/data/combat.json`), de 100 à 0 en 25 s. Les repas, la danse et l'hôtel ne pèsent donc presque pas. À étudier : une baisse rapide jusqu'à un palier, puis lente, le reste se soignant par le repos et les lieux.
- **Prix et effets des lieux** remplis dans `lieux.json` (`gains`, `menu`), danser à -16.
- **Lieux, étape 0 finie** : `VenueCommand` et les 3 commandes des vendeurs passent par `sim.ts`, `tools/check-lieux.mjs` passe (PRIMO et Auto des Lilas). **Étape 1 en cours** : `dev-rendu` dessine, `dev-pnj` peuple, `dev-ui` fait les panneaux, `integrateur` joue. Rien n'a encore été joué dans le navigateur.
- **Lieux, étape 0 (historique)** : données posées avec modèles provisoires. En cours : `dev-monde` (fonctions puis PRIMO), `dev-pnj`, `dev-immobilier` (vendeurs), `dev-son`, `dev-rendu`, `blender-ville`, `blender-interieurs`. À faire ensuite : `integrateur` ajoute `VenueCommand` ; `equilibrage` change les modèles provisoires, pose le `tower` de l'hôtel quand `dev-pnj` saute les lieux, recontrôle les quartiers.
- **28/12, 10 h 52** : coupure d'internet, agents arrêtés puis relancés. Copie de secours : branche `secours-vague5`. La file d'attente photo et Blender est aussi dans `tools/tour.py`.
- **28/12 matin** : premier immeuble fini et vu à l'écran (`docs/art/grande-carte/vague5/`). En cours : `integrateur` joue le cambriolage complet, `equilibrage` et `dev-monde` ouvrent les 14 autres et les 15 biens. Ensuite les lieux : contrat `docs/grande-carte/ETAT-LIEUX.md`, étape 0 `equilibrage` + `dev-monde` + `integrateur`, puis PRIMO et Auto des Lilas joués avant les autres. Modèles des lieux et 4 voitures de luxe en fabrication. Validé : Galerie en 52 x 32 m au nord des Terrasses, hôpital du nord à la place du modèle de `affaires_bureaux_square`.
- Vague 5, étape 2 (après le parcours joué), à donner à `equilibrage` puis `dev-monde` :
  - les 14 autres immeubles : `docs/grande-carte/immeubles-a-poser.json` et tableau 1 du contrat ;
  - `estate.json`, `"standing": {"modeste": 1, "moyen": 1.3, "aise": 2, "luxe": 4}` ;
  - 15 biens `bien_21` à `bien_35`, chacun une porte de plus dans `doors`. Studios : `terrasses_tour_place/3/a`, `terrasses_bloc_immeuble_4/5/b`, `vieille_bloc_ville_37/1/a`, `vieille_bloc_ville_84/2/a`, `ancienne_bloc_ville_8/3/a`, `corniche_bloc_immeuble_1/2/a`. Appartements : `terrasses_bloc_maison_3/2/d`, `terrasses_bloc_immeuble_3/4/c`, `terrasses_bloc_immeuble_2/2/b`, `vieille_maison_48/2/a`, `vieille_bloc_ville_45/2/b`, `ancienne_bloc_immeuble_4/2/b`, `corniche_bloc_immeuble_2/3/b`, `affaires_bloc_tour_5/6/d`, `affaires_bloc_tour_1/3/d` ;
  - `dev-monde` les déclare dans `world/estate.ts` avec `homeId`.
- Idée pour la vague 6 : une commande « Saluer » (gardien, habitants, commerçants), sous E près d'un habitant paisible. `architecte`, `dev-pnj`, `integrateur`, puis `dev-joueur`.
- À-coups finis (183 à 17 ms au pire), chargement 2,54 s. Mesure complète au calme à refaire en fin de vague.
- **VAGUE 4 FINIE, 28/12.** `npm run check` passe. 60 images par seconde, 95 appels au plus, 15,88 Mo au premier chargement, sauvegarde 103 Ko. Restes : chargement 3,0 s pour 2,5 visées ; à-coups de 100 à 217 ms à 144 km/h dans les virages serrés de la ville (morceaux bâtis en retard) ; Conteneurs trop facile (vague 7). **Suite : vague 5, un immeuble complet d'abord.**
- **28/12, 2 h 26 : Mac sur batterie à 19 %.** Copie de secours de toute la vague 4 sur la branche `secours-vague4` (d483ab1), sans rien changer à `grande-carte`. Après une coupure : `git status`, les fichiers sont normalement tous là.
- `foot.ts` posé (0 porte sans itinéraire), eau corrigée à 17 h et sous la pluie ; à vérifier en photo à 19 h et 22 h. Définition vue à 0,52 sur batterie : à remesurer Mac branché. 144 liens à pied dont le trait coupe un obstacle : `dev-carte`, plus tard.
- Tour de la ville fait par l'`integrateur`. Reste : `foot.ts` (45 portes), saccade d'itinéraire et groupe `essai` de check-save (`dev-combat`), couleur de l'eau (`dev-rendu`), mesures de temps Mac branché, `npm run check`, commit. Conteneurs se prend à 68 % (54 au départ) : `equilibrage`, vague 7.
- Fait ou en cours avant le commit : trois recalages de sauvegarde (`dev-monde`), voiture qui s'enfonce dans un mur (`dev-combat`), tour de la ville et `npm run check` (`integrateur`).
- cedres : lampadaire de rue planté devant la grille du manoir, à déplacer (réseau) ; objet dans l'axe de trois portes. Rondes de vigiles à faire en vague 6.
- affaires : `commerce_a` et `commerce_b` servent cinq fois chacun, à juger en jeu ; abris des trois rues à prendre à recompter (vague 6).

## Pour la vague 4 (les quartiers)
- Le chargement est passé de 2,5 à 4,0 s : à reprendre par `dev-rendu` et `dev-monde`, avant d'ajouter des modèles.
- Mini-carte noire au sud du môle ; files à la sortie ouest de la Rocade ; bords de l'étang inégaux (muret net d'un côté, rien de l'autre). Voir `docs/BUGS.md`.
- Part de sol bâti après les volumes gris, très loin sous le maximum : Vieille Ville 17 % (max 45), Lilas 6, Cèdres 6, Terrasses 5, Corniche 5, Affaires 6 (max 30), zone commerciale 4, Fonderies 1. La ville respire, mais paraît vide. Viser environ : Vieille Ville 30 %, Affaires et Fonderies 15 à 18 %, Terrasses, Lilas, Cèdres et Corniche 10 à 14 %. Le reste se remplit par des jardins, clôtures, allées, parkings, terrains de sport et arbres, pas par des immeubles.
- Vieille Ville : pavés et cours à la place de l'herbe entre les maisons.
- Deux `tools/shots.mjs` lancés en même temps se bloquent : un seul à la fois.

## À reprendre plus tard
- **Affichage (vague 4)** : berges de la rivière en escalier de près, butte des tunnels peu lisible.
- **Police (vague 7, `equilibrage`)** : avec les nouvelles routes et 50 km/h au lieu de 33, la berline suivie sème la police 63 % du temps au niveau 3 (21 % avant) et 25 % au niveau 2 (10 % avant). Le niveau 2 reste plus dur que le 3, à remettre dans l'ordre. À régler quand la ville sera finie. Banc : `tools/chase-bench.mjs fuite --depart suivi`.
- **Étages (vague 5)** : clic de déplacement à la souris à l'étage, pas encore essayé.
- **Objets renversés** : à revoir en jeu depuis l'affichage par morceaux.

## Choix faits à la place de Baptiste
- **A10, la réserve** : elle est à la planque de départ, que la police peut fouiller même s'il a d'autres biens. La partie E de « Une vraie vie » reprendra ce sujet.
- **B31** : une voiture de police peut encore renverser le joueur qui vient de tirer.
- **Vieux messages du téléphone** : on n'en supprime aucun. Le format abrégé suffit (environ 1,8 Mo au pire, calculé).
- **Façades** : un bâtiment peut reculer, jamais rétrécir, sinon son intérieur changerait. S'il manque de la place, la rue reste plus étroite ou passe en sens unique.
- **Anciens habitants** : ils peuvent gagner un proche ou un collègue dans les nouveaux quartiers, jamais en perdre.
- **Largeur des rues de l'ancienne ville** (détails : `docs/grande-carte/ETAT-RUES.md`, section 2.3) :
  - Vague 1, sans bouger un bâtiment : chaussée vidée, trottoirs à 2 m. Petites rues à double sens, 10 m de chaussée, sans stationnement.
  - Avenue Centrale : 2 voies de 5 m et une voie centrale de 4 m, au lieu de 4 voies. **Plus étroit que demandé** : pas de place derrière les immeubles.
  - Grande Avenue : 4 voies de 4 m et un terre-plein de 2 m, au lieu de voies de 5 m. **Plus étroit que demandé** : deux hangars bloquent.
  - Boulevard Lumière : 14 m de chaussée d'abord, puis 4 voies.
  - Quand la carte acceptera les positions négatives (vague 2), avant la vague 3 : la Banlieue recule de 1 à 3 m vers le nord, planque comprise, pour avoir 15 m entre façades ; le nord du boulevard Lumière recule de 6 m au moins. Avenue des Tours, Docks et Casino : 1 m à trouver au même moment. Adresses et identifiants ne changent pas, les positions sauvegardées suivent.
- **Zones à prendre** : étendues aux trottoirs et aux cours, où vont les abris. Même nombre d'abris à 6 m (tableau, section 4) et taux de réussite à moins de 10 points d'écart. Mesurer ces taux avant de toucher aux rues.
- **Voitures garées** : rangées dans des bandes, des cours et des parkings hors chaussée. En garder au moins 70 sur 91 à voler.
- **Objets du décor** : jamais retirés ni insérés au milieu d'une liste, seulement déplacés, car leurs numéros sont sauvegardés.
- **Carrefours** : plateaux pavés arrondis, plats, traversables. Le grand carrefour de l'avenue Centrale (32 × 42 m) reste vide : lui donner un vrai îlot planté avec des voies autour à la vague 2 ou 3, quand les rues courbes existeront.
- **Ronds pavés des carrefours** : Baptiste demande si la route ressemblera vraiment aux photos « avec tous les rond points ». Trop répétitifs : après l'assemblage de la vague 1, n'en garder que 4 ou 5 (places et grands carrefours), les autres redeviennent du bitume simple avec un marquage normal. Dans les nouveaux quartiers : carrefours variés, vrais ronds-points avec îlot planté en petit nombre.
  Fait : il en reste 4 (Grande Avenue × Ouest, × Centrale, × Tours, et Avenue Centrale / Moulin / Casino / Gare). À la grande ville : vrai îlot planté ou bitume simple.
- **Conduite, réglages de départ** : Nerveux, Volant, caméra Fixe. Les autres choix restent dans le menu ; recomparer « Qui suit » sur les rues courbes.
- **Conseils du directeur artistique, à citer aux vagues 3 et suivantes** : une rue sur trois bordée d'un seul côté, l'autre ouvert sur parc, eau ou parking ; pas deux carrefours identiques de suite ; peu de toits plats sombres (tuiles, zinc clair, terrasses plantées) ; sortie de ville en 150 m : trottoir, puis bas-côté d'herbe, lampadaires espacés, arbres en bosquets.

## Idées de Baptiste pour bien plus tard (27 décembre), rien à lancer maintenant
- Sortir le jeu sur Steam, peut-être en passant sur Unity « si c'est pas trop compliqué ». Avis donné : emballer d'abord le jeu web en application de bureau.
- Trouver un vrai nom « qui claque ». Proposé : Dock 19, Garage 19, Sans Pavillon, Dernier Quai, Passager Zéro. **Choisi le 29/12 : Dock 19** (« on part sur Dock 19 »). Première recherche : aucun jeu Steam ni marque de ce nom trouvé ; proches : Docked (Steam), marque DOCK 9 (audiovisuel, États-Unis). Restent à vérifier : comptes Instagram et TikTok, INPI. Le titre affiché change ; les clés de sauvegarde et le dossier gardent leur nom.
- Comptes Instagram et TikTok, créés par Baptiste, pour faire la pub du jeu. Compétences ajoutées à sa demande (29/12) dans `~/.claude/skills/` : 12 `instagram-*` (publications) et 12 `reels-*` (vidéos courtes), d'Automations.app. À utiliser pour préparer la pub. Windsor.ai (`windsor`, https://mcp.windsor.ai/) ajouté le 29/12 : statistiques Instagram et TikTok, publication possible. Baptiste doit s'y connecter lui-même. Écriture à laisser désactivée tant qu'il ne l'a pas demandée ; aucun post sans son accord. Garder les belles captures et les avant/après. Rien n'est publié sans son accord.

## Vague 6 : à ne pas oublier
- **Baptiste veut des captures dès que les Terrasses sont faites** (28/12) : une rue tenue par les Ferrailleurs, leur chef, un combat avec leur repli, la rue une fois prise, le taxi, une maison des Lilas, « Saluer ». De jour et de nuit, dans `docs/art/grande-carte/vague6/`. Les regarder avant de les envoyer.
- **VAGUE 5 FINIE, 28/12.** `npm run check` et tous les contrôles passent. 60 images par seconde dans les scènes déjà mesurées (Galerie, LAGON, étages compris). Le tableau complet de `MESURES.md` arrive avec la vague 6. **Suite : vague 6, contrat `docs/grande-carte/ETAT-VIE.md`, étape 0 puis les Terrasses.**
- **Restes de la vague 5, trouvés en jouant (28/12), à corriger pendant la vague 6** :
  - Visite chez Rita : tout se passe sur le palier, porte fermée, puis le jeu propose de crocheter sa serrure. L'ami doit ouvrir, être là, et laisser entrer (`src/core/phone/meetings.ts`, `isThere`) : `dev-telephone` avec `dev-pnj`.
  - Devant un rideau de la Galerie, le jeu dit « serrure », « porte » et « Écouter à la porte » : écrire « rideau » (`dev-joueur`, `dev-ui`).
  - Galerie de nuit : un garde repère le joueur en 1 à 6 s, donc forcer un rideau est presque impossible. À régler (`equilibrage`, `dev-monde`), puis à jouer avec les gardes, caisse vidée.
  - Environ 6 ms de calcul par image à la Galerie, au LAGON et au Salon, contre 3 ailleurs : cause à chercher (`dev-rendu`). Chargement 3,05 s pour 2,5 visées.
- **28/12, 22 h 32 : étape 0 de la vague 6 posée** (types, listes, `tools/check-vie.mjs`), non commitée. Tranche 1 en cours, 8 agents : `equilibrage`, `dev-combat`, `dev-carte`, `dev-monde`, `dev-sauvegarde`, `dev-ia`, `dev-pnj`, `dev-telephone`. Ensuite `dev-joueur`, `dev-ui`, `dev-rendu`, `dev-son`, puis `integrateur` joue et prend les captures.
- Types à demander à `architecte` en une fois, fin de tranche 1 : `shelves?: Record<string, readonly SupplyId[]>` dans `VenueData` (`types-v3.ts`).
- `src/app/game.ts` l. 142 : `graphOf(map, 'pied')` doit rester avant `ui.showMenu()`, sinon l'image se fige au premier trajet.
- Idée pour « Une vraie vie » : une action « Sonner » à la porte des maisons et des appartements, qui n'existe nulle part (`dev-monde`, `dev-pnj`, `dev-joueur`).
- Copie de secours de la vague 6 : branche `secours-vague6`.
- **Trou dans les règles, à combler avec la partie police de « Une vraie vie »** : forcer ou crocheter une porte devant un passant, à 8 m et de face, ne fait jamais de lui un témoin (0 sur 46 maisons, de jour comme de nuit). Attendu : s'il a vraiment vu, il peut le dire ou appeler, avec ce qu'il a vu et rien de plus (`dev-pnj`, `dev-enquete`). À équilibrer, car cela durcit tous les cambriolages.
- **À régler en vague 7 par `equilibrage`** : une équipe envoyée seule attaquer une rue ne gagne jamais si le joueur est sur place (0 sur 14), 1 fois sur 7 de loin. Et sortir du code les constantes du taxi (`traffic/taxi.ts`, `FARE_WAITS` et `FARE_TURNS` de `flow.ts`) vers `NAV.taxi`.
- Avant d'enregistrer la tranche 1, au calme : check-save complet, check-streets --strict, check-stability.
- **Marquis, à brancher après l'enregistrement de la tranche 1** (`renfort_voiture` est écrit mais inactif dans `src/core/ai/habit.ts`) :
  - `dev-combat`, `src/core/traffic/calls.ts` : `callVehicle(ctx, { model, role: 'gang', to, from: null, siren: false, unitIds, arriveIn: readonly [number, number], clear: number }): EntityId | null`. Accepter l'appel sans `sortie.player` ; garer entre `arriveIn[0]` et `[1]` secondes, sinon arrêter la voiture où elle est 10 s plus tard ; jamais à moins de `clear` m de l'équipe ; la laisser ouverte et volable pendant la prise.
  - `dev-monde`, `src/core/world/missions.ts` (remplace la première version) : `callReinforcements` reçoit `ctx` (2 appels) ; après `nextAt`, pour une prise de cette rue et si `comesByCar(gang)` : `sendByCar(ctx, mission, streetSquad(ctx, streetId, STREETS[streetId].reinforcement))`. `stepReinforcements` prend `afterCar(mission) ?? streetSquad(…)` hors défense, et n'appelle `spawnGroup` que si `squad.length`. `arriveIn` vaut `[15, 30]` depuis l'alerte.
  - Le Cercle : `coordonne` est écrit, inactif, dans `src/core/ai/coordination.ts`. Il lui faut 6 hommes par rue, 4 gardes et 4 autres chez le Doyen.
  - `dev-ia` passe ensuite `role` de `'contrat'` à `'gang'`, puis essaie dans les vraies rues de la Corniche. Un modèle de voiture par gang.
- **Six quartiers prêts à poser** (29/12), dans `docs/grande-carte/a-poser/`, pas encore dans `src/` : `terrasses`, `fonderies`, `corniche`, `cedres`, `affaires`, `vieille` vont avec les données des quartiers, `milestones.json` va dans `src/data/`. Si le fichier d'origine a bougé depuis, `equilibrage` les régénère.
  - Mesuré : Fonderies 71, 68, 43 % ; Corniche 60, 55, 43 % ; Cèdres 69, 55, 49 % ; Affaires 61, 58, 43 % ; Vieille Ville 63, 59 et 32 % contre le Doyen.
  - Corniche et Cèdres sont mesurés avec des renforts à pied : à remesurer une fois la voiture des Marquis branchée.
  - Le Doyen a 10 gardes du corps et 9 autres hommes, au lieu des 4 gardes du contrat. À juger en vraie partie : est-ce lisible, et l'image reste-t-elle fluide ?
  - Gros Marcel en vraie partie : 5 gagnés, 1 perdu, contre 47 % en simulation. À revoir en vague 7.

- **Hommes renversés au Port** (29/12, pour la vague 7) : rue de la Gare, trois postes de gang (x 71,5, 76,5 et 80,5, z 72,5) et un point de ronde (83,5, 72,5) sont sur la chaussée, à déplacer sur le trottoir (`dev-monde`, `equilibrage`), puis remesurer la rue. Et le conducteur n'anticipe pas quelqu'un qui marche vers la rue : son allure est lue avant qu'il bouge et vaut toujours zéro (`dev-combat`, une première correction n'a pas suffi).
- **Poursuites** (29/12) : très légère hausse possible de la difficulté depuis que les voitures de police figées repartent (niveau 2, suivi : 65 puis 60 %). À revoir en vague 7.
- **Curieux** : un corps pour lequel aucun secours n'est appelé ne les tient pas à distance pendant les tirs.
- **Rues peuplées** (29/12, `dev-economie`, `src/core/crowd`, juste après l'enregistrement des Terrasses) : mesuré, 7 à 19 passants à moins de 40 m aux Lilas et aux Terrasses, 57 à 83 au Centre. Deux manques : après un saut de position (taxi passé, prison, hôpital, chargement), la rue reste vide 15 à 30 s à l'écran, il faut la remplir tout de suite, hors de la vue proche ; et le marché des Terrasses n'attire presque personne (12 passants), il faut du monde autour des étals le matin.
- Essais : compter tous les `crowd.walkers`, pas seulement les habitants suivis, et attendre une minute après une téléportation.
- **Contrats** (29/12, `equilibrage`) : `models.gang` de `contracts.json` n'a pas les trois nouveaux gangs, une cible qui en vient a l'allure d'un simple passant.
- **Vague 6, tranche 1 (les Terrasses) : enregistrée le 29/12.** Jouée de bout en bout par `integrateur` : taxi, Lilas, « Saluer », Rita, prise, défense, rue perdue, vol en combat.
  - Peut attendre : marteler E à la dépose reprend le taxi et paie une 2e course (`dev-joueur`) ; un pas isolé à 15,9 ms aux Cytises ; Galerie de nuit à rejouer.
  - Suite : rues peuplées, puis la voiture des Marquis, puis poser les cinq quartiers de `docs/grande-carte/a-poser/`.
- **Vague 6, les cinq autres quartiers (29/12)** : Fonderies, Corniche, Cèdres, Affaires et Vieille Ville sont dans le jeu, avec le repli des Ferrailleurs, la voiture des Marquis et le contournement du Cercle branchés. Les paragraphes « Marquis, à brancher » et « Six quartiers prêts à poser » plus haut sont donc faits.
  - Pour la vague 7 : défenses trop faciles (Gare 96 %, Conteneurs 87 %, Forges 81 %) ; constantes à sortir du code (taxi, `backup.ts` : STILL, AWAY, GIVE_UP, CROSS_FOR, `flow.ts` : PLOW) ; `callVehicle` coûte encore environ 6 ms ; marché vivant mais pas plein.
  - Suite : étape 2 de `docs/grande-carte/ETAT-VIE.md` (section 6), le code de la distance.
- **Posts Instagram (29/12)** : trois posts prêts dans `docs/art/pub/posts/`, textes dans `docs/art/pub/POSTS.md`. Rien n'est publié. Attendre l'accord de Baptiste, post par post.
- **Ponts secs sous la pluie** (29/12, `dev-rendu`) : les ponts de l'autoroute ne sont jamais mouillés, avec une coupure nette au bord. À corriger avant la fin de la vague 6.
- **Étapes 2 et 3 de la vague 6 en cours** (29/12) : `dev-monde`, `dev-pnj`, `dev-combat`, `dev-enquete`, `dev-telephone`, `equilibrage`, `dev-carte`.
- **29/12, étapes 2 et 3 presque finies, étape 4 commencée.** Le jalon des quartiers tenus manquait : Cèdres, Affaires et Vieille Ville ne s'ouvraient jamais. Corrigé (`milestones.ts`), pas encore commité. **À rejouer à l'écran avant l'enregistrement : les 27 rues ouvertes par les seuls jalons, sans script qui débloque.** Restent : `dev-monde` (police des maisons neuves, vigiles, taux de fuite, puis `sites.ts`), `dev-sauvegarde` (`suite6`), `dev-contrats` (remise au LAGON, clé `lagon`), `dev-joueur` et `dev-ui` (« Offrir »).
- **Vague 6 finie le 29/12** : distance (étapes 2 et 3), trois gros coups, cadeaux, jalons, départ (étape 4), vraie partie à l'écran sans script qui débloque. Photos : `docs/art/grande-carte/vague6/vraie-partie/`.
  - Mesuré à froid : 60 images/s, 78 appels de dessin au plus, pire pas 7,8 ms (juste sous 8), premier chargement 16,6 Mo.
  - **Pour la vague 7** : banque ouverte au jour 1 ; train plus maigre qu'annoncé en argent seul ; fuite au niveau suivi (74,8 %) ; défenses trop faciles (Gare, Conteneurs, Forges) ; pire pas de la Gare ; secours à 124 s pour 122 à la tour de la Corniche ; le fondu devant la caméra ne suit que le joueur, pas l'équipe ; murets et grillages pas regardés ; Safari et Firefox jamais essayés.
  - Jamais écoutés : les sons 21 à 26 d'`ECOUTE.md`.
  - **Suite : vague 7 de `docs/PROMPT-GRANDE-CARTE.md`**, puis `docs/PROMPT-SUITE.md`.
