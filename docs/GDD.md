# Document de game design

## Vision
Tu pars d'un garage miteux avec 3 hommes et tu prends la ville, rue par rue. Le joueur gère sa planque et ses business, puis dirige son équipe dans des combats de rue tendus.

- Inspirations : les jalons de Satisfactory, les personnages de RimWorld, la conquête de carte d'OpenFront.
- Solo, dans le navigateur, sessions de 15 à 30 minutes.
- Personnages, gangs, marques et villes sont inventés.

## Boucle de jeu
1. Récolter ce que les business ont produit.
2. Améliorer la planque ou un homme.
3. Lancer un braquage ou attaquer une rue.
4. Ramener argent, matériaux et parfois une arme rare.
5. Débloquer le jalon suivant, qui ouvre une nouvelle mécanique.

## Combat
Temps réel avec **pause active** (Espace). Le joueur donne des ordres à l'équipe entière ou à un homme : aller, se couvrir, tirer, lancer, soigner, ramasser, fuir. Les ordres peuvent être donnés pendant la pause.

- Grille de 1 m. Couverture basse : -40 % de chances d'être touché. Couverture haute : -65 %. Contournement : la couverture ne compte plus.
- Chances de toucher selon la compétence, la distance, l'arme, la couverture et le stress.
- 2 à 4 balles suffisent à mettre un homme sans protection à terre.
- Tirs de suppression : ils ne tuent pas forcément, mais font monter le stress et baisser la précision.
- Blessures localisées : jambe (lent), bras (imprécis), torse (saignement).
- Un homme à terre a 60 secondes pour être stabilisé ou porté. Il ne meurt que s'il est abandonné ou non soigné. Une blessure grave l'immobilise ensuite 10 minutes de jeu.
- Munitions limitées et rechargement visible.
- Les ennemis se couvrent, contournent, appellent des renforts, et fuient quand le moral casse.

## Hommes
- 4 compétences de 1 à 20 : tir, corps à corps, discrétion, débrouille. Elles montent à l'usage.
- 2 traits tirés au sort, dont au moins un avec un inconvénient. Exemples : Sang-froid, Gâchette facile, Trouillard, Balafré, Fidèle, Gourmand, Ex-militaire.
- Loyauté de 0 à 100 : salaires, victoires et pertes la font bouger. Sous 20, il peut partir avec son arme.
- 3 emplacements : arme, protection, accessoire.

## Butin
| Rareté | Chance | Bonus aléatoires |
|---|---|---|
| Commun | 60 % | 0 |
| Inhabituel | 25 % | 1 |
| Rare | 11 % | 2 |
| Épique | 3,5 % | 3 |
| Légendaire | 0,5 % | 3 et un effet unique |

- Sécurité anti-malchance : un légendaire garanti au plus tard après 250 coffres ou boss.
- Les doublons se démontent en pièces, qui servent à relancer un bonus.

## Police
Jauge de recherche de 0 à 100. Coups de feu, morts et témoins la font monter. Elle baisse hors de vue et avec des pots-de-vin.

| Niveau | Seuil | Réponse |
|---|---|---|
| 1 | 20 | Patrouille de 2, pistolets |
| 2 | 45 | 2 voitures, fusils à pompe, barrages |
| 3 | 70 | Unité d'intervention : boucliers, fusils d'assaut, fumigènes |
| 4 | 90 | Descente possible sur la planque |

L'équipement de l'unité d'intervention peut être récupéré : c'est l'un des meilleurs butins du jeu.

## Ville
Des quartiers de difficulté croissante, chargés un par un. Chaque quartier est découpé en rues à prendre, puis à défendre.

| Quartier | Ennemis | Gain principal |
|---|---|---|
| Banlieue | Petites frappes | Argent, pistolets |
| Port | Gang organisé | Matériaux, contrebande |
| Centre-ville | Mafia rivale | Business rentables |
| Quartier d'affaires | Sécurité privée | Équipement rare |
| Vieille ville | Le parrain | Armes légendaires |

Une rue tenue rapporte un revenu et peut accueillir un business. Les rivaux contre-attaquent, avec une alerte 2 minutes avant.

## Ville ouverte
Demande de Baptiste : « balader librement dans la ville, faire les actions que je veux où je veux ».

