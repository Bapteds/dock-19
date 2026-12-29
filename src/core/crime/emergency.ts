/**
 * Secours : appel, trajet, scène, départ. Loin du joueur, des heures ; près de lui, un vrai véhicule et son équipage.
 * L'heure prévue fait toujours foi : un véhicule bloqué, volé ou disparu n'arrête pas la suite.
 */
import { AI, CRIME, GEAR, HOMES, PEOPLE } from '../../data';
import { giveOrder } from '../combat';
import { addReputation } from '../crowd';
import { removeBody, setFate } from '../npc';
import { areHostile, distance, districtAt, isActive, isUpstairs, newId, toCell, unitById, vehicleById } from '../query';
import { bodyDistance, callStatus, callVehicle, dismissVehicle, holdVehicle } from '../traffic';
import { PLAYER_ID } from '../types';
import type { CaseFile, EmergencyCall, EmergencyKind, EnemyId, EntityId, GameState, SimContext, Unit, VehicleId, Vec2 } from '../types';
import { findPath, floorOf, isWalkable, roomFor } from '../world';
import { tripTime } from '../world/home/trips';
import { askAround } from './discover';
import { actorOf, dropUnits, sendAway, spawnAboard, spawnActor, walkTo } from './actors';
import { goDown, goUp, isTucked, stepLeavers, tripOf, untuck } from './climb';
import { comeFromBase, driveTime, lookAhead, prepareBases } from './bases';
import { comeCloser, stepWrecks } from './tow';
import { atFloor, gap, homeAt, inBlock, streetSide } from './place';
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

/** Le véhicule qui n'y sera pas à temps s'arrête où il est ce temps avant la fin : l'équipage finit à pied. En secondes. */
const PARK_BEFORE = 5;
const isLoud = (state: GameState, call: Pick<EmergencyCall, 'id' | 'kind' | 'caseId' | 'pos' | 'arrivesAt'>): boolean => (call.kind === 'police' ? responseTo(state, call).siren : call.kind !== 'depanneuse');
/** À un étage, il faut encore monter. */
const climbTime = (pos: Vec2): number => (isUpstairs(pos) ? tripTime(null, floorOf(pos), 'ascenseur') : 0);
/** Temps de trajet, par les rues, depuis la base de cette moitié de ville. */
export function travelTime(ctx: SimContext, kind: EmergencyKind, pos: Vec2): number {
  return Math.min(E.max, Math.max(E.minDelay, driveTime(ctx, kind, streetSide(ctx.map, pos), kind !== 'depanneuse'))) + climbTime(pos);
}

export function callEmergency(ctx: SimContext, kind: EmergencyKind, where: Vec2, caseId: EntityId | null, calledBy: string | null): void {
  const { state } = ctx, { crime, time } = state;
  // Une maison n'a rien à monter : les secours s'arrêtent devant sa porte.
  const pos = isUpstairs(where) && !inBlock(where) ? streetSide(ctx.map, where) : where;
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
  // Quoi qui arrive en route, il ne sera jamais attendu plus longtemps que cela.
  crime.memo[`fin_${call.id}`] = Math.round(time.now + E.max + climbTime(pos));
  ctx.emit({ type: 'emergency_called', callId: call.id, kind, pos: { ...pos }, arrivesAt });
}

/** Toutes les affaires dont cet équipage s'occupe : la sienne, et celles du même endroit (`memo.pris_<secours>`). Pour `ai` aussi. */
export const casesOf = ({ crime }: GameState, call: EmergencyCall): CaseFile[] => crime.cases.filter((c) => c.id === call.caseId || c.memo[`pris_${call.kind}`] === call.id);

const crewOf = (state: GameState, call: EmergencyCall): number => (call.kind === 'police' ? responseTo(state, call).crew : E.crew[call.kind]);
const stayOf = (state: GameState, call: EmergencyCall): number => (call.kind === 'police' ? responseTo(state, call).stay : E.stay[call.kind]);

// --- Sous les tirs ---------------------------------------------------------------------------

