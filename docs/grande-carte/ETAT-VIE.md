# La vie (vague 6)

Contrat des sections 7, 8 et 9 de `docs/PROMPT-GRANDE-CARTE.md`. Écrit le 28/12. **L'étape 0 est posée côté types** : la section 5 dit ce qui existe, la section 9 qui fournit quoi à qui pour la première tranche.
Principe : **la ville neuve se remplit par des données**. Gangs, rues et commerces d'un quartier neuf se lisent déjà dans `src/data/quartiers/<id>.json`. Le code ne change que là où il suppose encore trois quartiers, deux coups ou de courtes distances.

## 0. Tranché
Les huit avis sont retenus (`docs/DECISIONS.md`). Baptiste ne joue pas la première tranche : `integrateur` le fait.
| Question | Réponse |
|---|---|
| Les 17 boutiques de lieux (7 à la Galerie, 10 ailleurs) comptent-elles dans les 100 ? | **Oui.** 40 + 17 = 57, il reste **43 maisons** à ouvrir. Sinon 60, avec un travail en plus pour peu de jeu |
| Où passe la seconde promotion d'habitants dans la liste ? | **Après les 135 des immeubles.** Aujourd'hui elle passe avant : l'ouvrir changerait leurs proches. Les 535 restent alors figés |
| « Quartier contrôlé » : chef battu, ou trois rues ? | **Chef battu**, la règle actuelle. « Trois rues tenues » ne sert qu'à l'écart de 30 minutes entre deux attaques |
| Les 18 relais des rues neuves : il n'en existe aucun | **Un bâtiment déjà posé par rue** (section 3), sans modèle neuf |
| Où se tient la vente aux enchères ? | **Le marché couvert**, `vieille_bloc_ville_60`, le soir. L'autre choix est la galerie d'antiquaires, trop petite |
| Des modèles neufs pour les trois gangs ? | **Plus tard.** D'abord des modèles existants aux couleurs du gang ; 3 tenues et le Doyen quand la première tranche plaît |
| Le droit de partir des anciennes parties | **Une marque dans la sauvegarde**, posée une seule fois à la lecture |
| Tout d'un coup, ou une tranche d'abord ? | **Terrasses et Ferrailleurs d'abord** (section 6), Baptiste joue, puis les cinq autres quartiers |

## 1. Ce qui existe et ne change pas
- **Quartier en données** : `fronts`, `gangs`, `shops`, `district.gang`, `boss`, `bossStreet`. Exemple complet : `exemple-quartier.json`. `check-quarter` joue le gang, la prise d'une rue et la sauvegarde. Une ancienne partie reçoit les rues neuves, et le jalon `after` déjà reçu les ouvre (`complete`).
- **18 emplacements réservés**, sols et voies déjà contrôlés : `reserves` de sorte `rue`. L'écart de 6 minutes entre deux attaques existe (`defense.minGap`).
- **60 appartements** : objectif atteint. **4 vendeurs de voitures** : atteint. **35 biens** (`bien_01` à `bien_35`), 7 commerces, 3 receleurs, 3 gros coups.
- **535 habitants** : 400 d'origine et 135 en immeuble. Au loin, ils ne coûtent rien ; 120 au plus en scène. Essai à 835 passé dans `check-stability`.
- **Police** : elle arrive déjà par une voie proche et hors de vue. **Visiteurs du téléphone** : `travelTime` suit déjà les vraies rues. **Prison** : elle sait déjà passer le temps en accéléré.
- `RoadNetwork.gates` prévoit déjà les sortes `commissariat`, `hopital`, `caserne` et `garage`, mais seules les portes `bord` sont remplies.
- L'annonce « La ville s'est agrandie » est faite.

## 2. Les écarts
1. **`roster.ts`** ne loge que dans les modèles `immeuble…` et `tour…`. Dans les quartiers neufs, trois bâtiments répondent à ce nom, sur environ 300 où l'on pourrait vivre.
2. **`turf.ts` `simpleMan`** prend la première rue du *premier* quartier du gang. Un gang en a désormais deux : il faut le quartier de la rue visée.
3. **`clash.ts`** tire l'attaquant parmi tous les gangs, sans regarder la distance. **`missions.ts`** a une alerte fixe de 120 s.
4. **`city.ts`** ne fait de relais que pour les six rues de la V2.
5. **`sites.ts`** suppose deux coups et des intérieurs droits. Un bâtiment en biais ne s'ouvre que par une **nappe** (`homes.sheet`), comme un lieu.
6. **`emergency.ts`** fait partir les secours de deux avenues de la vieille ville, à angle droit : le trajet s'allonge sans limite vers la Corniche ou les Cèdres, où il n'a pas été mesuré.
7. **`forecast.ts`** compte le trajet d'une équipe à pied, à 4 m/s et à vol d'oiseau.
8. **`milestones.ts`** : `quartiers_controles` ne compte que les trois quartiers d'origine. C'est voulu, il faut un second compteur.
9. **Contrats** : une rue est tirée au hasard sur toute la carte, donc parfois à 900 m.
10. **Taxi** : rien, sauf la voiture dans la circulation. **Voiture garée** : `amener_voiture` ne connaît que celles du garage.
11. **Rendez-vous** : l'arrivée du joueur suffit, personne n'est assis. Le cadeau n'existe que dans l'autre sens, d'un ami au joueur.

