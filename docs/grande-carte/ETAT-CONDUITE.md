# État des lieux : la conduite

Lecture et mesures du 27 décembre 2026, avant la vague 1. Aucun code du jeu n'a été changé. Les numéros de ligne sont ceux de ce jour-là ; d'autres fichiers du projet étaient en cours de modification.

**En bref.** La direction répond déjà vite. Ce qui gêne, c'est l'élan qui disparaît, un volant tout ou rien, l'absence totale de glissade, des voitures touchées aussi dures que des murs, et une caméra que la voiture dépasse quand elle va vite. Un prototype du modèle proposé tient les 12 cibles du banc en réglage Souple et Nerveux, 11 sur 12 en Arcade. Il n'a pas encore été conduit : seul Baptiste peut dire s'il est agréable.

## 1. Conduite dans Chrome

**Comment.** Chrome sans fenêtre, serveur à part sur le port 5473 (arrêté), vraies touches W, A, S, D. Le conducteur est **un robot**, qui lit la place de la voiture avec 120 ms de retard. Il mesure bien les délais, la caméra et les chocs. Il ne ressent rien, et il se coince plus qu'une personne : ses nombres de chocs sont un ordre de grandeur, pas une référence. 7 minutes, 3 km, 60 images par seconde du début à la fin.

| Trajet (82 s comptées) | Distance | Moyenne | Chocs (forts) | À l'arrêt | Hors chaussée | Voiture derrière un bâtiment | Route à 2 s hors de l'écran |
|---|---|---|---|---|---|---|---|
| Berline, jour | 376 m | 17 km/h | 29 (1) | 29 % | 20 % | 52 % * | 0 % |
| Sportive, nuit | 629 m | 28 km/h | 24 (3) | 20 % | 37 % | 6 % | 26 % |
| Camion, averse, jour | 620 m | 27 km/h | 5 (3) | 6 % | 7 % | 12 % | 0 % |
| Sportive, averse, nuit | 750 m | 33 km/h | 13 (5) | 12 % | 22 % | 17 % | 28 % |
| Berline, pluie, jour | 633 m | 28 km/h | 8 (4) | 17 % | 23 % | 3 % | 1 % |

\* Coincée longtemps au même endroit, entre une file au feu et une façade de l'avenue Centrale.

« Derrière un bâtiment » est calculé avec la hauteur des bâtiments et l'angle de la caméra : le trou rond s'ouvre alors.

### Ce qui rend la conduite désagréable
1. **Élan.** Touche lâchée, la berline perd 51 % de sa vitesse en 1 s et s'arrête en 3,7 s : freinage de 0,6 × vitesse, plus 1 m/s² (`src/core/traffic/drive.ts:151`, `src/data/traffic.json:15`).
2. **Volant tout ou rien.** À 45 km/h, 31 % du braquage suffit à atteindre la limite d'adhérence. Elle est atteinte en 2 pas, et un appui de 100 ms donne déjà le plein virage (`drive.ts:159-164`, bornage à la fin de `roll`).
3. **Virages trop larges.** Rayon de 14 m à 45 km/h, 27 m à 60. Pied au plancher, un angle droit demande 18 m à la berline et 33 m à la sportive, car tourner ne retient pas le moteur (`drive.ts:141-143`, `cornerSpeed` dans `traffic.json:15`).
4. **Aucune glissade.** L'essieu arrière suit toujours le nez : 0,0° de glisse mesuré. Maj fait exactement la même chose que S. Le dérapage n'est qu'un bruit et des gouttes (`drive.ts:52-55`, `common.ts:173`, `drive.ts:165-166`).
5. **Départ mou.** 50 km/h en 2,8 s, et le camion plafonne à 36 km/h (`src/data/vehicles.json:2` et `:7`).
6. **Voitures touchées = murs.** Rien n'est poussé, même par un camion. Une file au feu enferme le joueur, puis l'aide au dégagement le fait pivoter sur place (`drive.ts:179-212`, `:75-133`).
7. **Chocs.** Le long d'un mur lisse, ça glisse bien : 3 à 4 % de perte jusqu'à 20°. À 45°, on perd 55 %. En ville, chaque obstacle remplit des cases entières de 1 m : une borne de 0,3 m en occupe 1 (`common.ts:245-257`). La forme de choc n'a que 5 cm de moins par côté, et rien en longueur (`common.ts:14`).
8. **Trottoir.** 40 % de vitesse en moins, avec un freinage de 7,7 m/s² dès que le centre de la voiture quitte la route (`drive.ts:135-138`, `:155`).
9. **Caméra en retard.** Elle vise 8 m devant au plus, mais son ressort traîne de 0,5 s : l'avance est annulée. À 76 km/h la voiture est **4 m devant** le centre de l'image et on voit 1,6 s de route (`src/render/index.ts:315`, `src/render/camera.ts:14`, `:165-176`). Le trou rond montre la voiture, pas la route (`index.ts:687-704`). Chaque choc secoue l'image, jusqu'à deux fois par seconde (`index.ts:1043`).
10. **Décalage : ce n'est pas le problème.** Premier effet à l'écran 0 à 45 ms après la touche, 25 ms en moyenne ; la rotation cesse 100 à 145 ms après le relâchement. La voiture est dessinée au plus 50 ms en retard (`src/render/characters.ts:600`). En revanche la vitesse de rotation change par marches de 20 Hz.

