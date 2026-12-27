/** Foyers de panique : naissance, propagation par une grille de 4 m, retombée. */
import { CROWD, NPC, WEAPONS } from '../../data';
import { stainMult } from '../crime';
import { V4_OPEN } from '../query';
import { testify } from '../npc/witness';
import { PLAYER_ID, type EntityId, type GameEvent, type Unit, type Vec2, type Walker } from '../types';
import { lineOfSight } from '../world';
import { gap, num, type Crowd } from './common';
import { reputationMult } from './reputation';
import { glance, setDanger, witness } from './think';

/** Peur donnée par chaque chose, au plus près. Le tir donne toujours le maximum. */
const LEVEL = { melee: 0.6, down: 0.75, died: 0.8, blast: 1, fire: 0.7, runOver: 0.85, crash: 0.45 };
const CELL = 4, MERGE = 5, MAX_SCARES = 12;
/** Un voisin transmet un peu moins que sa propre peur : la vague s'éteint d'elle-même. */
const CARRY = 0.8;
/** Une arme portée sans menacer attire l'œil, pas plus. */
const GLANCE = 0.06;
/** Voiture lancée : on détale quand elle arrive dans `CAR_TIME` secondes, ou à moins de `CAR_REACH` mètres. */
const FAST_CAR = 6, CAR_TIME = 0.9, CAR_REACH = 9, CAR_WIDTH = 2.2;

interface Shock { pos: Vec2; radius: number; level: number; culpritId: EntityId | null }

function shockOf(e: GameEvent): Shock | null {
  const { shotRadius, weaponRadius, bodyRadius } = CROWD.fear;
  switch (e.type) {
    case 'shot': return { pos: e.from, radius: shotRadius * Math.min(1.3, Math.max(0.3, e.noise)), level: 1, culpritId: e.shooterId };
    case 'melee': return e.targetId === null ? null : { pos: e.pos, radius: weaponRadius, level: LEVEL.melee, culpritId: e.attackerId };
    case 'unit_down': return { pos: e.pos, radius: bodyRadius, level: LEVEL.down, culpritId: e.killerId };
    case 'unit_died': return { pos: e.pos, radius: bodyRadius, level: LEVEL.died, culpritId: e.killerId };
    case 'body_found': return { pos: e.pos, radius: bodyRadius, level: LEVEL.down, culpritId: null };
    case 'fire_started': return { pos: e.pos, radius: bodyRadius, level: LEVEL.fire, culpritId: null };
    case 'vehicle_exploded': return { pos: e.pos, radius: shotRadius * 1.3, level: LEVEL.blast, culpritId: null };
    case 'unit_run_over': return { pos: e.pos, radius: bodyRadius, level: LEVEL.runOver, culpritId: e.driverId };
    case 'vehicle_crashed': return { pos: e.pos, radius: bodyRadius, level: LEVEL.crash * e.force, culpritId: null };
    default: return null;
  }
}

/** Lit les événements du pas : combat et circulation passent avant la foule. */
export function hearEvents(c: Crowd): void {
  const { scares, walkers } = c.crowd;
  const chance = reportChance(c);
  for (const e of c.ctx.events) {
    const shock = shockOf(e);
    if (!shock || shock.level <= 0) continue;
    const known = scares.find((s) => s.culpritId === shock.culpritId && gap(s.pos, shock.pos) < MERGE);
    if (known) {
      known.level = Math.max(known.level, shock.level);
      known.radius = Math.max(known.radius, shock.radius);
    } else {
      if (scares.length >= MAX_SCARES) scares.shift();
      scares.push({ pos: { ...shock.pos }, radius: shock.radius, level: shock.level, culpritId: shock.culpritId });
    }
    for (const w of walkers) {
      const d = gap(w.pos, shock.pos);
      if (d > shock.radius) continue;
      const felt = shock.level * (1.1 - 0.75 * (d / shock.radius));
      if (felt > w.fear) setDanger(w, shock.pos);
      // Chaque nouveau coup de feu en ajoute un peu.
      w.fear = Math.min(1, Math.max(w.fear + 0.05 * shock.level, felt));
      if (w.fear >= CROWD.fear.watchAt) witness(c, w, shock.culpritId, chance);
    }
  }
}
/**
 * Le téléphone du personnage a sonné au pas précédent : les plus proches tournent la tête. Un mur étouffe, comme pour un habitant. En silencieux, la
 * rue couvre le vibreur. */
export function hearRing(c: Crowd): void {
  const { state, map, lastEvents } = c.ctx;
  for (const e of lastEvents) {
    if (e.type !== 'noise_made' || e.cause !== 'telephone' || state.phone.settings.silent) continue;
    for (const w of c.crowd.walkers) {
      const d = gap(w.pos, e.pos);
      if (d < e.radius && (d < e.radius * NPC.hearing.throughWall || lineOfSight(state, map, w.pos, e.pos))) glance(c, w, e.pos);
    }
  }
}
function reportChance(c: Crowd): number {
  const { witnessMultAtMin, witnessMultAtMax } = CROWD.effects;
  const id = c.ctx.map.streets[c.mission.streetId].districtId;
  return CROWD.report.chance * reputationMult(c.ctx.state.districts[id].reputation, witnessMultAtMin, witnessMultAtMax);
}

