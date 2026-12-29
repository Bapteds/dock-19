/** Décisions de combat communes au gang et à la police. Chaque réflexion donne au plus un nouvel ordre. */
import { AI, COMBAT, GEAR, TRAFFIC } from '../../data';
import { estimateHit } from '../combat';
import { distance, headingTo, inRect, isActive, toCell, vehicleById } from '../query';
import type { EntityId, Unit, Vec2 } from '../types';
import { coverAgainst, findPath, isWalkable } from '../world';
import {
  type AiUnit, type Brain, act, bark, beside, clearSighting, covered, dig, fightingAllies, find, getPoint, goTo, hold, inFire,
  knownThreats, num, outOfAmmo, overwhelmed, pathCost, pause, pickCover, profile, randomSpot, reaction, sees, setPoint,
  setTask, type Sighting, travelling, tune, visibleTarget, wants,
} from './common';
import { startFlee } from './flee';

export interface FightStyle {
  canFlank: boolean;
  /** Faux : tient sa position (chef protégé, garde de barrage, binôme qui couvre). */
  canAdvance: boolean;
  /** Défend sa rue : tient une couverture près de son poste et laisse venir l'ennemi à découvert. */
  holds: boolean;
  /** Ne détale jamais seul : garde du corps auprès de son chef. */
  loyal?: boolean;
  /** Manière propre à un gang ou à une unité. Faux : elle laisse la main au comportement commun. */
  tactic?: Tactic;
}
/** Ce que sait l'homme au moment de décider. */
export interface Situation {
  b: Brain; u: AiUnit;
  target: Unit | null;
  /** Où il croit l'ennemi, et à quelle distance. */
  focus: Vec2; near: number;
  threats: Sighting[];
  spots: Vec2[];
}
export type Tactic = (s: Situation) => boolean;

export function fight(b: Brain, u: AiUnit, style: FightStyle): void {
  const { memo } = u.ai;
  const who = profile(u);
  const threats = knownThreats(b, u);
  const target = visibleTarget(b, u);
  const spots = threats.map((t) => t.pos);

  // Un souvenir vérifié et vide est effacé pour tout le groupe.
  const last = threats[0];
  if (last && !target && b.now - last.at > AI.patrolPause[0] && sees(b, u, last.pos)) {
    clearSighting(b, u, last);
    spots.shift();
  }
  const focus = target?.pos ?? spots[0] ?? getPoint(u, 'bruit');
  // Un policier ne détale pas seul : il recule à couvert. Un chef ne détale jamais.
  if ((outOfAmmo(u) && !(u.faction === 'gang' && who.boss)) || (u.faction === 'gang' && !who.boss && !style.loyal && overwhelmed(u))) {
    startFlee(b, u, spots);
    return;
  }
  if (!focus) {
    search(b, u);
    return;
  }
  if (!spots.length) spots.push(focus);
  const near = distance(u.pos, focus);

  // On ne court pas après une voiture : on tire tant qu'elle est à portée.
  const wheels = vehicleById(b.ctx.state, (target ?? find(b, threats[0]?.unitId))?.vehicleId ?? null);
  if (wheels && Math.abs(wheels.speed) > TRAFFIC.drive.exitMaxSpeed) {
    setTask(u, null);
    if (!reload(b, u, target, spots)) dig(b, u);
    return;
  }

  // Manœuvre en cours : on la finit, sauf face à face.
  if (memo.tache && travelling(u)) {
    const faceToFace = target && !who.melee && memo.tache !== 'repli' && memo.lance !== true && near < COMBAT.suppress.radius * 2;
    if (!faceToFace) return;
    setTask(u, null);
    act(b, u, { type: 'tirer', targetId: target.id });
    return;
  }
  const next = getPoint(u, 'suite');
  if (memo.tache === 'flanc' && next) {
    // Deuxième moitié du contournement.
    setPoint(u, 'suite', null);
    const spot = pickCover(b, u, next, [focus], { sight: focus, accept: (p) => openFrom(b, focus, p) });
    if (act(b, u, spot ? { type: 'couvrir', to: spot } : { type: 'aller', to: next, run: true })) return;
  }
  setTask(u, null);
  if (style.tactic?.({ b, u, target, focus, near, threats, spots })) return;

  if (who.melee) {
    if (style.holds) ambush(b, u, target, focus, spots);
    else rush(b, u, target, focus, spots);
    return;
  }
  if (style.holds) {
    defend(b, u, style, target, focus, threats, spots);
    return;
  }
  if (reload(b, u, target, spots) || retreat(b, u, focus, spots)) return;

  if (!covered(b, u, focus)) {
    // Sur le flanc de la cible, on profite de l'angle avant de se replacer.
    if (target && openFrom(b, target.pos, u.pos) && b.now < num(u, 'decideA')) {
      act(b, u, { type: 'tirer', targetId: target.id });
      return;
    }
    const spot = pickCover(b, u, u.pos, spots, { sight: focus });
    if (spot && distance(spot, u.pos) > 0.5) {
      bark(b, u, 'couverture');
      setTask(u, 'bond');
      memo.decideA = b.now + AI.patrolPause[0];
      if (act(b, u, { type: 'couvrir', to: spot })) return;
    }
    setTask(u, null);
    if (target && estimateHit(b.ctx.state, b.ctx.map, u, target).inRange) act(b, u, { type: 'tirer', targetId: target.id });
    else if (style.canAdvance) advance(b, u, focus, spots);
    else dig(b, u);
    return;
  }

  if (b.now < num(u, 'decideA')) {
    if (!u.order || u.order.type === 'attendre' || u.order.type === 'aller') dig(b, u);
    return;
  }
  memo.decideA = b.now + pause(b);

  const squad = fightingAllies(b, u);
  if (target && throwMolotov(b, u, target)) return;
  if (style.canFlank && canLeave(b, squad) && wants(b, tune(u).flankChance, who.closeRange) && flank(b, u, focus, squad)) return;
  // On arrose pour couvrir un copain qui contourne, ou par tempérament.
  const helping = squad.some((o) => o.ai.memo.tache === 'flanc');
  const fresh = target !== null || (last && b.now - last.at <= AI.patrolPause[0]);
  if (fresh && near <= who.range + COMBAT.suppress.radius && sees(b, u, focus)
    && wants(b, tune(u).suppressChance, who.burst || helping)) {
    if (act(b, u, { type: 'supprimer', at: { ...focus } })) return;
  }
  if (target) {
    const hit = estimateHit(b.ctx.state, b.ctx.map, u, target);
    if (hit.inRange && (near <= who.range || !style.canAdvance)) {
      if (hit.cover === 'aucune' || hit.flanked) act(b, u, { type: 'tirer', targetId: target.id });
      else dig(b, u);
      return;
    }
  }
  if (style.canAdvance) advance(b, u, focus, spots);
  else dig(b, u);
}

