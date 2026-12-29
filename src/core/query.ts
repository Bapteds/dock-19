/** Petites fonctions partagées par tous les modules : lecture de l'état, géométrie, identifiants. */
import {
  BUSINESS_IDS, CELL_KINDS, GROUND_KINDS, MILESTONE_IDS, PLAYER_ID, ROOM_IDS,
  type BusinessId, type Cell, type CellKind, type CellRect, type CivicId, type Cost, type DistrictId, type EntityId, type Front, type GameState, type GroundKind,
  type Item, type Man, type MapDef, type MapObject, type MilestoneId, type MissionState, type RelayDef, type RoomId, type StreetId,
  type Unit, type Vec2, type Vehicle, type WayDef,
} from './types';
import { DISTRICTS, MILESTONES, STREETS } from '../data';
import { ORIGIN } from './lists';

/** Seule façon de créer un identifiant d'entité. */
export function newId(state: GameState): EntityId {
  return state.nextId++;
}

export function unitById(state: GameState, id: EntityId | null): Unit | null {
  if (id === null || !state.mission) return null;
  return state.mission.units.find((u) => u.id === id) ?? null;
}
/** Homme du clan, ou le personnage du joueur avec `PLAYER_ID`. */
export function manById(state: GameState, id: EntityId | null): Man | null {
  if (id === PLAYER_ID) return state.player.man;
  return id === null ? null : (state.men.find((m) => m.id === id) ?? null);
}
export function itemById(state: GameState, id: EntityId | null): Item | null {
  return id === null ? null : (state.items[id] ?? null);
}
/** Homme qui porte cet objet. */
export function ownerOf(state: GameState, itemId: EntityId): Man | null {
  const { player } = state;
  if (player.weapons.includes(itemId) || Object.values(player.man.equipment).includes(itemId)) return player.man;
  return state.men.find((m) => Object.values(m.equipment).includes(itemId)) ?? null;
}
/** Parti en mission à distance : ni sortie, ni mission du menu, ni renvoi. */
export function isAway(state: GameState, manId: EntityId): boolean {
  return state.remote.missions.some((m) => m.manIds.includes(manId));
}
export function isActive(unit: Unit): boolean {
  return unit.life === 'actif';
}
/**
 * V3. Le personnage est tombé pendant sa sortie : à terre, mort, ou ramené couché. À partir de là, plus aucun de ses hommes ne meurt.
 * Faux s'il s'est relevé, s'il est arrêté, et dans toute sortie ou mission sans lui.
 */
export function isChiefDown(state: GameState): boolean {
  const { mission, player } = state;
  if (!mission?.sortie?.player || typeof player.memo.prise === 'number') return false;
  const chief = mission.units.find((u) => u.manId === PLAYER_ID);
  return !!chief && !isActive(chief) && (chief.life !== 'parti' || chief.hp <= 0);
}
/** Équipe contre gang et police ; gang contre équipe, police et autre gang ; les civils n'ont pas d'ennemi. */
export function areHostile(a: Unit, b: Unit): boolean {
  if (a.faction === 'gang' && b.faction === 'gang') return a.gang !== b.gang;
  return a.faction !== b.faction && a.faction !== 'civil' && b.faction !== 'civil';
}

