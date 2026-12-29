/**
 * Cambriolages : repérage, entrée, fouille, bruit, alarme, et l'intérieur actif. Propriétaire : dev-monde.
 * Seul dossier à écrire dans `state.homes`. `facts` : ce qu'on sait du dehors. `active` : ce qui se passe dedans.
 */
import { GOODS, HOMES, PLAYER } from '../../../data';
import { addGood, bagRoom, hasSupply } from '../../player/bag';
import { playerUnit } from '../../player/move';
import { distance, isActive, isUpstairs } from '../../query';
import { isInvited } from '../../phone/read';
import type {
  ActiveHome, EntryWay, Furniture, FurnitureLoot, GameState, HomeCommand, HomeDef, HomesState, HomeState, Interaction, InteriorLayout, LockTest,
  MapDef, RejectReason, SimContext, Unit, Vec2,
} from '../../types';
import { CITY } from '../city';
import { isTargeted } from '../remote';
import { sheetOf, towerById } from '../sheet';
import {
  alarmBox, canReach, canReachWindow, hasWindow, inView, isInside, leaveHome, needsDrill, noteTaken, receiveGuest, spotOf, startCut, startEntry, startSearch, startWindowExit,
  stepActive, stepScouting, tryLock, windowSill,
} from './active';
import { doorState, stepDoors, stepFlatDoors } from './doors';
import { homeDef, isOpenShop, isOwned } from './facts';
import { gapTo, homeById, homeState, isHouse, reachOf, streetHomesOf } from './flats';
import { checkTowerEntry, startTowerEntry, stepTowerEntry, tryTowerLock } from './hall';
import { layoutOf } from './interior';

import { checkFloor, stepSheet, stepTowers, takeFloor } from './tower';
import { stepTrips } from './trips';
import { stepWatch } from './watch';
import { stepShutters, stepVenues } from '../venue';
import { isCurtained } from '../venue/facts';

export { homeDef, homeFacts, type HomeFacts } from './facts';
export { flatsOf, fromHome, homeById, housesOf, isHouse, homeState, inHome, marksOf, streetHomesOf, toHome } from './flats';
export { floorInteractions, holdDoor, towerDoor } from './tower';
export { passageOf, startTrip } from './trips';

const REACH = PLAYER.interactDistance;

export function newHomes(map: MapDef): HomesState {
  return {
    list: Object.fromEntries(streetHomesOf(map).map((h): [string, HomeState] => [h.id, { scouted: 0, restUntil: 0, robberies: 0, protection: 0 }])),
    active: null, scoutingId: null,
  };
}
/** Plan de cette maison, le même à chaque visite. Le rendu et `npc` le lisent aussi. Pure. */
export function interiorOf(map: MapDef, homeId: string): InteriorLayout | null {
  const home = homeById(map, homeId);
  return home && layoutOf(home);
}
/** Place de l'aiguille du crochetage, 0 à 1. Pure : le rendu de l'interface et la simulation lisent la même. */
export function needleAt(test: LockTest, now: number): number {
  const t = (((now - test.startedAt) * test.speed * 2) % 2 + 2) % 2;
  return t < 1 ? t : 2 - t;
}

