# Clan : comment marche chaque système

> **Document remplacé** par l'encyclopédie du jeu (`docs/encyclopedie/`), plus complète et vérifiée dans le code. Celui-ci contient des erreurs de chiffres et n'est plus mis à jour. Les défauts à jour sont dans `docs/BUGS.md`.

Le complément du rapport. Ici, chaque système est expliqué étape par étape, avec les vrais chiffres du code au 24 décembre 2026.

**À savoir avant de lire**
- Toutes les durées sont en temps réel. **Un jour de jeu dure 24 minutes.**
- Les niveaux de base changent avec les compétences, l'équipement et la situation.
- Quelques corrections sont en cours (vol de voiture, épicerie) : ces chiffres peuvent encore bouger.

## Sommaire
1. Tirer et toucher
2. Blessures, sang et mort
3. Le stress et le moral
4. Le corps à corps
5. Se faire remarquer
6. Un cambriolage
7. L'habitant face à toi
8. Le crime, les témoins et la police
9. La découverte d'un corps
10. Le dossier et le mandat
11. Le procès
12. La prison
13. Prendre et défendre une rue
14. Les gangs
15. Les missions à distance
16. Tes hommes : paie, loyauté, progrès
17. Le butin
18. La planque et les business
19. L'argent sale et le blanchiment
20. Les receleurs
21. Le racket
22. L'immobilier et les locataires
23. Les squats
24. Les voitures et la circulation
25. La foule et la réputation
26. Les 400 habitants et les rumeurs
27. Les événements de rue
28. Les gros coups
29. Les contrats
30. Les vengeances
31. Le téléphone
32. Les amis
33. La météo et la journée
34. Le journal et la radio
35. Quitter la ville

---

# 1. Tirer et toucher

1. **Au départ :** 38 % de chances, plus 2,4 % par niveau en tir.
2. **La distance :** au-delà de la bonne portée de l'arme, tu perds 3,5 % par mètre.
3. **La cible :** accroupie, 10 % de moins. Couverture basse, chances réduites de 40 %. Haute, de 65 %.
4. **Le côté :** si tu la prends de flanc, sa couverture ne compte plus et tu gagnes 25 %.
5. **Toi :** en mouvement, 15 % de moins. Blessé au bras, 15 % de moins. Très stressé, jusqu'à 30 % de moins.
6. Le résultat reste toujours entre 3 et 95 %.

**Ton personnage a un avantage :** 27 % de chances en plus, et 12 % de plus quand tu vises. Un clic trop rapide tire quand même, avec moins de précision.

| Arme | Dégâts | Bonne portée | Portée maximale | Chargeur |
|---|---|---|---|---|
| Pistolet | 38 | 11 m | 24 m | 12 |
| Revolver | 58 | 10 m | 20 m | 6 |
| Pistolet-mitrailleur | 30 par balle, rafale de 4 | 7 m | 18 m | 28 |
| Fusil à pompe | 22 par plomb, 5 plombs | 4 m | 12 m | 6 |
| Fusil d'assaut | 36 par balle, rafale de 3 | 14 m | 26 m | 24 |
| Fusil de précision | 95 | 26 m | 36 m | 5 |

# 2. Blessures, sang et mort

