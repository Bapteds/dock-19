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

- `watch` règle une rue en ville sans toucher au menu. Mais les guetteurs du Moulin s'entendent depuis les Acacias : un troisième y fait perdre 15 à 20 points. En laisser deux.
- Une prise gagnée dure 21 à 27 s, car la zone se tient 20 s. Des hommes en plus font des blessés, pas de la durée.
- Police niveau 3, équipe de 4 à pied : fuir dès l'annonce ou en voiture sauve l'équipe ; fuir en la voyant, 39 à 100 % selon le lieu ; rester, moins de 20 %.
- Parrain : un seul soldat de renfort (`reinforcement`). 60 % sur 640 parties, contre 51 % avec deux. Les cases « faible » et « en fonçant » datent d'avant ce réglage. Remplacer son tireur par un soldat le rend trop facile (72 % en baissant aussi ses points de vie à 200).
- Entrepôt, 6 hommes de niveau 8 : 100 % de réussite, environ 20 % de vie perdue, rue des Docks tenue ou non.
- Bijouterie, 6 hommes de niveau 8, équipement moyen : 29 % de vie perdue depuis le relais du Marché, 16 % depuis celui du Casino. La police arrive 60 s après l'alarme : `alarmDelay` (26) plus `arrivalDelay` du niveau 2 (34). Changer l'un oblige à revoir l'autre.
- Bijouterie : `openTime` (13,5) est très sensible. À 13 la fuite est calme, à 14 l'équipe perd 40 %. À deux ou trois fouilleurs, on repart avant la police : 13 à 28 % de vie perdue, presque tout à cause des tireurs.

# V3, première passe calculée
**Rien ici n'est mesuré en jeu.** La simulation V3 s'écrivait en même temps : les chiffres viennent d'un modèle de calcul et d'hypothèses de temps humains. Seuls les meubles des 40 intérieurs et les distances sont ceux de la vraie carte. Les gains de la V2 sont ceux mesurés plus haut. À remplacer par une passe mesurée.

## Gain par activité
En dollars sales par minute passée à l'activité, une fois lancée. Référence : 217 à 237 $ par minute en V2.

| Activité | Avant | Maintenant | Ce que ça suppose |
|---|---|---|---|
| Missions V2 au menu, paies déduites | 214 | 214 | 4 hommes, 23 $ de paies par minute |
| Missions V2 en ville avec 2 / 3 hommes | 152 / 119 | 191 / 178 | part de 6 % par homme au lieu de 15 % |
| Cambriolage, début (Banlieue, sac) | 73 à 75 | 185 à 188 | 3 min 30 par vol, revente comprise |
| Cambriolage, milieu (toute la ville, perceuse) | 201 à 352 | 203 à 241 | maisons déjà volées une fois |
| Cambriolage, fin (grand sac, Galeriste) | 240 à 435 | 229 à 281 | effraction 10, protection 2 |
| Commerces et passants braqués | 66 à 91 | 168 à 234 | 39 à 54 % des victimes obéissent |
| Tournée de racket, somme juste | 135 | 203 | 7 commerces en 5 min 40, une fois tous les 3 jours |
| Équipe à distance, 3 missions, 6 à 8 hommes | 29 à 40 | 210 à 221 | paies déduites, chances supposées ci-dessous |

- Fourchettes du cambriolage : maisons prises au hasard, puis les meilleures seulement.
- Au milieu de chaque fourchette, l'écart entre activités est de 24 % au début (221 contre 178).
- **En fin de partie, la limite de 25 % n'est pas tenue.** Le cambriolage (255) dépasse de 27 % le racket et le braquage à la volée (200), et de 43 % une mission V2 en ville avec 3 hommes (178). Aux bornes hautes, l'écart est plus grand.
- Hors de la règle : défendre et surveiller (utilité), attaquer une rue (59 $ par équipe, la rue fait le reste), une équipe de 4 hommes (148 $), le racket passif, les loyers, le vol de voitures.
- Jouer et faire tourner l'équipe en même temps additionne les deux gains.
- La fin de partie V2 (fourgon, bijouterie, livraisons) n'a jamais été mesurée en gain par minute.

