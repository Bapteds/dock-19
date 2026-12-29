/** Exiger quelque chose de quelqu'un : argent, coffre, silence, départ. `greet.ts` : le saluer. `gift.ts` : lui offrir un cadeau. */
import { NPC } from '../../data';
import { promote } from '../crowd';
import { directAim } from '../combat/direct';
import { addDirty } from '../economy';
import { giveKey } from '../player/bag';
import { distance, isActive, unitById, rectCenter, rectDistance } from '../query';
import {
  PLAYER_ID,
  type DemandId, type Furniture, type GameState, type Interaction, type Mind, type NpcCommand, type RejectReason,
  type SimContext, type Unit, type Vec2,
} from '../types';
import { getMap, homeById, interiorOf, lineOfSight, toHome } from '../world';
import { createMind, getPoint, go, hold, num, onMap, openScene, setPoint, temperOf, type Scene } from './common';
import { applyGive, checkGive, giftOffer } from './gift';
import { applyGreet, checkGreet, greetOffer, playerOf } from './greet';
import { alarm, decide, isAimedAt, isStartled, react, threatTo } from './react';
import { addGrudge, noteSight } from './witness';

// Réglages techniques.
/** Il a dit non : on peut insister au bout de ce temps. */
const INSIST = 3;
/** Laissé sans surveillance, il arrête d'obéir après ce temps ; il reste sous la menace jusqu'à une fois et demie la portée. */
const LEFT_ALONE = 4, HELD = 1.5;
/** Celui qui fait semblant donne la moitié et n'ouvre jamais le coffre jusqu'au bout. */
const FAKE_SHARE = 0.5, FAKE_SAFE = 0.6;
/** Partir ou promettre va plus vite que vider ses poches. */
const QUICK = 0.4;
const SAFE_REACH = 1.2;

const LABELS: Record<DemandId, string> = {
  argent: "Exiger l'argent", coffre: 'Faire ouvrir le coffre', silence: 'Exiger le silence', partir: 'Le faire partir',
};

/** Instant où cette victime aura de nouveau de l'argent. Compté pour chacun : un habitant par son nom, un passant sur lui-même. */
const purse = (residentId: string) => `argent_${residentId}`;
function emptyUntil({ npc }: GameState, u: Unit): number {
  const residentId = npc.minds[u.id]?.residentId;
  return residentId ? num(npc.memo, purse(residentId)) : num(u.ai?.memo ?? {}, 'argentA');
}

/** Premier coffre encore fermé de la maison où vit cet habitant. Il n'en ouvre qu'un à la fois : `coffre_<meuble>` les retient. */
function safeOf(state: GameState, mind: Mind | null): Furniture | null {
  const { active } = state.homes;
  if (!active?.enteredBy || !mind?.residentId?.startsWith(`${active.homeId}:`)) return null;
  return interiorOf(getMap(), active.homeId)?.furniture.find((f) => f.loot === 'coffre' && active.memo[`coffre_${f.index}`] !== true
    && !active.searches.some((x) => x.index === f.index && x.opened)) ?? null;
}
const isShopkeeper = (mind: Mind, u: Unit): boolean => u.enemy === 'epicier' || u.enemy === 'commercant'
  || homeById(getMap(), mind.residentId?.split(':')[0] ?? null)?.kind === 'commerce';

/** Tenu en joue, il écoute d'un peu plus loin. */
const voice = (state: GameState, player: Unit, u: Unit): number => (isAimedAt(state, player, u) ? NPC.surprise.aimRange : NPC.demand.range);

