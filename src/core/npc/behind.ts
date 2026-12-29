/**
 * Derrière la porte encore fermée : ceux qui sont chez eux entendent qu'on la force, qu'on la crochète mal ou qu'on casse la vitre.
 * Ils n'ont pas encore d'unité : `npc.memo` garde leur doute, et `populateHome` les place réveillés, en route vers le bruit.
 *
 * Clés, effacées quand le calme revient ou que la maison s'ouvre : `guet` (la maison), `guetA` (dernier bruit entendu),
 * `eveil_<habitant>` (doute, 0 à 100), `leve_<habitant>` (instant où il s'est levé).
 */
import { NPC } from '../../data';
import { cellCenter, distance, isUpstairs } from '../query';
import type { GameEvent, HomeDef, NpcState, Resident, SimContext, Vec2 } from '../types';
import { isInvited } from '../phone/read';
import { findPath, fromHome, homeById, interiorOf } from '../world';
import { HOLD_SUSPICION, num, type Scene } from './common';
import { presentAt } from './people';
import { isAsleep } from './residents';
import { heardAt } from './senses';

// Réglages techniques.
/** Il tend l'oreille avant de se lever, puis s'arrête à deux pas de la porte. */
const LISTEN = 1, STOP = 1.6;
/** Sans autre bruit, il se recouche. */
const SETTLE = 25;
/** Personne n'a encore d'unité : un numéro qui n'est à personne. Le premier est -2, `PLAYER_ID` vaut -1. */
const VOICE = -2;

export interface Placed { resident: Resident; asleep: boolean; pos: Vec2; look: Vec2 }

/** Qui est là, et où, quand la maison s'ouvre. Pure : la même réponse avant et après l'ouverture. */
export function placesIn(ctx: SimContext, homeId: string): Placed[] {
  const { state, map } = ctx, plan = interiorOf(map, homeId), home = homeById(map, homeId), taken: Vec2[] = [];
  if (!plan || !home) return [];
  return presentAt(state, homeId).filter((r) => state.npc.memo[`mort_${r.id}`] !== true).map((r) => {
    const asleep = isAsleep(r, state.time.now);
    const free = plan.spots.filter((p) => !taken.includes(p.pos));
    // Deux dormeurs partagent un lit double : à défaut, la place la plus proche.
    const spot = free.find((p) => (p.use === 'lit') === asleep) ?? plan.spots.find((p) => (p.use === 'lit') === asleep) ?? free[0] ?? plan.spots[0];
    taken.push(spot.pos);
    // Un plan d'appartement est droit : tout se pose ensuite sur l'immeuble.
    return { resident: r, asleep, pos: fromHome(map, home, spot.pos), look: fromHome(map, home, { x: spot.pos.x + Math.sin(spot.heading), z: spot.pos.z + Math.cos(spot.heading) }) };
  });
}

function forget(npc: NpcState): void {
  for (const key in npc.memo) if (key === 'guet' || key === 'guetA' || key.startsWith('eveil_') || key.startsWith('leve_')) delete npc.memo[key];
}

/** Son doute à cet instant : il tient un moment, puis retombe comme chez tout le monde. */
export function doubtOf(npc: NpcState, residentId: string, now: number): number {
  const idle = Math.max(0, now - num(npc.memo, 'guetA', now) - HOLD_SUSPICION);
  return Math.max(0, num(npc.memo, `eveil_${residentId}`) - idle * NPC.suspicion.decayPerSecond);
}

/** À chaque pas. `events` : le pas précédent. Un bruit seul rend méfiant, jamais alerté : il faut voir pour appeler. */
export function listenBehindDoor(s: Scene, events: readonly GameEvent[]): void {
  const { ctx, npc, now } = s, { active } = ctx.state.homes;
  if (npc.memo.guet !== undefined && (now - num(npc.memo, 'guetA') > SETTLE || (active && active.homeId !== npc.memo.guet))) forget(npc);
  // On l'attend : la clé dans la serrure n'inquiète personne.
  if (!active || active.enteredBy !== null || isInvited(ctx.state, active.homeId)) return;
  const home = homeById(ctx.map, active.homeId);
  if (!home) return;
  // Une maison des quartiers neufs a sa porte dans la rue et ses pièces sur une nappe : le bruit traverse son mur comme celui des autres maisons.
  const outside = home.kind === 'logement' && home.floor === 0;
  for (const e of events) {
    if (e.type !== 'noise_made' || s.byId.get(e.unitId ?? -Infinity)?.faction !== 'equipe') continue;
    placesIn(ctx, home.id).forEach((p, i) => {
      const at = outside && !isUpstairs(e.pos) ? { x: p.pos.x, z: p.pos.z } : p.pos, id = p.resident.id, up = npc.memo[`leve_${id}`] !== undefined;
      const heard = heardAt(s, at, p.asleep && !up, e.pos, e.radius);
      // Un dormeur : une chance de se réveiller à chaque bruit qu'il entendrait éveillé, plus grande de près.
      const loud = p.asleep && !up ? heardAt(s, at, false, e.pos, e.radius) : 0, wakes = loud > 0 && ctx.rng.chance(NPC.hearing.wakeChance * loud);
      if (heard <= 0 && !wakes) return;
      npc.memo.guet = home.id;
      const doubt = Math.min(NPC.suspicion.alerteAt - 1, Math.max(wakes ? NPC.suspicion.mefiantAt : 0, doubtOf(npc, id, now) + NPC.hearing.suspicion * heard));
      npc.memo[`eveil_${id}`] = doubt;
      if (up || doubt < NPC.suspicion.mefiantAt) return;
      npc.memo[`leve_${id}`] = now;
      // Sa voix à travers la porte : le joueur sait qu'on l'a entendu.
      ctx.emit({ type: 'mind_changed', unitId: VOICE - i, pos: outside ? { ...home.doorOutside } : fromHome(ctx.map, home, cellCenter(home.door)), mode: 'mefiant', reaction: null, cause: 'bruit' });
    });
    if (npc.memo.guet === home.id) npc.memo.guetA = now;
  }
}

/** Où il en est quand la porte cède : debout, quelque part entre son lit et le bruit. null : il n'a rien entendu d'inquiétant. */
export function roused(ctx: SimContext, home: HomeDef, p: Placed, speed: number): { pos: Vec2; look: Vec2; doubt: number } | null {
  const { state, map } = ctx, { npc, time } = state, up = npc.memo[`leve_${p.resident.id}`];
  if (npc.memo.guet !== home.id || typeof up !== 'number') return null;
  const { interior: r } = home, hole = state.homes.active?.enteredBy === 'fenetre' ? home.window : home.door;
  const look = fromHome(map, home, cellCenter({ cx: Math.max(r.cx, Math.min(r.cx + r.w - 1, hole.cx)), cz: Math.max(r.cz, Math.min(r.cz + r.d - 1, hole.cz)) }));
  let pos = p.pos, left = speed * Math.max(0, time.now - up - LISTEN);
  for (const next of findPath(state, map, p.pos, look) ?? []) {
    const step = distance(pos, next), k = Math.min(1, left / Math.max(step, 1e-6));
    const to = { ...pos, x: pos.x + (next.x - pos.x) * k, z: pos.z + (next.z - pos.z) * k };
    if (distance(to, look) < STOP) break;
    pos = to;
    left -= step;
    if (left <= 0) break;
  }
  return { pos, look, doubt: Math.max(num(npc.memo, `eveil_${p.resident.id}`), NPC.suspicion.mefiantAt) };
}
export const settled = (npc: NpcState): void => { if (npc.memo.guet !== undefined) forget(npc); };
