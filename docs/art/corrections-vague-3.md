# Corrections de la vague 3

Classées par impact sur le plaisir de jeu, puis sur la beauté. Captures : `vague-2/` (intégrateur) et `vague-3-constats/` (cette revue).

**Conditions des essais.** Jeu lancé en développement, 1440 × 900. Pour aller vite, certaines scènes ont été préparées par `window.clan` : points de vie gonflés, armes données, hommes déplacés, jauge de police forcée. Elles valent pour l'image et le déroulé, pas pour l'équilibrage. Le son n'a pas été écouté : aucune correction ne le concerne, et ce n'est pas une validation.

| # | Correction | Agent | Effort |
|---|---|---|---|
| 1 | La caméra accompagne l'équipe | dev-rendu | moyen |
| 2 | Des repères au bord de l'écran | dev-ui | moyen |
| 3 | Une rue prise livre son butin | dev-monde | petit |
| 4 | Les murs découpés montrent les corps, sans liseré | dev-rendu | moyen |
| 5 | Les halos laissent lire l'enseigne et les camps | dev-rendu | petit |
| 6 | Un bilan qui dit la vérité | dev-ui | petit |
| 7 | Une planque habitée, avec les blessés au lit | dev-rendu | moyen |
| 8 | Étiquettes et butin lisibles en groupe | dev-ui | moyen |
| 9 | Poses d'arme longue et d'homme porté | blender-personnages | moyen |
| 10 | Brancher ces poses | dev-rendu | petit |

## 1. La caméra accompagne l'équipe
- **Constat** : la caméra se cale au départ puis ne bouge plus. À 0:29, l'homme 1 a traversé la rue, pris une balle et vidé la caisse ; l'écran montre toujours la zone de départ (`a-camera-restee-au-depart.jpg`). Le premier coup de feu a lieu hors champ (`b-premier-tir-hors-champ.jpg`, 12 images sans rien).
- **Résultat attendu** : au lancement, un aller-retour de 2 s environ montre l'objectif puis revient sur l'équipe ; toute action du joueur le coupe. Ensuite, la vue suit en douceur les hommes sélectionnés. Déplacer la caméra à la main arrête le suivi ; `focusOn` (double appui sur 1 à 6, double clic sur une fiche) le relance. Pas de suivi en pause, pas de saut quand la sélection change.
- **Agent** : dev-rendu. **Fichiers** : `src/render/camera.ts`, `src/render/index.ts`. **Effort** : moyen.

## 2. Des repères au bord de l'écran
- **Constat** : l'épicerie est à 60 m du départ. Rien n'indique la direction (`vague-2/4-depart.jpg`) : seul le texte « Entrer dans l'épicerie » en parle. Même vide quand la police arrive : « La police est là, 4 hommes », sans dire d'où. L'étiquette « Sortie » disparaît hors champ.
- **Résultat attendu** : une flèche au bord, avec icône et distance en mètres, pour l'objectif en cours (caisse, zone à tenir, puis sortie), pour un homme hors champ touché ou à terre, et pour l'arrivée de la police ou des renforts (quelques secondes). Couleur du camp, 4 flèches au plus, jamais sous les panneaux. Un clic amène la caméra. À l'écran, l'objectif porte une étiquette « Épicerie ».
- **Agent** : dev-ui. **Fichiers** : `src/ui/overlay.ts`, `src/ui/events.ts`, `src/ui/style.css`. **Effort** : moyen.
- **À vérifier** : `project` doit donner une position exploitable hors champ. Sinon, le demander à dev-rendu.

## 3. Une rue prise livre son butin
- **Constat** : la prise s'arrête net à 20 s. Dans l'essai, le gang est éliminé, le compteur est à 19/20, le butin à 0 $ ; la mission finit avec 6 conteneurs non ouverts, tous perdus (`c-butin-perdu.jpg`). Le joueur gagne et rate sa récompense sans le savoir.
- **Résultat attendu** : à la victoire d'une prise ou d'une défense, les caisses et les corps restants sont ramassés d'office et apparaissent au bilan. Fouiller pendant le combat garde son intérêt en cas de repli. Le braquage ne change pas.
- **Agent** : dev-monde. **Fichiers** : `src/core/world/missions.ts`. **Effort** : petit.
- **Fournit** : le gain moyen par prise va monter, à signaler à `equilibrage`.

