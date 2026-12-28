/**
 * Vendeurs de voitures et casse : une petite fiche à côté du personnage, l'essai en cours, et les refus en clair.
 * Le jeu continue derrière la fiche : on s'éloigne, elle se ferme.
 */
import { actionOf } from '../app/keys';
import { checkShowroom, displayCars, garagePlaces, isSellerOpen, purseOf, stockOf, testDamage, wreckPrice, type ShowroomCommand } from '../core/property';
import { isAtDisplay, isAtSeller, venueOf } from '../core/property/dealers';
import { distance, isActive, unitById, vehicleById } from '../core/query';
import { DEALER_IDS, type Command, type DealerId, type EntityId, type GameEvent, type GameState, type RejectReason, type SellerId, type Unit, type Vehicle } from '../core/types';
import { ESTATE, VEHICLES, VENUES } from '../data';
import { hero, isDirectView } from './direct';
import { Swatch, cash, propertyName } from './estate';
import { keyLabel } from './keyboard';
import type { Offer } from './offers';
import { Bar, whyNot } from './parts';
import { store, useMission } from './store';
import { REASONS, clock, money, pct } from './text';

/** Fiche ouverte. `wreck` : la voiture à vendre à la casse, sinon celle du rang `index` à acheter. `sure` : un second appui paie. */
export interface CarSheet { dealerId: SellerId; index: number; wreck: EntityId | null; pick: 'essai' | 'achat'; sure: boolean }

/** `integrateur` ajoute ces commandes à l'union en les branchant dans `sim.ts`. Leur règle, elle, se lit déjà. */
const send = (c: ShowroomCommand): Command => c as unknown as Command;
const isDealer = (id: SellerId): id is DealerId => (DEALER_IDS as readonly string[]).includes(id);
const SHOWROOM: ReadonlySet<string> = new Set(['test_drive', 'take_display_car', 'sell_wreck']);
export const isShowroom = (c: Command): boolean => SHOWROOM.has(c.type);

const buy = (s: GameState, dealerId: SellerId, index: number): Command => {
  const places = garagePlaces(s).filter((p) => p.total > 0);
  return { type: 'buy_car', dealerId, index, place: (places.find((p) => p.used < p.total) ?? places[0])?.place ?? 'planque' };
};

// --- Refus ---------------------------------------------------------------------------------

function shut(s: GameState, id: SellerId): string {
  const [open] = VENUES[venueOf(id)]!.hours;
  return isSellerOpen(s, id) ? 'Personne au comptoir' : `Fermé, ouvre à ${open} h`;
}
/** Pourquoi pas, chez un vendeur ou à la casse. null : la phrase ordinaire suffit. */
export function dealerRefusal(s: GameState, command: Command, reason: RejectReason): string | null {
  const c = command as Command | ShowroomCommand;
  if (c.type === 'sell_wreck') {
    const car = vehicleById(s, c.vehicleId);
    switch (reason) {
      case 'bien_occupe':
        if (s.estate.testDrive?.vehicleId === c.vehicleId) return 'Elle est au vendeur : rends-la';
        if (s.npc.bodies.some((b) => b.vehicleId === c.vehicleId)) return 'Il y a un corps dans le coffre';
        return car?.seats.some((id) => { const u = unitById(s, id); return u !== null && u.faction !== 'equipe'; }) ? 'Il y a quelqu\'un dedans' : 'Elle n\'est pas à toi : prends-la d\'abord';
      case 'vehicule_hors_service': return 'Elle brûle encore';
      case 'pas_au_calme': return car && Math.abs(car.speed) > 0.5 ? 'Arrête d\'abord la voiture' : 'Pas pendant une bagarre';
      case 'pas_encore_disponible': return shut(s, 'casse');
      case 'respect_insuffisant': return 'Ils ne veulent plus te voir ici';
      case 'hors_de_portee': return 'Amène-la devant le bureau de la casse';
      default: return null;
    }
  }
  if (c.type !== 'test_drive' && c.type !== 'take_display_car' && !(c.type === 'buy_car' && c.dealerId)) return null;
  const id = c.dealerId!;
  switch (reason) {
    case 'en_vue': return 'Le vendeur te voit : demande un essai, ou reviens la nuit';
    case 'pas_encore_disponible': return shut(s, id);
    case 'respect_insuffisant': return 'Il ne veut plus te voir ici';
    case 'deja_fait': return `On vient de lui voler une voiture : il se méfie encore ${clock(Math.max(0, (stockOf(s, id)?.theftAt ?? 0) - s.time.now))}`;
    case 'pas_au_calme': return s.estate.testDrive ? 'Rends d\'abord la voiture que tu essaies' : s.police.level > 0 ? 'La police te cherche : il refuse' : 'Pas pendant une bagarre';
    case 'emplacement_occupe': return 'La sortie est bloquée';
    case 'personnage_indisponible': return 'Libère-toi d\'abord les mains';
    case 'garage_plein': return garagePlaces(s).some((p) => p.total > 0) ? 'Ton garage est plein' : 'Il te faut d\'abord un garage';
    case 'bien_occupe': return 'Il y a un corps dans le coffre';
    case 'hors_de_portee': return c.type === 'test_drive' && s.estate.testDrive ? 'Ramène-la à sa place' : null;
    case 'introuvable': return 'Elle est déjà partie';
    default: return null;
  }
}
const say = (s: GameState, c: ShowroomCommand): string | null => { const r = checkShowroom(s, c); return r && (dealerRefusal(s, send(c), r) ?? REASONS[r]); };

