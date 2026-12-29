/**
 * Lieux de tous les jours : le petit choix d'un comptoir, « fermé » avec l'heure, et ce qu'on y annonce.
 * Le jeu continue derrière : on s'éloigne du comptoir, il se ferme.
 */
import { actionOf } from '../app/keys';
import { clockOf } from '../core/city/clock';
import { launderLimit, supplyPrice, venueGifts, venueSupplies } from '../core/economy';
import { distance, isActive, noCost, vehicleById } from '../core/query';
import { hasSupply } from '../core/player';
import { checkCommand } from '../core/sim';
import { counterNear, isVenueOpen, sheetOf, venueAt, venueById, venueState } from '../core/world';
import type { Command, EntryWay, GameEvent, GameState, GoodId, RejectReason, SupplyId, Unit, VenueCounter, VenueDef, VenueUse } from '../core/types';
import { GOODS, PHONE, PLAYER, TRAFFIC, VENUES } from '../data';
import { hero, isDirectView } from './direct';
import { keyLabel } from './keyboard';
import type { Offer } from './offers';
import { store, useMission } from './store';
import { REASONS, missing, money, pct, unlockHint } from './text';
import { openLaundry } from './money';
import { hourOf } from './text-v4';

/** Comptoir ouvert, et la ligne visée. */
export interface CounterSheet { venueId: string; counterId: string; pick: number }

/** Usages servis, dans l'ordre où ils se proposent. `blanchir` a son curseur ; `acheter` et `telephone` vendent ce qui se garde ; les autres passent par `use_venue`. */
const SERVED: Partial<Record<VenueUse, string>> = {
  manger: 'Manger', danser: 'Danser', entrainer: 'S\'entraîner', laver: 'Se laver', soigner: 'Soigner tes hommes', chambre: 'Prendre une chambre', acheter: 'Acheter', telephone: 'Acheter', blanchir: 'Blanchir',
};
/** En boîte, le comptoir est un bar. */
const isBar = (venueId: string, use: VenueUse): boolean => use === 'manger' && VENUES[venueId]?.kind === 'boite';
const USES = Object.keys(SERVED) as VenueUse[];
/** Annonces : dedans, ou devant la porte. En mètres. */
const NEAR = 25, DOOR = 4;

interface Line { item: number; name: string; price: number; effect: string; command: Command; supplyId?: SupplyId; goodId?: GoodId; own?: boolean }
/** Ce que rend un passage, en deux mots. Le nombre n'est dit que s'il est dans les données. */
function effectOf(venueId: string, use: VenueUse): string {
  const { calm, health } = VENUES[venueId]?.gains?.[use] ?? {};
  switch (use) {
    case 'danser': return calm ? `stress −${calm}` : 'moins de stress';
    case 'entrainer': return 'corps à corps';
    case 'laver': return 'enlève les taches';
    case 'soigner': return health && health < 1 ? `vie +${pct(health)}` : 'remis sur pied';
    case 'chambre': return 'repos complet';
    default: return '';
  }
}
/** Un sac, une tenue : ce que ça change, en deux ou trois mots. */
const GOOD_FOR: Partial<Record<SupplyId, string>> = {
  sac: `${PLAYER.bag.sac} places`, grand_sac: `${PLAYER.bag.grand_sac} places`, tenue_sombre: 'discret la nuit', tenue_costume: 'discret le jour', masque: 'cache le visage',
};
/** Un cadeau : ce qu'il vaut pour un ami. */
const giftNote = (id: GoodId): string => { const gift = (PHONE.friends.gifts as Partial<Record<GoodId, { relation: number }>>)[id]; return gift ? `à offrir, amitié +${gift.relation}` : 'à offrir'; };
/** Vide : ce comptoir ne vend rien. */
function linesOf(s: GameState, at: At): Line[] {
  const { venue, counter: { use } } = at, data = VENUES[venue.id];
  if (!data) return [];
  if (use === 'manger') return (data.menu ?? []).map(({ name, price, calm }, item) => ({ item, name, price, effect: `stress −${calm}`, command: order(at, item) }));
  // Le blouson est à lui depuis toujours : il n'est pas à vendre.
  if (use === 'acheter') {
    const kept = venueSupplies(s).filter((id) => PLAYER.supplies[id].cost > 0).map((supplyId, item): Line => ({
      item, supplyId, name: PLAYER.supplies[supplyId].name, price: supplyPrice(s, supplyId), effect: GOOD_FOR[supplyId] ?? '',
      own: hasSupply(s, supplyId) || (supplyId === 'sac' && hasSupply(s, 'grand_sac')), command: { type: 'buy_supply', supplyId },
    }));
    // On en prend autant que le sac en contient.
    return [...kept, ...venueGifts(s).map(({ goodId, price }, i): Line => ({ item: kept.length + i, goodId, name: GOODS[goodId].name, price, effect: giftNote(goodId), command: { type: 'buy_supply', supplyId: goodId } }))];
  }
  if (use === 'telephone') return [{ item: 0, name: 'Téléphone jetable', price: PHONE.price.jetable, effect: `${PHONE.burner.calls} appels`, own: s.phone.burner !== null, command: { type: 'phone_buy', model: 'jetable' } }];
  return [{ item: 0, name: SERVED[use]!, price: data.prices?.[use] ?? 0, effect: effectOf(venue.id, use), command: order(at, 0) }];
}
/** Il est devant un comptoir qui n'a rien à lui vendre. */
export const atDeadCounter = (s: GameState): boolean => counterNear(s, store.api.map)?.counter.use === 'acheter' && !venueSupplies(s).length && !venueGifts(s).length;

