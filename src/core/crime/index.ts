/**
 * V4. Dossiers de crime, traces, secours, enquêtes. Propriétaire : dev-enquete. Seul module à écrire dans `state.crime`.
 * Un crime = un dossier. Contrat : docs/ARCHITECTURE.md, « Crimes et enquêtes (V4) ». Appelé seulement si `V4_OPEN`.
 *
 * `open.ts` : quel acte ouvre quel dossier. `discover.ts` : qui le découvre, quand, pourquoi. `emergency.ts` : secours. `traces.ts` : traces et
 * vêtements. `phone.ts` : ce que le téléphone trahit. `inquiry.ts` : indices, inspecteur, mandat. `aftermath.ts` : suites. `actors.ts` : les gens qui jouent une étape à l'écran.
 */
import { CRIME } from '../../data';
import { PHONE_OPEN, V4_OPEN } from '../query';
import type {
  CaseFile, CaseSummary, Clue, CrimeCommand, CrimeReport, CrimeState, EmergencyKind, EntityId, FactKind, GameState, Interaction, Person,
  RejectReason, SimContext, Trace, Vec2,
} from '../types';
import { personOf } from '../npc';
import { getMap } from '../world';
import { stepAccidents } from './accident';
import { stepAftermath } from './aftermath';
import { isNamed, isNewRule, isOpen, lastAct, outing, putClue } from './common';
import { EVERY, applyGesture, chanceOf, checkGesture, gestureOffers, signs, stepDiscovery, type Sign } from './discover';
import * as emergency from './emergency';
import { readHeists, stepHeists } from './heist';
import { applyAction, chargeFor, chargeableIds, checkAction, pettyFiles, redHanded, repair, settleNames, stepInquiry, watchSales } from './inquiry';
import { open, readEvents, stepFires } from './open';
export { displayTheft } from './open';
import { stepPhoneTrail } from './phone';
import { bareFace, forgetSights, noteCallers } from './sight';
import { addTraceAt, canWash, clean, isStained, readShots, stepStain, stepTraces } from './traces';

/** Dossier de ce corps. Tant qu'il existe, `npc/bodies.ts` ne le fait plus trouver tout seul et `world/police.ts` ne compte pas `body_found`. */
export { caseOfBody } from './common';
/** Réponse à la mesure de l'affaire : la police a-t-elle posé un ruban, écarte-t-elle les curieux. Pour `render`, `crowd` et `ai`. */
export { clearsCrowd, isHot, isTaped } from './emergency';
/** Le joueur est-il au dossier, et pourquoi. Pour l'interface. */
export { isNamed, whyNamed } from './common';
export { GIVEN_AWAY, bribeOdds, clueWeight, effectOf, pettyFiles, searchPlace } from './inquiry';
/** Téléphone, pour `phone` et `nav` : écoute, traçage, saisie, téléphone d'une victime. */
export { overhear, photoValue, relativeWarns, seizePhone, stallDiscovery, tapReason, tapRisk, traceZone, victimPhoneOf, type TapReason } from './phone';

export function newCrime(): CrimeState {
  return { cases: [], archive: [], traces: [], calls: [], inspectors: [], stain: null, weapons: {}, memo: {} };
}

// --- Lire -------------------------------------------------------------------------

export function caseById(state: GameState, id: EntityId | null): CaseFile | null {
  return id === null ? null : (state.crime.cases.find((c) => c.id === id) ?? null);
}
/** Dossiers à montrer au joueur. */
export function knownCases(state: GameState): CaseFile[] {
  return state.crime.cases.filter((c) => c.known);
}
/** Chance que ce visiteur entre et trouve le corps : lien, caractère, porte, gestes du joueur. Pure, 0 à 1. */
export function enterChance(state: GameState, file: CaseFile, visitor: Person): number {
  return chanceOf(state, file, visitor);
}
/** Ce qui trahit un lieu vu de dehors, avant la découverte. Pour le rendu (fenêtre, boîte aux lettres) et le son (téléphone, chien). */
export function signsOf(state: GameState): Sign[] {
  return signs(state);
}
/** Vitesse à laquelle les gens se méfient : au-dessus de 1 avec des vêtements tachés. Pour `npc/senses.ts`. */
export function stainMult(state: GameState): number {
  return isStained(state) ? CRIME.traces.stainNotice : 1;
}
/** Prix d'un bien après un crime dans ses murs, 1 sinon. Pour `property.propertyPrices`. */
export function crimePriceMult(state: GameState, buildingId: string): number {
  const until = state.crime.memo[`prix_${buildingId}`];
  return typeof until === 'number' && state.time.now < until ? CRIME.aftermath.priceMult : 1;
}
/** Force de l'accusation contre le joueur sur ces dossiers, 0 à 100. Pour `justice`. */
export function chargeOf(state: GameState, caseIds: readonly EntityId[]): number {
  return chargeFor(state, caseIds);
}
/** Dossiers au mandat ou en enquête contre le joueur, à juger ensemble. */
export function chargeable(state: GameState): EntityId[] {
  return chargeableIds(state);
}
/** Touche E : gestes sur un lieu de crime. */
export function crimeInteractions(state: GameState): Interaction[] {
  if (!V4_OPEN) return [];
  const offers = gestureOffers(state), unit = outing(state)?.units.find((u) => u.manId === state.player.man.id);
  if (unit && isStained(state) && canWash(state, getMap())) offers.push({ id: 'crime:laver', label: 'Laver ses vêtements', pos: { ...unit.pos }, command: { type: 'wash_clothes' }, reason: null });
  return offers;
}

