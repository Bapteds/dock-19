/**
 * Plan de la ville entière, 240 × 190 cases. Propriétaire : dev-monde. Expliqué dans docs/V2-CONSIGNES.md.
 * La Banlieue occupe le coin (0, 0) avec les coordonnées de la V1 : rien n'est décalé, les sauvegardes restent justes.
 * Seules les emprises et les lieux sont ici ; le décor se pose dans la carte, à partir de ces rectangles.
 */
import type { AssetId, CellRect, DistrictId, EnemyId, GangId, QuarterTurn, ShopId, SiteId, StreetId } from '../types';

export const CITY_SIZE = { width: 240, depth: 190 };

const rect = (cx: number, cz: number, w: number, d: number): CellRect => ({ cx, cz, w, d });

/**
 * Bandes de circulation, trottoirs de 3 cases compris. `lanes` : milieu de chaque voie, compté depuis le bord nord
 * ou ouest de la bande ; `dir` : 1 = vers +X ou +Z, -1 = l'inverse (on roule à droite).
 * avenue : 18 = 3 + 2 (stationnement) + 4 + 4 + 2 + 3. rue : 14 = 3 + 8 + 3.
 */
export interface RoadPlan {
  id: string;
  axis: 'x' | 'z';
  band: CellRect;
  kind: 'avenue' | 'rue' | 'rue_v1';
  /** Camions, bus et fourgons larges admis. */
  heavy: boolean;
  lanes: { at: number; dir: 1 | -1 }[];
}
const AVENUE_X = [{ at: 7, dir: -1 }, { at: 11, dir: 1 }] as const;
const AVENUE_Z = [{ at: 7, dir: 1 }, { at: 11, dir: -1 }] as const;
/** Rue neuve : stationnement sur 2 cases le long du trottoir nord ou ouest, puis deux voies de 3. */
const STREET_X = [{ at: 6.5, dir: -1 }, { at: 9.5, dir: 1 }] as const;
const STREET_Z = [{ at: 6.5, dir: 1 }, { at: 9.5, dir: -1 }] as const;
/** Banlieue : stationnement des deux côtés, deux voies de 2 au milieu. */
const V1_X = [{ at: 6, dir: -1 }, { at: 8, dir: 1 }] as const;

const road = (
  id: string, axis: RoadPlan['axis'], band: CellRect, kind: RoadPlan['kind'], heavy: boolean,
  lanes: readonly { at: number; dir: 1 | -1 }[],
): RoadPlan => ({ id, axis, band, kind, heavy, lanes: lanes.map((l) => ({ ...l })) });

export const ROADS: RoadPlan[] = [
  // Nord-sud
  road('avenue_ouest', 'z', rect(40, 0, 14, 172), 'rue', true, STREET_Z),
  road('avenue_centrale', 'z', rect(94, 0, 18, 172), 'avenue', true, AVENUE_Z),
  road('avenue_est', 'z', rect(176, 0, 14, 172), 'rue', true, STREET_Z),
  // Est-ouest
  road('rue_acacias', 'x', rect(0, 12, 94, 14), 'rue_v1', false, V1_X),
  road('rue_moulin', 'x', rect(0, 38, 94, 14), 'rue_v1', false, V1_X),
  road('rue_gare', 'x', rect(0, 64, 94, 14), 'rue_v1', false, V1_X),
  road('grande_avenue', 'x', rect(0, 90, 240, 18), 'avenue', true, AVENUE_X),
  road('boulevard_lumiere', 'x', rect(112, 14, 128, 18), 'avenue', true, AVENUE_X),
  road('rue_casino', 'x', rect(112, 50, 128, 14), 'rue', false, STREET_X),
  road('rue_conteneurs', 'x', rect(0, 126, 94, 14), 'rue', true, STREET_X),
  road('rue_docks', 'x', rect(112, 126, 128, 14), 'rue', true, STREET_X),
  road('quai_brumes', 'x', rect(0, 158, 240, 14), 'rue', true, STREET_X),
];
/**
 * À l'est de l'avenue ouest, les rues de la Banlieue sont barrées par des bennes, comme en V1 : aucune voie n'y passe.
 * Les voies de ces rues s'arrêtent à ce x. Une voiture volée se faufile par les trottoirs.
 */
