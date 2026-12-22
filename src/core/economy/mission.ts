/**
 * Conséquences d'une mission sur le clan.
 * `state.report` sert de brouillon pendant la mission (expérience, éliminations, jauge) : il survit ainsi à une
 * sauvegarde. Il n'est complet, donc affichable, qu'en phase `bilan`.
 */
import { LOOT, MEN, MISSIONS, STREETS, WEAPONS } from '../../data';
import { areHostile, inRect, manById, noCost, unitById } from '../query';
import {
  SKILL_IDS,
  type BodyPart, type EntityId, type GameState, type MissionReport, type MissionState, type SimContext,
  type SkillId, type Unit,
} from '../types';
import { addItem } from './items';
import { changeLoyalty, gainXp, injure, removeMan } from './men';
import { stepMilestones } from './milestones';
import { gain } from './resources';

type ManLine = MissionReport['men'][number];

const isDown = (unit: Unit) => unit.life === 'a_terre' || unit.life === 'mort';

/**
 * Victimes déjà comptées, reconstruites depuis l'état au premier pas après un chargement.
 * Toute mort passe d'abord par `unit_down` : un `unit_died` seul concerne quelqu'un déjà compté.
 */
const countedDown = new WeakMap<MissionState, Set<EntityId>>();
function downedBefore(ctx: SimContext, mission: MissionState): Set<EntityId> {
  let counted = countedDown.get(mission);
  if (!counted) {
    const thisStep = new Set(ctx.events.flatMap((e) => (e.type === 'unit_down' ? [e.unitId] : [])));
    counted = new Set(mission.units.filter((u) => isDown(u) && !thisStep.has(u.id)).map((u) => u.id));
    countedDown.set(mission, counted);
  }
  return counted;
}

function openReport(state: GameState, mission: MissionState): MissionReport {
  state.report ??= {
    kind: mission.kind, streetId: mission.streetId, outcome: 'repli', duration: 0,
    loot: { money: 0, materials: 0, items: [] }, influence: 0, men: [], enemiesDown: 0, heatGained: 0, actions: [],
  };
  for (const unit of mission.units) {
    const man = manById(state, unit.manId);
    if (!man || state.report.men.some((line) => line.manId === man.id)) continue;
    state.report.men.push({
      manId: man.id, name: man.name, fate: 'indemne', kills: 0,
      xp: { tir: 0, corps_a_corps: 0, discretion: 0, debrouille: 0 }, levelUps: [], loyaltyDelta: 0,
    });
  }
  return state.report;
}

function award(ctx: SimContext, line: ManLine | undefined, skill: SkillId, amount: number): void {
  const man = line && manById(ctx.state, line.manId);
  if (!man) return;
  const { xp, levels } = gainXp(ctx, man, skill, amount);
  line.xp[skill] += xp;
  for (let i = 0; i < levels; i++) line.levelUps.push(skill);
}

