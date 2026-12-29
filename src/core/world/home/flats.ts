/**
 * Un logement par son identifiant, maison ou appartement `<immeuble>/<étage>/<porte>`. Propriétaire : dev-monde.
 * Un appartement est décrit dans le repère du plan de son immeuble : `inHome`, `fromHome` et `toHome` font le passage, et ne changent rien pour une maison.
 */
import { distance, INSIDE, inRect, isUpstairs, rectDistance } from '../../query';
import type { Cell, CellRect, GameState, HomeDef, HomeState, MapDef, TowerDef, Vec2 } from '../../types';
import { floorOf, houseId, ontoMap, ontoPlan, sheetLayout, towerById } from '../sheet';

const houses = new WeakMap<MapDef, Map<string, HomeDef>>(), flats = new WeakMap<MapDef, HomeDef[]>(), quarterHouses = new WeakMap<MapDef, readonly HomeDef[]>(), streetHomes = new WeakMap<MapDef, readonly HomeDef[]>();

/** Maison ou appartement ouvert, à n'importe quel étage. Un logement qui reste fermé n'en est pas un : null. */
export function homeById(map: MapDef, homeId: string | null): HomeDef | null {
  if (homeId === null) return null;
  let known = houses.get(map);
  if (!known) houses.set(map, (known = new Map(map.homes.map((h) => [h.id, h]))));
  const house = known.get(homeId);
  if (house) return house;
  const [towerId, floor, letter] = homeId.split('/'), tower = letter ? towerById(map, towerId) : null, n = Number(floor);
  if (tower?.house) return homeId === houseId(tower.id) ? sheetLayout(tower, 0).flats[0].home : null;
  if (tower?.venue && floor === '0') return sheetLayout(tower, 0).venue?.shops.find((s) => s.home.id === homeId)?.home ?? null;
  if (!tower || !Number.isInteger(n) || n < 1 || n > tower.floors) return null;
  return sheetLayout(tower, n).flats.find((f) => f.open && f.id === homeId)?.home ?? null;
}

/** Appartements ouverts de tous les immeubles, dans l'ordre des immeubles puis des étages. */
export function flatsOf(map: MapDef): HomeDef[] {
  let list = flats.get(map);
  if (!list) {
    list = map.towers.flatMap((t) => Array.from({ length: t.floors }, (_, i) => i + 1)
      .filter((n) => !t.doors || t.doors.some((d) => d.startsWith(`${n}/`)))
      .flatMap((n) => sheetLayout(t, n).flats.filter((f) => f.open).map((f) => f.home)));
    flats.set(map, list);
  }
  return list;
}

/** Maisons des quartiers neufs, dans l'ordre de `homes.json`. Jamais dans `flatsOf` : elles viennent après, au recensement aussi. */
export function housesOf(map: MapDef): readonly HomeDef[] {
  let list = quarterHouses.get(map);
  if (!list) quarterHouses.set(map, (list = map.towers.flatMap((t) => (t.house ? [sheetLayout(t, 0).flats[0].home] : []))));
  return list;
}
/** Tout ce qui se cambriole depuis la rue : `map.homes`, puis les maisons des quartiers neufs. Pour les étages : `flatsOf`. */
export function streetHomesOf(map: MapDef): readonly HomeDef[] {
  let list = streetHomes.get(map);
  if (!list) streetHomes.set(map, (list = [...map.homes, ...housesOf(map)]));
  return list;
}
/** Une maison des quartiers neufs : dedans on est sur sa nappe, mais sa porte et sa fenêtre sont dans la rue. */
export const isHouse = (home: HomeDef): boolean => home.kind === 'logement' && home.floor === 0;
/** Case de l'intérieur juste derrière une ouverture. Le plan n'y pose jamais de meuble. */
export const behind = ({ interior: r }: HomeDef, c: Cell): Cell => ({
  cx: Math.max(r.cx, Math.min(r.cx + r.w - 1, c.cx)), cz: Math.max(r.cz, Math.min(r.cz + r.d - 1, c.cz)),
});

const FRESH: Readonly<HomeState> = Object.freeze({ scouted: 0, restUntil: 0, robberies: 0, protection: 0 });
/** À lire seulement : neuf tant que rien n'y est arrivé. */
export const homeState = (state: GameState, homeId: string): Readonly<HomeState> => state.homes.list[homeId] ?? FRESH;
/** À écrire. L'appartement entre dans `homes.list` à cet instant : ne pas l'appeler pour lire. */
export const marksOf = (state: GameState, homeId: string): HomeState => (state.homes.list[homeId] ??= { ...FRESH });

const towerOf = (map: MapDef, home: HomeDef): TowerDef | null => (home.towerId === undefined ? null : towerById(map, home.towerId));
/** Dedans, murs non compris, et au bon étage. */
export function inHome(map: MapDef, home: HomeDef, p: Vec2): boolean {
  const tower = towerOf(map, home);
  return tower ? floorOf(p) === home.floor && inRect(ontoPlan(tower, p), home.interior) : !isUpstairs(p) && inRect(p, home.interior);
}
/** D'une place du plan à sa vraie place, étage compris. */
export function fromHome(map: MapDef, home: HomeDef, p: Vec2): Vec2 {
  const tower = towerOf(map, home);
  return tower ? { ...ontoMap(tower, p), level: INSIDE + home.floor! } : p;
}
/** D'une vraie place à celle du plan, pour la comparer à `interior`, aux meubles et aux murs. L'étage n'est pas contrôlé. */
export function toHome(map: MapDef, home: HomeDef, p: Vec2): Vec2 {
  const tower = towerOf(map, home);
  return tower ? ontoPlan(tower, p) : p;
}

/** Le logement, murs compris : dans le repère du plan pour un appartement. */
export const shell = ({ interior: r }: HomeDef): CellRect => ({ cx: r.cx - 1, cz: r.cz - 1, w: r.w + 2, d: r.d + 2 });
/** Distance aux murs, 0 dedans ; infinie depuis un autre étage, ou de la rue à un appartement. Une maison se compte de la rue comme du dedans. */
export const gapTo = (map: MapDef, home: HomeDef, p: Vec2): number => (floorOf(p) === (home.floor ?? null) || (isHouse(home) && floorOf(p) === null) ? rectDistance(toHome(map, home, p), shell(home)) : Infinity);
/** Dedans, murs compris. */
export const inShell = (map: MapDef, home: HomeDef, p: Vec2): boolean => floorOf(p) === (home.floor ?? null) && inRect(toHome(map, home, p), shell(home));
/** Distance à pied entre deux places du même étage ; infinie sinon. */
export const reachOf = (a: Vec2, b: Vec2): number => (floorOf(a) === floorOf(b) ? distance(a, b) : Infinity);
