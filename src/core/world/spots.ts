/** Téléphone. Où se retrouver et où se passe une scène : trottoirs accessibles, loin de la police et des rues en guerre. Pur. Propriétaire : dev-monde. */
import { distance, isActive, rectDistance, toCell } from '../query';
import { pactWith } from '../phone/read';
import type { GameState, GangId, StreetId, Vec2 } from '../types';
import { CITY } from './city';
import { isWalkable, lineOfSight } from './geometry';
import { RULES, reaches } from './visitors';

/** Trêve ou partage en cours : ce gang n'envoie personne dans cette rue. */
export const isAtPeace = (state: GameState, gang: GangId, streetId: StreetId | null): boolean =>
  pactWith(state, gang, 'treve') !== null || pactWith(state, gang, 'partage', streetId) !== null;
/** Ce gang prépare un assaut contre une rue du joueur, ou se bat déjà contre lui. */
export function isAtWar(state: GameState, gang: GangId): boolean {
  if (pactWith(state, gang, 'treve')) return false;
  const { mission } = state;
  if (mission && (mission.kind === 'prise' || mission.kind === 'defense') && state.streets[mission.streetId].gang === gang) return true;
  return CITY.streetIds.some((id) => state.streets[id].owner === 'joueur' && state.streets[id].gang === gang && state.streets[id].attack !== null);
}

/** Trottoirs convenables autour de `near`, du meilleur au moins bon, au plus `count`. `accept` : rues admises. */
export function spotsNear(state: GameState, near: Vec2, [min, max]: readonly number[], accept: (id: StreetId | null) => boolean, count = 1): Vec2[] {
  const police = [...(state.mission?.units ?? []).filter((u) => u.faction === 'police' && isActive(u)).map((u) => u.pos),
    ...CITY.civics.filter((c) => c.id === 'commissariat').map((c) => c.doorOutside)];
  const best = (min + max) / 2, list: { pos: Vec2; cost: number }[] = [];
  for (const { pos, seat, kind, streetId } of CITY.walkSpots) {
    const gap = distance(pos, near), held = streetId !== null && state.streets[streetId].owner === 'gang';
    if (seat || kind === 'terrasse' || gap < min || gap > max || !accept(streetId) || !isWalkable(state, CITY, toCell(pos))) continue;
    if (police.some((p) => distance(p, pos) < RULES.police)) continue;
    if (held && rectDistance(pos, CITY.streets[streetId!].captureZone) < RULES.gangGap) continue;
    list.push({ pos, cost: Math.abs(gap - best) + (held ? 20 : 0) });
  }
  list.sort((a, b) => a.cost - b.cost);
  const found: Vec2[] = [];
  for (const { pos } of list.slice(0, 12 + count)) {
    if (found.length >= count) break;
    if (reaches(state, CITY, near, pos, 2)) found.push({ ...pos });
  }
  return found;
}
/** Places libres en rond autour d'un point, régulièrement espacées. */
export function freeRing(state: GameState, at: Vec2, count: number, radius = 2.4): Vec2[] {
  const turns = Array.from({ length: 16 }, (_, k) => (k / 16) * 2 * Math.PI).map((a) => ({ x: at.x + Math.sin(a) * radius, z: at.z + Math.cos(a) * radius }))
    .filter((p) => isWalkable(state, CITY, toCell(p)) && lineOfSight(state, CITY, at, p));
  return Array.from({ length: Math.min(count, turns.length) }, (_, n) => turns[Math.floor((n * turns.length) / count)]);
}
/** Une ou deux rues plus loin ; à défaut, plus loin encore. null : nulle part de sûr. */
export function findMeeting(state: GameState, near: Vec2): Vec2 | null {
  const safe = (id: StreetId | null) => id === null || !(state.streets[id].owner === 'gang' && isAtWar(state, state.streets[id].gang));
  return spotsNear(state, near, RULES.meet, safe)[0] ?? spotsNear(state, near, [RULES.meet[0] / 2, RULES.meet[1] * 2], safe)[0] ?? null;
}