## 3. Où, avec les vrais identifiants
Chaque bâtiment cité existe et a une porte. **Pas encore essayés** : les postes des `fronts`, les places devant les relais, les plans des maisons. `check-quarter` puis `check-ville` les jugent, et on change de voisin si l'un échoue.

### Les 18 rues
`Rue` : identifiant de la rue à prendre, `reserves` donne son milieu et son angle. Difficulté, revenu en $ par minute. Le chef tient la rue **en gras**.
| Rue (porteuse) | Dif. | $ | Relais | Rue (porteuse) | Dif. | $ | Relais |
|---|---|---|---|---|---|---|---|
| `terrasses_prise_stade` (`terrasses_stade`) | 3 | 7 | `terrasses_bloc_maison_9` | `cedres_prise_ifs` (`cedres_ifs`) | 6 | 14 | `cedres_bloc_maison_9` |
| `terrasses_prise_genets` (`terrasses_genets`) | 3 | 7 | `terrasses_bloc_barre_3` | `cedres_prise_avenue` (`cedres_avenue_4`) | 7 | 17 | `cedres_bloc_villa_8` |
| **`terrasses_prise_cytises`** (`terrasses_cytises`) | 4 | 9 | `terrasses_bloc_maison_11` | **`cedres_prise_manoir`** (`cedres_manoir_1`) | 8 | 19 | `cedres_bloc_villa_4` |
| `fonderies_prise_fret` (`fonderies_fret`) | 4 | 9 | `fonderies_entrepot_fret` | `affaires_prise_notaires` (`affaires_notaires`) | 7 | 17 | `affaires_bloc_bureaux_2` |
| `fonderies_prise_fourneaux` (`fonderies_fourneaux_2`) | 5 | 12 | `fonderies_bloc_maison_1` | `affaires_prise_change` (`affaires_change_1`) | 8 | 19 | `affaires_bloc_tour_3` |
| **`fonderies_prise_forges`** (`fonderies_forges_1`) | 6 | 14 | `fonderies_bloc_maison_4` | **`affaires_prise_tresor`** (`affaires_tresor_1`) | 9 | 21 | `affaires_hotel` |
| `corniche_prise_mouettes` (`corniche_mouettes_2`) | 5 | 12 | `corniche_bloc_villa_5` | `vieille_prise_tisserands` (`vieille_tisserands`) | 8 | 19 | `vieille_bloc_ville_14` |
| `corniche_prise_palmes` (`corniche_palmes`) | 6 | 14 | `corniche_bloc_villa_1` | `vieille_prise_chapelle` (`vieille_chapelle`) | 9 | 21 | `vieille_bloc_ville_4` |
| **`corniche_prise_voiles`** (`corniche_voiles`) | 7 | 17 | `corniche_bloc_villa_2` | **`vieille_prise_poterne`** (`vieille_poterne`) | 10 | 24 | `vieille_maison_10` |

- `spawn` et `exit` à plus de 55 m de `capture`, sinon les guetteurs ne servent pas. Au moins 6 abris autour de `capture` : à recompter aux trois rues des Affaires et aux Tisserands.
- **Ouverture** (`after`) : Terrasses `premiere_rue` ; Fonderies et Corniche `pied_a_terre` ; Cèdres et Affaires `premier_quartier` ; Vieille Ville `trois_quartiers`.

