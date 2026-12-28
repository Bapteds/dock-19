/**
 * Arrestation du personnage : recherché mais sans arme, ou rendu, il est pris et pas abattu.
 *
 * Contrat avec `player` : `surrender` pose `player.memo.rendu = true`, `player` l'efface quand il bouge, attaque ou repart.
 * Un policier au contact pendant `PLAYER.arrest.holdTime` émet `player_caught`, une fois. Dès que `status` vaut `arrete`, la
 * police ne fait plus rien.
 *
 * Notes d'un policier : `arrete` = il vient le prendre, `tientA` = au contact depuis, `prise` = déjà annoncé,
 * `trahiA` = attaqué pendant l'arrestation. Il est alors `mefiant`, jamais `combat` : `combat` ne le laisse donc pas tirer.
 *
 * V4, sommation sur mandat. Des agents venus pour un mandat trouvent le personnage armé, mais il n'a attaqué personne : ils le
 * tiennent en joue et lui laissent `MANDATE_DELAY` secondes. Rendu ou l'arme rangée, il est pris. Le délai passé, ou au premier
 * coup de sa part ou de ses hommes, ils se battent. Notes : `mandat` = venu pour un mandat, `joueFin` = fin de la sommation,
 * la même pour toute l'équipe et une seule fois, `defi` = on les a attaqués, `renfort` = patrouille ordinaire qui s'y joint : elle
 * ne tire pas non plus pendant le délai, puis reprend sa règle.
 */
import { AI, COMBAT, NPC, PLAYER, TRAFFIC, WEAPONS } from '../../data';
import { clockOf } from '../city';
import { distance, isActive, isUpstairs, toCell, cellCenter, vehicleById } from '../query';
import { reachGap } from '../traffic';
import { PLAYER_ID, type GameState, type MissionState, type Unit, type Vec2 } from '../types';
import { isWalkable } from '../world';
import { apart } from '../world/deck';
import { freeSpot } from '../world/geometry';
import {
  type AiUnit, type Brain, act, attacked, bark, clearSighting, find, goTo, hold, knownThreats, num, reaction, remember, sees, setPoint, setTask,
} from './common';

// Réglages de structure, sans clé dans `src/data`.
/** Secondes sans tirer ni frapper avant d'être traité en homme désarmé. Moins que la sommation (2 s) : ranger son arme au cri suffit. */
const PEACE = 1.5;
/** Deux agents viennent au contact, les autres restent à cette distance. */
const HANDS = 2, STAND_OFF = 5;
/** Un compagnon armé aussi près de lui est une menace. */
const ESCORT = 12;
/** Pas reconnu, il est quand même dévisagé : part minimale de l'attention d'un policier. Plus forte dans un immeuble où l'on vient le chercher. */
const STRANGER = 0.25, SEARCHED = 0.7;
/** Ils le tiennent en joue d'aussi près, et le suivent s'il recule de plus que ce jeu. */
const GUNPOINT = 6, GUNPOINT_SLACK = 2;
/** Secondes pour se rendre ou ranger son arme. Repli tant que `police.mandateDelay` manque dans `ai.json`. */
const MANDATE_DELAY = (AI.police as { loseTrackAfter: number; mandateDelay?: number }).mandateDelay ?? 8;

export function surrendered(state: GameState): boolean {
  return state.player.memo.rendu === true;
}
/** Le personnage, debout ou à terre, pendant sa sortie. */
export function bossOfTeam(m: MissionState): Unit | null {
  if (!m.sortie?.player) return null;
  const u = m.units.find((o) => o.manId === PLAYER_ID);
  return u && (u.life === 'actif' || u.life === 'a_terre') ? u : null;
}
/** Son dernier tir ou son dernier coup. */
export const shotAt = (u: Unit): number => (typeof u.memo.shotAt === 'number' && u.memo.shotAt >= 0 ? u.memo.shotAt : -Infinity);

