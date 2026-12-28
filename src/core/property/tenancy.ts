/**
 * V4. Les 6 commandes du squat, du bail et de l'agence, et leur pas. Propriétaire : dev-immobilier. Appelé seulement si `V4_OPEN`.
 * Écrit `PropertyState.squat`, `rentShare`, `Tenant.owed`, `Tenant.role` et `estate.agency`. Règles : `squat.ts`, `lease.ts`.
 * Travaux du squat et occupants se paient avec n'importe quel argent ; ce qui touche un bien acheté, en argent propre.
 */
import { ESTATE } from '../../data';
import { payFrom } from '../economy';
import { gain } from '../economy/resources';
import { isFullyKnown } from '../nav';
import { revealDistrict } from '../nav/known';
import { clamp, noCost } from '../query';
import {
  DISTRICT_IDS, type GameState, type PropertyDef, type PropertyState, type RejectReason, type SimContext, type TenancyCommand,
  type Tenant, type TenantRole,
} from '../types';
import { awayFrom, short } from './commands';
import {
  TENANCY, cash, checkAgency, districtOfProperty, ownedCount, rentMood, spread, stepAgency, stepRole,
} from './lease';
import { isFrozen, propertyDef, propertyPrices } from './places';
import { isCrowded, nextWorks, squatOf } from './squat';

export { agencyCommission, tenantAllies } from './lease';

/** Une fois par seconde suffit, comme les plaintes. */
const SLOW = 20;

/** Le prochain loyer est déjà repoussé ou offert. */
const isPostponed = (state: GameState, s: PropertyState): boolean => s.nextRentAt - state.time.now > ESTATE.rentInterval;
const roundShare = (share: number): number => Math.round(Math.round(share / TENANCY.shareStep) * TENANCY.shareStep * 100) / 100;

export function checkTenancyCommand(state: GameState, c: TenancyCommand): RejectReason | null {
  if (c.type === 'set_agency') return checkSetAgency(state, c.active);
  const def = propertyDef(c.propertyId), s = state.estate.list[c.propertyId];
  if (!def || !s) return 'introuvable';
  switch (c.type) {
    case 'squat_works':
    case 'squat_power':
    case 'squat_occupants':
      return s.tenure === 'squat' ? checkSquat(state, def, s, c) : 'introuvable';
    default:
  }
  if (s.tenure !== 'achete' || s.use !== 'location') return 'introuvable';
  if (isFrozen(state, def.id)) return 'bien_gele';
  if (c.type === 'set_rent') {
    const [low, high] = ESTATE.lease.share, share = roundShare(c.share);
    if (!(share >= low && share <= high)) return 'conditions_non_remplies';
    return share === s.rentShare ? 'inutile' : null;
  }
  return s.tenant ? checkService(state, s, s.tenant, c.service) : 'introuvable';
}

function checkSetAgency(state: GameState, active: boolean): RejectReason | null {
  if (state.estate.agency.active === active) return 'inutile';
  if (!active) return null;
  if (!state.unlocks.includes('agence')) return 'verrouille';
  return ownedCount(state) >= ESTATE.agency.minProperties ? null : 'conditions_non_remplies';
}

type SquatCommand = Extract<TenancyCommand, { type: 'squat_works' | 'squat_power' | 'squat_occupants' }>;
function checkSquat(state: GameState, def: PropertyDef, s: PropertyState, c: SquatCommand): RejectReason | null {
  const q = squatOf(s), far = awayFrom(state, def);
  if (c.type === 'squat_occupants') {
    if (!isCrowded(s)) return q.kept && c.answer === 'expulser' ? far : 'inutile';
    return far ?? (c.answer === 'negocier' ? short(state, ESTATE.squat.occupants.negotiate, 'libre') : null);
  }
  if (c.type === 'squat_power') return q.power ? 'inutile' : far;
  const works = nextWorks(s);
  if (!works) return 'niveau_max';
  if (q.worksUntil > 0) return 'deja_fait';
  if (isCrowded(s)) return 'bien_occupe';
  if (works.needsPower) return 'conditions_non_remplies';
  return far ?? short(state, works.cost, 'libre');
}

function checkService(state: GameState, s: PropertyState, tenant: Tenant, service: keyof typeof ESTATE.lease.services): RejectReason | null {
  switch (service) {
    case 'delai':
      if (tenant.owed <= 0) return 'inutile';
      return isPostponed(state, s) ? 'deja_fait' : null;
    case 'cadeau':
      // Un mois effacé s'il en doit, sinon le prochain offert, un seul d'avance.
      return tenant.owed <= 0 && isPostponed(state, s) ? 'deja_fait' : null;
    case 'demande':
      return tenant.role && tenant.mood >= TENANCY.ask.mood ? null : 'relation_insuffisante';
    case 'reparation':
      // Un loyer trop cher ne se rattrape pas par des travaux. Tout va bien chez lui : rien à réparer. Sans quoi on achèterait services et réputation en boucle.
      if (s.rentShare > 1) return 'conditions_non_remplies';
      return tenant.mood >= TENANCY.repairUnder ? 'inutile' : short(state, ESTATE.lease.services.reparation.cost, 'propre');
  }
}

