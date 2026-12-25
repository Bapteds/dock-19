/**
 * Racket suivi (V3) : la somme demandée à chaque passage, la richesse du commerçant, ses recours. Et le commerçant lui-même,
 * devant sa porte, qu'on peut braquer. Propriétaire : dev-monde.
 */
import { ACTIONS, CLOCK, POLICE } from '../../data';
import { addDirty } from '../economy';
import { playerUnit } from '../player/move';
import { distance, isActive, unitById } from '../query';
import type { EventOf, GameState, MissionState, RejectReason, ShakedownCommand, ShopId, SimContext } from '../types';
import { addHeat, callPatrol } from './police';
import { removeUnits } from './population';
import { breakDeal, isTrading, shopById } from './shops';
import { isHidden, roomFor, spawnEnemy } from './spawn';

const { collecte } = ACTIONS;
const WEEK = CLOCK.weekDays * CLOCK.dayLength;
/** Mètres : le commerçant sort quand le personnage approche. */
const SHOW_UP = 45;

/** La somme juste, celle qu'on peut demander chaque semaine sans risque. Seule source : l'interface propose la même. Pure. */
export function fairDues(): number {
  const [min, max] = collecte.amount;
  return Math.round(min + (max - min) * collecte.fairShare);
}

/** Lui prendre cette somme le met en faillite. Seule règle, pour le passage lui-même comme pour ce qu'on en annonce. Pure. */
export const ruins = (wealth: number, amount: number): boolean => Math.max(0, wealth - amount * collecte.wealthPerDollar) <= collecte.ruinAt;
/** Le plus qu'on puisse lui prendre sans le ruiner : ce que prend une équipe prudente, au plus. Pure. */
export function safeDues(state: GameState, shopId: ShopId): number {
  const { wealth } = state.shops[shopId];
  let most = Math.max(0, Math.floor((wealth - collecte.ruinAt) / collecte.wealthPerDollar));
  while (most > 0 && ruins(wealth, most)) most--;
  return most;
}
/** Risque de faillite si l'équipe réussit, toutes les sommes annoncées étant aussi probables. `delay` : d'ici là, ses affaires reprennent. Pure. */
export function ruinRisk(state: GameState, shopId: ShopId, [least, most]: readonly [number, number], delay: number): number {
  const wealth = Math.min(100, state.shops[shopId].wealth + (collecte.wealthPerDay * delay) / CLOCK.dayLength);
  let bad = 0;
  for (let amount = least; amount <= most; amount++) if (amount > 0 && ruins(wealth, amount)) bad++;
  return bad / (most - least + 1);
}

export function checkShakedown(state: GameState, c: ShakedownCommand): RejectReason | null {
  const { mission, time } = state, unit = playerUnit(state), shop = shopById(c.shopId);
  if (!mission?.sortie?.player || mission.outcome || !unit || !isActive(unit)) return 'personnage_indisponible';
  if (!shop) return 'introuvable';
  if (!state.unlocks.includes('racket')) return 'verrouille';
  const s = state.shops[c.shopId];
  if (s.status !== 'protege' || !(Math.floor(c.amount) > 0)) return 'inutile';
  if (time.now < s.nextDueAt) return 'pas_encore_disponible';
  if (unit.vehicleId !== null || distance(unit.pos, shop.door) > ACTIONS.racket.range) return 'hors_de_portee';
  if (!isTrading(state, shop.buildingId)) return 'pas_encore_disponible';
  return mission.kind === 'sortie' && mission.stage === 'approche' ? null : 'pas_au_calme';
}

/** Il paie ce qu'il peut. Demander plus que la somme juste le pousse à chercher de l'aide. */
export function applyShakedown(ctx: SimContext, c: ShakedownCommand): RejectReason | null {
  const { state } = ctx, reason = checkShakedown(state, c);
  if (reason) return reason;
  const asked = Math.floor(c.amount), paid = Math.min(asked, Math.floor(state.shops[c.shopId].wealth / collecte.wealthPerDollar));
  addDirty(ctx, paid, 'coup');
  payDues(ctx, c.shopId, paid, asked);
  return null;
}

/** L'argent est déjà versé. Aussi pour une équipe à distance : payer vaut accord. `asked` : ce que le joueur a exigé ; au-dessus de la somme juste, il cherche de l'aide. */
export function payDues(ctx: SimContext, shopId: ShopId, amount: number, asked = 0): void {
  const { state, rng } = ctx, s = state.shops[shopId];
  // Le joueur est passé avant l'équipe : rien de pris, rien de changé.
  if (amount <= 0) return;
  const ruined = ruins(s.wealth, amount);
  s.wealth = Math.max(0, s.wealth - amount * collecte.wealthPerDollar);
  s.nextDueAt = state.time.now + WEEK;
  if (s.status !== 'protege') {
    Object.assign(s, { status: 'protege', deal: 'menace', callUntil: null, nextCallAt: state.time.now + rng.range(...ACTIONS.racket.callInterval) });
    ctx.emit({ type: 'shop_deal', shopId, deal: 'menace', accepted: true });
  }
  ctx.emit({ type: 'racket_paid', shopId, amount, wealth: s.wealth });
  if (ruined) breakOff(ctx, shopId, 'ruine');
  else if (asked <= fairDues()) return;
  else if (rng.chance(collecte.policeChance)) breakOff(ctx, shopId, 'police');
  else if (rng.chance(collecte.rivalChance)) breakOff(ctx, shopId, 'rival');
}

