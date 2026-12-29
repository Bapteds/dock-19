# Équilibrage de la V1

## Intentions
- Combat tendu : un homme sans protection tombe en 2 à 4 balles. Foncer à découvert, c'est perdre le plus souvent. Se couvrir et concentrer le tir, c'est gagner.
- Une arme, un rôle : pistolet jusqu'à 11 m, fusil à pompe sous 6 m, pistolet-mitrailleur sous 8 m et pour clouer au sol, batte au contact, silencieuse et sans munitions.
- Perdre un homme marque, mais reste rare : les morts viennent des défaites, pas des victoires. Battre en retraite tôt et porter les blessés sauve l'équipe.
- L'argent vient des missions. Le passif couvre les paies, pas plus. Une défense rapporte moins qu'une prise.

## Combat
Chances de toucher, tireur de niveau 5, à découvert / accroupi derrière une couverture basse / haute :

| Arme | 3 m | 10 m | 15 m |
|---|---|---|---|
| Pistolet | 55 / 27 / 16 % | 55 / 27 / 16 % | 41 / 19 / 11 % |
| Fusil à pompe, par plomb | 62 / 31 / 18 % | 41 / 19 / 11 % | hors de portée |
| Pistolet-mitrailleur, par balle | 38 / 17 / 10 % | 28 / 11 / 6 % | 10 / 3 / 3 % |

