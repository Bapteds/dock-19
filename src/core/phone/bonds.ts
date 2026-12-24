/**
 * Ce que le joueur devient pour ses contacts. Un homme garde sa loyauté, un habitant son opinion, un client sa relation : ils ont leur
 * propre système. Ici, la relation des autres, l'oubli, et ceux dont le numéro s'apprend tout seul.
 */
import { PHONE } from '../../data';
import { changeLoyalty } from '../economy/men';
import { buildingAt, isPlaceKnown } from '../nav';
import { personGone, personMood } from '../npc';
import { clamp } from '../query';
import { CLIENT_IDS, SHOP_IDS, type Contact, type ContactRef, type GameState, type SimContext } from '../types';
import { getMap } from '../world';
import { addContact, contactById, contactIdOf, isServiceUnlocked } from './contacts';
import { manOf } from './people';

const R = PHONE.relation;

/** Seule façon de changer une relation du téléphone. Client et habitant : la leur ne se change pas d'ici. */
export function changeRelation(ctx: SimContext, contact: Contact | null, delta: number): void {
  if (!contact || !delta) return;
  const { state } = ctx, man = manOf(state, contact);
  let relation: number, change: number;
  if (man) { change = changeLoyalty(ctx, man, delta); relation = man.loyalty; }
  else if (contact.ref.type === 'habitant' || contact.ref.type === 'client' || contact.ref.type === 'inconnu') return;
  else {
    relation = clamp(contact.relation + delta, 0, 100);
    change = relation - contact.relation;
    contact.relation = relation;
    contact.mood = relation < R.angryUnder ? 'fache' : relation > R.gladOver ? 'content' : 'neutre';
  }
  if (change) ctx.emit({ type: 'phone_relation', contactId: contact.id, relation, delta: change });
}

/** Un numéro de plus. `quiet` : au chargement, rien à annoncer. */
export function learnNumber(ctx: SimContext, ref: ContactRef): Contact | null {
  const { state } = ctx, had = contactById(state, contactIdOf(ref))?.hasNumber ?? false, contact = addContact(state, ref, true);
  if (contact && !had) ctx.emit({ type: 'phone_contact', contactId: contact.id, what: 'numero' });
  return contact;
}

/** Comptoirs où il est passé, commerces protégés, locataires, commanditaires : leur numéro vient avec l'affaire. */
export function syncOthers(ctx: SimContext): void {
  const { state } = ctx, map = getMap(), { contacts } = state.phone;
  for (const s of map.services) {
    if (contactById(state, `service:${s.id}`)) continue;
    const at = buildingAt(map, s.pos, 3);
    if (at !== null && isPlaceKnown(state, at) && isServiceUnlocked(state, s)) learnNumber(ctx, { type: 'service', serviceId: s.id });
  }
  for (const shopId of SHOP_IDS) if (state.shops[shopId].status === 'protege' && !contactById(state, `commerce:${shopId}`)) learnNumber(ctx, { type: 'commerce', shopId });
  for (const clientId of CLIENT_IDS) {
    if (contactById(state, `client:${clientId}`)) continue;
    if (state.contracts.clients[clientId].done > 0 || state.contracts.list.some((c) => c.clientId === clientId && c.status === 'accepte')) learnNumber(ctx, { type: 'client', clientId });
  }
  for (const propertyId in state.estate.list) {
    const { tenant } = state.estate.list[propertyId], ref = tenant && { type: 'locataire' as const, propertyId, since: tenant.since };
    if (ref && !contactById(state, contactIdOf(ref))) { const contact = learnNumber(ctx, ref); if (contact) contact.memo.nom = tenant.name; }
  }
  for (const c of contacts) {
    if (c.ref.type === 'locataire') c.gone = state.estate.list[c.ref.propertyId]?.tenant?.since === c.ref.since ? null : 'parti';
    else if (c.ref.type === 'habitant') {
      // Jamais `person_fate` : le joueur ne doit pas apprendre d'ici une mort que personne n'a découverte.
      c.gone = personGone(state, c.ref.personId);
      c.mood = personMood(state, c.ref.personId);
    }
  }
}

/** Une fois par minute : un ami qu'on oublie s'éloigne doucement, jamais plus bas qu'un plancher. Compté en temps joué. */
export function forget({ state }: SimContext): void {
  for (const c of state.phone.contacts) {
    if (c.ref.type !== 'ami' || c.gone || state.time.now - c.lastAt < R.forgetAfter || c.relation <= R.forgetFloor) continue;
    c.relation = Math.max(R.forgetFloor, c.relation - R.forgetPerMinute);
  }
}
