# Assets de la V1

Source unique des identifiants, dimensions et budgets : `src/data/assets.json` (lu par le jeu, par les scripts Blender et par la compression). Les tableaux ci-dessous en sont la copie lisible.

## Règles
- 1 unité = 1 m. Origine au sol, au centre de l'emprise. Avant vers -Y dans Blender = +Z dans Three.js. Exceptions notées : armes et molotov.
- Tailles données dans le repère Three.js : x largeur, y hauteur, z profondeur. Dans Blender : (x, z, y).
- Deux matériaux seulement, créés par `clan.paint` : `palette` et `neon` (émissif). Même texture `public/models/palette.png` (8 × 8 couleurs), mêmes UV. Les couleurs ont un nom dans `tools/blender/lib/palette.json`. Les personnages gardent leurs couleurs de sommets.
- La texture n'est pas dans les `.glb`. Le rendu remplace les matériaux selon leur nom. Réglages de la texture : `flipY = false`, sRGB, filtre `Nearest`, sans mipmaps.
- Les `.glb` sont compressés en meshopt : `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`. Les positions restent en mètres, sans échelle cachée.
- Un modèle qui dépasse son budget, sa taille, ou à qui il manque un nœud obligatoire est refusé.
- Un nœud obligatoire est un vide (`clan.empty`), sauf `toit`, `porte` et `couvercle`, qui sont des maillages séparés (`clan.join(nom, [...], origin=charnière)`).
- Marques, enseignes et logos inventés.

## Chaîne
```
npm run asset -- tools/blender/<dossier>/<script>.py   # Blender -> assets-raw/ -> public/models/ + manifeste
npm run asset -- --remove <id>
npm run assets                                         # palette + tous les scripts (sauf ceux qui commencent par _)
```
- Mode d'emploi des aides en tête de `tools/blender/lib/clan.py`. Aperçu de chaque modèle : `assets-raw/<dossier>/apercus/<id>.png`.
- Plusieurs agents peuvent lancer la commande en même temps. Ne modifiez jamais `manifest.json` à la main.
- `manifest.json` : `{ version, assets: { <id>: { file, category, tris, bytes, min, max, animations } } }`, `file` relatif à `public/models/`, `min`/`max` en mètres dans Three.js. Un id absent = modèle pas encore fait : boîte de la taille prévue.
- Personnages fournis : `clan.publish_existing(id, source)` les reprend sans passer par Blender, donc sans abîmer le squelette.

## Animations
Clips du pack : table de correspondance dans `assets-src/personnages/LISEZMOI.md`. Les noms d'origine sont gardés dans `animations_m` et `animations_f`. Les clips à créer s'appellent exactement `crouch` (boucle), `reload` (une fois), `carry` (marche en portant un homme, boucle), sur les os d'origine.

## Plan de la Banlieue
94 × 90 cases. Code : `src/core/world/map.ts`. Chevauchements et accès vérifiés.

| Bande | Cases |
|---|---|
| x | 0-40 parcelles, 40-43 trottoir, 43-51 route, 51-54 trottoir, 54-94 parcelles |
| z | 0-12 rangée A, 12-26 rue des Acacias, 26-38 B, 38-52 rue du Moulin, 52-64 C, 64-78 rue de la Gare, 78-90 D |

Une rue = trottoir 3 + route 8 + trottoir 3. Façades de A, B et C vers le sud (rot 0), de D vers le nord (rot 2). Coin nord-ouest (x, z) de chaque bâtiment :

| Rangée | Ouest | Est |
|---|---|---|
| A | planque (0, 0), maison_a (19, 4), maison_b (29, 4) | immeuble_a (54, 0), terrain à business (69, 2), immeuble_a (82, 0) |
| B | immeuble_b (0, 26), terrain (17, 28), maison_b (30, 30) | epicerie (57, 28), immeuble_a (82, 26) |
| C | maison_a (1, 56), maison_a (12, 56), maison_b (23, 56) | immeuble_b (54, 52), terrain (70, 54), maison_b (84, 56) |
| D | immeuble_a (0, 78), maison_a (15, 78), maison_b (26, 78) | immeuble_b (54, 78), maison_a (71, 78), immeuble_a (82, 78) |

Terrain à business : `local_vide`, remplacé par `garage` ou `bar` (même emprise, 12 × 10).
Cases locales d'un bâtiment : comptées depuis son coin arrière gauche (-x, -z dans Three.js), à partir de 0.

## Liste des modèles

### ville (`blender-ville`)

