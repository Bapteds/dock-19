/**
 * Contrôle direct du personnage : touches et boutons tenus -> `player_intent` à pied, `drive` en voiture.
 * Une touche tenue vient toujours d'un appui réel : perte de la fenêtre, Cmd ou Alt vident tout, un menu ou la pause la
 * mettent au repos. Les touches des ordres (`input.ts`) ne passent jamais par ici.
 */
import { driveSettings, type Frame, type ViewState } from '../app/api';
import { NO_DRIVE, driveChanged, driveOf, intentChanged, moveOf, withLane } from '../app/control';
import type { KeyAction } from '../app/keys';
import { distance, isActive, vehicleById } from '../core/query';
import { idleIntent, isDirect, mainOffer, playerAim, playerUnit, underThreat } from '../core/player';
import { checkCommand } from '../core/sim';
import type { Command, DriveInput, EntityId, GameState, MissionState, PlayerIntent, RejectReason, SquadOrderId, Unit, Vec2, WeaponSlot } from '../core/types';
import { goHome } from './city';
import { changeDriving } from './driving';
import { actionFor } from './keyboard';
import { isCrime, offers, type Offer } from './offers';
import { openBag } from './bag';
import { store } from './store';
import { REASONS } from './text';
import { lockOf } from './tower';
import { returnCar } from './dealers';
import { inTaxi, rideKey } from './taxi';
import { windowOffer } from './venues';

/** Le personnage, s'il est en ville. */
export function hero(state: GameState | null = store.api.getState()): Unit | null {
  return state?.phase === 'mission' && state.mission?.sortie?.player ? playerUnit(state) : null;
}
/** L'écran du contrôle direct : il reste sous un menu ou la carte, qui n'arrêtent le jeu que le temps de les lire. */
export const isDirectView = (s: GameState): boolean =>
  s.phase === 'mission' && s.mission?.sortie?.player === true && (!s.time.paused || store.autoPaused || s.player.status.kind === 'arrete');

/** « Repérés », ou « Repéré » quand il est seul. */
export const spotted = (m: MissionState, word = 'Repéré'): string => word + (hero() && m.units.filter((u) => u.faction === 'equipe').length < 2 ? '' : 's');

// --- Action proposée -------------------------------------------------------------------

let offer: { state: GameState; tick: number; rev: number; list: Offer[]; value: Offer | null } | null = null;
/** Choisie avec la touche « action suivante ». Oubliée dès qu'elle n'est plus proposée. */
let picked: string | null = null;
/** Là où il l'a choisie. */
let pickedAt: Vec2 = { x: 0, z: 0 };
/** Défendre une rue annoncée : sous « Agir » ou nulle part. Un autre choix ne la remplace que le temps de le faire, ou jusqu'à quelques mètres de là. */
const isDefence = (o: Offer): boolean => o.command?.type === 'defend_now';
const STEPS = 3;
/** Ce que la touche disait juste avant, et depuis quand elle dit autre chose. */
let before: { id: string | null; at: number } = { id: null, at: 0 };
/** Millisecondes pour lire un choix qui vient de changer. Un appui plus rapide visait le précédent. */
const REACTION = 350;
function look(state: GameState): NonNullable<typeof offer> | null {
  const unit = hero(state);
  if (!unit || !isActive(unit) || unit.vehicleId !== null) { picked = null; return (offer = null); }
  if (offer?.state === state && offer.tick === state.time.tick && offer.rev === store.rev) return offer;
  // Pressé, voler reste sous T : le choisir ne le met pas sous « Agir ».
  const list = offers(state, unit), chosen = list.find((i) => i.id === picked && !(isTheft(i) && isPressed(state)) && !(distance(unit.pos, pickedAt) > STEPS && list.some(isDefence)));
  if (!chosen) picked = null;
  const last = offer?.value?.id ?? null, value = chosen ?? mainOffer(list, last);
  if (value?.id !== last) before = { id: chosen ? null : last, at: performance.now() };
  return (offer = { state, tick: state.time.tick, rev: store.rev, list, value });
}
/** Ce que le joueur a voulu : ce qu'il lisait, si une voiture vient de passer sous son doigt. Tout autre choix prend la touche aussitôt. */
function meant(state: GameState): Offer | null {
  const found = look(state);
  if (!found) return null;
  const c = found.value?.command, car = c?.type === 'order' && c.order.type === 'monter';
  const read = car && performance.now() - before.at < REACTION ? found.list.find((o) => o.id === before.id && o.reason === null) : null;
  return read ?? found.value;
}
/** Ce que fera la touche « Agir » : exactement ce qui est affiché. null : rien, ou seulement ce qui se choisit d'abord. */
export const proposal = (state: GameState): Offer | null => look(state)?.value ?? null;
/** Les autres choix d'ici, dans l'ordre où « action suivante » les montre. */
export function others(state: GameState): Offer[] {
  const found = look(state);
  if (!found) return [];
  const at = found.value ? found.list.indexOf(found.value) : -1;
  return [...found.list.slice(at + 1), ...found.list.slice(0, Math.max(0, at))].filter((o) => !isDefence(o));
}
/** Ce que la touche « autre » annonce à l'écran : ni l'action déjà sous « Agir », ni un second objet pareil, ni une menace impossible. */
export function shownOthers(state: GameState): Offer[] {
  const p = proposal(state), said = new Set<string>();
  return others(state).filter((o) => {
    if (o.label === p?.label || said.has(o.label) || (p?.id.startsWith('prendre:') && o.id.startsWith('prendre:')) || (o.command?.type === 'demand' && o.reason !== null)) return false;
    said.add(o.label);
    return true;
  });
}

