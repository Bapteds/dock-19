/**
 * Plan de la ville entière, 240 × 190 cases. Propriétaire : dev-monde. Expliqué dans docs/V2-CONSIGNES.md.
 * La Banlieue occupe le coin (0, 0) avec les coordonnées de la V1 : rien n'est décalé, les sauvegardes restent justes.
 * Ici : les rues, les quartiers et les lieux. Les bâtiments et le mobilier, avec leurs identifiants, sont dans `src/data/ville/`.
 */
import { QUARTERS } from '../../data';
import type { CellRect, DistrictId, DistrictLook, Vec2, EnemyId, GangId, ShopId, StreetId } from '../types';

/** La carte entière, en mètres. Le plan de la grande ville (`docs/GDD-GRANDE-CARTE.md`, partie 3) a son coin à 480 m à l'ouest et 780 m au nord. */
export const MAP: CellRect = { cx: -730, cz: -1030, w: 1700, d: 1250 };
/** La vieille ville, au coin (0 ; 0). Ses coordonnées ne bougent pas. */
export const CITY_SIZE = { width: 240, depth: 190 };

const rect = (cx: number, cz: number, w: number, d: number): CellRect => ({ cx, cz, w, d });

/** Largeur d'un trottoir, en cases. Le mobilier va contre la façade ; les piétons marchent dans la case du bord, `WALK_LINE` après la chaussée. */
export const SIDEWALK = 2;
export const WALK_LINE = 0.5;
/** Coin de trottoir voulu. Près d'un bâtiment sans retrait, `roads.ts` prend le plus grand rayon qui lui laisse 1 m de trottoir. */
export const CORNER_RADIUS = 8;
/** Voie d'un croisement au suivant, au moins : entre deux rues proches, les coins se serrent pour la garder. */
export const SHORTEST_LANE = 6;

/**
 * Bandes de circulation, trottoirs compris. Tout se compte depuis le bord nord ou ouest de la bande. `lanes` : milieu et largeur de chaque
 * voie ; `dir` : 1 = vers +X ou +Z, -1 = l'inverse (on roule à droite). Aucun stationnement sur la chaussée.
 *   petite rue   14 = 2 + 5 + 5 + 2            Quai : 15, le bord de l'eau fait 3
 *   Centrale et Boulevard  18 = 2 + 5 + 4 (voie du milieu, pour tourner) + 5 + 2
 *   Grande Avenue  22 = 2 + 4 + 4 + 2 (terre-plein planté) + 4 + 4 + 2
 */
export interface RoadPlan {
  id: string;
  axis: 'x' | 'z';
  band: CellRect;
  kind: 'avenue' | 'rue' | 'rue_v1';
  /** Camions, bus et fourgons larges admis. */
  heavy: boolean;
  lanes: { at: number; dir: 1 | -1; width?: number }[];
  /** Trottoirs : côté nord ou ouest, puis côté sud ou est. Absent : `SIDEWALK` des deux côtés. */
  walk?: [number, number];
  /** Terre-plein : on ne le traverse pas. */
  median?: [from: number, to: number];
  /** Voie du milieu, sans voie de circulation : on y attend pour tourner à gauche, on y double. */
  turn?: [from: number, to: number];
}
const WAYS = {
  /** Deux voies de 5 m. */
  rue: { x: [{ at: 4.5, dir: -1, width: 5 }, { at: 9.5, dir: 1, width: 5 }], z: [{ at: 4.5, dir: 1, width: 5 }, { at: 9.5, dir: -1, width: 5 }] },
  milieu: { x: [{ at: 4.5, dir: -1, width: 5 }, { at: 13.5, dir: 1, width: 5 }], z: [{ at: 4.5, dir: 1, width: 5 }, { at: 13.5, dir: -1, width: 5 }] },
  double: {
    x: [{ at: 4, dir: -1, width: 4 }, { at: 8, dir: -1, width: 4 }, { at: 14, dir: 1, width: 4 }, { at: 18, dir: 1, width: 4 }],
    z: [{ at: 4, dir: 1, width: 4 }, { at: 8, dir: 1, width: 4 }, { at: 14, dir: -1, width: 4 }, { at: 18, dir: -1, width: 4 }],
  },
} as const;
const road = (
  id: string, axis: RoadPlan['axis'], band: CellRect, kind: RoadPlan['kind'], heavy: boolean, form: keyof typeof WAYS = 'rue',
  more: Partial<RoadPlan> = {},
): RoadPlan => ({ id, axis, band, kind, heavy, lanes: WAYS[form][axis].map((l) => ({ ...l })), ...more });

