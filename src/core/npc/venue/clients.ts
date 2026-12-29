/**
 * Les clients : ils entrent, vont d'une place à l'autre, font la queue, paient et repartent. Un seul code pour tous les lieux ; `habits.ts` dit qui fait quoi.
 * `memo.but` : `place`, `comptoir`, `porte` ou `ascenseur` (hôtel). `memo.pose` : `assis` ou `danse`, pour le rendu.
 */
import { CROWD, ENEMIES, MISSIONS } from '../../../data';
import { clockOf } from '../../city';
import { distance, isActive, nearestStreet, toCell } from '../../query';
import type { CharacterModelId, MapDef, Mind, MissionKind, Unit, VenueCounter, VenueDef, VenueLayout, Vec2 } from '../../types';
import { isVenueOpen, isWalkable, roomFor } from '../../world';
import { bring, createMind, hold, nearestTeam, num, setPoint, type Scene } from '../common';
import { TEMPERS } from '../residents';
import { leaveFloor } from '../tower/floor';
import { habitOf, busyness, closesIn, type SpotUse } from './habits';
import { folkOfVenue } from './rules';
import { clerkAt } from './staff';
import { forgetWalk, reach } from './walk';
import { behind, kerb, wayHome, type Place as Open } from './yard';

/** Tout le monde compris, équipe aussi : le plafond des personnes détaillées. Un client à la fois passe la porte, à cet intervalle. */
const CROWDED = 30, EVERY = [3, 10] as const;
/** Un renfort est attendu : places gardées pour lui, et clients qui s'en vont par seconde. */
const RELIEF = 6, OUT = 2;
/** Dernière heure : on n'entre plus, puis on s'en va. En heures de jeu. */
const LAST_ENTRY = 0.5, LAST_CALL = 0.25;
/** Les gros coups qui se jouent dans un lieu. */
const HEISTS: ReadonlySet<MissionKind> = new Set<MissionKind>(['coffre_banque', 'vente_encheres']);
/** File : un client tous les mètres. Sans employé devant lui, il renonce après ce temps. */
const GAP = 1, QUEUE = 4, GIVE_UP = 15;
/** Celui que le joueur vient retrouver reste assis : `waiter.ts` dit quand il s'en va. */
const AWAITED = 1e4;
const NEAR = { place: 0.8, comptoir: 0.9, porte: 1.3 };

export const clientsOf = (s: Scene): [Mind, Unit][] => Object.values(s.npc.minds).flatMap((m): [Mind, Unit][] => {
  const u = folkOfVenue(m) === 'client' ? s.byId.get(m.unitId) : undefined;
  return u && isActive(u) ? [[m, u]] : [];
});
const spotsOf = (plan: VenueLayout, use: SpotUse): number[] => plan.spots.flatMap((p, i) => (p.use === use ? [i] : []));

/** La police ou quelqu'un pour le joueur est en route : il lui faudra une place. */
function isReliefComing({ ctx: { state }, mission }: Scene): boolean {
  return state.police.level > 0 || typeof mission.memo.police_a === 'number' || state.crime.calls.some((c) => c.status === 'route' && !c.unitIds.length)
    || state.phone.trips.some((t) => t.stage !== 'sur_place' && !t.unitIds.length);
}
/** Places encore libres dans un lieu fermé. Négatif : des clients doivent sortir. L'équipe au complet a toujours les siennes quand un renfort arrive. */
export function seatsLeft(s: Scene): number {
  const all = [...s.mission.units, ...(s.ctx.state.homes.trips ?? []).map((t) => t.unit)].filter(isActive), team = all.filter((u) => u.faction === 'equipe').length;
  return CROWDED - all.length - (isReliefComing(s) ? RELIEF + Math.max(0, MISSIONS.squadMax - team) : 0);
}
/** Dans la rue, la règle de la ville ; dedans, celle du lieu. */
export const hasSeat = (s: Scene, open: Open): boolean => (open.outside ? roomFor(s.ctx, s.mission, 1, false) : seatsLeft(s)) >= 1;