// --- Devant la voiture -----------------------------------------------------------------------

/** La voiture exposée la plus proche à portée, sinon la première du vendeur devant qui il se tient. */
function standNear(s: GameState, me: Unit): { dealerId: SellerId; index: number; pos: Unit['pos'] } | null {
  if (!s.estate.dealers || me.vehicleId !== null) return null;
  const { map } = store.api, cars = displayCars(s, map);
  const near = cars.filter((c) => isAtDisplay(s, map, c.dealerId, c.index)).sort((a, b) => distance(a.at.pos, me.pos) - distance(b.at.pos, me.pos))[0];
  if (near) return { dealerId: near.dealerId, index: near.index, pos: near.at.pos };
  const id = (Object.keys(s.estate.dealers) as SellerId[]).find((d) => stockOf(s, d)?.forSale.length && isAtSeller(s, map, d));
  return id ? { dealerId: id, index: 0, pos: me.pos } : null;
}
/** À vendre à la casse : celle à côté de lui, sur le terrain. Hors du terrain, rien à proposer. */
function wreckNear(s: GameState, me: Unit): { car: Vehicle; reason: RejectReason | null } | null {
  if (me.vehicleId !== null) return null;
  for (const car of [...s.traffic.vehicles].filter((v) => distance(v.pos, me.pos) < 8).sort((a, b) => distance(a.pos, me.pos) - distance(b.pos, me.pos))) {
    const reason = checkShowroom(s, { type: 'sell_wreck', vehicleId: car.id });
    if (reason !== 'hors_de_portee' && reason !== 'introuvable' && reason !== 'personnage_indisponible') return { car, reason };
  }
  return null;
}
/** Rendre la voiture essayée : elle est à sa place et arrêtée. Pas dans les premières secondes, un appui de trop y mettrait fin. */
export function returnCar(s: GameState): Command | null {
  const test = s.estate.testDrive;
  if (!test || s.time.now < test.until - ESTATE.testDrive.duration + 3) return null;
  const c: ShowroomCommand = { type: 'test_drive', dealerId: test.dealerId, index: test.index };
  return checkShowroom(s, c) === null ? send(c) : null;
}

