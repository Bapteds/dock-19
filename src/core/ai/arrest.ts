/**
 * Arrestation du personnage : recherché mais sans arme, ou rendu, il est pris et pas abattu.
 *
 * Contrat avec `player` : `surrender` pose `player.memo.rendu = true`, `player` l'efface quand il bouge, attaque ou repart.
 * Un policier au contact pendant `PLAYER.arrest.holdTime` émet `player_caught`, une fois. Dès que `status` vaut `arrete`, la
 * police ne fait plus rien.
 *
 * Notes d'un policier : `arrete` = il vient le prendre, `tientA` = au contact depuis, `prise` = déjà annoncé,
 * `trahiA` = attaqué pendant l'arrestation. Il est alors `mefiant`, jamais `combat` : `combat` ne le laisse donc pas tirer.
 */
import { AI, COMBAT, NPC, PLAYER, TRAFFIC, WEAPONS } from '../../data';
import { clockOf } from '../city';
import { distance, isActive, toCell, cellCenter, vehicleById } from '../query';
import { bodyDistance } from '../traffic';
import { PLAYER_ID, type GameState, type MissionState, type Unit, type Vec2 } from '../types';
import { isWalkable } from '../world';
import {
  type AiUnit, type Brain, act, attacked, bark, clearSighting, find, goTo, hold, knownThreats, num, reaction, remember, sees, setPoint, setTask,
} from './common';

// Réglages de structure, sans clé dans `src/data`.
/** Secondes sans tirer ni frapper avant d'être traité en homme désarmé. */
const PEACE = 3;
/** Deux agents viennent au contact, les autres restent à cette distance. */
const HANDS = 2, STAND_OFF = 5;
/** Un compagnon armé aussi près de lui est une menace. */
const ESCORT = 12;
/** Pas reconnu, il est quand même dévisagé : part minimale de l'attention d'un policier. */
const STRANGER = 0.25;

export function surrendered(state: GameState): boolean {
  return state.player.memo.rendu === true;
}
/** Le personnage, debout ou à terre, pendant sa sortie. */
export function bossOfTeam(m: MissionState): Unit | null {
  if (!m.sortie?.player) return null;
  const u = m.units.find((o) => o.manId === PLAYER_ID);
  return u && (u.life === 'actif' || u.life === 'a_terre') ? u : null;
}
const shotAt = (u: Unit): number => (typeof u.memo.shotAt === 'number' && u.memo.shotAt >= 0 ? u.memo.shotAt : -Infinity);

/** À terre, rendu, ou les mains vides et tranquille. Une voiture lancée est une arme. */
export function yielding(state: GameState, boss: Unit): boolean {
  if (boss.life === 'a_terre' || surrendered(state)) return true;
  if (boss.weapon.id !== 'poings' || state.time.now - shotAt(boss) < PEACE) return false;
  const car = vehicleById(state, boss.vehicleId);
  return !car || Math.abs(car.speed) < TRAFFIC.runOver.minSpeed;
}

/** Seul, il passe mieux inaperçu ; la tenue et le masque comptent aussi. 1 hors d'une sortie du personnage. */
export function noticeMult(b: Brain, o: Unit): number {
  if (!b.boss || o !== b.boss) return 1;
  const { player } = b.ctx.state, { solo, outfits } = PLAYER;
  const look = outfits[player.outfit];
  return (solo.noticeMult + solo.perFollower * b.friends.length)
    * (clockOf(b.now).night ? look.noticeNight : look.noticeDay) * (player.masked ? PLAYER.maskNotice : 1);
}
/** Avec quelle attention un policier regarde l'équipe du personnage. 0 : il ne cherche personne. */
export function wantedMult(b: Brain, u: AiUnit): number {
  if (!b.boss) return 1;
  // Il l'a déjà identifié, ou il vient de le voir se battre.
  if (isArresting(u) || u.ai.mode === 'combat' || attacked(b, u)) return 1;
  if ([b.boss, ...b.friends].some((o) => !WEAPONS[o.weapon.id].melee && b.now - shotAt(o) < AI.police.loseTrackAfter)) return 1;
  if (b.ctx.state.police.level === 0) return 0;
  return Math.min(1, Math.max(STRANGER, b.known / NPC.witness.recognizeAt));
}

export const isArresting = (u: AiUnit): boolean => u.ai.memo.arrete === true;
const isAgent = (u: AiUnit): boolean => u.faction === 'police' && u.enemy !== 'convoyeur' && u.ai.role !== 'convoyeur' && u.ai.mode !== 'fuite';

/** Un de ses hommes, armé, debout près de lui et sous les yeux de l'agent. S'il s'est rendu, ses hommes ne comptent plus. */
function guardOf(b: Brain, u: AiUnit): Unit | null {
  if (!b.boss || surrendered(b.ctx.state)) return null;
  let best: Unit | null = null;
  for (const o of b.friends) {
    if (o.weapon.id === 'poings' || distance(o.pos, b.boss.pos) > ESCORT || distance(o.pos, u.pos) > AI.sightRange || !sees(b, u, o.pos)) continue;
    if (!best || distance(o.pos, u.pos) < distance(best.pos, u.pos)) best = o;
  }
  return best;
}

