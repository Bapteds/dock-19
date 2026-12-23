/** Compteurs de la V3, base de ses jalons. Ceux qui se lisent dans l'état sont dans `milestones.ts`. */
import { GOODS } from '../../data';
import { unitById } from '../query';
import { PLAYER_ID, type MissionState, type SimContext } from '../types';

/** Fin de la maison précédente de cette sortie : les objets du sac pris avant sont déjà comptés. */
const lastHome = new WeakMap<MissionState, number>();

export function stepTally(ctx: SimContext): void {
  const { state } = ctx, { stats, player, mission } = state;
  for (const e of ctx.events) {
    switch (e.type) {
      case 'home_left': {
        // Ressortir les mains vides, à l'hôpital ou menotté, n'est pas un cambriolage réussi.
        if (!mission || mission.outcome || e.taken <= 0) break;
        const stolen = player.bag.filter((g) => g.takenAt > (lastHome.get(mission) ?? -1));
        lastHome.set(mission, state.time.now);
        stats.cambriolages++;
        if (mission.memo.vol_discret === true) stats.cambriolages_discrets++;
        if (ctx.map.homes.find((h) => h.id === e.homeId)?.level === 'luxe') stats.cambriolages_luxe++;
        stats.objets_voles += stolen.length;
        stats.oeuvres_rares += stolen.filter((g) => GOODS[g.kind].rare).length;
        break;
      }
      case 'demand_met':
        if (e.what === 'argent' && e.money > 0) stats.passants_braques++;
        break;
      case 'unit_died':
        if (e.faction === 'civil' && unitById(state, e.killerId)?.manId === PLAYER_ID) stats.meurtres++;
        break;
      case 'rent_paid':
        stats.loyers_percus += e.amount;
        break;
      default:
    }
  }
}