/** À terre, rendu, ou les mains vides et tranquille. Une voiture lancée est une arme. */
export function yielding(state: GameState, boss: Unit): boolean {
  if (boss.life === 'a_terre' || surrendered(state)) return true;
  if (boss.weapon.id !== 'poings' || state.time.now - shotAt(boss) < PEACE) return false;
  return !charging(state, boss);
}
function charging(state: GameState, boss: Unit): boolean {
  const car = vehicleById(state, boss.vehicleId);
  return !!car && Math.abs(car.speed) >= TRAFFIC.runOver.minSpeed;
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
  return Math.min(1, Math.max(isUpstairs(u.pos) && u.ai.memo.imm !== undefined ? SEARCHED : STRANGER, b.known / NPC.witness.recognizeAt));
}

export const isArresting = (u: AiUnit): boolean => u.ai.memo.arrete === true;
const isAgent = (u: AiUnit): boolean => u.faction === 'police' && u.enemy !== 'convoyeur' && u.ai.role !== 'convoyeur' && u.ai.mode !== 'fuite';

/** Un de ses hommes, armé, debout près de lui et sous les yeux de l'agent. S'il s'est rendu, ses hommes ne comptent plus ; après une sommation, seulement s'ils attaquent. */
function guardOf(b: Brain, u: AiUnit): Unit | null {
  if (!b.boss || surrendered(b.ctx.state) || (typeof u.ai.memo.joueFin === 'number' && u.ai.memo.defi !== true)) return null;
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
    if (!s || s.unitId !== b.boss?.id || (o !== u && o.ai.mode !== 'combat' && !isArresting(o))) continue;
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
  bark(b, u, 'police');
  seize(b, u);
  return true;
}
function seize(b: Brain, u: AiUnit): void {
  const { memo } = u.ai;
  memo.arrete = true;
  memo.alerteA = memo.repere = memo.tientA = memo.trajet = null;
  memo.prise = false;
  u.ai.mode = 'mefiant';
  u.ai.awareness = 100;
  u.ai.nextThinkTick = b.ctx.state.time.tick;
  setTask(u, null);
  for (const key of ['suite', 'fouille', 'but']) setPoint(u, key, null);
  if (u.order?.type !== 'descendre') hold(b, u);
}
function release(u: AiUnit): void {
  const { memo } = u.ai;
  memo.arrete = memo.prise = false;
  memo.tientA = memo.trajet = null;
  // La sommation n'était pas la sienne : il n'en garde rien.
  if (memo.renfort === true) memo.renfort = memo.mandat = memo.joueFin = memo.defi = null;
}
/** Un coup reçu pendant l'arrestation : fini de parler. */
export function betrayed(b: Brain, u: AiUnit, by: Unit): void {
  if (!isArresting(u)) return;
  release(u);
  u.ai.memo.trahiA = b.now;
  if (by.faction === 'equipe') remember(b, u, by);
}

/** Écart avec lui, ou avec sa voiture. Sans fin d'un étage à l'autre, ou de la rue à un étage. */
function gapTo(b: Brain, p: Vec2): number {
  if (apart(p, b.boss!.pos)) return Infinity;
  const car = vehicleById(b.ctx.state, b.boss!.vehicleId);
  return car ? reachGap(car, p) : distance(p, b.boss!.pos);
}

// --- Sommation sur mandat ------------------------------------------------------------------

