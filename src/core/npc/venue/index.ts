/**
 * Le monde d'un lieu où l'on entre : supermarché, galerie, restaurant, boîte, banque... Tout vient de `VenueDef` et du plan (`SheetLayout.venue`) : un lieu de plus
 * ne demande aucun code. `rules.ts` : fautes, appels, bannissement. `staff.ts` : employés et vigiles. `clients.ts` : la foule. `habits.ts` : qui fait quoi, et quand.
 */
import type { SimContext } from '../../types';
import { isActive } from '../../query';
import { clockOf } from '../../city';
import { isVenueOpen } from '../../world';
import { num, type Scene } from '../common';
import { face } from '../react';
import { addClient, clientLook, clientsOf, stepClient, stepFlow, wanted } from './clients';
import { closesIn } from './habits';
import { openVenue, stepTrouble } from './rules';
import { addWorker, crewMinds, crewOf, stepCrew, stepWorker, workerLook } from './staff';

export { clerkAt } from './staff';
export { absent, folkOfVenue } from './rules';

/** Pas entre deux passages : marcher, puis ce qui se décide une fois par seconde. */
const STEP = 5, SECOND = 20;

/** Après les têtes. Faux : aucun lieu n'est ouvert. */
export function stepVenue(s: Scene): boolean {
  const { ctx, npc } = s, { state, map } = ctx, { tick } = state.time, here = openVenue(state, map);
  if (!here || !here.open.plan.venue) { if (npc.memo.ve_lieu !== undefined) closeVenue(ctx); return false; }
  const { venue, open } = here, serving = isVenueOpen(state, venue.id);
  if (npc.memo.ve_lieu !== venue.id) {
    closeVenue(ctx);
    npc.memo.ve_lieu = venue.id;
    // Entré par effraction : il n'a rien à faire là, tout de suite.
    if (!serving) npc.memo.ve_fermeA = -1e6;
    for (const w of crewOf(state, venue, open.plan.venue!.counters, open.plan.venue!.shops)) if (npc.memo[`ve_absent_${w.id}`] === undefined) addWorker(s, venue, open, w, true);
    if (num(npc.memo, 've_trouble') <= s.now && closesIn(venue, clockOf(s.now).hour) > 0.25) for (let n = wanted(s, venue); n > 0; n--) if (!addClient(s, venue, open, true)) break;
    return true;
  }
  if (serving) delete npc.memo.ve_fermeA; else npc.memo.ve_fermeA ??= s.now;
  if (tick % STEP === 0) {
    for (const [m, u] of clientsOf(s)) stepClient(s, venue, open, m, u);
    for (const [m, u] of crewMinds(s)) stepWorker(s, venue, open, m, u, STEP * ctx.dt);
  }
  for (const [m, u] of [...clientsOf(s), ...crewMinds(s)]) {
    if (m.mode !== 'calme' || u.path.length || !isActive(u)) continue;
    const to = m.memo.lieu === 'client' ? clientLook(open, m, u) : workerLook(s, open, m, u);
    if (to) face(s, u, to);
  }
  if (tick % SECOND !== 3) return true;
  stepTrouble(s, venue.id);
  stepFlow(s, venue, open);
  stepCrew(s, venue, open, clientsOf(s).length === 0);
  return true;
}
/** Il est ressorti : le lieu se referme sur lui-même. Ce que la police sait et qui manque restent en mémoire, le temps qu'il faut. */
export function closeVenue(ctx: SimContext): void {
  const { memo } = ctx.state.npc;
  if (memo.ve_lieu === undefined) return;
  delete memo.ve_lieu;
  delete memo.ve_fermeA;
  delete memo.ve_vientA;
}
