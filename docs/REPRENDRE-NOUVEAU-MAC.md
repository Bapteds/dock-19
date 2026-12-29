# Reprendre Dock 19 sur un nouveau Mac

Écrit le 29 décembre 2026. Suis les étapes dans l'ordre. Le projet est aussi sur ton GitHub, en privé : https://github.com/Bapteds/dock-19. **Ne vide quand même pas l'ancien Mac avant d'avoir fini l'étape 5 :** ta partie, elle, n'est pas sur GitHub.

## 1. Sur l'ancien Mac : sortir ta partie

Ta partie est dans le navigateur, pas dans le dossier du projet.

1. Lance le jeu (`npm run dev`) et ouvre http://localhost:5173 dans le navigateur où tu joues d'habitude.
2. Ouvre la console : `Cmd + Option + J` dans Chrome. Si Chrome refuse le collage, tape `allow pasting`.
3. Colle ceci, puis Entrée. Un fichier `dock19-ma-partie.json` se télécharge.

```js
(() => { const p = {}; for (const k of Object.keys(localStorage)) if (/^clan/i.test(k)) p[k] = localStorage.getItem(k); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(p)])); a.download = 'dock19-ma-partie.json'; a.click(); return Object.keys(p).length + ' éléments'; })()
```

S'il répond « 0 éléments », tu n'es pas dans le bon navigateur, ou pas à la bonne adresse. Les copies de sécurité automatiques du jeu ne sont pas dans ce fichier.

## 2. Copier les fichiers

**Le plus simple : l'Assistant migration d'Apple.** Il reprend tout : projet, Claude Code, outils et navigateur. Garde le même nom d'utilisateur, `baptiste`. Fais quand même l'étape 1, par sécurité.

**Par GitHub**, sans copier le dossier du projet (outil `gh`, à installer, puis `gh auth login`) :

```sh
cd ~/Desktop
gh repo clone Bapteds/dock-19 game-solo
```

Il reste alors à copier `dock19-ma-partie.json` et, si tu veux, tes fiches Claude (tableau ci-dessous).

**À la main** (disque externe ou AirDrop) :

| À copier | Pourquoi | Obligatoire |
|---|---|---|
| `~/Desktop/game-solo` en entier, au même endroit | Le jeu et tout son historique (`.git`, dossier caché) | Oui |
| `dock19-ma-partie.json` | Ta partie | Oui |
| `~/.claude/skills` et `~/.claude/CLAUDE.md` | Tes fiches Instagram, Reels et autres | Conseillé |
| `~/.claude/projects/-Users-baptiste-Desktop-game-solo` (5 Go) | Seulement pour rouvrir cette conversation | Non |

`node_modules` et `dist` (environ 190 Mo) n'ont pas besoin de suivre, ils se refabriquent. Ne mets pas `~/.claude.json` ni les fichiers `.env` dans un partage en ligne : ils peuvent contenir des accès.

## 3. Installer les outils

| Outil | Version de l'ancien Mac | Sert à |
|---|---|---|
| Node.js | 24.21.0 | Lancer le jeu |
| Google Chrome | récente | Contrôles et photos |
| Claude Code | 2.1.358 | Continuer le travail |
| Blender, dans Applications | 5.3.0 | Fabriquer les modèles 3D |
| Python 3 | 3.15.2 | File d'attente des contrôles |
| Git | celui d'Apple : `xcode-select --install` | Historique |

Après une copie à la main, reconnecte-toi à Claude Code, et à GitHub si tu t'en sers. Windsor et Tripo sont à rajouter ; Windsor n'était pas encore connecté.

## 4. Vérifier

```sh
cd ~/Desktop/game-solo
git status
git log -1 --oneline
npm ci
npm run check
npm run dev
```

- `git status` doit dire « On branch grande-carte » et « nothing to commit ».
- `npm run check` doit finir par « Smoke : OK ».
- Le jeu est sur http://localhost:5173.

## 5. Remettre ta partie

Sur le nouveau Mac, à la même adresse, **http://localhost:5173**, reste sur le menu. Colle ceci dans la console, puis choisis `dock19-ma-partie.json`. La page se recharge et ta partie est là. Une partie déjà commencée sur le nouveau Mac serait remplacée.

