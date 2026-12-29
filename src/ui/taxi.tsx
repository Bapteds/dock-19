/**
 * Le taxi : l'adresse à donner quand il attend, puis « Passer le trajet » en route. Rien d'autre à l'écran.
 * Les adresses, leur prix et leur refus viennent de `taxiPlaces` ; tout passe par une commande.
 */
import { actionOf } from '../app/keys';
import { taxiPlaces } from '../core/nav';
import { isPhoneOut } from '../core/phone';
import { TAXI } from '../core/phone/contacts';
import { distance, isActive, isUpstairs, noCost, rectDistance, vehicleById } from '../core/query';
import { checkCommand } from '../core/sim';
import type { Command, GameEvent, GameState, RejectReason, Unit } from '../core/types';
import { AI, GANGS, NAV } from '../data';
import { hero, isDirectView } from './direct';
import { toggleMap } from './input';
import { keyLabel } from './keyboard';
import type { Offer } from './offers';
import { store, useMission } from './store';
import { REASONS, inner, missing, money } from './text';

/** Fiche ouverte : l'adresse visée, et la première ligne montrée. */
export interface TaxiSheet { pick: number; top: number }

type Address = ReturnType<typeof taxiPlaces>[number];
/** Adresses montrées ensemble. Les autres défilent. */
const ROWS = 5;
/** Millisecondes entre deux lectures des adresses, et temps où « Passer le trajet » se lit au départ. */
const FRESH = 500, TOLD = 7000;
const REACH = NAV.taxi.reach;

const go = (a: Address): Command => ({ type: 'take_taxi', to: a.target });
const LEAVE: Command = { type: 'leave_taxi' }, SKIP: Command = { type: 'skip_ride' };

/** Le taxi qui l'attend, s'il est à côté. */
function waiting(s: GameState): { pos: Unit['pos'] } | null {
  const ride = s.nav.taxi, me = hero(s), car = ride?.stage === 'attend' ? vehicleById(s, ride.vehicleId) : null;
  return car && me && isActive(me) && me.vehicleId === null && !isUpstairs(me.pos) && distance(car.pos, me.pos) <= REACH ? { pos: car.pos } : null;
}
/** À l'arrière : le chauffeur conduit, les touches du volant ne servent à rien. */
export const inTaxi = (s: GameState): boolean => s.nav.taxi?.stage === 'roule' && hero(s)?.vehicleId === s.nav.taxi.vehicleId;

let read: { state: GameState; at: number; list: Address[] } | null = null;
function addresses(s: GameState): Address[] {
  const now = performance.now();
  // La liste parcourt toute la ville : pas à chaque image. Où il est déjà, rien à proposer.
  if (read?.state !== s || now - read.at > FRESH) read = { state: s, at: now, list: taxiPlaces(s, store.api.map).filter((a) => a.reason !== 'inutile') };
  return read.list;
}
function refusal(s: GameState, reason: RejectReason, price = 0): string {
  switch (reason) {
    case 'trop_cher': return missing(s, { ...noCost(), money: price });
    case 'pas_au_calme': return s.police.level > 0 ? 'La police te cherche : il refuse' : 'Pas pendant une bagarre';
    case 'mauvaise_phase': return 'Termine d\'abord ce que tu as commencé';
    case 'personnage_indisponible': return s.player.bodyId !== null ? 'Pas avec un corps' : 'Il ne te prend pas dans cet état';
    case 'vehicule_plein': return 'Plus de place à bord';
    case 'pas_encore_disponible': return 'Il n\'est pas encore garé';
    default: return REASONS[reason];
  }
}
/** Refus qui dépendent de l'adresse : les autres valent pour toute la course. */
const OF_PLACE = new Set<RejectReason>(['trop_cher', 'introuvable', 'inutile']);