/** Ce que la touche « Agir » propose chez eux. */
export function dealerOffers(s: GameState, me: Unit): Offer[] {
  const out: Offer[] = [], back = returnCar(s), stand = standNear(s, me), wreck = wreckNear(s, me);
  if (back) out.push({ id: 'essai:rendre', label: 'Rendre la voiture', pos: me.pos, command: back, reason: null });
  if (stand) {
    const { dealerId, index, pos } = stand, offer = stockOf(s, dealerId)!.forSale[index]!, { name } = VEHICLES[offer.model], id = `vendeur:${dealerId}:${index}`;
    const like = buy(s, dealerId, index);
    if (isSellerOpen(s, dealerId)) out.push({ id, label: `${name}, ${money(offer.price)}`, pos, command: null, like, open: () => open({ dealerId, index, wreck: null }), reason: null });
    else if (isDealer(dealerId) && isAtDisplay(s, store.api.map, dealerId, index)) {
      const c: ShowroomCommand = { type: 'take_display_car', dealerId, index }, reason = checkShowroom(s, c);
      out.push({ id, label: `Voler : ${name}`, pos, command: send(c), reason, note: reason ? say(s, c) ?? undefined : undefined });
    } else out.push({ id, label: VENUES[venueOf(dealerId)]!.name, pos, command: null, like, reason: 'pas_encore_disponible', note: shut(s, dealerId) });
  }
  if (wreck) {
    const { car, reason } = wreck, c: ShowroomCommand = { type: 'sell_wreck', vehicleId: car.id };
    out.push({ id: `casse:${car.id}`, label: 'Vendre à la casse', pos: car.pos, command: null, open: () => open({ dealerId: 'casse', index: -1, wreck: car.id }), reason, note: reason ? say(s, c) ?? undefined : undefined });
  }
  return out;
}

// --- La fiche --------------------------------------------------------------------------------

