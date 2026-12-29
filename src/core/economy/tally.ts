/** Compteurs de la V3 et de la V4, base de leurs jalons. Ceux qui se lisent dans l'état sont dans `milestones.ts`. */
import { CONTRACTS, GOODS } from '../../data';
import { contractById } from '../contracts';
import { V4_OPEN, unitById } from '../query';
import { CLIENT_IDS, PLAYER_ID, SQUAT_STAGES, type MissionState, type SimContext } from '../types';
import { homeById } from '../world';

/** Fin de la maison précédente de cette sortie : les objets du sac pris avant sont déjà comptés. */
const lastHome = new WeakMap<MissionState, number>();

export function stepTally(ctx: SimContext): void {
  if (V4_OPEN) stepCityLife(ctx);
  const { state } = ctx, { stats, player, mission } = state;
  for (const e of ctx.events) {
    switch (e.type) {
      case 'home_left': {
        // Ressortir les mains vides, à l'hôpital ou menotté, n'est pas un cambriolage réussi.
        if (!mission || mission.outcome || e.taken <= 0) break;
        const stolen = player.bag.filter((g) => !g.bought && g.takenAt > (lastHome.get(mission) ?? -1));
        lastHome.set(mission, state.time.now);
        stats.cambriolages++;
        if (mission.memo.vol_discret === true) stats.cambriolages_discrets++;
        if (homeById(ctx.map, e.homeId)?.level === 'luxe') stats.cambriolages_luxe++;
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

/**
 * V4. Un événement émis par une commande n'est vu d'aucun pas : chaque compteur dont l'état garde une trace s'y recale, sans
 * jamais redescendre. Un oubli se rattrape, rien ne compte deux fois.
 */
function stepCityLife(ctx: SimContext): void {
  const { state } = ctx, { stats, contracts, crime, justice, estate } = state;
  for (const e of ctx.events) {
    switch (e.type) {
      case 'contract_changed':
        if (e.status === 'trahi') stats.contrats_trahis++;
        if (e.status !== 'reussi') break;
        stats.contrats_remplis++;
        if (contractById(state, e.contractId)?.approach === 'discrete') stats.contrats_discrets++;
        break;
      case 'vengeance_settled':
        // Sans réponse, elle s'est réglée par les armes ou toute seule.
        if (e.answer !== null) stats.vengeances_reglees++;
        break;
      case 'case_known':
        stats.affaires_suivies++;
        break;
      case 'case_closed':
        if (e.summary.byPlayer && e.summary.outcome === 'classe') stats.affaires_classees++;
        break;
      case 'prison_changed':
        if (e.what === 'evasion') stats.evasions++;
        break;
      case 'squat_changed':
        if (e.what === 'fini' && e.stage === SQUAT_STAGES[SQUAT_STAGES.length - 1]) stats.squats_amenages++;
        break;
      case 'tenant_role':
        // Les trois rôles : même le témoin se porte garant de lui (`property/tenancy.ts`).
        stats.locataires_allies++;
        break;
      default:
    }
  }
  const atLeast = (id: 'contrats_remplis' | 'contrats_trahis' | 'affaires_suivies' | 'affaires_classees' | 'relaxes' | 'respect_prison_max' | 'locataires_allies' | 'commanditaires_allies', value: number) => {
    if (value > stats[id]) stats[id] = value;
  };
  const clients = CLIENT_IDS.map((id) => contracts.clients[id]), places = Object.values(estate.list);
  atLeast('contrats_remplis', clients.reduce((sum, c) => sum + c.done, 0));
  atLeast('contrats_trahis', contracts.history.filter((h) => h.outcome === 'trahi').length);
  atLeast('commanditaires_allies', clients.filter((c) => c.relation >= CONTRACTS.relation.allyAt).length);
  atLeast('affaires_suivies', crime.cases.filter((c) => c.known).length);
  atLeast('affaires_classees', crime.archive.filter((c) => c.byPlayer && c.outcome === 'classe').length);
  // Le jugement tombe pendant que la simulation est arrêtée : seul le casier le dit.
  atLeast('relaxes', justice.record.filter((r) => r.verdict === 'relaxe').length);
  atLeast('respect_prison_max', justice.prison?.respect ?? 0);
  atLeast('locataires_allies', places.filter((p) => p.tenant?.role).length);
}
