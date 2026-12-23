# V3 : points à finir à l'intégration

Relevés par les agents de la vague 3, repris un par un en vague 4. Coché : fait et vérifié. Vide : laissé, avec la raison.

## Fait
- [x] assets.json, champ `base` corrigé pour les quatre objets
- [x] `propertyId` sur `enter_city` : départ et retour par un appartement joués
- [x] sim.ts `frozen()` : le jeu se fige pendant le choix avocat ou peine
- [x] `V3_OPEN` à vrai
- [x] remote.json, `power` : prévisions à moins de 2 points du résultat sur 2 000 tirages
- [x] taille de l'interface rangée dans Settings
- [x] crowd.json : `burglarySeen` séparé du vol de voiture (même valeur, -2)
- [x] rhythm.ts : courbes d'heures et de météo dans city.json
- [x] un seul test pour les hommes d'une équipe envoyée : `isGuest`
- [x] teintes de voitures : une seule liste, `CAR_TINTS` dans src/data
- [x] world, pas de 90 ms : c'est le tout premier pas, caches de carte vides. Le jeu le fait pendant le chargement (`createWarmUp`), aucun à-coup en balade
- [x] sauvegarde : check-save repassé ; dans Chrome, rechargement en cambriolage, prison, hôpital et mission à distance
- [x] missions à distance vues à l'écran, rechargées en pleine scène, et mission du menu lancée en même temps
- [x] attaque avec le joueur : effectif d'en face à la mesure de la prévision, blessures légères si la rue est prise
- [x] joueur, avec E : achat de voiture, squat, vente au receleur, racket
- [x] ui : se rendre (K), prise d'objet, compte à rebours de la police, mini-carte pleine au bord
- [x] HUD : 60 images/s avec les ombres floues, en ville et dans une maison
- [x] economy : compteurs de cambriolage et loyauté en prison

## Voulu, rien à faire
- voiture_sport : 4 sièges dans le modèle, 2 dans vehicles.json
- facade_2 et facade_11 (villas) : pas d'intérieur
- hôpital : lieu de réveil, pas de soin payant
- cambriolage à distance : de l'argent, pas d'objets

## Laissé
- [ ] son : jamais écouté, un agent ne peut pas l'entendre. Baptiste : course, alarme, répliques, radio
- [ ] pas vus à l'écran : collecte du racket, corps porté et coffre de voiture, retour d'un habitant pendant le vol, perceuse, coffre-fort, tout-terrain repeint, logement et atelier d'un bien
- [ ] squad.ts : distances et délais de comportement en dur. Ce ne sont pas des nombres d'équilibrage ; les déplacer risquait de changer le suivi sans rien apporter au jeu
- [ ] commerçants menacés sans arme (2 sur 12 paient) : à régler après un essai de Baptiste, une menace sans arme peut rester faible
- [ ] équilibrages à juger en jouant longtemps : surplus de ~3 300 $ blanchi en vidant la jauge, `stashRisk`, cambriolage de fin de partie, 292 meubles et 16 coffres, tutoriel
- [ ] équipe avec gangs : 2 graines sur 8 perdaient un homme, non repris
