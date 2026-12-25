/**
 * Téléphone. Ceux qui viennent, attendent et repartent : visiteurs, acteurs d'une scène, hommes d'un piège. Propriétaire : dev-monde.
 * Scènes : `scenes.ts`. Rien ne tourne si `PHONE_OPEN` est faux.
 *
 * `Unit.memo.visite` dit où il en est : `vient` (conduit par `phone/trips.ts`), `reste` (il aide le joueur), `part` (raccompagné hors de vue),
 * `scene` et `charge` (`scenes.ts`). `visiteA` : depuis quand. `voiture` : la sienne. Tout est dans ces notes : une partie rechargée continue.
 * Un visiteur est un civil, sa mort est donc un crime comme un autre. Il ne passe dans l'équipe (`isGuest`) que pendant qu'il aide.
 */
import { AI, PHONE } from '../../data';
import { createAiState } from '../ai';
import { giveOrder } from '../combat';
import { PHONE_OPEN, distance, isActive, rectDistance, streetAt, toCell, vehicleById } from '../query';
import { callStatus, callVehicle, dismissVehicle } from '../traffic';
import {
  PLAYER_ID, type CharacterModelId, type EnemyId, type EntityId, type GameState, type GangId, type MapDef, type MissionState, type SimContext, type Unit,
  type Vec2, type VehicleId, type WayId,
} from '../types';
import { freeSpot, isWalkable, lineOfSight } from './geometry';
import { removeUnits } from './population';
import { otherEntries, roomFor, spawnEnemy } from './spawn';

/** Réglages, remplacés par `PHONE.rue` dès que la clé existe. Secondes et mètres. */
const DEFAULTS = {
  /** Visible jusque-là par quelqu'un de l'équipe, s'il n'y a pas de mur. Hors de vue, il faut encore cet écart. */
  sight: 45, apart: 14, vanishAfter: 2,
  /** À pied, personne ne part de plus loin que ça. */
  walkMax: 130,
  /** Venue que plus personne ne conduit, et venue la plus longue. */
  orphan: 10, visitMax: 600,
  /** Un ami qui aide : combien de temps, et l'écart où il abandonne. */
  helpTime: 240, helpLost: 80,
  /** Rendez-vous : distances du joueur, écarts avec un policier et avec la zone d'un gang. */
  meet: [25, 95], police: 35, gangGap: 14,
  /** Scènes : distances du joueur, mise en place, signal du combat, rayon de poursuite, abandon. */
  scene: [48, 115], stageRange: 115, notice: 14, chase: 40, lost: 65, lostTime: 20,
  /** Hommes d'un gang : seul, puis avec deux hommes ou plus à ses côtés. */
  thugs: 2, thugsMore: 3, hideRange: 14,
  /** Part de vie qui reste à celui que personne n'est venu aider. */
  hurt: 0.3,
  meetRange: 3.5, aloneRange: 25, copsRange: 7,
  /** Piège : durée de la charge, délai de la patrouille, distances d'arrivée. */
  trapTime: 90, trapPatrol: 6, trapHeat: 32, trapFrom: [24, 60],
  /** Radio : retard, durée d'une ligne, nombre de lignes. */
  radioLag: 20, radioKeep: 180, radioMax: 5,
};
export const RULES: typeof DEFAULTS = { ...DEFAULTS, ...(PHONE as { rue?: Partial<typeof DEFAULTS> }).rue };
/** Pas entre deux décisions, chacun à son tour. */
export const PERIOD = 10;
/** À pied, il marche ; après ce temps, il se presse. Pour laisser sa voiture partir avant de renoncer à elle. */
const HURRY = 60, BY_CAR = 45, DRIVE_HOME = 120;

export const roleOf = (u: Unit): unknown => u.memo.visite;
export const chiefOf = (m: MissionState): Unit | null => m.units.find((u) => u.manId === PLAYER_ID) ?? null;
/** Sortie du personnage en ville, ni finie, ni dans un lieu public. */
export function townOf(state: GameState): MissionState | null {
  const { mission } = state;
  return mission?.sortie?.player && !mission.outcome && mission.sortie.civic === null ? mission : null;
}

// --- Hors de vue ---------------------------------------------------------------------------

