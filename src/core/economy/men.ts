/** Hommes : génération, statistiques, expérience, loyauté, blessures, paies, départs. */
import { CROWD, ENEMIES, HIDEOUT, MEN, PLAYER, TRAITS, WEAPONS } from '../../data';
import { extraBeds, lodgingLoyalty } from '../property';
import { civicOf, clamp, isAway, itemById, manById, newId, noCost } from '../query';
import {
  PLAYER_ID, SKILL_IDS, STAT_MOD_IDS, TRAIT_IDS,
  type BodyPart, type EnemyId, type EntityId, type EventOf, type GameState, type Injury, type Item, type Man,
  type Recruit, type SimContext, type SkillId, type StatModId, type StatMods, type TraitBehavior, type TraitId,
  type UniqueId, type UnitStats, type WeaponId,
} from '../types';
import { payFrom } from './finance';
import { addItem, baseMods, countWeapons, createItem, isWeapon, rarityRank } from './items';
import { harden, hardPrice, legacyBonus } from './legacy';

// --- Lectures ------------------------------------------------------------------

export function maxMen(state: GameState): number {
  return Math.min(MEN.maxMen, HIDEOUT.rooms.dortoir.maxMenByLevel[state.rooms.dortoir.level]) + extraBeds(state);
}
export function isManAvailable(state: GameState, manId: EntityId): boolean {
  const man = manById(state, manId);
  // Le personnage n'est pas un homme qu'on envoie : `player.status` dit s'il peut sortir.
  return man !== null && man.id !== PLAYER_ID && man.injury?.severity !== 'grave' && !isAway(state, manId);
}
export function xpForNextLevel(level: number): number {
  return Math.round(MEN.xpBase * MEN.xpGrowth ** (level - 1));
}

function zeroMods(): Record<StatModId, number> {
  return Object.fromEntries(STAT_MOD_IDS.map((id) => [id, 0])) as Record<StatModId, number>;
}
function addMods(total: Record<StatModId, number>, mods: StatMods): void {
  for (const id of STAT_MOD_IDS) total[id] += mods[id] ?? 0;
}
function sumMods(traits: readonly TraitId[], items: readonly Item[]): Record<StatModId, number> {
  const total = zeroMods();
  for (const trait of traits) addMods(total, TRAITS[trait].mods);
  for (const item of items) {
    addMods(total, baseMods(item.base));
    for (const bonus of item.bonuses) total[bonus.id] += bonus.value;
  }
  return total;
}
function equippedItems(state: GameState, man: Man): Item[] {
  // Au tribunal et en prison, le personnage n'a rien sur lui.
  if (man.id === PLAYER_ID && civicOf(state)) return [];
  return Object.values(man.equipment)
    .map((id) => itemById(state, id))
    .filter((item): item is Item => item !== null);
}

function buildStats(
  skills: Record<SkillId, number>, hp: number, speed: number, mods: Record<StatModId, number>,
  uniques: UniqueId[], behaviors: TraitBehavior[],
): UnitStats {
  return {
    skills: Object.fromEntries(
      SKILL_IDS.map((id) => [id, clamp(skills[id] + mods[id], 1, MEN.skillMax)]),
    ) as Record<SkillId, number>,
    maxHp: Math.max(1, hp + mods.pv),
    // `speed` contient déjà le modificateur `vitesse`.
    speed: speed * (1 + mods.vitesse),
    mods, uniques, behaviors,
  };
}

/** Accepte aussi un candidat au recrutement, pour sa fiche. */
export function manStats(state: GameState, manId: EntityId): UnitStats {
  let man = manById(state, manId);
  let items = man ? equippedItems(state, man) : [];
  if (!man) {
    const recruit = state.recruits.find((r) => r.man.id === manId);
    if (!recruit) throw new Error(`manStats : homme ${manId} introuvable`);
    man = recruit.man;
    items = recruit.gear;
  }
  const levels = Object.fromEntries(SKILL_IDS.map((id) => [id, man.skills[id].level])) as Record<SkillId, number>;
  if (man.id === PLAYER_ID) levels.effraction += legacyBonus(state, 'effraction');
  return buildStats(
    levels, MEN.baseHp, MEN.baseSpeed, sumMods(man.traits, items),
    [...new Set(items.flatMap((item) => (item.unique ? [item.unique] : [])))],
    [...new Set(man.traits.flatMap((trait) => TRAITS[trait].behaviors))],
  );
}
/** `state` : la ville où il se bat, plus dure après un prestige. Les civils n'en changent pas. */
export function enemyStats(enemy: EnemyId, state?: GameState): UnitStats {
  const data = ENEMIES[enemy];
  const mods = zeroMods();
  mods.armure = data.armor;
  const stats = buildStats(data.skills, data.hp, data.speed, mods, [], []);
  return state && data.faction !== 'civil' ? harden(state, stats, MEN.skillMax) : stats;
}