// --- Un délit d'un seul appui -------------------------------------------------------------

const isTheft = ({ command: c, label }: Offer): boolean => c?.type === 'take_display_car' || (c?.type === 'order' && c.order.type === 'monter' && label.startsWith('Voler'));
/** Recherché, ou en plein combat : pas le temps de choisir. */
export const isPressed = (state: GameState): boolean => state.police.level > 0 || underThreat(state);
/**
 * Le délit que la touche « autre » fait tout de suite. Seul sous elle : c'est lui. Pressé : la voiture la plus proche, quoi qu'il y ait d'autre.
 * S'il a déjà commencé à choisir, la touche continue de choisir.
 */
export function quickCrime(state: GameState): Offer | null {
  const theft = isPressed(state) && others(state).find((o) => isTheft(o) && o.reason === null);
  if (theft) return theft;
  const list = shownOthers(state), [only] = list;
  return only && list.length === 1 && picked === null && only.reason === null && isCrime(state, only) ? only : null;
}
/** Le délit écrit à côté de la touche en ce moment, et depuis quand : rien d'autre ne part d'un seul appui. */
let written: { id: string; at: number } | null = null, doneAt = -Infinity;
export function writeQuick(id: string | null): void { written = id === null ? null : { id, at: performance.now() }; }
/** Millisecondes à l'écran avant de compter, plus court quand il est pressé, et de repos après un délit : un second appui ne compte pas. */
const PRESSED = 120, REST = 1000;
/** Vrai si l'appui est pris. */
function rush(state: GameState, make: (o: Offer) => void): boolean {
  const now = performance.now();
  if (now - doneAt < REST) return true;
  const crime = quickCrime(state);
  if (!crime || written?.id !== crime.id || now - written.at < (isPressed(state) ? PRESSED : REACTION)) return false;
  doneAt = now;
  make(crime);
  return true;
}
function nextOffer(state: GameState): void {
  const next = others(state)[0];
  if (!next) return;
  picked = next.id;
  pickedAt = { ...hero(state)!.pos };
  offer = null;
  store.sound('clic');
  store.notify();
}

// --- Actions d'un appui ------------------------------------------------------------------

type Say = Partial<Record<RejectReason, string>>;
function refuse(text: string): void {
  store.sound('refus');
  store.toast(text, 'mauvais');
}
function attempt(state: GameState, command: Command, say: Say = {}): boolean {
  const reason = checkCommand(state, command);
  if (reason) refuse(say[reason] ?? REASONS[reason]);
  else store.dispatch(command);
  return reason === null;
}

const LEFT = 'Mouse0', RIGHT = 'Mouse2';
/** Millisecondes laissées à un ordre pour commencer, avant de rendre les touches tenues. */
const ORDER_DELAY = 300;

