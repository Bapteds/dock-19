/**
 * La prison : une peine qui court, des séances qu'on joue ou non. Jouée, c'est une sortie dans `sortie.civic` ; sinon la planque, où
 * l'on gère. Le temps est celui de la partie : la peine finit toute seule, quoi que fasse le joueur.
 *
 * `prison.memo` : `accelere`, la peine passe en accéléré ; `evasion`, demandée par une commande et tirée au pas suivant ; `reposA`, pas de
 * séance avant ; `<acte>` ou `<acte>_<détenu>`, prochaine fois possible. Bagarres : voir `yard.ts`. `justice.memo.reste` : dû par un évadé.
 */
import { ENEMIES, GANGS, JUSTICE, MEN, PLAYER } from '../../data';
import { createRecruit, maxMen, xpForNextLevel } from '../economy';
import { changeLoyalty, gainXp, hire } from '../economy/men';
import { breakFree, setSentence } from '../player/arrest';
import { playerUnit } from '../player/move';
import { disarm, rearm } from '../player/weapons';
import { V4_OPEN, civicOf, clamp, distance, inRect, isActive, newId, noCost } from '../query';
import {
  SKILL_IDS,
  type CivicRoomId, type EntityId, type GameState, type GangId, type Inmate, type Interaction, type JusticeCommand, type Man, type PrisonActId,
  type PrisonState, type RejectReason, type SimContext, type Unit, type Vec2,
} from '../types';
import { addHeat, civicLayout, enterCivic, getMap, leaveCivic, lineOfSight } from '../world';
import { castOf, clearCast, placeCast, spotsOf, type Spot } from './cast';
import { inmateUnit, isBrawling, num, shiftRelation, shiftRespect, startBrawl, stepYard } from './yard';

export type PrisonCommand = Extract<JusticeCommand, { type: 'enter_prison' | 'leave_prison' | 'prison_act' | 'serve_time' }>;

const P = JUSTICE.prison;
const REACH = PLAYER.interactDistance;
/** Actes qui s'adressent à quelqu'un. */
const SOCIAL: ReadonlySet<PrisonActId> = new Set<PrisonActId>(['parler', 'aider', 'defier', 'recruter']);

// ---------------------------------------------------------------------------
// Lire
// ---------------------------------------------------------------------------

/**
 * Secondes de jeu à passer en accéléré, 0 hors de `serve_time`. Pure. Pour `sim` : tant qu'elle est positive, `update` joue
 * `JUSTICE.prison.serve.steps` pas ordinaires au lieu du temps réel. Elle retombe à 0 dès qu'il sort ou reprend une séance.
 */
export function serveTimeLeft(state: GameState): number {
  const { player, justice, time } = state;
  return V4_OPEN && justice.prison?.memo.accelere === true && player.status.kind === 'prison' ? Math.max(0, player.status.until - time.now) : 0;
}
/** Alliés parmi les détenus. Pure, pour l'interface aussi. */
export const alliesOf = ({ inmates }: PrisonState): Inmate[] => inmates.filter((i) => i.relation >= P.allyAt);
/** Chance qu'une évasion réussisse maintenant, 0 tant qu'elle n'est pas prête. Pure, pour l'interface. */
export function escapeChance({ escape }: PrisonState): number {
  return escape < P.escapeAt ? 0 : clamp(P.escape.chance + P.escape.perPoint * escape, 0, 1);
}
/** Ce qu'un évadé devait encore purger, 0 sinon. */
export function owedTime(state: GameState): number {
  return state.justice.fugitiveUntil > 0 ? Number(state.justice.memo.reste ?? 0) : 0;
}
export function clearFugitive({ justice }: GameState): void {
  justice.fugitiveUntil = 0;
  delete justice.memo.reste;
}

const cooldownKey = (act: PrisonActId, inmateId: EntityId | null): string => (SOCIAL.has(act) && inmateId !== null ? `${act}_${inmateId}` : act);