/** Moral et renforts du gang de cette rue : ceux de la mission, ou ceux de la rue pendant une sortie. */
export function frontOf(mission: MissionState, streetId: StreetId): Front {
  return mission.sortie ? mission.sortie.fronts[streetId] : mission;
}
/** Orientation d'un objet ou d'un bâtiment, en radians, dans le sens de `heading` : quart de tour et biais. */
export const turnOf = (o: Pick<MapObject, 'rot' | 'angle'>): number => (o.rot * Math.PI) / 2 + (o.angle ?? 0);
/** Point ramené dans le repère de `o.rect`, comme s'il n'avait pas de biais. */
export function untilt(o: Pick<MapObject, 'rect' | 'angle'>, p: Vec2): Vec2 {
  if (!o.angle) return p;
  const x = o.rect.cx + o.rect.w / 2, z = o.rect.cz + o.rect.d / 2, c = Math.cos(o.angle), s = Math.sin(o.angle), dx = p.x - x, dz = p.z - z;
  return { x: x + dx * c - dz * s, z: z + dx * s + dz * c };
}
/** Le contraire : un point de `o.rect` à sa vraie place sur la carte. */
export function tilt(o: Pick<MapObject, 'rect' | 'angle'>, p: Vec2): Vec2 {
  return o.angle ? untilt({ rect: o.rect, angle: -o.angle }, p) : p;
}
/** Le point est-il dans l'emprise, à `by` mètres près ? */
export const onPlacement = (o: Pick<MapObject, 'rect' | 'angle'>, p: Vec2, by = 0): boolean => {
  const q = untilt(o, p), r = o.rect;
  return q.x >= r.cx - by && q.z >= r.cz - by && q.x < r.cx + r.w + by && q.z < r.cz + r.d + by;
};
/** Rectangle aligné qui contient l'emprise en biais. */
export function boundsOf(o: Pick<MapObject, 'rect' | 'angle'>): { x0: number; z0: number; x1: number; z1: number } {
  const { cx, cz, w, d } = o.rect;
  if (!o.angle) return { x0: cx, z0: cz, x1: cx + w, z1: cz + d };
  const c = Math.abs(Math.cos(o.angle)), s = Math.abs(Math.sin(o.angle)), a = (w * c + d * s) / 2, b = (w * s + d * c) / 2, x = cx + w / 2, z = cz + d / 2;
  return { x0: x - a, z0: z - b, x1: x + a, z1: z + b };
}
/** Visite les cases que l'emprise remplit : toutes si elle est droite, celles dont le milieu est dedans si elle est en biais. */
export function cellsOf(o: Pick<MapObject, 'rect' | 'angle'>, visit: (cx: number, cz: number) => void): void {
  const { cx, cz, w, d } = o.rect;
  if (!o.angle) {
    for (let z = cz; z < cz + d; z++) for (let x = cx; x < cx + w; x++) visit(x, z);
    return;
  }
  const b = boundsOf(o);
  for (let z = Math.floor(b.z0); z < b.z1; z++) for (let x = Math.floor(b.x0); x < b.x1; x++) if (onPlacement(o, { x: x + 0.5, z: z + 0.5 })) visit(x, z);
}
const FACES: readonly Vec2[] = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];
/** Vers où regarde la façade, en vecteur d'un mètre. */
export const facing = (o: Pick<MapObject, 'rot' | 'angle'>): Vec2 => (o.angle ? { x: Math.sin(turnOf(o)), z: Math.cos(turnOf(o)) } : FACES[o.rot]);
/** Point à `ahead` mètres du milieu de la façade, décalé de `aside` le long d'elle. */
export function frontPoint(o: Pick<MapObject, 'rect' | 'rot' | 'angle'>, ahead: number, aside = 0): Vec2 {
  const f = FACES[o.rot], { cx, cz, w, d } = o.rect;
  return tilt(o, { x: cx + w / 2 + f.x * (w / 2 + ahead) + f.z * aside, z: cz + d / 2 + f.z * (d / 2 + ahead) - f.x * aside });
}
/** Distance d'un point à une ligne brisée. */
export function lineGap(points: readonly Vec2[], p: Vec2): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z, n = dx * dx + dz * dz;
    const t = n ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / n)) : 0;
    best = Math.min(best, (p.x - a.x - dx * t) ** 2 + (p.z - a.z - dz * t) ** 2);
  }
  return Math.sqrt(best);
}
/** Mètres jusqu'à une voie, trottoirs compris : 0 si on est dessus. */
export function wayGap(way: WayDef, p: Vec2): number {
  return way.lines ? Math.max(0, Math.min(...way.lines.map((l) => lineGap(l.points, p) - l.half))) : rectDistance(p, way.band);
}
const nearestBand = (map: MapDef, p: Vec2, ids: readonly StreetId[]): StreetId => {
  let best = ids[0], gap = Infinity;
  for (const id of ids) {
    const d = rectDistance(p, map.streets[id].band);
    if (d < gap) { best = id; gap = d; }
  }
  return best;
};
const insideRect = (r: CellRect, p: Vec2) => p.x >= r.cx && p.z >= r.cz && p.x < r.cx + r.w && p.z < r.cz + r.d;
/** Dans un contour fermé. */
export function inContour(points: readonly Vec2[], p: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}
/** Toujours une rue, même à l'autre bout de la ville : pour rattacher un homme à des postes. Pour savoir où l'on est : `streetAt`. */
export const nearestStreet = (map: MapDef, p: Vec2): StreetId => streetAt(map, p) ?? nearestBand(map, p, map.streetIds);
/** Plus loin que cela de sa chaussée, on n'est plus dans une rue à prendre d'un quartier neuf. */
const STREET_REACH = 35;
/**
 * Rue à prendre où l'on est, ou RIEN : la plupart des rues de la grande ville n'en sont pas. Dans la vieille ville, comme toujours, la plus
 * proche. Ailleurs, celle dont la chaussée est à moins de 35 m, dans le même quartier. Pour un nom à écrire : `placeAt`.
 */