/** Touche « Agir » devant le taxi qui attend. */
export function taxiOffer(s: GameState): Offer | null {
  const at = waiting(s), list = at ? addresses(s) : [], first = list[0];
  if (!at) return null;
  // Aucune adresse connue ailleurs : la fiche s'ouvre quand même et envoie à la carte. Le refus d'une course se lit alors sur la planque.
  const ask = first ? go(first) : { type: 'take_taxi', to: { type: 'batiment', buildingId: store.api.map.hideout.buildingId, entranceId: null } } as const;
  const why = first ? first.reason : checkCommand(s, ask), no = why && !OF_PLACE.has(why) ? why : null;
  return { id: 'taxi:adresse', label: 'Donner une adresse', pos: at.pos, command: null, like: ask, open: () => open(), reason: no, ...(no ? { note: refusal(s, no) } : {}) };
}

function open(): void {
  store.sound('ouvre');
  store.set({ taxi: { pick: 0, top: 0 } });
}
export function closeTaxi(silent = false): void {
  if (!store.local.taxi) return;
  if (!silent) store.sound('ferme');
  store.set({ taxi: null });
}
/** Le taxi pour qui la fiche s'est déjà ouverte d'elle-même, et l'instant du départ. */
let greeted: number | null = null, leftAt = -Infinity;
/** Il a demandé à descendre là où un gang guette : le chauffeur s'arrête après. */
const later = (s: GameState): boolean => inTaxi(s) && !!s.nav.memo.taxiQuitte;
/** Mètres d'une rue de gang, et de plus que la vue de ses guetteurs, où c'est elle qui le retient. Un peu large : `nav/curb.ts` décide. */
const TURF = 40, BEYOND = 30;
/** Chez qui il est : le gang de la rue la plus proche. null : une autre raison, il ne la dit pas. */
function turfOf(s: GameState): string | null {
  const { map } = store.api, at = vehicleById(s, s.nav.taxi!.vehicleId)?.pos;
  let near: string | null = null, best = Infinity;
  if (at) for (const id of map.streetIds) {
    const { owner, gang } = s.streets[id], { captureZone, enemySpawns, patrol } = map.streets[id], gap = rectDistance(at, captureZone);
    if (owner !== 'gang' || gap >= best || (gap > TURF && ![...enemySpawns, ...patrol].some((p) => distance(p, at) < AI.sightRange + BEYOND))) continue;
    near = GANGS[gang].name; best = gap;
  }
  return near && inner(near);
}
/** Sans ça, la touche semblerait ne pas marcher : l'arrêt peut attendre longtemps. */
function sayLater(s: GameState): void {
  const who = turfOf(s);
  store.toast(who ? `Pas ici, c'est chez ${who} : il s'arrête plus loin` : 'Il s\'arrête plus loin');
}
let waited = false;
/** À chaque image : il a demandé ce taxi, la fiche s'ouvre une fois quand il est à côté. Ensuite, c'est la touche. */
export function watchTaxi(s: GameState): void {
  const ride = s.nav.taxi, here = isDirectView(s) && !isPhoneOut(s) && waiting(s) !== null;
  if (!ride) greeted = null;
  if (later(s) !== waited) { waited = !waited; if (waited) sayLater(s); }
  if (store.local.taxi) { if (!here) closeTaxi(true); return; }
  if (!ride || !here || greeted === ride.vehicleId || store.local.car || store.local.counter || store.local.lift || store.local.modals.length || store.local.mapOpen) return;
  greeted = ride.vehicleId;
  const offer = taxiOffer(s);
  if (offer && !offer.reason) open();
}
function aim(pick: number): void {
  const { taxi } = store.local, s = store.api.getState();
  if (!taxi || !s || !addresses(s).length) return;
  const to = Math.min(addresses(s).length - 1, Math.max(0, pick)), top = Math.min(to, Math.max(taxi.top, to - ROWS + 1));
  if (to !== taxi.pick || top !== taxi.top) store.set({ taxi: { pick: to, top } });
}
function take(pick: number): void {
  const s = store.api.getState(), a = s && addresses(s)[pick];
  if (s && !addresses(s).length) toggleMap();
  if (!s || !a) return;
  aim(pick);
  if (checkCommand(s, go(a))) { store.sound('refus'); return; }
  store.sound('valide');
  closeTaxi(true);
  store.dispatch(go(a));
}
/** Ce qu'il vient de demander lui-même n'a pas besoin d'être annoncé. */
let sentAway = false;
function leave(): void {
  const s = store.api.getState();
  if (!s || checkCommand(s, LEAVE)) return;
  store.sound('clic');
  if (later(s)) { sayLater(s); return; }
  sentAway = true;
  closeTaxi(true);
  store.dispatch(LEAVE);
}
/** Vrai si la touche était pour la fiche. Les autres passent : marcher l'éloigne, donc la ferme. */
export function taxiKey(e: KeyboardEvent): boolean {
  const { taxi } = store.local, s = store.api.getState();
  if (!taxi || !s || e.ctrlKey || e.metaKey || e.altKey) return false;
  const digit = Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0), action = actionOf(store.api.settings.keys, e.code);
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') aim(taxi.pick + (e.code === 'ArrowUp' ? -1 : 1));
  else if (digit) { if (!e.repeat && digit <= ROWS) take(taxi.top + digit - 1); }
  else if (e.code === 'Enter' || e.code === 'NumpadEnter' || action === 'agir') { if (!e.repeat) take(taxi.pick); }
  else if (action === 'autre') { if (!e.repeat) leave(); }
  else if (e.code === 'Escape') closeTaxi();
  else return false;
  return true;
}
/** Pourquoi la fiche est vide : rien de connu ailleurs, ou une destination où le chauffeur ne va pas. */
function lost(s: GameState): string {
  const { target } = s.nav, reason = target && checkCommand(s, { type: 'take_taxi', to: target });
  return !reason ? 'Tu ne connais encore aucune adresse' : reason === 'inutile' ? 'Tu es déjà à ta destination' : 'Pas à ta destination : tu ne connais pas encore l\'endroit';
}
export function TaxiCard() {
  useMission((_, s) => { const t = store.local.taxi; return t && waiting(s) ? [t.pick, t.top, ...addresses(s).slice(t.top, t.top + ROWS).map((a) => a.name + a.price + a.reason), s.nav.target !== null].join('|') : ''; });
  const s = store.api.getState()!, { taxi } = store.local, list = taxi && waiting(s) ? addresses(s) : [];
  if (!taxi || !waiting(s)) return null;
  const away = <button type="button" class="renvoyer" onClick={leave}><kbd>{keyLabel('autre')}</kbd><span>Le renvoyer</span></button>;
  if (!list.length) return (
    <div class="petite-fiche comptoir taxi" role="group" aria-label="Taxi">
      <header><b>Où va-t-on ?</b></header>
      <button type="button" class="vise" onClick={toggleMap}><kbd>{keyLabel('agir')}</kbd><span>Montrer un endroit sur la carte</span></button>
      <p>{lost(s)}</p>
      {away}
    </div>
  );
  const { top } = taxi, pick = Math.min(taxi.pick, list.length - 1), now = list[pick]!;
  return (
    <div class="petite-fiche comptoir taxi" role="group" aria-label="Taxi" onWheel={(e) => aim(taxi.pick + Math.sign(e.deltaY))}>
      <header><b>Où va-t-on ?</b>{list.length > ROWS && <span class="chiffre">{pick + 1} sur {list.length}</span>}</header>
      {list.slice(top, top + ROWS).map((a, i) => (
        <button type="button" key={top + i} class={`${top + i === pick ? 'vise' : ''} ${a.reason ? 'non' : ''}`} onMouseMove={() => aim(top + i)} onClick={() => take(top + i)}>
          <kbd>{top + i === pick ? keyLabel('agir') : i + 1}</kbd><span>{a.name}</span><b class="chiffre">{money(a.price)}</b>
        </button>
      ))}
      {now.reason && <p>{refusal(s, now.reason, now.price)}</p>}
      {away}
    </div>
  );
}

