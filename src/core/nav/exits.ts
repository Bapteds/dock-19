/** Sorties d'autoroute : où chacune commence et comment elle s'appelle. Propriétaire : dev-carte. Tiré des voies et des rues, rien n'est écrit à la main. */
import { DISTRICTS } from '../../data';
import { angleDelta, inContour, rectDistance } from '../query';
import { nearestLane } from '../world';
import type { DistrictId, Lane, MapDef, Vec2 } from '../types';

/** `at` : là où la bretelle quitte l'autoroute. `street` : la bretelle. `node` : elle mène à une autre autoroute, pas à une rue. */
export interface MotorwayExit { street: string; name: string; at: Vec2; heading: number; motorway: string; node: boolean; /** Morceau d'autoroute d'où l'on sort, et sens où l'on y roule. */ from: { street: string; heading: number } }

/** Mètres où une sortie prend le nom du quartier voisin. */
const REACH = 300;
/** Nom de bretelle qui ne dit pas où elle mène. */
const PLAIN = /^(bretelle|entrée|accès)/i;

function gapTo(points: readonly Vec2[], p: Vec2): number {
  if (inContour(points, p)) return 0;
  return points.reduce((least, a, i) => {
    const b = points[(i + 1) % points.length]!, dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.min(least, Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z));
  }, Infinity);
}
/** Le quartier où l'on est, ou le plus proche à moins de `reach` mètres. */
export function districtNear(map: MapDef, p: Vec2, reach = REACH): DistrictId | null {
  let best: DistrictId | null = null, gap = reach;
  for (const d of map.districts) {
    const far = d.contour ? gapTo(d.contour, p) : Math.min(...d.rects.map((r) => rectDistance(p, r)));
    if (far < gap) { best = d.id; gap = far; }
  }
  return best;
}

const headingOut = ({ points }: Lane): number => { const a = points[points.length - 2]!, b = points[points.length - 1]!; return Math.atan2(b.x - a.x, b.z - a.z); };

interface Known { ramps: ReadonlySet<string>; exits: MotorwayExit[]; names: Map<string, string> }
const known = new WeakMap<MapDef, Known>();
function of(map: MapDef): Known {
  let own = known.get(map);
  if (own) return own;
  const { lanes } = map.roads, streets = new Map(map.laid.streets.map((s) => [s.id, s])), ramps = new Set(map.laid.streets.filter((s) => s.kind === 'bretelle').map((s) => s.id));
  const exits: MotorwayExit[] = [], names = new Map<string, string>();
  for (const from of lanes) {
    if (!from.fast || from.junction !== null) continue;
    // La voie qui traverse l'échangeur, puis la bretelle ; ou la bretelle tout de suite.
    for (const first of from.next.flatMap((id) => (lanes[id]!.junction === null ? [lanes[id]!] : lanes[id]!.next.map((n) => lanes[n]!)))) {
      if (!first.street || !ramps.has(first.street) || names.has(first.street)) continue;
      // Jusqu'au bout de la bretelle, même en plusieurs morceaux. Au carrefour du bout, la rue plutôt que la bretelle d'entrée d'en face.
      let lane: Lane | undefined = first;
      for (let i = 0; i < 40 && lane?.street && ramps.has(lane.street); i++) {
        const after: Lane[] = lane.next.flatMap((n) => (lanes[n]!.junction === null ? [lanes[n]!] : lanes[n]!.next.map((k) => lanes[k]!)));
        lane = after.find((l) => l.street && !ramps.has(l.street)) ?? after[0];
      }
      const { name: own } = streets.get(first.street)!, node = !!lane?.fast, [a, b] = first.points, end = lane?.points[0] ?? first.points[first.points.length - 1]!;
      const over = lane?.street ? streets.get(lane.street)?.name : undefined, near = node ? null : districtNear(map, end);
      const name = !PLAIN.test(own) ? own.replace(/^sortie\s+/i, '').replace(/,\s*sortie\s+/i, ' ') : node ? over ?? 'Autre autoroute' : near ? DISTRICTS[near].name : over ?? 'Campagne';
      names.set(first.street, name);
      exits.push({ street: first.street, name, at: { x: a!.x, z: a!.z }, heading: Math.atan2(b!.x - a!.x, b!.z - a!.z), motorway: streets.get(from.street ?? '')?.name ?? '', node, from: { street: from.street ?? '', heading: headingOut(from) } });
    }
  }
  own = { ramps, exits, names };
  known.set(map, own);
  return own;
}
/** Le nom de la sortie que cette bretelle ouvre, null si ce n'en est pas une. */
export const exitName = (map: MapDef, lane: Lane): string | null => (lane.junction === null && lane.street ? of(map).names.get(lane.street) ?? null : null);
/** Toutes les sorties de la ville, pour la carte et les panneaux. */
export const exitsOf = (map: MapDef): readonly MotorwayExit[] => of(map).exits;
/** Sur l'autoroute, sans itinéraire : la première sortie devant, à moins de `reach` mètres. */
export function exitAhead(map: MapDef, p: Vec2, heading: number, reach = 900): { name: string; left: number } | null {
  const on = nearestLane(map, p, (q) => !!q.lane.fast && Math.abs(angleDelta(heading, q.heading)) < 1.1);
  if (!on || on.gap > 12) return null;
  const { lanes } = map.roads, { exits } = of(map);
  let lane: Lane | undefined = on.lane, left = lane.length - on.at;
  for (let i = 0; i < 30 && lane && left <= reach; i++) {
    const here: Lane = lane, e = here.junction === null ? exits.find((x) => x.from.street === here.street && Math.abs(angleDelta(x.from.heading, headingOut(here))) < 1.5) : undefined;
    if (e) return { name: e.name, left };
    lane = here.next.map((n) => lanes[n]!).find((n) => n.fast);
    left += lane?.length ?? 0;
  }
  return null;
}