export function streetAt(map: MapDef, p: Vec2): StreetId | null {
  if (insideRect(map.origin, p)) return nearestBand(map, p, ORIGIN.streets);
  const id = districtAt(map, p), quarter = id === null ? undefined : map.districts.find((d) => d.id === id);
  let best: StreetId | null = null, gap = STREET_REACH;
  for (const s of quarter?.streetIds ?? []) {
    const way = map.ways.find((w) => w.streetId === s), d = way ? wayGap(way, p) : rectDistance(p, map.streets[s].band);
    if (d < gap) { best = s; gap = d; }
  }
  return best;
}
/** Quartier d'un point, ou RIEN : hors quartier, sur l'autoroute, à la campagne. */
export function districtAt(map: MapDef, p: Vec2): DistrictId | null {
  if (insideRect(map.origin, p)) return map.streets[nearestBand(map, p, ORIGIN.streets)].districtId;
  return map.districts.find((d) => d.contour && inContour(d.contour, p))?.id ?? null;
}
/** Voie nommée la plus proche, à moins de `reach` mètres. */
export function wayAt(map: MapDef, p: Vec2, reach = 60): WayDef | null {
  let best: WayDef | null = null, gap = reach;
  for (const w of map.ways) {
    const b = w.band;
    if (p.x < b.cx - gap || p.z < b.cz - gap || p.x > b.cx + b.w + gap || p.z > b.cz + b.d + gap) continue;
    const d = wayGap(w, p);
    if (d < gap) { best = w; gap = d; }
  }
  return best;
}
/** Le nom de l'endroit, à écrire dans un texte : sa rue, sinon son quartier, sinon la campagne. Jamais vide. */
export function placeAt(map: MapDef, p: Vec2): string {
  const street = streetAt(map, p);
  if (street) return STREETS[street].name;
  const id = districtAt(map, p);
  return wayAt(map, p)?.name ?? (id ? DISTRICTS[id].name : 'La campagne');
}
/** Un lieu gardé dans la partie : sa rue à prendre, sinon sa position, sinon son quartier. */
export interface Where { streetId: StreetId | null; pos?: Vec2 | null; door?: Vec2; districtId?: DistrictId | null }
/** Son nom, tel qu'écrit sur la carte. */
export function placeOf(map: MapDef, w: Where): string {
  if (w.streetId !== null) return STREETS[w.streetId].name;
  const pos = w.pos ?? w.door;
  return pos ? placeAt(map, pos) : w.districtId ? DISTRICTS[w.districtId].name : 'La campagne';
}
/** Un nom de lieu masculin, avec ou sans son article : quai, boulevard, chemin. Les autres voies sont féminines : rue, allée, avenue, place, route. */
const MASCULINE = /^(le |((grand|petit|vieux) )?(quai|boulevard|chemin|rond-point|pont|quartier|port|centre|parc|tunnel|passage|cours|square|sentier|tour|parvis)(?=[ -]|$))/i;
/** Accorde un mot avec un nom de lieu : « Quai des Brumes, tenu », « Allée du Stade, tenue ». */
export const agreeWith = (name: string, word: string): string => (MASCULINE.test(name) ? word : `${word}e`);
/** Le même dans une phrase : « la rue du Casino », « le quai des Brumes », « l'avenue Centrale », « la campagne ». */
export function inSentence(name: string): string {
  const low = name.charAt(0).toLowerCase() + name.slice(1);
  if (/^(les?|la) |^l'/.test(low)) return low;
  return /^[aeiouéèê]/.test(low) ? `l'${low}` : `${MASCULINE.test(low) ? 'le' : 'la'} ${low}`;
}
/** Relais utilisables : ceux des rues tenues. La planque, elle, l'est toujours. */
export function openRelays(state: GameState, map: MapDef): RelayDef[] {
  return map.relays.filter((r) => state.streets[r.streetId].owner === 'joueur');
}
export function vehicleById(state: GameState, id: EntityId | null): Vehicle | null {
  return id === null ? null : (state.traffic.vehicles.find((v) => v.id === id) ?? null);
}

/**
 * Contenu à montrer et à compter. Sur la carte de la V1, seulement celui de la V1 : rien ne promet un quartier absent.
 * Tout s'ouvre dès que `getMap()` rend la ville entière.
 */
export function content(map: MapDef): { businesses: readonly BusinessId[]; rooms: readonly RoomId[]; milestones: readonly MilestoneId[] } {
  return map.id === 'ville' ? (V4_OPEN ? FULL : V3) : V1;
}
/**
 * Systèmes de la V4, sauf la carte (`nav`), ouverte dès la vague 2. Vrai depuis la fin de la vague 3. À faux : aucune étape, commande
 * refusée (`verrouille`), aucun jalon, aucun texte, aucun tirage.
 */
export let V4_OPEN = true;
/** Pour les outils : `openV4(false)` rejoue les règles de la V3. Jamais dans le jeu. */
export function openV4(open = true): void {
  V4_OPEN = open;
}
/**
 * Téléphone. Ouvert depuis la fin de sa vague 4 : `/?tel` ne change plus rien. À faux (`openPhone(false)`, pour les outils) : aucune étape,
 * commande refusée (`verrouille`), touche sans effet, rien à l'écran, aucun tirage.
 */
export let PHONE_OPEN = true;
export function openPhone(open = true): void {
  PHONE_OPEN = open;
}
/** V4. Lieu public où se joue la scène (`world.enterCivic`), null en ville et dans une mission du menu. */
export function civicOf(state: GameState): CivicId | null {
  return state.mission?.sortie?.civic ?? null;
}
/** Un jalon `soon` est écrit mais pas encore jouable : ni affiché, ni gagné. */
const FULL = { businesses: BUSINESS_IDS, rooms: ROOM_IDS, milestones: MILESTONE_IDS.filter((id) => !MILESTONES[id].soon) };
const V3 = { ...FULL, milestones: MILESTONE_IDS.slice(0, 35) };
const V1 = { businesses: BUSINESS_IDS.slice(0, 2), rooms: ROOM_IDS.slice(0, 3), milestones: MILESTONE_IDS.slice(0, 8) };

// --- Cases de la carte. Seul endroit où l'on calcule un index : l'origine de la carte n'est pas (0 ; 0). -----------------

type Frame = Pick<MapDef, 'x0' | 'z0' | 'width' | 'depth'>;
/** Le point, ou la case de ce coin, est dans la carte. */
export function inMap(map: Frame, x: number, z: number): boolean {
  return x >= map.x0 && z >= map.z0 && x < map.x0 + map.width && z < map.z0 + map.depth;
}
/** Rang d'une case dans `map.cells` et `map.ground`. Ne vérifie rien : `inMap` d'abord si la case peut être dehors. */
export function cellIndex(map: Frame, cx: number, cz: number): number {
  return (cz - map.z0) * map.width + cx - map.x0;
}
/** Case sous un point. Hors de la carte : un mur. */
export function cellAt(map: MapDef, x: number, z: number): CellKind {
  return inMap(map, x, z) ? CELL_KINDS[map.cells[cellIndex(map, Math.floor(x), Math.floor(z))]] : 'mur';
}
/** Sol sous un point. Hors de la carte : de l'eau. */
export function groundAt(map: MapDef, x: number, z: number): GroundKind {
  return inMap(map, x, z) ? GROUND_KINDS[map.ground[cellIndex(map, Math.floor(x), Math.floor(z))]] : 'eau';
}
/** Ramène un point dans la carte, à `margin` mètres du bord au moins. */
export function intoMap(map: Frame, p: Vec2, margin = 0): Vec2 {
  return { x: clamp(p.x, map.x0 + margin, map.x0 + map.width - margin), z: clamp(p.z, map.z0 + margin, map.z0 + map.depth - margin) };
}
/** La carte entière. */
export function mapRect(map: Frame): CellRect {
  return { cx: map.x0, cz: map.z0, w: map.width, d: map.depth };
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
/** `Vec2.level` dans un immeuble : 10 dans le hall, 11 au premier étage. Voir `world/sheet.ts`. */
export const INSIDE = 10;
/** Dans un étage d'immeuble : la rue n'existe plus pour lui. */
export const isUpstairs = (p: Vec2): boolean => (p.level ?? 0) >= INSIDE;
export function toCell(p: Vec2): Cell {
  // Dans un étage, la case est centrée sur le point : la grille y est tournée, voir `Cell`.
  return isUpstairs(p) ? { cx: p.x - 0.5, cz: p.z - 0.5, level: p.level } : { cx: Math.floor(p.x), cz: Math.floor(p.z) };
}
export function cellCenter(c: Cell): Vec2 {
  const p: Vec2 = { x: c.cx + 0.5, z: c.cz + 0.5 };
  if (c.level !== undefined) p.level = c.level;
  return p;
}
export function rectCenter(r: CellRect): Vec2 {
  return { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
}
/** Distance d'un point à un rectangle, 0 dedans. */
export function rectDistance(p: Vec2, r: CellRect): number {
  return Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d));
}
export function inRect(p: Vec2, r: CellRect): boolean {
  return p.x >= r.cx && p.x < r.cx + r.w && p.z >= r.cz && p.z < r.cz + r.d;
}
/** Angle d'un vers l'autre ; 0 = +Z, sens de rotation.y dans Three.js. */
export function headingTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}
/** Écart signé entre deux angles, dans [-π, π]. */
export function angleDelta(from: number, to: number): number {
  const d = (to - from) % (2 * Math.PI);
  return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d;
}
export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function canAfford(state: GameState, cost: Cost): boolean {
  const r = state.resources;
  return r.money >= cost.money && r.materials >= cost.materials
    && r.influence >= cost.influence && r.parts >= cost.parts;
}
export function noCost(): Cost {
  return { money: 0, materials: 0, influence: 0, parts: 0 };
}

/** Couleur d'une voiture garée : toujours la même pour un même objet de la carte, avant et après le vol. */
export function parkedTint(objectId: string, tints: number): number {
  let h = 7;
  for (let i = 0; i < objectId.length; i++) h = Math.imul(h ^ objectId.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 15)) >>> 0) % tints;
}

/** Plaque inventée, unique : tirée du numéro de la voiture, sans tirage. */
export function plateOf(id: EntityId): string {
  const n = (Math.imul(id, 7919) >>> 0) % 676000, letters = Math.floor(n / 1000);
  return `${String.fromCharCode(65 + Math.floor(letters / 26), 65 + (letters % 26))}-${String(n % 1000).padStart(3, '0')}-${id % 100}`;
}