/** Ceux qui menacent : arme levée, tir ou coup. Et ceux qui portent seulement une arme. */
export function armedUnits(c: Crowd): { threats: Unit[]; carriers: Unit[] } {
  const threats: Unit[] = [], carriers: Unit[] = [];
  const { masked } = c.ctx.state.player, stained = V4_OPEN && stainMult(c.ctx.state) > 1;
  for (const u of c.bodies) {
    // Une cagoule, ou une tenue tachée (V4), inquiète autant qu'une arme à la ceinture.
    if ((masked || stained) && u.manId === PLAYER_ID && u.action !== 'vise' && u.action !== 'tire' && u.action !== 'frappe') { carriers.push(u); continue; }
    if (u.weapon.id === 'poings' || u.faction === 'civil') continue;
    if (u.action === 'vise' || u.action === 'tire' || (u.action === 'frappe' && u.targetId !== null) || u.action === 'recharge') threats.push(u);
    else if (u.faction !== 'police' && !WEAPONS[u.weapon.id].melee) carriers.push(u);
  }
  return { threats, carriers };
}

const pressure = new Map<number, { level: number; x: number; z: number }>();
const keyOf = (x: number, z: number) => Math.floor(z / CELL) * 1024 + Math.floor(x / CELL);

/** Une fois tous les `farThinkEvery` pas, `dt` cumulé : propagation, armes en vue, retombée. */
export function stepFear(c: Crowd, dt: number, threats: readonly Unit[], carriers: readonly Unit[]): void {
  const { fear } = CROWD;
  const { crowd } = c;
  const chance = reportChance(c);
  crowd.scares = crowd.scares.filter((s) => {
    s.level -= fear.decayPerSecond * 2 * dt;
    return s.level > 0;
  });
  pressure.clear();
  for (const w of crowd.walkers) {
    if (w.action !== 'fuit') continue;
    const key = keyOf(w.pos.x, w.pos.z);
    const cell = pressure.get(key);
    if (!cell || w.fear > cell.level) pressure.set(key, { level: w.fear, x: num(w, 'dx'), z: num(w, 'dz') });
  }
  const reach = Math.ceil(fear.spreadRadius / CELL);
  for (const w of crowd.walkers) {
    let rate = -fear.decayPerSecond;
    if (pressure.size && w.action !== 'fuit') {
      let source: { level: number; x: number; z: number } | null = null;
      for (let dz = -reach; dz <= reach; dz++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const cell = pressure.get(keyOf(w.pos.x + dx * CELL, w.pos.z + dz * CELL));
          if (cell && (!source || cell.level > source.level)) source = cell;
        }
      }
      if (source && source.level * CARRY > w.fear) {
        w.fear = Math.min(source.level * CARRY, w.fear + fear.spreadPerSecond * dt);
        setDanger(w, { x: source.x, z: source.z });
        continue;
      }
    }
    for (const u of threats) {
      if (gap(u.pos, w.pos) > fear.weaponRadius) continue;
      rate = fear.weaponPerSecond * 2;
      setDanger(w, u.pos);
      if (w.fear >= fear.handsUpAt) witness(c, w, u.id, chance);
      break;
    }
    if (rate < 0 && w.fear < fear.watchAt + GLANCE && c.now > num(w, 'lasse')) {
      for (const u of carriers) {
        if (gap(u.pos, w.pos) > fear.weaponRadius) continue;
        w.fear = Math.min(fear.watchAt + GLANCE, w.fear + fear.weaponPerSecond * dt);
        setDanger(w, u.pos);
        rate = 0;
        break;
      }
    }
    w.fear = Math.min(1, Math.max(0, w.fear + rate * dt));
  }
}

/** Voiture lancée hors de la circulation : ceux qui sont devant détalent. */
export function dodgeCars(c: Crowd): void {
  for (const v of c.ctx.state.traffic.vehicles) {
    if ((v.mode !== 'conduit' && v.mode !== 'fuite') || Math.abs(v.speed) < FAST_CAR || v.lane) continue;
    const sin = Math.sin(v.heading) * Math.sign(v.speed), cos = Math.cos(v.heading) * Math.sign(v.speed);
    const reach = Math.max(CAR_REACH, Math.abs(v.speed) * CAR_TIME);
    for (const w of c.crowd.walkers) {
      const dx = w.pos.x - v.pos.x, dz = w.pos.z - v.pos.z;
      const ahead = dx * sin + dz * cos;
      if (ahead < 0 || ahead > reach || Math.abs(dx * cos - dz * sin) > CAR_WIDTH) continue;
      if (w.fear < CROWD.fear.fleeAt) w.fear = CROWD.fear.fleeAt + 0.05;
      setDanger(w, v.pos);
    }
  }
}

/** Appels à la police et cris de la foule, groupés. */
export function report(c: Crowd): void {
  const { crowd, ctx, now } = c;
  const { memo } = crowd;
  for (const w of crowd.walkers) {
    const at = num(w, 'appel');
    if (!at || now < at) continue;
    delete w.memo.appel;
    if (typeof memo.appel === 'number' && now - memo.appel < CROWD.report.cooldown) continue;
    memo.appel = now;
    ctx.emit({ type: 'crowd_reported', walkerId: w.id, pos: { ...w.pos } });
    if (c.mission.sortie?.player) testify(ctx, w.memo, w.pos);
  }
  const count = Number(memo.fuyards ?? 0);
  if (!count || now < Number(memo.cri ?? 0)) return;
  memo.cri = now + 1;
  memo.fuyards = 0;
  let x = 0, z = 0, n = 0;
  for (const w of crowd.walkers) if (w.action === 'fuit') { x += w.pos.x; z += w.pos.z; n++; }
  if (n) ctx.emit({ type: 'crowd_scared', pos: { x: x / n, z: z / n }, count });
}
