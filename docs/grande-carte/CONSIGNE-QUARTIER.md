# Consigne commune aux huit agents de quartier (vague 4)

**But :** remplacer les volumes gris de ton quartier par de vrais bâtiments, et remplir le vide par des lieux où l'on a envie d'aller. On doit reconnaître le quartier en une seconde, de jour comme de nuit.

## À lire, dans l'ordre
1. `docs/grande-carte/QUARTIERS.md` : format, enchaînement, commandes, pièges.
2. `docs/ASSETS.md` : fiche de style, « Quartiers : mode d'emploi », budget de ton quartier.
3. `docs/GDD-GRANDE-CARTE.md`, sections 0 et 5. Regarde aussi `docs/art/grande-carte/vague4/style-jour.jpg` et `style-nuit.jpg`.

## Ce que Baptiste a demandé
- « c'est trop carré et compact je trouve, faut que ça respire » ; « surtout des zones autour de la ville comme dans la vraie vie ».
- Donc : retraits et angles variés, jamais une rangée tirée à la règle, pas plus de trois bâtiments collés hors Vieille Ville, un espace ouvert tous les 150 m, une rue sur trois bordée d'un seul côté.
- Peu de toits plats et sombres : tuiles, zinc clair, terrasses plantées, verrières. Pas deux carrefours identiques de suite. Deux bâtiments identiques ne se touchent jamais.

## Dans chaque quartier, au moins
Une place ou un parc, un lieu où manger ou boire, des parkings avec quelques voitures, des ruelles et des cours, un grand repère visible de loin, une curiosité cachée. Aucun enfant dans le jeu, donc pas d'aire de jeux. Aucune marque ni lieu réel.

## Règles de travail
- Tu écris seulement ton fichier de `src/data/quartiers/` et ton fichier de recettes. Tes captures vont dans `docs/art/grande-carte/vague4/<quartier>/`.
- Huit agents travaillent en même temps. **Passe toujours par la file d'attente** :
  `python3 /private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py blender node tools/blender/quartier.mjs <quartier>`
  et `python3 /private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py photo node tools/blender/planche-jeu.mjs …`
- Brouillons et essais dans un dossier temporaire à ton nom : `/private/tmp/claude-501/s/305275674002/scratchpad/q-<quartier>/`. N'écris jamais dans celui d'un autre, n'efface rien que tu n'as pas créé.
- Pas de `--fusion`, pas de `npm install`, pas de `npm run check`, pas de commit. Ports 5173, 5183, 5191 et 5194 : n'y touche pas.
- Commence petit : deux modèles, une rue, une capture regardée. Corrige le style, puis fais le reste.
- Si un point échoue deux fois, simplifie et dis-le.

## Fini quand
- `node tools/check-quarter.mjs <quartier>` dit `LE QUARTIER TIENT`, budget respecté, plus aucun volume gris.
- Trois captures regardées par toi : `jour.jpg` (large), `nuit.jpg` (la même, à 22 h sous la pluie), `rue.jpg` (de près, à hauteur de jeu).
- Rapport de 10 lignes au plus : modèles et poids, part de sol bâti, repère, curiosité, ce qui manque, demandes. N'écris « fait » que pour ce que tu as vu.
