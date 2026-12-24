/** Le temps qui passe : loyers, locataires, squat, offres du concessionnaire. Aucun tirage tant que rien n'est à lui. */
import { CLOCK, ESTATE, MEN, VEHICLES } from '../../data';
import { gain } from '../economy/resources';
import { V4_OPEN, noCost } from '../query';
import { TENANT_KINDS, type GameState, type PropertyDef, type PropertyState, type SimContext, type Tenant, type TenantKind } from '../types';
import { agencySettles, collectRent, rentMood, vacancyMult } from './lease';
import { isFrozen, propertyPrices } from './places';
import { evictionPerDay } from './squat';

const T = ESTATE.tenant;
/** Une plainte se tire une fois par seconde. */
const ROLL = 20;

/** Bien sans propriétaire. */
export const emptied = (): PropertyState => ({
  tenure: 'aucune', use: null, level: 0, since: 0, paid: 0, tenant: null, candidate: null, nextRentAt: 0, eviction: 0,
  squat: null, rentShare: 1,
});
/** Plus de locataire. Loué : `nextRentAt` devient l'heure du prochain candidat. */
export function letOut(state: GameState, s: PropertyState): void {
  s.tenant = null;
  s.candidate = null;
  s.nextRentAt = s.use === 'location' ? state.time.now + T.searchTime * vacancyMult(state, s) : 0;
}

export function stepEstate(ctx: SimContext): void {
  stepOffers(ctx);
  for (const def of ctx.map.properties) {
    const s = ctx.state.estate.list[def.id];
    if (s?.tenure === 'squat') stepSquat(ctx, def, s);
    else if (s?.tenure === 'achete' && s.use === 'location') stepLet(ctx, def, s);
  }
}

/** De nouvelles voitures chaque jour, une fois le concessionnaire ouvert. */
function stepOffers({ state, rng }: SimContext): void {
  const { estate, time } = state, { models, offers, priceMult, refreshInterval, tints } = ESTATE.cars;
  if (time.now < estate.saleChangesAt || !state.unlocks.includes('concessionnaire')) return;
  estate.saleChangesAt = time.now + refreshInterval;
  estate.forSale = rng.shuffle(models).slice(0, offers)
    .map((model) => ({ model, tint: rng.int(0, tints - 1), price: Math.round(VEHICLES[model].value * priceMult) }));
}

function stepSquat(ctx: SimContext, def: PropertyDef, s: PropertyState): void {
  const { state, dt } = ctx, { mission } = state, { evictionPerVisit } = ESTATE.squat;
  s.eviction += (evictionPerDay(s) * dt) / CLOCK.dayLength;
  // Une sortie vient de partir d'ici : le voisinage l'a vue.
  const { cx, cz } = mission?.exitZone ?? { cx: -1, cz: -1 };
  if (mission?.sortie && mission.elapsed <= dt * 1.5 && cx === def.homeZone.cx && cz === def.homeZone.cz) s.eviction += evictionPerVisit;
  if (s.eviction < 100) return;
  Object.assign(s, emptied());
  ctx.emit({ type: 'property_changed', propertyId: def.id, change: 'expulsion' });
}

function stepLet(ctx: SimContext, def: PropertyDef, s: PropertyState): void {
  const { state, rng, dt } = ctx, { now, tick } = state.time, { tenant } = s;
  if (isFrozen(state, def.id)) {
    // Gelé : ni loyer, ni candidat, ni plainte. Tout reprend où c'était.
    s.nextRentAt += dt;
    if (tenant?.complaintUntil != null) tenant.complaintUntil += dt;
    return;
  }
  if (!tenant) {
    // Un candidat attend jusqu'au suivant : on peut le laisser passer.
    if (now < s.nextRentAt) return;
    s.candidate = candidate(ctx);
    s.nextRentAt = now + T.searchTime * vacancyMult(state, s);
    return;
  }
  const kind = ESTATE.tenants[tenant.kind], perDay = dt / CLOCK.dayLength;
  const leave = () => {
    letOut(state, s);
    ctx.emit({ type: 'tenant_event', propertyId: def.id, what: 'part' });
  };
  if (now >= s.nextRentAt && V4_OPEN) {
    s.nextRentAt += ESTATE.rentInterval;
    // Trop de retard : il part sans payer.
    if (collectRent(ctx, def, s, tenant)) return leave();
  } else if (now >= s.nextRentAt) {
    const amount = propertyPrices(state, def.id)!.rent;
    gain(ctx, { ...noCost(), money: amount }, 'loyer');
    s.nextRentAt += ESTATE.rentInterval;
    ctx.emit({ type: 'rent_paid', propertyId: def.id, amount });
  }
  tenant.mood = Math.max(0, Math.min(100, tenant.mood + (kind.moodDrift + (V4_OPEN ? rentMood(tenant, s.rentShare) : 0)) * perDay));
  // Dans la confidence, il garde pour lui ce qu'il voit.
  if (!tenant.role) tenant.noticed += kind.noticePerDay * perDay;
  if (tenant.noticed >= 100) {
    // `economy` lit l'événement et fait monter le soupçon.
    tenant.noticed = 0;
    ctx.emit({ type: 'tenant_event', propertyId: def.id, what: 'remarque' });
  }
  if (tenant.complaintUntil === null) {
    if (tick % ROLL === 0 && rng.chance(kind.complaintsPerDay * perDay * ROLL) && !agencySettles(ctx, def.id, tenant)) {
      tenant.complaintUntil = now + T.complaintTime;
      ctx.emit({ type: 'tenant_event', propertyId: def.id, what: 'se_plaint' });
    }
  } else if (now >= tenant.complaintUntil) {
    tenant.complaintUntil = null;
    tenant.mood += T.complaintMood;
  }
  if (tenant.mood < T.leaveAt) leave();
}

function candidate({ state, rng }: SimContext): Tenant {
  const weights = Object.fromEntries((V4_OPEN ? TENANT_KINDS : TENANT_KINDS.slice(0, 3)).map((id) => [id, ESTATE.tenants[id].weight])) as Record<TenantKind, number>;
  return {
    kind: rng.weighted(weights), name: `${rng.pick(MEN.firstNames)} ${rng.pick(MEN.lastNames)}`, since: state.time.now,
    mood: T.startMood, complaintUntil: null, noticed: 0, owed: 0, role: null,
  };
}
