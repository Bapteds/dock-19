/**
 * Porte d'un immeuble, la nuit : forcer, crocheter, ouvrir avec sa clé. Propriétaire : dev-monde. Seul fichier à écrire dans `homes.hall`.
 * Mêmes épreuves que pour une maison. Une fois ouverte, on entre par `take_floor`.
 */
import { CLOCK, HOMES, PLAYER } from '../../../data';
import { hasSupply } from '../../player/bag';
import { playerUnit } from '../../player/move';
import { hasTowerKey } from '../../property/keys';
import { isActive } from '../../query';
import type { GameState, HomeCommand, RejectReason, SimContext, TowerDef, Unit } from '../../types';
import { towerById } from '../sheet';
import { CITY } from '../city';
import { entryTime, learn, newLock, pressLock } from './active';
import { makeNoise } from './facts';
import { reachOf } from './flats';
import { takeFloor, towerDoor, towerMarks } from './tower';

type Enter = Extract<HomeCommand, { type: 'enter_home' }>;
const REACH = PLAYER.interactDistance;

/** Une clé de l'un de ses logements ouvre aussi la porte de la rue. */
export const opensTower = (state: GameState, towerId: string): boolean => hasTowerKey(state, towerId) || state.player.keys.some((k) => k.startsWith(`${towerId}/`));

export function checkTowerEntry(state: GameState, unit: Unit, c: Enter): RejectReason | null {
  const tower = towerById(CITY, c.homeId)!, { hall, active } = state.homes;
  if (c.way === 'fenetre' || tower.house) return 'introuvable';
  if (reachOf(unit.pos, tower.door) > REACH) return 'hors_de_portee';
  if (state.mission!.kind !== 'sortie') return 'pas_au_calme';
  if (hall || active) return 'deja_fait';
  if (towerDoor(state, tower) !== 'fermee') return 'inutile';
  return (c.way === 'crochetage' && !hasSupply(state, 'crochets')) || (c.way === 'cle' && !opensTower(state, tower.id)) ? 'outil_manquant' : null;
}
export function startTowerEntry(ctx: SimContext, unit: Unit, { homeId: towerId, way }: Enter): void {
  const { homes } = ctx.state;
  homes.scoutingId = null;
  if (way === 'cle') takeFloor(ctx, unit, { type: 'take_floor', towerId, floor: 0, by: 'porte' });
  else if (way !== 'fenetre') homes.hall = {
    towerId, way, unitId: unit.id, lock: way === 'crochetage' ? newLock(ctx, unit, towerById(CITY, towerId)!.venue ? HOMES.levels[towerById(CITY, towerId)!.level].lock : HOMES.tower.door.lock) : null, progress: 0, duration: way === 'force' ? entryTime(ctx.state, unit, way) : 0,
  };
}
export function tryTowerLock(ctx: SimContext, unit: Unit, needle: number): void {
  const { homes, time } = ctx.state, hall = homes.hall!, result = pressLock(ctx, hall.lock!, needle);
  if (result === 'ouverte') {
    delete homes.hall;
    towerMarks(ctx.state, hall.towerId).openUntil = time.now + HOMES.tower.door.followSeconds;
    learn(ctx, unit, HOMES.xp.lock);
    ctx.emit({ type: 'tower_door', towerId: hall.towerId, pos: { ...towerById(CITY, hall.towerId)!.door }, change: 'crochetee' });
  // Ratée : elle claque au pas suivant, pour qu'on l'entende.
  } else if (result === 'claque') hall.lock = null;
}

export function stepTowerEntry(ctx: SimContext): void {
  const { homes, mission, time } = ctx.state, { hall } = homes;
  if (!hall) return;
  const unit = playerUnit(ctx.state), tower: TowerDef | null = towerById(CITY, hall.towerId);
  // S'éloigner, tomber ou se battre interrompt. Un habitant a pu ouvrir entre-temps.
  if (!tower || !unit || unit.id !== hall.unitId || !isActive(unit) || unit.vehicleId !== null || mission?.outcome || reachOf(unit.pos, tower.door) > REACH
    || unit.action === 'tire' || unit.action === 'frappe' || towerDoor(ctx.state, tower) !== 'fermee') { delete homes.hall; return; }
  if (hall.way === 'crochetage') {
    if (hall.lock) return;
    delete homes.hall;
    makeNoise(ctx, tower.door, HOMES.entry.force.noise, unit.id, 'outil');
    return;
  }
  const knocks = () => Math.floor((hall.progress * hall.duration) / HOMES.knockEvery), before = knocks();
  hall.progress = Math.min(1, hall.progress + ctx.dt / Math.max(hall.duration, ctx.dt));
  const done = hall.progress >= 1 - 1e-9;
  if (done || knocks() > before) makeNoise(ctx, tower.door, HOMES.entry.force.noise, unit.id, 'porte');
  if (!done) return;
  delete homes.hall;
  towerMarks(ctx.state, tower.id).brokenUntil = time.now + (HOMES.tower.door.repairHours / 24) * CLOCK.dayLength;
  ctx.emit({ type: 'tower_door', towerId: tower.id, pos: { ...tower.door }, change: 'forcee' });
}
