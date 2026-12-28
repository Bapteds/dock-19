/**
 * Secours : appel, trajet, scène, départ. Loin du joueur, des heures ; près de lui, un vrai véhicule et son équipage.
 * L'heure prévue fait toujours foi : un véhicule bloqué, volé ou disparu n'arrête pas la suite.
 */
import { CRIME, HOMES, PEOPLE } from '../../data';
import { giveOrder } from '../combat';
import { addReputation } from '../crowd';
import { removeBody, setFate } from '../npc';
import { distance, districtAt, isActive, isUpstairs, newId, toCell, unitById, vehicleById } from '../query';
import { bodyDistance, callStatus, callVehicle, dismissVehicle, holdVehicle } from '../traffic';
import type { CaseFile, EmergencyCall, EmergencyKind, EnemyId, EntityId, GameState, SimContext, Unit, VehicleId, Vec2 } from '../types';
import { floorOf, isWalkable, roomFor } from '../world';
import { tripTime } from '../world/home/trips';
import { askAround } from './discover';
import { actorOf, dropUnits, sendAway, spawnActor, walkTo } from './actors';
import { goDown, goUp, isTucked, stepLeavers, tripOf, untuck } from './climb';
import { atFloor, gap, homeAt, streetSide } from './place';
import { bareFace, showsFace } from './sight';
import { GRAVITY, RESPONSE, addStep, inSight, inline, isNear, isOpen, lastAct, makeKnown, num, outing, putClue, range, sceneOf } from './common';

const E = CRIME.emergency;
/** Pas entre deux regards sur les secours. */
const EVERY = 10;
/** Tant qu'elle attend, l'ambulance n'est jamais annoncée plus tôt que cela, en secondes. */
const LEAST = 5;

const MODELS: Record<EmergencyKind, VehicleId> = {
  ambulance: 'ambulance', police: 'voiture_police', inspecteur: 'voiture_a', technique: 'voiture_police', pompiers: 'camion_pompiers', depanneuse: 'depanneuse',
};
const CREW: Record<EmergencyKind, EnemyId> = {
  ambulance: 'secouriste', police: 'agent', inspecteur: 'inspecteur', technique: 'technicien', pompiers: 'pompier', depanneuse: 'habitant',
};
const ARRIVED: Record<EmergencyKind, string> = {
  ambulance: "L'ambulance arrive.", police: 'La police arrive.', inspecteur: "L'inspecteur arrive.",
  technique: "L'équipe technique relève les indices.", pompiers: 'Les pompiers arrivent.', depanneuse: "La dépanneuse emporte l'épave.",
};
/** Déjà là pour une autre affaire du même endroit. */
const HERE: Partial<Record<EmergencyKind, string>> = {
  ambulance: "L'ambulance est déjà sur place.", police: 'Les agents déjà sur place prennent aussi cette affaire.', inspecteur: "L'inspecteur, déjà sur place, prend aussi cette affaire.",
  pompiers: 'Les pompiers sont déjà sur place.',
};

/** Réponse à la mesure de l'affaire : ce qu'une voiture de police vient faire là. Deux affaires au même endroit : la plus grave décide. */
export type Response = (typeof RESPONSE)['meurtre'];
export function responseTo({ crime }: GameState, call: Pick<EmergencyCall, 'id' | 'caseId' | 'pos' | 'arrivesAt'>): Response {
  let worst = Infinity;
  for (const c of crime.cases) {
    // Une vieille affaire voisine ne compte plus.
    const here = c.id === call.caseId || (isOpen(c) && c.discovery.stage === 'trouve' && num(c.memo, 'signaleA', -Infinity) >= call.arrivesAt - E.stay.police && gap(c.pos, call.pos) < E.stopRange);
    if (here) worst = Math.min(worst, GRAVITY.indexOf(c.kind));
  }
  if (worst < Infinity) return RESPONSE[GRAVITY[worst]];
  // Sans dossier : du bruit, un accident (`accident.ts`), ou bien un corps inconnu ou une perquisition.
  return crime.memo[`bruit_${call.id}`] === true || crime.memo[`constat_${call.id}`] === true ? RESPONSE.bruit : RESPONSE.meurtre;
}
/** La police a posé un ruban autour de cet appel. Pour `render`, et `crowd` qui ne le passe pas. À un étage, la rue reste libre. */
export const isTaped = (state: GameState, call: EmergencyCall): boolean => call.kind === 'police' && call.status === 'sur_place' && !isUpstairs(call.pos) && responseTo(state, call).tape;
/** Les agents de cet appel écartent les curieux. Pour `ai`. */
export const clearsCrowd = (state: GameState, call: EmergencyCall): boolean => call.kind === 'police' && responseTo(state, call).clear;
const arrivalText = (r: Response): string => (r.tape ? 'La police arrive, pose un ruban et éloigne les curieux.'
  : r.clear ? 'La police arrive, éloigne les curieux et interroge les témoins.' : 'Une voiture de police passe. Les agents constatent, prennent des notes et repartent.');

