/**
 * L'appareil : sorti ou rangé, en main ou perdu. Écrit `state.phone`, sauf le répertoire (`contacts.ts`).
 * Le numéro s'use aux affaires louches ; usé, la police finit par l'écouter (`crime.tapRisk`). Jeter l'appareil, c'est repartir à zéro.
 */
import { CLOCK, PHONE } from '../../data';
import { overhear, seizePhone, tapRisk } from '../crime';
import { payFrom, priceReason, venuePhoneReason } from '../economy';
import { isServiceOpen } from '../player/services';
import { PHONE_OPEN, distance, isActive, noCost } from '../query';
import { createRng, seedRng } from '../rng';
import { TICK_DT, type AppId, type Cost, type EventOf, type GameState, type PhoneDevice, type LineSign, type PhoneModel, type PhoneState, type RejectReason, type ServiceDef, type SimContext } from '../types';
import { getMap } from '../world';
import { hangUp } from './calls';
import { cancelStreetDeals } from './deals';
import { announceMissed, warnLine } from './messages';
import { leaveIncidents } from './incidents';
import { bossOf } from './people';
import { seizeVictims } from './victim';
import { deviceOf, handsBusy, isPhoneOut, networkOf } from './read';

/** Numéro inventé. Même graine, même numéro : aucun tirage dans la partie. `rank` : combien d'appareils avant lui. */
export function numberFor(seed: number, rank: number): string {
  const own = seedRng(seed + 7919 * (rank + 1));
  return `555-${String(createRng(() => own).int(0, 9999)).padStart(4, '0')}`;
}
/** Un appareil neuf. `rank` : `phone.memo.numeros`. */
export function newDevice(seed: number, model: PhoneModel, rank: number, now: number): PhoneDevice {
  return {
    model, number: numberFor(seed, rank), callsLeft: model === 'jetable' ? PHONE.burner.calls : null,
    wear: 0, watch: 'libre', watchedSince: null, signs: [], boughtAt: now,
  };
}
/** Neuf, rangé, allumé, chargé, sans contact. Ni `newId`, ni `ctx.rng`. Les contacts : `seedContacts`. */
export function newPhone(seed: number, now = 0): PhoneState {
  return {
    out: false, on: true, battery: 100, settings: { silent: false, ringtone: 0, wallpaper: 0, shell: 0, battery: true },
    main: newDevice(seed, 'normal', 0, now), burner: null, inUse: 'normal',
    contacts: [], friends: [], messages: {}, photos: [], call: null, callbacks: [], log: [], trips: [], deals: [], incidents: [],
    incidentsSeen: {}, pacts: [], victims: [], unlocked: [], ledger: [], guide: 0, hints: [],
    nextLifeAt: now + PHONE.messages.first, nextIncidentAt: now + PHONE.incidents.first, memo: { numeros: 1 },
  };
}

/** Sortir ou ranger. Un appareil éteint ou vide se sort : c'est là qu'on le rallume. */
export function checkOut(state: GameState, out: boolean): RejectReason | null {
  if (state.phone.out === out) return 'inutile';
  if (!out) return null;
  if (!deviceOf(state)) return 'telephone_absent';
  const { player, mission } = state;
  if (player.status.kind !== 'libre' || player.memo.rendu === true) return 'personnage_indisponible';
  if (mission?.sortie?.civic) return 'telephone_absent';
  const unit = mission?.units.find((u) => u.manId === player.man.id);
  if (unit && !isActive(unit)) return 'personnage_indisponible';
  return handsBusy(state) ? 'mains_prises' : null;
}
export function setOut(ctx: SimContext, out: boolean, cause: EventOf<'phone_moved'>['cause']): void {
  const { phone } = ctx.state;
  if (phone.out === out) return;
  phone.out = out;
  // Le jetable ne reste pas en main : rangé, c'est le sien qui sonne dans la poche.
  if (!out && phone.main && phone.inUse === 'jetable') phone.inUse = 'normal';
  // Rangé pendant qu'il sonnait : cet appel se tait, pour le joueur comme pour les habitants. Il finira manqué.
  const { call } = phone;
  if (!out && call?.stage === 'sonne' && call.direction === 'entrant') phone.memo.tu = call.id;
  ctx.emit({ type: 'phone_moved', out, cause });
}
/** Il se range tout seul : coup reçu, mains prises, arrestation, chute, lieu public, fin de sortie. */
export function stepOut(ctx: SimContext): void {
  const { state } = ctx;
  if (!isPhoneOut(state)) return;
  const { player, mission } = state, unit = mission?.units.find((u) => u.manId === player.man.id);
  if (unit && ctx.events.some((e) => e.type === 'unit_hit' && e.unitId === unit.id)) setOut(ctx, false, 'coup');
  else if (player.status.kind !== 'libre' || player.memo.rendu === true || mission?.sortie?.civic) setOut(ctx, false, 'arret');
  else if (unit && !isActive(unit)) setOut(ctx, false, 'coup');
  else if (handsBusy(state) || unit?.order?.type === 'tirer' || unit?.order?.type === 'supprimer' || unit?.order?.type === 'lancer') setOut(ctx, false, 'ordre');
}
/** Ce qui se fait appareil en main et allumé : appeler, écrire, photographier. */
export function checkLine(state: GameState): RejectReason | null {
  const { phone } = state;
  if (!deviceOf(state)) return 'telephone_absent';
  if (!phone.on) return 'telephone_eteint';
  if (phone.battery <= 0 && phone.settings.battery) return 'batterie_vide';
  return networkOf(state) > 0 ? null : 'pas_de_reseau';
}