/** Il est dans une de ces pièces, ou devant une de ces places. Un plan qui n'en a pas ne bloque rien. */
function isAt(unit: Unit, room: CivicRoomId | null, use: Spot['use'] | null): boolean {
  const rooms = civicLayout('prison').rooms.filter((r) => r.room === room), spots = use ? spotsOf('prison', use) : [];
  if (!rooms.length && !spots.length) return true;
  return rooms.some((r) => inRect(unit.pos, r.rect)) || spots.some(({ spot }) => distance(spot.pos, unit.pos) <= REACH);
}

function checkAct(state: GameState, prison: PrisonState, act: PrisonActId, inmateId: EntityId | null): RejectReason | null {
  const unit = playerUnit(state), { now } = state.time;
  if (!prison.playing || civicOf(state) !== 'prison' || !unit) return 'mauvaise_phase';
  if (!isActive(unit)) return 'personnage_indisponible';
  if (!P.acts[act]) return 'introuvable';
  if (isBrawling(prison) || prison.memo.evasion === true) return 'pas_au_calme';
  if (SOCIAL.has(act)) {
    const inmate = prison.inmates.find((i) => i.id === inmateId), them = inmate && inmateUnit(state, inmate.id);
    if (!inmate || !them) return 'introuvable';
    if (distance(them.pos, unit.pos) > REACH) return 'hors_de_portee';
    if (act === 'recruter') {
      if (!inmate.recruit) return 'inutile';
      if (inmate.relation < P.recruitAt) return 'relation_insuffisante';
      if (prison.respect < P.recruitRespect) return 'respect_insuffisant';
      return state.men.length < maxMen(state) ? null : 'dortoir_plein';
    }
    if (act !== 'defier' && inmate.relation >= 100) return 'inutile';
  } else if (act === 'travailler') {
    if (!isAt(unit, 'atelier_prison', null)) return 'hors_de_portee';
  } else if (act === 'telephoner') {
    if (!isAt(unit, null, 'telephone')) return 'hors_de_portee';
    if (now < prison.phoneAt) return 'deja_fait';
  } else if (act === 'preparer_evasion') {
    if (prison.escape >= 100) return 'inutile';
    if (!isAt(unit, 'cellules', null)) return 'hors_de_portee';
    if (castOf(state, 'gardien').some((g) => distance(g.pos, unit.pos) <= P.watchRange && lineOfSight(state, getMap(), g.pos, unit.pos))) return 'en_vue';
  } else if (act === 's_evader') {
    if (prison.escape < P.escapeAt) return 'conditions_non_remplies';
    return isAt(unit, null, 'sortie') ? null : 'hors_de_portee';
  }
  return now < num(prison.memo, cooldownKey(act, inmateId)) ? 'deja_fait' : null;
}

export function checkPrison(state: GameState, command: PrisonCommand): RejectReason | null {
  const { prison } = state.justice;
  if (!prison || state.player.status.kind !== 'prison') return 'inutile';
  switch (command.type) {
    case 'enter_prison':
      if (prison.playing) return 'deja_fait';
      if (state.mission) return 'mauvaise_phase';
      return state.time.now < num(prison.memo, 'reposA') ? 'pas_encore_disponible' : null;
    case 'leave_prison':
      return prison.playing ? null : 'inutile';
    case 'serve_time':
      return prison.memo.accelere === true ? 'deja_fait' : null;
    case 'prison_act':
      return checkAct(state, prison, command.act, command.inmateId);
  }
}

// ---------------------------------------------------------------------------
// Entrer, sortir
// ---------------------------------------------------------------------------

