/** Corps des morts civils : posés, portés, cachés dans un coffre, puis découverts. Seul fichier à écrire dans `npc.bodies`. */
import { NPC } from '../../data';
import { caseOfBody } from '../crime';
import { walkersNear } from '../crowd';
import { V4_OPEN, angleDelta, distance, headingTo, isActive, newId, streetAt, nearestStreet } from '../query';
import type { Body, EntityId, Faction, GameState, MapDef, MissionState, SimContext, Unit, Vec2 } from '../types';
import { flatsOf, floorOf, inHome, lineOfSight, spawnEnemy } from '../world';
import { num, type Scene } from './common';

// Réglages techniques : ce qui se passe loin des yeux du joueur.
/** Délai avant qu'on trouve un corps, en secondes : dans la rue, dans une maison, dans un coffre. */
const FOUND_AFTER = { rue: [90, 240], maison: [360, 900], coffre: [1200, 2700] } as const;
/** Le corps réapparaît à l'écran en dessous de cette distance ; `world` retire les morts au-delà de 35 m. */
const STAGE = 30;
/** Pas entre deux regards sur les corps. */
export const BODY_TICKS = 10;
const HALF_CONE = (NPC.vision.angleDeg * Math.PI) / 360;

/** Maison ou appartement où se trouve ce point. */
const homeAt = (map: MapDef, p: Vec2): string | null => (floorOf(p) === null ? map.homes : flatsOf(map)).find((h) => inHome(map, h, p))?.id ?? null;

const due = (id: EntityId) => `corps_${id}`;
/** Trouvé alors qu'on le portait : il reste dans la liste jusqu'à ce qu'il soit posé. */
const known = (id: EntityId) => `corps_su_${id}`;

function schedule(ctx: SimContext, body: Body): void {
  const { npc, time } = ctx.state;
  const [min, max] = FOUND_AFTER[body.vehicleId !== null ? 'coffre' : body.homeId !== null ? 'maison' : 'rue'];
  npc.memo[due(body.id)] = time.now + ctx.rng.range(min, max);
}
function forget(state: GameState, body: Body): void {
  const { npc } = state;
  npc.bodies = npc.bodies.filter((b) => b !== body);
  delete npc.memo[due(body.id)];
  delete npc.memo[known(body.id)];
}
/** Emporté : il n'est plus là pour personne. */
export function removeBody(ctx: SimContext, bodyId: EntityId): void {
  const { state } = ctx, body = state.npc.bodies.find((b) => b.id === bodyId);
  if (!body) return;
  const unit = state.mission?.units.find((u) => u.id === body.unitId);
  if (unit) unit.life = 'parti';
  forget(state, body);
}
/** V4. Son dossier décide seul de sa découverte : ici, on ne fait que le montrer. */
const hasCase = (state: GameState, body: Body): boolean => V4_OPEN && caseOfBody(state, body.id) !== null;
/** Découvert : `world` fait monter la recherche, `crowd` la peur et la réputation. */
function found(ctx: SimContext, body: Body): void {
  const { state } = ctx;
  if (state.npc.memo[known(body.id)] !== true) ctx.emit({ type: 'body_found', bodyId: body.id, pos: { ...body.pos }, byPlayer: body.byPlayer, byOther: body.byOther === true });
  if (state.player.bodyId === body.id) state.npc.memo[known(body.id)] = true;
  else forget(state, body);
}

/** Un civil vient de mourir. `byPlayer` : de la main du personnage ou de l'un de ses hommes. `killer` null : coupable inconnu. */
export function addBody(s: Scene, u: Unit, killer: Faction | null): void {
  const { ctx, npc } = s;
  if (npc.bodies.some((b) => b.unitId === u.id)) return;
  const body: Body = {
    id: newId(ctx.state), unitId: u.id, name: u.name, model: u.model, pos: { ...u.pos }, homeId: homeAt(ctx.map, u.pos), vehicleId: null,
    byPlayer: killer === 'equipe', ...(killer !== null && killer !== 'equipe' ? { byOther: true as const } : {}), diedAt: s.now,
  };
  npc.bodies.push(body);
  schedule(ctx, body);
  // Au-delà, le plus ancien est trouvé.
  while (npc.bodies.length > NPC.bodies.max) {
    const free = npc.bodies.filter((b) => b.id !== ctx.state.player.bodyId);
    found(ctx, free.find((b) => !hasCase(ctx.state, b)) ?? free[0] ?? body);
  }
}

