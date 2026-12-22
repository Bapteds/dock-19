/**
 * Bâtiments et mobilier du Port et du Centre-ville. Propriétaire : dev-monde.
 * Port : on se bat entre les conteneurs, jamais à plus de 12 m environ. Centre : on voit loin, les abris sont espacés,
 * et chaque rue a un passage derrière les façades pour la contourner.
 * Un rang de chaque trottoir reste libre pour les passants : le deuxième au nord, l'avant-dernier au sud.
 */
import type { AssetId, QuarterTurn } from '../types';

type Placed = readonly [asset: AssetId, x: number, z: number, rot?: QuarterTurn];

/** Façades libres, en plus des lieux imposés par `plan.ts`. */
export const FACADES: readonly Placed[] = [
  // Boulevard, côté nord : façades collées, passage de 2 m derrière.
  ['immeuble_c', 130, 2, 0], ['immeuble_c', 144, 2, 0],
  ['immeuble_c', 190, 2, 0],
  // Entre le boulevard et la rue du Casino.
  ['boutique_a', 112, 32, 2], ['boutique_b', 122, 32, 2], ['boutique_a', 118, 42, 0], ['boutique_b', 134, 42, 0],
  ['boutique_a', 164, 32, 2],
  ['boutique_a', 190, 32, 2], ['boutique_b', 202, 32, 2], ['boutique_a', 210, 32, 2], ['immeuble_c', 226, 32, 2],
  // Autour de la Place du Marché : rien de haut.
  ['boutique_a', 112, 64, 3], ['boutique_a', 112, 76, 3], ['boutique_b', 122, 76, 1], ['boutique_b', 166, 80, 3],
  // Autour du casino, avec sa ruelle de service.
  ['boutique_a', 190, 64, 3], ['boutique_b', 190, 78, 3], ['boutique_b', 232, 64, 2],
  ['boutique_a', 206, 82, 0], ['boutique_a', 216, 82, 0], ['boutique_b', 228, 82, 0],
];

/**
 * Labyrinthes du Port, sur une trame de 3 m : deux lettres identiques voisines = un conteneur de 6 × 3, un point = passage.
 * Toute ruelle fait donc 3 m au moins. Majuscule : un conteneur ; minuscule : une pile, qui cache la ruelle derrière elle.
 */
const MAZES: readonly { x: number; z: number; rows: readonly string[] }[] = [
  { // Entre la grande avenue et la rue des Conteneurs, côté est.
    x: 55, z: 108, rows: [
      'AA.BB.C.DD.EE',
      'F.....C...G..',
      'F.HH.II.J.G.K',
      '...M....J...K',
      'L..M.N.OO.PP.',
      'L....N.......',
    ],
  },
  { // Entre la rue des Conteneurs et le quai, côté est.
    x: 54, z: 140, rows: [
      '..AA.B..CC..D',
      'E....B.F...GD',
      'E.H.II.F.JJG.',
      '..H..KK.L....',
      'N...O...L.PMM',
      'N.QQO.RR..P..',
    ],
  },
  { // Même îlot, côté ouest : les piles sont contre le bord de la carte.
    x: 0, z: 140, rows: [
      'a.A.BB..C.DD.',
      'a.A...E.C....',
      'FF.G..E...HH.',
      '...G.II.JJ..K',
      'L.M....O....K',
      'L.M.NN.O.PP..',
    ],
  },
  { // À droite du second hangar, rue des Docks.
    x: 222, z: 108, rows: [
      '.AA.B.',
      '....B.',
      '.CC..D',
      '.....D',
      '.F.G.E',
      '.F.G.E',
    ],
  },
];
const COLORS: readonly AssetId[] = ['conteneur_rouge', 'conteneur_bleu', 'conteneur_vert'];

function readMazes(): Placed[] {
  const list: Placed[] = [];
  for (const { x, z, rows } of MAZES) {
    const seen = new Set<string>();
    rows.forEach((row, r) => [...row].forEach((letter, c) => {
      if (letter === '.' || seen.has(letter)) return;
      seen.add(letter);
      const flat = row[c + 1] === letter;
      const asset = letter >= 'a' ? 'conteneur_pile' : COLORS[(list.length * 2 + r) % 3];
      list.push([asset, x + 3 * c, z + 3 * r, flat ? 1 : 0]);
    }));
  }
  return list;
}

