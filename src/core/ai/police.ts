/** La police : recherche, sommation, avance couverte par binômes, garde des barrages, convoyeurs. En voiture : `drive.ts`. */
import { AI, COMBAT } from '../../data';
import { distance, inRect, isUpstairs, rectCenter, streetAt } from '../query';
import type { Vec2, Vehicle } from '../types';
import { nearestBase } from '../world';
import {
  type AiUnit, type Brain, act, alliesOf, getPoint, goTo, hold, inTown, knownThreats, num, pickCover, sees, setPoint,
} from './common';
import { thinkAboard, remount } from './drive';
import { feudGoal } from './feud';
import { fight, search } from './fight';
import { huntOf, sweep } from './hunt';
import { keepTrack, spreadAlert } from './perception';
import { thinkScene } from './scene';
import { raid } from './styles';
import { policeAway } from './tower';

/** Un convoyeur ne s'éloigne pas davantage de son fourgon. Réglage de structure. */
const CONVOY_RADIUS = 10;
/** Plus loin que cela de tout accès, on est en campagne : en ville, le plus proche est à moins de 50 m. */
const OUT_OF_TOWN = 120;
/** Un coin de route où disparaître, en mètres de lui, et combien on en essaie d'un coup. */
const CORNER = { min: 30, max: 140, tries: 3 };

export function thinkPolice(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (u.vehicleId !== null) {
    thinkAboard(b, u);
    return;
  }
  if (ai.role === 'convoyeur' || u.enemy === 'convoyeur') {
    escort(b, u);
    return;
  }
  if (thinkScene(b, u)) return;
  if (remount(b, u) || goHome(b, u)) return;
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
    fight(b, u, { canFlank: false, canAdvance: !post && (turn || alone), holds: false, tactic: raid });
    return;
  }
  if (post) {
    guardPost(b, u, post);
    return;
  }
  patrol(b, u);
}

/** Convoyeur descendu : il défend son fourgon, sans poursuivre ni patrouiller. */
function escort(b: Brain, u: AiUnit): void {
  const { ai } = u;
  let van: Vehicle | null = null;
  for (const v of b.ctx.state.traffic.vehicles) {
    if (v.role === 'fourgon_blinde' && (!van || distance(v.pos, u.pos) < distance(van.pos, u.pos))) van = v;
  }
  if (van) ai.home = { ...van.pos };
  if (ai.mode === 'combat' && keepTrack(b, u)) {
    spreadAlert(b, u);
    if (distance(u.pos, ai.home) > CONVOY_RADIUS) goTo(b, u, ai.home, true);
    else fight(b, u, { canFlank: false, canAdvance: false, holds: true });
    return;
  }
  if (ai.mode === 'combat') ai.mode = 'mefiant';
  if (distance(u.pos, ai.home) > CONVOY_RADIUS / 2) goTo(b, u, ai.home, false);
  else hold(b, u);
}

