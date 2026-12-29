# Mesures de la grande carte

## Refaire les mesures
```
node tools/measure.mjs --passes=2 --comparer=docs/grande-carte/MESURES.md
```
Environ 7 minutes, sans rien d'autre qui tourne. La comparaison lit le résultat de départ au bas de ce fichier et ne montre que les écarts de plus de 10 %.
Une ou plusieurs scènes : `--scenes=rue,trajet`. Scènes en plus : `--ajout=fichier.mjs` (format en tête du script). Vues de référence : `--captures=dossier`.
Le résultat va dans `captures/mesures.json`, hors dépôt.

## Conditions du départ
- 27 décembre 2026, commit `5c45421`, Apple M2 (MacBook Air), Chrome 159.0.8154.113 sans fenêtre, vraie carte graphique (Metal). Charge du Mac au début : 2,04.
- Page 1440 × 900, écran Retina (dpr 2). Qualité « haute » : le jeu plafonne à 1,4 point par pixel, donc image de 2015 × 1260. L'échelle automatique est restée à 1 : la définition n'a jamais été baissée pour tenir la cadence.
- Jeu construit pour la production, dans un dossier temporaire, avec une seule ligne de plus : l'accès `window.clan` du développement. Serveur local, port 5391.
- Page neuve et cache vide pour chaque scène, même graine de partie, 3 s de mise en route, 2 passes, moyenne des deux.

| Scène | Durée | Contenu |
|---|---:|---|
| Planque | 25 s | partie neuve, personne ne bouge |
| Rue de Banlieue | 40 s | 13 h, sec, rue des Acacias, il court avec 3 hommes |
| Centre | 40 s | 23 h, pluie, sol mouillé (reflets), boulevard Lumière, il court |
| Combat avec police | 40 s | 22 h, rue de la Gare, gang et police au niveau 3, il tire à la souris |
| Trajet | 50 s | 18 h, voiture sportive conduite par l'ordre `conduire`, du bout de la Banlieue (6 ; 20) au bout du Port (236 ; 166), puis retour |

Tenu fixe par le script pour que la charge ne varie pas : l'heure, la météo, le niveau de recherche, la place de départ. La vie de tout le monde est remise au maximum à chaque image ; un homme peut quand même tomber d'un coup.

## Tableau de départ
Premier chargement : **2,43 s** et **11,51 Mo** sur le réseau (13,52 Mo une fois décompressé), 190 fichiers. Médiane de 10 chargements, réseau local : en vrai, ajouter le temps de téléchargement.

