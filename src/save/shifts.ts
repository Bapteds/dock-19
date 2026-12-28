/**
 * Un bâtiment a reculé depuis la sauvegarde : ce qui est dedans avance avec lui. Le reste (trottoir, rue) est l'affaire de `world/settle.ts`.
 * Une seule fois : chaque fichier écrit porte les décalages déjà appliqués (`SaveFile.shifts`). Absents, c'est une partie d'avant tout recul.
 */
import { INSIDE, onPlacement } from '../core/query';
import type { CellRect, GameState, MapDef, Vec2 } from '../core/types';
import reculs from '../data/ville/reculs.json';

/** Par bâtiment : de combien de mètres il a bougé depuis les premières parties, vers +X et +Z. */
export type Shifts = Record<string, [dx: number, dz: number]>;

/** La même table que la carte (`world/town.ts`). */
export const SHIFTS = reculs.list as unknown as Shifts;

/** Mètres devant un bâtiment qui comptent encore comme chez lui, pour ce qui porte son nom. */
const DOORSTEP = 2.5;
/** Des directions et des vitesses, pas des places. */
const VECTORS = new Set(['move', 'velocity', 'look', 'input']);

/** Rend le nombre de places décalées. `applied` : ce que le fichier dit avoir déjà reçu. */
export function applyShifts(state: GameState, map: MapDef, applied: Shifts = {}): number {
  const list = map.buildings.flatMap((b) => {
    const now = SHIFTS[b.id] ?? [0, 0], was = applied[b.id] ?? [0, 0], dx = now[0] - was[0], dz = now[1] - was[1];
    return dx || dz ? [{ id: b.id, dx, dz, old: { rect: { ...b.rect, cx: b.rect.cx - dx, cz: b.rect.cz - dz }, angle: b.angle } }] : [];
  });
  if (!list.length) return 0;
  type Move = (typeof list)[number];
  const byId = new Map(list.map((m) => [m.id, m])), seen = new Set<object>();
  let count = 0;
  const owner = (id: unknown): Move | undefined => (typeof id === 'string' ? byId.get(id.split('/')[0]) : undefined);
  // À moins d'un mètre de l'origine, dans le mur de la planque : un champ vide ou une direction, jamais une place.
  const within = (p: Vec2) => (Math.abs(p.x) <= 1 && Math.abs(p.z) <= 1 ? undefined : list.find((m) => onPlacement(m.old, p)));
  const level = (l: unknown) => l === undefined || Number(l) === 0 || Number(l) >= INSIDE;
  const point = (p: Vec2, m = within(p)): void => {
    if (!m || seen.has(p) || !level(p.level)) return;
    seen.add(p);
    p.x += m.dx;
    p.z += m.dz;
    count++;
  };
  const cell = (r: CellRect | { cx: number; cz: number }, m?: Move): void => {
    const w = 'w' in r ? r.w : 1, d = 'd' in r ? r.d : 1;
    // Un rectangle plus grand que le bâtiment est un morceau de rue ou de quartier.
    m ??= within({ x: r.cx + w / 2, z: r.cz + d / 2 });
    if (!m || seen.has(r) || !level((r as { level?: number }).level) || w > m.old.rect.w || d > m.old.rect.d) return;
    seen.add(r);
    r.cx += m.dx;
    r.cz += m.dz;
    count++;
  };

  // D'abord ce qui porte le nom du bâtiment : même sur le pas de la porte, il suit.
  for (const c of state.contracts.list) for (const slot of c.target.routine) point(slot.pos, owner(slot.buildingId));
  for (const b of state.npc.bodies) { const m = owner(b.homeId); if (m && onPlacement(m.old, b.pos, DOORSTEP)) point(b.pos, m); }
  for (const t of [...state.crime.traces, ...state.crime.cases]) { const m = owner((t as { buildingId?: string | null }).buildingId); if (m && onPlacement(m.old, t.pos, DOORSTEP)) point(t.pos, m); }
  for (const [home, objects] of Object.entries(state.homes.added ?? {})) for (const o of objects) { const m = owner(home); if (m) cell(o.rect, m); }
  // Cambriolage ou porte d'immeuble : l'équipe à la porte ou à la fenêtre suit aussi, sinon le crochetage en cours s'arrête. Ceux de `homes.trips` : plus bas, comme le reste.
  const door = owner(state.homes.active?.homeId ?? state.homes.hall?.towerId);
  if (door) for (const u of state.mission?.units ?? []) if (u.vehicleId === null && u.faction === 'equipe' && onPlacement(door.old, u.pos, DOORSTEP)) { point(u.pos, door); point(u.prevPos, door); u.path = []; }

  const walk = (o: unknown): void => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    const r = o as Record<string, unknown>;
    if (typeof r.x === 'number' && typeof r.z === 'number') point(r as unknown as Vec2);
    if (typeof r.cx === 'number' && typeof r.cz === 'number') cell(r as unknown as CellRect);
    for (const k in r) {
      if (k === 'memo') memo(r[k] as Record<string, unknown>);
      else if (!VECTORS.has(k)) walk(r[k]);
    }
  };
  /** Une place écrite en deux nombres : `indic_x` et `indic_z`, `posteX` et `posteZ`. */
  const memo = (r: Record<string, unknown>): void => {
    for (const k in r) {
      const z = k.slice(0, -1) + (k.endsWith('X') ? 'Z' : 'z');
      if (!/[xX]$/.test(k) || typeof r[k] !== 'number' || typeof r[z] !== 'number') continue;
      const m = within({ x: r[k] as number, z: r[z] as number });
      if (m) { r[k] = (r[k] as number) + m.dx; r[z] = (r[z] as number) + m.dz; count++; }
    }
  };
  walk(state);
  return count;
}
