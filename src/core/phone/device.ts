/**
 * L'appareil : sorti ou rangé, en main ou perdu. Écrit `state.phone`, sauf le répertoire (`contacts.ts`).
 * Vague 2 : sortir, ranger, allumer, batterie. Jetable, usure et écoute : vague 3.
 */
import { CLOCK, PHONE } from '../../data';
import { PHONE_OPEN, isActive } from '../query';
import { createRng, seedRng } from '../rng';
import { TICK_DT, type EventOf, type GameState, type PhoneDevice, type PhoneModel, type PhoneState, type RejectReason, type SimContext } from '../types';
import { announceMissed } from './messages';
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
 * Jeté ou saisi : numéro, conversations et photos partent avec lui, le répertoire reste. `saisi` : `crime.seizePhone` d'abord, puis
 * `phone_lost`. Appelé par `player/arrest.ts` à chaque arrestation, seulement si `PHONE_OPEN`. À écrire : dev-telephone, vague 3.
 */
export function losePhone(_ctx: SimContext, _model: PhoneModel, _cause: 'jete' | 'saisi'): void {}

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
/** Un pas : batterie, et charge à la planque ou en voiture. Usure et écoute (`crime.tapRisk`) : vague 3. */
export function stepDevice(ctx: SimContext): void {
  const { state } = ctx, { phone } = state, { battery: B } = PHONE;
  if (state.time.tick % DEVICE_STEPS !== 0 || !deviceOf(state)) return;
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
}