// --- Demander ---------------------------------------------------------------------

/** Ouvre un dossier, ou rend celui du même crime. null si la V4 est fermée. */
export function openCase(ctx: SimContext, report: CrimeReport): EntityId | null {
  return V4_OPEN ? open(ctx, report).id : null;
}
export function addClue(ctx: SimContext, caseId: EntityId, clue: Pick<Clue, 'kind' | 'ref' | 'label'> & { strength?: number }): void {
  const file = V4_OPEN ? caseById(ctx.state, caseId) : null;
  // Déjà puni sur le moment : le téléphone ne rouvre pas cette affaire.
  if (!file || (clue.kind === 'telephone' && file.memo.puni === true)) return;
  const link = hearsay(ctx.state, file, clue);
  // Il accuse sans avoir rien vu : la police l'écoute, sans nom à écrire.
  const label = link === null && clue.label.includes("t'avoir reconnu") ? clue.label.replace("dit t'avoir reconnu", "accuse quelqu'un sans l'avoir vu") : link === null && clue.kind === 'telephone' && file.byPlayer ? "Une photo montre quelqu'un sur les lieux, le visage caché." : clue.label;
  putClue(ctx, file, { ...clue, label, link });
}
/** Ce que raconte quelqu'un ne nomme le joueur que s'il sait que c'est lui, et si l'acte se voyait. Une caméra ou une photo parlent seules. */
function hearsay(state: GameState, file: CaseFile, clue: Pick<Clue, 'kind' | 'ref' | 'label'>): string | null {
  if (!file.byPlayer) return null;
  if (clue.kind === 'camera') return bareFace(file) ? 'une caméra t\'a filmé' : null;
  // Une photo prise par un autre : comme une caméra, elle ne nomme qu'un visage découvert.
  if (clue.kind === 'telephone') return bareFace(file) ? 'une photo te montre sur les lieux' : null;
  if (clue.kind === 'objet_revendu') return 'un objet volé a été revendu par toi';
  if (clue.kind !== 'temoin' || clue.ref === null || !(file.memo.expose === true || file.memo.vu === true)) return null;
  // On ne raconte pas l'avoir vu s'il était masqué, ou si seul un de ses hommes était là. Une affaire d'avant cette règle garde la sienne.
  if (isNewRule(file) && !(file.memo.coup === undefined ? bareFace(file) : file.memo.reconnu === true)) return null;
  const known = personOf(state, clue.ref), list = known ? (state.people.list[clue.ref.split('~')[0]]?.memories ?? []) : [];
  const sure = list.some((m) => m.aboutPlayer && ACTS.has(m.kind) && (m.caseId === file.id || Math.abs(m.at - lastAct(file)) <= CRIME.cases.mergeTime));
  return sure ? `${known!.name} raconte que c'est toi` : null;
}
const ACTS: ReadonlySet<FactKind> = new Set<FactKind>(['meurtre', 'violence', 'vol']);
export function addTrace(ctx: SimContext, trace: Pick<Trace, 'kind' | 'pos' | 'heading' | 'buildingId' | 'caseId'>): void {
  if (V4_OPEN) addTraceAt(ctx, trace.kind, trace.pos, trace.heading, trace.buildingId, trace.caseId);
}
/** Appel aux secours. Les véhicules passent par `traffic.callVehicle`. */
export function callEmergency(ctx: SimContext, kind: EmergencyKind, pos: Vec2, caseId: EntityId | null, calledBy: string | null): void {
  if (V4_OPEN) emergency.callEmergency(ctx, kind, pos, caseId, calledBy);
}
/** Le jugement est rendu : ces dossiers se ferment et ne seront jamais punis une seconde fois. Pour `justice`. */
export function closeCases(ctx: SimContext, caseIds: readonly EntityId[], outcome: CaseSummary['outcome']): void {
  for (const c of ctx.state.crime.cases) {
    if (!caseIds.includes(c.id) || !isOpen(c)) continue;
    c.status = outcome === 'classe' || outcome === 'oublie' || outcome === 'autre_coupable' ? 'classe' : 'juge';
    c.nextAt = null;
    // Souvent demandé par une commande, qu'aucun pas ne revoit : le résumé et `case_closed` partent à l'étape suivante.
    c.memo.issue = outcome;
    c.steps.push({ at: ctx.state.time.now, what: 'classe', personId: null, text: VERDICTS[outcome], known: true });
  }
}
const VERDICTS: Record<CaseSummary['outcome'], string> = {
  classe: "L'affaire est classée.", relaxe: 'Relaxe : cette affaire est finie.', amende: 'Jugé : une amende.', peine: 'Jugé : une peine de prison.',
  oublie: "L'affaire est oubliée.", autre_coupable: 'Un autre a été condamné.',
};