// --- Génération ------------------------------------------------------------------

/** `effraction` ne se paie pas et ne se tire pas au sort : elle s'apprend, en partant de 1. */
const PAID_SKILLS = SKILL_IDS.filter((id) => id !== 'effraction');
function skillTotal(man: Man): number {
  return PAID_SKILLS.reduce((sum, id) => sum + man.skills[id].level, 0);
}
function salaryOf(man: Man): number {
  const base = MEN.salaryBase + MEN.salaryPerSkillPoint * skillTotal(man);
  return Math.max(0, Math.round(base * (1 + sumMods(man.traits, []).salaire)));
}

function rollTraits(ctx: SimContext): [TraitId, TraitId] {
  const draw = (ids: readonly TraitId[]) => ctx.rng.weighted(
    Object.fromEntries(ids.map((id) => [id, TRAITS[id].weight])) as Record<TraitId, number>,
  );
  const flawed = draw(TRAIT_IDS.filter((id) => TRAITS[id].drawback));
  return [flawed, draw(TRAIT_IDS.filter((id) => id !== flawed))];
}

/** Un élément pas encore utilisé si possible. */
function pickFresh(ctx: SimContext, list: readonly string[], used: readonly string[]): string {
  const fresh = list.filter((entry) => !used.includes(entry));
  return ctx.rng.pick(fresh.length ? fresh : list);
}

function createMan(ctx: SimContext, skillRange: [number, number]): Man {
  const { state, rng } = ctx;
  const known = [...state.men, ...state.recruits.map((r) => r.man)];
  const firstName = pickFresh(ctx, MEN.firstNames, known.map((m) => m.name.split(' ')[0]));
  const lastName = pickFresh(ctx, MEN.lastNames, known.map((m) => m.name.split(' ').slice(1).join(' ')));
  // Le modèle le moins vu, pour distinguer les hommes à l'écran.
  const uses = MEN.models.map((model) => state.men.filter((m) => m.model === model).length);
  const man: Man = {
    id: newId(state),
    name: `${firstName} ${lastName}`,
    nickname: pickFresh(ctx, MEN.nicknames, known.map((m) => m.nickname)),
    model: rng.pick(MEN.models.filter((_, i) => uses[i] === Math.min(...uses))),
    skills: Object.fromEntries(SKILL_IDS.map((id) => [
      id, { level: id === 'effraction' ? 1 : rng.int(skillRange[0], skillRange[1]), xp: 0 },
    ])) as Man['skills'],
    traits: rollTraits(ctx),
    loyalty: clamp(rng.int(MEN.loyalty.start[0], MEN.loyalty.start[1]) + legacyBonus(state, 'loyaute'), 0, 100),
    salary: 0,
    equipment: { arme: null, protection: null, accessoire: null },
    injury: null, missions: 0, kills: 0, hiredAt: state.time.now,
  };
  man.salary = salaryOf(man);
  return man;
}

export function createStartingMen(ctx: SimContext): void {
  for (let i = 0; i < MEN.startCount; i++) {
    const man = createMan(ctx, MEN.startSkill);
    const weapon = MEN.startGear[i];
    if (weapon) {
      const item = createItem(ctx, weapon, 'commun');
      ctx.state.items[item.id] = item;
      man.equipment.arme = item.id;
    }
    ctx.state.men.push(man);
  }
}

/** Un candidat, pas encore dans `state.recruits`. */
export function createRecruit(ctx: SimContext): Recruit {
  const { rng } = ctx;
  const data = MEN.recruits;
  const man = createMan(ctx, MEN.recruitSkill);
  const gear: Item[] = [];
  if (rng.chance(data.gearChance)) {
    const item = createItem(ctx, rng.weighted(data.gearWeights as Record<WeaponId, number>), 'commun');
    gear.push(item);
    man.equipment[item.slot] = item.id;
  }
  const cost = { ...noCost(), money: Math.round(data.costBase + data.costPerSkillPoint * skillTotal(man)) };
  return { man, cost: hardPrice(ctx.state, cost), gear };
}
export function refreshRecruits(ctx: SimContext): void {
  const { state } = ctx;
  const data = MEN.recruits;
  // Un homme secouru, donc gratuit, attend qu'on ait un lit.
  state.recruits = state.recruits.filter((r) => r.cost.money === 0);
  const waiting = state.recruits.length;
  for (let i = 0; i < data.count; i++) state.recruits.push(createRecruit(ctx));
  // Quartier qui respecte le clan : un volontaire, un seul à la fois.
  if (!waiting && Object.values(state.districts).some((d) => d.reputation >= CROWD.effects.volunteerAt)) {
    state.recruits[0].cost = noCost();
  }
  state.nextRecruitRefreshAt = state.time.now + data.refreshInterval;
}

