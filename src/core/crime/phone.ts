/**
 * Téléphone, côté police. Propriétaire : dev-enquete (vague 3). Appelé par `phone` et `nav`, seulement si `PHONE_OPEN`.
 * L'usure du numéro et sa surveillance appartiennent à `state.phone` ; ici, ce que la police en fait.
 * Travail à faire : docs/TELEPHONE-CONSIGNES.md, « dev-enquete ».
 */
import type { EntityId, GameState, Message, Photo, PhotoSubject, SimContext, VictimPhone } from '../types';

/** Chance, à chaque contrôle (`PHONE.line.checkEvery`), que ce numéro usé passe sous écoute : enquêtes ouvertes, inspecteur. Pure, 0 à 1. */
export function tapRisk(_state: GameState): number {
  return 0;
}
/** Une affaire a été dite sur une ligne écoutée : indice `telephone` au dossier, ou recherche. */
export function overhear(_ctx: SimContext, _what: 'appel' | 'message' | 'marche', _contactId: string): void {}
/**
 * Traçage : rétrécit la zone de recherche (`nav.search`) et ralentit sa croissance quand le téléphone est allumé et la recherche
 * forte (`PHONE.trace`). 1 : aucun effet. Pure.
 */
export function traceZone(_state: GameState): { radius: number; growth: number } {
  return NO_TRACE;
}
const NO_TRACE = { radius: 1, growth: 1 } as const;

/** Arrêté avec ce téléphone : messages et photos `compromising` deviennent des indices (`addClue`, genre `telephone`). Rend combien. */
export function seizePhone(_ctx: SimContext, _messages: readonly Message[], _photos: readonly Photo[]): number {
  return 0;
}
/** Ce que vaut une photo : dossier ou personne qu'elle compromet. null : rien. Pure. */
export function photoValue(_state: GameState, _subject: PhotoSubject): { caseId: EntityId | null; personId: string | null } | null {
  return null;
}
/** Le corps a un téléphone que personne n'a pris : à qui, et qui appellera. null : rien. Pure. */
export function victimPhoneOf(_state: GameState, _bodyId: EntityId): Pick<VictimPhone, 'personId' | 'caseId' | 'callerId'> | null {
  return null;
}
/** Le proche est rassuré : la découverte attend `seconds` de plus. Faux : trop tard, ou plus de dossier. */
export function stallDiscovery(_ctx: SimContext, _caseId: EntityId, _seconds: number): boolean {
  return false;
}
/** Le proche doute pour de bon : il prévient la police. */
export function relativeWarns(_ctx: SimContext, _victim: VictimPhone): void {}
