# Carnet de route

À relire en premier si la conversation est résumée, coupée ou relancée. Ensuite, lire seulement la partie en cours du document concerné.

## Ordre des chantiers
1. **Réparations** (branche `reparations`) : vague 4, la longue partie, puis bilan.
2. **Grande ville** : `docs/PROMPT-GRANDE-CARTE.md`, vagues 1 à 7 (branche `grande-carte`).
3. **Une vraie vie** : `docs/PROMPT-SUITE.md`, vagues 1 à 11 (branche `suite`).

## Consigne de Baptiste, 27 décembre 2026
« Je ne serai pas devant mon mac donc tu te démerde de A a Z, et tu vas jusqu'au bout meme si y'a des endroits ou l'on te demande d'attendre ma validation ok ? »

- Aucun arrêt pour essai ou accord, y compris le choix de la conduite et des caméras de la grande ville : choisir, noter ici et dans `docs/DECISIONS.md`, laisser les autres choix dans le menu, continuer.
- Toujours valable : aucun déploiement, un commit par vague, agents en Opus 5.6, `npm run check` une fois par vague, ne jamais dire « fait » sans l'avoir vu marcher.
- S'arrêter seulement si `npm run check` échoue après deux réparations, si une sauvegarde serait perdue, ou s'il y a du travail non enregistré inconnu.
- Ce qu'il doit essayer va dans `docs/A-ESSAYER.md`.

## État
| Chantier | Vague | État |
|---|---|---|
| Réparations | 1 à 3 | Commitées (`fd9ee0c`, `4f57fae`, `e66fd92`) |
| Réparations | 4, longue partie | Le robot cherche, rien n'est encore réparé |
| Grande ville | étape 0 | À faire après la vague 4 |
| Une vraie vie | étape 0 | À faire après la grande ville |

## Prochaine action
Recevoir le rapport du robot de la longue partie, faire réparer les bugs, y ajouter : le numéro proposé avant « Vider la caisse » à l'épicerie, et la réserve (choix ci-dessous). Puis bilan, commit, tag, grande ville.

## Choix faits à la place de Baptiste
- **A10, la réserve** : elle est à la planque de départ, que la police peut fouiller même s'il a d'autres biens. La partie E de « Une vraie vie » reprendra ce sujet.
- **B31** : une voiture de police peut encore renverser le joueur qui vient de tirer.