function newInmate(ctx: SimContext, known: readonly Inmate[]): Inmate {
  const { state, rng } = ctx, [low, high] = P.startRelation;
  const names = known.map((i) => i.name), pick = () => `${rng.pick(MEN.firstNames)} ${rng.pick(MEN.lastNames)}`;
  let name = pick();
  for (let i = 0; i < 10 && names.includes(name); i++) name = pick();
  return {
    id: newId(state), name, model: rng.pick(ENEMIES.detenu.models), gang: rng.chance(P.gangShare) ? rng.pick(Object.keys(GANGS) as GangId[]) : null,
    relation: rng.int(low, high), recruit: null,
  };
}
/** Un homme rare : aucune compétence de métier sous `rareSkill`. Il arrive les mains vides. */
function rareMan(ctx: SimContext): Man {
  const { man } = createRecruit(ctx), quiet: SimContext = { ...ctx, emit: () => {} };
  man.equipment = { arme: null, protection: null, accessoire: null };
  for (const skill of SKILL_IDS) {
    if (skill === 'effraction') continue;
    const level = ctx.rng.int(P.rareSkill[0], P.rareSkill[1]);
    // Par l'expérience : le salaire suit. Un trait peut la freiner, d'où les essais.
    for (let i = 0; i < 100 && man.skills[skill].level < level; i++) gainXp(quiet, man, skill, xpForNextLevel(man.skills[skill].level) - man.skills[skill].xp);
  }
  return man;
}
function openPrison(ctx: SimContext, until: number): void {
  const inmates: Inmate[] = [];
  for (let i = 0; i < P.inmates; i++) inmates.push(newInmate(ctx, inmates));
  const star = ctx.rng.pick(inmates);
  star.recruit = rareMan(ctx);
  star.name = star.recruit.name;
  ctx.state.justice.prison = {
    since: ctx.state.time.now, until, playing: false, respect: 0, inmates, escape: 0, phoneAt: 0,
    memo: { rancuneA: ctx.state.time.now + P.brawl.grudgeEvery },
  };
  ctx.emit({ type: 'prison_changed', what: 'entree' });
}

function startSession(ctx: SimContext, prison: PrisonState): RejectReason | null {
  if (!enterCivic(ctx, 'prison')) return 'pas_encore_disponible';
  const { state } = ctx, unit = playerUnit(state);
  prison.playing = true;
  delete prison.memo.accelere;
  delete prison.memo.bagarre;
  delete prison.memo.bagarreA;
  if (unit) disarm(unit);
  const cells = spotsOf('prison', 'detenu', 'lit'), posts = spotsOf('prison', 'garde');
  // Les places communes d'abord, dans le désordre ; les lits ensuite.
  const order = [...ctx.rng.shuffle(cells.filter(({ spot }) => spot.use === 'detenu')), ...ctx.rng.shuffle(cells.filter(({ spot }) => spot.use === 'lit'))];
  prison.inmates.forEach((inmate, i) => {
    const u = order[i] && placeCast(ctx, 'prison', 'detenu', 'detenu', order[i].index);
    if (!u) return;
    u.name = inmate.name;
    u.model = inmate.model;
    u.ai!.memo.detenu = inmate.id;
  });
  for (const { index } of posts.slice(0, P.guards)) placeCast(ctx, 'prison', 'gardien', 'gardien', index);
  ctx.emit({ type: 'prison_changed', what: 'seance' });
  return null;
}

/** Fin de séance. `free` : il sort par la porte, et reprend ses armes. */
function endSession(ctx: SimContext, prison: PrisonState, free: boolean, rest = 0): void {
  const { state } = ctx, { now } = state.time;
  if (!prison.playing) return;
  prison.playing = false;
  delete prison.memo.bagarre;
  delete prison.memo.bagarreA;
  delete prison.memo.evasion;
  if (rest) prison.memo.reposA = now + rest;
  // Un détenu mort pendant la séance ne revient pas : un nouveau prend sa cellule.
  for (const u of state.mission?.units ?? []) {
    const i = u.life === 'mort' ? prison.inmates.findIndex((inmate) => inmate.id === u.ai?.memo.detenu) : -1;
    if (i >= 0) prison.inmates[i] = newInmate(ctx, prison.inmates);
  }
  ctx.emit({ type: 'prison_changed', what: 'fin_seance' });
  if (civicOf(state) !== 'prison') return;
  clearCast(state);
  leaveCivic(ctx, free);
  const unit = free ? playerUnit(state) : null;
  if (unit) rearm(ctx, unit);
}