/** Ceux par qui le joueur voit. Un homme qui s'en va ne se regarde pas partir. */
const eyes = (m: MissionState, except: EntityId | null) => m.units.filter((u) => u.faction === 'equipe' && u.id !== except
  && (isActive(u) || u.manId === PLAYER_ID) && u.memo.visite !== 'part');
export function teamGapTo(m: MissionState, p: Vec2, except: EntityId | null = null): number {
  return eyes(m, except).reduce((min, u) => Math.min(min, distance(u.pos, p)), Infinity);
}
/** Personne de l'équipe ne voit ce point, et personne n'est tout près. */
export function isUnseen({ state, map }: Pick<SimContext, 'state' | 'map'>, m: MissionState, p: Vec2, except: EntityId | null = null, apart = RULES.apart): boolean {
  return eyes(m, except).every((u) => {
    const gap = distance(u.pos, p);
    return gap > RULES.sight || (gap >= apart && !lineOfSight(state, map, u.pos, p));
  });
}
/** On va à pied d'ici à là. Sans tracer le chemin : la case libre la plus proche, dans la même partie de la ville. */
export const reaches = (state: GameState, map: MapDef, from: Vec2, to: Vec2, within = 3): boolean => distance(freeSpot(state, map, to, from), to) <= within;
/** Entrée à pied : cachée, au plus près de `from`, sans dépasser `walkMax` jusqu'à `to`. `min` : jamais plus près de l'équipe. `away` : au moins à cet écart de `from`. */
export function entryFor(ctx: SimContext, m: MissionState, from: Vec2, to: Vec2, min = RULES.apart * 2, max = RULES.walkMax, away = 0): Vec2 | null {
  const { state, map } = ctx, ok = (p: Vec2) => isWalkable(state, map, toCell(p)) && distance(p, to) <= max && distance(p, from) >= away && teamGapTo(m, p) >= min && isUnseen(ctx, m, p);
  let tries = 6;
  for (const p of [from, ...otherEntries(ctx, from)]) {
    if (!ok(p)) continue;
    if (reaches(state, map, p, to)) return { ...p };
    if (--tries <= 0) break;
  }
  return null;
}
/** Une personne de plus, là où personne ne regarde. null : ville pleine, ou la case libre la plus proche est en vue. */
export function addPerson(ctx: SimContext, m: MissionState, enemy: EnemyId, at: Vec2, lookAt: Vec2, gang?: GangId): Unit | null {
  if (roomFor(ctx, m, 1) < 1) return null;
  const u = spawnEnemy(ctx, m, enemy, 'cible', at, null, lookAt, streetAt(ctx.map, at), gang);
  if (!isUnseen(ctx, m, u.pos)) { removeUnits(m, new Set([u.id])); return null; }
  // Au calme, la ville retire ceux d'une rue lointaine : ceux-ci ont quelque chose à faire.
  u.ai!.mode = 'mefiant';
  u.memo.visiteA = ctx.state.time.now;
  return u;
}

// --- Venir ---------------------------------------------------------------------------------

export interface Visitor {
  name: string; model: CharacterModelId; car: VehicleId | null;
  /** D'où il vient. null : le plus près possible. */
  from: Vec2 | null;
  /** Où il va. Absent : vers le joueur. */
  to?: Vec2 | null;
}
/** Avenue ou rue par où arrive une voiture venue de là. */
function wayFrom(map: MapDef, p: Vec2): WayId | null {
  return map.ways.reduce<{ id: WayId; gap: number } | null>((best, w) => {
    const gap = rectDistance(p, w.band);
    return best && best.gap <= gap ? best : { id: w.id, gap };
  }, null)?.id ?? null;
}
export function bringVisitor(ctx: SimContext, who: Visitor): { unitIds: EntityId[]; carId: EntityId | null } | null {
  const { state, map } = ctx, m = townOf(state), me = m && chiefOf(m);
  if (!PHONE_OPEN || !m || !me || !isActive(me)) return null;
  const to = who.to ?? me.pos, spot = entryFor(ctx, m, who.from ?? to, to);
  const u = spot && addPerson(ctx, m, 'habitant', spot, to);
  if (!u) return null;
  Object.assign(u, { name: who.name, model: who.model });
  Object.assign(u.memo, { visite: 'vient', venue: true });
  // Pas de place pour la voiture : il est déjà là, il finit à pied.
  const carId = who.car === null ? null
    : callVehicle(ctx, { model: who.car, role: 'contrat', to: { ...to }, from: wayFrom(map, who.from ?? to), siren: false, unitIds: [u.id] });
  if (carId !== null) u.memo.voiture = carId;
  return { unitIds: [u.id], carId };
}

