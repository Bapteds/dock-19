/**
 * Habitants, victimes, témoins et corps. Propriétaire : dev-pnj. Seul module à écrire dans `state.npc`.
 * Conduit les unités dont `ai.role` vaut `habitant`, par `combat.giveOrder`. N'agit que pendant une sortie du personnage.
 *
 * `behind.ts` : ce qu'on entend derrière une porte encore fermée. `residents.ts` : qui habite où, et quand. `senses.ts` : voir et entendre. `mind.ts` : calme, méfiant, alerté.
 * `react.ts` : réactions et appel. `demand.ts` : exiger. `greet.ts` : saluer. `gift.ts` : offrir. `host.ts` : recevoir chez soi. `witness.ts` : signalements et souvenirs. `bodies.ts` : les corps.
 */
import { CLOCK, ENEMIES, NPC, WEAPONS } from '../../data';
import { distance, isActive, nearestStreet, rectCenter } from '../query';
import type { HeldWeaponId, MissionState, NpcState, Resident, SimContext, TemperId, Unit, Vec2 } from '../types';
import { homeById, inHome, lineOfSight, roomFor, sheetOf } from '../world';
import { doubtOf, listenBehindDoor, placesIn, roused, settled } from './behind';
import { BODY_TICKS, addBody, stepBodies } from './bodies';
import { bring, createMind, onMap, openScene, outing, setMode, type Scene } from './common';
import { forgetThefts, noteThefts } from './gift';
import { adoptHosts } from './host';
import { hear, shock, stepMinds } from './mind';
import { householdOf, presentAt } from './people';
import { isAsleep } from './residents';
import { callHome, closeTower, guardDied, isGuard, isTravelling, reachDoor, stepTower } from './tower';
import { absent, folkOfVenue, stepSeller, stepWaiters } from './venue';
import { addGrudge, fade, grudgeOf, noteSight, testify } from './witness';

/** V4. `finderOf` : qui voit ce corps. `removeBody` : emporté par les secours, pour `crime`. */
export { finderOf, placeBody, removeBody } from './bodies';
export { applyNpcCommand, checkNpcCommand, npcInteractions } from './demand';
/** Vague 5. `mailboxes` : les noms du hall. `leaveFloor` : l'étage se ferme, chacun retourne à sa vie en données. */
export { leaveFloor, mailboxes } from './tower';
/** Lieux de tous les jours. `clerkAt` : l'employé debout derrière ce comptoir, null s'il a fui ou s'il est menacé. */
export { clerkAt } from './venue';
/** `hostReady` : celle qui invite peut-elle ouvrir maintenant ? Pour `phone`, qui pose son corps avec `Unit.memo.hote`. */
export { hostReady, type HostState } from './host';
export { emptyHours, isAsleep, residentsAtHome, residentsOf } from './residents';
export { isWatched, lightAt } from './senses';
/** `noteSight`, `testify` : pour les passants légers de `crowd`. */
export { noteSight, recognition, testify } from './witness';

/** Téléphone, pour `phone` : ce qu'un habitant répond, donne et raconte. `personGone` : pour `Contact.gone`. */
export { givesNumber, lifeMessage, personAnswer, personGone, personMood, rumorLines } from './phone';

/** V4. 400 habitants : `people/`. Tout ce que les autres modules lisent ou demandent est là. */
export {
  everyone, gesture, householdOf, isOpen, linkUnit, linksOf, moodOf, newPeople, opinionOf, peopleNear, peopleOf, personOf, personOfUnit, presentAt, warmPeople,
  scheduleOf, setFate, stepPeople, tell, whereIs,
} from './people';

/** Pas entre deux passages des tâches lentes : oubli, retours à la maison. */
const SLOW = 20;
/** Ce qu'une victime garde chez elle après un premier vol. Un meurtre ou des coups font passer à plus sérieux. */
const GUARD: Record<TemperId, HeldWeaponId> = { peureux: 'couteau', cooperatif: 'couteau', courageux: 'batte', bagarreur: 'batte', malin: 'batte' };
const GUARD_VIOLENCE: HeldWeaponId = 'revolver';

export function newNpc(): NpcState {
  return { minds: {}, descriptions: [], grudges: [], bodies: [], memo: {} };
}

