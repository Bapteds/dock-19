/** Propriétaire : dev-combat. Signatures fixées par docs/ARCHITECTURE.md. */
import { COMBAT, GEAR, WEAPONS } from '../../data';
import { newId } from '../query';
import type {
  AccessoryId, AiState, BodyPart, CharacterModelId, EnemyId, EntityId, Faction, GangId, HeldWeaponId, Item, SimContext,
  Unit, UnitStats, Vec2,
} from '../types';
import { damageUnit } from './health';
import { newMemo } from './state';

/** Tout ce qu'il faut pour créer une unité. `world` remplit, `combat` fabrique. */
export interface UnitSpec {
  faction: Faction;
  manId: EntityId | null;
  enemy: EnemyId | null;
  /** Absent : null. */
  gang?: GangId | null;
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
  const w = WEAPONS[spec.weapon];
  const magSize = w.melee ? 0 : Math.max(1, Math.round(w.magSize + spec.stats.mods.chargeur));
  return {
    id: newId(ctx.state),
    faction: spec.faction, manId: spec.manId, enemy: spec.enemy, gang: spec.gang ?? null, name: spec.name, model: spec.model,
    pos: { ...spec.pos }, heading: spec.heading, prevPos: { ...spec.pos }, prevHeading: spec.heading,
    life: 'actif', hp: spec.stats.maxHp, stats: spec.stats,
    wounds: { jambe: 0, bras: 0, torse: 0 }, bleeding: 0, stress: 0,
    downTimeLeft: null, stabilized: false, carrying: null, carriedBy: null, vehicleId: null,
    weapon: { id: spec.weapon, ammo: magSize, magSize, reserve: w.melee ? 0 : w.reserve },
    dropItem: spec.dropItem,
    accessory: spec.accessory,
    accessoryUses: spec.accessory ? GEAR.accessories[spec.accessory].uses : 0,
    fireMode: 'libre', order: null, action: 'repos', crouched: false, targetId: null, path: [],
    cooldown: 0, actionLeft: 0, actionTotal: 0,
    visible: spec.faction === 'equipe',
    ai: spec.ai, memo: { ...newMemo() },
  };
}

/**
 * Blessure venue d'ailleurs que d'une arme : voiture, explosion, choc. Pour `traffic`. L'armure ne compte pas.
 * Émet `unit_hit`, puis `unit_down` ou `unit_died`. `attackerId` : le conducteur, pour l'expérience et la jauge.
 */
export function hurt(ctx: SimContext, unit: Unit, damage: number, attackerId: EntityId | null, part: BodyPart = 'jambe', side: Faction | null = null): void {
  const { mission } = ctx.state;
  if (mission) damageUnit(ctx, mission, unit, damage, part, attackerId, COMBAT.stress.hitTaken, side);
}

/** Pour `traffic` : ce qu'il faut pour le mettre à terre d'un choc. */
export { fellingDamage } from './health';
/** Un pas : ordres, déplacements, tirs, mêlée, feu, soin, stress, saignement, mises à terre, visibilité. */
export { stepCombat } from './step';
/**
 * `giveOrder` : donne un ordre à une unité ; remplace le précédent. Appelée par `ai`. Répéter le même ordre est sans
 * effet. `recharger` et `deposer` sont immédiats et gardent l'ordre en cours. Rend la raison du refus, ou null.
 * `applyCombatCommand` : `order` et `set_fire_mode`. Ne touche que les unités de l'équipe.
 */
export { applyCombatCommand, giveOrder } from './orders';
/** Pour `traffic`. `shove` : pousse sans traverser un mur. `followUp` : à peine descendu, exécute l'ordre reçu à bord. */
export { shove } from './move';
export { followUp } from './orders';
/** Pure : utilisée par la simulation, par `ai` et par l'interface au survol. */
export { estimateHit } from './hit';
/** V3. Missions à distance. `teamFates` : ce qu'est devenu chaque homme, à lire au pas de `team_done`. */
export { applyRemoteCommand, checkRemoteCommand, forecast, newRemote, stepRemote, teamFates, type TeamFate } from './remote';
