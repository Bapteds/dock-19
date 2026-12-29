/**
 * Argent sale, blanchiment, soupçon, receleurs. Propriétaire : dev-economie. Seul fichier à écrire dans `state.finance`
 * et dans `player.cash`. Le blanchiment n'est qu'un curseur : une somme par jour et par source, moins une commission.
 */
import { CLOCK, ESTATE, FINANCE, GOODS, MISSIONS, PHONE, PLAYER, VENUES } from '../../data';
import { clockOf } from '../city/clock';
import { clerkAt } from '../npc';
import { addGood, bagRoom, giveSupply, hasSupply, takeGoods } from '../player/bag';
import { isServiceOpen } from '../player/services';
import { launderCapacity as propertyCapacity, seizeProperty } from '../property';
import { canAfford, clamp, distance, isActive, isAway, newId, noCost } from '../query';
import { createRng, seedRng } from '../rng';
import {
  BUSINESS_IDS, FENCE_IDS, PLAYER_ID, SUPPLY_IDS,
  type BusinessId, type Cost, type EventOf, type FenceId, type FenceState, type FinanceCommand, type FinanceState,
  type GameState, type Good, type GoodFamily, type GoodId, type LedgerLine, type Purse, type RejectReason, type ServiceDef, type ServiceKind, type SimContext, type SupplyId,
} from '../types';
import { CITY } from '../world/city';
import { addHeat } from '../world/police';
import { counterNear, isVenueOpen, venueState } from '../world/venue';
import { hardPrice, legacyBonus } from './legacy';
import { gain, pay } from './resources';

const GIFTS = PHONE.friends.gifts;
type GiftId = keyof typeof GIFTS;
const GIFT_IDS = Object.keys(GIFTS) as GiftId[];
/** Objet payé en boutique. */
export type BoughtGood = Good;

type DirtyCause = EventOf<'dirty_changed'>['cause'];

const money = (amount: number): Cost => ({ ...noCost(), money: amount });

export function newFinance(): FinanceState {
  return {
    dirty: 0, goods: [], launder: {}, day: 0, suspicion: 0, stage: 'calme', until: 0, targetId: null, lawyerUntil: 0,
    fences: Object.fromEntries(FENCE_IDS.map((id): [FenceId, FenceState] => [
      id, { taste: 'electronique', rate: FINANCE.fences[id].rate[0], bought: 0, changesAt: 0 },
    ])) as Record<FenceId, FenceState>,
  };
}

// ---------------------------------------------------------------------------
// Les deux bourses
// ---------------------------------------------------------------------------

/** Argent sale disponible : celui de la planque, et celui sur lui quand il est en ville. */
export function dirtyOf(state: GameState): number {
  return state.finance.dirty + state.player.cash;
}
/**
 * Seule façon de gagner ou perdre de l'argent sale. En ville, ses poches d'abord. `toHideout` : gagné loin de lui et rapporté
 * droit à la planque, par une équipe envoyée depuis la carte. Ni dans ses poches, ni partagé avec ceux qui le suivent.
 */
export function addDirty(ctx: SimContext, amount: number, cause: DirtyCause, toHideout = false): void {
  const { finance, player, mission } = ctx.state;
  if (!amount) return;
  if (amount > 0) {
    if (cause === 'coup' || cause === 'vente') ctx.state.stats.argent_sale_gagne += amount;
    if (mission?.sortie?.player && !toHideout) {
      player.cash += amount;
      if (cause === 'coup') noteShare(ctx.state, amount);
    } else finance.dirty += amount;
  } else {
    const pocket = Math.min(player.cash, -amount);
    player.cash -= pocket;
    finance.dirty = Math.max(0, finance.dirty + amount + pocket);
  }
  ctx.emit({ type: 'dirty_changed', delta: amount, cause });
}
/** Petits revenus continus, sans événement : les commerçants qui paient chaque minute. Toujours à la planque. */
export function creditDirty(state: GameState, amount: number): void {
  state.finance.dirty += amount;
  state.stats.argent_sale_gagne += amount;
}
/** De la cachette seulement, sans toucher à ses poches, et jamais plus qu'elle ne contient. */
export function takeStash(ctx: SimContext, wanted: number, cause: DirtyCause): void {
  const { finance } = ctx.state, amount = Math.min(wanted, Math.floor(finance.dirty));
  if (amount <= 0) return;
  finance.dirty -= amount;
  ctx.emit({ type: 'dirty_changed', delta: -amount, cause });
}

