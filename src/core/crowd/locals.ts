/**
 * V4. Les habitants dans la foule : un passant qui a un nom, un vrai trajet et un avis sur le joueur. Il sort d'une porte, va où
 * son emploi du temps l'envoie et rentre par une porte. Rien ici ne tourne tant que `V4_OPEN` est faux.
 */
import { CROWD, PEOPLE } from '../../data';
import DATA from '../../data/people.json';
import { needsShelter } from '../city';
import { gesture, opinionOf, peopleNear, personOf } from '../npc/people';
import { legAt, nodeOf, shareOf, spotIndex, trackOf, type Leg } from '../npc/people/day';
import { seatOf } from '../npc/people/roster';
import { V4_OPEN, headingTo } from '../query';
import { WALKER_LOOKS, type Vec2, type Walker, type WalkerLook } from '../types';
import { APPROCHE, NOEUD, PLACE, RESEAU, capacity, gap, isCalm, num, teamGap, underFire, type Crowd } from './common';
import { setGoal, turnBack } from './move';

/** Pas entre deux regards sur ceux qui passent près d'ici, et arrivées au plus à chaque fois. */
export const LOCAL_TICKS = 20;
const PER_LOOK = 4;
/** On ne se tient pas sur quelqu'un qui sort de chez lui. */
const DOOR_GAP = 2.5;
/** Part du trajet pendant laquelle il est encore devant la porte. */
const AT_DOOR = 0.12;
/** Un abri plein : il réessaie au bout de ce temps. Sous un abri, il regarde le ciel de temps en temps. */
const RETRY = 6, WAIT = 4;

const ACTS = DATA.acts;

function legOf(c: Crowd, personId: string): { leg: Leg; share: number } | null {
  const { state } = c.ctx, seat = seatOf(state, personId), p = seat && personOf(state, personId);
  if (!seat || !p) return null;
  const { leg, hour } = legAt(seat, p, c.now);
  return { leg, share: leg.next ? shareOf(leg, hour) : 0 };
}

/**
 * Prend la place d'un passant anonyme. `start` : la rue se peuple d'un coup, il peut être n'importe où. Ensuite, il sort d'une porte ou
 * d'un endroit que personne ne voit.
 */
export function meetLocals(c: Crowd, create: (pos: Vec2) => Walker, isHidden: (p: Vec2) => boolean, wanted: number, start: boolean): void {
  const { ctx, crowd, net } = c, { state } = ctx, lead = c.team[0];
  if (!V4_OPEN || !c.mission.sortie?.player || !lead) return;
  const here = new Set(crowd.walkers.flatMap((w) => (w.personId ? [w.personId] : [])));
  let left = start ? PEOPLE.sceneMax : PER_LOOK;
  for (const p of peopleNear(state, lead.pos, start ? CROWD.spawnMax : PEOPLE.sceneRange)) {
    if (left <= 0 || here.size >= PEOPLE.sceneMax) return;
    if (here.has(p.id)) continue;
    const now = legOf(c, p.id);
    if (!now) continue;
    const { leg, share } = now, track = leg.next ? trackOf(leg.place, leg.next, share) : null;
    const node = track ? track.from : nodeOf(net, leg.place), pos = track?.pos ?? net.nodes[node];
    const d = teamGap(c, pos), door = track !== null && share < AT_DOOR && spotIndex(leg.place) < 0;
    // Au milieu d'une rue quand elle se peuple d'un coup : on le verra plus tard, sur son trottoir.
    if (start && track && net.edges[track.edge].crossing) continue;
    if (d < DOOR_GAP || underFire(c, pos) || (!start && !door && !isHidden(pos))) continue;
    if (crowd.walkers.length >= Math.min(CROWD.maxWalkers, Math.max(1, wanted))) {
      // Le compte est bon : un inconnu que personne ne voit lui laisse la place.
      const i = crowd.walkers.findIndex((w) => !w.personId && w.groupId === null && isCalm(w) && (start || isHidden(w.pos)));
      if (i < 0) return;
      const [out] = crowd.walkers.splice(i, 1);
      if (out.spot >= 0) {
        c.booked[out.spot]--;
        const mode = num(out, 'm');
        if (mode === PLACE || mode === APPROCHE) c.seated[out.spot]--;
      }
    }
    const w = create(pos);
    w.personId = p.id;
    w.look = WALKER_LOOKS.find((l) => l === p.model) ?? (w.look as WalkerLook);
    Object.assign(w.memo, { m: NOEUD, n: node, g: node });
    if (track) {
      const e = net.edges[track.edge];
      Object.assign(w.memo, { m: RESEAU, e: track.edge, dir: track.dir, i: track.i, n: track.from, fx: pos.x, fz: pos.z, o: 0 });
      w.to = { ...e.pts[track.i] };
      w.heading = w.prevHeading = headingTo(pos, w.to);
    }
    here.add(p.id);
    left--;
    headFor(c, w);
  }
}