## 4. Les murs découpés montrent les corps, sans liseré
- **Constat** : l'ouverture ne compte plus un homme dès qu'il est mort. Le toit se referme sur lui pendant sa chute (`d-toit-referme-sur-la-mort.jpg`) : le meilleur moment du combat est caché. Dans `vague-2/5-combat.jpg`, trois losanges de butin flottent sur un toit, corps invisibles. Le bord de la découpe est un trait bleu clair, pointillé, plus voyant que les hommes (`vague-2/5-combat.jpg`, `6-police.jpg`).
- **Résultat attendu** : l'ouverture reste au moins 3 s après une mort, et tant qu'un corps proche de l'équipe est à fouiller. Le bord devient un fondu sombre et court, sans trait clair ni grain visible. Il ne vibre pas quand deux ouvertures se rejoignent.
- **Agent** : dev-rendu. **Fichiers** : `src/render/index.ts` (masque), `src/render/shared.ts` (bord). **Effort** : moyen.

## 5. Les halos laissent lire l'enseigne et les camps
- **Constat** : « EPICERIE » se devine à peine sous son halo cyan (capture `vague-2/1-menu.jpg`), alors que c'est le premier objectif du jeu. Devant la vitrine, le contour vert de l'équipe se fond dans le cyan (`e-equipe-noyee-dans-le-cyan.jpg`). Les grosses taches orange des lampadaires ont la couleur du gang et attirent l'œil avant lui.
- **Résultat attendu** : lettres nettes au zoom de départ, halo réduit à un liseré de lumière autour. Lampadaires plus petits et plus pâles au centre, sans perdre la flaque orange au sol. Aucun halo ne passe devant un homme : contours vert, orange et bleu gardent leur teinte partout.
- **Agent** : dev-rendu. **Fichiers** : `src/render/weather.ts`, `src/render/city.ts`, `src/render/post.ts`. **Effort** : petit.

## 6. Un bilan qui dit la vérité
- **Constat** : « Coup réussi » en grand et en vert, avec un mort et un blessé grave dessous (`f-bilan-avec-un-mort.jpg`). La ligne des jalons liste tous ceux qui attendent d'être touchés : un jalon ancien réapparaît à chaque bilan.
- **Résultat attendu** : avec une perte, le titre change (par exemple « Coup réussi, un homme perdu ») et quitte le vert ; le mort passe en premier, avec son nom bien visible. Sans perte, rien ne change. Seuls les jalons gagnés pendant la mission sont annoncés.
- **Agent** : dev-ui. **Fichiers** : `src/ui/report.tsx`, `src/ui/text.ts`, `src/ui/events.ts`, `src/ui/style.css`. **Effort** : petit.

## 7. Une planque habitée, avec les blessés au lit
- **Constat** : un blessé grave se tient debout au milieu du garage (`g-blesse-grave-debout.jpg`). Trois hommes sont serrés près de l'entrée, les suivants attendent dehors sous la pluie, l'atelier et les lits restent vides (`vague-2/2-planque.jpg`). Le sol de l'infirmerie ressemble à un nuage blanc.
- **Résultat attendu** : le blessé grave est allongé sur un lit médical, ou sur un lit du dortoir sans infirmerie. Les valides se répartissent : un à l'établi s'il existe, un près des lits, les autres espacés, tous à l'intérieur. Sol d'infirmerie propre et mat. On lit l'état du clan sans ouvrir de panneau.
- **Agent** : dev-rendu, avec les positions déduites de `map.hideout.rooms` et des meubles déjà placés. **Fichiers** : `src/render/index.ts`, `src/render/shared.ts`. **Effort** : moyen.

