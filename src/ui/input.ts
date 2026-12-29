/**
 * Souris et clavier. La souris n'est écoutée que sur le canvas : un clic sur un panneau n'arrive jamais ici.
 * Personnage en ville et jeu lancé : tout passe par `direct.ts`. Sinon, les ordres : ce fichier.
 */
import { BAG_TITLE } from './bag';
import { driveSettings, type Frame, type PickResult } from '../app/api';
import { NO_DRIVE, driveChanged, driveOf, withLane } from '../app/control';
import { PHONE_OPEN, V4_OPEN, toCell } from '../core/query';
import { openAffairs } from './affairs';
import { inPrison, openPrison } from './prison';
import { checkCommand } from '../core/sim';
import type { DriveInput, EntityId } from '../core/types';
import { aboard, carAt, carById, isOurs, ride } from './cars';
import { createDirect, hero } from './direct';
import { actionFor, learnKey, readLayout } from './keyboard';
import { ORDERS, intentAt, orderAt, recenter, select, selectAll, selectIndex, triggerOrder, type PendingId } from './orders';
import { placeAt, sendTo } from './places';
import { mapKey, mapKeyUp, mapOpening, setMap } from './map';
import { panels, store, type PanelId } from './store';
import { openPauseMenu } from './menu';
import { phoneKey } from './phone/act';
import { liftKey } from './tower';
import { carKey } from './dealers';
import { counterKey } from './venues';
import { taxiKey } from './taxi';

const NOTHING: PickResult = { unitId: null, containerId: null, ground: null };
const PAN_SPEED = 900; // pixels par seconde
const DRAG_MIN = 6;

export const pointer = { x: 0, y: 0, inside: false, pick: NOTHING };

/**
 * Début de mission : le second clic d'un double clic sur « Lancer » tomberait sur un ordre.
 * Tout clic est ignoré pendant 0,7 s, puis tant que la souris n'a pas bougé. Le clavier répond toujours.
 */
const GUARD_TIME = 700;
const last = { x: 0, y: 0, seen: false };
let guard: { until: number; x: number; y: number } | null = null;
export function guardClicks(): void {
  guard = { until: performance.now() + GUARD_TIME, ...last };
  document.documentElement.dataset.garde = '1';
}
function guarded(): boolean {
  if (guard && performance.now() > guard.until && Math.hypot(last.x - guard.x, last.y - guard.y) > DRAG_MIN) {
    guard = null;
    delete document.documentElement.dataset.garde;
  }
  return guard !== null;
}

/** Vrai tant qu'un conducteur est choisi : les touches de la caméra tiennent alors le volant. */
export let steering = false;

