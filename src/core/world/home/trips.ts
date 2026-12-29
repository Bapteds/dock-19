/**
 * Ceux qui changent d'étage sans le personnage. Propriétaire : dev-monde.
 * Un seul étage existe : tous les autres gens d'un immeuble attendent dans `homes.trips`, hors de `mission.units`. Ni vus, ni touchés, ni calculés.
 */
import { HOMES } from '../../../data';
import { cellCenter, distance, INSIDE, isActive } from '../../query';
import { playerUnit } from '../../player/move';
import type { FloorTrip, FloorWay, GameState, SheetLayout, SimContext, TowerDef, Unit, Vec2 } from '../../types';
import { freeSpot } from '../geometry';
import { floorOf, ontoMap, sheetLayout, sheetOf, towerById } from '../sheet';
import { behind } from './flats';

/** Où l'on se tient pour ce passage, à l'étage de `plan` ; `plan` null : dehors, devant la porte ou au pied de l'échelle. null s'il n'existe pas là. */
export function passageOf(tower: TowerDef, plan: SheetLayout | null, by: FloorWay): Vec2 | null {
  // Une maison : sa fenêtre tient lieu de porte de la cour.
  if (tower.house && by === 'cour') {
    const { home } = sheetLayout(tower, 0).flats[0];
    return plan ? { ...ontoMap(tower, cellCenter(behind(home, home.window))), level: INSIDE } : home.windowOutside;
  }
  if (!plan) return by === 'porte' ? tower.door : by === 'cour' || by === 'echelle' ? tower.yard ?? null : null;
  switch (by) {
    case 'porte': return plan.exit?.at ?? null;
    case 'ascenseur': return plan.lift.at;
    case 'escalier': return plan.stairs.at;
    case 'cour': return plan.back?.at ?? null;
    case 'echelle': return plan.ladder?.at ?? null;
  }
}

/** Pose quelqu'un au plus près, sans le superposer à un autre. */
export function place(ctx: SimContext, u: Unit, at: Vec2): void {
  // Il ne compte pas pour lui-même.
  u.pos = { x: -1e4, z: -1e4 };
  const spot = freeSpot(ctx.state, ctx.map, at, at);
  u.pos = { ...spot };
  u.prevPos = { ...spot };
  u.path = [];
}

/** Ce passage mène-t-il de l'un à l'autre ? Par l'ascenseur ou l'escalier, la rue passe par le hall. */
function leads({ floors, yard, house }: TowerDef, from: number | null, to: number | null, by: FloorWay): boolean {
  if (from === to || (to !== null && (!Number.isInteger(to) || to < 0 || to > floors))) return false;
  switch (by) {
    case 'porte': return (from ?? to) === 0 && (from === null || to === null);
    case 'cour': return from === 0 && to === null && (!!yard || !!house);
    case 'echelle': return from !== null && from > 0 && to === null && !!yard;
    default: return true;
  }
}
/** Secondes d'un étage à l'autre, une fois devant le passage. */
export function tripTime(from: number | null, to: number | null, by: FloorWay): number {
  if (by === 'porte' || by === 'cour') return 0;
  const { wait, perFloor } = HOMES.tower[by === 'ascenseur' ? 'lift' : by === 'escalier' ? 'stairs' : 'ladder'];
  return wait + perFloor * Math.abs((from ?? 0) - (to ?? 0));
}

function announce(ctx: SimContext, t: FloorTrip, done: boolean): void {
  const open = sheetOf(ctx.state, ctx.map), here = open?.tower.id === t.towerId && (open.sheet.floor === t.from || open.sheet.floor === t.to);
  const pos = here ? passageOf(open!.tower, open!.plan, t.by) : null;
  ctx.emit({ type: 'floor_trip', towerId: t.towerId, unitId: t.unit.id, from: t.from, to: t.to, by: t.by, arrivesAt: t.arrivesAt, done, pos: pos && { ...pos } });
}
function add(ctx: SimContext, trip: FloorTrip): void {
  const { homes, mission } = ctx.state;
  trip.unit.path = [];
  trip.unit.order = null;
  // Listes neuves : on peut appeler ceci en parcourant les unités.
  mission!.units = mission!.units.filter((u) => u !== trip.unit);
  homes.trips = [...(homes.trips ?? []).filter((t) => t.unit !== trip.unit), trip];
}