/** La même arrivée, dans un immeuble. */
const upstairsText = (call: EmergencyCall, r: Response): string => (call.kind !== 'police' ? `${ARRIVED[call.kind].slice(0, -1)} ${atFloor(call.pos)}.`
  : `La police ${floorOf(call.pos) ? 'arrive, monte' : 'entre'} ${atFloor(call.pos)}${r.tape ? ', bloque le passage' : ''} et ${r.clear ? 'interroge les voisins' : 'prend des notes'}.`);

/** Bouts de la voie d'où ils viennent. */
function entryOf(ctx: SimContext, kind: EmergencyKind, pos: Vec2): Vec2 {
  const way = ctx.map.ways.find((w) => w.id === (E.from[kind] ?? E.from.police)) ?? ctx.map.ways[0], { band, axis } = way;
  const ends = axis === 'z'
    ? [{ x: band.cx + band.w / 2, z: band.cz + 1 }, { x: band.cx + band.w / 2, z: band.cz + band.d - 1 }]
    : [{ x: band.cx + 1, z: band.cz + band.d / 2 }, { x: band.cx + band.w - 1, z: band.cz + band.d / 2 }];
  return distance(ends[0], pos) <= distance(ends[1], pos) ? ends[0] : ends[1];
}
/** Temps de trajet, par les rues : on tourne à angle droit. */
export function travelTime(ctx: SimContext, kind: EmergencyKind, pos: Vec2): number {
  const from = entryOf(ctx, kind, pos);
  // À un étage, il faut encore monter.
  return Math.max(E.minDelay, (Math.abs(from.x - pos.x) + Math.abs(from.z - pos.z)) / E.speed) + (isUpstairs(pos) ? tripTime(null, floorOf(pos), 'ascenseur') : 0);
}

export function callEmergency(ctx: SimContext, kind: EmergencyKind, pos: Vec2, caseId: EntityId | null, calledBy: string | null): void {
  const { state } = ctx, { crime, time } = state;
  // Déjà en route ou sur place : on n'en envoie pas un second.
  const same = crime.calls.find((c) => c.kind === kind && c.status !== 'repart' && (caseId !== null && c.caseId === caseId || gap(c.pos, pos) < E.stopRange));
  if (same) {
    const file = same.caseId === caseId ? null : crime.cases.find((c) => c.id === caseId) ?? null;
    // Venus pour du bruit, ils découvrent une affaire : la patrouille devient la sienne.
    if (caseId !== null && same.caseId === null && (crime.memo[`bruit_${same.id}`] === true || crime.memo[`constat_${same.id}`] === true)) { same.caseId = caseId; delete crime.memo[`bruit_${same.id}`]; delete crime.memo[`constat_${same.id}`]; }
    // Déjà là pour moins grave : ils restent le temps qu'il faut.
    if (kind === 'police' && same.status === 'sur_place') same.leavesAt = Math.max(same.leavesAt, time.now + stayOf(state, same));
    // Une affaire de plus au même endroit : ils s'en chargent aussi, tout de suite ou en arrivant.
    if (file && file.memo[`pris_${kind}`] !== same.id) {
      file.memo[`pris_${kind}`] = same.id;
      if (same.status === 'sur_place') attend(ctx, same, file, true);
    }
    return;
  }
  if (crime.calls.length >= E.maxCalls) return;
  const arrivesAt = time.now + travelTime(ctx, kind, pos);
  const call: EmergencyCall = {
    id: newId(ctx.state), kind, caseId, pos: { ...pos }, calledBy, status: 'route', arrivesAt, leavesAt: arrivesAt + E.stay[kind],
    vehicleId: null, unitIds: [], patientId: null,
  };
  crime.calls.push(call);
  ctx.emit({ type: 'emergency_called', callId: call.id, kind, pos: { ...pos }, arrivesAt });
  if (!underFire(ctx, call)) drive(ctx, call);
}

