/**
 * Auto des Lilas, Le Salon et la casse : où ils sont, ce qu'ils vendent, ce qu'une voiture achetée vaudra. L'ancien vendeur (`estate.forSale`) n'est pas ici.
 * Seul fichier à écrire dans `estate.dealers` et `estate.papers`. Lieux et heures : `lieux.json`. Nombres : `estate.json`, `dealers` et `scrapyard`.
 */
import { ASSETS, CLOCK, ESTATE, MISSIONS, VEHICLES, VENUES } from '../../data';
import { clockOf } from '../city/clock';
import { dirtyOf } from '../economy';
import { playerUnit } from '../player/move';
import { distance, frontPoint, headingTo, isActive } from '../query';
import {
  DEALER_IDS,
  type BuildingPlacement, type CarOffer, type DealerId, type DealerState, type EntityId, type EstateState, type GameState, type HomeLevel, type MapDef, type Pose, type Purse,
  type SellerId, type SimContext, type StoredVehicle, type Vec2, type VehicleId,
} from '../types';
import * as world from '../world';

export const SELLER_IDS: readonly SellerId[] = [...DEALER_IDS, 'casse'];
/** « Chaque semaine » : une seule voiture volée chez lui, exposée ou gardée après un essai. */
export const WEEK = CLOCK.weekDays * CLOCK.dayLength;

// Réglages techniques, en mètres.
/** Son stock existe à partir de cette distance, et ne change jamais sous les yeux du joueur. */
const KNOWN = 120, UNSEEN = 50;
/** Voitures alignées devant la façade : recul et écart de l'une à l'autre. */
const ROW = { ahead: 3.8, gap: 3.9 };
/** Libre autour d'une voiture qu'il expose. */
const CLEAR = 0.3;

// --- Où, quand -------------------------------------------------------------------------------

/** Identifiant du lieu, clé de `lieux.json`. */
const VENUE_OF = Object.fromEntries(Object.entries(VENUES).flatMap(([id, v]) => (v.dealerId ? [[v.dealerId, id]] : v.kind === 'casse' ? [['casse', id]] : []))) as Record<SellerId, string>;
export const venueOf = (id: SellerId): string => VENUE_OF[id];
export const buildingOfSeller = (map: MapDef, id: SellerId): BuildingPlacement | null => map.buildings.find((b) => b.id === VENUE_OF[id]) ?? null;
/** Standing du quartier, pour la police. */
export const levelOf = (id: SellerId): HomeLevel => VENUES[VENUE_OF[id]].level;
const isIndoor = (id: SellerId): boolean => VENUES[VENUE_OF[id]].indoor;

/** `world` fait foi (il connaît aussi les fermetures après un crime) ; les heures de `lieux.json` seules tant qu'il ne l'exporte pas. */
export function isSellerOpen(state: GameState, id: SellerId): boolean {
  const known = (world as unknown as { isVenueOpen?: (state: GameState, venueId: string) => boolean }).isVenueOpen;
  if (known) return known(state, VENUE_OF[id]);
  const [open, close] = VENUES[VENUE_OF[id]].hours, { hour } = clockOf(state.time.now);
  return open < close ? hour >= open && hour < close : hour >= open || hour < close;
}
export const isBanned = (state: GameState, id: SellerId): boolean => (state.homes.venues?.[VENUE_OF[id]]?.bannedUntil ?? 0) > state.time.now;

