/** Propriétaire : dev-economie. Signatures fixées par docs/ARCHITECTURE.md. */
import type { LootSourceId } from '../../data';
import type {
  BusinessId, Cost, EconomyCommand, EnemyId, EntityId, GameState, Item, ItemBaseId, LootDrop, OfflineReport,
  RarityId, RejectReason, Resources, RoomId, SimContext, UnitStats,
} from '../types';

/** Remplit les champs d'`economy` dans un état neuf : ressources, 3 hommes équipés, pièces, jalons. */
export function initEconomy(ctx: SimContext): void {}

/**
 * Un pas : production, paies, loyauté, guérisons, candidats, statistiques et jalons.
 * Lit `ctx.events` pour l'expérience, les compteurs et `street_*`.
 */
export function stepEconomy(ctx: SimContext): void {}

/** Rend la raison du refus, ou null. */
export function applyEconomyCommand(ctx: SimContext, command: EconomyCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
/** Même contrôle, sans rien changer : l'interface grise ses boutons avec. */
export function checkEconomyCommand(state: GameState, command: EconomyCommand): RejectReason | null {
  return 'pas_encore_disponible';
}

/**
 * Appelée une fois par `sim` quand `mission.outcome` vient d'être posé : verse le butin, applique blessures,
 * morts, expérience, loyauté, influence, puis remplit `state.report`.
 */
export function settleMission(ctx: SimContext): void {}

/** Production hors ligne, plafonnée. Appelée une fois après un chargement ; `seconds` = absence réelle. */
export function applyOffline(state: GameState, seconds: number): OfflineReport {
  return { seconds: 0, gained: { money: 0, materials: 0, influence: 0, parts: 0 } };
}

/** Retire un prix. Rend false sans rien changer si c'est trop cher. Seule porte de sortie des ressources. */
export function spend(ctx: SimContext, cost: Cost): boolean {
  return false;
}

/** Tire le contenu d'un conteneur ou d'un boss et gère la sécurité anti-malchance. Appelée par `world`. */
export function rollLoot(ctx: SimContext, source: LootSourceId): LootDrop {
  return { money: 0, materials: 0, items: [] };
}
/** Crée un objet hors inventaire. `rarity` null = tirée au sort. */
export function createItem(ctx: SimContext, base: ItemBaseId, rarity: RarityId | null): Item {
  throw new Error('createItem : à écrire par dev-economie');
}

/** Valeurs de combat d'un homme : compétences, traits, objets. Sert au combat et aux fiches. */
export function manStats(state: GameState, manId: EntityId): UnitStats {
  throw new Error('manStats : à écrire par dev-economie');
}
/** Valeurs de combat d'un archétype. */
export function enemyStats(enemy: EnemyId): UnitStats {
  throw new Error('enemyStats : à écrire par dev-economie');
}

// --- Lectures pour l'interface -------------------------------------------------

export function maxMen(state: GameState): number {
  return 0;
}
/** Vivant, sans blessure grave. */
export function isManAvailable(state: GameState, manId: EntityId): boolean {
  return false;
}
/** null au niveau maximum. */
export function roomUpgradeCost(state: GameState, roomId: RoomId): Cost | null {
  return null;
}
/** Prix de construction au niveau 0, d'amélioration ensuite ; null au niveau maximum. */
export function businessUpgradeCost(state: GameState, businessId: BusinessId): Cost | null {
  return null;
}
/** Production par minute à un niveau donné. */
export function businessOutput(businessId: BusinessId, level: number): Resources {
  return { money: 0, materials: 0, influence: 0, parts: 0 };
}
export function dismantleYield(state: GameState, itemId: EntityId): number {
  return 0;
}
export function rerollCost(state: GameState, itemId: EntityId): number {
  return 0;
}
/** Expérience nécessaire pour quitter ce niveau. */
export function xpForNextLevel(level: number): number {
  return 0;
}