function breakOff(ctx: SimContext, shopId: ShopId, cause: EventOf<'racket_broken'>['cause']): void {
  const { state } = ctx, { mission } = state, { door } = shopById(shopId)!, unit = playerUnit(state);
  refuse(ctx, shopId, WEEK);
  ctx.emit({ type: 'racket_broken', shopId, cause });
  // Une équipe loin de lui : la plainte compte, mais personne n'arrive sur place.
  const near = !!mission?.sortie && !!unit && distance(unit.pos, door) <= SHOW_UP;
  if (cause === 'police' && near) callPatrol(ctx, mission, door, POLICE.levels[0].arrivalDelay, POLICE.heat.witness);
  else if (cause === 'police') addHeat(ctx, POLICE.heat.witness, 'temoin');
  else if (cause === 'rival' && near) mission.memo.voyous = shopId;
}
/** Plus d'accord, et il ne veut plus rien entendre pendant ce temps. */
function refuse(ctx: SimContext, shopId: ShopId, delay: number): void {
  breakDeal(ctx, shopId);
  Object.assign(ctx.state.shops[shopId], { status: 'refuse', deal: null, callUntil: null, until: ctx.state.time.now + delay });
}

// ---------------------------------------------------------------------------
// À chaque pas
// ---------------------------------------------------------------------------

/** Les affaires reprennent d'elles-mêmes, puis la vie des commerçants autour du personnage. */
export function stepRacketeering(ctx: SimContext): void {
  const { mission, shops, time } = ctx.state;
  for (const shop of ctx.map.shops) {
    const s = shops[shop.id];
    if (s.wealth < 100) s.wealth = Math.min(100, s.wealth + (collecte.wealthPerDay * ctx.dt) / CLOCK.dayLength);
  }
  if (!mission?.sortie?.player || mission.sortie.civic || mission.outcome) return;
  for (const e of ctx.events.slice()) if (e.type === 'demand_met') robbed(ctx, mission, e);
  if (time.tick % 20 === 0) stepClerks(ctx, mission);
}

const clerkKey = (shopId: ShopId) => `commercant_${shopId}`;

/** Le commerçant sort devant sa porte, hors de vue, sauf celui de l'épicerie qui a déjà le sien. */
function stepClerks(ctx: SimContext, mission: MissionState): void {
  const { state, map } = ctx, unit = playerUnit(state);
  if (!unit) return;
  for (const shop of map.shops) {
    const key = clerkKey(shop.id), s = state.shops[shop.id];
    if (!isTrading(state, shop.buildingId)) {
      // V4. Fermé : il rentre, hors de vue, et ressort à l'ouverture.
      const clerk = unitById(state, Number(mission.memo[key] ?? -1));
      if (clerk && isActive(clerk) && clerk.ai?.mode === 'calme' && isHidden(ctx, mission, clerk.pos)) {
        removeUnits(mission, new Set([clerk.id]));
        delete mission.memo[key];
      }
      continue;
    }
    // Une seule fois par sortie : battu ou enfui, il ne revient pas.
    if (shop.id === 'epicerie' || mission.memo[key] !== undefined || (s.status === 'refuse' && state.time.now < s.until)) continue;
    if (distance(unit.pos, shop.door) > SHOW_UP || !isHidden(ctx, mission, shop.door) || roomFor(ctx, mission, 1, false) < 1) continue;
    mission.memo[key] = spawnEnemy(ctx, mission, 'commercant', 'civil', shop.door, null, { x: shop.door.x, z: shop.door.z + 5 }, shop.streetId).id;
  }
}

/** Il a donné sa recette sous la menace : l'argent est versé par `npc`, la boutique ferme un jour. */
function robbed(ctx: SimContext, mission: MissionState, e: EventOf<'demand_met'>): void {
  if (e.what !== 'argent') return;
  const unit = unitById(ctx.state, e.unitId);
  const shop = ctx.map.shops.find((s) => mission.memo[clerkKey(s.id)] === e.unitId
    || (s.id === 'epicerie' && unit?.enemy === 'epicier'));
  if (!shop) return;
  const s = ctx.state.shops[shop.id];
  s.wealth = Math.max(0, s.wealth - e.money * collecte.wealthPerDollar);
  refuse(ctx, shop.id, CLOCK.dayLength);
}