/** Le plan du lieu, s'il s'y trouve. */
function insideOf(state: GameState, map: MapDef, id: SellerId) {
  const open = isIndoor(id) ? world.sheetOf(state, map) : null;
  return open?.tower.id === VENUE_OF[id] && open.sheet.floor === 0 ? open : null;
}
/** Là où se tient le vendeur : comptoir du lieu, sinon devant sa porte. null : dans un lieu fermé où le joueur n'est pas. */
export function counterOf(state: GameState, map: MapDef, id: SellerId): Vec2 | null {
  const b = buildingOfSeller(map, id), inside = insideOf(state, map, id);
  const counters = isIndoor(id) ? inside?.plan.venue?.counters : map.venues?.find((v) => v.id === VENUE_OF[id])?.outside;
  const own = counters?.find((c) => c.use === 'voiture' || c.use === 'epave');
  return own?.pos ?? (b && !isIndoor(id) ? frontPoint(b, 0.8) : null);
}
/** Places devant la façade, nez vers la rue. */
export function frontRow(map: MapDef, id: SellerId, count: number): Pose[] {
  const b = buildingOfSeller(map, id);
  if (!b) return [];
  const heading = headingTo(frontPoint(b, 0), frontPoint(b, 1));
  return Array.from({ length: count }, (_, i) => ({ pos: frontPoint(b, ROW.ahead, (i - (count - 1) / 2) * ROW.gap), heading }));
}
/** Place de chaque voiture exposée, par rang d'offre. Dedans : celles du plan, connues seulement quand il y est. */
export function displayPlaces(state: GameState, map: MapDef, id: SellerId): Pose[] {
  if (isIndoor(id)) return (insideOf(state, map, id)?.plan.venue?.spots ?? []).filter((s) => s.use === 'voiture').map(({ pos, heading }) => ({ pos, heading }));
  return frontRow(map, id, id === 'casse' ? ESTATE.scrapyard.offers : ESTATE.dealers[id].offers);
}
export interface DisplayCar { dealerId: SellerId; index: number; model: VehicleId; tint: number; at: Pose }
/** Voitures exposées en ce moment, celle qu'on essaie en moins. Pure. Pour le rendu, et pour la grille de `world`. */
export function displayCars(state: GameState, map: MapDef): DisplayCar[] {
  return SELLER_IDS.flatMap((dealerId) => {
    const offers = stockOf(state, dealerId)?.forSale ?? [], places = offers.length ? displayPlaces(state, map, dealerId) : [], test = state.estate.testDrive;
    return offers.flatMap(({ model, tint, place }, index): DisplayCar[] => (
      places[place ?? index] && !(test?.dealerId === dealerId && test.index === index) ? [{ dealerId, index, model, tint, at: places[place ?? index] }] : []));
  });
}
/** Debout, à pied, devant le vendeur. */
export function isAtSeller(state: GameState, map: MapDef, id: SellerId): boolean {
  const unit = playerUnit(state), at = counterOf(state, map, id);
  return !!unit && !!at && isActive(unit) && unit.vehicleId === null && (unit.pos.level ?? 0) === (at.level ?? 0) && distance(unit.pos, at) <= MISSIONS.sortie.interactDistance;
}
/** Où est garée cette offre, dans `displayPlaces`. */
export const placeOf = (state: GameState, id: SellerId, index: number): number => offerOf(state, id, index)?.place ?? index;
/** Debout, à pied, à côté de cette voiture exposée. */
export function isAtDisplay(state: GameState, map: MapDef, id: SellerId, index: number): boolean {
  const unit = playerUnit(state), at = displayPlaces(state, map, id)[placeOf(state, id, index)]?.pos;
  return !!unit && !!at && isActive(unit) && unit.vehicleId === null && (unit.pos.level ?? 0) === (at.level ?? 0) && distance(unit.pos, at) <= MISSIONS.sortie.interactDistance;
}

// --- Stock -----------------------------------------------------------------------------------

export const stockOf = (state: GameState, id: SellerId): DealerState | null => state.estate.dealers?.[id] ?? null;
export const offerOf = (state: GameState, id: SellerId, index: number): CarOffer | null => stockOf(state, id)?.forSale[index] ?? null;
/** Le Salon veut de l'argent propre. Les deux autres ne posent pas de question. */
export const purseOf = (id: SellerId): Purse => (id === 'salon' ? 'propre' : 'libre');
/** Vie d'une voiture de cette offre. */
export const hpOf = ({ model, wear = 1 }: CarOffer): number => Math.round(VEHICLES[model].hp * wear);

/** La plus usée est la moins chère. */
function offers({ rng }: SimContext, id: SellerId): CarOffer[] {
  const spec = id === 'casse' ? { ...ESTATE.scrapyard, priceMult: [ESTATE.scrapyard.priceMult, ESTATE.scrapyard.priceMult] as const } : ESTATE.dealers[id];
  const [worn, fresh] = spec.wear, [low, high] = spec.priceMult, list = rng.shuffle(spec.models);
  return Array.from({ length: spec.offers }, (_, i) => {
    const model = i < list.length ? list[i] : rng.pick(spec.models), share = rng.range(0, 1), wear = Math.round((worn + (fresh - worn) * share) * 100) / 100;
    const offer: CarOffer = { model, tint: rng.int(0, ESTATE.cars.tints - 1), price: Math.round(VEHICLES[model].value * (low + (high - low) * share)), place: i };
    return wear < 1 ? { ...offer, wear } : offer;
  });
}
type Body = Pose & { model: VehicleId };
/** Leurs carrosseries se touchent, à `CLEAR` près. Pures données : `traffic` lit déjà ce fichier. */
function overlap(a: Body, b: Body): boolean {
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
  // Demi-emprise de `o` sur la direction `h`.
  const half = (o: Body, h: number) => { const [w, , l] = ASSETS[o.model].size, turn = o.heading - h; return (Math.abs(Math.cos(turn)) * l + Math.abs(Math.sin(turn)) * w) / 2; };
  return [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]
    .every((h) => Math.abs(dx * Math.sin(h) + dz * Math.cos(h)) < half(a, h) + half(b, h) + CLEAR);
}
/** Seulement sur une place libre : là où une voiture est garée, rien jusqu'au stock suivant. Tout est tiré avant, le hasard ne dépend pas des places. */
const onFreePlaces = ({ state, map }: SimContext, id: SellerId, list: CarOffer[]): CarOffer[] => list.filter((o) => isFree(state, displayPlaces(state, map, id)[o.place!], o.model));
/** Aucune voiture de la rue n'y touche. Dans une salle, ou place inconnue : libre. */
const isFree = (state: GameState, at: Pose | undefined, model: VehicleId): boolean =>
  !at || at.pos.level !== undefined || !state.traffic.vehicles.some((v) => !v.pos.level && overlap({ ...at, model }, v));
