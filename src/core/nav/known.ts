/** Ce que le joueur connaît de la ville, et ce que lui et ses hommes découvrent en passant. */
import { NAV } from '../../data';
import { contractMarks } from '../contracts';
import { knownCases } from '../crime';
import { legacyBonus } from '../economy/legacy';
import { personOf, personOfUnit } from '../npc';
import { V4_OPEN, civicOf, distance, districtAt, inRect, isActive, isUpstairs, openRelays, rectCenter, rectDistance } from '../query';
import type { CivicDef, DistrictId, EntityId, GameState, MapDef, Memory, MissionKind, Person, SimContext, Vec2 } from '../types';
import { civicLayout, getMap, interiorOf, ontoPlan, sheetOf } from '../world';

/** Quartier d'un point, d'après les limites de la carte. null : hors quartier. */
export function districtOf(map: MapDef, p: Vec2): DistrictId | null {
  if (!inRect(p, map.origin)) return districtAt(map, p);
  return map.districts.filter((d) => !d.contour).reduce((a, b) => (rectDistance(p, b.rect) < rectDistance(p, a.rect) ? b : a)).id;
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

/** Partie venue de la V3, ou amélioration « La mémoire des rues » : rien n'est à découvrir. */
const knowsAll = (state: GameState): boolean => state.nav.allKnown || (V4_OPEN && legacyBonus(state, 'carte_connue') > 0);

/** Les lieux découverts, pour demander vite : la ville en a plus de mille. */
const sets = new WeakMap<readonly string[], { count: number; ids: ReadonlySet<string> }>();
function found({ nav: { places } }: GameState): ReadonlySet<string> {
  let own = sets.get(places);
  if (own?.count !== places.length) sets.set(places, (own = { count: places.length, ids: new Set(places) }));
  return own.ids;
}
/** Pendant un coup, son lieu est connu. */
const COUPS: ReadonlySet<string> = new Set<MissionKind>(['entrepot', 'bijouterie', 'train_fret', 'coffre_banque', 'vente_encheres']);
/** Ce bâtiment est connu du joueur : à afficher sur la carte. La prison, sans bâtiment, a son `CivicId` pour nom. */
export function isPlaceKnown(state: GameState, buildingId: string): boolean {
  if (knowsAll(state) || found(state).has(buildingId)) return true;
  const map = getMap();
  // Toujours connus : la planque, le premier coup, ce qu'il possède, et là où il a envoyé ses hommes.
  if (buildingId === map.hideout.buildingId || buildingId === map.heist.buildingId) return true;
  if (openRelays(state, map).some((r) => r.buildingId === buildingId)) return true;
  if (map.properties.some((p) => p.buildingId === buildingId && state.estate.list[p.id]?.tenure !== 'aucune')) return true;
  if (map.sites.some((s) => s.buildingId === buildingId && state.mission?.streetId === s.streetId && COUPS.has(state.mission.kind))) return true;
  return state.remote.missions.some(({ target: t }) => (t.type === 'maison' ? t.homeId.split('/')[0] === buildingId
    : t.type === 'commerce' && map.shops.some((s) => s.id === t.shopId && s.buildingId === buildingId)));
}
/** Quartier inconnu : seulement ses grandes rues. Hors quartier (null), rien n'est à découvrir. */
export function isDistrictKnown(state: GameState, districtId: DistrictId | null): boolean {
  if (districtId === null) return true;
  const { nav, streets } = state, map = getMap();
  return knowsAll(state) || nav.districts.includes(districtId) || map.streets[map.hideout.streetId].districtId === districtId
    || map.districts.some((d) => d.id === districtId && d.streetIds.some((id) => streets[id].owner === 'joueur'));
}
/** Bâtiments d'un quartier où il y a quelque chose à voir. */
const inside = new WeakMap<MapDef, Map<DistrictId, string[]>>();
function placesIn(map: MapDef, districtId: DistrictId): readonly string[] {
  let all = inside.get(map);
  if (!all) {
    inside.set(map, (all = new Map()));
    for (const b of map.buildings) if (b.districtId && withDoor(map).has(b.id)) { const list = all.get(b.districtId); if (list) list.push(b.id); else all.set(b.districtId, [b.id]); }
  }
  return all.get(districtId) ?? [];
}
/** Lieu public posé hors de tout bâtiment : la prison. */
const lone = (map: MapDef): CivicDef[] => (V4_OPEN ? map.civics.filter((c) => c.buildingId === null) : []);
/** Un informateur n'a plus rien à apprendre sur ce quartier. */
export const isFullyKnown = (state: GameState, districtId: DistrictId): boolean =>
  isDistrictKnown(state, districtId) && placesIn(getMap(), districtId).every((id) => isPlaceKnown(state, id));

export function revealDistrict(ctx: SimContext, districtId: DistrictId): void {
  const { nav } = ctx.state;
  if (!nav.districts.includes(districtId)) nav.districts.push(districtId);
  for (const id of placesIn(ctx.map, districtId)) if (!nav.places.includes(id)) nav.places.push(id);
  for (const c of lone(ctx.map)) if (districtOf(ctx.map, c.doorOutside) === districtId && !nav.places.includes(c.id)) nav.places.push(c.id);
  ctx.emit({ type: 'district_found', districtId, byIntel: true });
}

/** Ce que voient les hommes de l'équipe là où ils sont. */
export function discover(ctx: SimContext): void {
  const { state, map } = ctx, { nav, mission } = state;
  const crew = mission?.units.filter((u) => u.faction === 'equipe' && isActive(u)) ?? [];
  if (!crew.length) return;
  for (const u of crew) {
    const id = districtOf(map, u.pos);
    if (id === null || nav.districts.includes(id)) continue;
    const fresh = !isDistrictKnown(state, id);
    nav.districts.push(id);
    if (fresh) ctx.emit({ type: 'district_found', districtId: id, byIntel: false });
  }
  if (knowsAll(state)) return;
  for (const c of lone(map)) {
    if (nav.places.includes(c.id) || !crew.some((u) => rectDistance(u.pos, c.rect) <= NAV.discoverRange)) continue;
    nav.places.push(c.id);
    ctx.emit({ type: 'place_found', buildingId: c.id, pos: { ...c.doorOutside } });
  }
  for (const b of map.buildings) {
    if (!crew.some((u) => rectDistance(u.pos, b.rect) <= NAV.discoverRange) || nav.places.includes(b.id) || !withDoor(map).has(b.id)) continue;
    const fresh = !isPlaceKnown(state, b.id);
    nav.places.push(b.id);
    if (fresh) ctx.emit({ type: 'place_found', buildingId: b.id, pos: rectCenter(b.rect) });
  }
}
/** Pièces vues : celle où il est, et celle dont il passe la porte. Un lieu public est rangé sous son `CivicId`, un étage d'immeuble sous `<immeuble>/<étage>`. */
export function lookAround(ctx: SimContext, p: Vec2): void {
  const { state, map } = ctx, { homes, nav } = state, open = isUpstairs(p) ? sheetOf(state, map) : null, civic = open ? null : civicOf(state);
  const plan = open ? open.plan : civic ? civicLayout(civic) : homes.active?.enteredBy && !homes.active.homeId.includes('/') ? interiorOf(map, homes.active.homeId) : null;
  if (!plan) return;
  const key = open ? `${open.tower.id}/${open.sheet.floor}` : civic ?? homes.active!.homeId, seen = (nav.rooms[key] ??= []);
  // Le plan d'un immeuble est droit, dans son propre repère.
  const at = open ? ontoPlan(open.tower, p) : p;
  plan.rooms.forEach(({ rect }, i) => { if (!seen.includes(i) && (inRect(at, rect) || rectDistance(at, rect) < 0.6)) seen.push(i); });
  if (!seen.length) delete nav.rooms[key];
}

// --- Gens --------------------------------------------------------------------------------------

/** Un face à face : le menacer, ou racketter son commerce. Après ça, il sait qui c'est. Ni un témoin caché, ni un voisin qui en a entendu parler. */
const met = (key: string, m: Memory): boolean =>
  m.aboutPlayer && m.hops === 0 && (m.kind === 'racket' || (m.kind === 'menace' && m.personId?.split('~')[0] === key));
/** Habitants dont le joueur connaît le nom : rencontrés, témoins d'une affaire qu'on lui a racontée, ou venus le prévenir. */
export function knownPeople(state: GameState): string[] {
  if (!V4_OPEN) return [];
  const out = new Set<string>();
  for (const [id, p] of Object.entries(state.people.list)) {
    if (p.fate === 'vivant' && p.memories.some((m) => met(id, m))) out.add(p.generation ? `${id}~${p.generation}` : id);
  }
  for (const c of knownCases(state)) for (const k of c.clues) if (k.known && k.kind === 'temoin' && k.ref) out.add(k.ref);
  for (const v of state.contracts.vengeances) if (v.stage !== 'colere' && v.personId) out.add(v.personId);
  return [...out].filter((id) => personOf(state, id) !== null);
}
/** Un habitant que ses hommes ou lui ont sous les yeux. `id` : son passant, ou son unité. */
export function sightOf(state: GameState, personId: string): { id: EntityId; pos: Vec2 } | null {
  const { mission, crowd } = state, body = crowd.walkers.find((w) => w.personId === personId) ?? mission?.units.find((u) => u.faction === 'civil' && isActive(u) && personOfUnit(state, u.id) === personId);
  return body && inSight(state, body.pos) ? { id: body.id, pos: body.pos } : null;
}
/** Nom de l'habitant que joue ce passant ou cette unité, null pour un inconnu. */
export function personIdOf(state: GameState, id: EntityId): string | null {
  return state.crowd.walkers.find((w) => w.id === id)?.personId ?? personOfUnit(state, id);
}
const inSight = (state: GameState, p: Vec2): boolean =>
  state.mission?.units.some((u) => u.faction === 'equipe' && isActive(u) && distance(u.pos, p) <= NAV.personRange) ?? false;
/** Où il habite, si le joueur connaît l'endroit. */
export function homeOf(state: GameState, person: Person): string | null {
  return isPlaceKnown(state, person.buildingId) ? person.buildingId : null;
}
/**
 * Où est maintenant celui que l'itinéraire suit, hors de l'équipe : la cible d'un contrat (numéro du contrat), ou un habitant en
 * vue (numéro de son passant ou de son unité). null dès qu'on ne le sait plus.
 */
export function quarryAt(state: GameState, id: EntityId): Vec2 | null {
  if (!V4_OPEN) return null;
  const mark = contractMarks(state).find((m) => m.contractId === id && m.what === 'cible');
  if (mark) return mark.pos;
  const body = state.crowd.walkers.find((w) => w.id === id) ?? state.mission?.units.find((u) => u.id === id && u.faction === 'civil');
  if (body) return inSight(state, body.pos) ? body.pos : null;
  // Le passant est devenu une unité, ou l'inverse : même nom, autre numéro.
  const { suivi, suiviNom } = state.nav.memo;
  return suivi === id && typeof suiviNom === 'string' ? sightOf(state, suiviNom)?.pos ?? null : null;
}
