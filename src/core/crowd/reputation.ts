/** Réputation de chaque quartier, de -100 (terreur) à +100 (respect). */
import { AI, CROWD, ENEMIES, NPC } from '../../data';
import { caseOfBody, isNamed } from '../crime';
import { V4_OPEN, clamp, distance, districtAt, isActive, unitById } from '../query';
import { householdOf } from '../npc/people';
import { homeById, lineOfSight } from '../world';
import type { DistrictId, EntityId, GameEvent, GameState, ReputationCause, SimContext, StreetEventId } from '../types';

/** Événements où l'équipe rend service à quelqu'un du quartier. */
const HELPING: readonly StreetEventId[] = ['recrue', 'agression'];

/** Sans effet hors quartier (null). Borne le résultat à [-100, 100] et émet `reputation_changed` à chaque point entier. */
export function addReputation(ctx: SimContext, districtId: DistrictId | null, delta: number, cause: ReputationCause): void {
  if (districtId === null) return;
  const district = ctx.state.districts[districtId];
  const before = Math.round(district.reputation);
  district.reputation = clamp(district.reputation + delta, -100, 100);
  const after = Math.round(district.reputation);
  if (after !== before) ctx.emit({ type: 'reputation_changed', districtId, reputation: after, delta: after - before, cause });
}
/** Multiplicateur tiré de la réputation : 1 à zéro, `atMax` à +100, `atMin` à -100. */
export function reputationMult(reputation: number, atMin: number, atMax: number): number {
  return reputation >= 0 ? 1 + (atMax - 1) * (reputation / 100) : 1 + (atMin - 1) * (-reputation / 100);
}

/** Le temps passe : rues tenues, puis oubli. Appelé partout, sauf en mission du menu. */
export function stepReputationTime(ctx: SimContext, dt: number): void {
  const { heldPerMinute, driftPerMinute, passiveMax } = CROWD.reputation;
  const minutes = dt / 60;
  for (const { id, streetIds } of ctx.map.districts) {
    const value = ctx.state.districts[id].reputation;
    const held = streetIds.filter((s) => ctx.state.streets[s].owner === 'joueur').length;
    if (held && value < passiveMax) addReputation(ctx, id, Math.min(held * heldPerMinute * minutes, passiveMax - value), 'rue_tenue');
    else if (value) addReputation(ctx, id, -Math.sign(value) * Math.min(Math.abs(value), driftPerMinute * minutes), 'temps');
  }
}

const isBlamed = (state: GameState, bodyId: EntityId): boolean => {
  const file = caseOfBody(state, bodyId);
  return file !== null && isNamed(file);
};

/** Quelqu'un d'autre que la victime vient de voir l'équipe agir : note de `crime/sight.ts`, à la seconde près. */
const wasSeen = ({ crime, time }: GameState, victimId: EntityId): boolean => Object.entries(crime.memo)
  .some(([key, at]) => key.startsWith('temoin_') && key !== `temoin_${victimId}` && time.now - Number(at) <= 1);