/** Toutes les affaires dont cet équipage s'occupe : la sienne, et celles du même endroit (`memo.pris_<secours>`). Pour `ai` aussi. */
export const casesOf = ({ crime }: GameState, call: EmergencyCall): CaseFile[] => crime.cases.filter((c) => c.id === call.caseId || c.memo[`pris_${call.kind}`] === call.id);

const crewOf = (state: GameState, call: EmergencyCall): number => (call.kind === 'police' ? responseTo(state, call).crew : E.crew[call.kind]);
const stayOf = (state: GameState, call: EmergencyCall): number => (call.kind === 'police' ? responseTo(state, call).stay : E.stay[call.kind]);

// --- Sous les tirs ---------------------------------------------------------------------------

/** On tire encore là-bas, ou un gang s'y bat : les secouristes n'y vont pas. La police, si. */
function underFire({ state }: SimContext, call: EmergencyCall): boolean {
  if (call.kind !== 'ambulance') return false;
  const { memo } = state.crime, { range: reach, calm } = E.fire;
  if (state.time.now - num(memo, 'tirA', -Infinity) < calm && distance({ x: num(memo, 'tirX'), z: num(memo, 'tirZ') }, call.pos) <= reach) return true;
  return !!outing(state)?.units.some((u) => u.faction === 'gang' && isActive(u) && u.ai?.mode === 'combat' && distance(u.pos, call.pos) <= reach);
}
/** Retient l'ambulance en route tant que ça tire, à l'écart mais en vue. Vrai si elle attend. */
function waitForCalm(ctx: SimContext, call: EmergencyCall, file: CaseFile | null): boolean {
  const { state } = ctx, { memo } = state.crime, { now } = state.time, key = `attend_${call.id}`, dt = EVERY * ctx.dt;
  if (call.kind !== 'ambulance') return false;
  const car = vehicleById(state, call.vehicleId), gap = car ? distance(car.pos, call.pos) : 0, [near, far] = E.fire.standoff;
  if (!underFire(ctx, call)) {
    if (memo[key] !== true) return false;
    delete memo[key];
    if (car) holdVehicle(state, call.vehicleId, false, dt);
    else { call.arrivesAt = now + travelTime(ctx, call.kind, call.pos); drive(ctx, call); }
    if (file) addStep(ctx, file, 'ambulance', null, "Les tirs ont cessé : l'ambulance s'approche.");
    return false;
  }
  if (memo[key] !== true) {
    memo[key] = true;
    if (file) addStep(ctx, file, 'ambulance', null, "On tire encore : l'ambulance attend à l'écart.");
  }
  call.arrivesAt = Math.max(call.arrivesAt + dt, now + LEAST);
  // Déjà trop près pour s'arrêter à l'écart : elle finit sa route.
  if (car) holdVehicle(state, call.vehicleId, gap >= near && gap <= far, dt);
  return !car || gap >= near;
}

/** Sous les yeux du joueur, une voiture de plus ne pourrait pas venir : trop de secours roulent déjà. */
export const carsBusy = ({ state }: SimContext, pos: Vec2): boolean =>
  isNear(state, pos, E.liveRange) && state.crime.calls.filter((c) => c.vehicleId !== null).length >= E.maxVehicles;