function join(ctx: SimContext, man: Man): void {
  man.hiredAt = ctx.state.time.now;
  ctx.state.men.push(man);
  ctx.state.stats.hommes_recrutes++;
  ctx.emit({ type: 'man_recruited', manId: man.id, name: man.name });
}

export function hire(ctx: SimContext, recruit: Recruit): void {
  const { state } = ctx;
  state.recruits = state.recruits.filter((r) => r !== recruit);
  for (const item of recruit.gear) addItem(ctx, item);
  join(ctx, recruit.man);
}

// --- Progression -----------------------------------------------------------------

/** Rend l'expérience réellement gagnée et les niveaux passés. */
export function gainXp(ctx: SimContext, man: Man, skill: SkillId, amount: number): { xp: number; levels: number } {
  const state = man.skills[skill];
  if (amount <= 0 || state.level >= MEN.skillMax) return { xp: 0, levels: 0 };
  const xp = amount * (1 + sumMods(man.traits, equippedItems(ctx.state, man)).xp);
  let levels = 0;
  state.xp += xp;
  while (state.level < MEN.skillMax && state.xp >= xpForNextLevel(state.level)) {
    state.xp -= xpForNextLevel(state.level);
    state.level++;
    levels++;
    ctx.emit({ type: 'skill_up', manId: man.id, skill, level: state.level });
  }
  if (state.level >= MEN.skillMax) state.xp = 0;
  if (levels) man.salary = salaryOf(man);
  return { xp, levels };
}

/** Rend la variation réelle, après traits et bornes. */
export function changeLoyalty(ctx: SimContext, man: Man, delta: number): number {
  const mods = sumMods(man.traits, equippedItems(ctx.state, man));
  const before = man.loyalty;
  const factor = 1 + (delta > 0 ? mods.loyaute_gain : mods.loyaute_perte);
  man.loyalty = clamp(before + delta * Math.max(0, factor), 0, 100);
  const { leaveThreshold } = MEN.loyalty;
  if (before >= leaveThreshold && man.loyalty < leaveThreshold) {
    ctx.emit({ type: 'loyalty_low', manId: man.id, name: man.name, loyalty: man.loyalty });
  }
  return man.loyalty - before;
}

/** Le patron en prison : l'équipe doute. Une fois par jour, être bien logé la rassure. */
export function stepMood(ctx: SimContext, newDay: boolean): void {
  const { state } = ctx;
  const jailed = ctx.events.some((e) => e.type === 'player_status' && e.status === 'prison');
  const change = (newDay ? lodgingLoyalty(state) : 0) - (jailed ? PLAYER.arrest.loyaltyLost : 0);
  if (change) for (const man of state.men) changeLoyalty(ctx, man, change);
}

// --- Blessures ---------------------------------------------------------------------

function injuryMult(level: number): number {
  return HIDEOUT.rooms.infirmerie.injuryTimeMultByLevel[level];
}
/** Convalescence entière, infirmerie comprise, en secondes. */
export function fullRecovery(state: GameState, severity: Injury['severity']): number {
  return (severity === 'grave' ? MEN.injury.graveDuration : MEN.injury.legereDuration) * injuryMult(state.rooms.infirmerie.level);
}
export function injure(state: GameState, man: Man, severity: Injury['severity'], part: BodyPart): void {
  const healsAt = state.time.now + fullRecovery(state, severity);
  man.injury = { severity, part, healsAt: Math.max(healsAt, man.injury?.healsAt ?? 0) };
}
/** Une infirmerie améliorée raccourcit aussi les convalescences en cours. */
export function speedUpHealing(state: GameState, fromLevel: number, toLevel: number): void {
  const ratio = injuryMult(toLevel) / injuryMult(fromLevel);
  const { now } = state.time;
  for (const { injury } of state.men) {
    if (injury && injury.healsAt > now) injury.healsAt = now + (injury.healsAt - now) * ratio;
  }
}
export function stepHealing(ctx: SimContext): void {
  for (const man of ctx.state.men) {
    if (!man.injury || man.injury.healsAt > ctx.state.time.now) continue;
    man.injury = null;
    ctx.emit({ type: 'man_recovered', manId: man.id, name: man.name });
  }
}

// --- Départs et paies ----------------------------------------------------------------

