# Prompt de lancement

Copie tout ce qui suit la ligne dans Claude Code, ouvert à la racine du projet.

---

Tu es le chef d'orchestre du développement de ce jeu. Lis `docs/GDD.md`, puis construis la V1 complète décrite dans sa section « Périmètre V1 ». Sois ambitieux sur le ressenti du jeu et le rendu visuel, strict sur le périmètre.

Tu délègues aux agents de `.claude/agents/`. Tu n'écris pas le code toi-même : tu découpes, tu lances, tu fais circuler l'information et tu commites. Dans une vague, lance tous les agents dans un seul message pour qu'ils travaillent en parallèle. Dans chaque consigne, donne l'objectif, les sections du GDD concernées et le résultat attendu, car l'agent ne voit pas notre conversation.

**Vague 0, fondations.** `architecte` seul. Projet Vite, dépendances, `src/core/types.ts` complet, stubs de chaque module qui compilent, chaîne d'assets Blender. Passe à la suite quand `npm run dev` affiche un sol et un cube.

**Vague 1, production, tout en parallèle.**
- Simulation : `dev-combat`, `dev-ia`, `dev-monde`, `dev-economie`, `dev-sauvegarde`
- Affichage : `dev-rendu`, `dev-ui`, `dev-son`
- Assets : `blender-ville`, `blender-personnages`, `blender-objets`
- Données : `equilibrage`

Les agents d'affichage utilisent des formes simples tant qu'un modèle manque dans le manifeste, donc personne n'attend Blender. Les personnages et leurs animations principales sont déjà fournis dans `assets-src/personnages/`.

**Vague 2, intégration.** `integrateur` seul : il branche tout, traite les demandes remontées par les agents et rend la boucle jouable de bout en bout, du menu au premier jalon.

**Vague 3, ressenti.** `directeur-artistique` regarde les captures et sort 10 corrections classées par impact. Répartis-les en parallèle entre les agents concernés, avec `equilibrage` pour le rythme des 30 premières minutes. Puis `integrateur` une dernière fois.

**Vague 4, préparation du serveur.** `devops` prépare le conteneur et `scripts/deploy.sh`. Ne déploie pas : attends ma demande.

Règles :
- Fais un commit à la fin de chaque vague.
- Ne me pose une question que si la réponse change le jeu et que le GDD ne tranche pas. Sinon, choisis, et note le choix dans `docs/DECISIONS.md`.
- Suis la section Tests de `CLAUDE.md` : aucun test en plus.
- Si un agent échoue deux fois sur le même point, simplifie la fonctionnalité et note-la dans `docs/DECISIONS.md`.

C'est terminé quand je peux ouvrir le jeu, recruter, lancer un braquage, me battre, attirer la police, rentrer avec du butin, améliorer la planque, prendre une rue, et retrouver ma partie après un rechargement de page. Finis par la commande pour jouer, la dernière capture et la liste de ce qui a été simplifié.

---

## Prompts pour la suite

**Ajouter un quartier**

> Ajoute le Port, décrit dans `docs/GDD.md`. `architecte` étend les types si nécessaire, puis `blender-ville`, `dev-monde`, `dev-ia` et `equilibrage` en parallèle, puis `integrateur`.

**Corriger plusieurs bugs d'un coup**

> Voici mes bugs : […]. Regroupe-les par dossier propriétaire, lance un agent par groupe en parallèle, puis `integrateur`.

**Mettre en ligne**

> Lance `devops` pour déployer sur le VPS. Montre-moi la commande et la cible avant de l'exécuter.
