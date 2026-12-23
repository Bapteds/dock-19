/**
 * Carte, destination, itinéraire, lieux découverts, zone de recherche. Propriétaire : dev-carte. Seul module à écrire dans
 * `state.nav`. Ouvert dès la vague 2 : ne dépend jamais de `V4_OPEN`. Contrat : docs/ARCHITECTURE.md, « Carte et navigation (V4) ».
 *
 * `view.ts` : conversion monde vers carte. `route.ts` : graphes et itinéraires.
 */
import { manById, rectDistance, unitById } from '../query';
import type {
  DistrictId, EntranceDef, GameState, MapDef, NavCommand, NavState, NavTarget, RejectReason, SimContext, Vec2, WayDef,
} from '../types';

export { fromMap, headingOnMap, pinToEdge, toMap } from './view';
export { findRoute, graphOf } from './route';

export function newNav(): NavState {
  return { target: null, route: null, markers: [], allKnown: false, districts: [], places: [], rooms: {}, search: null, memo: {} };
}

/** La voie sur laquelle il est, sinon la plus proche. Pour écrire « où suis-je ». */
export function wayAt(map: MapDef, p: Vec2): WayDef {
  return map.ways.reduce((best, w) => (rectDistance(p, w.band) < rectDistance(p, best.band) ? w : best));
}
/** Portes d'un bâtiment, la principale d'abord. */
export function entrancesOf(map: MapDef, buildingId: string): EntranceDef[] {
  return map.entrances.filter((e) => e.buildingId === buildingId);
}
/** Où mène cette destination maintenant, null si elle n'existe plus. */
export function targetPos(state: GameState, map: MapDef, target: NavTarget): Vec2 | null {
  switch (target.type) {
    case 'point': return target.pos;
    case 'batiment': return entrancesOf(map, target.buildingId).find((e) => target.entranceId === null || e.id === target.entranceId)?.pos ?? null;
    case 'repere': return state.nav.markers.find((m) => m.id === target.markerId)?.pos ?? null;
    case 'homme': {
      if (!manById(state, target.manId)) return null;
      const unit = state.mission?.units.find((u) => u.manId === target.manId);
      return (unit && unitById(state, unit.id)?.pos) ?? state.remote.missions.find((m) => m.manIds.includes(target.manId))?.pos ?? null;
    }
  }
}
/** Ce bâtiment est connu du joueur : à afficher sur la carte. Stub : tout est connu, comme en V3. */
export function isPlaceKnown(_state: GameState, _buildingId: string): boolean {
  return true;
}
/** Quartier inconnu : seulement ses rues principales. Stub : tout est connu. */
export function isDistrictKnown(_state: GameState, _districtId: DistrictId): boolean {
  return true;
}

export function checkNavCommand(_state: GameState, _command: NavCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyNavCommand(ctx: SimContext, command: NavCommand): RejectReason | null {
  return checkNavCommand(ctx.state, command);
}

/** Un pas, en dernier : itinéraire, arrivée, découverte, pièces vues, zone de recherche. Aucun tirage. */
export function stepNav(_ctx: SimContext): void {}
