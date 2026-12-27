/**
 * Traverser une rue de gang en voiture ne lance rien : tant qu'on roule sans tirer, le gang regarde passer, même dans la zone à prendre. Arrêté
 * plus de `STOPPED` secondes, descendu, ou s'il vient de tirer, on redevient une cible comme une autre. Vaut pour le joueur, ses hommes et un
 * appelé du téléphone. Un gang qui se bat déjà contre l'équipe ne laisse passer personne d'autre que l'appelé.
 *
 * Note : `mission.memo.roule_<voiture>` = quand une voiture de l'équipe a roulé pour la dernière fois. Pour un appelé, `phone/trips.ts` note `arretA`.
 */
import { AI } from '../../data';
import { isActive, vehicleById } from '../query';
import type { Unit } from '../types';
import { shotAt } from './arrest';
import { type AiUnit, type Brain, alliesOf, contested, find, inTown, num } from './common';
import { provoked } from './feud';

// Réglages de structure, sans clé dans `src/data`.
const STOPPED = 6;
/** En dessous, en m/s, elle ne roule plus : le bout de l'élan ne compte pas. */
const ROLLS = 1;
const NOTE = 'roule_';

/** À chaque pas. Y monter donne le temps de partir. */
export function stepRides(b: Brain): void {
  if (!inTown(b)) return;
  const { memo } = b.mission, cars = new Set<string>();
  for (const o of b.active) {
    if (o.faction !== 'equipe' || o.vehicleId === null) continue;
    const key = NOTE + o.vehicleId, car = vehicleById(b.ctx.state, o.vehicleId);
    if (!car) continue;
    cars.add(key);
    if (typeof memo[key] !== 'number' || Math.abs(car.speed) > ROLLS) memo[key] = b.now;
  }
  for (const key of Object.keys(memo)) if (key.startsWith(NOTE) && !cars.has(key)) delete memo[key];
}

/** Un appelé qui ne fait que traverser : rien ne le distingue d'un passant, même arrêté dans un bouchon. */
export function guestPasses(b: Brain, o: Unit): boolean {
  if (o.memo.venue === undefined || o.vehicleId === null || b.now - shotAt(o) < AI.police.loseTrackAfter) return false;
  const trip = b.ctx.state.phone.trips.find((t) => t.unitIds.includes(o.id));
  if (!trip) return false;
  const driver = vehicleById(b.ctx.state, o.vehicleId)?.seats[0];
  return (trip.stage === 'route' && driver != null && trip.unitIds.includes(driver)) || b.now - Number(trip.memo.arretA) < STOPPED;
}
/** L'équipe en voiture devant ce gang. Un tir de n'importe qui à bord compte pour tous. */
export function drivesThrough(b: Brain, u: AiUnit, o: Unit): boolean {
  if (u.faction !== 'gang' || o.faction !== 'equipe' || o.vehicleId === null || !inTown(b)) return false;
  const rolled = b.mission.memo[NOTE + o.vehicleId];
  if (typeof rolled !== 'number' || b.now - rolled > STOPPED) return false;
  const seats = vehicleById(b.ctx.state, o.vehicleId)?.seats ?? [];
  if (seats.some((id) => { const r = find(b, id); return r !== null && b.now - shotAt(r) < AI.police.loseTrackAfter; })) return false;
  // Une prise ou une défense est en cours ici : la bataille est déjà lancée.
  return !contested(b, u.ai.streetId) && ![u, ...alliesOf(b, u)].some((x) => fightsTeam(b, x));
}
function fightsTeam(b: Brain, x: AiUnit): boolean {
  if (provoked(b, x)) return true;
  if (x.ai.mode !== 'combat' && x.ai.memo.hostile !== true && num(x, 'alerteA', -1) < 0) return false;
  const foe = find(b, x.ai.lastSeen?.unitId);
  return foe !== null && isActive(foe) && foe.faction === 'equipe';
}