/** Pas entre deux regards : une seconde. */
const PERIOD = 20;
/** Un pas, dans `stepWorld`, avant la mission. Sans sortie du personnage, rien ne bouge et rien n'est tiré. */
export function stepHomes(ctx: SimContext): void {
  const { homes, mission } = ctx.state;
  stepDoors(ctx);
  stepTowers(ctx);
  stepSheet(ctx);
  stepTrips(ctx);
  stepVenues(ctx);
  stepTowerEntry(ctx);
  if (homes.sheet && ctx.state.time.tick % PERIOD === 0) stepFlatDoors(ctx);
  if (!mission?.sortie?.player || mission.sortie.civic || mission.outcome) {
    if (homes.active || homes.scoutingId !== null) leaveHome(ctx);
    return;
  }
  stepWatch(ctx, mission);
  stepScouting(ctx);
  receiveGuest(ctx);
  stepActive(ctx, mission, REACH);
  stepShutters(ctx);
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

/** Le personnage debout, à pied, les mains libres. */
function handsFree(state: GameState): Unit | null {
  const u = playerUnit(state);
  return u && isActive(u) && u.vehicleId === null && u.carrying === null && state.player.bodyId === null ? u : null;
}
/** Un logement d'immeuble qui reste fermé. */
const isShutFlat = (homeId: string): boolean => homeId.includes('/') && towerById(CITY, homeId.split('/')[0]) !== null;
const busy = (active: ActiveHome | null): boolean => !!active && (active.lock !== null || active.task !== null);

function checkEntry(state: GameState, homeId: string, way: EntryWay): RejectReason | null {
  const home = homeDef(homeId), { active } = state.homes;
  // Derrière cette porte du palier, personne ne répond.
  if (!home) return isShutFlat(homeId) ? 'verrouille' : 'introuvable';
  if (way === 'fenetre' && !hasWindow(home)) return 'introuvable';
  const unit = handsFree(state);
  if (!unit) return 'personnage_indisponible';
  if (active && (active.homeId !== homeId || active.enteredBy !== null || busy(active))) return 'deja_fait';
  if (state.mission!.kind !== 'sortie') return 'pas_au_calme';
  if (isOwned(state, homeId)) return 'bien_occupe';
  if (homeState(state, homeId).restUntil > state.time.now || isTargeted(state, { type: 'maison', homeId }, 'cambrioler')) return 'deja_fait';
  if (reachOf(unit.pos, way === 'fenetre' ? home.windowOutside : home.doorOutside) > REACH) return 'hors_de_portee';
  if (way === 'crochetage' && doorState(state, homeId) === 'fermee' && !hasSupply(state, 'crochets')) return 'outil_manquant';
  if (way === 'cle' && !state.player.keys.includes(homeId) && !isOpenShop(state, home)) return 'outil_manquant';
  return null;
}

/** `enter_home` par la fenêtre, demandé de l'intérieur de la même maison : il en sort. */
const isWindowExit = (state: GameState, homeId: string, way: EntryWay): boolean => {
  const { active } = state.homes, home = homeDef(homeId), unit = playerUnit(state);
  return way === 'fenetre' && !!home && !!unit && active?.homeId === homeId && active.enteredBy !== null && isInside(home, unit.pos);
};
function checkWindowExit(state: GameState): RejectReason | null {
  const reason = checkInside(state), { active } = state.homes;
  if (reason) return reason;
  // Entré par elle, elle est grande ouverte : il passe en marchant.
  if (active!.enteredBy === 'fenetre' && !isHouse(homeDef(active!.homeId)!)) return 'inutile';
  if (busy(active)) return 'deja_fait';
  return canReachWindow(state, playerUnit(state)!, homeDef(active!.homeId)!, REACH) ? null : 'hors_de_portee';
}

/** Pourquoi il ne peut rien faire dans la maison ouverte. */
function checkInside(state: GameState): RejectReason | null {
  const { active } = state.homes, home = homeDef(active?.homeId ?? null);
  if (!active || !home || active.enteredBy === null) return 'introuvable';
  const unit = handsFree(state);
  if (!unit) return 'personnage_indisponible';
  return isInside(home, unit.pos) ? null : 'hors_de_portee';
}
function radioSpot(home: HomeDef): Furniture | null {
  return layoutOf(home).furniture.find((f) => f.loot === 'electronique') ?? null;
}

export function checkHomeCommand(state: GameState, c: HomeCommand): RejectReason | null {
  const { active, scoutingId } = state.homes, unit = playerUnit(state);
  if (!state.mission?.sortie?.player || state.mission.sortie.civic || state.mission.outcome || !unit || !isActive(unit)) return 'personnage_indisponible';
  if (c.type === 'take_floor') return checkFloor(state, unit, c);
  if (c.type === 'enter_home' && towerById(CITY, c.homeId)) return handsFree(state) ? checkTowerEntry(state, unit, c) : 'personnage_indisponible';
  switch (c.type) {
    case 'scout_home': {
      if (c.homeId === null) return scoutingId === null ? 'inutile' : null;
      const home = homeDef(c.homeId);
      if (!home) return 'introuvable';
      if (homeState(state, c.homeId).scouted >= 1 || scoutingId === c.homeId) return 'deja_fait';
      return gapTo(CITY, home, unit.pos) <= HOMES.scout.range && inView(state, unit, home) ? null : 'hors_de_portee';
    }
    case 'enter_home':
      return isWindowExit(state, c.homeId, c.way) ? checkWindowExit(state) : checkEntry(state, c.homeId, c.way);
    case 'lock_try':
      return active?.lock || state.homes.hall?.lock ? null : 'inutile';
    case 'stop_task':
      return busy(active) || state.homes.hall ? null : 'inutile';
    default: {
      const reason = checkInside(state);
      if (reason) return reason;
      const home = homeDef(active!.homeId)!;
      if (c.type === 'cut_alarm') {
        if (active!.alarm !== 'armee') return 'inutile';
        if (busy(active)) return 'deja_fait';
        return reachOf(unit.pos, alarmBox(home)) <= REACH ? null : 'hors_de_portee';
      }
      if (c.type === 'toggle_radio') {
        const f = radioSpot(home);
        if (!f) return 'introuvable';
        return canReach(state, unit, home, f.rect, REACH) ? null : 'hors_de_portee';
      }
      const f = layoutOf(home).furniture[c.index];
      if (!f?.loot) return 'introuvable';
      if (!canReach(state, unit, home, f.rect, REACH)) return 'hors_de_portee';
      const search = active!.searches.find((s) => s.index === c.index);
      if (c.type === 'take_good') {
        const good = search?.goods.find((g) => g.id === c.goodId);
        if (!good) return 'introuvable';
        return bagRoom(state) < GOODS[good.kind].size ? 'sac_plein' : null;
      }
      if (search?.opened || busy(active)) return 'deja_fait';
      return needsDrill(active!, f) && !hasSupply(state, 'perceuse') ? 'outil_manquant' : null;
    }
  }
}

export function applyHomeCommand(ctx: SimContext, c: HomeCommand): RejectReason | null {
  const { state } = ctx, reason = checkHomeCommand(state, c);
  if (reason) return reason;
  const { homes } = state, unit = playerUnit(state)!, active = homes.active;
  if (c.type === 'take_floor') { takeFloor(ctx, unit, c); return null; }
  if (c.type === 'enter_home' && towerById(CITY, c.homeId)) { startTowerEntry(ctx, unit, c); return null; }
  if (homes.hall) {
    if (c.type === 'lock_try') { tryTowerLock(ctx, unit, needleAt(homes.hall.lock!, state.time.now)); return null; }
    if (c.type === 'stop_task') { delete homes.hall; return null; }
  }
  const home = homeDef(c.type === 'enter_home' ? c.homeId : active?.homeId ?? null);
  switch (c.type) {
    case 'scout_home': homes.scoutingId = c.homeId; break;
    case 'enter_home':
      if (isWindowExit(state, c.homeId, c.way)) startWindowExit(ctx, active!, unit);
      else startEntry(ctx, home!, c.way, unit);
      break;
    case 'lock_try': tryLock(ctx, active!, home!, unit, needleAt(active!.lock!, state.time.now)); break;
    case 'stop_task': active!.lock = active!.task = null; break;
    case 'cut_alarm': startCut(ctx, active!, unit); break;
    case 'toggle_radio': active!.radio = !active!.radio; break;
    case 'search_furniture': startSearch(ctx, active!, layoutOf(home!).furniture[c.index], unit); break;
    case 'take_good': {
      const good = active!.searches.find((s) => s.index === c.index)!.goods.find((g) => g.id === c.goodId)!;
      if (!addGood(ctx, good)) return 'sac_plein';
      noteTaken(ctx, active!, good, spotOf(home!, layoutOf(home!).furniture[c.index]));
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Touche E
// ---------------------------------------------------------------------------

const FURNITURE: Record<FurnitureLoot, string> = {
  rangement: 'Fouiller le rangement', vetements: 'Fouiller les vêtements', electronique: 'Fouiller le meuble télé', bureau: 'Fouiller le bureau',
  cuisine: 'Fouiller les placards', vitrine: 'Vider la vitrine', caisse: 'Vider la caisse', coffre: 'Ouvrir le coffre',
};

/** Boutique ouverte : ce qui ferait de lui autre chose qu'un client se dit avant de pousser la porte. */
const welcome = (state: GameState, unit: Unit): string =>
  (unit.weapon.id !== 'poings' ? 'Entrer arme en main' : state.player.masked ? 'Entrer cagoulé'
    : (state.mission?.sortie?.squad?.id ?? 'suivre') === 'suivre' && state.mission!.units.some((u) => u !== unit && u.faction === 'equipe' && isActive(u) && u.vehicleId === null && u.weapon.id !== 'poings')
      ? 'Entrer avec des hommes armés' : 'Entrer');

export function homeInteractions(state: GameState): Interaction[] {
  const unit = playerUnit(state), { active, scoutingId } = state.homes;
  if (!state.mission?.sortie?.player || state.mission.sortie.civic || state.mission.outcome || !unit || !isActive(unit) || state.homes.hall) return [];
  const found: Interaction[] = [];
  const add = (id: string, label: string, pos: Vec2, command: HomeCommand) =>
    found.push({ id, label, pos: { ...pos }, command, reason: checkHomeCommand(state, command) });
  const current = homeDef(active?.homeId ?? null);
  if (active && current && busy(active)) {
    if (active.lock) add(`maison:${current.id}:appui`, 'Tourner', current.doorOutside, { type: 'lock_try' });
    add(`maison:${current.id}:arret`, 'Arrêter', unit.pos, { type: 'stop_task' });
    return found;
  }
  if (active && current && active.enteredBy !== null && isInside(current, unit.pos)) {
    for (const f of layoutOf(current).furniture) {
      if (!f.loot || !canReach(state, unit, current, f.rect, REACH)) continue;
      const search = active.searches.find((s) => s.index === f.index), at = spotOf(current, f);
      if (!search?.opened) add(`maison:${current.id}:meuble:${f.index}`, FURNITURE[f.loot], at, { type: 'search_furniture', index: f.index });
      else for (const g of search.goods) add(`objet:${g.id}`, `Prendre : ${GOODS[g.kind].name}`, at, { type: 'take_good', index: f.index, goodId: g.id });
    }
    if (active.alarm === 'armee' && reachOf(unit.pos, alarmBox(current)) <= REACH) add(`maison:${current.id}:alarme`, "Couper l'alarme", alarmBox(current), { type: 'cut_alarm' });
    if ((active.enteredBy !== 'fenetre' || isHouse(current)) && canReachWindow(state, unit, current, REACH)) {
      add(`maison:${current.id}:sortie_fenetre`, 'Sortir par la fenêtre', windowSill(current), { type: 'enter_home', homeId: current.id, way: 'fenetre' });
    }
    const radio = radioSpot(current);
    if (radio && canReach(state, unit, current, radio.rect, REACH)) {
      add(`maison:${current.id}:radio`, active.radio ? 'Éteindre la radio' : 'Allumer la radio', spotOf(current, radio), { type: 'toggle_radio' });
    }
    return found;
  }
  if (active?.enteredBy) return found;
  let watched: HomeDef | null = null, best = HOMES.scout.range;
  // À l'étage : les portes du palier. Les autres étages n'existent pas.
  const plan = isUpstairs(unit.pos) ? sheetOf(state, CITY)?.plan : null, doors = !plan ? streetHomesOf(CITY) : [...plan.flats.flatMap((f) => (f.open && !isHouse(f.home) ? [f.home] : [])), ...(plan.venue?.shops.flatMap((s) => (isCurtained(state, s) ? [s.home] : [])) ?? [])];
  for (const home of doors) {
    const gap = gapTo(CITY, home, unit.pos);
    // Invité, on pousse la porte : ni serrure à crocheter, ni maison à observer.
    if (gap > HOMES.scout.range || isInvited(state, home.id)) continue;
    if (unit.vehicleId === null && !isOwned(state, home.id)) {
      if (reachOf(unit.pos, home.doorOutside) <= REACH) {
        if (isOpenShop(state, home) || state.player.keys.includes(home.id)) {
          add(`maison:${home.id}:cle`, isOpenShop(state, home) ? welcome(state, unit) : 'Ouvrir avec la clé', home.doorOutside, { type: 'enter_home', homeId: home.id, way: 'cle' });
        } else if (doorState(state, home.id) !== 'fermee') {
          add(`maison:${home.id}:ouverte`, 'Entrer, la porte est ouverte', home.doorOutside, { type: 'enter_home', homeId: home.id, way: 'crochetage' });
        } else {
          add(`maison:${home.id}:crochetage`, 'Crocheter la serrure', home.doorOutside, { type: 'enter_home', homeId: home.id, way: 'crochetage' });
          add(`maison:${home.id}:force`, 'Forcer la porte', home.doorOutside, { type: 'enter_home', homeId: home.id, way: 'force' });
        }
      }
      if (hasWindow(home) && distance(unit.pos, home.windowOutside) <= REACH) add(`maison:${home.id}:fenetre`, 'Passer par la fenêtre', home.windowOutside, { type: 'enter_home', homeId: home.id, way: 'fenetre' });
    }
    if (gap < best && homeState(state, home.id).scouted < 1 && inView(state, unit, home)) { best = gap; watched = home; }
  }
  if (scoutingId !== null) add('observer', "Arrêter d'observer", unit.pos, { type: 'scout_home', homeId: null });
  else if (watched) add(`maison:${watched.id}:observer`, hasWindow(watched) ? 'Observer la maison' : 'Écouter à la porte', watched.doorOutside, { type: 'scout_home', homeId: watched.id });
  return found;
}
