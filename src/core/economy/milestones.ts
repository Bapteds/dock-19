/** Jalons et statistiques lues dans l'état. */
import { MILESTONES, STREETS } from '../../data';
import { V4_OPEN, content } from '../query';
import { ORIGIN, STREET_IDS, type MilestoneId, type SimContext, type StreetId } from '../types';
import { legacyBonus } from './legacy';
import { gain } from './resources';
import { bossesBeaten } from './town';

export function stepMilestones(ctx: SimContext): void {
  const { state } = ctx;
  const { stats } = state;
  const held = (id: StreetId) => state.streets[id].owner === 'joueur';
  // « Tenir les 3 rues de la Banlieue » : le jalon de la V1 ne compte que la Banlieue.
  stats.rues_tenues = STREET_IDS.filter((id) => STREETS[id].district === 'banlieue' && held(id)).length;
  stats.rues_port = STREET_IDS.filter((id) => STREETS[id].district === 'port' && held(id)).length;
  stats.rues_centre = STREET_IDS.filter((id) => STREETS[id].district === 'centre' && held(id)).length;
  // Une rue prise par une équipe envoyée compte aussi : sans ça, la suivante ne s'ouvrirait jamais.
  stats.rues_prises = Math.max(stats.rues_prises, STREET_IDS.filter(held).length);
  // « La ville est à nous » et le prestige : les trois quartiers d'origine, quoi qu'on ajoute autour.
  stats.quartiers_controles = ORIGIN.districts.filter((id) => state.districts[id].controlled).length;
  stats.chefs_battus = Math.max(stats.chefs_battus, bossesBeaten(ctx));
  stats.hommes_max = Math.max(stats.hommes_max, state.men.length);
  stats.police_niveau_max = Math.max(stats.police_niveau_max, state.police.level);
  // Immobilier : les achats sont des commandes, aucun pas n'en voit les événements. On lit ce qu'il possède.
  const owned = ctx.map.properties.filter((p) => state.estate.list[p.id]?.tenure === 'achete');
  stats.biens_possedes = owned.length;
  stats.villas_possedees = owned.filter((p) => p.kind === 'villa').length;
  stats.voitures_achetees = Math.max(stats.voitures_achetees, state.garage.filter((v) => v.origin === 'achetee').length);
  if (V4_OPEN) {
    stats.biens_loues = owned.filter((p) => state.estate.list[p.id].tenant).length;
    // Carte connue d'avance (partie V3, ou `carte_connue`) : `nav` n'y note plus rien, toute la ville compte.
    stats.lieux_decouverts = state.nav.allKnown || legacyBonus(state, 'carte_connue') ? new Set(ctx.map.entrances.map((e) => e.buildingId)).size : state.nav.places.length;
    stats.prestiges = state.legacy.prestiges;
  }
  for (const id of content(ctx.map).milestones) {
    const milestone = state.milestones[id];
    if (milestone.status !== 'en_cours' || stats[MILESTONES[id].stat] < MILESTONES[id].target) continue;
    milestone.status = 'atteint';
    ctx.emit({ type: 'milestone_reached', milestoneId: id });
  }
}

export function claimMilestone(ctx: SimContext, id: MilestoneId): void {
  const { state } = ctx;
  const { reward, unlocks } = MILESTONES[id];
  state.milestones[id].status = 'recu';
  gain(ctx, reward, 'jalon');
  for (const unlock of unlocks) if (!state.unlocks.includes(unlock)) state.unlocks.push(unlock);
  ctx.emit({ type: 'milestone_claimed', milestoneId: id, unlocks: [...unlocks] });
}