/** Arrêté sans procès : la peine ou l'avocat de l'arrestation valent aussi pour ses petits dossiers, qui se ferment avec. */
function settlePetty(ctx: SimContext): void {
  const { memo } = ctx.state.crime;
  for (const e of ctx.events) {
    if (e.type !== 'player_status') continue;
    if (e.status === 'arrete') { memo.petits = pettyFiles(ctx.state).join(','); continue; }
    if (typeof memo.petits !== 'string') continue;
    // Un procès a eu lieu : il a déjà fermé ce qu'il jugeait.
    if (memo.petits) closeCases(ctx, memo.petits.split(',').map(Number), e.status === 'prison' ? 'peine' : 'amende');
    delete memo.petits;
  }
}

// --- Commandes et pas ----------------------------------------------------------------

export function checkCrimeCommand(state: GameState, command: CrimeCommand): RejectReason | null {
  switch (command.type) {
    case 'scene_gesture': return checkGesture(state, command.caseId, command.gesture);
    case 'wash_clothes': return !isStained(state) ? 'inutile' : canWash(state, getMap()) ? null : 'hors_de_portee';
    case 'case_action': return checkAction(state, command);
  }
}
export function applyCrimeCommand(ctx: SimContext, command: CrimeCommand): RejectReason | null {
  const reason = checkCrimeCommand(ctx.state, command);
  if (reason) return reason;
  if (command.type === 'case_action') return applyAction(ctx, command);
  if (command.type === 'wash_clothes') clean(ctx);
  else applyGesture(ctx, command.caseId, command.gesture);
  return null;
}

/** Notes qui n'ont de sens que pendant une sortie. */
const OUTING_NOTES = /^(touche|epave|entree|vol|tache)_/;

/** Un pas, après `world` : lit `ctx.events` (morts, vols, tirs, corps), fait avancer dossiers, traces et secours. */
export function stepCrime(ctx: SimContext): void {
  const { state } = ctx, { crime, time } = state;
  for (const file of crime.cases) if (typeof file.memo.regle !== 'number') repair(ctx, file);
  noteCallers(state);
  readEvents(ctx);
  readHeists(ctx);
  redHanded(ctx);
  settlePetty(ctx);
  if (PHONE_OPEN) stepPhoneTrail(ctx);
  readShots(ctx);
  stepStain(ctx);
  stepTraces(ctx);
  emergency.stepEmergency(ctx);
  if (time.tick % EVERY) return;
  stepAccidents(ctx);
  stepHeists(ctx);
  stepFires(ctx);
  for (const file of [...crime.cases]) {
    if (isOpen(file)) {
      stepDiscovery(ctx, file);
      emergency.stepScene(ctx, file);
      stepInquiry(ctx, file);
    }
    emergency.stepRemains(ctx, file);
    if (stepAftermath(ctx, file) && emergency.forgetBodies(ctx, file)) crime.cases = crime.cases.filter((c) => c !== file);
  }
  settleNames(ctx);
  if (time.tick % (EVERY * 10)) return;
  forgetSights(state);
  watchSales(ctx);
  if (!state.mission) for (const key in crime.memo) if (OUTING_NOTES.test(key)) delete crime.memo[key];
  for (const key in crime.memo) if (key.startsWith('prix_') && Number(crime.memo[key]) <= time.now) delete crime.memo[key];
}
