/** Départs et arrivées : mort, disparition, hôpital, prison, deuil, puis un nouvel habitant qui prend la place. */
import { PEOPLE } from '../../../data';
import DATA from '../../../data/people.json';
import { V4_OPEN } from '../../query';
import type { EntityId, GameState, PersonState, SimContext } from '../../types';
import { getMap } from '../../world';
import { residentsOf } from '../residents';
import { placePos } from './day';
import { fadeMemories, tell } from './facts';
import { currentId, idOf, isGone, livingIds, personAt, recordOf, rosterOf, split, touch, type Seat } from './roster';

const WHEN = DATA.replace;
/** Mort que personne n'a encore découvert : ni deuil, ni remplaçant. Valeur : dossier, ou -1. */
const secret = (key: string) => `m_${key}`;
/** Opinion trop faible pour valoir une ligne de sauvegarde. */
const FAINT = 0.5;

/** Voir `index.ts`. */
export function setFate(ctx: SimContext, personId: string, fate: PersonState['fate'], until: number | null, caseId: EntityId | null): void {
  if (!V4_OPEN) return;
  const { state, rng } = ctx, { people, time } = state;
  const { key, generation } = split(personId), seat = rosterOf().byKey.get(key);
  // Déjà remplacé : son histoire est finie.
  if (!seat || (people.list[key]?.generation ?? 0) !== generation) return;
  const rec = recordOf(state, key);
  if (rec.fate === fate) {
    if (until !== null) rec.until = until;
    if (caseId !== null && people.memo[secret(key)] !== undefined) people.memo[secret(key)] = caseId;
    return;
  }
  if (rec.fate === 'mort') return;
  rec.fate = fate;
  rec.since = time.now;
  rec.until = until;
  delete people.memo[secret(key)];
  if (fate === 'mort') {
    people.memo[secret(key)] = caseId ?? -1;
    rec.mourningUntil = 0;
  } else if (fate === 'disparu') {
    rec.until ??= time.now + rng.range(...PEOPLE.replace.after) * 2;
    tell(ctx, { kind: 'disparition', personIds: kin(state, seat), pos: placePos(seat.buildingId), weight: DATA.weights.disparition, aboutPlayer: false, subjectId: personId, caseId });
  } else if (fate === 'parti') rec.until ??= time.now + rng.range(...PEOPLE.replace.after);
  else if (fate === 'hopital') rec.until ??= time.now + rng.range(...(WHEN.hospital as [number, number]));
  touch(state);
  ctx.emit({ type: 'person_fate', personId, fate, caseId });
}

/** Ses proches encore là. */
function kin(state: GameState, seat: Seat): string[] {
  const { seats } = rosterOf();
  return seat.links.filter((l) => l.kind === 'famille').map((l) => seats[l.to]).filter((s) => !isGone(state.people.list[s.key])).map((s) => currentId(state, s));
}

/** Le corps est trouvé, ou l'affaire est connue : les proches l'apprennent. */
function isKnown(state: GameState, key: string, rec: PersonState): boolean {
  const { cases, archive } = state.crime, id = idOf(key, rec.generation), noted = Number(state.people.memo[secret(key)]);
  const file = cases.find((c) => c.id === noted) ?? cases.find((c) => c.victim?.personId === id);
  if (file) return file.discovery.stage === 'trouve' || (file.status !== 'cache' && !file.discovery.missing);
  if (noted >= 0 && archive.some((c) => c.id === noted)) return true;
  const { name } = personAt(rosterOf().byKey.get(key)!, rec.generation);
  return !state.npc.bodies.some((b) => b.name === name && Math.abs(b.diedAt - rec.since) < 5) || state.time.now - rec.since > WHEN.unknownDeath;
}
function mourn(ctx: SimContext, seat: Seat, rec: PersonState): void {
  const { state, rng } = ctx, { people, time } = state;
  const noted = Number(people.memo[secret(seat.key)]), caseId = noted >= 0 ? noted : null;
  delete people.memo[secret(seat.key)];
  rec.until ??= time.now + rng.range(...PEOPLE.replace.after);
  const close = kin(state, seat);
  for (const id of close) recordOf(state, split(id).key).mourningUntil = time.now + rng.range(...PEOPLE.replace.mourning);
  tell(ctx, { kind: 'deuil', personIds: close, pos: placePos(seat.buildingId), weight: DATA.weights.deuil, aboutPlayer: false, subjectId: idOf(seat.key, rec.generation), caseId });
}

/** Un habitant, de temps en temps. `seconds` : depuis sa dernière visite. */
export function visit(ctx: SimContext, seat: Seat, seconds: number): void {
  const { state } = ctx, { people, time } = state, rec = people.list[seat.key];
  if (!rec) return;
  if (rec.fate === 'mort' && people.memo[secret(seat.key)] !== undefined && isKnown(state, seat.key, rec)) mourn(ctx, seat, rec);
  if (rec.fate !== 'vivant' && rec.until !== null && time.now >= rec.until) {
    delete people.memo[secret(seat.key)];
    if (isGone(rec)) {
      // Quelqu'un d'autre s'installe et reprend son travail. Il ne sait rien de ce qui s'est passé.
      Object.assign(rec, { memories: [], opinion: 0, fate: 'vivant', since: time.now, until: null, generation: rec.generation + 1, mourningUntil: 0 } satisfies PersonState);
    } else Object.assign(rec, { fate: 'vivant', since: time.now, until: null });
    touch(state);
    ctx.emit({ type: 'person_fate', personId: idOf(seat.key, rec.generation), fate: 'vivant', caseId: null });
  }
  if (isGone(rec)) return;
  fadeMemories(rec, seconds);
  if (rec.mourningUntil && time.now >= rec.mourningUntil) rec.mourningUntil = 0;
  // Redevenu comme au premier jour : il ne pèse plus rien dans la sauvegarde.
  if (!rec.memories.length && Math.abs(rec.opinion) < FAINT && rec.fate === 'vivant' && !rec.generation && !rec.mourningUntil) delete people.list[seat.key];
}

/** Maisons, boutiques et appartements (`homeId`) pris par le joueur : leurs occupants sont partis, et reviennent s'il s'en va. */
export function syncHomes(ctx: SimContext): void {
  const { state } = ctx, { people, estate, npc, time } = state, { seats, byKey } = rosterOf();
  for (const p of getMap().properties) {
    if (p.kind !== 'maison' && p.kind !== 'local' && !p.homeId) continue;
    const taken = (estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune';
    for (const r of residentsOf(p.homeId ?? p.buildingId)) {
      const s = byKey.get(r.id)!;
      const rec = people.list[s.key];
      if (taken === (rec?.fate === 'parti') || (taken && isGone(rec))) continue;
      if (taken) { const r = recordOf(state, s.key); r.fate = 'parti'; r.since = time.now; r.until = null; } else if (rec!.until === null) { rec!.fate = 'vivant'; rec!.since = time.now; } else continue;
      touch(state);
      ctx.emit({ type: 'person_fate', personId: currentId(state, s), fate: people.list[s.key].fate, caseId: null });
    }
  }
  if (people.memo.v3 === true) return;
  // Partie commencée avant la V4 : ses morts laissent la place à d'autres.
  people.memo.v3 = true;
  for (const s of seats) {
    if (!s.first || npc.memo[`mort_${s.key}`] !== true || people.list[s.key]) continue;
    Object.assign(recordOf(state, s.key), { fate: 'mort', since: time.now, until: time.now + ctx.rng.range(...PEOPLE.replace.after) });
    touch(state);
  }
  livingIds(state);
}
