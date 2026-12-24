# V4, vague 5 : les 10 corrections

Jeu lancé dans Chrome en 1440 × 900 : une partie neuve, puis les parties d'essai de `tools/saves/` avec l'heure, la météo et la place du chef réglées à la main. Complété par les captures des vagues 2 à 4.
Mes captures sont dans `docs/art/v4/vague5-constats/` (noms en `01-` à `10-`), les autres dans `vague3/` et `vague4/`.
Pas essayé : la voiture au volant, les quarts de tour de caméra, le son, la fluidité.

**À ne pas toucher** : la nuit, la pluie et ses reflets, le midi clair, les intérieurs de maison, le tribunal, les fenêtres de dossier et de procès, la taille du HUD. Aucune correction n'agrandit l'affichage (7 % de l'écran au plus) ni ne demande un modèle 3D.

**Le test des 2 secondes** : « où je suis » passe. « Où je regarde » passe mal (n° 5). « Où est ma planque » passe sur la mini-carte, échoue sur la grande carte (n° 3).

| # | Correction | Propriétaire |
|---|---|---|
| 1 | Un toit ne s'ouvre que s'il cache quelqu'un | dev-rendu |
| 2 | Une aube et un crépuscule clairs, et opposés | dev-rendu |
| 3 | La planque toujours visible sur la grande carte | dev-carte |
| 4 | Les textes posés sur le décor se lisent partout | dev-ui |
| 5 | Une flèche du joueur qui a un avant et un arrière | dev-carte |
| 6 | Le premier but porte son nom | dev-ui |
| 7 | Au zoom rue, la carte dit ce que sont les bâtiments | dev-carte |
| 8 | La carte dit à qui sont les rues | dev-carte |
| 9 | En prison, on sait quoi faire | dev-ui |
| 10 | Le ruban de police reste dans la rue | dev-rendu |

## 1. Un toit ne s'ouvre que s'il cache quelqu'un : dev-rendu
- **On voit** : dès que le chef longe un bâtiment, un disque est découpé dedans, même quand ce bâtiment est derrière lui et ne le cache pas (`01-toit-ouvert-sans-raison.jpg`, `-2`). Le trou donne sur un vide noir, avec un bord en lame qui flotte (`01-toit-ouvert-sans-raison-3.jpg`, `vague3/jeu-scene-de-crime.jpg`). De jour, c'est la première chose qu'on regarde.
- **Cause lue dans le code** : `updateMask` dégage 6 m de sol autour du chef (`HERO_OPEN`), qu'il soit caché ou non.
- **On veut** : en plein air et visible, aucun toit découpé. S'il passe derrière un mur, une ouverture juste assez grande pour lui et ses abords immédiats. Là où il n'y a pas d'intérieur, un fond gris-bleu sombre et uni au lieu du noir. L'ouverture naît et se ferme en douceur. Un ennemi ou un homme caché reste visible comme aujourd'hui.
- **Fichiers probables** : `src/render/index.ts` (`updateMask`, `reveal`), `src/render/shared.ts` (`CUT_GLSL`, `HOLE_GLSL`).
- **Vérifier** : partie `v4-ville`, 13 h, ciel dégagé, chef en (175 ; 48,5), (200 ; 45) et (190 ; 30) : bâtiments entiers et chef visible. Puis le faire passer derrière un immeuble : on le voit toujours. Refaire devant la planque et dans l'épicerie.

## 2. Une aube et un crépuscule clairs, et opposés : dev-rendu
- **On voit** : à 6 h 40 et à 19 h 10, la même image violette. À 18 h 20, soleil encore levé, la rue est plus sombre qu'en pleine nuit (`02-heures-banlieue.jpg`, `02-heures-centre.jpg`, `vague3/rendu-aube.jpg`, `rendu-crepuscule.jpg`).
- **Mesuré** (luminosité moyenne du centre de l'image, sur 255, Banlieue) : 7 h 30 : 101. 13 h : 127. 18 h 20 : 76. 19 h 10 : 72. 22 h 30 : 80.
- **On veut** : l'aube fraîche et pâle, ciel bleu rosé, premières touches de soleil doré, brume légère. Le crépuscule chaud, orange franc sur les façades et le sol, ombres longues bien lisibles, violet seulement dans les ombres et après le coucher. On reconnaît l'heure sans lire l'horloge. La nuit et midi ne changent pas.
- **Fichiers probables** : `src/render/sky.ts` (`KEYS`, exposition, part du jour).
- **Vérifier** : même endroit (47 ; 20), ciel dégagé, à 6 h 40, 7 h 30, 13 h, 18 h 20, 19 h 10 et 22 h 30. Zone mesurée : 1000 × 500 px à partir de (380 ; 150). Repères : 7 h 30 vers 110, 18 h 20 vers 100 avec nettement plus de rouge que de bleu (aujourd'hui 85 et 86), 22 h 30 inchangé. Côte à côte et sans l'heure, on doit nommer chaque moment.

## 3. La planque toujours visible sur la grande carte : dev-carte
- **On voit** : ouverte depuis le Centre-ville, la grande carte ne montre la planque nulle part (`03-carte-sans-planque.jpg`). La mini-carte, elle, l'accroche au bord avec ses 150 m. Près de la planque, la flèche recouvre son icône et son nom disparaît (`vague3/carte-ouverture-planque.jpg`).
- **On veut** : hors du cadre, la planque reste accrochée au bord, avec son icône verte et sa distance, comme sur la mini-carte. Même règle pour la destination et les hommes. Un clic dessus y glisse la vue. À l'écran, elle porte toujours son nom, à tous les zooms, et passe à côté de la flèche au lieu de dessous.
- **Fichiers probables** : `src/ui/map/big.tsx` (`paint`), en reprenant l'accroche de `mini.tsx`.
- **Vérifier** : ouvrir la carte depuis la place du Marché, le Port et devant la planque, aux trois zooms : on montre la planque du doigt en moins de 2 secondes, sans toucher à rien.

## 4. Les textes posés sur le décor se lisent partout : dev-ui
- **On voit** (`04-textes-bas-x2.jpg`, agrandi 2 fois) : sur la place du Marché à midi, le conseil « Ici, un autre gang tient les rues » est crème sur dalles crème, seule son ombre le dessine (contraste proche de 1). « Rue de la Gare », sous l'événement en bas à droite, est gris sur gris (environ 2 pour 1). « Voiture de luxe mal garée », en rouge sur le bitume, ne se lit pas (`04-texte-rouge-sur-la-rue.jpg`). Même défaut pour « Taché » (`vague4/3-corps-trouve-police-prevenue.jpg`).
- **On veut** : le fond sombre et doux qui existe déjà derrière l'arme et l'argent, serré au plus près du texte, sous les conseils, les états du chef, les événements en bas à droite et les étiquettes posées sur la ville. Le gris secondaire passe en ivoire clair quand il est sur le décor. Le rouge et l'orange restent sur l'icône, le texte devient ivoire. Aucune taille de police ne change.
- **Fichiers probables** : `src/ui/style.css` (`.guide`, `.perso-notes`, `.nouvelles`, `.repere`, `.etiquettes`).
- **Vérifier** : midi sur la place du Marché (150 ; 60), brume de jour, sol mouillé clair, nuit. Contraste d'au moins 4,5 pour 1 partout. Surface du HUD toujours sous 7 %.

## 5. Une flèche du joueur qui a un avant et un arrière : dev-carte
- **On voit** : les trois pointes de la flèche dorée sont presque aussi aiguës l'une que l'autre. On sait où l'on est, mais on hésite sur le sens (`05-fleche-x2.jpg`, vignettes de droite ; `vague4/1-itineraire-a-pied.jpg`).
- **On veut** : une flèche plus étroite, à pointe longue et à queue courte, de la même taille. Sur la mini-carte, un court cône de regard doré très transparent part de la pointe, sous les repères. Rien d'autre n'a cette forme ni cette couleur.
- **Fichiers probables** : `src/ui/map/marks.ts` (`arrow`), `mini.tsx`, `big.tsx`.
- **Vérifier** : huit directions de regard, dans les quatre orientations de caméra, sur fond gris, orange, violet et vert. Quelqu'un qui n'a jamais vu le jeu donne la bonne direction du premier coup. Mini-carte toujours sous 1 ms.

## 6. Le premier but porte son nom : dev-ui
- **On voit** : une partie neuve annonce « La flèche mène à l'épicerie ». La flèche en question est un billet de quelques pixels et « 59 m », tout en bas, sans nom (`06-premier-but.jpg`). Une fois l'annonce partie, plus rien ne relie ce billet à l'épicerie. La destination a la même forme, avec un drapeau.
- **On veut** : au bord de l'écran, le but conseillé et la destination affichent leur nom avant la distance : « Épicerie, 59 m ». La pointe qui donne la direction est nette et collée à l'étiquette. La planque et les hommes restent en icône et distance. Deux noms au plus à la fois.
- **Fichiers probables** : `src/ui/overlay.ts` (`wanted`, flèches de bord), `src/ui/style.css` (`.repere`).
- **Vérifier** : partie neuve, sortie en ville, attendre 10 secondes sans bouger : l'écran dit où aller et pourquoi. Les noms ne passent ni sous la mini-carte ni sur les événements.

## 7. Au zoom rue, la carte dit ce que sont les bâtiments : dev-carte
- **On voit** : au plus près, de grands carrés gris tous pareils, presque sans nom, et des points de 2 pixels que rien n'explique : ce sont les portes (`07-zoom-rue-muet.jpg`). On en apprend moins qu'au zoom quartier. Défaut en plus : ces points s'affichent aussi dans un quartier inconnu, où ils trahissent les bâtiments cachés (`07-points-quartier-inconnu.jpg`).
- **On veut** : chaque bâtiment connu se distingue par une teinte discrète selon son genre (logement, commerce, lieu public, à toi) et porte son nom ou son genre quand la place le permet. La porte principale est une encoche claire dans le mur, du bon côté ; les portes de service, plus discrètes. Dans un quartier inconnu : les grandes rues, rien d'autre.
- **Fichiers probables** : `src/ui/map/big.tsx` (la boucle sur `map.entrances` ne teste pas ce qui est connu), `base.ts` (`paint`).
- **Vérifier** : zoom maximum rue du Casino, on nomme cinq bâtiments sans survol. Partie neuve, zoom maximum sur le Centre-ville : aucun point, aucun bâtiment. Ouverture de la carte toujours sous 100 ms.

## 8. La carte dit à qui sont les rues : dev-carte
- **On voit** : des rues orange, turquoise et violettes, des ronds noirs avec un bâton, un crochet ou un chapeau. Aucun nom de gang sans cliquer (`03-carte-sans-planque.jpg`). Le losange blanc de l'épicerie, premier coup conseillé, n'a pas de nom non plus (`08-carte-partie-neuve.jpg`), et la liste des filtres montre les cibles par un coffre, pas par un losange.
- **On veut** : dans la colonne de droite, une légende d'une ligne par gang connu : sa couleur, son emblème, son nom, ses rues tenues, plus « À toi » en vert et « Disputée » en hachures. Au zoom ville, le nom du gang sous celui du quartier. La même icône dans les filtres et sur la carte. L'épicerie toujours nommée tant qu'elle n'a pas été braquée. Un gang jamais rencontré n'apparaît pas.
- **Fichiers probables** : `src/ui/map/big.tsx` (`Town`, `FILTERS`), `draw.ts` (`districtNames`), `blips.ts`.
- **Vérifier** : carte ouverte, sans clic ni survol, on répond à « à qui est la rue du Casino ? » et « que désigne ce losange ? ». La colonne tient sans défiler en 1280 × 720.

## 9. En prison, on sait quoi faire : dev-ui
- **On voit** : en haut à droite, des barreaux, « 12:47 », « Respect 0 » et une touche O qui ressemble à un zéro (`09-prison.jpg`). Rien ne dit que c'est le temps de peine, à quoi sert le respect, ni que O ouvre la fiche. Aux mêmes instants, les conseils du bas parlent de tirer et de viser, les mains vides.
- **On veut** : sur la même ligne et dans la même taille : « Peine 12:47 », « Respect 0 », puis « O Détenus et évasion ». À la première séance, le conseil du bas devient propre à la prison, en deux lignes : gagner des alliés ou travailler, préparer l'évasion dans les cellules. Il s'efface seul, comme les autres.
- **Fichiers probables** : `src/ui/prison.tsx` (`PrisonLine`), `src/ui/guide.tsx`.
- **Vérifier** : partie `v5-prison`, première entrée : en 5 secondes, on sait combien de temps il reste, ce qu'on peut faire et quelle touche presser. Le conseil ne revient pas à la deuxième séance.

## 10. Le ruban de police reste dans la rue : dev-rendu
- **On voit** : le ruban est un cercle parfait de 6 m autour du corps. Il traverse le mur de la planque, et deux piquets au moins se dressent sur le sol du garage (`10-ruban-dans-la-planque.jpg`). Ailleurs, il passe à travers un taxi (`vague3/rendu-crime-jour.jpg`). La scène perd son sérieux.
- **On veut** : le ruban suit la rue et s'arrête aux façades, accroché au mur. Aucun piquet dans un bâtiment, dans une voiture ni sur le chef. Il entoure toujours le corps et garde un côté bien fermé vers les curieux.
- **Fichiers probables** : `src/render/aftermath.ts` (`tape`). Image seule : le périmètre de la simulation ne change pas.
- **Vérifier** : partie `v5-secours` (corps contre la planque), puis un corps au milieu d'un carrefour, contre une maison et entre deux voitures garées, de jour et de nuit. Pas plus de draw calls qu'aujourd'hui.

## Vu aussi, hors des 10
- `dev-ui` : réputation affichée « Inconnus −0 ».
- Texte du dossier : « Jeanne Conti est mort », accord à faire (étape écrite par la simulation, `src/core/crime/`).