/** Ennemis vus à l'instant par le groupe, à portée de tir de `u`, contre lesquels sa case ne protège pas. */
function exposedTo(b: Brain, u: AiUnit, threats: Sighting[]): Vec2[] {
  return threats.filter((t) => noticed(b, u, t.unitId) && b.now - t.at <= AI.thinkInterval * 2 && distance(t.pos, u.pos) <= AI.sightRange
    && !covered(b, u, t.pos) && sees(b, u, t.pos)).map((t) => t.pos);
}
function noticed(b: Brain, u: AiUnit, id: EntityId): boolean {
  return b.now - num(u, `su${id}`, -Infinity) <= AI.thinkInterval * 2;
}
/** Parmi les ennemis qu'il a remarqués, le plus facile à toucher : un homme à découvert attire tous les tirs. */
export function easiest(b: Brain, u: AiUnit, threats: Sighting[]): Unit | null {
  let best: Unit | null = null;
  let bestChance: number = COMBAT.hit.min;
  for (const t of threats) {
    const o = noticed(b, u, t.unitId) ? find(b, t.unitId) : null;
    if (!o || !isActive(o)) continue;
    const { chance } = estimateHit(b.ctx.state, b.ctx.map, u, o);
    // Sous le feu, il ne lâche pas celui d'en face : un copain peut alors courir sur le côté.
    if (pinned(u) && u.order?.type === 'tirer' && u.order.targetId === o.id && chance > COMBAT.hit.min) return o;
    if (chance <= bestChance) continue;
    best = o;
    bestChance = chance;
  }
  return best;
}
/** Le stress le cloue sur place. */
export function pinned(u: Unit): boolean {
  return u.stress >= COMBAT.stress.panicThreshold / 2;
}
/** Tire sur sa cible depuis sa place. Sans cible à portée, reste accroupi. */
export function shootFrom(b: Brain, u: AiUnit, prey: Unit | null): void {
  if (prey) act(b, u, { type: 'tirer', targetId: prey.id });
  else dig(b, u);
}
/** Couverture à portée de course, sans s'éloigner de son poste. */
function shelter(b: Brain, u: AiUnit, spots: Vec2[], sight?: Vec2): Vec2 | null {
  // Reculé sur la seconde ligne (`habit.ts`), c'est là son poste.
  const home = getPoint(u, 'rang') ?? u.ai.home;
  const leash = Math.max(AI.coverSearchRadius, distance(u.pos, home));
  return pickCover(b, u, u.pos, spots, { sight, accept: (p) => distance(p, home) <= leash });
}

