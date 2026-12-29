/** Commandes d'`economy` : un seul contrôle, partagé par l'interface et par l'application. */
import { MEN, WEAPONS } from '../../data';
import { isAway, itemById, manById, noCost, ownerOf } from '../query';
import {
  BUSINESS_IDS, PLAYER_ID,
  type Cost, type EconomyCommand, type EntityId, type FinanceCommand, type GameState, type Man, type LegacyCommand, type Purse, type RejectReason, type SimContext, type SlotId,
  type UnlockId,
} from '../types';
import { lotOf } from '../world';
import { businessUpgradeCost, canCollect, collect, roomUpgradeCost } from './business';
import { applyFinanceCommand, checkFinanceCommand, isFrozen, payFrom, priceReason } from './finance';
import { applyGarage, checkGarage } from './garage';
import { countWeapons, dismantleYield, isWeapon, rerollBonus, rerollCost } from './items';
import { applyLegacyCommand, checkLegacyCommand } from './legacy';
import { hire, isManAvailable, maxMen, removeMan, speedUpHealing } from './men';
import { claimMilestone } from './milestones';
import { gain } from './resources';

/** Un bouclier prend une main : aucune arme longue avec. `slot` et `itemId` : le changement prévu. */
function clashes(state: GameState, man: Man, slot: SlotId, itemId: EntityId | null): boolean {
  const worn = { ...man.equipment, [slot]: itemId };
  const weapon = itemById(state, worn.arme)?.base;
  return itemById(state, worn.accessoire)?.base === 'bouclier' && weapon !== undefined && isWeapon(weapon) && WEAPONS[weapon].twoHanded;
}

const FINANCE_TYPES: ReadonlySet<string> = new Set<FinanceCommand['type']>(['sell_goods', 'buy_supply', 'set_laundering', 'hire_lawyer', 'move_cash']);
const isFinance = (c: EconomyCommand): c is FinanceCommand => FINANCE_TYPES.has(c.type);

const partsCost = (parts: number): Cost => ({ ...noCost(), parts });

const isLegacy = (c: EconomyCommand): c is LegacyCommand => c.type === 'buy_upgrade' || c.type === 'leave_city';

export function checkEconomyCommand(state: GameState, command: EconomyCommand): RejectReason | null {
  if (isLegacy(command)) return checkLegacyCommand(state, command);
  if (isFinance(command)) return checkFinanceCommand(state, command);
  const locked = (id: UnlockId) => !state.unlocks.includes(id);
  // Hommes, armes et planque : l'argent de la rue convient. Un business est légal, il veut de l'argent propre.
  const price = (cost: Cost | null, purse: Purse = 'libre'): RejectReason | null =>
    cost === null ? 'niveau_max' : priceReason(state, cost, purse);

  switch (command.type) {
    case 'recruit': {
      // Une équipe décimée avant le premier jalon peut quand même se reformer.
      if (locked('recrutement') && state.men.length >= MEN.startCount) return 'verrouille';
      const recruit = state.recruits.find((r) => r.man.id === command.manId);
      if (!recruit) return 'introuvable';
      return state.men.length >= maxMen(state) ? 'dortoir_plein' : price(recruit.cost);
    }
    case 'dismiss':
      if (command.manId === PLAYER_ID || !manById(state, command.manId)) return 'introuvable';
      if (isAway(state, command.manId)) return 'homme_indisponible';
      // Le dernier homme valide ne se renvoie pas.
      return state.men.some((m) => m.id !== command.manId && isManAvailable(state, m.id)) ? null : 'equipe_invalide';
    case 'equip': {
      const man = manById(state, command.manId);
      if (!man) return 'introuvable';
      // Ses armes se rangent par `set_loadout` ; un homme parti au loin garde ce qu'il porte.
      if (man.id === PLAYER_ID && command.slot === 'arme') return 'objet_incompatible';
      if (isAway(state, man.id)) return 'homme_indisponible';
      if (command.itemId !== null) {
        const item = itemById(state, command.itemId);
        if (!item) return 'introuvable';
        if (item.slot !== command.slot || clashes(state, man, command.slot, item.id)) return 'objet_incompatible';
        // Échange : l'autre homme reçoit ce que celui-ci portait.
        const other = ownerOf(state, item.id);
        if (command.slot === 'arme' && other === state.player.man) return 'objet_equipe';
        if (other && isAway(state, other.id)) return 'homme_indisponible';
        if (other && other !== man && clashes(state, other, command.slot, man.equipment[command.slot])) return 'objet_incompatible';
      }
      return man.equipment[command.slot] === command.itemId ? 'inutile' : null;
    }
    case 'dismantle': {
      const item = itemById(state, command.itemId);
      if (!item) return 'introuvable';
      if (ownerOf(state, item.id)) return 'objet_equipe';
      // La dernière arme du clan ne se démonte pas.
      return item.slot === 'arme' && countWeapons(state) <= 1 ? 'inutile' : null;
    }
    case 'reroll_bonus':
      if (locked('relance_bonus')) return 'verrouille';
      if (!itemById(state, command.itemId)?.bonuses[command.bonusIndex]) return 'introuvable';
      return price(partsCost(rerollCost(state, command.itemId)));
    case 'upgrade_room':
      if (command.roomId !== 'dortoir' && locked(command.roomId)) return 'verrouille';
      return price(roomUpgradeCost(state, command.roomId));
    case 'build_business': {
      if (locked(command.businessId)) return 'verrouille';
      if (state.businesses[command.businessId].level > 0) return 'deja_construit';
      // Les rues des quartiers neufs n'ont pas de local : elles rapportent autrement.
      if (!lotOf(command.streetId)) return 'introuvable';
      if (state.streets[command.streetId].owner !== 'joueur') return 'rue_non_tenue';
      if (BUSINESS_IDS.some((id) => state.businesses[id].streetId === command.streetId)) return 'emplacement_occupe';
      return price(businessUpgradeCost(state, command.businessId), 'propre');
    }
    case 'upgrade_business': {
      const { level, streetId } = state.businesses[command.businessId];
      if (level === 0 || streetId === null) return 'introuvable';
      if (state.streets[streetId].owner !== 'joueur') return 'rue_non_tenue';
      if (isFrozen(state, command.businessId)) return 'bien_gele';
      return price(businessUpgradeCost(state, command.businessId), 'propre');
    }
    case 'collect': {
      const ids = command.businessId === null ? BUSINESS_IDS : [command.businessId];
      if (ids.some((id) => canCollect(state, id))) return null;
      return command.businessId !== null && isFrozen(state, command.businessId) ? 'bien_gele' : 'inutile';
    }
    case 'claim_milestone': {
      const { status } = state.milestones[command.milestoneId];
      return status === 'atteint' ? null : status === 'recu' ? 'inutile' : 'pas_encore_disponible';
    }
    case 'disguise_vehicle':
    case 'repair_vehicle':
    case 'sell_vehicle':
      return checkGarage(state, command);
  }
}