/** Seule façon de déplacer un corps, pour `player` : au sol, porté (`pos` suit) ou dans un coffre. */
export function placeBody(ctx: SimContext, bodyId: EntityId, pos: Vec2, vehicleId: EntityId | null): void {
  const { state, map } = ctx, { mission, npc } = state;
  const body = npc.bodies.find((b) => b.id === bodyId);
  if (!body) return;
  const from = body.vehicleId;
  body.pos = { ...pos };
  body.vehicleId = vehicleId;
  body.homeId = vehicleId === null ? homeAt(map, pos) : null;
  if (from !== vehicleId) schedule(ctx, body);
  const unit = mission?.units.find((u) => u.id === body.unitId) ?? null;
  if (vehicleId !== null) {
    // Dans le coffre, il n'y a plus rien à montrer.
    if (unit) unit.life = 'parti';
    body.unitId = null;
  } else if (unit) lay(unit, body);
  else if (mission?.sortie) stage(ctx, mission, body);
}

function lay(unit: Unit, body: Body): void {
  unit.pos.x = body.pos.x;
  unit.pos.z = body.pos.z;
  if (body.pos.level) unit.pos.level = body.pos.level; else delete unit.pos.level;
}
/** Redonne une forme à un corps dont l'unité n'existe plus : sorti d'un coffre, ou retrouvé après être parti loin. */
function stage(ctx: SimContext, mission: MissionState, body: Body): void {
  const u = spawnEnemy(ctx, mission, 'habitant', 'habitant', body.pos, null, body.pos, nearestStreet(ctx.map, body.pos));
  Object.assign(u, { name: body.name, model: body.model, life: 'mort', action: 'mort', hp: 0, prevPos: { ...body.pos } });
  lay(u, body);
  body.unitId = u.id;
}

/** Qui, parmi les vivants, voit ce corps. Un gang n'appelle personne et l'équipe se tait. */
export function finderOf(ctx: SimContext, mission: MissionState, body: Body): EntityId | null {
  const { state, map } = ctx, { findRange } = NPC.bodies;
  const looks = (p: Vec2, heading: number) => {
    const gap = distance(p, body.pos);
    return gap <= findRange && (gap <= NPC.vision.near || Math.abs(angleDelta(heading, headingTo(p, body.pos))) <= HALF_CONE)
      && lineOfSight(state, map, p, body.pos);
  };
  for (const u of mission.units) {
    if ((u.faction === 'civil' || u.faction === 'police') && isActive(u) && !state.npc.minds[u.id]?.asleep && looks(u.pos, u.heading)) return u.id;
  }
  return walkersNear(ctx, body.pos, findRange).find((w) => w.action !== 'cache' && looks(w.pos, w.heading))?.id ?? null;
}

/** Tous les `BODY_TICKS` pas. `mission` : sortie du personnage, null ailleurs. `onFound` prévient le témoin. */
export function stepBodies(ctx: SimContext, mission: MissionState | null, onFound: (finder: EntityId, body: Body) => void): void {
  const { state } = ctx, { npc, player, homes } = state;
  for (const body of [...npc.bodies]) {
    const unit = mission?.units.find((u) => u.id === body.unitId && u.life === 'mort') ?? null;
    if (!unit) body.unitId = null;
    const carried = player.bodyId === body.id, led = hasCase(state, body);
    if (led) npc.memo[due(body.id)] = num(npc.memo, due(body.id)) + BODY_TICKS * ctx.dt;
    if (npc.memo[known(body.id)] === true && !carried) { forget(state, body); continue; }
    if (body.vehicleId !== null) {
      // Rangée au garage, personne n'ouvre la voiture.
      if (state.garage.some((v) => v.id === body.vehicleId)) { if (!led) npc.memo[due(body.id)] = num(npc.memo, due(body.id)) + BODY_TICKS * ctx.dt; continue; }
      const car = state.traffic.vehicles.find((v) => v.id === body.vehicleId);
      if (car) body.pos = { ...car.pos };
    } else if (mission) {
      const open = body.homeId === null || (homes.active?.homeId === body.homeId && homes.active.enteredBy !== null);
      const near = mission.units.some((u) => u.faction === 'equipe' && isActive(u) && floorOf(u.pos) === floorOf(body.pos) && distance(u.pos, body.pos) < STAGE);
      if (open && near) {
        if (!unit) stage(ctx, mission, body);
        if (led) continue;
        const finder = finderOf(ctx, mission, body);
        if (finder !== null) {
          // Victime d'un autre, ou de personne : le témoin n'appelle pas contre le personnage, et ne le décrit pas.
          if (body.byPlayer) onFound(finder, body);
          found(ctx, body);
        }
        continue;
      }
    }
    if (!led && !carried && state.time.now >= num(npc.memo, due(body.id), Infinity)) found(ctx, body);
  }
}