/**
 * Garnison : chacun tient une couverture et tire sur qui se découvre.
 * Pris de flanc, il met un temps à comprendre, puis change de couverture.
 */
function defend(b: Brain, u: AiUnit, style: FightStyle, target: Unit | null, focus: Vec2, threats: Sighting[], spots: Vec2[]): void {
  const { memo } = u.ai;
  const open = exposedTo(b, u, threats);
  const prey = easiest(b, u, threats);
  if (open.length) {
    if (memo.abri === true) {
      // Contourné : c'est l'occasion de l'abattre.
      memo.abri = false;
      memo.prisA = b.now + AI.patrolPause[0] + reaction(u);
    }
    // Cloué par le tir de face, il ne peut pas changer de place : fixer puis contourner est mortel.
    const stuck = memo.fixe === true && pinned(u);
    if (!stuck && b.now >= num(u, 'prisA') && b.now >= num(u, 'bougeA')) {
      memo.bougeA = b.now + AI.patrolPause[0];
      memo.fixe = false;
      const spot = shelter(b, u, spots, focus);
      // Trop loin d'un abri, mieux vaut répondre tout de suite.
      const close = spot && distance(spot, u.pos) <= (target ? AI.coverSearchRadius / 2 : AI.coverSearchRadius);
      if (spot && close && distance(spot, u.pos) > 0.5 && act(b, u, { type: 'couvrir', to: spot })) {
        bark(b, u, 'couverture');
        setTask(u, 'repli');
        return;
      }
    }
    if (reload(b, u, target, spots)) return;
    shootFrom(b, u, prey);
    return;
  }
  memo.abri = covered(b, u, focus);
  memo.fixe = memo.abri;
  if (reload(b, u, target, spots) || retreat(b, u, focus, spots)) return;
  if (b.now < num(u, 'decideA')) {
    if (u.order?.type !== 'supprimer') shootFrom(b, u, prey);
    return;
  }
  memo.decideA = b.now + pause(b);
  if (!memo.abri) {
    // Pas encore en place : une couverture d'où l'on voit arriver l'ennemi.
    const spot = shelter(b, u, spots, focus);
    if (spot && distance(spot, u.pos) > 0.5 && act(b, u, { type: 'couvrir', to: spot })) {
      bark(b, u, 'couverture');
      setTask(u, 'bond');
      return;
    }
  }
  // Sous un feu nourri, il ne quitte pas son abri.
  if (pinned(u)) {
    shootFrom(b, u, prey);
    return;
  }
  const who = profile(u);
  if (target && !openFrom(b, target.pos, u.pos)) {
    // Cible abritée : on la déloge, au feu, en la clouant ou par le côté.
    if (throwMolotov(b, u, target)) return;
    const squad = fightingAllies(b, u);
    if (style.canFlank && canLeave(b, squad) && wants(b, tune(u).flankChance, who.closeRange) && flank(b, u, focus, squad)) return;
    const helping = squad.some((o) => o.ai.memo.tache === 'flanc');
    if (distance(u.pos, focus) <= who.range + COMBAT.suppress.radius && wants(b, tune(u).suppressChance, who.burst || helping)
      && act(b, u, { type: 'supprimer', at: { ...focus } })) return;
  }
  // Hors de portée, il se rapproche d'un bond au lieu de regarder, tant qu'il en reste pour tenir la rue.
  if (style.canAdvance && !prey && wants(b, tune(u).flankChance, who.closeRange) && canLeave(b, fightingAllies(b, u))) {
    advance(b, u, focus, spots);
    return;
  }
  shootFrom(b, u, prey);
}

