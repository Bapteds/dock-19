/** Sélection et ordres : traduit les gestes du joueur en `Command`. */
import type { PickResult, ViewState } from '../app/api';
import { isActive, unitById } from '../core/query';
import type { EntityId, MissionState, Order, Unit } from '../core/types';
import { GEAR, WEAPONS } from '../data';
import { carAt, goHome, moveTo, freeSeats, nearestCar, ride, riding, shooters, whyNotBoard } from './cars';
import { hero } from './direct';
import type { IconId } from './icons';
import { store } from './store';
import { itemData } from './text';

export type PendingId = NonNullable<ViewState['pendingOrder']>;

const mission = (): MissionState | null => store.api.getState()?.mission ?? null;
/** Dans l'ordre des touches 1 à 9. Garde les absents pour que les numéros ne bougent pas. */
export const team = (m: MissionState | null = mission()): Unit[] => m?.units.filter((u) => u.faction === 'equipe') ?? [];
export const activeTeam = (): Unit[] => team().filter(isActive);
/** Avec le personnage en ville, personne de choisi veut dire lui. */
export const selected = (): Unit[] => {
  const list = activeTeam().filter((u) => store.api.view.selectedUnitIds.includes(u.id));
  const me = list.length ? null : hero();
  return me && isActive(me) ? [me] : list;
};

export function select(ids: EntityId[], add = false): void {
  const { view } = store.api;
  const now = view.selectedUnitIds;
  if (add) {
    const all = ids.every((id) => now.includes(id));
    view.selectedUnitIds = all ? now.filter((id) => !ids.includes(id)) : [...new Set([...now, ...ids])];
  } else view.selectedUnitIds = ids;
  if (!view.selectedUnitIds.length) view.pendingOrder = null;
  store.notify();
}
export const selectAll = (): void => select(activeTeam().map((u) => u.id));
let lastIndex = { index: -1, at: 0 };
/** Deux fois la même touche : la caméra va sur l'homme. */
export function selectIndex(index: number, add: boolean): void {
  const unit = team()[index];
  if (!unit || unit.life === 'mort' || unit.life === 'parti') return;
  const now = performance.now();
  if (lastIndex.index === index && now - lastIndex.at < 400) store.api.renderer.focusOn(unit.pos);
  lastIndex = { index, at: now };
  select([unit.id], add);
}

/** Ramène la vue sur l'équipe, et la vue la suit de nouveau. */
export function recenter(): void {
  const unit = selected()[0] ?? activeTeam()[0];
  if (unit) store.api.renderer.focusOn(unit.pos);
}

/** `combat` répartit les cases et choisit l'homme pour les ordres à un seul exécutant. */
export const send = (units: Unit[], order: Order): void => {
  if (units.length) store.dispatch({ type: 'order', unitIds: units.map((u) => u.id), order });
};
export const isPanicked = (u: Unit): boolean => u.memo.panic === true;
const isGun = (u: Unit): boolean => !WEAPONS[u.weapon.id].melee;
/** Molotov ou fumigène. */
export const canThrow = (u: Unit): boolean => u.accessory !== null && GEAR.accessories[u.accessory].throwRange > 0 && u.accessoryUses > 0;
const hasKit = (u: Unit): boolean => u.accessory === 'trousse_soins' && u.accessoryUses > 0;
const isHurt = (u: Unit): boolean => u.hp < u.stats.maxHp || u.wounds.jambe + u.wounds.bras + u.wounds.torse > 0;
/** Sans trousse, on peut seulement stabiliser un homme à terre ou panser un saignement. */
function canHeal(units: Unit[], target: Unit): boolean {
  if (target.faction !== 'equipe' || target.carriedBy !== null || (target.life !== 'actif' && target.life !== 'a_terre')) return false;
  if (target.bleeding > 0 || (target.life === 'a_terre' && !target.stabilized)) return units.length > 0;
  return (target.life === 'a_terre' || isHurt(target)) && units.some(hasKit);
}

/** Ce que ferait un clic droit ici : sert au clic et à l'infobulle. */
export type Intent = 'monter' | 'tirer' | 'soigner' | 'porter' | 'ramasser' | 'aller' | null;
export function intentAt(pick: PickResult): Intent {
  const state = store.api.getState();
  if (!state?.mission || !selected().length) return null;
  const unit = unitById(state, pick.unitId);
  if (unit && unit.visible) {
    if ((unit.faction === 'gang' || unit.faction === 'police') && isActive(unit)) return 'tirer';
    if (unit.faction === 'equipe') {
      if (canHeal(selected(), unit)) return 'soigner';
      if (unit.life === 'a_terre' && unit.carriedBy === null) return 'porter';
    }
  }
  const box = state.mission.containers.find((c) => c.id === pick.containerId);
  if (box && !box.opened) return 'ramasser';
  const car = carAt(pick);
  // Déjà à bord : un clic sur sa propre voiture ne fait rien d'autre que conduire.
  if (car && !riding(selected()) && !whyNotBoard(state.mission, car)) return 'monter';
  return pick.ground ? 'aller' : null;
}