/** Lit les événements du pas : expérience à l'usage, éliminations, coffres, jauge. */
export function stepMission(ctx: SimContext): void {
  const { state } = ctx;
  const { mission } = state;
  if (!mission || state.phase !== 'mission') return;
  const report = openReport(state, mission);
  const counted = downedBefore(ctx, mission);
  const lineOf = (unitId: EntityId | null) => {
    const manId = unitById(state, unitId)?.manId ?? null;
    return manId === null ? undefined : report.men.find((line) => line.manId === manId);
  };
  const gains = MEN.xpGains;

  // Copie : `award` émet des événements pendant la lecture.
  for (const event of [...ctx.events]) {
    switch (event.type) {
      case 'shot':
        award(ctx, lineOf(event.shooterId), 'tir', gains.shotFired + (event.hit ? gains.shotHit : 0));
        break;
      case 'melee':
        if (event.hit) award(ctx, lineOf(event.attackerId), 'corps_a_corps', gains.meleeHit);
        break;
      case 'unit_healed':
        award(ctx, lineOf(event.healerId), 'debrouille', gains.healDone);
        break;
      case 'container_opened': {
        const container = mission.containers.find((c) => c.id === event.containerId);
        if (container?.kind === 'corps') break;
        state.stats.coffres_ouverts++;
        award(ctx, lineOf(event.unitId), 'debrouille', gains.containerOpened);
        break;
      }
      case 'heat_changed':
        report.heatGained += Math.max(0, event.delta);
        break;
      case 'unit_down':
      case 'unit_died': {
        // Une victime compte une fois, qu'elle meure sur le coup ou après être tombée.
        if (counted.has(event.unitId)) break;
        counted.add(event.unitId);
        if (event.faction === 'equipe') {
          const line = lineOf(event.unitId);
          if (line) line.fate = 'blesse_grave';
          break;
        }
        const killer = unitById(state, event.killerId);
        const victim = unitById(state, event.unitId);
        if (!killer || !victim || killer.faction !== 'equipe' || !areHostile(killer, victim)) break;
        report.enemiesDown++;
        state.stats.ennemis_a_terre++;
        if (event.faction === 'police') state.stats.policiers_a_terre++;
        const line = lineOf(killer.id);
        const man = manById(state, killer.manId);
        if (line) line.kills++;
        if (man) man.kills++;
        award(ctx, line, WEAPONS[killer.weapon.id].melee ? 'corps_a_corps' : 'tir', gains.enemyDown);
        break;
      }
    }
  }

  // La discrétion s'apprend en avançant sans être repéré, pas en attendant.
  // En ville, marcher ne suffit pas : voir docs/VILLE-OUVERTE.md, dev-economie.
  if (mission.stage === 'approche' && !mission.sortie) {
    for (const unit of mission.units) {
      if (unit.faction === 'equipe' && unit.life === 'actif' && unit.action === 'marche') {
        award(ctx, lineOf(unit.id), 'discretion', gains.undetectedSecond * ctx.dt);
      }
    }
  }
}

/** À terre mais ramené : rue gagnée (hors sortie), ou dans la zone de fuite, ou porté par quelqu'un qui est sorti. */
function isRescued(mission: MissionState, unit: Unit): boolean {
  if (!mission.sortie && mission.kind !== 'braquage' && mission.outcome === 'victoire') return true;
  if (inRect(unit.pos, mission.exitZone)) return true;
  const carrier = mission.units.find((u) => u.id === unit.carriedBy);
  return !!carrier && (carrier.life === 'parti' || inRect(carrier.pos, mission.exitZone));
}
function fateOf(mission: MissionState, unit: Unit, line: ManLine): ManLine['fate'] {
  if (unit.life === 'mort') return 'mort';
  if (unit.life === 'a_terre') return isRescued(mission, unit) ? 'blesse_grave' : 'mort';
  if (line.fate === 'blesse_grave' || unit.hp <= 0) return 'blesse_grave';
  return unit.hp < unit.stats.maxHp * MEN.injury.hpFractionLegere ? 'blesse' : 'indemne';
}
function worstPart(unit: Unit): BodyPart {
  const parts: BodyPart[] = ['torse', 'jambe', 'bras'];
  return parts.reduce((a, b) => (unit.wounds[b] > unit.wounds[a] ? b : a));
}

function influenceOf(mission: MissionState): number {
  if (mission.outcome !== 'victoire') return 0;
  switch (mission.kind) {
    case 'sortie': return 0; // déjà versée, action par action
    case 'braquage': return MISSIONS.braquage.influence;
    case 'prise': return STREETS[mission.streetId].captureInfluence;
    case 'defense': return MISSIONS.defense.influence;
  }
}

