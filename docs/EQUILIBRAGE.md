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

Victoires, vrai moteur, 300 parties par case (marge d'environ 5 points). Les robots jouent moins bien qu'un humain qui utilise la pause.

| Prise | Rush | Couverture | Couverture + angles |
|---|---|---|---|
| Acacias, 3 hommes de départ | 32 % | 69 % | 63 % |
| Acacias, 4 hommes | 56 % | 89 % | 89 % |
| Moulin, 5 hommes, tir 6-7 | 21 % | 73 % | 70 % |
| Gare, 6 hommes, tir 7-9, 2 gilets | 7 % | 66 % | 70 % |

- Défenses, robot à couvert : Acacias 69 % à 3 et 94 % à 4, Moulin 76 % à 5, Gare 85 % à 6. Durée 35 à 45 s.
- Un gang qui craque annule les vagues suivantes. Les deux vagues arrivent donc à 14 s d'écart : plus espacées, la seconde ne vient presque jamais. Des vagues plus grosses rendent la défense plus facile, car le moral casse plus vite.
- Prudent (retraite dès qu'un tiers de l'équipe est tombé, blessés portés), hommes à terre / morts par mission : Acacias à 4 0,54 / 0,28, Moulin 1,13 / 0,72, Gare 1,62 / 1,15. Aucun mort dans les victoires.
- Partie entière simulée : 0,47 homme à terre et 0,32 mort par mission.
- Braquage à 3 : 97 % en jouant proprement, sortie en 59 s, police croisée dans 9 % des cas. En traînant 40 s de plus : 83 %, police dans 98 % des cas, niveau 2 dans 76 %, 0,44 mort.

## Économie
- Gains moyens d'une victoire : épicerie 725 $, Acacias 300 $, Moulin 470 $, Gare 670 $. Défenses : 115 à 165 $.
- Coûts : dortoir 595, 1 041 puis 1 822 $ ; recrue 300 à 490 $ ; paie d'environ 58 $ par homme toutes les 10 min.
- Passif avec 3 rues, garage et bar au niveau 1 : 37 $ par minute, contre 35 $ de paies pour 6 hommes.
- Nuit de 8 h à 50 %, tout conquis : 9 900 $ avec les business au niveau 3, 15 700 $ au niveau 10 (avant : 21 900 et 34 000 $). C'est environ un tiers de tout ce qui reste à acheter, et cela ne donne ni objets ni jalons.

## Rythme estimé
60 parties simulées, économie comprise, temps humains supposés (pause, préparation, bilan). Médianes. À refaire avec la ville ouverte.

| Minute | Événement |
|---|---|
| 4 | Premier braquage, dortoir 2 aussitôt |
| 8-9 | Deuxième braquage, 4e homme, atelier |
| 12 | Rue des Acacias, dortoir 3 |
| 15-17 | Infirmerie, garage |
| 18-20 | Rue du Moulin, bar |
| 25 | Première contre-attaque repoussée |
| 30 | 6 jalons, 5 hommes, 1 à 2 rues |

Il manque au plus 313 $ pour l'achat le moins cher dans 9 cas sur 10 : moins d'un braquage.

## Les 5 leviers à bouger en premier
1. **Une rue trop dure ou trop facile** : `streets.json`, `gang`. Un homme de plus ou de moins change beaucoup le résultat.
2. **Le gang fuit trop tôt ou trop tard** : `moraleWeight` dans `enemies.json`. Le mitrailleur (7) règle surtout la Gare. Ne pas baisser `frappe` sous 16 : deux chutes ne suffiraient plus aux Acacias, et le taux perd 10 à 20 points.
3. **Rush trop rentable** : `combat.json`, `hit.targetCrouched` (-0,1). Plus bas, il protège qui est à l'abri, donc punit la charge. `ai.awarenessPerSecond` la punit aussi, mais gêne tout le monde.
4. **Police trop présente en prise de rue** : `police.json`, `heat.shot` (0,35). Elle pèse sur les combats longs, donc sur le joueur prudent.
5. **Progression trop lente** : `loot.json`, `coffre_fort`, puis `braquage.cooldown` (120 s) et `recruits.costBase` (240).