## Paliers
| Palier | Cible | Calcul |
|---|---|---|
| Premier cambriolage | 10 min | 9 à 10 min : épicerie 4 min, sortie et trajet 1 min 30, repérage, serrure et fouille 2 min 30, retour et menus 1 min 30 |
| Blanchiment réglé | 25 min | vers 25 min : il faut le garage, donc une rue |
| Premier argent blanchi | 25 min | **28 min** : le blanchiment passe à minuit, soit 4, 28, 52 min de jeu |
| Premier bien, studio à 6 500 $ | 1 h 30 | 1 h 16 à 1 h 51 |
| Première villa, 200 000 $ | 15 h | 14 h pour un joueur moyen ; de 11 h (n'achète que 3 biens) à 19 h (9 biens, 3 voitures, joue lentement) |

La nuit hors ligne n'est pas comptée : elle donne de l'argent propre et avance la villa.

## Hypothèses à vérifier d'abord
- **Vol** : trajet 20 à 35 s, 6 s de déplacement et de choix par meuble, 75 s de sortie, revente et menus. 10 à 34 % des vols écourtés selon le niveau, 5 points de plus par protection.
- **Missions à distance** : réussite de 80 % (racket), 70 % (cambriolage, escorte), 60 % (attaque) ; 130 m de trajet. La formule de `forecast` n'existait pas. `cambrioler.power` passe de 14 à 10, car les hommes ont 1 en effraction.
- **`demand.cooldown`** compte par victime. S'il est commun à toutes, le braquage à la volée ne vaut plus rien.
- **Racket** : la somme juste est `amount[0] + (amount[1] - amount[0]) × fairShare`, comme dans `player/services.ts`, soit 180 $. Elle coûte 36 de richesse, trois jours en rendent 42. Exiger 300 $ ruine le commerçant au troisième passage.
- **Rythme** : V2 mêlée à la V3 environ deux fois plus lente que la V2 seule ; 130 à 165 $ sales par minute pour le joueur, menus compris, et 45 à 140 $ pour l'équipe.
- Le revenu des rues reste propre, comme dans `business.ts`. S'il devenait sale, le premier bien passerait à 1 h 40 et la villa reculerait de 30 min à 2 h.

## Choix
- **Niveaux de maison** : les multiplicateurs vont de 1 à 1,1 seulement. Le luxe rapporte déjà plus par ses meubles ; avec les anciens (0,6 à 3), il gagnait 6 à 9 fois plus que le modeste.
- **Coffre** : moins d'argent et 30 s de perceuse, sinon il dominait toute la fouille.
- **Receleurs** : mêmes prix pour les trois. La Galeriste apporte un plafond plus haut.
- **Blanchiment** : 500 $ par jour dès le garage, pour atteindre le jalon au premier passage. Les niveaux de business comptent moins, les biens plus.
- **Rénovation** : 20 % du prix pour 18,7 % de plus à la revente. Avant, rénover puis revendre rapportait.
- **Avocat fiscal** : 1 200 $. À 800 $, dépasser la limite avec lui était rentable.
- **Peine** : à 60 de recherche, 550 $ propres ou 162 s. Les deux se valent, la peine coûte en plus de la loyauté.
- **Cachette** : 3 % de risque de vol par jour, un quart de la somme. L'interface doit le dire, sinon cela passera pour un bug.

## Leviers pour la passe mesurée
1. Cambriolage : `goods.json`, `value`, puis `finance.json`, `rate`.
2. Équipe : `remote.json`, `money`, une fois les vraies chances connues.
3. Premier bien : prix du studio. Il avance par sauts de 24 min, à chaque minuit.
4. Villa : son prix ; 20 000 $ valent 30 à 50 min.
