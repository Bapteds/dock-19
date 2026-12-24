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
| Négligé : devant des passants, arme gardée | 7 sur 40 (17 %) | **21 sur 40 (52 %)** |
| dont quelqu'un a vu et parlé | 7 sur 19 | **19 sur 19** |
| dont personne n'a parlé | 0 sur 21 | 2 sur 21 |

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