/** Dernière position du personnage connue de la police : elle a la radio. */
function trackOf(b: Brain, u: AiUnit): { pos: Vec2; at: number } | null {
  let best: { pos: Vec2; at: number } | null = null;
  for (const o of b.units) {
    const s = o.faction === 'police' ? o.ai.lastSeen : null;
    if (!s || s.unitId !== b.boss!.id || (o !== u && o.ai.mode !== 'combat' && !isArresting(o))) continue;
    if (b.now - s.at <= AI.police.loseTrackAfter && (!best || s.at > best.at)) best = s;
  }
  return best;
}

/** Il vient l'arrêter. Faux s'il a mieux à faire : un homme armé à côté, ou on vient de le trahir. */
export function arrest(b: Brain, u: AiUnit): boolean {
  if (!b.boss || !b.yields || !isAgent(u) || b.now - num(u, 'trahiA', -Infinity) < AI.police.loseTrackAfter) return false;
  const guard = guardOf(b, u);
  if (guard) {
    remember(b, u, guard);
    return false;
  }
  if (isArresting(u)) return true;
  const { memo } = u.ai;
  bark(b, u, 'police');
  memo.arrete = true;
  memo.alerteA = memo.repere = memo.tientA = memo.trajet = null;
  memo.prise = false;
  u.ai.mode = 'mefiant';
  u.ai.awareness = 100;
  u.ai.nextThinkTick = b.ctx.state.time.tick;
  setTask(u, null);
  for (const key of ['suite', 'fouille', 'but']) setPoint(u, key, null);
  if (u.order?.type !== 'descendre') hold(b, u);
  return true;
}
function release(u: AiUnit): void {
  const { memo } = u.ai;
  memo.arrete = memo.prise = false;
  memo.tientA = memo.trajet = null;
}
/** Un coup reçu pendant l'arrestation : fini de parler. */
export function betrayed(b: Brain, u: AiUnit, by: Unit): void {
  if (!isArresting(u)) return;
  release(u);
  u.ai.memo.trahiA = b.now;
  if (by.faction === 'equipe') remember(b, u, by);
}

/** Écart avec lui, ou avec sa voiture. */
function gapTo(b: Brain, p: Vec2): number {
  const car = vehicleById(b.ctx.state, b.boss!.vehicleId);
  return car ? bodyDistance(car, p) : distance(p, b.boss!.pos);
}

/** À chaque pas, avant les décisions. `alert` : remet au combat celui dont le prisonnier ressort une arme. */
export function stepArrest(b: Brain, alert: (u: AiUnit, delay: number) => void): void {
  const { boss } = b;
  const police = b.units.filter(isAgent);
  if (!boss || !b.yields) {
    for (const u of police) {
      if (!isArresting(u)) continue;
      release(u);
      if (boss && trackOf(b, u)) alert(u, reaction(u));
    }
    return;
  }
  const gaveUp = surrendered(b.ctx.state);
  for (const u of police) {
    if (isArresting(u)) {
      if (guardOf(b, u)) { release(u); arrest(b, u); alert(u, reaction(u)); }
      continue;
    }
    if (u.ai.mode !== 'combat' && typeof u.ai.memo.alerteA !== 'number') continue;
    // Il lève les mains : tous ceux qui se battaient contre l'équipe le voient.
    const team = gaveUp && find(b, u.ai.lastSeen?.unitId)?.faction === 'equipe';
    if (team && distance(u.pos, boss.pos) <= COMBAT.vision.range) remember(b, u, boss);
    if (trackOf(b, u)) arrest(b, u);
  }
  if (b.ctx.state.player.status.kind !== 'libre') return;
  const { reach, holdTime } = PLAYER.arrest;
  let told = false;
  for (const u of police) {
    if (u.ai.memo.prise !== true) continue;
    // Il s'est échappé : il pourra être repris.
    if (gapTo(b, u.pos) > reach * 3) u.ai.memo.prise = false;
    else told = true;
  }
  for (const u of police) {
    const { memo } = u.ai;
    if (!isArresting(u) || u.vehicleId !== null || gapTo(b, u.pos) > reach) { memo.tientA = null; continue; }
    if (typeof memo.tientA !== 'number') memo.tientA = b.now;
    if (told || b.now - num(u, 'tientA') < holdTime) continue;
    memo.prise = told = true;
    b.ctx.emit({ type: 'player_caught', byId: u.id, pos: { ...boss.pos } });
  }
}

/** Case libre d'où on le touche, la plus proche de l'agent. */
function contactSpot(b: Brain, u: AiUnit, at: Vec2): Vec2 {
  const { state, map } = b.ctx, c = toCell(at), r = b.boss!.vehicleId === null ? 1 : 4;
  let best = at, score = Infinity;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const cell = { cx: c.cx + dx, cz: c.cz + dz }, p = cellCenter(cell);
      const gap = r > 1 ? gapTo(b, p) : distance(p, at);
      if (gap > PLAYER.arrest.reach * 0.9 || gap < COMBAT.move.separation / 2 || !isWalkable(state, map, cell)) continue;
      if (b.active.some((o) => o !== u && o !== b.boss && o.vehicleId === null && distance(o.pos, p) < COMBAT.move.separation)) continue;
      const s = distance(p, u.pos) + gap;
      if (s < score) { best = p; score = s; }
    }
  }
  return best;
}

