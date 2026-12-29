/**
 * Ouverture : lit les événements du pas et range chaque crime dans un seul dossier. Une fusillade, une famille, un braquage qui
 * tourne mal : tout ce qui arrive au même endroit dans la même minute reste une seule affaire.
 */
import { CRIME, VEHICLES } from '../../data';
import { householdOf, setFate } from '../npc';
import { distance, isActive, isUpstairs, itemById, manById, newId, plateOf, rectCenter, streetAt, unitById, vehicleById } from '../query';
import {
  PLAYER_ID,
  type CaseFile, type CaseSummary, type CrimeReport, type EntityId, type EventOf, type GameEvent, type GameState, type MapDef, type SimContext, type TowerDef, type Unit, type Vec2,
  type Vehicle,
} from '../types';
import { doorState, homeById, sheetLayout } from '../world';
import { isAccident, isAccidentBody, openAccident } from './accident';
import { GRAVITY, HEARD, RULE, num, placeIn, addStep, inSight, inline, isOpen, lastAct, outing, person, personIdOf, putClue, range, sceneOf, victimName, streetName } from './common';
import { bodiesOf, callEmergency } from './emergency';
import { isHeistGuard, lookOf } from './heist';
import { noteWreck } from './tow';
import { found, heardAt, heardPlace, planBurglary, planHome, planStreet, replan, seesDoor, witnessed } from './discover';
import { dwellerOf, gap, inBlock, isIndoors, lodgingOf, placeIdAt, setLodging, strangerUnit, towerAt, upstairsName, wayName, workerName } from './place';
import { callerOf, eyesOn, hearers, markCalled, noteCallers, sawInside, sawIt, showsFace, watchers, type Caller, type Look } from './sight';
import { addTraceAt } from './traces';

const K = CRIME.cases;
const CLERK = 'Le gérant';

const PLACES: Record<CaseFile['kind'], string> = {
  meurtre: 'Un meurtre', agression: 'Quelqu’un a été blessé', cambriolage: 'Un cambriolage', braquage: 'Un braquage', vol_voiture: 'Une voiture volée',
  incendie: 'Un incendie', enlevement: 'Un enlèvement',
};

/** Deux appartements du même palier : deux affaires. */
const otherFlat = (c: CaseFile, r: CrimeReport): boolean => c.homeId !== undefined && r.buildingId !== null && r.buildingId !== c.buildingId && r.buildingId !== c.homeId;
/** L'affaire déjà ouverte pour ce même crime. `r.buildingId` : le logement, appartement compris. */
function sameCrime(state: GameState, r: CrimeReport): CaseFile | null {
  const { now } = state.time;
  if (r.bodyId !== null) {
    const own = state.crime.cases.find((c) => c.bodyId === r.bodyId || c.memo[`corps_${r.bodyId}`] === true);
    if (own) return own;
  }
  const theft = (k: CaseFile['kind']) => k === 'vol_voiture';
  return state.crime.cases.find((c) => isOpen(c) && c.byPlayer === r.byPlayer && theft(c.kind) === theft(r.kind)
    && now - lastAct(c) <= K.mergeTime && !otherFlat(c, r) && (r.buildingId !== null && lodgingOf(c) === r.buildingId || gap(c.pos, r.pos) <= K.mergeRange)) ?? null;
}

/** Fait de la place : les affaires finies, puis les petites, puis les plus anciennes. Un corps caché garde la sienne le plus longtemps. */
function makeRoom(ctx: SimContext): void {
  const { state } = ctx, { crime } = state;
  while (crime.cases.length >= K.max) {
    const cost = (c: CaseFile) => (!isOpen(c) ? 0 : K.minor.includes(c.kind) ? 1 : c.memo.guerre === true ? 2 : bodiesOf(ctx, c).length && c.memo.emporte !== true ? 5 : c.status === 'mandat' ? 4 : 3);
    const old = [...crime.cases].sort((a, b) => cost(a) - cost(b) || lastAct(a) - lastAct(b))[0];
    archive(ctx, old, 'oublie');
    crime.cases = crime.cases.filter((c) => c !== old);
  }
}
/** Résumé, une seule fois par affaire. */
export function archive(ctx: SimContext, file: CaseFile, outcome: CaseSummary['outcome']): void {
  const { crime, time } = ctx.state;
  if (file.memo.resume === true) return;
  file.memo.resume = true;
  // Un gros coup garde son nom et sa vraie adresse une fois rangé.
  const kept = Object.fromEntries(['voie', 'coup'].flatMap((key) => (file.memo[key] === undefined ? [] : [[key, file.memo[key]]])));
  const summary: CaseSummary = {
    id: file.id, kind: file.kind, at: file.at, endedAt: time.now, streetId: file.streetId, victim: file.victim?.name ?? null, outcome, byPlayer: file.byPlayer,
    ...(file.streetId === null ? { pos: { ...file.pos } } : {}),
    ...(Object.keys(kept).length ? { memo: kept } : {}),
  };
  crime.archive.push(summary);
  if (crime.archive.length > K.archive) crime.archive.splice(0, crime.archive.length - K.archive);
  for (const key in crime.weapons) {
    // Une arme garde la mémoire des affaires sans coupable, pas de celles déjà jugées.
    if (outcome === 'relaxe' || outcome === 'amende' || outcome === 'peine') crime.weapons[key] = crime.weapons[key].filter((id) => id !== file.id);
    if (!crime.weapons[key].length) delete crime.weapons[key];
  }
  ctx.emit({ type: 'case_closed', summary });
}