// --- Rester, repartir ------------------------------------------------------------------------

/** Il aide le joueur : dans son camp, jusqu'à ce qu'il reparte de lui-même. */
export function stayWith({ state }: SimContext, u: Unit): void {
  u.faction = 'equipe';
  u.ai = null;
  u.memo.visite = 'reste';
  u.memo.visiteA = state.time.now;
}
/** Il s'en va : sa voiture si elle est là, sinon à pied, et il quitte la ville hors de vue. */
export function sendAway(ctx: SimContext, u: Unit): void {
  if (u.memo.visite === 'part' || !isActive(u)) return;
  back(ctx, u);
  if (u.ai) u.ai.mode = 'mefiant';
  u.memo.visite = 'part';
  u.memo.visiteA = ctx.state.time.now;
  if (u.vehicleId === null) giveOrder(ctx, u.id, { type: 'attendre' });
  const car = Number(u.memo.voiture ?? -1);
  if (callStatus(ctx.state, car)) dismissVehicle(ctx, car);
}
/** L'aide est finie : il redevient un passant comme un autre. */
function back(ctx: SimContext, u: Unit): void {
  if (u.faction !== 'equipe' || u.manId !== null) return;
  u.faction = 'civil';
  u.ai = createAiState(ctx, 'cible', u.pos, streetAt(ctx.map, u.pos));
}
/** Il quitte la ville, là, tout de suite. */
export function vanish(ctx: SimContext, u: Unit): void {
  u.vehicleId = null;
  u.life = 'parti';
  delete u.memo.venue;
  ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
}

/** Sa voiture ne démarre pas : coincée, ou de travers sur la chaussée. */
const isStill = (state: GameState, u: Unit): boolean => Math.abs(vehicleById(state, u.vehicleId)?.speed ?? 0) < 0.5;
function stepLeaving(ctx: SimContext, m: MissionState, u: Unit): void {
  const { state, map } = ctx, waited = state.time.now - Number(u.memo.visiteA), car = callStatus(state, Number(u.memo.voiture ?? -1));
  // `traffic` le rappelle à bord et retire la voiture avec lui.
  if (car === 'repart' && (u.vehicleId !== null ? waited < BY_CAR || !isStill(state, u) : waited < BY_CAR && u.order?.type !== 'fuir')) return;
  if (u.vehicleId !== null) {
    // Il a promené le joueur : il rentre chez lui au volant, et disparaît une fois loin des yeux.
    if (car === null && u.vehicleId === u.memo.voiture && waited < DRIVE_HOME) {
      const me = chiefOf(m)?.pos ?? u.pos;
      if (isUnseen(ctx, m, u.pos, u.id, RULES.sight)) {
        const own = vehicleById(state, u.vehicleId);
        // À l'arrêt et vide, `traffic` l'enlève.
        if (own) { Object.assign(own, { mode: 'gare', speed: 0, input: { throttle: 0, steer: 0, brake: false } }); state.traffic.gridVersion++; }
        vanish(ctx, u);
        return;
      }
      if (u.order?.type === 'conduire') return;
      const ends = map.roads.lanes.filter((l) => !l.next.length && l.junction === null).map((l) => l.points[l.points.length - 1]);
      const to = ends.sort((a, b) => distance(b, me) - distance(a, me))[0];
      if (to && !giveOrder(ctx, u.id, { type: 'conduire', to: { x: to.x, z: to.z } })) return;
    }
    giveOrder(ctx, u.id, { type: 'descendre' });
    return;
  }
  // Pas à l'instant où il tourne le coin : le joueur ferait deux pas et verrait une rue vide.
  if (!isUnseen(ctx, m, u.pos, u.id)) delete u.memo.cacheA;
  else if (state.time.now - Number(u.memo.cacheA ??= state.time.now) >= RULES.vanishAfter) { vanish(ctx, u); return; }
  if (u.order?.type === 'aller' && u.path.length && state.time.tick % (PERIOD * 8) >= PERIOD) return;
  const run = waited > HURRY, me = chiefOf(m)?.pos ?? u.pos;
  const exits = otherEntries(ctx, u.pos).filter((p) => distance(p, u.pos) > 4 && isUnseen(ctx, m, p, u.id));
  // Celle d'où il ne croise pas le joueur, de préférence. Il garde celle qu'il a choisie tant qu'elle est cachée.
  const kept = u.order?.type === 'aller' ? u.order.to : null;
  if (kept && u.path.length && isUnseen(ctx, m, kept, u.id)) return;
  const ahead = (p: Vec2) => distance(p, me) > distance(p, u.pos);
  for (const to of [...exits.filter(ahead), ...exits.filter((p) => !ahead(p))].slice(0, 6)) {
    // `fuir` dit à `traffic` qu'il ne remontera pas : sans quoi il serait rappelé à bord d'une voiture qui ne part plus.
    if (reaches(state, map, u.pos, to, 4) && !giveOrder(ctx, u.id, car === 'repart' ? { type: 'fuir', to } : { type: 'aller', to, run })) return;
  }
}