export const ROADS: RoadPlan[] = [
  // Nord-sud
  road('avenue_ouest', 'z', rect(40, 0, 14, 172), 'rue', true),
  road('avenue_centrale', 'z', rect(94, 0, 18, 172), 'avenue', true, 'milieu', { turn: [7, 11] }),
  road('avenue_est', 'z', rect(176, 0, 14, 172), 'rue', true),
  // Est-ouest
  road('rue_acacias', 'x', rect(0, 12, 94, 14), 'rue_v1', false),
  road('rue_moulin', 'x', rect(0, 38, 94, 14), 'rue_v1', false),
  road('rue_gare', 'x', rect(0, 64, 94, 14), 'rue_v1', false),
  road('grande_avenue', 'x', rect(0, 90, 240, 22), 'avenue', true, 'double', { median: [10, 12] }),
  road('boulevard_lumiere', 'x', rect(112, 14, 128, 18), 'avenue', true, 'milieu', { turn: [7, 11] }),
  road('rue_casino', 'x', rect(112, 50, 128, 14), 'rue', false),
  road('rue_conteneurs', 'x', rect(0, 126, 94, 14), 'rue', true),
  road('rue_docks', 'x', rect(112, 126, 128, 14), 'rue', true),
  // Bord de l'eau : 3 m de quai au lieu d'un trottoir.
  road('quai_brumes', 'x', rect(0, 158, 240, 15), 'rue', true, 'rue', { walk: [2, 3] }),
];
/** Chaussée d'une rue, d'un bord à l'autre, comptée depuis le bord de sa bande. */
export function roadwayOf(r: RoadPlan): [from: number, to: number] {
  const [a, b] = r.walk ?? [SIDEWALK, SIDEWALK];
  return [a, (r.axis === 'x' ? r.band.d : r.band.w) - b];
}
/** Croisements à feux : grande avenue et boulevard avec les trois nord-sud, plus les deux rues du Port avec la centrale. */
export const LIGHTS: [string, string][] = [
  ['grande_avenue', 'avenue_ouest'], ['grande_avenue', 'avenue_centrale'], ['grande_avenue', 'avenue_est'],
  ['boulevard_lumiere', 'avenue_centrale'], ['boulevard_lumiere', 'avenue_est'], ['rue_casino', 'avenue_centrale'],
  ['quai_brumes', 'avenue_centrale'], ['rue_docks', 'avenue_centrale'],
];
/** Rues barrées aux voitures : aucune voie n'y passe. Plus aucune depuis que le chantier de la Gare est sur le côté. */
export const CLOSED_ROADS: string[] = [];
/** Vitesse des voies, en m/s. Réglage de tracé, à déplacer dans `traffic.json` si on veut l'équilibrer. */
export const LANE_SPEED = { avenue: 12, rue: 9.5, rue_v1: 7.5, virage: 5.5 };
/** Passages piétons hors croisement, de part et d'autre de la Place du Marché : premier x, 3 cases de large. */
export const MID_CROSSINGS: { road: string; cx: number }[] = [
  { road: 'rue_casino', cx: 136 }, { road: 'rue_casino', cx: 159 },
  { road: 'grande_avenue', cx: 136 }, { road: 'grande_avenue', cx: 159 },
];

export const WATER: CellRect[] = [rect(MAP.cx, 173, MAP.w, MAP.cz + MAP.d - 173)];

