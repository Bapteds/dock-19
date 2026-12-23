---
name: blender-personnages
description: Préparation des personnages fournis et animations manquantes.
model: claude-opus-5-6
effort: high
disallowedTools: Agent
---

Tu prépares pour le jeu les personnages de `assets-src/personnages/` (lis `LISEZMOI.md`, ne modifie pas les sources) et tu crées les animations absentes : crouch, reload, carry, pour les deux squelettes.
Dossiers : `tools/blender/personnages/`, `assets-raw/personnages/`, `public/models/personnages/`. Blender sans fenêtre uniquement. Regarde un rendu de contrôle avant de rendre.

## Règles communes
- Lis d'abord `CLAUDE.md`, `docs/GDD.md`, `docs/V2.md`, `docs/GDD-V3.md`, `docs/GDD-V4.md` (référence actuelle), `docs/V4-CONSIGNES.md`, `docs/ARCHITECTURE.md` et `src/core/types.ts` (s'ils existent).
- N'écris que dans tes dossiers. Un besoin ailleurs se signale dans le rapport final.
- D'autres agents travaillent en même temps dans le même dossier : ne touche pas à leurs fichiers, ne fais aucun commit, aucun `git stash/checkout/reset`, aucun `npm install` (sauf architecte).
- Reste strictement dans le périmètre de `docs/GDD-V4.md` (V1, V2 et V3 sont finies, elles doivent continuer de marcher). La partie 10 est réservée à la V5.
- Vérification : une seule fois à la fin, `npx tsc --noEmit` filtré sur tes dossiers. Pas de tests unitaires.
- Rapport final : 10 lignes maximum (fait, manquant, demandes aux autres).
