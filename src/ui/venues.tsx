/**
 * Lieux de tous les jours : le petit choix d'un comptoir, « fermé » avec l'heure, et ce qu'on y annonce.
 * Le jeu continue derrière : on s'éloigne du comptoir, il se ferme.
 */
import { actionOf } from '../app/keys';
import { clockOf } from '../core/city/clock';
import { distance, isActive, noCost, vehicleById } from '../core/query';
import { checkCommand } from '../core/sim';
import { counterNear, isVenueOpen, venueAt, venueById, venueState } from '../core/world';
import type { Command, GameEvent, GameState, RejectReason, Unit, VenueCounter, VenueDef, VenueUse } from '../core/types';
import { TRAFFIC, VENUES } from '../data';
import { hero, isDirectView } from './direct';
import { keyLabel } from './keyboard';
import type { Offer } from './offers';
import { store, useMission } from './store';
import { REASONS, missing, money } from './text';
import { hourOf } from './text-v4';

/** Comptoir ouvert, et la ligne visée. */
export interface CounterSheet { venueId: string; counterId: string; pick: number }

/** Usages servis par `use_venue`, avec ce que dit la touche. Les autres s'ajoutent ici quand la simulation les sert. */
const SERVED: Partial<Record<VenueUse, string>> = { manger: 'Manger' };
const USES = Object.keys(SERVED) as VenueUse[];
/** Annonces : dedans, ou devant la porte. En mètres. */
const NEAR = 25, DOOR = 4;

interface Line { item: number; name: string; price: number; calm: number }
const linesOf = (venueId: string, use: VenueUse): Line[] =>
  (use === 'manger' ? VENUES[venueId]?.menu ?? [] : []).map(({ name, price, calm }, item) => ({ item, name, price, calm }));

// --- Heures et refus -----------------------------------------------------------------------

/** « Fermé, ouvre à 08:00 ». Fermé pendant ses heures, c'est après un crime : on ne sait pas quand il rouvre. null : ouvert. */
export function shutNote(s: GameState, venueId: string): string | null {
  const [from, to] = VENUES[venueId]?.hours ?? [0, 24];
  if (isVenueOpen(s, venueId)) return null;
  const { hour } = clockOf(s.time.now), due = from < to ? hour >= from && hour < to : hour >= from || hour < to;
  return due ? 'Fermé après ce qui s\'est passé' : `Fermé, ouvre à ${hourOf(from)}`;
}
function refusal(s: GameState, venueId: string, use: VenueUse, price: number, reason: RejectReason): string {
  switch (reason) {
    case 'trop_cher': return missing(s, { ...noCost(), money: price });
    case 'deja_fait': return `Tu viens de manger, reviens à ${hourOf(clockOf(venueState(s, venueId).nextAt?.[use] ?? s.time.now).hour)}`;
    case 'pas_encore_disponible': return shutNote(s, venueId) ?? 'Personne au comptoir';
    case 'respect_insuffisant': return 'On ne te sert plus ici';
    case 'pas_au_calme': return 'Pas pendant une bagarre';
    default: return REASONS[reason];
  }
}

// --- Le comptoir ---------------------------------------------------------------------------

type At = { venue: VenueDef; counter: VenueCounter };
function atCounter(s: GameState): At | null {
  const { map } = store.api;
  for (const use of USES) { const at = counterNear(s, map, use); if (at && linesOf(at.venue.id, use).length) return at; }
  return null;
}
const order = ({ venue, counter }: At, item: number): Command => ({ type: 'use_venue', venueId: venue.id, counterId: counter.id, item });
const why = (s: GameState, at: At, line: Line): string | null => {
  const reason = checkCommand(s, order(at, line.item));
  return reason && refusal(s, at.venue.id, at.counter.use, line.price, reason);
};
/** Refus qui valent pour toute la carte : la touche le dit sans ouvrir le choix. */
const WHOLE = new Set<RejectReason>(['pas_encore_disponible', 'respect_insuffisant', 'pas_au_calme', 'deja_fait']);

export function counterOffers(s: GameState): Offer[] {
  const at = atCounter(s);
  if (!at) return [];
  const { venue, counter } = at, like = order(at, 0), reason = checkCommand(s, like), shut = reason !== null && WHOLE.has(reason);
  if (reason && !shut && reason !== 'trop_cher') return [];
  const from = Math.min(...linesOf(venue.id, counter.use).map((l) => l.price));
  return [{ id: `comptoir:${venue.id}:${counter.id}`, label: SERVED[counter.use]!, pos: counter.pos, command: null, like, open: openCounter, price: `dès ${money(from)}`, reason: shut ? reason : null, ...(shut ? { note: refusal(s, venue.id, counter.use, 0, reason!) } : {}) }];
}
/** Comptoir qui sert sans descendre : la voiture est presque arrêtée devant. */
export function windowOffer(s: GameState, me: Unit): Offer | null {
  const car = vehicleById(s, me.vehicleId);
  return car && Math.abs(car.speed) <= TRAFFIC.drive.exitMaxSpeed ? counterOffers(s)[0] ?? null : null;
}