/** Un pas, après `ai` et avant `traffic`. Entend `ctx.lastEvents` : `shot`, `noise_made`, `unit_down`, `home_alarm`. */
export function stepNpc(ctx: SimContext): void {
  const { state } = ctx, { npc, time } = state;
  const mission = outing(ctx);
  if (!mission) {
    // Hors de la ville, il ne reste que le temps qui passe. Sans personnage, tout est vide : rien ne change.
    for (const id in npc.minds) delete npc.minds[id];
    settled(npc);
    closeTower(ctx);
    // La maison se referme aussi quand la sortie s'arrête : le vol compte quand même.
    for (const e of ctx.lastEvents) if (e.type === 'home_left') robbed(ctx, e.homeId, e.taken);
    if (time.tick % SLOW === 0) fade(ctx, SLOW * ctx.dt);
    if (npc.bodies.length && time.tick % BODY_TICKS === 0) stepBodies(ctx, null, () => {});
    return;
  }
  const s = openScene(ctx, mission);
  readEvents(s);
  noteThefts(ctx, ctx.lastEvents);
  listenBehindDoor(s, ctx.lastEvents);
  adoptHosts(s);
  hear(s, ctx.lastEvents);
  stepSeller(s, ctx.lastEvents);
  stepMinds(s);
  stepTower(s, ctx.lastEvents);
  stepWaiters(s);
  if (npc.bodies.length && time.tick % BODY_TICKS === 0) stepBodies(ctx, mission, (finder, body) => shock(s, finder, body.pos));
  if (time.tick % SLOW) return;
  fade(ctx, SLOW * ctx.dt);
  forgetThefts(state);
  comeHome(s);
}

const away = (id: string) => `mort_${id}`;
const face = (id: string) => `visage_${id}`;

/** Volés, présents ou non : ils s'en souviendront. */
function robbed(ctx: SimContext, homeId: string, taken: number): void {
  const { memo } = ctx.state.npc;
  for (const r of householdOf(ctx.state, homeId)) {
    if (taken > 0 && memo[away(r.id)] !== true) addGrudge(ctx, r.id, 'vol', memo[face(r.id)] === true);
    delete memo[face(r.id)];
  }
}

/** Morts, vols et témoignages du pas précédent. */
function readEvents(s: Scene): void {
  const { ctx, npc, byId } = s;
  for (const e of ctx.lastEvents) {
    switch (e.type) {
      case 'unit_died': {
        const u = byId.get(e.unitId), residentId = npc.minds[e.unitId]?.residentId;
        if (e.faction !== 'civil' || !u) break;
        if (typeof u.memo.vendeur === 'string' && u.memo.vendeur) absent(ctx, u.memo.vendeur, CLOCK.dayLength);
        if (residentId && isGuard(npc.minds[e.unitId])) guardDied(ctx, residentId);
        else if (residentId && folkOfVenue(npc.minds[e.unitId])) absent(ctx, residentId, CLOCK.dayLength);
        else if (residentId) {
          npc.memo[away(residentId)] = true;
          npc.grudges = npc.grudges.filter((g) => g.residentId !== residentId);
        }
        addBody(s, u, e.killerFaction);
        break;
      }
      case 'home_left':
        robbed(ctx, e.homeId, e.taken);
        break;
      case 'witness_reported': {
        // Témoin conduit par `ai` : ce qu'il voit encore, sinon la silhouette qu'il a suivie des yeux.
        const u = byId.get(e.unitId);
        if (!u || npc.minds[u.id]) break;
        const memo = {};
        noteSight(ctx.state, ctx.map, memo, u.pos);
        if (!Object.keys(memo).length && s.player && u.ai?.lastSeen?.unitId === s.player.id && s.player.vehicleId === null) Object.assign(memo, { vuTenue: ctx.state.player.outfit });
        testify(ctx, memo, e.pos);
        break;
      }
      default:
    }
  }
}

// ---------------------------------------------------------------------------
// Une maison s'ouvre
// ---------------------------------------------------------------------------

