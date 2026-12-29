/**
 * Le monde d'un lieu où l'on entre : supermarché, galerie, restaurant, boîte, banque... Tout vient de `VenueDef` et du plan (`SheetLayout.venue`) : un lieu de plus
 * ne demande aucun code. `rules.ts` : fautes, appels, bannissement. `staff.ts` : employés et vigiles. `clients.ts` : la foule. `habits.ts` : qui fait quoi, et quand. `waiter.ts` : celui
 * que le joueur vient retrouver.
 */
import type { SimContext, VenueDef } from '../../types';
import { NPC } from '../../../data';
import { distance, isActive } from '../../query';
import { clockOf } from '../../city';
import { isVenueOpen, sheetOf, venueById } from '../../world';
import { num, sees, type Scene } from '../common';
import { alarm, face } from '../react';
import { noteSight } from '../witness';
import { addClient, clientLook, clientsOf, stepClient, stepFlow, wanted } from './clients';
import { closesIn } from './habits';
import { leaveFloor } from '../tower/floor';
import { folkOfVenue, openVenue, stepTrouble } from './rules';
import { isOut } from './seller';
import { addWorker, crewMinds, crewOf, stepCrew, stepWorker, workerLook } from './staff';

import { seatWaiters } from './waiter';
import { yardNear, yardOf, type Place } from './yard';

export { clerkAt } from './staff';
export { stepSeller } from './seller';
export { stepWaiters } from './waiter';
export { absent, folkOfVenue } from './rules';

/** Pas entre deux passages : marcher, puis ce qui se décide une fois par seconde. */
const STEP = 5, SECOND = 20;

/** Après les têtes. Faux : aucun lieu n'est ouvert. */
export function stepVenue(s: Scene): boolean {
  const { ctx, npc } = s, { state, map } = ctx, { tick } = state.time;
  if (tick % SECOND === 3 && !sheetOf(state, map)) {
    const now = (npc.memo.ve_lieu as string | undefined) ?? null, yard = yardNear(s, now);
    if (yard?.id !== now && yard) { closeVenue(ctx); settle(s, yard, yardOf(state, map, yard)); return false; }
    if (!yard) closeVenue(ctx);
  }
  const here = openVenue(state, map);
  if (!here || !here.open.plan.venue) { if (npc.memo.ve_lieu !== undefined) closeVenue(ctx); return false; }
  const { venue, open } = here, serving = isVenueOpen(state, venue.id);
  if (npc.memo.ve_lieu !== venue.id) {
    closeVenue(ctx);
    settle(s, venue, open);
    // Entré par effraction : il n'a rien à faire là, tout de suite.
    if (!serving) npc.memo.ve_fermeA = -1e6;
    return true;
  }
  // Dans la rue, tout le monde a le droit de passer la nuit.
  if (serving || open.outside) delete npc.memo.ve_fermeA; else npc.memo.ve_fermeA ??= s.now;
  if (open.outside) sawTheft(s);
  if (tick % STEP === 0) {
    for (const [m, u] of clientsOf(s)) stepClient(s, venue, open, m, u);
    for (const [m, u] of crewMinds(s)) stepWorker(s, venue, open, m, u, STEP * ctx.dt);
  }
  for (const [m, u] of [...clientsOf(s), ...crewMinds(s)]) {
    if (m.mode !== 'calme' || m.memo.salueA !== undefined || u.path.length || !isActive(u)) continue;
    const to = m.memo.lieu === 'client' ? clientLook(map, open, m, u) : workerLook(s, open, m, u);
    if (to) face(s, u, to);
  }
  if (tick % SECOND !== 3) return !open.outside;
  stepTrouble(s, venue.id);
  seatWaiters(s, venue, open, false);
  stepFlow(s, venue, open);
  stepCrew(s, venue, open, clientsOf(s).length === 0);
  return !open.outside;
}
/** Un véhicule volé sous les yeux de celui qui travaille là. */
function sawTheft(s: Scene): void {
  for (const e of s.ctx.lastEvents) {
    if (e.type !== 'vehicle_boarded' || !e.stolen || !s.team.some((o) => o.id === e.unitId)) continue;
    for (const [m, u] of crewMinds(s)) {
      if (m.mode === 'alerte' || distance(u.pos, e.pos) > NPC.vision.range || !sees(s, u.pos, e.pos)) continue;
      noteSight(s.ctx.state, s.ctx.map, m.memo, u.pos);
      m.look = { ...e.pos };
      alarm(s, m, u, 'vue');
    }
  }
}
/** Le lieu s'ouvre devant le joueur : tout le monde y était déjà. */
function settle(s: Scene, venue: VenueDef, open: Place): void {
  const { npc } = s, { counters, shops } = open.plan.venue!;
  npc.memo.ve_lieu = venue.id;
  for (const w of crewOf(s.ctx.state, venue, counters, shops)) if (npc.memo[`ve_absent_${w.id}`] === undefined && !isOut(s, w.id)) addWorker(s, venue, open, w, true);
  // Celui qui attend le joueur a choisi sa place avant les autres.
  seatWaiters(s, venue, open, true);
  if (num(npc.memo, 've_trouble') > s.now || closesIn(venue, clockOf(s.now).hour) <= 0.25) return;
  for (let n = wanted(s, venue); n > 0; n--) if (!addClient(s, venue, open, true)) break;
}
/** Il est ressorti : le lieu se referme sur lui-même. Ce que la police sait et qui manque restent en mémoire, le temps qu'il faut. */
export function closeVenue(ctx: SimContext): void {
  const { memo } = ctx.state.npc;
  if (memo.ve_lieu === undefined) return;
  // Ceux du dehors n'ont pas d'étage qui se referme sur eux.
  if (venueById(ctx.map, String(memo.ve_lieu))?.indoor === false) {
    for (const m of Object.values(ctx.state.npc.minds)) {
      const u = folkOfVenue(m) === null ? undefined : ctx.state.mission?.units.find((o) => o.id === m.unitId);
      if (u && m.mode === 'calme') leaveFloor(ctx, [u]); else delete m.memo.lieu;
    }
  }
  delete memo.ve_lieu;
  delete memo.ve_fermeA;
  delete memo.ve_vientA;
}