/** Quelqu'un a vu, on ne sait pas qui : le premier habitant qui appellera est ce témoin-là (`discover.witnessed`). */
function seen(ctx: SimContext, file: CaseFile): void {
  if (file.byPlayer && !file.clues.some((c) => c.kind === 'temoin' && c.ref === null)) file.memo.anonyme = true;
  witnessed(ctx, file, null, null, file.byPlayer);
}
/** Qui agissait à visage découvert : lui, s'il était là sans cagoule, et un de ses hommes, qui n'en ont pas. */
function noteFace(state: GameState, file: CaseFile, r: CrimeReport): void {
  if (!r.byPlayer) return;
  if (showsFace(state, r.manIds)) file.memo.tete = file.memo.visage = true;
  // D'un groupe, celui qui y est vraiment ; seul au rapport, c'est lui qui l'a fait.
  const man = r.manIds.find((id) => id !== PLAYER_ID && (r.manIds.length === 1 || state.mission?.units.some((u) => u.manId === id && distance(u.pos, r.pos) <= K.mergeRange)));
  if (man !== undefined) file.memo.homme = man;
}
/** `act` : ce qu'on en dit, à la place du nom du crime. `way` : la voie de son adresse, si on la connaît mieux que par le point du crime. */
export function open(ctx: SimContext, r: CrimeReport, war = false, act: string | null = null, way: string | null = null): CaseFile {
  const { state, map } = ctx, { crime, time } = state, { now } = time;
  const old = sameCrime(state, r);
  if (old) {
    const real = r.victim !== null && (old.victim === null || old.memo.guerre === true) && !war;
    if (GRAVITY.indexOf(r.kind) < GRAVITY.indexOf(old.kind)) {
      old.kind = r.kind;
      if (old.discovery.stage !== 'trouve' && r.kind === 'meurtre' && old.memo.mode === 'vol') planHome(ctx, old);
    }
    if (real) { old.victim = r.victim; delete old.memo.guerre; }
    if (r.victim?.personId) old.memo[`victime_${r.victim.personId}`] = true;
    if (r.bodyId !== null) { if (old.bodyId === null) old.bodyId = r.bodyId; else old.memo[`corps_${r.bodyId}`] = true; }
    for (const id of r.manIds) if (!old.manIds.includes(id)) old.manIds.push(id);
    old.heatPaid ||= r.heatPaid;
    noteFace(state, old, r);
    old.memo.dernier = now;
    old.memo.morts = num(old.memo, 'morts') + (r.kind === 'meurtre' ? 1 : 0);
    if (r.seen) seen(ctx, old);
    return old;
  }
  makeRoom(ctx);
  const upstairs = inBlock(r.pos), home = homeById(map, r.buildingId), tower = towerAt(map, r.pos)?.id;
  const file: CaseFile = {
    id: newId(state), kind: r.kind, status: 'cache', at: now, pos: { ...r.pos }, streetId: isUpstairs(r.pos) ? map.buildings.find((b) => b.id === tower)?.streetId ?? null : streetAt(map, r.pos), buildingId: r.buildingId, victim: r.victim,
    bodyId: r.bodyId, byPlayer: r.byPlayer, manIds: [...r.manIds], heatPaid: r.heatPaid,
    discovery: { stage: 'silence', nextAt: null, byId: null, gestures: [], door: home ? doorState(state, home.id) : 'ouverte', enterChance: 0, missing: false },
    steps: [], clues: [], inspectorId: null, progress: 0, nextAt: null, suspects: [], known: false, warrant: null,
    aftermath: { sealedUntil: 0, flowersUntil: 0, funeralAt: 0, emptiedAt: 0, closedUntil: 0 },
    // `regle` : né avec la règle du coupable inconnu. Sans elle, le dossier vient d'une ancienne partie (`inquiry.repair`).
    memo: { dernier: now, morts: r.kind === 'meurtre' ? 1 : 0, regle: RULE },
  };
  setLodging(map, file, r.buildingId ?? tower ?? null);
  noteFace(state, file, r);
  if (war) file.memo.guerre = true;
  if (r.victim?.personId) file.memo[`victime_${r.victim.personId}`] = true;
  if (r.buildingId !== null && (crime.memo[`entree_${r.buildingId}`] === 'force' || file.discovery.door === 'forcee')) { file.memo.forcee = true; file.discovery.door = 'forcee'; }
  crime.cases.push(file);
  const place = way !== null ? way : upstairs ? act ? wayName(map, file.pos) : upstairsName(map, file.pos) : streetName(map, file);
  addStep(ctx, file, 'crime', r.victim?.personId ?? null, `${act ?? PLACES[r.kind]}${r.victim && !war ? ` : ${inline(r.victim.name)}` : ''}. ${place}.`, inSight(state, r.pos));
  ctx.emit({ type: 'case_opened', caseId: file.id, kind: file.kind, pos: { ...file.pos } });
  if (r.kind === 'cambriolage') planBurglary(ctx, file);
  else if (isIndoors(file) && r.kind === 'meurtre') planHome(ctx, file);
  else planStreet(ctx, file);
  if (r.seen) seen(ctx, file);
  return file;
}