export const DECOR: readonly Placed[] = [
  ...readMazes(),

  // --- Port : îlots déjà occupés par des bâtiments ---
  // Autour du local et du relais de la rue des Conteneurs.
  ['conteneur_vert', 2, 108, 1], ['conteneur_rouge', 12, 108, 1], ['conteneur_bleu', 24, 108, 1], ['conteneur_vert', 33, 108, 1],
  ['conteneur_bleu', 0, 114, 0], ['conteneur_rouge', 20, 117, 0], ['conteneur_pile', 37, 112, 0], ['palettes', 14, 112], ['barils', 29, 114],
  // Rue des Docks, côté nord : ruelle derrière la cantine et le hangar.
  ['conteneur_rouge', 114, 109, 1], ['conteneur_bleu', 123, 109, 1], ['conteneur_vert', 132, 109, 1], ['palettes', 117, 116],
  ['palettes', 130, 114], ['barils', 137, 121],
  ['conteneur_vert', 163, 109, 0], ['conteneur_rouge', 169, 108, 0], ['conteneur_bleu', 163, 118, 0], ['conteneur_vert', 170, 117, 1],
  ['conteneur_bleu', 191, 109, 0], ['conteneur_rouge', 194, 118, 0], ['barils', 203, 110],
  // Entre la rue des Docks et le quai.
  ['conteneur_vert', 113, 140, 1], ['conteneur_rouge', 122, 140, 0], ['conteneur_bleu', 128, 141, 1], ['conteneur_rouge', 137, 140, 0],
  ['conteneur_vert', 143, 140, 1], ['conteneur_bleu', 142, 146, 0], ['conteneur_rouge', 148, 146, 0],
  ['conteneur_vert', 113, 146, 1], ['conteneur_bleu', 169, 141, 0], ['palettes', 150, 154],
  // De part et d'autre de l'entrepôt.
  ['conteneur_rouge', 192, 141, 0], ['conteneur_vert', 192, 151, 0], ['palettes', 197, 147],
  ['conteneur_bleu', 227, 140, 1], ['conteneur_rouge', 236, 140, 0], ['conteneur_vert', 227, 146, 1], ['conteneur_bleu', 236, 149, 0],

  // --- Port : dans les rues. Un conteneur posé au bord mord sur le stationnement et coupe la vue le long du trottoir. ---
  ['conteneur_bleu', 14, 128, 1], ['conteneur_rouge', 60, 128, 1], ['conteneur_vert', 82, 128, 1],
  ['palettes', 64, 138], ['palettes', 72, 138], ['barils', 77, 139], ['palettes', 84, 138], ['barils', 20, 139], ['palettes', 31, 138],
  ['barils', 69, 126], ['conteneur_bleu', 71, 128, 1],
  ['conteneur_vert', 134, 128, 1], ['conteneur_rouge', 153, 128, 1], ['conteneur_bleu', 222, 128, 1],
  ['palettes', 138, 138], ['barils', 143, 139], ['palettes', 148, 138], ['palettes', 160, 138], ['barils', 167, 139], ['palettes', 196, 138],
  ['conteneur_vert', 143, 128, 1],
  ['conteneur_rouge', 20, 160, 1], ['conteneur_bleu', 74, 160, 1], ['conteneur_vert', 133, 160, 1], ['conteneur_bleu', 153, 160, 1],
  ['conteneur_rouge', 208, 160, 1],
  ['conteneur_rouge', 143, 160, 1],
  ['palettes', 136, 170], ['barils', 141, 171], ['palettes', 145, 170], ['palettes', 150, 170], ['barils', 158, 171], ['palettes', 163, 170],
  ['palettes', 24, 170], ['barils', 61, 171], ['palettes', 82, 170],
  ...[4, 16, 34, 58, 70, 88, 98, 116, 128, 155, 172, 196, 208, 220, 234].map((x): Placed => ['bitte', x, 171]),

  // --- Boulevard Lumière : voitures, bornes et bancs tous les 6 à 10 m ---
  ['abribus', 133, 14, 0], ['banc', 121, 14], ['banc', 148, 14], ['banc', 200, 14], ['banc', 226, 14],
  ['borne', 142, 16], ['borne', 153, 16], ['arbre', 126, 16], ['arbre', 158, 16], ['arbre', 195, 16], ['arbre', 214, 16], ['arbre', 232, 16],
  ['banc', 135, 31, 2], ['banc', 156, 31, 2], ['banc', 206, 31, 2], ['banc', 222, 31, 2], ['abribus', 194, 30, 2],
  ['arbre', 120, 29], ['arbre', 141, 29], ['borne', 147, 29], ['borne', 152, 29], ['arbre', 162, 29], ['arbre', 172, 29], ['arbre', 212, 29], ['arbre', 230, 29],
  // Cours derrière les façades : la rue de derrière.
  ['terrasse', 155, 34], ['terrasse', 159, 35], ['benne', 114, 40], ['benne', 144, 45, 1], ['benne', 170, 41],
  ['arbre', 162, 42], ['muret', 160, 46], ['benne', 158, 0], ['benne', 171, 5], ['arbre', 173, 10], ['muret', 160, 9],
  ['terrasse', 113, 46], ['arbre', 131, 44], ['muret', 193, 40],

  // --- Rue du Casino ---
  ['arbre', 118, 52], ['arbre', 130, 52], ['arbre', 156, 52], ['arbre', 192, 52], ['arbre', 222, 52], ['arbre', 236, 52],
  ['abribus', 120, 50, 0], ['banc', 224, 50], ['banc', 203, 50], ['borne', 201, 52], ['borne', 208, 52],
  ['banc', 116, 63, 2], ['banc', 126, 63, 2], ['arbre', 122, 61], ['arbre', 172, 61], ['arbre', 193, 61], ['arbre', 232, 61],
  ['borne', 202, 61], ['borne', 210, 61], ['borne', 218, 61], ['borne', 226, 61], ['banc', 198, 63, 2], ['banc', 236, 63, 2],
  ['muret', 203, 43], ['benne', 206, 46, 1], ['terrasse', 222, 45], ['terrasse', 228, 46], ['terrasse', 234, 45],
  // Ruelle de service du casino.
  ['benne', 200, 70, 1], ['benne', 202, 78], ['muret', 199, 84], ['benne', 210, 80], ['benne', 222, 81], ['arbre', 238, 76], ['muret', 232, 74], ['muret', 233, 80],

  // --- Place du Marché : étals en deux rangs lâches, terrasses au sud ---
  ...[131, 134, 137, 140, 143, 151, 154, 157, 160, 163].map((x): Placed => ['borne', x, 64]),
  ['etal_marche', 133, 68, 0], ['etal_marche', 138, 68, 0], ['etal_marche', 155, 68, 0], ['etal_marche', 160, 68, 0],
  ['etal_marche', 133, 76, 1], ['etal_marche', 137, 79, 1], ['etal_marche', 157, 75, 3], ['etal_marche', 161, 78, 3],
  ['terrasse', 144, 86], ['terrasse', 150, 85], ['terrasse', 158, 84], ['terrasse', 162, 86],
  ['banc', 147, 69, 2], ['banc', 143, 83], ['banc', 151, 83], ['arbre', 132, 81], ['arbre', 141, 87], ['arbre', 156, 88], ['arbre', 164, 72],
  ['benne', 120, 68, 1], ['benne', 121, 80, 1], ['muret', 116, 88], ['benne', 170, 64], ['benne', 174, 82, 1], ['muret', 172, 78],

  // --- Grande avenue ---
  ['abribus', 28, 90, 0], ['abribus', 172, 90, 0], ['abribus', 62, 106, 2], ['abribus', 208, 106, 2],
  ['banc', 12, 90], ['banc', 66, 90], ['banc', 146, 90], ['banc', 198, 90], ['banc', 229, 90],
  ['arbre', 20, 92], ['arbre', 36, 92], ['arbre', 60, 92], ['arbre', 78, 92], ['arbre', 114, 92], ['arbre', 156, 92], ['arbre', 204, 92], ['arbre', 222, 92],
];

