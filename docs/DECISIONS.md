# Décisions

## Avant la vague 0
- `.claude/agents/` et `docs/ASSETS.md` étaient cités mais absents du projet et introuvables sur la machine. Les 16 rôles ont été écrits à partir de `PROMPT.md` et de `CLAUDE.md`. `docs/ASSETS.md` est rédigé par `architecte` en vague 0.
- Le dossier n'était pas un dépôt Git : dépôt local créé, branche `main`, sans dépôt distant.
- Les sauvegardes sont dans `src/save/` et non dans `src/core`, car elles utilisent le stockage du navigateur.
- Les sons sont synthétisés avec Web Audio : aucun fichier à télécharger, aucune licence à gérer.

## Vague 0
- Planque et mission partagent un seul état et une seule carte. Phases : planque, mission, bilan.
- Une rue accueille un business, et chaque business n'existe qu'en un exemplaire.
- Les 3 emplacements du GDD demandent des objets : une protection (gilet) et deux accessoires (trousse de soins, cocktail Molotov pour l'ordre « lancer »).
- Les pièces du démontage sont un compteur à part, pas une quatrième ressource de production.
- Une contre-attaque ignorée fait perdre la rue ; le business garde son niveau et s'arrête jusqu'à la reprise.
- La police de niveau 2 arrive à pied avec deux voitures et des barrages posés : la conduite est hors V1.
- Pas de `@preact/preset-vite` : Vite compile déjà le JSX. Le test utilise le Chrome installé, aucun navigateur téléchargé.

## Vague 1
- Sans aucun homme, 3 volontaires gratuits arrivent ; sans arme, une arme commune est fournie. Le joueur n'est jamais bloqué.
- L'équipement des morts revient au stock. Seul un déserteur part avec son arme.
- Tenir la zone suffit pour prendre une rue. Éliminer le gang est facultatif.
- Les munitions en réserve sont infinies pour les ennemis, limitées pour l'équipe.
- La police combat aussi le gang.
- Les murs s'ouvrent autour de l'équipe et des ennemis visibles, au lieu de rendre tout le bâtiment transparent.
- Simplifié : la main gauche ne tient pas les armes longues en visée debout ; un homme porté est figé.

## Vague 2
- Une patrouille appelée arrive toujours : la jauge est gelée pendant son trajet. Avant, l'alarme de l'épicerie retombait sous le seuil et la police ne venait jamais.
- Au braquage, on ne part qu'avec tous les hommes debout dans la zone. Abandonner un homme à terre demande une confirmation.
- Une nouvelle partie efface l'ancienne sauvegarde dès la confirmation.
- « Enregistrer et quitter » revient au menu même si la sauvegarde est refusée, avec un avertissement.
- La fenêtre « Pendant ton absence » ne s'ouvre qu'à partir de 60 s. En dessous, les gains sont versés sans rien dire.
- En développement seulement, `window.clan` donne accès à la partie pour les essais.

## Vague 3
- À la victoire d'une prise ou d'une défense, le butin restant est ramassé d'office. Il ne donne pas d'expérience de fouille.
- La garnison tient ses abris et vise l'homme le plus exposé. Foncer à découvert est nettement moins rentable que se couvrir.
- Une cible contournée est plus facile à toucher (+25 points) et stresse 1,5 fois plus, pour les deux camps. Une cible en mouvement n'est jamais « contournée ».
- Un homme paniqué cherche d'abord un abri proche, au lieu de traverser la carte.
- Simplifié : être sur le flanc est un avantage réel, mais les robots d'essai n'y gagnent pas plus qu'en restant à couvert, car la course les expose. Deux agents ont essayé, on en reste là. Piste gardée : un ennemi cloué ne tire plus sur celui qui le fixe (elle rend aussi le rush trop fort à la Gare).
- En réserve : les portraits ne reprennent pas l'apparence des modèles 3D.
- L'épicerie se braque de nouveau après 2 minutes (4 au départ) : l'attente pesait trop. Le coffre rapporte moins en échange.
- Une nuit hors ligne rapporte environ 9 900 $ au lieu de 21 900 $, pour que les missions gardent leur intérêt.

## Ville ouverte
- Demande de Baptiste : balade libre avec actions sur place. Règles dans `docs/GDD.md`, consignes dans `docs/VILLE-OUVERTE.md`.
- Codex sert aux portraits et aux illustrations de lieux. Le reste du design ne change pas.
- En défense, chaque vague a son propre moral. Si la première craque, la suivante arrive quand même.
- En balade, l'équipe ne tire jamais d'elle-même sur quelqu'un qui n'attaque pas, ni sur un fuyard.
- 6 des 30 places en ville sont réservées à l'équipe, donc 24 autres personnes debout au plus.
- Se cacher de la police quand on est recherché réussissait 46 % du temps en simulation (cible : 70 %), 67 % depuis l'intégration finale. Rentrer à la planque réussit 78 à 100 % du temps.
- Limite connue : le rythme de réflexion de l'IA dépend de l'identifiant des unités, donc un même combat peut être plus ou moins dur d'une fois à l'autre. Les taux publiés en font la moyenne.

## Vague 4
- Image construite sur le VPS à partir du dernier commit : Docker n'est pas installé sur le Mac, le conteneur n'a donc jamais été construit.

## Intégration finale
- La police en ville fouille la rue de la dernière piste, pas celle où l'équipe se trouve vraiment. Équipe hors de vue depuis 4 s (8 avant) : elle passe à la fouille et n'envoie plus de nouvelle patrouille. Se cacher réussit ainsi 67 % du temps, on en reste là (cible : 70 %).
- En ville, les renforts entrent d'abord loin de l'équipe, jamais dans son dos. Défense des Acacias à 3 : 61 % au lieu de 55 % sur le même banc.
- Un guetteur ne réagit qu'aux bruits de sa propre rue. L'action en cours tranche si deux zones se chevauchent.
- Tant que l'épicerie n'a jamais été braquée, une flèche y mène et une phrase rappelle les gestes. Ensuite la flèche mène à la première rue à prendre.
- Le bilan montre la recherche atteinte, sur 100, et non le total cumulé pendant la sortie.
- Deux arrivées du même camp à moins de 8 s ne font qu'une annonce. Chaque entrée garde sa flèche.
- Limite connue : quand des hommes se croisent, leurs étiquettes s'échangent aussi. C'est le croisement réel, pas un tremblement.

## V2, cadrage
- La V1 est gardée sous l'étiquette Git `v1`.
- Une seule carte continue au lieu de quartiers chargés un par un (GDD, « Ville ») : c'est ce que demande la balade libre.
- Port et Centre-ville d'abord, Quartier d'affaires et Vieille ville plus tard.
- La nuit reste permanente : Baptiste aime le design actuel. Seule la météo change.
- Conduite de véhicules et police niveau 3, exclues de la V1, entrent en V2.
