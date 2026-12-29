/**
 * Les habitants dans la rue : qui se cache derrière un passant ou une unité, ce qu'ils voient, et les petits gestes qui montrent
 * au joueur ce qu'on pense de lui.
 */
import { NPC, PEOPLE } from '../../../data';
import DATA from '../../../data/people.json';
import { clockOf, weatherMult } from '../../city';
import { stainMult } from '../../crime';
import { bareFace, sawIt, seesNow, showsFace } from '../../crime/sight';
import { distance, districtAt, isActive } from '../../query';
import { PLAYER_ID, type EntityId, type FactKind, type GameState, type SimContext, type Unit, type V4Event, type Vec2, type Walker } from '../../types';
import { lineOfSight } from '../../world';
import { legAt, placePos } from './day';
import { moodOf, tell } from './facts';
import { setFate } from './fate';
import { currentId, isGone, personAt, rosterOf, seatOf, type Seat } from './roster';

const SEE = DATA.witness, ACTS = DATA.acts, WEIGHT: Partial<Record<FactKind, number>> = DATA.weights;
type Act = Extract<V4Event, { type: 'person_acts' }>['act'];

// --- Passant, unité, habitant --------------------------------------------------------

const unitKey = (id: EntityId) => `u_${id}`;
/** Ce passant devient une unité : on garde son nom, sinon sa mort ne serait pas reliée à lui. Pour `crowd.promote`. */
export function linkUnit(state: GameState, unitId: EntityId, personId: string): void {
  state.people.memo[unitKey(unitId)] = personId;
}
/** Habitant que cette unité représente : dans la rue ou chez lui. null pour un inconnu. */
export function personOfUnit(state: GameState, unitId: EntityId): string | null {
  const linked = state.people.memo[unitKey(unitId)];
  if (typeof linked === 'string') return linked;
  const id = state.npc.minds[unitId]?.residentId ?? null;
  return id !== null && rosterOf().byKey.has(id.split('~')[0]) ? id : null;
}

/** Tous ceux qui ont un corps en ce moment. */
export function bodies(state: GameState): Map<string, Walker | Unit> {
  const out = new Map<string, Walker | Unit>();
  for (const w of state.crowd.walkers) if (w.personId) out.set(w.personId, w);
  for (const u of state.mission?.units ?? []) {
    if (u.faction !== 'civil' || !isActive(u)) continue;
    const id = personOfUnit(state, u.id);
    if (id) out.set(id, u);
  }
  // Dans l'ascenseur ou l'escalier d'un immeuble.
  for (const t of state.homes.trips ?? []) if (typeof t.unit.memo.habitant === 'string') out.set(t.unit.memo.habitant, t.unit);
  return out;
}
export const isWalker = (b: Walker | Unit): b is Walker => 'look' in b;

/** Unités parties : leur nom n'a plus à être retenu. Un mort garde le sien tant qu'il est là. */
export function forgetUnits(state: GameState): void {
  for (const key in state.people.memo) {
    if (!key.startsWith('u_')) continue;
    const id = Number(key.slice(2));
    if (!state.mission?.units.some((u) => u.id === id && u.life !== 'parti') && !state.npc.bodies.some((b) => b.unitId === id)) delete state.people.memo[key];
  }
}

// --- Témoins ---------------------------------------------------------------------------

/** `id` null : un inconnu. `knows` : il a vu l'équipe agir, pas seulement ce qu'elle laisse. */
interface Seer { id: string | null; knows: boolean }
/** Habitants qui voient ce point : dans la rue, puis à leur fenêtre. `culprit` : le coupable, s'il agit en ce moment. */
function witnesses(ctx: SimContext, pos: Vec2, except: EntityId | null, culprit: Unit | null): Seer[] {
  const { state, map, rng } = ctx, range = NPC.vision.range * weatherMult(state, 'sightMult');
  const sees = (p: Vec2) => distance(p, pos) <= range && lineOfSight(state, map, p, pos);
  const out: Seer[] = [];
  // Le coupable agit encore : c'est cet acte-ci qu'il faut avoir vu, pas un autre, d'un de ses hommes, un instant plus tôt.
  const knows = (p: Vec2, id: EntityId | null) => (id !== null && (culprit ? seesNow(state, id) : sawIt(state, id)))
    || (culprit !== null && distance(p, culprit.pos) <= range && lineOfSight(state, map, p, culprit.pos));
  for (const w of state.crowd.walkers) {
    if (!sees(w.pos)) continue;
    out.push({ id: w.personId ?? null, knows: knows(w.pos, w.id) });
  }
  for (const u of state.mission?.units ?? []) {
    if (u.faction !== 'civil' || u.id === except || !isActive(u) || state.npc.minds[u.id]?.asleep || !sees(u.pos)) continue;
    out.push({ id: personOfUnit(state, u.id), knows: knows(u.pos, u.id) });
  }
  const { tenants, staff } = rosterOf();
  const behind: Seat[] = [], from = new Map<Seat, Vec2>();
  for (const [place, list] of [...tenants, ...staff]) {
    if (distance(placePos(place), pos) > SEE.windowRange || !lineOfSight(state, map, placePos(place), pos)) continue;
    for (const s of list) {
      if (behind.includes(s) || isGone(state.people.list[s.key])) continue;
      const { leg } = legAt(s, personAt(s, state.people.list[s.key]?.generation ?? 0), state.time.now);
      if (leg.place === place && !leg.next && leg.activity !== 'dort') { behind.push(s); from.set(s, placePos(place)); }
    }
  }
  for (const s of rng.shuffle(behind).slice(0, SEE.windows)) if (rng.chance(SEE.windowChance)) out.push({ id: currentId(state, s), knows: knows(from.get(s)!, null) });
  return out.filter((w) => w.id === null || seatOf(state, w.id));
}