// --- Heures et refus -----------------------------------------------------------------------

/** « Fermé, ouvre à 08:00 ». Fermé pendant ses heures, c'est après un crime : on ne sait pas quand il rouvre. null : ouvert. */
export function shutNote(s: GameState, venueId: string): string | null {
  const [from, to] = VENUES[venueId]?.hours ?? [0, 24];
  if (isVenueOpen(s, venueId)) return null;
  const { hour } = clockOf(s.time.now), due = from < to ? hour >= from && hour < to : hour >= from || hour < to;
  return due ? 'Fermé après ce qui s\'est passé' : `Fermé, ouvre à ${hourOf(from)}`;
}
/** « 13:40 », ou « demain à 13:40 ». */
function atHour(s: GameState, at: number): string {
  const now = clockOf(s.time.now), then = clockOf(at);
  return `${then.day > now.day ? 'demain à ' : ''}${hourOf(then.hour)}`;
}
/** Une chambre se rend à midi : le jour même avant l'aube, le lendemain sinon. Même règle que `world/venue/services.ts`. */
const DAWN = 6;
const checkout = (s: GameState, until?: number): string => ((until === undefined ? clockOf(s.time.now).hour >= DAWN : clockOf(until).day > clockOf(s.time.now).day) ? 'demain à midi' : 'à midi');
/** Déjà fait : ce qu'il vient de faire, et quand il pourra recommencer. */
function doneNote(s: GameState, venueId: string, use: VenueUse): string {
  const { nextAt, room } = venueState(s, venueId), at = atHour(s, nextAt?.[use] ?? s.time.now);
  switch (use) {
    case 'manger': return `Tu viens de ${isBar(venueId, use) ? 'boire' : 'manger'}, reviens ${at.startsWith('demain') ? '' : 'à '}${at}`;
    case 'danser': return `Tu viens de danser, reviens ${at.startsWith('demain') ? '' : 'à '}${at}`;
    case 'entrainer': return `Déjà fait aujourd'hui, reviens ${at.startsWith('demain') ? '' : 'à '}${at}`;
    case 'soigner': return `Le médecin vient de te voir, reviens ${at.startsWith('demain') ? '' : 'à '}${at}`;
    case 'chambre': return `Tu as déjà ta chambre, à rendre ${checkout(s, room?.until)}`;
    default: return REASONS.deja_fait;
  }
}
function refusal(s: GameState, venueId: string, use: VenueUse, price: number, reason: RejectReason): string {
  switch (reason) {
    case 'trop_cher': return missing(s, { ...noCost(), money: price });
    case 'deja_fait': return doneNote(s, venueId, use);
    case 'inutile': return use === 'laver' ? 'Tu es déjà propre' : use === 'soigner' ? 'Personne n\'est blessé' : use === 'acheter' || use === 'telephone' ? 'Tu l\'as déjà' : REASONS.inutile;
    case 'pas_encore_disponible': return shutNote(s, venueId) ?? 'Personne au comptoir';
    case 'respect_insuffisant': return 'On ne te sert plus ici';
    case 'pas_au_calme': return 'Pas pendant une bagarre';
    case 'verrouille': return use === 'blanchir' ? unlockHint('blanchiment') : REASONS.verrouille;
    default: return REASONS[reason];
  }
}

// --- Le comptoir ---------------------------------------------------------------------------

type At = { venue: VenueDef; counter: VenueCounter };
/** Les comptoirs à portée, un par usage. */
const countersHere = (s: GameState): At[] => USES.flatMap((use) => counterNear(s, store.api.map, use) ?? []);
const order = ({ venue, counter }: At, item: number): Command => ({ type: 'use_venue', venueId: venue.id, counterId: counter.id, item });
const why = (s: GameState, at: At, line: Line): string | null => {
  const reason = checkCommand(s, line.command);
  return reason && refusal(s, at.venue.id, at.counter.use, line.price, reason);
};
/** Rien à proposer du tout. */
const ABSENT = new Set<RejectReason>(['introuvable', 'hors_de_portee', 'personnage_indisponible', 'mauvaise_phase']);

