/** La police : recherche, sommation, avance couverte par binômes, garde des barrages. */
import { AI } from '../../data';
import { distance, rectCenter } from '../query';
import type { Vec2 } from '../types';
import {
  type AiUnit, type Brain, alliesOf, getPoint, goTo, hold, knownThreats, num, pickCover, setPoint,
} from './common';
import { fight, search } from './fight';
import { keepTrack, spreadAlert } from './perception';

export function thinkPolice(b: Brain, u: AiUnit): void {
  const { ai } = u;
  const post = roadblock(b, u);
  if (ai.mode === 'combat') {
    if (!keepTrack(b, u)) {
      ai.mode = 'mefiant';
      ai.memo.trajet = null;
      ai.memo.guetA = null;
      return;
    }
    spreadAlert(b, u);
    // Pendant que la moitié avance, l'autre couvre.
    const turn = Math.floor(b.now / AI.patrolPause[0]) % 2 === u.id % 2;
    const alone = !alliesOf(b, u).some((o) => o.ai.mode === 'combat');
    fight(b, u, { canFlank: false, canAdvance: !post && (turn || alone), holds: false });
    return;
  }
  if (post) {
    guardPost(b, u, post);
    return;
  }
  patrol(b, u);
}

/** Position signalée par la radio : dernier contact, dernier bruit, dernier corps, sinon le cœur de la mission. */
function dispatch(b: Brain, u: AiUnit): Vec2 {
  const own = u.ai.lastSeen;
  const known = knownThreats(b, u)[0] ?? own;
  if (known) return { ...known.pos };
  const noise = getPoint(u, 'bruit');
  if (noise) return noise;
  const { mission } = b;
  const bodies = mission.containers.filter((c) => c.kind === 'corps');
  if (bodies.length) {
    const c = bodies[bodies.length - 1].cell;
    return { x: c.cx + 0.5, z: c.cz + 0.5 };
  }
  return rectCenter(mission.kind === 'braquage' ? b.ctx.map.heist.interior : b.ctx.map.streets[mission.streetId].captureZone);
}

/** Va au point signalé, fouille autour, puis patrouille la rue. */
function patrol(b: Brain, u: AiUnit): void {
  const { ai } = u;
  const { memo } = ai;
  // Un bruit plus récent relance la recherche.
  if (num(u, 'bruitA') > num(u, 'pisteA')) {
    setPoint(u, 'piste', getPoint(u, 'bruit'));
    memo.pisteA = num(u, 'bruitA');
    memo.guetA = null;
    setPoint(u, 'fouille', null);
  }
  let trail = getPoint(u, 'piste');
  if (!trail) {
    trail = dispatch(b, u);
    setPoint(u, 'piste', trail);
    memo.pisteA = b.now;
  }
  if (typeof memo.guetA !== 'number') {
    if (!goTo(b, u, trail, true)) return;
    memo.guetA = b.now;
  }
  if (b.now - num(u, 'pisteA') < AI.police.loseTrackAfter * 2) {
    search(b, u);
    return;
  }
  const points = b.ctx.map.streets[b.mission.streetId].patrol;
  if (!points.length || b.now < num(u, 'guetA')) return;
  const step = num(u, 'ronde', u.id) % points.length;
  if (!goTo(b, u, points[step], false)) return;
  memo.ronde = step + 1;
  memo.guetA = b.now + AI.patrolPause[0];
  ai.mode = 'calme';
  hold(b, u);
}

/** Un agent par barrage, s'il en reste au moins deux pour chercher. Les plus proches y vont. */
function roadblock(b: Brain, u: AiUnit): Vec2 | null {
  const props = b.mission.props.filter((p) => p.asset === 'barrage_police');
  const mine = props.find((p) => p.id === u.ai.memo.barrage);
  if (mine) return rectCenter(mine.rect);
  if (!props.length || u.ai.mode === 'combat') return null;
  const squad = b.units.filter((o) => o.faction === 'police');
  const guards = squad.filter((o) => typeof o.ai.memo.barrage === 'number');
  if (squad.length - guards.length <= 2) return null;
  const free = props.filter((p) => !guards.some((o) => o.ai.memo.barrage === p.id));
  let best: (typeof free)[number] | null = null;
  for (const p of free) {
    if (!best || distance(rectCenter(p.rect), u.pos) < distance(rectCenter(best.rect), u.pos)) best = p;
  }
  if (!best) return null;
  u.ai.memo.barrage = best.id;
  return rectCenter(best.rect);
}

function guardPost(b: Brain, u: AiUnit, post: Vec2): void {
  let to = getPoint(u, 'poste');
  if (!to) {
    // Derrière le barrage, face à l'endroit signalé.
    to = pickCover(b, u, post, [dispatch(b, u)], { accept: (p) => distance(p, post) <= 3 }) ?? post;
    setPoint(u, 'poste', to);
  }
  if (distance(u.pos, to) > 3) goTo(b, u, to, true);
  else hold(b, u);
}
