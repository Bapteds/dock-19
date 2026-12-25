/** Ce que le reste de l'interface demande au téléphone. Propriétaire : dev-telephone. Appelé seulement si `PHONE_OPEN`. */
import { contactById, isPhoneOut, shortNameOf } from '../../core/phone';
import type { EntityId, GameEvent, GameState } from '../../core/types';
import { actionFor } from '../keyboard';
import { store } from '../store';
import { back, goHome, move, openThread, page, press, stow } from './nav';

/** Touche P et bouton : sortir ou ranger. */
export function togglePhone(): void {
  const state = store.api.getState();
  if (state) store.dispatch({ type: 'phone_out', out: !state.phone.out });
}
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
/**
 * Toute touche enfoncée en jeu passe d'abord ici, en contrôle direct comme en pause. Vrai : elle est pour le téléphone, personne
 * d'autre ne la voit. P sort et range. Sorti : flèches, Entrée, Échap pour revenir puis ranger.
 */
export function phoneKey(e: KeyboardEvent): boolean {
  const state = store.api.getState();
  if (!state) return false;
  const out = isPhoneOut(state);
  // Même derrière un dialogue, Échap le range d'abord.
  if (out && store.local.modals.length && e.code === 'Escape') { if (!e.repeat) stow(); return true; }
  // Un dialogue ouvert, un champ où l'on écrit, un raccourci du navigateur : pas pour lui.
  if (store.local.modals.length || document.activeElement instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (out && e.code === 'Escape') { if (!e.repeat) back(state); return true; }
  if (out && e.code in ARROWS) { move(...ARROWS[e.code]); return true; }
  if (out && (e.code === 'Enter' || e.code === 'NumpadEnter')) { if (!e.repeat) press(); return true; }
  if (actionFor(e) !== 'telephone') return false;
  if (!e.repeat) togglePhone();
  return true;
}

/** Dernier message arrivé, montré un instant en bandeau. */
export let fresh: { contactId: string; messageId: EntityId; until: number } | null = null;
const SHOWN = 9000;
export const freshNow = (): typeof fresh => (fresh && performance.now() < fresh.until ? fresh : (fresh = null));

/** Événements `phone_` à annoncer. Le reste se lit dans l'état. */
export function handlePhone(e: GameEvent, state: GameState): void {
  switch (e.type) {
    case 'phone_message': {
      const p = page();
      if (e.from !== 'lui' || (isPhoneOut(state) && p.id === 'fil' && p.contactId === e.contactId)) return;
      fresh = { contactId: e.contactId, messageId: e.messageId, until: performance.now() + SHOWN };
      return;
    }
    case 'phone_moved':
      // Rangé, il se rouvre sur l'accueil ; un message qu'on vient de voir passer s'ouvre directement.
      if (!e.out) goHome(true);
      else if (freshNow()) { openThread(fresh!.contactId); fresh = null; }
      return;
    case 'phone_trip': {
      const contact = contactById(state, e.contactId);
      if (!contact) return;
      const nom = shortNameOf(state, contact);
      if (e.what === 'perdue') store.announce(contact.gone === 'mort' ? `${nom} est mort en route` : `${nom} est à terre`, contact.gone === 'mort' ? '' : 'Il venait. Sa position est dans tes messages', 'gang', 3);
      return;
    }
    case 'phone_deal_changed':
      if (e.what === 'piege') store.toast('C\'était un piège : personne ne vend rien ici', 'mauvais');
      return;
    case 'phone_victim':
      if (e.what === 'pris') store.toast('Téléphone pris. Ses proches peuvent appeler : tu réponds, ou tu le jettes dans Réglages', 'info');
      else if (e.what === 'doute') store.toast('Son proche n\'y croit plus : il prévient la police', 'mauvais');
      else if (e.what === 'perdu' && state.player.status.kind !== 'libre') store.toast('La police a trouvé sur toi le téléphone de la victime : c\'est une preuve', 'mauvais');
      else if (e.what === 'perdu') store.toast('Le corps a été trouvé : le téléphone de la victime ne sert plus à rien, tu t\'en débarrasses', 'info');
      return;
    case 'phone_bought':
      store.toast(e.model === 'jetable' ? 'Téléphone jetable acheté' : 'Nouveau téléphone, nouveau numéro', 'bon');
      return;
    case 'phone_power_changed':
      if (e.cause === 'batterie' && !e.on) store.toast('Batterie vide : ton téléphone s\'est éteint', 'mauvais');
      return;
    default:
  }
}
/** Ce que les deux cartes écrivent à côté d'un homme en route : « 40 s ». '' : il ne vient pas. */
export function tripNote(state: GameState, unitId: number): string {
  const trip = state.phone.trips.find((t) => t.unitIds.includes(unitId));
  if (!trip) return '';
  // À côté du joueur, il n'attend plus rien.
  if (trip.stage === 'sur_place') return trip.purpose === 'chercher' || trip.dealId !== null ? 't\'attend' : '';
  const left = Math.max(5, Math.ceil((trip.arrivesAt - state.time.now) / 5) * 5);
  return trip.purpose === 'rentrer' ? 'rentre' : left < 60 ? `${left} s` : `${Math.round(left / 60)} min`;
}
