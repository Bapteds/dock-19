/** Ce que le joueur apprend dans un immeuble : le gardien, les voisins, la porte de la rue, la police dans l'escalier. */
import { stainMult } from '../core/crime';
import { distance, isActive, placeAt } from '../core/query';
import type { FloorWay, GameEvent, GameState, Unit } from '../core/types';
import { floorName, floorOf, policeCalls } from '../core/world';
import { hero } from './direct';
import type { Overlay } from './overlay';
import { store } from './store';

/** Mètres où il voit la porte de la rue. */
const SEEN = 14;
/** Secondes de jeu : quatre policiers dans l'escalier font une seule annonce, un voisin qui râle ne se répète pas. */
const POLICE_GAP = 12, NEIGHBOUR_GAP = 20, PASSAGE_GAP = 8;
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
const complaint = (state: GameState, me: Unit): string => (state.player.masked ? 'Ôte ta cagoule' : me.weapon.id !== 'poings' ? 'Range ton arme' : stainMult(state) > STAINED ? 'Change de vêtements'
  : state.mission?.units.some((u) => u !== me && u.faction === 'equipe' && u.life === 'actif' && u.weapon.id !== 'poings' && floorOf(u.pos) === floorOf(me.pos)) ? 'Tes hommes sont armés : laisse-les dehors' : 'Il se souvient de toi');
/** Celui qui vient de barrer le passage, pour qu'il ne dise pas bonjour ensuite. */
let barred: number | null = null;

/** Mètres où une sirène ne laisse pas de doute, et où un uniforme se reconnaît. Puis ce qu'il en retient, en secondes de jeu. */
const SIREN = 70, UNIFORM = 25, RECALL = 45;
/** Sirènes qui ne sont pas celles de la police. */
const RESCUE: ReadonlySet<string> = new Set(['ambulance', 'camion_pompiers']);
/** Appelés sur place, ils ne sont les ennemis de personne : leur camp est `civil`. */
const OFFICERS: ReadonlySet<string | null> = new Set(['agent', 'inspecteur', 'technicien']);
const isPolice = (u: Unit): boolean => u.faction === 'police' || OFFICERS.has(u.enemy);
let policeAt = -Infinity;
/** À chaque image : il voit un policier, ou entend une sirène toute proche. */
export function watchPolice(state: GameState): void {
  const me = hero(state), { now } = state.time;
  if (policeAt > now) policeAt = -Infinity;
  if (!me || policeAt === now) return;
  if (state.traffic.vehicles.some((v) => v.siren && v.mode !== 'epave' && !RESCUE.has(v.model) && distance(v.pos, me.pos) < SIREN)
    || state.mission!.units.some((u) => isPolice(u) && u.visible && isActive(u) && u.pos.level === me.pos.level && distance(u.pos, me.pos) < UNIFORM)) policeAt = now;
}
/** A-t-il une raison de penser à la police ? Vue ou entendue à l'instant, ou annoncée pour cette rue par sa radio. */
function knowsPolice(state: GameState): boolean {
  if (state.time.now - policeAt < RECALL) return true;
  const { map } = store.api, tower = map.towers.find((t) => t.id === state.homes.sheet?.towerId);
  return !!tower && state.phone.unlocked.includes('radio') && policeCalls(state).some((c) => c.place === placeAt(map, tower.door));
}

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
      if (e.change === 'forcee') store.toast(store.api.map.towers.some((x) => x.id === e.towerId && x.venue) ? 'La porte a cédé' : 'La porte de l\'immeuble a cédé', 'bon');
      else if (e.change === 'suivie') store.toast('Quelqu\'un passe : la porte est ouverte, vite', 'bon');
      break;
    case 'floor_trip': {
      // Il entend ce qui part de son étage ou y vient. Ses hommes, il les attend.
      const floor = floorOf(me.pos), who = state.homes.trips?.find((t) => t.unit.id === e.unitId)?.unit;
      if (e.done || inside !== e.towerId || who?.faction === 'equipe') break;
      const police = who !== undefined && isPolice(who) && knowsPolice(state);
      // Au rez-de-chaussée, qui vient de la rue passe une porte : ni ascenseur, ni pas dans l'escalier.
      if (floor === 0 && e.to === 0 && e.from === null) {
        if (police && once(state, 'police', POLICE_GAP)) store.announce('La police entre', e.by === 'cour' ? 'Par derrière' : '', 'police', 3);
        break;
      }
      if (e.by !== 'ascenseur' && e.by !== 'escalier') break;
      const down = (e.to ?? 0) < (e.from ?? 0);
      if (e.to === floor) {
        if (e.pos) overlay.coming(e.by, e.pos, e.arrivesAt, police);
        if (police) { if (once(state, 'police', POLICE_GAP)) store.announce(down ? 'La police descend' : 'La police monte', BY[e.by] ?? '', 'police', 3); }
        // Rien ne dit qui c'est : un voisin qui rentre fait le même bruit.
        else if (once(state, `passage:${e.by}`, PASSAGE_GAP)) store.toast(e.by === 'escalier' ? 'Des pas dans l\'escalier' : down ? 'L\'ascenseur descend' : 'L\'ascenseur monte');
      } else if (e.from === floor && police && once(state, `police:${e.to}`, POLICE_GAP)) store.toast(!e.to ? 'La police redescend' : `La police va au ${floorName(e.to)}`, 'mauvais');
      break;
    }
    default:
  }
}
