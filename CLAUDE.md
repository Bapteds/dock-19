# Dock 19 (ancien titre : Clan)

Jeu web solo de gestion et de combats de rue en temps réel, vue isométrique, univers mafia.
La référence de conception est `docs/GDD.md`, complété par `docs/V2.md`, `docs/GDD-V3.md`, `docs/GDD-V4.md` puis `docs/GDD-TELEPHONE.md`, le plus récent prime. Les contrats entre modules sont dans `src/core/types.ts`.

Carnet de route des chantiers en cours : `docs/SUITE.md`, à relire en premier après une coupure.
Après la grande carte : lire `docs/PROMPT-SUITE.md` et l'exécuter en entier, sans attendre de relance.

## Commandes
- Dev : `npm run dev` (http://localhost:5173)
- Vérification unique : `npm run check` (tsc + build + smoke)
- Assets : `npm run assets` (tous les scripts Blender, puis compression)
- Un seul asset : `npm run asset -- tools/blender/<dossier>/<script>.py`
- Déploiement : `scripts/deploy.sh`, uniquement quand Baptiste le demande

## Décisions techniques
- Vite, TypeScript strict, Three.js avec `WebGLRenderer`, Preact pour l'interface. Pas de moteur physique.
- `src/core` est la simulation pure : aucun import de Three.js, du DOM ou de Preact. Elle devra tourner côté serveur plus tard.
- La simulation avance à pas fixe de 20 Hz. L'affichage interpole.
- Entrées de la simulation : des `Command`. Sorties : des `GameEvent` et l'état en lecture seule.
- Tout l'aléatoire passe par le RNG à graine de `src/core/rng.ts`. Jamais `Math.random()` dans `src/core`.
- Tous les nombres d'équilibrage sont dans `src/data/*.json`, jamais en dur.
- Les sauvegardes passent par l'interface `SaveStore`, avec un numéro de version.

## Assets
- 1 unité = 1 mètre, origine au sol et au centre, avant du modèle vers -Y dans Blender (+Z dans Three.js).
- Un seul matériau partagé et une seule texture palette, plus un matériau émissif pour les néons. Exception : les personnages ont leurs couleurs dans les sommets.
- Budgets en triangles : bâtiment 3 000, véhicule 2 000, personnage 8 000, arme 600, accessoire 400.
- Sources générées par script dans `tools/blender/`, bruts dans `assets-raw/`, finaux dans `public/models/`.
- Identifiants et dimensions : `docs/ASSETS.md`, à respecter exactement.
- Chaque asset est déclaré dans `public/models/manifest.json`.
- Blender tourne sans fenêtre : `/Applications/Blender.app/Contents/MacOS/Blender -b -P script.py`.
  Le MCP Blender pilote une seule fenêtre : un seul agent à la fois peut s'en servir, pour des retouches.

## Performance (MacBook Air M2)
- 60 images par seconde, moins de 200 draw calls, premier chargement sous 20 Mo.
- `InstancedMesh` pour tout objet répété, fusion des décors fixes.
- 6 lumières dynamiques maximum, une seule avec ombres. Les néons sont émissifs.

## Travail à plusieurs agents
- Chaque agent n'écrit que dans ses dossiers, listés dans `.claude/agents/`. Besoin d'un changement ailleurs : le signaler dans le rapport final, ne pas le faire.
- `src/core/types.ts`, `package.json` et la config appartiennent à `architecte`. Aucun autre agent ne lance `npm install`.
- Seule la session principale fait des commits, à la fin de chaque vague.
- Rapport final d'un agent : 10 lignes maximum (fait, manquant, demandes aux autres).

## Tests
Priorité à la vitesse :
- Pas de tests unitaires, pas de TDD, pas de revue de code systématique.
- Pendant une vague, un agent vérifie seulement les erreurs TypeScript de ses propres dossiers, une fois, à la fin.
- `npm run check` est lancé une fois par vague, par `integrateur`.
- Le seul test automatique est `scripts/smoke.mjs` : la page charge, aucune erreur console, une capture d'écran.