/** La place qu'il a choisie, si elle existe encore : le plan d'un lieu du dehors change avec son stock, et une partie relue peut en avoir un autre. */
const spotAt = (layout: VenueLayout, memo: Mind['memo']): VenueLayout['spots'][number] | null => {
  const spot = layout.spots[num(memo, 'place', -1)];
  return spot && spot.use !== 'voiture' ? spot : null;
};

/** Une place libre de cette sorte, sinon une place debout, sinon rien. */
function freePlace(s: Scene, plan: VenueLayout, use: SpotUse, from: number): number | null {
  const taken = new Set(clientsOf(s).map(([m]) => num(m.memo, 'place', -1)));
  for (const kind of [use, 'client'] as const) {
    const free = spotsOf(plan, kind).filter((i) => i !== from && !taken.has(i));
    if (free.length) return s.ctx.rng.pick(free);
  }
  return null;
}

/** Quelqu'un entre. `inside` : le lieu vient de s'ouvrir devant le joueur, il y était déjà. */
export function addClient(s: Scene, venue: VenueDef, open: Open, inside: boolean): boolean {
  const { rng } = s.ctx, { plan } = open, layout = plan.venue!, habit = habitOf(venue);
  if (!plan.exit || !hasSeat(s, open)) return false;
  const place = inside ? freePlace(s, layout, rng.weighted(habit.uses as Record<SpotUse, number>), -1) : null;
  if (inside && place === null) return false;
  const at = place !== null ? layout.spots[place].pos : open.outside ? kerb(s, open) : plan.exit.at;
  if (!at) return false;
  const u = bring(s, 'habitant', at, layout.counters[0]?.pos ?? plan.exit.at, nearestStreet(s.ctx.map, open.tower.door));
  u.name = 'Client';
  u.model = rng.pick(ENEMIES.habitant.models as CharacterModelId[]);
  const { memo } = createMind(s, u, rng.weighted(TEMPERS), null, false), stops = rng.int(...habit.stops);
  Object.assign(memo, { lieu: 'client', reste: stops, paie: rng.chance(habit.pays) });
  if (place === null) next(s, venue, open, s.npc.minds[u.id]);
  else Object.assign(memo, { but: 'place', place, reste: rng.int(0, stops), finA: s.now + rng.range(0, 1) * stayAt(layout, place, habit.stay)[1] });
  return true;
}
const stayAt = (layout: VenueLayout, place: number, stay: Partial<Record<SpotUse, readonly [number, number]>>): readonly [number, number] => stay[layout.spots[place].use] ?? stay.client ?? [5, 12];

/** Quelqu'un sert là. Au guichet du dehors, il est à l'intérieur : on ne le voit pas. L'argent sale ne regarde pas les clients. */
const isServed = (s: Scene, { kind }: VenueDef, open: Open, c: VenueCounter): boolean => (c.use !== 'blanchir' || kind === 'banque') && (c.clerk ? clerkAt(s.ctx.state, c) !== null : open.outside === true);
/** Que fait-il ensuite ? */
function next(s: Scene, venue: VenueDef, open: Open, { memo }: Mind): void {
  const { rng } = s.ctx, layout = open.plan.venue!, habit = habitOf(venue), from = num(memo, 'place', -1);
  forgetWalk(memo);
  for (const key of ['place', 'finA', 'pose', 'comptoir', 'fileA', 'sertA']) delete memo[key];
  const wantsCounter = memo.paie === true && memo.presse !== true && (habit.first === true || num(memo, 'reste') <= 0);
  if (wantsCounter) {
    const staffed = layout.counters.filter((c) => isServed(s, venue, open, c));
    memo.paie = false;
    if (staffed.length) {
      const c = staffed.reduce((a, b) => (line(s, b.id).length < line(s, a.id).length ? b : a));
      Object.assign(memo, { but: 'comptoir', comptoir: c.id, fileA: s.now });
      return;
    }
  }
  if (memo.presse !== true && num(memo, 'reste') > 0) {
    const place = freePlace(s, layout, rng.weighted(habit.uses as Record<SpotUse, number>), from);
    memo.reste = num(memo, 'reste') - 1;
    if (place !== null) { Object.assign(memo, { but: 'place', place }); return; }
  }
  // Un client d'hôtel monte dans sa chambre une fois sur deux.
  memo.but = venue.kind === 'hotel' && open.tower.floors > 0 && memo.presse !== true && rng.chance(0.5) ? 'ascenseur' : 'porte';
}

