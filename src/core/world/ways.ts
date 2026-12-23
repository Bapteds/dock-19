/** V4. Voies nommées et portes des bâtiments, en données. Propriétaire : dev-monde. Calculées une fois, avec la carte. */
import { NAV } from '../../data';
import { distance, headingTo, rectCenter, rectDistance } from '../query';
import type { BuildingPlacement, EntranceDef, MapDef, StreetId, Vec2, WayDef, WayId } from '../types';
import { CLOSED_ROADS, ROADS, STREET_PLAN } from './plan';

const STREETS: ReadonlySet<string> = new Set<StreetId>([
  'rue_acacias', 'rue_moulin', 'rue_gare', 'quai_brumes', 'rue_docks', 'rue_conteneurs', 'boulevard_lumiere', 'rue_casino',
]);

export function buildWays(): WayDef[] {
  const ways: WayDef[] = ROADS.map(({ id, kind, band, axis }) => ({
    id: id as WayId, name: NAV.ways[id as WayId], kind: kind === 'avenue' ? 'avenue' : id === 'quai_brumes' ? 'quai' : 'rue',
    band: { ...band }, axis, streetId: STREETS.has(id) ? id as StreetId : null, closed: CLOSED_ROADS.includes(id),
  }));
  ways.push({
    id: 'place_marche', name: NAV.ways.place_marche, kind: 'place', band: { ...STREET_PLAN.place_marche.band }, axis: 'x',
    streetId: 'place_marche', closed: true,
  });
  return ways;
}

const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];

/** La porte connue d'un bâtiment, sinon le milieu de sa façade. La principale d'abord, puis portes arrière et fenêtres. */
export function buildEntrances(map: MapDef): EntranceDef[] {
  const free = (p: Vec2) => map.cells[Math.floor(p.z) * map.width + Math.floor(p.x)] === 'libre';
  const wayAt = (p: Vec2) => map.ways.reduce((best, w) => (rectDistance(p, w.band) < rectDistance(p, best.band) ? w : best)).id;
  /** Le point libre le plus proche, devant la façade d'abord. */
  const clear = (b: BuildingPlacement, p: Vec2): Vec2 => {
    const f = FRONT[b.rot];
    for (let ahead = 0; ahead <= 3; ahead++) {
      for (const aside of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const q = { x: p.x + f.x * ahead + f.z * aside, z: p.z + f.z * ahead - f.x * aside };
        if (free(q)) return q;
      }
    }
    return p;
  };
  const list: EntranceDef[] = [];
  for (const b of map.buildings) {
    // Ni un conteneur, ni une grue, ni un bateau n'ont de porte : `entrancesOf` rend une liste vide.
    if (/^(conteneur|grue|bateau)/.test(b.asset)) continue;
    const home = map.homes.find((h) => h.id === b.id), middle = rectCenter(b.rect), f = FRONT[b.rot];
    const site = map.sites.find((s) => s.buildingId === b.id), property = map.properties.find((p) => p.buildingId === b.id);
    const relay = map.relays.find((r) => r.buildingId === b.id), shop = map.shops.find((s) => s.buildingId === b.id);
    const front = { x: middle.x + f.x * (b.rect.w / 2 + 1), z: middle.z + f.z * (b.rect.d / 2 + 1) };
    const outside = (door: { cx: number; cz: number }): Vec2 => {
      const c = { x: door.cx + 0.5, z: door.cz + 0.5 }, { cx, cz, w, d } = b.rect;
      return door.cz === cz ? { x: c.x, z: cz - 1 } : door.cz === cz + d - 1 ? { x: c.x, z: cz + d + 1 }
        : door.cx === cx ? { x: cx - 1, z: c.z } : { x: cx + w + 1, z: c.z };
    };
    const add = (kind: EntranceDef['kind'], at: Vec2) => {
      const pos = clear(b, at), n = list.filter((e) => e.buildingId === b.id).length;
      list.push({ id: n ? `${b.id}:${n}` : b.id, buildingId: b.id, kind, pos, heading: headingTo(pos, middle), wayId: wayAt(pos) });
    };
    if (b.id === map.hideout.buildingId) add('principale', rectCenter(map.hideout.entrance));
    else if (relay) add('principale', rectCenter(relay.entrance));
    else if (shop) add('principale', shop.door);
    else if (site) add('principale', outside(site.doors.reduce((a, c) => (distance(outside(c), front) < distance(outside(a), front) ? c : a))));
    else add('principale', home?.doorOutside ?? property?.door ?? front);
    if (home) add('fenetre', home.windowOutside);
    // Portes arrière : la première de chaque autre côté.
    const doors = site?.doors ?? (b.id === map.heist.buildingId ? map.heist.doors : []);
    const back = doors.find((c) => distance(outside(c), list.find((e) => e.id === b.id)!.pos) > 6);
    if (back) add('arriere', outside(back));
    for (const s of map.services) if (rectDistance(s.pos, b.rect) <= 1.5) add('service', s.pos);
  }
  return list;
}