/** L'agent vient le prendre pour un mandat, sans que la recherche compte : `scene.ts`, pendant une perquisition. */
export function serveWarrant(b: Brain, u: AiUnit, boss: Unit): void {
  u.faction = 'police';
  u.ai.role = 'police';
  u.ai.mode = 'mefiant';
  u.ai.awareness = 100;
  u.ai.nextThinkTick = b.ctx.state.time.tick;
  Object.assign(u.ai.memo, { arrete: true, mandat: true, prise: false, tientA: null, trajet: null });
  remember(b, u, boss);
}
/** Il vient de tirer ou de frapper, ou l'un des siens s'en est pris à un policier. */
function defied(b: Brain): boolean {
  if (b.now - shotAt(b.boss!) < AI.police.loseTrackAfter) return true;
  const side = (id: number | null) => find(b, id)?.faction;
  return b.ctx.lastEvents.some((e) => {
    if (e.type === 'shot') return e.faction === 'equipe' && side(e.targetId) === 'police';
    if (e.type === 'unit_hit') return side(e.unitId) === 'police' && side(e.attackerId) === 'equipe';
    return e.type === 'thrown' && side(e.unitId) === 'equipe';
  });
}
/** Lance la sommation dès qu'un agent le voit armé, et y met fin au premier coup. */
function stepSummons(b: Brain, police: AiUnit[]): void {
  // `crime` ne pose que `arrete` : `prise` n'existe pas encore, alors que `arrest` l'écrit toujours.
  for (const u of police) if (isArresting(u) && u.ai.memo.prise === undefined) Object.assign(u.ai.memo, { mandat: true, prise: false });
  const squad = police.filter((u) => u.ai.memo.mandat === true);
  if (!squad.length || !b.boss) return;
  if (defied(b)) {
    for (const u of squad) {
      u.ai.memo.joueFin = Math.min(num(u, 'joueFin', b.now), b.now);
      u.ai.memo.defi = true;
    }
    return;
  }
  if (!b.yields && charging(b.ctx.state, b.boss)) return;
  const { pos } = b.boss, here = squad.filter(isArresting);
  // Qui rejoint un collègue déjà au combat n'accorde pas un nouveau délai.
  let end = Math.min(...squad.map((u) => (isArresting(u) || u.ai.mode === 'combat' ? num(u, 'joueFin', Infinity) : Infinity)));
  if (end === Infinity) {
    if (b.yields) return;
    const lead = here.find((u) => distance(u.pos, pos) <= AI.sightRange && sees(b, u, pos));
    if (!lead) return;
    end = b.now + MANDATE_DELAY;
    bark(b, lead, 'police');
  }
  if (!b.yields) for (const u of here) if (typeof u.ai.memo.joueFin !== 'number') u.ai.memo.joueFin = end;
  if (b.now >= end || b.boss.life !== 'actif') return;
  // Tout policier qui allait se battre contre l'équipe se joint à la sommation. Aux prises avec un gang, il continue : `restrain` l'écarte du personnage.
  for (const u of police) {
    if (isArresting(u) || (u.ai.mode !== 'combat' && typeof u.ai.memo.alerteA !== 'number')) continue;
    const foes = knownThreats(b, u).map((s) => find(b, s.unitId)!);
    if (!foes.some((o) => o.faction === 'equipe') || foes.some((o) => o.faction !== 'equipe' && sees(b, u, o.pos))) continue;
    seize(b, u);
    Object.assign(u.ai.memo, { mandat: true, renfort: true, joueFin: end, defi: null });
  }
}
/** Une sommation court et il est encore armé : personne ne tire sur lui, ni sur ses hommes. */
function summoning(b: Brain): boolean {
  return !b.yields && b.units.some((u) => typeof u.ai.memo.joueFin === 'number' && patient(b, u));
}
/** Il lui laisse encore le temps. Avant de l'avoir vu, le délai n'a pas commencé. */
function patient(b: Brain, u: AiUnit): boolean {
  const { boss } = b;
  return isArresting(u) && u.ai.memo.mandat === true && boss !== null && boss.life === 'actif' && boss.weapon.id !== 'poings'
    && !charging(b.ctx.state, boss) && b.now < num(u, 'joueFin', Infinity);
}
/** En joue : l'ordre `tirer` le tourne vers lui, arme levée, et `restrain` retient le coup. */
function atGunpoint(b: Brain, u: AiUnit): void {
  const boss = b.boss!, gap = gapTo(b, u.pos), aiming = u.order?.type === 'tirer';
  if (gap > GUNPOINT + (aiming ? GUNPOINT_SLACK : 0)) act(b, u, { type: 'aller', to: { ...boss.pos }, run: gap > GUNPOINT * 2 });
  else if (WEAPONS[u.weapon.id].melee || !act(b, u, { type: 'tirer', targetId: boss.id })) hold(b, u);
}