### Le reste
| Quoi | Bâtiments |
|---|---|
| **25 maisons aux Lilas**, `moyen` | `lilas_maison_1` à `_12`, `_14` à `_17` (la 13 est un immeuble), `lilas_bloc_maison_1` à `_9` |
| **8 villas des Cèdres**, `luxe`, gardées | `cedres_bloc_maison_4`, `cedres_bloc_villa_1`, `_2`, `_6`, `_7`, `_9`, `_10`, `_12` |
| **6 maisons de campagne**, `modeste` | `campagne_bloc_maison_1`, `_4`, `_7`, `_8`, `_10`, `campagne_bloc_ferme_12` |
| **4 villas de la Corniche**, `luxe` | `corniche_villa_13`, `_16`, `_17`, `corniche_bloc_villa_12` |
| **5 biens**, à la fin de la liste | `bien_36` maison `lilas_bloc_maison_10` ; `bien_37` maison `campagne_bloc_maison_11` ; `bien_38` villa `corniche_villa_20` ; `bien_39` local `zone_bloc_commerce_3` ; `bien_40` entrepôt `fonderies_hangar_ouest` |
| **12 commerces**, `shops` du quartier, avec leur rue | snack `terrasses_bloc_maison_7` (stade), atelier de musique `terrasses_bloc_maison_12` (cytises), cantine `fonderies_cantine` (fret), atelier `fonderies_atelier_forges` (forges), club `corniche_club_rosa` (voiles), hôtel `corniche_bloc_hotel_2` (palmes), salon de thé `cedres_bloc_maison_5` (avenue), `affaires_bloc_commerce_3` (change), `affaires_bloc_commerce_9` (notaires), `affaires_galerie` (tresor), antiquaires `vieille_bloc_commerce_2` (tisserands), brasserie `vieille_bloc_commerce_4` (chapelle) |
| **3 receleurs** | `terrasses_bloc_commerce_1`, `vieille_bloc_ville_50` (antiquaire), `peripherie_bloc_commerce_1` (garage) |
| **3 gros coups** | `fonderies_bloc_maison_5` (halle de fret), `affaires_bloc_bureaux_3` (banque), `vieille_bloc_ville_60` (marché couvert) |
| **Chez le Doyen** | `vieille_maison_du_doyen` : façade, il attend devant, dans la Rue de la Poterne |

- **Réservé à la suite, ne rien y poser** : la face sud du Grand Môle, les cinq maisons abandonnées (`campagne_bloc_maison_2` et `_13` comprises), les 4 `cachette` de chaque quartier.
- **Moitiés de ville**, portes à ajouter à `gates`, à essayer. Sud : commissariat actuel, hôpital `d_immeuble_2`, caserne à l'entrée est d'aujourd'hui, dépannage `fonderies_casse_bureau`. Nord : hôpital `affaires_bureaux_square`, commissariat `affaires_bloc_commerce_7`, caserne `affaires_bloc_commerce_5`, dépannage et parking public `affaires_parking_etages`.

## 4. Les règles, tranchées
**Gangs.** Les hommes sont ceux d'aujourd'hui (`ENEMY_IDS` ne bouge pas, sauf le Doyen) ; le gang change leur nombre, leurs armes, leurs couleurs et **une habitude visible**.
| Gang (`id`) | Couleur, blason | Hommes | Habitude (`habit`) |
|---|---|---|---|
| Ferrailleurs (`ferrailleurs`) | rouille, `crochet` | `frappe`, `cogneur`, `docker` | `repli` : à la moitié des pertes, ils reculent ensemble vers la seconde ligne (`reinforcements`), une fois |
| Marquis (`marquis`) | bleu nuit, `chapeau` | `soldat`, `tireur`, `garde_corps` | `renfort_voiture` : leur renfort arrive en voiture, hors de vue, en 25 à 40 s |
| Cercle (`cercle`) | bordeaux, `chapeau` | `garde_corps`, `tireur`, `mitrailleur` | `coordonne` : deux tiennent pendant que deux contournent, jamais tous à la fois |
- Un chef par quartier : `chef`, `contremaitre` ou `capo` déjà là, renommé par la donnée. **Le Doyen** (`doyen`) : 340 PV, 4 gardes, le plus dur du jeu.
- **Guerre** : l'attaquant tient une rue dans le même quartier ou un quartier voisin (`neighbors`). Sans voisin possible, pas de guerre ce jour-là.
- **Attaques** : une toutes les 6 minutes pour toute la ville. Trois rues tenues dans un quartier : 30 minutes entre deux attaques de ce quartier. Alerte = 120 s + trajet en voiture par les rues, 300 s au plus, calculée **une fois**, à l'annonce. L'heure annoncée ne bouge plus.
- `difficultyPower` est prolongé jusqu'à 10 pour les missions à distance.

**Habitants.** 900 = 535 + ceux des 43 maisons (environ 100) + une seconde promotion (environ 265, à ajuster pour tomber sur 900). Ordre : 400, 135, seconde promotion, maisons. Logements donnés par modèle dans `people.json` (`homesOf`), jamais par le nom. Travail et sorties : même quartier 70 %, voisin 25 %, ailleurs 5 %. `sceneMax` et `perStep` ne changent pas. Aucun enfant, nulle part.

