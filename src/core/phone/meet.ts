/** On rencontre quelqu'un avant d'avoir son numéro : amis devant chez eux, métiers sur leur lieu de travail, habitants dans la rue. */
import { PHONE, PHONE_TEXTS } from '../../data';
import { givesNumber, personOf, personOfUnit } from '../npc';
import { hasNews } from '../npc/phone';
import { distance, isActive, unitById } from '../query';
import { TRADE_IDS, type ContactRef, type GameState, type Interaction, type RejectReason, type SimContext, type TradeId, type Vec2 } from '../types';
import { getMap } from '../world';
import { learnNumber } from './bonds';
import { contactById, contactIdOf, nameOf } from './contacts';
import { checkSettle, placeNow } from './deals';
import { checkBuy, shopHere } from './device';
import { befriend } from './friends';
import { sendOff } from './guests';
import { addMessage } from './messages';
import { bossOf, talk } from './people';
import { tripOf } from './trips';
import { bodyInReach } from './victim';

const REACH = PHONE.shopRange;
/** Où trouver ceux qui exercent un métier. */
function placeOf(id: TradeId): Vec2 | null {
  // Son numéro est connu de tous : il ne se demande pas.
  if (id === 'taxi') return null;
  const map = getMap();
  if (id === 'informateur') return map.shops.find((s) => s.id === 'bar_marins')?.door ?? null;
  return map.services.find((s) => s.kind === (id === 'medecin' ? 'hopital' : 'concessionnaire'))?.pos ?? null;
}
const bossAt = (state: GameState): Vec2 | null => {
  const boss = state.phase === 'mission' && state.mission?.sortie?.player && !state.mission.sortie.civic ? bossOf(state) : null;
  return boss && isActive(boss) && boss.vehicleId === null ? boss.pos : null;
};
/** À qui il peut demander son numéro, là, maintenant. Pure. */
function around(state: GameState): { ref: ContactRef; pos: Vec2; name: string }[] {
  const at = bossAt(state), out: { ref: ContactRef; pos: Vec2; name: string }[] = [];
  if (!at) return out;
  const isNew = (ref: ContactRef) => !contactById(state, contactIdOf(ref))?.hasNumber;
  for (const t of state.phone.trips) {
    const contact = contactById(state, t.contactId), unit = contact?.ref.type === 'ami' && !contact.hasNumber ? unitById(state, t.unitIds[0]) : null;
    if (contact && unit && isActive(unit) && distance(unit.pos, at) <= REACH) out.push({ ref: contact.ref, pos: unit.pos, name: nameOf(state, contact) });
  }
  for (const tradeId of TRADE_IDS) {
    const pos = placeOf(tradeId), ref: ContactRef = { type: 'metier', tradeId };
    if (pos && distance(pos, at) <= REACH && isNew(ref)) out.push({ ref, pos, name: PHONE_TEXTS.trades[tradeId] });
  }
  const near: { personId: string; pos: Vec2 }[] = [
    ...state.crowd.walkers.filter((w) => w.personId && distance(w.pos, at) <= REACH / 2).map((w) => ({ personId: w.personId!, pos: w.pos })),
    ...state.mission!.units.filter((u) => u.faction === 'civil' && distance(u.pos, at) <= REACH / 2).flatMap((u) => { const personId = personOfUnit(state, u.id); return personId ? [{ personId, pos: u.pos }] : []; }),
  ].sort((a, b) => distance(a.pos, at) - distance(b.pos, at));
  for (const { personId, pos } of near) {
    const ref: ContactRef = { type: 'habitant', personId };
    // Un numéro qui n'apprendrait rien ne se demande pas : la touche E sert à autre chose.
    if (!isNew(ref) || !givesNumber(state, personId) || !hasNews(state, personId)) continue;
    out.push({ ref, pos, name: personOf(state, personId)?.name ?? '' });
    break;
  }
  return out;
}
export function checkAsk(state: GameState, ref: ContactRef): RejectReason | null {
  if (contactById(state, contactIdOf(ref))?.hasNumber) return 'inutile';
  return around(state).some((o) => contactIdOf(o.ref) === contactIdOf(ref)) ? null : 'hors_de_portee';
}
export function askNumber(ctx: SimContext, ref: ContactRef): void {
  const { state } = ctx, known = contactById(state, contactIdOf(ref));
  if (known) known.metAt = state.time.now;
  const contact = learnNumber(ctx, ref);
  if (!contact) return;
  if (ref.type === 'ami') {
    befriend(ctx, ref.friendId);
    // Il reprend sa route : désormais, on l'appelle.
    sendOff(ctx, tripOf(state, contact.id));
  }
  if (ref.type === 'ami' || ref.type === 'metier') addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/enchante') }, true);
}

const TERMS: Record<string, string> = { vente: 'Conclure la vente', outil: 'Conclure l\'achat', soin: 'Se faire soigner' };
/** Touche E : demander un numéro, conclure un rendez-vous, prendre le téléphone d'un corps. Appelé si `PHONE_OPEN`. Pure. */
export function phoneInteractions(state: GameState): Interaction[] {
  const at = bossAt(state), out: Interaction[] = [];
  if (!at) return out;
  for (const d of state.phone.deals) {
    const pos = d.stage === 'sur_place' && d.trap === null ? placeNow(state, d) : null, reason = pos && distance(pos, at) <= PHONE.deals.range ? checkSettle(state, d.id, 'conclure') : 'hors_de_portee';
    if (pos && reason !== 'hors_de_portee') out.push({ id: `marche:${d.id}`, label: TERMS[d.terms.type] ?? 'Conclure', pos: { ...pos }, command: { type: 'phone_settle', dealId: d.id, answer: 'conclure' }, reason });
  }
  for (const { ref, pos, name } of around(state)) out.push({ id: `numero:${contactIdOf(ref)}`, label: `Demander son numéro : ${name}`, pos: { ...pos }, command: { type: 'phone_ask_number', ref }, reason: null });
  // Sans téléphone, on ne peut pas en commander un : le comptoir le propose.
  const shop = state.phone.main ? null : shopHere(state);
  if (shop) out.push({ id: `telephone_neuf:${shop.id}`, label: `Acheter un téléphone, ${PHONE.price.normal} $`, pos: { ...shop.pos }, command: { type: 'phone_buy', model: 'normal' }, reason: checkBuy(state, 'normal') });
  const body = bodyInReach(state);
  if (body) out.push({ id: `telephone:${body.id}`, label: 'Prendre son téléphone', pos: { ...body.pos }, command: { type: 'phone_take_victim', bodyId: body.id }, reason: null });
  return out;
}