/** La file d'un comptoir, dans l'ordre. */
const line = (s: Scene, counterId: string): Mind[] => clientsOf(s).map(([m]) => m).filter((m) => m.memo.but === 'comptoir' && m.memo.comptoir === counterId)
  .sort((a, b) => num(a.memo, 'fileA') - num(b.memo, 'fileA') || a.unitId - b.unitId);
/** Sa place dans la file : à l'opposé de l'employé, et elle tourne quand un meuble l'arrête, plutôt vers l'intérieur que vers la porte. null : plus de place. */
function rankAt(s: Scene, { pos }: VenueCounter, from: Vec2, rank: number, exit: Vec2): Vec2 | null {
  if (rank >= QUEUE) return null;
  const { state, map } = s.ctx, gap = distance(from, pos) || 1, x = ((pos.x - from.x) / gap) * GAP, z = ((pos.z - from.z) / gap) * GAP, line = [pos];
  const free = (p: Vec2) => isWalkable(state, map, toCell(p)) && line.every((o) => distance(o, p) > GAP * 0.9);
  while (line.length <= rank) {
    const last = line[line.length - 1], step = (dx: number, dz: number): Vec2 => ({ ...last, x: last.x + dx, z: last.z + dz });
    const next = [step(x, z), ...[step(z, -x), step(-z, x)].sort((a, b) => distance(b, exit) - distance(a, exit))].find(free);
    if (!next) return null;
    line.push(next);
  }
  return line[rank];
}

export function stepClient(s: Scene, venue: VenueDef, open: Open, mind: Mind, u: Unit): void {
  const { memo } = mind, { plan } = open, layout = plan.venue!, { rng } = s.ctx, habit = habitOf(venue);
  if (mind.mode !== 'calme') { memo.presse = true; delete memo.pose; memo.but = 'porte'; return; }
  switch (memo.but) {
    case 'place': {
      const spot = spotAt(layout, memo);
      // Sa place a disparu avec la voiture vendue, volée ou partie à l'essai qu'il regardait : il choisit autre chose, ou s'en va.
      if (!spot) { next(s, venue, open, mind); return; }
      if (memo.finA === undefined) {
        const way = reach(s, mind, u, spot.pos, NEAR.place);
        if (way === 'bloque') next(s, venue, open, mind);
        else if (way === 'arrive') memo.finA = s.now + (memo.rdv !== undefined ? AWAITED : 0) + rng.range(...stayAt(layout, num(memo, 'place'), habit.stay));
        return;
      }
      if (spot.use === 'assis' || spot.use === 'danse') memo.pose = spot.use;
      if (s.now >= num(memo, 'finA') || memo.presse === true) next(s, venue, open, mind);
      return;
    }
    case 'comptoir': {
      const c = layout.counters.find((o) => o.id === memo.comptoir), rank = c ? line(s, c.id).indexOf(mind) : -1;
      if (!c || rank < 0) { next(s, venue, open, mind); return; }
      const at = rankAt(s, c, behind(s.ctx.map, open, c), rank, (plan.exit ?? plan.lift).at);
      // Trop de monde devant : il attend où il est.
      if (!at) { hold(s, u); delete memo.versA; return; }
      const way = reach(s, mind, u, at, NEAR.comptoir);
      if (way === 'bloque') { next(s, venue, open, mind); return; }
      if (way !== 'arrive' || rank) return;
      if (memo.sertA === undefined) { memo.sertA = s.now + rng.range(...habit.serve); memo.seulA = s.now; }
      if (isServed(s, venue, open, c)) memo.seulA = s.now;
      else { memo.sertA = Math.max(num(memo, 'sertA'), s.now + 1); if (s.now - num(memo, 'seulA') > GIVE_UP) next(s, venue, open, mind); return; }
      if (s.now >= num(memo, 'sertA')) { memo.paye = true; next(s, venue, open, mind); }
      return;
    }
    default: {
      // Plus de porte ni de trottoir où aller : il attend, la seconde d'après il cherche encore.
      const to = memo.but === 'ascenseur' ? plan.lift.at : open.outside ? wayHome(s, open, mind) : plan.exit?.at;
      if (!to && open.outside) { hold(s, u); return; }
      if (to && reach(s, mind, u, to, NEAR.porte) === 'route') return;
      // Dans la rue, il ne disparaît jamais sous les yeux du joueur : il va plus loin.
      if (open.outside && nearestTeam(s, u.pos) < CROWD.spawnMin) { setPoint(memo, 'rue', null); forgetWalk(memo); return; }
      leaveFloor(s.ctx, [u]);
    }
  }
}
/** Où il regarde, une fois arrêté. */
export function clientLook(map: MapDef, open: Open, { memo }: Mind, u: Unit): Vec2 | null {
  const layout = open.plan.venue!, counter = memo.but === 'comptoir' ? layout.counters.find((c) => c.id === memo.comptoir) : undefined;
  if (counter) return behind(map, open, counter);
  const spot = memo.but === 'place' && memo.finA !== undefined ? spotAt(layout, memo) : null;
  return spot && { x: u.pos.x + Math.sin(spot.heading), z: u.pos.z + Math.cos(spot.heading) };
}

