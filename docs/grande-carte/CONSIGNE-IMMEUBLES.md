# Consigne commune : le premier immeuble (vague 5, étape 1)

**But, vu par Baptiste** : j'entre dans un bel immeuble, je lis les noms, je prends l'ascenseur, je choisis mon étage, je me promène, je cambriole un appartement au quatrième, un voisin m'entend, la police arrive par le hall, et je fuis par l'escalier ou l'échelle de secours. Ma partie se charge sans perte.

À lire : `CLAUDE.md`, puis `docs/grande-carte/ETAT-IMMEUBLES.md` en entier (contrat, ta ligne du tableau 5, et la section 6, les pièges). Contexte : `docs/GDD-GRANDE-CARTE.md` section 6.

## Où on en est
- L'étape 0 est faite. Fonctions exportées par `src/core/world/index.ts` : `homeById`, `homeDef`, `flatsOf`, `homeState` (lire), `marksOf` (écrire), `inHome`, `fromHome`, `toHome`, `towerDoor`, `holdDoor(ctx, towerId)`, `passageOf(tower, plan, by)`, `startTrip(ctx, unit, to, by, why)`.
- `startTrip` rend faux si l'unité est à terre, chargée, en voiture, déjà en route ou loin du passage : la mener d'abord au passage.
- Quand le joueur change d'étage, policiers et ennemis valides passent dans `homes.trips` avec `from === to`, hors de `mission.units`. `dev-ia` les lit là. Les corps restent dans `mission.units` avec leur `level`.
- Nombres dans `src/data/homes.json`, bloc `tower` : la nuit va de 20 h à 7 h, `perNoise` vaut 0,3. Ces valeurs remplacent celles du contrat.
- `node tools/check-immeuble.mjs [--plan]` joue hall, 4e, échelle et cour. Premier immeuble : `corniche_bloc_immeuble_1`, portes `1/b`, `2/b`, `3/a`, `4/b`.

## Précisions
- Garde du hall : `min(hallKeep, moitié du groupe)`, sinon une patrouille de deux ne monte jamais.
- Bruit entre voisins : il ne compte que si son rayon atteint le logement voisin à travers le mur ou le plancher. Ignorer `pas` et `ascenseur`.
- Une fouille discrète ne doit pas faire appeler la police à elle seule.

## Règles
- Tu n'écris que dans tes dossiers. Un besoin ailleurs va dans ton rapport. Onze agents travaillent en même temps : n'enregistre jamais un fichier qui casse le jeu, et si `tsc` échoue hors de tes dossiers, attends une minute puis relance.
- `src/core` reste pur et déterministe, hasard par `rng.ts`, nombres dans `src/data`. Sauvegarde version 7 : tout champ nouveau est facultatif.
- Tout reste abstrait : épreuves de jeu, aucune technique réelle. Aucun enfant.
- Textes du jeu en français simple et court.
- Contrôle à la fin, en parallèle : `npx tsc --noEmit`, `check-stability`, `check-immeuble`, plus celui de ta ligne. Essais d'une minute au plus. Pas de `npm run check`, aucun commit, aucun `npm install`.
- Photos seulement par `python3 /private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py photo <commande>`, 6 vues au plus. Ne touche pas aux ports 5173, 5183, 5191, 5194.
- Temporaires dans `/private/tmp/claude-501/s/305275674002/scratchpad/<ton-nom>5`.
- Rapport en 8 lignes au plus : fait, vérifié comment, manquant, demandes aux autres. Ne dis « fait » que pour ce que tu as vérifié.