/**
 * Quelqu'un change d'étage sans le personnage. `to` null = la rue. Il part d'où il est : la rue, l'étage ouvert, ou un étage fermé où il attend déjà.
 * Le mener d'abord au passage : s'il en est loin, il disparaît quand même et sa marche s'ajoute au trajet. Faux si rien n'a changé : à terre, chargé,
 * en voiture, encore en route, ou passage qui n'y mène pas. Après, il n'est plus dans `mission.units`.
 */
export function startTrip(ctx: SimContext, unit: Unit, to: number | null, by: FloorWay, why: FloorTrip['why']): boolean {
  const { state, map } = ctx, { homes, mission, time } = state, waiting = homes.trips?.find((t) => t.unit === unit);
  if (!mission || !isActive(unit) || unit.vehicleId !== null || unit.carrying !== null || unit.carriedBy !== null || unit === playerUnit(state)) return false;
  const open = sheetOf(state, map);
  // Arrivé à l'étage ouvert ou dans la rue : il se pose à ce pas même, et repart de là.
  if (waiting ? waiting.arrivesAt > time.now || waiting.to === null || (open?.tower.id === waiting.towerId && open.sheet.floor === waiting.to) : !mission.units.includes(unit)) return false;
  const from = waiting ? waiting.to : floorOf(unit.pos);
  const near = (a: TowerDef, b: TowerDef) => (distance(b.door, unit.pos) < distance(a.door, unit.pos) ? b : a);
  const tower = waiting ? towerById(map, waiting.towerId) : open?.tower ?? (from === null ? map.towers.filter((t) => t.floors >= (to ?? 0)).reduce<TowerDef | null>((a, b) => (a ? near(a, b) : b), null) : null);
  if (!tower || !leads(tower, from, to, by)) return false;
  const start = waiting ? null : from === null ? tower.door : open?.sheet.floor === from ? passageOf(tower, open.plan, by) : null;
  const walk = start ? distance(unit.pos, start) / unit.stats.speed : 0;
  const trip: FloorTrip = { unit, towerId: tower.id, from, to, by, arrivesAt: time.now + walk + tripTime(from, to, by), why };
  add(ctx, trip);
  announce(ctx, trip, false);
  return true;
}
/** Il reste à son étage, qui se ferme. Il y sera quand le personnage reviendra ; `startTrip` le fait repartir. */
export function stayBehind(ctx: SimContext, unit: Unit, towerId: string, why: FloorTrip['why']): void {
  const floor = floorOf(unit.pos);
  add(ctx, { unit, towerId, from: floor, to: floor, by: 'escalier', arrivesAt: ctx.state.time.now, why });
}
/** L'équipe garde sa position : personne ne le suit d'un étage à l'autre tant qu'il ne rappelle pas ses hommes. */
export const isHolding = (state: GameState): boolean => state.mission?.sortie?.squad?.id === 'tenir';
function send(ctx: SimContext, t: FloorTrip, to: number | null): void {
  const { now } = ctx.state.time, from = t.arrivesAt <= now ? t.to : to === null ? t.from : t.to;
  Object.assign(t, { from, to, by: 'escalier', arrivesAt: (to === null ? now : Math.max(t.arrivesAt, now)) + tripTime(from, to, 'escalier') });
  announce(ctx, t, false);
}
/** Les hommes déjà en route suivent le personnage à son nouvel étage. */
export function redirectTeam(ctx: SimContext, towerId: string, to: number): void {
  if (isHolding(ctx.state)) return;
  for (const t of ctx.state.homes.trips ?? []) if (t.why === 'equipe' && t.towerId === towerId && t.to !== to) send(ctx, t, to);
}