/**
 * Jeté ou saisi : numéro, conversations et photos partent avec lui, le répertoire reste. Saisi, ce qui n'a pas été effacé devient un
 * indice. Appelé par `player/arrest.ts` à chaque arrestation, seulement si `PHONE_OPEN`.
 */
export function losePhone(ctx: SimContext, model: PhoneModel, cause: 'jete' | 'saisi'): void {
  const { phone } = ctx.state;
  if (cause === 'saisi') seizeVictims(ctx);
  if (!(model === 'jetable' ? phone.burner : phone.main)) return;
  if (phone.call?.model === model) hangUp(ctx);
  let compromising = 0;
  if (model === 'jetable') phone.burner = null;
  else {
    // Conversations et photos sont sur le sien. Le jetable n'enregistre rien.
    if (cause === 'saisi') {
      const messages = Object.values(phone.messages).flat().filter((m) => m.compromising);
      compromising = seizePhone(ctx, messages, phone.photos.filter((p) => p.compromising));
    }
    phone.main = null;
    phone.messages = {};
    phone.photos = [];
    phone.log = [];
    for (const key in phone.memo) if (key.startsWith('suite:')) delete phone.memo[key];
  }
  if (phone.inUse === model) phone.inUse = model === 'normal' ? 'jetable' : 'normal';
  if (!deviceOf(ctx.state)) { phone.inUse = 'normal'; setOut(ctx, false, cause === 'jete' ? 'joueur' : 'arret'); }
  ctx.emit({ type: 'phone_lost', model, cause, compromising });
}

// --- Acheter, changer d'appareil -------------------------------------------------------------------

export const priceOf = (what: PhoneModel | 'radio'): Cost => ({ ...noCost(), money: PHONE.price[what] });
/** La boutique devant laquelle il se tient, ouverte ou non. Pure. */
export function shopHere(state: GameState): ServiceDef | null {
  const boss = bossOf(state);
  return (boss && getMap().services.find((s) => s.kind === 'boutique' && distance(s.pos, boss.pos) <= PHONE.shopRange)) ?? null;
}
/** À la planque, devant une boutique ouverte, ou au comptoir d'un lieu qui vend des téléphones. */
export function checkBuy(state: GameState, model: PhoneModel): RejectReason | null {
  if (model === 'jetable' ? phoneHas(state, 'jetable') : phoneHas(state, 'normal')) return 'inutile';
  if (state.phase !== 'planque') {
    const shop = shopHere(state);
    // Le comptoir d'électronique d'un lieu ne vend que des jetables.
    const why = shop ? (isServiceOpen(state, shop) ? null : 'pas_encore_disponible') : model === 'jetable' ? venuePhoneReason(state) : 'hors_de_portee';
    if (why) return why;
  }
  return priceReason(state, priceOf(model), 'libre');
}
const phoneHas = ({ phone }: GameState, model: PhoneModel): boolean => (model === 'jetable' ? phone.burner : phone.main) !== null;
export function buyDevice(ctx: SimContext, model: PhoneModel): RejectReason | null {
  const { state } = ctx, { phone } = state;
  if (!payFrom(ctx, priceOf(model), 'libre', 'achat')) return 'trop_cher';
  const rank = Number(phone.memo.numeros ?? 1), had = deviceOf(state) !== null;
  phone.memo.numeros = rank + 1;
  const device = newDevice(state.seed, model, rank, state.time.now);
  if (model === 'jetable') phone.burner = device; else phone.main = device;
  if (!had) { phone.inUse = model; phone.on = true; phone.battery = 100; }
  ctx.emit({ type: 'phone_bought', model, price: PHONE.price[model] });
  return null;
}
export function checkUse(state: GameState, model: PhoneModel): RejectReason | null {
  if (!phoneHas(state, model)) return 'telephone_absent';
  return state.phone.call ? 'ligne_occupee' : state.phone.inUse === model ? 'inutile' : null;
}
export function checkUnlock(state: GameState, app: AppId): RejectReason | null {
  if (app !== 'radio') return 'introuvable';
  return state.phone.unlocked.includes(app) ? 'inutile' : checkLine(state) ?? priceReason(state, priceOf('radio'), 'libre');
}
export function unlockApp(ctx: SimContext, app: AppId): RejectReason | null {
  if (!payFrom(ctx, priceOf('radio'), 'libre', 'achat')) return 'trop_cher';
  ctx.state.phone.unlocked.push(app);
  ctx.emit({ type: 'phone_unlocked', app });
  return null;
}

