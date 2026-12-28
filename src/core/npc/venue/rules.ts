/**
 * Règles d'un lieu ouvert au public : à qui l'on a affaire, ce qui y est une faute, qui prévient la police, et qui n'est plus servi.
 * Un employé, un client et un vigile se reconnaissent à `mind.memo.lieu`. Un client est un inconnu (`residentId` null) : rien n'est gardé de lui.
 *
 * Clés de `npc.memo` : `ve_lieu` (le lieu ouvert), `ve_fermeA` (fermé avec le joueur dedans, depuis cet instant), `ve_su` (la police est prévenue, jusque-là),
 * `ve_trouble` (personne n'entre, jusque-là), `ve_vientA` (prochain client), `ve_absent_<employé>` (mort ou enfui, jusque-là).
 */
import { CLOCK } from '../../../data';
import { clockOf } from '../../city';
import { inRect, isActive } from '../../query';
import { PLAYER_ID, type GameState, type MapDef, type Mind, type SimContext, type Unit, type VenueDef, type Vec2 } from '../../types';
import { ontoPlan, sheetOf } from '../../world';
import { num, type Scene } from '../common';

export type Folk = 'employe' | 'client' | 'vigile';
export const folkOfVenue = (mind: Mind | undefined): Folk | null => (mind?.memo.lieu as Folk | undefined) ?? null;
export const isVigile = (mind: Mind | undefined): boolean => mind?.memo.lieu === 'vigile';

// Réglages techniques.
/** La police prévenue une fois, les autres n'appellent plus ; et personne n'entre dans le désordre. En secondes. */
const TOLD = 180, TROUBLE = 90;
/** Après la fermeture, le temps de sortir. */
const GRACE = 20;
/** On ne le sert plus pendant ces jours. */
const BAN_DAYS = 3;
/** Pièces où un client n'a rien à faire. */
const STAFF_ONLY: ReadonlySet<string> = new Set(['reserve', 'cuisine', 'bureau']);

export const venueOf = (map: MapDef, id: string | null | undefined): VenueDef | null => map.venues?.find((v) => v.id === id) ?? null;
/** Le lieu où l'on se trouve : son rez-de-chaussée est l'étage ouvert. */
export function openVenue(state: GameState, map: MapDef): { venue: VenueDef; open: NonNullable<ReturnType<typeof sheetOf>> } | null {
  const open = sheetOf(state, map), venue = open?.tower.venue && open.sheet.floor === 0 ? venueOf(map, open.tower.id) : null;
  return open && venue ? { venue, open } : null;
}

// --- Heures ----------------------------------------------------------------------------

export function isServing(state: GameState, { id, hours: [open, close] }: VenueDef): boolean {
  const { now } = state.time, { hour } = clockOf(now);
  if (state.crime.cases.some((c) => (c.buildingId === id || c.homeId?.startsWith(`${id}/`)) && c.aftermath.closedUntil > now)) return false;
  return close - open >= 24 || (open <= close ? hour >= open && hour < close : hour >= open || hour < close);
}
/** Resté après la fermeture, ou entré la nuit. */
export const isAfterHours = ({ npc, now }: Scene): boolean => npc.memo.ve_fermeA !== undefined && now - num(npc.memo, 've_fermeA') > GRACE;

// --- Bannissement ------------------------------------------------------------------------

export const isBanned = (state: GameState, venueId: string): boolean => (state.homes.venues?.[venueId]?.bannedUntil ?? 0) > state.time.now;
/** Reconnu : on ne le sert plus, et un vigile le remet dehors. */
export function ban(ctx: SimContext, venueId: string): void {
  const { homes, time } = ctx.state, known = isBanned(ctx.state, venueId);
  ((homes.venues ??= {})[venueId] ??= {}).bannedUntil = Math.round(time.now + BAN_DAYS * CLOCK.dayLength);
  if (!known) ctx.emit({ type: 'venue_changed', venueId, change: 'banni' });
}

// --- Appels --------------------------------------------------------------------------------

/** Vingt témoins, un seul appel à la fois ; et une fois la police prévenue, plus aucun. Hors d'un lieu : toujours vrai. */
export function mayCall(s: Scene, mind: Mind): boolean {
  if (folkOfVenue(mind) === null) return true;
  return num(s.npc.memo, 've_su') <= s.now && !Object.values(s.npc.minds).some((m) => m !== mind && m.call !== null && folkOfVenue(m) !== null);
}
export function noteCall(s: Scene, mind: Mind): void {
  if (folkOfVenue(mind) !== null) s.npc.memo.ve_su = Math.round(s.now + TOLD);
}

// --- Ce qui se voit --------------------------------------------------------------------------

export const isBare = (state: GameState, o: Unit): boolean => o.manId === PLAYER_ID && !state.player.masked;
/** Derrière le comptoir, en cuisine, dans la réserve. */
export function isBackstage(s: Scene, p: Vec2): boolean {
  const open = sheetOf(s.ctx.state, s.ctx.map);
  if (!open) return false;
  const at = ontoPlan(open.tower, p), room = open.plan.rooms.find((r) => inRect(at, r.rect));
  return room !== undefined && STAFF_ONLY.has(room.module);
}
/** Cagoule, visage banni ou réserve : on le prie de sortir. Rien de tout cela n'est encore un crime. */
export function isUnwelcome(s: Scene, o: Unit): boolean {
  const { state } = s.ctx, venueId = String(s.npc.memo.ve_lieu ?? '');
  return (o.manId === PLAYER_ID && state.player.masked) || (isBare(state, o) && isBanned(state, venueId)) || isBackstage(s, o.pos);
}
/** Un vigile debout s'en charge : les employés continuent de travailler. */
const isGuarded = (s: Scene): boolean => Object.values(s.npc.minds).some((m) => isVigile(m) && m.reaction !== 'obeir' && m.reaction !== 'faire_semblant' && isActive(s.byId.get(m.unitId) ?? { life: 'parti' } as Unit));

/**
 * 0 : rien à dire. 1 : il n'a rien à faire là. 2 : plus aucun doute. `stealing` : la main dans un meuble. Une arme en main affole tout le monde ;
 * le reste ne regarde que les employés et les vigiles.
 */
export function offence(s: Scene, mind: Mind, o: Unit, stealing: boolean): 0 | 1 | 2 {
  if (o.weapon.id !== 'poings') return 2;
  const folk = folkOfVenue(mind);
  if (folk === 'client') return 0;
  if (stealing) return 2;
  if (isAfterHours(s)) return 1;
  return folk === 'employe' && isUnwelcome(s, o) && !isGuarded(s) ? 1 : 0;
}

/** Une fois par seconde : du désordre, et un employé ou un vigile qui a vu son visage. */
export function stepTrouble(s: Scene, venueId: string): void {
  for (const m of Object.values(s.npc.minds)) {
    const folk = folkOfVenue(m);
    if (folk === null || m.mode !== 'alerte') continue;
    s.npc.memo.ve_trouble = Math.round(s.now + TROUBLE);
    if (folk !== 'client' && m.memo.vuVisage === true && m.cause !== 'bruit' && m.cause !== 'corps') ban(s.ctx, venueId);
  }
}
/** Mort ou enfui : personne à sa place pendant ce temps. */
export function absent(ctx: SimContext, workerId: string, seconds: number): void {
  ctx.state.npc.memo[`ve_absent_${workerId}`] = Math.round(ctx.state.time.now + seconds);
}