/** `world` vient d'ouvrir une maison : place ses habitants présents, avec leur `Mind`. */
export function populateHome(ctx: SimContext, homeId: string): void {
  const { state, map } = ctx, { npc } = state;
  const mission = outing(ctx), home = homeById(map, homeId);
  if (!mission || !home) return;
  const s = openScene(ctx, mission);
  const present = presentAt(state, homeId).filter((r) => npc.memo[away(r.id)] !== true && !isPlaced(s, r) && !isTravelling(state, r.id)).map((r) => r.id);
  npc.memo.maison = homeId;
  npc.memo.presents = present.join(',');
  for (const p of placesIn(ctx, homeId)) {
    if (!present.includes(p.resident.id)) continue;
    if (roomFor(ctx, mission, 1) < 1) break;
    const up = roused(ctx, home, p, ENEMIES.habitant.speed);
    const u = place(s, p.resident, up?.pos ?? p.pos, up?.look ?? p.look, p.asleep && !up);
    // Coupé du reste de la ville par un obstacle : mieux vaut absent que dans la rue.
    if (!inHome(map, home, u.pos)) {
      mission.units = mission.units.filter((o) => o !== u);
      delete npc.minds[u.id];
      continue;
    }
    const mind = npc.minds[u.id];
    if (mind) mind.suspicion = up?.doubt ?? doubtOf(npc, p.resident.id, s.now);
    if (mind && up) {
      // Réveillé par le bruit de l'entrée : il venait voir.
      Object.assign(mind.memo, { percuA: s.now, motif: 'bruit' });
      mind.look = { ...up.look };
      setMode(s, mind, u, 'mefiant', null, 'bruit');
    }
  }
  settled(npc);
}
const isPlaced = (s: Scene, r: Resident): boolean => Object.values(s.npc.minds).some((m) => m.residentId === r.id);

function place(s: Scene, r: Resident, pos: Vec2, look: Vec2, asleep: boolean): Unit {
  const { ctx } = s, home = homeById(ctx.map, r.homeId)!;
  const u = bring(s, 'habitant', pos, look, home.streetId ?? nearestStreet(ctx.map, pos));
  u.name = r.name;
  u.model = r.model;
  const mind = createMind(s, u, r.temper, r.id, asleep);
  const grudge = grudgeOf(ctx.state, r.id);
  if (grudge && ctx.rng.chance(NPC.grudges.armedChance)) arm(u, grudge.kind === 'violence' ? GUARD_VIOLENCE : GUARD[r.temper], () => { mind.memo.arme = true; });
  return u;
}
/** Une victime s'équipe mieux. */
function arm(u: Unit, id: HeldWeaponId, note: () => void): void {
  const { melee, magSize, reserve } = WEAPONS[id];
  u.weapon = { id, ammo: melee ? 0 : magSize, magSize: melee ? 0 : magSize, reserve: melee ? 0 : reserve };
  note();
}

/**
 * Celui dont la journée finit rentre pendant qu'on est chez lui, et trouve la porte ouverte. Jamais sous les yeux de l'équipe.
 * La porte s'entend, puis il s'attarde sur le seuil : le joueur a le temps de finir, de se cacher ou de sortir.
 */
function comeHome(s: Scene): void {
  const { ctx, npc, mission, home, def } = s, { state, map } = ctx;
  if (!home || !def || npc.memo.maison !== def.id) return;
  const known = String(npc.memo.presents ?? '').split(',');
  for (const r of presentAt(state, def.id)) {
    if (known.includes(r.id) || npc.memo[away(r.id)] === true || isPlaced(s, r)) continue;
    // Dans un immeuble, il arrive par l'ascenseur ou l'escalier, annoncé comme n'importe qui : voir `tower/trips.ts`.
    // Une maison des quartiers neufs n'a que sa porte : il entre par là, comme dans les autres.
    const street = def.towerId !== undefined && map.towers.some((t) => t.id === def.towerId && t.house);
    if (def.towerId !== undefined && !street) {
      if (!isTravelling(state, r.id) && callHome(s, r)) npc.memo.presents = [...known.filter(Boolean), r.id].join(',');
      return;
    }
    const door = (street && sheetOf(state, map)?.plan.exit?.at) || def.doorOutside;
    if (s.team.some((o) => distance(o.pos, door) < NPC.vision.range && lineOfSight(state, map, o.pos, door))) return;
    if (mission.units.some((o) => isActive(o) && distance(o.pos, door) < 1) || roomFor(ctx, mission, 1, false) < 1) return;
    npc.memo.presents = [...known.filter(Boolean), r.id].join(',');
    const inside = onMap(s, rectCenter(def.interior));
    const u = place(s, r, door, inside, false);
    reachDoor(s, npc.minds[u.id], u);
    return;
  }
}
