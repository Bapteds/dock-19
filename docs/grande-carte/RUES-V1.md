# Rues de la vague 1 : ce que dev-monde a posé

Tout est dans le code depuis cette version : `src/core/world/plan.ts` (`ROADS`) et `src/core/world/roads.ts`. Rien à recopier : lire les deux tableaux ci-dessous, exportés par `src/core/world`.

```ts
import { ROAD_CORNERS, ROAD_SHAPES } from '../core/world';
```

## `ROAD_SHAPES` : une ligne par rue

| Champ | Sens |
|---|---|
| `id`, `axis`, `band` | la rue, comme dans `map.ways` ; `band` va de façade à façade |
| `roadway: [from, to]` | bords de la chaussée |
| `walk: [a, b]` | trottoirs, côté nord ou ouest, puis côté sud ou est |
| `lanes: { at, width, dir }[]` | milieu et largeur de chaque voie ; `dir` 1 = vers +x ou +z |
| `median` | null, ou `{ from, to, parts }` : terre-plein planté ; `parts` = morceaux `[début, fin]` en x de la carte, déjà coupés aux croisements et aux passages |
| `turn` | null, ou `[from, to]` : voie du milieu, pour tourner et doubler |

Décalages en mètres **depuis le bord nord ou ouest de `band`**, sauf `parts`.

Pour `StreetShape` (décalages depuis le milieu, positifs à droite de celui qui suit la rue) : rue le long de x, `at - band.d / 2` ; rue le long de z, `band.w / 2 - at`.

| Rue | Bande | Chaussée | Voies | Milieu |
|---|---|---|---|---|
| Acacias, Moulin, Gare, Casino, Conteneurs, Docks, avenue de l'Ouest, avenue des Tours | 14 | 10 | 2 x 5 m | rien |
| Quai des Brumes | **15** (z 158 à 173) | 10 | 2 x 5 m | rien ; côté eau, 3 m de quai au lieu d'un trottoir |
| Avenue Centrale, boulevard Lumière | 18 | 14 | 2 x 5 m | voie du milieu de 4 m |
| Grande Avenue | **22** (z 90 à 112) | 18 | 4 x 4 m | terre-plein de 2 m |

Aucun stationnement sur la chaussée. Les voitures garées sont dans des cours, des bandes et des parkings, sur sol `cour` ou `quai`.

## `ROAD_CORNERS` : un coin de trottoir par ligne

`{ at, u, v, r, junction, roads }`. `at` : la pointe, là où les deux bords de chaussée se couperaient. `u` et `v` (1 ou -1) : vers le pâté de maisons, le long de x et de z. `r` : le rayon, 8 m au plus. Centre du cercle : `at + (u * r, v * r)`.

Pour `CornerRadius(apex)` : prendre le coin dont `at` est à moins de 0,5 m d'`apex`.

Rayons : 7 à 8 m quand la place existe, 5 m entre la Grande Avenue et les Docks ou les Conteneurs, 4 m dans la Banlieue et contre les immeubles sans retrait. Jamais moins de 4 m.

`map.ground` suit l'arrondi case par case : `route` en dehors du cercle, `trottoir` sur 2 m en dedans.

## Croisements, passages, eau

- `junctions[].rect` va d'une ligne d'arrêt à l'autre, passages compris. Une voie finit à sa ligne d'arrêt, juste avant le passage.
- Passages : 3 m de large, placés après l'arrondi du coin, donc plus loin du croisement qu'avant.
- **Avenue Centrale** : les rues d'en face sont décalées. Acacias et boulevard ne font qu'un croisement ; Moulin, Casino et Gare aussi. Les voies y serpentent (`points` en suit le tracé).
- Entre ces deux croisements, un seul passage, au milieu, et 8 m de voie.
- Virages à droite des longs véhicules : `WIDE_TURNS` (voie du virage -> voie large). Ces voies sont à la fin de `lanes`, dans le `next` de personne : ne pas les dessiner. Une voiture ne les prend jamais ; un véhicule de plus de 7 m doit remplacer la première par la seconde.
- La rue de la Gare est ouverte. Les trois rues de la Banlieue rejoignent l'avenue Centrale.
- L'eau commence à z = 173 au lieu de 172. Le modèle `quai` est posé à z = 170.
- `map.tiles` ne contient plus ni route ni trottoir. Restent `dalle_place`, `dalle_quai`, `quai`, et `route_passage` : chaque passage piéton à sa vraie taille, pour la carte de l'interface.

## Objets posés pour cette vague

- Arbres du terre-plein de la Grande Avenue et arbres le long des avenues : modèle `arbre`, rubriques du même nom dans `objets.json`.
- Tout le mobilier est sur le rang des façades. Le rang du bord reste aux passants.
- Chantier de la rue de la Gare : terrain d'angle avec l'avenue de l'Ouest (x 33 à 39, z 53 à 63).
- `poubelle`, `cone` et `panneau` ont leurs places. Tant que leur fiche manque dans `assets.json`, `town.ts` les laisse de côté.