/** L'argent sale : le curseur des commerces, avec la limite du lieu. */
function launderOffer(s: GameState, at: At): Offer | null {
  // Zéro veut dire « arrêter » : la question est s'il peut y passer quelque chose.
  const { venue, counter } = at, command: Command = { type: 'set_laundering', sourceId: venue.id, daily: Math.max(1, s.finance.launder[venue.id]?.daily ?? 0) }, reason = checkCommand(s, command);
  if (reason && ABSENT.has(reason)) return null;
  return {
    id: `comptoir:${venue.id}:${counter.id}`, label: SERVED.blanchir!, pos: counter.pos, command: null, like: command, price: `limite ${money(launderLimit(s, venue.id))} par jour`,
    open: () => openLaundry(venue.id), reason, ...(reason ? { note: refusal(s, venue.id, 'blanchir', 0, reason) } : {}),
  };
}
export function counterOffers(s: GameState): Offer[] {
  return countersHere(s).flatMap((at): Offer[] => {
    const { venue, counter } = at, { use } = counter;
    if (use === 'blanchir') { const offer = launderOffer(s, at); return offer ? [offer] : []; }
    const lines = linesOf(s, at), [first] = lines;
    if (!first) return [];
    // `like` : pour le classement, tous les comptoirs se valent.
    const like = order(at, 0), checks = lines.map((l) => checkCommand(s, l.command)), found = checks.includes(null) ? null : checks.find((r) => r !== 'inutile') ?? 'inutile';
    if ( (found && ABSENT.has(found))) return [];
    // Une carte s'ouvre même s'il n'a pas de quoi : il voit les prix.
    const reason = found === 'trop_cher' && lines.length > 1 ? null : found, id = `comptoir:${venue.id}:${counter.id}`, label = isBar(venue.id, use) ? 'Boire un verre' : SERVED[use]!, { pos } = counter;
    // Le classement efface ce qui est « inutile » : ici, il veut savoir pourquoi le comptoir ne lui sert à rien.
    if (reason) return [{ id, label, pos, command: null, like, reason: reason === 'inutile' ? 'deja_fait' : reason, note: reason === 'inutile' && lines.length > 1 ? 'Tu as déjà tout' : refusal(s, venue.id, use, first.price, reason) }];
    // Gratuit : un seul appui suffit.
    if (lines.length === 1 && !first.price) return [{ id, label, pos, command: first.command, price: first.effect, reason: null }];
    const left = lines.filter((l) => !l.own), least = Math.min(...left.map((l) => l.price));
    return [{ id, label, pos, command: null, like, open: () => openCounter(venue.id, counter.id), price: `${left.length > 1 ? 'dès ' : ''}${money(least)}`, reason: null }];
  });
}
/** Comptoir qui sert sans descendre : la voiture est presque arrêtée devant. */
export function windowOffer(s: GameState, me: Unit): Offer | null {
  const car = vehicleById(s, me.vehicleId);
  return car && Math.abs(car.speed) <= TRAFFIC.drive.exitMaxSpeed ? counterOffers(s)[0] ?? null : null;
}