/** Voitures garées, sur les bandes de stationnement seulement. Nez dans le sens de la file voisine. */
export const PARKED: readonly Placed[] = [
  // Boulevard, nord puis sud.
  ['voiture_a', 114, 17, 3], ['taxi', 124, 17, 3], ['voiture_c', 139, 17, 3], ['voiture_a', 149, 17, 3], ['voiture_luxe', 193, 17, 3], ['voiture_a', 204, 17, 3], ['voiture_b', 218, 17, 3], ['voiture_c', 229, 17, 3],
  ['voiture_c', 116, 27, 1], ['voiture_b', 129, 27, 1], ['voiture_a', 143, 27, 1], ['voiture_luxe', 157, 27, 1], ['taxi', 168, 27, 1], ['voiture_c', 199, 27, 1], ['voiture_a', 214, 27, 1], ['voiture_a', 233, 27, 1],
  // Rue du Casino : stationnement au nord. La berline noire attend devant le casino.
  ['voiture_a', 114, 53, 3], ['voiture_c', 126, 53, 3], ['voiture_a', 145, 53, 3], ['taxi', 194, 53, 3], ['voiture_c', 204, 53, 3], ['voiture_luxe', 214, 53, 3], ['voiture_a', 229, 53, 3],
  // Grande avenue.
  ['voiture_a', 4, 93, 3], ['voiture_b', 22, 93, 3], ['voiture_c', 56, 93, 3], ['voiture_a', 71, 93, 3], ['voiture_c', 148, 93, 3], ['taxi', 167, 93, 3], ['voiture_a', 194, 93, 3], ['voiture_b', 215, 93, 3],
  ['voiture_b', 12, 103, 1], ['voiture_a', 30, 103, 1], ['voiture_b', 68, 103, 1], ['voiture_c', 86, 103, 1], ['voiture_a', 117, 103, 1], ['voiture_b', 145, 103, 1], ['voiture_c', 168, 103, 1], ['voiture_b', 200, 103, 1], ['voiture_a', 226, 103, 1],
  // Nord-sud.
  ['voiture_b', 43, 112, 0], ['voiture_a', 43, 147, 0], ['voiture_c', 97, 5, 0], ['voiture_a', 97, 32, 0], ['voiture_a', 97, 56, 0], ['taxi', 97, 80, 0], ['voiture_b', 97, 114, 0], ['voiture_b', 97, 144, 0],
  ['voiture_a', 107, 6, 2], ['voiture_c', 107, 38, 2], ['voiture_a', 107, 70, 2], ['voiture_b', 107, 116, 2],
  ['voiture_a', 179, 6, 0], ['voiture_c', 179, 38, 0], ['voiture_a', 179, 72, 0], ['voiture_b', 179, 113, 0], ['voiture_b', 179, 146, 0],
  // Port.
  ['voiture_b', 4, 129, 3], ['voiture_a', 54, 129, 3], ['voiture_b', 170, 129, 3], ['voiture_a', 193, 129, 3], ['voiture_b', 212, 129, 3],
  ['voiture_b', 6, 161, 3], ['voiture_c', 60, 161, 3], ['voiture_b', 126, 161, 3], ['voiture_a', 168, 161, 3], ['voiture_b', 192, 161, 3], ['voiture_b', 226, 161, 3],
];

/** Intérieurs : rayonnages et caisses pour se cacher dans l'entrepôt, comptoir de la bijouterie. */
export const INTERIORS: readonly Placed[] = [
  ['rayon', 203, 144, 0], ['rayon', 203, 148, 0], ['rayon', 203, 152, 0], ['rayon', 215, 144, 0], ['rayon', 218, 144, 0], ['rayon', 215, 149, 0],
  ['palettes', 208, 146], ['palettes', 211, 151], ['barils', 220, 147], ['palettes', 207, 142], ['barils', 214, 153],
  ['comptoir', 148, 43, 0], ['comptoir', 151, 43, 0],
];
