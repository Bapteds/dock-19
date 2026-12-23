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