/** Ami à ses côtés : il suit. `fights` : c'est convenu, il s'en prend à ceux qui se battent tout près. Sinon il ne fait que se défendre. */
function stepHelper(ctx: SimContext, m: MissionState, u: Unit, fights: boolean): void {
  const { now } = ctx.state.time, me = chiefOf(m), gap = me ? distance(me.pos, u.pos) : Infinity;
  if (!me || me.life === 'mort' || gap > RULES.helpLost || now - Number(u.memo.visiteA) > RULES.helpTime) { sendAway(ctx, u); return; }
  if (u.vehicleId !== null) { giveOrder(ctx, u.id, { type: 'descendre' }); return; }
  const foe = fights && m.units.filter((o) => o.faction === 'gang' && isActive(o) && o.ai?.mode === 'combat' && o.visible && distance(o.pos, u.pos) <= AI.sightRange)
    .sort((a, b) => distance(a.pos, u.pos) - distance(b.pos, u.pos))[0];
  if (foe && !giveOrder(ctx, u.id, { type: 'tirer', targetId: foe.id })) return;
  if (gap > 5) giveOrder(ctx, u.id, { type: 'aller', to: { ...me.pos }, run: gap > 9 });
  else if (u.order?.type !== 'attendre') giveOrder(ctx, u.id, { type: 'attendre' });
}

/** Un pas, en ville. Les scènes sont conduites avant, par `stepScenes`. */
export function stepVisitors(ctx: SimContext, m: MissionState): void {
  const { state } = ctx, { tick, now } = state.time;
  for (const u of m.units) {
    if (u.memo.visite === undefined) continue;
    // Tombé en aidant : ce n'est pas un homme du clan, personne ne le ramène.
    if (!isActive(u)) { if (u.life !== 'parti') back(ctx, u); continue; }
    if ((tick + u.id) % PERIOD) continue;
    if (u.memo.visite === 'part') { stepLeaving(ctx, m, u); continue; }
    // Tant que sa venue existe, `phone/guests.ts` le conduit. Avec le joueur et sans marché, il est de son côté.
    const trip = state.phone.trips.find((t) => t.unitIds.includes(u.id)), since = now - Number(u.memo.visiteA);
    if (u.memo.visite === 'vient') {
      if ((!trip && since > RULES.orphan) || since > RULES.visitMax) sendAway(ctx, u);
      else if (trip?.stage === 'sur_place' && trip.dealId === null && trip.memo.fixe !== true) stayWith(ctx, u);
    // Venu l'aider, il le suit tant que dure sa venue : `phone/guests.ts` attend qu'il reparte pour la finir. Au volant ou venu prêter sa voiture, non.
    } else if (u.memo.visite === 'reste' && (!trip || trip.purpose === 'rejoindre' || trip.purpose === 'couvrir')) stepHelper(ctx, m, u, trip?.purpose !== 'rejoindre');
  }
}
