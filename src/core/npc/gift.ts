/**
 * Offrir un cadeau du sac à un ami, en main propre : fleurs, parfum ou bijou, une fois par jour et par ami. Acheté, il fait toujours plaisir. Volé dans la rue
 * où l'ami habite, il peut être reconnu : l'amitié baisse, et l'ami le dit (`gift_given.known`).
 *
 * Clés de `npc.memo` : `cadeau_<ami>` (dernier cadeau, `time.now`), `vol_<objet>` (la rue où ce cadeau a été volé, tant qu'il est au sac ou à la planque).
 */
import { GOODS, NPC, PHONE, PHONE_TEXTS } from '../../data';
import type { BoughtGood } from '../economy';
import { changeRelation } from '../phone/bonds';
import { contactById } from '../phone/contacts';
import { frontOf } from '../phone/meetings';
import { hasLine, note } from '../phone/people';
import { takeGoods } from '../player/bag';
import { distance, isActive, placeAt, unitById } from '../query';
import { FRIEND_IDS, type Contact, type FriendId, type GameEvent, type GameState, type Good, type GoodId, type Interaction, type MapDef, type NpcCommand, type RejectReason, type SimContext, type Unit, type Vec2 } from '../types';
import { getMap, homeById, lineOfSight } from '../world';
import { hold, num, openScene } from './common';
import { isAlarming, isIntruding, playerOf } from './greet';

type Giving = Extract<NpcCommand, { type: 'give' }>;

const F = PHONE.friends;
/** Il s'arrête et se tourne le temps de le recevoir, en secondes. */
const THANKS = 2.4;

const giftOf = (kind: GoodId): { relation: number } | null => (F.gifts as Partial<Record<GoodId, { relation: number }>>)[kind] ?? null;
const lastKey = (id: FriendId): string => `cadeau_${id}`;
const theftKey = (goodId: number): string => `vol_${goodId}`;

/** L'ami que cette personne est : à un rendez-vous, chez lui, ou venu voir le joueur. Un inconnu croisé devant chez lui ne compte pas encore. */
function friendOf(state: GameState, u: Unit): { id: FriendId; contact: Contact } | null {
  const contactId = u.memo.rendezvous ?? u.memo.hoteDe ?? state.phone.trips.find((t) => t.unitIds[0] === u.id)?.contactId;
  const contact = typeof contactId === 'string' ? contactById(state, contactId) : null;
  if (contact?.ref.type !== 'ami' || contact.gone) return null;
  const { friendId: id } = contact.ref;
  return FRIEND_IDS.includes(id) && state.phone.friends.some((f) => f.id === id) ? { id, contact } : null;
}
/** Ni inquiet, ni en plein combat, ni au volant. */
function isPeaceful({ npc }: GameState, u: Unit): boolean {
  const mind = npc.minds[u.id];
  return !mind?.asleep && (mind?.mode ?? 'calme') === 'calme' && (u.ai?.mode ?? 'calme') === 'calme' && u.action !== 'tire' && u.action !== 'frappe';
}

/** Tout sauf l'objet : le même refus pour chaque cadeau du sac. */
function checkFriend(state: GameState, unitId: number): RejectReason | null {
  const me = playerOf(state);
  if (!me || me.vehicleId !== null) return 'personnage_indisponible';
  const u = unitById(state, unitId), friend = u && isActive(u) ? friendOf(state, u) : null;
  if (!u || !friend) return 'introuvable';
  if (u.vehicleId !== null || (u.memo.hoteDe === undefined && isIntruding(state, me))) return 'inutile';
  if (distance(u.pos, me.pos) > NPC.demand.range || !lineOfSight(state, getMap(), me.pos, u.pos)) return 'hors_de_portee';
  if (state.time.now < num(state.npc.memo, lastKey(friend.id), -Infinity) + F.giftEvery) return 'deja_fait';
  return isAlarming(state, me) || !isPeaceful(state, u) ? 'pas_au_calme' : null;
}
export function checkGive(state: GameState, { unitId, goodId }: Giving): RejectReason | null {
  const good = state.player.bag.find((g) => g.id === goodId);
  if (!good) return 'introuvable';
  return giftOf(good.kind) ? checkFriend(state, unitId) : 'inutile';
}