export function openCounter(): void {
  const s = store.api.getState(), at = s && atCounter(s);
  if (!at) return;
  store.sound('ouvre');
  store.set({ counter: { venueId: at.venue.id, counterId: at.counter.id, pick: 0 } });
}
export function closeCounter(silent = false): void {
  if (!store.local.counter) return;
  if (!silent) store.sound('ferme');
  store.set({ counter: null });
}
/** Le comptoir ouvert, s'il est toujours devant. */
function here(s: GameState): At | null {
  const { counter: c } = store.local, me = hero(s), at = c && me && isActive(me) ? atCounter(s) : null;
  return at && at.venue.id === c!.venueId && at.counter.id === c!.counterId ? at : null;
}
/** À chaque image. */
export function watchCounter(s: GameState): void {
  if (store.local.counter && (!here(s) || !isDirectView(s))) closeCounter(true);
}
function aim(pick: number): void {
  const { counter } = store.local;
  if (counter && counter.pick !== pick) store.set({ counter: { ...counter, pick } });
}
/** Commandé : la ligne du mot qui suit, le temps que la simulation réponde. */
let ordered: { name: string; relief: number } | null = null;
function take(pick: number): void {
  const s = store.api.getState(), at = s && here(s), line = at && linesOf(at.venue.id, at.counter.use)[pick];
  if (!s || !at || !line) return;
  aim(pick);
  if (why(s, at, line)) { store.sound('refus'); return; }
  store.sound('valide');
  ordered = { name: line.name, relief: Math.round(Math.min(line.calm, hero(s)!.stress)) };
  closeCounter(true);
  store.dispatch(order(at, line.item));
}
/** Vrai si la touche était pour le comptoir. Les autres passent : marcher l'éloigne, donc le ferme. */
export function counterKey(e: KeyboardEvent): boolean {
  const { counter } = store.local, s = store.api.getState(), at = counter && s && here(s);
  if (!counter || !at || e.ctrlKey || e.metaKey || e.altKey) return false;
  const n = linesOf(at.venue.id, at.counter.use).length, digit = Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0);
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    const next = Math.min(n - 1, Math.max(0, counter.pick + (e.code === 'ArrowUp' ? -1 : 1)));
    if (next !== counter.pick) { store.sound('survol'); aim(next); }
  } else if (digit) { if (!e.repeat && digit <= n) take(digit - 1); }
  else if (e.code === 'Enter' || e.code === 'NumpadEnter' || actionOf(store.api.settings.keys, e.code) === 'agir') { if (!e.repeat) take(counter.pick); }
  else if (e.code === 'Escape') closeCounter();
  else return false;
  return true;
}
export function Counter() {
  useMission((_, s) => { const at = here(s); return at ? [at.counter.id, store.local.counter!.pick, ...linesOf(at.venue.id, at.counter.use).map((l) => why(s, at, l))].join('|') : ''; });
  const s = store.api.getState()!, at = here(s);
  if (!at) return null;
  const { pick } = store.local.counter!, lines = linesOf(at.venue.id, at.counter.use), no = why(s, at, lines[pick]!);
  return (
    <div class="petite-fiche comptoir" role="group" aria-label={at.venue.name}>
      <header><b>{at.venue.name}</b></header>
      {lines.map((line, i) => (
        <button type="button" key={line.item} class={`${i === pick ? 'vise' : ''} ${why(s, at, line) ? 'non' : ''}`} onMouseMove={() => aim(i)} onClick={() => take(i)}>
          <kbd>{i === pick ? keyLabel('agir') : i + 1}</kbd><span>{line.name}</span><small>stress −{line.calm}</small><b class="chiffre">{money(line.price)}</b>
        </button>
      ))}
      {no && <p>{no}</p>}
    </div>
  );
}

// --- La porte et le nom du lieu ----------------------------------------------------------------

/** Lieu fermé dont il touche la porte. Au-dessus des façons de forcer : ce n'est pas elles qui disent pourquoi. */
function shutDoor(s: GameState): { venue: VenueDef; note: string } | null {
  const me = hero(s), { map } = store.api;
  if (!me || !isActive(me) || me.vehicleId !== null || s.homes.sheet) return null;
  const tower = map.towers.find((t) => t.venue && distance(t.door, me.pos) <= DOOR), venue = tower && venueById(map, tower.id), note = venue && shutNote(s, venue.id);
  return venue && note ? { venue, note } : null;
}
export function ShutDoor() {
  useMission((_, s) => { const d = shutDoor(s); return d ? d.venue.id + d.note : ''; });
  const d = shutDoor(store.api.getState()!);
  return d && <p class="lieu-ferme"><b>{d.venue.name}</b> {d.note.toLowerCase()}</p>;
}

export function handleVenues(e: GameEvent, state: GameState): void {
  if (e.type === 'venue_used') {
    if (e.use === 'manger' && ordered) store.toast(ordered.relief > 0 ? `${ordered.name} : stress −${ordered.relief}` : `${ordered.name} : ça fait du bien`, 'bon');
    ordered = null;
    return;
  }
  if (e.type !== 'venue_changed') return;
  const { map } = store.api, me = hero(state), venue = venueById(map, e.venueId), inside = venueAt(state, map)?.id === e.venueId;
  const door = map.towers.find((t) => t.id === e.venueId)?.door ?? venue?.outside[0]?.pos;
  if (!me || !venue || !(inside || (!state.homes.sheet && door && distance(door, me.pos) <= NEAR))) return;
  switch (e.change) {
    case 'ferme_bientot': store.toast(`${venue.name} ferme bientôt`); break;
    case 'ferme': store.toast(inside ? `${venue.name} ferme : sors` : `${venue.name} ferme`, inside ? 'mauvais' : 'info'); break;
    case 'ouvre': store.toast(`${venue.name} ouvre`); break;
    case 'banni': store.toast(`${venue.name} : on ne te sert plus ici`, 'mauvais'); break;
  }
}
