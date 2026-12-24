/**
 * Téléphone. Mettre dans la ville quelqu'un qui vient, et l'en retirer. Propriétaire : dev-monde. `phone/trips.ts` le conduit.
 *
 * Un homme part de la même base que « Appeler un homme » et suit les mêmes règles. En route, `unit.memo.venue` est vrai : `ai/squad.ts`
 * ne le dirige pas, il ne compte ni pour la zone de retour, ni pour le droit de rentrer. Rien ne se passe si `PHONE_OPEN` est faux.
 */
import { ACTIONS } from '../../data';
import { PHONE_OPEN, inRect, isActive, vehicleById } from '../query';
import { storeVehicle, takeVehicle } from '../traffic';
import type { CharacterModelId, EntityId, GameState, MissionState, RejectReason, SimContext, Unit, Vec2, VehicleId } from '../types';
import { checkSortieCommand } from './sortie';
import { isComing, spawnTeam } from './spawn';
import { currentBase, openBases, teamGap, type Base } from './turf';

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
 */
export function endArrival(ctx: SimContext, unitIds: readonly EntityId[], how: 'reste' | 'rentre'): boolean {
  const { state } = ctx, units = (state.mission?.units ?? []).filter((u) => unitIds.includes(u.id) && isActive(u));
  if (how === 'rentre') {
    const zones = openBases(state).map((b) => b.homeZone);
    if (units.some((u) => !zones.some((z) => inRect(u.pos, z)))) return false;
    for (const u of units) goHome(ctx, u);
  }
  for (const u of units) delete u.memo.venue;
  return true;
}
/** La sortie finit : ceux qui étaient encore en route rentrent aussi, sans perdre leur voiture. Pour `sortie.endSortie`. */
export function recallArrivals(ctx: SimContext, mission: MissionState): void {
  if (!PHONE_OPEN) return;
  for (const u of mission.units) if (isComing(u) && isActive(u)) { goHome(ctx, u); delete u.memo.venue; }
}
function goHome(ctx: SimContext, u: Unit): void {
  const car = vehicleById(ctx.state, u.vehicleId);
  if (car) storeVehicle(ctx, car);
  u.vehicleId = null;
  u.life = 'parti';
  ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
}

/**
 * Vague 3 (dev-monde). Un ami, un livreur ou un receleur vient de `from`, à pied ou dans sa voiture (`traffic.callVehicle`). Ce n'est pas
 * un homme du clan : `faction` « equipe » avec `manId` null (`isGuest`), il aide sans compter dans l'équipe. null : pas de place.
 */
export function startVisitor(
  _ctx: SimContext, _who: { name: string; model: CharacterModelId; car: VehicleId | null; from: Vec2 | null },
): Arrival | null {
  return null;
}
/** Vague 3. Où se retrouver : sur un trottoir accessible, hors du regard de la police, à une ou deux rues de `near`. Pure. */
export function meetingSpot(_state: GameState, _near: Vec2): Vec2 | null {
  return null;
}