1. Un homme a 100 points de vie. Ton personnage encaisse 35 % de dégâts en moins.
2. **La balle touche une zone :** torse (45 %), jambe (30 %) ou bras (25 %). Le torse fait plus mal.
3. **Jambe :** vitesse réduite de 40 %. **Bras :** moins précis. **Saignement :** la vie baisse de 0,8 point par seconde et par plaie, 3 points par seconde au plus.
4. **À zéro**, un homme tombe et a 60 secondes. Le stabiliser prend 5 secondes.
5. Relevé, il repart avec 30 % de sa vie si on a une trousse, 25 % sinon (60 % avec l'effet Miracle). Une trousse rend 45 points par soin, plus avec un bonus de soins.
6. **Après la mission :** blessure légère, 3 minutes de repos. Blessure grave, 10 minutes, moins avec l'infirmerie.

# 3. Le stress et le moral

**Le stress d'un homme** va de 0 à 100 :
- touché, +18 ; un allié à terre, +20 ; un allié mort, +30 ; les balles qui passent près le font aussi monter ;
- il baisse de 4 par seconde au calme, deux fois plus vite à couvert ;
- à 90, un homme Trouillard panique et cherche un abri. Les autres tiennent.

**Le tir de suppression** touche moins, mais fait monter le stress d'en face.

**Le moral d'un gang** commence à 100. Chaque perte le fait baisser. Sous 85, il peut appeler des renforts. Plus bas (69 pour les petites frappes, 60 à 62 pour les autres), il craque et s'enfuit.

# 4. Le corps à corps

1. 55 % de chances au départ, plus 2,5 % par niveau, moins 1,5 % par niveau de l'adversaire.
2. Par surprise : 35 % de plus.
3. **Le couteau dans le dos** fait 2,5 fois plus de dégâts.
4. Dégâts de base : mains nues 14, couteau 34, batte 46.
5. Ces armes sont presque silencieuses : elles n'attirent que ceux qui voient.

# 5. Se faire remarquer

Chaque personne a une jauge de méfiance de 0 à 100.

1. **La vue :** un habitant voit à 16 m, dans un cône devant lui. La nuit réduit presque de moitié, être accroupi de 40 %.
2. **Le bruit :** marcher s'entend à 3,5 m, courir à 9 m. Accroupi, tes pas ne s'entendent pas. Un mur l'étouffe.
3. **À 30, il devient méfiant** et va vérifier. **À 75, il est alerté** et réagit.
4. Sans rien de nouveau, la jauge baisse de 4 par seconde.

**Ce qui change ta visibilité :**
- seul, 25 % moins remarqué ; chaque homme qui te suit te rend plus voyant ;
- tenue sombre : 30 % moins visible la nuit, 20 % plus suspecte le jour ;
- costume : 15 % moins remarqué le jour ;
- cagoule : 60 % plus voyante dans la rue, mais elle cache ton visage ;
- écran du téléphone la nuit : 25 % plus visible.

# 6. Un cambriolage

### Repérer
Reste à moins de 22 m. Il faut environ 30 secondes pour tout savoir, moins si tu es accroupi ou dans une voiture. Une photo lance le repérage, comme la touche E, sans le faire avancer.

### Entrer

| Moyen | Temps de base | Bruit | Il faut |
|---|---|---|---|
| Forcer la porte | 5 s, 2,5 s au pied-de-biche | 16 m | Rien |
| Crocheter | Épreuve d'adresse | 2 m | Des crochets |
| Fenêtre | 7 s | 9 m | Rien |
| Clé | 1 s | 1 m | La clé |

**Le crochetage :** un repère passe sur une barre, appuie quand il est dans la zone. Il faut réussir 2 fois. Tu peux te tromper 3 fois. À la quatrième erreur, la serrure claque et s'entend à 9 m. La zone est plus large si tu es bon, plus étroite chez les riches.

### L'alarme
Elle dépend du logement : 5 % des modestes, 30 % des moyens, 70 % des aisés, 95 % du luxe. Tu as 12 secondes pour la couper, ce qui en prend 6. Sinon la police arrive en 45 secondes dans un logement modeste, 40 dans un moyen, 35 dans un aisé, 30 dans le luxe.

### Fouiller
- Un meuble prend de 3 à 7 secondes. Un coffre prend 20 secondes à la perceuse, ou 14 si l'habitant l'a ouvert pour toi. L'effraction réduit ce temps.
- **Coffre :** oblige l'habitant à l'ouvrir, ou perce-le (20 secondes, bruit à 12 m).
- **Pour couvrir le bruit :** radio allumée (45 % de moins), pluie (25 %), nuit (20 %).
- **Le sac :** 3 places dans les poches, 8 dans un sac de sport, 10 dans un grand sac. Un téléviseur en prend 5, une montre 1.

### Après
Il n'y a plus rien à y voler pendant 3 jours (72 minutes). La serrure est changée dès que le vol est connu, tout de suite si l'alarme a sonné : un cran de protection par vol, 3 au plus.

# 7. L'habitant face à toi

1. Il te découvre et reste surpris : peureux 2 s, coopératif 1,7 s, malin 1,5 s, courageux 1,3 s, bagarreur 1 s.
2. Tu le vises (clic droit) à moins de 8 m pour exiger quelque chose (5 m sans le viser). Une arme levée vers lui agit déjà à 10 m.
3. Il se décide selon son caractère. Avec une arme pointée sur lui :

| Caractère | Dans la ville | Obéit | Fait semblant | Se bat | Fuit |
|---|---|---|---|---|---|
| Coopératif | 28 % | 96 % | 0 % | 0 % | 4 % |
| Peureux | 26 % | 94 % | 0 % | 0 % | 6 % |
| Courageux | 18 % | 44 % | 12 % | 30 % | 14 % |
| Malin | 16 % | 35 % | 58 % | 0 % | 7 % |
| Bagarreur | 12 % | 20 % | 7 % | 63 % | 10 % |

4. **À mains nues et tout près**, ils obéissent moins et se battent plus.
5. **E exige l'argent :** 3 secondes d'attente, 90 à 290 $ chez un particulier, 370 à 700 $ dans un commerce.
6. **Celui qui fait semblant** garde les mains levées, mais attend une occasion pour réagir. Continue de le viser.
7. **S'il appelle**, tu as 5 secondes pour l'arrêter. Ensuite la police met environ 50 secondes.
8. **Il se souvient de toi** pendant 12 jours de jeu au plus. Une fois sur deux, il est armé la fois suivante, et il se bat alors bien plus souvent, même s'il est peureux.

# 8. Le crime, les témoins et la police

La version complète est dans le rapport, partie 5.9. En résumé :

1. **Vu ?** À 22 m pour un geste, 45 m pour un tir, sans mur entre vous.
2. **Retenu ?** Visage à 9 m, tenue à 16 m.
3. **Si on t'a vu, ta recherche monte de 0 à 100 :**

| Acte vu | Recherche |
|---|---|
| Un tir en pleine rue | +21, jusqu'à 25 pour une série |
| Voler une voiture | +7 |
| Renverser quelqu'un | +10 |
| Un civil tué | +18 |
| Un policier tué | +12 |
| Alarme de bijouterie | +30 |
| Fourgon blindé | +25 |
| Attaquer des secouristes | +78 |

4. **La police arrive par niveaux :** 20, 45 puis 75. Le niveau 1 envoie 2 agents. Le 2 ajoute des fusils à pompe et des barrages. Le 3 envoie l'unité d'intervention.
5. **Elle fouille une zone** qui grandit de 24 à 90 m autour du dernier endroit où elle t'a vu.
6. **Pour la semer :** après 4 secondes hors de vue, la recherche commence à baisser, sauf si une patrouille est déjà en route. À la planque, un pot-de-vin retire 25 points, pour 100 $ plus 5 $ par point de recherche.

**Quand tu es arrêté**
- **Sans dossier :** avocat (60 $ plus 1 $ par point de recherche) ou courte peine (90 secondes et plus).
- **Avec un dossier :** garde à vue, puis procès.

# 9. La découverte d'un corps

1. **1 minute :** le téléphone sonne, la lumière reste allumée.
2. **Vers 3 minutes :** un collègue peut passer.
3. **3 à 6 minutes :** un proche vient à la porte.
4. **6 à 9 minutes :** les voisins se plaignent, plus tôt s'il fait chaud.
5. **9 minutes si tu ne fais rien :** la police force la porte. Tes gestes et le téléphone de la victime retardent ce moment.

**Entre-t-il ?** Cela dépend de son lien (collègue ou famille plus qu'un voisin), de son caractère et de la porte. Une porte forcée le fait entrer bien plus souvent qu'une porte fermée.

**Une victime seule** est trouvée plus tard, un parent plus tôt.

**Tes quatre gestes pour gagner du temps**

| Geste | Temps gagné |
|---|---|
| Répondre à un message | 90 s |
| Vider la boîte aux lettres | 60 s |
| Éteindre | 25 s |
| Fermer la porte | Aucun, mais les visiteurs entrent moins |

Chaque geste peut laisser un indice, 5 à 20 % du temps.

**Dehors**, un corps est trouvé en 15 à 90 secondes. **Dans un coffre de voiture**, en 7 à 15 minutes.

# 10. Le dossier et le mandat

1. Chaque crime ouvre un dossier. Deux crimes proches, à moins de 25 m et 90 secondes, n'en font qu'un. Un vol de voiture a toujours le sien.
2. Les indices sont relevés et donnent des points (liste dans le rapport, partie 5.9).
3. Toutes les 2 à 4 minutes, l'inspecteur avance.
4. **À 100 points, avec ton nom :** mandat. Un vol de voiture ou un cambriolage seul s'arrête à 55 points, donc sans mandat. La perquisition vient 1 min 30 à 3 minutes plus tard, puis l'arrestation.
5. **Sans progrès pendant 25 minutes :** affaire classée. Plus vite pour un vol.

| Ce que tu peux faire | Prix | Réussite | Effet sur les points | Risque si raté |
|---|---|---|---|---|
| Intimider le témoin | Gratuit | 60 % | -35 | +25 |
| Payer le témoin | 400 $ | 75 % | -35 | +12 |
| Jeter l'arme | Gratuit | 90 % | -35 | +8 |
| Repeindre la voiture | 180 $ | 85 % | -25 | +8 |
| Accuser un rival | 600 $ | 50 % | -40 | +25 |
| Corrompre l'inspecteur | 1 200 $ | Selon lui | -50 | +35 |

**Les inspecteurs :** l'acharné avance 30 % plus vite et refuse l'argent. Le corruptible est lent et accepte 3 fois sur 4. Le méthodique accepte une fois sur 5.

# 11. Le procès

1. **La charge** vient de tes dossiers.
2. **Ton avocat la baisse :** commis d'office gratuit (-5), avocate du quartier 250 $ (-15), ténor 2 500 $ à débloquer (-35). Son prix ne dépasse jamais 20 % de ta fortune.
3. **Tu fais 3 choix.** Chacun baisse la charge, mais peut se retourner contre toi.

| Choix | Effet | Risque |
|---|---|---|
| Garder le silence | -5 | 0 % |
| Négocier | -10 | 0 % |
| Exprimer des regrets | -8 | 10 % |
| Tout nier | -8 | 30 % |
| Contester la preuve | -12 | 30 % |
| Faire jouer ses relations | -20 | 35 % |
| Appeler un témoin | -18 | 40 % |
| Accuser un rival | -18 | 45 % |
| Défier la cour | -15 | 55 % |

4. **Attention aux indices :** nier est plus risqué s'il y a un témoin ou un corps. Un meilleur avocat réduit le risque.
5. **Le verdict :** sous 25, relaxe : le dossier est effacé, mais il reste l'arrestation simple à régler, avocat ou courte peine. Sous 65, amende : 25 $ par point, 20 % de ta fortune au plus, et jamais moins que l'avocat d'une arrestation simple. Si tu ne peux pas payer cet avocat, c'est une courte peine. À partir de 65, prison, de 11 min 30 à 15 minutes.

# 12. La prison

Il y a 8 détenus et 3 gardiens. Tu bouges librement, ou tu passes la peine en accéléré.

| Action | Effet |
|---|---|
| Parler | Relation +8, respect +1 |
| Rendre service | Relation +18, respect +2 |
| Tenir tête | Relation -20, respect +10 |
| Travailler | Respect +3, peine réduite de 20 s |
| Appeler l'équipe | Toutes les 4 minutes, un peu de loyauté |
| Préparer une évasion | +15 de préparation |

- **À 40 de relation**, un détenu devient ton allié. **À 60**, tu peux le recruter si tu as aussi 15 de respect : ce sont de bons hommes.
- **S'évader** est possible à 60 de préparation. Chance : 35 % de base, plus 0,6 % par point. Des alliés aident.
- **Raté :** 4 minutes de peine en plus. **Réussi :** tu es très recherché, et fugitif pendant 15 minutes.
- **Un détenu hostile** peut t'attaquer. Une bagarre finit à l'infirmerie ou à l'isolement.

# 13. Prendre et défendre une rue

### Prendre
1. Quelques guetteurs sont toujours là. Entre dans la zone : l'attaque commence.
2. Le reste du gang sort après 8,5 secondes.
3. Tiens la zone 20 secondes. La rue est à toi, avec son influence.
4. T'éloigner de plus de 28 m abandonne la prise.
5. Dans la rue d'un chef, il faut d'abord le battre.

| Rue | Difficulté | Revenu par minute |
|---|---|---|
| Acacias | 1 | 3 $ |
| Moulin | 2 | 5 $ |
| Gare | 3, avec un chef | 8 $ |
| Quai des Brumes | 4 | 9 $ |
| Docks | 5 | 11 $ |
| Boulevard Lumière | 5 | 12 $ |
| Conteneurs | 6, avec un chef | 13 $ |
| Place du Marché | 6 | 14 $ |
| Casino | 7, avec un chef | 17 $ |

### Défendre
1. Une attaque toutes les 25 à 40 minutes, la première après 8 minutes au moins.
2. Tu as 2 minutes pour arriver.
3. Il faut repousser 2 vagues, espacées de 14 secondes.
4. Personne sur place : la rue est perdue. Son business s'arrête, mais garde son niveau.

**Un quartier contrôlé** rapporte 15 à 25 % de plus et subit moins d'attaques.

# 14. Les gangs

1. **Calmes**, ils surveillent leur rue. Sans arme, un garde te laisse 5 secondes pour partir.
2. **Alertés**, ils cherchent un abri à moins de 9 m, puis tirent sur l'homme le plus exposé.
3. **Ils choisissent une tactique :** contourner, clouer au sol, avancer, ou lancer un Molotov.
4. **Ils appellent des renforts** quand leur moral baisse.
5. **Blessé sous 30 % de vie**, un homme recule.

| Gang | Style |
|---|---|
| Petites frappes | Dispersées, contournent souvent, craquent vite |
| Dockers | Groupés, avancent de près, clouent au sol, tiennent longtemps |
| La Famille | Tire de loin, se protège, son chef utilise un fumigène |

**Entre eux :** un gang attaque un rival toutes les 9 à 15 minutes. L'attaquant gagne environ une fois sur trois si personne n'intervient.

# 15. Les missions à distance

1. Choisis 1 à 4 hommes, une cible et un mode. 3 missions en même temps au plus.
2. **La chance** compare la force de tes hommes à la difficulté. Elle reste entre 5 et 95 %.
3. **La durée** ajoute le trajet aller et retour.

| | Prudent | Agressif |
|---|---|---|
| Chance | -5 % | +8 % |
| Argent | -20 % | +20 % |
| Durée | +25 % | -15 % |
| Blessures | Deux fois moins | 40 % de plus |
| Recherche | -40 % | +50 % |

4. **Ça tourne mal** environ une fois sur trois : tu as 90 secondes pour les rejoindre.
5. À moins de 45 m, la mission devient un vrai combat.

# 16. Tes hommes : paie, loyauté, progrès

**La paie** tombe toutes les 10 minutes : 25 $ plus 1,50 $ par point de compétence.

**La loyauté** commence entre 55 et 75.

| Ce qui arrive | Loyauté |
|---|---|
| Payé | +3 |
| Pas payé | -15 |
| Victoire | +6 |
| Retraite | -3 |
| Défaite | -10 |
| Un compagnon mort | -8 |
| Blessure grave | -5 |

Sous 20, il a 35 % de chances de partir à chaque paie.

**Recruter :** 3 candidats, renouvelés toutes les 5 minutes, à partir de 240 $.

**Progresser :** toucher (+5), mettre à terre (+12), fouiller ou soigner (+15), gagner (+20). Chaque niveau demande 18 % de plus que le précédent.

| Trait | Effet |
|---|---|
| Sang-froid | Stresse 35 % de moins |
| Gâchette facile | Tire plus vite, parfois sans ordre |
| Trouillard | Rapide et moins cher, mais panique |
| Balafré | +15 de vie, moins discret |
| Fidèle | Ne part jamais |
| Gourmand | Coûte 50 % de plus, apprend 25 % plus vite |
| Ex-militaire | +3 en tir, coûte 25 % de plus |

# 17. Le butin

| Rareté | Chance | Bonus |
|---|---|---|
| Commun | 60 % | 0 |
| Inhabituel | 25 % | 1 |
| Rare | 11 % | 2 |
| Épique | 3,5 % | 3 |
| Légendaire | 0,5 % | 3 et un effet unique |

- Un légendaire est garanti après 250 coffres ou chefs sans en trouver.
- **Certaines armes viennent d'un quartier précis :** fusil d'assaut au Port et au Centre, revolver et fusil de précision au Centre.
- Les objets démontés donnent des pièces, jusqu'à 20 fois plus pour un légendaire.

# 18. La planque et les business

- **Planque :** chaque niveau d'une pièce coûte 75 % de plus que le précédent.
- **Business :** chaque niveau coûte 15 % de plus et produit 10 % de plus.
- **Le stock se remplit pendant 60 minutes**, puis s'arrête. Pense à récolter.

| Business | Production par minute au départ |
|---|---|
| Garage | 7 $ et 2 matériaux |
| Bar | 12 $ et un peu d'influence |
| Prêteur sur gages | 15 $ et quelques pièces |
| Entrepôt | 8 $ et 5 matériaux |
| Salle de jeux | 24 $ et de l'influence |

**Pendant ton absence :** la moitié de la production, 8 heures au plus.

# 19. L'argent sale et le blanchiment

1. Chaque jour, tu choisis combien blanchir. **20 % partent en commission.**
2. Chaque business et chaque location a sa limite par jour, de 200 $ pour un studio à 1 500 $ pour une villa. Les niveaux et les rénovations l'augmentent.
3. **Au-dessus de la limite**, le soupçon monte de 3 points pour 100 $ de trop.
4. Il baisse de 12 points par jour, 57 avec un avocat (1 200 $ par jour).

| Soupçon | Ce qui se passe |
|---|---|
| 35 | Contrôle. S'il n'est pas redescendu après 15 minutes, amende de 10 % de l'argent propre, sauf avec un avocat |
| 65 | Un bien gelé pendant 12 minutes |
| 65, après le gel | Si tu dépasses encore tes limites, sans avocat : saisie annoncée. 15 minutes plus tard, le bien est perdu, avec 25 % de l'argent sale de la planque |

**Le vol :** chaque jour, 3 % de risque de perdre 25 % de l'argent sale gardé à la planque.

# 20. Les receleurs

1. Ils paient 40 à 54 % de la valeur, 15 à 20 points de plus pour ce qu'ils aiment.
2. Leurs prix et leurs goûts changent chaque jour.
3. Ils ont un budget par jour : 1 500 $ pour le Brocanteur et le Marin, 2 400 $ pour la Galeriste.
4. Le Brocanteur refuse l'art, la Galeriste refuse l'électronique.
5. **Vendre une œuvre rare** ajoute 10 à ta recherche.
6. Un objet revendu peut devenir un indice dans ton dossier.

# 21. Le racket

1. Entre dans le commerce. **La menace** réussit 65 % du temps, plus souvent si le quartier te craint.
2. **La protection** coûte 8 d'influence et rapporte 30 % de moins, mais se passe mieux.
3. Le commerce rapporte 2 à 4 $ par minute.
4. **Tous les 3 jours (72 minutes)**, tu peux passer collecter. **La somme juste est 180 $.**
5. **Demander plus :** 20 % de risque qu'il appelle la police, puis 15 % qu'il aille voir un rival.
6. Chaque paiement l'appauvrit. Ruiné, il ferme l'accord. Il se refait avec le temps.
7. **Il t'appelle toutes les 15 à 25 minutes** s'il a un problème. Tu as 4 minutes pour venir.

# 22. L'immobilier et les locataires

### Acheter et rénover
- Tu revends à 85 % de la valeur.
- 3 rénovations au plus. Chacune coûte 20 % du prix, ajoute 22 % de valeur et 30 % de loyer.

### Louer
1. Tu fixes le loyer, de 60 à 150 % du prix normal. Trop cher, il s'énerve et le bien reste vide plus longtemps.
2. Le loyer tombe chaque jour, 170 $ pour un studio et 4 600 $ pour une villa.
3. **L'humeur du locataire commence à 70. À 20, il part.**
4. Une plainte sans réponse en 8 minutes coûte 25 points d'humeur.

| Profil | Loyer | À savoir |
|---|---|---|
| Tranquille | -10 % | Peu de soucis |
| Exigeant | +20 % | Se plaint souvent |
| Curieux | Normal | Remarque tout, peut devenir témoin |
| Fauché | +10 % | Souvent en retard, peut devenir une recrue |
| Bavard | +5 % | Répand des rumeurs, peut devenir informateur |
| Débrouillard | -20 % | Peut réparer lui-même ou devenir une recrue |

5. **Très content (80)**, il peut prendre son rôle particulier.
6. **L'agence**, à partir de 6 biens, gère tout contre 15 %.

# 23. Les squats

| Étape | Prix | Temps |
|---|---|---|
| Vide | Gratuit | Aucun |
| Nettoyé | 60 $ | 1 min |
| Aménagé (sert de planque) | 180 $ | 2 min |
| Confortable | 420 $ | 3 min |

- **La jauge d'expulsion** monte chaque jour de 28,6 points si le squat est vide, 24,2 nettoyé, 22 aménagé, 17,6 confortable. Chaque départ depuis le squat ajoute 3 points. À 100, c'est fini.
- Une fois sur deux ou presque (40 %), des occupants sont déjà là : négocier (150 $) ou les chasser, ce qui baisse ta réputation.

# 24. Les voitures et la circulation

### Voler
1. Approche-toi à moins de 1,8 m. La serrure prend de 3 secondes (compacte) à 10 (sportive), moins si tu es débrouillard.
2. Sortir un conducteur prend 1,2 seconde, et il t'a vu.

### Conduire
- **Les plus rapides :** sportive, puis coupé de luxe. **Les plus solides :** camion, fourgon.
- Quitter la route ralentit, la pluie fait glisser.
- **À 40 % de sa vie**, la voiture fume. **Détruite**, elle brûle 7 secondes puis explose à 5 m autour.
- Heurter quelqu'un à grande vitesse le met à terre. Un piéton réussit à s'écarter 7 fois sur 10.

### La circulation
1. Jusqu'à 36 véhicules, moins la nuit.
2. Les feux durent 14 secondes au vert et 2,5 à l'orange.
3. Un conducteur bloqué klaxonne après 2,5 secondes.
4. **Des tirs à moins de 26 m :** 45 % font demi-tour, 20 % abandonnent la voiture, les autres accélèrent.

### La police en voiture
Elle voit à 35 m, te perd au-delà de 55 m et descend de voiture à 12 m de toi. Hors de vue pendant une poursuite, ta recherche baisse deux fois plus vite.

# 25. La foule et la réputation

**La peur d'un passant**, de 0 à 100 %, monte avec un tir à 28 m, une arme à 9 m ou un corps à 12 m. Elle se transmet à 7 m.

| Peur | Réaction |
|---|---|
| 15 % | Il regarde, et filme parfois |
| 40 % | Il lève les mains |
| 55 % | Il fuit ou se cache |

Un passant sur quatre environ appelle la police, après 6 à 14 secondes.

**Ta réputation dans le quartier**, de -100 à +100 :

| Acte | Effet |
|---|---|
| Civil blessé, si on t'a vu sans cagoule | -6 |
| Civil tué, si un témoin t'a vu sans cagoule | -12, en plus des -6 de la blessure |
| Son corps découvert, si l'enquête t'a nommé | -12 |
| Racket par la menace | -5 |
| Protection proposée | +3 |
| Rue défendue | +4 |
| Aide à un commerce | +5 |
| Événement réussi | +6 |
| Chef battu | +10 |

- **Très respecté :** deux fois moins de témoins, prix 15 % plus bas.
- **Très craint :** 40 % de témoins en plus, prix 15 % plus hauts, rues vides, mais racket plus rentable.

# 26. Les 400 habitants et les rumeurs

### Leur journée
1. Chacun a un logement, un métier et 2 à 6 proches.
2. **Horaires :** bureau 8 h à 18 h, commerce 9 h à 20 h, de nuit 21 h à 6 h. Certains sont retraités ou sans emploi.
3. Il y a aussi les courses, le bar, la promenade, les visites et quelques imprévus. La plupart dorment de 23 h à 7 h.
4. Loin de toi, leur place est seulement calculée. Près de toi, ils apparaissent vraiment.

### Leur avis sur toi

| Souvenir, pour un témoin direct | Avis |
|---|---|
| Meurtre | -60 |
| Violence | -24,5 |
| Vol | -12,5 |
| Menace | -11 |
| Racket | -6 |
| Aide | +12 |
| Cadeau | +15 |

L'avis revient doucement vers zéro. Chacun garde 8 souvenirs au plus.

### Les rumeurs
1. Un témoin raconte à ses proches, toutes les 45 à 120 secondes.
2. À chaque tour, trois personnes au plus l'apprennent et la vérité perd 18 points en moyenne. Sous 35 %, la rumeur ne parle plus de toi.
3. Elle change ta réputation. Une fois sur quatre, elle arrive aussi à la police.

### Après une mort
La place de la victime est reprise, son logement reçoit de nouveaux habitants 5 à 10 minutes plus tard, et ses proches sont en deuil.

# 27. Les événements de rue

Un toutes les 3 à 5 minutes, à 30 à 80 m de toi. Tu peux les ignorer.

| Événement | Durée | Ce que tu peux y gagner |
|---|---|---|
| Règlement de comptes entre gangs | 1 min 40 | Influence, butin |
| Homme en difficulté | 1 min 30 | Une recrue |
| Voiture de luxe mal garée | 2 min 30 | La voiture |
| Vendeur ambulant | 2 min 30 | Une arme, 350 $ |
| Indic | 2 min | La position d'un coffre, 120 $ |
| Agression | 1 min 15 | 80 $ et de l'influence |
| Descente chez un rival | 1 min 40 | Une occasion |

# 28. Les gros coups

- **Épicerie :** le gérant donne l'alarme après 10 secondes. Caisse de 200 à 300 $, coffre de 350 à 600 $. Vide, sors, c'est gagné. À refaire après 2 minutes.
- **Fourgon blindé :** arrête-le (il doit être bloqué 2,5 secondes), neutralise 2 convoyeurs, ouvre en 10 secondes. 3 caisses de 700 à 1 100 $. À refaire après 15 minutes.
- **Entrepôt du Port :** 6 gardes, prends 4 caisses sur 5. À refaire après 15 minutes.
- **Bijouterie :** 2 gardes, alarme après 26 secondes, vide 5 vitrines sur 6. À refaire après 20 minutes.
- **Livraison :** 4 minutes pour arriver, 420 $, et 250 $ de plus avec plus de 85 % de carrosserie.

# 29. Les contrats

1. **Ouverts après 3 cambriolages.** La première offre vient 7 minutes plus tard.
2. 3 offres au plus, valables 15 minutes. 2 contrats en cours. Chacun se fait en 15 minutes.
3. **Observe la cible** à moins de 32 m : ses habitudes en 6 secondes, ses gardes en 12, sa faiblesse en 20.
4. **Choisis ton approche.**

| Approche | Gain | Gardes |
|---|---|---|
| Discrète | +15 % | Normaux |
| Frontale | Normal | +25 % |
| Indirecte | -10 % | Moitié moins |

5. **Sa faiblesse** ouvre une autre solution : payer un garde (180 $), racheter une dette (150 $), s'entendre avec le chauffeur (150 $), déposer une lettre, laisser un mot, immobiliser la voiture.
6. **Agis, puis rends le contrat.** Gain de base : 700 à 1 400 $.
7. **La relation avec le commanditaire :** réussite +12, échec -10, refus -3, trahison -60. À 50, il devient un allié et paie 10 % de plus.

**La cible est souvent seule** en milieu de journée et la nuit chez elle.

# 30. Les vengeances

1. Après un mort, un proche a environ 35 % de chances de vouloir se venger. La famille et les caractères forts y pensent plus.
2. Il se décide 3 à 7 minutes plus tard.
3. **Un avertissement** arrive toujours, 2 à 4 minutes avant.
4. Tu réponds :

| Réponse | Prix | Réussite de base |
|---|---|---|
| S'expliquer | Gratuit | 30 % |
| Protéger sa famille | 400 $ | 70 % |
| L'aider à partir | 600 $ | 75 % |
| Payer | 800 $ | 80 % |

Raté, tu peux réessayer après une minute, avec 20 % de plus.

5. **Sans réponse :** dénonciation (35 %), embuscade (25 %), alliance avec un rival (25 %) ou tueur engagé (15 %).

# 31. Le téléphone

### Appeler quelqu'un pour qu'il vienne
1. Il se prépare 3 à 8 secondes, puis part vraiment, à pied ou en voiture.
2. Tu le suis sur la carte, avec son temps d'arrivée. Il peut être retardé ou attaqué.
3. Après 5 minutes sans arriver, il renonce. 3 venues en même temps au plus.

### Vendre ou commander
1. Choisis un rendez-vous (40 à 80 secondes) ou une livraison (1 à 2 minutes).
2. Il t'attend 3 minutes.
3. **Le risque de piège** est de 8 % au départ. Il double pour une vente en ligne, triple pour un objet rare et augmente si ton téléphone est écouté. C'est la police ou des voleurs.

### L'écoute
1. Chaque appel louche use la ligne de 2, un message de 1, un marché de 8. Elle s'use moins avec le temps.
2. **À 50 :** premiers signes, comme un grésillement ou une voiture qui attend.
3. **À 80 :** chaque minute, la police peut se mettre à écouter.
4. Écouté, ce que tu dis peut devenir un indice. Change de téléphone (150 $) ou prends un jetable (60 $).

### Le traçage
Au niveau 2 de recherche, un téléphone allumé réduit la zone presque de moitié et la fait suivre. Éteint, plus rien.

### Le téléphone d'une victime
1. Il sonne toutes les 1 à 2 minutes et demie.
2. **Mentir :** 3 minutes gagnées, doute +25. **Envoyer un message :** 1 min 30, doute +15. **Ignorer :** doute +35.
3. Un proche qui doute trop vient voir, ou prévient la police.

### Les événements
1. Le premier vers 10 minutes, puis un toutes les 13 à 21 minutes.
2. Tu as 90 secondes pour répondre, puis 3 minutes pour agir.
3. Le même ne revient pas avant 1 h 30.

### L'accord avec un rival
Une trêve demande 45 de relation, un partage 60. Chacun dure 10 minutes. Attaquer rompt l'accord et baisse la relation.

# 32. Les amis

1. Tu les croises à leurs heures, le premier après 1 min 30 au plus tôt, puis un toutes les 25 à 40 minutes.
2. **La relation commence à 25.** Un verre ou un service, +6. Un appel, +1. Un refus, -3. L'ignorer, -4.
3. Oublié, il s'éloigne lentement, sans descendre sous 30.
4. **40 :** un service ou une voiture. **65 :** il vient se battre. **85 :** une montre en cadeau ou une mission.
5. Un service tous les quarts d'heure au plus.
6. **Leur histoire** avance à 30, 50 et 65 de relation. Tes réponses changent ce qu'ils te disent.

# 33. La météo et la journée

### La journée
Aube de 6 h à 8 h 30, crépuscule de 18 h à 20 h 30. Les lampadaires s'allument à 18 h 30 et s'éteignent à 7 h 30. La nuit dure 16 minutes réelles, le jour 8.

### La météo

| Temps | On voit | On entend | La route |
|---|---|---|---|
| Ciel dégagé | Mieux | Mieux | Sèche |
| Nuages | Normal | Un peu mieux | Bonne |
| Accalmie | Normal | Mieux | Bonne |
| Pluie | Normal | Normal | Normale |
| Averse | -15 % | -25 % | Glisse |
| Brume | -30 % | Normal | Presque normale |
| Orage | -20 % | -45 % | Glisse |

- Chaque temps appelle le suivant : des nuages amènent souvent l'orage, surtout vers 17 h.
- La brume vient surtout tôt le matin.
- **Pour un coup discret :** l'orage couvre le bruit, la brume cache.

# 34. Le journal et la radio

1. Après un fait marquant, la nouvelle sort en 30 à 90 secondes.
2. **Une nouvelle sur cinq se trompe** : lieu, cause ou coupable.
3. Tu les retrouves dans l'application Actus et le menu Affaires.

# 35. Quitter la ville

1. **Il faut** contrôler les 3 quartiers et posséder les 20 biens.
2. **Tu gardes** 2 hommes, 1 objet et tes points.
3. **Tes points :** 5, plus 4 par million de fortune, plus 2 par ville déjà quittée.
4. **La ville suivante** est 20 % plus dure, jusqu'au double.

| Amélioration | Points |
|---|---|
| Commencer avec 1 500 $ propres | 1 |
| Quartiers favorables au départ | 1 |
| Carte connue dès le début | 1 |
| 10 % d'influence en plus | 2 |
| Pièces de la planque un niveau plus haut | 2 |
| Une arme rare au départ | 2 |
| Témoins 15 % moins vite méfiants | 2 |
| 2 niveaux d'effraction | 2 |
| Défense 25 % moins chère | 2 |
| 2 places de garage en plus | 2 |
| Hommes plus loyaux de 10 points | 2 |
| Receleurs qui paient 8 % de plus | 3 |
| 15 % de blanchiment en plus | 3 |
| Biens 8 % moins chers | 3 |
| Dossiers connus deux fois plus vite | 3 |