// --- En route --------------------------------------------------------------------------------

/** Les deux touches de la course. Vrai : la touche est prise, le volant et les portes ne sont pas pour lui. */
export function rideKey(s: GameState, action: 'agir' | 'autre'): boolean {
  if (!inTaxi(s)) return false;
  if (action === 'autre') { leave(); return true; }
  const reason = checkCommand(s, SKIP);
  if (reason === null) { store.sound('clic'); store.dispatch(SKIP); } else if (reason !== 'deja_fait') { store.sound('refus'); store.toast(refusal(s, reason), 'mauvais'); }
  return true;
}
/** Dit au départ, puis à l'arrêt : les touches, elles, marchent tout le trajet. */
const told = (s: GameState): boolean => inTaxi(s) && !s.nav.taxi!.skipping && (performance.now() - leftAt < TOLD || Math.abs(vehicleById(s, s.nav.taxi!.vehicleId)?.speed ?? 0) < 1);
export function TaxiRide() {
  const on = useMission((_, s) => (told(s) ? `1${later(s)}` : ''));
  const s = store.api.getState();
  if (!on || !s || !told(s)) return null;
  return <><p class="invite"><kbd>{keyLabel('agir')}</kbd><b>Passer le trajet</b></p><p class="invite autre">{later(s) ? <span>Il s'arrête plus loin</span> : <><kbd>{keyLabel('autre')}</kbd><span>Demander l'arrêt</span></>}</p></>;
}