/** Une réflexion de l'agent, à pied. */
export function thinkArrest(b: Brain, u: AiUnit): void {
  const boss = b.boss!;
  const track = trackOf(b, u);
  if (b.ctx.state.player.status.kind !== 'libre') {
    hold(b, u);
    return;
  }
  // À terre, il n'est plus dans les regards de `look` : on vérifie ici.
  const visible = distance(u.pos, boss.pos) <= COMBAT.vision.range && sees(b, u, boss.pos);
  if (visible) remember(b, u, boss);
  if (!track && !visible) {
    release(u);
    const last = u.ai.lastSeen;
    if (last) clearSighting(b, u, last);
    u.ai.memo.guetA = null;
    u.ai.memo.pisteA = b.now;
    return;
  }
  const gap = gapTo(b, u.pos);
  if (visible && gap <= PLAYER.arrest.reach) {
    hold(b, u);
    return;
  }
  const closer = b.units.filter((o) => o !== u && isArresting(o) && o.vehicleId === null && gapTo(b, o.pos) < gap).length;
  if (visible && closer >= HANDS && gap <= STAND_OFF) {
    hold(b, u);
    return;
  }
  if (visible) {
    act(b, u, { type: 'aller', to: contactSpot(b, u, boss.pos), run: gap > PLAYER.arrest.reach * 2 });
    return;
  }
  // Perdu de vue : là où on l'a vu, puis on fouille autour.
  if (!goTo(b, u, track!.pos, true)) return;
  release(u);
  clearSighting(b, u, { unitId: boss.id, pos: track!.pos, at: track!.at });
  u.ai.memo.guetA = null;
  u.ai.memo.pisteA = b.now;
}

/**
 * Il s'est rendu : il est à la police, `player` ne le permet que si elle est là. Le gang autour ne tire plus, ni sur lui, ni
 * sur les agents qui viennent le prendre : une balle perdue le tuerait. Un geste de sa part efface `rendu` et tout recommence. Les bagarres entre gangs, elles, continuent.
 */
export function standsDown(b: Brain, u: AiUnit): boolean {
  return b.boss !== null && surrendered(b.ctx.state) && u.faction === 'gang' && !b.feuds.has(u.id) && distance(u.pos, b.boss.pos) <= COMBAT.vision.range;
}
function letGo(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (ai.mode === 'fuite') return;
  ai.lastSeen = null;
  setPoint(u, 'rival', null);
  ai.memo.repere = ai.memo.alerteA = ai.memo.voit = null;
  const o = u.order?.type;
  if (ai.mode === 'combat' || o === 'tirer' || o === 'supprimer' || o === 'lancer') hold(b, u);
  if (ai.mode === 'combat') { ai.mode = 'mefiant'; setTask(u, null); }
}

/**
 * À chaque pas, après les décisions : personne ne tire sur un homme désarmé. `combat` choisit seul sa cible quand un agent
 * n'a pas d'ordre précis : on lui en donne un sur un compagnon armé, sinon il baisse son arme.
 */
export function restrain(b: Brain): void {
  const { boss } = b;
  if (!boss || !b.yields) return;
  for (const u of b.units) if (standsDown(b, u)) letGo(b, u);
  for (const u of b.units) {
    if (u.faction !== 'police') continue;
    const o = u.order;
    const aimed = (o?.type === 'tirer' && o.targetId === boss.id)
      || ((o?.type === 'supprimer' || o?.type === 'lancer') && distance(o.at, boss.pos) <= COMBAT.suppress.radius * 2);
    const loose = u.ai.mode === 'combat' && (!o || o.type === 'attendre' || o.type === 'conduire' || (o.type === 'couvrir' && !u.path.length) || (o.type === 'aller' && !o.run));
    if (!aimed && !loose) continue;
    let prey: Unit | null = null;
    // Il s'est rendu : ses hommes aussi, sauf s'ils viennent de tirer sur cet agent.
    const spared = surrendered(b.ctx.state) && b.now - num(u, 'trahiA', -Infinity) >= AI.police.loseTrackAfter;
    for (const t of spared ? [] : knownThreats(b, u)) {
      const p = t.unitId === boss.id ? null : find(b, t.unitId);
      if (p && isActive(p) && sees(b, u, p.pos) && (!prey || distance(p.pos, u.pos) < distance(prey.pos, u.pos))) prey = p;
    }
    if (prey && o?.type !== 'conduire' && act(b, u, { type: 'tirer', targetId: prey.id })) continue;
    if (aimed) hold(b, u);
    // Le conducteur garde sa cible : il ne tire pas. Un passager ne peut pas en changer, il baisse son arme.
    if ((!prey || o?.type !== 'conduire') && u.ai.mode === 'combat' && !arrest(b, u)) u.ai.mode = 'mefiant';
  }
}