/**
 * Où va-t-il maintenant ? Son emploi du temps décide. Rend faux si ce passant est un inconnu ou n'a plus rien de prévu.
 * `memo.entre` : il est arrivé, il pousse la porte.
 */
export function headFor(c: Crowd, w: Walker): boolean {
  if (!w.personId) return false;
  const now = legOf(c, w.personId);
  if (!now) { delete w.personId; return false; }
  // Le trajet du moment, ou le lieu où il devrait déjà être.
  const place = now.leg.next ?? now.leg.place, node = nodeOf(c.net, place), spot = spotIndex(place);
  if (spot >= 0) {
    if (w.spot === spot && num(w, 'm') === PLACE) { w.until = c.now + CROWD.stay.groupe[0]; return true; }
    if (c.booked[spot] >= capacity(c.ctx.map.walkSpots[spot].kind)) return false;
    setGoal(c, w, node, spot);
    return true;
  }
  if (num(w, 'm') === NOEUD && num(w, 'n') === node) { w.memo.entre = true; return true; }
  setGoal(c, w, node, -1);
  return true;
}
/** Arrivé devant la porte où il allait. */
export function isBack(c: Crowd, w: Walker): boolean {
  if (!w.personId || w.spot >= 0 || num(w, 'n') !== num(w, 'g') || !isCalm(w)) return false;
  const now = legOf(c, w.personId);
  return !!now && nodeOf(c.net, now.leg.next ?? now.leg.place) === num(w, 'n') && spotIndex(now.leg.next ?? now.leg.place) < 0;
}

/** Averse : une porte, un abribus ou une terrasse à portée. Rend vrai s'il vient de changer de route. */
export function shelter(c: Crowd, w: Walker): boolean {
  if (!V4_OPEN) return false;
  if (!needsShelter(c.ctx.state)) {
    if (w.memo.abri === true) { delete w.memo.abri; w.until = Math.min(w.until, c.now + (w.id % 5)); }
    return false;
  }
  if (w.memo.abri === true) {
    if (num(w, 'm') !== PLACE) return false;
    w.memo.sort = true; // il attend sous le porche, il n'entre pas
    w.until = Math.max(w.until, c.now + WAIT);
    return false;
  }
  // Certains marchent sous la pluie, toujours les mêmes.
  if ((w.id * 37) % 100 < DATA.shelter.walkMult * 100 || c.now < num(w, 'abriA') || w.groupId !== null) return false;
  const mode = num(w, 'm');
  if ((mode !== RESEAU && mode !== NOEUD) || (mode === RESEAU && c.net.edges[num(w, 'e')].crossing)) return false;
  w.memo.abriA = c.now + RETRY;
  let best = -1, near = DATA.shelter.range;
  c.ctx.map.walkSpots.forEach((s, i) => {
    if ((s.kind !== 'porte' && s.kind !== 'arret' && s.kind !== 'terrasse') || c.net.spotNode[i] < 0 || c.booked[i] >= capacity(s.kind)) return;
    const d = gap(s.pos, w.pos);
    if (d < near) { near = d; best = i; }
  });
  if (best < 0) return false;
  setGoal(c, w, c.net.spotNode[best], best);
  w.memo.abri = true;
  return true;
}

/** Il croise le personnage : il l'évite, ou le salue. Rend 'salue' s'il s'arrête un instant. */
export function react(c: Crowd, w: Walker): 'salue' | null {
  if (!w.personId || !V4_OPEN || c.now < num(w, 'avisA') || teamGap(c, w.pos) > ACTS.range) return null;
  w.memo.avisA = c.now + ACTS.again;
  const opinion = opinionOf(c.ctx.state, w.personId);
  if (opinion <= ACTS.avoidAt) {
    if (gesture(c.ctx, w.personId, w.pos, 'evite') && num(w, 'm') === RESEAU) turnBack(w, c.net.edges);
    return null;
  }
  return opinion >= ACTS.offerAt && gesture(c.ctx, w.personId, w.pos, 'offre') ? 'salue' : null;
}
