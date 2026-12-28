/** Découpe un maillage en morceaux d'un seul tenant : nacelles de la grande roue, ampoules de porche. */
export interface Island { x: number; y: number; z: number; w: number; h: number; d: number; vertices: number[] }
/** Morceaux d'un seul tenant, sommets confondus réunis. */
export function islandsOf(index: ArrayLike<number>, at: Float32Array): Island[] {
  const spot = new Map<string, number>(), root: number[] = [], of = Array.from({ length: at.length / 3 }, (_, i) => {
    const key = `${Math.round(at[i * 3] * 200)},${Math.round(at[i * 3 + 1] * 200)},${Math.round(at[i * 3 + 2] * 200)}`;
    let s = spot.get(key);
    if (s === undefined) { spot.set(key, (s = root.length)); root.push(s); }
    return s;
  });
  const find = (s: number): number => { while (root[s] !== s) s = root[s] = root[root[s]]; return s; };
  for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) root[find(of[index[i]])] = find(of[index[i + k]]);
  const groups = new Map<number, number[]>();
  of.forEach((s, i) => { const r = find(s), l = groups.get(r); if (l) l.push(i); else groups.set(r, [i]); });
  return [...groups.values()].map((vertices) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of vertices) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], at[v * 3 + k]); hi[k] = Math.max(hi[k], at[v * 3 + k]); }
    return { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, w: hi[0] - lo[0], h: hi[1] - lo[1], d: hi[2] - lo[2], vertices };
  });
}