/**
 * Un acte de l'équipe : ceux qui l'ont vu en parleront. Personne ne l'a vu : personne n'en parle. `known` : le visage découvert.
 * Seuls ceux qui ont vu l'acte disent qui ; les autres racontent ce qu'ils ont trouvé, sans nom.
 */
function seen(ctx: SimContext, kind: FactKind, pos: Vec2, victim: string | null, mult: number, victimId: EntityId | null, culprit: Unit | null, known: boolean): void {
  const seers = witnesses(ctx, pos, victimId, culprit), named = seers.some((w) => w.id !== null);
  for (const sure of [true, false]) {
    const group = seers.filter((w) => (known && w.knows) === sure), personIds = [...new Set(group.flatMap((w) => w.id ?? []))];
    // Un inconnu parle au voisinage ; s'il ne sait pas qui, les habitants présents le racontent aussi bien.
    if (!group.length || (!personIds.length && named && !sure)) continue;
    tell(ctx, { kind, personIds, pos, weight: (WEIGHT[kind] ?? 0.5) * mult, aboutPlayer: sure, subjectId: victim, caseId: null });
  }
}

/** Ce qui s'est passé au pas précédent, vu par le quartier. */
export function readScene(ctx: SimContext): void {
  const { state, map } = ctx, { people, time } = state;
  const unit = (id: EntityId | null) => state.mission?.units.find((u) => u.id === id) ?? null;
  const ours = (id: EntityId | null) => unit(id)?.faction === 'equipe';
  // Seul son visage à lui l'accuse. Un de ses hommes vu sans cagoule, ou un coupable inconnu, se raconte sans le nommer.
  const bare = (id: EntityId | null) => { const manId = unit(id)?.manId ?? null; return manId !== null && showsFace(state, [manId]); };
  const often = (key: string, every: number) => {
    if (time.now < Number(people.memo[key] ?? 0)) return false;
    people.memo[key] = Math.round(time.now + every);
    return true;
  };
  for (const e of ctx.lastEvents) {
    switch (e.type) {
      case 'unit_died': {
        const id = e.faction === 'civil' ? personOfUnit(state, e.unitId) : null;
        const file = id ? state.crime.cases.find((c) => c.victim?.personId === id) : undefined;
        if (id) setFate(ctx, id, 'mort', null, file?.id ?? null);
        if (e.killerFaction !== 'equipe') break;
        // Mort de ses blessures : le coupable est peut-être loin, et ce qui compte est son visage au moment du coup.
        const now = ctx.lastEvents.some((o) => o.type === 'unit_hit' && o.unitId === e.unitId), by = unit(e.killerId);
        const own = by?.manId === PLAYER_ID ? state.crime.cases.find((c) => c.memo[`unite_${e.unitId}`] === true) : undefined;
        const known = own && !now ? bareFace(own) : bare(e.killerId);
        if (e.faction === 'civil') seen(ctx, 'meurtre', e.pos, id, 1, e.unitId, now ? by : null, known);
        else if (e.faction === 'gang' && often('gangA', SEE.noiseEvery)) seen(ctx, 'violence', e.pos, null, 0.6, null, now ? by : null, known);
        break;
      }
      case 'unit_hit':
        if (e.faction === 'civil' && ours(e.attackerId) && often(`coup_${e.unitId}`, SEE.noiseEvery)) {
          const id = personOfUnit(state, e.unitId);
          seen(ctx, 'violence', e.pos, id, 1, null, unit(e.attackerId), bare(e.attackerId));
        }
        break;
      case 'body_found':
        // Voir un corps ne dit pas qui l'a fait : ceux qui ont vu le meurtre l'ont déjà raconté.
        seen(ctx, 'corps', e.pos, null, e.byPlayer ? 1 : 0.8, null, null, false);
        break;
      case 'shot':
        if (ours(e.shooterId) && often('tirA', SEE.noiseEvery)) tell(ctx, { kind: 'bruit', personIds: [], pos: e.from, weight: DATA.weights.bruit, aboutPlayer: false, subjectId: null, caseId: null });
        break;
      case 'vehicle_boarded':
        if (e.stolen && e.seen && ours(e.unitId)) seen(ctx, 'vol', e.pos, null, 0.8, null, unit(e.unitId), bare(e.unitId));
        break;
      case 'walker_promoted': {
        if (e.reason !== 'vise') break;
        const id = personOfUnit(state, e.unitId), u = unit(e.unitId);
        if (id && u) tell(ctx, { kind: 'menace', personIds: [id], pos: u.pos, weight: DATA.weights.menace, aboutPlayer: !state.player.masked, subjectId: id, caseId: null });
        break;
      }
      case 'shop_deal':
      case 'street_defended':
      case 'street_event_ended': {
        if (e.type === 'street_event_ended' && (!e.success || (e.kind !== 'recrue' && e.kind !== 'agression'))) break;
        const shop = e.type === 'shop_deal' ? map.shops.find((s) => s.id === e.shopId) : null;
        const boss = shop && rosterOf().staff.get(shop.buildingId)?.find((s) => !isGone(people.list[s.key]));
        if (e.type === 'shop_deal') {
          if (shop && boss && (e.deal === 'menace' || e.accepted)) tell(ctx, { kind: 'racket', personIds: [currentId(state, boss)], pos: shop.door, weight: DATA.weights.racket, aboutPlayer: true, subjectId: null, caseId: null });
          break;
        }
        const { band } = map.streets[e.streetId];
        const pos = unit(state.mission?.units.find((u) => u.manId === PLAYER_ID)?.id ?? null)?.pos ?? { x: band.cx + band.w / 2, z: band.cz + band.d / 2 };
        tell(ctx, { kind: 'aide', personIds: [], pos, weight: DATA.weights.aide, aboutPlayer: true, subjectId: null, caseId: null });
        break;
      }
      default:
    }
  }
}