/** Combien il devrait y en avoir en ce moment, équipe et employés compris dans le plafond. */
export function wanted(s: Scene, venue: VenueDef): number {
  const { hour } = clockOf(s.now);
  if (!isVenueOpen(s.ctx.state, venue.id)) return 0;
  return Math.max(0, Math.min(Math.round(venue.clients * busyness(venue, hour)), seatsLeft(s) + clientsOf(s).length));
}
/** Trop de monde pour le renfort attendu : des clients prennent la porte, les plus proches d'abord. Celui qui a vu quelque chose reste, et celui qui paie passe en dernier. */
function makeRoom(s: Scene, venue: VenueDef, open: Open): void {
  const list = clientsOf(s), { exit } = open.plan, over = -seatsLeft(s) - list.filter(([m]) => m.memo.presse === true).length;
  if (over <= 0 || !exit) return;
  const pays = (m: Mind) => Number(m.memo.but === 'comptoir'), free = list.filter(([m]) => m.memo.presse !== true && m.memo.rdv === undefined && m.mode === 'calme' && m.suspicion <= 0 && !m.call && !m.demand);
  for (const [m] of free.sort(([a, u], [b, v]) => pays(a) - pays(b) || distance(u.pos, exit.at) - distance(v.pos, exit.at) || u.id - v.id).slice(0, Math.min(over, OUT))) {
    m.memo.presse = true;
    if (m.memo.but !== 'porte') next(s, venue, open, m);
  }
}
/** Une fois par seconde : quelqu'un entre, ou tout le monde s'en va. */
export function stepFlow(s: Scene, venue: VenueDef, open: Open): void {
  const { npc, now, ctx } = s, { memo } = npc, left = closesIn(venue, clockOf(now).hour), trouble = num(memo, 've_trouble') > now;
  if (trouble || !isVenueOpen(ctx.state, venue.id) || left < LAST_CALL) {
    for (const [m] of clientsOf(s)) {
      if (m.memo.presse === true || m.mode !== 'calme') continue;
      // Celui qui est à la caisse finit de payer, sauf si tout va mal.
      if (!trouble && isVenueOpen(ctx.state, venue.id) && m.memo.but === 'comptoir') continue;
      // Celui qui a un rendez-vous attend jusqu'au dernier moment.
      if (!trouble && isVenueOpen(ctx.state, venue.id) && m.memo.rdv !== undefined) continue;
      m.memo.presse = true;
      if (m.memo.but !== 'porte') next(s, venue, open, m);
    }
    return;
  }
  if (!open.outside) makeRoom(s, venue, open);
  // Un gros coup a commencé ici : plus personne ne passe la porte.
  if (left < LAST_ENTRY || now < num(memo, 've_vientA') || HEISTS.has(s.mission.kind)) return;
  const missing = wanted(s, venue) - clientsOf(s).length;
  if (missing <= 0) return;
  // Un grand lieu presque vide se remplit plus vite.
  memo.ve_vientA = now + ctx.rng.range(...EVERY) / Math.min(4, Math.max(1, missing / 2));
  addClient(s, venue, open, false);
}
