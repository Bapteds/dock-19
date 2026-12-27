/**
 * Entrer dans un immeuble, changer d'étage, ressortir. Propriétaire : architecte. La nappe elle-même est dans `world/sheet.ts`.
 * L'étage change avec le personnage : ses hommes à portée, et tous ceux qui sont déjà dedans, vont avec lui. Personne ne reste derrière.
 */
import { PLAYER } from '../../../data';
import { distance, isActive, isUpstairs } from '../../query';
import { playerUnit } from '../../player/move';
import type { GameState, HomeCommand, Interaction, RejectReason, SimContext, TowerDef, Unit, Vec2 } from '../../types';
import { CITY } from '../city';
import { freeSpot } from '../geometry';
import { floorName, floorOf, sheetOf, towerById } from '../sheet';

type Take = Extract<HomeCommand, { type: 'take_floor' }>;
/** Un homme plus près que cela entre avec lui, en mètres. */
const TOGETHER = 9;
const REACH = PLAYER.interactDistance;

/** Où l'on se tient pour cette commande, ou null si ce passage n'existe pas là. */
function doorway(state: GameState, c: Take): { tower: TowerDef; at: Vec2 } | null {
  const tower = towerById(CITY, c.towerId), open = sheetOf(state, CITY);
  if (!tower || (open && open.tower !== tower)) return null;
  if (!open) return c.by === 'porte' && c.floor === 0 ? { tower, at: tower.door } : null;
  const { plan, sheet } = open;
  if (c.by === 'porte') return c.floor === null && plan.exit ? { tower, at: plan.exit.at } : null;
  if (c.floor === null || c.floor === sheet.floor || c.floor < 0 || c.floor > tower.floors || !Number.isInteger(c.floor)) return null;
  // L'escalier se monte un étage à la fois.
  if (c.by === 'escalier' && Math.abs(c.floor - sheet.floor) !== 1) return null;
  return { tower, at: plan[c.by === 'ascenseur' ? 'lift' : 'stairs'].at };
}

export function checkFloor(state: GameState, unit: Unit, c: Take): RejectReason | null {
  if (unit.vehicleId !== null) return 'pas_au_calme';
  const way = doorway(state, c);
  if (!way) return 'introuvable';
  if (state.homes.active || state.homes.scoutingId !== null) return 'pas_au_calme';
  return distance(unit.pos, way.at) > REACH ? 'hors_de_portee' : null;
}

export function takeFloor(ctx: SimContext, unit: Unit, c: Take): void {
  const { state, map } = ctx, { homes, mission } = state, tower = towerById(map, c.towerId)!, from = unit.pos;
  const group = mission!.units.filter((u) => u === unit || (isUpstairs(u.pos) || (u.faction === 'equipe' && isActive(u) && u.vehicleId === null && !isUpstairs(unit.pos) && u.order === null && distance(u.pos, from) <= TOGETHER)));
  let at: Vec2;
  if (c.floor === null) {
    delete homes.sheet;
    at = tower.door;
  } else {
    homes.sheet = { towerId: tower.id, floor: c.floor, revision: 0 };
    const { plan } = sheetOf(state, map)!;
    at = c.by === 'porte' ? plan.exit!.at : plan[c.by === 'ascenseur' ? 'lift' : 'stairs'].at;
  }
  // Lui d'abord : les autres se rangent autour.
  for (const u of [unit, ...group.filter((o) => o !== unit)]) place(ctx, u, at);
}
/** Pose quelqu'un au plus près, sans le superposer à un autre. */
function place(ctx: SimContext, u: Unit, at: Vec2): void {
  // Il ne compte pas pour lui-même.
  u.pos = { x: -1e4, z: -1e4 };
  const spot = freeSpot(ctx.state, ctx.map, at, at);
  u.pos = { ...spot };
  u.prevPos = { ...spot };
  u.path = [];
}

/** L'étage n'existe que tant que le personnage y est : fin de sortie, arrestation ou accident, tout se referme et chacun retrouve la rue. */
export function stepSheet(ctx: SimContext): void {
  const { homes, mission } = ctx.state, { sheet } = homes;
  if (!sheet) return;
  const me = playerUnit(ctx.state), tower = towerById(ctx.map, sheet.towerId);
  if (tower && mission?.sortie?.player && !mission.outcome && me && floorOf(me.pos) === sheet.floor) return;
  delete homes.sheet;
  for (const u of mission?.units ?? []) if (isUpstairs(u.pos)) { if (tower) place(ctx, u, tower.door); else delete u.pos.level; }
}

export function floorInteractions(state: GameState, unit: Unit): Interaction[] {
  const found: Interaction[] = [];
  const add = (label: string, at: Vec2, command: Take) => { if (distance(unit.pos, at) <= REACH) found.push({ id: `immeuble:${command.towerId}:${command.by}:${command.floor}`, label, pos: { x: at.x, z: at.z }, command, reason: checkFloor(state, unit, command) }); };
  const open = sheetOf(state, CITY);
  if (!open) {
    for (const t of CITY.towers) add("Entrer dans l'immeuble", t.door, { type: 'take_floor', towerId: t.id, floor: 0, by: 'porte' });
    return found;
  }
  const { tower, plan, sheet: { floor } } = open, towerId = tower.id;
  if (plan.exit) add("Sortir de l'immeuble", plan.exit.at, { type: 'take_floor', towerId, floor: null, by: 'porte' });
  if (floor < tower.floors) add(`Monter à pied : ${floorName(floor + 1)}`, plan.stairs.at, { type: 'take_floor', towerId, floor: floor + 1, by: 'escalier' });
  if (floor > 0) add(`Descendre à pied : ${floorName(floor - 1)}`, plan.stairs.at, { type: 'take_floor', towerId, floor: floor - 1, by: 'escalier' });
  for (let f = tower.floors; f >= 0; f--) if (f !== floor) add(`Ascenseur : ${floorName(f)}`, plan.lift.at, { type: 'take_floor', towerId, floor: f, by: 'ascenseur' });
  for (const { id, home, open: opens } of plan.flats) {
    if (opens || distance(unit.pos, home.doorOutside) > REACH / 2) continue;
    found.push({ id: `immeuble:${id}`, label: 'Personne ne répond', pos: { x: home.doorOutside.x, z: home.doorOutside.z }, command: { type: 'enter_home', homeId: id, way: 'cle' }, reason: 'verrouille' });
  }
  return found;
}