function open(car: Pick<CarSheet, 'dealerId' | 'index' | 'wreck'>): void {
  store.sound('ouvre');
  store.set({ car: { ...car, pick: car.wreck === null && isDealer(car.dealerId) ? 'essai' : 'achat', sure: false } });
}
export function closeCar(silent = false): void {
  if (!store.local.car) return;
  if (!silent) store.sound('ferme');
  store.set({ car: null });
}
/** Il est toujours devant, et la voiture aussi. */
function isHere(s: GameState, c: CarSheet): boolean {
  const { map } = store.api, me = hero(s);
  if (!me || !isActive(me) || me.vehicleId !== null) return false;
  if (c.wreck !== null) { const r = checkShowroom(s, { type: 'sell_wreck', vehicleId: c.wreck }); return r !== 'hors_de_portee' && r !== 'introuvable'; }
  return !!stockOf(s, c.dealerId)?.forSale[c.index] && (isAtSeller(s, map, c.dealerId) || isAtDisplay(s, map, c.dealerId, c.index));
}
let damage = 0;
/** À chaque image. */
export function watchCar(s: GameState): void {
  damage = s.estate.testDrive ? testDamage(s) : 0;
  if (store.local.car && (!isHere(s, store.local.car) || !isDirectView(s))) closeCar(true);
}
/** Commande et refus d'un choix. */
function choice(s: GameState, c: CarSheet, pick: CarSheet['pick']): { command: Command; why: string | null } {
  if (c.wreck !== null) { const x: ShowroomCommand = { type: 'sell_wreck', vehicleId: c.wreck }; return { command: send(x), why: say(s, x) }; }
  if (pick === 'essai') { const x: ShowroomCommand = { type: 'test_drive', dealerId: c.dealerId as DealerId, index: c.index }; return { command: send(x), why: say(s, x) }; }
  const command = buy(s, c.dealerId, c.index), reason = store.api.canDo?.(s, command);
  void reason;
  return { command, why: whyBuy(s, c, command) };
}
function whyBuy(s: GameState, { dealerId, index }: CarSheet, command: Command): string | null {
  const price = stockOf(s, dealerId)!.forSale[index]!.price;
  let own: string | null = null;
  const text = whyNot(s, command, { cost: cash(price), clean: purseOf(dealerId) === 'propre', say: new Proxy({}, { get: (_, r: string) => (own = dealerRefusal(s, command, r as RejectReason)) ?? undefined }) });
  return own ?? text;
}
function press(pick: CarSheet['pick']): void {
  const { car } = store.local, s = store.api.getState();
  if (!car || !s) return;
  const { command, why } = choice(s, car, pick);
  if (why) { store.sound('refus'); store.set({ car: { ...car, pick, sure: false } }); return; }
  // Payer, ou se séparer d'une voiture qui roule, se confirme. Une épave et un essai, non.
  const final = pick === 'achat' && (car.wreck === null || vehicleById(s, car.wreck)?.mode !== 'epave');
  if (final && !(car.sure && car.pick === pick)) { store.sound('clic'); store.set({ car: { ...car, pick, sure: true } }); return; }
  store.sound('valide');
  closeCar(true);
  store.dispatch(command);
}
const picksOf = (c: CarSheet): CarSheet['pick'][] => (c.wreck === null && isDealer(c.dealerId) ? ['essai', 'achat'] : ['achat']);
function aim(pick: CarSheet['pick']): void {
  const { car } = store.local;
  if (car && car.pick !== pick) store.set({ car: { ...car, pick, sure: false } });
}
/** La voiture suivante, depuis le comptoir. */
function browse(step: number): void {
  const { car } = store.local, s = store.api.getState();
  if (!car || !s || !canBrowse(s, car)) return;
  const n = stockOf(s, car.dealerId)!.forSale.length;
  store.sound('survol');
  store.set({ car: { ...car, index: (car.index + step + n) % n, sure: false } });
}
const canBrowse = (s: GameState, c: CarSheet): boolean => c.wreck === null && (stockOf(s, c.dealerId)?.forSale.length ?? 0) > 1 && isAtSeller(s, store.api.map, c.dealerId);
/** Vrai si la touche était pour la fiche. Marcher l'éloigne, donc la ferme. */
export function carKey(e: KeyboardEvent): boolean {
  const { car } = store.local;
  if (!car || e.ctrlKey || e.metaKey || e.altKey) return false;
  const go = e.code === 'Enter' || e.code === 'NumpadEnter' || actionOf(store.api.settings.keys, e.code) === 'agir', picks = picksOf(car);
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { const to = e.code === 'ArrowUp' ? picks[0]! : picks.at(-1)!; if (to !== car.pick) { store.sound('survol'); aim(to); } }
  else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') browse(e.code === 'ArrowLeft' ? -1 : 1);
  else if (go) { if (!e.repeat) press(car.pick); }
  else if (e.code === 'Escape') closeCar();
  else return false;
  return true;
}

/** Part de l'échelle des voitures ordinaires : la plus lente garde un bout de barre. */
const cars = Object.values(VEHICLES).filter((v) => !v.heavy && v.value > 0);
const share = (key: 'maxSpeed' | 'grip' | 'hp', value: number): number => {
  const all = cars.map((v) => v[key]), low = Math.min(...all), high = Math.max(...all);
  return key === 'hp' ? value / high : 0.15 + (0.85 * (value - low)) / (high - low);
};