/** Près du joueur, le véhicule vient vraiment, avec son équipage. Sinon, rien ne change : l'heure suffit. */
function drive(ctx: SimContext, call: EmergencyCall): void {
  const { state } = ctx, mission = outing(state), n = crewOf(state, call);
  if (!mission || !isNear(state, call.pos, E.liveRange) || state.crime.calls.filter((c) => c.vehicleId !== null).length >= E.maxVehicles) return;
  if (roomFor(ctx, mission, n) < n) return;
  const from = entryOf(ctx, call.kind, call.pos), door = streetSide(ctx.map, call.pos), crew: Unit[] = [];
  for (let i = 0; i < n; i++) {
    const u = spawnActor(ctx, mission, CREW[call.kind], from, door);
    if (u) crew.push(u);
  }
  const unitIds = crew.map((u) => u.id);
  call.vehicleId = crew.length ? callVehicle(ctx, { model: MODELS[call.kind], role: 'secours', to: door, from: E.from[call.kind] ?? null, siren: call.kind === 'police' ? responseTo(state, call).siren : call.kind !== 'depanneuse', unitIds }) : null;
  if (call.vehicleId === null) dropUnits(mission, unitIds);
  else call.unitIds = unitIds;
}

/** Ils sont là depuis un moment et le joueur revient, ou aucun véhicule n'a pu venir : l'équipage apparaît hors de vue, près de la scène. */
function onFoot(ctx: SimContext, call: EmergencyCall): void {
  const mission = outing(ctx.state);
  if (!mission || call.unitIds.length || call.leavesAt - ctx.state.time.now < E.minDelay / 2 || !isNear(ctx.state, call.pos, E.liveRange)) return;
  for (let i = 0; i < crewOf(ctx.state, call); i++) {
    const u = spawnActor(ctx, mission, CREW[call.kind], streetSide(ctx.map, call.pos), streetSide(ctx.map, call.pos));
    if (u) call.unitIds.push(u.id);
  }
}

export function stepEmergency(ctx: SimContext): void {
  const { state } = ctx, { crime, time } = state;
  readAttacks(ctx);
  if (time.tick % EVERY) return;
  const mission = outing(state);
  stepLeavers(ctx);
  for (const call of [...crime.calls]) {
    // Fin de sortie : véhicules et équipages n'existent plus, les heures restent.
    call.unitIds = mission ? call.unitIds.filter((id) => unitById(state, id) !== null || tripOf(state, id) !== null) : [];
    // Volé, brûlé ou abandonné : ce n'est plus leur véhicule, ils finissent à pied.
    const stage = callStatus(state, call.vehicleId);
    if (stage === null) call.vehicleId = null;
    const file = crime.cases.find((c) => c.id === call.caseId) ?? null;
    if (call.status === 'route') {
      if (waitForCalm(ctx, call, file)) continue;
      const high = isUpstairs(call.pos) && stage === 'sur_place';
      if ((high ? climb(ctx, call) : stage === 'sur_place') || time.now >= call.arrivesAt + (high || stage === 'route' ? E.grace : 0)) arrive(ctx, call);
    } else if (call.status === 'sur_place') {
      // La police garde la scène jusqu'au départ des autres.
      const held = call.kind === 'police' ? casesOf(state, call).map((c) => c.id) : [];
      if (crime.calls.some((c) => c.caseId !== null && held.includes(c.caseId) && c.kind !== 'police' && c.status !== 'repart')) {
        call.leavesAt = Math.max(call.leavesAt, time.now + 5);
      }
      if (time.now >= call.leavesAt) { if (comeDown(ctx, call, file)) leave(ctx, call, file); }
      else if (stage !== 'route') { onFoot(ctx, call); work(ctx, call, file); }
    } else {
      // `traffic` rappelle l'équipage et retire tout hors de vue. L'appel reste jusque-là : c'est encore un vrai véhicule.
      if (call.vehicleId !== null && time.now < call.leavesAt + E.boardTime) continue;
      if (call.vehicleId === null) for (const id of call.unitIds) if (actorOf(ctx, id)) sendAway(ctx, id);
      crime.calls = crime.calls.filter((c) => c !== call);
      delete crime.memo[`attaque_${call.id}`];
      delete crime.memo[`attend_${call.id}`];
      delete crime.memo[`bruit_${call.id}`];
      delete crime.memo[`constat_${call.id}`];
      delete crime.memo[`descend_${call.id}`];
      ctx.emit({ type: 'emergency_left', callId: call.id, kind: call.kind, pos: { ...call.pos } });
    }
  }
}