/**
 * Chaque homme présent au moment du coup touche sa part, payée au retour. Le total dû attend dans le brouillon du bilan
 * (`report.loot.money`), qui n'est jamais montré après une sortie du personnage et survit à une sauvegarde.
 */
function noteShare(state: GameState, amount: number): void {
  const present = state.mission?.units.filter((u) => u.faction === 'equipe' && u.manId !== null && u.manId !== PLAYER_ID && isActive(u) && !isAway(state, u.manId));
  if (state.report && present) state.report.loot.money += amount * PLAYER.share.perFollower * present.length;
}
/** Retour à la planque : la part des hommes, puis l'argent et le sac dans la cachette. Pour `player.settlePlayer`. */
export function depositHaul(ctx: SimContext): { cash: number; goods: number } {
  const { finance, player, report } = ctx.state;
  if (report) {
    // Ce qui a été dépensé ou perdu en route ne se partage plus.
    addDirty(ctx, -Math.min(Math.floor(player.cash), Math.round(report.loot.money)), 'part');
    report.loot.money = 0;
  }
  const cash = emptyPockets(ctx);
  const goods = takeGoods(ctx, player.bag.map((g) => g.id));
  finance.goods.push(...goods);
  return { cash, goods: goods.length };
}
/** Ses poches dans la cachette. Rend la somme. */
export function emptyPockets(ctx: SimContext): number {
  const { finance, player } = ctx.state, { cash } = player;
  player.cash = 0;
  finance.dirty += cash;
  if (cash) ctx.emit({ type: 'dirty_changed', delta: 0, cause: 'transfert' });
  return cash;
}

/** Ce que l'argent sale paie dans ce prix, en dollars entiers. */
function dirtyPart(state: GameState, cost: Cost, purse: Purse): number {
  return purse === 'libre' ? Math.min(cost.money, Math.floor(dirtyOf(state))) : 0;
}
/** `libre` : l'argent sale d'abord, le propre complète. Sans argent sale, c'est exactement `canAfford` de la V2. */
export function canPay(state: GameState, cost: Cost, purse: Purse): boolean {
  return canAfford(state, { ...cost, money: cost.money - dirtyPart(state, cost, purse) });
}
/** `line` : pour le relevé du téléphone, quand `cause` ne suffit pas. */
export function payFrom(ctx: SimContext, cost: Cost, purse: Purse, cause: EventOf<'resources_changed'>['cause'], line?: LedgerLine): boolean {
  if (!canPay(ctx.state, cost, purse)) return false;
  const dirty = dirtyPart(ctx.state, cost, purse);
  if (dirty) addDirty(ctx, -dirty, cause === 'salaires' ? 'salaires' : 'achat');
  return pay(ctx, { ...cost, money: cost.money - dirty }, cause, line);
}
/** Raison à afficher, ou null si ça passe. `argent_propre` : il a la somme, mais elle est sale. */
export function priceReason(state: GameState, cost: Cost, purse: Purse): RejectReason | null {
  if (canPay(state, cost, purse)) return null;
  return purse === 'propre' && canPay(state, cost, 'libre') ? 'argent_propre' : 'trop_cher';
}

// ---------------------------------------------------------------------------
// Blanchiment
// ---------------------------------------------------------------------------