export function checkNpcCommand(state: GameState, command: NpcCommand): RejectReason | null {
  if (command.type === 'greet') return checkGreet(state, command.target);
  if (command.type === 'give') return checkGive(state, command);
  const { target, what } = command;
  const { mission, crowd, npc, time } = state;
  const player = playerOf(state);
  if (!mission || !player || player.vehicleId !== null) return 'personnage_indisponible';
  const reaches = (p: Vec2, range = NPC.demand.range) => distance(p, player.pos) <= range && lineOfSight(state, getMap(), player.pos, p);
  if ('walkerId' in target) {
    const walker = crowd.walkers.find((w) => w.id === target.walkerId);
    if (!walker) return 'introuvable';
    if (what === 'coffre') return 'inutile';
    if (!reaches(walker.pos)) return 'hors_de_portee';
    return what === 'argent' && time.now < num(walker.memo, 'argentA') ? 'deja_fait' : null;
  }
  const u = unitById(state, target.unitId);
  if (!u || u.faction !== 'civil' || !isActive(u)) return 'introuvable';
  // Celui qui joue un événement de rue a déjà son rôle.
  if (u.vehicleId !== null || state.city.events.some((e) => e.unitIds.includes(u.id))) return 'inutile';
  if (!reaches(u.pos, voice(state, player, u))) return 'hors_de_portee';
  const mind = npc.minds[u.id] ?? null;
  if (mind?.reaction === 'se_battre') return 'pas_au_calme';
  if (mind?.demand?.what === what) return 'inutile';
  if (mind && time.now < num(mind.memo, 'insisteA')) return 'pas_encore_disponible';
  if (what === 'coffre') return safeOf(state, mind) ? null : 'inutile';
  if (what === 'argent' && time.now < emptyUntil(state, u)) return 'deja_fait';
  if (what === 'silence' && mind?.memo.tait === true) return 'deja_fait';
  return null;
}

/** L'exigence est posée ; il répond selon son caractère, l'arme pointée comptant pour lui. */
export function applyNpcCommand(ctx: SimContext, command: NpcCommand): RejectReason | null {
  if (command.type === 'greet') return applyGreet(ctx, command);
  if (command.type === 'give') return applyGive(ctx, command);
  const reason = checkNpcCommand(ctx.state, command);
  if (reason) return reason;
  const { state } = ctx, mission = state.mission!, { target, what } = command;
  const u = 'walkerId' in target ? promote(ctx, target.walkerId, 'vise') : unitById(state, target.unitId);
  if (!u) return 'trop_de_monde';
  const s = openScene(ctx, mission);
  const mind = state.npc.minds[u.id] ?? createMind(s, u, temperOf(s, u), null, false);
  noteSight(state, ctx.map, mind.memo, u.pos);
  mind.demand = { what, progress: 0 };
  mind.memo.insisteA = s.now + INSIST;
  mind.memo.tenuA = s.now;
  setPoint(mind.memo, 'coffre', null);
  const { level } = threatTo(s, u), armed = level === 2, startled = isStartled(mind);
  if (mind.mode !== 'alerte') alarm(s, mind, u, armed ? 'arme' : 'vue');
  else if (mind.reaction !== 'obeir' && mind.reaction !== 'faire_semblant') react(s, mind, u, decide(s, mind, u, level, [], startled), armed ? 'arme' : null);
  if (mind.reaction !== 'obeir' && mind.reaction !== 'faire_semblant') mind.demand = null;
  mind.memo.niveau = Math.max(level, 1);
  if (mind.residentId !== null) addGrudge(ctx, mind.residentId, 'menace', mind.memo.vuVisage === true);
  return null;
}

/** À chaque pas : il s'exécute tant que quelqu'un le tient à portée. */
export function stepDemand(s: Scene, mind: Mind, u: Unit): void {
  const { demand, memo } = mind;
  if (!demand) return;
  const { ctx, now } = s, fake = mind.reaction === 'faire_semblant';
  if (ctx.state.time.tick % 4 === u.id % 4) {
    const held = s.team.some((o) => distance(o.pos, u.pos) <= Math.max(NPC.demand.range * HELD, NPC.surprise.aimRange) && lineOfSight(ctx.state, ctx.map, o.pos, u.pos));
    if (held) memo.tenuA = now;
  }
  const idle = now - num(memo, 'tenuA');
  if (idle > LEFT_ALONE) { mind.demand = null; hold(s, u); return; }
  if (idle > 0.3) return;
  if (demand.what === 'coffre' && !atSafe(s, mind, u)) return;
  const time = NPC.demand.time * (demand.what === 'silence' || demand.what === 'partir' ? QUICK : 1);
  demand.progress = Math.min(fake && demand.what === 'coffre' ? FAKE_SAFE : 1, demand.progress + ctx.dt / time);
  if (demand.progress >= 1) fulfil(s, mind, u, demand.what, fake);
}

/** Il fait semblant devant le coffre, et n'ira pas plus loin : attendre ne sert à rien. */
export const isStalling = (mind: Mind | undefined): boolean => mind?.reaction === 'faire_semblant' && mind.demand?.what === 'coffre' && mind.demand.progress >= FAKE_SAFE;

