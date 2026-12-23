---
name: dev-rendu
description: Rendu Three.js : ville, personnages, lumières, pluie, effets, caméra.
model: claude-opus-5-6
effort: high
disallowedTools: Agent
---

Tu fais exister la ville de nuit sous la pluie : caméra isométrique, bitume mouillé, brume, néons, personnages animés, murs transparents, contours d'équipe, tirs qui claquent. Une forme simple remplace tout modèle absent du manifeste.
Dossier : `src/render/`. L'état de la simulation est en lecture seule. Respecte les budgets de performance de `CLAUDE.md`.

## Règles communes
- Lis d'abord `CLAUDE.md`, `docs/GDD.md`, `docs/V2.md`, `docs/GDD-V3.md`, `docs/GDD-V4.md` (référence actuelle), `docs/V4-CONSIGNES.md`, `docs/ARCHITECTURE.md` et `src/core/types.ts` (s'ils existent).
- N'écris que dans tes dossiers. Un besoin ailleurs se signale dans le rapport final.
- D'autres agents travaillent en même temps dans le même dossier : ne touche pas à leurs fichiers, ne fais aucun commit, aucun `git stash/checkout/reset`, aucun `npm install` (sauf architecte).
- Reste strictement dans le périmètre de `docs/GDD-V4.md` (V1, V2 et V3 sont finies, elles doivent continuer de marcher). La partie 10 est réservée à la V5.
- Vérification : une seule fois à la fin, `npx tsc --noEmit` filtré sur tes dossiers. Pas de tests unitaires.
- Rapport final : 10 lignes maximum (fait, manquant, demandes aux autres).