```js
(() => { const i = document.createElement('input'); i.type = 'file'; i.onchange = async () => { const p = JSON.parse(await i.files[0].text()); for (const k in p) localStorage.setItem(k, p[k]); location.reload(); }; i.click(); })()
```

## 6. Relancer Claude

Ouvre Claude Code dans `~/Desktop/game-solo` et envoie :

> Lis docs/REPRENDRE-NOUVEAU-MAC.md et docs/SUITE.md, puis reprends la vague 7 de la grande carte. Ensuite, exécute docs/PROMPT-SUITE.md en entier. Mêmes règles qu'avant : autonomie complète, aucun déploiement, rien de publié sans mon accord, montre-moi des captures.

Une nouvelle conversation suffit : l'état du projet est dans les documents. Pour rouvrir l'ancienne, si tu as copié son dossier : `claude --resume 0547925a-8551-43c8-a3fb-50ca8412efc1`.

---

# Pour Claude : où en est le travail

**Fini et enregistré :** réparations, puis grande carte, vagues 1 à 6 (`a905cf9`). Le 29/12, avant ce commit, `npm run check`, `check-vie`, `check-save`, `check-maisons` et `check-immeuble` étaient verts.

**Vague 7 : lancée puis arrêtée aussitôt, à la demande de Baptiste. Aucun résultat, `src` n'a pas changé.** À relancer, trois agents dans un seul message :

1. **`equilibrage`** : des robots jouent 20 jours de jeu sur 3 graines, sans rien débloquer ni soigner, par les seules commandes du joueur. Relever : voiture ou personnage figé, ville jamais libérée, attaque impossible à rejoindre, argent qui s'emballe, sauvegarde qui perd quelque chose, pire pas. Buts : premier départ vers 40 heures, aucune activité à plus de 25 % au-dessus des autres. Points connus : Gare 96 %, Conteneurs 87 % et Forges 81 % en défense ; banque ouverte dès le premier quartier ; train maigre en argent ; fuite au niveau suivi à 74,8 % contre 77,2 %.
   Ébauche jamais essayée : `tools/robots/`. Robot précédent : `docs/grande-carte/outils/essais-vague6/robots7/`.
2. **`directeur-artistique`** : rouler environ 10 minutes dans chaque quartier, de jour, de nuit et sous la pluie. 10 corrections dont 3 au moins sur la conduite, et une belle capture par quartier dans `docs/art/grande-carte/vague7/`.
3. **`dev-monde`** : pire pas à 7,8 ms à la Gare pour une limite de 8. Viser 5, sans changer aucun résultat.

Puis les corrections, `integrateur`, les volumes 2 et 8 de l'encyclopédie, `npm run check`, un commit. Ensuite `docs/PROMPT-SUITE.md` : étape 0, puis vagues 1 à 11, sur la branche `suite`.

**Façon de travailler**
- Chef d'orchestre : déléguer aux agents de `.claude/agents/`, en Opus, sans écrire le code du jeu soi-même. Les anciens agents ne sont plus joignables depuis une nouvelle conversation : en créer de nouveaux, avec une consigne complète.
- Un commit par vague, par la session principale seulement. Le dépôt GitHub `Bapteds/dock-19` est privé et doit le rester ; demander à Baptiste s'il veut un envoi à chaque vague.
- `equilibrage` est seul à écrire `src/data`, `architecte` les types.
- Gros contrôles par `python3 tools/tour.py controle <commande>` : deux à la fois, une photo à la fois. Ne pas changer ces réglages sans demander à Baptiste.
- Répondre en français simple et court. Quand Baptiste demande des valeurs, donner les valeurs et ne rien changer.
- Règles de jeu à garder : sans témoin qui a vu son visage, la police ne sait pas que c'est lui ; affichage petit et discret ; ville qui respire.
- Les essais rangés dans `docs/grande-carte/outils/` contiennent des chemins de l'ancien Mac : à adapter avant de s'en servir.

**En attente de Baptiste**
- Accord ou retouches sur les 3 posts Instagram (`docs/art/pub/POSTS.md`), création du compte, connexion à Windsor. Rien n'est publié.
- Ses essais : `docs/A-ESSAYER.md`. Les sons n'ont jamais été écoutés : `docs/art/v4/ECOUTE.md`.