/** Un combat dont personne n'a vu l'autre camp depuis ce temps n'en est plus un : une poursuite perdue ne retient pas les secours. En secondes. */
const FRESH = 5;
/** Ils se replient un peu au-delà de la portée des tirs. En mètres. */
const BEYOND = 8;
/** Un gang ou la police se bat à portée de cet endroit. */
function isFought(state: GameState, at: Vec2): boolean {
  const { now } = state.time;
  return !!outing(state)?.units.some((u) => (u.faction === 'gang' || u.faction === 'police') && isActive(u) && u.ai?.mode === 'combat'
    && u.ai.lastSeen !== null && now - u.ai.lastSeen.at <= FRESH && distance(u.pos, at) <= E.fire.range);
}
/** Quand on a tiré ou s'est battu là-bas pour la dernière fois. Chaque appel garde la sienne (`memo.feu_<appel>`) : un tir ailleurs ne la fait pas oublier. */
function lastFire({ crime: { memo }, time }: GameState, call: EmergencyCall): number {
  const shot = distance(placeOfShot(memo), call.pos) <= E.fire.range ? num(memo, 'tirA', -Infinity) : -Infinity;
  return Math.max(shot, num(memo, `feu_${call.id}`, -Infinity));
}
/** On tire encore là-bas, ou on s'y bat, ou c'est à peine fini : seule la police y va. */
function underFire({ state }: SimContext, call: EmergencyCall): boolean {
  if (call.kind === 'police') return false;
  if (isFought(state, call.pos)) state.crime.memo[`feu_${call.id}`] = Math.round(state.time.now);
  return state.time.now - lastFire(state, call) < E.fire.calm;
}
/** Le même, sans rien noter, pour `crowd` : les curieux restent à plus de `CRIME.emergency.fire.range` mètres de cet appel. Pure. */
export const isHot = (state: GameState, call: EmergencyCall): boolean => isFought(state, call.pos) || state.time.now - lastFire(state, call) < E.fire.calm;
const WAITS: Partial<Record<EmergencyKind, [string, string]>> = {
  ambulance: ["l'ambulance attend à l'écart", "l'ambulance s'approche"], inspecteur: ["l'inspecteur attend à l'écart", "l'inspecteur s'approche"],
  technique: ["l'équipe technique attend à l'écart", "l'équipe technique s'approche"], pompiers: ["les pompiers attendent à l'écart", 'les pompiers s\'approchent'],
};
/** Dit une seule fois par équipage, même si les tirs reprennent dix fois. */
function tellWait(ctx: SimContext, call: EmergencyCall, file: CaseFile | null, calm: 0 | 1): void {
  const { memo } = ctx.state.crime, key = `dit${calm}_${call.id}`, text = WAITS[call.kind]?.[calm];
  if (!file || !text || memo[key] === true) return;
  memo[key] = true;
  addStep(ctx, file, call.kind, null, `${calm ? 'Les tirs ont cessé' : 'On tire encore'} : ${text}.`);
}
/** Retient en route tous ceux qui ne sont pas de la police tant que ça se bat, à l'écart mais en vue. Vrai s'ils attendent. */
function waitForCalm(ctx: SimContext, call: EmergencyCall, file: CaseFile | null): boolean {
  const { state } = ctx, { memo } = state.crime, { now } = state.time, key = `attend_${call.id}`, dt = EVERY * ctx.dt;
  const car = vehicleById(state, call.vehicleId), away = car ? distance(car.pos, call.pos) : 0, [near, far] = E.fire.standoff;
  if (!underFire(ctx, call)) {
    if (memo[key] !== true) return false;
    delete memo[key];
    if (car) holdVehicle(state, call.vehicleId, false, dt);
    else {
      call.arrivesAt = now + travelTime(ctx, call.kind, call.pos);
      memo[`fin_${call.id}`] = Math.round(now + E.max + climbTime(call.pos));
      delete memo[`part_${call.id}`];
    }
    tellWait(ctx, call, file, 1);
    return false;
  }
  memo[key] = true;
  tellWait(ctx, call, file, 0);
  call.arrivesAt = Math.max(call.arrivesAt + dt, now + LEAST);
  if (typeof memo[`fin_${call.id}`] === 'number') memo[`fin_${call.id}`] = Math.max(num(memo, `fin_${call.id}`) + dt, call.arrivesAt);
  // Déjà trop près pour s'arrêter à l'écart : la voiture finit sa route, et l'équipage se replie dès qu'il en descend.
  if (car) holdVehicle(state, call.vehicleId, away >= near && away <= far, dt);
  fallBack(ctx, call);
  return true;
}
/** Les tirs reprennent alors qu'ils sont sur place : ils se mettent à l'abri. Leur temps sur les lieux ne court pas, ils le finiront après. */
function holdBack(ctx: SimContext, call: EmergencyCall): boolean {
  if (!underFire(ctx, call)) return false;
  call.leavesAt += EVERY * ctx.dt;
  fallBack(ctx, call);
  return true;
}
/** Chacun court à l'abri, d'où qu'il soit : d'un étage, il redescend d'abord. Celui qui porte un blessé continue. */
function fallBack(ctx: SimContext, call: EmergencyCall): void {
  const { state } = ctx;
  call.unitIds.forEach((id, i) => {
    if (tripOf(state, id) || (unitById(state, id) && isUpstairs(unitById(state, id)!.pos))) { goDown(ctx, id); return; }
    const u = actorOf(ctx, id);
    if (!u?.ai || u.vehicleId !== null || u.carrying !== null) return;
    untuck(u);
    const { memo } = u.ai;
    // Un abri par reprise des tirs : il n'en change pas en chemin, sauf si l'on se bat aussi là-bas.
    if (memo.repli !== true || (typeof memo.repliX === 'number' && state.time.tick % (EVERY * 6) === 0 && isFought(state, { x: memo.repliX, z: Number(memo.repliZ) }) && distance(u.pos, { x: memo.repliX, z: Number(memo.repliZ) }) < BEYOND)) {
      const to = shelter(ctx, u, call, i);
      Object.assign(memo, { repli: true, repliX: to?.x ?? null, repliZ: to?.z ?? null });
      if (to) giveOrder(ctx, u.id, { type: 'aller', to, run: true });
    }
    if (typeof memo.repliX === 'number' && typeof memo.repliZ === 'number') walkTo(ctx, u, { x: memo.repliX, z: memo.repliZ }, call.pos, true);
  });
}
/** L'endroit à pied le plus loin de ceux qui se battent, hors de portée du lieu. null : rien d'accessible, il reste où il est. */
function shelter({ state, map }: SimContext, u: Unit, call: EmergencyCall, i: number): Vec2 | null {
  const r = E.fire.range + BEYOND, { memo } = state.crime, foes: Vec2[] = (outing(state)?.units ?? []).filter((o) => isActive(o) && o.ai?.mode === 'combat' && !isUpstairs(o.pos)).map((o) => o.pos);
  if (typeof memo.tirX === 'number') foes.push(placeOfShot(memo));
  const spots = Array.from({ length: 16 }, (_, n) => ({ x: call.pos.x + Math.sin((n * Math.PI) / 8) * r, z: call.pos.z + Math.cos((n * Math.PI) / 8) * r })).filter((p) => isWalkable(state, map, toCell(p)))
    // Loin des tireurs, sans traverser toute la scène pour y aller.
    .map((p) => ({ p, score: Math.min(r, ...foes.map((o) => distance(o, p))) - distance(u.pos, p) / 2 })).sort((a, b) => b.score - a.score);
  for (let n = 0; n < Math.min(6, spots.length); n++) {
    const { p } = spots[n], beside = { x: p.x + (i % 3) * 1.2, z: p.z }, to = isWalkable(state, map, toCell(beside)) ? beside : p, path = findPath(state, map, u.pos, to), end = path?.[path.length - 1];
    if (end && distance(end, to) <= 1.5) return to;
  }
  return null;
}
const placeOfShot = (memo: GameState['crime']['memo']): Vec2 => ({ x: num(memo, 'tirX'), z: num(memo, 'tirZ') });
/** C'est calme : ils reprennent leur place (`work`). */
function comeBackOut(ctx: SimContext, call: EmergencyCall): void {
  for (const id of call.unitIds) {
    const u = actorOf(ctx, id);
    if (!u?.ai || u.ai.memo.repli !== true) continue;
    for (const k of ['repli', 'repliX', 'repliZ']) delete u.ai.memo[k];
    if (u.order?.type === 'aller') giveOrder(ctx, u.id, { type: 'attendre' });
  }
}