// --- Événements --------------------------------------------------------------------------

export function readEvents(ctx: SimContext): void {
  const { state } = ctx, { crime, time } = state, mission = outing(state);
  linkBodies(state);
  // Une copie : ouvrir un dossier émet pendant la lecture.
  const events = [...ctx.events];
  for (const e of events) {
    // Mort sur le coup : une seule chose est arrivée.
    if (e.type === 'unit_down' && events.some((o) => o.type === 'unit_died' && o.unitId === e.unitId)) continue;
    if (e.type === 'team_done') remoteBurglary(ctx, e);
    if (mission || e.type === 'home_left') read(ctx, e);
  }
  if (mission?.kind === 'sortie') hearShots(ctx, events);
  // Une fois les dossiers du pas ouverts : la jauge vient de punir l'un d'eux, ou un crime tout récent.
  for (const e of events) if (e.type === 'heat_changed' && e.delta > 0) for (const o of events) payFor(ctx, e.cause, o);
}
/**
 * `heat_changed` ne dit pas où : l'événement du même pas qui l'a causé donne le lieu. Seule l'affaire de cet endroit est payée, jamais
 * celle d'une autre rue. Un vol de voiture ne paie que ce vol.
 */
function payFor(ctx: SimContext, cause: EventOf<'heat_changed'>['cause'], e: GameEvent): void {
  const { state } = ctx;
  let file: CaseFile | null = null;
  if (cause === 'mort' && (e.type === 'unit_down' || e.type === 'unit_died') && e.killerFaction === 'equipe') {
    file = state.crime.cases.find((c) => c.memo[`unite_${e.unitId}`] === true) ?? caseNear(ctx, e.pos);
  } else if (cause === 'tir' && e.type === 'shot' && e.faction === 'equipe') file = caseNear(ctx, e.from);
  else if ((cause === 'temoin' && (e.type === 'witness_reported' || e.type === 'crowd_reported')) || (cause === 'corps' && e.type === 'body_found')
    || ((cause === 'temoin' || cause === 'cambriolage') && e.type === 'call_stopped' && e.done)) file = caseNear(ctx, e.pos);
  else if (cause === 'cambriolage' && (e.type === 'home_alarm' || e.type === 'home_left')) {
    const home = homeById(ctx.map, e.homeId);
    file = home && caseNear(ctx, home.doorOutside);
  } else if (cause === 'vol' && e.type === 'vehicle_boarded' && e.stolen && isOurs(state, e.unitId)) {
    file = caseNear(ctx, e.pos);
    if (file?.kind !== 'vol_voiture') file = null;
  }
  if (file?.byPlayer) file.heatPaid = true;
}
/** L'affaire dont on parle à cet endroit : proche, et la plus récente. Même règle que `world/police.ts`. */
function caseNear({ state, map }: SimContext, pos: Vec2): CaseFile | null {
  const { now } = state.time;
  return state.crime.cases.filter((c) => isOpen(c) && now - lastAct(c) <= K.witnessTime
    && Math.min(gap(c.pos, pos), gap(sceneOf(map, c), pos)) <= K.witnessRange).sort((a, b) => lastAct(b) - lastAct(a))[0] ?? null;
}

const isOurs = (state: GameState, id: EntityId | null): boolean => unitById(state, id)?.faction === 'equipe';