/** La rue d'un ami : celle de sa porte, par son nom. Dans la grande ville, peu de rues sont à prendre : la plus proche de celles-là serait bien trop loin. */
function streetOf(map: MapDef, id: FriendId): string | null {
  const door = frontOf(PHONE_TEXTS.friends[id].buildingId);
  return door && placeAt(map, door);
}
/** L'ami accepte. Après `checkGive`. */
export function applyGive(ctx: SimContext, command: Giving): RejectReason | null {
  const { state, map, rng } = ctx, reason = checkGive(state, command);
  if (reason) return reason;
  const u = unitById(state, command.unitId)!, { id, contact } = friendOf(state, u)!, { memo, minds } = state.npc;
  const good: BoughtGood = takeGoods(ctx, [command.goodId])[0], from = memo[theftKey(good.id)];
  const known = !good.bought && from !== undefined && from === streetOf(map, id) && rng.chance(F.giftKnown.chance);
  delete memo[theftKey(good.id)];
  memo[lastKey(id)] = Math.round(state.time.now);
  ctx.emit({ type: 'gift_given', unitId: u.id, good: good.kind, known, pos: { ...u.pos } });
  changeRelation(ctx, contact, known ? F.giftKnown.relation : giftOf(good.kind)!.relation);
  const line = known ? 'cadeau_reconnu' : 'cadeau_offert';
  if (hasLine(`note/${line}`)) note(ctx, contact, line, { objet: GOODS[good.kind].name.toLowerCase() }); else contact.lastAt = state.time.now;
  const mind = minds[u.id], me = playerOf(state)!;
  if (!mind) return null;
  mind.memo.salueA = state.time.now + THANKS;
  mind.look = { ...me.pos };
  if (mind.memo.rdv === undefined && mind.memo.hote === undefined) hold(openScene(ctx, state.mission!), u);
  return null;
}

/** « Offrir » : à l'ami paisible le plus proche, une ligne par sorte de cadeau au sac, seulement quand rien ne s'y oppose. */
export function giftOffer(state: GameState): Interaction[] {
  const gifts = new Map<GoodId, Good>();
  for (const g of state.player.bag) if (giftOf(g.kind) && !gifts.has(g.kind)) gifts.set(g.kind, g);
  const me = gifts.size ? playerOf(state) : null;
  if (!me || !state.mission) return [];
  let who: Unit | null = null, near = NPC.demand.range;
  for (const u of state.mission.units) {
    const gap = distance(u.pos, me.pos);
    if (u !== me && gap <= near && checkFriend(state, u.id) === null) { near = gap; who = u; }
  }
  const { id: unitId, pos } = who ?? { id: 0, pos: null };
  return pos ? [...gifts.values()].map((g) => ({ id: `personne:${unitId}:offrir:${g.kind}`, label: `Offrir : ${GOODS[g.kind].name.toLowerCase()}`, pos: { ...pos }, command: { type: 'give', unitId, goodId: g.id }, reason: null })) : [];
}

/** À chaque pas : d'où vient un cadeau volé. `good_taken` arrive avec son point, à l'étage parfois : la rue est celle de la porte. */
export function noteThefts(ctx: SimContext, events: readonly GameEvent[]): void {
  const { state, map } = ctx, { memo } = state.npc;
  for (const e of events) {
    if (e.type !== 'good_taken' || !giftOf(e.good.kind)) continue;
    const home = homeById(map, state.homes.active?.homeId ?? null), tower = home && map.towers.find((t) => t.id === home.towerId);
    const at: Vec2 = tower?.door ?? home?.doorOutside ?? e.pos;
    memo[theftKey(e.good.id)] = placeAt(map, at);
  }
}
/** De temps en temps : vendu, posé, saisi, il n'a plus d'histoire. */
export function forgetThefts({ npc: { memo }, player, finance }: GameState): void {
  for (const key in memo) if (key.startsWith('vol_') && ![...player.bag, ...finance.goods].some((g) => theftKey(g.id) === key)) delete memo[key];
}