function arrive(ctx: SimContext, call: EmergencyCall): void {
  const { now } = ctx.state.time;
  call.status = 'sur_place';
  call.leavesAt = now + stayOf(ctx.state, call);
  ctx.emit({ type: 'emergency_arrived', callId: call.id, kind: call.kind, pos: { ...call.pos } });
  for (const file of casesOf(ctx.state, call)) attend(ctx, call, file, false);
}
/** L'équipage est là pour cette affaire. `late` : il y était déjà pour une autre. */
function attend(ctx: SimContext, call: EmergencyCall, file: CaseFile, late: boolean): void {
  const { now } = ctx.state.time;
  addStep(ctx, file, call.kind, null, (late && HERE[call.kind]) || (isUpstairs(call.pos) ? upstairsText(call, responseTo(ctx.state, call)) : call.kind === 'police' ? arrivalText(responseTo(ctx.state, call)) : ARRIVED[call.kind]));
  // Il voit les secours arriver : il sait qu'il y a une affaire, et peut remonter la chaîne.
  if (inSight(ctx.state, call.pos) || inSight(ctx.state, streetSide(ctx.map, call.pos))) makeKnown(ctx, file);
  const { memo } = file;
  if (call.kind === 'police') askAround(ctx, file);
  callExperts(ctx, file);
  // L'inspecteur est là : l'enquête peut commencer.
  if (call.kind === 'inspecteur') memo.enqueteA = now;
  if (call.kind === 'ambulance' && typeof memo.patient === 'number') call.patientId ??= memo.patient;
  if (call.kind === 'technique') {
    if (file.memo.corps === true || file.bodyId !== null) putClue(ctx, file, { kind: 'corps', ref: null, label: 'Le corps a été examiné.' });
    for (const c of file.clues) if (c.kind === 'trace' || c.kind === 'corps') collect(c);
  }
}
/** La police est sur place et le crime constaté : elle fait venir l'inspecteur, puis la technique, si l'affaire le mérite. Une seule fois chacun. */
export function callExperts(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { memo } = file, { now } = state.time;
  if (file.discovery.stage !== 'trouve') return;
  if (!state.crime.calls.some((c) => c.kind === 'police' && c.status === 'sur_place' && (c.caseId === file.id || gap(c.pos, sceneOf(ctx.map, file)) < E.stopRange))) return;
  for (const who of ['inspecteur', 'technique'] as const) if (RESPONSE[file.kind][who] && memo[`${who}A`] === undefined) memo[`${who}A`] = now + E.after[who];
}
const collect = (c: CaseFile['clues'][number]): void => { c.collected = true; };

// --- Dans un immeuble -----------------------------------------------------------------------

/** Ceux qui montent. Les derniers gardent la porte et le véhicule, mais jamais plus de la moitié ; seul, il monte. */
const climbers = (call: EmergencyCall): EntityId[] => call.unitIds.slice(0, call.unitIds.length - Math.min(HOMES.tower.pursuit.hallKeep, Math.floor(call.unitIds.length / 2)));
/**
 * Les fait monter. Vrai dès que l'un d'eux y est, ou qu'il n'y a personne à attendre. La voiture est souvent là bien avant l'heure annoncée : ils
 * attendent devant la porte, puis partent juste à temps pour être à l'étage à l'heure dite.
 */
function climb(ctx: SimContext, call: EmergencyCall): boolean {
  if (ctx.state.time.now < call.arrivesAt - tripTime(null, floorOf(call.pos), 'ascenseur')) {
    const door = streetSide(ctx.map, call.pos);
    for (const id of call.unitIds) { const u = actorOf(ctx, id); if (u) walkTo(ctx, u, door, call.pos); }
    return false;
  }
  const up = climbers(call).filter((id) => tripOf(ctx.state, id) !== null || actorOf(ctx, id) !== null);
  return !up.length || up.map((id) => { const u = actorOf(ctx, id); return u !== null && goUp(ctx, u, call.pos); }).some(Boolean);
}
/** Fini là-haut : l'ambulance emporte d'abord les siens, puis tous redescendent. Vrai quand ils sont dans la rue, ou trop longs. */
function comeDown(ctx: SimContext, call: EmergencyCall, file: CaseFile | null): boolean {
  const { memo } = ctx.state.crime, { now } = ctx.state.time, key = `descend_${call.id}`;
  if (!isUpstairs(call.pos)) return true;
  if (typeof memo[key] !== 'number') { memo[key] = now; if (call.kind === 'ambulance') evacuateAll(ctx, call, file); }
  return call.unitIds.map((id) => goDown(ctx, id)).every(Boolean) || now >= num(memo, key) + E.boardTime;
}
/** Une place debout près de `at`, sur le palier. */
function besideIt({ state, map }: SimContext, at: Vec2, angle: number): Vec2 {
  const p: Vec2 = { ...at, x: at.x + Math.sin(angle) * 1.2, z: at.z + Math.cos(angle) * 1.2 };
  return isWalkable(state, map, toCell(p)) ? p : at;
}

