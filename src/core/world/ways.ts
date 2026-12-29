/** V4. Voies nommées et portes des bâtiments, en données. Propriétaire : dev-monde. Calculées une fois, avec la carte. */
import { NAV, QUARTERS, type TownBuilding } from '../../data';
import { cellAt, distance, facing, groundAt, headingTo, rectCenter, tilt, untilt } from '../query';
import type { AssetId, BuildingPlacement, EntranceDef, LaidStreet, MapDef, StreetId, Vec2, WayDef, WayId } from '../types';
import { homeById } from './home/flats';
import { STREET_PLAN } from './plan';
import { quarterPlanOf } from './quarters';
import { planOf } from './town';

/** Rue d'un quartier neuf qui porte une rue à prendre. */
const FRONTS = new Map(QUARTERS.flatMap((q) => Object.entries(q.fronts ?? {}).map(([id, f]) => [f.street, id] as const)));
const STREETS: ReadonlySet<string> = new Set<StreetId>([
  'rue_acacias', 'rue_moulin', 'rue_gare', 'quai_brumes', 'rue_docks', 'rue_conteneurs', 'boulevard_lumiere', 'rue_casino',
]);

export function buildWays(laid: readonly LaidStreet[]): WayDef[] {
  const ways: WayDef[] = [];
  ways.push({
    id: 'place_marche', name: NAV.ways.place_marche, kind: 'place', band: { ...STREET_PLAN.place_marche.band }, axis: 'x',
    streetId: 'place_marche', closed: true,
  });
  // Rues en ligne : un même nom ne fait qu'une voie, qui porte celui de sa première rue. La rue à prendre, elle, peut être n'importe lequel de ses morceaux.
  const frontOf = (id: string): StreetId | null => (STREETS.has(id) ? id as StreetId : FRONTS.get(id) ?? null);
  const named = new Map<string, WayDef>();
  for (const s of laid) {
    const half = Math.max(-s.curb[0] + s.walk[0], s.curb[1] + s.walk[1]), xs = s.path.map((p) => p.x), zs = s.path.map((p) => p.z), line = { street: s.id, points: s.path, half };
    let x0 = Math.floor(Math.min(...xs) - half), z0 = Math.floor(Math.min(...zs) - half), x1 = Math.ceil(Math.max(...xs) + half), z1 = Math.ceil(Math.max(...zs) + half);
    const known = named.get(s.name);
    if (known) {
      const b = known.band;
      x0 = Math.min(x0, b.cx); z0 = Math.min(z0, b.cz); x1 = Math.max(x1, b.cx + b.w); z1 = Math.max(z1, b.cz + b.d);
      known.lines!.push(line);
      known.streetId ??= frontOf(s.id);
    }
    const band = { cx: x0, cz: z0, w: x1 - x0, d: z1 - z0 }, axis = band.w > band.d ? 'x' as const : 'z' as const;
    if (known) { Object.assign(known, { band, axis }); continue; }
    const way: WayDef = { id: s.id, name: s.name, kind: s.id === 'quai_brumes' ? 'quai' : s.kind === 'avenue' || s.kind === 'autoroute' || s.kind === 'chemin' ? s.kind : 'rue', band, axis, lines: [line], streetId: frontOf(s.id), closed: s.kind === 'chemin' };
    named.set(s.name, way);
    ways.push(way);
  }
  return ways;
}

const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];

/** Porte peinte sur le mur arrière du modèle : décalage en mètres depuis le milieu, vers la droite de qui regarde la façade. */
const BACK_DOOR: Partial<Record<AssetId, number>> = { relais: -2, hangar: 0.6, casino: 0.6, boutique_a: 1.3, boutique_b: 0.5, villa: 0 };
/** Porte principale qui n'est pas au milieu de la façade : celle du casino est dans son angle arrondi. */
const FRONT_DOOR: Partial<Record<AssetId, number>> = { casino: 9 };

/**
 * Portes de chaque bâtiment, la principale d'abord. Là où le joueur agit (maison, bien, commerce, coup, relais, service), c'est
 * exactement ce point ; sinon la porte du modèle. Les numéros sont sauvegardés : ils viennent de `exits` (`batiments.json`), et une
 * porte bouchée laisse le sien inutilisé. Une porte absente de `exits` se numérote après.
 */