/** Ce que l'équipe vient de faire. `combat` et `traffic` passent avant la foule ; `world` et `city`, au pas d'avant. */
export function readDeeds(ctx: SimContext): void {
  const { state, map } = ctx;
  const { reputation } = CROWD;
  const { memo } = state.crowd;
  const isTeam = (id: EntityId | null) => unitById(state, id)?.faction === 'equipe';
  /** Une victime compte une fois blessée, une fois morte. */
  const once = (key: string) => { if (memo[key] === true) return false; memo[key] = true; return true; };
  // V4, en ville : le quartier ne lui reproche que ce qu'on l'a vu faire. `crime` note qui a vu, au même pas mais après nous.
  const strict = V4_OPEN && state.mission?.sortie?.player === true;
  if (strict) for (const e of ctx.lastEvents) {
    if (e.type === 'unit_hit' && e.faction === 'civil' && isTeam(e.attackerId) && !state.player.masked) {
      const seen = wasSeen(state, e.unitId), victim = unitById(state, e.unitId), by = unitById(state, e.attackerId);
      if (seen) memo[`vu_${e.unitId}`] = true;
      // Encore debout, la victime peut dire elle-même qui l'a frappée.
      const tells = seen || (victim !== null && by !== null && isActive(victim) && distance(victim.pos, by.pos) <= AI.sightRange && lineOfSight(state, map, victim.pos, by.pos));
      if (tells && once(`blesse_${e.unitId}`)) addReputation(ctx, districtAt(map, e.pos), reputation.civilianHurt, 'civil_blesse');
    } else if (e.type === 'unit_died' && e.faction === 'civil' && e.killerFaction === 'equipe' && memo[`vu_${e.unitId}`] === true && once(`mort_${e.unitId}`)) {
      addReputation(ctx, districtAt(map, e.pos), reputation.civilianKilled, 'civil_blesse');
    }
  }
  for (const e of ctx.events) {
    switch (e.type) {
      case 'unit_hit':
        if (!strict && e.faction === 'civil' && isTeam(e.attackerId) && once(`blesse_${e.unitId}`)) addReputation(ctx, districtAt(map, e.pos), reputation.civilianHurt, 'civil_blesse');
        break;
      case 'unit_died':
        if (!strict && e.faction === 'civil' && e.killerFaction === 'equipe' && once(`mort_${e.unitId}`)) addReputation(ctx, districtAt(map, e.pos), reputation.civilianKilled, 'civil_blesse');
        break;
      case 'unit_down': {
        const enemy = unitById(state, e.unitId)?.enemy;
        if (enemy && ENEMIES[enemy].boss && isTeam(e.killerId)) addReputation(ctx, districtAt(map, e.pos), reputation.bossBeaten, 'chef');
        break;
      }
      case 'vehicle_boarded':
        if (e.stolen && e.seen && isTeam(e.unitId) && !(strict && state.player.masked)) addReputation(ctx, districtAt(map, e.pos), reputation.carStolenSeen, 'vol');
        break;
      case 'body_found':
        // Personne ne sait que c'est lui : le quartier ne lui reproche rien tant que l'enquête ne l'a pas nommé.
        if (e.byPlayer && (!V4_OPEN || isBlamed(state, e.bodyId))) addReputation(ctx, districtAt(map, e.pos), NPC.bodies.reputation, 'corps');
        break;
      default:
    }
  }
  for (const e of ctx.lastEvents) readTown(ctx, e);
}
function readTown(ctx: SimContext, e: GameEvent): void {
  const { map } = ctx;
  const { reputation } = CROWD;
  switch (e.type) {
    case 'shop_deal': {
      const id = shopDistrict(ctx, e.shopId);
      if (!id) break;
      if (e.deal === 'menace') addReputation(ctx, id, reputation.racketThreat, 'racket');
      else if (e.accepted) addReputation(ctx, id, reputation.racketProtection, 'racket');
      break;
    }
    case 'shop_lost': {
      const id = shopDistrict(ctx, e.shopId);
      if (id) addReputation(ctx, id, reputation.shopIgnored, 'racket');
      break;
    }
    case 'home_left': {
      // Un cambriolage dont quelqu'un a vu l'auteur se raconte comme un vol de voiture en pleine rue.
      const home = homeById(map, e.homeId);
      const seen = householdOf(ctx.state, e.homeId).some((r) => ctx.state.npc.grudges.some((g) => g.residentId === r.id && g.sawFace && g.at === ctx.state.time.now));
      if (home && e.taken > 0 && seen) addReputation(ctx, map.buildings.find((b) => b.id === (home.towerId ?? home.id))?.districtId ?? null, reputation.burglarySeen, 'cambriolage');
      break;
    }
    case 'street_event_ended':
      if (e.success && HELPING.includes(e.kind)) addReputation(ctx, map.streets[e.streetId].districtId, reputation.eventHelped, 'aide');
      break;
    case 'street_defended':
      addReputation(ctx, map.streets[e.streetId].districtId, reputation.streetDefended, 'defense');
      break;
    default:
  }
}
function shopDistrict(ctx: SimContext, shopId: string): DistrictId | null {
  const shop = ctx.map.shops.find((s) => s.id === shopId);
  return shop ? ctx.map.streets[shop.streetId].districtId : null;
}

/**
 * Appel d'un commerçant auquel on a répondu : `callUntil` s'efface alors que l'accord tient. Aucun événement ne le dit,
 * d'où la note gardée d'un pas à l'autre.
 */
export function watchShops(ctx: SimContext): void {
  const { memo } = ctx.state.crowd;
  for (const { id } of ctx.map.shops) {
    const shop = ctx.state.shops[id], key = `appel_${id}`;
    if (shop.callUntil !== null) memo[key] = shop.callUntil;
    else if (memo[key] !== undefined) {
      const until = Number(memo[key]);
      delete memo[key];
      const district = shopDistrict(ctx, id);
      if (district && shop.status === 'protege' && ctx.state.time.now <= until + 1) addReputation(ctx, district, CROWD.reputation.shopHelped, 'aide');
    }
  }
}
