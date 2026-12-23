/** Ce que le joueur connaît de la ville, et ce que lui et ses hommes découvrent en passant. */
import { NAV } from '../../data';
import { inRect, isActive, openRelays, rectCenter, rectDistance } from '../query';
import type { DistrictId, GameState, MapDef, SimContext, Vec2 } from '../types';
import { getMap, interiorOf } from '../world';

/** Quartier d'un point, d'après les limites de la carte. */
export function districtOf(map: MapDef, p: Vec2): DistrictId {
  return map.districts.reduce((a, b) => (rectDistance(p, b.rect) < rectDistance(p, a.rect) ? b : a)).id;
}

const doors = new WeakMap<MapDef, ReadonlySet<string>>();
/** Bâtiments où l'on entre : ni conteneur, ni grue, ni bateau. */
function withDoor(map: MapDef): ReadonlySet<string> {
  let set = doors.get(map);
  if (!set) doors.set(map, (set = new Set(map.entrances.map((e) => e.buildingId))));
  return set;
}
/** Le bâtiment d'un point, à `slack` mètres près : un service se tient devant sa porte. */
export function buildingAt(map: MapDef, p: Vec2, slack = 0): string | null {
  let best: string | null = null, gap = slack + 1e-6;
  for (const b of map.buildings) {
    const d = rectDistance(p, b.rect);
    if (d < gap) { best = b.id; gap = d; }
  }
  return best;
}

/** Ce bâtiment est connu du joueur : à afficher sur la carte. */
export function isPlaceKnown(state: GameState, buildingId: string): boolean {
  const { nav } = state;
  if (nav.allKnown || nav.places.includes(buildingId)) return true;
  const map = getMap();
  // Toujours connus : la planque, le premier coup, ce qu'il possède, et là où il a envoyé ses hommes.
  if (buildingId === map.hideout.buildingId || buildingId === map.heist.buildingId) return true;
  if (openRelays(state, map).some((r) => r.buildingId === buildingId)) return true;
  if (map.properties.some((p) => p.buildingId === buildingId && state.estate.list[p.id]?.tenure !== 'aucune')) return true;
  if (map.sites.some((s) => s.buildingId === buildingId && state.mission?.streetId === s.streetId && (state.mission.kind === 'entrepot' || state.mission.kind === 'bijouterie'))) return true;
  return state.remote.missions.some(({ target: t }) => (t.type === 'maison' ? t.homeId === buildingId
    : t.type === 'commerce' && map.shops.some((s) => s.id === t.shopId && s.buildingId === buildingId)));
}
/** Quartier inconnu : seulement ses grandes rues. */
export function isDistrictKnown(state: GameState, districtId: DistrictId): boolean {
  const { nav, streets } = state, map = getMap();
  return nav.allKnown || nav.districts.includes(districtId) || map.streets[map.hideout.streetId].districtId === districtId
    || map.districts.some((d) => d.id === districtId && d.streetIds.some((id) => streets[id].owner === 'joueur'));
}
/** Bâtiments d'un quartier où il y a quelque chose à voir. */
const placesIn = (map: MapDef, districtId: DistrictId): string[] =>
  map.buildings.filter((b) => withDoor(map).has(b.id) && districtOf(map, rectCenter(b.rect)) === districtId).map((b) => b.id);
/** Un informateur n'a plus rien à apprendre sur ce quartier. */
export const isFullyKnown = (state: GameState, districtId: DistrictId): boolean =>
  isDistrictKnown(state, districtId) && placesIn(getMap(), districtId).every((id) => isPlaceKnown(state, id));

export function revealDistrict(ctx: SimContext, districtId: DistrictId): void {
  const { nav } = ctx.state;
  if (!nav.districts.includes(districtId)) nav.districts.push(districtId);
  for (const id of placesIn(ctx.map, districtId)) if (!nav.places.includes(id)) nav.places.push(id);
  ctx.emit({ type: 'district_found', districtId, byIntel: true });
}

/** Ce que voient les hommes de l'équipe là où ils sont. */
export function discover(ctx: SimContext): void {
  const { state, map } = ctx, { nav, mission } = state;
  const crew = mission?.units.filter((u) => u.faction === 'equipe' && isActive(u)) ?? [];
  if (!crew.length) return;
  for (const u of crew) {
    const id = districtOf(map, u.pos);
    if (nav.districts.includes(id)) continue;
    const fresh = !isDistrictKnown(state, id);
    nav.districts.push(id);
    if (fresh) ctx.emit({ type: 'district_found', districtId: id, byIntel: false });
  }
  if (nav.allKnown) return;
  for (const b of map.buildings) {
    if (!withDoor(map).has(b.id) || nav.places.includes(b.id) || !crew.some((u) => rectDistance(u.pos, b.rect) <= NAV.discoverRange)) continue;
    const fresh = !isPlaceKnown(state, b.id);
    nav.places.push(b.id);
    if (fresh) ctx.emit({ type: 'place_found', buildingId: b.id, pos: rectCenter(b.rect) });
  }
}
/** Pièces vues : celle où il est, et celle dont il passe la porte. */
export function lookAround(ctx: SimContext, p: Vec2): void {
  const { homes, nav } = ctx.state, { active } = homes;
  const plan = active?.enteredBy ? interiorOf(ctx.map, active.homeId) : null;
  if (!plan) return;
  const seen = (nav.rooms[plan.homeId] ??= []);
  plan.rooms.forEach(({ rect }, i) => { if (!seen.includes(i) && (inRect(p, rect) || rectDistance(p, rect) < 0.6)) seen.push(i); });
  if (!seen.length) delete nav.rooms[plan.homeId];
}