**Police et secours.** Ville : 34 s, inchangé. Campagne, bois et côtes (hors quartier) : le double. Une voiture part de la porte ou de la patrouille du secteur la plus proche, à plus de 60 m et hors de vue. Secours : la base de la même moitié, trajet par les rues, borné entre 25 et 80 s. Autoroute : une voiture de police qui sort de la zone chargée **reste en données** 20 s et revient derrière à la distance qu'elle avait, plus l'écart de vitesse. Taux de fuite actuels à 5 points près (`chase-bench`).
**Équipes.** Moins de 200 m : à pied, comme avant. Au-delà : par les rues à 9 m/s, 90 s au plus par sens.
**Visiteurs.** Même vitesse. Il annonce son vrai temps. Au-delà de 2 minutes, il refuse une fois sur deux, sauf relation de 60 et plus.
**Contrats, événements, livraisons.** Trois fois sur quatre à moins de 400 m du joueur ou d'une base ; sinon, toute la ville.

**Maisons.** Une maison neuve est un `TowerDef` à `floors: 0` avec `house: true` ; son logement s'appelle `<bâtiment>/0/maison`. Mêmes meubles, alarmes et habitants que les 40 d'avant. Une seule nappe à la fois, donc aucun coût au loin. Un bien acheté ne se cambriole plus. Villas des Cèdres : alarme, un vigile dedans, et **une ronde de deux vigiles à pied** dans l'allée, de 20 h à 6 h (`garde_prive`, hors gang). Campagne : pas de voisin, donc peu de témoins.

**Gros coups.** Comme l'entrepôt et la bijouterie : gardes, alerte, police, délai avant de recommencer. Un coup reste une épreuve de jeu : tenir, fouiller, sortir, sans technique réelle.
| Coup (`SiteId`) | S'ouvre avec | Comment | Butin |
|---|---|---|---|
| `train_fret` | `contrebande` | **Dehors**, le long du quai, de 22 h à 4 h. 3 wagons à fouiller, une minute chacun, 5 gardes. Une camionnette garée à moins de 15 m double ce qu'on emporte | matériaux, pièces, marchandises |
| `coffre_banque` | `premier_quartier` | Dans la nappe de la banque. La nuit : alarme, 4 vigiles, la porte demande 90 s à deux. Police niveau 3 à la fin | argent sale, le plus gros du jeu ; bijoux |
| `vente_encheres` | `trois_quartiers` | Le soir, nappe du marché couvert, 6 gardes et des invités. Masqué et vite, ou discret par la porte de derrière | un objet rare sûr, des œuvres |
- Délai : 2 jours de jeu pour le train, 4 pour la vente, 6 pour le coffre. Gain par heure à moins de 25 % au-dessus des autres activités.

**Taxi.** Par téléphone (il arrive en 20 à 60 s) ou touche E près d'un taxi libre arrêté. Lieu **déjà découvert** seulement. Prix : 20 $ + 6 $ par 100 m, 80 $ au plus, payé au départ, en argent propre ou sale. Il roule vraiment ; « Passer le trajet » réutilise l'accéléré de la prison, jusqu'à l'arrivée. Refus : recherché, combat, mission en cours, blessure grave, corps porté. Des hommes proches montent avec lui, trois au plus.
**Voiture garée.** La dernière voiture quittée par le joueur, à lui ou volée, garde une icône sur la carte et ne disparaît plus tant qu'elle est la dernière. « Fais-la-moi amener » : un homme libre y va, règles de `amener_voiture`.

**Jalons.** Les anciens ne changent ni de condition ni de récompense ; `contrebande` ouvre en plus le train. Les 12 nouveaux :
| `id` | Condition (`StatId`, cible) | `id` | Condition |
|---|---|---|---|
| `premier_quartier` | `quartiers_tenus` 1 | `fin_du_cercle` | `rues_cercle` 6 |
| `trois_quartiers` | `quartiers_tenus` 3 | `le_doyen` | `doyen_battu` 1 |
| `six_quartiers` | `quartiers_tenus` 6 | `train_de_nuit` | `trains_braques` 1 |
| `toute_la_ville` | `quartiers_tenus` 9 | `salle_des_coffres` | `banques_braquees` 1 |
| `fin_des_ferrailleurs` | `rues_ferrailleurs` 6 | `adjuge` | `encheres_braquees` 1 |
| `fin_des_marquis` | `rues_marquis` 6 | `grand_proprietaire` | `biens_possedes` 30 |

**Partir.** `quartiers_tenus` 6 et 30 biens. Droit gardé : à la lecture d'une sauvegarde **sans** `legacy.rule`, on teste l'ancienne règle, on pose `oldRight` si elle est remplie, puis `rule: 2`. Une partie neuve naît avec `rule: 2`. Le droit survit aux sauvegardes, pas au départ.

