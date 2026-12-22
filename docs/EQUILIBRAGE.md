# Équilibrage de la V1

## Intentions
- Combat tendu : un homme sans protection tombe en 2 à 4 balles. Courir dans la zone sans s'arrêter, c'est perdre. Avancer à couvert et concentrer le tir, c'est gagner le plus souvent.
- Une arme, un rôle : pistolet jusqu'à 11 m, fusil à pompe sous 6 m, pistolet-mitrailleur sous 8 m et pour clouer au sol, batte au contact, silencieuse et sans munitions.
- Le gang lâche prise quand la moitié aux deux tiers des siens sont tombés.
- L'argent vient surtout des missions, le passif couvre les paies. Il y a toujours un achat à une mission près.

## Chiffres clés
Secondes pour mettre à terre un homme de 100 PV, tireur de niveau 5, à découvert / couverture basse / haute :

| Arme | Balles ou coups | 3 m | 10 m | 15 m |
|---|---|---|---|---|
| Pistolet | 3 à 4 | 5,0 / 9,1 / 15,7 | 5,0 / 9,1 / 15,7 | 6,7 / 12,7 / 21,8 |
| Fusil à pompe | 1 à 3 | 2,5 / 4,6 / 7,9 | 9,2 / 17,5 / 30,1 | hors de portée |
| Pistolet-mitrailleur | 3 à 4 | 3,4 / 6,4 / 11,0 | 4,6 / 9,4 / 16,2 | 12,7 / 42,5 / 42,5 |
| Batte | 2 à 3 | 2,7 au contact | | |

Le gilet ajoute environ une balle, sauf contre le fusil à pompe.

Victoires avec le vrai moteur, 200 parties par case. « Fonce » : court jusqu'à la zone sans s'arrêter. « S'arrête et tire » : avance vite, tire à 14 m sans chercher de couverture. « Se couvre » : avance groupé de couverture en couverture, tir concentré.

| Équipe | Fonce | S'arrête et tire | Se couvre |
|---|---|---|---|
| Acacias, 3 hommes de départ | 9 % | 74 % | 74 % |
| Acacias, 4 hommes | 55 % | 96 % | 93 % |
| Moulin, 3 de départ | 0 % | 25 % | 20 % |
| Moulin, 4 hommes, tir 5 | 1 % | 60 % | 44 % |
| Moulin, 5 hommes, tir 6-7, armes variées | 5 % | 81 % | 70 % |
| Gare, les mêmes 5 hommes | 0 % | 55 % | 35 % |
| Gare, 6 hommes, tir 7-9, 2 gilets | 0 % | 80 % | 54 % |

- Prise de rue en 45 à 55 s, dont 15 à 45 s d'échange de tirs (médianes, robot qui se couvre). Un joueur qui met en pause sera plus lent.
- Marge d'erreur : environ 7 points. Limite connue : s'arrêter pour tirer vaut autant ou mieux que se couvrir. Seule la charge sans arrêt est punie. À revoir en jouant.
- Contre-attaque gagnée (robot qui se couvre) : 79 % à 3 et 98 % à 4 aux Acacias, 74 % à 5 au Moulin, 93 % à 6 à la Gare.
- Braquage à 3 : 95 à 100 % de réussite, jauge vers 20-25, jamais le niveau 2. La Gare atteint le niveau 2 dans 74 % des prises.
- Police : arrivée 28 s après le niveau 1, 25 s après le niveau 2. Sortir de l'épicerie en courant prend environ 12 s.
- Butin moyen : épicerie 985 $ et 30 matériaux (caisse seule 350 $), Acacias 260 $, Moulin 410 $, Gare 965 $ (caisses et corps fouillés).
- Coûts : dortoir 385, 675, 1 180 puis 2 065 $ ; recrue 155 à 350 $ ; paie d'environ 58 $ par homme toutes les 10 min.
- Passif avec 2 rues, garage et bar : 64 $ par minute, contre 35 $ de paies pour 6 hommes.
- Garage du niveau 0 au 10 : 2 530 $. Bar : 3 410 $.

## Chronologie visée
Calculée sur des butins moyens et des missions réussies, pas mesurée en jouant.

| Minute | Événement | Jalons |
|---|---|---|
| 4 | Premier braquage, dortoir 2, 4e homme, atelier | 2 |
| 8-9 | Deuxième braquage, infirmerie, dortoir 3 | 2 |
| 12 | Rue des Acacias, garage, 5e homme | 4 |
| 16 | Troisième braquage | 4 |
| 20 | Rue du Moulin, bar | 4 |
| 24 | Contre-attaque repoussée, dortoir 4, 6e homme | 5 |
| 30 | Objet rare probable (environ 65 % à 24 min) | 5 ou 6 |

Après un échec : le braquage revient en 4 min, les candidats en 5 min, et `economy` fournit toujours un homme et une arme.

## Les 5 leviers à bouger en premier
1. **Une rue trop dure ou trop facile** : `streets.json`, `gang` et `reinforcement`. Un homme de plus ou de moins change beaucoup le résultat.
2. **Le gang fuit trop tôt ou trop tard** : `ai.json`, `gangBreakThreshold` (69), avec `moraleWeight` dans `enemies.json`. Baisser le seuil rend tout plus dur.
3. **Combats trop rapides ou trop lents** : `combat.json`, `hit.base` (0,38). Pour l'ennemi seul : `skills.tir` dans `enemies.json`.
4. **Progression trop lente** : `loot.json`, argent et matériaux de `coffre_fort`, puis `braquage.cooldown` (240 s) dans `missions.json`.
5. **Police trop présente** : `police.json`, `heat.shot` (0,5, seuls les tirs de l'équipe comptent), puis `arrivalDelay`.
