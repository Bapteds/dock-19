/**
 * Où tout se tient dans les trois gros coups : gardes, ronde, wagons, porte du coffre, casiers et lots. Propriétaire : dev-monde. Le déroulé est dans
 * `coups.ts`. À part : `city.ts` s'en sert pendant que le reste du jeu se charge.
 */
import { ACTIONS } from '../../data';
import { cellCenter, INSIDE, inRect } from '../query';
import type { CellRect, MapDef, SiteDef, TowerDef, Vec2 } from '../types';
import { ontoMap, ontoPlan, sheetLayout, towerById } from './sheet';
import { planCells } from './venue/layout';

/** En cases du plan, façade en bas. `boxes` : casiers ou lots. `rounds` : la ronde du premier garde. `private` : la partie où un visiteur n'a rien à faire. */
interface Indoor { boxes: [number, number][]; door?: [number, number]; guards: [number, number][]; rounds: [number, number][]; staffOnly: (z: number) => boolean }
const BOX = { coffre_banque: 'casier_banque', vente_encheres: 'lot_encheres' } as const;
export const INDOOR: Partial<Record<SiteDef['id'], Indoor>> = {
  coffre_banque: {
    boxes: [[9, 0], [10, 0], [11, 0], [14, 0], [15, 0], [16, 0]], door: [12, 0],
    // Un qui marche dans le hall, un devant la porte ronde, un dans chaque bureau.
    guards: [[1, 6], [14, 2], [3, 2], [22, 2]], rounds: [[1, 6], [2, 12], [12, 10], [23, 12], [23, 7]], staffOnly: () => true,
  },
  vente_encheres: {
    // Deux lots sur l'estrade, trois dans la réserve, à l'écart des deux portes : assez pour qui entre par derrière.
    boxes: [[5, 8], [10, 8], [10, 1], [7, 1], [8, 4]],
    // Le premier fait le tour de la salle avant de passer par la réserve : une fenêtre pour qui ne traîne pas.
    guards: [[3, 10], [2, 8], [13, 8], [1, 15], [14, 15], [6, 22]], rounds: [[3, 10], [7, 11], [7, 21], [13, 19], [13, 10], [12, 3], [13, 10]], staffOnly: (z) => z < 6,
  },
};

/** Le train : dehors, entre la halle et les voies, sans porte ni toit. En cases de la carte ; `spots` : devant la porte de chaque wagon couvert. */
const TRAIN: { interior: CellRect; spots: [number, number][]; guards: [number, number][]; rounds: [number, number][] } = {
  interior: { cx: -250, cz: 110, w: 50, d: 19 }, spots: [[-236, 113], [-222, 115], [-213, 121]],
  guards: [[-244, 115], [-231, 120], [-219, 114], [-207, 120], [-222, 126], [-243, 121], [-203, 118]], rounds: [[-244, 115], [-240, 121], [-222, 121], [-208, 120], [-222, 121], [-240, 121]],
};
const onMap = ([cx, cz]: readonly [number, number]): Vec2 => ({ x: cx + 0.5, z: cz + 0.5 });
export const trainSite = (): SiteDef => ({
  id: 'train_fret', buildingId: 'fonderies_bloc_maison_5', streetId: 'fonderies_prise_fret', outdoor: true, hours: [ACTIONS.train_fret.hours[0], ACTIONS.train_fret.hours[1]], interior: TRAIN.interior, doors: [],
  spots: TRAIN.spots.map(([cx, cz]) => ({ cell: { cx, cz }, kind: 'wagon' })), guards: TRAIN.guards.map(onMap),
});

/** Une place du plan, sur la carte. */
export const spot = (tower: TowerDef, [x, z]: readonly [number, number]): Vec2 => ({ ...ontoMap(tower, cellCenter(planCells(tower)(x, z))), level: INSIDE });
/** Ce que `city.ts` met dans `map.sites` : `interior`, `doors` et `spots` dans le repère du plan, les gardes à leur vraie place. */
export function indoorSite(id: 'coffre_banque' | 'vente_encheres', tower: TowerDef, streetId: SiteDef['streetId']): SiteDef {
  const { boxes, guards } = INDOOR[id]!, { exit, interior } = sheetLayout(tower, 0), at = planCells(tower), [from, to] = ACTIONS[id].hours;
  return {
    id, buildingId: tower.id, towerId: tower.id, streetId, hours: [from, to], interior: { ...interior }, doors: [{ ...exit!.cell }],
    spots: boxes.map(([x, z]) => ({ cell: at(x, z), kind: BOX[id] })), guards: guards.map((g) => spot(tower, g)),
  };
}

/** Ce que ses gardes savent de leur lieu : où marcher, où regarder, où l'on n'a rien à faire, et la porte d'où ils ne s'éloignent pas. */
export interface Stage { rounds: readonly Vec2[]; exit: Vec2; door: Vec2; isPrivate: (p: Vec2) => boolean }
const known = new Map<string, Stage>();
export function stageOf(map: MapDef, site: SiteDef): Stage {
  const old = known.get(site.id), tower = towerById(map, site.towerId);
  if (old) return old;
  let stage: Stage;
  if (tower) {
    const { rounds, staffOnly } = INDOOR[site.id]!, at = planCells(tower), a = cellCenter(at(0, 0)), b = cellCenter(at(0, 1));
    // La rangée du plan où l'on se trouve, 0 au fond.
    const row = (p: Vec2) => { const q = ontoPlan(tower, p); return (q.x - a.x) * (b.x - a.x) + (q.z - a.z) * (b.z - a.z) + 0.5; };
    stage = { rounds: rounds.map((p) => spot(tower, p)), exit: sheetLayout(tower, 0).exit!.at, door: tower.door, isPrivate: (p) => staffOnly(row(p)) };
  } else {
    // Au train, ils surveillent le côté de la rue.
    const { interior: r, rounds } = TRAIN, middle = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
    stage = { rounds: rounds.map(onMap), exit: { x: r.cx, z: r.cz }, door: middle, isPrivate: (p) => inRect(p, r) };
  }
  known.set(site.id, stage);
  return stage;
}
