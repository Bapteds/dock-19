/** Petites fonctions partagées par tous les modules : lecture de l'état, géométrie, identifiants. */
import {
  STREET_IDS,
  type Cell, type CellRect, type Cost, type EntityId, type Front, type GameState, type Item, type Man, type MapDef,
  type MissionState, type StreetId, type Unit, type Vec2,
} from './types';

/** Seule façon de créer un identifiant d'entité. */
export function newId(state: GameState): EntityId {
  return state.nextId++;
}

export function unitById(state: GameState, id: EntityId | null): Unit | null {
  if (id === null || !state.mission) return null;
  return state.mission.units.find((u) => u.id === id) ?? null;
}
export function manById(state: GameState, id: EntityId | null): Man | null {
  return id === null ? null : (state.men.find((m) => m.id === id) ?? null);
}
export function itemById(state: GameState, id: EntityId | null): Item | null {
  return id === null ? null : (state.items[id] ?? null);
}
/** Homme qui porte cet objet. */
export function ownerOf(state: GameState, itemId: EntityId): Man | null {
  return state.men.find((m) => Object.values(m.equipment).includes(itemId)) ?? null;
}
export function isActive(unit: Unit): boolean {
  return unit.life === 'actif';
}
/** Équipe contre gang et police ; gang contre équipe et police ; les civils n'ont pas d'ennemi. */
export function areHostile(a: Unit, b: Unit): boolean {
  return a.faction !== b.faction && a.faction !== 'civil' && b.faction !== 'civil';
}

/** Moral et renforts du gang de cette rue : ceux de la mission, ou ceux de la rue pendant une sortie. */
export function frontOf(mission: MissionState, streetId: StreetId): Front {
  return mission.sortie ? mission.sortie.fronts[streetId] : mission;
}
/** Rue la plus proche d'un point : les trois sont parallèles à l'axe x. */
export function streetAt(map: MapDef, p: Vec2): StreetId {
  const gap = (id: StreetId) => Math.abs(rectCenter(map.streets[id].captureZone).z - p.z);
  return STREET_IDS.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}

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
