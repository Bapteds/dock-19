# V3, vague 5 : les 10 corrections

Parties jouées au clavier et à la souris simulés, dans Chrome, en 1440 × 900 : premier lancement, puis parties préparées (hommes, argent, heure avancés) pour voir les systèmes de milieu de partie.
Captures dans `docs/art/v3/vague5/avant/`. « Vu » : constaté à l'écran ou relevé dans l'état du jeu pendant que je jouais. « Lu » : supposé en lisant le code, à vérifier par l'agent.

Ce qui marche et qu'il ne faut pas toucher : la nuit, la pluie, les reflets, les néons ; le HUD discret ; les intérieurs ouverts ; le crochetage ; la voiture au volant ; les écrans de la planque ; le choix d'une équipe sur la carte. Aucune correction ne grossit le HUD.

## Les 10, par impact

### 1. Sentir les coups reçus : dev-rendu
- **Aujourd'hui (vu)** : un éclair blanc d'une image sur le chef, puis l'anneau du portrait baisse dans le coin. L'anneau au sol reste vert plein jusqu'à la chute. Un passant m'a frappé 11 fois, de 100 à 0 de vie (je restais immobile), sans que rien ne change autour du chef. `01-coup-recu.jpg`, `01-coup-recu-planche.jpg`, `01-02-frappe-par-passant-vie-21.jpg` (21 de vie), `01-02-a-terre.jpg`.
- **Pourquoi ça gêne** : on regarde le chef, pas le coin. On tombe sans avoir su qu'on perdait, donc on trouve le combat injuste.
- **Fichiers probables** : `src/render/index.ts` (cas `unit_hit`), `src/render/fx.ts`, `src/render/marks.ts`.
- **Résultat attendu** : l'anneau au sol du chef se vide avec sa vie et passe à l'ambre puis au rouge. Chaque coup donne un éclat rouge bref sur lui, un petit arc rouge au sol du côté de l'attaquant et une secousse légère. Rien en plein écran.

### 2. Reconnaître celui qui attaque, même un civil : dev-rendu
- **Aujourd'hui (vu)** : gang et police ont un liseré et un anneau, mais un habitant ou un passant qui se bat n'a qu'une petite croix rouge au-dessus de la tête et un cône rouge. Collé au chef, la croix semble être celle du chef. `02-habitant-hostile.jpg`, `01-02-frappe-par-passant-vie-21.jpg`.
- **Pourquoi ça gêne** : le passant m'a mis à terre, l'habitant très probablement aussi. Le premier réflexe est de chercher un tireur ailleurs.
- **Fichiers probables** : `src/render/characters.ts` (lu : le liseré exclut la faction `civil`), `src/render/index.ts` (`updatePeople`), `src/render/minds.ts`.
- **Résultat attendu** : dès qu'un civil passe à « se battre », il prend un liseré et un anneau rouge clair, différents de l'orange du gang. Ils partent dès qu'il renonce. La croix reste au-dessus de sa tête, jamais sur celle du chef.

### 3. Une touche E qui propose la bonne chose : dev-joueur, puis dev-ui
- **Aujourd'hui (vu)** : sur 413 relevés pendant trois trajets à pied, « Observer la maison » occupait E 290 fois, « Voler » 62 fois. En combat, « Voler : Berline » reste affiché avec un ennemi au contact. Une action refusée peut garder la première place (« Exiger l'argent, pas tant que ça chauffe »). Devant la planque, « Rentrer » passe avant « Mettre le corps dans le coffre » ; après un accord de racket, « Observer la maison » passe avant « Encaisser ». `03-observer-au-carrefour.jpg`, `03-voler-ennemi-au-contact.jpg`, `03-forcer-chez-soi.jpg`.
- **Pourquoi ça gêne** : une aide toujours affichée ne se lit plus, et on vole une voiture en voulant faire autre chose.
- **Fichiers probables et ordre** : 1) dev-joueur, `src/core/player/interactions.ts` : le classement. 2) dev-ui, `src/ui/offers.ts` : les offres qu'il ajoute lui-même (observer, forcer, crocheter, coffre) suivent le même classement. Aucun fichier commun.
- **Résultat attendu** : dans la rue, rien ne s'affiche tant qu'on n'est pas devant quelque chose. « Observer » n'apparaît que près de la maison ou tourné vers elle. Avec un ennemi proche, seules restent les actions utiles au combat ; voler une voiture pour fuir reste possible par T. Une action possible passe toujours avant une action refusée. Le corps porté et l'argent à encaisser passent en premier.

