/** Itinéraires dans un immeuble : la porte de la rue, puis l'ascenseur, puis la bonne porte. Un seul étage existe à la fois. Propriétaire : dev-carte. Pur. */
import { distance } from '../query';
import type { GameState, HomeDef, MapDef, NavTarget, Route, TowerDef, Vec2 } from '../types';
import { findPath, floorOf, sheetLayout, sheetOf, towerById } from '../world';

/** Un logement `<immeuble>/<étage>/<porte>`, ouvert ou non. null : ce n'est pas un appartement. */
export function flatOf(map: MapDef, id: string): { tower: TowerDef; floor: number; home: HomeDef } | null {
  if (!id.includes('/')) return null;
  const [towerId, n] = id.split('/'), tower = towerById(map, towerId), floor = Number(n);
  if (!tower || !Number.isInteger(floor) || floor < 1 || floor > tower.floors) return null;
  const home = sheetLayout(tower, floor).flats.find((f) => f.id === id)?.home;
  return home ? { tower, floor, home } : null;
}

/** L'étape du moment. `what` null : la destination elle-même. `floor` : l'étage où l'ascenseur doit mener. */
export interface NavStep { pos: Vec2; what: 'entrer' | 'ascenseur' | 'sortir' | null; floor: number | null }

/** À quel étage de quel immeuble mène cette destination. null : dans la rue. */
function wanted(state: GameState, map: MapDef, target: NavTarget): { tower: TowerDef; floor: number } | null {
  if (target.type === 'batiment') return flatOf(map, target.buildingId);
  if (target.type !== 'homme') return null;
  const trip = state.homes.trips?.find((t) => t.unit.manId === target.manId), tower = trip && trip.to !== null ? towerById(map, trip.towerId) : null;
  if (tower) return { tower, floor: trip!.to! };
  const unit = state.mission?.units.find((u) => u.manId === target.manId || u.id === target.manId), floor = unit ? floorOf(unit.pos) : null, open = sheetOf(state, map);
  return floor !== null && open ? { tower: open.tower, floor } : null;
}
/** Où aller maintenant, depuis `me`, pour finir à `to`. */
export function stepTo(state: GameState, map: MapDef, me: Vec2, target: NavTarget, to: Vec2): NavStep {
  const want = wanted(state, map, target), open = floorOf(me) === null ? null : sheetOf(state, map);
  if (!open) return want ? { pos: want.tower.door, what: 'entrer', floor: want.floor } : { pos: to, what: null, floor: null };
  const { plan, sheet, tower } = open;
  if (want?.tower === tower) return want.floor === sheet.floor ? { pos: to, what: null, floor: null } : { pos: plan.lift.at, what: 'ascenseur', floor: want.floor };
  return plan.exit ? { pos: plan.exit.at, what: 'sortir', floor: null } : { pos: plan.lift.at, what: 'ascenseur', floor: 0 };
}
/** Le trajet sur l'étage ouvert, de mur en mur. */
export function indoorRoute(state: GameState, map: MapDef, from: Vec2, to: Vec2): Route | null {
  const path = findPath(state, map, from, to);
  if (!path) return null;
  const points = [{ ...from }, ...path];
  return { mode: 'pied', points, length: points.reduce((sum, p, i) => (i ? sum + distance(points[i - 1]!, p) : 0), 0), walkFrom: null };
}