function read(ctx: SimContext, e: GameEvent): void {
  const { state, map, rng } = ctx, { crime } = state;
  switch (e.type) {
    case 'unit_died':
    case 'unit_down': fallen(ctx, e); return;
    case 'witness_reported':
    case 'crowd_reported': {
      const u = e.type === 'witness_reported' ? unitById(state, e.unitId) : null;
      const who = u ? personIdOf(state, u) : e.type === 'crowd_reported' ? state.crowd.walkers.find((w) => w.id === e.walkerId)?.personId ?? null : null;
      const id = e.type === 'witness_reported' ? e.unitId : e.walkerId;
      told(ctx, e.pos, who, u, sawIt(state, id), id);
      return;
    }
    case 'call_stopped':
      if (e.done && !neighbourCalled(ctx, e) && !insideCalled(ctx, e)) told(ctx, e.pos, personIdOf(state, unitById(state, e.unitId)), unitById(state, e.unitId), sawIt(state, e.unitId), e.unitId);
      return;
    case 'neighbour_heard': {
      // Il décroche : ce qu'il dira. L'appel aboutit plus tard (`call_stopped`). Du dessous, il dit d'où venait le bruit, pas de chez lui.
      if (!e.calls) return;
      const home = homeById(map, state.homes.active?.homeId ?? null);
      crime.memo[`voisin_${e.homeId}`] = e.cause === 'bruit' && home?.towerId === e.towerId ? home.id : e.cause;
      return;
    }
    case 'body_found': {
      // Un corps dont aucun dossier ne parle : les secours viennent, personne n'est recherché.
      if (isAccidentBody(state, e.bodyId) || state.crime.cases.some((c) => c.bodyId === e.bodyId || c.memo[`corps_${e.bodyId}`] === true)) return;
      callEmergency(ctx, 'ambulance', e.pos, null, null);
      callEmergency(ctx, 'police', e.pos, null, null);
      return;
    }
    case 'home_entered': {
      const home = homeById(map, e.homeId);
      crime.memo[`entree_${e.homeId}`] = e.way;
      if (!home) return;
      if (e.way === 'fenetre') addTraceAt(ctx, 'vitre', home.windowOutside, 0, home.id, null);
      if (e.way === 'force') addTraceAt(ctx, 'porte', home.doorOutside, 0, home.id, null);
      return;
    }
    case 'home_alarm': {
      const file = burglary(ctx, e.homeId, atHome(ctx, e.homeId));
      if (file.discovery.stage !== 'trouve') found(ctx, file, null, "L'alarme a sonné : la centrale a appelé la police aussitôt.");
      return;
    }
    case 'home_left':
      if (e.taken > 0) faces(ctx, burglary(ctx, e.homeId, atHome(ctx, e.homeId)), e.homeId);
      delete crime.memo[`entree_${e.homeId}`];
      return;
    case 'vehicle_boarded': {
      const car = vehicleById(state, e.vehicleId), key = `vol_${e.vehicleId}`;
      if (!e.stolen || !car || !isOurs(state, e.unitId) || crime.memo[key] === true) return;
      crime.memo[key] = true;
      // Vol jamais vu : pas de quoi ouvrir une affaire. La plaque reste dans les fichiers de `world`.
      if (!e.seen) return;
      const file = open(ctx, report('vol_voiture', e.pos, null, null, true, manOf(state, e.unitId)));
      // Volée, sa plaque ne mène à personne : il faut le prendre au volant.
      putClue(ctx, file, { kind: 'voiture', ref: plateOf(car.id), label: `Voiture volée : ${VEHICLES[car.model].name}, plaque ${plateOf(car.id)}.`, known: true });
      seen(ctx, file);
      return;
    }
    case 'action_started': {
      // L'épicerie. Les six coups s'ouvrent dans `heist.ts` ; un racket ou une prise de rue n'est pas un braquage.
      if (e.kind !== 'braquage') return;
      const at = state.mission?.units.find((u) => u.manId === PLAYER_ID)?.pos ?? rectCenter(map.streets[e.streetId].captureZone), look = clerkLook(ctx);
      const file = open(ctx, report('braquage', at, null, null, true, playerSide(state, rectCenter(map.heist.interior))));
      if (look) witnessed(ctx, file, null, CLERK, true, look);
      return;
    }
    case 'vehicle_hit':
      if (isOurs(state, e.attackerId)) crime.memo[`touche_${e.vehicleId}`] = unitById(state, e.attackerId)?.manId ?? true;
      return;
    case 'thrown':
      if (isOurs(state, e.unitId) && e.accessory === 'molotov') Object.assign(crime.memo, { lanceA: state.time.now, lanceDe: unitById(state, e.unitId)?.manId ?? null });
      return;
    case 'vehicle_exploded':
    case 'fire_started': {
      const by = e.type === 'vehicle_exploded' ? crime.memo[`touche_${e.vehicleId}`] : crime.memo.lanceDe;
      const ours = e.type === 'vehicle_exploded' ? by !== undefined : state.time.now - num(crime.memo, 'lanceA', -Infinity) < 5;
      if (e.type === 'vehicle_exploded') { delete crime.memo[`touche_${e.vehicleId}`]; crime.memo[`epave_${e.vehicleId}`] = true; }
      const file = ours ? open(ctx, report('incendie', e.pos, null, null, true, typeof by === 'number' ? [by] : playerSide(state, e.pos))) : null;
      addTraceAt(ctx, 'feu', e.pos, rng.range(0, 6.28), null, file?.id ?? null);
      // Un incendie ne passe pas inaperçu : les pompiers viennent, coupable connu ou non.
      if (state.time.now - num(crime.memo, 'feuA', -Infinity) < CRIME.emergency.fireCooldown) return;
      Object.assign(crime.memo, { feuA: state.time.now, pompiersA: state.time.now + range(ctx, CRIME.emergency.fireDelay), feuX: e.pos.x, feuZ: e.pos.z, feuCas: file?.id ?? null, ...(isUpstairs(e.pos) ? { feuN: e.pos.level } : {}) });
      return;
    }
    default:
  }
}
const manOf = (state: GameState, unitId: EntityId | null): EntityId[] => { const id = unitById(state, unitId)?.manId; return id === null || id === undefined ? [] : [id]; };
/** Ceux de l'équipe qui y sont. Lui, seulement s'il est près de `at` : ce que ses hommes font sans lui ne montre pas son visage. */
export const playerSide = (state: GameState, at: Vec2, reach: number = K.mergeRange): EntityId[] => state.mission?.units
  .filter((u) => u.faction === 'equipe' && u.manId !== null && isActive(u) && (u.manId !== PLAYER_ID || distance(u.pos, at) <= reach)).map((u) => u.manId!) ?? [];