export interface LaunderSource {
  /** `BusinessId`, `PropertyDef.id`, ou un lieu de tous les jours qui blanchit (`VENUES[id].launder`). */
  id: string;
  /** Argent sale par jour sans éveiller de soupçon. */
  capacity: number;
  daily: number;
  done: number;
  frozen: boolean;
}
const isBusiness = (id: string): id is BusinessId => (BUSINESS_IDS as readonly string[]).includes(id);
/** Un lieu qui rend ce service. Il n'est pas au joueur : jamais gelé ni saisi. */
const isLaunderVenue = (id: string): boolean => (VENUES[id]?.launder ?? 0) > 0;
const isVenueBanned = (state: GameState, id: string): boolean => (venueState(state, id).bannedUntil ?? 0) > state.time.now;

/** Bien ou business gelé : il ne rapporte plus et ne blanchit plus. */
export function isFrozen({ finance }: GameState, id: string): boolean {
  return finance.targetId === id && (finance.stage === 'gel' || finance.stage === 'saisie');
}
/** Limite sûre d'une source, par jour. 0 si elle n'existe pas, n'est pas à lui, n'est pas louée, ou si ce lieu l'a banni. */
export function launderLimit(state: GameState, id: string): number {
  const better = 1 + legacyBonus(state, 'blanchiment');
  if (isLaunderVenue(id)) return isVenueBanned(state, id) ? 0 : Math.round(VENUES[id].launder! * better);
  if (!isBusiness(id)) return state.estate.list[id] ? Math.max(0, Math.round(propertyCapacity(state, id) * better)) : 0;
  const { level, streetId } = state.businesses[id];
  if (level === 0 || streetId === null || state.streets[streetId].owner !== 'joueur') return 0;
  return Math.round(FINANCE.launder.business[id] * (1 + FINANCE.launder.businessPerLevel * (level - 1)) * better);
}
/** Tout ce qui peut blanchir en ce moment, réglé ou non ; un lieu, seulement une fois réglé. Pour l'interface aussi. */
export function launderSources(state: GameState): LaunderSource[] {
  return [...BUSINESS_IDS, ...Object.keys(state.estate.list), ...Object.keys(state.finance.launder).filter(isLaunderVenue)].flatMap((id) => {
    const frozen = isFrozen(state, id), capacity = launderLimit(state, id);
    if (capacity <= 0 && !frozen) return [];
    const { daily = 0, done = 0 } = state.finance.launder[id] ?? {};
    return [{ id, capacity, daily, done, frozen }];
  });
}

/** Minuit : chaque source passe sa somme. Tout le monde reste d'abord dans sa limite, le surplus vient après. */
function launder(ctx: SimContext): void {
  const { state } = ctx, { finance } = state;
  for (const entry of Object.values(finance.launder)) entry.done = 0;
  const sources = launderSources(state).filter((s) => s.daily > 0 && s.capacity > 0 && !s.frozen);
  let left = Math.floor(finance.dirty);
  const amounts = sources.map((s) => {
    const amount = Math.min(s.daily, s.capacity, left);
    left -= amount;
    return amount;
  });
  // Jauge pleine : plus personne n'accepte rien. C'est la seule borne du surplus.
  let room = Math.floor((100 - finance.suspicion) / FINANCE.suspicion.perExcess), excess = 0;
  sources.forEach((s, i) => {
    const extra = Math.min(s.daily - amounts[i], left, room);
    amounts[i] += extra;
    left -= extra;
    room -= extra;
    excess += extra;
  });
  sources.forEach(({ id }, i) => {
    const dirty = amounts[i], clean = Math.round(dirty * (1 - FINANCE.launder.commission));
    if (!dirty) return;
    finance.launder[id].done = dirty;
    state.stats.argent_blanchi += dirty;
    takeStash(ctx, dirty, 'blanchiment');
    gain(ctx, money(clean), 'blanchiment');
    ctx.emit({ type: 'laundered', sourceId: id, dirty, clean });
  });
  if (excess) addSuspicion(ctx, excess * FINANCE.suspicion.perExcess);
}

// ---------------------------------------------------------------------------
// Soupçon : contrôle, gel, saisie. Toujours dans cet ordre, une étape à la fois.
// ---------------------------------------------------------------------------

