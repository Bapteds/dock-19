/**
 * La ville a changé depuis la sauvegarde : ce qui désigne un quartier, une rue, un immeuble ou un objet disparu est retiré ou détaché. Rien de
 * ce qui appartient au joueur ne s'en va : qui était à un étage disparu se retrouve dehors, au sol, sur la place libre et accessible la plus
 * proche ; un pont disparu laisse au sol. Les autres places (façade reculée, nouvelle rue) sont l'affaire de `world/settle.ts`, juste après, par `createSim`.
 * Sans effet, au bit près, quand la partie et la ville vont ensemble.
 */
import { INSIDE, nearestStreet } from '../core/query';
import { BUSINESS_IDS, type GameState, type MapDef, type SellerId, type Unit, type Vec2 } from '../core/types';
import { homeById, newPlaces, ontoPlan, towerById, venueById } from '../core/world';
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
  const { mission, homes, nav, traffic, npc, crime } = state;

  for (const key of ['streets', 'districts', 'shops', 'sites'] as const) for (const id of Object.keys(state[key])) if (!(id in places[key])) { delete state[key][id]; count++; }
  if (mission?.sortie) for (const id of Object.keys(mission.sortie.fronts)) if (!(id in places.streets)) { delete mission.sortie.fronts[id]; count++; }
  nav.districts = only(nav.districts, (id) => id in places.districts);
  nav.places = only(nav.places, (id) => buildings.has(id));
  // Pièces vues : une maison, un lieu public, un appartement ou un étage, `<immeuble>/<étage>`.
  const isFloor = (key: string): boolean => { const [id, floor, more] = key.split('/'), t = more === undefined ? towerById(map, id) : null; return !!t && /^\d+$/.test(floor) && Number(floor) <= t.floors; };
  for (const id of Object.keys(nav.rooms)) if (!buildings.has(id) && !homeById(map, id) && !isFloor(id)) { delete nav.rooms[id]; count++; }
  if (nav.target?.type === 'batiment' && !buildings.has(nav.target.buildingId) && !homeById(map, nav.target.buildingId)) { nav.target = null; count++; }
  traffic.takenObjects = only(traffic.takenObjects, (id) => objects.has(id));
  if (traffic.knocked) traffic.knocked = only(traffic.knocked, (k) => objects.has(k.id));
  for (const v of traffic.vehicles) if (typeof v.memo.objet === 'string' && !objects.has(v.memo.objet)) { delete v.memo.objet; count++; }
  if (homes.scoutingId !== null && !homeById(map, homes.scoutingId)) { homes.scoutingId = null; count++; }
  if (homes.active && !homeById(map, homes.active.homeId)) { homes.active = null; count++; }
  if (mission && !(mission.streetId in places.streets)) { mission.streetId = nearestStreet(map, mission.units[0]?.pos ?? map.hideout.vehicleSpawn.pos); count++; }
  for (const u of mission?.units ?? []) {
    if (u.ai && !(u.ai.streetId in places.streets)) { u.ai.streetId = nearestStreet(map, u.pos); count++; }
    if (u.order?.type === 'monter' && typeof u.order.vehicle === 'string' && !objects.has(u.order.vehicle)) { u.order = null; u.path = []; count++; }
  }

  // Immeubles disparus : leurs portes, leurs voisins, les traces d'un vol. Ce que le joueur a posé dans un logement (`homes.added`) reste écrit.
  for (const id of Object.keys(homes.list)) if (id.includes('/') && !towerById(map, id.split('/')[0])) { delete homes.list[id]; count++; }
  for (const id of Object.keys(homes.towers ?? {})) if (!towerById(map, id)) { delete homes.towers![id]; count++; }
  if (homes.towers && !Object.keys(homes.towers).length) delete homes.towers;
  if (homes.hall && !towerById(map, homes.hall.towerId)) { delete homes.hall; count++; }
  for (const id of Object.keys(npc.neighbours ?? {})) if (!towerById(map, id.split('/')[0])) { delete npc.neighbours![id]; count++; }
  if (npc.neighbours && !Object.keys(npc.neighbours).length) delete npc.neighbours;
  for (const c of crime.cases) if (c.homeId !== undefined && !homeById(map, c.homeId)) { delete c.homeId; count++; }
  for (const t of crime.traces) if (t.homeId !== undefined && !homeById(map, t.homeId)) { delete t.homeId; count++; }
  for (const b of npc.bodies) if (b.homeId?.includes('/') && !homeById(map, b.homeId)) { b.homeId = null; count++; }

  // Lieux disparus : la chambre et sa clé, le vendeur et son stock, ce qui s'y blanchissait. L'argent sale pas encore blanchi reste dans `finance.dirty`.
  for (const [id, marks] of Object.entries(homes.venues ?? {})) {
    if (marks.room && !(venueById(map, id) && homeById(map, marks.room.homeId))) { const { homeId } = marks.room; state.player.keys = state.player.keys.filter((k) => k !== homeId); delete marks.room; count++; }
    if (!venueById(map, id)) { delete homes.venues![id]; count++; }
  }
  if (homes.venues && !Object.keys(homes.venues).length) delete homes.venues;
  const { estate, finance } = state, sells = (id: SellerId): boolean => !!map.venues?.some((v) => (id === 'casse' ? v.kind === 'casse' : v.dealerId === id));
  for (const id of Object.keys(estate.dealers ?? {}) as SellerId[]) if (!sells(id)) { delete estate.dealers![id]; count++; }
  if (estate.dealers && !Object.keys(estate.dealers).length) delete estate.dealers;
  if (estate.testDrive && !sells(estate.testDrive.dealerId)) {
    // Plus personne à qui la rendre : il la garde, avec ce qu'il y a dedans, sans que ce soit un vol. Le vendeur n'est plus là.
    const { sellerId } = estate.testDrive;
    delete estate.testDrive;
    for (const v of traffic.vehicles) v.seats = v.seats.map((id) => (id === sellerId ? null : id));
    if (mission) mission.units = mission.units.filter((u) => u.id !== sellerId);
    count++;
  }
  for (const id of Object.keys(finance.launder)) if (!(BUSINESS_IDS as readonly string[]).includes(id) && !(id in estate.list) && !venueById(map, id)) { delete finance.launder[id]; count++; }

  // Entre deux étages d'un immeuble qui n'est plus là, ou vers un étage qu'il n'a plus : retour parmi les autres, à la rue.
  const evicted = new Set<Unit>();
  if (homes.trips) {
    const left = homes.trips.filter((t) => { const at = towerById(map, t.towerId); return !!at && Math.max(t.from ?? 0, t.to ?? 0) <= at.floors; });
    for (const t of homes.trips) if (!left.includes(t)) { count++; if (mission && !mission.units.some((u) => u.id === t.unit.id)) { mission.units.push(t.unit); evicted.add(t.unit); } }
    if (left.length) homes.trips = left; else delete homes.trips;
  }

  // L'étage ouvert n'existe plus : dehors, chacun sur sa case, le personnage servi le premier.
  const tower = homes.sheet && towerById(map, homes.sheet.towerId);
  if (homes.sheet && !(tower && homes.sheet.floor <= tower.floors)) { delete homes.sheet; count++; }
  const taken = new Set<string>();
  // Un corps ou un blessé reste à son étage quand il se ferme. Les autres n'y sont que s'il est ouvert.
  const outside = (u: Unit): boolean => (u.pos.level ?? 0) >= INSIDE && !((homes.sheet || u.life !== 'actif') && housed(map, u.pos) && !evicted.has(u));
  // Personne ne marche sur un pont : on en descend au sol.
  for (const u of mission?.units ?? []) if (u.vehicleId === null && u.pos.level && u.pos.level < INSIDE) { delete u.pos.level; delete u.prevPos.level; count++; }
  for (const u of [...mission?.units ?? []].sort((a, b) => Number(b.manId === -1) - Number(a.manId === -1))) {
    if (u.vehicleId !== null || !outside(u)) continue;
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
    if (typeof o.buildingId === 'string' && !buildings.has(o.buildingId) && !homeById(map, o.buildingId) && o.type !== 'batiment' && o.from === undefined) { o.buildingId = null; count++; }
    if (o.attachment?.target?.type === 'batiment' && !buildings.has(o.attachment.target.buildingId) && !homeById(map, o.attachment.target.buildingId)) { o.attachment = null; count++; }
    if (!live && typeof o.objectId === 'string' && RETIRED.test(o.objectId)) { o.objectId = null; count++; }
    if (o.memo && !live) for (const k of Object.keys(o.memo)) if (RETIRED.test(k) || (typeof o.memo[k] === 'string' && RETIRED.test(o.memo[k]))) { delete o.memo[k]; count++; }
    for (const k in o) if (k !== 'memo') walk(o[k]);
  };
  walk(state);
  return count;
}
