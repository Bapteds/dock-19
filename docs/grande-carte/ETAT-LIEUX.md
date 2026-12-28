# Les lieux de tous les jours (vague 5, suite)

Contrat du reste de `docs/GDD-GRANDE-CARTE.md` section 6 : la Galerie, la Zone, les vendeurs de voitures, le port, les lieux où l'on entre. Types écrits le 28/12, code à faire.
Principe : **un lieu nouveau est d'abord une ligne de données**. Dedans, c'est le rez-de-chaussée d'un immeuble (`homes.sheet`, étage 0) : grille, angle, entrée, police, carte et rendu existent déjà. Un lieu sans usage reste une façade.

## 1. Ce qui existe et ne change pas
- **Services de l'ancienne ville** (`map.services`) : 2 boutiques, 3 receleurs, avocat, concessionnaire (`facade_19`), hôpital (`d_immeuble_2`). Touche E devant la porte, un panneau. L'hôpital ne soigne pas encore contre de l'argent.
- **Boutiques qui se volent** : `HomeDef` de `kind` `commerce`, ouvertes et fermées par `isOpen` (`npc`), mêmes règles que les maisons.
- **Lieux civiques** (commissariat, tribunal, prison) : des scènes de `justice`, pas des lieux libres. À ne pas imiter ici.
- **Zone et Fonderies** : PRIMO, VERDO, SOLAR, BIG LULU, lavage, MOBILO, STRIKE, la casse clôturée et son enseigne, deux cargos à quai, grues et conteneurs sont déjà posés.

## 2. Où, vérifié sur la carte
- **La Zone vers (-280..-200, 15..70) n'est plus libre** : halle, ateliers et fourrière des Fonderies y sont construits. **« Quai des Citernes » n'existe pas** dans les données : le quai du port de commerce s'appelle « Quai au Charbon ». **Le Salon n'a pas encore de bâtiment**, la casse n'a pas de bureau.
- **La Galerie en 60 x 40 m ne tient nulle part aux Terrasses.** La plus grande qui passe proprement fait **52 x 32 m**, au nord, à la sortie de la Transversale : seulement cinq arbres à déplacer, aucun bâtiment, aucune rue à prendre, et la place d'un parking de 24 x 28 m devant. Autre choix écarté : le Parc des Cytises, qu'elle effacerait.
- **La face sud du Grand Môle** (`ancienne_mole`) reste vide : réservée au cargo de l'histoire.

Bâtiments à ajouter, **à la fin** de `buildings` de chaque quartier. Essayés avec `check-quarter --brouillon`, aux tailles de la section 7 : rues libres partout, seuls cinq arbres gênent, pour la Galerie. Le parking, lui, n'est pas encore essayé.
| `id` figé | Fichier | `at`, `angle` | `street` | Modèle |
|---|---|---|---|---|
| `terrasses_grande_galerie` | terrasses | [238, -263], 10 | `terrasses_cytises` | `galerie_terrasses` |
| `terrasses_salle_sport` | terrasses | [174.4, -148.7], 222 | `terrasses_stade` | `salle_sport` |
| `zone_auto_lilas` | zone | [-347.6, -50], 66 | `zone_enseignes_1` | `vendeur_auto` |
| `corniche_salon_auto` | corniche | [584.4, -135.2], 213 | `corniche_promenade_est_2` | `salon_auto` |
| `fonderies_casse_bureau` | fonderies | [-133, 36], 90 | `zone_enseignes_3` | `casse_bureau` |

- Arbres de la Galerie à décaler, sans les retirer : `terrasses_arbre_jardin_43`, `_44`, `_45`, `terrasses_arbre_40`, `_41`. Raccourcir le terrain `terrasses_talus` sous elle.
- Parking de la Galerie : terrain `terrasses_parking_galerie`, x 219 à 242, z -244 à -214, accès par la Rue des Cytises. 20 voitures garées, à voler comme les autres.
- Sol pavé sous le Salon : il est au bord de la plage, face à la promenade.
- Hôpital du nord : `affaires_bureaux_square` (275 ; -377) garde sa place et son emprise de 38 x 18, et change seulement de modèle : `hopital_nord`.