/** Chacun à sa place. Tout est simple : aller, regarder, soigner. */
function work(ctx: SimContext, call: EmergencyCall, file: CaseFile | null): void {
  const { state } = ctx, patient = unitById(state, call.patientId), { x, z } = call.pos;
  // Sans foule à écarter, les agents regardent le lieu au lieu de le garder.
  const guards = clearsCrowd(state, call), high = isUpstairs(call.pos), door = streetSide(ctx.map, call.pos), up = high ? climbers(call) : [];
  call.unitIds.forEach((id, i) => {
    const u = actorOf(ctx, id);
    if (!u) return;
    if (high && !up.includes(id)) { walkTo(ctx, u, door, call.pos); return; }
    if (high && (!goUp(ctx, u, call.pos) || isTucked(u))) return;
    if (call.kind === 'ambulance' && patient && patient.life === 'a_terre' && patient.carriedBy === null) {
      const order = patient.stabilized ? { type: 'porter' as const, targetId: patient.id } : { type: 'soigner' as const, targetId: patient.id };
      if (i === 0 && u.order?.type !== order.type && giveOrder(ctx, u.id, order) === null) return;
      if (i === 0 && u.order?.type === order.type) return;
    }
    if (u.carrying !== null) return;
    const angle = (i / Math.max(1, call.unitIds.length)) * 2 * Math.PI + call.id;
    const r = guards ? E.tapeRadius : call.kind === 'inspecteur' ? 2.5 : 1.5;
    const trace = call.kind === 'technique' && file ? state.crime.traces.filter((t) => t.caseId === file.id && (high ? gap(t.pos, call.pos) < Infinity && homeAt(ctx.map, t.pos) === null : t.outside))[(i + Math.floor(state.time.now / 15)) % 8] : undefined;
    if (high) { walkTo(ctx, u, trace?.pos ?? besideIt(ctx, call.pos, angle), call.pos); return; }
    walkTo(ctx, u, trace?.pos ?? { x: x + Math.sin(angle) * r, z: z + Math.cos(angle) * r }, guards ? { x: x + Math.sin(angle) * 20, z: z + Math.cos(angle) * 20 } : call.pos);
  });
  // Une fois par passage, l'agent interroge quelqu'un du coin.
  // Avec un vrai véhicule, `ai` s'en charge.
  if (call.kind === 'police' && call.vehicleId === null && file && file.memo.interroge !== true && call.leavesAt - state.time.now < stayOf(state, call) - 15) {
    file.memo.interroge = true;
    const who = file.discovery.byId;
    if (who !== null && inSight(state, call.pos)) ctx.emit({ type: 'person_acts', personId: who, pos: { ...call.pos }, act: 'interroge' });
  }
}

function leave(ctx: SimContext, call: EmergencyCall, file: CaseFile | null): void {
  call.status = 'repart';
  call.leavesAt = ctx.state.time.now;
  if (call.kind === 'ambulance' && !isUpstairs(call.pos)) evacuateAll(ctx, call, file);
  if (call.vehicleId !== null) dismissVehicle(ctx, call.vehicleId);
}
/** Deux affaires au même endroit partagent la même ambulance. */
function evacuateAll(ctx: SimContext, call: EmergencyCall, file: CaseFile | null): void {
  for (const c of ctx.state.crime.cases) if (c === file || (c.discovery.stage === 'trouve' && gap(sceneOf(ctx.map, c), call.pos) < E.stopRange)) evacuate(ctx, c);
}