function tellSuspicion(ctx: SimContext, targetId = ctx.state.finance.targetId): void {
  const { suspicion, stage } = ctx.state.finance;
  ctx.emit({ type: 'suspicion_changed', suspicion, stage, targetId });
}
/** Un réglage au-dessus de sa limite sûre, même sur une source gelée : tant qu'il y en a un, le soupçon ne baisse pas. Pour l'interface aussi. */
export function isOverLimit(state: GameState): boolean {
  return launderSources(state).some((s) => s.capacity > 0 && s.daily > s.capacity);
}
function addSuspicion(ctx: SimContext, amount: number): void {
  const { finance } = ctx.state;
  finance.suspicion = clamp(finance.suspicion + amount, 0, 100);
  tellSuspicion(ctx);
}
/** `duration` 0 : l'étape dure tant que le soupçon ne redescend pas. */
function setStage(ctx: SimContext, stage: FinanceState['stage'], duration: number, targetId: string | null): void {
  Object.assign(ctx.state.finance, { stage, targetId, until: duration ? ctx.state.time.now + duration : 0 });
  tellSuspicion(ctx);
}
/** La source la plus au-dessus de sa limite, sinon la plus réglée, sinon la plus grosse. Jamais un lieu : null s'il n'a rien d'autre. */
function pickTarget(state: GameState): string | null {
  const [first] = launderSources(state).filter((s) => !isLaunderVenue(s.id)).sort((a, b) =>
    Math.max(0, b.daily - b.capacity) - Math.max(0, a.daily - a.capacity) || b.daily - a.daily || b.capacity - a.capacity);
  return first?.id ?? null;
}

function stepSuspicion(ctx: SimContext): void {
  const { state } = ctx, { finance } = state, { now } = state.time;
  if (finance.suspicion <= 0 && finance.stage === 'calme') return;
  const {
    decayPerDay, lawyerPerDay, controleAt, gelAt, controleDuration, gelDuration, fine,
  } = FINANCE.suspicion;
  const defended = finance.lawyerUntil > now, over = isOverLimit(state);
  finance.suspicion = Math.max(0, finance.suspicion - ((over ? 0 : decayPerDay) + (defended ? lawyerPerDay : 0)) * ctx.dt / CLOCK.dayLength);
  const { suspicion } = finance, due = finance.until > 0 && now >= finance.until;
  switch (finance.stage) {
    case 'calme':
      if (suspicion >= controleAt) setStage(ctx, 'controle', controleDuration, null);
      return;
    case 'controle':
      if (suspicion < controleAt) setStage(ctx, 'calme', 0, null);
      else if (due) {
        // Une seule amende par contrôle, évitée si le soupçon est retombé à temps ou si un avocat le défend.
        if (!defended) payFrom(ctx, money(Math.floor(state.resources.money * fine)), 'propre', 'amende');
        finance.until = 0;
      } else if (finance.until === 0 && suspicion >= gelAt) setStage(ctx, 'gel', gelDuration, pickTarget(state));
      return;
    case 'gel':
      if (suspicion < gelAt) setStage(ctx, 'controle', 0, null);
      // Le gel n'a rien changé : il dépasse encore.
      else if (due && !defended && over) setStage(ctx, 'saisie', controleDuration, finance.targetId ?? pickTarget(state));
      else if (due) setStage(ctx, 'gel', gelDuration, finance.targetId ?? pickTarget(state));
      return;
    case 'saisie':
      if (suspicion < gelAt) setStage(ctx, 'controle', 0, null);
      // Deux issues : revenir sous ses limites, ou un avocat. Le bien reste gelé, il n'est pas perdu.
      else if (defended || !over) setStage(ctx, 'gel', gelDuration, finance.targetId);
      else if (due) seize(ctx);
  }
}
/** Le bien visé est perdu, et une part de l'argent sale de la planque avec lui. L'affaire est close. */
function seize(ctx: SimContext): void {
  const { state } = ctx, { finance } = state, id = finance.targetId;
  if (id !== null) {
    if (isBusiness(id)) state.businesses[id] = { level: 0, streetId: null, stored: noCost() };
    else seizeProperty(ctx, id);
    delete finance.launder[id];
  }
  takeStash(ctx, Math.floor(finance.dirty * FINANCE.theft.raidShare), 'saisie');
  Object.assign(finance, { suspicion: Math.min(finance.suspicion, FINANCE.suspicion.controleAt), stage: 'calme', until: 0, targetId: null });
  tellSuspicion(ctx, id);
}