## 3. Les lieux
`Dedans` : on y entre. Les horaires vont dans `src/data/lieux.json`. Toutes les heures sont celles du jeu.
| Lieu, `id` | Heures | À quoi il sert (`VenueUse`) | Dedans |
|---|---|---|---|
| **La Galerie**, `terrasses_grande_galerie` | 9 à 20 | `manger`, `acheter`, `telephone`, vol de nuit, foule de témoins | plan section 4 |
| **PRIMO**, `zone_bloc_commerce_1`, la seule grande surface ouverte | 8 à 21 | `manger` (encas), vol | 34 x 22 : rayons, frais, 4 caisses, réserve |
| **La Table des Embruns**, `corniche_table_embruns` | 11 à 23 | `manger` : le meilleur calme | 13 x 10 : salle, cuisine |
| **La brasserie**, `vieille_bloc_ville_19` | 7 à 1 | `manger` | même plan, autres couleurs |
| **BIG LULU**, `zone_bloc_commerce_5` | 10 à 3 | `manger` sans descendre de voiture (`fromCar`) | non |
| **LAGON**, `corniche_club_lagon` | 22 à 5 | `danser`, `manger` (bar), `blanchir`, rendez-vous d'un commanditaire | 13 x 10 : piste, bar, bureau |
| **La salle de sport**, `terrasses_salle_sport` | 7 à 22 | `entrainer` une fois par jour, `laver` (douche) | 18 x 12 : appareils, ring, vestiaire |
| **Hôtel MIRAGE**, `corniche_bloc_hotel_1` | 0 à 24 | `chambre` jusqu'au lendemain midi : stress à zéro, se changer, `laver` | hall 26 x 12, chambre au 3e |
| **SOLAR**, `zone_bloc_commerce_8` | 0 à 24 | `manger` (encas), vol de la caisse, la nuit surtout | `inside` : la boutique du fond, 15 x 5 |
| **La banque**, `affaires_bloc_bureaux_3` | 9 à 17 | `blanchir`, plus que tout autre lieu, mais surveillée | 26 x 18 : guichets, bureaux, porte du coffre |
| **Hôpital du nord**, `affaires_bureaux_square` | 0 à 24 | `soigner` contre argent, homme ou personnage | 36 x 16 : accueil, attente, soins |
| **Auto des Lilas**, `zone_auto_lilas` | 9 à 19 | `voiture` d'occasion, `wear` 0,55 à 0,85, moins chère | non, 6 voitures dehors |
| **Le Salon**, `corniche_salon_auto` | 10 à 20 | `voiture` : les 4 modèles, 25 000 à 90 000 $, essai | 22 x 16 : 4 voitures en vitrine |
| **La casse**, `fonderies_casse_bureau` | 8 à 18 | `epave` : rachète une épave ou une voiture de la ville ; `voiture` très usée | non, le bureau et le terrain |
| **Le port de commerce**, `fonderies_capitainerie` | 6 à 22 | camions à voler, conteneurs où se cacher, gardien la nuit | non |

- L'hôpital actuel gagne aussi `soigner`, au même prix, sans intérieur. Le motel LUNA, VERDO, MOBILO, STRIKE, le lavage, LE RELAIS et `corniche_club_rosa` restent des façades : la suite peut les ouvrir par une ligne de données.
- Le coffre de la banque est un gros coup de la vague 6 : porte fermée, rien à voler derrière pour l'instant.
- **Façades qui vivent**, sans intérieur : les heures suffisent. Fenêtres de bureaux de 8 à 18, commerces de 9 à 20, logements de 18 à 23 avec quelques insomniaques, enseignes la nuit. Un camion de livraison garé le matin, et des passants qui sortent d'une porte à la fermeture. Rien par bâtiment et par image.

## 4. La Galerie
Dedans, 50 x 30 cases, dans le repère du plan, le nord en haut. Chaque ligne : x, z, largeur, profondeur. Une case de mur entre deux pièces.
| Pièce | Place | Pièce | Place |
|---|---|---|---|
| `supermarche` | 0, 0, 20, 11 | `vetements` | 0, 20, 11, 10 |
| `restaurant` | 21, 0, 10, 11 | `electronique` | 12, 20, 10, 10 |
| `parfums` | 32, 0, 8, 11 | entrée | 23, 20, 6, 10 |
| réserve et poste des vigiles | 41, 0, 9, 11 | `bijoux` | 30, 20, 8, 10 |
| allée centrale, fontaine au milieu | 0, 12, 50, 7 | `sport` | 39, 20, 11, 10 |