// --- Gestes ------------------------------------------------------------------------------

/** Ce que le joueur voit faire à quelqu'un. Un geste par personne de temps en temps. Rend vrai s'il a lieu. */
export function gesture(ctx: SimContext, personId: string, pos: Vec2, act: Act, again = ACTS.again): boolean {
  const { people, time } = ctx.state, key = `g_${personId}`;
  if (time.now < Number(people.memo[key] ?? 0)) return false;
  people.memo[key] = Math.round(time.now + again);
  ctx.emit({ type: 'person_acts', personId, pos: { ...pos }, act });
  return true;
}
/** Une fois par seconde, autour du personnage : commerçants sur le pas de leur porte, vêtements tachés remarqués. */
export function stepGestures(ctx: SimContext, isOpen: (buildingId: string) => boolean): void {
  const { state, map } = ctx, { people, time } = state;
  for (const key in people.memo) {
    if ((key.startsWith('g_') || key.startsWith('coup_') || key.startsWith('tache_')) && Number(people.memo[key]) <= time.now) delete people.memo[key];
    // Salué un autre jour : on peut recommencer.
    else if (key.startsWith('salut_') && Number(people.memo[key]) !== clockOf(time.now).day) delete people.memo[key];
  }
  const player = state.mission?.sortie?.player ? state.mission.units.find((u) => u.manId === PLAYER_ID && isActive(u)) : null;
  if (!player || player.vehicleId !== null) return;
  for (const [place, kind] of rosterOf().kinds) {
    if (kind === 'bureau' || distance(placePos(place), player.pos) > ACTS.range) continue;
    const boss = rosterOf().staff.get(place)?.find((s) => !isGone(people.list[s.key]));
    if (!boss || !isOpen(place)) continue;
    const mood = moodOf(state, districtAt(map, player.pos));
    if (mood >= DATA.mood.offerAt) gesture(ctx, currentId(state, boss), placePos(place), 'offre', ACTS.shopAgain);
    else if (mood <= DATA.mood.closeAt) gesture(ctx, currentId(state, boss), placePos(place), 'ferme', ACTS.shopAgain);
  }
  if (stainMult(state) <= 1) return;
  for (const [id, b] of bodies(state)) {
    if (distance(b.pos, player.pos) > SEE.stainRange || !lineOfSight(state, map, b.pos, player.pos) || people.memo[`tache_${id}`] !== undefined) continue;
    people.memo[`tache_${id}`] = Math.round(time.now + ACTS.again);
    tell(ctx, { kind: 'suspect', personIds: [id], pos: player.pos, weight: DATA.weights.suspect, aboutPlayer: true, subjectId: null, caseId: null });
  }
}
/** Combien de personnes suivies au plus dans la scène. */
export const SCENE_MAX = PEOPLE.sceneMax;