| Mesure | Planque | Rue de Banlieue, 13 h, sec | Centre, 23 h, pluie | Combat avec police, 22 h | Trajet en voiture, ouest-est |
|---|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 59,65 | 59,75 | 59,75 | 60 |
| Image médiane (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 |
| Image, 99e centile (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 |
| Pire image (ms) | 16,7 | 208,35 | 133,3 | 100 | 16,7 |
| Images au-dessus de 33 ms | 0 | 4,5 | 4 | 6 | 0 |
| Calcul par image, moyenne (ms) | 2,22 | 2,56 | 3,13 | 3,05 | 2,37 |
| Calcul par image, 99e (ms) | 3,38 | 9,45 | 10,47 | 10,87 | 5,47 |
| Appels de dessin, médiane | 39 | 40 | 66 | 55 | 43 |
| Appels de dessin, maximum | 39 | 47 | 79 | 58 | 68 |
| Triangles, médiane | 238 538 | 273 028 | 461 684 | 501 345 | 376 552 |
| Triangles, maximum | 238 538 | 334 628 | 557 890 | 576 766 | 967 600 |
| Pas de simulation, moyenne (ms) | 0,3 | 0,68 | 0,89 | 0,91 | 1,33 |
| Pas, 99e centile (ms) | 0,72 | 1,67 | 1,64 | 2 | 3,33 |
| Pas, pire (ms) | 1,75 | 6 | 2,05 | 6,85 | 14,05 |
| Mémoire JavaScript (Mo) | 109,55 | 116,95 | 119,8 | 121,95 | 119,35 |
| Textures et cibles (Mo, calculé) | 261,7 | 261,8 | 261,8 | 261,8 | 261,8 |
| Géométrie (Mo) | 88,7 | 90 | 92,8 | 92,7 | 92,6 |
| Sauvegarde (Ko) | 19,6 | 72,85 | 77,8 | 106,3 | 110,8 |
| Unités | 0 | 14 | 21 | 27 | 28 |
| Véhicules | 0 | 15 | 24 | 19 | 23 |
| Passants | 0 | 44 | 71 | 30 | 53 |
| Mètres parcourus | – | – | – | – | 574 |
| Échelle d'image la plus basse | 1 | 1 | 1 | 1 | 1 |

- « Calcul par image » : tout le JavaScript d'une image (simulation, rendu, interface, son). La place disponible est de 16,7 ms.
- Coût d'écriture d'une sauvegarde : moins de 1 ms.
- Entre les deux passes, tout est à moins de 10 % près, sauf les valeurs rares : images au-dessus de 33 ms (4 à 7), pire image, pire pas et 99e centiles. 
- Une troisième mesure de la rue et de la planque, plus tard, a confirmé cadence, calcul moyen, appels de dessin et triangles. Mais dans la rue le pire pas est passé de 6 à 1,9 ms, son 99e centile de 1,67 à 1,09 ms, et la sauvegarde de 73 à 53 Ko. **Ces lignes, la pire image et les images au-dessus de 33 ms sont indicatives : ne conclure qu'après deux passes et un gros écart.**

### À savoir avant de comparer
- **Saccade au premier geste, déjà là aujourd'hui.** Dans la rue, au Centre et en combat, les images au-dessus de 33 ms tombent toutes dans les 2 premières secondes de la mesure (détail gardé pour la première passe, champ `saccades`), quand il se met à courir ou à tirer : 250 ms, dont calcul 135 ms pour la pire dans la rue. La cause n'a pas été cherchée.
- La cadence est bloquée à 60 par l'écran. Un jeu deux fois plus lourd peut encore afficher 60 : regarder aussi « calcul par image », les appels de dessin et les triangles.

## Limites
- Chrome sans fenêtre, sur ce Mac seulement. Une longue partie chauffe un MacBook Air sans ventilateur : non mesuré.
- Le temps de la carte graphique n'est pas mesuré à part. Il ne se voit que si la cadence baisse.
- « Textures et cibles » est calculé à partir des tailles demandées, pas lu sur la carte. « Mémoire JavaScript » est prise après nettoyage, donc sans les pics.
- Sauvegardes de parties neuves, donc petites. La plus lourde connue vient de la longue partie des réparations, jouée par un robot : 368 Ko.
- Le trajet mesure le pilote automatique du jeu, pas une conduite au clavier. Si ce pilote change, comparer « mètres parcourus » d'abord.
- La seconde passe utilise la même graine, mais la partie n'est pas identique au pas près : le temps réel entre dans le jeu.

## Budgets à tenir
| Mesure | Budget | Départ, pire scène |
|---|---:|---:|
| Images par seconde | 60 | 59,65 |
| Appels de dessin, maximum | moins de 150 | 79 |
| Premier chargement | moins de 20 Mo | 11,51 Mo |
| Sauvegarde | moins de 3 Mo | 110,8 Ko (368 Ko en longue partie) |

Repères utiles, sans être des budgets fixés : pas de simulation à 4 ms en moyenne au plus (`tools/bench.mjs`) ; aujourd'hui 1,33 ms au pire. Le navigateur garde deux copies de la sauvegarde dans un stockage d'environ 5 millions de caractères : deux copies de 3 Mo n'y tiennent pas. Le jeu retire alors la copie de secours pour écrire la partie.

## Vues de référence
`docs/art/grande-carte/avant/` : Banlieue, Port, Centre et toute la ville, à 13 h par temps sec et à 23 h sous la pluie. Refaites par `--captures`. Hauteur de vue 45 m. La vue de toute la ville n'existe pas dans le jeu (il s'arrête à 84 m) : le script lève cette limite dans sa copie construite seulement.

## Sauvegarde réelle
`tools/saves/v6-reelle-avant-grande-carte.json` (87 Ko, version 6), acceptée par `node tools/check-save.mjs` le même jour.

Partie neuve jouée environ 2 minutes 30 dans Chrome par un script qui tient de vraies touches et la vraie souris (W, A, S, D, Maj, E, T, F, V, R, tir). Sauvegardée en ville, à pied.

| Élément | Contenu | Obtenu comment |
|---|---|---|
| Une rue | rue des Acacias | prise en jouant : gang repoussé, zone tenue |
| Une voiture | Compacte `voiture_c_v472`, volée, garée vers (20 ; 105) | volée puis conduite au clavier ; elle est en ville, pas au garage |
| Un bien | `bien_01`, Studio des Acacias | acheté à sa porte par le vrai bouton |
| Des hommes | 3 : Samir Benali, Enzo Santos, Karim Garnier | ceux du départ, aucun recruté |
| Un contact | le médecin, plus receleur, boutique et hôpital | numéro demandé sur place, touche E |

**Ajouté par script, pas gagné en jouant** : 9 000 $ d'argent propre et le déblocage `immobilier`, juste avant l'achat ; pendant toute la partie, la vie de l'équipe remise au maximum, ses munitions rechargées et la recherche de police tenue à zéro.

## Après la vague 1 : nouvelle conduite et rues libres
27 décembre 2026, 15 h 40, rien de commité (base `4be2bff`), même script, 2 passes, mêmes conditions. Charge du Mac au début : 3,7, contre 2,04 au départ. Aucune erreur, échelle d'image restée à 1.

| Mesure | Planque | Rue de Banlieue | Centre | Combat avec police | Trajet en voiture |
|---|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 60 |
| Pire image (ms), avant puis après | 16,7 / 16,7 | 208 / **16,7** | 133 / **16,7** | 100 / **16,7** | 16,7 / 16,7 |
| Calcul par image, 99e (ms), avant puis après | 3,4 / 3,3 | 9,5 / 4,2 | 10,5 / 5,2 | 10,9 / 4,7 | 5,5 / 5,3 |
| Appels de dessin, maximum | 39 | 46 | 80 | 52 | 74,5 |
| Triangles, maximum | 225 989 | 369 370 | 559 566 | 488 244 | 765 227 |
| Pas de simulation, moyenne (ms), avant puis après | 0,3 / 0,3 | 0,68 / 0,77 | 0,89 / 1,04 | 0,91 / 0,91 | 1,33 / 1,33 |
| Pas, pire (ms), avant puis après | 1,75 / 0,95 | 6 / 2 | 2,05 / **8,5** | 6,85 / 2,6 | 14,05 / 13,35 |

- La saccade au premier geste ne se produit plus : aucune image au-dessus de 33 ms dans les cinq scènes.
- Chargement : 2,56 s et 11,61 Mo (2,43 s et 11,51 Mo au départ). Textures : 215,8 Mo au lieu de 261,8.
- Moins bien : le pas moyen monte de 13 % dans la rue et de 17 % au Centre. Au Centre, le pire pas varie beaucoup d'une passe à l'autre (5,2 et 11,8 ms).

### Conduite, `node tools/drive-bench/traversee.mjs --style …`, 50 trajets, berline
| Style | Chocs contre un mur par 500 m | Contre une voiture | Vitesse moyenne | Arrivés |
|---|---:|---:|---:|---:|
| Souple | 0,47 | 1,19 | 34 km/h | 50 |
| Nerveux | **0,22** | 1,12 | 33 km/h | 50 |
| Arcade | 0,56 | 1,47 | 30 km/h | 48 |

### Semer la police, `node tools/chase-bench.mjs fuite`
Part de fuites réussies, avant puis après, en %. En voiture : 240 essais par case. À pied : 200 essais avant, 111 après. Marge de 3 à 5 points.

| Départ | Voiture, niveau 2 | Voiture, niveau 3 | À pied, niveau 2 | À pied, niveau 3 |
|---|---:|---:|---:|---:|
| Police déjà derrière | 13 / 22 | 43 / 39 | 23 / 19 | 58 / 59 |
| Départ tôt | 62 / 66 | 65 / 56 | 68 / 71 | 74 / 69 |

Niveau 1, mesuré juste avant le dernier réglage : 84 / 81 et 85 / 90 en voiture, 95 / 100 et 98 / 98 à pied (60 essais). Passants renversés au volant (`passants`) : 0,37 par km avant, 0,22 après.

### Prendre une rue, `node docs/grande-carte/outils/prises.mjs`, 400 essais, marge de 5 points
| Rue | Avant | Après |
|---|---:|---:|
| Acacias | 40 | 40 |
| Moulin | 88 | 85 (77 avant de rapprocher un banc) |
| Gare | 39 | 35 |
| Quai des Brumes | 82 | 84 |
| Docks | 67 | 60 |
| Conteneurs | 54 | 57 |
| Boulevard Lumière | 37 | 35 (28 avant de rapprocher deux bancs) |
| Place du Marché | 70 | 72 |
| Casino | 46 | 45 |

## Après la vague 2 : fondations de la grande ville

`node tools/measure.mjs --comparer=docs/grande-carte/MESURES.md`, une passe, machine calme, plus une scène de voiture de la vieille ville au pont. Chargement : 2,46 s, 11,65 Mo.

| Mesure | Planque | Rue de Banlieue, 13 h, sec | Centre, 23 h, pluie | Combat avec police, 22 h | Trajet en voiture, ouest-est | Vieille ville vers le pont |
|---|---:|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 60 | 60 |
| Image médiane (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 |
| Image, 99e centile (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 |
| Pire image (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 33,3 | 33,3 |
| Images au-dessus de 33 ms | 0 | 0 | 0 | 0 | 1 | 2 |
| Calcul par image, moyenne (ms) | 2,23 | 2,48 | 3,02 | 3,06 | 3,03 | 2,64 |
| Calcul par image, 99e (ms) | 6,43 | 4,26 | 4,93 | 5,13 | 7,81 | 7,11 |
| Appels de dessin, médiane | 39 | 41 | 69 | 51 | 49 | 32 |
| Appels de dessin, maximum | 39 | 45 | 86 | 53 | 89 | 43 |
| Triangles, médiane | 196 198 | 211 657 | 430 392 | 441 927 | 429 844 | 81 552 |
| Triangles, maximum | 196 198 | 243 206 | 563 772 | 463 952 | 988 438 | 311 661 |
| Pas de simulation, moyenne (ms) | 0,26 | 0,78 | 1,01 | 0,89 | 1,22 | 0,95 |
| Pas, 99e centile (ms) | 0,47 | 1,22 | 1,74 | 1,75 | 2,63 | 2,61 |
| Pas, pire (ms) | 0,9 | 2,3 | 9,9 | 4,5 | 10,1 | 22,4 |
| Mémoire JavaScript (Mo) | 38,2 | 44,3 | 47,2 | 48,9 | 49,7 | 44,4 |
| Textures et cibles (Mo, calculé) | 233,7 | 233,7 | 233,7 | 233,7 | 233,7 | 233,7 |
| Géométrie (Mo) | 157,2 | 141,3 | 161,1 | 142,6 | 192,6 | 169,3 |
| Sauvegarde (Ko) | 19,7 | 55 | 73,3 | 98,5 | 101,8 | 56 |
| Unités | 0 | 15 | 21 | 26 | 28 | 4 |
| Véhicules | 0 | 16 | 21 | 12 | 24 | 16 |
| Passants | 0 | 44 | 71 | 30 | 47 | 12 |
| Mètres parcourus | – | – | – | – | 614 | 1136 |
| Échelle d'image la plus basse | 1 | 1 | 1 | 1 | 1 | 1 |

- **Mieux** : pire image de 208, 133 et 100 ms à 16,7 ms (rue, centre, combat) ; mémoire JavaScript de 110-122 à 38-50 Mo ; textures de 262 à 234 Mo.
- **Moins bien** : mémoire de géométrie de 89-93 à 141-193 Mo (les morceaux de ville sont fusionnés par secteur) ; pas de simulation moyen, +13 à 15 % dans la rue et au centre ; un pas isolé à 22 ms sur le trajet vers le pont.
- **À surveiller** : ce pas isolé, quand les quartiers seront pleins. Le quartier d'essai est encore peu bâti.

## Après la vague 3 : la ville vide
27 décembre 2026, 22 h 35, rien de commité, même script, machine calme (charge 2,2, contre 2,04 au départ). Moyenne de 2 passes, sauf la dernière colonne : 1 passe.

| Mesure | Planque | Rue de Banlieue | Centre, nuit, pluie | Combat avec police | Trajet ouest-est | Rocade à 143 km/h |
|---|---:|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 59,75 | 60 |
| Pire image (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 33,3 | 16,7 |
| Calcul par image, moyenne (ms) | 2,06 | 3,27 | 3,44 | 2,91 | 3,95 | 3,4 |
| Calcul par image, 99e (ms) | 3,28 | 10,93 | 9,1 | 5,03 | 10,67 | 10,6 |
| Appels de dessin, maximum | 28 | 57 | 81,5 | 56 | 88 | 47 |
| Triangles, maximum | 134 778 | 279 976 | 417 129 | 418 358 | 874 659 | 232 197 |
| Pas de simulation, moyenne (ms) | 0,28 | 0,89 | 1,1 | 0,99 | 1,34 | 0,83 |
| Pas, pire (ms), après réparation | 0,8 | 4,4 | 6,9 * | 6,5 * | 13,3 | 6,6 |
| Mémoire JavaScript (Mo) | 62,7 | 68,3 | 71,4 | 72 | 75,3 | 66,4 |
| Géométrie (Mo) | 52,6 | 54,2 | 55,8 | 55,2 | 88,5 | 55,2 |
| Sauvegarde (Ko) | 21,7 | 49,5 | 64,6 | 81,3 | 101,6 | 33,1 |

\* mesuré avant la réparation, pas refait. « Trajet » : 24 images à 33 ms à la première passe, 1 à la seconde, 0 aux deux essais suivants, avec 3 à 5 ms de calcul seulement. Cela vient de Chrome ou du Mac, pas du jeu.

### Du départ à la vague 3
| Budget | Limite | Départ | Vague 1 | Vague 2 | Vague 3 |
|---|---:|---:|---:|---:|---:|
| Images par seconde, pire scène | 60 | 59,65 | 60 | 60 | 59,75 |
| Pire image (ms) | – | 208 | 16,7 | 33,3 | 33,3 |
| Appels de dessin, maximum | 150 | 79 | 80 | 89 | 88 |
| Pas de simulation, moyenne la plus haute (ms) | 8 | 1,33 | 1,33 | 1,22 | 1,34 |
| Premier chargement (Mo) | 20 | 11,51 | 11,61 | 11,65 | 11,75 |
| Premier chargement (s, réseau local) | – | 2,43 | 2,56 | 2,46 | **4,0** |
| Sauvegarde, la plus lourde (Ko) | 3 000 | 110,8 | – | 101,8 | 101,6 |

### Conduite et longue route
- **Sportive sur la Rocade** : 143 km/h tenus 91 % du temps, au clavier, sur 1,7 km. 0 morceau de ville en retard, le plus juste arrive 3,6 s avant d'être vu. Fabrication d'un morceau : 13,8 ms au pire (20 ms au pire pendant les essais joués ; les 28 ms d'avant n'ont pas été revus). Les voitures devant étaient retirées par le script, sinon on ne tient pas cette vitesse.
- **20 minutes de route simulées**, 22,5 km, 14 traversées entre la Banlieue et la campagne : mémoire JavaScript 65,6 Mo au début puis 67,1 / 68,0 / 67,7 / 68,7 ; géométrie 87,8 Mo sans bouger dès la cinquième minute ; textures 246,6 Mo. Pas de fuite.
- **Plus longs trajets** : 2 017 m à pied (péage du Vieux-Moulin vers le bois des Falaises), 2 653 m en voiture (bois du nord-est vers la plage du Couchant). Calcul : 0,9 et 0,6 ms. Pour 1 500 trajets entre deux portes : 0,6 ms en moyenne, 7 ms au pire, une fois (8,6 ms avant).

### Trouvé et réparé pendant les mesures
- **Un pas à 21-33 ms** à la première alerte de rue : le choix des places de la voiture de luxe relisait toutes les voies de la ville. 17 ms ramenés à 2,5, mêmes 162 places.
- **Chargement** : 4,45 s puis 4,0 s. Les cases des ponts étaient cherchées dans tout le rectangle autour de la rue ; maintenant seulement le long. Même carte, à la case près. Le reste vient de la grande carte : graphe à pied, foule et circulation préparés d'avance, sol de campagne.

## Après la vague 4 : les huit quartiers et le tour de la ville
28 décembre 2026, 8 h 20 à 8 h 35, rien de commité, Mac sur secteur (batterie à 10-14 %, en charge), charge 1,6 à 3 au départ de chaque série, 1 passe. Page vide vérifiée avant : 60 images par seconde. Les essais de 2 h du matin, bridés à 30 par Chrome sous 20 % de batterie, sont remplacés par ceux-ci.

**Définition : échelle 1 partout, jamais réduite.** Le 0,52 vu la nuit venait du bridage.

| Mesure | Planque | Rue de Banlieue | Centre, nuit, pluie | Combat avec police | Trajet ouest-est | Rocade à 143 km/h | Campagne vers Corniche |
|---|---:|---:|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 60 | 60 | 59,7 |
| Pire image (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 | 133,3 * |
| Calcul par image, moyenne (ms) | 2,12 | 3,29 | 3,52 | 3,07 | 3,99 | 3,65 | 4,01 |
| Calcul par image, 99e (ms) | 3,46 | 10,45 | 9,25 | 5,46 | 11,12 | 11,22 | 12,32 |
| Appels de dessin, maximum | 28 | 58 | 78 | 61 | **95** | 50 | 64 |
| Triangles, maximum | 153 652 | 301 926 | 421 265 | 444 386 | 932 378 | 275 500 | 424 541 |
| Pas de simulation, moyenne (ms) | 0,28 | 0,93 | 1,19 | 1,08 | 1,41 | 0,92 | 1,28 |
| Pas, pire (ms) | 0,8 | 6,8 | 5,1 | 3,7 | 10,4 | 12,1 | 18,7 |
| Mémoire JavaScript (Mo) | 89 | 96,1 | 98,3 | 98,5 | 103,7 | 104,9 | 106,7 |
| Géométrie (Mo) | 60,6 | 70,1 | 66,4 | 59,3 | 106,1 | 54,5 | 83,7 |
| Sauvegarde (Ko) | 21,7 | 45,7 | 67,9 | 92,4 | 103,1 | 33 | 59,1 |

\* dans la première seconde seulement : l'essai téléporte la voiture et le jeu bâtit tout d'un coup. Dans l'essai refait avec l'instant de chaque image lente, rien au-dessus de 41 ms ensuite.

### Dans les quartiers, 16 h, 25 s par scène
À 144 km/h la vitesse est **imposée** le long des rues, virages serrés compris : aucune voiture ne le ferait. C'est un essai de solidité, pas une conduite.

| Mesure | Affaires, à pied | Vieille Ville, à pied | Lilas, à pied | Ancienne ville, à pied | Affaires, 144 km/h | Vieille Ville, 144 km/h | Lilas, 144 km/h | Ancienne ville, 144 km/h |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 59,3 | 59,8 | 59,4 | 59,2 |
| Pire image (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 166,7 | 100 | 133,3 | 216,7 |
| Images au-dessus de 33 ms | 0 | 0 | 0 | 0 | 3 | 1 | 3 | 3 |
| Morceaux de ville bâtis en retard | – | – | – | – | 8 | 2 | 11 | 4 |
| Calcul par image, moyenne (ms) | 2,76 | 3,02 | 2,58 | 2,58 | 6,55 | 6,15 | 7,23 | 7,6 |
| Appels de dessin, maximum | 56 | 51 | 54 | 51 | 58 | 57 | 58 | 72 |
| Triangles, maximum | 240 877 | 269 130 | 246 568 | 397 825 | 451 128 | 645 648 | 598 523 | 1 184 189 |
| Pas de simulation, moyenne (ms) | 1,3 | 1,1 | 0,97 | 1,06 | 1,35 | 1,09 | 0,93 | 1,2 |
| Pas, pire (ms) | 6 | 6,3 | 5,5 | 5,9 | 18 | 7,3 | 3,8 | 8 |

Les plus gros à-coups (96 à 184 ms) tombent quand un morceau de ville est bâti en retard, après un virage serré.

### Temps de chargement, 5 essais, cache vide, réseau local
| Version | Médiane | Les cinq | Visé |
|---|---:|---|---:|
| Construite | **3,00 s** | 3,02 3,00 3,01 3,00 2,99 | 2,5 s |
| Développement | **3,19 s** | 3,20 3,19 3,18 3,16 3,22 | – |

Un premier essai est écarté à chaque fois (3,18 et 3,58 s). `measure.mjs` lit 3,23 à 3,25 s, sur un seul essai par série.

### Du départ à la vague 4
| Budget | Limite | Départ | Vague 3 | Vague 4 |
|---|---:|---:|---:|---:|
| Images par seconde, pire scène d'origine | 60 | 59,65 | 59,75 | 60 |
| Appels de dessin, maximum | 150 | 79 | 88 | 95 |
| Pas de simulation, moyenne la plus haute (ms) | 8 | 1,33 | 1,34 | 1,41 |
| Pas, pire, scènes d'origine (ms) | – | 14,05 | 13,3 | 10,4 |
| Premier chargement (Mo) | 20 | 11,51 | 11,75 | 15,88 |
| Premier chargement (s, réseau local, `measure.mjs`) | 2,5 visées | 2,43 | 4,0 | 3,2 (médiane de 5 : 3,0) |
| Sauvegarde, la plus lourde (Ko) | 3 000 | 110,8 | 101,6 | 103,1 |

### Prendre une rue, 400 essais
| Rue | Référence | Avant la vague 4 | Après | Écart à la référence |
|---|---:|---:|---:|---:|
| Acacias | 40 | – | 41,0 | +1,0 |
| Moulin | 88 | – | 87,3 | -0,7 |
| Gare | 39 | – | 35,8 | -3,2 |
| Quai des Brumes | 82 | – | 82,5 | +0,5 |
| Docks | 67 | 66,3 | 61,3 | -5,7 |
| Conteneurs | 54 | 62,3 | 67,8 | **+13,8** |
| Boulevard Lumière | 37 | – | 35,0 | -2,0 |
| Place du Marché | 70 | – | 72,3 | +2,3 |
| Casino | 46 | – | 44,5 | -1,5 |

## Après la vague 5 : immeubles, lieux, cambriolages
28 décembre 2026, 22 h 02 à 22 h 17, version du commit `1b274ff`, Mac sur secteur (30 W, batterie de 33 % à 40 %, en charge), charge 1,9 à 2,9 au départ de chaque série, 1 passe. `npm run check` vert juste avant. Aucun budget dépassé, aucune erreur console.

| Mesure | Planque | Rue de Banlieue | Centre, nuit, pluie | Combat avec police | Trajet ouest-est | Rocade à 143 km/h | Campagne vers Corniche |
|---|---:|---:|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 60 | 60 | 59,9 |
| Pire image (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 | 50 * |
| Calcul par image, moyenne (ms) | 2,23 | 3,29 | 3,35 | 2,93 | 3,46 | 3,54 | 3,66 |
| Calcul par image, 99e (ms) | 4,61 | 7,93 | 5,99 | 4,95 | 8,15 | 8,24 | 8,81 |
| Appels de dessin, maximum | 28 | 54 | 75 | 55 | **98** | 53 | 67 |
| Triangles, maximum | 143 152 | 245 305 | 420 354 | 395 969 | 920 068 | 296 118 | 445 125 |
| Pas de simulation, moyenne (ms) | 0,92 ** | 0,71 | 0,99 | 1 | 1,26 | 0,74 | 1 |
| Pas, pire (ms) | 2,5 | 5,6 | 7,3 | 6,2 | 10,3 | 4,2 | 13,2 |
| Mémoire JavaScript (Mo) | 92,8 | 100,7 | 100,7 | 102,6 | 107,8 | 111,3 | 112,9 |
| Géométrie (Mo) | 70,1 | 75,2 | 77,8 | 64,9 | 118,3 | 56,6 | 83,5 |
| Sauvegarde (Ko) | 24,1 | 50 | 72,9 | 84,1 | 115 | 35,8 | 71 |

\* 7 images au-dessus de 33 ms, toutes dans les 0,6 premières secondes : l'essai téléporte la voiture. Rien ensuite.
\*\* contre 0,28 à la vague 4. Cause pas cherchée, une seule passe. Loin du budget de 8 ms.

### Dedans, 25 s par scène, il court
Entré par la vraie commande, 30 à 60 s simulées avant pour que les gens arrivent.

| Mesure | Hall d'immeuble, 19 h | 4e étage, 19 h | Galerie pleine, 17 h | LAGON plein, 1 h 15 | Salon, 12 h |
|---|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 60 |
| Pire image (ms) | 16,7 | 16,7 | 16,7 | 16,7 | 16,7 |
| Calcul par image, moyenne (ms) | 2,92 | 2,37 | 5,79 | 6,02 | **6,39** |
| Calcul par image, 99e (ms) | 4,44 | 4,3 | 8,25 | 8,42 | 7,86 |
| Appels de dessin, maximum | 66 | 54 | 60 | 57 | 79 |
| Triangles, maximum | 281 951 | 201 254 | 403 457 | 367 518 | 353 912 |
| Pas de simulation, moyenne (ms) | 0,79 | 0,86 | 0,66 | 0,59 | 0,79 |
| Pas, pire (ms) | 1,6 | 2,5 | 1,4 | 1,2 | 1,4 |
| Unités, lui compris | 5 | 3 | 28 | 20 | 8 |
| Sauvegarde (Ko) | 41,6 | 37,3 | 98,1 | 74,1 | 48,7 |

À surveiller : le calcul par image double dans les trois lieux (environ 6 ms contre 3 ailleurs), même au Salon avec 8 personnes. Ce n'est pas la simulation. Cause pas cherchée.

### Dans les quartiers, 16 h, 25 s par scène
144 km/h : vitesse imposée, virages serrés compris, comme à la vague 4.

| Mesure | Affaires, à pied | Vieille Ville, à pied | Lilas, à pied | Ancienne ville, à pied | Affaires, 144 km/h | Vieille Ville, 144 km/h | Lilas, 144 km/h | Ancienne ville, 144 km/h |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Images par seconde | 60 | 60 | 60 | 60 | 60 | 60 | 60 | 60 |
| Pire image (ms), vague 4 puis vague 5 | 16,7 / 16,7 | 16,7 / 16,7 | 16,7 / 16,7 | 16,7 / 16,7 | 167 / **16,7** | 100 / **16,7** | 133 / **16,7** | 217 / **16,7** |
| Morceaux de ville bâtis en retard, vague 4 puis vague 5 | – | – | – | – | 8 / **0** | 2 / **0** | 11 / **0** | 4 / **0** |
| Calcul par image, moyenne (ms) | 2,85 | 2,83 | 2,58 | 2,56 | 4,94 | 5,17 | 5,7 | 6,01 |
| Appels de dessin, maximum | 53 | 55 | 57 | 54 | 59 | 60 | 60 | 75 |
| Triangles, maximum | 238 162 | 280 796 | 245 722 | 386 158 | 497 241 | 670 862 | 646 507 | 1 193 588 |
| Pas de simulation, moyenne (ms) | 1,12 | 0,76 | 0,71 | 0,84 | 0,97 | 0,93 | 0,84 | 1,2 |
| Pas, pire (ms) | 4,6 | 4,9 | 5 | 5,7 | 3,5 | 4 | 3,2 | 4,7 |

Un rangement de git a tourné quelques secondes à 22 h 13, à la mise en route de « Lilas, à pied » ; ses chiffres restent dans la ligne de la vague 4.

Le morceau de ville le plus juste arrive 0,15 s avant d'être vu (Vieille Ville). Sur la Rocade, 2,7 s.

### Temps de chargement, 5 essais, cache vide, réseau local
| Version | Médiane | Les cinq | Vague 4 |
|---|---:|---|---:|
| Construite | **3,05 s** | 3,10 3,14 3,00 3,02 3,05 | 3,00 s |
| Développement | **3,19 s** | 3,25 3,20 3,18 3,18 3,19 | 3,19 s |

Même script qu'à la vague 4, premier essai écarté (3,37 et 3,83 s). `measure.mjs` lit 2,48 à 2,53 s (médiane de chaque série) : les deux scripts n'ouvrent pas la page de la même façon, ne comparer chacun qu'à lui-même.

### Du départ à la vague 5
| Budget | Limite | Départ | Vague 3 | Vague 4 | Vague 5 |
|---|---:|---:|---:|---:|---:|
| Images par seconde, pire scène d'origine | 60 | 59,65 | 59,75 | 60 | 60 |
| Appels de dessin, maximum | 150 | 79 | 88 | 95 | 98 |
| Pas de simulation, moyenne la plus haute (ms) | 8 | 1,33 | 1,34 | 1,41 | 1,26 |
| Pas, pire, scènes d'origine (ms) | – | 14,05 | 13,3 | 10,4 | 10,3 |
| Premier chargement (Mo) | 20 | 11,51 | 11,75 | 15,88 | 13,41 |
| Premier chargement (s, réseau local, `measure.mjs`) | 2,5 visées | 2,43 | 4,0 | 3,2 | 2,5 |
| Sauvegarde, la plus lourde des scènes (Ko) | 3 000 | 110,8 | 101,6 | 103,1 | 115 |

Sauvegarde la plus lourde, `tools/check-save.mjs` : **2,09 Mo** au pire cas fabriqué (900 habitants pleins de souvenirs, téléphone rempli jusqu'à ses limites), pour 3 Mo permis. Téléphone plein seul : 1,06 Mo. 26 immeubles et 76 appartements visités et volés : 197 Ko.

## Résultat brut du départ
Lu par `--comparer`. Ne pas modifier.
```json
{"conditions":{"date":"2026-12-27T10:44:48.835Z","commit":"5c45421","machine":"Apple M2","carte":"ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)","chrome":"159.0.8154.113","page":"1440 × 900","dpr":2,"qualite":"haute","chargeMac":2.04,"passes":2},"chargement":{"secondes":2.43,"mo":11.51,"moBrut":13.52,"fichiers":190},"scenes":{"planque":{"nom":"Planque","ips":60,"imageMed":16.7,"image99":16.7,"imagePire":16.7,"plus33":0,"images":1500,"calculMoy":2.22,"calcul99":3.38,"dessinMed":39,"dessinMax":39,"trianglesMed":238538,"trianglesMax":238538,"saccades":[],"pasMoy":0.3,"pas99":0.72,"pasPire":1.75,"pas":500,"memoireMo":109.55,"texturesMo":261.7,"tamponsMo":88.7,"textures":25,"sauvegardeKo":19.6,"sauvegardeMs":0.25,"definition":"2015 × 1260","echelleMin":1,"unites":0,"vehicules":0,"passants":0},"rue":{"nom":"Rue de Banlieue, 13 h, sec","ips":59.65,"imageMed":16.7,"image99":16.7,"imagePire":208.35,"plus33":4.5,"images":2385,"calculMoy":2.56,"calcul99":9.45,"dessinMed":40,"dessinMax":47,"trianglesMed":273028,"trianglesMax":334628,"saccades":["0.3 s : 250 ms, dont calcul 135 ms","0.3 s : 33 ms, dont calcul 5 ms","1.4 s : 33 ms, dont calcul 38 ms","2 s : 33 ms, dont calcul 45 ms","2.1 s : 33 ms, dont calcul 33 ms"],"pasMoy":0.68,"pas99":1.67,"pasPire":6,"pas":800,"memoireMo":116.95,"texturesMo":261.8,"tamponsMo":90,"textures":26,"sauvegardeKo":72.85,"sauvegardeMs":0.5,"definition":"2015 × 1260","echelleMin":1,"unites":14,"vehicules":15,"passants":44},"centre":{"nom":"Centre, 23 h, pluie","ips":59.75,"imageMed":16.7,"image99":16.7,"imagePire":133.3,"plus33":4,"images":2389.5,"calculMoy":3.13,"calcul99":10.47,"dessinMed":66,"dessinMax":79,"trianglesMed":461684,"trianglesMax":557890,"saccades":["0.1 s : 133 ms, dont calcul 120 ms","1.2 s : 33 ms, dont calcul 38 ms","1.8 s : 33 ms, dont calcul 46 ms","2 s : 33 ms, dont calcul 33 ms"],"pasMoy":0.89,"pas99":1.64,"pasPire":2.05,"pas":800,"memoireMo":119.8,"texturesMo":261.8,"tamponsMo":92.8,"textures":28,"sauvegardeKo":77.8,"sauvegardeMs":0.6,"definition":"2015 × 1260","echelleMin":1,"unites":21,"vehicules":24,"passants":71},"combat":{"nom":"Combat avec police, 22 h","ips":59.75,"imageMed":16.7,"image99":16.7,"imagePire":100,"plus33":6,"images":2389.5,"calculMoy":3.05,"calcul99":10.87,"dessinMed":55,"dessinMax":58,"trianglesMed":501345,"trianglesMax":576766,"saccades":["0.1 s : 100 ms, dont calcul 77 ms","0.1 s : 33 ms, dont calcul 23 ms","0.6 s : 50 ms, dont calcul 51 ms","1.2 s : 33 ms, dont calcul 31 ms","1.8 s : 33 ms, dont calcul 47 ms","1.8 s : 33 ms, dont calcul 7 ms","1.9 s : 33 ms, dont calcul 33 ms"],"pasMoy":0.91,"pas99":2,"pasPire":6.85,"pas":800,"memoireMo":121.95,"texturesMo":261.8,"tamponsMo":92.7,"textures":28,"sauvegardeKo":106.3,"sauvegardeMs":0.85,"definition":"2015 × 1260","echelleMin":1,"unites":27,"vehicules":19,"passants":30},"trajet":{"nom":"Trajet en voiture, ouest-est","ips":60,"imageMed":16.7,"image99":16.7,"imagePire":16.7,"plus33":0,"images":3000,"calculMoy":2.37,"calcul99":5.47,"dessinMed":43,"dessinMax":68,"trianglesMed":376552,"trianglesMax":967600,"saccades":[],"pasMoy":1.33,"pas99":3.33,"pasPire":14.05,"pas":1000,"memoireMo":119.35,"texturesMo":261.8,"tamponsMo":92.6,"textures":28,"sauvegardeKo":110.8,"sauvegardeMs":0.7,"definition":"2015 × 1260","echelleMin":1,"unites":28,"vehicules":23,"passants":53,"metres":574,"arrivees":1,"relances":0}},"ecarts":{"planque":{"pas99":"15 % (0,66 / 0,77)"},"rue":{"imagePire":"40 % (250 / 166,7)","plus33":"22 % (5 / 4)"},"centre":{"pasPire":"15 % (2,2 / 1,9)"},"combat":{"plus33":"33 % (7 / 5)","calcul99":"11 % (10,26 / 11,48)","pasPire":"13 % (6,4 / 7,3)"},"trajet":{"pas99":"11 % (3,15 / 3,51)","pasPire":"11 % (14,8 / 13,3)"}},"erreurs":[]}
```

## Vague 6, tranche 1 : les Terrasses (29/12)
- 60 images par seconde. Combat des Cytises : 71 appels de dessin au plus, pas moyen 1,0 ms, un pas isolé à 15,9 ms (budget 8). Rue des Lilas : 52 appels, pire pas 4,2 ms.
- `npm run check` : 44 s, tout passe. Sauvegardes, stabilité, rues (1 741 trajets × 19 véhicules), maisons, immeubles, lieux, ville entière : tout passe.
- Gros Marcel en vraie partie prudente : 6 gagnés sur 7 (équipe de 5, niveau 8), contre 47 % en simulation.
