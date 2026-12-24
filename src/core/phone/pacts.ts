/** Accords avec un gang rival. `world` les respecte (`read.pactWith`) ; ici, quand il accepte, et ce qui les rompt. */
import { PHONE } from '../../data';
import type { Contact, GameState, PactKind, RejectReason, SimContext, StreetId, TextRef } from '../types';
import { changeRelation } from './bonds';
import { contactById } from './contacts';
import { addMessage } from './messages';
import { note, spanOf, streetName, talk } from './people';
import { pactWith } from './read';

const P = PHONE.pacts;

export function checkPact(state: GameState, contact: Contact, kind: PactKind): RejectReason | null {
  if (contact.ref.type !== 'rival') return 'introuvable';
  if (pactWith(state, contact.ref.gangId, 'treve') || pactWith(state, contact.ref.gangId, kind)) return 'inutile';
  if (contact.relation < (kind === 'treve' ? P.treveAt : P.partageAt)) return 'relation_insuffisante';
  return state.time.now < Number(contact.memo.accordA ?? 0) ? 'pas_encore_disponible' : null;
}
export function askPact(ctx: SimContext, contact: Contact, kind: PactKind, streetId: StreetId | null): TextRef {
  const { state } = ctx, { now } = state.time;
  if (contact.ref.type !== 'rival' || checkPact(state, contact, kind) || (kind === 'partage' && !streetId)) return talk(ctx, contact, 'reponse/impossible');
  state.phone.pacts.push({ gangId: contact.ref.gangId, kind, streetId, until: now + P[kind] });
  contact.memo.accordA = now + P.every;
  note(ctx, contact, `pacte_${kind}`, streetId ? { rue: streetName(streetId) } : {});
  return talk(ctx, contact, `reponse/${kind}`, { temps: spanOf(P[kind]), ...(streetId && { rue: streetName(streetId) }) });
}
/** Fini avec le temps, ou rompu : attaquer une rue de ce gang met fin à tout. */
export function stepPacts(ctx: SimContext): void {
  const { state } = ctx, { phone } = state;
  if (!phone.pacts.length) return;
  // L'état, pas les événements : ceux d'une commande ne passent pas par le pas. Lui-même, ou ses hommes envoyés.
  const { mission } = state;
  const targets = state.remote.missions.flatMap((m) => (m.kind === 'attaquer' && m.target.type === 'rue' && m.phase !== 'retour' && m.phase !== 'rappel' ? [m.target.streetId] : []));
  if (mission?.kind === 'prise' && !mission.outcome) targets.push(mission.streetId);
  for (const streetId of targets) {
    const { gang } = state.streets[streetId];
    if (!phone.pacts.some((p) => p.gangId === gang)) continue;
    phone.pacts = phone.pacts.filter((p) => p.gangId !== gang);
    say(ctx, gang, 'message/pacte_rompu');
    changeRelation(ctx, contactById(state, `rival:${gang}`), -PHONE.relation.helped * 2);
  }
  if (state.time.tick % 20) return;
  for (const p of phone.pacts) if (p.until <= state.time.now) say(ctx, p.gangId, 'message/pacte_fini');
  phone.pacts = phone.pacts.filter((p) => p.until > state.time.now);
}
function say(ctx: SimContext, gangId: string, key: string): void {
  const contact = contactById(ctx.state, `rival:${gangId}`);
  if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, key) }, true);
}