/** Ville : plus personne n'est recherché et plus personne ne se bat, la patrouille s'en va. */
function goHome(b: Brain, u: AiUnit): boolean {
  if (!inTown(b) || b.ctx.state.police.level > 0 || isUpstairs(u.pos) || feudGoal(b, u)) return false;
  if (b.units.some((o) => o.faction === 'police' && o.ai.mode === 'combat')) return false;
  const team = b.active.filter((o) => o.faction === 'equipe');
  const watched = (p: Vec2) => team.some((o) => distance(o.pos, p) <= COMBAT.vision.range && sees(b, o, p));
  const { map } = b.ctx, nearest = (list: Vec2[]) => list.reduce((p, q) => (distance(q, u.pos) < distance(p, u.pos) ? q : p));
  u.ai.mode = 'calme';
  let to = getPoint(u, 'depart');
  // Il ne s'évapore pas sous les yeux de l'équipe : l'accès le plus proche hors de vue, sinon le plus proche.
  if (!to || (distance(u.pos, to) <= AI.coverSearchRadius && watched(to))) {
    const all = map.streetIds.flatMap((id) => map.streets[id].policeSpawns), hidden = all.filter((p) => !watched(p));
    to = nearest(hidden.length ? hidden : all);
    // En campagne, pas d'accès : il prend la route du commissariat, et disparaît en chemin dès qu'on ne le voit plus.
    if (distance(to, u.pos) > OUT_OF_TOWN) to = nearestBase(map, 'commissariat', u.pos)?.pos ?? to;
  }
  setPoint(u, 'depart', to);
  if (act(b, u, { type: 'fuir', to: { ...to } })) return true;
  setPoint(u, 'depart', null);
  if (distance(to, u.pos) <= OUT_OF_TOWN) return true;
  // Aucun trottoir ne mène d'ici à la ville : un coin de route à l'écart, plus près de lui que de l'équipe.
  const corners = map.walk.nodes.filter((n) => {
    const gap = distance(n, u.pos);
    return gap >= CORNER.min && gap <= CORNER.max && team.every((o) => distance(o.pos, n) > gap) && !watched(n);
  }).sort((p, q) => distance(p, u.pos) - distance(q, u.pos));
  for (let i = 0; i < CORNER.tries && i < corners.length; i++) {
    const { x, z } = corners[Math.floor((i * corners.length) / CORNER.tries)];
    if (!act(b, u, { type: 'fuir', to: { x, z } })) continue;
    setPoint(u, 'depart', { x, z });
    u.ai.memo.echec = false;
    break;
  }
  return true;
}

/** Position signalée par la radio : dernier contact, dernier bruit, dernier corps, sinon le cœur de la mission. */
function dispatch(b: Brain, u: AiUnit): Vec2 {
  const rival = feudGoal(b, u);
  if (rival) return rival;
  const own = u.ai.lastSeen;
  const known = knownThreats(b, u)[0] ?? own;
  if (known) return { ...known.pos };
  const noise = getPoint(u, 'bruit');
  if (noise) return noise;
  const { mission } = b;
  if (inTown(b)) {
    // Le lieu signalé à l'arrivée, s'il est dans la rue de l'équipe et pas devant sa planque.
    const { home } = u.ai;
    const street = b.ctx.map.streets[mission.streetId];
    return inRect(home, street.area) && !inRect(home, mission.exitZone) ? { ...home } : rectCenter(street.captureZone);
  }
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
  // Téléphone. Perdu de vue : la zone de recherche. Suivi, tous et tout de suite ; sinon un agent sur deux, une fois fouillés les abords
  // de la dernière piste, et l'autre garde la rue.
  const hunt = huntOf(b, u);
  if (hunt && (hunt.traced ? num(u, 'bruitA') <= hunt.seenAt || b.now - num(u, 'bruitA') >= AI.police.loseTrackAfter
    : u.id % 2 === 0 && b.now - num(u, 'pisteA') >= AI.police.loseTrackAfter * 2)) {
    sweep(b, u, hunt);
    return;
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
  // En ville, elle fouille la rue de la dernière piste, trottoirs compris : elle ne devine pas où l'équipe s'est cachée.
  const id = inTown(b) ? streetAt(b.ctx.map, trail) : b.mission.streetId, street = id === null ? null : b.ctx.map.streets[id];
  // Hors d'une rue à prendre : les lieux de passage des environs.
  const points = !street ? b.ctx.map.walkSpots.filter((s) => distance(s.pos, trail) < 45).map((s) => s.pos) : inTown(b) ? [...street.patrol, ...street.civilianSpawns] : street.patrol;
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
  if (inTown(b) && typeof u.ai.memo.barrage === 'number') {
    // Barrage retiré : il redevient disponible.
    u.ai.memo.barrage = null;
    setPoint(u, 'poste', null);
  }
  if (!props.length || u.ai.mode === 'combat') return null;
  const squad = b.units.filter((o) => o.faction === 'police');
  const guards = squad.filter((o) => typeof o.ai.memo.barrage === 'number');
  if (squad.length + policeAway(b) - guards.length <= 2) return null;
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
