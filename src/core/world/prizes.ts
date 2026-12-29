/**
 * Le butin des gros coups : ce qui tient va dans le sac, la pièce rare d'abord, le reste attend dans son contenant ou part dans la camionnette.
 * Propriétaire : dev-monde. Rien ne se perd sans que le joueur le sache.
 *
 * `mission.memo` : `reste_<contenant>` (ce qu'il a laissé dedans), `gain_coup` (argent du coup en cours, versé et affiché à sa fin).
 * `vehicle.memo.butin` : ce qui est chargé dedans. Les objets y sont écrits en JSON.
 */
import { ACTIONS, GOODS, LOOT } from '../../data';
import { failOrder } from '../combat/state';
import { addGood, bagRoom } from '../player/bag';
import { cellCenter, distance, isActive } from '../query';
import type { Good, LootContainer, LootDrop, Memo, MissionState, SimContext, Unit, Vec2, Vehicle } from '../types';

const { vanRange } = ACTIONS.train_fret;
const read = (memo: Memo, key: string): Good[] => (typeof memo[key] === 'string' ? JSON.parse(memo[key] as string) as Good[] : []);
const restOf = ({ id }: LootContainer): string => `reste_${id}`;
/** Vidé, ou ouvert avec quelque chose encore dedans. */
export const isEmptied = ({ memo }: MissionState, box: LootContainer): boolean => box.opened || memo[restOf(box)] !== undefined;
/** Ce que transporte un véhicule de l'équipe. Pour l'interface et le son aussi. */
export const cargoOf = (v: Vehicle): Good[] => read(v.memo, 'butin');

/** La camionnette de l'équipe, à l'arrêt tout près. */
export function vanNear({ state }: SimContext, at: Vec2): Vehicle | null {
  const vans = state.traffic.vehicles.filter((v) => v.model === ACTIONS.livraison.vehicle && v.role === 'equipe' && Math.abs(v.speed) < 0.5 && !v.pos.level && v.mode !== 'epave' && distance(v.pos, at) <= vanRange);
  return vans.sort((a, b) => distance(a.pos, at) - distance(b.pos, at))[0] ?? null;
}
/** Le coffre reçoit tout, sauf l'argent. Matériaux et armes passent dans `mission.loot` quand l'équipe monte (`vehicle_boarded`). */
export function loadVan(ctx: SimContext, van: Vehicle, goods: readonly Good[], loot: LootDrop, pos: Vec2): void {
  van.trunk.materials += loot.materials;
  van.trunk.items.push(...loot.items);
  if (!goods.length) return;
  van.memo.butin = JSON.stringify([...cargoOf(van), ...goods]);
  for (const good of goods) ctx.emit({ type: 'good_taken', good: { ...good }, pos });
}
/** Rangée à la planque ou devant un relais : tout va dans la cachette, comme le sac. */
export function unloadVan(ctx: SimContext, v: Vehicle): void {
  ctx.state.finance.goods.push(...cargoOf(v));
  delete v.memo.butin;
}

/** Dans le sac ce qui tient, la pièce rare d'abord. Le reste ne bouge pas : le contenant se rouvre, et il le sait. */
export function pocketGoods(ctx: SimContext, mission: MissionState, box: LootContainer, goods: readonly Good[], unit: Unit | null): void {
  const { memo } = mission, key = restOf(box), pos = cellCenter(box.cell), first = (g: Good) => (g.kind === 'oeuvre_rare' ? 0 : 1);
  const left = [...goods].sort((a, b) => first(a) - first(b)).filter((good) => {
    if (!addGood(ctx, good)) return true;
    ctx.emit({ type: 'good_taken', good: { ...good }, pos });
    return false;
  });
  if (!left.length) { delete memo[key]; return; }
  memo[key] = JSON.stringify(left);
  // Rien à refouiller : il n'y a plus qu'à ramasser.
  Object.assign(box, { opened: false, progress: 0, openTime: LOOT.sources.corps.openTime });
  if (unit) ctx.emit({ type: 'order_failed', unitId: unit.id, order: { type: 'ramasser', containerId: box.id }, reason: 'sac_plein' });
}
/** Il reprend ce qu'il avait laissé. Faux si ce contenant n'a pas encore été ouvert. */
export function takeRest(ctx: SimContext, mission: MissionState, box: LootContainer, unit: Unit | null): boolean {
  const goods = read(mission.memo, restOf(box));
  if (!goods.length) return false;
  box.opened = true;
  pocketGoods(ctx, mission, box, goods, unit);
  return true;
}
/** Toujours pas de place pour ce qui reste : il ne se penche même pas. */
export function refuseFull(ctx: SimContext, mission: MissionState, box: LootContainer): boolean {
  const goods = read(mission.memo, restOf(box)), room = bagRoom(ctx.state);
  if (!goods.length || goods.some((g) => GOODS[g.kind].size <= room)) return false;
  box.progress = 0;
  for (const u of mission.units) if (isActive(u) && u.order?.type === 'ramasser' && u.order.containerId === box.id) failOrder(ctx, u, 'sac_plein');
  return true;
}

/** L'argent du coup attend sa fin : `economy.settleActions` le verse une fois, avec le montant que montre le bilan. */
export const holdGain = ({ memo }: MissionState, money: number): void => { memo.gain_coup = Number(memo.gain_coup ?? 0) + money; };
export function takeGain({ memo }: MissionState): number {
  const money = Number(memo.gain_coup ?? 0);
  delete memo.gain_coup;
  return money;
}
/** La sortie finit avec le coup : dans ses poches tout de suite, où le retour, l'hôpital et la police le comptent. */
export const dropGain = (mission: MissionState): void => { mission.loot.money += takeGain(mission); };
