/** Le téléphone d'une victime : on le prend sur le corps, un proche appelle. Répondre fait gagner du temps, ou éveille un doute. */
import { PHONE } from '../../data';
import { addClue, relativeWarns, stallDiscovery, victimPhoneOf } from '../crime';
import { distance, newId } from '../query';
import type { Body, EntityId, GameState, RejectReason, SimContext } from '../types';
import { bossOf } from './people';

const V = PHONE.victim, REACH = 2.5;
export type VictimAnswer = 'mentir' | 'message' | 'ignorer';

/** Le corps à ses pieds dont le téléphone n'est pas encore pris. Sans affaire, personne ne le cherche : rien à prendre. Pure. */
export function bodyInReach(state: GameState): Body | null {
  const boss = state.phase === 'mission' ? bossOf(state) : null;
  return boss && boss.vehicleId === null ? state.npc.bodies.find((b) => b.vehicleId === null && distance(b.pos, boss.pos) <= REACH && typeof victimPhoneOf(state, b.id)?.caseId === 'number') ?? null : null;
}
export const checkTake = (state: GameState, bodyId: EntityId): RejectReason | null => (bodyInReach(state)?.id === bodyId ? null : 'hors_de_portee');
export function takeVictim(ctx: SimContext, bodyId: EntityId): void {
  const { state } = ctx, { now } = state.time, found = victimPhoneOf(state, bodyId);
  if (!found) return;
  const id = newId(state);
  state.phone.victims.push({ id, ...found, takenAt: now, nextRingAt: now + ctx.rng.range(V.ringEvery[0], V.ringEvery[1]), doubt: 0 });
  ctx.emit({ type: 'phone_victim', victimPhoneId: id, what: 'pris' });
}
export function answerVictim(ctx: SimContext, id: EntityId, answer: VictimAnswer): void {
  const { state } = ctx, victim = state.phone.victims.find((v) => v.id === id);
  if (!victim) return;
  victim.nextRingAt = state.time.now + ctx.rng.range(V.ringEvery[0], V.ringEvery[1]);
  victim.doubt = Math.min(100, victim.doubt + V.doubt[answer]);
  if (answer !== 'ignorer' && victim.caseId !== null) stallDiscovery(ctx, victim.caseId, answer === 'mentir' ? V.lieGain : V.messageGain);
  ctx.emit({ type: 'phone_victim', victimPhoneId: id, what: 'repondu' });
  if (victim.doubt < 100) return;
  relativeWarns(ctx, victim);
  ctx.emit({ type: 'phone_victim', victimPhoneId: id, what: 'doute' });
  state.phone.victims = state.phone.victims.filter((v) => v !== victim);
}
/** Pas pendant que son proche est en ligne. Pure. */
export function checkThrowVictim({ phone }: GameState, id: EntityId): RejectReason | null {
  if (!phone.victims.some((v) => v.id === id)) return 'introuvable';
  return phone.call && phone.incidents.some((i) => i.id === phone.call!.incidentId && i.memo.victimId === id) ? 'ligne_occupee' : null;
}
/** Jeté : plus personne ne l'entend sonner, et ce qui attendait une réponse n'en attend plus. */
export function throwVictim({ state: { phone } }: SimContext, id: EntityId): void {
  phone.victims = phone.victims.filter((v) => v.id !== id);
  const waiting = phone.incidents.filter((i) => i.memo.victimId === id).map((i) => i.id);
  phone.incidents = phone.incidents.filter((i) => !waiting.includes(i.id));
  for (const m of Object.values(phone.messages).flat()) if (m.incidentId !== null && waiting.includes(m.incidentId)) m.replies = [];
}
/** Pris sur le joueur : chacun relie son propriétaire à celui qui l'avait en poche. */
export function seizeVictims(ctx: SimContext): void {
  const { state } = ctx;
  for (const { id, caseId, personId } of [...state.phone.victims]) {
    const file = state.crime.cases.find((c) => c.id === caseId), ref = `victime_saisie:${personId}`;
    if (file) {
      addClue(ctx, file.id, { kind: 'telephone', ref, label: SEIZED, strength: V.seized });
      const clue = file.clues.find((k) => k.kind === 'telephone' && k.ref === ref);
      // Aucun visage à reconnaître ici : l'objet était dans sa poche.
      if (clue) { clue.label = SEIZED; if (file.byPlayer) file.memo[`lien_${clue.id}`] = 'le téléphone de la victime était dans ta poche'; }
    }
    throwVictim(ctx, id);
    ctx.emit({ type: 'phone_victim', victimPhoneId: id, what: 'perdu' });
  }
}
const SEIZED = 'Le téléphone de la victime, trouvé sur toi.';
/** Affaire découverte ou finie : ce téléphone ne sert plus à rien, et cela se dit. */
export function stepVictims(ctx: SimContext): void {
  const { state } = ctx;
  if (!state.phone.victims.length) return;
  // Dès la prise : cela se juge avec le reste.
  if (ctx.events.some((e) => e.type === 'player_caught')) return seizeVictims(ctx);
  if (state.time.tick % 100) return;
  for (const { id, caseId } of [...state.phone.victims]) {
    const file = state.crime.cases.find((c) => c.id === caseId);
    if ((file && file.discovery.stage !== 'trouve' && file.status !== 'classe' && file.status !== 'juge') || checkThrowVictim(state, id) === 'ligne_occupee') continue;
    throwVictim(ctx, id);
    ctx.emit({ type: 'phone_victim', victimPhoneId: id, what: 'perdu' });
  }
}