Plus trois comptoirs dans l'allée : `glacier`, `cafe`, `fleurs`. Soit **10 boutiques**, dont 7 se volent la nuit, chacune avec son rideau (`shutter`, 4 cases ouvertes le jour sur l'allée). Porte de derrière par la réserve (`cour`).
- **Le jour** : `vetements` et `sport` vendent tenues et sacs (`buy_supply`), `electronique` un jetable, les comptoirs à manger. 18 clients, 4 vendeurs, 2 vigiles. Braquer un vendeur : règles actuelles, avec tous les témoins.
- **La nuit** : porte du lieu, puis le rideau, comme une serrure. Deux vigiles en ronde, alarme par boutique. Bijoux et électronique : niveau `luxe` et `aise`.

## 5. Le contrat
- **Sauvegarde : version 7 conservée.** `homes.venues`, `estate.dealers`, `estate.testDrive` sont facultatifs et n'existent qu'après usage. Ancien vendeur : `estate.forSale`, inchangé.
- **Types** (`types-v3.ts`) : `VenueData` (données), `VenueDef` et `MapDef.venues` (carte), `VenueLayout` dans `SheetLayout.venue` (plan), `VenueState`, `DealerState`, `TestDrive`. `TowerDef.venue` vrai pour ceux où l'on entre.
- **`src/data/lieux.json`** : clé = identifiant du bâtiment, valeur = `VenueData`. Les plans sont à part, dans `src/core/world/venue/`, au format de `civics.json`.
- **Identifiants figés** : boutique `<lieu>/0/<nom>`, comptoir `caisse`, `bar`, `guichet`, `accueil`, `vendeur`. Un lieu d'une seule pièce a une boutique `salle`. Chambre : `corniche_bloc_hotel_1/3/b`.
- **Hôtel** : un vrai immeuble, `"tower": { "floors": 6, "flats": 4, "level": "aise", "ladder": true, "doors": ["3/b"] }`, dont le hall devient l'accueil. `chambre` donne la clé.
- **Entrer et sortir** : `take_floor` vers 0 par `porte`. Fermé : `enter_home` avec l'identifiant du lieu, puis celui de la boutique. **Entrer un jour d'ouverture n'est jamais un délit.**
- **Commandes nouvelles** (`VenueCommand`) : `use_venue`, `test_drive`, `take_display_car`, `sell_wreck`. Pas encore dans l'union : `integrateur` les y ajoute (`V3Command`, `Exclude` d'`EconomyCommand`) dans le même enregistrement que leur passage dans `sim.ts`, sinon `tsc` échoue. Il a mon accord écrit pour ces deux lignes de types.
- **Commandes complétées** : `buy_car.dealerId` ; `buy_supply`, `phone_buy` et `set_laundering` (`sourceId` = le lieu) acceptent un comptoir de lieu.
- **Effets** : `VenueData.gains`, par usage, `{ calm?, xp?, health?, food? }` ; pour `manger`, `calm` et `food` de chaque plat. Absent : valeur du code. `food` ne fait rien tant que la faim n'existe pas. `equilibrage` ne remplit `gains` qu'une fois `gainOf` passé à cette forme, sinon le stress devient `NaN` sans erreur `tsc`.
- **Blanchir dans un lieu** : `set_laundering` avec `sourceId` = le lieu, limite `VenueData.launder`. Au comptoir `blanchir` et ouvert pour régler, de partout pour arrêter. Un lieu n'est compté parmi les sources qu'une fois réglé, et n'est jamais gelé ni saisi : il n'est pas à lui.
- **Refus, tous existants** : fermé `pas_encore_disponible`, banni `respect_insuffisant`, délai `deja_fait`, essai en cours ou bagarre `pas_au_calme`, trop loin `hors_de_portee`, pas de garage `garage_plein`.
- **Événements** : `venue_changed`, `venue_used`, `test_drive_changed`, `display_car_taken`, `wreck_sold`.
- **Essai** : 120 s, vendeur passager. Rendue au vendeur : rien à payer sauf la casse. Pas rendue 30 s après, ou vendeur éjecté : `volee`, un vol de voiture ordinaire. Refusé si recherché.
- **Voiture exposée** : une par vendeur et par semaine du jeu (`theftAt`). Elle sort par la vitrine et arrive dehors, au volant ; alarme immédiate.
- **4 voitures** : `voiture_luxe_berline`, `_cabriolet`, `_4x4`, `_course`, dans `VEHICLE_IDS`. Jamais dans la circulation ni chez l'ancien vendeur, jamais repeintes (`PAINTED`).
- **Stock de la casse** : `estate.dealers.casse`, nombres dans `ESTATE.scrapyard`, achat par `buy_car` avec `dealerId: 'casse'`.

