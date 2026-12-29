/**
 * Lectures simples, sans dépendance : `player`, `npc`, `nav` et le rendu s'en servent sans charger le reste du téléphone.
 * Pures. Téléphone fermé (`PHONE_OPEN` faux) ou rangé : elles répondent tout de suite.
 */
import { PHONE } from '../../data';
import { PHONE_OPEN, civicOf } from '../query';
import { PLAYER_ID, type GangId, type GameState, type Pact, type PactKind, type PhoneDevice, type StreetId } from '../types';

/** Il l'a en main : il marche lentement, ne court pas, ne vise pas et ne tire pas. */
export function isPhoneOut(state: GameState): boolean {
  return PHONE_OPEN && state.phone.out;
}
/** L'appareil qui sert, null s'il est jeté, saisi ou perdu. */
export function deviceOf(state: GameState): PhoneDevice | null {
  const { phone } = state;
  return phone.inUse === 'jetable' ? phone.burner : phone.main;
}
/** Allumé et chargé : il reçoit, il éclaire, il se trace. */
export function isPhoneLive(state: GameState): boolean {
  const { on, battery, settings } = state.phone;
  return PHONE_OPEN && on && deviceOf(state) !== null && (battery > 0 || !settings.battery);
}
/** Un ami reçoit le joueur dans ce logement : il est là, sa porte lui est ouverte. Avant qu'il y soit, elle reste fermée. Pour `world`. Faux dès que la visite finit : `world` attend
 * que le joueur soit sorti pour refermer. Jamais une maison de l'ancienne ville : elle ne s'ouvre que par un vol. */
export function isInvited({ phone }: GameState, homeId: string): boolean {
  return PHONE_OPEN && homeId.includes('/') && phone.friends.some((f) => f.memo.ou === homeId && f.memo.accueil === true && f.memo.finA === undefined);
}
/** Barres de réseau, 0 à 4. 0 dans un lieu public, à l'hôpital, au poste et en prison : il n'a plus son téléphone. */
export function networkOf(state: GameState): 0 | 1 | 2 | 3 | 4 {
  return isPhoneLive(state) && civicOf(state) === null && state.player.status.kind === 'libre' ? 4 : 0;
}
/** Ralentit la marche, 1 sans téléphone en main. Pour `player.playerSpeed`, donc aussi pour l'image. */
export function phonePace(state: GameState): number {
  return isPhoneOut(state) ? PHONE.move.walkMult : 1;
}
/** Lueur de l'écran sur son visage, 0 à 1. Pour `render`, et pour `npc.glowNotice`. */
export function phoneGlow(state: GameState): number {
  return isPhoneOut(state) && isPhoneLive(state) ? 1 : 0;
}
/** Accord en cours avec ce gang, sur cette rue ou partout. Pour `world` et `ai`. */
export function pactWith(state: GameState, gangId: GangId, kind: PactKind, streetId: StreetId | null = null): Pact | null {
  if (!PHONE_OPEN) return null;
  return state.phone.pacts.find((p) => p.gangId === gangId && p.kind === kind && p.until > state.time.now && (p.streetId === null || p.streetId === streetId)) ?? null;
}
/** Le personnage a les mains prises : corps, blessé porté, ou tâche commencée dans une maison. */
export function handsBusy(state: GameState): boolean {
  const unit = state.mission?.units.find((u) => u.manId === PLAYER_ID);
  return state.player.bodyId !== null || (unit?.carrying ?? null) !== null || (unit !== undefined && state.homes.active?.task?.unitId === unit.id);
}
