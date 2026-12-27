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
- « montre des screens de temps en temps stp » : lui envoyer 2 à 4 captures à chaque vague ou étape visible (il suit à distance).
- Ce qu'il doit essayer va dans `docs/A-ESSAYER.md`.

## État
| Chantier | Vague | État |
|---|---|---|
| Réparations | 1 à 3 | Commitées (`fd9ee0c`, `4f57fae`, `e66fd92`) |
| Réparations | 4, longue partie | Finie et commitée ; tag `reparations-finies` |
| Grande ville | étape 0 | Trois états des lieux prêts dans `docs/grande-carte/` ; restent les mesures de départ, la copie de sauvegarde, le tag et la branche |
| Grande ville | étape 0 bis | À faire avant la vague 1 : figer portes, fenêtres, adresses et identifiants |
| Une vraie vie | étape 0 | À faire après la grande ville |

## Prochaine action
1. Recevoir le contrôle final des réparations (`integrateur`), commiter, faire le bilan, régénérer l'encyclopédie HTML et PDF.
2. Finir l'étape 0 de la grande ville : mesures de départ, copie de sauvegarde, tag `avant-grande-carte`, branche `grande-carte`, `docs/GDD-GRANDE-CARTE.md`.
3. Étape 0 bis, avant de toucher aux rues : figer les identités (ETAT-FONDATIONS, sections 0 et 4) et créer `tools/check-stability.mjs`. Scripts à reprendre : `docs/grande-carte/outils/`.
4. Vague 1 : conduite et rues libres.

## Choix faits à la place de Baptiste
- **A10, la réserve** : elle est à la planque de départ, que la police peut fouiller même s'il a d'autres biens. La partie E de « Une vraie vie » reprendra ce sujet.
- **B31** : une voiture de police peut encore renverser le joueur qui vient de tirer.
- **Vieux messages du téléphone** : on n'en supprime aucun. Le format abrégé suffit (environ 1,8 Mo au pire, calculé).
- **Façades** : un bâtiment peut reculer, jamais rétrécir, sinon son intérieur changerait. S'il manque de la place, la rue reste plus étroite ou passe en sens unique.
- **Anciens habitants** : ils peuvent gagner un proche ou un collègue dans les nouveaux quartiers, jamais en perdre.
- **Largeur des rues de l'ancienne ville** (détails : `docs/grande-carte/ETAT-RUES.md`, section 2.3) :
  - Vague 1, sans bouger un bâtiment : chaussée vidée, trottoirs à 2 m. Petites rues à double sens, 10 m de chaussée, sans stationnement.
  - Avenue Centrale : 2 voies de 5 m et une voie centrale de 4 m, au lieu de 4 voies. **Plus étroit que demandé** : pas de place derrière les immeubles.
  - Grande Avenue : 4 voies de 4 m et un terre-plein de 2 m, au lieu de voies de 5 m. **Plus étroit que demandé** : deux hangars bloquent.
  - Boulevard Lumière : 14 m de chaussée d'abord, puis 4 voies.
  - Quand la carte acceptera les positions négatives (vague 2), avant la vague 3 : la Banlieue recule de 1 à 3 m vers le nord, planque comprise, pour avoir 15 m entre façades ; le nord du boulevard Lumière recule de 6 m au moins. Avenue des Tours, Docks et Casino : 1 m à trouver au même moment. Adresses et identifiants ne changent pas, les positions sauvegardées suivent.
- **Zones à prendre** : étendues aux trottoirs et aux cours, où vont les abris. Même nombre d'abris à 6 m (tableau, section 4) et taux de réussite à moins de 10 points d'écart. Mesurer ces taux avant de toucher aux rues.
- **Voitures garées** : rangées dans des bandes, des cours et des parkings hors chaussée. En garder au moins 70 sur 91 à voler.
- **Objets du décor** : jamais retirés ni insérés au milieu d'une liste, seulement déplacés, car leurs numéros sont sauvegardés.