export const BANLIEUE_LANES_END = 40;
/** Croisements à feux : grande avenue et boulevard avec les trois nord-sud, plus les deux rues du Port avec la centrale. */
export const LIGHTS: [string, string][] = [
  ['grande_avenue', 'avenue_ouest'], ['grande_avenue', 'avenue_centrale'], ['grande_avenue', 'avenue_est'],
  ['boulevard_lumiere', 'avenue_centrale'], ['boulevard_lumiere', 'avenue_est'], ['rue_casino', 'avenue_centrale'],
  ['quai_brumes', 'avenue_centrale'], ['rue_docks', 'avenue_centrale'],
];
/**
 * Rue en travaux : ses murets de la V1 sont posés sur la chaussée. Aucune voie n'y passe, on y entre à pied ou au volant.
 */
export const CLOSED_ROADS = ['rue_gare'];
/** Vitesse des voies, en m/s. Réglage de tracé, à déplacer dans `traffic.json` si on veut l'équilibrer. */
export const LANE_SPEED = { avenue: 12, rue: 9.5, rue_v1: 7.5, virage: 5.5 };
/** Passages piétons hors croisement, de part et d'autre de la Place du Marché : premier x, 3 cases de large. */
export const MID_CROSSINGS: { road: string; cx: number }[] = [
  { road: 'rue_casino', cx: 136 }, { road: 'rue_casino', cx: 159 },
  { road: 'grande_avenue', cx: 136 }, { road: 'grande_avenue', cx: 159 },
];

export const WATER: CellRect[] = [rect(0, 172, 240, 18)];

export const DISTRICT_PLAN: Record<DistrictId, {
  rects: CellRect[]; streets: StreetId[]; gang: GangId; boss: EnemyId; bossStreet: StreetId;
}> = {
  banlieue: { rects: [rect(0, 0, 94, 90)], streets: ['rue_acacias', 'rue_moulin', 'rue_gare'], gang: 'frappes', boss: 'chef', bossStreet: 'rue_gare' },
  centre: { rects: [rect(94, 0, 146, 108)], streets: ['boulevard_lumiere', 'rue_casino', 'place_marche'], gang: 'famille', boss: 'capo', bossStreet: 'rue_casino' },
  port: { rects: [rect(0, 108, 240, 82)], streets: ['quai_brumes', 'rue_docks', 'rue_conteneurs'], gang: 'dockers', boss: 'contremaitre', bossStreet: 'rue_conteneurs' },
};

/** Une rue neuve. Celles de la Banlieue restent décrites dans `map.ts`. */
export interface StreetPlan2 {
  band: CellRect;
  /** Rue et parcelles des deux côtés : limites de l'action. */
  area: CellRect;
  capture: CellRect;
  /** Terrain à business, 12 × 10 après rotation. */
  lot: { rect: CellRect; rot: QuarterTurn };
  /** `home` va jusqu'au bout de la chaussée : on rentre en voiture depuis les deux files. */
  relay: { rect: CellRect; rot: QuarterTurn; entrance: CellRect; home: CellRect };
}
export type NewStreetId = Exclude<StreetId, 'rue_acacias' | 'rue_moulin' | 'rue_gare'>;
export const STREET_PLAN: Record<NewStreetId, StreetPlan2> = {
  boulevard_lumiere: {
    band: rect(112, 14, 128, 18), area: rect(112, 0, 78, 50), capture: rect(142, 17, 12, 12),
    lot: { rect: rect(130, 32, 12, 10), rot: 2 },
    relay: { rect: rect(162, 8, 8, 6), rot: 0, entrance: rect(163, 14, 6, 3), home: rect(161, 14, 10, 15) },
  },
  rue_casino: {
    band: rect(112, 50, 128, 14), area: rect(176, 32, 64, 58), capture: rect(200, 53, 12, 8),
    lot: { rect: rect(208, 40, 12, 10), rot: 0 },
    relay: { rect: rect(166, 44, 8, 6), rot: 0, entrance: rect(167, 50, 6, 3), home: rect(165, 50, 10, 11) },
  },
  place_marche: {
    band: rect(130, 64, 36, 26), area: rect(112, 50, 64, 58), capture: rect(142, 71, 12, 12),
    lot: { rect: rect(166, 66, 10, 12), rot: 3 },
    relay: { rect: rect(120, 84, 8, 6), rot: 0, entrance: rect(121, 90, 6, 3), home: rect(119, 90, 10, 15) },
  },
  rue_docks: {
    band: rect(112, 126, 128, 14), area: rect(112, 108, 128, 50), capture: rect(140, 129, 12, 8),
    lot: { rect: rect(154, 140, 12, 10), rot: 2 },
    relay: { rect: rect(114, 120, 8, 6), rot: 0, entrance: rect(115, 126, 6, 3), home: rect(113, 126, 10, 11) },
  },
  rue_conteneurs: {
    band: rect(0, 126, 94, 14), area: rect(0, 108, 94, 50), capture: rect(68, 129, 12, 8),
    lot: { rect: rect(8, 116, 12, 10), rot: 0 },
    relay: { rect: rect(28, 120, 8, 6), rot: 0, entrance: rect(29, 126, 6, 3), home: rect(27, 126, 10, 11) },
  },
  quai_brumes: {
    band: rect(0, 158, 240, 14), area: rect(94, 140, 110, 32), capture: rect(140, 161, 12, 8),
    lot: { rect: rect(126, 148, 12, 10), rot: 0 },
    relay: { rect: rect(115, 152, 8, 6), rot: 0, entrance: rect(116, 158, 6, 3), home: rect(114, 158, 10, 11) },
  },
};

