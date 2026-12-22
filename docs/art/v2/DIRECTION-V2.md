# Direction artistique V2 : Port et Centre-ville

Dimensions, nœuds et budgets : `src/data/assets.json` prime sur ce document **et sur les images**. Les images donnent l'ambiance, les couleurs et les silhouettes, pas un plan à copier.

| Image | Ce qu'on en garde | Ce qu'on n'en garde pas |
|---|---|---|
| `ref-1-port.jpg` | Lumière menthe, ruelles de conteneurs, grue jaune, eau noire | Grue et camion plateau (voir la liste), chariot élévateur |
| `ref-2-centre-ville.jpg` | Or sur pierre claire, foule, marquise du casino | Limousine, bus bleu, densité de détails des façades |
| `ref-3-vehicules.jpg` | Volumes, couleurs, niveau de détail | Camion à ridelles : le nôtre a une caisse fermée |
| `ref-4-personnages.jpg` | Taches de couleur, silhouettes | Manteaux longs et parapluies, tant qu'on ne fait que recolorer |
| `ref-5-lisibilite.jpg` | Liserés, voiture volée, passants sans liseré | L'équipe y porte des tenues de Docker : garder ses tenues actuelles |
| `ref-6-accessoires.jpg` | Simplicité des formes | Flamme de la fontaine, établi du râtelier |

## 1. Reconnaître un quartier en une seconde

| | Banlieue (inchangée) | Port | Centre-ville |
|---|---|---|---|
| Lumière | Orange, espacée | **Menthe froide**, flaques nettes, noir entre elles | **Or**, presque continue au sol |
| Sol | Bitume, jardins | Béton nu, eau noire | Pierre claire mouillée |
| Silhouette | Toits en pente, petits immeubles | Boîtes basses et longues, une grue | Verticales, façades alignées |
| Densité | Moyenne, désordre | Vide puis étroit | Pleine, propre |

Test : capture réduite à 200 px de large, sans interface. Si on hésite, corriger la lumière avant les modèles.

**Règle commune** : vert vif, orange vif et bleu vif sont réservés aux camps. Le décor utilise leurs versions sourdes. Exceptions : gyrophares, lampe du relais, feux tricolores, garage de la Banlieue, tous petits ou fixes.

## 2. Palette
58 couleurs sur 64 aujourd'hui. **5 à ajouter**, il restera 1 place.

| Nom | Code | Usage |
|---|---|---|
| `petrole` | `#2c6468` | Conteneurs « verts », bâches, compacte |
| `pierre` | `#b5a48a` | Façades et place du Centre-ville |
| `neon_menthe` | `#bff5e0` | Projecteurs et lampes du Port. Presque blanc, donc distinct du vert équipe |
| `neon_or` | `#ffd35a` | Enseignes et ampoules du Centre. Plus jaune que l'orange des rivaux |
| `neon_violet` | `#a64dff` | Second néon du Centre, salle de jeux |

Couleurs de rendu, hors palette : eau `#0e2a30`, reflets de l'eau `#bff5e0`.

| Lumière (rendu) | Banlieue | Port | Centre-ville |
|---|---|---|---|
| Lampadaires | actuelle | `#bff5e0` | `#ffd9a0` |
| Brume | `#0d1524` | `#10232a`, basse et plus épaisse sur l'eau | `#19162c`, légère |

Transition sur la largeur de l'avenue, sans coupure. Ces teintes passent par la carte de lumière existante : aucune lumière dynamique en plus.

## 3. Le Port
- **Couleurs** : `beton`, `gris_fonce`, `petrole`, `bleu_fonce`, `brique`, `rouille`. Accent `jaune` : grue, bordures, bandes de danger. Dans le décor, rien d'autre n'est jaune.
- **Silhouettes** : horizontales. La grue est le seul grand vertical, visible de tout le quartier.
- **Matériaux** : tôle nervurée (5 à 7 larges nervures par côté), béton taché, fonte, bâche. La rouille va dans les coins et en bas, en 2 ou 3 facettes.
- **Enseignes** : peintes au pochoir, jamais en néon. `BRUME & FILS` (entrepôt), `DOCK 9` (hangar), `CAPITAINERIE` (bureau), `MARGOT II` (bateau), `KORVA` et `NORDLI` (conteneurs).
- **Cinq détails qui racontent**
  1. Un conteneur entrouvert, avec un matelas et une lampe à l'intérieur : quelqu'un y vit.
  2. Le `S` de `BRUME & FILS` est effacé : il ne reste qu'un fils.
  3. Une seule fenêtre allumée à la capitainerie, stores baissés : le bureau est acheté.
  4. Une bitte sans bateau, corde tranchée qui pend dans l'eau.
  5. Des fleurs et une bougie au bord du quai.