La pluie se sent peu : « pluie » est la référence (adhérence 1), le temps sec vaut 1,1 et l'averse 0,8 (`src/data/city.json:6-12`). L'averse élargit le virage de 14 à 18 m.

## 2. Mesures par modèle

Banc : `/private/tmp/claude-501/s/305275674002/scratchpad/grande-carte/conduite/banc.mjs`. Il appelle le vrai `stepDriven` à 20 Hz sur une piste vide, en 3 secondes.

```
node banc.mjs                                         tous les modèles, code du jeu
node banc.mjs --proto nerveux                         le modèle proposé (souple, nerveux, arcade)
node banc.mjs --model voiture_a,camion --weather averse --json sortie.json
node banc.mjs --src /autre/copie/du/projet            une autre version du code
```

Dans le même dossier : `volant.mjs` (conduite dans Chrome), `proto.mjs` (prototype), `bords.mjs` (objets de bord de route), les tableaux complets (`mesures-*.md`, `proto-*.md`) et les captures (`vues/`). **Ce dossier est temporaire : `architecte` devrait copier `banc.mjs` dans `tools/` dès la vague 1.**

### Aujourd'hui, par temps de « pluie » (la référence)

| Modèle | 0-50 (s) | Vmax (km/h) | Lâché : perte en 1 s | Arrêt en roue libre | Freinage à 50 (m) | Freinage à vmax (m) | Rayon à 25 / 45 / 60 (m) | Mur à 20° / 45° : perte au pire |
|---|---|---|---|---|---|---|---|---|
| Berline | 2,8 | 54 | 51 % | 3,7 s, 18 m | 8,4 | 9,9 | 4,7 / 14,2 / - | 4 % / 55 % |
| Fourgon | - | 47 | 51 % | 3,5 s, 15 m | - | 8,1 | 5,7 / 17,3 / - | 7 % / 59 % |
| Compacte | 2,5 | 52 | 51 % | 3,7 s, 17 m | 7,7 | 8,4 | 4,2 / 12,6 / - | 8 % / 53 % |
| Coupé de luxe | 1,9 | 68 | 50 % | 4,1 s, 24 m | 7,1 | 13,4 | 5,0 / 15,2 / 27,1 | 4 % / 49 % |
| Taxi | 2,8 | 54 | 51 % | 3,7 s, 18 m | 8,4 | 9,9 | 4,7 / 14,2 / - | 4 % / 55 % |
| Camion | - | 36 | 53 % | 3,1 s, 11 m | - | 6,9 | 8,7 / - / - | 11 % / 80 % |
| Bus | - | 34 | 54 % | 3,1 s, 10 m | - | 6,2 | 10,3 / - / - | 14 % / 85 % |
| Voiture de police | 2,3 | 59 | 50 % | 3,9 s, 20 m | 7,7 | 10,9 | 4,7 / 14,2 / - | 6 % / 52 % |
| Fourgon blindé | - | 38 | 53 % | 3,2 s, 12 m | - | 6,6 | 6,7 / - / - | 10 % / 74 % |
| Fourgon d'intervention | - | 49 | 51 % | 3,6 s, 16 m | - | 8,8 | 6,2 / 18,9 / - | 7 % / 64 % |
| Sportive | 1,5 | 76 | 49 % | 4,2 s, 27 m | 7,1 | 16,4 | 5,1 / 15,4 / 27,0 | 5 % / 51 % |
| Tout-terrain | 2,5 | 58 | 50 % | 3,8 s, 19 m | 8,4 | 11,2 | 5,2 / 15,8 / - | 8 % / 55 % |
| Ambulance | 2,8 | 61 | 50 % | 3,9 s, 21 m | 9,3 | 14,0 | 6,0 / 18,3 / 32,2 | 9 % / 61 % |
| Camion de pompiers | 4,0 | 54 | 51 % | 3,7 s, 18 m | 11,7 | 13,7 | 7,8 / 23,5 / - | 9 % / 72 % |
| Dépanneuse | - | 47 | 51 % | 3,5 s, 15 m | - | 9,1 | 6,7 / 20,4 / - | 9 % / 68 % |