/** Retire un homme. Seul un déserteur emporte un objet, son arme ; le reste retourne au stock. */
export function removeMan(ctx: SimContext, man: Man, cause: EventOf<'man_left'>['cause']): void {
  const { state } = ctx;
  let itemLost: Item | null = null;
  if (cause === 'deloyal') {
    itemLost = itemById(state, man.equipment.arme);
    if (itemLost) delete state.items[itemLost.id];
  }
  if (cause !== 'renvoye') state.stats.hommes_perdus++;
  state.men = state.men.filter((m) => m !== man);
  ctx.emit({ type: 'man_left', manId: man.id, name: man.name, cause, itemLost });
}

export function stepPayday(ctx: SimContext): void {
  const { state, rng } = ctx;
  if (state.time.now < state.nextPaydayAt) return;
  state.nextPaydayAt += MEN.paydayInterval;
  // Une sortie peut durer plusieurs paies : un mort, encore dans la liste jusqu'au bilan, n'est plus payé.
  const fallen = new Set(state.mission?.sortie
    ? state.mission.units.filter((u) => u.life === 'mort').map((u) => u.manId) : []);
  const staff = state.men.filter((man) => !fallen.has(man.id));
  if (!staff.length) return;
  const amount = staff.reduce((sum, man) => sum + man.salary, 0);
  const paid = payFrom(ctx, { ...noCost(), money: amount }, 'libre', 'salaires');
  ctx.emit({ type: 'payday', amount, paid });

  const comfort = HIDEOUT.rooms.dortoir.loyaltyPerPaydayByLevel[state.rooms.dortoir.level];
  const deployed = new Set(state.mission?.units.map((u) => u.manId));
  for (const man of staff) {
    changeLoyalty(ctx, man, (paid ? MEN.loyalty.paid : MEN.loyalty.unpaid) + comfort);
    const mayLeave = man.loyalty < MEN.loyalty.leaveThreshold && !deployed.has(man.id) && !isAway(state, man.id)
      && !man.traits.some((trait) => TRAITS[trait].behaviors.includes('ne_part_jamais'));
    if (mayLeave && rng.chance(MEN.loyalty.leaveChancePerPayday)) removeMan(ctx, man, 'deloyal');
  }
}

// --- Filet de sécurité ----------------------------------------------------------------

/** L'arme libre la plus banale du stock. */
function spareWeapon(state: GameState, man: Man): Item | null {
  const shield = itemById(state, man.equipment.accessoire)?.base === 'bouclier';
  // Les armes du patron ne sont pas au stock.
  const worn = new Set([...state.men.flatMap((man) => Object.values(man.equipment)), ...state.player.weapons]);
  return Object.values(state.items)
    .filter((item) => item.slot === 'arme' && !worn.has(item.id)
      && !(shield && isWeapon(item.base) && WEAPONS[item.base].twoHanded))
    .sort((a, b) => rarityRank(a.rarity) - rarityRank(b.rarity) || a.id - b.id)[0] ?? null;
}
function armFromStock(ctx: SimContext, man: Man): void {
  const item = man.equipment.arme === null ? spareWeapon(ctx.state, man) : null;
  if (!item) return;
  man.equipment.arme = item.id;
  ctx.emit({ type: 'item_equipped', manId: man.id, itemId: item.id, slot: 'arme' });
}

/**
 * En planque, il reste toujours au moins un homme disponible, ou parti en mission au loin, et une arme :
 * - plus personne : une nouvelle équipe de départ se présente, gratuitement ;
 * - tous blessés graves : un volontaire s'il y a un lit, sinon le moins atteint se relève ;
 * - plus aucune arme : une arme commune est fournie.
 */
export function ensurePlayable(ctx: SimContext): void {
  const { state } = ctx;
  if (!state.men.some((man) => isManAvailable(state, man.id) || isAway(state, man.id))) {
    const beds = maxMen(state) - state.men.length;
    if (beds > 0) {
      const count = state.men.length ? 1 : Math.min(beds, MEN.startCount);
      for (let i = 0; i < count; i++) {
        const man = createMan(ctx, MEN.startSkill);
        join(ctx, man);
        armFromStock(ctx, man);
      }
    } else {
      const man = state.men.reduce((a, b) => (b.injury!.healsAt < a.injury!.healsAt ? b : a));
      man.injury!.severity = 'legere';
    }
  }
  if (countWeapons(state) === 0) {
    const weights = Object.entries(MEN.recruits.gearWeights) as [WeaponId, number][];
    const [base] = weights.reduce((a, b) => (b[1] > a[1] ? b : a));
    addItem(ctx, createItem(ctx, base, 'commun'));
    const man = state.men.find((m) => isManAvailable(state, m.id));
    if (man) armFromStock(ctx, man);
  }
}