export function CarCard() {
  useMission((_, s) => {
    const c = store.local.car;
    return c && isHere(s, c) ? [c.dealerId, c.index, c.wreck, c.pick, c.sure, canBrowse(s, c), ...picksOf(c).map((p) => choice(s, c, p).why), c.wreck !== null && wreckPrice(s, c.wreck)].join('|') : '';
  });
  const { car: c } = store.local, s = store.api.getState()!;
  if (!c || !isHere(s, c)) return null;
  const mine = c.wreck === null ? null : vehicleById(s, c.wreck)!, offer = mine ? null : stockOf(s, c.dealerId)!.forSale[c.index]!;
  const model = (mine ?? offer!).model, data = VEHICLES[model], wear = mine ? Math.max(0, mine.hp / data.hp) : offer!.wear ?? 1, clean = purseOf(c.dealerId) === 'propre';
  const now = choice(s, c, c.pick), price = mine ? wreckPrice(s, mine.id) : offer!.price, buying = buy(s, c.dealerId, c.index);
  return (
    <div class="fiche-auto" role="group" aria-label={data.name}>
      <header>
        <Swatch tint={(mine ?? offer!).tint} /><b>{data.name}</b><small>{mine?.mode === 'epave' ? 'épave' : `${data.seats} places`}</small>
        {canBrowse(s, c) && <span><button type="button" aria-label="Voiture précédente" onClick={() => browse(-1)}>‹</button>{c.index + 1}/{stockOf(s, c.dealerId)!.forSale.length}<button type="button" aria-label="Voiture suivante" onClick={() => browse(1)}>›</button></span>}
      </header>
      {!mine && <dl>
        <dt>Vitesse</dt><dd><Bar value={share('maxSpeed', data.maxSpeed)} label="Vitesse" /></dd>
        <dt>Solidité</dt><dd><Bar value={share('hp', data.hp * wear)} label="Solidité" /></dd>
        <dt>Tenue de route</dt><dd><Bar value={share('grip', data.grip)} label="Tenue de route" /></dd>
      </dl>}
      {picksOf(c).map((pick) => (
        <button type="button" key={pick} class={`${pick === c.pick ? 'vise' : ''} ${choice(s, c, pick).why ? 'non' : ''}`} onMouseMove={() => aim(pick)} onClick={() => press(pick)}>
          {pick === c.pick && <kbd>{keyLabel('agir')}</kbd>}
          <span>{pick === 'essai' ? 'Essayer' : c.sure ? 'Confirmer' : mine ? 'Vendre' : 'Acheter'}</span>
          {pick === 'essai' ? <small>{Math.round(ESTATE.testDrive.duration / 60)} min</small> : <b class={`chiffre ${clean ? 'propre' : ''}`}>{money(price)}</b>}
        </button>
      ))}
      <p class={now.why ? 'non' : ''}>{now.why
        ?? (c.pick === 'essai' ? 'Il monte avec toi. Tu paies la casse.'
          : mine ? `État : ${pct(wear)}`
            : c.sure && buying.type === 'buy_car' ? `Livrée : ${propertyName(buying.place)}`
              : clean ? '' : 'Argent sale accepté')}</p>
      {clean && !mine && <p class="propre-seul">Argent propre seulement</p>}
    </div>
  );
}

// --- L'essai ---------------------------------------------------------------------------------

/** Temps restant et casse à payer, en petit au-dessus de la vitesse. */
export function TestLine() {
  useMission((_, s) => { const t = s.estate.testDrive; return t ? `${Math.ceil(t.until - s.time.now)}|${testDamage(s)}` : ''; });
  const s = store.api.getState(), t = s?.estate.testDrive;
  if (!s || !t) return null;
  const left = t.until - s.time.now, late = left <= 0, cost = testDamage(s);
  return (
    <p class={`conduite-note essai-auto ${late ? 'tard' : ''}`} data-hud>
      <span>{late ? 'Rends-la vite' : 'Essai'}</span><b class="chiffre">{clock(Math.max(0, Math.ceil(late ? left + ESTATE.testDrive.grace : left)))}</b>
      {cost > 0 && <span>dégâts <b class="chiffre">{money(cost)}</b></span>}
    </p>
  );
}

export function handleDealers(e: GameEvent, state: GameState): void {
  switch (e.type) {
    case 'test_drive_changed':
      if (e.change === 'debut') store.toast('Le vendeur monte avec toi. Ramène-la à sa place');
      else if (e.change === 'rendue') store.toast(damage > 0 && state.player.status.kind === 'libre' ? `Voiture rendue, ${money(damage)} de dégâts` : 'Voiture rendue', damage > 0 ? 'info' : 'bon');
      else store.announce('Voiture non rendue', 'C\'est un vol : le vendeur donne la plaque', 'police', 3);
      break;
    case 'display_car_taken': store.announce('L\'alarme sonne', 'La police est prévenue', 'police', 2); break;
    case 'wreck_sold': store.toast(`Vendue à la casse : +${money(e.money)}`, 'bon'); break;
    default:
  }
}