// ---------------------------------------------------------------------------
// Receleurs
// ---------------------------------------------------------------------------

/** Goût et prix du moment : tirés de la graine de la partie et de la date, sans toucher au tirage commun. */
function refreshFences(state: GameState): void {
  const { now } = state.time, period = Math.floor(now / FINANCE.changeEvery);
  FENCE_IDS.forEach((id, i) => {
    const fence = state.finance.fences[id], { rate, refuses, loves } = FINANCE.fences[id];
    // Un goût fixe vaut tout de suite, même dans une partie qui en avait tiré un autre.
    if (loves) fence.taste = loves;
    if (now < fence.changesAt) return;
    // Les trois premiers gardent leur tirage de toujours, quel que soit leur nombre.
    const seed = seedRng(state.seed + (period * 3 + (i % 3) + 1) * (7919 + 2 * Math.floor(i / 3))), rng = createRng(() => seed);
    const families = [...new Set(Object.values(GOODS).map((g): GoodFamily => g.family))].filter((f) => !refuses.includes(f));
    // Tiré même s'il ne sert pas : le prix qui suit reste celui de toujours.
    const taste = rng.pick(families);
    fence.taste = loves ?? taste;
    fence.rate = Math.round(rng.range(rate[0], rate[1]) * 100) / 100;
    fence.changesAt = (period + 1) * FINANCE.changeEvery;
  });
}
/** Ce qu'il donne pour cet objet aujourd'hui. 0 : il n'en veut pas. */
export function fencePrice(state: GameState, fenceId: FenceId, good: Good): number {
  const { family } = GOODS[good.kind], { taste, rate } = state.finance.fences[fenceId], { refuses, tasteBonus } = FINANCE.fences[fenceId];
  return refuses.includes(family) ? 0 : Math.round(good.value * (rate + (taste === family ? tasteBonus : 0)) * (1 + legacyBonus(state, 'prix_receleur')));
}
/** Objets à vendre : ceux de son sac, puis ceux de la planque. */
export function sellableGoods(state: GameState): Good[] {
  return [...state.player.bag, ...state.finance.goods];
}

/** Prix d'une fourniture et de l'avocat dans cette ville, améliorations comprises. À afficher, à la place du prix des données. */
export function supplyPrice(state: GameState, id: SupplyId): number {
  return hardPrice(state, money(PLAYER.supplies[id].cost)).money;
}
export function lawyerPrice(state: GameState): number {
  return hardPrice(state, money(Math.round(FINANCE.lawyer.cost * (1 + legacyBonus(state, 'prix_avocat'))))).money;
}

/** Le service de ce genre devant lequel se tient le personnage, à pied. */
export function serviceHere(state: GameState, kind: ServiceKind, fenceId: FenceId | null = null): ServiceDef | null {
  const { mission } = state;
  const unit = mission?.sortie?.player && !mission.outcome ? mission.units.find((u) => u.manId === PLAYER_ID) : null;
  if (!unit || !isActive(unit) || unit.vehicleId !== null) return null;
  return CITY.services.find((s) => s.kind === kind && (fenceId === null || s.fenceId === fenceId)
    && distance(s.pos, unit.pos) <= MISSIONS.sortie.interactDistance) ?? null;
}
const isOpen = (state: GameState, id: FenceId): boolean => {
  const { unlock } = FINANCE.fences[id];
  return unlock === null || state.unlocks.includes(unlock);
};

