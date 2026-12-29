/**
 * Ce qu'un chauffeur de taxi connaît sans que le joueur l'ait découvert : les grands lieux publics, et un lieu ouvert à tous par quartier.
 * Tiré de la carte. Un nom et une adresse, rien d'autre : le quartier, ses rues et ses commerces restent à découvrir sur place. Propriétaire : dev-carte.
 */
import { distance } from '../query';
import type { DistrictId, MapDef, NavTarget, Vec2 } from '../types';
import { TERRAINS, type Terrain } from '../world';
import { districtOf } from './known';

export interface PublicPlace { name: string; target: NavTarget; pos: Vec2; /** Hôpital, gare, marché, port, stade, tribunal : toujours proposé. */ main: boolean }

/** Les terrains que tout le monde connaît, par identifiant : gare, marché, stade. */
const LANDMARKS: ReadonlySet<string> = new Set(['ancienne_gare', 'ancienne_place_marche', 'terrasses_stade']);
/** Pour un quartier sans grand lieu : sa plage, sinon sa première place, sinon son premier parc. */
const OPEN = ['plage', 'place', 'parc'] as const;
/** Une adresse donnée par un point est celle-là à tant de mètres près. */
const SAME = 2;

const middle = ({ points }: Terrain): Vec2 => ({ x: points.reduce((n, p) => n + p.x, 0) / points.length, z: points.reduce((n, p) => n + p.z, 0) / points.length });
const lists = new WeakMap<MapDef, readonly PublicPlace[]>();
export function publicPlaces(map: MapDef): readonly PublicPlace[] {
  let list = lists.get(map);
  if (list) return list;
  const out: PublicPlace[] = [], served = new Set<DistrictId>();
  const add = (name: string, target: NavTarget, pos: Vec2, main: boolean): void => {
    const area = districtOf(map, pos);
    if (area) served.add(area);
    out.push({ name, target, pos, main });
  };
  const door = (id: string): Vec2 | undefined => map.entrances.find((e) => e.buildingId === id)?.pos;
  for (const v of map.venues ?? []) {
    const at = v.kind === 'hopital' || v.kind === 'port' ? door(v.id) : undefined;
    if (at) add(v.name, { type: 'batiment', buildingId: v.id, entranceId: null }, at, true);
  }
  for (const c of map.civics) if (c.id === 'tribunal') add(c.name, c.buildingId ? { type: 'batiment', buildingId: c.buildingId, entranceId: null } : { type: 'point', pos: c.doorOutside }, c.doorOutside, true);
  const lands = TERRAINS.filter((t) => t.name).map((t) => ({ t, pos: middle(t) }));
  for (const { t, pos } of lands) if (LANDMARKS.has(t.id)) add(t.name, { type: 'point', pos }, pos, true);
  for (const { id } of map.districts) {
    const here = served.has(id) ? [] : lands.filter((x) => districtOf(map, x.pos) === id), pick = OPEN.map((kind) => here.find((x) => x.t.kind === kind)).find((x) => x);
    if (pick) add(pick.t.name, { type: 'point', pos: pick.pos }, pick.pos, false);
  }
  lists.set(map, (list = out));
  return list;
}
/** Le lieu public que désigne cette destination. null : ce n'en est pas un. */
export const publicAt = (map: MapDef, target: NavTarget): PublicPlace | null => publicPlaces(map).find(({ target: t, pos }) =>
  (target.type === 'batiment' ? t.type === 'batiment' && t.buildingId === target.buildingId : target.type === 'point' && t.type === 'point' && distance(pos, target.pos) < SAME)) ?? null;