/** Ce que l'épicier voit de l'équipe. null : il n'est plus là, ou personne n'est sous ses yeux. */
function clerkLook(ctx: SimContext): Look | null {
  const { state } = ctx, clerk = unitById(state, Number(state.mission?.memo.epicier ?? -1));
  if (!clerk || !isActive(clerk)) return null;
  const seen = state.mission!.units.filter((u) => u.faction === 'equipe' && u.manId !== null && u.vehicleId === null && isActive(u) && eyesOn(ctx, clerk.pos, u.pos)).map((u) => u.manId!);
  return seen.length ? { face: showsFace(state, seen), outfit: false, car: false, all: true, man: seen.find((id) => id !== PLAYER_ID) } : null;
}
export const report = (
  kind: CrimeReport['kind'], pos: Vec2, buildingId: string | null, victim: CrimeReport['victim'], byPlayer: boolean, manIds: EntityId[],
): CrimeReport => ({ kind, pos, buildingId, victim, bodyId: null, byPlayer, manIds, seen: false, heatPaid: false });

/**
 * Voiture exposée volée, appelée par la commande : ses événements ne passent pas par `readEvents`. L'alarme ouvre toujours l'affaire,
 * la police sait qu'une voiture manque. Elle ne sait qui que si quelqu'un l'a vu (`witness`).
 */