### 4. Un jour sombre et pluvieux, dans les teintes de la nuit : dev-rendu
- **Aujourd'hui (vu)** : de 11 h 30 à 18 h, le sol devient gris clair, presque blanc par endroits. Le liseré blanc du chef, les passants clairs, les noms de rue et les zones s'y perdent, et les néons s'effacent. `04-jour.jpg`, `04-jour-b.jpg`.
- **Pourquoi ça gêne** : c'est l'inverse de la décision prise (« sombre, avec les mêmes teintes »), et une grande partie du temps de jeu perd l'ambiance que Baptiste aime.
- **Fichiers probables** : `src/render/shared.ts` (lu : brume de jour, lumière du ciel et néons selon `uDay`), `src/render/post.ts` (lu : exposition augmentée le jour), `src/render/weather.ts`.
- **Résultat attendu** : un après-midi d'orage. Sol bleu-gris moyen, nettement plus sombre que le liseré du chef ; enseignes et quelques fenêtres allumées ; jour et nuit distincts au premier coup d'œil. Les textes blancs se lisent sans fond ajouté.

### 5. Dire comment prendre une rue, au bord de la zone : dev-ui
- **Aujourd'hui (vu)** : gang abattu, je suis resté environ 24 s à 40 cm du rectangle jaune sans la moindre indication. Un pas dedans et tout devient clair : 20 s à tenir, renforts annoncés. `05-bord-de-zone.jpg`, `05-prise-en-cours.jpg`.
- **Pourquoi ça gêne** : prendre une rue est l'objectif central, et le joueur croit avoir fini, ou échoué. Il découvre les renforts une fois engagé.
- **Fichiers probables** : `src/ui/overlay.ts`, `src/ui/city.tsx` (lu : la phrase « Entre dans la zone pour prendre la rue » existe, je ne l'ai jamais vue en contrôle direct).
- **Résultat attendu** : à moins de 12 m d'une zone à prendre, un petit texte posé sur elle : « Entre pour prendre la rue, 20 s à tenir ». Pendant la prise, l'avancée se lit aussi au-dessus de la zone. Même taille que les étiquettes actuelles.

### 6. Une caméra qui suit la situation : dev-rendu
- **Aujourd'hui (vu)** : au départ, le chef fait environ 45 px de haut sur 900. Trois crans de molette plus près, gestes, tenues et armes se lisent très bien, mais rien ne le dit. `06-zoom-de-depart.jpg`, `06-zoom-rapproche.jpg`.
- **Pourquoi ça gêne** : le jeu montre par défaut sa ville, pas son héros. Les gestes déjà animés passent inaperçus.
- **Fichiers probables** : `src/render/camera.ts`, `src/render/index.ts` (lu : `HERO_VIEW` 26, `INDOOR_CLOSER` 6).
- **Résultat attendu** : à pied et au calme, une vue plus serrée d'environ un quart. Elle s'élargit en douceur en visée, en combat et au volant. La molette du joueur garde toujours le dernier mot jusqu'à la fin de la sortie.

### 7. Dire pourquoi on est tombé : dev-ui
- **Aujourd'hui (vu)** : « Personne ne t'a relevé à temps », l'argent et l'arme perdus. Ni qui, ni comment, ni ce que devient le sac. « Repéré, l'alerte est donnée » ne dit pas non plus par qui. En racket sans arme rue du Moulin, il s'est passé 5 s entre l'alerte et la chute. `07-racket-repere.jpg`, `07-racket-a-terre.jpg`, `07-hopital.jpg`.
- **Pourquoi ça gêne** : sans cause, pas de leçon. Je croyais mes objets volés perdus ; d'après le code (lu), ils sont mis à l'abri dans la cachette.
- **Fichiers probables** : `src/ui/hospital.tsx`, `src/ui/events.ts` (lu : `unit_down` porte déjà `killerId`).
- **Résultat attendu** : « Un passant t'a mis à terre, rue du Moulin », puis « Ton sac est à l'abri : 3 objets ». L'annonce d'alerte devient « Un garde t'a vu ». Pas de ligne en plus quand il n'y a rien à dire.

### 8. Entendre rentrer l'habitant : dev-pnj
- **Aujourd'hui (vu)** : à 18 h, l'habitant passe la porte et traverse le logement environ 3,5 s, invisible derrière les murs et sans aucun signe. Premier signal : « Qui êtes-vous ? » à 2 m. `08-retour-habitant-invisible.jpg`, `08-retour-habitant-trop-tard.jpg`.
- **Pourquoi ça gêne** : le meilleur moment de tension du cambriolage arrive sans suspense ni choix possible.
- **Fichiers probables** : `src/core/npc/index.ts` (`comeHome`). Lu : un `noise_made` de cause `porte` est déjà dessiné en cercle par le rendu ; dev-son vérifie ensuite dans `src/audio/director.ts` qu'il s'entend.
- **Résultat attendu** : un cercle de bruit à la porte d'entrée au moment où elle s'ouvre, puis à chaque pas tant qu'il est caché. Le joueur a quelques secondes pour finir, se cacher ou sortir par la fenêtre.

### 9. Voir dans la rue ce qu'on possède : blender-ville, puis dev-rendu
- **Aujourd'hui (vu)** : 28 000 $ dépensés, logement et atelier choisis, et la maison est la même qu'avant ; seul le texte « Chez toi » change. `09-bien-avant.jpg`, `09-bien-achete.jpg`.
- **Pourquoi ça gêne** : c'est la plus grosse dépense du jeu et la ville n'en garde aucune trace. Baptiste veut une ville à lui.
- **Fichiers probables et ordre** : 1) blender-ville, un petit accessoire par usage (atelier, garage, logement), 400 triangles au plus, dans son dossier de `tools/blender/`. 2) dev-rendu, `src/render/index.ts` (lu : le panneau « À vendre » y est déjà posé et retiré selon la propriété).
- **Résultat attendu** : à la place du panneau, une lanterne verte à la porte de chaque bien à soi, et un objet qui dit l'usage : pneus et établi, rideau de garage, chaises et cendrier. Reconnaissable au zoom de départ.

