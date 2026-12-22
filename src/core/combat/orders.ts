/** Réception des ordres : contrôle, répartition de l'équipe, chemin. Accepté aussi en pause (dt = 0). */
import { COMBAT, WEAPONS } from '../../data';
import { cellCenter, distance } from '../query';
import { checkVehicleOrder } from '../traffic';
import type {
  CombatCommand, EntityId, MissionState, Order, RejectReason, SimContext, Unit, Vec2,
} from '../types';
import { isWalkable } from '../world';
import { checkCarry, checkHeal, hasKit } from './aid';
import { isTarget } from './attack';
import { dropCarried } from './health';
import { pathTo, pathToExit, pickCell } from './move';
import { findUnit, interruptAct, mem, outOfAmmo } from './state';

const NOBODY: readonly EntityId[] = [];
/** Deux demandes plus proches que ça sont le même ordre répété par l'IA. */
const SAME_POINT = 0.25;

function copy(order: Order): Order {
  switch (order.type) {
    case 'aller':
    case 'couvrir':
    case 'conduire':
      return { ...order, to: { ...order.to } };
    case 'supprimer':
    case 'lancer':
      return { ...order, at: { ...order.at } };
    case 'fuir':
      return { ...order, to: order.to && { ...order.to } };
    default:
      return { ...order };
  }
}

function isSame(u: Unit, order: Order): boolean {
  const cur = u.order;
  if (!cur || cur.type !== order.type) return false;
  const near = (p: Vec2) => Math.hypot(mem(u).reqX - p.x, mem(u).reqZ - p.z) < SAME_POINT;
  switch (order.type) {
    case 'aller':
      return near(order.to) && (cur as typeof order).run === order.run;
    case 'couvrir':
    case 'conduire':
      return near(order.to);
    case 'monter':
      return (cur as typeof order).vehicle === order.vehicle;
    case 'supprimer':
    case 'lancer':
      return near(order.at);
    case 'tirer':
    case 'soigner':
    case 'porter':
      return (cur as typeof order).targetId === order.targetId;
    case 'ramasser':
      return (cur as typeof order).containerId === order.containerId;
    case 'fuir':
      return order.to === null || near(order.to);
    default:
      return true;
  }
}

/** Case libre d'où l'on atteint le conteneur, la plus proche de l'homme. */
function searchPath(ctx: SimContext, m: MissionState, u: Unit, containerId: EntityId, ignore: readonly EntityId[]): Vec2[] | RejectReason {
  const c = m.containers.find((x) => x.id === containerId);
  if (!c) return 'introuvable';
  if (c.opened) return 'inutile';
  const at = cellCenter(c.cell);
  if (distance(u.pos, at) <= COMBAT.interact.range) return [];
  const spots: Vec2[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = { cx: c.cell.cx + dx, cz: c.cell.cz + dz };
      if (isWalkable(ctx.state, ctx.map, cell)) spots.push(cellCenter(cell));
    }
  }
  spots.sort((a, b) => distance(a, u.pos) - distance(b, u.pos));
  const taken = (p: Vec2) => m.units.some((o) => {
    if (o === u || o.life !== 'actif' || ignore.includes(o.id)) return false;
    return distance(o.path.length ? o.path[o.path.length - 1] : o.pos, p) < COMBAT.move.separation;
  });
  for (const p of spots) {
    if (taken(p)) continue;
    const path = pathTo(ctx, u.pos, p);
    if (path) return path;
  }
  return 'introuvable';
}

/** Contrôle puis applique. Rien n'est changé en cas de refus. */
export function assign(
  ctx: SimContext, m: MissionState, u: Unit, order: Order, ignore: readonly EntityId[],
): RejectReason | null {
  if (u.life !== 'actif') return 'homme_indisponible';
  const memo = mem(u);
  if (memo.panic) return 'homme_indisponible';

  // Deux ordres immédiats, qui ne remplacent pas l'ordre en cours.
  if (order.type === 'recharger') {
    if (WEAPONS[u.weapon.id].melee || u.weapon.ammo >= u.weapon.magSize || memo.act === 'recharge') return 'inutile';
    if (u.weapon.reserve <= 0) return 'plus_de_munitions';
    if (memo.act !== null) return 'inutile';
    memo.reload = true;
    return null;
  }
  if (order.type === 'deposer') {
    if (u.carrying === null) return 'inutile';
    dropCarried(ctx, m, u);
    return null;
  }
  if (isSame(u, order)) return null;

  const next = copy(order);
  let path: Vec2[] | null = [];
  let request: Vec2 | null = null;
  let drops = false;
  switch (next.type) {
    case 'aller':
    case 'couvrir': {
      request = next.to;
      const to = pickCell(ctx, m, u, next.to, next.type === 'couvrir', ignore);
      path = to && pathTo(ctx, u.pos, to);
      if (!to || !path) return 'introuvable';
      next.to = to;
      break;
    }
    case 'fuir':
      if (u.faction === 'equipe') path = pathToExit(ctx, m, u, ignore);
      else {
        next.to ??= nearestEdge(ctx, m, u);
        request = next.to;
        path = pathTo(ctx, u.pos, next.to);
      }
      if (!path) return 'introuvable';
      break;
    case 'tirer': {
      const t = findUnit(m, next.targetId);
      if (!t || t.life !== 'actif') return 'introuvable';
      if (!isTarget(u, t)) return 'inutile';
      if (outOfAmmo(u)) return 'plus_de_munitions';
      drops = true;
      break;
    }
    case 'supprimer':
      if (WEAPONS[u.weapon.id].melee) return 'objet_incompatible';
      if (outOfAmmo(u)) return 'plus_de_munitions';
      request = next.at;
      drops = true;
      break;
    case 'lancer':
      if (u.accessory !== 'molotov') return 'objet_incompatible';
      if (u.accessoryUses <= 0) return 'plus_de_munitions';
      request = next.at;
      drops = true;
      break;
    case 'soigner': {
      const reason = checkHeal(u, findUnit(m, next.targetId));
      if (reason) return reason;
      drops = true;
      break;
    }
    case 'porter': {
      const reason = checkCarry(u, findUnit(m, next.targetId));
      if (reason) return reason;
      break;
    }
    case 'ramasser': {
      const found = searchPath(ctx, m, u, next.containerId, ignore);
      if (typeof found === 'string') return found;
      path = found;
      drops = true;
      break;
    }
    case 'monter':
    case 'descendre':
    case 'conduire': {
      // Déroulé dans `src/core/traffic` : ici, on ne fait que ranger l'ordre.
      const reason = checkVehicleOrder(ctx, u, next);
      if (reason) return reason;
      if (next.type === 'conduire') request = next.to;
      break;
    }
    case 'attendre':
      break;
  }

  if (drops && u.carrying !== null) dropCarried(ctx, m, u);
  interruptAct(u);
  u.order = next;
  u.path = path;
  u.targetId = next.type === 'tirer' ? next.targetId : null;
  memo.burst = 0;
  memo.stuck = 0;
  memo.repathAt = 0;
  memo.suppressEnd = 0;
  memo.seenAt = ctx.state.time.now;
  if (request) { memo.reqX = request.x; memo.reqZ = request.z; }
  return null;
}

