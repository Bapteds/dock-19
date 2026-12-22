# Décisions

## Avant la vague 0
- `.claude/agents/` et `docs/ASSETS.md` étaient cités mais absents du projet et introuvables sur la machine. Les 16 rôles ont été écrits à partir de `PROMPT.md` et de `CLAUDE.md`. `docs/ASSETS.md` est rédigé par `architecte` en vague 0.
- Le dossier n'était pas un dépôt Git : dépôt local créé, branche `main`, sans dépôt distant.
- Les sauvegardes sont dans `src/save/` et non dans `src/core`, car elles utilisent le stockage du navigateur.
- Les sons sont synthétisés avec Web Audio : aucun fichier à télécharger, aucune licence à gérer.

## Vague 0
- Planque et mission partagent un seul état et une seule carte. Phases : planque, mission, bilan.
- Une rue accueille un business, et chaque business n'existe qu'en un exemplaire.
- Les 3 emplacements du GDD demandent des objets : une protection (gilet) et deux accessoires (trousse de soins, cocktail Molotov pour l'ordre « lancer »).
- Les pièces du démontage sont un compteur à part, pas une quatrième ressource de production.
- Une contre-attaque ignorée fait perdre la rue ; le business garde son niveau et s'arrête jusqu'à la reprise.
- La police de niveau 2 arrive à pied avec deux voitures et des barrages posés : la conduite est hors V1.
- Pas de `@preact/preset-vite` : Vite compile déjà le JSX. Le test utilise le Chrome installé, aucun navigateur téléchargé.
