/**
 * Téléphone, côté argent. Propriétaire : dev-economie. Seul fichier à écrire `state.phone.ledger`.
 * Rien d'ici ne tourne tant que `PHONE_OPEN` est faux. Règles : docs/GDD-TELEPHONE.md, partie 4.
 */
import { PHONE, PLAYER } from '../../data';
import { clockOf } from '../city/clock';
import { checkHeal, execHeal } from '../combat/aid';
import { PHONE_OPEN, distance, isActive, isAway, manById, noCost, unitById } from '../query';
import {
  PLAYER_ID, SUPPLY_IDS,
  type Cost, type EntityId, type EventOf, type GameState, type LedgerDay, type LedgerLine, type MarketOffer, type RejectReason, type SimContext,
  type Unit, type WeekStatement,
} from '../types';
import { CITY } from '../world/city';
import { checkFinanceCommand, payFrom, priceReason, supplyPrice } from './finance';
import { hardPrice } from './legacy';
import { fullRecovery } from './men';

// ---------------------------------------------------------------------------
// Relevé de la semaine
// ---------------------------------------------------------------------------

const DAYS = PHONE.ledgerDays ?? 7;

/**
 * Où va chaque mouvement. `business` : commerces, et rues tenues qui versent chaque minute. `coups` : récompenses des jalons, seul
 * argent propre gagné par un exploit. `justice` : avocats, amendes, procès, dossiers. `autre` : ce qui se donne de la main à la main,
 * pots-de-vin et vendeurs de rue (`economy.spend`), pressions et vengeances d'un contrat.
 */
const LINES: Record<EventOf<'resources_changed'>['cause'], LedgerLine> = {
  recolte: 'business', loyer: 'loyers', agence: 'loyers', blanchiment: 'blanchiment', mission: 'coups', jalon: 'coups', vente: 'ventes',
  achat: 'achats', renseignement: 'achats', demontage: 'achats', salaires: 'salaires', immobilier: 'biens', amende: 'justice', justice: 'justice',
  contrat: 'autre',
};
export function lineOf(state: GameState, cause: EventOf<'resources_changed'>['cause']): LedgerLine {
  // Au poste, le seul achat possible est l'avocat (`player/arrest.ts`).
  return cause === 'achat' && state.player.status.kind === 'arrete' ? 'justice' : LINES[cause];
}

const today = (state: GameState): number => clockOf(state.time.now).day;

/**
 * Pour `resources.ts` seulement, à chaque variation de `resources.money` : le relevé est juste par construction, commande en pause,
 * absence du joueur et sauvegarde entre deux pas comprises. L'argent sale ne passe jamais par là.
 */
export function book(state: GameState, amount: number, line: LedgerLine): void {
  if (!PHONE_OPEN || !amount) return;
  const { ledger } = state.phone, day = today(state);
  let entry = ledger[ledger.length - 1];
  if (entry?.day !== day) ledger.push(entry = { day, in: {}, out: {} });
  const side = amount > 0 ? entry.in : entry.out;
  side[line] = (side[line] ?? 0) + Math.abs(amount);
}

/** Un pas, en dernier dans `stepEconomy` : les jours sortis de la semaine s'effacent. Les mouvements, eux, sont notés par `book`. */
export function stepLedger({ state }: SimContext): void {
  const { ledger } = state.phone, first = today(state) - DAYS + 1;
  while (ledger.length && ledger[0].day < first) ledger.shift();
}

const sum = (side: LedgerDay['in']): number => Object.values(side).reduce((total, n) => total + n, 0);

/**
 * Banque : solde, un jour après l'autre du premier noté à aujourd'hui, total des entrées et des sorties. Un jour sans mouvement est là,
 * vide. Sommes exactes, non arrondies. Pure. null : téléphone fermé.
 */
export function weekStatement(state: GameState): WeekStatement | null {
  if (!PHONE_OPEN) return null;
  const last = today(state), noted = state.phone.ledger.filter((d) => d.day > last - DAYS), days: LedgerDay[] = [];
  for (let day = noted[0]?.day ?? last; day <= last; day++) {
    const entry = noted.find((d) => d.day === day);
    days.push({ day, in: { ...entry?.in }, out: { ...entry?.out } });
  }
  return {
    balance: state.resources.money, days,
    income: days.reduce((total, d) => total + sum(d.in), 0), expense: days.reduce((total, d) => total + sum(d.out), 0),
  };
}

// ---------------------------------------------------------------------------
// Marché noir
// ---------------------------------------------------------------------------

/**
 * Marché noir : outils, sacs et tenues pas encore à lui, au prix de `supplyPrice`, une offre par article. Seulement chez un comptoir
 * débloqué dont il a le numéro ; un comptoir ouvert et sans rendez-vous en cours passe devant. `reason` : le refus du comptoir, venu à lui.
 * `delay` : livraison, au plus tard. Aucune arme : le jeu n'en vend à aucun comptoir et n'a pas de prix pour elles. Pure.
 */