export function displayTheft(ctx: SimContext, car: Vehicle, witness: boolean): void {
  const { state, map } = ctx, hall = showroomAt(map, car.pos), at = hall && sheetLayout(hall, 0).exit?.at;
  const file = open(ctx, { ...report('vol_voiture', { ...(at ?? car.pos) }, null, null, true, [PLAYER_ID]), heatPaid: true });
  // Volée dans la salle : ceux qui y travaillent parlent de cette affaire. La police, elle, se gare devant.
  if (at) file.memo.devant = true;
  state.crime.memo[`vol_${car.id}`] = true;
  putClue(ctx, file, { kind: 'voiture', ref: plateOf(car.id), label: `Voiture volée : ${VEHICLES[car.model].name}, plaque ${plateOf(car.id)}.`, known: true });
  noteCallers(state);
  const crew = hall && at ? sawInside(state, hall.id).filter((c) => c.folk !== 'client') : [];
  // Dedans, être à côté ne suffit pas : le vigile dit ce qu'il a distingué. Un passant doit avoir vu la voiture sortir.
  const passer = at ? !crew.length && watchers(ctx, car.pos, () => false).length > 0 : witness;
  if (passer) seen(ctx, file);
  else if (file.discovery.stage !== 'trouve') found(ctx, file, null, "L'alarme du vendeur a sonné : une voiture exposée a disparu.");
  for (const c of crew) testifies(ctx, file, c);
}
/** Le vendeur dont la salle est à l'intérieur, si cette voiture vient d'en sortir. */
function showroomAt(map: MapDef, p: Vec2): TowerDef | null {
  const dealer = (map.venues ?? []).filter((v) => v.dealerId !== undefined).map((v) => ({ v, tower: map.towers.find((t) => t.id === v.id) ?? null }))
    .map(({ v, tower }) => ({ tower: v.indoor ? tower : null, d: distance(tower?.door ?? v.outside[0]?.pos ?? p, p) })).sort((a, b) => a.d - b.d)[0];
  return dealer?.tower ?? null;
}
/** Quelqu'un tombe. Un blessé peut encore être sauvé ; un mort ouvre ou aggrave l'affaire. */
function fallen(ctx: SimContext, e: EventOf<'unit_died'> | EventOf<'unit_down'>): void {
  const { state } = ctx, u = unitById(state, e.unitId), dead = e.type === 'unit_died';
  // Les siens ne portent pas plainte. Un homme de gang seulement blessé non plus.
  if (!u || e.faction === 'equipe' || (!dead && e.faction !== 'civil')) return;
  const ours = e.killerFaction === 'equipe', personId = personIdOf(state, u), war = (e.faction === 'gang' && !isHeistGuard(state, u.id)) || (e.faction === 'police' && !ours);
  const key = `unite_${u.id}`, home = placeIdAt(ctx.map, u.pos);
  // Blessé tout à l'heure, mort maintenant : même affaire, même si la minute est passée.
  const before = state.crime.cases.find((c) => c.memo[key] === true);
  if (!before && isAccident(ctx, u, e)) { openAccident(ctx, u, dead); return; }
  const r = report(dead ? 'meurtre' : 'agression', u.pos, home, { name: victimName(u, personId !== null), personId }, ours, manOf(state, e.killerId));
  let file: CaseFile;
  if (before && dead) {
    file = before;
    if (file.memo.patient === u.id) delete file.memo.patient;
    if (file.kind !== 'meurtre') {
      file.kind = 'meurtre';
      addStep(ctx, file, 'crime', personId, `${victimName(u, personId !== null)} n'a pas survécu.`);
      if (file.discovery.stage !== 'trouve') { if (home !== null) replan(ctx, file); }
      else if (personId) setFate(ctx, personId, 'mort', state.time.now + range(ctx, CRIME.aftermath.emptied), file.id);
    }
    file.memo.dernier = state.time.now;
  } else {
    file = open(ctx, r, war);
    file.memo[key] = true;
    if (!dead && file.memo.patient === undefined) file.memo.patient = u.id;
    // Une rumeur ne le nommera que si quelqu'un était vraiment là, dans la rue ou dans la pièce. Un voisin deviné derrière sa fenêtre ne suffit pas.
    const killer = ours ? unitById(state, e.killerId) : null;
    const by = killer ? watchers(ctx, killer.pos, (id) => id === u.id) : [];
    // Les agents leur parleront en arrivant (`discover.askAround`).
    if (by.length) Object.assign(file.memo, { expose: true, ontVu: by.slice(0, ASKED).join(',') });
  }
  if (!dead) return;
  // Personne ne le sait encore, mais il ne sort plus dans la rue.
  if (personId && file.discovery.stage !== 'trouve') setFate(ctx, personId, 'mort', null, file.id);
  addTraceAt(ctx, 'sang', u.pos, u.heading, lodgingOf(file), file.id);
  if (ctx.rng.chance(CRIME.traces.clueChance)) putClue(ctx, file, { kind: 'trace', ref: null, label: 'Des traces sur place.' });
  if (ours) weaponUsed(ctx, file, unitById(state, e.killerId));
}
/** Témoins retenus par affaire. */
const ASKED = 6;

/** L'arme du coup. Déjà servie ailleurs, elle relie les deux affaires. La police n'en connaît que le type tant qu'elle ne l'a pas trouvée sur lui. */
function weaponUsed(ctx: SimContext, file: CaseFile, killer: Unit | null): void {
  const { state } = ctx, { crime, player } = state;
  if (!killer || killer.weapon.id === 'poings') return;
  const itemId = killer.manId === PLAYER_ID ? player.weapons[player.slot] : manById(state, killer.manId)?.equipment.arme ?? null;
  const item = itemById(state, itemId);
  if (!item || itemId === null) return;
  const key = String(itemId), used = (crime.weapons[key] ??= []);
  if (used.includes(file.id)) return;
  const link = used.length > 0;
  used.push(file.id);
  // Dix affaires suffisent à la reconnaître.
  if (used.length > 10) used.shift();
  putClue(ctx, file, {
    kind: 'arme', ref: key, known: true, strength: CRIME.clues.strength.arme + (link ? CRIME.inquiry.linkedBonus : 0),
    label: link ? "L'arme a déjà servi dans une autre affaire." : "L'arme du crime. Son type est connu, pas son propriétaire.",
  });
  if (!link) return;
  for (const c of crime.cases) {
    if (c === file || !used.includes(c.id) || !isOpen(c) || c.memo[`lie_${file.id}`] === true) continue;
    c.memo[`lie_${file.id}`] = true;
    putClue(ctx, c, { kind: 'arme', ref: key, label: "L'arme relie cette affaire à une autre.", known: true });
  }
}

