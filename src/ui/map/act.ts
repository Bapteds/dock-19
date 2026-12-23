/** Ce que la carte fait faire : poser une destination, un repère, envoyer des hommes. */
import { wayAt } from '../../core/nav';
import type { GameState, NavTarget, Vec2 } from '../../core/types';
import { moveTo } from '../cars';
import { hero } from '../direct';
import { activeTeam } from '../orders';
import { crew } from '../places';
import { store } from '../store';
import type { Subject } from './blips';
import { targetOf } from './blips';
import { refresh } from './loop';

/** Pose la destination, ou l'efface si c'est déjà elle. Faux si rien n'y mène. */
export function goThere(target: NavTarget | null): boolean {
  if (!target && !store.api.getState()?.nav.target) return false;
  store.sound(target ? 'valide' : 'ferme');
  store.dispatch({ type: 'set_target', target });
  refresh();
  store.notify();
  return true;
}
export function goToSubject(s: GameState, x: Subject, at: Vec2): boolean {
  return goThere(targetOf(s, x) ?? { type: 'point', pos: { ...at } });
}
/** Maj + clic droit : l'équipe y va seule, à pied ou en voiture. */
export function sendThere(p: Vec2, run: boolean): void {
  const s = store.api.getState();
  if (s?.phase !== 'mission') return;
  const units = crew();
  if (!units.length) return;
  store.sound('clic');
  moveTo(units, p, run);
  store.toast(`En route : ${wayAt(store.api.map, p)?.name ?? 'là-bas'}`);
}
/** Ses hommes dehors, sans lui. */
export const followers = () => { const me = hero(); return activeTeam().filter((u) => u !== me); };
export function sendMen(p: Vec2): void {
  const men = followers();
  if (!men.length) return;
  store.sound('valide');
  moveTo(men, p, true);
  store.toast(men.length > 1 ? 'Tes hommes y vont' : `${men[0]!.name} y va`);
}
