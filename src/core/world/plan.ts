/**
 * Plan de la ville entière. Propriétaire : dev-monde.
 * Ici : les quartiers d'origine, les zones à prendre et les lieux. Les rues sont dans `src/data/quartiers/`, les bâtiments et le mobilier de
 * l'ancienne ville, avec leurs identifiants, dans `src/data/ville/`.
 */
import { QUARTERS } from '../../data';
import type { CellRect, DistrictId, DistrictLook, Vec2, EnemyId, GangId, ShopId, StreetId } from '../types';

/** La carte entière, en mètres. Le plan de la grande ville (`docs/GDD-GRANDE-CARTE.md`, partie 3) a son coin à 480 m à l'ouest et 780 m au nord. */
export const MAP: CellRect = { cx: -730, cz: -1030, w: 1700, d: 1250 };
/** L'ancienne ville : la Banlieue, le Centre et le vieux Port. Ses rues sont dans `src/data/quartiers/ancienne.json`. */
export const OLD_TOWN: CellRect = { cx: -8, cz: -42, w: 268, d: 227 };

const rect = (cx: number, cz: number, w: number, d: number): CellRect => ({ cx, cz, w, d });

/** Le bassin du vieux port, entre le quai et le Grand Môle. La côte et la rivière sont des tracés : `shores.ts`. */
export const BASIN: CellRect = rect(68, 178, 168, 19);

export const DISTRICT_PLAN: Record<DistrictId, {
  rects: CellRect[]; streets: StreetId[]; gang: GangId | null; boss: EnemyId | null; bossStreet: StreetId | null; contour?: Vec2[]; look?: DistrictLook;
}> = {
  banlieue: { rects: [rect(-8, -42, 106, 130)], streets: ['rue_acacias', 'rue_moulin', 'rue_gare'], gang: 'frappes', boss: 'chef', bossStreet: 'rue_gare' },
  centre: { rects: [rect(98, -42, 162, 150)], streets: ['boulevard_lumiere', 'rue_casino', 'place_marche'], gang: 'famille', boss: 'capo', bossStreet: 'rue_casino' },
  port: { rects: [rect(-8, 108, 268, 77)], streets: ['quai_brumes', 'rue_docks', 'rue_conteneurs'], gang: 'dockers', boss: 'contremaitre', bossStreet: 'rue_conteneurs' },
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
    band: rect(120, -10, 128, 18), area: rect(120, -30, 78, 56), capture: rect(150, -10, 12, 18),
    home: rect(169, -10, 10, 16),
  },
  rue_casino: {
    band: rect(124, 47, 128, 14), area: rect(188, 29, 64, 58), capture: rect(218, 47, 12, 14),
    home: rect(177, 47, 10, 12),
  },
  place_marche: {
    band: rect(141, 67, 36, 26), area: rect(123, 53, 64, 62), capture: rect(153, 74, 12, 12),
    home: rect(130, 93, 10, 20),
  },
  rue_docks: {
    band: rect(118, 130, 128, 14), area: rect(118, 112, 128, 50), capture: rect(166, 118, 14, 16),
    home: rect(119, 130, 10, 12),
  },
  rue_conteneurs: {
    band: rect(-2, 128, 94, 14), area: rect(-2, 110, 94, 50), capture: rect(74, 127, 12, 15),
    home: rect(25, 128, 10, 12),
  },
  quai_brumes: {
    band: rect(0, 162, 240, 15), area: rect(94, 144, 110, 33), capture: rect(142, 155, 14, 15),
    home: rect(114, 162, 10, 12),
  },
};

/** Où se tenir pour parler, compté depuis le coin nord-ouest du bâtiment du même nom. L'épicerie reste celle de la V1. */
export const SHOP_DOORS: Record<Exclude<ShopId, 'epicerie'>, { x: number; z: number }> = {
  cantine: { x: 5, z: 9 }, bar_marins: { x: 5, z: 9 }, tailleur: { x: 5, z: -1 }, horloger: { x: 4, z: 9 }, fleuriste: { x: 9, z: 4 },
  kiosque: { x: 1.5, z: 4 },
};