/** `npc` crée le corps au pas suivant : on le reconnaît à son unité. */
function linkBodies(state: GameState): void {
  for (const b of state.npc.bodies) {
    if (b.unitId === null) continue;
    const file = state.crime.cases.find((c) => c.memo[`unite_${b.unitId}`] === true);
    if (!file || file.bodyId === b.id || file.memo[`corps_${b.id}`] === true) continue;
    file.memo[`corps_${b.id}`] = true;
    file.memo.corps = true;
    file.bodyId ??= b.id;
  }
}

/** Des tirs sans que la recherche monte : quelqu'un du coin qui les a entendus appelle peu après. La police va voir le lieu, sans chercher personne. */
function hearShots(ctx: SimContext, events: readonly GameEvent[]): void {
  const { state, rng } = ctx, { memo } = state.crime, { now } = state.time;
  if (typeof memo.entenduA === 'number' && now >= memo.entenduA) {
    const pos = placeIn(memo, 'entendu'), who = typeof memo.entenduPar === 'string' ? memo.entenduPar : null;
    for (const key of ['entenduA', 'entenduX', 'entenduZ', 'entenduN', 'entenduPar']) delete memo[key];
    // Vu entre-temps : la patrouille est déjà en route.
    if (state.police.level === 0) told(ctx, pos, who, null, false);
  }
  const shot = events.find((e): e is EventOf<'shot'> => e.type === 'shot' && e.faction === 'equipe');
  if (!shot || typeof memo.entenduA === 'number' || now < num(memo, 'entenduFin') || state.police.level > 0) return;
  const by = hearers(ctx, shot.from, shot.noise);
  if (!by.length) return;
  memo.entenduFin = now + HEARD.cooldown;
  if (!rng.chance(1 - (1 - HEARD.chance) ** by.length)) return;
  const who = rng.pick(by), u = unitById(state, who);
  Object.assign(memo, {
    entenduA: now + range(ctx, HEARD.delay), entenduX: shot.from.x, entenduZ: shot.from.z,
    // De la rue, on entend l'immeuble, pas l'étage.
    ...(isUpstairs(shot.from) && u && isUpstairs(u.pos) ? { entenduN: shot.from.level } : {}),
    entenduPar: (u ? personIdOf(state, u) : state.crowd.walkers.find((w) => w.id === who)?.personId) ?? null,
  });
}
/** Un témoin a fini d'appeler : l'affaire la plus proche et la plus fraîche est signalée. Du bruit sans affaire : on va voir le lieu. */
function told(ctx: SimContext, pos: Vec2, who: string | null, u: Unit | null, saw: boolean, id: EntityId | null = null): void {
  // Il a fui avant d'appeler : il parle de l'endroit d'où venaient les tirs, pas de là où il est.
  const { state } = ctx, near = caseNear(ctx, saw ? pos : heardPlace(state, pos));
  // L'épicier qu'on braque est déjà compté sous le nom du gérant.
  if (near && u?.enemy === 'epicier' && near.clues.some((c) => c.ref === CLERK)) witnessed(ctx, near, null, CLERK, saw, clerkLook(ctx));
  else if (near) witnessed(ctx, near, who, person(state, who)?.name ?? (u && isUpstairs(u.pos) ? strangerUnit(state, sceneOf(ctx.map, near), u) : u && who ? u.name : null), saw, lookOf(state, near, id));
  else if (!saw) heardAt(ctx, pos, who);
}
/**
 * Quelqu'un d'un lieu, ou parti avec l'étage qui s'est refermé, raccroche : il dit ce qu'il a distingué, et rien de plus. Vrai : c'était lui.
 * Aucune affaire encore : il a appelé pour un intrus, le vol s'y ajoutera (`burglary`).
 */
