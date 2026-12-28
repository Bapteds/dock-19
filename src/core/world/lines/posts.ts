/** Mâts posés d'après les rues : feux aux croisements, lampadaires le long des trottoirs. Leur nom vient de la rue, jamais d'un rang dans la carte. */
import { ROAD_KINDS as RULES } from '../../../data';
import type { MapObject, Vec2 } from '../../types';
import { dirAt, pointOn } from './curve';
import { along, type Knot, type Road } from './knots';

const post = (id: string, asset: MapObject['asset'], p: Vec2, angle: number): MapObject => ({ id, asset, rect: { cx: p.x - 0.5, cz: p.z - 0.5, w: 1, d: 1 }, rot: 0, angle });

/** `free` : la case est un trottoir ou un accotement, rien n'y est posé. */
export function postsOf(roads: readonly Road[], knots: readonly Knot[], free: (p: Vec2) => boolean, moved: Readonly<Record<string, number>> = {}): MapObject[] {
  const out: MapObject[] = [];
  for (const k of knots) {
    if (k.def.control !== 'feux') continue;
    for (const a of k.arms) {
      if (!a.road.shape.lanes.some((l) => (l.dir > 0) === (a.end === 1))) continue;
      // Le bras du modèle va vers +Z et ses lampes regardent -X : ici vers l'extérieur du croisement, au-dessus de la chaussée.
      out.push(post(`feu:${k.def.id}:${a.road.shape.id}`, 'feu_tricolore', along(a, a.stop + 0.5, a.R + 0.8), Math.atan2(a.out.z, -a.out.x)));
    }
  }
  for (const { shape, line, def } of roads) {
    const gap = def.lamps ?? RULES.kinds[shape.kind].lamps;
    if (!gap) continue;
    const [from, to] = shape.mouth, n = Math.max(1, Math.round((to - from) / gap));
    for (let i = 0; i < n; i++) for (const k of [0, 1] as const) {
      // En quinconce : un côté sur deux, sauf sur une avenue.
      if (shape.kind !== 'avenue' && i % 2 !== k) continue;
      const wide = shape.walk[k], off = shape.curb[k] + (k ? 1 : -1) * (wide ? wide - 0.4 : 1.1), id = `lampe:${shape.id}:${k}:${i}`, s = from + ((i + 0.5) * (to - from)) / n + (moved[id] ?? 0), p = pointOn(line, s, off), d = dirAt(line, s);
      // Bras vers la chaussée : à gauche de la rue, vers sa droite.
      const inX = k ? d.z : -d.z, inZ = k ? -d.x : d.x;
      if (free(p)) out.push(post(id, 'lampadaire', p, Math.atan2(inX, inZ)));
    }
  }
  return out;
}