/** Un objet porté par un autre homme est échangé : l'autre reçoit celui qu'il remplace. */
function equip(ctx: SimContext, manId: EntityId, slot: SlotId, itemId: EntityId | null): void {
  const { state } = ctx;
  const man = manById(state, manId);
  if (!man) return;
  const previous = man.equipment[slot];
  const other = itemId === null ? null : ownerOf(state, itemId);
  if (other) {
    other.equipment[slot] = previous;
    ctx.emit({ type: 'item_equipped', manId: other.id, itemId: previous, slot });
  }
  man.equipment[slot] = itemId;
  ctx.emit({ type: 'item_equipped', manId, itemId, slot });
}

export function applyEconomyCommand(ctx: SimContext, command: EconomyCommand): RejectReason | null {
  if (isLegacy(command)) return applyLegacyCommand(ctx, command);
  if (isFinance(command)) return applyFinanceCommand(ctx, command);
  const { state } = ctx;
  const reason = checkEconomyCommand(state, command);
  if (reason) return reason;

  switch (command.type) {
    case 'recruit': {
      const recruit = state.recruits.find((r) => r.man.id === command.manId);
      if (!recruit || !payFrom(ctx, recruit.cost, 'libre', 'achat')) return 'trop_cher';
      hire(ctx, recruit);
      break;
    }
    case 'dismiss': {
      const man = manById(state, command.manId);
      if (man) removeMan(ctx, man, 'renvoye');
      break;
    }
    case 'equip':
      equip(ctx, command.manId, command.slot, command.itemId);
      break;
    case 'dismantle': {
      const parts = dismantleYield(state, command.itemId);
      delete state.items[command.itemId];
      gain(ctx, partsCost(parts), 'demontage');
      ctx.emit({ type: 'item_dismantled', itemId: command.itemId, parts });
      break;
    }
    case 'reroll_bonus': {
      const item = itemById(state, command.itemId);
      if (!item || !payFrom(ctx, partsCost(rerollCost(state, command.itemId)), 'libre', 'achat')) return 'trop_cher';
      rerollBonus(ctx, item, command.bonusIndex);
      break;
    }
    case 'upgrade_room': {
      const cost = roomUpgradeCost(state, command.roomId);
      if (!cost || !payFrom(ctx, cost, 'libre', 'achat')) return 'trop_cher';
      const level = ++state.rooms[command.roomId].level;
      if (command.roomId === 'infirmerie') speedUpHealing(state, level - 1, level);
      ctx.emit({ type: 'room_upgraded', roomId: command.roomId, level });
      break;
    }
    case 'build_business': {
      const { businessId, streetId } = command;
      const cost = businessUpgradeCost(state, businessId);
      if (!cost || !payFrom(ctx, cost, 'propre', 'achat', 'business')) return 'trop_cher';
      state.businesses[businessId] = { level: 1, streetId, stored: noCost() };
      state.stats.business_construits++;
      ctx.emit({ type: 'business_built', businessId, streetId });
      break;
    }
    case 'upgrade_business': {
      const cost = businessUpgradeCost(state, command.businessId);
      if (!cost || !payFrom(ctx, cost, 'propre', 'achat', 'business')) return 'trop_cher';
      const level = ++state.businesses[command.businessId].level;
      ctx.emit({ type: 'business_upgraded', businessId: command.businessId, level });
      break;
    }
    case 'collect':
      for (const id of command.businessId === null ? BUSINESS_IDS : [command.businessId]) {
        if (canCollect(state, id)) collect(ctx, id);
      }
      break;
    case 'claim_milestone':
      claimMilestone(ctx, command.milestoneId);
      break;
    case 'disguise_vehicle':
    case 'repair_vehicle':
    case 'sell_vehicle':
      return applyGarage(ctx, command);
  }
  return null;
}
