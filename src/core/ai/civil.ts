/** Passants et épicier : flânent, paniquent, fuient, et préviennent la police s'ils ont vu l'équipe agir. */
import { AI, NPC } from '../../data';
import { isAimedAt } from '../npc/react';
import { angleDelta, distance, headingTo, inRect } from '../query';
import type { StreetId, Unit, Vec2 } from '../types';
import {
  LOOK_TICKS, type AiUnit, type Brain, bark, find, getPoint, goTo, hold, inTown, num, pause, sees, setPoint,
} from './common';
import { startFlee, thinkFlee } from './flee';
import { answersPolice } from './scene';

const isClerk = (u: AiUnit) => u.enemy === 'epicier';
/** Personnages d'événements : ils attendent à leur place. Seul un passant se promène. */
const isPosted = (u: AiUnit) => u.enemy !== 'passant';
/** Victimes d'une agression : cernées, elles se baissent au lieu de courir. */
const isVictim = (u: AiUnit) => u.enemy === 'recrue' || u.enemy === 'commercant';

/** Peur et témoignage, à chaque pas. */
export function stepCivilians(b: Brain): void {
  const civilians = b.units.filter((u) => u.faction === 'civil');
  if (!civilians.length && !b.mission.units.some((u) => u.faction === 'civil')) return;
  for (const e of b.ctx.lastEvents) {
    if (e.type === 'shop_deal') {
      // Il cède sous la menace, même sans arme pointée sur lui.
      const id = Number(b.mission.memo[e.shopId === 'epicerie' ? 'epicier' : `commercant_${e.shopId}`] ?? -1), u = civilians.find((o) => o.id === id);
      const by = u && e.deal === 'menace' && e.accepted && b.active.find((o) => o.faction === 'equipe' && o.vehicleId === null && distance(o.pos, u.pos) <= AI.civilian.panicRadius);
      if (by) panic(b, u, by.pos);
      continue;
    }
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
    const culprit = find(b, culpritId);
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
  if (inTown(b) && b.ctx.state.time.tick % LOOK_TICKS === 0) for (const u of civilians) fearGun(b, u);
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
    u.ai.memo.temoin = true;
    b.ctx.emit({ type: 'witness_reported', unitId: u.id, pos: { ...u.pos } });
  }
}

/** N'appelle qu'une fois, et seulement contre l'équipe. L'alarme de l'épicier est gérée par `world`. */
function testify(b: Brain, u: AiUnit, culprit: Unit): void {
  if (isPosted(u) || culprit.faction !== 'equipe' || u.ai.memo.temoin === true) return;
  u.ai.memo.temoin = true;
  // Venu de la foule, il a déjà son téléphone en main : `crowd` a fixé le délai.
  if (u.ai.reportIn !== null) return;
  u.ai.reportIn = b.ctx.rng.range(AI.civilian.reportDelay[0], AI.civilian.reportDelay[1]);
  u.ai.lastSeen = { unitId: culprit.id, pos: { ...culprit.pos }, at: b.now };
}

/** En ville, une arme de l'équipe pointée sur un commerçant ou un passant suffit. Les personnages d'un événement ont déjà leur rôle. */
function fearGun(b: Brain, u: AiUnit): void {
  if (u.enemy !== 'commercant' && u.enemy !== 'passant' && !isClerk(u)) return;
  const { state } = b.ctx, by = b.active.find((o) => o.faction === 'equipe' && o.vehicleId === null && distance(o.pos, u.pos) <= NPC.surprise.aimRange
    && isAimedAt(state, o, u) && sees(b, u, o.pos));
  if (!by || state.city.events.some((e) => e.unitIds.includes(u.id))) return;
  // Tant qu'on le vise, il reste baissé.
  if (u.ai.mode === 'panique' && u.enemy !== 'passant') u.ai.memo.fuitA = b.now + AI.police.loseTrackAfter;
  panic(b, u, by.pos);
}

function panic(b: Brain, u: AiUnit, source: Vec2): void {
  setPoint(u, 'danger', source);
  if (u.ai.mode === 'panique') return;
  if (isClerk(u) || isVictim(u)) {
    // L'épicier se baisse derrière son comptoir, une victime là où elle est.
    u.ai.memo.fuitA = b.now + AI.police.loseTrackAfter;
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

/** Plus loin, on n'y va pas à pied, en mètres : la vieille ville tient dedans. */
const NEXT_STREET = 260;
/**
 * Promenade en ville : la prochaine étape est devant lui, dans sa rue ou parfois dans la voisine.
 * Il ne fait demi-tour que s'il n'a plus rien devant, et ne revient pas d'où il vient.
 */
function stroll(b: Brain, u: AiUnit): Vec2 | null {
  const { streets, streetIds } = b.ctx.map;
  const { rng } = b.ctx;
  const from = getPoint(u, 'depuis');
  const at = streetIds.indexOf(u.ai.streetId);
  const options: { to: Vec2; streetId: StreetId }[] = streets[u.ai.streetId].civilianSpawns.map((to) => ({ to, streetId: u.ai.streetId }));
  // Une seule étape voisine parmi celles de sa rue : il change de rue de temps en temps.
  const next = rng.pick([at - 1, at + 1].filter((i) => i >= 0 && i < streetIds.length).map((i) => streetIds[i]));
  const near = [...streets[next].civilianSpawns].sort((p, q) => distance(p, u.pos) - distance(q, u.pos))[0];
  // D'une liste à l'autre, deux rues voisines dans la grande ville peuvent être à un kilomètre.
  if (near && distance(near, u.pos) < NEXT_STREET) options.push({ to: near, streetId: next });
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
  if (isClerk(u) || isVictim(u)) {
    if (u.order?.type !== 'attendre') hold(b, u);
    // Le danger passé, la victime se relève. L'épicier aussi, hors d'un braquage.
    if ((isVictim(u) || b.mission.kind === 'sortie') && u.ai.mode === 'panique' && b.now >= num(u, 'fuitA')) u.ai.mode = 'calme';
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
  if (isPosted(u)) {
    // Écarté par une voiture, il revient.
    if (goTo(b, u, u.ai.home, false)) hold(b, u);
    return;
  }
  if (answersPolice(b, u)) return;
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