- **À éviter** : conteneurs arc-en-ciel, néon rose ou cyan, lampadaires orange, eau bleue ou turquoise, brume qui cache les pieds des hommes, ruelles de moins de 3 cases, pile de conteneurs juste devant une ruelle de combat.

## 4. Le Centre-ville
- **Couleurs** : `pierre`, `blanc_sale`, `ardoise`, `noir`, `laiton`. Accent `neon_or`, puis `neon_violet` et `fenetre_froide` pour les vitrines. `rouge_fonce` pour les stores et le tapis.
- **Silhouettes** : verticales, façades collées, rez-de-chaussée haut et vitré. Toits presque nus : le désordre des toits reste à la Banlieue.
- **Matériaux** : pierre en grands aplats, verre sombre, laiton, pavés. Des bandeaux et corniches simples suffisent, aucune moulure.
- **Lumière** : tout se passe sous 5 m. Au-dessus, façades sombres et 25 % de fenêtres allumées au plus.
- **Enseignes** : lettres posées, courtes, bien alignées. `LE GRAND SEPT` (casino), `MAISON ORSEL` (bijouterie), `VESPER` (`tour_a`), `ALTONA` (`tour_b`), `CHEZ LINO` (terrasse, sur le store voisin). Boutiques : symboles seuls (ciseaux, flacon, chapeau).
- **Cinq détails qui racontent**
  1. Une ampoule sur sept est morte sur la marquise du casino.
  2. Une berline noire toujours garée devant, un homme de la Famille à côté.
  3. La vitrine de la bijouterie a un impact, réparé au ruban adhésif.
  4. Au marché, un étal vide et propre entre deux étals pleins : celui qui n'a pas payé.
  5. Au kiosque, la même une sur toutes les faces, avec une silhouette noire.