/** Applique un ordre à l'endroit visé. Rend faux si la cible ne convient pas. */
export function orderAt(kind: PendingId, pick: PickResult, run = false): boolean {
  const state = store.api.getState();
  const units = selected();
  if (!state?.mission || !units.length) return false;
  const target = unitById(state, pick.unitId);
  const point = pick.ground ?? target?.pos ?? null;
  switch (kind) {
    case 'aller':
      if (!point) return false;
      moveTo(units, point, run);
      return true;
    case 'couvrir':
      if (!point) return false;
      send(units, { type: 'couvrir', to: point });
      return true;
    case 'tirer':
      if (!target || target.faction === 'equipe' || !target.visible || !isActive(target)) return false;
      if (!shooters(units).length) return false;
      send(shooters(units), { type: 'tirer', targetId: target.id });
      return true;
    case 'supprimer': {
      const guns = shooters(units).filter(isGun);
      if (!point || !guns.length) return false;
      send(guns, { type: 'supprimer', at: target?.visible ? { ...target.pos } : point });
      return true;
    }
    case 'lancer': {
      const throwers = units.filter(canThrow);
      if (!point || !throwers.length) return false;
      send(throwers, { type: 'lancer', at: target?.visible ? { ...target.pos } : point });
      return true;
    }
    case 'soigner':
      if (!target || !canHeal(units, target)) return false;
      send(units, { type: 'soigner', targetId: target.id });
      return true;
    case 'porter':
      if (target?.faction !== 'equipe' || target.life !== 'a_terre' || target.carriedBy !== null) return false;
      send(units, { type: 'porter', targetId: target.id });
      return true;
    case 'ramasser': {
      const box = state.mission.containers.find((c) => c.id === pick.containerId && !c.opened);
      if (!box) return false;
      send(units, { type: 'ramasser', containerId: box.id });
      return true;
    }
    case 'monter': {
      const car = carAt(pick);
      if (!car || whyNotBoard(state.mission, car)) return false;
      send(units.filter((u) => u.vehicleId !== car.id), { type: 'monter', vehicle: car.id });
      return true;
    }
  }
}

export interface OrderDef {
  id: PendingId | 'recharger' | 'attendre' | 'fuir' | 'deposer' | 'mode' | 'descendre';
  icon?: IconId;
  name: string;
  help: string;
  code: string;
  key: string;
  /** Attend un clic sur la carte. */
  aim: boolean;
  why(units: Unit[]): string | null;
}
const some = (units: Unit[], test: (u: Unit) => boolean, why: string): string | null => (units.some(test) ? null : why);

export const ORDERS: OrderDef[] = [
  { id: 'aller', name: 'Aller', help: 'Clic droit au sol. Majuscule pour courir.', code: 'KeyG', key: 'G', aim: true, why: () => null },
  { id: 'couvrir', name: 'Se couvrir', help: 'Rejoint l\'abri près du clic et s\'accroupit. Un abri bas ne protège qu\'accroupi.', code: 'KeyC', key: 'C', aim: true, why: () => null },
  { id: 'tirer', name: 'Tirer', help: 'Clic droit sur un ennemi.', code: 'KeyF', key: 'F', aim: true, why: () => null },
  { id: 'supprimer', name: 'Suppression', help: 'Cloue l\'ennemi au sol et lui fait perdre son calme.', code: 'KeyX', key: 'X', aim: true, why: (u) => some(u, isGun, 'Il faut une arme à feu') },
  { id: 'lancer', name: 'Lancer', help: 'Molotov : chasse l\'ennemi de son abri. Fumigène : coupe la vue.', code: 'KeyV', key: 'V', aim: true, why: (u) => some(u, canThrow, 'Rien à lancer') },
  { id: 'soigner', name: 'Soigner', help: 'Sans trousse, on peut seulement stabiliser ou arrêter un saignement.', code: 'KeyT', key: 'T', aim: true, why: (u) => (team().some((t) => canHeal(u, t)) ? null : team().some((t) => t.life === 'a_terre' || (isActive(t) && isHurt(t))) ? 'Il faut une trousse de soins' : 'Personne à soigner') },
  { id: 'porter', name: 'Porter', help: 'Ramène un homme à terre vers la sortie.', code: 'KeyB', key: 'B', aim: true, why: () => (team().some((t) => t.life === 'a_terre' && !t.carriedBy) ? null : 'Personne à terre') },
  { id: 'ramasser', name: 'Fouiller', help: 'Clic droit sur une caisse, un coffre ou un corps.', code: 'KeyH', key: 'H', aim: true, why: () => (mission()?.containers.some((c) => !c.opened) ? null : 'Rien à fouiller') },
  { id: 'recharger', name: 'Recharger', help: 'Remplit le chargeur avant d\'en avoir besoin.', code: 'KeyR', key: 'R', aim: false, why: (u) => some(u, (x) => isGun(x) && x.weapon.ammo < x.weapon.magSize && x.weapon.reserve > 0, u.some(isGun) ? 'Chargeur plein ou plus de réserve' : 'Pas d\'arme à feu') },
  { id: 'mode', name: 'Feu libre', help: 'Libre : ils restent discrets pendant l\'approche, puis ripostent dès l\'alerte. Retenu : ils ne tirent jamais sans ordre, même sous le feu.', code: 'KeyN', key: 'N', aim: false, why: () => null },
  { id: 'attendre', name: 'Halte', help: 'Annule l\'ordre en cours et tient la position.', code: 'KeyJ', key: 'J', aim: false, why: () => null },
  { id: 'monter', name: 'Monter', help: 'La voiture la plus proche, ou clic droit sur une autre. Un témoin du vol prévient la police.', code: 'KeyY', key: 'Y', aim: true, why: () => (mission()?.sortie ? null : 'Seulement pendant une sortie en ville') },
  { id: 'fuir', name: 'Repli', help: 'Court vers la zone de sortie.', code: 'KeyK', key: 'K', aim: false, why: () => null },
];