function countOutcome(state: GameState, mission: MissionState): void {
  const { stats } = state;
  if (mission.sortie && !mission.sortie.notable) return;
  if (mission.sortie) {
    // Les actions sont comptées une par une, à leur fin.
  } else if (mission.outcome === 'victoire') {
    if (mission.kind === 'braquage') stats.braquages_reussis++;
    else if (mission.kind === 'prise') stats.rues_prises++;
    else stats.rues_defendues++;
  } else if (mission.kind === 'defense' && state.streets[mission.streetId].owner === 'gang') {
    stats.rues_perdues++;
  }
  if (mission.outcome === 'defaite') stats.missions_perdues++;
  else if (state.police.level >= 2 && (!mission.sortie || mission.sortie.policeMet)) stats.fuites_police_2++;
}

export function settleMission(ctx: SimContext): void {
  const { state } = ctx;
  const { mission } = state;
  // `sim` passe en `bilan` juste après : un second appel ne ferait rien.
  if (!mission?.outcome || state.phase !== 'mission') return;
  const report = openReport(state, mission);
  report.outcome = mission.outcome;
  report.duration = mission.elapsed;
  report.influence = influenceOf(mission);
  report.actions = (mission.sortie?.actions ?? []).map((action) => ({ ...action }));

  // Butin
  if (mission.outcome !== 'defaite') {
    const { money, materials, items } = mission.loot;
    report.loot = { money, materials, items: items.map(copyItem) };
    gain(ctx, { ...noCost(), money, materials, influence: report.influence }, 'mission');
    for (const item of items) addItem(ctx, copyItem(item));
  } else if (mission.loot.items.some((item) => item.rarity === 'legendaire')) {
    // Un légendaire perdu dans la défaite ne compte pas comme obtenu : le prochain coffre le rend.
    state.lootPity = Math.max(state.lootPity, LOOT.pityLimit - 1);
  }

  // Sort de chacun
  for (const line of report.men) {
    const unit = mission.units.find((u) => u.manId === line.manId);
    const man = manById(state, line.manId);
    if (!unit || !man) continue;
    line.fate = fateOf(mission, unit, line);
    if (!mission.sortie || mission.sortie.notable) man.missions++;
    if (line.fate === 'blesse_grave') injure(state, man, 'grave', worstPart(unit));
    else if (line.fate === 'blesse') injure(state, man, 'legere', worstPart(unit));
  }
  const dead = report.men.filter((line) => line.fate === 'mort').length;

  // Loyauté et expérience des survivants
  const { victory, retreat, defeat, allyLost, woundedGrave } = MEN.loyalty;
  // Rentrer d'une sortie n'est ni une victoire ni un repli : seules ses actions comptent.
  const mood = mission.sortie && mission.outcome !== 'defaite' ? 0
    : { victoire: victory, repli: retreat, defaite: defeat }[mission.outcome];
  for (const line of report.men) {
    const man = manById(state, line.manId);
    if (!man) continue;
    if (line.fate === 'mort') {
      removeMan(ctx, man, 'mort');
    } else {
      line.loyaltyDelta += changeLoyalty(ctx, man, mood);
      if (dead) line.loyaltyDelta += changeLoyalty(ctx, man, allyLost * dead);
      if (line.fate === 'blesse_grave') line.loyaltyDelta += changeLoyalty(ctx, man, woundedGrave);
      if (mission.outcome === 'victoire' && !mission.sortie) {
        // La victoire renforce ce que l'homme a le plus pratiqué.
        const main = SKILL_IDS.reduce((a, b) => (line.xp[b] > line.xp[a] ? b : a), 'debrouille' as SkillId);
        award(ctx, line, main, MEN.xpGains.missionWon);
      }
    }
    line.loyaltyDelta = Math.round(line.loyaltyDelta);
    for (const skill of SKILL_IDS) line.xp[skill] = Math.round(line.xp[skill]);
  }
  report.heatGained = Math.round(report.heatGained);
  countOutcome(state, mission);
  // Tout de suite : le bilan annonce les jalons atteints.
  stepMilestones(ctx);
}

/** L'inventaire, le bilan et la mission figée ne partagent aucun objet. */
function copyItem<T extends { bonuses: { id: string; value: number }[] }>(item: T): T {
  return { ...item, bonuses: item.bonuses.map((bonus) => ({ ...bonus })) };
}