### 10. Montrer quelle maison on observe : dev-rendu
- **Aujourd'hui (vu)** : au carrefour, trois maisons sont autour et rien ne dit laquelle E va observer. Une fois lancé, une étiquette « 3 % » apparaît au-dessus de la bonne, puis le chef reste immobile près d'une minute. `03-observer-au-carrefour.jpg`, `10-observation.jpg`.
- **Pourquoi ça gêne** : on observe la mauvaise maison, et l'attente semble vide alors qu'on apprend des choses.
- **Fichiers probables** : `src/render/home.ts`, `src/render/city.ts`. À faire après la correction 3, qui décide quand la maison est proposée.
- **Résultat attendu** : la maison proposée prend un contour ambre fin. Pendant l'observation, porte, fenêtre et habitants présents s'éclairent un à un, au fil de ce qui est découvert.

## Qui touche à quoi
| Ordre | Agent | Corrections | Fichiers |
|---|---|---|---|
| Ensemble | dev-rendu | 1, 2, 4, 6 (dans cet ordre, `index.ts` est commun) | `src/render/` |
| Ensemble | dev-joueur | 3, première partie | `src/core/player/interactions.ts` |
| Ensemble | dev-pnj | 8 | `src/core/npc/index.ts` |
| Ensemble | dev-ui | 5, 7 | `overlay.ts`, `city.tsx`, `hospital.tsx`, `events.ts` |
| Ensemble | blender-ville | 9, première partie | `tools/blender/` |
| Ensuite | dev-ui | 3, seconde partie | `src/ui/offers.ts` |
| Ensuite | dev-rendu | 9, seconde partie, puis 10 | `src/render/` |