/** Il marche jusqu'au coffre. Vrai une fois devant. */
function atSafe(s: Scene, mind: Mind, u: Unit): boolean {
  const safe = safeOf(s.ctx.state, mind);
  if (!safe) { mind.demand = null; return false; }
  if (rectDistance(s.def ? toHome(s.ctx.map, s.def, u.pos) : u.pos, safe.rect) <= SAFE_REACH) { hold(s, u); return true; }
  if (!getPoint(mind.memo, 'coffre')) {
    const at = onMap(s, rectCenter(safe.rect));
    setPoint(mind.memo, 'coffre', at);
    if (!go(s, u, at, false)) mind.demand = null;
  } else if (!u.path.length) mind.demand = null; // coincé : on peut le lui redemander
  return false;
}

function fulfil(s: Scene, mind: Mind, u: Unit, what: DemandId, fake: boolean): void {
  const { ctx } = s, { memo } = mind;
  let money = 0;
  mind.demand = null;
  delete memo.insisteA;
  if (what === 'argent') {
    const until = s.now + NPC.demand.cooldown;
    if (mind.residentId !== null) s.npc.memo[purse(mind.residentId)] = until;
    else if (u.ai) u.ai.memo.argentA = until;
    money = Math.round(ctx.rng.int(...(isShopkeeper(mind, u) ? NPC.demand.shopCash : NPC.demand.cash)) * (fake ? FAKE_SHARE : 1));
    addDirty(ctx, money, 'coup');
    // Son portefeuille et ses clés : la maison s'ouvrira sans bruit la prochaine fois.
    if (mind.residentId !== null && !fake && homeById(ctx.map, mind.residentId.split(':')[0])) giveKey(ctx, mind.residentId.split(':')[0]);
  } else if (what === 'silence' && !fake) memo.tait = true;
  ctx.emit({ type: 'demand_met', unitId: u.id, pos: { ...u.pos }, what, money });
  if (what === 'partir') {
    // Parti pour de bon s'il a obéi ; sinon, il appellera du coin de la rue.
    if (!fake) memo.suite = true;
    react(s, mind, u, 'fuir');
  }
}

/** Ce que l'on peut faire de quelqu'un, menacer, offrir, puis saluer. `player` ne garde « Saluer » que si rien d'autre n'est à faire là, et ne menace jamais d'un seul appui. */
export const npcInteractions = (state: GameState): Interaction[] => [...demands(state), ...giftOffer(state), ...greetOffer(state)];
/** La personne visée, sinon l'habitant le plus proche. */
function demands(state: GameState): Interaction[] {
  const player = playerOf(state);
  if (!player || player.vehicleId !== null) return [];
  const { npc, mission, player: { intent } } = state, map = getMap();
  const aim = intent.aiming ? directAim(state, map, player) : null;
  const walker = aim && !aim.target ? state.crowd.walkers.find((w) => w.id === aim.walkerId) : undefined;
  let unit: Unit | null = aim?.target?.faction === 'civil' ? aim.target : null;
  if (!unit && !walker) {
    // Le curseur n'a pas à être juste sur lui : l'arme pointée vers lui suffit, et passe avant un voisin plus proche.
    let near = Infinity;
    for (const u of mission!.units) {
      const mind = npc.minds[u.id];
      if (!mind || mind.asleep || !isActive(u)) continue;
      const aimed = isAimedAt(state, player, u), far = distance(u.pos, player.pos), gap = far + (aimed ? 0 : NPC.surprise.aimRange);
      if (far <= voice(state, player, u) && gap < near && lineOfSight(state, map, player.pos, u.pos)) { near = gap; unit = u; }
    }
  }
  const pos = unit?.pos ?? walker?.pos;
  if (!pos) return [];
  const target = unit ? { unitId: unit.id } : { walkerId: walker!.id }, who = unit ? String(unit.id) : `p${walker!.id}`;
  const mind = unit ? npc.minds[unit.id] : undefined;
  const wants: DemandId[] = ['argent', 'coffre', 'silence', 'partir'];
  return wants.flatMap((what) => {
    const command: NpcCommand = { type: 'demand', target, what };
    const reason = checkNpcCommand(state, command);
    // Rien à y gagner : on ne le propose pas.
    if (reason === 'inutile' || reason === 'introuvable' || reason === 'hors_de_portee' || (what === 'partir' && !mind?.residentId)) return [];
    return [{ id: `personne:${who}:${what}`, label: LABELS[what], pos: { ...pos }, command, reason }];
  });
}