function land(ctx: SimContext, t: FloorTrip): void {
  const { state, map } = ctx, tower = towerById(map, t.towerId), open = sheetOf(state, map);
  const { unit } = t, stayed = t.from !== null && t.from === t.to;
  const at = t.to !== null && open?.tower === tower && open?.sheet.floor === t.to ? passageOf(tower!, open!.plan, t.by) ?? open!.plan.stairs.at
    : tower ? passageOf(tower, null, t.by) ?? tower.door : null;
  if (at) place(ctx, unit, stayed && open?.sheet.floor === t.to ? { ...unit.pos } : at);
  else delete unit.pos.level;
  state.mission!.units.push(unit);
  if (!stayed) announce(ctx, t, true);
}
const keep = (ctx: SimContext, trips: FloorTrip[]): void => { if (trips.length) ctx.state.homes.trips = trips; else delete ctx.state.homes.trips; };

/** Fin de sortie : chacun retrouve la rue, et le bilan. */
export function recallTrips(ctx: SimContext): void {
  const { homes, mission } = ctx.state, { trips } = homes;
  if (!trips) return;
  delete homes.trips;
  if (mission) for (const t of trips) land(ctx, { ...t, from: null, to: null, by: 'porte' });
}

/** Quelqu'un de ce camp le voit dehors, ou vient de le voir partir : les autres l'apprennent. En secondes. */
const FRESH = 1.5;
function isSpotted({ state }: SimContext, { unit }: FloorTrip): boolean {
  const me = playerUnit(state), sees = (u: Unit) => u.faction === unit.faction && u.gang === unit.gang && isActive(u)
    && u.ai?.lastSeen?.unitId === me?.id && state.time.now - u.ai!.lastSeen!.at <= FRESH;
  return !!me && (state.mission!.units.some(sees) || (state.homes.trips ?? []).some((t) => sees(t.unit)));
}
/** Il attend sans savoir que le personnage est sorti. Ni `ai` ni la fermeture de l'immeuble ne le font bouger avant. */
const isUnaware = (t: FloorTrip, now: number): boolean => t.why === 'poursuite' && t.to !== null && t.from === t.to && t.arrivesAt > now;
/** Le personnage vient de quitter l'immeuble : ses poursuivants mettent un moment à le comprendre, sauf si l'un d'eux l'a vu. */
export function foolChasers(ctx: SimContext, towerId: string): void {
  const { homes, time } = ctx.state, [least, most] = HOMES.tower.pursuit.unawareSeconds;
  const fooled = (homes.trips ?? []).filter((t) => t.why === 'poursuite' && t.towerId === towerId && t.to !== null && !isSpotted(ctx, t));
  if (!fooled.length) return;
  const until = time.now + ctx.rng.range(least, most);
  // Celui qui montait finit de monter.
  for (const t of fooled) Object.assign(t, { from: t.to, arrivesAt: Math.max(t.arrivesAt, until) });
}

/** Un pas : les arrivées. Un étage fermé fait attendre ; un immeuble fermé renvoie tout le monde vers la rue, sauf ses hommes en « tenir ». */
export function stepTrips(ctx: SimContext): void {
  const { homes, mission, time } = ctx.state, { trips } = homes;
  if (!trips) return;
  if (!mission || mission.outcome) { recallTrips(ctx); return; }
  const left: FloorTrip[] = [], holding = isHolding(ctx.state);
  for (const t of trips) {
    const here = homes.sheet?.towerId === t.towerId, ours = t.why === 'equipe', holds = ours && t.from === t.to && holding;
    if (isUnaware(t, time.now)) {
      if (!here && !isSpotted(ctx, t)) { left.push(t); continue; }
      t.arrivesAt = time.now;
    }
    if (!here && t.to !== null && !holds) send(ctx, t, null);
    // Rappelé : il quitte l'étage qu'il gardait.
    else if (here && ours && !holding && t.to !== null && t.to !== homes.sheet!.floor && t.arrivesAt <= time.now) send(ctx, t, homes.sheet!.floor);
    if (t.arrivesAt <= time.now && (t.to === null || (homes.sheet?.towerId === t.towerId && t.to === homes.sheet.floor))) land(ctx, t);
    else left.push(t);
  }
  keep(ctx, left);
}