- **À éviter** : tags, poubelles renversées, cyan dominant (c'est l'épicerie), rues roses (c'est le bar), écrans géants, façades blanches qui brûlent l'image, or tirant sur l'orange.
- **Placement** : la caméra plonge à 43°, une tour de 32 m masque donc environ 34 m de sol derrière elle. Tours au bord de la carte ou adossées à des îlots pleins, jamais devant la Place du Marché ou la bijouterie. La caméra tourne : vérifier les quatre angles.

## 5. Les modèles
Budgets : ceux d'`assets.json`. Les ampoules sont des carrés émissifs, pas des sphères. Les barreaux, treillis et nervures sont de simples boîtes.

### Port
| Modèle | Forme | Couleurs | Détail reconnaissable |
|---|---|---|---|
| `entrepot` | Long, toit en dents de scie (4 pans) | `brique` en bas, tôle `metal_fonce` | `BRUME & FILS` et lampe rouge sur la porte |
| `hangar` | Toit à faible pente, deux portes coulissantes | `rouille`, `metal_fonce` | Lanterneaux `neon_menthe` éteints sauf un, `DOCK 9` |
| `bureau_port` | Deux étages, le haut vitré et plus étroit | `blanc_sale`, `ardoise` | Escalier extérieur et mât |
| `conteneur_rouge` | Boîte nervurée, 4 barres sur la porte | `brique`, coins `rouille` | `KORVA` au pochoir |
| `conteneur_bleu` | Même maillage | `bleu_fonce`, `crepi_bleu` | `NORDLI` |
| `conteneur_vert` | Même maillage | `petrole` | Numéro seul, une porte rouillée |
| `conteneur_pile` | Deux boîtes, celle du haut tournée de 4° | `petrole` sous `blanc_sale` | Le décalage, visible de loin |
| `grue` | Portique à 4 pieds, flèche en treillis de 6 à 8 croisillons | Pieds `gris_nuit`, flèche `jaune` | Cabine éclairée, feu rouge au sommet |
| `bateau` | Coque à 5 sections, passerelle arrière | `rouille` sous une ligne `blanc_sale`, pont `gris` | Hublots chauds, `MARGOT II` |
| `quai` | Bloc droit, arête biseautée | `beton`, bord `jaune` usé | Un pneu de 8 côtés |
| `bitte` | Champignon de 8 côtés | `noir`, dessus `metal_fonce` | Corde en 2 anneaux `tissu_beige` |
| `palettes` | 3 palettes, bâche en 6 facettes | `bois_clair`, `petrole` | Un coin de bâche relevé |
| `barils` | 3 cylindres de 8 côtés, un couché | `bleu_fonce`, `rouille` | Flaque sombre sous le baril couché |
| `dalle_quai` | Plan, joints larges | `beton`, `gris` | Rail, en option |

### Centre-ville
| Modèle | Forme | Couleurs | Détail reconnaissable |
|---|---|---|---|
| `tour_a` | Prisme, 4 nervures verticales en façade | `verre`, `pierre` | `VESPER` vertical en `neon_or` |
| `tour_b` | Deux volumes décalés | `gris_nuit`, `verre_clair` | Antenne à feu rouge, couronne `neon_violet` |
| `immeuble_c` | 5 étages, toit mansardé | `pierre`, `ardoise` | Deux balcons filants `noir` |
| `casino` | Bloc à angle arrondi (6 pans), marquise avancée | `pierre`, `noir`, tapis `rouge_fonce` | Double rang d'ampoules `neon_or`, vitres `neon_violet`. Rose : un filet au plus |
| `bijouterie` | Basse, façade noire | `noir`, `laiton` | Seule vitrine blanc froid du quartier |
| `boutique_a` | Un étage, store rayé | `pierre`, `rouge_fonce` et `blanc_sale` | Enseigne ronde à symbole |
| `boutique_b` | Étroite, vitrine d'angle | `crepi_bleu`, `laiton` | Filet cyan fin, sans halo large |
| `etal_marche` | 4 poteaux, bâche inclinée de 6 bandes | `rouge_fonce` et `blanc_sale`, `bois` | Cagettes en 3 aplats, une ampoule |
| `terrasse` | Table de 8 côtés, 3 chaises en boîtes | `blanc_sale`, `bois`, `noir` | Parasol fermé, en cône : l'ouvert cache les hommes |
| `kiosque` | 8 côtés, dôme bas | `vert_fonce`, `laiton` | Journaux éclairés sur chaque face |
| `fontaine` | Bassin de 12 côtés, vasque | `pierre`, `beton_clair` | Eau cyan pâle : seul cyan de la place |
| `feu_tricolore` | Mât et boîtier à visières | `noir`, liseré `jaune` | Boîtier large, lisible de loin |
| `borne` | Cylindre de 6 côtés | `noir`, bague `laiton` | La bague |
| `dalle_place` | 4 à 6 grands pavés | `pierre`, `beton_clair` | Légère différence de ton entre pavés |
| Avenues et croisements | Comme les rues actuelles | `bitume`, `marquage` | Double axe : on sait qu'on change de quartier |

### Business et planque
| Modèle | Forme | Couleurs | Détail reconnaissable |
|---|---|---|---|
| `preteur` | Boutique étroite, grilles | `vert_fonce`, `laiton` | Trois boules dorées en drapeau |
| `entrepot_business` | Quai surélevé, rideau large | `metal_fonce`, `brique` | Bandes `jaune` et `noir` autour du rideau |
| `salle_jeux` | Façade aveugle, porte étroite | `noir` | Deux dés géants, filet `neon_violet`. Le vert se limite aux points des dés |
| `relais` | Cube modeste, rideau de fer | `gris_fonce`, `brique_fonce` | **Lampe verte**, seule du quartier. Éteinte tant que la rue n'est pas tenue |
| `ratelier_armes` | Panneau, 3 armes longues | `metal_fonce`, `bois` | Un emplacement vide |
| `caisse_munitions` | Boîte à poignées, couvercle entrouvert | `tissu_kaki` | Rangée de cartouches `laiton` |
| `bureau_chef` | Table lourde | `bois_fonce`, `cuir` | Lampe `laiton`, téléphone rouge, billets |
| `classeur` | 4 tiroirs | `gris`, `metal` | Un tiroir ouvert, dossiers `tissu_beige` |
| `vitrine_bijoux` | Table vitrée, dessus incliné | `noir`, `laiton`, `fenetre_froide` | Trois éclats `neon_or` |
| `caisse_contrebande` | Caisse longue, cerclée | `bois`, `metal_fonce` | Paille visible sous le couvercle |
| `colis` | Boîte ficelée | `tissu_beige`, `rouge_fonce` | Croix de ruban |

### Véhicules
Les voitures civiles restent ternes : la voiture volée doit être la seule qui attire l'œil.

| Modèle | Forme | Couleurs | Détail reconnaissable |
|---|---|---|---|
| `voiture_a`, `voiture_b`, `voiture_police` | Inchangées, plus roues et portière | Inchangées | Inchangé |
| `voiture_c` | Deux volumes, hayon droit | `petrole` | Très courte, arrière coupé net |
| `voiture_luxe` | Coupé long et bas, habitacle reculé | `noir`, `acier` | Filet chromé sur toute la longueur, feux fins |
| `taxi` | Berline de `voiture_a`, toit plus haut | `jaune`, damier `noir` | Lanternon blanc chaud |
| `camion` | Cabine courte, caisse fermée | Cabine `vert_fonce`, caisse `blanc_sale` | `NORDLI` sur la caisse |
| `bus` | Boîte longue, coins biseautés | Haut `blanc_sale`, bas `violet` | Bandeau de vitres chaudes |
| `fourgon_blinde` | Boîte à facettes, vitres minces | `acier`, bande `laiton` | Rivets (carrés) et coffre arrière |
| `fourgon_intervention` | Fourgon haut, pare-buffle | `noir`, bas `bleu_fonce` | Grilles, numéro `blanc` sur le toit |

### Armes
| Modèle | Forme | Couleurs | Détail reconnaissable |
|---|---|---|---|
| `arme_fusil_assaut` | Chargeur courbe, crosse pleine | `noir`, `metal_fonce` | Le chargeur dépasse nettement |
| `arme_precision` | Très longue et mince | `bois_fonce`, `metal_fonce` | Grosse lunette, éclat `verre_clair` |
| `arme_revolver` | Barillet saillant | `acier`, `bois` | Le plus clair des pistolets |
| `arme_couteau` | Lame large | `acier`, `noir` | Lame claire |
| `bouclier` | Plaque pliée en 3 pans | `gris_nuit`, hublot `verre_clair` | **Bande `blanc` horizontale**, visible à tout zoom |
| `fumigene` | Cylindre de 8 côtés | `gris`, bague `blanc` | La bague |

### Personnages
Recolorations de modèles existants. Bonnets et chapeaux sont de petites pièces ajoutées sur la tête (60 triangles environ), attachées à l'os de la tête. À la distance de jeu, il ne reste qu'**une masse sombre ou claire et une tache** : ne pas dépenser d'effort ailleurs.

| Modèle | Masse | Tache | À corriger sur la base |
|---|---|---|---|
| `docker_1` | Pantalon `petrole` | Gilet orange passé, bande claire | Remplacer la crête de `frappe_1` par un bonnet |
| `docker_2` | Bleu de travail, haut et bas | Gants et bonnet `jaune` | Chaussures rouges de `frappe_2` en bottes noires |
| `docker_chef` | Ciré `jaune` sombre | Bande claire sur le torse | Mollets nus de `homme_main_2` peints en bottes noires |
| `famille_1` | Costume noir | **Chapeau clair à bande noire** | Sans chapeau ni cravate changée, c'est le jumeau de `homme_main_1`, un homme du joueur |
| `famille_2` | Costume gris moyen | Cravate et pochette bordeaux | Bras nus et casquette de `homme_main_3` : manches peintes, chapeau |
| `famille_chef` | Costume crème | Écharpe bordeaux | Seul homme clair parmi des sombres |
| `intervention_1` | Tout noir | Bande blanche du bouclier | Retirer tout le bleu de `policier_1` |
| `convoyeur_1` | Gris et vert sourd | Casquette, sac clair | Ne pas garder le casque de police |
| `passant_2` | Manteau `tissu_beige` | Écharpe | Chapeau de cow-boy de `passant_1` à retirer |
| `passant_3` | Survêtement gris clair | Bande blanche | Casquette de `homme_main_3` à changer |
| `passant_docker` | Bleu passé | Gilet jaune pâle, sans bande | Mains vides |
| `passante_3` | Manteau rouge sombre | Sac clair | Pantalon orangé à recolorer |
| `passante_chic` | Tenue `violet` | Bijou `laiton` | Le noir la confondrait avec la Famille |
| `chien` (facultatif) | Corps `bois_fonce` | Collier rouge | Oreilles pointues, queue levée : silhouette nette |
| `foule_*` | Mêmes couleurs | Mêmes taches | Garder tête, épaules et tache. Supprimer visage et doigts |

## 6. Lisibilité
Au zoom normal (26 m de haut, écran de 900 px), un homme fait environ 45 px. Au recul maximal des combats, 20 px. L'ordre de lecture est donc : liseré, forme du groupe, tache de couleur.

| Qui | Liseré et anneau | Forme | Tache | Mouvement |
|---|---|---|---|---|
| Équipe | Vert, anneau plein, numéro | - | Tenues actuelles | Suit les ordres |
| Petites frappes | Orange | Bras nus, crête | Tissu clair, peau | Dispersées |
| Dockers | Orange | Épaules larges, bonnet | Bande claire sur le torse | En bloc serré |
| Famille | Orange | Chapeau, costume droit | V blanc de la chemise | Immobile, à distance |
| Police | Bleu | Casque | Manches bleues | Par deux |
| Unité d'intervention | Bleu, **anneau double** | Bouclier rectangulaire | Bande blanche sur noir | En ligne derrière les boucliers |
| Passants | **Aucun** | Mains vides | Vêtements clairs ou moyens | Marche, fuite |

- Tous les rivaux gardent le même orange. Une couleur par gang casserait la règle « orange = danger ».
- Chef : même liseré, anneau à quatre crans et icône de couronne au-dessus de la tête.
- Passant utile (témoin qui appelle, commerçant) : petite icône blanche au-dessus de lui, jamais de liseré.
- Guerre des gangs : deux camps orange. Anneau plein pour l'un, pointillé pour l'autre.
- Doublage sans couleur : numéro (équipe), anneau double (intervention), crans (chef). Le jeu reste jouable pour un daltonien.

**Voiture volée**
1. Liseré vert sur toute la carrosserie et rectangle vert arrondi au sol, comme sur `ref-5-lisibilite.jpg`.
2. Chevron vert au-dessus du toit, avec le nombre d'hommes à bord.
3. Garée et vide : rectangle au sol seul, à moitié opaque.
4. Recherchée : le chevron porte un gyrophare bleu qui clignote. Maquillée au garage : il disparaît.
5. Voiture que l'on peut voler : liseré **blanc** au survol seulement. Conduite par des rivaux : même système en orange.
6. La circulation n'a jamais de liseré, et aucune voiture civile n'est vert vif, orange vif ou bleu vif.

## 7. Mini-carte
Fond sobre, aucun dégradé, aucun texte sur la petite. Les noms de rue n'apparaissent que sur la grande carte (M).

| Élément | Couleur | Symbole |
|---|---|---|
| Fond | `#12161e` | - |
| Eau | `#12343b` | Aplat, trait clair au bord du quai |
| Bâtiments | `#2b313c` | Blocs pleins |
| Rues et avenues | `#59616e`, `#737c8a` | Avenue plus large |
| Rue tenue | `#4fdc85` à 35 % | Aplat |
| Rue d'un gang | `#ff9445` à 30 % | Aplat et emblème : batte (Banlieue), crochet (Port), chapeau (Centre) |
| Rue attaquée | Vert et orange | Rayures qui pulsent |
| Équipe | `#4fdc85` | Rond plein, cerclé de noir. Au loin, un seul rond avec le nombre |
| Rivaux vus | `#ff9445` | Triangle |
| Police | `#5ea8ff` | Carré ; clignotant si elle poursuit |
| Barrage | `#5ea8ff` | Barre en travers de la rue |
| Voiture volée | `#4fdc85` | Rectangle orienté |
| Fourgon blindé | `#ffd45c` | Rectangle orienté |
| Planque, relais | `#4fdc85` | Maison ; maison plus petite, vide si fermée |
| Business | `#ece9e2` | Icônes déjà utilisées en ville |
| Coup signature | `#ffd45c` | Losange |
| Événement de rue | `#ff5178` | Point d'exclamation dans un rond, avec le temps restant en arc |
| Vue de la caméra | `#ece9e2` | Cadre fin, sans remplissage |

- Orientation fixe : un repère qui tourne avec la caméra oblige à réapprendre la carte.
- Ordre de dessin : rues, bâtiments, lieux, police, rivaux, équipe. L'équipe est toujours au-dessus.
- Symbole de 8 px au minimum. On ne montre que ce que l'équipe sait : un ennemi perdu de vue s'efface en 3 s.
- Circulation et passants n'y figurent pas.
