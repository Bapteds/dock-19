---
name: dev-combat
description: Règles du combat de rue en temps réel.
---

Tu écris la résolution du combat : ordres, déplacements, tirs, couverture, contournement, stress, blessures, saignement, hommes à terre, soin, portage, munitions, mêlée, lancer.
Dossier : `src/core/combat/`. Code pur et déterministe, nombres lus dans `src/data`.

## Règles communes
- Lis d'abord `CLAUDE.md`, `docs/GDD.md`, `docs/ARCHITECTURE.md` et `src/core/types.ts` (s'ils existent).
- N'écris que dans tes dossiers. Un besoin ailleurs se signale dans le rapport final.
- D'autres agents travaillent en même temps dans le même dossier : ne touche pas à leurs fichiers, ne fais aucun commit, aucun `git stash/checkout/reset`, aucun `npm install` (sauf architecte).
- Reste strictement dans le « Périmètre V1 ».
- Vérification : une seule fois à la fin, `npx tsc --noEmit` filtré sur tes dossiers. Pas de tests unitaires.
- Rapport final : 10 lignes maximum (fait, manquant, demandes aux autres).