export function marketOffers(state: GameState): MarketOffer[] {
  if (!PHONE_OPEN) return [];
  const { contacts, deals } = state.phone;
  const known = contacts.flatMap(({ id, ref, hasNumber, gone }) => {
    const service = ref.type === 'service' && hasNumber && !gone ? CITY.services.find((s) => s.id === ref.serviceId) : undefined;
    return service ? [{ service, busy: deals.some((d) => d.contactId === id) }] : [];
  });
  const [, delay] = PHONE.deals.delay.livraison;
  return SUPPLY_IDS.flatMap((supplyId): MarketOffer[] => {
    const price = supplyPrice(state, supplyId);
    const offers = known.filter(({ service }) => service.kind === PLAYER.supplies[supplyId].where).flatMap(({ service, busy }) => {
      const reason = checkFinanceCommand(state, { type: 'buy_supply', supplyId }, service);
      // Déjà à lui, ou comptoir pas encore ouvert au joueur : rien à montrer, comme sur place.
      if (reason === 'inutile' || reason === 'verrouille') return [];
      return [{ supplyId, serviceId: service.id, price, delay, reason: reason ?? (busy ? 'rendezvous_en_cours' as const : null) }];
    });
    const best = offers.find((o) => o.reason === null) ?? offers[0];
    return best ? [best] : [];
  });
}

// ---------------------------------------------------------------------------
// Médecin
// ---------------------------------------------------------------------------

const CARE = { cost: PHONE.care?.cost ?? 250, timeMult: PHONE.care?.timeMult ?? 0.5 };

/** Prix d'une visite dans cette ville. Il ne pose pas de questions : l'argent sale convient. */
export function carePrice(state: GameState): number {
  return hardPrice(state, { ...noCost(), money: CARE.cost }).money;
}
const careCost = (state: GameState): Cost => ({ ...noCost(), money: carePrice(state) });

/** Le médecin, sa trousse à la main, à côté du blessé. Jamais ajouté à la mission : il ne sert qu'à `combat`, qui soigne. */
function doctorFor(patient: Unit): Unit {
  return { ...patient, id: -1, manId: null, accessory: 'trousse_soins', accessoryUses: 1, order: null, path: [], pos: { ...patient.pos }, memo: { act: null } };
}

/**
 * Le médecin peut-il soigner ? Pure. `manId` : un homme, ou `PLAYER_ID`.
 * En ville, blessé debout, près du joueur et au calme : il lui rend toute sa vie. Le personnage n'a pas d'autre blessure que celle-là :
 * à l'hôpital, il n'a plus son téléphone.
 * À la planque : il raccourcit une convalescence, une seule fois. Passé cette part du temps, elle finit seule : `inutile`.
 */
export function checkCare(state: GameState, manId: EntityId): RejectReason | null {
  if (!PHONE_OPEN) return 'verrouille';
  const man = manById(state, manId), { mission, player } = state;
  if (!man) return 'introuvable';
  if (isAway(state, manId)) return 'homme_indisponible';
  const unit = mission?.units.find((u) => u.manId === manId && u.life !== 'parti') ?? null;
  if (unit) {
    const boss = mission!.units.find((u) => u.manId === PLAYER_ID);
    if (player.status.kind !== 'libre' || !boss || !isActive(boss) || mission!.sortie?.civic) return 'personnage_indisponible';
    if (!isActive(unit)) return 'homme_indisponible';
    if (unit !== boss && distance(unit.pos, boss.pos) > PHONE.trips.nearRange) return 'hors_de_portee';
    if (unit.vehicleId !== null) return 'hors_de_portee';
    if (state.time.now < Number(unit.memo.dangerUntil ?? 0)) return 'pas_au_calme';
    const reason = checkHeal(doctorFor(unit), unit);
    if (reason) return reason;
  } else {
    if (manId === PLAYER_ID) return player.status.kind === 'libre' ? 'inutile' : 'personnage_indisponible';
    const left = man.injury ? man.injury.healsAt - state.time.now : 0;
    if (!man.injury || left <= fullRecovery(state, man.injury.severity) * CARE.timeMult) return 'inutile';
  }
  return priceReason(state, careCost(state), 'libre');
}

/** Il est passé : payer, puis soigner. Mêmes refus que `checkCare`. */
export function careFor(ctx: SimContext, manId: EntityId): RejectReason | null {
  const { state } = ctx, reason = checkCare(state, manId);
  if (reason) return reason;
  if (!payFrom(ctx, careCost(state), 'libre', 'achat')) return 'trop_cher';
  const unit = state.mission?.units.find((u) => u.manId === manId && u.life !== 'parti') ?? null;
  if (unit) { treat(ctx, unit); return null; }
  const { injury } = manById(state, manId)!, { now } = state.time;
  if (injury) injury.healsAt = now + (injury.healsAt - now) * CARE.timeMult;
  return null;
}

/** Autant de gestes de `combat` qu'il en faut : lui seul écrit la vie et les blessures d'une unité. Une seule annonce. */
function treat(ctx: SimContext, patient: Unit): void {
  const mission = ctx.state.mission!, before = patient.hp, quiet: SimContext = { ...ctx, emit: () => {} };
  for (let i = 0; i < 20; i++) {
    const doctor = doctorFor(patient);
    if (checkHeal(doctor, unitById(ctx.state, patient.id))) break;
    execHeal(quiet, mission, doctor, patient.id); // il commence
    doctor.actionLeft = 0;
    execHeal(quiet, mission, doctor, patient.id); // il a fini : son temps est celui du rendez-vous
  }
  ctx.emit({ type: 'unit_healed', unitId: patient.id, healerId: patient.id, pos: { ...patient.pos }, amount: patient.hp - before });
}
