/**
 * Enquête : un inspecteur, une avancée de temps en temps, des indices relevés, des suspects, puis mandat, perquisition, arrestation.
 * L'enquête ne touche jamais à la jauge de recherche. Elle avance pareil quand le joueur est loin ou à la planque.
 */
import { CRIME, GANGS } from '../../data';
import { canPay, hardness, legacyBonus, payFrom } from '../economy';
import { removeBody, whereIs } from '../npc';
import { playerUnit } from '../player/move';
import { tenantAllies } from '../property';
import { distance, isActive, itemById, newId, noCost, ownerOf, unitById } from '../query';
import {
  GANG_IDS, INSPECTOR_TEMPERS,
  type CaseActionId, type CaseFile, type Clue, type ClueKind, type Cost, type CrimeCommand, type EntityId, type GameState, type Inspector, type RejectReason,
  type SimContext, type Vec2,
} from '../types';
import { roomFor, spawnEnemy } from '../world';
import { hiddenSpot, rankEntries } from '../world/spawn';
import { sendAway } from './actors';
import { SEARCH, addStep, buildingPos, isOpen, makeKnown, num, outing, putClue, range, refresh, sceneOf, streetName } from './common';
import { callEmergency, carsBusy, travelTime } from './emergency';
import { isStained } from './traces';

const Q = CRIME.inquiry;

// --- Inspecteur ----------------------------------------------------------------------

export const inspectorOf = (state: GameState, file: CaseFile): Inspector | null => state.crime.inspectors.find((i) => i.id === file.inspectorId) ?? null;

/** Celui qui a le moins d'affaires. Ils sont quatre au plus et se souviennent du joueur. */
function assign(ctx: SimContext, file: CaseFile): void {
  const { state, rng } = ctx, { crime } = state;
  const load = (i: Inspector) => crime.cases.filter((c) => c.inspectorId === i.id && isOpen(c)).length;
  let who = [...crime.inspectors].sort((a, b) => load(a) - load(b) || a.id - b.id)[0] as Inspector | undefined;
  if (crime.inspectors.length < Q.inspectors && (!who || load(who) > 0)) {
    const names = Q.names.filter((n) => !crime.inspectors.some((i) => i.name === n));
    const weights = Object.fromEntries(INSPECTOR_TEMPERS.map((t) => [t, Q.tempers[t].weight])) as Record<Inspector['temper'], number>;
    who = { id: newId(state), name: rng.pick(names), temper: rng.weighted(weights), grudge: 0, boughtUntil: 0 };
    crime.inspectors.push(who);
  }
  if (who) file.inspectorId = who.id;
}

