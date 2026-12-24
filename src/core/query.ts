/** Petites fonctions partagées par tous les modules : lecture de l'état, géométrie, identifiants. */
import {
  BUSINESS_IDS, MILESTONE_IDS, PLAYER_ID, ROOM_IDS,
  type BusinessId, type Cell, type CellRect, type CivicId, type Cost, type DistrictId, type EntityId, type Front, type GameState,
  type Item, type Man, type MapDef, type MilestoneId, type MissionState, type RelayDef, type RoomId, type StreetId,
  type Unit, type Vec2, type Vehicle,
} from './types';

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
/** Rue la plus proche d'un point, 0 m si on est dessus. À égalité, la première de la carte. */
export function streetAt(map: MapDef, p: Vec2): StreetId {
  let best = map.streetIds[0], gap = Infinity;
  for (const id of map.streetIds) {
    const d = rectDistance(p, map.streets[id].band);
    if (d < gap) { best = id; gap = d; }
  }
  return best;
}
/** Quartier d'un point : celui de la rue la plus proche. */
export function districtAt(map: MapDef, p: Vec2): DistrictId {
  return map.streets[streetAt(map, p)].districtId;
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
 * Téléphone. Faux tant qu'il n'est pas fini : aucune étape, commande refusée (`verrouille`), touche sans effet, rien à l'écran, aucun
 * tirage. `/?tel` l'ouvre dans le navigateur (`src/main.ts`), `openPhone()` dans les outils.
 */
export let PHONE_OPEN = false;
export function openPhone(open = true): void {
  PHONE_OPEN = open;
}
/** V4. Lieu public où se joue la scène (`world.enterCivic`), null en ville et dans une mission du menu. */
export function civicOf(state: GameState): CivicId | null {
  return state.mission?.sortie?.civic ?? null;
}
const FULL = { businesses: BUSINESS_IDS, rooms: ROOM_IDS, milestones: MILESTONE_IDS };
const V3 = { ...FULL, milestones: MILESTONE_IDS.slice(0, 35) };
const V1 = { businesses: BUSINESS_IDS.slice(0, 2), rooms: ROOM_IDS.slice(0, 3), milestones: MILESTONE_IDS.slice(0, 8) };

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
export function toCell(p: Vec2): Cell {
  return { cx: Math.floor(p.x), cz: Math.floor(p.z) };
}
export function cellCenter(c: Cell): Vec2 {
  return { x: c.cx + 0.5, z: c.cz + 0.5 };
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
