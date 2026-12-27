/**
 * V4. Le bail : loyer demandé, impayés, rôles, bouche-à-oreille, agence. Appelé seulement si `V4_OPEN`.
 * Chaque profil se règle dans `estate.json` : `tenants`, `lease` et `tenancy.kinds`.
 */
import estate from '../../data/estate.json';
import { ESTATE } from '../../data';
import { addReputation } from '../crowd';
import { canPay, payFrom } from '../economy';
import { gain } from '../economy/resources';
import { tell } from '../npc';
import { V4_OPEN, clamp, noCost } from '../query';
import type {
  Cost, DistrictId, FactKind, GameState, PropertyDef, PropertyState, SimContext, Tenant, TenantRole,
} from '../types';
import { isFrozen, propertyPrices } from './places';

export const TENANCY = estate.tenancy;
export const cash = (money: number): Cost => ({ ...noCost(), money });
export const districtOfProperty = (ctx: SimContext, def: PropertyDef): DistrictId | null => ctx.map.buildings.find((b) => b.id === def.buildingId)?.districtId ?? null;

/** Le voisinage l'apprend. Un locataire n'est pas un des habitants suivis : on parle du lieu, pas de lui. */
export function spread(ctx: SimContext, def: PropertyDef, kind: FactKind, weight: number, reputation: number): void {
  tell(ctx, { kind, personIds: [], pos: { ...def.door }, weight, aboutPlayer: true, subjectId: null, caseId: null });
  if (reputation) addReputation(ctx, districtOfProperty(ctx, def), reputation, 'locataire');
}

// --- Loyer --------------------------------------------------------------------------------------

/** Humeur par jour due au loyer demandé : rien au loyer normal, moins au-dessus, plus en dessous. */
export const rentMood = (tenant: Tenant, share: number): number =>
  ESTATE.lease.moodPerShare * (share - 1) * TENANCY.kinds[tenant.kind].rentSense;

/** Chance de ne pas payer ce loyer-ci. Pure. */
export function unpaidChance(state: GameState, s: PropertyState, tenant: Tenant): number {
  const { perShare, perMood, mult: [low, high] } = TENANCY.unpaid;
  const mult = clamp((1 + perShare * (s.rentShare - 1)) * (1 + perMood * (ESTATE.tenant.startMood - tenant.mood)), low, high);
  return ESTATE.lease.unpaidPerDay[tenant.kind] * mult * (agencyActive(state) ? ESTATE.agency.unpaidMult : 1);
}
/** Temps d'attente d'un candidat : plus long si le loyer est cher, plus court avec l'agence. */
export function vacancyMult(state: GameState, s: PropertyState): number {
  if (!V4_OPEN) return 1;
  const { perShare, min } = TENANCY.vacancy;
  return Math.max(min, 1 + perShare * (s.rentShare - 1)) * (agencyActive(state) ? ESTATE.agency.vacancyMult : 1);
}

/** Le loyer tombe : payé avec un retard s'il y en a, en matériel, ou pas du tout. Vrai s'il doit trop et s'en va. */
export function collectRent(ctx: SimContext, def: PropertyDef, s: PropertyState, tenant: Tenant): boolean {
  const { state, rng } = ctx, rent = propertyPrices(state, def.id)!.rent, { barter, gossip } = TENANCY.kinds[tenant.kind];
  if (rng.chance(unpaidChance(state, s, tenant))) {
    if (barter) {
      // Il s'arrange : du matériel au lieu de l'argent, et rien en retard.
      gain(ctx, { ...noCost(), materials: Math.round(rent * barter) }, 'loyer');
    } else {
      tenant.owed += rent;
      ctx.emit({ type: 'rent_missed', propertyId: def.id, amount: rent });
      if (tenant.owed >= ESTATE.lease.owedMax * Math.max(rent, rent / s.rentShare)) return true;
    }
  } else {
    // Un loyer de retard à la fois.
    const late = Math.min(tenant.owed, rent), amount = rent + late;
    tenant.owed -= late;
    gain(ctx, cash(amount), 'loyer');
    ctx.emit({ type: 'rent_paid', propertyId: def.id, amount });
    const fee = Math.round(amount * agencyCommission(state));
    if (fee) payFrom(ctx, cash(fee), 'propre', 'agence');
  }
  if (gossip) {
    const { badUnder, goodFrom, weight } = TENANCY.gossip;
    if (tenant.mood < badUnder) spread(ctx, def, 'suspect', weight, -gossip);
    else if (tenant.mood >= goodFrom) spread(ctx, def, 'aide', weight, gossip);
  }
  return false;
}