Fonctions que `dev-monde` écrit en premier, exportées par `src/core/world/index.ts` :
| Fonction | Sens |
|---|---|
| `venueById(map, id)`, `venueAt(state, map)` | La fiche ; le lieu où il se trouve |
| `isVenueOpen(state, id)` | Heure, fermeture après un crime. La seule source : rendu, carte, son et foule la lisent |
| `counterNear(state, map, use?)` | Comptoir à portée, dedans, dehors ou depuis la voiture, avec son lieu |
| `venueState(state, id)` / `venueMarks(state, id)` | Lire sans écrire / obtenir de quoi écrire |

## 6. Qui fait quoi
**Étape 0** : `equilibrage` écrit `lieux.json` et pose les bâtiments, `dev-monde` les signatures, `integrateur` les commandes. **Étape 1** : tous ensemble sur PRIMO et Auto des Lilas, joués jusqu'au bout. **Étape 2** : les autres, puis la Galerie. En attendant les modèles, un modèle existant de taille proche.
| Agent, dossier | Travail | Vérification, moins d'une minute |
|---|---|---|
| **equilibrage** `src/data/` | `lieux.json` et sa lecture dans `index.ts`, quartiers (section 2), fiches des 4 voitures, prix des vendeurs dans `estate.json` | `check-quarter <quartier>`, `check-stability` |
| **dev-monde** `src/core/world/` | Nouveau dossier `venue/` : fiches, plans, heures, comptoirs, `use_venue`, rideaux, vols. `sheetLayout` appelle le plan du lieu. `homeById` trouve `<lieu>/0/<nom>` | Script : entrer, manger, sortir ; la nuit, forcer et fouiller |
| **dev-immobilier** `src/core/property/` | `dealers`, `buy_car` avec `dealerId`, essai, voiture exposée, `sell_wreck` | Script : acheter, essayer, garder la voiture |
| **dev-economie** `src/core/economy/`, `crowd/` | Blanchir à la banque et au LAGON, `buy_supply` au comptoir, passants vers les lieux ouverts | Script : plafond du jour respecté |
| **dev-pnj** `src/core/npc/` | Employés, clients, vigiles, foule qui se vide à la fermeture, réactions à un braquage, bannissement | `check-stability`, 30 personnes au plus |
| **dev-contrats** `src/core/contracts/` | Le LAGON parmi les lieux de rendez-vous des commanditaires | tsc |
| **dev-combat** `src/core/combat/`, `traffic/` | Vendeur passager, guichet en voiture, camions du port : un arrêt de 20 s devant la barrière, deux au plus | Script : essai de 120 s |
| **dev-ia** `src/core/ai/` | Vigile qui poursuit jusqu'à la porte, police dans un lieu à plusieurs sorties | Script : fuite par la réserve |
| **dev-enquete** `src/core/crime/` | `homeId` des boutiques, caméras de la banque et de la Galerie, lieu fermé après un crime | Script : une affaire porte la boutique |
| **dev-joueur** `src/core/player/` | Touche E aux comptoirs, rang des actions, soin payant | tsc |
| **dev-sauvegarde** `src/save/` | `venues`, `dealers` et essai d'un lieu disparu ; un essai en cours se recharge | `node tools/check-save.mjs` |
| **dev-rendu** `src/render/` | Meubles et rideaux, voitures exposées, vitrines et fenêtres selon l'heure, fontaine | Deux captures : PRIMO, la Galerie |
| **dev-ui** `src/ui/` sauf `map/` | Panneaux de carte à manger, vendeur, hôpital, chambre ; minuterie de l'essai | tsc, une capture |
| **dev-carte** `src/ui/map/`, `src/core/nav/` | Une icône par `VenueKind`, « ouvert » ou « fermé », plan du dedans | tsc, une capture |
| **dev-son** `src/audio/` | Foule de la Galerie, musique du LAGON étouffée dehors, caisse, rideau, port | tsc |
| **integrateur** `sim.ts`, `src/app/` | Union et passage des 4 commandes | `npm run check`, une fois à la fin |

