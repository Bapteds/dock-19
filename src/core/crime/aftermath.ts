/** Suites : scellés, fleurs, deuil, enterrement, logement vidé. Puis le dossier s'efface et la vie reprend. */
import { CRIME } from '../../data';
import { publishNews } from '../city';
import { addReputation } from '../crowd';
import { linksOf } from '../npc';
import { districtAt, inRect, rectCenter, rectDistance } from '../query';
import type { CaseFile, SimContext, Vec2 } from '../types';
import { actorOf, sendAway, spawnActor, walkTo } from './actors';
import { LATE, de, inSight, isAround, isNear, num, outing, person } from './common';
import { archive } from './open';
import { victimsOf } from './discover';

const A = CRIME.aftermath;

export function churchyard({ map }: SimContext): Vec2 {
  // Au bord de la place : son milieu est gardé par le gang qui la tient, qui prendrait un visiteur pour un attaquant.
  const { band, captureZone } = map.streets.place_marche;
  const spots = map.walkSpots.filter((s) => s.kind === 'groupe' && inRect(s.pos, band)).map((s) => ({ pos: s.pos, d: rectDistance(s.pos, captureZone) }));
  return spots.sort((a, b) => b.d - a.d || a.pos.x - b.pos.x)[0]?.pos ?? rectCenter(captureZone);
}

/** Vrai quand il n'y a plus rien à jouer pour cette affaire. */
export function stepAftermath(ctx: SimContext, file: CaseFile): boolean {
  const { state } = ctx, { aftermath: a, memo } = file, { now } = state.time;
  if (a.sealedUntil && now >= a.sealedUntil) a.sealedUntil = 0;
  if (a.flowersUntil && now >= a.flowersUntil) a.flowersUntil = 0;
  if (a.closedUntil && now >= a.closedUntil) a.closedUntil = 0;
  if (a.emptiedAt && now >= a.emptiedAt) a.emptiedAt = 0;
  if (a.funeralAt && now >= a.funeralAt) funeral(ctx, file);
  if (typeof memo.issue === 'string') archive(ctx, file, memo.issue as Parameters<typeof archive>[2]);
  return memo.resume === true && !a.sealedUntil && !a.flowersUntil && !a.closedUntil && !a.emptiedAt && !a.funeralAt
    && !state.crime.calls.some((c) => c.caseId === file.id);
}

/** Place du Marché, à l'heure prévue. Les proches viennent vraiment si le joueur est dans le coin ; y aller se remarque en bien. */
function funeral(ctx: SimContext, file: CaseFile): void {
  const { state, rng } = ctx, { memo, aftermath } = file, { now } = state.time, at = churchyard(ctx), mission = outing(state);
  if (typeof memo.obsequesA !== 'number') {
    memo.obsequesA = now + A.funeralTime;
    ctx.emit({ type: 'funeral_started', caseId: file.id, pos: at, until: memo.obsequesA });
    publishNews(ctx, { kind: 'deces', caseId: file.id, streetId: 'place_marche', name: file.victim?.name ?? null, source: 'journal', body: `Les proches ${de(file.victim?.name ?? 'la victime')} se retrouvent place du Marché.` });
    if (mission && isNear(state, at, CRIME.emergency.liveRange)) {
      const own = victimsOf(file).flatMap((id) => linksOf(state, id)).map((l) => l.personId).filter((id, i, all) => all.indexOf(id) === i && isAround(state, id));
      own.slice(0, LATE.mourners).forEach((id, i) => {
        const u = spawnActor(ctx, mission, 'habitant', at, at, person(state, id));
        if (u) memo[`proche_${i}`] = u.id;
      });
    }
  }
  const over = now >= num(memo, 'obsequesA');
  for (let i = 0; i < LATE.mourners; i++) {
    const id = memo[`proche_${i}`], u = typeof id === 'number' ? actorOf(ctx, id) : null;
    if (!u) continue;
    if (over) { sendAway(ctx, u.id); continue; }
    const turn = (i / LATE.mourners) * 2 * Math.PI, place = { x: at.x + Math.sin(turn) * 2.5, z: at.z + Math.cos(turn) * 2.5 };
    if (walkTo(ctx, u, place, at) && memo.larmes !== true && inSight(state, at) && typeof u.ai?.memo.personId === 'string') {
      memo.larmes = true;
      ctx.emit({ type: 'person_acts', personId: u.ai.memo.personId, pos: { ...u.pos }, act: 'pleure' });
    }
  }
  if (memo.present !== true && isNear(state, at, LATE.attendRange) && rng.chance(0.1)) {
    memo.present = true;
    addReputation(ctx, districtAt(ctx.map, file.pos), LATE.attendReputation, 'enterrement');
  }
  if (over) aftermath.funeralAt = 0;
}