/** À chaque pas, avant les décisions. `alert` : remet au combat celui dont le prisonnier ressort une arme. */
export function stepArrest(b: Brain, alert: (u: AiUnit, delay: number) => void): void {
  const { boss } = b;
  const police = b.units.filter(isAgent);
  stepSummons(b, police);
  if (!boss || !b.yields) {
    for (const u of police) {
      if (!isArresting(u) || patient(b, u)) continue;
      // Déjà sur lui quand il attaque : la riposte part sans temps de réaction.
      const ready = u.ai.memo.defi === true;
      release(u);
      if (boss && trackOf(b, u)) alert(u, ready ? 0 : reaction(u));
    }
    return;
  }
  const gaveUp = surrendered(b.ctx.state);
  for (const u of police) {
    if (isArresting(u)) {
      if (guardOf(b, u)) { release(u); arrest(b, u); alert(u, reaction(u)); }
      // Il vient d'obéir : on baisse l'arme et on va le prendre.
      else if (u.order?.type === 'tirer') { hold(b, u); u.ai.nextThinkTick = b.ctx.state.time.tick; }
      continue;
    }
    if (u.ai.mode !== 'combat' && typeof u.ai.memo.alerteA !== 'number') continue;
    // Il lève les mains : tous ceux qui se battaient contre l'équipe le voient.
    const team = gaveUp && find(b, u.ai.lastSeen?.unitId)?.faction === 'equipe';
    if (team && distance(u.pos, boss.pos) <= COMBAT.vision.range && !apart(u.pos, boss.pos)) remember(b, u, boss);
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
  const near = (p: Vec2, gap: number) => gap <= PLAYER.arrest.reach * 0.9 && gap >= COMBAT.move.separation / 2
    && !b.active.some((o) => o !== u && o !== b.boss && o.vehicleId === null && !apart(o.pos, p) && distance(o.pos, p) < COMBAT.move.separation);
  // À l'étage, la grille est celle de l'immeuble, de biais : pas les cases de la rue.
  if (isUpstairs(at)) return freeSpot(b.ctx.state, b.ctx.map, at, u.pos, (p) => near(p, distance(p, at)));
  const { state, map } = b.ctx, c = toCell(at), r = b.boss!.vehicleId === null ? 1 : 4;
  let best = at, score = Infinity;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const cell = { ...c, cx: c.cx + dx, cz: c.cz + dz }, p = cellCenter(cell);
      const gap = r > 1 ? gapTo(b, p) : distance(p, at);
      if (!isWalkable(state, map, cell) || !near(p, gap)) continue;
      const s = distance(p, u.pos) + gap;
      if (s < score) { best = p; score = s; }
    }
  }
  return best;
}

/** Une réflexion de l'agent, à pied. */
export function thinkArrest(b: Brain, u: AiUnit): void {
  const { boss } = b;
  if (!boss) { release(u); hold(b, u); return; }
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
  if (visible && !b.yields) {
    atGunpoint(b, u);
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
  // Pendant la sommation, l'arme reste levée et le coup ne part pas.
  if (boss && !b.yields) for (const u of b.units) if (u.order?.type === 'tirer' && patient(b, u)) u.cooldown = Math.max(u.cooldown, b.ctx.dt * 2);
  const summoned = boss !== null && summoning(b);
  if (!boss || (!b.yields && !summoned)) return;
  for (const u of b.units) if (standsDown(b, u)) letGo(b, u);
  for (const u of b.units) {
    if (u.faction !== 'police' || (summoned && patient(b, u))) continue;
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
      if (p && isActive(p) && !(summoned && p.faction === 'equipe') && sees(b, u, p.pos) && (!prey || distance(p.pos, u.pos) < distance(prey.pos, u.pos))) prey = p;
    }
    if (prey && o?.type !== 'conduire' && act(b, u, { type: 'tirer', targetId: prey.id })) continue;
    if (aimed) hold(b, u);
    // Le conducteur garde sa cible : il ne tire pas. Un passager ne peut pas en changer, il baisse son arme.
    if ((!prey || o?.type !== 'conduire') && u.ai.mode === 'combat' && !arrest(b, u)) u.ai.mode = 'mefiant';
  }
}