## 7. Les modèles
Façade vers +Z, largeur x hauteur x profondeur en mètres. Quatre faces finies, une version `_loin` par bâtiment. Aucune marque réelle.
- **blender-ville** (3 000 triangles, sauf indication) : `galerie_terrasses` 52 x 9 x 32 (6 000, entrée au milieu, verrière le long de l'allée) ; `salon_auto` 24 x 7 x 18 (grande vitrine sur +Z) ; `vendeur_auto` 24 x 5,5 x 14 ; `salle_sport` 20 x 7 x 14 ; `hopital_nord` 38 x 17 x 18 (auvent des urgences, croix lumineuse) ; `casse_bureau` 5 x 3,5 x 4 (800) ; `port_guerite` 2 x 2,8 x 2 (400).
- **blender-interieurs** (400) : `lieu_rayon_a`, `_b` 3 x 1,8 x 1 ; `lieu_frais` 3 x 2 x 1 ; `lieu_caisse` 2 x 1,2 x 2 ; `lieu_portant` 2 x 1,5 x 1 ; `lieu_mannequin` 1 x 1,9 x 1 ; `lieu_presentoir_tech` 2 x 1,1 x 1 ; `lieu_vitrine_bijoux` 2 x 1,2 x 1 ; `lieu_mur_chaussures` 3 x 2,2 x 1 ; `lieu_kiosque` 3 x 2,6 x 3 ; `lieu_table_resto` 2 x 0,9 x 2 ; `lieu_fourneau` 3 x 1,8 x 1 ; `lieu_piste_danse` 4 x 0,1 x 4 (`neon`) ; `lieu_platines` 2 x 1,3 x 1 ; `lieu_tapis_course` 1 x 1,4 x 2 ; `lieu_ring` 5 x 1,4 x 5 (700) ; `lieu_casiers` 2 x 1,9 x 1 ; `lieu_guichet` 3 x 2 x 1 ; `lieu_porte_coffre` 2 x 2,4 x 1 ; `lieu_brancard` 1 x 1 x 2 ; `lieu_accueil` 3 x 1,2 x 1 ; `lieu_podium_auto` 4 x 0,15 x 6 ; `lieu_rideau` 1 x 2,4 x 0,2 (pièce `rideau`). Fontaine, bancs, plantes, bar et tables : modèles existants.
- **blender-objets** (400) : `barriere_levante` 5 x 1,1 x 0,4 (pièce `bras`) ; `panneau_prix_auto` 1 x 1,4 x 0,3 ; `fanions` 8 x 4 x 0,2 ; `pile_epaves` 2 x 3,4 x 4 (600) ; `enseigne_galerie` 4 x 8 x 1 ; `sac_repas` tenu en main. Les 4 voitures sont déjà en route.

## 8. Les pièges
- **Tout ce qui parcourt `map.towers` voit aussi les lieux** : boîtes aux lettres, concierge, voisins, habitants (`roster.ts`), icône d'immeuble, « Entrer dans l'immeuble ». Chacun saute `venue`. La chambre d'hôtel n'a pas d'habitant : sinon le recensement se décale.
- `lift` et `stairs` sont obligatoires dans `SheetLayout` : emprise de 0 x 0 dans un lieu. Ne rien y placer ni y mener personne.
- `buildTowers` exige 12 m de côté et 1 à 4 portes : les lieux passent par leur propre constructeur.
- **La nuit d'un immeuble (20 h à 7 h) n'est pas celle d'un lieu** : `towerDoor` doit lire `isVenueOpen`. `isOpen` (`npc`) rend vrai pour un bâtiment inconnu : ne pas s'en servir pour un lieu.
- Fermeture avec le joueur dedans : `ferme_bientot`, puis il peut toujours sortir. Rester après la fermeture devient une intrusion.
- Une voiture ne monte pas sur la nappe du dedans : les voitures du Salon sont des meubles, la vraie n'est créée que dehors.
- `ServiceKind` ne s'agrandit pas : plusieurs tables de `src/ui` en exigent chaque valeur. Les lieux ont leurs propres comptoirs.
- Un lieu compte 30 personnes au plus, employés, clients et vigiles. Une arrivée de l'équipe ou de la police retire d'abord des clients : le plafond de 30 personnes détaillées vaut pour tout le monde.
- Un objet ou un bâtiment déjà enregistré ne change pas de nom ; un ajout va à la fin de sa liste.
- Sauvegarde : ni plan, ni clients, ni carte du menu. Moins de 5 Ko pour tous les lieux.
- **Pour la suite** (`docs/PROMPT-SUITE.md`) : courses, faim, sommeil et douche se brancheront sur les mêmes comptoirs. La faim remplacera seulement l'effet de `manger`, et une supérette par quartier sera une ligne de plus.
