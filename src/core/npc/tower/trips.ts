/**
 * Les habitants dans l'ascenseur ou l'escalier. Même trajet que la police (`world.startTrip`) : même annonce, mêmes délais, même choix de passage. Rien de ce que le
 * joueur entend ne dit qui arrive. En route, il n'a ni tête ni place : `unit.memo.habitant` dit qui il est, et suffit à le reprendre après une sauvegarde.
 */
import { INSIDE, isActive, nearestStreet } from '../../query';
import type { FloorTrip, FloorWay, GameState, Resident, SimContext, Unit } from '../../types';
import { floorOf, startTrip, type sheetOf } from '../../world';
import { bring, type Scene } from '../common';
import { rngOf } from '../residents';

type Open = NonNullable<ReturnType<typeof sheetOf>>;

export const travellerOf = (u: Unit): string | null => (typeof u.memo.habitant === 'string' ? u.memo.habitant : null);
const ours = (state: GameState): FloorTrip[] => (state.homes.trips ?? []).filter((t) => t.why === 'habitant');
/** Entre deux étages en ce moment. */
export const isTravelling = (state: GameState, residentId: string): boolean => ours(state).some((t) => travellerOf(t.unit) === residentId);
export const travellers = (state: GameState): string[] => ours(state).flatMap((t) => travellerOf(t.unit) ?? []);

export const homeFloor = (homeId: string): number => Number(homeId.split('/')[1]);
/** Comme un policier : l'escalier pour un seul étage, sinon l'un ou l'autre. Chacun a ses habitudes. */
export const wayOf = (r: Pick<Resident, 'id' | 'homeId'>): Extract<FloorWay, 'ascenseur' | 'escalier'> => (homeFloor(r.homeId) > 1 && rngOf(`passage:${r.id}`).chance(0.5) ? 'ascenseur' : 'escalier');

/** Il est à cet étage fermé, ou à la porte de la rue (`from` null), et vient à l'étage ouvert. Faux s'il n'a pas pu partir. */
export function comeTo(s: Scene, { tower, plan, sheet }: Open, r: Resident, from: number | null): boolean {
  const { ctx } = s, u = bring(s, 'habitant', plan.stairs.at, plan.lift.at, nearestStreet(ctx.map, tower.door));
  u.name = r.name;
  u.model = r.model;
  u.memo.habitant = r.id;
  u.pos = from === null ? { ...tower.door } : { ...u.pos, level: (INSIDE + from) as Unit['pos']['level'] };
  u.prevPos = { ...u.pos };
  // De la rue, il passe d'abord par le hall, comme tout le monde : `onward` le fait monter.
  if (startTrip(ctx, u, from === null ? 0 : sheet.floor, from === null ? 'porte' : wayOf(r), 'habitant')) return true;
  s.mission.units = s.mission.units.filter((o) => o !== u);
  return false;
}
/** Il prend l'ascenseur ou l'escalier de l'étage ouvert. */
export function departBy(s: Scene, { sheet }: Open, u: Unit, r: Resident, by: FloorWay): boolean {
  u.memo.habitant = r.id;
  return startTrip(s.ctx, u, sheet.floor ? 0 : homeFloor(r.homeId), by, 'habitant');
}

/** Ceux du hall montent chez eux ; ceux qui sont arrivés à un étage fermé retournent à leur vie en données. */
export function onward(s: Scene, { sheet }: Open): void {
  const { state } = s.ctx;
  for (const t of ours(state)) {
    if (t.arrivesAt > s.now || t.to === sheet.floor) continue;
    const id = travellerOf(t.unit), homeId = id?.split(':')[0];
    if (t.from === null && t.to === 0 && homeId && homeFloor(homeId) === sheet.floor && startTrip(s.ctx, t.unit, sheet.floor, wayOf({ id: id!, homeId }), 'habitant')) continue;
    drop(s.ctx, (o) => o.unit === t.unit);
  }
}
/** Arrivés à l'étage ouvert, encore sans tête. */
export const landed = (s: Scene, { sheet }: Open): Unit[] => s.mission.units.filter((u) => travellerOf(u) !== null && isActive(u) && !s.npc.minds[u.id] && floorOf(u.pos) === sheet.floor);

/** Le personnage est ressorti : ceux qui étaient en route sont chez eux. Avant `world`, qui les enverrait dans la rue. */
export const dropTravellers = (ctx: SimContext): void => drop(ctx, () => true);
function drop({ state: { homes } }: SimContext, which: (t: FloorTrip) => boolean): void {
  if (!homes.trips?.some((t) => t.why === 'habitant' && which(t))) return;
  const left = homes.trips.filter((t) => t.why !== 'habitant' || !which(t));
  if (left.length) homes.trips = left; else delete homes.trips;
}