- **Sortir** : depuis la planque, avec 1 à 6 hommes. Ni objectif ni chrono, mêmes ordres et même pause qu'en combat. Le temps, la production et les paies continuent. Les missions lancées depuis les menus restent.
- **Rentrer** : tous les hommes debout devant la planque, puis « Rentrer ». C'est là que le butin porté est acquis et que les blessés sont soignés. Sans tir, butin, blessé ni action, retour direct sans bilan. Sinon un seul bilan résume toute la sortie.
- **Une action à la fois**, sans écran de coupure. Finie ou abandonnée, la balade continue. L'influence et la rue sont acquises tout de suite, le butin au retour.
  - Braquage : commence quand on fouille la caisse ou le coffre. Réussi quand la caisse est vide et l'équipe hors de l'épicerie. L'épicier se méfie ensuite 2 minutes, comme pour un braquage lancé du menu.
  - Prise de rue : commence quand un homme entre dans la zone d'une rue débloquée. Quelques guetteurs sont toujours là, le reste de la garnison sort au début de la prise. S'éloigner l'abandonne.
  - Défense : l'alerte de 2 minutes tombe aussi en balade. Être sur place à l'heure lance la défense, qu'on peut avancer. Personne sur place : rue perdue. Pendant une action, le décompte attend.
  - Business : récolter, ouvrir ou améliorer devant le local, au calme.
  - Fouille : caisses des rues du gang, remplies toutes les 15 minutes, et corps.
- **Hommes** : on peut appeler ceux restés à la planque, ils sortent par la porte. On peut en renvoyer un depuis la planque. Un homme rentré ne ressort pas pendant la même sortie : pas de soin gratuit en plein combat.
- **À terre** : 60 secondes, comme partout. Porté, le décompte s'arrête ; ramené à la planque, il est sauvé. Plus personne debout : l'équipe et le butin porté sont perdus.
- **Vie de la rue** : passants, guetteurs et rondes du gang chez lui. La police patrouille dès le niveau 1, jamais avant. Tout apparaît et disparaît hors de vue, 30 personnes debout au plus.

## Économie
- 3 ressources : argent, matériaux, influence.
- Business : garage, bar, prêteur sur gages, entrepôt, salle de jeux. 10 niveaux chacun.
- Coût d'un niveau : `base × 1,15^niveau`. Production : `base × 1,10^niveau`.
- Production hors ligne : 50 % du rythme normal, 8 heures maximum.
- Planque : dortoir, atelier, infirmerie, armurerie, bureau. 5 niveaux chacun.

## Progression longue
- Jalons : 40 au total, de petite frappe à parrain. Chaque palier donne une récompense visible.
- Prestige : quitter la ville pour une plus dure, en gardant 2 hommes, 1 objet et des points de réputation permanents.
- Classement par saison sur la valeur de l'empire. Il demande un calcul côté serveur : après la V1.

## Direction artistique
- Low-poly soigné, ville de nuit sous la pluie : bitume mouillé, brume, lampadaires orange, néons roses et cyan, gyrophares bleus et rouges.
- Caméra orthographique isométrique, rotation par quarts de tour, zoom. Les murs qui cachent l'équipe deviennent transparents.
- Équipe surlignée en vert, rivaux en orange, police en bleu. Lisible sans zoomer.
- Interface sobre et sombre, une seule couleur d'accent, chiffres bien lisibles.
- Ressenti des tirs : flash, traçante, impact, léger tremblement, douille, son sec.

## Périmètre V1
À faire :
- Banlieue seule, 3 rues, 1 gang.
- La planque avec 3 pièces : dortoir, atelier, infirmerie.
- 3 hommes au départ, 6 maximum.
- 4 armes : pistolet, fusil à pompe, pistolet-mitrailleur, batte.
- 1 braquage : l'épicerie de nuit.
- Police niveaux 1 et 2.
- 2 business : garage et bar.
- Ville ouverte dans la Banlieue : balade libre et actions sur place (demande de Baptiste).
- 8 jalons, les 5 raretés, la sauvegarde locale et la production hors ligne.

Pas en V1 : autres quartiers, unité d'intervention, descente sur la planque, prestige, classement, comptes en ligne, mobile, conduite de véhicules.

## Périmètre V2
Détaillé dans `docs/V2.md` : trois quartiers d'un seul tenant, circulation et voitures conduisibles, foule, réputation, nouveaux coups et événements de rue.
