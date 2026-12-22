/** Passants et épicier : flânent, paniquent, fuient, et préviennent la police s'ils ont vu l'équipe agir. */
import { AI } from '../../data';
import { angleDelta, distance, headingTo, inRect, unitById } from '../query';
import { STREET_IDS, type StreetId, type Unit, type Vec2 } from '../types';
import {
  LOOK_TICKS, type AiUnit, type Brain, bark, getPoint, goTo, hold, inTown, num, pause, sees, setPoint,
} from './common';
import { startFlee, thinkFlee } from './flee';

const isClerk = (u: AiUnit) => u.enemy === 'epicier';

/** Peur et témoignage, à chaque pas. */
export function stepCivilians(b: Brain): void {
  const civilians = b.units.filter((u) => u.faction === 'civil');
  for (const e of b.ctx.lastEvents) {
    let source: Vec2;
    let reach = AI.civilian.panicRadius;
    let culpritId: number | null;
    if (e.type === 'shot') {
      source = e.from;
      reach *= e.noise;
      culpritId = e.shooterId;
    } else if (e.type === 'melee') {
      source = e.pos;
      culpritId = e.attackerId;
    } else if (e.type === 'thrown') {
      source = e.to;
      culpritId = e.unitId;
    } else if (e.type === 'unit_down') {
      source = e.pos;
      culpritId = e.killerId;
    } else continue;
    const culprit = unitById(b.ctx.state, culpritId);
    for (const u of civilians) {
      const d = distance(u.pos, source);
      if (d > reach) continue;
      const loud = e.type === 'shot';
      const witness = culprit !== null && sees(b, u, culprit.pos);
      // Une bagarre silencieuse ne fait peur qu'à ceux qui la voient.
      if (!loud && !witness && !sees(b, u, source)) continue;
      if (witness) testify(b, u, culprit);
      panic(b, u, source);
    }
  }
  const { mission } = b;
  const { heist } = b.ctx.map;
  if (mission.kind === 'braquage' && b.ctx.state.time.tick % LOOK_TICKS === 0) {
    const robber = b.active.find((o) => o.faction === 'equipe' && inRect(o.pos, heist.interior));
    if (robber) {
      for (const u of civilians) {
        if (!isClerk(u) || u.ai.mode === 'panique' || !sees(b, u, robber.pos)) continue;
        panic(b, u, robber.pos);
      }
    }
  }
  // Le téléphone marche aussi une fois sorti de la carte ; seul un témoin à terre se tait.
  for (const u of mission.units) {
    if (u.faction !== 'civil' || !u.ai || u.ai.reportIn === null) continue;
    if (u.life !== 'actif' && u.life !== 'parti') continue;
    u.ai.reportIn -= b.ctx.dt;
    if (u.ai.reportIn > 0) continue;
    u.ai.reportIn = null;
    b.ctx.emit({ type: 'witness_reported', unitId: u.id, pos: { ...u.pos } });
  }
}

/** N'appelle qu'une fois, et seulement contre l'équipe. L'alarme de l'épicier est gérée par `world`. */
function testify(b: Brain, u: AiUnit, culprit: Unit): void {
  if (isClerk(u) || culprit.faction !== 'equipe' || u.ai.memo.temoin === true) return;
  u.ai.memo.temoin = true;
  u.ai.reportIn = b.ctx.rng.range(AI.civilian.reportDelay[0], AI.civilian.reportDelay[1]);
  u.ai.lastSeen = { unitId: culprit.id, pos: { ...culprit.pos }, at: b.now };
}

function panic(b: Brain, u: AiUnit, source: Vec2): void {
  setPoint(u, 'danger', source);
  if (u.ai.mode === 'panique') return;
  if (isClerk(u)) {
    // L'épicier se baisse derrière son comptoir.
    u.ai.mode = 'panique';
    bark(b, u, 'panique');
    hold(b, u);
    return;
  }
  u.ai.mode = 'panique';
  // Un court instant de stupeur avant de courir.
  u.ai.memo.fuitA = b.now + b.ctx.rng.range(0, AI.thinkInterval);
  // Au calme, il réfléchit moins souvent : la peur le réveille.
  if (inTown(b)) u.ai.nextThinkTick = b.ctx.state.time.tick;
  hold(b, u);
}

/**
 * Promenade en ville : la prochaine étape est devant lui, dans sa rue ou parfois dans la voisine.
 * Il ne fait demi-tour que s'il n'a plus rien devant, et ne revient pas d'où il vient.
 */
function stroll(b: Brain, u: AiUnit): Vec2 | null {
  const { streets } = b.ctx.map;
  const { rng } = b.ctx;
  const from = getPoint(u, 'depuis');
  const at = STREET_IDS.indexOf(u.ai.streetId);
  const options: { to: Vec2; streetId: StreetId }[] = streets[u.ai.streetId].civilianSpawns.map((to) => ({ to, streetId: u.ai.streetId }));
  // Une seule étape voisine parmi celles de sa rue : il change de rue de temps en temps.
  const next = rng.pick([at - 1, at + 1].filter((i) => i >= 0 && i < STREET_IDS.length).map((i) => STREET_IDS[i]));
  const near = [...streets[next].civilianSpawns].sort((p, q) => distance(p, u.pos) - distance(q, u.pos))[0];
  if (near) options.push({ to: near, streetId: next });
  const fresh = options.filter((o) => distance(o.to, u.pos) > 3 && (!from || distance(o.to, from) > 3));
  const ahead = from ? fresh.filter((o) => Math.abs(angleDelta(headingTo(from, u.pos), headingTo(u.pos, o.to))) < Math.PI / 2) : fresh;
  const pool = ahead.length ? ahead : fresh;
  if (!pool.length) return null;
  const choice = rng.pick(pool);
  setPoint(u, 'depuis', u.pos);
  u.ai.streetId = choice.streetId;
  return choice.to;
}

export function thinkCivil(b: Brain, u: AiUnit): void {
  const { memo } = u.ai;
  if (isClerk(u)) {
    if (u.order?.type !== 'attendre') hold(b, u);
    return;
  }
  if (u.ai.mode === 'panique') {
    const danger = getPoint(u, 'danger');
    const dangers = danger ? [danger] : [];
    if (b.now < num(u, 'fuitA')) return;
    if (memo.fuit === true) thinkFlee(b, u, dangers);
    else {
      memo.fuit = true;
      startFlee(b, u, dangers);
    }
    return;
  }
  if (b.now < num(u, 'pauseA')) return;
  let to = getPoint(u, 'but');
  if (!to) {
    if (inTown(b)) to = stroll(b, u);
    else {
      const spots = b.ctx.map.streets[u.ai.streetId].civilianSpawns;
      const others = spots.filter((p) => distance(p, u.pos) > 3);
      if (others.length) to = b.ctx.rng.pick(others);
    }
    if (!to) return;
    setPoint(u, 'but', to);
  }
  if (!goTo(b, u, to, false)) return;
  setPoint(u, 'but', null);
  memo.pauseA = b.now + pause(b);
}