/** Jamais plus long qu'une peine entière à partir de maintenant : on en sort toujours. */
function extend(state: GameState, prison: PrisonState, by: number): void {
  const { now } = state.time;
  prison.until = clamp(prison.until + by, now, Math.max(prison.until, now + JUSTICE.sentence.max));
  setSentence(state, prison.until);
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

export function applyPrison(ctx: SimContext, command: PrisonCommand): RejectReason | null {
  const { state } = ctx, prison = state.justice.prison!;
  switch (command.type) {
    case 'enter_prison':
      return startSession(ctx, prison);
    case 'leave_prison':
      endSession(ctx, prison, false);
      return null;
    case 'serve_time':
      endSession(ctx, prison, false);
      prison.memo.accelere = true;
      return null;
    case 'prison_act':
      act(ctx, prison, command.act, command.inmateId);
      return null;
  }
}

function act(ctx: SimContext, prison: PrisonState, id: PrisonActId, inmateId: EntityId | null): void {
  const { state, rng } = ctx, { now } = state.time, { relation, respect, escape } = P.acts[id];
  const inmate = SOCIAL.has(id) ? prison.inmates.find((i) => i.id === inmateId) ?? null : null;
  prison.memo[cooldownKey(id, inmateId)] = now + (id === 'aider' ? P.helpCooldown : id === 'preparer_evasion' ? P.prepareCooldown : P.actCooldown);
  let success = true;
  switch (id) {
    case 'defier': {
      const { base, perSkill, perRespect, max } = P.stare, skill = state.player.man.skills.corps_a_corps.level;
      success = rng.chance(Math.min(max, base + perSkill * skill + perRespect * prison.respect));
      if (success) shiftRespect(prison, respect);
      shiftRelation(inmate!, relation);
      // Il ne baisse pas les yeux : ça se règle aux poings.
      if (!success) startBrawl(ctx, prison, inmate!.id);
      break;
    }
    case 'recruter': {
      const man = inmate!.recruit!;
      inmate!.recruit = null;
      hire(ctx, { man, cost: noCost(), gear: [] });
      break;
    }
    case 'travailler':
      shiftRespect(prison, respect);
      extend(state, prison, -P.workOff);
      break;
    case 'telephoner':
      prison.phoneAt = now + P.phoneEvery;
      // Entendre sa voix rassure l'équipe. L'envoyer en mission se fait par `send_team`.
      for (const man of state.men) changeLoyalty(ctx, man, P.phoneLoyalty);
      break;
    case 'preparer_evasion':
      success = !rng.chance(P.searchRisk);
      prison.escape = clamp(prison.escape + (success ? escape + P.escapePerAlly * alliesOf(prison).length : -P.searchLoss), 0, 100);
      break;
    case 's_evader':
      // Tirée au pas suivant : `world` et `economy` doivent voir ce qui en sort.
      prison.memo.evasion = true;
      return;
    default:
      shiftRelation(inmate!, relation);
      shiftRespect(prison, respect);
  }
  ctx.emit({ type: 'prison_acted', act: id, inmateId: inmate?.id ?? null, success });
}

// ---------------------------------------------------------------------------
// Un pas
// ---------------------------------------------------------------------------

export function stepPrison(ctx: SimContext): void {
  const { state } = ctx, { justice, player } = state;
  stepFugitive(ctx);
  const { status } = player;
  // Toute peine ouvre la prison, celle de la V3 aussi.
  if (status.kind === 'prison' && !justice.prison) openPrison(ctx, status.until);
  const { prison } = justice;
  if (!prison) return;
  const { mission } = state, me = playerUnit(state);
  const inside = prison.playing && civicOf(state) === 'prison' && !mission!.outcome;
  if (status.kind !== 'prison') {
    // La peine est finie : par la porte s'il tient debout.
    endSession(ctx, prison, inside && !!me && isActive(me));
    justice.prison = null;
    ctx.emit({ type: 'prison_changed', what: 'sortie' });
    return;
  }
  if (!prison.playing) return;
  // À terre : l'infirmerie, jamais l'hôpital. `world` a pu déjà finir la sortie.
  if (!me || !isActive(me)) {
    shiftRespect(prison, -P.brawl.loseRespect);
    endSession(ctx, prison, false, P.infirmary);
    return;
  }
  if (!inside) { endSession(ctx, prison, false); return; }
  if (prison.memo.evasion === true) { escapeNow(ctx, prison); return; }
  if (stepYard(ctx, prison, me) === 'isolement') {
    extend(state, prison, P.isolation.addedTime);
    endSession(ctx, prison, false, P.isolation.rest);
  }
}

function escapeNow(ctx: SimContext, prison: PrisonState): void {
  const { state } = ctx, { justice, time } = state, won = ctx.rng.chance(escapeChance(prison));
  delete prison.memo.evasion;
  ctx.emit({ type: 'prison_acted', act: 's_evader', inmateId: null, success: won });
  if (!won) {
    prison.escape = 0;
    extend(state, prison, P.escape.addedTime);
    ctx.emit({ type: 'prison_changed', what: 'evasion_ratee' });
    endSession(ctx, prison, false, P.isolation.rest);
    return;
  }
  justice.fugitiveUntil = time.now + P.escape.fugitive;
  justice.memo.reste = Math.round(Math.max(0, prison.until - time.now));
  breakFree(state);
  endSession(ctx, prison, true);
  justice.prison = null;
  // `world/police.ts` y lit la recherche (`escape.heat`).
  ctx.emit({ type: 'prison_changed', what: 'evasion' });
}

/** Évadé : sa photo circule, la recherche ne retombe jamais tout à fait. */
function stepFugitive(ctx: SimContext): void {
  const { state } = ctx, { justice, player, police, time } = state, { minHeat, heatEvery } = P.escape;
  if (justice.fugitiveUntil <= 0) return;
  if (time.now >= justice.fugitiveUntil || player.status.kind === 'prison') { clearFugitive(state); return; }
  const last = Number(justice.memo.rappelA ?? 0);
  if (time.now < last || player.status.kind !== 'libre') return;
  justice.memo.rappelA = time.now + heatEvery;
  if (police.heat < minHeat) addHeat(ctx, minHeat - police.heat, 'evasion');
}

// ---------------------------------------------------------------------------
// Touche E
// ---------------------------------------------------------------------------

export function prisonInteractions(state: GameState): Interaction[] {
  const { prison } = state.justice, me = playerUnit(state), found: Interaction[] = [];
  if (!prison?.playing || civicOf(state) !== 'prison' || !me || !isActive(me)) return found;
  const add = (id: string, label: string, pos: Vec2, command: PrisonCommand) =>
    found.push({ id: `prison:${id}`, label, pos: { ...pos }, command, reason: checkPrison(state, command) });
  const offer = (what: PrisonActId, label: string, pos: Vec2, inmateId: EntityId | null = null) =>
    add(inmateId === null ? what : `${what}:${inmateId}`, label, pos, { type: 'prison_act', act: what, inmateId });

  // Une seule personne à la fois : la plus proche.
  const near = castOf(state, 'detenu').filter((u) => distance(u.pos, me.pos) <= REACH).sort((a, b) => distance(a.pos, me.pos) - distance(b.pos, me.pos))[0];
  const inmate = near && prison.inmates.find((i) => i.id === near.ai!.memo.detenu);
  if (near && inmate) {
    if (inmate.recruit && inmate.relation >= P.allyAt) offer('recruter', `Recruter ${inmate.name}`, near.pos, inmate.id);
    offer('parler', `Parler à ${inmate.name}`, near.pos, inmate.id);
    offer('aider', `Rendre service à ${inmate.name}`, near.pos, inmate.id);
    offer('defier', `Tenir tête à ${inmate.name}`, near.pos, inmate.id);
  }
  const place = (what: PrisonActId, label: string, room: CivicRoomId | null, use: Spot['use'] | null) => {
    if (!isAt(me, room, use)) return;
    const spot = use && spotsOf('prison', use).find(({ spot: s }) => distance(s.pos, me.pos) <= REACH);
    offer(what, label, spot ? spot.spot.pos : me.pos);
  };
  place('telephoner', P.acts.telephoner.name, null, 'telephone');
  place('travailler', P.acts.travailler.name, 'atelier_prison', null);
  place('preparer_evasion', P.acts.preparer_evasion.name, 'cellules', null);
  if (prison.escape >= P.escapeAt) place('s_evader', P.acts.s_evader.name, null, 'sortie');
  const bed = spotsOf('prison', 'lit').find(({ spot }) => distance(spot.pos, me.pos) <= REACH);
  if (bed) add('fin', 'Finir la séance', bed.spot.pos, { type: 'leave_prison' });
  return found;
}