/** Batte en défense : attend à couvert, et charge qui s'approche ou recharge. */
function ambush(b: Brain, u: AiUnit, target: Unit | null, focus: Vec2, spots: Vec2[]): void {
  const near = distance(u.pos, focus);
  const reach = target && openFrom(b, target.pos, u.pos) ? AI.coverSearchRadius * 1.5 : AI.coverSearchRadius;
  if (target && (near <= reach || (target.action === 'recharge' && near <= AI.coverSearchRadius * 1.5))) {
    act(b, u, { type: 'tirer', targetId: target.id });
    return;
  }
  if (b.now < num(u, 'decideA')) return;
  u.ai.memo.decideA = b.now + AI.patrolPause[0];
  const spot = covered(b, u, focus) ? null : shelter(b, u, spots);
  if (!spot || !act(b, u, { type: 'couvrir', to: spot })) dig(b, u);
}

/** Depuis `from`, la cible n'a plus de couverture. */
function openFrom(b: Brain, target: Vec2, from: Vec2): boolean {
  return coverAgainst(b.ctx.state, b.ctx.map, target, from) === 'aucune';
}

export function reload(b: Brain, u: AiUnit, target: Unit | null, threats: Vec2[]): boolean {
  const { ammo, magSize, reserve } = u.weapon;
  if (u.action === 'recharge') return true;
  if (reserve <= 0 || ammo >= magSize) return false;
  const low = ammo <= magSize * tune(u).retreatHpFraction;
  if (ammo > 0 && (target || !low)) return false;
  if (!threats.every((t) => covered(b, u, t)) && u.ai.memo.replis !== 'recharge') {
    // Une seule tentative de repli par chargeur, sinon il recharge sur place.
    u.ai.memo.replis = 'recharge';
    const spot = pickCover(b, u, u.pos, threats);
    if (spot && act(b, u, { type: 'couvrir', to: spot })) {
      setTask(u, 'repli');
      return true;
    }
  }
  u.ai.memo.replis = null;
  bark(b, u, 'recharge');
  return act(b, u, { type: 'recharger' });
}

/** Blessé : recule une fois vers une couverture plus lointaine. */
export function retreat(b: Brain, u: AiUnit, focus: Vec2, threats: Vec2[]): boolean {
  if (u.ai.memo.recule === true || u.hp >= u.stats.maxHp * tune(u).retreatHpFraction) return false;
  u.ai.memo.recule = true;
  const h = headingTo(focus, u.pos);
  const back = beside(u.pos, u.pos.x + Math.sin(h) * AI.coverSearchRadius, u.pos.z + Math.cos(h) * AI.coverSearchRadius);
  const now = distance(u.pos, focus);
  const spot = pickCover(b, u, back, threats, { accept: (p) => distance(p, focus) > now });
  if (!spot || !act(b, u, { type: 'couvrir', to: spot })) return false;
  bark(b, u, 'couverture');
  setTask(u, 'repli');
  return true;
}

function throwMolotov(b: Brain, u: AiUnit, target: Unit): boolean {
  if (u.accessory !== 'molotov' || u.accessoryUses <= 0) return false;
  const { throwRange, radius } = GEAR.accessories.molotov;
  const d = distance(u.pos, target.pos);
  if (d > throwRange || d < radius * 2 || inFire(b, target.pos)) return false;
  const safe = b.active.every((o) => o.faction !== u.faction || distance(o.pos, target.pos) > radius * 2);
  // Utile surtout contre une cible bien abritée.
  if (!safe || !wants(b, tune(u).molotovChance, !openFrom(b, target.pos, u.pos))) return false;
  return act(b, u, { type: 'lancer', at: { ...target.pos } });
}

/** Au plus la moitié du groupe contourne, et quelqu'un doit garder la cible en vue. */
function canLeave(b: Brain, squad: AiUnit[]): boolean {
  const away = squad.filter((o) => o.ai.memo.tache === 'flanc').length;
  return away + 1 <= Math.floor((squad.length + 1) / 2)
    && squad.some((o) => o.ai.memo.tache !== 'flanc' && visibleTarget(b, o) !== null);
}

