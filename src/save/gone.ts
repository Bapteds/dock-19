/**
 * La ville a changé depuis la sauvegarde : ce qui désigne un quartier, une rue, un immeuble ou un objet disparu est retiré ou détaché. Rien de
 * ce qui appartient au joueur ne s'en va : qui était à un étage disparu se retrouve dehors, au sol, sur la place libre et accessible la plus
 * proche ; un pont disparu laisse au sol. Les autres places (façade reculée, nouvelle rue) sont l'affaire de `world/settle.ts`, juste après, par `createSim`.
 * Sans effet, au bit près, quand la partie et la ville vont ensemble.
 */
import { INSIDE, nearestStreet } from '../core/query';
import type { GameState, MapDef, Vec2 } from '../core/types';
import { newPlaces, ontoPlan, towerById } from '../core/world';
import { levelAt, settleLevel } from '../core/world/deck';
import { nearestOpen } from '../core/world/settle';

/** Il est dans un immeuble qui existe toujours, à un étage qui existe toujours. */
function housed(map: MapDef, p: Vec2): boolean {
  const floor = p.level! - INSIDE;
  return map.towers.some((t) => {
    if (floor > t.floors) return false;
    const q = ontoPlan(t, p);
    return q.x >= t.rect.cx && q.z >= t.rect.cz && q.x <= t.rect.cx + t.rect.w && q.z <= t.rect.cz + t.rect.d;
  });
}

/** Un nom du quartier d'essai de la vague 2, le seul jamais retiré : `essai_tour_2`, `prix_essai_maison_4`. Pas `clash_essai`. */
const RETIRED = /(^|[^a-z])essai_[a-z]/;

/** Rend le nombre de choses retirées, détachées ou déplacées : 0 si la partie va déjà avec la ville. */
export function dropGone(state: GameState, map: MapDef): number {
  let count = 0;
  const buildings = new Set([...map.buildings.map((b) => b.id), ...map.civics.map((c) => c.id)]), objects = new Set(map.objects.map((o) => o.id)), places = newPlaces();
  const only = <T>(list: T[], keep: (x: T) => boolean): T[] => { const left = list.filter(keep); count += list.length - left.length; return left.length === list.length ? list : left; };
  const { mission, homes, nav, traffic } = state;

  for (const key of ['streets', 'districts', 'shops', 'sites'] as const) for (const id of Object.keys(state[key])) if (!(id in places[key])) { delete state[key][id]; count++; }
  if (mission?.sortie) for (const id of Object.keys(mission.sortie.fronts)) if (!(id in places.streets)) { delete mission.sortie.fronts[id]; count++; }
  nav.districts = only(nav.districts, (id) => id in places.districts);
  nav.places = only(nav.places, (id) => buildings.has(id));
  for (const id of Object.keys(nav.rooms)) if (!buildings.has(id)) { delete nav.rooms[id]; count++; }
  if (nav.target?.type === 'batiment' && !buildings.has(nav.target.buildingId)) { nav.target = null; count++; }
  traffic.takenObjects = only(traffic.takenObjects, (id) => objects.has(id));
  if (traffic.knocked) traffic.knocked = only(traffic.knocked, (k) => objects.has(k.id));
  for (const v of traffic.vehicles) if (typeof v.memo.objet === 'string' && !objects.has(v.memo.objet)) { delete v.memo.objet; count++; }
  if (homes.scoutingId !== null && !homes.list[homes.scoutingId]) { homes.scoutingId = null; count++; }
  if (homes.active && !map.homes.some((h) => h.id === homes.active!.homeId)) { homes.active = null; count++; }
  if (mission && !(mission.streetId in places.streets)) { mission.streetId = nearestStreet(map, mission.units[0]?.pos ?? map.hideout.vehicleSpawn.pos); count++; }
  for (const u of mission?.units ?? []) {
    if (u.ai && !(u.ai.streetId in places.streets)) { u.ai.streetId = nearestStreet(map, u.pos); count++; }
    if (u.order?.type === 'monter' && typeof u.order.vehicle === 'string' && !objects.has(u.order.vehicle)) { u.order = null; u.path = []; count++; }
  }

  // L'étage ouvert n'existe plus : dehors, chacun sur sa case, le personnage servi le premier.
  const tower = homes.sheet && towerById(map, homes.sheet.towerId);
  if (homes.sheet && !(tower && homes.sheet.floor <= tower.floors)) { delete homes.sheet; count++; }
  const taken = new Set<string>();
  const outside = (p: Vec2): boolean => (p.level ?? 0) >= INSIDE && !(homes.sheet && housed(map, p));
  // Personne ne marche sur un pont : on en descend au sol.
  for (const u of mission?.units ?? []) if (u.vehicleId === null && u.pos.level && u.pos.level < INSIDE) { delete u.pos.level; delete u.prevPos.level; count++; }
  for (const u of [...mission?.units ?? []].sort((a, b) => Number(b.manId === -1) - Number(a.manId === -1))) {
    if (u.vehicleId !== null || !outside(u.pos)) continue;
    u.pos = nearestOpen(map, u.pos, (x, z) => !taken.has(`${x},${z}`));
    u.prevPos = { ...u.pos };
    u.path = [];
    u.order = null;
    taken.add(`${Math.floor(u.pos.x)},${Math.floor(u.pos.z)}`);
    count++;
  }

  // Tout le reste : une place à un étage disparu, une adresse qui n'existe plus. Les textes et les messages, eux, ne changent pas.
  const live = map.buildings.some((b) => RETIRED.test(b.id));
  const walk = (o: any): void => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    // Un pont qui n'est plus là : au sol.
    if (typeof o.x === 'number' && o.level && o.level < INSIDE && levelAt(map, o, o.level) !== o.level) { settleLevel(map, o); count++; }
    if ((o.level ?? 0) >= INSIDE) {
      if (typeof o.x === 'number' && !housed(map, o)) { Object.assign(o, nearestOpen(map, o)); delete o.level; count++; }
      if (typeof o.cx === 'number' && !housed(map, { x: o.cx + 0.5, z: o.cz + 0.5, level: o.level })) { const p = nearestOpen(map, { x: o.cx + 0.5, z: o.cz + 0.5 }); o.cx = Math.floor(p.x); o.cz = Math.floor(p.z); delete o.level; count++; }
    }
    if (typeof o.streetId === 'string' && !(o.streetId in places.streets)) { o.streetId = null; count++; }
    if (typeof o.districtId === 'string' && !(o.districtId in places.districts)) { o.districtId = null; count++; }
    // La routine d'une cible garde le sien : sa place suffit pour la jouer.
    if (typeof o.buildingId === 'string' && !buildings.has(o.buildingId) && o.type !== 'batiment' && o.from === undefined) { o.buildingId = null; count++; }
    if (o.attachment?.target?.type === 'batiment' && !buildings.has(o.attachment.target.buildingId)) { o.attachment = null; count++; }
    if (!live && typeof o.objectId === 'string' && RETIRED.test(o.objectId)) { o.objectId = null; count++; }
    if (o.memo && !live) for (const k of Object.keys(o.memo)) if (RETIRED.test(k) || (typeof o.memo[k] === 'string' && RETIRED.test(o.memo[k]))) { delete o.memo[k]; count++; }
    for (const k in o) if (k !== 'memo') walk(o[k]);
  };
  walk(state);
  return count;
}
