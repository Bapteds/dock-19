# Les immeubles et leurs appartements (vague 5)

Contrat de la partie « Les immeubles » de `docs/GDD-GRANDE-CARTE.md` section 6. Types écrits le 28/12, code à faire. D'abord UN immeuble, puis 15.
Principe : **un seul étage existe à la fois**, tout le reste vit en données. Un appartement est un logement comme un autre pour les règles de vol.

## 1. Les immeubles
**Le premier : `corniche_bloc_immeuble_1`**, Promenade de la Baie, modèle `corniche_immeuble_a` (16 x 13 m), hall et 4 étages, soit 5 niveaux. Façade sur la promenade, 14 m libres derrière, Parking de la Plage juste après. Dans `src/data/quartiers/corniche.json`, sur ce bâtiment :
`"tower": { "floors": 4, "flats": 2, "level": "aise", "guard": true, "ladder": true, "doors": ["1/b", "2/b", "3/a", "4/b"] }`

Les 14 autres, tous essayés dans le générateur actuel, encore sans palier de secours (plans valides). `floors` = étages au-dessus du hall, compté sur le modèle.
| Quartier | Immeubles (`floors`, `flats`) | Standing |
|---|---|---|
| Terrasses | `terrasses_tour_place` (11, 4), `terrasses_bloc_immeuble_4` (11, 4), `terrasses_bloc_maison_3` (7, 4), `terrasses_bloc_immeuble_3` (7, 4), `terrasses_bloc_immeuble_2` (4, 2) | `modeste` |
| Vieille Ville | `vieille_maison_48`, `vieille_bloc_ville_37`, `vieille_bloc_ville_84`, `vieille_bloc_ville_45` (3, 2) | `moyen` |
| Centre | `ancienne_bloc_ville_8` (5, 2), `ancienne_bloc_immeuble_4` (4, 2) | `aise`, gardien |
| Corniche | `corniche_bloc_immeuble_2` (4, 2) | `aise`, gardien |
| Affaires | `affaires_bloc_tour_5` (12, 4), `affaires_bloc_tour_1` (8, 4), avec `grand: true` | `luxe`, gardien |

Tous : `ladder: true` et 4 logements dans `doors`, sur des étages différents. `affaires_bloc_tour_5` a 15 niveaux dehors : on s'arrête au 12e. À éviter, cour trop petite : `ancienne_bloc_ville_12`, `vieille_bloc_immeuble_7`, `vieille_bloc_ville_39`, `vieille_bloc_ville_68`.