/** Sous les yeux du joueur, une voiture de plus ne pourrait pas venir : trop de secours roulent déjà, ou vont arriver. */
export const carsBusy = ({ state }: SimContext, pos: Vec2): boolean =>
  isNear(state, pos, E.liveRange) && state.crime.calls.filter((c) => c.vehicleId !== null || (c.status === 'route' && isNear(state, c.pos, E.liveRange))).length >= E.maxVehicles;

/**
 * Près du joueur, le véhicule vient vraiment, avec son équipage : il apparaît hors de vue sur le trajet qui vient de sa base, à l'heure où il y passe.
 * Sinon, rien ne change : l'heure suffit. `memo.part_<appel>` : heure du prochain regard, ou `true` quand il est parti.
 * Les deux premiers regards ne font que lire les lieux (`memo.pret_<appel>`) : le départ, un pas plus tard, ne coûte presque rien. Vrai : il a cherché.
 */
function drive(ctx: SimContext, call: EmergencyCall): boolean {
  const { state } = ctx, { crime: { memo, calls }, time: { now } } = state, mission = outing(state), n = crewOf(state, call), key = `part_${call.id}`;
  if (memo[key] === true || now < num(memo, key) || !mission || !isNear(state, call.pos, E.liveRange) || calls.filter((c) => c.vehicleId !== null).length >= E.maxVehicles) return false;
  if (roomFor(ctx, mission, n) < n) return false;
  const door = streetSide(ctx.map, call.pos), siren = isLoud(state, call), left = call.arrivesAt - climbTime(call.pos) - now, end = num(memo, `fin_${call.id}`, call.arrivesAt + E.grace) - climbTime(call.pos);
  const ready = num(memo, `pret_${call.id}`, 0);
  if (ready < 2) { lookAhead(ctx, MODELS[call.kind], door, ready); memo[`pret_${call.id}`] = ready + 1; return true; }
  let unitIds: EntityId[] = [];
  const crew = (from: Vec2, hidden = true): Unit[] => {
    const men: Unit[] = [];
    for (let i = 0; i < n; i++) { const u = hidden ? spawnAboard(ctx, mission, CREW[call.kind], from, door) : spawnActor(ctx, mission, CREW[call.kind], from, door); if (u) men.push(u); }
    unitIds = men.map((u) => u.id);
    return men;
  };
  let car = comeFromBase(ctx, mission, { kind: call.kind, model: MODELS[call.kind], to: door, siren, left, late: Math.min(call.arrivesAt + LEAST, end - 2 * PARK_BEFORE), last: end - PARK_BEFORE }, crew);
  if (typeof car === 'object' && car !== null) { memo[key] = now + Math.max(EVERY * ctx.dt, car.wait / 2); return true; }
  // Aucune place hors de vue sur ce trajet : par une autre rue, plutôt que personne.
  if (car === null && left <= E.minDelay) { if (!unitIds.length) crew(door, false); car = unitIds.length ? callVehicle(ctx, { model: MODELS[call.kind], role: 'secours', to: door, from: null, siren, unitIds }) : null; }
  if (car === null) { dropUnits(mission, unitIds); memo[key] = now + 1; return true; }
  call.vehicleId = car;
  call.unitIds = unitIds;
  memo[key] = true;
  return true;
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
  stepWrecks(ctx);
  prepareBases(ctx, MODELS);
  // Un seul départ se cherche par pas : à plusieurs secours, chacun son tour.
  let busy = false;
  for (const call of [...crime.calls]) {
    // Fin de sortie : véhicules et équipages n'existent plus, les heures restent.
    call.unitIds = mission ? call.unitIds.filter((id) => unitById(state, id) !== null || tripOf(state, id) !== null) : [];
    // Volé, brûlé ou abandonné : ce n'est plus leur véhicule, ils finissent à pied.
    const stage = callStatus(state, call.vehicleId);
    if (stage === null) call.vehicleId = null;
    const file = crime.cases.find((c) => c.id === call.caseId) ?? null;
    if (call.status === 'route') {
      if (waitForCalm(ctx, call, file)) continue;
      comeBackOut(ctx, call);
      const high = isUpstairs(call.pos) && stage === 'sur_place';
      if (!busy && stage === null && !call.unitIds.length) busy = drive(ctx, call);
      // Garé avant l'heure la plus courte : le temps de descendre et de prendre leur matériel.
      const soonest = num(crime.memo, `fin_${call.id}`) - E.max + E.minDelay;
      const last = Math.min(call.arrivesAt + E.grace, num(crime.memo, `fin_${call.id}`, Infinity));
      if ((high ? climb(ctx, call) : stage === 'sur_place' && time.now >= soonest) || time.now >= (high || callStatus(state, call.vehicleId) === 'route' ? Math.max(last, call.arrivesAt) : call.arrivesAt)) arrive(ctx, call);
    } else if (call.status === 'sur_place') {
      if (holdBack(ctx, call)) continue;
      comeBackOut(ctx, call);
      if (call.kind === 'depanneuse' && comeCloser(ctx, call)) { call.leavesAt = Math.max(call.leavesAt, time.now + E.minDelay); continue; }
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
      for (const key of ['attend', 'feu', 'dit0', 'dit1', 'heurt', 'fin', 'part', 'pret']) delete crime.memo[`${key}_${call.id}`];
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
    if (call.kind === 'ambulance' && patient && patient.life === 'a_terre' && patient.carriedBy === null && floorOf(patient.pos) === floorOf(u.pos)) {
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

/** Un ennemi à moins de cela de la ligne de tir : c'est lui qu'il visait. Même distance autour d'une bouteille. En mètres. */
const AMID = 3;
/** Deux chocs du même équipage à plus de ce temps d'écart : ce n'est plus un accident. En secondes. */
const AGAIN = 2;
/** Un ennemi du joueur est sur la ligne de tir, ou juste à côté. */
function foeInLine({ state }: SimContext, me: Unit, aim: Vec2): boolean {
  const d = Math.max(0.1, distance(me.pos, aim)), sx = (aim.x - me.pos.x) / d, sz = (aim.z - me.pos.z) / d;
  return !!state.mission?.units.some((u) => {
    if (!areHostile(me, u) || u.life === 'parti' || gap(u.pos, me.pos) > d + AI.sightRange) return false;
    const x = u.pos.x - me.pos.x, z = u.pos.z - me.pos.z, along = x * sx + z * sz;
    // Tout près, un écart de côté compte plus : celui qui est à sa gauche n'est pas devant lui.
    return along > 0 && Math.abs(x * sz - z * sx) <= Math.min(AMID, 0.5 + along * 0.27);
  });
}
/** La ligne de tir, par pas d'un demi-mètre : le point visé tombe souvent derrière ce qu'il a au bout du canon. */
function alongShot(from: Vec2, aim: Vec2): Vec2[] {
  const n = Math.max(1, Math.ceil(distance(from, aim) * 2));
  return Array.from({ length: n }, (_, i) => ({ ...from, x: from.x + ((aim.x - from.x) * (i + 1)) / n, z: from.z + ((aim.z - from.z) * (i + 1)) / n }));
}
/**
 * Celui qui s'en prend exprès à cet équipage, à ce pas, ou null. Seul le joueur le peut : il les vise, les frappe, leur lance une bouteille, ou leur fonce
 * dessus deux fois. Un de ses hommes seulement sur son ordre. Une balle perdue, une voiture qui explose ou un feu qui s'étend n'est jamais une attaque.
 */
function attackerOf(ctx: SimContext, call: EmergencyCall): Unit | null {
  const { state, events } = ctx, { crime: { memo }, time } = state, me = state.mission?.units.find((u) => u.manId === PLAYER_ID) ?? null;
  // Un agent parti l'interpeller est un policier comme un autre.
  const crew = call.unitIds.map((id) => unitById(state, id)).filter((u): u is Unit => u?.ai?.role === 'secours'), car = vehicleById(state, call.vehicleId);
  const isCrew = (id: EntityId | null) => crew.some((u) => u.id === id), touched = (id: EntityId) => events.some((e) => (e.type === 'unit_hit' && e.attackerId === id && isCrew(e.unitId)) || (e.type === 'vehicle_hit' && e.attackerId === id && e.vehicleId === call.vehicleId));
  for (const e of events) {
    if (e.type === 'shot' && e.faction === 'equipe') {
      const by = unitById(state, e.shooterId);
      if (by && isCrew(e.targetId) && (by === me || state.mission?.sortie?.squad?.targetId === e.targetId)) return by;
      // Tiré vers un point, sans cible : ce qu'il avait au bout du canon, et personne d'autre à viser.
      if (by && by === me && e.targetId === null && touched(by.id) && !foeInLine(ctx, me, e.aim)
        && alongShot(me.pos, e.aim).some((p) => crew.some((u) => u.vehicleId === null && gap(u.pos, p) <= E.fire.aimSlack) || (car && bodyDistance(car, p) <= 0))) return me;
    } else if (!me) continue;
    else if (e.type === 'melee' && e.attackerId === me.id && isCrew(e.targetId)) return me;
    else if (e.type === 'thrown' && e.unitId === me.id && e.accessory === 'molotov') {
      const { radius } = GEAR.accessories.molotov, near = (p: Vec2, r: number) => gap(p, e.to) <= r;
      if ((crew.some((u) => u.vehicleId === null && near(u.pos, radius)) || (car && bodyDistance(car, e.to) <= radius)) && !state.mission!.units.some((u) => areHostile(me, u) && isActive(u) && near(u.pos, radius + AMID))) return me;
    } else if ((e.type === 'unit_run_over' && e.driverId === me.id && isCrew(e.unitId))
      || (e.type === 'vehicle_hit' && e.attackerId === me.id && e.vehicleId === call.vehicleId && me.vehicleId !== null && !events.some((o) => o.type === 'vehicle_exploded' || (o.type === 'shot' && o.shooterId === me.id)))) {
      const key = `heurt_${call.id}`, first = num(memo, key, Infinity);
      if (time.now - first > AGAIN) return me;
      memo[key] ??= time.now;
    }
  }
  return null;
}

/** S'en prendre exprès à des secouristes : une fois par équipage, et tout le quartier le retient. */
function readAttacks(ctx: SimContext): void {
  const { state } = ctx, { calls, memo } = state.crime;
  for (const e of ctx.events) if (e.type === 'shot') {
    Object.assign(memo, { tirA: Math.round(state.time.now), tirX: Math.round(e.from.x), tirZ: Math.round(e.from.z) });
    if (isUpstairs(e.from)) memo.tirN = e.from.level!; else delete memo.tirN;
    for (const c of calls) if (distance(e.from, c.pos) <= E.fire.range) memo[`feu_${c.id}`] = Math.round(state.time.now);
  }
  for (const call of calls) {
    const by = memo[`attaque_${call.id}`] === true ? null : attackerOf(ctx, call);
    if (!by) continue;
    memo[`attaque_${call.id}`] = true;
    // Tirer sur la police suit les règles de la police : ni réputation des secours, ni alerte générale.
    if (call.kind !== 'police') {
      ctx.emit({ type: 'emergency_attacked', callId: call.id, kind: call.kind, pos: { ...call.pos } });
      addReputation(ctx, districtAt(ctx.map, call.pos), E.attackReputation, 'secours');
      const file = state.crime.cases.find((c) => c.id === call.caseId);
      if (file) putClue(ctx, file, { kind: 'temoin', ref: `secours_${call.id}`, label: 'Les secours ont été attaqués devant tout le monde.', link: showsFace(state, by.manId === null ? [] : [by.manId]) ? 'les secours que tu as attaqués t\'ont vu' : null });
    }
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