/** L'inspecteur est là : l'affaire devient une enquête. */
export function startInquiry(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { now } = state.time;
  if (file.status !== 'signale' && file.status !== 'cache') return;
  file.status = 'enquete';
  assign(ctx, file);
  const who = inspectorOf(state, file), gang = map.streets[file.streetId] && state.streets[file.streetId].gang;
  file.memo.indiceA = now;
  file.nextAt = now + pace(ctx, file);
  if (gang) file.suspects.push({ name: GANGS[gang].name, gang, isPlayer: false, weight: Q.gangWeight[file.byPlayer ? 0 : 1] });
  addStep(ctx, file, 'suspect', null, `${who ? `L'inspecteur ${who.name} (${Q.tempers[who.temper].name.toLowerCase()})` : 'Un inspecteur'} prend l'affaire.`);
}
const pace = (ctx: SimContext, file: CaseFile): number => {
  const who = inspectorOf(ctx.state, file);
  return range(ctx, Q.interval) / (who ? Q.tempers[who.temper].speed : 1);
};

/** Ce que chaque indice relevé pèse vraiment : ville plus dure, inspecteur qui connaît déjà le joueur, disparition plus lente. */
function weigh(state: GameState, file: CaseFile): number {
  const who = inspectorOf(state, file);
  return (1 + hardness(state)) * (1 + ((who?.grudge ?? 0) / 100) * Q.grudgeWeight) * (file.discovery.missing ? CRIME.discovery.missing.progressMult : 1);
}

export function stepInquiry(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { now } = state.time;
  // Un locataire bien informé prévient aussitôt.
  const wait = tenantAllies(state, 'informateur').length ? 0 : Q.knownAfter * (1 - legacyBonus(state, 'info_enquete'));
  if (typeof file.memo.signaleA === 'number' && !file.known && now >= file.memo.signaleA + wait) makeKnown(ctx, file);
  // Un indice qu'on n'a pas relevé à temps est perdu ; un témoin mort ou parti ne parlera plus.
  file.clues = file.clues.filter((c) => c.collected || ((c.until === null || now < c.until) && !(c.kind === 'temoin' && c.ref?.includes(':') && !canTalk(state, c.ref))));
  if (file.status === 'signale' && now >= startAt(file)) startInquiry(ctx, file);
  if (file.status === 'mandat') { stepWarrant(ctx, file); return; }
  if (file.status !== 'enquete' || file.nextAt === null || now < file.nextAt) return;
  file.nextAt = now + pace(ctx, file);
  advance(ctx, file);
}
/** L'inspecteur arrive avec les secours. Sans eux (petite affaire, scène attaquée), l'enquête commence quand même. */
const startAt = (f: CaseFile): number => num(f.memo, 'enqueteA', f.discovery.stage === 'trouve' ? num(f.memo, 'signaleA') + CRIME.emergency.stay.police * (CRIME.cases.minor.includes(f.kind) ? 1 : 2) : Infinity);
/** À l'hôpital, il parle quand même. */
const canTalk = (state: GameState, id: string): boolean => whereIs(state, id, state.time.now) !== null;

/** Le nom du joueur entre au dossier, une fois. */
function nameHim(ctx: SimContext, file: CaseFile): void {
  if (file.suspects.some((s) => s.isPlayer)) return;
  file.suspects.push({ name: ctx.state.player.man.name, gang: null, isPlayer: true, weight: 0 });
  addStep(ctx, file, 'suspect', null, 'Ton nom apparaît dans le dossier.');
}
/** Arrêté sur le lieu de son crime : l'inspecteur n'a plus à chercher, tout ce qui traîne là est relevé aussitôt et l'affaire est jugée. */
export function redHanded(ctx: SimContext): void {
  const caught = ctx.events.find((e) => e.type === 'player_caught');
  if (!caught) return;
  const { state } = ctx;
  for (const file of state.crime.cases) {
    if (!file.byPlayer || (file.status !== 'signale' && file.status !== 'enquete') || distance(sceneOf(ctx.map, file), caught.pos) > Q.caughtRange) continue;
    startInquiry(ctx, file);
    putClue(ctx, file, { kind: 'temoin', ref: 'police', label: "Des agents t'ont pris sur place.", known: true });
    nameHim(ctx, file);
    makeKnown(ctx, file);
    for (const clue of file.clues) {
      if (clue.collected) continue;
      clue.collected = clue.known = true;
      clue.strength = Math.min(100, Math.round(clue.strength * weigh(state, file)));
    }
    file.memo.indiceA = state.time.now;
    refresh(ctx, file, null);
  }
}

function advance(ctx: SimContext, file: CaseFile): void {
  const { state, rng } = ctx, { now } = state.time, who = inspectorOf(state, file);
  if (who && who.boughtUntil > now) return;
  const waiting = file.clues.filter((c) => !c.collected);
  if (!waiting.length) {
    if (now - num(file.memo, 'indiceA', file.at) >= Q.coldAfter * (CRIME.cases.minor.includes(file.kind) ? Q.minorCold : 1)) close(ctx, file);
    else if (!file.byPlayer) blame(ctx, file);
    return;
  }
  // Le méthodique prend le plus solide, les autres ce qui leur tombe sous la main.
  const clue = who?.temper === 'methodique' ? waiting.reduce((a, b) => (b.strength > a.strength ? b : a)) : rng.pick(waiting);
  clue.collected = true;
  clue.strength = Math.min(100, Math.round(clue.strength * weigh(state, file)));
  if (file.known) clue.known = true;
  file.memo.indiceA = now;
  addStep(ctx, file, 'indice', clue.kind === 'temoin' && clue.ref?.includes(':') ? clue.ref : null, `Indice relevé : ${clue.label}`);
  if (!file.byPlayer) { blame(ctx, file); return; }
  nameHim(ctx, file);
  if (who) who.grudge = Math.min(100, who.grudge + Q.grudgeStep * Q.tempers[who.temper].grudge);
  refresh(ctx, file, clue.id);
  if (file.progress >= Q.warrantAt) warrant(ctx, file);
}
/** Affaire d'un autre : le joueur n'y risque rien, le vrai suspect finit par se dessiner. */
function blame(ctx: SimContext, file: CaseFile): void {
  const s = file.suspects.find((o) => !o.isPlayer);
  if (!s || s.weight >= 100) { close(ctx, file, s ? 'autre_coupable' : 'classe'); return; }
  s.weight = Math.min(100, s.weight + Q.blameStep);
}
export function close(ctx: SimContext, file: CaseFile, outcome: 'classe' | 'autre_coupable' = 'classe'): void {
  file.status = 'classe';
  file.nextAt = null;
  file.memo.issue = outcome;
  addStep(ctx, file, 'classe', null, outcome === 'classe' ? "Plus aucune piste : l'affaire est classée." : 'Un autre coupable est désigné.');
}

// --- Mandat, perquisition, arrestation ----------------------------------------------------

/** Le bien au plus fort lien : celui du crime, puis le plus proche. null : aucun bien, donc aucune perquisition chez lui. */
function targetOf(ctx: SimContext, file: CaseFile): string | null {
  const own = ctx.map.properties.filter((p) => (ctx.state.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune');
  const gap = (p: (typeof own)[number]) => (p.buildingId === file.buildingId ? -1 : distance(p.door, file.pos));
  return own.sort((a, b) => gap(a) - gap(b))[0]?.id ?? null;
}
function warrant(ctx: SimContext, file: CaseFile): void {
  const at = ctx.state.time.now + range(ctx, Q.searchDelay), propertyId = targetOf(ctx, file);
  file.status = 'mandat';
  file.nextAt = at;
  file.warrant = { propertyId, at, done: false };
  addStep(ctx, file, 'mandat', null, `Le juge signe un mandat contre ${ctx.state.player.man.name}.`);
  ctx.emit({ type: 'warrant_issued', caseId: file.id, propertyId, at });
}
function stepWarrant(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { now } = state.time, w = file.warrant, { memo } = file;
  if (!w) return;
  const def = map.properties.find((p) => p.id === w.propertyId) ?? null;
  if (!w.done) {
    if (now < w.at) return;
    // Seuls des agents venus en voiture entrent dans un bien : la fouille attend un peu que les autres secours repartent.
    if (def && carsBusy(ctx, def.door) && num(memo, 'reports') < SEARCH.delays) {
      memo.reports = num(memo, 'reports') + 1;
      w.at = file.nextAt = now + SEARCH.delay;
      return;
    }
    w.done = true;
    // `ai/scene.ts` lit `done` : les agents envoyés à cette adresse entrent. Ce qu'ils trouvent se décide quand ils ressortent.
    if (def) callEmergency(ctx, 'police', def.door, null, null);
    memo.fouilleA = def ? now + travelTime(ctx, 'police', def.door) + SEARCH.stay : now;
    file.nextAt = memo.fouilleA;
    if (def) addStep(ctx, file, 'perquisition', null, `La police part fouiller : ${def.name}.`);
    return;
  }
  if (memo.arretA === undefined) {
    if (!searchDone(ctx, file, def?.door ?? null)) return;
    // Ce qu'il reste à trouver : l'arme, des vêtements tachés, un corps, des objets volés.
    const taken: string[] = [];
    const take = (clue: Clue | null | undefined, what: string) => {
      if (clue === undefined) return;
      taken.push(what);
      if (!clue) return;
      clue.known = true;
      // Déjà relevé : rien de neuf à annoncer.
      if (!clue.collected) { clue.collected = true; refresh(ctx, file, clue.id); }
    };
    take(file.clues.find((c) => c.kind === 'arme' && c.ref !== null && state.items[Number(c.ref)] !== undefined), "l'arme du crime");
    if (isStained(state)) take(file.clues.find((c) => c.kind === 'vetement') ?? null, 'des vêtements tachés');
    if (def !== null && state.npc.bodies.some((b) => b.id === file.bodyId && distance(b.pos, buildingPos(map, def.buildingId)) < 20)) {
      take(putClue(ctx, file, { kind: 'corps', ref: 'perquisition', label: 'Le corps était caché chez toi.' }), 'le corps');
      // Saisi pour de bon : plus rien à découvrir, et rien qui reste sur place.
      if (state.player.bodyId !== file.bodyId) {
        removeBody(ctx, file.bodyId!);
        memo.emporte = true;
        Object.assign(file.discovery, { stage: 'trouve', nextAt: null, missing: false });
      }
    }
    if (file.kind === 'cambriolage' && state.finance.goods.length > 0) {
      take(putClue(ctx, file, { kind: 'objet_revendu', ref: 'perquisition', label: 'Des objets volés retrouvés chez toi.' }), 'des objets volés');
      state.finance.goods = [];
    }
    const seen = taken.length > 0;
    addStep(ctx, file, 'perquisition', null, `${def ? `Perquisition : ${def.name}.` : 'Perquisition à la planque.'} ${seen ? `La police repart avec ${taken.join(', ')}.` : 'Rien de probant.'}`);
    ctx.emit({ type: 'property_searched', caseId: file.id, propertyId: w.propertyId, found: seen });
    memo.arretA = now + range(ctx, Q.arrest.after);
    file.nextAt = memo.arretA;
    return;
  }
  stepArrest(ctx, file);
}
/** Fouille finie : sous les yeux du joueur, le premier agent est ressorti (`memo.fouille`, posé par `ai/scene.ts`). Ailleurs, l'heure suffit. */
function searchDone({ state }: SimContext, file: CaseFile, door: Vec2 | null): boolean {
  const { now } = state.time, until = num(file.memo, 'fouilleA');
  const call = door && state.crime.calls.find((c) => c.kind === 'police' && distance(c.pos, door) < 1);
  const crew = call ? call.unitIds.flatMap((id) => unitById(state, id) ?? []) : [];
  if (!call || !crew.length || call.vehicleId === null || now >= until + SEARCH.late) return now >= until;
  return call.status === 'repart' || crew.some((u) => u.ai?.memo.fouille === true);
}
/**
 * Des agents viennent le prendre, sans que la jauge bouge : `ai` les conduit, l'arrestation est celle de la V3, puis `justice` ouvre le
 * procès. Ils ne le cherchent qu'en ville. S'il leur échappe, d'autres reviendront.
 */
function stepArrest(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { now } = state.time, { memo } = file, mission = outing(state), u = mission && playerUnit(state);
  if (now < num(memo, 'arretA', Infinity) || state.player.status.kind !== 'libre') return;
  if (!mission || !u || !isActive(u) || mission.kind !== 'sortie' || state.homes.active?.enteredBy || roomFor(ctx, mission, Q.arrest.agents) < Q.arrest.agents) return;
  // Une seule équipe à la fois, même avec trois mandats.
  if (num(state.crime.memo, 'arretA', -Infinity) > now) return;
  const spots = rankEntries(ctx, mission, [], u.pos);
  let sent = 0;
  for (let i = 0; i < Q.arrest.agents; i++) {
    const spot = hiddenSpot(ctx, mission, spots);
    if (!spot) break;
    const a = spawnEnemy(ctx, mission, 'agent', 'police', spot, u.pos, u.pos);
    if (!a.ai) continue;
    a.ai.mode = 'mefiant';
    a.ai.awareness = 100;
    // On leur a dit où il est, et le temps d'y aller.
    a.ai.lastSeen = { unitId: u.id, pos: { ...u.pos }, at: now + Q.arrest.patience };
    a.ai.memo.arrete = true;
    sent++;
  }
  if (!sent) return;
  memo.arretA = state.crime.memo.arretA = now + range(ctx, Q.arrest.retry);
  if (memo.cherche !== true) addStep(ctx, file, 'arrestation', null, `Des agents ont l'ordre d'arrêter ${state.player.man.name}.`);
  memo.cherche = true;
}

// --- Pour `justice` -------------------------------------------------------------------------

export function chargeableIds(state: GameState): EntityId[] {
  return state.crime.cases.filter((c) => c.status === 'mandat' || (c.status === 'enquete' && c.progress >= Q.chargeFrom && c.suspects.some((s) => s.isPlayer))).map((c) => c.id);
}
/** L'affaire la plus lourde, plus une petite part des autres. */
export function chargeFor(state: GameState, ids: readonly EntityId[]): number {
  const own = state.crime.cases.filter((c) => ids.includes(c.id)).map((c) => c.progress * Q.severity[c.kind]).sort((a, b) => b - a);
  return Math.round(Math.min(100, own.reduce((n, v, i) => n + (i ? v * Q.otherCases : v), 0)));
}

// --- Actions du joueur ------------------------------------------------------------------------

type CaseAction = Extract<CrimeCommand, { type: 'case_action' }>;
const AIMS: Record<CaseActionId, ClueKind | null> = { intimider: 'temoin', payer: 'temoin', jeter_arme: 'arme', repeindre: 'voiture', accuser: null, corrompre: null };
const costOf = (action: CaseActionId): Cost => ({ ...noCost(), money: CRIME.actions[action].cost });

export function checkAction(state: GameState, c: CaseAction): RejectReason | null {
  const file = state.crime.cases.find((o) => o.id === c.caseId);
  if (!file || !file.known) return 'introuvable';
  if (state.player.status.kind !== 'libre') return 'personnage_indisponible';
  if (!isOpen(file)) return 'trop_tard';
  const kind = AIMS[c.action];
  if (kind !== null) {
    const clue = file.clues.find((o) => o.id === c.clueId);
    if (!clue || !clue.known || clue.kind !== kind) return 'introuvable';
    if (clue.action !== null) return 'deja_fait';
    if (c.action === 'jeter_arme') {
      const item = itemById(state, Number(clue.ref));
      // Rangée d'abord : on ne jette pas une arme qu'un homme porte.
      if (item && ownerOf(state, item.id)) return 'objet_equipe';
    }
  } else if (c.action === 'accuser') {
    if (c.gang === null || !GANG_IDS.includes(c.gang)) return 'introuvable';
    if (file.memo.accuse === true) return 'deja_fait';
  } else {
    const who = inspectorOf(state, file);
    if (!who) return 'pas_encore_disponible';
    if (file.memo.corrompu === true || who.boughtUntil > state.time.now) return 'deja_fait';
  }
  return canPay(state, costOf(c.action), 'libre') ? null : 'trop_cher';
}
export function applyAction(ctx: SimContext, c: CaseAction): RejectReason | null {
  const reason = checkAction(ctx.state, c);
  if (reason) return reason;
  const { state, rng } = ctx, file = state.crime.cases.find((o) => o.id === c.caseId)!, data = CRIME.actions[c.action], { memo } = file;
  const cost = costOf(c.action);
  if (cost.money > 0 && !payFrom(ctx, cost, 'libre', 'justice')) return 'trop_cher';
  const clue: Clue | null = file.clues.find((o) => o.id === c.clueId) ?? null, who = inspectorOf(state, file);
  const success = rng.chance(data.success * (c.action === 'corrompre' && who ? Q.tempers[who.temper].bribe : 1));
  if (AIMS[c.action] !== null && clue) {
    clue.action = c.action;
    if (success) {
      clue.strength = Math.max(0, clue.strength + data.strength);
      if (clue.strength <= 0) file.clues = file.clues.filter((o) => o !== clue);
      // `economy` seul retire un objet : l'arme ne sert plus de preuve, même encore en réserve.
      if (c.action === 'jeter_arme' && clue.ref !== null) delete state.crime.weapons[clue.ref];
    }
  } else if (c.action === 'accuser' && c.gang !== null) {
    memo.accuse = true;
    if (success) {
      const s = file.suspects.find((o) => o.gang === c.gang), name = GANGS[c.gang].name;
      if (s) s.weight = Math.max(s.weight, Q.blame); else file.suspects.push({ name, gang: c.gang, isPlayer: false, weight: Q.blame });
      memo.ecart = num(memo, 'ecart') + data.strength;
    }
  } else {
    memo.corrompu = true;
    if (success && who) { who.boughtUntil = state.time.now + Q.boughtFor; memo.ecart = num(memo, 'ecart') + data.strength; }
  }
  if (!success) {
    memo.ecart = num(memo, 'ecart') + data.backfire;
    if (who) who.grudge = Math.min(100, who.grudge + data.backfire * Q.tempers[who.temper].grudge * Q.grudgeWeight);
  }
  addStep(ctx, file, 'indice', null, `${data.name} : ${success ? 'ça a marché.' : "ça s'est retourné contre toi."}`, true);
  ctx.emit({ type: 'case_action_done', caseId: file.id, action: c.action, success });
  refresh(ctx, file, clue?.id ?? null);
  return null;
}

/** Objets volés revendus depuis le dernier passage : un receleur peut parler. Une commande de vente n'est vue par aucun pas. */
export function watchSales(ctx: SimContext): void {
  const { state, rng } = ctx, { crime, finance } = state;
  for (const [id, f] of Object.entries(finance.fences)) {
    const key = `achats_${id}`, before = num(crime.memo, key, f.bought);
    crime.memo[key] = f.bought;
    if (f.bought <= before || !rng.chance(Q.resaleChance)) continue;
    const file = [...crime.cases].reverse().find((c) => isOpen(c) && c.byPlayer && (c.kind === 'cambriolage' || c.memo.vol === true));
    if (file) putClue(ctx, file, { kind: 'objet_revendu', ref: id, label: 'Un objet volé est réapparu chez un receleur.' });
  }
}