« - » : le modèle n'atteint pas cette vitesse. Identique pour tous : 40 % de perte sur le trottoir, 14 km/h en marche arrière (11 pour les pompiers et la dépanneuse), aucune glisse. Le mur est pris à 45 km/h, ou à la vitesse maximale si elle est plus basse, accélérateur tenu.

**Frein à main**, 0,8 s à 45 km/h, volant à fond : la berline tourne de 53° au lieu de 40° sans frein, mais seulement parce qu'elle ralentit à 13 km/h. Il lui faut ensuite 1,6 s pour retrouver son allure.

### Comparé à « Ce que je dois ressentir » (berline)

Les seuils en italique sont ceux du banc : le document ne donne pas de chiffre.

| Moment | Voulu | Aujourd'hui | Prototype Nerveux |
|---|---|---|---|
| J'appuie | 50 km/h en 2 s | **2,8 s** | 1,8 s |
| Vitesse maximale | 73 km/h (sportive 103) | **54** (76) | 73 (102) |
| Je lâche | 12 % par seconde | **51 %** | 12 % |
| Je tourne : premier effet | moins de 0,1 s | 0,05 s | 0,05 s |
| Pas de tout ou rien | *appui de 100 ms : moins de 60 % du plein virage* | **104 %** | 52 % |
| Virage de rue à 45 km/h | *rayon de 10,5 m : coin de 8 m et demi-voie* | **14,2 m** | 9,9 m |
| Le même, pied au plancher | dans sa voie | **18,5 m d'avance** | 11,6 m |
| Je freine fort (S) | *10 m au plus à 50 km/h* | 8,4 m | 7,9 m |
| Frein à main | *glisse de 20 à 50°*, sans tête-à-queue | **0°** | 45° |
| Je raccroche | relance franche | **1,6 s** | 0,8 s |
| Je frôle un mur à 10° / 20° | *15 % / 25 % de perte au plus* | 3 % / 4 % | 2 % / 8 % |
| Trottoir, herbe | 15 à 25 %, sans à-coup | **40 %, 7,7 m/s²** | 20 %, 3,5 m/s² |
| Marche arrière | franche, tourne bien | **14 km/h**, 133° en 3 s | 29 km/h, 236° |

