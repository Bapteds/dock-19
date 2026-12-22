/** Propriétaire : dev-monde. Signatures fixées par docs/ARCHITECTURE.md. */
import { POLICE } from '../../data';
import { spend } from '../economy';
import { canAfford, noCost } from '../query';
import { STREET_IDS, type Cost, type GameState, type MapDef, type RejectReason, type SimContext, type WorldCommand } from '../types';
import { BANLIEUE } from './map';
import { checkExtract, checkStart, extract, startMission, stepMission, stepStreets } from './missions';
import { addHeat, stepHeat } from './police';
import { applySortieCommand, checkSortieCommand } from './sortie';

// Requêtes de géométrie. Toutes tiennent compte de `mission.props` et `mission.containers`.
export { coverAgainst, coverAt, findCover, findPath, isWalkable, lineOfSight } from './geometry';
export { objectiveText } from './missions';
/** Ville ouverte. `placesOf` : lieux où agir, pour l'interface. `checkOnSite` : un business se gère-t-il d'ici ? Pour `sim`. */
export { checkOnSite, placesOf } from './sortie';

export function getMap(): MapDef {
  return BANLIEUE;
}

/** Remplit les champs de `world` dans un état neuf (jauge, rues, braquage). */
export function initWorld(ctx: SimContext): void {
  const { state } = ctx;
  for (const id of STREET_IDS) state.streets[id] = { owner: 'gang', heldSince: null, attack: null, cratesReadyAt: 0 };
  state.heist = { availableAt: 0, done: 0 };
  state.police = { heat: 0, level: 0, unseenFor: 0, bribesPaid: 0 };
}

/** Un pas : jauge de recherche, contre-attaques, déroulé de la mission, renforts, butin, fin de mission. */
export function stepWorld(ctx: SimContext): void {
  // Copie : nos propres événements s'ajoutent à la même liste pendant la lecture.
  const events = ctx.events.slice();
  stepHeat(ctx, events);
  stepStreets(ctx);
  stepMission(ctx, events);
}

/** `start_mission`, `extract`, `pay_bribe`, et les commandes de sortie. Rend la raison du refus, ou null. */
export function applyWorldCommand(ctx: SimContext, command: WorldCommand): RejectReason | null {
  const reason = checkWorldCommand(ctx.state, command);
  if (reason) return reason;
  switch (command.type) {
    case 'start_mission':
      startMission(ctx, command);
      return null;
    case 'extract':
      extract(ctx);
      return null;
    case 'pay_bribe': {
      const amount = bribeCost(ctx.state);
      if (!spend(ctx, { ...noCost(), money: amount })) return 'trop_cher';
      const { police } = ctx.state;
      police.bribesPaid++;
      addHeat(ctx, -POLICE.bribe.heatRemoved, 'pot_de_vin');
      ctx.emit({ type: 'bribe_paid', amount, heat: police.heat });
      return null;
    }
    default:
      applySortieCommand(ctx, command);
      return null;
  }
}

/** Même contrôle, sans rien changer : l'interface grise ses boutons avec. */
export function checkWorldCommand(state: GameState, command: WorldCommand): RejectReason | null {
  switch (command.type) {
    case 'start_mission':
      return checkStart(state, command);
    case 'extract':
      return checkExtract(state);
    case 'pay_bribe': {
      if (!state.unlocks.includes('pot_de_vin')) return 'verrouille';
      if (state.police.heat <= 0) return 'inutile';
      const cost: Cost = { ...noCost(), money: bribeCost(state) };
      return canAfford(state, cost) ? null : 'trop_cher';
    }
    default:
      return checkSortieCommand(state, command);
  }
}

/** Prix actuel d'un pot-de-vin, en argent. */
export function bribeCost(state: GameState): number {
  return Math.round(POLICE.bribe.costBase + POLICE.bribe.costPerHeat * state.police.heat);
}