/** La raison en clair pour une demande de taxi. null : une autre commande. */
export function taxiRefusal(s: GameState, c: Command, reason: RejectReason): string | null {
  switch (c.type) {
    case 'call_taxi': return reason === 'deja_fait' ? 'Un taxi vient déjà pour toi' : reason === 'personnage_indisponible' && hero(s)?.vehicleId != null ? 'Descends d\'abord de voiture' : reason === 'introuvable' ? 'Ce taxi est déjà pris' : reason === 'trop_de_monde' ? (c.vehicleId === undefined ? 'Aucun taxi ne peut venir ici' : 'Il ne peut pas s\'arrêter ici') : refusal(s, reason);
    case 'take_taxi': case 'skip_ride': case 'leave_taxi': return refusal(s, reason);
    default: return null;
  }
}
/** Refusé au téléphone : le standard vient de dire pourquoi, l'alerte le répéterait. Dans la rue ou à la fiche, elle reste. */
export function toldByPhone(s: GameState, c: Command): boolean {
  const { call } = s.phone;
  if (call?.stage !== 'parle' || call.contactId !== TAXI) return false;
  return (c.type === 'call_taxi' && c.vehicleId === undefined) || (c.type === 'phone_choice' && c.choiceId === 'taxi');
}
export function handleTaxi(e: GameEvent, state: GameState): void {
  if (e.type !== 'taxi_changed') return;
  const me = hero(state);
  switch (e.stage) {
    // Au téléphone, le standard vient de le dire.
    case 'vient': sentAway = false; if (me && !isPhoneOut(state)) store.toast('Le taxi s\'arrête'); break;
    case 'attend': if (me && distance(me.pos, e.pos) > REACH) store.toast('Ton taxi est là : il t\'attend', 'bon'); break;
    case 'roule': leftAt = performance.now(); store.toast(`En route, course payée : ${money(state.nav.taxi?.price ?? 0)}`); break;
    // « Tu es arrivé » vient de la destination, sur la carte.
    case 'arrive': store.toast('Le taxi te dépose', 'bon'); break;
    case 'renvoye':
      // Encore à bord : il cherche où se garer, parfois quelques secondes.
      if (me?.vehicleId === e.vehicleId) store.toast('Il se gare pour te déposer');
      else if (!sentAway && me) store.toast('Le taxi est reparti sans toi');
      sentAway = false;
      break;
    case 'perdu': if (me) store.toast('Plus de taxi : appelle un autre', 'mauvais'); break;
  }
}