**Restes de la vague 5.**
- **Rendez-vous** : l'ami ou le commanditaire est une vraie personne, assise à une place `assis` du plan, dès que le joueur est à moins de 60 m ou sur la nappe. Il part s'il a trop attendu. Bar du port : debout devant.
- **Remise au LAGON** : un contrat sur quatre, seulement de 22 h à 5 h et si le joueur y est admis ; hors de ces heures, l'adresse habituelle. Le commanditaire est au bar.
- **Cadeaux** : `fleurs`, `parfum`, `bijou` aux comptoirs de la Galerie, objets du sac (`goods.json`), donc aussi volables. On les offre en main propre à un ami (E, « Offrir ») : relation +4, +7, +12, une fois par jour et par ami ; un cadeau volé dans sa propre rue peut être reconnu.
- **Saluer** : E près d'un habitant paisible et sans autre action possible. Il répond, le souvenir `salut` monte un peu son avis, une fois par jour et par personne. Jamais masqué, armé, ou près d'un hostile. **E ne menace jamais** : menacer reste sous T.

## 5. Les types, posés
Tout est facultatif dans la sauvegarde : **version 7 gardée**. Listes fermées : ajouter à la fin, jamais au milieu.
```ts
// types.ts et lists.ts
MILESTONE_IDS += les 12 de la section 4 ;  ENEMY_IDS += 'doyen' ;  bark.kind += 'repli'
STAT_IDS += 'quartiers_tenus', 'rues_ferrailleurs', 'rues_marquis', 'rues_cercle', 'doyen_battu', 'trains_braques', 'banques_braquees', 'encheres_braquees'
SITE_IDS, MissionKind += 'train_fret', 'coffre_banque', 'vente_encheres'
ObjectiveId += 'fouiller_wagons', 'ouvrir_salle', 'vider_casiers', 'prendre_lots' ;  ContainerKind += 'wagon', 'casier_banque', 'lot_encheres'
FENCE_IDS += 'bricoleur', 'antiquaire', 'garagiste'
QuarterFront.relay?: string                                    // bâtiment ; place de la voiture : la voie la plus proche
SiteDef.towerId?, .outdoor?: true, .hours?: [number, number]   // nappe, ou dehors : `doors` vide, aucun toit à ouvrir
TrafficState.lastCar?: { vehicleId; at } | null                // la voiture garée
// types-v3.ts
TowerDef.house?: true
NpcCommand |= { type: 'greet'; target: { unitId } | { walkerId } } | { type: 'give'; unitId; goodId }
événements : greeted { unitId, warm, pos } ; gift_given { unitId, good, known, pos }
// types-v4.ts
TaxiRide { vehicleId; stage: 'vient' | 'attend' | 'roule'; to: Vec2 | null; price; startedAt; skipping }   // NavState.taxi?
NavCommand |= { type: 'call_taxi'; vehicleId? } | { type: 'take_taxi'; to: NavTarget } | { type: 'skip_ride' } | { type: 'leave_taxi' }
événement : taxi_changed { stage: 'vient' | 'attend' | 'roule' | 'arrive' | 'renvoye' | 'perdu', vehicleId, pos }
LegacyState.rule?: 2, .oldRight?: true ;  FACT_KINDS += 'salut'
// types-phone.ts
TRADE_IDS, CONTACT_KINDS += 'taxi'
// data/index.ts
MilestoneData.soon?: true          // écrit, pas encore jouable : ni affiché, ni gagné
GangData.habit?: 'repli' | 'renfort_voiture' | 'coordonne', .bossNames?: { [quartier]: nom }
DistrictData.neighbors?: DistrictId[] ;  HOMES.houses: []  ;  NAV.taxi
PeopleData.homesOf?: { [modèle]: logements } ;  PEOPLE.second.places?   // lieux de travail de la seconde promotion
```
**Rien n'est visible** : même graine, 15 minutes de ville, événements identiques à la version d'avant. Pour rendre visible :
- un **jalon** : `equilibrage` retire `soon` quand sa condition peut être remplie (`premier_quartier` dès qu'un quartier attend dessus, donc étape 3 au plus tard) ;
- un **coup** : `dev-monde` lui donne un plan (`SITE_FILL`), sinon il n'est pas dans `map.sites` ; `contrebande` reçoit `train_fret` dans ses `unlocks` à ce moment-là seulement ;
- un **receleur** : une porte dans `map.services`. Un **gang** : `fronts` et `gangs` de son quartier. Une **commande** neuve répond `verrouille` jusqu'à son écriture.
- **Bloc `complete`** (`save/migrations.ts`) : jalons, compteurs, coups, receleurs, biens et commerces se remplissent seuls. À ajouter, étape 4 : `legacy.rule`, et les **coups** ouverts par un jalon déjà reçu (aujourd'hui seules les rues le sont).
- **Piège des habitants** : ajouter un commerce, un bar ou un bureau neuf à `people.json` `places` change 72 des 535. Il va dans `second.places`. `check-vie --groupe=identites` compare les 535 un par un (`tools/refs/habitants.json`).
- `HomeLevel` : `modeste`, `moyen`, `aise`, `luxe`. Il n'y a pas de `standard`, les maisons des Lilas sont en `moyen`.
- **Les rues neuves n'ont pas de local de business** : en prendre une rapporte son revenu et ouvre son relais, sans rien à y installer.
- `VenueData.shelves?` : ce que vend chaque comptoir d'un lieu, dans `lieux.json`.
- En attente de leurs modèles et sons, `wagon`, `casier_banque` et `lot_encheres` empruntent ceux d'une caisse, d'un coffre et d'une vitrine. `DIFFICULTY_MAX` vaut 7 dans `ui/text.ts` : à porter à 10 avant l'étape 3.

## 6. Les étapes
**0. Préparer, avant tout le monde** : `architecte` pose types, listes et données vides ; `equilibrage` sort du code `CEDES` et `CALLS` (`HOMES.venue.yields`), les nombres de `traffic/port.ts` (clé `port` de `traffic.json`), `SHELVES` (`lieux.json`), et retire `friends.barTime`. Chaque propriétaire branche ensuite les siens.
**1. Première tranche, jouable : les Terrasses.** 3 rues, 3 relais, Ferrailleurs et leur chef, 2 commerces, guerre entre voisins, alerte selon le trajet, 6 maisons des Lilas, taxi, « Saluer ». **`integrateur` joue.** Signatures en section 9.
**2. Le code de la distance**, en parallèle de cet essai : secours, équipes, habitants, rendez-vous, voiture garée.
**3. Les cinq autres quartiers**, dans l'ordre d'ouverture, un fichier par quartier ; toutes les maisons, biens, receleurs, commerces.
**4. Les trois gros coups, les jalons, le départ, les cadeaux**, puis le Doyen en dernier.
**5. Contrôle** (section 8), `integrateur` seul. L'équilibrage fin reste à la vague 7.

## 7. Qui fait quoi
Huit agents à la fois, aucun fichier en commun. Étape entre parenthèses. **`src/data/` n'a qu'un auteur** : `equilibrage` ; les autres lui demandent leurs nombres.
| Agent | Fichiers | À faire | Vérifie |
|---|---|---|---|
| `equilibrage` | `src/data/**` | (0) nombres sortis du code. (1) Terrasses. (3) les cinq autres : `fronts`, `gangs`, `shops`, `neighbors`, `homesOf`. (4) coups, jalons, départ | `check-quarter` par quartier |
| `dev-monde` | `src/core/world/` | (1) relais en données, `simpleMan`, alerte et 30 minutes, maisons en nappe (`home/`). (2) police par secteur et campagne, `gates`. (3) biens et receleurs. (4) `sites.ts` ouvert aux trois coups | `check-partout`, `check-immeuble` |
| `dev-sauvegarde` | `src/core/city/`, `src/save/` | (1) guerre entre voisins, événements proches du joueur. (4) `legacy.rule` | `check-save` |
| `dev-ia` | `src/core/ai/` | (1) `repli`. (3) `renfort_voiture`, `coordonne`, le Doyen. Rondes des vigiles | jouer une rue par gang |
| `dev-pnj` | `src/core/npc/` | (0) `CEDES`, `CALLS`. (1) `greet`. (2) seconde promotion, `homesOf`, ordre figé, personne assise au rendez-vous. (4) `give`, invités de la vente | `check-stability` |
| `dev-combat` | `src/core/combat/`, `src/core/traffic/` | (0) `port`. (1) taxi qui vient, roule et dépose. (2) équipes par les rues, poursuite hors zone, `lastCar`. (3) renfort en voiture | `chase-bench` |
| `dev-enquete` puis `dev-economie` | `src/core/crime/` ; `src/core/economy/` | (2) secours par moitié. Ensuite (3) receleurs, `SHELVES` ; (4) jalons, compteurs, `canLeave`, achat des cadeaux | trajets de 25 à 80 s |
| `dev-telephone` puis `dev-contrats` | `src/core/phone/` ; `src/core/contracts/` | (1) taxi par téléphone. (2) refus d'un ami loin, voiture garée amenée. Ensuite contrats proches, remise au LAGON | un rendez-vous joué |
| `dev-carte`, `dev-ui`, `dev-joueur` | `src/ui/map/`, `src/core/nav/` ; `src/ui/` ; `src/core/player/` | `dev-carte` part **avec le premier groupe** (`src/core/nav/` n'est à personne d'autre). `dev-ui` et `dev-joueur` dès que le premier a rendu (1), puis après (4). `call_taxi` et ses refus (`nav`), choix du lieu, icône de la voiture, fiches des rues, des coups et des quartiers, touche E « Saluer », « Offrir », « Taxi » | captures |
| `dev-rendu`, `dev-son`, `blender-*` | leurs dossiers | Même second groupe : couleurs des gangs, toits absents d'un coup dehors, wagons ouverts, porte du coffre ; sons du taxi et des coups ; plus tard 3 tenues et le Doyen | `bench` |
| `integrateur` | `src/core/sim.ts`, `src/main.ts`, `src/app/` | Commandes (1) et (4), accéléré du taxi, contrôle | section 8 |

- **Points de contact, fixés ici** : `traffic` crée et conduit le taxi, `nav` décide et fait payer, `phone` ne fait que l'appel. `npc` assoit une personne, `phone` dit qui, où et jusqu'à quand. `world` expose les portes de secteur, `crime` les lit. `ai` fait bouger les vigiles, `world` les pose.
- Un appel de fonction qui manque chez un autre : l'écrire dans le rapport avec sa signature, ne pas créer de double.

## 8. Contrôles et pièges
Gros contrôles par `python3 tools/tour.py controle <commande>`, un à la fois.
- `check-quarter` (6 quartiers), `check-ville`, `check-streets`, `check-partout`, `check-stability` **avec les 535 identités comparées une à une**, `check-save` (partie V1, V6, V7 d'hier, et une partie qui remplissait l'ancien départ), `chase-bench` à 5 points, `bench` : pas sous **8 ms**, moins de **150 appels de dessin**, 60 images par seconde. L'architecte ajoute `check-vie.mjs` : 27 rues ouvertes dans l'ordre, 27 attaques joignables à temps, 100 + 60 + 40 + 19 + 6 + 6 comptés.
- **Aucune nouvelle recherche de trajet par pas.** Alerte, équipe, secours et taxi calculent leur route **une fois**, au départ. 27 rues ne se parcourent pas toutes à chaque pas.
- **La liste des biens, des receleurs et des services est lue par rang** : ajouter à la fin seulement.
- La graine d'une maison vient de son identifiant : ne plus le changer après l'étape 1.
- Un gang neuf sans `color` ni `rivals` fait échouer l'affichage et les vengeances.
- `lootWeights`, `looks`, `controlledIncomeMult` et `controlledAttackMult` sont neutres dans les huit quartiers neufs : à régler avec le gang, sinon tenir un quartier ne change rien.
- Un coup sur nappe et une maison ne peuvent pas être ouverts ensemble : quitter la nappe avec un coup en cours vaut une fuite.
- Rien de ce document ne décrit de drogue, d'enfant, ni de vraie méthode : à relire dans les textes aussi.

## 9. Première tranche : qui fournit quoi à qui
Noms et paramètres **exacts**. Celui qui fournit les exporte du fichier cité ; celui qui s'en sert écrit l'import tout de suite, sans double de secours. Fini quand `node tools/check-vie.mjs --quartier=terrasses` passe.

**`dev-combat` → `dev-carte`** : nouveau `src/core/traffic/taxi.ts`, réexporté par `traffic/index.ts`. Réutiliser `callVehicle`, `callStatus`, `dismissVehicle`.
```ts
export type TaxiStage = 'vient' | 'attend' | 'roule' | 'arrive';
callTaxi(ctx: SimContext, at: Vec2): EntityId | null                    // un taxi vide entre hors de vue et se gare près de `at` ; null : aucune voie libre
hailTaxi(ctx: SimContext, vehicleId: EntityId): boolean                 // celui-ci, libre et proche, se range et attend
freeTaxiNear(state: GameState, at: Vec2, reach: number): EntityId | null // pure : taxi de la circulation, sans client
taxiStage(state: GameState, vehicleId: EntityId): TaxiStage | null      // null : volé, détruit ou retiré
rideTaxi(ctx: SimContext, vehicleId: EntityId, unitIds: readonly EntityId[], to: Vec2): boolean  // assoit derrière, jamais au volant, puis roule. false : personne n'est monté
endTaxi(ctx: SimContext, vehicleId: EntityId): void                     // fait descendre tout le monde à l'arrêt, puis repart
```
**`dev-carte`** : nouveau `src/core/nav/taxi.ts`, réexporté par `nav/index.ts`. Les 4 commandes dans `checkNavCommand` et `applyNavCommand`, le suivi dans `stepNav`, l'événement `taxi_changed`. Il fait payer dans `take_taxi`, **après** un `rideTaxi` réussi.
```ts
rideTimeLeft(state: GameState): number                                  // → integrateur (sim.ts). Secondes ; 0 si `skipping` est faux
taxiFare(from: Vec2, to: Vec2): number                                  // → dev-ui. NAV.taxi, à vol d'oiseau
taxiPlaces(state: GameState, map: MapDef): { target: NavTarget; name: string; price: number; reason: RejectReason | null }[]  // → dev-ui. Lieux découverts, les plus utiles d'abord
driveTime(map: MapDef, from: Vec2, to: Vec2): number                    // → dev-monde. Dans `nav/route.ts` : `findRoute` puis `timeLeft` ; Infinity sans route
```
Refus : appel sans réponse `trop_de_monde`, lieu jamais vu `introuvable`, recherché ou en combat `pas_au_calme`, mission en cours `mauvaise_phase`, blessé grave ou corps porté `personnage_indisponible`, argent `trop_cher`. Payer : `canPay` et `payFrom(ctx, coût, 'libre', …)`, qui prennent propre ou sale.

**`dev-monde`**
```ts
housesOf(map: MapDef): HomeDef[]                                        // → dev-pnj, dev-carte. `world/home/flats.ts`, réexporté par `world`. Ordre de HOMES.houses
homeById(map, '<bâtiment>/0/maison')                                    // existe : à étendre aux maisons
gangSquad(ctx: SimContext, gang: GangId, count: number, streetId?: StreetId): EnemyId[]  // `world/turf.ts`. Hommes du quartier de `streetId` si ce gang le tient, sinon de son premier quartier
```
`scheduleAttack(ctx, streetId, delay)` garde sa forme et pose `attack.at`. L'alerte (`warned`) part `min(300, 120 + driveTime(planque, rue))` secondes avant, calculée une fois par rue et gardée en mémoire, hors sauvegarde : ni la planque ni la rue ne bougent. Il importe `driveTime` de `../nav/route` directement, jamais de `../nav`, et ne l'appelle pas au chargement. Le renfort reste dans `map.streets[id].reinforcementSpawns`, lu par `dev-ia`.

**`dev-sauvegarde`** (`city/clash.ts`) : l'attaquant tient une rue du quartier visé ou d'un de ses `DISTRICTS[id].neighbors` ; aucun : pas de guerre. Son `gangSquad` de `city/common.ts` prend le même quatrième paramètre `streetId?`.
**`dev-ia`** : lit `GANGS[u.gang].habit === 'repli'` ; à la moitié des pertes, recul vers `reinforcementSpawns`, une fois, avec `bark` `repli`. N'a besoin de personne.
**`dev-pnj`**
- `greet` dans `checkNpcCommand` et `applyNpcCommand` : `deja_fait` le même jour, `pas_au_calme` si armé en main, masqué ou près d'un hostile. Émet `greeted`, dont `unitId` est l'habitant promu.
- `npcInteractions(state)` rend « Saluer » (`id` : `personne:<cible>:saluer`, `command.type` : `greet`) → `dev-joueur`, qui ne le garde dans `interactionsOf` que si **rien d'autre** n'est proposé.
- `residentsOf(homeId)` répond pour `<bâtiment>/0/maison` → `dev-monde`. Ces habitants passent **après** les 135.

**`dev-telephone`** : contact `{ type: 'metier', tradeId: 'taxi' }`, connu dès le départ, aussi dans une ancienne partie. Un seul choix, « Envoie-moi une voiture », qui porte `{ type: 'call_taxi' }`. Il n'appelle ni `nav` ni `traffic`.
**`equilibrage`** : dans `quartiers/terrasses.json`, `fronts` (`after`, `relay`), `gangs.ferrailleurs` (`color`, `rivals`, `habit`, `bossNames`), `shops`, `district` (`gang`, `boss`, `bossStreet`, `controlled*Mult`) ; `neighbors` des **11** quartiers, dans les deux sens ; `HOMES.houses`, 6 maisons `{ id, level: 'moyen' }`, de `lilas_maison_1` à `lilas_maison_6`.
**`dev-joueur`** : touche E « Taxi » par `freeTaxiNear(state, pos, NAV.taxi.reach)` et `checkNavCommand`, commande `call_taxi { vehicleId }` ; « Saluer » en dernier.
**`dev-ui`** : fiche du taxi quand `nav.taxi.stage === 'attend'` et que le joueur est à moins de `NAV.taxi.reach` : `taxiPlaces`, puis `take_taxi` ; « Passer le trajet » (`skip_ride`) en route ; « Renvoyer » (`leave_taxi`).
**`integrateur`** : dans `sim.ts`, la boucle de `serveTimeLeft` sert aussi à `rideTimeLeft`, avec `NAV.taxi.steps`. Les commandes y sont déjà aiguillées.

Ordre : `equilibrage`, `dev-combat`, `dev-carte`, `dev-monde`, `dev-sauvegarde`, `dev-ia`, `dev-pnj`, `dev-telephone` ensemble ; puis `dev-joueur`, `dev-ui` ; puis `integrateur`.
