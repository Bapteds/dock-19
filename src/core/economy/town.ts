/** Ce que la ville rapporte en dehors des missions : événements réussis, commerçants, voitures volées. */
import { CITY, ENEMIES } from '../../data';
import { V4_OPEN, noCost, unitById } from '../query';
import type { EntityId, MissionState, SimContext } from '../types';
import { addDirty } from './finance';
import { influenceGain } from './legacy';
import { createRecruit } from './men';
import { gain } from './resources';

/** Voitures déjà comptées pendant cette sortie, reconstruites depuis l'état après un chargement. */
const counted = new WeakMap<MissionState, Set<EntityId>>();
function stolenBefore(ctx: SimContext, mission: MissionState): Set<EntityId> {
  let known = counted.get(mission);
  if (!known) {
    const now = new Set(ctx.events.flatMap((e) => (e.type === 'vehicle_boarded' ? [e.vehicleId] : [])));
    known = new Set(ctx.state.traffic.vehicles.filter((v) => v.stolen && !now.has(v.id)).map((v) => v.id));
    counted.set(mission, known);
  }
  return known;
}

/** À chaque pas, en ville comme en planque : le retour de l'équipe termine aussi les événements. */
export function stepTown(ctx: SimContext): void {
  const { state } = ctx;
  const { stats, mission } = state;
  const known = mission?.sortie ? stolenBefore(ctx, mission) : null;
  // Copie : verser une récompense émet pendant la lecture.
  for (const e of [...ctx.events]) {
    switch (e.type) {
      case 'vehicle_boarded':
        if (!known || !e.stolen || known.has(e.vehicleId) || unitById(state, e.unitId)?.faction !== 'equipe') break;
        known.add(e.vehicleId);
        stats.voitures_volees++;
        break;
      case 'shop_deal':
        if (e.accepted) stats.rackets++;
        break;
      case 'street_event_ended': {
        if (!e.success) break;
        stats.evenements_saisis++;
        const { money, influence } = CITY.events.types[e.kind];
        addDirty(ctx, money, 'coup');
        gain(ctx, { ...noCost(), influence: influenceGain(state, influence) }, 'mission');
        const recruit = state.city.events.find((o) => o.id === e.eventId)?.recruit;
        if (recruit && !state.recruits.some((r) => r.man.id === recruit.man.id)) state.recruits.push(recruit);
        break;
      }
      case 'tenant_role': {
        // V4. Un locataire prêt à le suivre : candidat gratuit, qui attend qu'il y ait un lit.
        const tenant = state.estate.list[e.propertyId]?.tenant;
        if (!V4_OPEN || e.role !== 'recrue' || !tenant) break;
        const recruit = createRecruit(ctx);
        recruit.man.name = tenant.name;
        state.recruits.push({ ...recruit, cost: noCost() });
        break;
      }
      default:
    }
  }
}
/** Chefs battus pour de bon : un par quartier, lu dans l'état. */
export function bossesBeaten(ctx: SimContext): number {
  return ctx.map.districts.filter((d) => d.boss !== null && ENEMIES[d.boss].boss && ctx.state.districts[d.id].bossBeaten).length;
}