function checkSale(state: GameState, fenceId: FenceId, goodIds: readonly number[], at: ServiceDef | null): RejectReason | null {
  if (!FINANCE.fences[fenceId]) return 'introuvable';
  if (!isOpen(state, fenceId)) return 'verrouille';
  if (at?.fenceId !== fenceId && !serviceHere(state, 'receleur', fenceId)) return 'hors_de_portee';
  const goods = sellableGoods(state).filter((g) => goodIds.includes(g.id));
  if (!goods.length || goods.length !== goodIds.length) return 'introuvable';
  if (goods.some((g) => fencePrice(state, fenceId, g) <= 0)) return 'objet_incompatible';
  return state.finance.fences[fenceId].bought >= FINANCE.fences[fenceId].dailyCap ? 'deja_fait' : null;
}
/**
 * Il prend les objets un par un jusqu'à son plafond du jour ; le reste n'est pas touché. Le dernier peut le dépasser :
 * une belle pièce se vend toujours.
 */
function sell(ctx: SimContext, fenceId: FenceId, goodIds: readonly number[]): void {
  const { state } = ctx, { finance } = state;
  const { dailyCap } = FINANCE.fences[fenceId], { bought } = finance.fences[fenceId];
  let total = 0;
  const goods = sellableGoods(state).filter((g) => {
    if (!goodIds.includes(g.id) || bought + total >= dailyCap) return false;
    total += fencePrice(state, fenceId, g);
    return true;
  });
  takeGoods(ctx, goods.map((g) => g.id));
  finance.goods = finance.goods.filter((g) => !goods.includes(g));
  finance.fences[fenceId].bought += total;
  state.stats.ventes_receleur += goods.length;
  addDirty(ctx, total, 'vente');
  ctx.emit({ type: 'goods_sold', fenceId, count: goods.length, money: total });
  // Une pièce rare fait parler. Appel direct : aucun pas ne revoit les événements d'une commande.
  const rare = goods.filter((g) => GOODS[g.kind].rare).length;
  if (rare) addHeat(ctx, rare * FINANCE.rareHeat, 'vol');
}

// ---------------------------------------------------------------------------
// Pas et commandes
// ---------------------------------------------------------------------------

/** Un pas, dans `stepEconomy` : receleurs, passage de minuit, soupçon. Rend vrai quand le jour change. */
export function stepFinance(ctx: SimContext): boolean {
  const { state } = ctx, { finance } = state;
  refreshFences(state);
  for (const e of [...ctx.events]) {
    // Un locataire curieux a parlé. Seul, il ne suffit pas à ouvrir un contrôle : il faut aussi dépasser.
    if (e.type === 'tenant_event' && e.what === 'remarque') {
      const { noticeSuspicion } = ESTATE.tenant, room = FINANCE.suspicion.controleAt - 1 - finance.suspicion;
      addSuspicion(ctx, isOverLimit(state) ? noticeSuspicion : clamp(room, 0, noticeSuspicion));
    }
  }
  const { day } = clockOf(state.time.now), newDay = day !== finance.day;
  if (newDay) {
    finance.day = day;
    for (const id of FENCE_IDS) finance.fences[id].bought = 0;
    launder(ctx);
    const { stashRisk, raidShare } = FINANCE.theft;
    if (stashRisk > 0 && finance.dirty >= 1 && ctx.rng.chance(stashRisk)) takeStash(ctx, Math.floor(finance.dirty * raidShare), 'perte');
  }
  stepSuspicion(ctx);
  return newDay;
}