export function createInput(): { frame(frame: Frame | null, realDt: number): void; dispose(): void } {
  const { api } = store;
  const { canvas, renderer, view } = api;
  const abort = new AbortController();
  const on = { signal: abort.signal };
  const held = new Set<string>();
  let drag: { mode: 'camera' | 'cadre'; x: number; y: number; lastX: number; lastY: number; moved: boolean } | null = null;
  let moved = false;
  /** Dernières touches envoyées au volant, et à quelle voiture. */
  let wheel: { id: EntityId; input: DriveInput } | null = null;
  let backing = false;
  let lastPick = 0;
  /** Planque : un homme sous la souris, un clic ouvre sa fiche. */
  let overMan = false;

  readLayout();

  const direct = createDirect(abort.signal, last, () => { held.clear(); drag = null; pointer.pick = NOTHING; });
  const inGame = () => store.local.screen === 'jeu' && api.getState() !== null;
  const phase = () => api.getState()?.phase;
  const pickAt = (e: MouseEvent): PickResult => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.pick = renderer.pick(e.clientX, e.clientY);
    return pointer.pick;
  };

  /** `drive` part quand les touches changent, jamais à chaque image. Volant lâché : tout revient à zéro. */
  function steer(frame: Frame): void {
    const { state } = frame;
    const car = state.phase === 'mission' && state.mission?.sortie ? ride() : null;
    const id = car?.driver ? car.vehicle.id : null;
    const turn = (vehicleId: EntityId, input: DriveInput) => {
      const command = { type: 'drive', vehicleId, input } as const;
      if (!checkCommand(state, command)) api.dispatch(command);
    };
    if (wheel && wheel.id !== id) {
      if (wheel.input.throttle || wheel.input.steer || wheel.input.brake) turn(wheel.id, { ...NO_DRIVE });
      wheel = null;
      backing = false;
    }
    steering = id !== null;
    view.followVehicleId = id;
    if (id === null || !car) return;
    const dir = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
    const keys = {
      right: dir('ArrowRight', 'KeyD') - dir('ArrowLeft', 'KeyA'), up: dir('ArrowUp', 'KeyW') - dir('ArrowDown', 'KeyS'),
      brake: held.has('ShiftLeft') || held.has('ShiftRight'),
    };
    const next = driveOf(keys, driveSettings(api.settings).steering, car.vehicle, renderer.cameraYaw(), backing);
    const input = withLane(next.input, api.settings);
    backing = next.backing;
    if (!driveChanged(wheel?.input ?? NO_DRIVE, input)) return;
    turn(id, input);
    wheel = { id, input };
  }

  const first = { signal: abort.signal, capture: true };
  let eaten = false;
  addEventListener('pointermove', (e) => { last.x = e.clientX; last.y = e.clientY; last.seen = true; guarded(); }, first);
  addEventListener('pointerdown', (e) => {
    last.x = e.clientX;
    last.y = e.clientY;
    eaten = guarded() && phase() === 'mission';
  }, first);
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const) {
    addEventListener(type, (e) => {
      // `detail` 0 : bouton activé au clavier.
      if (!eaten || (type === 'click' && (e as MouseEvent).detail === 0)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, first);
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), on);
  canvas.addEventListener('pointerdown', (e) => {
    if (!inGame()) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (view.control === 'direct') return;
    const camera = e.button === 1 || (e.button === 0 && phase() !== 'mission');
    if (camera) e.preventDefault();
    if (e.button === 2) {
      if (phase() !== 'mission') return;
      if (view.pendingOrder) { view.pendingOrder = null; store.notify(); return; }
      const pick = pickAt(e);
      const intent = intentAt(pick);
      const place = !intent || intent === 'aller' ? placeAt(pick) : null;
      if (place) sendTo(place, e.shiftKey);
      else if (intent) orderAt(intent, pick, e.shiftKey || e.detail > 1);
      return;
    }
    if (!camera && view.pendingOrder) {
      if (orderAt(view.pendingOrder, pickAt(e), e.shiftKey)) {
        // Majuscule garde l'ordre en main pour enchaîner, sauf pour « aller » où elle fait courir.
        if (!e.shiftKey || view.pendingOrder === 'aller') view.pendingOrder = null;
      } else {
        store.sound('refus');
        store.toast(MISSED[view.pendingOrder], 'mauvais');
      }
      store.notify();
      return;
    }
    if (e.button > 1) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { mode: camera ? 'camera' : 'cadre', x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
  }, on);

  canvas.addEventListener('pointermove', (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.inside = true;
    moved = true;
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_MIN) return;
    drag.moved = true;
    if (drag.mode === 'camera') renderer.panCamera(drag.lastX - e.clientX, drag.lastY - e.clientY);
    else {
      view.selectionBox = {
        x: Math.min(drag.x, e.clientX), y: Math.min(drag.y, e.clientY),
        w: Math.abs(e.clientX - drag.x), h: Math.abs(e.clientY - drag.y),
      };
    }
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
  }, on);
  const release = (e: PointerEvent, cancelled: boolean) => {
    const done = drag;
    const box = view.selectionBox;
    drag = null;
    view.selectionBox = null;
    if (done && !done.moved && !cancelled && e.button === 0 && phase() === 'planque') {
      const manId = pickAt(e).unitId;
      if (manId !== null) { store.sound('ouvre'); store.set({ panel: 'hommes', prep: null, manId }); }
      return;
    }
    if (!done || done.mode === 'camera' || cancelled || phase() !== 'mission') return;
    if (done.moved && box) { select(renderer.pickBox(box.x, box.y, box.w, box.h), e.shiftKey); return; }
    const id = pickAt(e).unitId;
    const mine = api.getState()?.mission?.units.some((u) => u.id === id && u.faction === 'equipe');
    const m = api.getState()?.mission;
    const car = id === null ? carAt(pointer.pick)?.vehicle : null;
    const crew = m && car ? aboard(m, car).map((u) => u.id) : [];
    if (id !== null && mine) { store.sound('clic'); select([id], e.shiftKey); }
    else if (crew.length) { store.sound('clic'); select(crew, e.shiftKey); }
    else if (!e.shiftKey) select([]);
  };
  canvas.addEventListener('pointerup', (e) => release(e, false), on);
  canvas.addEventListener('pointercancel', (e) => release(e, true), on);
  canvas.addEventListener('dblclick', () => { if (phase() === 'mission' && pointer.pick.unitId !== null) selectAll(); }, on);
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; moved = true; }, on);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (inGame()) renderer.zoomCamera(-Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 80));
  }, { signal: abort.signal, passive: false });

  addEventListener('blur', () => held.clear(), on);
  addEventListener('keyup', (e) => { held.delete(e.code); mapKeyUp(e.code); }, on);
  addEventListener('keydown', (e) => {
    learnKey(e);
    if (!inGame()) return;
    // En premier : Échap range le téléphone avant toute autre fenêtre, et ses flèches ne font pas marcher le personnage.
    if (PHONE_OPEN && phase() !== 'bilan' && phoneKey(e)) { e.preventDefault(); return; }
    // La touche qui ouvre le sac le referme aussi, comme pour le téléphone et la carte.
    if (store.local.modals.at(-1)?.title === BAG_TITLE && actionFor(e) === 'sac' && !e.repeat) { store.closeModal(); return; }
    if (store.local.modals.length || phase() === 'bilan') return;
    const focus = document.activeElement;
    if (focus instanceof HTMLInputElement) return;
    const outing = hero() !== null;
    // Avant les armes et la marche : chiffres et flèches choisissent l'étage, la voiture ou le plat.
    if (outing && !store.local.mapOpen && (liftKey(e) || carKey(e) || counterKey(e) || taxiKey(e))) { e.preventDefault(); return; }
    if (outing && !direct.track(e)) return;
    // La grande carte ouverte a ses touches : rien ne bouge dessous.
    if (store.local.mapOpen && !e.ctrlKey && !e.metaKey && !e.altKey && mapKey(e)) return;
    if (actionFor(e) === 'mini_carte' && !e.repeat && !(e.ctrlKey || e.metaKey || e.altKey)) { toggleMini(); return; }
    if (V4_OPEN && phase() === 'mission' && !store.local.mapOpen && actionFor(e) === 'affaires' && !e.repeat && !(e.ctrlKey || e.metaKey || e.altKey)) { if (inPrison(api.getState()!)) openPrison(); else openAffairs(); return; }
    if (outing && view.control === 'direct' && !store.local.mapOpen) {
      const action = direct.keydown(e);
      if (action === 'pause') togglePause();
      else if (action === 'carte') toggleMap();
      else if (e.code === 'Escape' && !e.repeat) openPauseMenu();
      return;
    }
    const fighting = phase() === 'mission';
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      if (fighting) selectAll();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Les flèches ne font pas défiler un panneau pendant qu'on conduit.
    if (steering && e.code.startsWith('Arrow')) e.preventDefault();
    held.add(e.code);
    if (e.repeat) return;
    const action = actionFor(e);
    // Hors de la ville, Tab passe d'un bouton à l'autre.
    const map = action === 'carte' && (e.code !== 'Tab' || outing);
    if (action === 'pause') {
      // Au clavier, Espace active le bouton visé ; sinon il commande toujours la pause.
      if (focus instanceof HTMLButtonElement && focus.matches(':focus-visible')) return;
      e.preventDefault();
      togglePause();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (focus instanceof HTMLButtonElement && focus.matches(':focus-visible')) return;
      e.preventDefault();
      // Le bouton qui porte la touche « Entrée » à l'écran.
      const target = fighting ? '.sur-place .bouton' : store.local.prep ? (store.local.prep.kind === 'sortie' ? '.panneau-pied .bouton' : '') : store.local.mapOpen ? '' : '.sortir';
      if (target) document.querySelector<HTMLElement>(target)?.click();
    } else if (e.code === 'Escape') {
      if (store.local.mapOpen) toggleMap();
      else if (view.pendingOrder) { view.pendingOrder = null; store.notify(); }
      else if (store.local.prep) store.set({ prep: null });
      else if (store.local.panel && !fighting) store.set({ panel: null });
      else openPauseMenu();
    } else if (map) { e.preventDefault(); toggleMap(); }
    else if (e.code === 'KeyQ') renderer.rotateCamera(-1);
    else if (e.code === 'KeyE') renderer.rotateCamera(1);
    else if (/^(Digit|Numpad)\d$/.test(e.code)) {
      const n = Number(e.code.at(-1));
      if (!fighting) { const id = panels()[n - 1]; if (id) togglePanel(id); }
      else if (n === 0) selectAll();
      else selectIndex(n - 1, e.shiftKey);
    } else if (fighting && e.code === 'KeyL') recenter();
    else if (fighting) {
      const def = ORDERS.find((o) => o.code === e.code);
      if (def) triggerOrder(def);
    } else if (e.code === 'KeyR') store.dispatch({ type: 'collect', businessId: null });
  }, on);

  return {
    frame(frame, realDt) {
      if (!frame) { held.clear(); return; }
      direct.frame(frame, realDt);
      if (view.control === 'direct') return;
      if (hero(frame.state)) steering = false; else steer(frame);
      const step = steering ? 0 : PAN_SPEED * realDt;
      const dir = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
      const dx = dir('ArrowRight', 'KeyD') - dir('ArrowLeft', 'KeyA');
      const dy = dir('ArrowDown', 'KeyS') - dir('ArrowUp', 'KeyW');
      if (step && (dx || dy)) renderer.panCamera(dx * step, dy * step);
      if (held.has('Equal') || held.has('NumpadAdd')) renderer.zoomCamera(8 * realDt);
      if (held.has('Minus') || held.has('NumpadSubtract')) renderer.zoomCamera(-8 * realDt);

      const now = performance.now();
      if (frame.state.phase !== 'mission') {
        if (view.hoveredUnitId !== null || view.hoveredCell) { view.hoveredUnitId = null; view.hoveredCell = null; }
        pointer.pick = NOTHING;
        if (moved || now - lastPick >= 100) {
          moved = false;
          lastPick = now;
          overMan = frame.state.phase === 'planque' && pointer.inside && !drag && renderer.pick(pointer.x, pointer.y).unitId !== null;
        }
        canvas.style.cursor = drag?.moved ? 'grabbing' : overMan ? 'pointer' : 'grab';
        return;
      }
      // Les unités bougent sous une souris immobile : on vérifie aussi 10 fois par seconde.
      if (!moved && now - lastPick < 100) return;
      moved = false;
      lastPick = now;
      pointer.pick = pointer.inside && !view.selectionBox ? renderer.pick(pointer.x, pointer.y) : NOTHING;
      const { unitId, ground, vehicle = null } = pointer.pick;
      const cell = ground ? toCell(ground) : null;
      const change = view.hoveredUnitId !== unitId || view.hoveredCell?.cx !== cell?.cx || view.hoveredCell?.cz !== cell?.cz;
      const car = intentAt(pointer.pick) === 'monter' || view.pendingOrder === 'monter' ? vehicle : null;
      // Le liseré ne montre qu'une voiture que l'on peut prendre, ou une des nôtres.
      const known = carById(frame.state, vehicle)?.vehicle ?? null;
      const outline = car ?? (known && frame.state.mission && isOurs(frame.state.mission, known) ? vehicle : null);
      if (!change && (view.hoveredVehicle ?? null) === outline) return;
      view.hoveredVehicle = outline;
      view.hoveredUnitId = unitId;
      view.hoveredCell = cell;
      const intent = intentAt(pointer.pick);
      canvas.style.cursor = view.pendingOrder || intent === 'tirer' ? 'crosshair' : (intent && intent !== 'aller') || placeAt(pointer.pick) ? 'pointer' : 'default';
      store.notify();
    },
    dispose() { abort.abort(); },
  };
}