## 8. Étiquettes et butin lisibles en groupe
- **Constat** : dès que deux hommes sont proches, numéros et barres se recouvrent (3, 5 et 2 dans `vague-2/5-combat.jpg`). « Zone à tenir » se pose sur l'équipe pendant toute la prise. Chaque butin a deux losanges, un blanc et un doré, décalés, et rien ne distingue une caisse d'un corps (`c-butin-perdu.jpg`).
- **Résultat attendu** : les étiquettes voisines s'écartent ou s'empilent, sans trembler, et chaque numéro reste rattachable à son homme. « Zone à tenir » disparaît dès qu'un homme est dans la zone. Un seul repère par butin, l'icône de l'interface, différente pour caisse, coffre et corps ; plus grande à moins de 8 m d'un homme. Le panneau de mission affiche « À fouiller : 6 ».
- **Agent** : dev-ui. **Fichiers** : `src/ui/overlay.ts`, `src/ui/combat.tsx`, `src/ui/style.css`. **Effort** : moyen.
- **Attend de dev-rendu** : retirer le losange doré de `drawMarks`, en gardant l'arc de progression (une ligne, à faire avec la correction 4).

## 9. Poses d'arme longue et d'homme porté
- **Constat** : en visée au fusil à pompe, le bras gauche pend le long du corps (`i-main-gauche.jpg`). L'homme porté est une planche, bras en croix (`h-homme-porte.jpg`), alors que ramener un blessé est le moment le plus fort du jeu.
- **Résultat attendu** : trois clips pour les deux squelettes. `long_aim` : debout, main gauche sous le canon. `crouch_long_aim` : la même, accroupi. `carried` : corps plié sur l'épaule, bras et tête pendants, léger balancement en boucle.
- **Agent** : blender-personnages. **Fichiers** : `tools/blender/personnages/animations_ajouts.py`, `public/models/personnages/animations_ajouts_*.glb`. **Effort** : moyen.
- **Fournit à dev-rendu** : ces trois noms exacts, et le point d'appui de `carried` sur l'os `Body`.

## 10. Brancher ces poses
- **Constat** : le rendu utilise la même visée pour toutes les armes, et fige l'homme porté sur la pose de mort.
- **Résultat attendu** : fusil à pompe et pistolet-mitrailleur tenus à deux mains, debout, accroupi et au tir ; pistolet inchangé. L'homme porté épouse l'épaule et suit le pas du porteur.
- **Agent** : dev-rendu. **Fichiers** : `src/render/characters.ts`. **Effort** : petit.
- **Attend de blender-personnages** : les clips de la correction 9. Tant qu'un clip manque, garder la pose actuelle et non `Idle_Neutral`.

## Ordre conseillé
- dev-rendu porte 5 corrections : 1, 4, 5, 7, puis 10. Un seul agent, car elles partagent `src/render/index.ts`.
- dev-ui : 2, 6, 8. dev-monde : 3. blender-personnages : 9. Ces trois-là avancent en parallèle.
- Budget : rien ici ne demande de nouvelle lumière dynamique. Remesurer les draw calls après 7.

## En réserve
- Portraits sans rapport avec les modèles 3D (casquettes et teints inventés) : vrai, mais peu visible au zoom de jeu.
- Après « Lancer le braquage », la souris se trouve sur « Repli » : l'infobulle s'ouvre et un double clic donne l'ordre.
- À la planque, « Sème la police pour la faire baisser » n'a pas de sens.
- Les voitures de police apparaissent d'un coup au carrefour.

## À ne pas toucher
- L'ambiance : bitume mouillé, reflets, pluie, façades, fenêtres allumées. C'est l'âme du jeu.
- Le menu et son titre au néon.
- Les tirs : flash bref, traçante, fumée, douilles, éclair blanc sur le touché, court arrêt à la mort.
- Le molotov : traînée en cloche et lueur dans les reflets.
- Le contour et l'anneau par camp, hors des halos.
- L'intérieur de l'épicerie, clair et détaillé.
- La police : voitures, barrages et gyrophares, reconnus d'un coup d'œil.
- Les fiches d'équipe, le décompte d'un homme à terre, les grands chiffres.
- L'accent rose unique et la liste « À faire », qui donne le premier but dès l'arrivée.