export const DISTRICT_PLAN: Record<DistrictId, {
  rects: CellRect[]; streets: StreetId[]; gang: GangId | null; boss: EnemyId | null; bossStreet: StreetId | null; contour?: Vec2[]; look?: DistrictLook;
}> = {
  banlieue: { rects: [rect(0, 0, 94, 90)], streets: ['rue_acacias', 'rue_moulin', 'rue_gare'], gang: 'frappes', boss: 'chef', bossStreet: 'rue_gare' },
  centre: { rects: [rect(94, 0, 146, 108)], streets: ['boulevard_lumiere', 'rue_casino', 'place_marche'], gang: 'famille', boss: 'capo', bossStreet: 'rue_casino' },
  port: { rects: [rect(0, 108, 240, 82)], streets: ['quai_brumes', 'rue_docks', 'rue_conteneurs'], gang: 'dockers', boss: 'contremaitre', bossStreet: 'rue_conteneurs' },
};
for (const { id, district: d, fronts } of QUARTERS) {
  if (!d) continue;
  const xs = d.contour.map(([x]) => x), zs = d.contour.map(([, z]) => z), cx = Math.floor(Math.min(...xs)), cz = Math.floor(Math.min(...zs));
  DISTRICT_PLAN[id] = {
    rects: [rect(cx, cz, Math.ceil(Math.max(...xs)) - cx, Math.ceil(Math.max(...zs)) - cz)], contour: d.contour.map(([x, z]) => ({ x, z })), look: d.look,
    streets: Object.keys(fronts ?? {}), gang: d.gang, boss: d.boss ?? null, bossStreet: d.bossStreet ?? null,
  };
}

/** Une rue neuve. Celles de la Banlieue restent décrites dans `map.ts`. */
export interface StreetPlan2 {
  band: CellRect;
  /** Rue et parcelles des deux côtés : limites de l'action. */
  area: CellRect;
  capture: CellRect;
  /**
   * Devant le relais (bâtiment `relais_<rue>`), du bord du trottoir au bout de la chaussée : on rentre en voiture depuis les deux
   * files. Le terrain à business est le bâtiment `lot_<rue>`.
   */
  home: CellRect;
}
export type NewStreetId = 'boulevard_lumiere' | 'rue_casino' | 'place_marche' | 'rue_docks' | 'rue_conteneurs' | 'quai_brumes';
export const STREET_PLAN: Record<NewStreetId, StreetPlan2> = {
  boulevard_lumiere: {
    band: rect(112, 14, 128, 18), area: rect(112, 0, 78, 50), capture: rect(142, 14, 12, 18),
    home: rect(161, 14, 10, 16),
  },
  rue_casino: {
    band: rect(112, 50, 128, 14), area: rect(176, 32, 64, 58), capture: rect(206, 50, 12, 14),
    home: rect(165, 50, 10, 12),
  },
  place_marche: {
    band: rect(130, 64, 36, 26), area: rect(112, 50, 64, 62), capture: rect(142, 71, 12, 12),
    home: rect(119, 90, 10, 20),
  },
  rue_docks: {
    band: rect(112, 126, 128, 14), area: rect(112, 108, 128, 50), capture: rect(160, 114, 14, 16),
    home: rect(113, 126, 10, 12),
  },
  rue_conteneurs: {
    band: rect(0, 126, 94, 14), area: rect(0, 108, 94, 50), capture: rect(76, 125, 12, 15),
    home: rect(27, 126, 10, 12),
  },
  quai_brumes: {
    band: rect(0, 158, 240, 15), area: rect(94, 140, 110, 33), capture: rect(142, 151, 14, 15),
    home: rect(114, 158, 10, 12),
  },
};

/** Où se tenir pour parler, compté depuis le coin nord-ouest du bâtiment du même nom. L'épicerie reste celle de la V1. */
export const SHOP_DOORS: Record<Exclude<ShopId, 'epicerie'>, { x: number; z: number }> = {
  cantine: { x: 5, z: 9 }, bar_marins: { x: 5, z: 9 }, tailleur: { x: 5, z: -1 }, horloger: { x: 4, z: 9 }, fleuriste: { x: 9, z: 4 },
  kiosque: { x: 1.5, z: 4 },
};