## 3. Qui utilise ce modèle

Il y a **trois moteurs** différents, tous nourris par `vehicles.json` :

| Moteur | Qui | Où |
|---|---|---|
| Conduite libre (`roll`) | Joueur au clavier | `src/ui/direct.ts:134-147` (contrôle direct), `src/ui/input.ts:78-100` (ordres), `src/core/traffic/index.ts:158-171`, `drive.ts:42-66` |
| Pilote automatique, qui passe par `roll` | Clic du joueur | `src/ui/cars.ts:109`, `src/ui/orders.ts:241` |
| | Hommes, deuxième voiture | `src/core/ai/squad.ts:597-604` |
| | Amis et invités du téléphone | `src/core/phone/trips.ts:274` et `:288`, `phone/guests.ts:163` |
| | Visiteurs qui repartent | `src/core/world/visitors.ts:184` |
| | Police, patrouille et poursuite | `src/core/ai/drive.ts:47-51`, `world/patrol.ts:73` |
| Rails, le long des voies (`ride`, `advance`) | Circulation, fourgon blindé | `src/core/traffic/flow.ts:233-297`, `world/armored.ts:46` |
| | Secours et dépanneuse | `src/core/crime/emergency.ts:155`, `traffic/calls.ts` |
| | Cibles, tueurs, filatures, visiteurs qui arrivent | `contracts/vengeance.ts:152`, `visitors.ts:125`, `calls.ts:383` |

Les gangs n'ont pas de conducteur à eux : ils arrivent à pied ou par ces voitures de contrat. Le demi-tour au centimètre (`stepManoeuvre`, `drive.ts:436`) sert aux deux derniers moteurs.

### Ce qui casserait

**Dégâts et personnes**
- Dégâts de choc proportionnels à la vitesse (`damage.ts:34`) : de face à fond, la berline passerait de 70 à 107 PV sur 260, la sportive de 112 à 164 sur 220. Départ proposé : `crashMinSpeed` 6,5 et `crashPerSpeed` 5, soit 69 et 110.
- Personnes renversées (`damage.ts:143-172`) : mortel dès 8 m/s, atteint bien plus souvent. Passer `downSpeed` à 10,8 et `damagePerSpeed` à 6,7. Garder `minSpeed`, qui sert aussi à l'arrestation (`ai/arrest.ts:61`) et à l'esquive.
- Esquive des passants à 9 m fixes (`crowd/fear.ts:19`) : 0,6 s à 54 km/h, 0,3 s à 103. À compter en secondes. Même chose pour 14 m avant de traverser (`crowd/move.ts:15`) et 12 m avant un passage (`traffic.json:10`). Les unités, elles, calculent en secondes (`ai/drive.ts:282-291`).
- Tir depuis la voiture : la précision baisse avec la vitesse (`combat/hit.ts:79`), à ramener à −0,009 par m/s.
- Force d'un choc divisée par la vitesse maximale (`damage.ts:30`) : le même choc ferait moins de bruit et de secousse.

**Pilote automatique et police**
- Il regarde 22 m devant au plus (`drive.ts:547`), alors qu'à 73 km/h son freinage doux demande 31 m : il percuterait. Monter à 45 m, en surveillant le coût.
- Ses virages reprennent la formule de l'adhérence (`drive.ts:241`, `:558-570`). S'il ne partage pas la nouvelle, il coupera ou sortira des virages.
- Poursuite : vue de 35 m, perdue à 55 m, vitesse × 1,05 (`police.json:11`). À 103 km/h, 55 m font 1,9 s : la police serait semée tout de suite par une sportive. `equilibrage` doit retrouver les taux de fuite.
- Barrages posés 40 à 60 m devant (`world/patrol.ts:12`) : moins de 2 s pour réagir en sportive.
- « Arrêtée » veut dire sous 2 m/s (`exitMaxSpeed`, lu 17 fois dans le code). Avec l'élan, une voiture lâchée met environ 16 s à y descendre : la police ne descend plus, une action attend. Descendre et E doivent freiner d'eux-mêmes.

