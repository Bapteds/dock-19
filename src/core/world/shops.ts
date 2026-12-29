/** Racket des commerçants, puis leurs appels à l'aide. */
import { ACTIONS, MISSIONS, TRAFFIC } from '../../data';
import { spend } from '../economy';
import { isOpen } from '../npc';
import { V4_OPEN, canAfford, distance, isActive, noCost, unitById } from '../query';
import type {
  EntityId, GameState, MissionOutcome, MissionState, RejectReason, ShopDef, ShopId, SimContext, Unit, WorldCommand,
} from '../types';
import { CITY } from './city';
import { isFighting, setObjective } from './missions';
import { startAction } from './sortie';
import { hiddenSpot, ownTeam, roomFor, spawnEnemy } from './spawn';
import { isAtPeace } from './spots';
import { gangSquad } from './turf';

type RacketCommand = Extract<WorldCommand, { type: 'racket' }>;

export const shopById = (id: ShopId | null): ShopDef | null => CITY.shops.find((s) => s.id === id) ?? null;
/** V4. Quelqu'un tient la boutique à cette heure. Avant l'ouverture : toujours, comme en V3. */
export const isTrading = (state: GameState, buildingId: string): boolean => !V4_OPEN || isOpen(state, buildingId);
const footTeam = (m: MissionState): Unit[] => ownTeam(m).filter((u) => u.vehicleId === null);
export const isAtShop = (m: MissionState, shop: ShopDef): boolean => footTeam(m).some((u) => distance(u.pos, shop.door) <= ACTIONS.racket.range);
const shopGap = (m: MissionState, shop: ShopDef): number => ownTeam(m).reduce(
  (gap, u) => Math.min(gap, distance(u.pos, shop.door)), Infinity);
const protectionCost = () => ({ ...noCost(), influence: ACTIONS.racket.protectionInfluence });
const reputationAt = (state: GameState, shop: ShopDef) => state.districts[CITY.streets[shop.streetId].districtId].reputation;

// ---------------------------------------------------------------------------
// Négociation
// ---------------------------------------------------------------------------

export function checkRacket(state: GameState, c: RacketCommand): RejectReason | null {
  const { mission } = state;
  if (!mission?.sortie || mission.outcome) return 'mauvaise_phase';
  const shop = shopById(c.shopId);
  if (!shop) return 'introuvable';
  if (!state.unlocks.includes('racket')) return 'verrouille';
  const { status, until } = state.shops[c.shopId];
  if (status === 'protege') return 'inutile';
  if (status === 'refuse' && state.time.now < until) return 'pas_encore_disponible';
  if (!isAtShop(mission, shop)) return 'hors_de_portee';
  if (!isTrading(state, shop.buildingId)) return 'pas_encore_disponible';
  if (mission.kind !== 'sortie' || mission.stage !== 'approche') return 'pas_au_calme';
  if (c.deal === 'protection') {
    // Trop de terreur dans le quartier : il n'y croit pas.
    if (reputationAt(state, shop) < ACTIONS.racket.protectionMinReputation) return 'verrouille';
    if (!canAfford(state, protectionCost())) return 'trop_cher';
  }
  return null;
}

export function startRacket(ctx: SimContext, c: RacketCommand): void {
  const mission = ctx.state.mission!;
  const shop = shopById(c.shopId)!;
  startAction(ctx, mission, 'racket', shop.streetId, shop.door);
  mission.sortie!.shopId = c.shopId;
  mission.memo.marche = c.deal;
  mission.memo.parle = 0;
}

export function stepRacket(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  const shop = shopById(mission.sortie!.shopId);
  // Pendant une fusillade, plus personne ne discute.
  if (!shop || memo.refus || mission.stage !== 'approche' || !isAtShop(mission, shop)) return;
  memo.parle = Number(memo.parle ?? 0) + ctx.dt;
  const { talkTime } = ACTIONS.racket;
  const time = Math.min(talkTime, Math.floor(Number(memo.parle)));
  if (Number(memo.parle) < talkTime - ctx.dt / 2) {
    setObjective(ctx, mission, 'convaincre', time, talkTime, false);
    return;
  }
  const deal = memo.marche === 'protection' ? 'protection' : 'menace';
  const accepted = deal === 'protection' ? spend(ctx, protectionCost())
    : ctx.rng.chance(ACTIONS.racket.threatSuccess + reputationAt(ctx.state, shop) * ACTIONS.racket.threatPerReputation);
  conclude(ctx, mission, shop, deal, accepted);
  if (accepted) setObjective(ctx, mission, 'convaincre', talkTime, talkTime, true);
  else memo.refus = true;
}

function conclude(ctx: SimContext, mission: MissionState, shop: ShopDef, deal: 'menace' | 'protection', accepted: boolean): void {
  const { state, rng } = ctx;
  const s = state.shops[shop.id];
  s.callUntil = null;
  if (accepted) {
    s.status = 'protege';
    s.deal = deal;
    s.nextCallAt = state.time.now + rng.range(...ACTIONS.racket.callInterval);
  } else {
    s.status = 'refuse';
    s.deal = null;
    s.until = state.time.now + ACTIONS.racket.refuseDelay;
    if (state.streets[shop.streetId].owner === 'gang') mission.memo.voyous = shop.id;
  }
  ctx.emit({ type: 'shop_deal', shopId: shop.id, deal, accepted });
}

export function racketOver(mission: MissionState): MissionOutcome | null {
  const shop = shopById(mission.sortie!.shopId);
  return !shop || mission.memo.refus || !isAtShop(mission, shop) ? 'repli' : null;
}