Aucun fichier n'est donné à deux agents. Si le temps manque : 1, 2 et 3 d'abord.

## Plaintes connues
| Plainte | Verdict | Ce que j'ai vu |
|---|---|---|
| Attaquer une rue est dur même avec le chef | Confirmée | Seul, le premier échange se gagne (2 tués, 100 → 28 de vie, puis −30 au second essai). C'est la tenue qui tue : renforts et police ensemble, à terre à 16 s sur 20. Avec 3 hommes, le chef tombe aussi. |
| Un homme seul meurt vite à l'épicerie | Confirmée en partie | 2 essais avec le chef : mort en 8 s environ, puis caisse et coffre vidés sans blessure (+822 $). Le hasard décide trop. |
| Un racket sans arme finit à l'hôpital | Confirmée si le gang est là | Rue du Moulin, sans arme : repéré, 5 s, à terre. Chez le fleuriste, sans garde : accepté, aucune blessure. 1 essai chacun. |
| Tirer près de passants n'attire presque pas la police | Confirmée | 10 tirs, recherche montée à 2 puis retombée à 0, personne en 25 s (`11-tir-en-public.jpg`). À l'inverse, un seul passant tué devant témoin : niveau 3 aussitôt. |

## Pour equilibrage (nombres purs, hors des 10)
- Tirs en public : 10 balles ne font presque rien, un mort vu fait tout (`src/data/police.json`, `heat` ; `src/data/crowd.json`, `report`).
- Tenue d'une rue : délai et nombre des renforts, quand la police arrive en même temps.
- Passant bagarreur à mains nues : 8 à 11 de vie par coup, 11 coups pour abattre un chef immobile.
- Garde du gang contre un chef sans arme : 5 s entre l'alerte et la chute.
- Épicerie : écart trop grand entre deux essais identiques.
- Observation : environ 50 s pour une maison ordinaire (`src/data/homes.json`, `scout.perSecond`). Perceuse : 28 s.
- Avocat : 664 $ d'argent propre exigés alors qu'on en a 150 au départ, donc aucun choix réel (`11-arrete.jpg`).

## Bugs francs
1. **Forcer sa propre porte** (vu). Acheter la Maison des Acacias, rester devant la porte, appuyer sur T : « Observer », « Forcer la porte » et « Crocheter » sont proposés, puis refusés par « Quelqu'un y habite ». dev-joueur et dev-ui, avec la correction 3. `03-forcer-chez-soi.jpg`
2. **Argent sale affiché en vert** (vu). Fouiller un meuble qui contient de l'argent : « +37 $ » en vert, la couleur de l'argent propre. Il devrait être ambre. dev-ui, `src/ui/events.ts`. `02-habitant-hostile.jpg` montre le même vert pour les objets, où il est juste.
3. **Texte cassé en racket** (vu). Tomber pendant une menace : « Reviens : dans 0 m, la discussion s'arrête » reste affiché alors qu'on est à terre. dev-ui. `07-racket-a-terre.jpg`

À vérifier, non expliqué : une fois, la vie est passée de 100 à 77 mains levées, devant la police. Je n'ai pas identifié la cause ; deux essais pour la retrouver n'ont pas abouti. `11-mains-levees.jpg`

## Écarté des 10
- Carte : il manque des icônes à la légende (hôpital, boutique, avocat, concessionnaire) et les maisons déjà observées ne se voient que dans l'onglet L'équipe. `11-carte.jpg`
- Racket sans geste : le commerçant reste immobile pendant la menace.
- Le chef n'apparaît ni dans la planque ni parmi les hommes : c'est une décision prise, je ne la rouvre pas.

## Pas vu
- Le son : je ne peux pas l'entendre.
- Une vraie poursuite en voiture, le concessionnaire, le squat, une villa, la peine de prison jouée jusqu'au bout.
- La vente chez un receleur : regardée seulement sur la capture de la vague 4, claire.
- La fluidité : non mesurée.
- Mes combats sont joués par script, moins bien que par un humain qui esquive : les défaites sont un ordre de grandeur, pas une mesure.
