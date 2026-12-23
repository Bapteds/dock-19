# V4 : consignes

Règles du jeu : `docs/GDD-V4.md`. Décisions : `docs/DECISIONS.md`, « V4 ». Types : toujours importés depuis `src/core/types.ts`.

## Règles communes
- Le code existant fait foi. V1, V2 et V3 doivent continuer de marcher, et une partie V3 se charge sans perte.
- `src/core` : pur, déterministe, 20 Hz, aléatoire par `rng.ts`, nombres dans `src/data/*.json`, jamais en dur. L'interface n'agit que par des `Command`.
- Un stub répond `null`, `false`, `0` ou une liste vide : l'appeler sans attendre. Ne pas changer une signature exportée.
- La carte et l'interface n'affichent que ce que le joueur ou ses hommes savent.
- Violence sobre : ni gore, ni torture, aucun enfant. Enquête, crochetage, blanchiment : choix de jeu abstraits, sans technique réelle.
- Budgets : 60 images/s sur MacBook Air M2, moins de 200 draw calls, premier chargement sous 20 Mo, 4 ms par pas de simulation, sauvegarde sous 3 Mo.
- N'écrire que dans ses dossiers. Aucun commit, `git stash`, `checkout` ou `reset`. Seul `architecte` lance `npm install`.
- Fichiers temporaires dans `/private/tmp/claude-501/s/305275674002/scratchpad/<nom de l'agent>/`. Pour un essai dans Chrome : un port libre vérifié et son propre profil. Ne jamais toucher aux serveurs des ports 5173, 5183, 5191 et 5194, ni aux processus d'un autre projet.
- N'arrêter que les processus qu'on a lancés. Ne rien supprimer qu'on n'a pas créé.
- Vérification : une fois, à la fin, `npx tsc --noEmit` filtré sur ses dossiers. `npm run check` est réservé à `integrateur` (et à `architecte` en vague 1).
- Rapport final : 10 lignes maximum (fait, manquant, demandes aux autres). Dire franchement ce qui n'a pas été vérifié.

## Dossiers qui changent
Les autres restent ceux de `docs/V3-CONSIGNES.md`, « Dossiers ».

| Agent | Dossiers |
|---|---|
| dev-carte | `src/ui/map/`, `src/core/nav/` |
| dev-ui | `src/ui/` sauf `src/ui/map/` |
| dev-enquete | `src/core/crime/` |
| dev-contrats | `src/core/contracts/` |

## Inventaire de la carte de la V3
1. Un seul fichier, `src/ui/map.tsx` (603 lignes), dessine la mini-carte et la grande carte sur un canvas, 20 fois par seconde.
2. Fond tiré des données (`MapDef` : `ground`, `roads.lanes`, `water`, `buildings`) à 5 px par mètre, mis en cache une fois. À garder : la carte est déjà générée, pas dessinée à la main.
3. Repères refaits à chaque dessin (`blips`) : lieux, services, biens, événements, missions à distance, voitures, ennemis vus (effacés en 3 s), police vue, équipe.
4. **On s'y perd d'abord à cause de l'orientation** : nord fixe en haut, alors que la caméra est isométrique et tourne par quarts de tour. « Haut » à l'écran n'est jamais « haut » sur la carte. Aucun N.
5. **Le joueur est un rond vert**, comme ses hommes et presque de la même taille, sans direction du regard. Groupé avec eux, il disparaît dans un rond chiffré. La planque est verte aussi.
6. La mini-carte est ronde, environ 130 px, en bas à droite, 84 m de large, sans nom de rue ni de quartier, sans distance au bord, même zoom en voiture. Près du bord de la ville, le joueur n'y est plus au centre.
7. La grande carte montre toujours toute la ville : ni zoom, ni déplacement, ni recentrage, ni recherche, ni filtre. Au survol, un simple nom.
8. Seules les 9 rues à prendre ont un nom ; avenues et transversales n'en ont pas. L'accent doré sert aux services, aux biens et aux événements à la fois.
9. Toutes les rues ennemies ont la même teinte orange, seul un petit emblème distingue les gangs. Seule une rue disputée est rayée.
10. Aucun itinéraire : le clic droit fait marcher l'équipe (`moveTo`). Dans un bâtiment, aucun plan. Tout est visible dès le début, rien n'est à découvrir.
