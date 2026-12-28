/**
 * Un lieu servi dehors : vendeur de voitures, casse, guichet. Pas de nappe : ses comptoirs sont dans la rue, et ses clients viennent du trottoir. Il se décrit ici comme un
 * plan de lieu ordinaire, et le reste du dossier n'y voit pas de différence. Sa porte est celle du bâtiment : l'employé en sort et y rentre.
 */
import { CROWD } from '../../../data';
import { netOf, nearIn } from '../../crowd/net';
import { displayCars, stockOf } from '../../property';
import { distance, frontPoint, rectCenter } from '../../query';
import type { GameState, MapDef, Mind, SheetLayout, TowerDef, VenueCounter, VenueDef, VenueLayout, Vec2 } from '../../types';
import { inTerrain, isWalkable, TERRAINS, type sheetOf, type Terrain } from '../../world';
import { getPoint, nearestTeam, setPoint, type Scene } from '../common';

/** `outside` : dans la rue. */
export type Place = NonNullable<ReturnType<typeof sheetOf>> & { outside?: true };
/** D'où l'on est servi à ce comptoir : l'employé debout derrière, sinon le milieu du bâtiment, derrière son guichet. */
export const behind = (map: MapDef, { tower }: Place, c: VenueCounter): Vec2 => {
  const b = c.clerk ? null : map.buildings.find((o) => o.id === tower.id);
  return c.clerk?.pos ?? (b ? rectCenter(b.rect) : tower.door);
};

// Réglages techniques, en mètres.
/** Le lieu prend vie quand le personnage approche à cette distance, et se vide au-delà de l'autre. */
const NEAR = 60, FAR = 90;
/** Devant le capot d'une voiture exposée, sinon à côté. */
const NOSE = 3.1, SIDE = 1.9;
/** Guérite près du lieu, étapes d'une ronde, leur distance et l'écart entre elles, et ce que garde le gardien autour de la barrière. */
const HUT = 40, STOPS = 4, ROUND = 45, REACH = 90, APART = 5;
/** Les clients viennent d'aussi loin sur le trottoir. */
const STREET = 50;

/** Où ses employés entrent et sortent. */
function doorOf(map: MapDef, { id, outside: [first] }: VenueDef): Vec2 {
  const b = first ? null : map.buildings.find((o) => o.id === id);
  return first ? first.clerk?.pos ?? first.pos : b ? frontPoint(b, 0.8) : { x: 1e6, z: 1e6 };
}

/** Un terrain gardé : la guérite et sa barrière, le quai derrière elle, et le tour du gardien. Il se déduit de la carte, une fois. */
interface Ground { gate: Vec2; terrain: Terrain; spots: VenueLayout['spots'] }
const grounds = new Map<string, Ground | null>();
export function groundOf(map: MapDef, venue: VenueDef): Ground | null {
  let known = grounds.get(venue.id);
  if (known !== undefined) return known;
  known = null;
  const door = doorOf(map, venue), hut = venue.guards ? map.buildings.find((b) => b.asset === 'port_guerite' && distance(rectCenter(b.rect), door) < HUT) : undefined, gate = hut && frontPoint(hut, 0.9);
  const terrain = hut && TERRAINS.find((t) => t.kind === 'quai' && inTerrain(t, door));
  if (hut && gate && terrain) {
    const out = frontPoint(hut, 2), net = netOf(map), spots: Ground['spots'] = [{ use: 'vigile', pos: gate, heading: Math.atan2(out.x - gate.x, out.z - gate.z) }];
    // Des coins du quai loin les uns des autres : il repasse par la barrière entre deux.
    const near = [...nearIn(net, 'nodes', gate, ROUND).map((i) => net.nodes[i]), ...nearIn(net, 'samples', gate, ROUND).map((i) => net.samples[i].pos)].filter((p) => inTerrain(terrain, p) && distance(p, gate) <= ROUND);
    while (spots.length <= STOPS && near.length) {
      const gap = (p: Vec2) => Math.min(...spots.map((o) => distance(o.pos, p))), pos = near.reduce((a, b) => (gap(b) > gap(a) ? b : a));
      if (gap(pos) < APART) break;
      spots.push({ use: 'ronde', pos, heading: Math.atan2(door.x - pos.x, door.z - pos.z) });
    }
    known = { gate, terrain, spots };
  }
  grounds.set(venue.id, known);
  return known;
}
/** Sur le terrain gardé, derrière la barrière. */
export const isOnGround = (map: MapDef, venue: VenueDef, p: Vec2): boolean => { const g = groundOf(map, venue); return g !== null && inTerrain(g.terrain, p) && distance(p, g.gate) <= REACH; };

