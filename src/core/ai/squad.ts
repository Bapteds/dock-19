/**
 * Les hommes qui suivent le personnage. Propriétaire : dev-ia. Seul fichier à écrire dans `mission.sortie.squad`.
 * N'agit que par `giveOrder`, et seulement sur l'équipe hors personnage. Un ordre précis donné en pause passe avant.
 */
import { TRAFFIC } from '../../data';
import { giveOrder } from '../combat';
import { distance, isActive, vehicleById } from '../query';
import {
  PLAYER_ID, TICK_DT,
  type GameState, type MissionState, type Order, type RejectReason, type SimContext, type SquadCommand, type Unit, type Vec2,
} from '../types';

// Suivi simple, en attendant l'IA d'équipe de la vague 3. Réglages techniques.
/** Deux pensées par seconde et par homme. */
const THINK = Math.round(0.5 / TICK_DT);
/** Mètres : trop loin de lui, place visée dans son dos, écart entre deux hommes. */
const LOOSE = 4.5, BEHIND = 2.2, APART = 1.5;
/** Au-delà, ils courent. En plein combat, ils tiennent leur place jusqu'à `FIGHT`. */
const HURRY = 7, FIGHT = 12;
/** Une voiture arrêtée plus loin que ça : ils viennent d'abord à pied. */
const BOARD = 25;

/** Un pas, à la fin de `stepAi`. Sans effet hors d'une sortie du personnage. */
export function stepSquad(ctx: SimContext): void {
  const { mission, time } = ctx.state;
  if (!mission?.sortie?.player || mission.outcome) return;
  const boss = mission.units.find((u) => u.manId === PLAYER_ID);
  if (!boss) return;
  if (boss.life === 'a_terre') return rescue(ctx, mission, boss);
  if (!isActive(boss)) return;
  let rank = 0;
  for (const u of mission.units) {
    if (u.faction !== 'equipe' || u === boss || !isActive(u)) continue;
    const place = rank++;
    if ((time.tick + u.id) % THINK === 0 && (u.order === null || isOurs(u))) follow(ctx, mission, boss, u, place);
  }
}

/** Le personnage est à terre : le plus proche de ses hommes, une fois tranquille, va le relever. */
function rescue(ctx: SimContext, m: MissionState, boss: Unit): void {
  const { time } = ctx.state;
  if (time.tick % THINK !== 0 || boss.carriedBy !== null) return;
  const men = m.units.filter((u) => u.faction === 'equipe' && u !== boss && isActive(u));
  if (men.some((u) => u.order?.type === 'soigner' && u.order.targetId === boss.id)) return;
  const free = men.filter((u) => u.vehicleId === null && (u.order === null || isOurs(u)) && time.now >= Number(u.memo.dangerUntil));
  const nearest = free.sort((a, b) => distance(a.pos, boss.pos) - distance(b.pos, boss.pos))[0];
  if (nearest) ask(ctx, nearest, { type: 'soigner', targetId: boss.id });
}

/** Cet ordre vient d'ici, pas du joueur : on peut le remplacer. */
function isOurs(u: Unit): boolean {
  const { memo } = u;
  if (u.order?.type === 'aller') return memo.reqX === memo.suiteX && memo.reqZ === memo.suiteZ;
  return u.order?.type === 'descendre' || (u.order?.type === 'monter' && u.order.vehicle === memo.suiteCar);
}

function follow(ctx: SimContext, m: MissionState, boss: Unit, u: Unit, place: number): void {
  const car = vehicleById(ctx.state, boss.vehicleId);
  // Avec lui dans la voiture, dès qu'il ouvre la portière ; dehors dès qu'il en sort.
  const wanted = car ? car.id : boss.order?.type === 'monter' ? boss.order.vehicle : null;
  if (u.vehicleId !== null) {
    if (u.vehicleId !== boss.vehicleId && wanted === null) ask(ctx, u, { type: 'descendre' });
    return;
  }
  const gap = distance(u.pos, boss.pos);
  if (wanted !== null && gap < BOARD && (!car || Math.abs(car.speed) <= TRAFFIC.drive.exitMaxSpeed)) {
    if (u.order?.type === 'monter' || ask(ctx, u, { type: 'monter', vehicle: wanted })) return;
  }
  const fighting = m.stage === 'action' && (u.targetId !== null || ctx.state.time.now < Number(u.memo.dangerUntil));
  const goal = u.order?.type === 'aller' ? { x: Number(u.memo.suiteX), z: Number(u.memo.suiteZ) } : u.pos;
  if (distance(goal, boss.pos) <= Math.max(fighting ? FIGHT : LOOSE, gap * 0.25)) return;
  ask(ctx, u, { type: 'aller', to: behind(boss, place), run: gap > HURRY || boss.action === 'course' });
}

/** Dans son dos, côte à côte : hors de sa ligne de tir. */
function behind(boss: Unit, place: number): Vec2 {
  const s = Math.sin(boss.heading), c = Math.cos(boss.heading), side = (place % 2 ? -1 : 1) * Math.ceil(place / 2) * APART;
  return { x: boss.pos.x - s * BEHIND + c * side, z: boss.pos.z - c * BEHIND - s * side };
}

function ask(ctx: SimContext, u: Unit, order: Order): boolean {
  if (giveOrder(ctx, u.id, order)) return false;
  if (order.type === 'aller') { u.memo.suiteX = Number(u.memo.reqX); u.memo.suiteZ = Number(u.memo.reqZ); }
  if (order.type === 'monter') u.memo.suiteCar = order.vehicle;
  return true;
}

export function checkSquadCommand(_state: GameState, _command: SquadCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applySquadCommand(ctx: SimContext, command: SquadCommand): RejectReason | null {
  return checkSquadCommand(ctx.state, command);
}