export function createDirect(signal: AbortSignal, pointer: { x: number; y: number; seen: boolean }, onSwitch: () => void) {
  const { api } = store;
  const { renderer, view, canvas, settings } = api;
  /** Tenus en ce moment, par leur code. Ceux de `muted` attendent d'être relâchés : un ordre est en cours. */
  const down = new Set<string>(), muted = new Set<string>();
  /** Pas de simulation de l'appui. Relâché avant la fin de ce pas, il compte quand même : un clic bref tire. */
  const since = new Map<string, number>(), late = new Set<string>();
  let sent: PlayerIntent | null = null;
  let wheel: { id: EntityId; input: DriveInput } | null = null;
  /** Façon « Direction » : elle recule. */
  let backing = false;
  let missionId = -1, vehicleId: EntityId | null = null;
  let control: ViewState['control'] = 'ordres';
  let order: { seen: boolean; at: number } | null = null;

  const tick = () => api.getState()?.time.tick ?? 0;
  const live = () => view.control === 'direct' && !store.local.modals.length && !store.local.mapOpen;
  const on = (code: string) => down.has(code) && !muted.has(code);
  const held = (action: KeyAction) => settings.keys[action].some(on);
  const axis = (plus: KeyAction, minus: KeyAction) => Number(held(plus)) - Number(held(minus));
  /** Une petite fiche est ouverte : la vue cesse de suivre la souris, sinon la ligne visée glisse sous le clic. Tirer ou viser la libère. */
  const reading = (): boolean => { const { lift, car, counter, taxi } = store.local; return (lift ?? car ?? counter ?? taxi) !== null && !on(LEFT) && !on(RIGHT); };
  const aim = (): Vec2 | null => (pointer.seen ? renderer.groundAt(pointer.x, pointer.y) : null);

  function intent(unit: Unit): PlayerIntent {
    if (!live() || !isActive(unit) || unit.vehicleId !== null) return idleIntent();
    return {
      move: moveOf(axis('droite', 'gauche'), axis('haut', 'bas'), renderer.cameraYaw()), aim: reading() && sent?.aim ? sent.aim : aim(),
      run: held('courir'), crouch: held('accroupi'), aiming: on(RIGHT), attack: on(LEFT),
    };
  }
  /** Envoie ce qui a changé. Appelé dès l'appui, puis à chaque image pour la visée et la caméra. */
  function push(): void {
    const state = api.getState(), unit = hero(state);
    if (!state || !unit) return;
    const next = intent(unit);
    if (intentChanged(sent ?? state.player.intent, next)) {
      const command = { type: 'player_intent', intent: next } as const;
      if (!checkCommand(state, command)) { api.dispatch(command); sent = next; }
    }
    steer(state, unit);
  }
  /** Le joueur conduit, quelle que soit sa place à bord. */
  function steer(state: GameState, unit: Unit): void {
    const id = unit.vehicleId;
    if (wheel && wheel.id !== id) { turn(state, wheel.id, NO_DRIVE); wheel = null; }
    const car = vehicleById(state, id);
    // Dans un taxi, c'est le chauffeur qui conduit.
    if (id !== null && inTaxi(state)) { wheel = null; backing = false; return; }
    if (id === null || !car || !live() || !isActive(unit)) {
      backing = false;
      if (id !== null) turn(state, id, NO_DRIVE);
      return;
    }
    const keys = { right: axis('droite', 'gauche'), up: axis('haut', 'bas'), brake: held('courir') };
    const next = driveOf(keys, driveSettings(settings).steering, car, renderer.cameraYaw(), backing);
    backing = next.backing;
    turn(state, id, next.input);
    // Tenue, elle klaxonne encore dès que le coup d'avant est fini.
    const horn = { type: 'horn', vehicleId: id } as const;
    if (held('klaxon') && !checkCommand(state, horn)) api.dispatch(horn);
  }
  function turn(state: GameState, id: EntityId, wanted: DriveInput): void {
    const input = withLane(wanted, settings);
    if (!driveChanged(wheel?.input ?? NO_DRIVE, input)) return;
    const command = { type: 'drive', vehicleId: id, input: { ...input } } as const;
    if (checkCommand(state, command)) return;
    api.dispatch(command);
    wheel = { id, input };
  }

  function press(code: string): void {
    late.delete(code);
    muted.delete(code);
    if (!down.has(code)) since.set(code, tick());
    down.add(code);
    push();
  }
  function release(code: string): void {
    if (!down.has(code)) return;
    if (live() && since.get(code) === tick()) { late.add(code); return; }
    drop(code);
    push();
  }
  function drop(code: string): void {
    down.delete(code);
    muted.delete(code);
    late.delete(code);
  }
  function clear(): void {
    down.clear();
    muted.clear();
    late.clear();
    push();
  }
  /** Bouger annule un ordre : les touches déjà tenues sont ignorées jusqu'à la fin de l'ordre, ou un nouvel appui. */
  function yieldToOrder(): void {
    for (const code of down) muted.add(code);
    order = { seen: false, at: performance.now() };
    push();
  }

  function heal(state: GameState, unit: Unit): void {
    const command: Command = { type: 'order', unitIds: [unit.id], order: { type: 'soigner', targetId: unit.id } };
    const kit = unit.accessory === 'trousse_soins' && unit.accessoryUses > 0;
    const hurt = unit.hp < unit.stats.maxHp || unit.wounds.jambe + unit.wounds.bras + unit.wounds.torse > 0;
    if (unit.vehicleId !== null) refuse('Descends d\'abord de voiture');
    else if (unit.bleeding > 0 || (hurt && kit)) { yieldToOrder(); attempt(state, command); }
    else refuse(hurt ? 'Il te faut une trousse de soins' : 'Tu n\'es pas blessé');
  }
  function act(state: GameState, unit: Unit): void {
    if (unit.vehicleId !== null) {
      if (rideKey(state, 'agir')) return;
      const back = returnCar(state);
      if (back) { attempt(state, back); return; }
      yieldToOrder();
      attempt(state, { type: 'order', unitIds: [unit.id], order: { type: 'descendre' } });
      return;
    }
    const { active, hall } = state.homes;
    if (lockOf(state)) { attempt(state, { type: 'lock_try' }); return; }
    if (active?.task?.unitId === unit.id || hall?.unitId === unit.id) { attempt(state, { type: 'stop_task' }); return; }
    const found = meant(state);
    if (found) make(state, found);
  }
  function make(state: GameState, found: Offer): void {
    if (found.reason) { refuse(found.note ?? REASONS[found.reason]); return; }
    store.sound('clic');
    // Fait : la défense de la rue reprend la touche.
    if (look(state)?.list.some(isDefence)) { picked = null; offer = null; }
    if (!found.command) { found.open?.(); return; }
    // Rentrer demande confirmation s'il y a un homme ou une action à perdre.
    if (found.command.type === 'extract') { goHome(state.mission!); return; }
    if (found.command.type === 'order') yieldToOrder();
    attempt(state, found.command);
  }
  function squad(state: GameState, unit: Unit, id: SquadOrderId): void {
    // Ceux qui gardent un autre étage n'ont plus de corps ici : l'ordre les atteint quand même.
    const upstairs = state.homes.trips?.some((o) => o.why === 'equipe' && isActive(o.unit));
    if (!upstairs && state.mission!.units.filter((u) => u.faction === 'equipe' && u !== unit && isActive(u)).length === 0) { refuse('Personne ne te suit'); return; }
    const target = id === 'attaquer' ? playerAim(state)?.target : null;
    const at = id === 'tenir' || id === 'attaquer' ? aim() ?? { ...unit.pos } : null;
    attempt(state, { type: 'squad_order', order: id, at, targetId: target && target.faction !== 'civil' ? target.id : null });
  }
  function run(action: KeyAction, state: GameState, unit: Unit): void {
    if (action === 'camera_gauche') { renderer.rotateCamera(-1); return; }
    if (action === 'camera_droite') { renderer.rotateCamera(1); return; }
    if (action === 'camera_voiture' || action === 'diriger' || action === 'reglage_voiture') {
      if (unit.vehicleId !== null) changeDriving(action);
      return;
    }
    if (!isActive(unit)) return;
    switch (action) {
      case 'agir': act(state, unit); break;
      case 'autre':
        // Au volant, une seule autre chose à faire : commander par la vitre.
        if (unit.vehicleId === null) { if (!rush(state, (o) => make(state, o))) nextOffer(state); }
        else if (rideKey(state, 'autre')) break;
        else { const w = windowOffer(state, unit); if (w?.reason) refuse(w.note ?? REASONS[w.reason]); else w?.open?.(); }
        break;
      case 'sac': openBag(); break;
      case 'masque': {
        const { outfit, masked } = state.player;
        attempt(state, { type: 'wear', outfit, masked: !masked }, { outil_manquant: 'Il te faut une cagoule : on en vend en boutique', en_vue: 'Pas maintenant : quelqu\'un te regarde' });
        break;
      }
      case 'rendre': attempt(state, { type: 'surrender' }, { inutile: 'Aucun policier à qui te rendre' }); break;
      case 'suivre': case 'tenir': case 'attaquer': case 'repli': squad(state, unit, action); break;
      case 'soin': heal(state, unit); break;
      case 'recharger': attempt(state, { type: 'player_reload' }, { inutile: 'Rien à recharger' }); break;
      case 'accessoire': {
        const at = aim();
        if (unit.accessory === 'bouclier') refuse('Ton bouclier te couvre déjà de face');
        else if (!unit.accessory) refuse('Tu n\'as pas d\'accessoire');
        else if (unit.accessoryUses <= 0) refuse('Tu n\'en as plus');
        else if (unit.accessory === 'trousse_soins') heal(state, unit);
        else if (at) attempt(state, { type: 'player_accessory', at });
        break;
      }
      case 'arme_1': case 'arme_2': case 'arme_3': case 'arme_4': {
        const slot = (Number(action.at(-1)) - 1) as WeaponSlot;
        if (slot !== state.player.slot) attempt(state, { type: 'player_weapon', slot });
        break;
      }
      default:
    }
  }

  const listen = { signal };
  // Événements `mouse` et non `pointer` : un second bouton pressé en même temps y a son propre appui.
  canvas.addEventListener('mousedown', (e) => {
    if (!live() || (e.button !== 0 && e.button !== 2)) return;
    Object.assign(pointer, { x: e.clientX, y: e.clientY, seen: true });
    press(e.button ? RIGHT : LEFT);
  }, listen);
  addEventListener('mouseup', (e) => release(e.button === 2 ? RIGHT : e.button === 0 ? LEFT : ''), listen);
  addEventListener('mousemove', (e) => {
    // Relâché hors de la fenêtre : aucun `mouseup` n'est venu.
    if (!(e.buttons & 1)) release(LEFT);
    if (!(e.buttons & 2)) release(RIGHT);
  }, listen);
  addEventListener('keyup', (e) => { if (e.key === 'Meta' || e.key === 'Alt') clear(); else release(e.code); }, listen);
  addEventListener('blur', clear, listen);
  document.addEventListener('visibilitychange', clear, listen);

  return {
    clear,
    /** Note la touche tenue, même en pause : on repart sans avoir à la relâcher. Faux : à ignorer, c'est un raccourci du système. */
    track(e: KeyboardEvent): boolean {
      // Sur Mac, une touche relâchée pendant que Cmd est tenu n'envoie rien.
      if (e.metaKey || e.altKey || e.key === 'Meta' || e.key === 'Alt') { clear(); return false; }
      if (!e.repeat || !down.has(e.code)) press(e.code);
      return true;
    },
    /** Rend l'action, pour celles que les deux modes partagent. */
    keydown(e: KeyboardEvent): KeyAction | null {
      const action = actionFor(e, hero()?.vehicleId != null);
      if (action || e.code.startsWith('Arrow') || e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      const state = api.getState(), unit = hero(state);
      if (action && !e.repeat && state && unit) run(action, state, unit);
      return e.repeat ? null : action;
    },
    frame({ state }: Frame, realDt: number): void {
      const unit = hero(state);
      if (view.control !== control) {
        control = view.control;
        view.selectedUnitIds = [];
        view.pendingOrder = null;
        view.selectionBox = null;
        onSwitch();
        canvas.style.cursor = 'default';
        if (control === 'direct') {
          (document.activeElement as HTMLElement | null)?.blur?.();
          view.hoveredUnitId = view.hoveredCell = view.hoveredVehicle = null;
          // Un ordre donné en pause s'exécute, même si une touche est restée tenue.
          if (unit?.order) yieldToOrder();
        }
        store.notify();
      }
      if (!unit) { sent = null; wheel = null; order = null; return; }
      if (state.mission!.id !== missionId) { missionId = state.mission!.id; sent = null; wheel = null; order = null; }
      if (unit.vehicleId !== vehicleId) { vehicleId = unit.vehicleId; order = null; muted.clear(); }
      if (order) {
        if (unit.order) order.seen = true;
        else if (order.seen || performance.now() - order.at > ORDER_DELAY) { order = null; muted.clear(); }
      }
      for (const code of [...late]) if (!live() || tick() > since.get(code)!) drop(code);
      push();
      view.followVehicleId = control === 'direct' ? unit.vehicleId : null;
      if (control !== 'direct') return;
      // À pied, la scène dessine le réticule. Sous un ordre ou à terre, elle ne dessine rien.
      canvas.style.cursor = isDirect(state, unit) ? 'none' : 'default';
      if (live() && down.has('Equal')) renderer.zoomCamera(8 * realDt);
      if (live() && down.has('Minus')) renderer.zoomCamera(-8 * realDt);
    },
  };
}