function openCounter(venueId: string, counterId: string): void {
  store.sound('ouvre');
  store.set({ counter: { venueId, counterId, pick: 0 } });
}
export function closeCounter(silent = false): void {
  if (!store.local.counter) return;
  if (!silent) store.sound('ferme');
  store.set({ counter: null });
}
/** Le comptoir ouvert, s'il est toujours devant. */
function here(s: GameState): At | null {
  const { counter: c } = store.local, me = hero(s);
  return (c && me && isActive(me) && countersHere(s).find((at) => at.venue.id === c.venueId && at.counter.id === c.counterId)) || null;
}
/** À chaque image. */
export function watchCounter(s: GameState): void {
  if (bought?.goodId && countOf(s, bought.goodId) > bought.had) {
    store.toast(`${GOODS[bought.goodId].name} : dans ton sac, à offrir à un ami`, 'bon');
    bought = null;
  } else if (bought?.id && hasSupply(s, bought.id)) {
    store.toast(`${PLAYER.supplies[bought.id].name} : à toi${bought.id.startsWith('tenue_') ? '. À mettre dans « Sac et tenue »' : ''}`, 'bon');
    bought = null;
  } else if (bought && performance.now() > bought.until) bought = null;
  if (store.local.counter && (!here(s) || !isDirectView(s))) closeCounter(true);
}
function aim(pick: number): void {
  const { counter } = store.local;
  if (counter && counter.pick !== pick) store.set({ counter: { ...counter, pick } });
}
/** Le plat commandé, avec ce qu'il calme vraiment, le temps que la simulation réponde. */
let ordered: { name: string; relief: number } | null = null;
/** Ce qu'il vient de payer : aucun événement ne le dit, on attend de le voir sur lui. */
let bought: { id?: SupplyId; goodId?: GoodId; had: number; until: number } | null = null;
const countOf = (s: GameState, id: GoodId): number => s.player.bag.filter((g) => g.kind === id).length;
function take(pick: number): void {
  const s = store.api.getState(), at = s && here(s), line = at && linesOf(s, at)[pick];
  if (!s || !at || !line) return;
  aim(pick);
  if (why(s, at, line)) { store.sound('refus'); return; }
  store.sound('valide');
  const calm = at.counter.use === 'manger' ? VENUES[at.venue.id]!.menu![line.item]!.calm : 0;
  ordered = calm ? { name: line.name, relief: Math.round(Math.min(calm, hero(s)!.stress)) } : null;
  bought = line.supplyId || line.goodId ? { id: line.supplyId, goodId: line.goodId, had: line.goodId ? countOf(s, line.goodId) : 0, until: performance.now() + 2000 } : null;
  closeCounter(true);
  store.dispatch(line.command);
}
/** Vrai si la touche était pour le comptoir. Les autres passent : marcher l'éloigne, donc le ferme. */
export function counterKey(e: KeyboardEvent): boolean {
  const { counter } = store.local, s = store.api.getState(), at = counter && s && here(s);
  if (!counter || !at || e.ctrlKey || e.metaKey || e.altKey) return false;
  const n = linesOf(s!, at).length, digit = Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0);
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
  useMission((_, s) => { const at = here(s); return at ? [at.counter.id, store.local.counter!.pick, ...linesOf(s, at).map((l) => why(s, at, l))].join('|') : ''; });
  const s = store.api.getState()!, at = here(s);
  if (!at) return null;
  const { pick } = store.local.counter!, lines = linesOf(s, at), no = why(s, at, lines[pick]!), name = VENUES[at.venue.id]?.shops?.[at.counter.id] ?? at.venue.name;
  return (
    <div class="petite-fiche comptoir" role="group" aria-label={name}>
      <header><b>{name}</b></header>
      {lines.map((line, i) => (
        <button type="button" key={line.item} class={`${i === pick ? 'vise' : ''} ${why(s, at, line) ? 'non' : ''}`} onMouseMove={() => aim(i)} onClick={() => take(i)}>
          <kbd>{i === pick ? keyLabel('agir') : i + 1}</kbd><span>{line.name}</span><small>{line.effect}</small><b class="chiffre">{line.own ? 'À toi' : money(line.price)}</b>
        </button>
      ))}
      {no ? <p>{no}</p> : at.counter.use === 'chambre' && <p>À rendre {checkout(s)}</p>}
    </div>
  );
}

/** Cette boutique se ferme par un rideau, pas par une porte. */
export const shutterOf = (s: GameState, homeId: string): boolean => !!sheetOf(s, store.api.map)?.plan.venue?.shops.some((x) => x.home.id === homeId && x.shutter.length > 0);
/** Les mêmes gestes, devant un rideau. */
const SHUTTER_WAYS: Partial<Record<EntryWay, string>> = { cle: 'Lever le rideau', crochetage: 'Crocheter le rideau', force: 'Forcer le rideau' };
export function shutterLabel(s: GameState, c: Command): string | null {
  if ((c.type !== 'enter_home' && c.type !== 'scout_home') || c.homeId === null || !shutterOf(s, c.homeId)) return null;
  return c.type === 'scout_home' ? 'Écouter derrière le rideau' : SHUTTER_WAYS[c.way] ?? null;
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
    const { room } = venueState(state, e.venueId);
    switch (e.use) {
      case 'manger': if (ordered) store.toast(ordered.relief > 0 ? `${ordered.name} : stress −${ordered.relief}` : `${ordered.name} : ça fait du bien`, 'bon'); break;
      case 'danser': store.toast('Tu danses : le stress baisse', 'bon'); break;
      case 'entrainer': store.toast('Entraînement fini : tu progresses au corps à corps', 'bon'); break;
      case 'laver': store.toast('Tu es propre : plus aucune tache', 'bon'); break;
      case 'chambre': store.toast(`Chambre louée, à rendre ${checkout(state, room?.until)}`, 'bon'); break;
      // `unit_healed` dit déjà qui a été soigné.
      default:
    }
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