function insideCalled(ctx: SimContext, e: EventOf<'call_stopped'>): boolean {
  const { state } = ctx, c = callerOf(state, e.unitId);
  if (!c || (c.venue === null && unitById(state, e.unitId))) return false;
  markCalled(state, e.unitId);
  const near = caseNear(ctx, c.saw ? e.pos : heardPlace(state, e.pos));
  if (near) testifies(ctx, near, c);
  else if (!c.saw) heardAt(ctx, e.pos, person(state, c.who)?.id ?? null);
  return true;
}
/** Seul un habitant recensé a un nom et une fiche. */
export function testifies(ctx: SimContext, file: CaseFile, c: Caller): void {
  const known = person(ctx.state, c.who), name = known?.name ?? workerName(c.who) ?? (c.folk === 'client' ? 'Un client' : null);
  // Hors du recensement, il n'a pas d'identifiant : `inquiry` retire les témoins qui n'existent plus.
  witnessed(ctx, file, known?.id ?? null, name, c.saw, c.saw ? c.look : null);
}
/** Un voisin sans corps raccroche. Vrai : c'était lui. Il parle d'un bruit ou d'une porte, jamais de quelqu'un. */
function neighbourCalled(ctx: SimContext, e: EventOf<'call_stopped'>): boolean {
  const { state, map } = ctx, { memo } = state.crime;
  if (!isUpstairs(e.pos) || unitById(state, e.unitId)) return false;
  const key = Object.keys(memo).find((k) => {
    if (!k.startsWith('voisin_')) return false;
    const [towerId, floor] = k.slice('voisin_'.length).split('/'), tower = map.towers.find((t) => t.id === towerId);
    const door = tower && sheetLayout(tower, Number(floor)).flats.find((f) => f.id === k.slice('voisin_'.length))?.home.doorOutside;
    return door !== undefined && gap(door, e.pos) < 0.5;
  });
  if (key === undefined) return false;
  const what = String(memo[key]), at = homeById(map, what)?.doorOutside ?? e.pos, who = dwellerOf(state, map, key.slice('voisin_'.length), at);
  delete memo[key];
  if (what === 'porte') { seesDoor(ctx, e.pos, who); return true; }
  const file = caseNear(ctx, at);
  if (file) witnessed(ctx, file, who.id, who.name, false); else heardAt(ctx, at, who.id, true);
  return true;
}
/** Chez lui, un habitant a vu son visage : il le dira quand la police viendra. Notes de `npc`, lues avant qu'il ne les efface. */
function faces(ctx: SimContext, file: CaseFile, homeId: string): void {
  const { state } = ctx;
  for (const r of householdOf(state, homeId)) {
    if (state.npc.memo[`visage_${r.id}`] !== true || state.npc.memo[`mort_${r.id}`] === true) continue;
    const name = person(state, r.id)?.name ?? r.name;
    putClue(ctx, file, { kind: 'temoin', ref: r.id, label: `${name} a vu ton visage chez lui.`, link: `${name} t'a vu dans la maison` });
  }
}

/** Qui a visité ce logement. L'étage peut s'être refermé derrière lui : la porte ou la rue en bas suffisent. */
function atHome({ state, map }: SimContext, homeId: string): EntityId[] {
  const home = homeById(map, homeId)!, tower = map.towers.find((t) => t.id === home.towerId);
  const near = playerSide(state, home.doorOutside);
  return tower && !near.includes(PLAYER_ID) ? playerSide(state, tower.door) : near;
}
function burglary(ctx: SimContext, homeId: string, manIds: EntityId[]): CaseFile {
  const { state, map } = ctx, home = homeById(map, homeId)!;
  // Un mort dans la même maison : c'est la même affaire, et la pire des deux.
  const same = state.crime.cases.find((c) => isOpen(c) && lodgingOf(c) === homeId && c.byPlayer && state.time.now - lastAct(c) < CRIME.aftermath.sealed[0]);
  if (same) { same.memo.vol = true; same.memo.dernier = state.time.now; return same; }
  const file = open(ctx, report('cambriolage', home.doorOutside, homeId, null, true, manIds));
  for (const t of state.crime.traces) if (lodgingOf(t) === homeId && t.caseId === null) t.caseId = file.id;
  if (state.crime.traces.some((t) => t.caseId === file.id)) putClue(ctx, file, { kind: 'trace', ref: null, label: 'Des traces à la porte ou à la fenêtre.' });
  // Dans un lieu, le vigile a pu appeler pour un intrus avant qu'on sache ce qui manque.
  if (home.towerId !== undefined) for (const c of sawInside(state, home.towerId)) if (c.called) testifies(ctx, file, c);
  return file;
}
function remoteBurglary(ctx: SimContext, e: EventOf<'team_done'>): void {
  const last = ctx.state.remote.history.at(-1);
  if (e.kind !== 'cambrioler' || e.outcome !== 'reussite' || last?.target.type !== 'maison' || last.endedAt < ctx.state.time.now - 1) return;
  burglary(ctx, last.target.homeId, ctx.state.remote.missions.find((m) => m.id === e.missionId)?.manIds ?? []);
}

/** Feux signalés, puis épaves à enlever. */
export function stepFires(ctx: SimContext): void {
  const { state } = ctx, { crime, time } = state;
  if (typeof crime.memo.pompiersA !== 'number' || time.now < crime.memo.pompiersA) return;
  const at = placeIn(crime.memo, 'feu'), id = typeof crime.memo.feuCas === 'number' ? crime.memo.feuCas : null;
  for (const key of ['pompiersA', 'feuX', 'feuZ', 'feuN', 'feuCas']) delete crime.memo[key];
  callEmergency(ctx, 'pompiers', at, id, null);
  for (const key of Object.keys(crime.memo)) if (key.startsWith('epave_')) {
    delete crime.memo[key];
    const car = vehicleById(state, Number(key.slice(6)));
    if (car?.mode === 'epave') { noteWreck(ctx, car.id); callEmergency(ctx, 'depanneuse', car.pos, id, null); }
  }
}
