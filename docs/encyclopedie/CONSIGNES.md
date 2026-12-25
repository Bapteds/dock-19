# Encyclopédie de Clan : consignes de rédaction

Baptiste, le créateur du jeu, veut « un truc complet de toutes les mécaniques et features du jeu vraiment détaillé, même si ça fait 1000 pages ». Il ne code pas. Il veut tout comprendre : ce qui existe, comment ça marche, avec quels chiffres, et ce qui se passe dans chaque cas.

## La source
- **Le code fait foi** : `src/core`, `src/data/*.json`, `src/ui`, `src/app`, `src/render`. Lis réellement les fichiers de ton domaine, en entier. Les documents de conception (`docs/GDD*.md`) disent parfois l'intention, pas la réalité : si le code diffère, écris ce que fait le code et signale l'écart.
- Point de départ, à approfondir et à vérifier, pas à recopier : `docs/RAPPORT.md`, `docs/GUIDE.md` (partie 5.9 du rapport : la police), `docs/BUGS.md`, `docs/DECISIONS.md`. Si tu y trouves une erreur, corrige-la dans ton volume et liste-la dans ton rapport.
- N'invente rien. Ce que tu ne peux pas vérifier : « non vérifié ». Pas de supposition présentée comme un fait.

## Pour chaque mécanique
1. **À quoi ça sert**, en une ou deux phrases.
2. **Comment on s'en sert** : où, quelle touche, quelles conditions.
3. **Comment ça marche, étape par étape**, dans l'ordre où le joueur le vit.
4. **Tous les chiffres** : tableaux complets (chaque arme, chaque ennemi, chaque bien, chaque jalon...). Donne les formules en mots simples, avec un exemple calculé.
5. **Tous les cas** : ce qui la bloque, ce qui la fait échouer, ce qui la modifie (nuit, météo, compétences, réputation...).
6. **Ce que voit et entend le joueur** : icônes, messages, repères.
7. **Liens** avec les autres systèmes, avec le nom du volume.
8. **Conseils** pour bien jouer, s'ils découlent des chiffres.
9. **Limites et défauts connus** de cette mécanique.

## L'écriture
- Français simple et direct, tutoiement du joueur, phrases courtes. Aucun jargon de programmeur, aucun nom de fichier, de fonction ou de clé dans le texte. Durées en temps réel, avec l'équivalent en jeu si utile (un jour de jeu = 24 minutes réelles).
- Contenu sobre et abstrait : des règles de jeu, jamais d'explication de techniques réelles.
- Titres : `# Volume N : titre`, puis `##` pour les chapitres et `###` pour les sections. Un sommaire en tête. Tableaux de 5 colonnes au plus, sinon coupés en plusieurs.
- Pas de remplissage ni de répétition : la longueur vient du détail. Renvoie aux autres volumes au lieu de recopier.
- Rédige par morceaux dans ton fichier, chapitre par chapitre.

## Les volumes
| N | Fichier | Contenu |
|---|---|---|
| 1 | `01-joueur-combat.md` | Ton personnage, commandes, déplacement, visée, combat, armes, équipement, blessures, stress, tenues, sac, hôpital, équipe qui suit, ordres en pause, butin et raretés, bonus |
| 2 | `02-ville-rues-gangs.md` | Carte de la ville, 3 quartiers, 9 rues, prise et défense, gangs et leur intelligence, tous les ennemis et chefs, missions du menu, relais, gros coups, événements de rue, guerre des gangs, mini-carte, grande carte, itinéraires |
| 3 | `03-habitants-maisons.md` | Les 400 habitants, journées, caractères, perception, réactions, menace, souvenirs, rumeurs, foule, réputation ; cambriolage complet, pièces, meubles, alarmes, tous les objets volables |
| 4 | `04-police-justice.md` | Recherche, niveaux, patrouilles, poursuites, fouille de zone, témoins, scènes de crime, découverte d'un corps, secours, traces, dossiers, inspecteurs, mandat, arrestation, procès, prison |
| 5 | `05-equipe-argent.md` | Hommes, recrutement, traits, paie, loyauté, planque, business, missions à distance, racket, argent sale et propre, blanchiment, soupçon, receleurs, boutique, production hors ligne |
| 6 | `06-biens-contrats.md` | Les 20 biens, usages, rénovation, locataires, agence, squats, voitures à vendre et garage ; contrats (les 12, en détail), commanditaires, vengeances, 55 jalons, prestige et 15 améliorations |
| 7 | `07-telephone.md` | L'appareil, toutes les applications, contacts, appels, messages, venues, six amis et leurs histoires, marché, photo, 15 événements, écoute, traçage, jetable, téléphone d'une victime |
| 8 | `08-monde-interface.md` | Voitures, conduite, circulation, jour et nuit, météo, journal et radio, sons, caméra, décor et lumières, chaque écran et menu, réglages, aide, sauvegarde, performances |

## Limites
- Écris seulement ton fichier de `docs/encyclopedie/`. Aucun changement de code ni de données : d'autres agents corrigent le jeu en ce moment.
- Corrections en cours, à décrire dans leur état au moment où tu écris et à signaler dans ton rapport : vol de voiture dans les enquêtes, premier braquage de l'épicerie, voiture de police qui renverse le joueur, visiteurs qui traversent les rues des gangs, conseils du début, étiquettes pendant une menace, visuel du téléphone.
- Pas de commit, de build, de serveur, de npm install ni de `npm run check`.
- Avant de finir, relis tes chiffres contre les données : un script temporaire qui compare tes tableaux aux fichiers est bienvenu, dans `/private/tmp/claude-501/s/305275674002/scratchpad/encyclopedie/`.