**Circulation et trajets**
- Accélération et freinage des civils sont une part des valeurs du joueur (`flow.ts:26`, `:246`, `:333`) : ils deviendraient brusques. Leur donner leurs propres valeurs.
- Apparition à 45-105 m, disparition à 125 (`traffic.json:4-6`) : à 103 km/h, 45 m passent en 1,6 s. Des voitures surgiront à l'écran. Compter en secondes de route et selon la vue.
- Allures des voies écrites en dur (`world/plan.ts:71`). Trajets calculés avec d'autres nombres : amis à 9 m/s (`phone.json:36`, `trips.ts:139`), secours à 11 m/s (`crime.json:52`, `emergency.ts:71`). À régler ensemble, sinon les heures annoncées sont fausses.

**Affichage, son, sauvegarde**
- Au-delà de 2 m par pas, l'image ne lisse plus (`characters.ts:604`), soit 144 km/h : la sportive passe (1,4 m). À revoir pour l'autoroute.
- À 28 m/s, la voiture avance de 1,4 m par pas, dans des cases de 1 m : elle peut sauter un muret. Il faut deux demi-pas.
- Le personnage est prédit à pied seulement (`player/predict.ts:41-45`).
- Rapports du moteur à 4,5, 8,5, 13,5 et 24 m/s (`audio/vehicles.ts:25`), charge déduite de l'accélération (`:65`), zoom de la mini-carte réglé sur 14 m/s (`nav.json:27`).
- Un nouveau champ dans `Vehicle` doit avoir 0 par défaut dans les vieilles parties (`save/migrations.ts`).

## 4. Proposition