/**
 * La voiture essayée est revenue, déjà retirée de la rue : à sa place, sinon sur la place libre la plus proche. Tout est pris : hors de vue, plus à vendre,
 * jusqu'au stock suivant.
 */
export function putBack({ state, map }: SimContext, id: SellerId, index: number): void {
  const stock = stockOf(state, id), offer = offerOf(state, id, index), places = displayPlaces(state, map, id), own = placeOf(state, id, index), at = places[own];
  if (!stock || !offer || isFree(state, at, offer.model)) return;
  const used = new Set(stock.forSale.map((_, i) => placeOf(state, id, i)));
  const free = places.map((_, i) => i).filter((i) => !used.has(i) && isFree(state, places[i], offer.model)).sort((a, b) => distance(places[a].pos, at.pos) - distance(places[b].pos, at.pos))[0];
  if (free === undefined) { removeOffer(state, id, index); return; }
  // Les autres gardent leur place. Liste neuve : ceux qui gardent l'ancienne voient qu'elle a changé.
  stock.forSale = stock.forSale.map((o, i) => ({ ...o, place: i === index ? free : placeOf(state, id, i) }));
}
/** Une fois par seconde : le stock naît à la première visite, puis change loin des yeux. Un essai en cours le fige. */
export function stepStock(ctx: SimContext): void {
  const { state, map } = ctx, unit = playerUnit(state), { now } = state.time;
  if (!unit) return;
  for (const id of SELLER_IDS) {
    const b = buildingOfSeller(map, id), stock = stockOf(state, id);
    if (!b || state.estate.testDrive?.dealerId === id || (stock && now < stock.changesAt)) continue;
    const gap = distance(unit.pos, frontPoint(b, 0));
    if (gap > KNOWN || (stock && gap < UNSEEN)) continue;
    const fresh: DealerState = { forSale: onFreePlaces(ctx, id, offers(ctx, id)), changesAt: now + (id === 'casse' ? ESTATE.scrapyard : ESTATE.dealers[id]).refreshInterval };
    if (stock?.theftAt !== undefined && stock.theftAt > now) fresh.theftAt = stock.theftAt;
    (state.estate.dealers ??= {})[id] = fresh;
  }
}
/** Encore sous le coup du dernier vol : ni essai, ni voiture exposée à prendre. */
export const isWary = (state: GameState, id: DealerId): boolean => (stockOf(state, id)?.theftAt ?? 0) > state.time.now;
/** Une voiture de moins, vendue ou volée. `stolen` : il se méfie une semaine. */
export function removeOffer(state: GameState, id: SellerId, index: number, stolen = false): void {
  const stock = stockOf(state, id);
  if (!stock) return;
  // Ancienne partie : son rang était sa place. Notée avant que les rangs ne changent.
  stock.forSale.forEach((o, i) => { o.place ??= i; });
  stock.forSale.splice(index, 1);
  if (stolen) distrust(state, id);
}
/** Volé, ou pas remboursé : ni essai, ni voiture à prendre pendant une semaine. */
export function distrust(state: GameState, id: SellerId): void {
  const stock = stockOf(state, id);
  if (stock) stock.theftAt = state.time.now + WEEK;
}

// --- Revente ---------------------------------------------------------------------------------

/** Ce qu'a coûté une voiture achetée ici, et la part payée en argent propre. Clé : son numéro, le même au garage et dans la rue. */
type Papers = Record<EntityId, { paid: number; clean: number }>;
const papersOf = (state: GameState): Papers | undefined => (state.estate as EstateState & { papers?: Papers }).papers;

/** À appeler avant de payer : l'argent sale part le premier. */
export const cleanPart = (state: GameState, price: number, purse: Purse): number => (purse === 'propre' ? price : price - Math.min(price, Math.floor(dirtyOf(state))));
export function keepPapers(state: GameState, vehicleId: EntityId, paid: number, clean: number): void {
  const here = new Set<EntityId>([...state.garage.map((v) => v.id), ...state.traffic.vehicles.map((v) => v.id)]), old = papersOf(state) ?? {};
  const kept: Papers = Object.fromEntries(Object.entries(old).filter(([id]) => here.has(Number(id))));
  kept[vehicleId] = { paid, clean };
  (state.estate as EstateState & { papers?: Papers }).papers = kept;
}
/**
 * Ce que rapporte vraiment la revente d'une voiture estimée `worth`, dans chaque bourse. Jamais plus que son prix d'achat, et l'argent sale qui l'a payée
 * ressort sale : réparer une occasion ou passer par un vendeur ne crée ni profit ni argent propre. Sans papiers (ancien vendeur) : tout, et propre. Pure.
 */
export function resaleOf(state: GameState, car: Pick<StoredVehicle, 'id'>, worth: number): { clean: number; dirty: number } {
  const papers = papersOf(state)?.[car.id];
  if (!papers) return { clean: worth, dirty: 0 };
  const total = Math.min(worth, papers.paid), clean = Math.min(total, papers.clean);
  return { clean, dirty: total - clean };
}