**Bâtiments** (fichiers `ville/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `planque` | 16 × 12 | 16 × 5 × 12 | 3000 | mur | `toit`, `enseigne`, `piece_dortoir`, `piece_atelier`, `piece_infirmerie` | Garage miteux. Intérieur ouvert et vide : murs de 0,3 m au bord extérieur, sol à y=0. Porte de façade ouverte de 4 m au centre (cases locales 6 à 9). `toit` = objet séparé (maillage) que le rendu cache. |
| `epicerie` | 12 × 10 | 12 × 4,5 × 10 | 3000 | mur | `toit`, `enseigne`, `neon` | Épicerie de nuit. Intérieur ouvert et vide : murs de 0,3 m au bord extérieur. Vitrine en façade, porte de 2 m au centre (cases locales 5 et 6). Porte arrière de 1 m, case locale 9 du mur arrière. `toit` = objet séparé. Enseigne cyan. |
| `local_vide` | 12 × 10 | 12 × 5 × 10 | 3000 | mur | `enseigne` | Terrain à business non construit : local fermé, rideau baissé, tags. |
| `garage` | 12 × 10 | 12 × 5 × 10 | 3000 | mur | `enseigne`, `neon` | Business garage. Rideau de fer entrouvert, pneus, enseigne orange. Remplace `local_vide`. |
| `bar` | 12 × 10 | 12 × 5,5 × 10 | 3000 | mur | `enseigne`, `neon` | Business bar. Néon rose, auvent. Remplace `local_vide`. |
| `maison_a` | 8 × 8 | 8 × 6 × 8 | 3000 | mur | - | Pavillon, toit à deux pentes, une fenêtre allumée. |
| `maison_b` | 10 × 8 | 10 × 7 × 8 | 3000 | mur | - | Pavillon plus large, porche, garage fermé. |
| `immeuble_a` | 12 × 12 | 12 × 12 × 12 | 3000 | mur | - | Petit immeuble de 4 étages, balcons, quelques fenêtres allumées. |
| `immeuble_b` | 14 × 12 | 14 × 15 × 12 | 3000 | mur | - | Immeuble de 5 étages, commerce fermé au rez-de-chaussée. |

**Dalles de sol** (fichiers `ville/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `route_droite` | 4 × 8 | 4 × 0 × 8 | 60 | aucune | - | Route le long de X, bandes au milieu et aux bords. Surface à y=0, sans épaisseur. |
| `route_passage` | 3 × 8 | 3 × 0 × 8 | 60 | aucune | - | Même route, passage piéton (bandes parallèles à X). |
| `route_croisement` | 8 × 8 | 8 × 0 × 8 | 60 | aucune | - | Croisement, sans marquage central. |
| `trottoir` | 4 × 3 | 4 × 0,05 × 3 | 150 | aucune | - | Trottoir le long de X, bordure côté +Z. Dessus à y=0,05. |
| `trottoir_coin` | 3 × 3 | 3 × 0,05 × 3 | 150 | aucune | - | Coin de trottoir, bordures côtés +Z et +X. |

**Accessoires** (fichiers `ville/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `lampadaire` | 1 × 1 | 0,4 × 5,5 × 1,8 | 400 | aucune | `lumiere` | Mât au centre de la case, bras vers +Z au-dessus de la route. Ampoule orange. N'arrête ni la marche ni les balles. |
| `abribus` | 4 × 2 | 3,8 × 2,5 × 1,6 | 400 | haute | `neon` | Dos plein côté -Z, panneau publicitaire lumineux. |
| `banc` | 2 × 1 | 1,8 × 0,9 × 0,7 | 400 | basse | - | Banc en bois et métal. |
| `arbre` | 1 × 1 | 2,6 × 5 × 2,6 | 400 | haute | - | Tronc dans la case, feuillage qui peut déborder au-dessus de 2 m. |
| `cloture` | 2 × 1 | 2 × 1,1 × 0,2 | 400 | basse | - | Clôture basse de jardin, au centre de la case en Z. |
| `distributeur` | 1 × 1 | 0,9 × 1,9 × 0,8 | 400 | haute | `neon` | Distributeur de boissons éclairé. |
| `muret` | 2 × 1 | 2 × 1 × 0,5 | 400 | basse | - | Muret en béton. |
| `benne` | 2 × 1 | 1,9 × 1,2 × 1 | 400 | basse | - | Benne à ordures fermée. |

### objets (`blender-objets`)

**Armes** (fichiers `objets/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `arme_pistolet` | 0 × 0 | 0,05 × 0,16 × 0,24 | 600 | aucune | `bouche`, `ejection` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. |
| `arme_fusil_pompe` | 0 × 0 | 0,06 × 0,2 × 0,95 | 600 | aucune | `bouche`, `ejection`, `main_gauche` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. |
| `arme_pm` | 0 × 0 | 0,07 × 0,32 × 0,5 | 600 | aucune | `bouche`, `ejection`, `main_gauche` | Origine à la poignée (exception à l'origine au sol), canon vers l'avant (-Y Blender, +Z Three.js), haut vers le haut. |
| `arme_batte` | 0 × 0 | 0,08 × 0,08 × 0,85 | 600 | aucune | `bouche` | Origine à la poignée, bout de la batte vers l'avant. `bouche` = bout de la batte. |

**Véhicules** (fichiers `objets/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `voiture_a` | 2 × 5 | 1,9 × 1,45 × 4,4 | 2000 | basse | `phare_g`, `phare_d` | Berline usée, avant vers +Z. |
| `voiture_b` | 2 × 5 | 1,95 × 2,2 × 4,9 | 2000 | haute | `phare_g`, `phare_d` | Fourgon utilitaire. |
| `voiture_police` | 2 × 5 | 1,9 × 1,6 × 4,6 | 2000 | basse | `gyro_bleu`, `gyro_rouge`, `phare_g`, `phare_d` | Voiture de police inventée, sans logo réel. Rampe lumineuse émissive. |

**Accessoires** (fichiers `objets/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `barrage_police` | 3 × 1 | 2,8 × 1,1 × 0,6 | 400 | basse | `gyro_bleu` | Barrière mobile de police, bandes et feu bleu. |
| `caisse_enregistreuse` | 1 × 1 | 0,5 × 0,45 × 0,45 | 400 | basse | - | Objet seul, origine sous l'objet : le rendu le pose sur le comptoir à y=1,05. |
| `coffre_fort` | 1 × 1 | 0,8 × 1 × 0,8 | 400 | basse | `porte` | `porte` = objet séparé (maillage), charnière à son origine, tourne sur Y pour s'ouvrir. |
| `caisse_butin` | 1 × 1 | 0,9 × 0,7 × 0,7 | 400 | basse | `couvercle` | Caisse à fouiller dans les rues. `couvercle` = objet séparé, charnière à son origine. |
| `sac_butin` | 0 × 0 | 0,6 × 0,35 × 0,35 | 400 | aucune | - | Sac de sport, posé sur un corps à fouiller ou porté. |
| `comptoir` | 3 × 1 | 3 × 1,05 × 0,8 | 400 | basse | - | Comptoir d'épicerie, face client vers +Z. |
| `rayon` | 3 × 1 | 3 × 1,8 × 0,8 | 400 | haute | - | Rayonnage garni, deux faces. |
| `frigo` | 2 × 1 | 2 × 2 × 0,8 | 400 | haute | `neon` | Vitrine réfrigérée éclairée, face vers +Z. |
| `lit` | 1 × 2 | 0,95 × 0,6 × 1,95 | 400 | basse | - | Dortoir. Un par homme possible. |
| `etabli` | 2 × 1 | 2 × 1,3 × 0,8 | 400 | basse | - | Atelier. Établi, étau, outils. |
| `armoire_outils` | 1 × 1 | 1 × 1,9 × 0,6 | 400 | haute | - | Atelier, niveaux 3 et plus. |
| `lit_medical` | 1 × 2 | 0,95 × 1 × 2 | 400 | basse | - | Infirmerie. Brancard à roulettes. |
| `armoire_medicale` | 1 × 1 | 0,9 × 1,8 × 0,5 | 400 | haute | - | Infirmerie, niveaux 3 et plus. Croix verte émissive. |
| `molotov` | 0 × 0 | 0,09 × 0,3 × 0,09 | 400 | aucune | `flamme` | Origine au milieu : tenu en main et lancé. |
| `trousse_soins` | 0 × 0 | 0,35 × 0,25 × 0,15 | 400 | aucune | - | Sacoche rouge à croix blanche. |

### personnages (`blender-personnages`)

**Personnages** (fichiers `personnages/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `homme_main_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `homme_main_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `homme_main_3` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `frappe_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `frappe_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `policier_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `policier_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Source fournie. Arme sur l'os `Wrist.R`. |
| `passant_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette m. Source fournie. Arme sur l'os `Wrist.R`. |
| `passante_1` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Source fournie. Arme sur l'os `Wrist.R`. |
| `passante_2` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Squelette f. Source fournie. Arme sur l'os `Wrist.R`. |

**Animations** (fichiers `personnages/<identifiant>.glb`)

| Identifiant | Cases x × z | Taille x × y × z (m) | Triangles max | Couverture | Nœuds obligatoires | Notes |
|---|---|---|---|---|---|---|
| `animations_m` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | 24 clips du pack pour le squelette m. |
| `animations_ajouts_m` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Clips à créer pour le squelette m : `crouch`, `reload`, `carry`. |
| `animations_f` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | 24 clips du pack pour le squelette f. |
| `animations_ajouts_f` | 0 × 0 | 1,85 × 1,85 × 0,6 | 8000 | aucune | - | Clips à créer pour le squelette f : `crouch`, `reload`, `carry`. |
