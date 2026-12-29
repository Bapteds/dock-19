/**
 * Téléphone. Mettre dans la ville quelqu'un qui vient, et l'en retirer. Propriétaire : dev-monde. `phone/trips.ts` le conduit.
 *
 * Un homme part de la même base que « Appeler un homme » et suit les mêmes règles. En route, `unit.memo.venue` est vrai : `ai/squad.ts`
 * ne le dirige pas, il ne compte ni pour la zone de retour, ni pour le droit de rentrer. Arrivé, `unit.memo.appele` reste vrai : il suit
 * le joueur, mais rentrer ne l'attend toujours pas, et l'ordre « repli » le fait rentrer pour de bon (`ai/squad.ts`). Rien ne se passe si
 * `PHONE_OPEN` est faux.
 */
import { ACTIONS } from '../../data';
import { PHONE_OPEN, inRect, isActive, vehicleById } from '../query';
import { storeVehicle, takeVehicle } from '../traffic';
import { PLAYER_ID, type EntityId, type GameState, type MissionState, type RejectReason, type SimContext, type Unit, type Vec2 } from '../types';
import { checkSortieCommand } from './sortie';
import { isOnHisOwn, spawnTeam } from './spawn';
import { foldScenes } from './scenes';
import { findMeeting } from './spots';
import { currentBase, openBases, teamGap, type Base } from './turf';
import { bringVisitor, roleOf, sendAway, stayWith, vanish, type Visitor } from './visitors';
import { unloadVan } from './prizes';

export interface Arrival { unitIds: EntityId[]; carId: EntityId | null }

/** Au relais si l'équipe y attend, sinon à la planque. Une voiture du garage ne part jamais d'un relais. */
function baseFor(state: GameState, mission: MissionState, car: boolean): Base {
  const hideout = openBases(state)[0], current = currentBase(state, mission);
  if (teamGap(mission, current.entrance) > ACTIONS.relais.radius) return hideout;
  return car && current.relay && current.propertyId === null ? hideout : current;
}

/** Ces hommes peuvent-ils partir ? Règles de `call_men`, et la voiture est au garage. Pure. */
export function checkArrival(state: GameState, manIds: EntityId[], vehicleId: EntityId | null): RejectReason | null {
  if (state.phase !== 'mission' || !state.mission?.sortie || state.mission.sortie.civic) return 'mauvaise_phase';
  return checkSortieCommand(state, { type: 'call_men', manIds })
    ?? (vehicleId === null || state.garage.some((v) => v.id === vehicleId) ? null : 'introuvable');
}
/** Ils sortent de la base, à pied ou au volant. Pas de place pour la voiture : à pied, `carId` null. Après `checkArrival`. */
export function startArrival(ctx: SimContext, manIds: EntityId[], vehicleId: EntityId | null): Arrival | null {
  const { state } = ctx, { mission } = state;
  if (!mission || checkArrival(state, manIds, vehicleId)) return null;
  const base = baseFor(state, mission, vehicleId !== null), before = mission.units.length;
  spawnTeam(ctx, mission, manIds, base.entrance, 0, base.homeZone);
  const crew = mission.units.slice(before);
  for (const u of crew) u.memo.venue = true;
  const car = vehicleId === null ? null : takeVehicle(ctx, vehicleId, base.vehicleSpawn, crew);
  return { unitIds: crew.map((u) => u.id), carId: car?.id ?? null };
}
/**
 * Fin de la venue. `reste` : ils suivent le joueur, comme les hommes partis avec lui. `rentre` : ils quittent la ville, voiture rangée ;
 * faux tant qu'ils ne sont pas tous dans la zone d'une base ouverte. Un homme à terre ou mort garde le sort que `economy` lui donne.
 * Visiteur : `reste`, il aide un moment puis repart seul ; `rentre`, toujours vrai, où qu'il soit : `visitors.ts` le raccompagne.
 */
export function endArrival(ctx: SimContext, unitIds: readonly EntityId[], how: 'reste' | 'rentre'): boolean {
  const { state } = ctx, all = (state.mission?.units ?? []).filter((u) => unitIds.includes(u.id) && isActive(u));
  const visitors = all.filter((u) => roleOf(u) !== undefined), units = all.filter((u) => !visitors.includes(u));
  for (const u of visitors) {
    if (how === 'reste' && roleOf(u) === 'vient') stayWith(ctx, u);
    else sendAway(ctx, u);
    delete u.memo.venue;
  }
  if (how === 'rentre') {
    const zones = openBases(state).map((b) => b.homeZone);
    if (units.some((u) => !zones.some((z) => inRect(u.pos, z)))) return false;
    for (const u of units) goHome(ctx, u);
  }
  for (const u of units) { delete u.memo.venue; u.memo.appele = true; }
  return true;
}
/** La sortie finit : ceux qu'il a appelés rentrent aussi, où qu'ils soient, sans perdre leur voiture. Pour `sortie.endSortie`. */
export function recallArrivals(ctx: SimContext, mission: MissionState): void {
  if (!PHONE_OPEN) return;
  foldScenes(ctx);
  const chief = mission.units.find((u) => u.manId === PLAYER_ID);
  for (const u of mission.units) {
    if (!isOnHisOwn(u) || !isActive(u) || u.vehicleId !== null && u.vehicleId === chief?.vehicleId) continue;
    // Un visiteur s'en va dans sa propre voiture : elle n'entre pas au garage du joueur.
    if (u.manId === null) vanish(ctx, u); else goHome(ctx, u);
    delete u.memo.venue;
  }
}
function goHome(ctx: SimContext, u: Unit): void {
  const car = vehicleById(ctx.state, u.vehicleId);
  if (car) { unloadVan(ctx, car); storeVehicle(ctx, car); }
  u.vehicleId = null;
  u.life = 'parti';
  ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
}

/**
 * Un ami, un livreur ou un acheteur entre dans la ville hors de vue, à pied ou dans sa voiture (`traffic.callVehicle`). `phone/trips.ts` le
 * conduit : à pied par `aller` ; sa voiture, elle, vient seule se garer près de `to` (`traffic.callStatus`), ne pas lui donner `conduire`.
 * `faction` « civil » en chemin, « equipe » avec `manId` null (`isGuest`) s'il reste aider. Venue oubliée ou trop longue : il repart.
 * null : pas de place, ou aucune entrée hors de vue ; à retenter.
 */
export function startVisitor(ctx: SimContext, who: Visitor): Arrival | null {
  return bringVisitor(ctx, who);
}
/** Où se retrouver : sur un trottoir accessible, loin de la police, à une ou deux rues de `near`, jamais chez un gang en guerre avec le joueur. Pure. */
export function meetingSpot(state: GameState, near: Vec2): Vec2 | null {
  return findMeeting(state, near);
}