/** Cherche un angle où la cible est à découvert, par le chemin le moins exposé. */
export function flank(b: Brain, u: AiUnit, focus: Vec2, squad: AiUnit[]): boolean {
  const { area } = b.mission;
  const { state, map } = b.ctx;
  const fixer = squad.find((o) => o.ai.memo.tache !== 'flanc') ?? u;
  const front = headingTo(focus, fixer.pos);
  const who = profile(u);
  const reach = who.melee ? AI.coverSearchRadius : Math.min(who.range, AI.coverSearchRadius);
  const at = (from: Vec2, h: number, r: number): Vec2 => beside(from, from.x + Math.sin(h) * r, from.z + Math.cos(h) * r);
  const usable = (p: Vec2) => inRect(p, area) && isWalkable(state, map, toCell(p)) && !inFire(b, p);
  let best: { to: Vec2; side: number; cost: number; exposed: number } | null = null;
  for (const side of [-1, 1]) {
    for (const turn of [Math.PI / 2, (Math.PI * 3) / 4]) {
      const to = at(focus, front + side * turn, reach);
      if (!usable(to) || !openFrom(b, focus, to)) continue;
      const route = pathCost(b, u.pos, to, focus);
      if (route && (!best || route.cost < best.cost)) best = { to, side, ...route };
    }
  }
  if (!best) return false;
  let via: Vec2 | null = null;
  if (best.exposed > 0.5) {
    // Trop visible : on tente un détour large du même côté.
    const wide = at(u.pos, headingTo(u.pos, focus) - best.side * (Math.PI / 2), AI.coverSearchRadius);
    if (usable(wide)) {
      const first = pathCost(b, u.pos, wide, focus);
      const second = first && pathCost(b, wide, best.to, focus);
      if (first && second && first.cost + second.cost < best.cost * 1.5) via = wide;
    }
  }
  if (!act(b, u, { type: 'aller', to: via ?? best.to, run: true })) return false;
  setPoint(u, 'suite', via ? best.to : null);
  setTask(u, 'flanc');
  bark(b, u, 'contourne');
  return true;
}

/** Un bond vers l'avant, de couverture en couverture. */
export function advance(b: Brain, u: AiUnit, focus: Vec2, threats: Vec2[]): void {
  const now = distance(u.pos, focus);
  const path = findPath(b.ctx.state, b.ctx.map, u.pos, focus);
  if (!path) {
    dig(b, u);
    return;
  }
  // Point du chemin à un bond d'ici.
  let ahead = focus;
  let length = 0;
  let prev = u.pos;
  for (const p of path) {
    const leg = distance(prev, p);
    if (length + leg >= AI.coverSearchRadius) {
      const t = (AI.coverSearchRadius - length) / leg;
      ahead = beside(p, prev.x + (p.x - prev.x) * t, prev.z + (p.z - prev.z) * t);
      break;
    }
    length += leg;
    prev = p;
  }
  setTask(u, 'bond');
  const spot = pickCover(b, u, ahead, threats, { sight: focus, accept: (p) => distance(p, focus) < now - 1 });
  if (spot && act(b, u, { type: 'couvrir', to: spot })) return;
  if (!act(b, u, { type: 'aller', to: ahead, run: true })) setTask(u, null);
}

/** Homme de mêlée : bonds à couvert, puis charge quand il est près ou que la cible recharge. */
function rush(b: Brain, u: AiUnit, target: Unit | null, focus: Vec2, threats: Vec2[]): void {
  const { memo } = u.ai;
  const near = distance(u.pos, focus);
  const steps = num(u, 'etapes');
  const opening = target !== null && (near <= AI.coverSearchRadius || target.action === 'recharge' || steps >= 3);
  if (target && opening) {
    act(b, u, { type: 'tirer', targetId: target.id });
    return;
  }
  if (!target && (near <= AI.coverSearchRadius || steps >= 3)) {
    // Il fonce là où il croit trouver l'ennemi, puis fouille autour.
    if (goTo(b, u, focus, true)) {
      memo.etapes = 0;
      setPoint(u, 'bruit', null);
      search(b, u);
    }
    return;
  }
  memo.etapes = steps + 1;
  if (steps === 0 && flank(b, u, focus, fightingAllies(b, u))) return;
  advance(b, u, focus, threats);
}

/** Plus de contact : fouille autour de la dernière piste. */
export function search(b: Brain, u: AiUnit): void {
  const { memo } = u.ai;
  if (b.now < num(u, 'guetA')) return;
  const trail = getPoint(u, 'piste') ?? getPoint(u, 'bruit') ?? u.pos;
  let to = getPoint(u, 'fouille');
  if (!to) {
    to = randomSpot(b, trail, AI.coverSearchRadius, false);
    setPoint(u, 'fouille', to);
  }
  if (!to) {
    hold(b, u);
    return;
  }
  if (!goTo(b, u, to, u.ai.mode === 'combat')) return;
  setPoint(u, 'fouille', null);
  memo.guetA = b.now + AI.patrolPause[0];
  hold(b, u);
}