/** Coups signature. `interior` et `doors` se déduisent de la note du modèle dans `assets.json`. */
export const SITE_PLAN: Record<SiteId, { asset: AssetId; rect: CellRect; rot: QuarterTurn; streetId: StreetId }> = {
  entrepot_port: { asset: 'entrepot', rect: rect(200, 140, 24, 16), rot: 2, streetId: 'rue_docks' },
  bijouterie: { asset: 'bijouterie', rect: rect(146, 40, 14, 10), rot: 0, streetId: 'rue_casino' },
};

/** `door` : où se tenir pour parler. L'épicerie reste celle de la V1. */
export const SHOP_PLAN: Record<Exclude<ShopId, 'epicerie'>, {
  asset: AssetId; rect: CellRect; rot: QuarterTurn; streetId: StreetId; door: { x: number; z: number };
}> = {
  cantine: { asset: 'boutique_a', rect: rect(126, 118, 10, 8), rot: 0, streetId: 'rue_docks', door: { x: 131, z: 127 } },
  bar_marins: { asset: 'boutique_a', rect: rect(156, 150, 10, 8), rot: 0, streetId: 'quai_brumes', door: { x: 161, z: 159 } },
  tailleur: { asset: 'boutique_a', rect: rect(144, 32, 10, 8), rot: 2, streetId: 'boulevard_lumiere', door: { x: 149, z: 31 } },
  horloger: { asset: 'boutique_b', rect: rect(192, 42, 8, 8), rot: 0, streetId: 'rue_casino', door: { x: 196, z: 51 } },
  fleuriste: { asset: 'boutique_b', rect: rect(122, 66, 8, 8), rot: 1, streetId: 'place_marche', door: { x: 131, z: 70 } },
  kiosque: { asset: 'kiosque', rect: rect(135, 84, 3, 3), rot: 0, streetId: 'place_marche', door: { x: 136.5, z: 88 } },
};

/**
 * Grands bâtiments imposés. Une tour de 32 m cache environ 34 m de sol derrière elle : elles restent au bord nord,
 * loin de la place (z 64 et plus) et de la bijouterie. Le reste des façades est libre.
 */
export const LANDMARKS: { asset: AssetId; rect: CellRect; rot: QuarterTurn }[] = [
  { asset: 'tour_a', rect: rect(114, 0, 14, 14), rot: 0 },
  { asset: 'tour_b', rect: rect(206, 0, 16, 14), rot: 0 },
  { asset: 'tour_a', rect: rect(224, 0, 14, 14), rot: 0 },
  { asset: 'casino', rect: rect(204, 64, 26, 16), rot: 2 },
  { asset: 'fontaine', rect: rect(144, 73, 8, 8), rot: 0 },
  { asset: 'hangar', rect: rect(140, 112, 20, 14), rot: 0 },
  { asset: 'hangar', rect: rect(200, 112, 20, 14), rot: 0 },
  { asset: 'bureau_port', rect: rect(166, 150, 10, 8), rot: 0 },
  { asset: 'grue', rect: rect(140, 152, 6, 6), rot: 0 },
  { asset: 'grue', rect: rect(226, 152, 6, 6), rot: 0 },
  { asset: 'bateau', rect: rect(196, 173, 26, 8), rot: 1 },
];