/** Accord rompu : appel ignoré, ou épicerie braquée. */
export function breakDeal(ctx: SimContext, shopId: ShopId): void {
  const s = ctx.state.shops[shopId];
  if (s.status !== 'protege') return;
  Object.assign(s, { status: 'libre', deal: null, callUntil: null });
  ctx.emit({ type: 'shop_lost', shopId });
}

// ---------------------------------------------------------------------------
// Appels
// ---------------------------------------------------------------------------

const raidIds = (mission: MissionState, shopId: ShopId): EntityId[] => {
  const text = mission.memo[`raid_${shopId}`];
  return typeof text === 'string' && text ? text.split(',').map(Number) : [];
};

/** Chaque pas, planque comprise. Mission du menu ou action en cours : le temps des commerçants attend. */
export function stepShops(ctx: SimContext): void {
  const { state } = ctx;
  const { mission } = state;
  const paused = !!mission && (!mission.sortie || mission.sortie.civic !== null || mission.sortie.actionStartedAt !== null);
  let calling = false;
  for (const shop of ctx.map.shops) if (state.shops[shop.id].callUntil !== null) calling = true;
  for (const shop of ctx.map.shops) {
    const s = state.shops[shop.id];
    if (s.status !== 'protege') continue;
    if (paused) {
      s.nextCallAt += ctx.dt;
      if (s.callUntil !== null) s.callUntil += ctx.dt;
      continue;
    }
    const town = mission && !mission.outcome ? mission : null;
    if (s.callUntil === null) {
      // V4. Boutique fermée : personne à menacer, donc personne qui appelle.
      if (!isTrading(state, shop.buildingId)) { s.nextCallAt += ctx.dt; continue; }
      // Un seul appel à la fois : on ne peut pas être partout.
      if (calling || state.time.now < s.nextCallAt) continue;
      // Téléphone. Un accord avec le gang de la rue : personne ne vient menacer la boutique tant qu'il tient.
      if (isAtPeace(state, state.streets[shop.streetId].gang, shop.streetId)) { s.nextCallAt = state.time.now + ctx.dt; continue; }
      s.callUntil = state.time.now + ACTIONS.racket.callDuration;
      calling = true;
      ctx.emit({ type: 'shop_called', shopId: shop.id, until: s.callUntil });
      continue;
    }
    if (town && stepRaid(ctx, town, shop)) {
      s.callUntil = null;
      s.nextCallAt = state.time.now + ctx.rng.range(...ACTIONS.racket.callInterval);
      continue;
    }
    // L'équipe est sur place : il attend la fin de la bagarre.
    const fighting = town && raidIds(town, shop.id).length > 0 && shopGap(town, shop) <= MISSIONS.sortie.actionRange;
    if (state.time.now < s.callUntil) continue;
    if (fighting) s.callUntil = state.time.now + ctx.dt;
    else breakDeal(ctx, shop.id);
  }
}

/** Les hommes du gang attendent devant la porte. Vrai quand ils sont battus. */
function stepRaid(ctx: SimContext, mission: MissionState, shop: ShopDef): boolean {
  const { memo } = mission;
  const key = `raid_${shop.id}`, fallen = `raid_tombe_${shop.id}`;
  const ids = raidIds(mission, shop.id);
  if (!ids.length) {
    if (ctx.state.time.tick % 10 || shopGap(mission, shop) > TRAFFIC.simpleBeyond) return false;
    const men = sendGang(ctx, mission, shop, ACTIONS.racket.raid, 'garde');
    if (men.length) memo[key] = men.join(',');
    return false;
  }
  let standing = 0;
  for (const id of ids) {
    const u = unitById(ctx.state, id);
    if (u && isFighting(u)) standing++;
    else if (u) memo[fallen] = true;
  }
  if (standing) return false;
  const beaten = memo[fallen] === true;
  // Retirés sans combat, l'équipe s'étant éloignée : ils reviendront avec elle.
  delete memo[key];
  delete memo[fallen];
  return beaten;
}

function sendGang(ctx: SimContext, mission: MissionState, shop: ShopDef, count: number, role: 'garde' | 'assaut'): EntityId[] {
  const { gang } = ctx.state.streets[shop.streetId];
  const street = ctx.map.streets[shop.streetId];
  const near = [shop.door, { x: shop.door.x + 3, z: shop.door.z }, { x: shop.door.x - 3, z: shop.door.z }];
  const points = role === 'garde' ? [...near, ...street.reinforcementSpawns] : [...street.reinforcementSpawns, ...street.enemySpawns];
  if (!hiddenSpot(ctx, mission, points)) return [];
  const ids: EntityId[] = [];
  for (const enemy of gangSquad(ctx, gang, Math.max(0, roomFor(ctx, mission, count)), shop.streetId)) {
    const spot = hiddenSpot(ctx, mission, points);
    if (!spot) break;
    ids.push(spawnEnemy(ctx, mission, enemy, role, spot, shop.door, shop.door, shop.streetId, gang).id);
  }
  return ids;
}

/** Après un refus, dans une rue du gang : ses hommes viennent voir qui dérange. */
export function stepThugs(ctx: SimContext, mission: MissionState): void {
  const shop = shopById((mission.memo.voyous ?? null) as ShopId | null);
  if (!shop) return;
  if (shopGap(mission, shop) > MISSIONS.sortie.actionRange) {
    delete mission.memo.voyous;
    return;
  }
  if (isAtPeace(ctx.state, ctx.state.streets[shop.streetId].gang, shop.streetId)) { delete mission.memo.voyous; return; }
  const men = sendGang(ctx, mission, shop, ACTIONS.racket.thugsWhenRefused, 'assaut');
  if (!men.length) return;
  delete mission.memo.voyous;
  const first = unitById(ctx.state, men[0])!;
  ctx.emit({ type: 'reinforcements_arrived', faction: 'gang', count: men.length, pos: { ...first.pos } });
}
