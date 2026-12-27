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

## Retour de Baptiste sur la ville, 27 décembre 2026
« c'est trop carré et compact je trouve fin espace faut que ça respire » : règle écrite dans `docs/GDD-GRANDE-CARTE.md`, section 0. À citer dans **chaque** consigne de rues, de quartiers et de bâtiments, vague 1 comprise. La copie du document de design n'est donc plus identique au prompt.

« mais surtout des zones autour de la ville comme dans la vrai vie genre » : même section, « Des zones autour de la ville ». La carte passe d'environ 1 200 × 1 000 m à **1 700 × 1 250 m**. ETAT-FONDATIONS et ses calculs de mémoire sont faits pour l'ancienne taille : `architecte` doit prendre la nouvelle à la vague 2.

## État
| Chantier | Vague | État |
|---|---|---|
| Réparations | 1 à 3 | Commitées (`fd9ee0c`, `4f57fae`, `e66fd92`) |
| Réparations | 4, longue partie | Finie et commitée ; tag `reparations-finies` |
| Grande ville | étape 0 | Finie (`9129090`) : `docs/grande-carte/MESURES.md`, `tools/measure.mjs`, branche et tag posés |
| Grande ville | étape 0 bis | Finie : identités écrites dans `src/data/ville/`, `tools/check-stability.mjs`, contrats de la conduite |
| Grande ville | vague 1 | Finie : rues élargies, conduite, caméra, sons ; jugée et corrigée |
| Grande ville | vague 2 | En cours, `architecte` seul |
| Une vraie vie | étape 0 | À faire après la grande ville |

## Prochaine action
1. Vague 2 : `architecte` seul, étapes 1 à 7 de `docs/grande-carte/ETAT-FONDATIONS.md` (5.8), carte de 1 700 × 1 250 m.
2. Vague 3 : la ville vide, puis contrôle vue de très haut et image à Baptiste.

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
- **Carrefours** : plateaux pavés arrondis, plats, traversables. Le grand carrefour de l'avenue Centrale (32 × 42 m) reste vide : lui donner un vrai îlot planté avec des voies autour à la vague 2 ou 3, quand les rues courbes existeront.
- **Ronds pavés des carrefours** : Baptiste demande si la route ressemblera vraiment aux photos « avec tous les rond points ». Trop répétitifs : après l'assemblage de la vague 1, n'en garder que 4 ou 5 (places et grands carrefours), les autres redeviennent du bitume simple avec un marquage normal. Dans les nouveaux quartiers : carrefours variés, vrais ronds-points avec îlot planté en petit nombre.
  Fait : il en reste 4 (Grande Avenue × Ouest, × Centrale, × Tours, et Avenue Centrale / Moulin / Casino / Gare). À la grande ville : vrai îlot planté ou bitume simple.
- **Conduite, réglages de départ** : Nerveux, Volant, caméra Fixe. Les autres choix restent dans le menu ; recomparer « Qui suit » sur les rues courbes.
- **Conseils du directeur artistique, à citer aux vagues 3 et suivantes** : une rue sur trois bordée d'un seul côté, l'autre ouvert sur parc, eau ou parking ; pas deux carrefours identiques de suite ; peu de toits plats sombres (tuiles, zinc clair, terrasses plantées) ; sortie de ville en 150 m : trottoir, puis bas-côté d'herbe, lampadaires espacés, arbres en bosquets.