/** Le blessé part à l'hôpital, ou le corps est emporté couvert. */
function evacuate(ctx: SimContext, file: CaseFile): void {
  const { state, rng } = ctx, { memo } = file, { now } = state.time;
  const personId = file.victim?.personId ?? null, name = file.victim?.name ?? 'La victime';
  if (file.kind === 'agression' && typeof memo.patient === 'number') {
    const u = unitById(state, memo.patient);
    delete memo.patient;
    if (u?.life === 'mort') return;
    carryOff(ctx, u);
    if (rng.chance(E.surviveChance)) {
      if (personId) setFate(ctx, personId, 'hopital', now + range(ctx, E.hospital), file.id);
      addStep(ctx, file, 'ambulance', personId, `${name} part à l'hôpital et va s'en sortir.`);
      // Remis, il raconte ce qu'il a vu.
      if (file.byPlayer) putClue(ctx, file, { kind: 'temoin', ref: personId, label: `${name} peut parler à l'hôpital.`, link: bareFace(file) ? `${inline(name)} t'a reconnu` : null });
    } else {
      file.kind = 'meurtre';
      // La police est encore là : l'équipe technique vient aussi.
      callExperts(ctx, file);
      if (personId) setFate(ctx, personId, 'mort', now + range(ctx, PEOPLE.replace.after), file.id);
      addStep(ctx, file, 'ambulance', personId, `${name} n'a pas survécu.`);
    }
    return;
  }
  const own = remainsOf(ctx, file);
  if (!own.length) return;
  addStep(ctx, file, 'ambulance', personId, 'Le corps est emporté, couvert.');
  for (const id of own) removeBody(ctx, id);
  memo.emporte = true;
}
/** Corps de cette affaire encore dans la ville. */
export function bodiesOf(ctx: SimContext, file: CaseFile): EntityId[] {
  return ctx.state.npc.bodies.filter((b) => b.id === file.bodyId || file.memo[`corps_${b.id}`] === true).map((b) => b.id);
}
/** Ceux qui sont sur la scène : pas celui qu'on porte, ni celui qu'on a caché ailleurs. */
function remainsOf(ctx: SimContext, file: CaseFile): EntityId[] {
  const { npc, player } = ctx.state, at = sceneOf(ctx.map, file), { mergeRange } = CRIME.cases;
  return bodiesOf(ctx, file).filter((id) => {
    const b = npc.bodies.find((o) => o.id === id)!;
    return player.bodyId !== id && b.vehicleId === null && Math.min(gap(b.pos, at), gap(b.pos, file.pos)) <= mergeRange;
  });
}
/** Un mort de plus après le passage de l'ambulance : elle revient, une fois le calme revenu. Au bout de quelques essais, sans témoin. */
export function stepRemains(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { memo } = file, { now } = state.time;
  if (file.discovery.stage !== 'trouve' || now < num(memo, 'relanceA') || now - lastAct(file) < E.calm) return;
  if (state.crime.calls.some((c) => c.kind === 'ambulance' && gap(c.pos, sceneOf(ctx.map, file)) < E.stopRange)) return;
  const own = remainsOf(ctx, file), tries = num(memo, 'relances');
  if (!own.length) return;
  memo.relanceA = now + E.calm;
  memo.relances = tries + 1;
  if (tries < E.returns) callEmergency(ctx, 'ambulance', sceneOf(ctx.map, file), file.id, null);
  else if (!inSight(state, file.pos)) for (const id of own) removeBody(ctx, id);
}
/** Le dossier s'efface : ses corps ne doivent pas être « trouvés » une seconde fois. Faux tant que le joueur en porte un. */
export function forgetBodies(ctx: SimContext, file: CaseFile): boolean {
  const own = bodiesOf(ctx, file);
  if (own.includes(ctx.state.player.bodyId ?? -1)) return false;
  for (const id of own) removeBody(ctx, id);
  return true;
}
/** Le blessé monte dans l'ambulance : son unité quitte la rue avec elle. */
export function carryOff(ctx: SimContext, patient: Unit | null): void {
  const { mission } = ctx.state;
  if (!patient || !mission) return;
  const carrier = unitById(ctx.state, patient.carriedBy);
  if (carrier) { carrier.carrying = null; carrier.order = null; }
  dropUnits(mission, [patient.id]);
}

