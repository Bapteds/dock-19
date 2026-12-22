/** Propriétaire : dev-combat. Signatures fixées par docs/ARCHITECTURE.md. */
import { COMBAT } from '../../data';
import { distance } from '../query';
import type {
  AccessoryId, AiState, CharacterModelId, CombatCommand, EnemyId, EntityId, Faction, GameState,
  HeldWeaponId, HitEstimate, Item, MapDef, Order, RejectReason, SimContext, Unit, UnitStats, Vec2,
} from '../types';

/** Tout ce qu'il faut pour créer une unité. `world` remplit, `combat` fabrique. */
export interface UnitSpec {
  faction: Faction;
  manId: EntityId | null;
  enemy: EnemyId | null;
  name: string;
  model: CharacterModelId;
  pos: Vec2;
  heading: number;
  stats: UnitStats;
  weapon: HeldWeaponId;
  accessory: AccessoryId | null;
  dropItem: Item | null;
  ai: AiState | null;
}

/** Crée l'unité complète (vie pleine, chargeur plein). Ne l'ajoute pas à la mission. */
export function createUnit(ctx: SimContext, spec: UnitSpec): Unit {
  throw new Error('createUnit : à écrire par dev-combat');
}

/** Un pas : ordres, déplacements, tirs, mêlée, feu, soin, stress, saignement, mises à terre, visibilité. */
export function stepCombat(ctx: SimContext): void {}

/**
 * Donne un ordre à une unité ; remplace le précédent. Appelée par `ai` et par les commandes du joueur.
 * Rend la raison du refus, ou null.
 */
export function giveOrder(ctx: SimContext, unitId: EntityId, order: Order): RejectReason | null {
  return 'introuvable';
}

/** `order` et `set_fire_mode`. Ne touche que les unités de l'équipe. */
export function applyCombatCommand(ctx: SimContext, command: CombatCommand): RejectReason | null {
  return 'introuvable';
}

/** Pure : utilisée par la simulation, par `ai` et par l'interface au survol. */
export function estimateHit(state: GameState, map: MapDef, shooter: Unit, target: Unit): HitEstimate {
  return {
    chance: COMBAT.hit.min, distance: distance(shooter.pos, target.pos),
    cover: 'aucune', flanked: false, inRange: false, lineOfSight: false,
  };
}