export function buildEntrances(map: MapDef): EntranceDef[] {
  const free = (p: Vec2) => {
    return cellAt(map, p.x, p.z) === 'libre' && groundAt(map, p.x, p.z) !== 'interieur';
  };
  /** Le point libre le plus proche, devant le mur tourné vers `f` ; null si tout est pris. */
  const clear = (f: Vec2, p: Vec2, sides = [0, 1, -1, 2, -2, 3, -3, 4, -4]): Vec2 | null => {
    for (let ahead = 0; ahead <= 3; ahead++) {
      for (const aside of sides) {
        const q = { x: p.x + f.x * ahead + f.z * aside, z: p.z + f.z * ahead - f.x * aside };
        if (free(q)) return q;
      }
    }
    return null;
  };
  /** Droit vers le mur, même si la porte n'est pas au milieu. */
  const toward = (b: BuildingPlacement, p: Vec2): number => {
    const { cx, cz, w, d } = b.rect, q = untilt(b, p);
    return headingTo(p, tilt(b, { x: Math.max(cx, Math.min(cx + w, q.x)), z: Math.max(cz, Math.min(cz + d, q.z)) }));
  };
  const list: EntranceDef[] = [];
  for (const b of map.buildings) {
    // Ni un conteneur, ni une grue, ni un bateau n'ont de porte : `entrancesOf` rend une liste vide.
    if (/^(conteneur|grue|bateau)/.test(b.asset)) continue;
    const plan = quarterPlanOf(b.id);
    if (plan?.blind) continue;
    const home = homeById(map, b.id), middle = rectCenter(b.rect), f = facing(b);
    const site = map.sites.find((s) => s.buildingId === b.id && s.doors.length > 0 && !s.towerId), property = map.properties.find((p) => p.buildingId === b.id);
    const relay = map.relays.find((r) => r.buildingId === b.id), shop = map.shops.find((s) => s.buildingId === b.id);
    /** À un mètre du mur avant (`side` 1) ou arrière (-1), décalé de `aside`. */
    const facade = (side: 1 | -1, aside: number): Vec2 => {
      const u = FRONT[b.rot];
      return tilt(b, { x: middle.x + side * u.x * (b.rect.w / 2 + 1) + u.z * aside, z: middle.z + side * u.z * (b.rect.d / 2 + 1) - u.x * aside });
    };
    const front = facade(1, FRONT_DOOR[b.asset] ?? 0);
    const outside = (door: { cx: number; cz: number }): Vec2 => {
      const c = { x: door.cx + 0.5, z: door.cz + 0.5 }, { cx, cz, w, d } = b.rect;
      return door.cz === cz ? { x: c.x, z: cz - 1 } : door.cz === cz + d - 1 ? { x: c.x, z: cz + d + 1 }
        : door.cx === cx ? { x: cx - 1, z: c.z } : { x: cx + w + 1, z: c.z };
    };
    const { exits = [], way, backWay = way }: Pick<TownBuilding, 'exits' | 'way' | 'backWay'> = plan ? { way: plan.street } : planOf(b.id), found: { n: number; door: EntranceDef }[] = [];
    let extra = exits.length;
    const add = (kind: EntranceDef['kind'], at: Vec2, name: string = kind) => {
      const pos = clear(f, at) ?? at, known = exits.indexOf(name), n = kind === 'principale' ? 0 : known >= 0 ? known + 1 : ++extra;
      found.push({ n, door: { id: n ? `${b.id}:${n}` : b.id, buildingId: b.id, kind, pos, heading: toward(b, pos), wayId: kind === 'principale' || kind === 'service' ? way : backWay } });
    };
    if (b.id === map.hideout.buildingId) add('principale', rectCenter(map.hideout.entrance));
    else if (relay) add('principale', rectCenter(relay.entrance));
    else if (shop) add('principale', shop.door);
    else if (site) add('principale', outside(site.doors.reduce((a, c) => (distance(outside(c), front) < distance(outside(a), front) ? c : a))));
    else add('principale', home?.doorOutside ?? property?.door ?? front);
    if (home) add('fenetre', home.windowOutside);
    // Portes arrière : la première de chaque autre côté.
    const doors = site?.doors ?? (b.id === map.heist.buildingId ? map.heist.doors : []);
    const back = doors.find((c) => distance(outside(c), found[0].door.pos) > 6);
    if (back) add('arriere', outside(back));
    for (const s of map.services) if (s.buildingId === b.id) add('service', s.pos, `service:${s.id}`);
    // Commissariat et tribunal partagent un immeuble : leur porte est à côté de celle des habitants.
    for (const c of map.civics) if (c.buildingId === b.id) add('service', c.doorOutside, `service:${c.id}`);
    // Une maison cambriolable ne s'ouvre que par sa porte et sa fenêtre : ne pas y envoyer le joueur ailleurs.
    const rear = BACK_DOOR[b.asset];
    if (rear !== undefined && !home) {
      const p = facade(-1, rear), pos = clear({ x: -f.x, z: -f.z }, { x: Math.floor(p.x) + 0.5, z: Math.floor(p.z) + 0.5 }, [0, 1, -1]);
      if (pos) add('arriere', pos);
    }
    list.push(...found.sort((a, c) => a.n - c.n).map((e) => e.door));
  }
  return list;
}