/** Le lieu du dehors qui vit en ce moment : on garde celui d'avant tant qu'il n'est pas loin. */
export function yardNear(s: Scene, current: string | null): VenueDef | null {
  const { map } = s.ctx, list = (map.venues ?? []).filter((v) => !v.indoor && (v.outside.length || v.guards)), gap = (v: VenueDef) => (s.player ? distance(doorOf(map, v), s.player.pos) : Infinity);
  const kept = list.find((v) => v.id === current && gap(v) < FAR);
  return kept ?? list.filter((v) => gap(v) < NEAR).sort((a, b) => gap(a) - gap(b))[0] ?? null;
}

export function yardOf(state: GameState, map: MapDef, venue: VenueDef): Place {
  const door = doorOf(map, venue), spots: VenueLayout['spots'] = [...groundOf(map, venue)?.spots ?? []];
  for (const { dealerId, index, at } of venue.clients ? displayCars(state, map) : []) {
    if (dealerId !== venue.dealerId) continue;
    const beside = (turn: number, by: number): Vec2 => ({ x: at.pos.x + Math.sin(at.heading + turn) * by, z: at.pos.z + Math.cos(at.heading + turn) * by });
    const pos = [beside(0, NOSE), beside(Math.PI / 2, SIDE), beside(-Math.PI / 2, SIDE)].find((p) => isWalkable(state, map, { cx: Math.floor(p.x), cz: Math.floor(p.z) }));
    // Le rang est celui de l'emplacement, pas de l'offre : une autre voiture vendue, volée ou à l'essai ne le décale pas. Sans voiture, la place est `voiture` : personne n'y va.
    const rank = stockOf(state, dealerId)?.forSale[index]?.place ?? index;
    while (spots.length < rank) spots.push({ use: 'voiture', pos: at.pos, heading: 0 });
    spots[rank] = pos ? { use: 'client', pos, heading: Math.atan2(at.pos.x - pos.x, at.pos.z - pos.z) } : { use: 'voiture', pos: at.pos, heading: 0 };
  }
  const exit = { cell: { cx: Math.floor(door.x), cz: Math.floor(door.z) }, at: door };
  const plan: Partial<SheetLayout> = { towerId: venue.id, floor: 0, rooms: [], venue: { counters: venue.outside, shops: [], spots }, exit, lift: { rect: { ...exit.cell, w: 0, d: 0 }, at: door } };
  const tower: Partial<TowerDef> = { id: venue.id, venue: true, floors: 0, flats: 0, door };
  return { outside: true, plan: plan as SheetLayout, tower: tower as TowerDef, sheet: { towerId: venue.id, floor: 0, revision: 0 } };
}

/** Un bout de trottoir assez loin pour y apparaître ou y disparaître. null : aucun. */
export function kerb(s: Scene, { tower }: Place): Vec2 | null {
  const net = netOf(s.ctx.map), far = nearIn(net, 'samples', tower.door, STREET).map((i) => net.samples[i].pos).filter((p) => nearestTeam(s, p) >= CROWD.spawnMin && distance(p, tower.door) <= STREET);
  return far.length ? { ...s.ctx.rng.pick(far) } : null;
}
/** Par où ce client s'en va : la même route jusqu'au bout. */
export function wayHome(s: Scene, open: Place, { memo }: Mind): Vec2 | null {
  const known = getPoint(memo, 'rue') ?? kerb(s, open);
  setPoint(memo, 'rue', known);
  return known;
}