export function applyTenancyCommand(ctx: SimContext, c: TenancyCommand): RejectReason | null {
  const { state } = ctx, reason = checkTenancyCommand(state, c);
  if (reason) return reason;
  if (c.type === 'set_agency') {
    state.estate.agency = { active: c.active, since: state.time.now };
    ctx.emit({ type: 'agency_changed', active: c.active });
    return null;
  }
  const def = propertyDef(c.propertyId)!, s = state.estate.list[c.propertyId];
  switch (c.type) {
    case 'squat_works':
    case 'squat_power':
    case 'squat_occupants':
      return applySquat(ctx, def, s, c);
    case 'set_rent': {
      const share = roundShare(c.share), { tenant } = s;
      // Une hausse se paie tout de suite en humeur : la remonter juste avant l'échéance ne rapporte rien.
      if (tenant && share > s.rentShare) {
        const drop = (rentMood(tenant, share) - rentMood(tenant, s.rentShare)) * TENANCY.raiseMood;
        tenant.mood = clamp(tenant.mood + drop, 0, 100);
      }
      s.rentShare = share;
      return null;
    }
    case 'tenant_service': {
      const { cost, mood } = ESTATE.lease.services[c.service], tenant = s.tenant!;
      if (cost && !payFrom(ctx, cash(cost), 'propre', 'immobilier')) return 'argent_propre';
      if (c.service === 'demande') askFavor(ctx, def, tenant.role!);
      else {
        if (c.service === 'delai') s.nextRentAt += ESTATE.rentInterval * TENANCY.delay;
        if (c.service === 'cadeau') {
          if (tenant.owed > 0) tenant.owed = Math.max(0, tenant.owed - propertyPrices(state, def.id)!.rent);
          else s.nextRentAt += ESTATE.rentInterval;
        }
        const { serviceReputation, factWeight } = TENANCY;
        spread(ctx, def, c.service === 'cadeau' ? 'cadeau' : 'aide', c.service === 'cadeau' ? factWeight.cadeau : factWeight.service, serviceReputation[c.service]);
      }
      tenant.mood = clamp(tenant.mood + mood, 0, 100);
      return null;
    }
  }
}

/** Ce qu'un locataire dans la confidence fait pour lui. */
function askFavor(ctx: SimContext, def: PropertyDef, role: TenantRole): void {
  const { state } = ctx, { ask, factWeight } = TENANCY;
  switch (role) {
    case 'informateur': {
      // Un quartier mal connu, le sien d'abord. Sinon, il fait courir une bonne histoire.
      const own = districtOfProperty(ctx, def), unknown = [own, ...DISTRICT_IDS].find((id): id is string => id !== null && !isFullyKnown(state, id));
      if (unknown) return revealDistrict(ctx, unknown);
      break;
    }
    case 'recrue':
      return gain(ctx, { ...noCost(), materials: ask.materials }, 'loyer');
    case 'temoin':
      // Il se porte garant : les autres locataires ont moins à raconter.
      for (const { tenant } of Object.values(state.estate.list)) if (tenant) tenant.noticed = Math.max(0, tenant.noticed + ask.noticed);
  }
  spread(ctx, def, 'aide', factWeight.service, ask.reputation[role]);
}

function applySquat(ctx: SimContext, def: PropertyDef, s: PropertyState, c: SquatCommand): RejectReason | null {
  const { state } = ctx, { occupants, powerEviction } = ESTATE.squat, q = (s.squat ??= squatOf(s));
  const changed = (what: 'travaux' | 'courant' | 'occupants') => { ctx.emit({ type: 'squat_changed', propertyId: def.id, stage: q.stage, what }); return null; };
  switch (c.type) {
    case 'squat_works': {
      const { cost, time } = nextWorks(s)!;
      if (!payFrom(ctx, cash(cost), 'libre', 'immobilier')) return 'trop_cher';
      q.worksUntil = state.time.now + time;
      return changed('travaux');
    }
    case 'squat_power':
      q.power = true;
      s.eviction += powerEviction;
      return changed('courant');
    case 'squat_occupants': {
      const weight = TENANCY.factWeight.occupants;
      if (c.answer === 'negocier') {
        if (!payFrom(ctx, cash(occupants.negotiate), 'libre', 'immobilier')) return 'trop_cher';
      } else if (c.answer === 'expulser') spread(ctx, def, 'menace', weight, occupants.expelReputation);
      else spread(ctx, def, 'aide', weight, 0);
      q.kept = c.answer === 'garder';
      if (!q.kept) q.occupants = 0;
      return changed('occupants');
    }
  }
}

/** Fin des travaux, à chaque pas. Rôles et agence, une fois par seconde. */
export function stepTenancy(ctx: SimContext): void {
  const { state } = ctx, slow = state.time.tick % SLOW === 0;
  if (slow) checkAgency(ctx);
  for (const def of ctx.map.properties) {
    const s = state.estate.list[def.id];
    if (s?.tenure === 'squat') stepWorks(ctx, def, s);
    else if (slow && s?.tenure === 'achete' && s.use === 'location' && !isFrozen(state, def.id)) {
      stepAgency(ctx, def, s);
      if (s.tenant) stepRole(ctx, def, s.tenant);
    }
  }
}
function stepWorks(ctx: SimContext, def: PropertyDef, s: PropertyState): void {
  const q = s.squat;
  if (!q || q.worksUntil <= 0 || ctx.state.time.now < q.worksUntil) return;
  q.stage = nextWorks(s)?.stage ?? q.stage;
  q.worksUntil = 0;
  ctx.emit({ type: 'squat_changed', propertyId: def.id, stage: q.stage, what: 'fini' });
}