/** « Porter » devient « Déposer » quand la sélection porte quelqu'un. */
export function resolveOrder(def: OrderDef, units: Unit[]): OrderDef {
  if (riding(units)) {
    const driver = ride()?.driver;
    switch (def.id) {
      case 'aller': return { ...def, name: 'Conduire', icon: 'volant', help: 'Clic droit sur la carte : la voiture suit les rues. Au clavier, les touches de la caméra tiennent le volant.' };
      case 'attendre': return { ...def, name: 'S\'arrêter', help: 'Freine et attend.', why: () => (driver ? null : 'Personne au volant') };
      case 'fuir': return { ...def, name: 'Rentrer', help: 'Roule vers la planque ou le relais le plus proche.' };
      case 'monter': return { ...def, id: 'descendre', name: 'Descendre', help: 'Dès que la voiture est presque arrêtée.', aim: false, why: () => null };
      case 'tirer': case 'supprimer': return { ...def, help: `${def.help} Les passagers tirent par les fenêtres, moins bien.`, why: (u) => (shooters(u).some(isGun) ? null : 'Le conducteur ne tire pas') };
      default: return def;
    }
  }
  if (mission()?.sortie) {
    if (def.id === 'fuir') return { ...def, help: 'Court vers la planque, ou le relais le plus proche.' };
    if (def.id === 'lancer') {
      const held = units.find(canThrow)?.accessory;
      if (held) return { ...def, help: `${itemData(held).name}, ${GEAR.accessories[held].throwRange} m au plus.` };
    }
    if (def.id === 'mode') return { ...def, help: 'Libre : ils ripostent, mais ne tirent jamais d\'eux-mêmes sur quelqu\'un qui n\'est pas déjà hostile, ni sur un fuyard. Retenu : jamais sans ordre, même sous le feu.' };
    if (def.id === 'porter' && !units.some((u) => u.carrying !== null)) return { ...def, help: 'Ramené à la planque, un homme à terre est sauvé.' };
  }
  if (def.id === 'porter' && units.some((u) => u.carrying !== null)) {
    return { ...def, id: 'deposer', name: 'Déposer', help: 'Pose l\'homme porté au sol.', aim: false, why: () => null };
  }
  return def;
}
export function orderBlocked(def: OrderDef, units: Unit[]): string | null {
  if (!units.length) return 'Sélectionne un homme';
  return units.every(isPanicked) ? 'Il panique et n\'écoute plus' : def.why(units);
}
export function triggerOrder(base: OrderDef): void {
  const units = selected();
  const def = resolveOrder(base, units);
  const why = orderBlocked(def, units);
  if (why) { store.sound('refus'); store.toast(why, 'mauvais'); return; }
  const { view } = store.api;
  store.sound('clic');
  if (def.id === 'monter') {
    const car = nearestCar(units);
    if (car) {
      view.pendingOrder = null;
      const left = units.length - freeSeats(car);
      if (left > 0) store.toast(`Pas assez de places : ${left} homme${left > 1 ? 's' : ''} reste${left > 1 ? 'nt' : ''} à pied`, 'mauvais');
      send(units, { type: 'monter', vehicle: car.id });
      store.notify();
      return;
    }
  }
  if (def.aim) {
    view.pendingOrder = view.pendingOrder === def.id ? null : (def.id as PendingId);
    store.notify();
    return;
  }
  view.pendingOrder = null;
  if (def.id === 'mode') {
    const mode = units.every((u) => u.fireMode === 'libre') ? 'retenu' : 'libre';
    store.dispatch({ type: 'set_fire_mode', unitIds: units.map((u) => u.id), mode });
  } else if (def.id === 'fuir') goHome(units);
  else if (def.id === 'descendre') send(units, { type: 'descendre' });
  else if (def.id === 'deposer') send(units.filter((u) => u.carrying !== null), { type: 'deposer' });
  else if (def.id === 'recharger') send(units.filter(isGun), { type: 'recharger' });
  else if (def.id === 'attendre') {
    const car = ride();
    // S'arrêter : la destination devient l'endroit où l'on est.
    if (riding(units) && car?.driver) send([car.driver], { type: 'conduire', to: { ...car.vehicle.pos } });
    send(units.filter((u) => u.vehicleId === null), { type: 'attendre' });
  }
  store.notify();
}
