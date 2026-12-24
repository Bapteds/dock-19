/**
 * Répertoire : qui le joueur connaît. Écrit seulement `state.phone.contacts`.
 *
 * Un contact ne copie rien : nom, place et état se lisent chez son propriétaire. Les relations qui existaient avant le téléphone
 * restent les leurs (`relationOf`). Aucun tirage, aucun `newId` ici : créer une partie ne change rien d'autre qu'elle.
 */
import { FINANCE, PHONE } from '../../data';
import { buildingAt, isPlaceKnown } from '../nav';
import { opinionOf } from '../npc';
import { manById } from '../query';
import type { Contact, ContactKind, ContactRef, GameState, NoAnswerReason, ServiceDef, UnlockId } from '../types';
import { getMap } from '../world';

/** Identifiant d'un contact : le même pour la même personne, d'une partie rechargée à l'autre. */
export function contactIdOf(ref: ContactRef): string {
  switch (ref.type) {
    case 'homme': return `homme:${ref.manId}`;
    case 'ami': return `ami:${ref.friendId}`;
    case 'habitant': return `habitant:${ref.personId}`;
    case 'service': return `service:${ref.serviceId}`;
    case 'metier': return `metier:${ref.tradeId}`;
    case 'client': return `client:${ref.clientId}`;
    case 'commerce': return `commerce:${ref.shopId}`;
    case 'locataire': return `locataire:${ref.propertyId}:${Math.round(ref.since)}`;
    case 'rival': return `rival:${ref.gangId}`;
    case 'inconnu': return `inconnu:${ref.key}`;
  }
}
export function contactById(state: GameState, id: string | null): Contact | null {
  return id === null ? null : (state.phone.contacts.find((c) => c.id === id) ?? null);
}
export function serviceOf(contact: Contact | null): ServiceDef | null {
  const { ref } = contact ?? {};
  return ref?.type === 'service' ? getMap().services.find((s) => s.id === ref.serviceId) ?? null : null;
}

const KINDS: Record<Exclude<ContactRef['type'], 'service' | 'metier'>, ContactKind> = {
  homme: 'homme', ami: 'ami', habitant: 'habitant', client: 'client', commerce: 'commercant', locataire: 'locataire', rival: 'rival', inconnu: 'inconnu',
};
function kindOf(ref: ContactRef): ContactKind {
  if (ref.type === 'metier') return ref.tradeId;
  return ref.type === 'service' ? getMap().services.find((s) => s.id === ref.serviceId)?.kind ?? 'inconnu' : KINDS[ref.type];
}

/**
 * Ajoute un contact, ou complète celui qui existe. Rend le contact, null si le répertoire est plein. Sans événement : l'appelant
 * émet `phone_contact` quand c'est une nouvelle pour le joueur.
 */
export function addContact(state: GameState, ref: ContactRef, hasNumber: boolean, metAt: number | null = state.time.now): Contact | null {
  const { contacts } = state.phone, id = contactIdOf(ref), old = contacts.find((c) => c.id === id);
  if (old) {
    old.hasNumber ||= hasNumber;
    old.metAt ??= metAt;
    return old;
  }
  if (contacts.length >= PHONE.contacts.max) return null;
  const contact: Contact = {
    id, kind: kindOf(ref), ref: { ...ref }, metAt, hasNumber, relation: PHONE.contacts.startRelation, mood: 'neutre', favorite: false,
    lastAt: state.time.now, awayUntil: 0, gone: null, history: [], memo: {},
  };
  contacts.push(contact);
  return contact;
}

/** Les hommes du clan sont toujours au répertoire. Celui qui n'y est plus garde sa fiche, `gone` : mort ou parti. */
export function syncMen(state: GameState): void {
  for (const man of state.men) {
    const contact = addContact(state, { type: 'homme', manId: man.id }, true);
    if (contact) contact.gone = null;
  }
  for (const c of state.phone.contacts) if (c.ref.type === 'homme' && c.gone === null && !manById(state, c.ref.manId)) c.gone = 'parti';
}
/** Le comptoir de ce service est ouvert au joueur : même verrou que sur place. */
export function isServiceUnlocked(state: GameState, service: ServiceDef): boolean {
  const lock: UnlockId | null = service.fenceId ? FINANCE.fences[service.fenceId].unlock
    : service.kind === 'avocat' ? 'avocat' : service.kind === 'concessionnaire' ? 'concessionnaire' : null;
  return lock === null || state.unlocks.includes(lock);
}
/** Partie neuve ou venue d'avant le téléphone : ses hommes, et les services débloqués dont il connaît l'adresse. */
export function seedContacts(state: GameState): void {
  syncMen(state);
  const map = getMap();
  for (const s of map.services) {
    const at = buildingAt(map, s.pos, 3);
    if (at !== null && isPlaceKnown(state, at) && isServiceUnlocked(state, s)) addContact(state, { type: 'service', serviceId: s.id }, true);
  }
}

/**
 * Relation de 0 à 100, à montrer et à comparer aux paliers. Homme : sa loyauté. Habitant : son opinion, ramenée de 0 à 100.
 * Client : celle de `contracts`. Les autres : `Contact.relation`, propre au téléphone.
 */
export function relationOf(state: GameState, contact: Contact): number {
  const { ref } = contact;
  switch (ref.type) {
    case 'homme': return manById(state, ref.manId)?.loyalty ?? 0;
    case 'habitant': return Math.round((opinionOf(state, ref.personId) + 100) / 2);
    case 'client': return state.contracts.clients[ref.clientId].relation;
    default: return contact.relation;
  }
}

/**
 * Pourquoi il ne répondrait pas maintenant, null s'il décroche. Pure et sans tirage. À écrire par dev-telephone : homme (mort,
 * parti en mission, blessé), fâché ; pour un habitant, `npc.personAnswer` ; pour un comptoir, ses heures (`player.isServiceOpen`).
 */
export function noAnswerOf(_state: GameState, _contactId: string): NoAnswerReason | null {
  return null;
}
