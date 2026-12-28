# Garnir un quartier
Un agent par quartier : `lilas`, `cedres`, `vieille`, `affaires`, `terrasses`, `corniche`, `fonderies`, et le huitième pour `zone`, `campagne`, `bois`, `peripherie`, `cote_ouest`, `cote_est`. Il n'écrit que `src/data/quartiers/<quartier>.json` et `tools/blender/ville/quartiers/<quartier>.py` (`cote.py` pour les deux côtes).
Demande de Baptiste : « c'est trop carré et compact, faut que ça respire ». Le vide se remplit de jardins, de clôtures et de lieux, pas d'immeubles.

## L'enchaînement (Q = le quartier, B = une copie de son fichier dans ton dossier temporaire)
1. **Recettes** : `tools/blender/ville/quartiers/Q.py`, d'après « Quartiers : mode d'emploi » de `docs/ASSETS.md` (style, budget, accessoires). Noms : `Q_maison_a`, `Q_tour_b`.
2. **Fabriquer** : `node tools/blender/quartier.mjs Q`. La fusion (`--fusion`) est faite à la fin par la session principale, jamais par toi.
3. **Poser** : `node tools/check-quarter.mjs Q --poser --brouillon=B` met tes modèles à la place des volumes gris. `node tools/blender/quartier.mjs --pose Q` montre seulement la liste.
4. **Garnir** : `node tools/check-quarter.mjs Q --parcelles=18x26 [--rue=<id>]` donne des emplacements libres, façade vers la rue, et ce qu'il y a dessous. Écrire parcelles, clôtures, allées, sols.
5. **Contrôler** (15 s) : `node tools/check-quarter.mjs Q --brouillon=B`, jusqu'à `LE QUARTIER TIENT`. Puis copier B d'un coup : `cp B src/data/quartiers/Q.json`.
6. **Regarder** : `node tools/blender/planche-jeu.mjs --quartier=Q --sortie=captures/Q "nom=rue x=-268 z=-188 vue=34 h=13" "nom=nuit x=-268 z=-188 vue=60 h=23"`. Il montre tes modèles avant la fusion et attend son tour. `tools/shots.mjs` ne les montre qu'après.

## Une parcelle complète (elle est aux Lilas)
```json
"parcelles": [
  {"id": "lilas_p1", "street": "lilas_tilleuls_2", "at": [-268.6, -188.9], "angle": 178, "taille": [18, 26],
    "batiments": [{"id": "lilas_bloc_maison_8", "asset": "lilas_maison_a", "place": [-2.5, 2]}],
    "cloture": {"rue": "haie_basse", "cotes": "cloture_bois", "fond": "palissade"}, "allee": {"u": 1.3, "v": 7},
    "sols": [["paves", -2.5, -4, 8, 4]], "objets": [["table_jardin", -3, -4.2], ["piscine", 2, -9.5], ["voiture_a", 1.3, 9.6]]}
]
```
- `at` : son centre. `angle` : 0 = façade au sud, 90 = à l'est. Dedans, tout est en [u, v] : `u` vers la droite, `v` vers la rue, vus de la rue.
- `cloture` : `rue`, `fond`, `gauche`, `droite`, `cotes`, `tour`. Un passage de 2 m s'ouvre seul devant la porte du premier bâtiment (`entree`, 0 = aucun) et devant l'`allee`. Autres : `"passages": [["fond", 0, 3], ["rue", 7, 4.4, "portail"]]`. Un portail est fermé, personne ne passe.
- Clôtures : `haie_basse`, `haie_haute`, `cloture_bois`, `cloture`, `palissade`, `muret_pierre`, `muret`, `grillage` (on voit et on tire à travers). Toutes arrêtent la marche, à tous les angles.
- Sols : `herbe`, `paves`, `gravier`, `beton`, `bitume` (places peintes si 15 m sur 15 au moins), `terre`. Une cour est un `sols` de pavés ; une terrasse, des pavés et une `table_jardin`.
- Hors parcelle, en mètres de la carte : `"clotures": [{"id", "modele", "points", "ferme": true, "portes": [[x, z, 3]]}]`, `"allees": [{"id", "sol", "largeur", "points"}]`, `"sols": [{"id", "sol", "points"}]`, `"fond": "paves"` pour tout le quartier. Lieu nommé sur la carte (parc, parking, stade) : `terrains`, avec `name` et `kind`.
- Sur l'eau : `"pontons": [{"id", "points"}]`, du quai vers le large, on y marche. Un bateau à flot est un objet avec `"y"` (voilier et yacht -2.65, canot -1.5), tout entier dans l'eau, sans toucher un ponton.

## Pièges
- Sol bâti visé : Vieille Ville 26 à 34 %, Affaires et Fonderies 15 à 18, Zone 10 à 18, Terrasses, Lilas, Cèdres et Corniche 10 à 14, le reste moins de 5. Écarts : maisons des Lilas 8 m, villas 15, barres 25, tours 20.
- Un `id` de bâtiment est dans les sauvegardes : le garder sur ce qui le remplace, même déplacé dans une parcelle (alors l'enlever de `buildings`). S'il disparaît vraiment, l'écrire dans `"retired": [...]`. Ajouter à la fin des listes, y compris `objets`.
- Ne pas toucher à `streets`, `junctions`, `shores`, `ends`, au contour, à `index.ts`, `reseau.json`, `ancienne.json` : à demander dans le rapport.
- `reserves` : rues à prendre, cachettes, fourrière. Rien ne s'y passe encore. Les garder libres et atteignables ; les déplacer est permis, pas les enlever. Autour d'une rue à prendre, 6 à 12 abris hors de la chaussée.
- Une allée ne passe pas sous une clôture : là où elle la coupe, `portes` (ou `passages` dans une parcelle). `check-quarter.mjs <quartier> --allees` donne la ligne à ajouter.
- Un lampadaire de rue tombe devant une entrée : `"lampes": {"lampe:<rue>:<côté>:<rang>": 8}` l'avance de 8 m le long de sa rue.
- `"blind": true` : bâtiment sans porte. À enlever quand le vrai modèle arrive (`--poser` le fait).
- Un modèle inconnu devient un volume gris, un objet inconnu disparaît : le contrôle les nomme. Un voisin au fichier cassé est lu dans le dernier commit, il ne bloque pas.
- Rues qui ont l'air tirées à la règle : varier la taille, le recul et tourner de 3 à 8 degrés d'une parcelle à l'autre.
