/**
 * Téléphone. Joueur recherché et perdu de vue : les patrouilles en ville fouillent la zone de `nav.search`. Rien ne tourne tant que
 * `PHONE_OPEN` est faux.
 *
 * Ce que la police sait, et rien d'autre :
 * la zone de `nav.search`, celle que la carte montre. Elle vient des regards des agents, et du réseau quand le téléphone est suivi
 * (`crime.traceZone`). Éteint, la zone reste où elle était et s'élargit : la patrouille aussi. Sans aucun regard, elle cherche comme avant.
 *
 * Notes : `mission.memo.vu_a` = quand un agent a vu l'équipe pour la dernière fois ; `ratisse` d'un agent = son point.
 */
import { AI } from '../../data';
import { traceZone } from '../crime/phone';
import { PHONE_OPEN, cellCenter, distance, inRect, toCell } from '../query';
import type { Vec2 } from '../types';
import { findPath, isWalkable } from '../world';
import { type AiUnit, type Brain, getPoint, goTo, hold, inFire, inTown, num, setPoint } from './common';
import { feudGoal } from './feud';

export interface Hunt {
  center: Vec2;
  radius: number;
  /** Le téléphone est suivi. */
  traced: boolean;
  /** Dernier regard d'un agent. */
  seenAt: number;
}

// Réglages de structure, sans clé dans `src/data`.
/** Points tirés au plus, et combien en comparer. */
const TRIES = 10, PICKS = 3;
/** Téléphone suivi : un point plus loin que ça se rejoint en courant. Sinon, elle ratisse au pas. */
const HURRY = 10;

const known = (v: unknown): number => (typeof v === 'number' ? v : -Infinity);

/** À chaque pas : ce que la radio de la police garde du dernier regard d'un agent sur l'équipe, même s'il n'est plus là. */
export function stepHunt(b: Brain): void {
  if (!PHONE_OPEN || !inTown(b)) return;
  const { memo } = b.mission;
  if (b.ctx.state.police.level === 0) {
    delete memo.vu_a;
    return;
  }
  for (const u of b.units) {
    const seen = u.faction === 'police' && u.enemy !== 'convoyeur' ? u.ai.lastSeen : null;
    if (seen && seen.at > known(memo.vu_a)) memo.vu_a = seen.at;
  }
}

/** La zone que cette patrouille peut fouiller. null : pas de recherche, personne ne l'a vu, ou téléphone fermé. */
export function huntOf(b: Brain, u: AiUnit): Hunt | null {
  const { state } = b.ctx, zone = state.nav.search;
  if (!PHONE_OPEN || !zone || !inTown(b) || state.police.level === 0) return null;
  const seenAt = known(b.mission.memo.vu_a);
  if (seenAt === -Infinity || feudGoal(b, u)) return null;
  return { center: zone.center, radius: zone.radius, traced: traceZone(state).radius < 1, seenAt };
}

/** Un point de la zone, plus souvent près du centre, et loin de ce que fouillent les autres. `fits` dit où ce point tombe vraiment. */
export function huntSpot(b: Brain, u: AiUnit, hunt: Hunt, fits: (p: Vec2) => Vec2 | null): Vec2 | null {
  const { rng } = b.ctx;
  const others = b.units.flatMap((o) => (o !== u && o.faction === 'police' ? [getPoint(o, 'ratisse') ?? o.pos] : []));
  let best: Vec2 | null = null, bestGap = -1;
  for (let i = 0, kept = 0; i < TRIES && kept < PICKS; i++) {
    // Distance tirée à plat : autant de points dans chaque anneau, donc bien plus serrés au centre.
    const away = rng.range(0, hunt.radius), turn = rng.range(0, 2 * Math.PI);
    const p = fits({ x: hunt.center.x + Math.sin(turn) * away, z: hunt.center.z + Math.cos(turn) * away });
    if (!p || distance(p, hunt.center) > hunt.radius) continue;
    kept++;
    const gap = Math.min(distance(p, u.pos), ...others.map((o) => distance(o, p)));
    if (gap > bestGap) { bestGap = gap; best = p; }
  }
  return best;
}

/** À pied : d'un point de la zone à l'autre, avec un arrêt pour regarder. */
export function sweep(b: Brain, u: AiUnit, hunt: Hunt): void {
  const { memo } = u.ai, { state, map } = b.ctx;
  if (b.now < num(u, 'guetA')) return;
  let to = getPoint(u, 'ratisse');
  // La zone a bougé entre-temps : ce point n'en fait plus partie.
  if (to && distance(to, hunt.center) > hunt.radius) to = null;
  if (!to) {
    to = huntSpot(b, u, hunt, (p) => {
      const cell = toCell(p), spot = cellCenter(cell);
      const shut = !inRect(spot, b.mission.area) || !isWalkable(state, map, cell) || inFire(b, spot) || map.homes.some((h) => inRect(spot, h.interior));
      return shut ? null : spot;
    });
    if (to && !findPath(state, map, u.pos, to)) to = null;
    setPoint(u, 'ratisse', to);
    if (!to) { memo.guetA = b.now + AI.thinkInterval; hold(b, u); return; }
  }
  if (!goTo(b, u, to, hunt.traced && distance(u.pos, to) > HURRY)) return;
  setPoint(u, 'ratisse', null);
  memo.guetA = b.now + AI.patrolPause[hunt.traced ? 0 : 1];
  hold(b, u);
}