/** Content depuis assez longtemps : il entre dans la confidence. Dans un pas, pour que les autres modules le voient. */
export function stepRole(ctx: SimContext, def: PropertyDef, tenant: Tenant): void {
  const { roles, roleMood } = ESTATE.lease, role = roles[tenant.kind];
  if (!role || tenant.role || tenant.mood < roleMood || ctx.state.time.now - tenant.since < TENANCY.roleAfter) return;
  tenant.role = role;
  ctx.emit({ type: 'tenant_role', propertyId: def.id, role });
}
/** Biens dont le locataire tient ce rôle. Pure. Pour `crime`, `justice` et l'interface. */
export function tenantAllies(state: GameState, role: TenantRole): string[] {
  return Object.keys(state.estate.list).filter((id) => state.estate.list[id].tenant?.role === role && !isFrozen(state, id));
}

// --- Agence -------------------------------------------------------------------------------------

export const ownedCount = (state: GameState): number => Object.values(state.estate.list).filter((s) => s.tenure === 'achete').length;
export const agencyActive = (state: GameState): boolean => V4_OPEN && state.estate.agency.active;
/** Part des loyers prise par l'agence, 0 sans agence. Pour `economy` et l'interface. */
export const agencyCommission = (state: GameState): number => (agencyActive(state) ? ESTATE.agency.commission : 0);

/** L'agence paie les travaux d'une plainte sur l'argent propre. Faux s'il n'y en a pas assez : au joueur de voir. */
export function agencySettles(ctx: SimContext, propertyId: string, tenant: Tenant): boolean {
  if (!agencyActive(ctx.state)) return false;
  if (!payFrom(ctx, cash(propertyPrices(ctx.state, propertyId)!.complaint), 'propre', 'immobilier')) return false;
  tenant.complaintUntil = null;
  tenant.mood = Math.min(100, tenant.mood + ESTATE.tenant.answeredMood);
  return true;
}
/** Il emménage. */
export function moveIn(ctx: SimContext, propertyId: string, s: PropertyState): void {
  const { now } = ctx.state.time;
  s.tenant = { ...s.candidate!, since: now };
  s.candidate = null;
  s.nextRentAt = now + ESTATE.rentInterval;
  ctx.emit({ type: 'tenant_event', propertyId, what: 'arrive' });
}
/** Candidats, plaintes en attente, locataires mécontents. Une fois par seconde. */
export function stepAgency(ctx: SimContext, def: PropertyDef, s: PropertyState): void {
  if (!agencyActive(ctx.state)) return;
  const { tenant, candidate } = s, { refuses, careAt } = ESTATE.agency;
  if (!tenant) {
    if (!candidate) return;
    if (refuses.includes(candidate.kind)) s.candidate = null;
    else moveIn(ctx, def.id, s);
    return;
  }
  if (tenant.complaintUntil !== null) agencySettles(ctx, def.id, tenant);
  const { cost, mood } = ESTATE.lease.services.reparation;
  // Un loyer trop cher ne se répare pas.
  if (tenant.mood < careAt && s.rentShare <= 1 && canPay(ctx.state, cash(cost), 'propre')) {
    payFrom(ctx, cash(cost), 'propre', 'immobilier');
    tenant.mood = Math.min(100, tenant.mood + mood);
  }
}
/** Il ne lui reste plus assez de biens : le contrat s'arrête. */
export function checkAgency(ctx: SimContext): void {
  const { agency } = ctx.state.estate;
  if (!agency.active || ownedCount(ctx.state) >= ESTATE.agency.minProperties) return;
  agency.active = false;
  agency.since = ctx.state.time.now;
  ctx.emit({ type: 'agency_changed', active: false });
}
