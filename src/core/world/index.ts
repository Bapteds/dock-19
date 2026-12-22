/** Propriétaire : dev-monde. Signatures fixées par docs/ARCHITECTURE.md. */
import type {
  Cell, CoverLevel, GameState, MapDef, RejectReason, SimContext, Vec2, WorldCommand,
} from '../types';
import { BANLIEUE } from './map';

export function getMap(): MapDef {
  return BANLIEUE;
}

/** Remplit les champs de `world` dans un état neuf (jauge, rues, braquage). */
export function initWorld(ctx: SimContext): void {}

/** Un pas : jauge de recherche, contre-attaques, déroulé de la mission, renforts, butin, fin de mission. */
export function stepWorld(ctx: SimContext): void {}

/** `start_mission`, `extract`, `pay_bribe`. Rend la raison du refus, ou null. */
export function applyWorldCommand(ctx: SimContext, command: WorldCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
/** Même contrôle, sans rien changer : l'interface grise ses boutons avec. */
export function checkWorldCommand(state: GameState, command: WorldCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
/** Prix actuel d'un pot-de-vin, en argent. */
export function bribeCost(state: GameState): number {
  return 0;
}

// --- Requêtes de géométrie. Toutes tiennent compte de `mission.props` et `mission.containers`. ---

export function isWalkable(state: GameState, map: MapDef, cell: Cell): boolean {
  const { cx, cz } = cell;
  return cx >= 0 && cz >= 0 && cx < map.width && cz < map.depth && map.cells[cz * map.width + cx] === 'libre';
}
/**
 * Chemin en points de passage, sans le départ, arrivée comprise. [] si déjà arrivé, null si impossible.
 * Une arrivée non libre est remplacée par la case libre la plus proche. Reste dans `mission.area`.
 */
export function findPath(state: GameState, map: MapDef, from: Vec2, to: Vec2): Vec2[] | null {
  return null;
}
/**
 * Vrai si a et b peuvent se voir et se tirer dessus. Les cases `basse` ne bloquent pas. On se penche :
 * une case `haute` ou `mur` voisine de a ou de b ne bloque pas si une case libre à côté a la vue.
 */
export function lineOfSight(state: GameState, map: MapDef, a: Vec2, b: Vec2): boolean {
  return true;
}
/** Couverture de `target` face à un tir venant de `from`. `aucune` = contourné ou à découvert. */
export function coverAgainst(state: GameState, map: MapDef, target: Vec2, from: Vec2): CoverLevel {
  return 'aucune';
}
/** Meilleur niveau de couverture voisin de la case, toutes directions : indicateur au survol. */
export function coverAt(state: GameState, map: MapDef, cell: Cell): CoverLevel {
  return 'aucune';
}
/** Cases libres dans `radius` qui protègent de toutes les `threats`, de la meilleure à la moins bonne. */
export function findCover(state: GameState, map: MapDef, around: Vec2, threats: Vec2[], radius: number): Cell[] {
  return [];
}