const MISSED: Record<PendingId, string> = {
  aller: 'Vise le sol', couvrir: 'Vise le sol, près d\'un abri', tirer: 'Vise un ennemi visible',
  supprimer: 'Vise le sol ou un ennemi', lancer: 'Vise le sol ou un ennemi', soigner: 'Vise un de tes hommes',
  porter: 'Vise un homme à terre', ramasser: 'Vise une caisse, un coffre ou un corps', monter: 'Vise une voiture arrêtée',
};

export function toggleMap(): void {
  const open = !store.local.mapOpen;
  if (open) mapOpening();
  store.sound(open ? 'ouvre' : 'ferme');
  store.set({ mapOpen: open });
  // En ville, le jeu attend, sauf réglage contraire. À la planque, rien ne presse : le temps continue.
  if (open && store.api.getState()?.phase === 'mission' && store.api.settings.map.pause) store.holdPause(); else store.dropPause();
}
export function toggleMini(): void {
  const { hidden } = store.api.settings.map;
  store.sound(hidden ? 'ouvre' : 'ferme');
  setMap({ hidden: !hidden });
}
export function togglePause(): void {
  const state = store.api.getState();
  if (!state || state.phase === 'bilan') return;
  if (store.local.mapOpen && state.phase === 'mission') { toggleMap(); return; }
  store.sound(state.time.paused ? 'ferme' : 'ouvre');
  store.dispatch({ type: 'set_paused', paused: !state.time.paused });
}
export function togglePanel(id: PanelId): void {
  const open = store.local.panel === id;
  store.sound(open ? 'ferme' : 'ouvre');
  store.set({ panel: open ? null : id, prep: null, manId: null, itemId: null, propertyId: null, caseId: null, contractId: null });
}
