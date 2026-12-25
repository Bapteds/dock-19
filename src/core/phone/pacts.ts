/** Accords avec un gang rival. `world` les respecte (`read.pactWith`) ; ici, quand il accepte, et ce qui les rompt. */
import { PHONE } from '../../data';
import type { Contact, GameState, GangId, PactKind, Photo, RejectReason, SimContext, StreetId, TextRef } from '../types';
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
/** Un accord arraché : il se tait `time` secondes, et s'en souviendra. */
function yieldTo(ctx: SimContext, contact: Contact, gangId: GangId, time: number, why: string): void {
  const { state } = ctx, { now } = state.time;
  state.phone.pacts.push({ gangId, kind: 'treve', streetId: null, until: now + time });
  contact.memo.accordA = now + P.every;
  note(ctx, contact, why);
}
/** Le menacer : une fois par `every`, et jamais pendant un accord. Pure. */
export function checkThreat(state: GameState, contact: Contact): RejectReason | null {
  if (contact.ref.type !== 'rival') return 'introuvable';
  const { gangId } = contact.ref;
  if (state.phone.pacts.some((p) => p.gangId === gangId)) return 'inutile';
  return state.time.now < Math.max(Number(contact.memo.accordA ?? 0), Number(contact.memo.menaceA ?? 0)) ? 'pas_encore_disponible' : null;
}
/** Plus de rues que lui : il recule un moment. Sinon il en rit. Dans les deux cas, il le prend mal. */
export function threaten(ctx: SimContext, contact: Contact): TextRef {
  const { state } = ctx;
  if (contact.ref.type !== 'rival' || checkThreat(state, contact)) return talk(ctx, contact, 'dit/menace_rival');
  const { gangId } = contact.ref, list = Object.values(state.streets), mine = list.filter((s) => s.owner === 'joueur').length, his = list.filter((s) => s.owner === 'gang' && s.gang === gangId).length;
  contact.memo.menaceA = state.time.now + P.every;
  changeRelation(ctx, contact, -PHONE.relation.helped);
  if (mine <= his) { note(ctx, contact, 'menace_rire'); return talk(ctx, contact, 'dit/menace_rival'); }
  yieldTo(ctx, contact, gangId, P.menace, 'menace_recule');
  return talk(ctx, contact, 'dit/menace_recule', { temps: spanOf(P.menace) });
}
/** Une scène de crime prise dans une rue que ce gang tient : la police irait chez lui. C'est un moyen de pression. Pure. */
export const pressesRival = (state: GameState, contact: Contact, { subject, streetId }: Photo): boolean =>
  contact.ref.type === 'rival' && subject.type === 'scene' && subject.caseId !== null && streetId !== null && state.streets[streetId].owner === 'gang' && state.streets[streetId].gang === contact.ref.gangId;
/** Il accepte une trêve sans condition de relation, contre la photo. Une fois par affaire, au rythme des accords. Rend sa réponse. */
export function pressRival(ctx: SimContext, contact: Contact, photo: Photo): TextRef {
  const { state } = ctx, key = photo.subject.type === 'scene' ? `pression:${photo.subject.caseId}` : '';
  if (contact.ref.type !== 'rival' || !key || !pressesRival(state, contact, photo)) return talk(ctx, contact, 'photo/recu/scene');
  if (state.phone.memo[key] === true || pactWith(state, contact.ref.gangId, 'treve') || state.time.now < Number(contact.memo.accordA ?? 0)) return talk(ctx, contact, 'photo/pression/deja');
  state.phone.memo[key] = true;
  state.phone.photos = state.phone.photos.filter((p) => p.id !== photo.id);
  yieldTo(ctx, contact, contact.ref.gangId, P.treve, 'pression');
  changeRelation(ctx, contact, -PHONE.relation.helped);
  return talk(ctx, contact, 'photo/pression', { temps: spanOf(P.treve) });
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