## 2. Le parcours du joueur
1. **La porte.** Ouverte le jour. La nuit, de 20 h à 7 h : `enter_home` avec `homeId` = l'immeuble, par `force`, `crochetage` ou `cle` ; ou suivre un habitant, elle reste ouverte 8 s derrière lui. Puis `take_floor` vers 0 par `porte`.
2. **Le hall.** Boîtes aux lettres : s'en approcher suffit pour lire les noms, sans commande (`namesRead`) ; le fait `habitants` des logements de l'immeuble est alors connu. Gardien : il salue une tenue correcte ; cagoule ou arme en main, il barre le passage, puis appelle si l'on insiste. Il ne se bat pas.
3. **Monter.** Ascenseur : petite liste d'étages, bruit de 6 m au départ et à l'arrivée. Escalier : un étage à la fois, seulement le bruit des pas.
4. **Le palier.** Portes fermées : « Personne ne répond ». Les 4 autres : observer depuis le palier, crocheter, forcer, clé. **Jamais par la fenêtre**, ni pour entrer ni pour sortir.
5. **Dedans.** Fouille, alarme, sac, radio et habitants comme dans une maison. En plus, les voisins du palier et du dessous entendent. Une porte forcée ou laissée ouverte finit par être vue dans le couloir.
6. **Partir.** Ascenseur, escalier, échelle (d'un étage jusqu'à la cour, on n'y monte pas), ou porte de la cour depuis le hall (elle ne s'ouvre que de l'intérieur). Le parking est derrière, avec de vraies voitures.
7. **La police** entre par le hall : 2 restent en bas, les autres montent avec un temps de trajet. L'échelle est la sortie qu'ils gardent en dernier.

## 3. Le contrat
Tout est facultatif dans les types : **`SAVE_VERSION` reste 7**, aucune migration. Une partie d'avant n'a simplement aucune de ces entrées.
- `TowerDef` : `doors`, `guard`, `grand`, `yard` (pied de l'échelle, dans la cour). `doors` présent remplace `open`.
- `HomeDef` : `towerId` et `floor` désignent un appartement. Ses rectangles et ses cases sont **dans le repère du plan** ; `doorOutside` et `windowOutside` sont de vraies places.
- `SheetLayout` : `ladder`, `back`, `hall`. `shut[].id` nomme les logements fermés.
- `HomesState` : `towers` (différences seulement), `hall` (porte en train de céder), `trips` (ceux qui changent d'étage).
- `NpcState.neighbours`, `CaseFile.homeId`, `Trace.homeId`, `PropertyDef.homeId`, rôle `concierge` (`gardien` désigne déjà ceux de la prison).
- **Aucune commande nouvelle**, donc rien à router dans `sim.ts` : `enter_home`, `take_floor` (`FloorWay`), `scout_home`, `lock_try`, `stop_task`.
- **Aucun refus nouveau** : porte fermée la nuit et logement fermé `verrouille`, gardien `en_vue`, vol en cours `pas_au_calme`, crochets absents `outil_manquant`.
- Événements : `floor_changed`, `floor_trip`, `tower_door`, `guard_reacted`, `neighbour_heard` ; bruits `ascenseur` et `echelle`.

**Identifiants figés.** Immeuble : `QuarterBuilding.id`. Logement : `<immeuble>/<étage>/<porte>`, portes `a` à `d`. Étage : `<immeuble>/<étage>` (carte, pièces vues). Habitant : `<logement>:<rang>`. Gardien : `<immeuble>:gardien`. Meubles : `imm_*` de `assets.json`.
Côté cour = rangée `a`, `c` si `side` vaut 0 ou 1, rangée `b`, `d` sinon. Une fois des parties enregistrées, `floors`, `flats` et `side` d'un immeuble ne changent plus : les plans en dépendent.

**Le plan.** Le palier de secours prend les 3 dernières cases de la rangée côté cour, contre l'escalier, du palier à la façade, plus une cloison. Le logement de ce côté perd donc 4 cases de long (10 x 3 pour le premier immeuble, essayé : valide, mais 2 pièces et 2 fouilles au moins ; mettre plutôt les `doors` côté rue). L'échelle est à sa fenêtre ; au hall, la porte de la cour est au même endroit.

**Nombres**, bloc `tower` à ajouter dans `src/data/homes.json` par `equilibrage`, avec exactement ces clés :
```json
"tower": {
  "night": { "from": 20, "to": 7 }, "door": { "lock": 1, "followSeconds": 8, "repairHours": 24 },
  "lift": { "wait": 2, "perFloor": 2.5, "noise": 6 }, "stairs": { "wait": 0, "perFloor": 5 }, "ladder": { "wait": 1, "perFloor": 3, "noise": 7 },
  "neighbours": { "sameFloor": 1, "below": 0.6, "perNoise": 0.3, "decayPerMinute": 0.2, "openDoorSeconds": 40 },
  "guard": { "sight": 7, "patience": 4, "refuseHours": 12 }, "pursuit": { "hallKeep": 2, "climbersMax": 4 }
}
```

## 4. Les fonctions attendues
**dev-monde les écrit en premier**, même avec un corps minimal, exportées par `src/core/world/index.ts` : les autres en dépendent.
| Fonction | Sens |
|---|---|
| `homeById(map, id)`, `homeDef(id)` | Trouvent aussi un appartement, sur `doors`, à n'importe quel étage |
| `flatsOf(map): HomeDef[]` | Tous les appartements ouverts, dans l'ordre des immeubles. Gardé en mémoire |
| `homeState(state, id)` / `marksOf(state, id)` | Lire (neuf si absent, jamais d'écriture) / obtenir de quoi écrire |
| `inHome(map, home, p)`, `fromHome(map, home, p)`, `toHome(map, home, p)` | Dedans ? Plan vers carte, carte vers plan. Neutres pour une maison ; `inHome` compare aussi l'étage |
| `towerDoor(state, tower)` | `'ouverte'`, `'fermee'` ou `'forcee'` maintenant |
| `holdDoor(ctx, towerId)` | Un habitant passe : ouverte `followSeconds` |
| `passageOf(tower, plan, by): Vec2 \| null` | Où l'on se tient pour ce passage |
| `startTrip(ctx, unit, to, by, why): boolean` | Retire l'unité de `mission.units`, la met dans `homes.trips`, donne l'heure d'arrivée |

`dev-pnj` exporte `mailboxes(state, map, tower): { homeId, name }[]`, logements fermés compris (nom tiré de la graine), et `leaveFloor(ctx, units)`. `takeFloor` lui donne ceux qui ne suivent pas ; il rend chacun à sa vie en données, un appel commencé compris.

**Qui suit le personnage** quand il change d'étage : ses hommes à moins de 9 m, comme aujourd'hui. Un homme en ordre « tenir » ne suit pas, même tout près, sauf s'il porte un blessé ou est porté. Ses autres hommes : `startTrip`, `equipe`. Policiers et ennemis en chasse : c'est `dev-ia` qui décide, ils ne suivent plus tout seuls. Habitants et gardien : `leaveFloor`. Un trajet arrivé à un étage fermé attend dans `trips` ; quand l'immeuble se ferme, tous repartent vers la rue.

## 5. Qui fait quoi
Chacun n'écrit que dans son dossier. **Étape 0, avant les autres** : `equilibrage` pose le bloc `tower` et le champ du premier immeuble, `dev-monde` pose les signatures. **Étape 1** : tous en parallèle. **Étape 2** : un parcours complet joué, puis les 14 autres.
| Agent, dossier | Travail | Vérification, moins d'une minute |
|---|---|---|
| **equilibrage** `src/data/` | Bloc `tower`, champ `tower` du premier puis des 14 | `node tools/check-stability.mjs` |
| **dev-monde** `src/core/world/` (dont `sheet.ts` et `home/tower.ts`, cédés par architecte) | Section 4. `quarters.ts` recopie `doors`, `guard`, `grand` et calcule `yard`. Palier de secours, hall meublé en `imm_*` selon le standing. Porte la nuit (`homes.hall`). Vol d'appartement (`active.ts`, `facts.ts`, `doors.ts`), grille de porte fermée ou ouverte, trajets, sorties. `homeInteractions` accepte l'étage et ne propose jamais la fenêtre | Script : entrer, monter, crocheter, fouiller, fuir par l'échelle |
| **dev-pnj** `src/core/npc/` | Habitants des appartements ajoutés **après** les 400, sans rien décaler. Peupler l'étage ouvert, gardien, `leaveFloor`, voisins (`neighbours`), habitant qui rentre (`holdDoor`), porte ouverte remarquée. 30 personnes détaillées au plus | `node tools/check-stability.mjs` |
| **dev-ia** `src/core/ai/` | Police et ennemis : garder le hall, monter par `startTrip`, fouiller l'étage, redescendre. Vont au dernier étage **connu**, pas au vrai | Script : fuite du 4e, 2 restent en bas |
| **dev-enquete** `src/core/crime/`, `src/core/justice/` | `homeId` dans les affaires, `level` gardé dans les appels, vol découvert par l'habitant ou un voisin | Script : une affaire porte le bon logement |
| **dev-joueur** `src/core/player/` | `interactions.ts` : à l'étage, ajouter `homeInteractions` et `npcInteractions`. `rank.ts` passe par `homeById` et `inHome` | tsc et le script de dev-monde |
| **dev-combat** `src/core/combat/`, `src/core/traffic/` | Tirs, grenades, feu, fumée et chutes : seulement au même étage. `trips` ne compte pas comme mort ni enfui | Script : tir d'un étage à l'autre sans effet |
| **dev-immobilier** `src/core/property/` | Biens avec `homeId` : clé, usage, intérieur du logement. Pas encore les meubles | tsc |
| **dev-sauvegarde** `src/save/`, `src/core/city/` | `gone.ts` : `active` et `scoutingId` par `homeById`, `nav.rooms` accepte `<immeuble>/<étage>`, `towers`, `hall` et `trips` d'un immeuble disparu. `compact.ts` et `shifts.ts` traitent les unités de `trips` | `node tools/check-save.mjs` |
| **dev-rendu** `src/render/` | Hall, portes, échelle dehors (4 m de large, étirée à la hauteur d'étage), porte d'appartement ouverte ou fermée, fondu sur `floor_changed`. Clic : le point touché sur le sol de l'étage porte `level` | Une capture du hall, une du 2e |
| **dev-ui** `src/ui/` sauf `map/` | Liste d'étages (toutes les interactions `ascenseur` en un seul panneau), noms des boîtes, étage près du personnage, annonces du gardien et des voisins | tsc, une capture |
| **dev-carte** `src/ui/map/`, `src/core/nav/` | Plan de l'étage tourné avec l'immeuble, « 2e étage », pièces vues par étage, cible à l'étage menée d'abord à la porte | tsc, une capture |
| **dev-son** `src/audio/` | Ascenseur, escalier, échelle, porte d'immeuble, voix étouffées derrière un mur, ambiance de hall | tsc |
| **blender-interieurs** | Les `imm_*`, déjà en cours. Noms de `assets.json` figés | Sa planche |
| **integrateur** `src/main.ts`, `src/app/`, `sim.ts` | Clic de déplacement à l'étage jusqu'à l'ordre. Rien à router | `npm run check`, une fois à la fin |

## 6. Les pièges
**Règles de vol**
- `map.homes` ne contient pas les appartements. Toute recherche directe (`map.homes.find`) est à passer par `homeById` : `npc/bodies.ts`, `crime/open.ts`, `crime/traces.ts`, `world/police.ts`, `ui/map/plan.ts`, `render/aftermath.ts`, `render/minds.ts`, `player/rank.ts`, `economy/tally.ts`, `combat/remote/forecast.ts`. Les deux derniers ignorent les appartements : pas de vol à distance pour l'instant.
- `inRect(pos, home.interior)` est **faux** pour un appartement, `list[id].scouted` **plante** : `inHome` et `homeState`.
- `takeFloor` est refusé dès que `homes.active` existe : on ne pourrait pas fuir. Permettre le départ si rien n'est en cours, et fermer d'abord le logement (`closeHome`), butin réglé, police toujours en route.
- `take_floor` et la sortie par la fenêtre ne passent pas par le même code : `enter_home` par `fenetre` sur un appartement répond `introuvable`.
- Ouvrir une porte augmente `sheet.revision`, sinon la grille et le rendu gardent l'ancienne.

**Étages**
- Tout `{ x, z }` recopié perd `level` : `setPoint` et `getPoint` (`npc/common.ts`), `callPatrol` (`appel_x`, `appel_z`), `noteSight`. La police irait dans la rue.
- La grille d'étage ne connaît que l'étage ouvert. Une unité d'un autre étage dans `mission.units` lirait la mauvaise : elle doit être dans `trips`.
- `lineOfSight` et `apart` séparent déjà les étages. C'est voulu pour la vue et les tirs, pas pour le bruit : le voisin du dessous se compte à part, en données.
- Un policier dans `trips` n'est plus compté dans `mission.units` : ne pas en rappeler d'autres à sa place, ne pas croire la poursuite finie.
- `findPath` de la rue vers un étage s'arrête à la porte : la suite est un trajet.
- Un corps laissé à un étage garde son `level` ; il n'est montré et trouvé qu'à cet étage.

**Habitants**
- `householdOf` plante si un habitant n'est pas au recensement : `dev-pnj` ajoute les habitants avant que l'étage ne se peuple.
- Aucun enfant. Les logements fermés n'ont qu'un nom, pas d'habitant en données.

**Sauvegarde et calcul**
- 103 Ko aujourd'hui, 3 Mo permis. 60 appartements : moins de 10 Ko si l'on n'écrit que les différences, plus les habitants ajoutés. Ne jamais remplir `homes.list` d'avance, ne jamais enregistrer un plan.
- Pas de simulation sous 8 ms : plans gardés en mémoire, `flatsOf` calculé une fois, voisins comptés seulement quand un bruit est émis, trajets lus une fois par seconde sauf échéance. Rien par image pour les 14 autres immeubles.
- Ouvrir un étage doit prendre moins d'une demi-seconde.

**Plus tard** (`docs/PROMPT-SUITE.md`) : habiter et meubler un appartement. Déjà permis par `PropertyDef.homeId` et `homes.added`, rangés par identifiant de logement. Un vol n'efface donc jamais `added`.