### Le modèle
Une seule fonction pure, `stepCar(corps, commande, fiche, réglage, monde, dt)`, qui remplace `roll` et `settle`. Trois nombres de plus par voiture : `slip` (glissement de l'essieu arrière, m/s), `spin` (rotation, rad/s), `hold` (adhérence arrière, 0 à 1). À chaque pas de 50 ms, **deux demi-pas** de 25 ms :

1. **Moteur et élan.** Poussée constante, qui faiblit près du maximum et dans un virage serré. Lâché : 12 % par seconde.
2. **Direction.** Au clavier, 45 % du braquage tout de suite, le reste en 0,2 s, retour rapide. Rotation visée : `min(v / rayon, adhérence / v)`, rejointe en 0,06 s.
3. **Élan et adhérence arrière.** La caisse tourne, la vitesse garde sa direction. L'écart est la glissade ; le pneu arrière la reprend au rythme de `1,25 × adhérence × glisse × hold`.
4. **Frein à main.** `hold` tombe à 0,4, la rotation permise monte de 70 %. Relâché, il remonte en 0,28 s et la moitié de la vitesse perdue de côté repart vers l'avant.
5. **Redressement.** Au-delà de 37° de glisse, ou volant lâché, la voiture revient vers sa course.
6. **Murs.** On ôte seulement la vitesse qui entre dans le mur et un peu de frottement, puis le nez s'aligne. De face, elle s'arrête.
7. **Sol.** Hors route, maximum × 0,8 et adhérence × 0,8, rejoints à 3,5 m/s² au plus.
8. **Forme** de choc à 90 %, en largeur et en longueur, pour la conduite seulement. Tirs et portières gardent la vraie taille.

**Pas encore dans le prototype :** pousser une voiture selon la masse (partager la vitesse du choc entre les deux ; celle de la circulation quitte sa voie, puis la rejoint avec `regain`, `flow.ts:743`), et renverser les objets légers.

**Déterminisme.** Ni hasard ni horloge, seulement l'état et `dt`. L'aide au dégagement (`wriggle`) devient un dernier recours.

**À 60 images par seconde.** Garder l'état d'avant et d'après, et passer par une courbe qui respecte vitesse et rotation aux deux bouts, au lieu d'une droite : les marches de 20 Hz disparaissent, sans calcul en plus. La prédiction, comme à pied, reste possible car la fonction est pure ; vu les 25 ms mesurées, seulement si Baptiste sent un retard.

### Fiche par modèle (`vehicles.json`)

Point de départ du prototype. `glisse` multiplie l'adhérence arrière : sous 1, l'arrière part facilement.

| Modèle | Vmax (km/h) | Poussée (m/s²) | Frein (m/s²) | Adhérence (m/s²) | Rayon mini (m) | Hors route | Glisse | Masse (t) |
|---|---|---|---|---|---|---|---|---|
| Berline | 73 | 7,6 | 12 | 15 | 4,5 | × 0,8 | 1 | 1,3 |
| Fourgon | 63 | 6 | 11 | 13 | 5,4 | × 0,8 | 1,15 | 2,2 |
| Compacte | 71 | 8,2 | 13 | 16,5 | 4 | × 0,8 | 1 | 1 |
| Coupé de luxe | 93 | 10 | 13 | 15 | 4,8 | × 0,76 | 0,85 | 1,5 |
| Taxi | 73 | 7,6 | 12 | 15 | 4,5 | × 0,8 | 1 | 1,3 |
| Camion | 49 | 4 | 8 | 9,5 | 8 | × 0,82 | 1,3 | 7 |
| Bus | 46 | 3,5 | 8 | 9 | 9,5 | × 0,8 | 1,35 | 10 |
| Voiture de police | 80 | 9 | 13 | 15,5 | 4,5 | × 0,8 | 1 | 1,5 |
| Fourgon blindé | 51 | 4,2 | 9 | 10 | 6,5 | × 0,8 | 1,3 | 5 |
| Fourgon d'intervention | 66 | 6 | 11 | 12,5 | 6 | × 0,82 | 1,2 | 3,5 |
| Sportive | 102 | 12 | 14 | 16 | 4,8 | × 0,75 | 0,8 | 1,2 |
| Tout-terrain | 78 | 8 | 12 | 13,5 | 5 | × 0,95 | 1,05 | 2 |
| Ambulance | 83 | 7 | 11 | 12,5 | 5,8 | × 0,8 | 1,15 | 3 |
| Camion de pompiers | 73 | 5 | 9 | 10 | 7,2 | × 0,82 | 1,3 | 9 |
| Dépanneuse | 63 | 5 | 10 | 11 | 6,5 | × 0,82 | 1,25 | 5 |

La masse n'est pas encore utilisée. Ajouter des valeurs « civil » (poussée, frein) pour la circulation.

### Les trois réglages

Un petit tableau de multiplicateurs dans `traffic.json`, lu par `stepCar`. La fiche du modèle ne change pas.

| | Souple | Nerveux | Arcade |
|---|---|---|---|
| Braquage immédiat, puis montée | 35 %, 0,3 s | 45 %, 0,2 s | 45 %, 0,15 s |
| Adhérence | × 1,08 | × 1,05 | × 1,03 |
| Adhérence arrière au frein à main | 60 % | 40 % | 30 % |
| Rotation permise au frein à main | × 1,35 | × 1,7 | × 2 |
| Redressement à partir de | 26° | 37° | 43° |
| Temps pour raccrocher | 0,18 s | 0,28 s | 0,4 s |
| Vitesse rendue en sortie | 35 % | 50 % | 80 % |
| **Mesuré, berline :** rayon à 45 km/h | 9,7 m | 9,9 m | 10,1 m |
| Glisse après 0,8 s de frein à main | 21° | 45° | 54° |
| Relance à 95 % | 0,7 s | 0,8 s | 0,6 s |

L'Arcade dépasse le seuil de glisse du banc (50°) : c'est son caractère. Sous l'averse, le Nerveux passe à 12,4 m de rayon et 46° de glisse, donc reste tenable. En tenant Maj, volant et gaz 3 s, la berline tourne de 133 à 155° selon le réglage : pas de tête-à-queue complet.

Le réglage change la simulation. Il doit donc arriver par une `Command` et vivre dans l'état, pas seulement dans `Settings` (`src/app/api.ts:50`). Sinon une partie rejouée ou un futur serveur donnerait un autre résultat.

### Les deux façons de diriger
Tout se passe dans `src/ui/direct.ts:134-139` : la simulation reçoit toujours gaz, volant et frein.
- **Volant** : comme aujourd'hui.
- **Direction** : ZQSD donnent un cap au sol avec `moveOf` (`src/app/control.ts:12`), déjà utilisé à pied. Volant = écart de cap ÷ 0,5 rad, borné à 1 ; gaz si l'écart est sous 120°. Au-delà, frein puis marche arrière ; il faut passer 135° pour y entrer et revenir sous 100° pour en sortir, sinon elle hésite. À recalculer à chaque image, car le cap change même si la touche ne bouge pas : envoyer seulement si le volant change de plus de 0,05.
- Une commande progressive (pilote automatique, cap, manette plus tard) saute la montée du braquage, réservée aux touches.

### Les deux caméras
Dans `src/render/camera.ts`, un mode `drive` à côté de `follow` :
- **Avance** calculée sans ressort sur la position : `cible = voiture + vitesse × 0,8 s`, lissée sur l'avance seule (0,4 s), comme `track` le fait déjà à pied (`camera.ts:136-155`). Cela supprime la cause 9. Suivre la direction de la **vitesse**, pas celle du nez, pour ne pas balancer en glissade.
- **Hauteur** : `ELEVATION` est une constante (`camera.ts:7`) ; en faire une valeur qui va de 43 à 67° en 0,6 s. Elle sert aussi à `pan` et à l'ombre des trous.
- **Recul** : assez pour garder 2 s de route. En sportive à 103 km/h, il faut 57 m devant, contre 35 aujourd'hui.
- **Fixe** : l'angle ne bouge qu'avec W et X.
- **Qui suit** : l'angle va vers le cap de la vitesse, en 0,8 s environ, 60° par seconde au plus, rien sous 15 km/h ni en marche arrière. `yaw` ne connaît que les quarts de tour (`camera.ts:209`) : il faut un angle libre. La mini-carte suit déjà la caméra, sauf avec « nord en haut » (`ui/map/mini.tsx:47`).
- Les deux choix sont de simples réglages d'affichage, plus deux actions dans `src/app/keys.ts:12-19`.

### Les conducteurs automatiques
- **Pilote automatique** (clic, hommes, police, amis) : il garde ses chemins et ne donne plus qu'un volant et des gaz à `stepCar`, avec le réglage Souple, sans frein à main, quel que soit celui du joueur. Volant = courbure voulue ÷ courbure permise. `pathOf`, `lookAhead` et `gripOf` lisent la même fonction d'adhérence.
- **Rails** (circulation, secours) : on garde. L'arrière suit déjà l'avant sans tourner sur place (`flow.ts:289-296`), et c'est peu coûteux pour 36 voitures. Changer seulement leurs valeurs, et arrondir les virages, faits de 5 points (`world/roads.ts:97-103`).
- **Passage de l'un à l'autre** (poursuite, choc, accident) : remettre `slip`, `spin` et `hold` à zéro.
- **Manœuvres** : elles restent exactes, à 4,5 m/s.

### Ordre conseillé
1. `architecte` : champs de `Vehicle`, commande de réglage, `banc.mjs` dans `tools/`.
2. Agent des véhicules : `stepCar` et clavier, puis dégâts et renversement, puis le pilote automatique.
3. En parallèle, `dev-rendu` : caméra et courbe d'affichage.
4. Essai de Baptiste sur la piste. Seulement ensuite : poussée des voitures, police, apparitions, durées des trajets, son.