/** Balle perdue : il visait quelqu'un ou quelque chose d'autre. Un coup, une bouteille ou un pare-chocs n'est jamais perdu. */
function isStray(ctx: SimContext, byId: EntityId, unitId: EntityId | null, vehicleId: EntityId | null): boolean {
  const { state } = ctx, shots = ctx.events.flatMap((e) => (e.type === 'shot' && e.shooterId === byId ? [e] : []));
  const target = unitById(state, unitId), car = vehicleById(state, vehicleId);
  return shots.length > 0 && shots.every((s) => {
    if (s.targetId !== null && (s.targetId === unitId || (car !== null && car.seats.includes(s.targetId)))) return false;
    // Tiré vers un point : c'est eux qu'il avait au bout du canon, ou non.
    return s.targetId !== null || !((target && distance(target.pos, s.aim) <= E.fire.aimSlack) || (car && bodyDistance(car, s.aim) <= E.fire.aimSlack));
  });
}

/** S'en prendre à des secouristes : une fois par équipage, et tout le quartier le retient. */
function readAttacks(ctx: SimContext): void {
  const { state } = ctx, { calls, memo } = state.crime;
  for (const e of ctx.events) if (e.type === 'shot') {
    Object.assign(memo, { tirA: Math.round(state.time.now), tirX: Math.round(e.from.x), tirZ: Math.round(e.from.z) });
    if (isUpstairs(e.from)) memo.tirN = e.from.level!; else delete memo.tirN;
  }
  if (!calls.length) return;
  for (const e of [...ctx.events]) {
    const hurt = e.type === 'unit_hit' ? e.unitId : null, car = e.type === 'vehicle_hit' ? e.vehicleId : null;
    if (hurt === null && car === null) continue;
    const by = unitById(state, e.type === 'unit_hit' || e.type === 'vehicle_hit' ? e.attackerId : null);
    if (by?.faction !== 'equipe') continue;
    // Un agent qui a déjà quitté la scène pour l'interpeller est un policier comme un autre.
    const crew = hurt !== null && unitById(state, hurt)?.ai?.role === 'secours';
    const call = calls.find((c) => (crew && c.unitIds.includes(hurt)) || (car !== null && c.vehicleId === car));
    if (!call || state.crime.memo[`attaque_${call.id}`] === true || isStray(ctx, by.id, hurt, car)) continue;
    state.crime.memo[`attaque_${call.id}`] = true;
    ctx.emit({ type: 'emergency_attacked', callId: call.id, kind: call.kind, pos: { ...call.pos } });
    addReputation(ctx, districtAt(ctx.map, call.pos), E.attackReputation, 'secours');
    const file = state.crime.cases.find((c) => c.id === call.caseId);
    if (file) putClue(ctx, file, { kind: 'temoin', ref: `secours_${call.id}`, label: 'Les secours ont été attaqués devant tout le monde.', link: showsFace(state, by.manId === null ? [] : [by.manId]) ? 'les secours que tu as attaqués t\'ont vu' : null });
    // Les agents de la scène redeviennent de vrais policiers : `ai` les conduit. Les autres s'enfuient.
    for (const id of call.unitIds) {
      const u = unitById(state, id);
      if (!u || !isActive(u) || !u.ai) continue;
      untuck(u);
      if (u.enemy === 'agent') { u.faction = 'police'; u.ai.role = 'police'; } else sendAway(ctx, id);
    }
    call.unitIds = call.unitIds.filter((id) => unitById(state, id)?.ai?.role === 'secours');
    call.leavesAt = Math.min(call.leavesAt, state.time.now + E.minDelay);
  }
}

/** Inspecteur puis technique, appelés par la police une fois sur place. Rien à attendre du joueur. */
export function stepScene(ctx: SimContext, file: CaseFile): void {
  const { now } = ctx.state.time, at = sceneOf(ctx.map, file);
  for (const kind of ['inspecteur', 'technique'] as const) {
    if (now < num(file.memo, `${kind}A`, Infinity)) continue;
    file.memo[`${kind}A`] = null;
    callEmergency(ctx, kind, at, file.id, null);
  }
}