// --- Usure et écoute -------------------------------------------------------------------------------

const L = PHONE.line;
/** Une affaire louche vient de se dire. Ligne écoutée : la police l'entend. */
export function wearLine(ctx: SimContext, what: 'appel' | 'message' | 'marche', contactId: string): void {
  const device = deviceOf(ctx.state);
  if (!device) return;
  device.wear = Math.min(100, device.wear + L.wear[({ appel: 'call', message: 'message', marche: 'deal' } as const)[what]]);
  if (device.watch === 'ecoute') overhear(ctx, what, contactId);
}
/** Un signe de plus, montré une fois : l'interface et un contact le disent. */
function sign(ctx: SimContext, device: PhoneDevice, what: LineSign): void {
  if (device.signs.includes(what)) return;
  device.signs.push(what);
  ctx.emit({ type: 'phone_line_watched', model: device.model, watch: device.watch, sign: what });
}
/** Une fois par `checkEvery` : usé, il attire l'oreille ; tranquille, on l'oublie. */
function stepLine(ctx: SimContext, device: PhoneDevice): void {
  const { state } = ctx, { now } = state.time, risk = device.wear >= L.doubtAt ? tapRisk(state) : 0;
  if (device.watch === 'libre' && risk > 0 && ctx.rng.chance(risk)) {
    device.watch = 'douteux';
    device.watchedSince = now;
    sign(ctx, device, 'gresillement');
  } else if (device.watch === 'douteux') {
    if (device.wear < L.doubtAt * L.calmShare) { device.watch = 'libre'; device.watchedSince = null; device.signs = []; ctx.emit({ type: 'phone_line_watched', model: device.model, watch: 'libre', sign: null }); }
    else if (device.wear >= L.tapAt && risk > 0 && ctx.rng.chance(risk)) {
      device.watch = 'ecoute';
      device.watchedSince = now;
      sign(ctx, device, 'voiture_garee');
    }
  } else if (device.watch === 'ecoute' && !device.signs.includes('avertissement') && now - (device.watchedSince ?? now) >= L.warnAfter && warnLine(ctx)) sign(ctx, device, 'avertissement');
}

/** Allumer ou éteindre. Éteint, rien n'arrive ; au rallumage, ce qui attendait se signale. */
export function setPower(ctx: SimContext, on: boolean, cause: EventOf<'phone_power_changed'>['cause']): void {
  const { phone } = ctx.state;
  if (phone.on === on) return;
  phone.on = on;
  if (on) delete phone.memo.vide;
  ctx.emit({ type: 'phone_power_changed', on, cause });
  if (on) announceMissed(ctx);
}
const DEVICE_STEPS = 20;
/** Un pas : usure et écoute, batterie, et charge à la planque ou en voiture. */
export function stepDevice(ctx: SimContext): void {
  const { state } = ctx, { phone } = state, { battery: B } = PHONE;
  if (state.time.tick % DEVICE_STEPS !== 0) return;
  for (const device of [phone.main, phone.burner]) if (device) device.wear = Math.max(0, device.wear - (L.wear.decayPerMinute * DEVICE_STEPS * TICK_DT) / 60);
  if (!deviceOf(state)) return;
  if (state.time.tick % (L.checkEvery / TICK_DT) === 0) stepLine(ctx, deviceOf(state)!);
  if (!phone.settings.battery) { phone.battery = 100; delete phone.memo.faible; return; }
  const seconds = DEVICE_STEPS * TICK_DT, boss = state.mission?.units.find((u) => u.manId === state.player.man.id);
  const charging = state.phase === 'planque' || (boss?.vehicleId ?? null) !== null;
  if (charging) {
    phone.battery = Math.min(100, phone.battery + (B.chargePerMinute * seconds) / 60);
    // Vidé, il se rallume dès qu'il a repris un peu.
    if (!phone.on && phone.memo.vide === true && phone.battery > B.wakeAt) setPower(ctx, true, 'batterie');
    if (phone.battery >= 100 && phone.memo.faible === true) { delete phone.memo.faible; ctx.emit({ type: 'phone_battery', level: 'pleine' }); }
    return;
  }
  if (!phone.on) return;
  phone.battery = Math.max(0, phone.battery - (100 * seconds * (phone.out ? B.outMult : 1)) / (CLOCK.dayLength * B.dayShare));
  if (phone.battery < B.low && phone.memo.faible !== true) { phone.memo.faible = true; ctx.emit({ type: 'phone_battery', level: 'faible' }); }
  if (phone.battery <= 0) { phone.memo.vide = true; setPower(ctx, false, 'batterie'); }
}

/** Fin de sortie, avant le retour à la planque : rangé, et plus rien en route dans la rue. Pour `player.settlePlayer`. */
export function settlePhone(ctx: SimContext): void {
  if (!PHONE_OPEN) return;
  setOut(ctx, false, 'fin');
  // Sans son : la scène de fin a déjà les siens.
  ctx.state.phone.call = null;
  ctx.state.phone.trips = [];
  cancelStreetDeals(ctx);
  leaveIncidents(ctx);
}