Victoires, vrai moteur, 200 à 240 parties par case, sur des graines non utilisées pour régler (marge d'environ 6 points). Les robots jouent moins bien qu'un humain qui utilise la pause. « Prudent » : retraite dès qu'un tiers de l'équipe est tombé, comptée comme une défaite.

| Action | Rush, menu | Couvert, menu | Couvert, ville | Prudent, menu / ville | Morts prudent, menu / ville |
|---|---|---|---|---|---|
| Acacias à 3 | 33 % | 64 % | 71 % | 48 / 55 % | 0,40 / 0,32 |
| Acacias à 4 | 58 % | 88 % | 97 % | 86 / 94 % | 0,30 / 0,11 |
| Moulin à 5 | 28 % | 70 % | 85 % | 67 / 70 % | 0,66 / 1,34 |
| Gare à 6 | 10 % | 69 % | 79 % | 66 / 69 % | 0,99 / 1,18 |
| Défense Acacias à 3 | | 68 % | 61 % | | |
| Défense Acacias à 4 | | 97 % | 97 % | | |
| Défense Moulin à 5 | | 68 % | 60 % | | |
| Défense Gare à 6 | | 82 % | 86 % | | |

- Braquage à 3 : 97 % au menu ; en ville 95 % en neutralisant d'abord le guetteur depuis un abri, 82 % en fonçant.
- Les défenses en ville ont été remesurées à l'intégration finale, sur 240 parties : les renforts n'arrivent plus dans le dos de l'équipe.
- Hors cible : défense d'Acacias à 4 trop facile ; prise du Moulin trop facile en ville.
- **Piège de mesure** : l'IA cadence ses décisions sur `u.id`. Selon le reste de la division par 4 du premier identifiant, un même cas varie de 31 à 62 %. Toujours moyenner sur 4 décalages de `nextId`. Les tableaux d'avant la ville ouverte ne le faisaient pas.
- Un gang qui craque annule les vagues suivantes : des vagues plus grosses ou plus espacées ne rendent pas la défense plus dure.

## Ville
- Balade sans provoquer, jauge à 0 : aucun mort sur 160 parties. 2 à 3 passants dans un rayon de 25 m.
- Jauge à 50, équipe de départ : rentrer dès l'annonce sauve toujours tout le monde ; rentrer en voyant la police, 78 % sans homme à terre ; se cacher, 67 % depuis l'intégration finale (45 % avant sur le même banc, cible 70 %). Ne rien faire tue l'équipe.
- De 50 à 15, la jauge met environ 85 s hors de vue en ville, 2 min à la planque.
- Guetteurs : 2, 2 et 3 selon la rue, de retour après 4 min. Le reste du gang sort 8,5 s après l'entrée dans la zone. Un gang ne poursuit pas à plus de 28 m du centre de sa zone.

## Économie
- Gains moyens d'une victoire : épicerie 725 $, Acacias 300 $, Moulin 470 $, Gare 670 $. Défenses : 115 à 165 $.
- Revenu par minute sur 30 min, missions seules : menu 237 $, ville 217 $, braquages et caisses enchaînés sans rentrer 230 $ (1,4 mort contre 0,3 au menu), caisses seules 22 $, attente dehors 0 $.
- Une tournée complète des caisses de rue donne environ 330 $ et 80 matériaux en 96 s, avec 0,2 mort. Elles reviennent toutes les 15 min.
- Coûts : dortoir 595, 1 041 puis 1 822 $ ; recrue 300 à 490 $ ; paie d'environ 58 $ par homme toutes les 10 min.
- Passif avec 3 rues, garage et bar au niveau 1 : 37 $ par minute, contre 35 $ de paies pour 6 hommes.
- Nuit de 8 h à 50 %, tout conquis : 9 900 $ avec les business au niveau 3, 15 700 $ au niveau 10 (avant : 21 900 et 34 000 $). Tout améliorer au maximum coûte environ 25 000 $ : la première nuit en paie 40 %, sans donner ni objets ni jalons.

## Rythme estimé
64 parties simulées par mode, temps humains supposés (pause, préparation, bilan). Médianes en minutes.

| Événement | Ville | Menu |
|---|---|---|
| Premier braquage, dortoir 2 | 4 | 4 |
| Rue des Acacias | 11 | 11 |
| Garage | 12-13 | 14-15 |
| Rue du Moulin | 22 | 18 |
| Première défense gagnée | 22 | 25 |
| Jalons à 30 min (moyenne) | 5,8 | 6,2 |
| Attente cumulée sur la partie | 3 min | 7 min |
| Morts par mission | 0,36 | 0,14 |

## Les 5 leviers à bouger en premier
1. **Une rue trop dure ou trop facile** : `streets.json`, `gang`. Un homme de plus ou de moins change beaucoup le résultat.
2. **Le gang fuit trop tôt ou trop tard** : `moraleWeight` dans `enemies.json`. Le mitrailleur (7) règle surtout la Gare. Ne pas baisser `frappe` sous 16 : deux chutes ne suffiraient plus aux Acacias, et le taux perd 10 à 20 points.
3. **Rush trop rentable** : `combat.json`, `hit.targetCrouched` (-0,1). Plus bas, il protège qui est à l'abri, donc punit la charge. `ai.awarenessPerSecond` la punit aussi, mais gêne tout le monde.
4. **Police trop présente en prise de rue** : `police.json`, `heat.shot` (0,32). Elle pèse sur les combats longs, donc sur le joueur prudent.
5. **Progression trop lente** : `loot.json`, `coffre_fort`, puis `braquage.cooldown` (120 s) et `recruits.costBase` (240).

# Équilibrage de la V2
Robot à couvert, qui soigne et lance ses molotovs, sans aide ni téléportation, départ du relais le plus proche. 160 parties par case sur des graines non utilisées pour régler, marge d'environ 8 points. Avant / après.

| Rue, en ville | Équipe moyenne, niveau 8 | Bien équipée, niveau 10 | Faible, niveau 5 | Bien équipée, en fonçant |
|---|---|---|---|---|
| Gare, Chef de bande | 95 / 76 % | 100 / 97 % | 66 / 23 % | 79 / 62 % |
| Conteneurs, Contremaître | 49 / 48 % | 76 / 74 % | 3 / 3 % | 37 / 37 % |
| Casino, Parrain | 1 / 16 % | 9 / 60 % | 0 / 4 % | 3 / 29 % |
| Quai (5 hommes, niveau 7) | 70 / 62 % | | | |
| Docks | 62 / 72 % | | | |
| Boulevard | 85 / 77 % | | | |
| Marché | 48 / 66 % | | | |

- `watch` règle une rue en ville sans toucher au menu. Mais les guetteurs du Moulin s'entendent depuis les Acacias : un troisième y fait perdre 15 à 20 points. En laisser deux. (V3 : un seul depuis le 23 décembre, voir plus bas.)
- Une prise gagnée dure 21 à 27 s, car la zone se tient 20 s. Des hommes en plus font des blessés, pas de la durée.
- Police niveau 3, équipe de 4 à pied : fuir dès l'annonce ou en voiture sauve l'équipe ; fuir en la voyant, 39 à 100 % selon le lieu ; rester, moins de 20 %.
- Parrain : un seul soldat de renfort (`reinforcement`). 60 % sur 640 parties, contre 51 % avec deux. Les cases « faible » et « en fonçant » datent d'avant ce réglage. Remplacer son tireur par un soldat le rend trop facile (72 % en baissant aussi ses points de vie à 200).
- Entrepôt, 6 hommes de niveau 8 : 100 % de réussite, environ 20 % de vie perdue, rue des Docks tenue ou non.
- Bijouterie, 6 hommes de niveau 8, équipement moyen : 29 % de vie perdue depuis le relais du Marché, 16 % depuis celui du Casino. La police arrive 60 s après l'alarme : `alarmDelay` (26) plus `arrivalDelay` du niveau 2 (34). Changer l'un oblige à revoir l'autre.
- Bijouterie : `openTime` (13,5) est très sensible. À 13 la fuite est calme, à 14 l'équipe perd 40 %. À deux ou trois fouilleurs, on repart avant la police : 13 à 28 % de vie perdue, presque tout à cause des tireurs.

# V3, passe mesurée (23 décembre)
Chiffres pris en faisant tourner `src/core` sans écran, sauf mention « calculé ». Ils remplacent la première passe, qui était seulement calculée.

## Comment lire les chiffres
- **Avant** : code du 23 décembre à 14 h 07, anciennes valeurs. **Après** : code de 14 h 18, nouvelles valeurs. Entre les deux, seul `src/data` a changé, donc l'écart vient des réglages. Les mêmes graines servent aux deux, sauf pour le cambriolage et les braquages. Police et équipes ont été mesurées à 14 h 07, leurs valeurs n'ont pas bougé ensuite.
- La copie figée de 13 h 01, avant les sommations des gardes et la nouvelle sortie de la garnison, est citée quand elle éclaire.
- **Trois joueurs simulés** : bon (réagit en 0,25 s, 3 % de clics ratés, s'abrite), moyen (0,6 s, 15 %, s'abrite moins), débutant (0,9 s, 30 %, fonce sans viser). Le chiffre donné est leur moyenne, le détail est entre parenthèses.
- **Sens de l'erreur** : aucun ne sait esquiver, contourner un garde ou fuir pour se soigner. Un humain attentif fera mieux en combat. En gains, c'est l'inverse : les robots courent sans pause ni menus, un humain gagnera moins par minute.
- **Cibles** : `docs/GDD-V3.md` n'en donne pas. Ce sont celles de la demande de la vague 5.

## Combat, chef en contrôle direct
160 graines par profil, soit 480 parties par case (graines non utilisées pour régler, marge d'environ 4 points).

| Action | Avant | Après | Visé |
|---|---|---|---|
| Acacias, seul | 41 % (73 / 51 / 0) | **31 %** (66 / 26 / 3) | 35 % |
| Acacias, chef et 2 hommes | 90 % (99 / 96 / 76) | **94 %** (100 / 100 / 84) | 70 %, **non tenu** |
| Moulin, seul | 1 % (2 / 1 / 1) | **16 %** (41 / 9 / 0) | 15 à 25 % |
| Moulin, chef et 3 hommes | 46 % (63 / 51 / 25) | **70 %** (83 / 72 / 56) | 65 à 70 % |
| Épicerie, seul | 40 % (66 / 44 / 11) | **68 %** (83 / 64 / 58) | 75 % |

- **Acacias à deux hommes reste trop facile.** Aucune valeur de la ville seule ne l'approche de 70 % sans casser l'épicerie : le mieux essayé donne 82 %, avec l'épicerie à 54 %. Il faut du code, voir « Demandes ».
- Les guetteurs du Moulin faisaient plus de la moitié des dégâts reçus à l'épicerie. Un seul suffit.
- `arrivalReady` est très sensible : 3 s donnent 43 % au Moulin à trois hommes, 5,5 s 66 %, 6 s 70 %, 7 s plus de 80 %. Il joue sur toutes les rues.
- Il avait rendu le Marché et le Boulevard trop faciles (92 % sans chef). Un guetteur de plus dans chacun les ramène à 65 % et 73 % (60 graines ; avant : 73 % et 62 %).
- **Missions du menu : inchangées**, 80 graines par case : Acacias 6 % à trois et 34 % à quatre, Moulin 3 %, Gare 14 %, braquage 89 %, défenses 68 et 95 %.
- En ville sans chef, 60 graines, avant puis après : Quai 57 / 62, Docks 62 / 72, Gare 78 / 87, Conteneurs 45 / 37, Casino 67 / 52. Marge de 12 points : seule la tendance compte.

## Passants, commerçants, police
| Cas | Graines | Avant | Après | Visé |
|---|---|---|---|---|
| Police après 1 tir, 20 témoins autour | 60 | 0 % | 25 % | rare |
| Police après 10 tirs | 60 | 5 % | 37 % | crédible |
| Police après 20 tirs | 60 | 8 % | 52 % | probable |
| Un mort devant témoins : niveau moyen de recherche | 60 | 2,08 | 1,68 | 2, pas 3 |
| Deux morts | 60 | 2,62 | 2,87 | 3 |
| Un mort sans témoin : police | 60 | 3 % | 3 % | presque rien |
| Recette exigée d'un commerçant, sans arme : il paie | 80 | 35 % | 42 % | un sur trois ou plus |
| Même chose, arme pointée | 80 | 65 % | 70 % | |
| Entente par la menace, sans arme | 80 | 54 % | 41 % | non réglé |

- La police arrive 45 s environ après le premier tir, 38 s après un mort.
- **Sans arme** : sur la copie de 13 h 01, 18 % seulement payaient, car les gardes tiraient tout de suite. La sommation a fait le plus gros. L'entente ne dépend d'aucune valeur changée ici : son écart est du hasard.
- Pour une entente, l'arme dessert : 25 % acceptent, 50 % des chefs finissent à l'hôpital, car les gardes tirent. Avec deux hommes armés, 6 %.
- **Passant bagarreur** : non réglé. Le chef gagne toujours s'il se bat, et perd 12 points de vie à mains nues. S'il ne riposte pas mais insiste toutes les 2 s, il tombe dans 21 % des cas (80 % à 13 h 01).

## Gain par activité
En dollars sales par minute, argent perdu à l'hôpital déduit. Sessions de 30 min, 40 pour les équipes. 20 à 24 graines par case.

| Activité | Avant : début / milieu / fin | Après : début / milieu / fin |
|---|---|---|
| Cambriolage | 188 / 293 / 296 | **167 / 223 / 234** |
| Commerces et passants braqués | 125 / 118 / 113 | **190 / 234 / 205** |
| Équipe à distance, 4 / 6 / 8 hommes, paies et morts déduites | 385 / 572 / 669 | **174 / 251 / 264** |
| Missions V2 au menu, en ville avec 2 / 3 hommes | 214, 191 / 178 (calculé) | inchangé |

- **Écart entre le meilleur et le moins bon mesuré** : 14 % au début, 13 % au milieu, 29 % en fin de partie. Le +43 % calculé du cambriolage est réglé. La fin dépasse encore un peu 25 %, à cause d'une équipe de 8 envoyée sans une seconde de pause. Face aux missions V2 en ville avec 3 hommes (178 $, chiffre ancien, non remesuré), l'écart de fin atteint 31 % pour le cambriolage et 48 % pour cette équipe.
- Le vrai déséquilibre était l'équipe à distance : elle visait les maisons de luxe et gagnait plus de deux fois le reste, sans jouer.
- La tournée de racket donne 1 290 $ en 2 min, mais une seule fois tous les 3 jours. C'est un bonus, hors de la règle.
- **Conditions** : rues au joueur, pour ne mesurer que l'activité. Recherche plafonnée à 30 pour les équipes. Avec 20 graines, le cambriolage bouge de 30 $ d'une série à l'autre, selon les passages à l'hôpital.
- **Prévisions des équipes** : 1,6 point d'écart au pire entre annoncé et joué (2 000 tirages par ligne). Seul l'argent a changé dans `remote.json`.

## Paliers
| Palier | Visé | Obtenu |
|---|---|---|
| Premier cambriolage | 10 min | Le robot ressort avec son butin 2 min après le début de sa sortie, plus 1 min d'épicerie (60 graines). 8 à 10 min pour un humain qui découvre, **estimé** |
| Premier blanchiment | 25 min | 28 min : il passe à minuit, soit 4, 28, 52 min de jeu (calculé) |
| Premier bien | 1 h 30 | 1 h 24 à 2 h 04, 1 h 40 au milieu (calculé) |
| Villa | 15 h | 14 h 48 pour un joueur moyen, de 12 h 54 à 19 h 24 (calculé) |

Le calcul suppose 130 à 165 $ par minute pour le joueur et 45 à 140 $ pour l'équipe. C'est 60 à 80 % des gains mesurés du joueur et un quart à la moitié de ceux de l'équipe, donc prudent. Le studio à 6 000 $ avancerait le premier bien à 1 h 16 : laissé à 6 500 $.

## Valeurs changées
| Fichier | Clé | Avant | Après |
|---|---|---|---|
| `ai.json` | `arrivalReady` | 3 | 6 |
| `streets.json` | `watch` Acacias | 2 frappes | 1 frappe, 1 mitrailleur |
| | `watch` Moulin | 1 frappe, 1 mitrailleur | 1 frappe |
| | `watch` Boulevard | 3 soldats | 4 soldats |
| | `watch` Marché | 2 soldats, 1 garde du corps | 2 et 2 |
| `police.json` | `heat.crowdReport` | 4 | 15 |
| `crowd.json` | `report.chance`, `cooldown` | 0,12 ; 12 | 0,25 ; 10 |
| `npc.json` | `bodies.heat`, `heatPlayer` | 35 ; 60 | 25 ; 25 |
| | `reactions`, `obeir` du peureux, du malin | 10 ; 10 | 30 ; 22 |
| | `demand.cash`, `shopCash` | 70 à 250 ; 350 à 700 | 110 à 360 ; 450 à 850 |
| `homes.json` | `scout.perSecond` | 0,02 (50 s) | 0,03 (33 s, 22 s caché) |
| | `search.drillTime` | 30 | 20 |
| | `money` : rangement, vêtements | 25 à 90 ; 20 à 80 | 20 à 70 ; 15 à 60 |
| | `money` : bureau, caisse, coffre | 30 à 110 ; 90 à 220 ; 60 à 180 | 20 à 80 ; 60 à 150 ; 40 à 130 |
| | `count` du coffre | 1 à 2 | 1 |
| | multiplicateurs aisé, luxe | 1,05 ; 1,1 | 1 ; 1 |
| `goods.json` | antiquité, tableau | 180 à 420 ; 240 à 560 | 140 à 320 ; 190 à 430 |
| `player.json` | `bag.grand_sac` | 12 | 10 |
| | `arrest.lawyerBase`, `lawyerPerHeat` | 250 ; 5 | 60 ; 1 |
| `remote.json` | `money` : racket, cambriolage, escorte | 280 à 500 ; 550 à 1 100 ; 480 à 860 | 200 à 350 ; 220 à 440 ; 190 à 340 |

- **Avocat** : à 83 de recherche, 143 $ propres au lieu de 665, donc payable une fois avec les 150 $ du départ. Calculé avec la formule de `player/arrest.ts`. Plus tard il devient bon marché : à relever si la peine n'est plus jamais choisie.

## Choix gardés de la première passe
- **Receleurs** : mêmes prix pour les trois. La Galeriste apporte un plafond plus haut.
- **Blanchiment** : 500 $ par jour dès le garage, pour atteindre le jalon au premier passage.
- **Racket** : la somme juste est de 180 $. Elle coûte 36 de richesse, trois jours en rendent 42. Exiger 300 $ ruine le commerçant au troisième passage.
- **Rénovation** : 20 % du prix pour 18,7 % de plus à la revente. Avant, rénover puis revendre rapportait.
- **Avocat fiscal** : 1 200 $. À 800 $, dépasser la limite avec lui était rentable.
- **Cachette** : 3 % de risque de vol par jour, un quart de la somme. L'interface doit le dire.

## Demandes qui passent par du code
1. **Acacias à plusieurs** : une clé par rue, lue seulement en ville, pour ajouter des hommes selon la taille de l'équipe (`stepGarrison` dans `src/core/world/sortie.ts`). `gang` et `reinforcement` durciraient aussi le menu.
2. **`arrivalReady` par rue** (`src/core/ai/gang.ts`) : le Moulin en a besoin, les Acacias non.
3. **Avocat selon l'avancée** (`src/core/player/arrest.ts`) : un prix qui monte avec le rang, pour rester un choix en fin de partie.

# V4, passe mesurée (24 décembre)
Même méthode que la V3 : `src/core` tourne sans écran, trois joueurs simulés, 20 Hz. « Avant » et « Après » ont le même code et les mêmes graines, jamais utilisées pour régler. Seuls les nombres ci-dessous ont changé, aucune clé.

## Repères de la partie 8
| Repère | Visé | Avant | Après | Nature |
|---|---|---|---|---|
| Première offre de contrat, robot (42 parties) | | 7 min | 14 min | mesuré |
| Premier contrat, joueur humain | 30 min | 23 à 25 min | 29 à 31 min | **estimé** : 3e cambriolage vers 20 min, 7 min d'attente, 2 à 4 min de travail |
| Premier dossier affiché, robot | | 3 min | 3 min | mesuré |
| Premier dossier qui pèse 30 ou plus, robot | | 9 min | 11 min | mesuré, atteint par 32 parties sur 42 en 40 min |
| Même chose, joueur humain | 1 h | 35 min | 40 à 50 min | **estimé**, le robot va 3 à 4 fois plus vite qu'un humain. **Non atteint** |
| Prestige possible | 40 h | 7 à 11 h | 22 à 29 h | **calculé**, **non atteint** |

- Un cambriolage découvert ouvre un dossier dès la première sortie : aucune valeur ne le repousse à 1 h sans cacher au joueur ce qui se passe.
- Prestige : il faut maintenant les 20 biens de la carte (858 000 $), au lieu de 10. C'est le plus que les données permettent. Le modèle est celui de la V3, sans procès ni amendes. Le reste demande du code ou une ville plus grande.

## Gain par activité
Argent sale par minute, pertes déduites. 24 parties par case, 20 pour les contrats. Marge d'environ 10 à 20 $.

| Activité | Avant : début / milieu / fin | Après : début / milieu / fin |
|---|---|---|
| Cambriolage | 170 / 265 / 241 | **195 / 249 / 252** |
| Commerces et passants braqués | 220 / 300 / 303 | **210 / 242 / 236** |
| Équipe à distance, 4 / 6 / 8 hommes | 168 / 233 / 282 | 162 / 233 / 278 (inchangé) |
| Contrats seuls, en attendant l'offre suivante | 74 / 87 / 87 | 62 / 98 / 98 |
| Contrats seuls, toujours par la faiblesse (16 parties) | 108 au milieu (14 parties, autres graines) | 92 / 146 |

- **Écart entre les trois premières activités** : début 31 % puis 30 %, milieu 29 % puis 7 %, fin 26 % puis 18 %. Le début reste un peu au-dessus de 25 %, à cause de l'équipe de 4.
- **Contrats, hors de la règle** (réglé en vague 4, voir plus bas) : seuls, ils rapportent 40 % de moins, car on attend les deux tiers du temps. Pendant le travail, ils rapportent environ 450 $ par minute. Combinés à des cambriolages pendant l'attente : environ 314 $ par minute (calculé), 26 % de plus que le cambriolage seul. Monter les primes casserait cet équilibre.
- Contrats de front, seul contre les gardes, anciennes valeurs : 9 passages à l'hôpital en 40 min. L'approche frontale demande des hommes.
- **Revenus passifs** (calculés, argent propre) : les 5 business donnent 66 $ par minute au niveau 1, 156 au niveau 10. Les 20 biens loués donnent 858 $ par minute. Ils ne se comparent pas à une activité jouée, mais les deux villas pèsent lourd.
- **Squat** : aucun revenu, c'est une planque et un lit pour 660 $. Hors de la règle.
- **Missions du menu et de la ville** : non remesurées, leurs valeurs n'ont pas changé (178 à 214 $ en V3).

## Découverte d'un mort sans témoin
500 victimes, tableau de la partie 2 bis. Aucune valeur changée : il est respecté.

| Mesure | Résultat |
|---|---|
| Trouvé : plus tôt / médiane / plus tard | 181 / 389 / 540 s |
| Au-delà de 9 min | 0 sur 500 |
| Un collègue part vers la maison | 71 % des cas, à 160 s en médiane (2 min 40), sur place 20 à 40 s plus tard |
| Il entre, quand il vient | 11 %, 10 % annoncés |
| Un proche entre, quand il vient | 45 %, vers 4 min 20 |
| Qui trouve le corps | proche 39 %, voisins 35 %, police qui force la porte 19 %, collègue 8 % |

- Avec les quatre gestes qui font gagner du temps : 697 s en médiane, 715 s au plus (11 min 55).

## Procès
Réponses au hasard, relaxe / amende / prison en %. 300 procès par genre de crime, quatre genres.

| Dossier, défense | Avant | Après |
|---|---|---|
| Léger (moins de 45), commis d'office | 63 / 32 / 5 | 63 / 35 / 2 |
| Moyen (45 à 74), commis d'office | 25 / 49 / 26 | 25 / 59 / 16 |
| Lourd (75 et plus), commis d'office | 1 / 18 / 80 | 1 / 38 / 61 |
| Lourd, avocate du quartier | 13 / 50 / 37 | 9 / 59 / 33 |

- Banc de `dev-joueur`, 200 procès, un à trois dossiers au hasard : 12 relaxes, 62 amendes et 126 prisons avant, 10, 98 et 92 après.
- Un joueur qui choisit bien ses réponses n'est jamais allé en prison sous 75 de charge.
- La condamnation seule ne dépasse jamais 20 % de la fortune.
- **Avocat** : l'avocate du quartier coûte 250 $ au lieu de 600. Avec 627 $ en poche, elle prend 40 % au lieu de 96 %. Mais un prix fixe n'a pas de borne : le Ténor prend encore 95,7 % à qui possède 2 600 $. Il faut du code.

## Risques et ambiance
- **Vengeances** : s'expliquer, gratuit, marchait toujours, en 21 s. Maintenant 91 %, en 68 s, sur 400 cas. Payer 800 $ règle l'affaire dans 99 % des cas en 9 s. Leur fréquence n'a pas été mesurée ; 2 à la fois au plus.
- **Impayés** (calculés) : 1,3 par heure avec 5 biens, 0,7 avec 10 biens et l'agence. Plaintes : 3,4 par heure avec 5 biens. Inchangé.
- **Météo** (21 parties de 2 jours et demi) : un changement toutes les 5 min, il pleut 43 % du temps, dont 3 % d'orage. Le ciel est dégagé 19 % du temps. Inchangé.
- **Journal** : une nouvelle toutes les 2 min pour un robot qui cambriole sans arrêt. Le fait est déformé une fois sur cinq au plus. Inchangé, à juger en jouant.

## Défauts de la V3
- **Police au niveau 3 pendant une prise de rue** : 7 à 14 % des prises d'Acacias à trois. La cause est presque toujours la même : l'ambulance arrive en plein combat, une balle perdue la touche, et cela compte comme une attaque de secouristes (+100). Passé à +78 : toujours le niveau maximum, comme le veut le document, mais il retombe en 18 s hors de vue au lieu de 67 (calculé). La fréquence ne change pas.
- **« Vendre 5 objets »** : le Brocanteur achète 1 500 $ par jour au lieu de 1 200. Un seul objet cher peut encore l'épuiser.
- **Acacias à deux hommes** : toujours 93 à 99 %, visé 70 %. Trois guetteurs au lieu de deux donnent 82 à 86 %, mais l'épicerie, premier coup du jeu, perd 4 à 6 points. Quatre lui en font perdre 22 à 26. Laissé.

## Valeurs changées
| Fichier | Clé | Avant | Après |
|---|---|---|---|
| `contracts.json` | `offers.first` | 30 | 420 |
| | `offers.interval` | 300 à 540 | 180 à 300 |
| | `vengeance.answers.expliquer.success` | 0,45 | 0,3 |
| | `vengeance.retry` | 25 | 60 |
| `crime.json` | `inquiry.interval` | 90 à 180 | 120 à 240 |
| | `emergency.attackHeat` | 100 | 78 |
| `justice.json` | `lawyers.commis.charge` | 0 | -5 |
| | `lawyers.habitue.cost` | 600 | 250 |
| | `verdict.relaxeUnder`, `amendeUnder` | 30 ; 60 | 25 ; 65 |
| `npc.json` | `demand.cash`, `shopCash` | 110 à 360 ; 450 à 850 | 90 à 290 ; 370 à 700 |
| `finance.json` | `fences.brocanteur.dailyCap` | 1 200 | 1 500 |
| `prestige.json` | `require.properties` | 10 | 20 |

## Demandes qui passent par du code
1. **Prestige** (`src/core/economy/legacy.ts`) : une condition de plus pour tenir 40 h, par exemple une fortune ou un nombre de contrats.

Les trois autres demandes (avocat, secours, Acacias) sont faites, voir ci-dessous.

# V4, vague 4 (24 décembre)
Mêmes joueurs simulés, code final, graines jamais utilisées pour régler. Ces mesures remplacent celles de la passe précédente sur les mêmes sujets.

## Collègue inquiet, 500 victimes sans geste puis 500 avec quatre gestes
| Mesure | Avant | Sans geste | Quatre gestes |
|---|---|---|---|
| Un collègue vient voir | 71 % | 70 % | 70 % |
| Il entre, quand il vient | 10 % | **28,7 %** | 8,0 % |
| Trouvé : plus tôt / médiane / plus tard | 181 / 389 / 540 s | 180 / 307 / 540 s | 356 / 694 / 715 s |
| Qui trouve : proche, voisins, police à la porte, collègue | 39 / 35 / 19 / 8 % | 35 / 30 / 15 / 20 % | 12 / 56 / 27 / 6 % |

## Acacias, 60 prises par case
| Équipe | Avant, bon / moyen / débutant | Après | Police au niveau 3 |
|---|---|---|---|
| Seul | 68 / 28 / 5 % | 65 / 30 / 2 % (garnison inchangée) | 0 % |
| Chef et un homme | non mesuré | 92 / 88 / 32 % | 0 % |
| Chef et deux hommes | 98 / 95 / 93 % | **85 / 73 / 63 %** | 0 à 2 % |
| Chef et trois hommes | 100 / 98 / 85 % | **83 / 77 / 70 %** | 0 %, contre 7 à 15 % |

## Contrats et cambriolage
Argent sale par minute, pertes déduites, 20 parties par case, début / milieu.

| Joueur simulé | Cambriolage | Contrats | Écart |
|---|---|---|---|
| Ne rentre jamais déposer son argent | 184 / 249 | 94 / 213 | 49 % / 14 % |
| Rentre dès 1 000 $ en poche | 201 / 289 | **184 / 224** | **9 % / 23 %** |

- L'ancien écart de 40 % venait en partie du robot, qui quittait le bureau de la cible en plein vol. Corrigé.
- Au début, ce que les contrats font perdre vient de l'hôpital, 1,5 fois en 40 min, avec tout l'argent en poche. Un joueur qui passe à sa planque ne perd presque rien.
- La première offre arrive toujours après 7 min. Les suivantes, 90 à 140 s après un contrat réussi.

## Avocat
Au plus 20 % de la fortune. Joué dans Chrome : 95 $ affichés, 95 $ payés, pour 478 $ de fortune.

## Valeurs changées
| Fichier | Clé | Avant | Après |
|---|---|---|---|
| `crime.json` | `discovery.enter.link.collegue` | 0,35 | 0,8 |
| | `discovery.enter.door.fermee` | 0,35 | 0,5 |
| | `emergency.fire` | absent | portée 35, calme 12 s, attente entre 28 et 60 m |
| | `inquiry.caughtRange` | absent | 14 |
| `streets.json` | `rue_acacias.crowded` | absent | dès 3 personnes : 2 frappes, 1 mitrailleur, 2 fois au plus |
| `justice.json` | `lawyerMaxShare` | absent | 0,2 |
| `contracts.json` | `offers.after` | absent | 90 à 140 |

# V4, vague 5 (24 décembre)
Mêmes joueurs simulés. « Avant » et « Après » ont le même code et les mêmes graines, jamais utilisées pour régler. Ces mesures remplacent celles d'avant sur les mêmes sujets.

## Contrats et cambriolage
Argent sale par minute, pertes déduites, 20 parties par case, marge entre parenthèses.

| Joueur simulé | Contrats avant | Contrats après | Cambriolage après | Écart après |
|---|---|---|---|---|
| Début, garde tout sur lui | 91 (15) | **137 (19)** | 195 (7) | **30 % dessous**, 53 % avant |
| Début, rentre dès 1 000 $ | 181 (6) | 217 (6) | 195 (4) | 11 % dessus |
| Milieu, garde tout sur lui | 207 (12) | 241 (5) | 209 (28) | 15 % dessus |
| Milieu, rentre dès 1 000 $ | 224 (4) | 245 (4) | 268 (17) | 9 % dessous |

- **Cause trouvée** : ce ne sont pas les gardes de la cible, mais les patrouilles des rues ennemies. Le 2e contrat envoyait rue des Docks, et 8 parties sur 20 s'y arrêtaient à l'hôpital. Le 4e se rendait au casino.
- Trois contrats écrits passent en Banlieue, trois commanditaires attendent au bord de leur quartier, et les primes montent de 7 à 8 %. Hôpital au début : 2 fois en 40 min avant, 1,1 après.
- **Non atteint** : 30 % au lieu de 25 % pour qui garde tout sur lui. Monter encore les primes ferait passer les contrats devant pour tous les autres.
- Le robot attend l'offre suivante sur place, parfois sur le lieu de son enlèvement : une partie de ses chutes vient de là.

## Acacias, 100 prises par case
| Équipe | Avant, bon / moyen / débutant | Après |
|---|---|---|
| Chef et deux hommes | 89 / 77 / 69 % | 90 / 80 / 67 % |
| Chef et trois hommes (équipe de départ au complet) | 89 / 79 / 68 % | 94 / 85 / 70 % |

- Partie neuve, équipe et armes de départ. Marge d'environ 4 points : seul le gain à trois hommes est probable.
- Le bon joueur dépasse 85 %, le débutant est au bas de la cible. Deux frappes au lieu de trois donnent 73 à 76 % au débutant, mais 95 à 98 % au bon joueur : écarté.

## Mandat
Un meurtre dans la rue, corps laissé, 40 essais par cas, suivis 45 min. La partie 3 du document demande : dossier complet, mandat, perquisition, arrestation. Avant, un témoin, l'arme et le corps faisaient 80 % : le dossier ne pouvait presque jamais être complet. Ils font maintenant 100 %.

| Crime | Avant | Après |
|---|---|---|
| Propre : personne autour, arme jetée | 1 sur 34 | 1 sur 34 |
| Personne autour, arme gardée | 0 sur 34 | 3 sur 34 |
| Négligé : devant des passants, arme gardée | 7 sur 40 (17 %) | **26 sur 36 (72 %)** |
| dont quelqu'un a vu et parlé | 7 sur 19 | **19 sur 19** |
| dont personne n'a parlé | 0 sur 21 | 2 sur 21 |

- Ligne « Négligé » remesurée le 25 décembre 2026, après les corrections des enquêtes : 72 %, contre 52 % (21 sur 40) à la première mesure. Les deux lignes « dont » datent de cette première mesure.
- 6 essais sur 40 sans passants n'ont donné aucun dossier : ils ne comptent pas.
- Mandat vers 8 min en médiane : le joueur a le temps d'agir. Arme jetée malgré les témoins : 5 mandats sur 24 (graines de réglage).
- Intimider, payer et jeter l'arme retirent 35 au lieu de 30, pour effacer toujours l'indice entier.
- Un cambriolage seul n'y mène pas : 0 mandat sur 24 débuts de partie de 40 min.

## Vengeances et journal, par heure simulée
Aucune valeur changée. 12 h pour le cambrioleur, 36 h pour les contrats, 24 h pour chaque joueur violent.

| Joueur simulé | Vengeances annoncées | Nouvelles | Dont fausses |
|---|---|---|---|
| Cambrioleur | 0,1 | 10 | 1,7 |
| Contrats, 3 à 4 morts par heure | 0,5 à 0,6 | 14 à 25 | 2,5 à 5 |
| Violent, 3 habitants tués par heure | 2 | 14 | 2 à 4 |
| Très violent, 10 par heure | 4,7 à 4,9 | 27 | 5 à 6 |

- **Ni harcèlement ni ennui** : la menace suit la violence du joueur. Deux menaces à la fois : moins d'une minute par heure. Contrats seuls, elles sont rares, surtout pour un humain, plus lent (estimé).
- Une chance de 0,5 au lieu de 0,35 a été essayée : une alerte toutes les 8 à 10 min pour le très violent. Écartée.
- S'expliquer règle presque tout : 0,5 attaque par heure au lieu de 4,6 pour le très violent.
- **Journal** : une nouvelle sur cinq ou six est fausse, comme prévu (`wrongChance` 0,2).

## Repères humains, estimés
| Repère | Visé | Robot, mesuré (24 parties) | Humain, estimé |
|---|---|---|---|
| Premier contrat | 30 min | offre à 14 min | 29 à 31 min |
| Dossier qui pèse 30 ou plus | 1 h | 12 min, 18 parties sur 24 en 40 min | 40 à 50 min, **non atteint** |

Les réglages des vagues 4 et 5 ne déplacent pas ces repères.

## Valeurs changées
| Fichier | Clé | Avant | Après |
|---|---|---|---|
| `contracts.json` | `goals.*.money` | 650 à 1 300 | 700 à 1 400 |
| | `templates.*.money` | 650, 800, 850, 1 050, 1 300 | 700, 860, 915, 1 130, 1 400 |
| | `le_contremaitre`, `la_bague`, `le_croupier` : `streetId` | `rue_docks`, `rue_casino`, `place_marche` | `rue_acacias`, `rue_moulin`, `rue_gare` |
| | `contacts` : avocate, promoteur, inconnu | `facade_2`, `casino_3`, `hangar_5` | `facade_3`, `facade_13`, `cantine` |
| `streets.json` | `rue_acacias.crowded.squad` | 2 frappes, 1 mitrailleur | 3 frappes |
| `crime.json` | `clues.strength` : témoin, arme, corps | 30, 30, 20 | 35, 35, 30 |
| | `actions` : intimider, payer, jeter_arme, `strength` | -30 | -35 |
| `ai.json` | `police.mandateDelay` | absent | 8 s pour se rendre ou ranger son arme avant le premier tir (valeur et mesure de `dev-ia`) |

# Téléphone, préparation (24 décembre)
Remplacé par « Téléphone, mesures » ci-dessous là où les deux se contredisent. Écrit pendant que les fonctions de la vague 3 se faisaient, sans changer de valeur. « Mesuré » : joué par des robots sur une copie du code de la vague 2 (appels des hommes, messages, venues). « Calculé » : tiré des nombres de `phone.json`, sans jouer. Le reste est une cible. Un jour de jeu dure 24 min réelles ; toutes les durées ci-dessous sont en temps réel.

## Cibles
| Sujet | Cible | Pourquoi |
|---|---|---|
| Événements | 1 à 2 par demi-heure, 3 au plus. Aucune demi-heure vide dans 95 % des cas | `docs/GDD-TELEPHONE.md`, partie 6 |
| Premier événement | 10 à 12 min | Après le premier cambriolage (8 à 10 min), avant la première offre de contrat (vers 27 min) |
| Chevauchement | Jamais deux événements à la fois. Aucune annonce pendant une vengeance annoncée, une attaque de rue ou une recherche de niveau 2 | Deux urgences à la fois ne se jouent pas |
| Message sans enjeu | 300 s au moins entre deux ; les réponses à un message du joueur ne comptent pas | Partie 3 |
| Écoute, joueur bavard | Premiers signes à 20-35 min, écoute à 40-60 min | Visible en une ou deux sessions |
| Écoute, joueur prudent | Jamais s'il passe ses affaires au jetable ; pas avant 4 h sinon | La prudence doit payer |
| Jetable | 15 à 30 s de gains. Plus cher que son numéro pour un simple appel, moins cher pour un marché | Rentable, mais pas toujours |
| Livraison | Même prix qu'au comptoir, toujours plus lente que d'y aller, mais moins de 10 s de l'attention du joueur | Jamais meilleure en tout |
| Gain d'un événement | 150 $ par minute au plus, 350 $ au plus, et moins de 10 % des gains d'une session | Cambriolage 195 à 268 $ par minute, contrats 217 à 245 $ pour qui rentre déposer |
| Relation d'un ami suivi | 40 en 1 h environ, 65 en 2 à 3 h, 85 en 3 à 5 h | Un palier par session ou deux |
| Ami oublié | Moins de 5 points par heure jouée | « Lentement », partie 2 |
| Batterie | 24 min rangé, jamais vide pour qui passe à la planque ou en voiture toutes les 20 min | Simple ambiance |
| Téléphone ouvert mais ignoré | Mêmes gains que la V4 | Il ne doit rien imposer |

## Déjà mesuré
Parties de 30 min, 5 par case sauf mention.

| Mesure | Résultat |
|---|---|
| Écart entre deux messages sans enjeu | 300 s au moins sur 96 écarts, 324 s en médiane. **Tenu** |
| Messages sans enjeu par demi-heure | 3 à 6 en médiane selon le joueur |
| Cambriolage au début, téléphone fermé puis ignoré (15 parties chacun) | 168 et 161 $ par minute, marge 9 et 11 : aucun écart visible |
| Même chose, prudent puis bavard (5 parties chacun) | 182 et 191 $, marge 10 et 14 : trop peu de parties pour conclure |
| Téléphone en main | 1 min 15 pour le prudent, 3 min pour le bavard |
| Venue d'un homme | 23 s annoncées, 24 s en vrai, 7 s d'écart en médiane, 35 s de retard au pire (78 venues) |
| Sonnerie qui trahit pendant un cambriolage | 0 fois sur 5 parties du bavard, avec 0 à 2 appels reçus chacune : trop peu, à refaire avec les événements |
| Batterie la plus basse | 0 à 79 % selon la partie. Vide pendant 7 min dans 2 parties sur 30, chez le flâneur prudent |
| À pied jusqu'au comptoir le plus proche (60 points de la ville) | receleur 10 s, boutique 16 s, concessionnaire 18 s, avocat 26 s en médiane ; 22 à 42 s pour le dixième le plus loin |
| Depuis la planque | Brocanteur 17 s, Galeriste 39 s, Marin 52 s |

- **La ville est petite** : aucun comptoir n'est à plus d'une minute de course. Une livraison de 90 à 180 s coûte quatre à huit trajets. Elle n'aurait presque jamais d'intérêt.
- **La relation part de 50** : le palier 40 est ouvert dès la rencontre, et 65 arrive en 48 min (calculé).
- **L'oubli prend 12 points par heure**, contre 19 gagnés par un joueur attentif (calculé). Suivre deux amis ferait perdre les quatre autres.

## Valeurs de départ recommandées
Une clé absente de ce tableau garde sa valeur. Seules les valeurs changent, sauf les deux clés à créer.

| Clé de `phone.json` | Actuel | Conseillé | Effet attendu, calculé |
|---|---|---|---|
| `price.jetable` | 40 | 60 | 6 $ par geste. Sur son numéro, un appel louche use 3,8 $ de téléphone neuf, un marché 15 $ |
| `price.normal`, `price.radio` | 150 ; 1 200 | inchangé | 46 s et 5 min de gains |
| `battery.chargePerMinute` | 20 | 40 | Pleine en 2 min 30. Essayé, 5 parties : le cambrioleur tombe à 30 % au lieu de 19 % au pire, rien ne change pour le flâneur |
| `relation.forgetPerMinute` | 0,2 | 0,06 | 3,6 points par heure ; de 65 à 40 en 7 h |
| `friends.startRelation` | **à créer** | 25 | 40 / 65 / 85 en 0,8 / 2,1 / 3,2 h (attentif), 1,9 / 5 / 7,5 h (occasionnel) |
| `deals.delay.rendezvous` | 60 à 120 | 40 à 80 | On finit ce qu'on fait, puis on y va |
| `deals.delay.livraison` | 90 à 180 | 60 à 120 | Reste plus longue que tout trajet à pied jusqu'au comptoir |
| `incidents.first` | 420 | 600 | Premier à 10 min |
| `incidents.interval` | 900 à 1 500 | 780 à 1 260 | 1,7 par demi-heure, 23 min d'écart au pire dans 99 % des cas |
| `incidents.answerTime` | 45 | 90 | Repérer, ouvrir et fouiller une maison prend 82 s au robot (médiane, 40 parties) : à 45 s, on le punirait d'être occupé |
| `incidents.money` | **à créer** | 150 à 350 | Voir ci-dessous |

- **Gardées exprès** : `line.wear` (2, 1, 8), `decayPerMinute` 0,3, `doubtAt` 50, `tapAt` 80. Le bavard voit les premiers signes à 28 min et l'écoute à 45 min, le joueur moyen à 68 et 109 min, le prudent sans jetable à 4 h 10 et 6 h 40 (calculé, 20 appels et 8 marchés par heure pour le bavard).
- **`crime.tapRisk`** : viser 0,15 à 0,35 par contrôle au-dessus de 80, soit 2 à 4 min avant l'écoute en médiane.
- **`care`** : 250 $ pour 5 min gagnées sur une blessure grave. Mauvaise affaire sur une blessure légère (90 s), et c'est voulu.
- **`helpTime`** 180 s : assez, le plus long trajet à pied prend 53 s en courant (120 trajets).
- **Argent des événements** : 150 à 350 $ quand on gagne quelque chose (tuyau, faux numéro, voiture). Payer pour s'en sortir coûte 200 à 400 $. Aider un homme ou un ami ne rapporte pas d'argent, mais de la relation.

## À prévoir dans le code
1. **L'attente entre deux événements se compte depuis l'annonce**, pas depuis la fin. Sinon 3 min de scène s'ajoutent et des demi-heures restent vides.
2. **Six genres possibles au moins à tout moment**, même en début de partie, car un genre ne revient pas avant 90 min. Si aucun n'est possible, réessayer vite (`incidents.retry`).
3. **Achat d'un téléphone avec l'argent sale aussi.** L'argent propre n'arrive que vers 28 min : à 150 $, un téléphone saisi au début serait perdu pour longtemps.

## Comment ce sera mesuré
Quatre joueurs simulés, posés sur les robots de la V4 (cambriolage, contrats) et sur un flâneur sans crime :

| Joueur | Comportement |
|---|---|
| Fermé | Téléphone coupé dans le code : le témoin |
| Ignore tout | Ouvert, jamais touché |
| Prudent | Silencieux, éteint dès le niveau 2 de recherche, un appel toutes les 8 min, affaires au jetable, accepte 7 événements sur 10 |
| Bavard | Sonnerie, un appel toutes les 2 min, répond à tout, une affaire toutes les 5 min sur son numéro |

- Parties de 30 min pour le rythme et les gains, de 90 et 180 min pour l'usure et la relation. 20 parties par case, mêmes graines avant et après, jamais celles qui servent à régler.
- Le gain d'un événement se compte sur la fortune, entre l'accord et la fin, puis en comparant les sessions avec et sans événements.
- Les robots ne téléphonent ni en combat, ni dans une maison, ni recherchés. Ils se rendent aux rendez-vous et aux événements acceptés.
- **Limite** : événements, marchés, jetable, usure et amis n'existent pas encore dans la copie mesurée. La lecture des événements a été essayée sur de faux événements ; les marchés et les faveurs d'amis n'ont pas pu l'être.

# Téléphone, mesures (24 décembre)
Joué par des robots sur une copie figée du code de la vague 3. Marge entre parenthèses. Un joueur « prudent » passe ses affaires au jetable, un « bavard » fait tout sur son numéro.

## Fuite après un seul incident
Téléphone ouvert, vraies balles, 74 à 80 parties par case, graines neuves, valeurs finales. **S'en sort** : la recherche retombe à zéro sans arrestation ni hôpital. Le reste finit arrêté ou à terre.

| Joueur | Un tir vu, à pied | Un tir vu, en voiture | Meurtre devant témoins, à pied | Meurtre, en voiture |
|---|---|---|---|---|
| Début, fuit aussitôt, téléphone éteint | 86 % (4) | 91 % (3) | 81 % (5) | 82 % (4) |
| Début, hésite 10 à 16 s | 85 % (4) | 98 % (2) | 72 % (5) | 85 % (4) |
| Début, reste sur place | 5 % (2) | 21 % (5) | 0 % | 1 % (1) |
| Milieu, fuit aussitôt, téléphone éteint | 82 % (4) | 89 % (4) | 84 % (4) | 82 % (4) |
| Temps pour semer, en médiane | 75 s | 38 s | 95 s | 48 s |

- **Cible atteinte** : au moins deux fois sur trois pour qui réagit vite, presque jamais pour qui reste. Premier agent à 25 m vers 20 s.
- **Le défaut trouvé** : avec `streetShot` à 12, un seul tir vu montait à 12 sur 20. La police ne venait que si un passant appelait, vers 42 s, et rester sur place marchait 70 à 92 fois sur 100. À 21, la patrouille part dès le premier tir.
- **Meurtre par balle** : 47 à 49 de recherche en moyenne, niveau 2 dans 21 à 35 % des fuites seulement. Au niveau 1, on s'en sort environ 9 fois sur 10 ; au niveau 2 ou 3, un peu moins d'une fois sur deux. `streetShotMax` 20 et `shotDelay` 20 ont été essayés : aucun écart sûr (84 % sans changement, 84 % avec le premier, 89 % avec les deux, 226 fuites par essai, téléphone fermé). Gardés à 25 et 15.
- **Téléphone allumé ou éteint** : même résultat sur un seul incident (80 % et 78 à 80 % au début), car il n'est suivi qu'à partir du niveau 2. `search.trace.first` reste à 20 s.
- Limite : le robot voit venir les agents dès qu'ils sont en vue et ne panique pas. Un humain fera sans doute un peu moins bien.

## Cambriolage, réponse allégée
Argent sale par minute, parties de 30 min, téléphone fermé.

| Moment | Avant | Après | Parties par case |
|---|---|---|---|
| Partie neuve | 92 | 85 | 68 |
| Début | 157 (6) | 163 (6) | 68 |
| Milieu | 205 | 206 | 28 |

- **Pas plus rentable** : aucun écart au-delà de la marge. Arrestations au début : 26 avant, 24 après, sur 68 parties. `streetShot` à 21 n'y change rien (166 sur 40 parties).

## Téléphone
| Sujet | Cible | Mesuré | Tenu |
|---|---|---|---|
| Événements par demi-heure | 1 à 2 | 1,7, écart de 17 min en médiane, 20 min pour 9 sur 10, 28 au pire | oui |
| Premier événement | 10 à 12 min | 10 min | oui |
| Demi-heures vides | moins de 5 % | 0 à 2 % téléphone en état de marche. Jusqu'à 25 % chez un cambrioleur dont le téléphone est saisi ou déchargé | en partie |
| Deux événements à la fois | jamais | 0 | oui |
| Pendant une vengeance, une attaque ou une recherche de niveau 2 | jamais | 3 annonces sur 473, toutes chez le cambrioleur bavard | presque |
| Messages sans enjeu | 300 s au moins | tenu sur plus de 1 300 écarts, 6 par demi-heure | oui |
| Bavard qui vole, premiers signes | 20 à 35 min | 29 min en médiane (22 à 64) | oui |
| Bavard qui vole, écoute | 40 à 60 min | 54 min en médiane, 5 parties sur 8 en 90 min | oui |
| Prudent au jetable | jamais écouté | usure 10 au plus sur 80 | oui |
| Prix du jetable | 15 à 30 s de gains | 22 s | oui |
| Livraison | plus lente que le comptoir, moins de 10 s d'attention | 97 à 100 s d'attente, 0 à 4 s d'attention en médiane | oui |
| Rendez-vous | on finit, puis on y va | 39 à 50 s d'attente, 16 à 28 s sur place et en chemin | oui |
| Argent d'un événement | 150 $ par minute au plus | 67 à 77 $ par minute, 166 à 202 $ par réussite, 5 à 7 $ par minute de session | oui |
| Batterie | jamais vide pour qui rentre toutes les 20 min | 47 % au pire en rentrant toutes les 13 min. Vide vers 22 min pour qui ne rentre pas | oui |

- **Gains avec le téléphone** : contrats 156 (13) bavard, 117 (13) prudent, 128 (14) fermé. Cambriolage 127 (24) bavard, 172 (20) prudent, 151 (14) ignoré, 168 (20) fermé, 8 parties chacun : le téléphone n'enrichit pas.

## Amis
Parties de 3 h. Le premier ami rencontré, temps en heures depuis la rencontre. Les six ne se rencontrent pas toujours : 4 à 5 en 3 h, un toutes les 35 à 40 min.

| | 40 | 65 | 85 |
|---|---|---|---|
| Cible | 1 | 2 à 3 | 3 à 5 |
| Avant, joueur qui ne vit que pour eux | 0,3 | 1,1 | 1,9 |
| Après, le même | 0,4 | 1,8 | 1 partie sur 8 en 3 h |
| Après, prudent | 0,7 | plus de 3, relation de 55 au bout de 3 h | plus de 3 |

- Un verre ou un service toutes les 15 min au lieu de 10, 6 points au lieu de 8. Essayé aussi 5 points et 20 min : 65 presque jamais atteint en 3 h.
- **40 arrive un peu tôt** : voulu, le premier service se découvre dans la première session.
- **Avantages** (calculé) : au plus 250 $ de soins ou 400 $ d'adresses par quart d'heure et par ami. Rien ne se vend, sauf la montre offerte une fois à 85.

## Valeurs changées
| Fichier | Clé | Avant | Après |
|---|---|---|---|
| `police.json` | `heat.streetShot` | 12 | 21 |
| `phone.json` | `relation.helped` | 8 | 6 |
| | `friends.favorEvery` | 600 | 900 |

`relation.helped` sert aussi aux événements réussis et aux réponses des amis, et rompre un accord avec un rival coûte 12 points au lieu de 16.

## Vu en passant
- **Plantage rare** dans `ai/arrest.ts`, `thinkArrest` : `b.boss` vaut null et `trackOf` lit son identifiant. Une fois sur 64 parties de contrats.
- Un homme appelé par téléphone reste où il est. Loin du joueur, il bloque le retour à la planque (`equipe_hors_zone`), et près de lui il bloque un contrat discret (`en_vue`) sans que la raison soit claire.

# Vague 6, tranche 1 : les Terrasses

- **Prendre une rue**, robots simples (six hommes, tirent sur le plus proche, sans abri ni pause), 60 parties, adresse 6 puis 9. Les chiffres servent à comparer les rues entre elles, un joueur fait mieux. Repli des Ferrailleurs pas encore compté.

| Rue | Difficulté | Victoires |
|---|---|---|
| Rue de la Gare | 3 | 43 % puis 40 % |
| Allée du Stade | 3 | 47 % puis 53 % |
| Rue des Genêts | 3 | 35 % puis 60 % |
| Rue des Cytises, avec le chef | 4 | 37 % puis 60 % |
| Quai des Brumes | 4 | 68 % puis 78 % |

- **Réglage final, avec le repli** (`docs/grande-carte/outils/prises.mjs`, 5 hommes de niveau 8 avec gilet, 200 à 400 prises par rue) : Stade 77 %, Genêts 70 %, Cytises 50 %. Le tableau ci-dessus date d'avant. Le levier le plus fort est `watch` : un guetteur de moins, ou un cogneur à la place d'une petite frappe, vaut 10 à 25 points. La composition du renfort compte peu.
- **Ferrailleurs** : beaucoup de cogneurs, peu d'armes à feu. `gangBreakThreshold` à 52 : ils ont le temps de se replier, à la moitié des pertes, avant de lâcher.
- **Galerie de nuit** : une nuit éclairée comme le jour laissait 10 s tranquilles devant un rideau dans 28 à 37 % du temps pour les boutiques du centre. Avec `HOMES.venue.night.light` autour de 0,15, essayé dans le moteur : 57 à 90 % pour le supermarché, les parfums, les vêtements et le sport, environ 30 % pour les bijoux et l'électronique, qui restent les plus risqués. Valeur retenue : 0,2.

# Vague 6 : les cinq autres quartiers

Même outil, même robot. Équipe et part de prises réussies, à 7 à 9 points près.

| Quartier | Équipe | Première rue | Deuxième | Chef |
|---|---|---|---|---|
| Fonderies | 5 puis 6 hommes, niveau 8, gilet | Fret 71 % | Fourneaux 68 % | Forges 48 % |
| Corniche, renfort à pied | 5 puis 6 hommes, niveau 8, gilet ; aux Voiles 6, niveau 10 | Mouettes 60 % | Palmes 55 % | Voiles 43 % |
| Cèdres, renfort à pied | 6 hommes, niveau 10, gilet | Ifs 69 % | Avenue 55 % | Manoir 49 % |
| Affaires, `coordonne` | 6 hommes, niveau 11, gilet lourd | Notaires 61 % | Change 58 % | Trésor 43 % |
| Vieille Ville, `coordonne` | 6 hommes, niveau 12, gilet lourd | Tisserands 63 % | Chapelle 59 % | Le Doyen 31 % |

- **Durée** : une rue tombe après 20 s de zone tenue sans dispute. Agrandir `capture` de 3 à 5 m de chaque côté est ce qui allonge le combat ; ajouter des vagues ne suffit pas.
- Corniche et Cèdres remesurés avec le renfort en voiture : voir « Corniche et Cèdres, renfort en voiture » plus bas.

## Remesure du 29 décembre, avec passants et police

Le chef entre toujours, les hommes sans place reviennent, le Cercle manœuvre à moins de 22 m, postes déplacés. Remplace le tableau ci-dessus, sauf Corniche et Cèdres. « Valeurs d'avant » : nouveau code, 100 essais, marge de 10 points. « Valeurs retenues » : 200 ou 240 essais sur des graines neuves, marge de 6 à 7 points.

| Rue | Visé | Valeurs d'avant | Valeurs retenues | Durée si gagnée | Réglage |
|---|---|---|---|---|---|
| Cytises | 40 à 50 % | 39 % | 49 % | 43 s | une vague de renfort, 2 cogneurs et 1 docker |
| Forges | 40 à 50 % | 37 % | 50 % | 56 s | aucun : l'écart est du hasard ou du code |
| Trésor | 40 à 50 % | 60 % | 47 % | 52 s | guetteurs 4 gardes et 1 mitrailleur, un mitrailleur de plus au renfort |
| Gare | 40 à 50 % | 23 % | 45 % | 45 s | un guetteur mitrailleur au lieu de deux |
| Casino | 40 à 50 % | 51 % | 52 % | 56 s | un garde de plus au renfort |
| Conteneurs | 40 à 50 % | 61 % | 49 % | 44 s | renfort de 6 au lieu de 4 |
| Poterne, le Doyen | 25 à 35 % | 11 à 14 % (dev-ia) | 28 % | 94 s | 9 gardes, 5 guetteurs gardes, un seul renfort de 2 |
| Notaires | 60 à 70 % | 68 % | 67 % | 36 s | aucun |
| Change | 50 à 60 % | 41 % | 54 % | 54 s | guetteurs 3 gardes et 2 mitrailleurs |
| Tisserands | 60 à 70 % | 47 % | 71 % | 45 s | un guetteur garde de moins |
| Chapelle | 50 à 60 % | 56 % | 56 % | 35 s | aucun |
| Moulin | 50 à 60 % | 92 % | 80 %, **non tenu** | 22 s | un mitrailleur de plus et une vague de plus au renfort |
| Lumière | 60 à 70 % | 46 % | 65 % | 21 s | 3 guetteurs au lieu de 4, renfort de 2 |

- **Moulin** : le combat finit en 22 s, avant que le renfort pèse. Avec une équipe plus modeste (niveau 4, trois pistolets et une batte), 69 %, dans la cible de la V3 (65 à 70 %, chef et 3 hommes). Cette équipe a été ajoutée après coup.
- **Le Doyen** : 71 s en moyenne, victoires et défaites. Les victoires seules dépassent un peu les 90 s visées. Plus d'effectif au premier rang allonge peu, mais `watch` décide du taux.
- **`gang` règle aussi la défense** (x 0,8) : alléger `gang` à la Poterne montait sa défense à 80 %. On allège donc `watch` et `reinforcement`.

Défenses, même banc, ancien code puis nouveau, 200 essais (280 pour la Poterne après). Marge de 7 à 9 points par case : un écart de 5 points n'est donc pas prouvé, dans un sens ni dans l'autre.

| Rang | Rue | Avant | Après |
|---|---|---|---|
| 1 | Acacias | 64 % | 69 % |
| 2 | Moulin | 69 % | 68 % |
| 3 | Gare | 95 % | 95 % |
| 4 | Brumes | 64 % | 67 % |
| 5 | Docks | 82 % | 84 % |
| 6 | Conteneurs | 87 % | 83 % |
| 7 | Casino | 67 % | 69 % |
| 8 | Change | 64 % | 68 % |
| 9 | Trésor | 52 % | 57 % |
| 10 | Poterne | 65 % | 70 % |

## Deuxième remesure du 29 décembre, nouvelles réactions des chefs

Même banc, passants et police. Remplace les chiffres de prise ci-dessus pour ces rues. Marge de 5 points à 300 essais, 8 points à 150. Le banc de dev-ia donne 5 à 8 points de plus que celui-ci sur les mêmes valeurs (Trésor 71 contre 67, Poterne 21 contre 13).

| Rue | Visé | Avant réglage | Retenu | Essais | Durée si gagnée | Réglage |
|---|---|---|---|---|---|---|
| Poterne, le Doyen | 25 à 35 % | 13 % | 30 % | 600 | 84 à 91 s | guet : 1 mitrailleur au lieu de 3 |
| Trésor, Sorel | 45 à 55 % | 67 % | 48 % | 600 | 48 s | guet : 3 gardes, 1 tireur, 3 mitrailleurs, au lieu de 4 gardes et 1 mitrailleur |
| Cytises | 40 à 50 % | | 40 % | 150 | 45 s | aucun |
| Forges | 40 à 50 % | | 41 % | 150 | 61 s | aucun |
| Gare | 40 à 50 % | | 53 % | 150 | 48 s | aucun |
| Conteneurs | 40 à 50 % | | 54 % | 150 | 44 s | aucun |
| Casino | 40 à 50 % | | 48 % | 150 | 49 s | aucun |
| Change | 50 à 60 % | | 56 % | 150 | 49 s | aucun |
| Notaires | 60 à 70 % | | 65 % | 150 | 35 s | aucun |

- **Défenses**, 200 essais, `gang` inchangé : Trésor 57 %, Poterne 77 %. La Poterne était à 70 % avant les nouvelles réactions.
- **Trésor** : un deuxième tireur dans `gang` fait tomber sa défense de 59 à 29 %. L'effectif total n'a donc pas bougé, seule la part déjà en place change.
- **Ordre du guet** : les guetteurs prennent les postes dans l'ordre de `watch`. Un garde de plus ou de moins décale tous les autres, d'où des sauts de 20 points. Remesurer après chaque changement.

## Corniche et Cèdres, renfort en voiture (29 décembre)

Même banc, passants et police, séries cumulées. Marge d'environ 4 points à 500 ou 600 essais, 6 à 300, 8 à 150. Deux réglages au plus par rue. La voiture arrive dans 8 à 10 prises sur 10.

| Rue | But de prise | Avant | Retenu | Essais | Durée si gagnée | Défense | Réglage |
|---|---|---|---|---|---|---|---|
| Mouettes | 60 à 70 % | 57 % | 57 %, **juste sous le but** | 300 | 36 s | 34 % (150) | aucun, deux essais moins bons |
| Palmes | 50 à 60 % | 56 % | 56 % | 300 | 38 s | 44 % (150) | aucun |
| Voiles, Valcourt | 40 à 50 % | 52 % | 52 %, **juste au-dessus** | 600 | 51 s | 69 % (300) | aucun, deux essais moins bons |
| Ifs | 60 à 70 % | 63 % | 63 % | 300 | 60 s | 84 % (300) | aucun |
| Avenue des Cèdres | 50 à 60 % | 49 % (150) | 55 % | 600 | 46 s | 64 % (300) | un garde de moins au guet, renfort de 4 soldats et 2 gardes |
| Manoir, d'Aubrac | 40 à 50 % | 26 % (300) | 34 %, **trop dur** | 500 | 62 s | 84 % (350), 77 % avant | un garde de moins au guet, un tireur de moins dans `gang` |

- **Défenses des Mouettes et des Palmes** : les plus dures de la ville, mais ce n'est pas nouveau : 23 et 36 % sur l'ancien code (120 essais). La cause est le tireur des vagues. Sans lui dans `gang`, elles passent à 68 et 74 %. Mis au guet à la place, il fait tomber la prise à 37 et 11 %.
- **Renfort** : aux Voiles, un homme de plus dans la voiture ne change rien (53 %).

Défenses des autres rues à chef, 100 essais, marge de 10 points : Cytises 74 %, Forges 81 %, Gare 96 %, Conteneurs 87 %, Casino 76 %.

## Mouettes et Palmes sans tireur (29 décembre)

| Rue | `gang` | Défense, but 55 à 75 % | Avant | Prise, but | Mesurée, voiture lente |
|---|---|---|---|---|---|
| Mouettes | 6 soldats, 3 gardes | 63 % (400 essais) | 34 % | 55 à 70 % | 63 % (200) |
| Palmes | 5 soldats, 4 gardes | 66 % (400) | 44 % | 50 à 62 % | 69 % (200), **un peu facile** |

- **Prises provisoires** : la voiture des Marquis va partir dès le début du combat. Les six prises de la Corniche et des Cèdres seront réglées ensuite, Manoir compris.
- **Palmes, réserve** : 6 soldats et 4 gardes donnent 56 % en prise et 55 % en défense, tout en bas du but.
- **Manoir, essais sans suite** (200 essais chacun, prise) : guet sans tireur 37 %, un garde de moins dans `gang` 38 %, deux soldats au guet au lieu de trois 31 %. Valeurs inchangées, 34 %.

## Corniche et Cèdres, voiture dès le début du combat (29 décembre)

Remplace les prises de ces deux quartiers plus haut. Voiture des Marquis et circulation finales, passants et police. Marge de 4 points à 600 essais, 6 à 300. La voiture vient dans presque toutes les prises.

| Rue | But de prise | Avant réglage | Retenu | Essais | Durée si gagnée | Défense, but 55 à 85 % | Réglage |
|---|---|---|---|---|---|---|---|
| Mouettes | 55 à 70 % | 56 % | 65 % | 600 | 39 s | 68 % (200) | `gang` : 5 soldats au lieu de 6 |
| Palmes | 50 à 62 % | 55 % | 55 % | 300 | 40 s | 66 % | aucun |
| Voiles, Valcourt | 40 à 54 % | 50 % | 50 % | 300 | 50 s | 69 % | aucun |
| Ifs | 60 à 70 % | 65 % | 65 % | 300 | 54 s | 84 % | aucun |
| Avenue des Cèdres | 50 à 60 % | 48 % | 48 %, **non tenu, de 2 points** | 600 | 48 s | 64 % | renfort de 3 soldats et 1 garde au lieu de 4 et 2 |
| Manoir, d'Aubrac | 36 à 45 % | 36 % | 40 % | 600 | 56 s | 84 % | guet sans garde, renfort de 2 soldats |

- **Avenue** : deux réglages, renfort plus léger (49 %) puis un soldat de moins en garnison (48 %), sans effet. Le renfort et l'effectif n'y décident pas du combat ; reste le guet.
- **Renfort d'un seul homme** : il vient à pied, la voiture disparaît. Garder au moins 2 hommes au renfort des Marquis.
- Seule la défense des Mouettes a été remesurée ici : les autres garnisons n'ont pas changé.

## Gros coups, départ et cadeaux (29 décembre)

Prises **mesurées** dans la simulation, 40 parties par ligne, gardes déjà battus ; objets vendus à 60 %. Durées et règle des 25 % **calculées**.

| Coup | Délai | Heures | Police après l'alerte | Argent sale | Objets, à 60 % | Total avec un grand sac | Durée estimée |
|---|---|---|---|---|---|---|---|
| Train sans camionnette | 2 jours | 22 h à 4 h | 120 s, niveau 1 | 540 $ | 4,4 pour 430 $ | **970 $**, 250 matériaux, 1,9 arme | 8 min |
| Train avec camionnette | | | | 1 090 $ | 6,8 pour 630 $ | **1 720 $**, 510 matériaux, 3,6 armes | 8 min |
| Coffre, 6 casiers | 6 jours | 22 h à 5 h | 40 s, niveau 3 | 7 220 $ | 3,1 pour 320 $ | **7 550 $**, environ 5 000 $ à 4 casiers | 10 min |
| Vente, 3 lots | 4 jours | 19 h à 1 h | 30 s, niveau 2 | 0 | 3 pour 1 150 $ | **1 150 $**, œuvre rare 40 fois sur 40 | 8 min |
| Vente, 5 lots | | | | 0 | 4,3 pour 1 350 $ | **1 350 $** | 8 min |

- **Le sac limite la prise** : ce qui ne tient pas est perdu. Les poches seules font tomber le train avec camionnette à 1 290 $ et la vente à 860 $. Pour cela la vente donne surtout des bijoux en écrin (1 place) au lieu de tableaux et d'antiquités (3 et 4 places) : avant, les lots 4 et 5 ne rapportaient que 30 $.
- **L'argent va droit dans la poche** du personnage : le butin porté affiche 0 $, c'est normal. Les matériaux et les armes, eux, sont portés jusqu'au retour.
- **Règle des 25 %**, sur une séance entière : faire les trois dès qu'ils reviennent donne environ 280 $ par minute au lieu de 250, soit 12 % de plus. Pendant le coup lui-même, le coffre rapporte trois fois plus que le reste : c'est son délai de 6 jours qui le retient.
- **Le coffre est la plus grosse prise du jeu** : le fourgon donne 2 700 $, la bijouterie 1 230 $.
- **Partir** : `require2`, 6 quartiers et 30 biens. Les 30 moins chers coûtent 534 000 $. `require` reste l'ancienne règle, pour reconnaître le droit des anciennes parties.
- **Cadeaux** : prix toujours au-dessus de la meilleure revente, on ne gagne rien à acheter pour revendre.

## Voies corrigées de trois rues (29 décembre)

L'étendue des Mouettes, de l'avenue des Cèdres et des Hauts-Fourneaux a grandi, et la ville compte 900 habitants. Passants et police, marge de 6 points à 300 essais, 4 à 600. Remplace les mesures plus haut.

| Rue | But de prise | Avant | Mesurée | Essais | Défense, but 55 à 85 % | Réglage |
|---|---|---|---|---|---|---|
| Mouettes | 55 à 70 % | 65 % | 64 % | 300 | 65 % (300) | aucun |
| Avenue des Cèdres | 50 à 60 % | 48 % | 41 %, puis **58 % réglée** | 600, puis 600 | 63 % (300), 61 % réglée (300) | guet sans garde du corps |
| Ifs | 60 à 70 % | 65 % | 63 % | 300 | non remesurée | aucun |
| Manoir, d'Aubrac | 36 à 45 % | 40 % | 48 %, 3 points au-dessus | 300 | non remesurée | aucun |
| Hauts-Fourneaux | pas de but écrit | 68 % | 63 % | 300 | non remesurée | aucun |

- **Avenue** : le guet décide du combat, comme aux autres rues. Un soldat de moins au lieu du garde : 63 %, trop facile. La prise gagnée passe de 46 à 33 s.

## Maisons, biens et receleurs des quartiers neufs (29 décembre)

Le niveau fixe tout : serrure, alarme, habitants, nombre de pièces, donc butin. Ordre de `houses` et identifiants figés.

| Maisons neuves | Nombre | Niveau | Butin moyen | Fouilles | Avec alarme | Habitants |
|---|---|---|---|---|---|---|
| Lilas | 25 | `moyen` | 1 540 $ | 9 | 7 | 54 |
| Cèdres, `guarded` | 8 | `luxe` | 3 710 $ | 19 | 8 | 14 |
| Campagne | 6 | `modeste` | 1 160 $ | 7 | 0 | 9 |
| Corniche | 4 | `luxe` | 2 050 $ | 10 | 4 | 5 |

Repère, les 40 d'origine : `modeste` 1 050 $, `moyen` 1 280 $, `luxe` 2 270 $. Les villas des Cèdres paient plus parce qu'elles sont grandes ; leur garde n'existe pas encore dans le code.

- **Biens 36 à 40** : liste `buildings` de `estate.json`, après `flats`. Prix et loyer de leur genre, comme `bien_01` à `bien_20`.
- **Receleurs** : `loves` fixe ce que chacun paie mieux. Bricoleur, électronique, jusqu'à 72 % ; Antiquaire, art, 70 % ; Garagiste, contenu des maisons, 72 %. Le reste, 4 points de moins que chez les trois anciens, qui montent à 74 % sur un goût qui change chaque jour.

## À revoir à la vague 7

- Défenses trop faciles des rues à chef, 100 essais : Gare 96 %, Conteneurs 87 %, Forges 81 %.
