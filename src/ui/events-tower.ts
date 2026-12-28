/** Ce que le joueur apprend dans un immeuble : le gardien, les voisins, la porte de la rue, la police dans l'escalier. */
import { stainMult } from '../core/crime';
import { distance } from '../core/query';
import type { FloorWay, GameEvent, GameState, Unit } from '../core/types';
import { floorName, floorOf } from '../core/world';
import { hero } from './direct';
import type { Overlay } from './overlay';
import { store } from './store';

/** Mètres où il voit la porte de la rue. */
const SEEN = 14;
/** Secondes de jeu : quatre policiers dans l'escalier font une seule annonce, un voisin qui râle ne se répète pas. */
const POLICE_GAP = 12, NEIGHBOUR_GAP = 20;
const last = new Map<string, number>();
/** Vrai si on ne l'a pas dit depuis `gap`. Une autre partie peut avoir une heure plus ancienne. */
function once(state: GameState, key: string, gap: number): boolean {
  const { now } = state.time, before = last.get(key);
  if (before !== undefined && now >= before && now - before < gap) return false;
  last.set(key, now);
  return true;
}
const BY: Partial<Record<FloorWay, string>> = { ascenseur: 'Par l\'ascenseur', escalier: 'Par l\'escalier' };

/** Au-delà, le sang se voit sur ses vêtements. */
const STAINED = 1.05;
/** Ce que le gardien lui reproche. */
const complaint = (state: GameState, me: Unit): string => (state.player.masked ? 'Ôte ta cagoule' : me.weapon.id !== 'poings' ? 'Range ton arme' : stainMult(state) > STAINED ? 'Change de vêtements' : 'Il se souvient de toi');
/** Celui qui vient de barrer le passage, pour qu'il ne dise pas bonjour ensuite. */
let barred: number | null = null;

export function handleTower(e: GameEvent, events: readonly GameEvent[], state: GameState, overlay: Overlay): void {
  const me = hero(state);
  if (!me) return;
  const inside = state.homes.sheet?.towerId;
  switch (e.type) {
    case 'guard_reacted':
      if (inside !== e.towerId) break;
      if (e.what === 'laisse') { overlay.say(barred === e.unitId ? 'C\'est bon, passe.' : 'Bonjour.', e.unitId, e.pos); barred = null; }
      else if (e.what === 'refuse') { barred = e.unitId; overlay.say('On ne passe pas !', e.unitId, e.pos, 'mauvais'); store.toast(`Le gardien te barre le passage. ${complaint(state, me)}`, 'mauvais'); }
      // Son appel a déjà son annonce, avec le temps pour l'arrêter.
      else if (!events.some((x) => x.type === 'call_started' && x.unitId === e.unitId)) store.announce('Le gardien appelle la police', '', 'police', 3);
      break;
    // Derrière sa porte, il n'a vu personne : rien ici ne dit qu'il connaît le joueur.
    case 'neighbour_heard':
      if (inside !== e.towerId) break;
      if (e.calls) store.announce('Un voisin appelle la police', e.cause === 'porte' ? 'Il a vu la porte ouverte' : 'Il a entendu du bruit', 'police', 3);
      else if (once(state, `voisin:${e.cause}`, NEIGHBOUR_GAP)) store.toast(e.cause === 'porte' ? 'Un voisin a vu la porte ouverte' : 'Un voisin a entendu du bruit', 'mauvais');
      break;
    case 'tower_door':
      if (inside || distance(me.pos, e.pos) > SEEN) break;
      if (e.change === 'forcee') store.toast('La porte de l\'immeuble a cédé', 'bon');
      else if (e.change === 'suivie') store.toast('Quelqu\'un passe : la porte est ouverte, vite', 'bon');
      break;
    case 'floor_trip': {
      // Il l'entend seulement s'ils partent de son étage ou y viennent.
      const floor = floorOf(me.pos);
      if (e.done || e.to === null || inside !== e.towerId || (e.to !== floor && e.from !== floor)) break;
      if (state.homes.trips?.find((t) => t.unit.id === e.unitId)?.unit.faction !== 'police') break;
      const up = e.to > (e.from ?? 0);
      if (e.to === floor && floor > 0) { if (once(state, 'police', POLICE_GAP)) store.announce(up ? 'La police monte' : 'La police descend vers toi', BY[e.by] ?? '', 'police', 3); }
      else if (once(state, `police:${e.to}`, POLICE_GAP)) store.toast(e.to === 0 ? 'La police redescend' : `La police va au ${floorName(e.to)}`, 'mauvais');
      break;
    }
    default:
  }
}