/** Servi au comptoir d'un lieu : ouvert, tenu, sans bannissement ni bagarre. Mêmes refus, dans le même ordre, que `use_venue`. */
function counterReason(state: GameState, { venue, counter }: NonNullable<ReturnType<typeof counterNear>>): RejectReason | null {
  if (!isVenueOpen(state, venue.id) || (venue.indoor && counter.clerk && !clerkAt(state, counter))) return 'pas_encore_disponible';
  if (isVenueBanned(state, venue.id)) return 'respect_insuffisant';
  return state.mission?.stage === 'action' ? 'pas_au_calme' : null;
}
/** Régler ce que blanchit un lieu : à son comptoir. */
function checkVenueLaundering(state: GameState, id: string): RejectReason | null {
  const found = counterNear(state, CITY, 'blanchir');
  return found?.venue.id === id ? counterReason(state, found) : 'hors_de_portee';
}
/** Ce que vend le comptoir de lieu devant lequel il se tient (`shelves` du lieu), ouvert ou non. Vide ailleurs et aux comptoirs sans rayon. Pour l'interface aussi. */
export function venueSupplies(state: GameState): readonly SupplyId[] {
  const found = counterNear(state, CITY, 'acheter');
  if (!found) return [];
  return VENUES[found.venue.id].shelves?.[found.counter.id] ?? [];
}
/** Un cadeau en rayon. `goodId` se donne tel quel à `buy_supply`. */
export interface VenueGift { goodId: GoodId; price: number }
const giftPrice = (state: GameState, id: GiftId): number => hardPrice(state, money(GIFTS[id].price)).money;
/** Fleurs, parfum ou bijou au comptoir devant lequel il se tient, ouvert ou non. Vide ailleurs. Pour l'interface aussi. */
export function venueGifts(state: GameState): readonly VenueGift[] {
  const found = counterNear(state, CITY, 'acheter');
  return found ? GIFT_IDS.filter((id) => GIFTS[id].counter === found.counter.id).map((id) => ({ goodId: id, price: giftPrice(state, id) })) : [];
}
const asGift = (id: string): GiftId | null => GIFT_IDS.find((g) => g === id) ?? null;
/** Ni un cadeau ni un objet du sac : une fourniture. */
const asSupply = (id: string): SupplyId | null => SUPPLY_IDS.find((s) => s === id) ?? null;
/** Un cadeau s'achète à son comptoir, entre dans le sac et se paie comme une fourniture : l'argent sale passe. */
function checkGift(state: GameState, id: GiftId): RejectReason | null {
  const found = counterNear(state, CITY, 'acheter');
  if (found?.counter.id !== GIFTS[id].counter) return 'hors_de_portee';
  const closed = counterReason(state, found);
  if (closed) return closed;
  if (bagRoom(state) < GOODS[id].size) return 'sac_plein';
  return priceReason(state, money(giftPrice(state, id)), 'libre');
}
function buyGift(ctx: SimContext, id: GiftId): RejectReason | null {
  const { state } = ctx;
  if (!payFrom(ctx, money(giftPrice(state, id)), 'libre', 'achat')) return 'trop_cher';
  // `bought` : personne ne peut le reconnaître (`npc`, `give`), et ce n'est pas du butin (`tally.ts`).
  const good: Good = { id: newId(state), kind: id, value: ctx.rng.int(...GOODS[id].value), takenAt: state.time.now, bought: true };
  addGood(ctx, good);
  return null;
}
/** Un téléphone au comptoir `telephone` d'un lieu : `hors_de_portee` s'il n'y est pas, sinon le refus du comptoir, ou null. Pour `phone`. */
export function venuePhoneReason(state: GameState): RejectReason | null {
  const found = counterNear(state, CITY, 'telephone');
  return found ? counterReason(state, found) : 'hors_de_portee';
}

/**
 * `at` : ce comptoir est venu à lui, par un rendez-vous ou une livraison (`phone/deals.ts`). Il remplace « être devant », et rien
 * d'autre : verrou, horaires, plafond du jour, prix et bourse sont ceux de la boutique.
 */
