# Document de design V3

Le code fait foi. Précisions prises en posant les contrats : `docs/DECISIONS.md`, « V3, cadrage » et « V3, contrats ».

## 1. Le personnage du joueur

- Contrôle direct : ZQSD pour bouger, souris pour viser. Clic gauche : attaquer. Maj : courir. Ctrl : s'accroupir, sans bruit. E : interagir. R : recharger. 1 à 4 : armes. Tab : carte et équipe. Espace : pause active.
- Les touches passent par event.code, pour marcher en AZERTY comme en QWERTY, et sont modifiables.
- Déplacement continu avec glissement le long des murs, relatif à la caméra. Accélération courte : le personnage répond immédiatement.
- La caméra suit avec une légère avance vers le curseur. Les toits et les murs gênants s'effacent.
- Il a les mêmes règles de blessures, de couverture et de munitions que les autres. Ses compétences montent à l'usage, avec une nouvelle : effraction.
- Seul : plus discret, et le joueur garde tout le butin. En équipe : plus fort, mais plus voyant, et chaque homme prend une part.

### Défaite

- À terre : un homme présent peut le relever. Sinon, il se réveille à l'hôpital, sans son argent sale sur lui ni son arme en main.
- Arrêté : il choisit entre payer un avocat ou purger une courte peine. Pendant la peine, le temps avance, l'équipe tourne seule et sa loyauté baisse.
- L'argent en banque, les biens et l'équipement stocké ne sont jamais perdus.

## 2. L'équipe à répartir

- Depuis la carte, le joueur choisit des hommes, une cible et une mission : attaquer une rue, défendre, racketter, cambrioler, escorter, surveiller.
- Avant l'envoi, il voit les chances de réussite, la durée, le gain attendu et le risque. Prudent ou agressif : un seul réglage.
- Trois missions en même temps au maximum. Loin du joueur, elles sont calculées en version simplifiée. S'il arrive sur place, elles passent en temps réel dans un état cohérent.
- Le joueur peut rappeler ses hommes, et reçoit une alerte quand une mission tourne mal, avec le temps de la rejoindre.
- Trois hommes au maximum peuvent le suivre. Ordres rapides : suivre, tenir, attaquer, se replier.

## 3. Cambriolages

- Repérage : observer une maison révèle ses habitants, leurs horaires, l'alarme et une estimation du butin.
- Entrée : porte forcée (rapide, bruyante), crochetage (lent, discret), fenêtre, clé volée. Le crochetage est une épreuve d'adresse courte, abstraite, sans procédure réaliste.
- Fouille : chaque meuble prend du temps. Le sac a une capacité, donc il faut choisir. Un coffre demande un outil ou d'obliger l'habitant à l'ouvrir.
- Bruit : chaque action a un rayon de bruit, affiché au sol. La nuit, la pluie et la radio le réduisent.
- Sortie : l'alarme ou un appel lance un compte à rebours visible avant l'arrivée de la police.
- Revente : les objets volés se vendent chez des receleurs, dont les prix et les goûts changent. Les objets rares attirent l'attention.
- Une maison cambriolée ne redevient intéressante qu'après 3 jours de jeu, et mieux protégée.

### Intérieurs

- 12 modules de pièces au minimum, assemblés par une graine liée au bâtiment : le même bâtiment donne toujours le même intérieur.
- Quatre niveaux : modeste, moyen, aisé, luxe. Ils changent les meubles, le butin et la sécurité.
- Un intérieur est chargé à l'entrée et libéré à la sortie. Un seul est actif à la fois.
- Objectif : 40 bâtiments cambriolables en V3.

## 4. Coups en solo

- Braquer un passant ou un commerce : viser oblige à obéir, plus ou moins bien selon le caractère de la victime.
- Racket : intimider un commerçant, puis revenir chaque semaine. Trop demander le ruine, ou le pousse vers la police ou un rival.
- Meurtres : possibles, jamais gratuits. Un corps se découvre, un témoin parle, la recherche monte fort et longtemps, le quartier craint le joueur et ses commerces rapportent moins. Un corps peut être déplacé dans un coffre de voiture pour retarder l'alerte.
- La violence reste sobre : pas de gore, pas de torture, aucun enfant dans le jeu.

## 5. L'IA des habitants

Des règles à score, sans appel à une IA externe.

- Perception : cône de vision, lumière, bruit. Trois états visibles : calme, méfiant, alerté. Un habitant méfiant va vérifier avant de réagir.
- Caractère, tiré à la création : peureux, coopératif, courageux, bagarreur, malin. Il décide de la réaction : se cacher, fuir, appeler, obéir, se battre, ou faire semblant d'obéir.
- Appel à la police : il prend quelques secondes et peut être interrompu.
- Témoins : ils retiennent ce qu'ils ont vu (visage, tenue, voiture). Un masque ou un changement de tenue réduit le signalement.
- Routine simple : présent la nuit, absent en journée selon son travail, avec des exceptions.
- Souvenirs limités : une victime reconnaît le joueur et s'équipe mieux.
- Les réactions doivent être lisibles : un geste, une icône et une courte réplique. Le joueur doit toujours comprendre pourquoi il a été repéré.
- Coût : IA complète à moins de 40 m, simplifiée jusqu'à 100 m, statistique au-delà.

## 6. Argent sale et argent propre

- Les coups rapportent de l'argent sale. Il paie les hommes, les armes, les receleurs et les pots-de-vin.
- Les biens immobiliers, les voitures neuves et les améliorations légales se paient en argent propre.
- Chaque business et chaque location blanchit un montant limité par jour, contre une commission. C'est un simple curseur de jeu, sans détail sur des méthodes réelles.
- Dépasser la limite fait monter une jauge de soupçon financier : contrôle, puis gel d'un bien, puis saisie. Elle redescend avec le temps ou grâce à un avocat.
- L'argent sale transporté ou stocké peut être volé ou saisi.

## 7. Immobilier et voitures

- 20 biens à vendre : studio, appartement, maison, local commercial, entrepôt, villa.
- Un bien peut servir de planque, d'atelier, de garage, de logement pour l'équipe ou de location. Un seul usage à la fois.
- Rénover augmente la valeur, le loyer et la capacité de blanchiment.
- Un locataire paie, se plaint, part, ou remarque des choses. Trois types suffisent.
- Squat, version simple : occuper un bien vide donne une planque gratuite et temporaire, avec un risque d'expulsion croissant.
- Voitures : 6 modèles inventés, neufs chez le concessionnaire ou volés. Une voiture volée est recherchée tant qu'elle n'est pas repeinte. Chaque voiture possédée est unique, sauvegardée et garée dans un garage.

## 8. Rythme

- 15 nouveaux jalons.
- Premier cambriolage réussi en 10 minutes, premier blanchiment à 25 minutes, premier bien acheté vers 1 h 30, première villa vers 15 heures.
- Jouer seul et répartir l'équipe doivent rapporter autant à l'heure. L'un paie l'adresse, l'autre l'organisation.
- Aucune activité ne doit dépasser les autres de plus de 25 % en gain horaire.

## 9. Performance

- 60 images par seconde sur un MacBook Air M2, moins de 200 draw calls, premier chargement toujours sous 20 Mo.
- Réponse au clavier en moins de 50 ms : le personnage du joueur est affiché sans attendre l'interpolation des autres unités.

## 10. Réservé à la V4

Emploi du temps complet des habitants, rumeurs, enquêtes avec inspecteur, contrats sur des cibles, vengeances des proches, prison jouable, procès, squats avancés, prestige, classement. Ne les développe pas, mais n'empêche pas leur ajout.