/** Repli par défaut des ennemis : là où arrivent leurs renforts. */
function nearestEdge(ctx: SimContext, m: MissionState, u: Unit): Vec2 {
  const street = ctx.map.streets[u.ai?.streetId ?? m.streetId];
  const spots = u.faction === 'police' ? street.policeSpawns : street.reinforcementSpawns;
  let best = spots[0] ?? u.pos;
  for (const p of spots) if (distance(p, u.pos) < distance(best, u.pos)) best = p;
  return { x: best.x, z: best.z };
}

export function giveOrder(ctx: SimContext, unitId: EntityId, order: Order): RejectReason | null {
  const m = ctx.state.mission;
  const u = m && findUnit(m, unitId);
  if (!m || !u) return 'introuvable';
  const repeated = isSame(u, order);
  const reason = assign(ctx, m, u, order, NOBODY);
  if (!reason && !repeated) ctx.emit({ type: 'order_given', unitIds: [u.id], order: copy(order), byPlayer: false });
  return reason;
}

/** Point visé par l'ordre, pour servir d'abord les plus proches. */
function focusOf(m: MissionState, order: Order): Vec2 | null {
  switch (order.type) {
    case 'aller':
    case 'couvrir':
      return order.to;
    case 'supprimer':
    case 'lancer':
      return order.at;
    case 'tirer':
    case 'soigner':
    case 'porter':
      return findUnit(m, order.targetId)?.pos ?? null;
    case 'ramasser': {
      const c = m.containers.find((x) => x.id === order.containerId);
      return c ? cellCenter(c.cell) : null;
    }
    default:
      return null;
  }
}

/** Ordres qu'un seul homme exécute, même donnés à toute l'équipe. */
const SOLO: ReadonlySet<Order['type']> = new Set(['soigner', 'porter', 'ramasser', 'lancer']);

export function applyCombatCommand(ctx: SimContext, command: CombatCommand): RejectReason | null {
  const m = ctx.state.mission;
  if (!m) return 'mauvaise_phase';
  const { unitIds } = command;
  const units = m.units.filter((u) => u.faction === 'equipe' && (unitIds === 'equipe' || unitIds.includes(u.id)));
  if (!units.length) return 'introuvable';
  if (command.type === 'set_fire_mode') {
    for (const u of units) u.fireMode = command.mode;
    return null;
  }

  const { order } = command;
  const active = units.filter((u) => u.life === 'actif');
  if (!active.length) return 'homme_indisponible';
  const focus = focusOf(m, order);
  if (focus) active.sort((a, b) => distance(a.pos, focus) - distance(b.pos, focus) || a.id - b.id);
  if (order.type === 'soigner') {
    // Une trousse d'abord ; on ne se soigne soi-même que si personne d'autre ne peut.
    const rank = (u: Unit) => (hasKit(u) ? 0 : 2) + (u.id === order.targetId ? 1 : 0);
    active.sort((a, b) => rank(a) - rank(b));
  }

  const solo = SOLO.has(order.type);
  const done: EntityId[] = [];
  const failed: { id: EntityId; reason: RejectReason }[] = [];
  for (let i = 0; i < active.length; i++) {
    // Ceux qui n'ont pas encore leur case vont bouger : leur place actuelle est libre.
    const waiting = solo ? NOBODY : active.slice(i + 1).map((u) => u.id);
    const reason = assign(ctx, m, active[i], order, waiting);
    if (reason) failed.push({ id: active[i].id, reason });
    else done.push(active[i].id);
    if (solo && !reason) break;
  }
  if (!done.length) return failed[0].reason;
  if (!solo) {
    for (const f of failed) {
      if (f.reason !== 'inutile') ctx.emit({ type: 'order_failed', unitId: f.id, order: copy(order), reason: f.reason });
    }
  }
  ctx.emit({ type: 'order_given', unitIds: done, order: copy(order), byPlayer: true });
  return null;
}