export function checkFinanceCommand(state: GameState, command: FinanceCommand, at: ServiceDef | null = null): RejectReason | null {
  const { finance, player, unlocks } = state;
  switch (command.type) {
    case 'sell_goods':
      return checkSale(state, command.fenceId, command.goodIds, at);
    case 'buy_supply': {
      const gift = asGift(command.supplyId);
      if (gift) return checkGift(state, gift);
      const id = asSupply(command.supplyId);
      if (!id) return 'introuvable';
      const supply = PLAYER.supplies[id];
      const place = at?.kind === supply.where ? at : serviceHere(state, supply.where);
      const shelf = !place && venueSupplies(state).includes(id) ? counterNear(state, CITY, 'acheter') : null;
      if (!place && !shelf) return 'hors_de_portee';
      if (place?.fenceId && !isOpen(state, place.fenceId)) return 'verrouille';
      if (hasSupply(state, id) || (id === 'sac' && hasSupply(state, 'grand_sac'))) return 'inutile';
      const closed = shelf ? counterReason(state, shelf) : place && !isServiceOpen(state, place) ? 'pas_encore_disponible' : null;
      if (closed) return closed;
      return priceReason(state, money(supplyPrice(state, id)), supply.purse);
    }
    case 'set_laundering':
      if (!unlocks.includes('blanchiment')) return 'verrouille';
      if (!Number.isFinite(command.daily) || command.daily < 0) return 'inutile';
      if (isLaunderVenue(command.sourceId)) {
        // Arrêter : de partout, même banni.
        if (command.daily >= 1) return checkVenueLaundering(state, command.sourceId);
        return finance.launder[command.sourceId] ? null : 'introuvable';
      }
      // Gelé, on peut encore revenir sous la limite : c'est ce que le fisc attend.
      if (isFrozen(state, command.sourceId) && command.daily > launderLimit(state, command.sourceId)) return 'bien_gele';
      // Arrêter reste possible même si la source ne tourne plus.
      return launderLimit(state, command.sourceId) > 0 || (command.daily < 1 && finance.launder[command.sourceId]) ? null : 'introuvable';
    case 'hire_lawyer': {
      // Son cabinet a des horaires. Celui d'un procès se choisit par `open_trial` (`justice`), à toute heure.
      if (!unlocks.includes('avocat')) return 'verrouille';
      const office = at?.kind === 'avocat' ? at : serviceHere(state, 'avocat');
      if (!office) return 'hors_de_portee';
      if (finance.lawyerUntil > state.time.now) return 'inutile';
      return !isServiceOpen(state, office) ? 'pas_encore_disponible' : priceReason(state, money(lawyerPrice(state)), 'propre');
    }
    case 'move_cash': {
      if (state.phase !== 'planque') return 'mauvaise_phase';
      if (player.status.kind !== 'libre') return 'personnage_indisponible';
      const amount = Math.trunc(command.amount);
      if (!amount) return 'inutile';
      return Math.abs(amount) <= (amount > 0 ? finance.dirty : player.cash) ? null : 'argent_sale';
    }
  }
}

export function applyFinanceCommand(ctx: SimContext, command: FinanceCommand, at: ServiceDef | null = null): RejectReason | null {
  const { state } = ctx, { finance, player } = state;
  const reason = checkFinanceCommand(state, command, at);
  if (reason) return reason;
  switch (command.type) {
    case 'sell_goods':
      sell(ctx, command.fenceId, command.goodIds);
      return null;
    case 'buy_supply': {
      const gift = asGift(command.supplyId);
      if (gift) return buyGift(ctx, gift);
      const id = asSupply(command.supplyId);
      if (!id) return 'introuvable';
      const { purse } = PLAYER.supplies[id];
      if (!payFrom(ctx, money(supplyPrice(state, id)), purse, 'achat')) return 'trop_cher';
      giveSupply(ctx, id);
      return null;
    }
    case 'set_laundering': {
      const daily = Math.floor(command.daily);
      if (daily) finance.launder[command.sourceId] = { daily, done: finance.launder[command.sourceId]?.done ?? 0 };
      else delete finance.launder[command.sourceId];
      return null;
    }
    case 'hire_lawyer':
      if (!payFrom(ctx, money(lawyerPrice(state)), 'propre', 'achat', 'justice')) return 'trop_cher';
      finance.lawyerUntil = state.time.now + FINANCE.lawyer.duration;
      tellSuspicion(ctx);
      return null;
    case 'move_cash': {
      const amount = Math.trunc(command.amount);
      finance.dirty -= amount;
      player.cash += amount;
      ctx.emit({ type: 'dirty_changed', delta: 0, cause: 'transfert' });
      return null;
    }
  }
}
