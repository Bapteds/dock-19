/** Jauge de recherche et arrivées de la police. */
import { AI, MISSIONS, POLICE } from '../../data';
import { clamp, isActive, unitById } from '../query';
import type { EventOf, GameEvent, GameState, MissionState, PoliceState, SimContext } from '../types';
import { addProp, countFaction, spawnGroup, squadList } from './spawn';

type HeatCause = EventOf<'heat_changed'>['cause'];

function updateLevel(ctx: SimContext): void {
  const police = ctx.state.police;
  const from = police.level;
  let to = 0;
  for (const l of POLICE.levels) {
    if (l.level > POLICE.maxLevel) continue;
    // Pour redescendre, il faut passer nettement sous le seuil : le niveau ne clignote pas.
    const threshold = l.level <= from ? l.threshold - POLICE.decay.levelDownMargin : l.threshold;
    if (police.heat >= threshold) to = Math.max(to, l.level);
  }
  if (to === from) return;
  police.level = to as PoliceState['level'];
  ctx.emit({ type: 'police_level_changed', from, to });
}

export function addHeat(ctx: SimContext, amount: number, cause: HeatCause): void {
  const police = ctx.state.police;
  const before = police.heat;
  police.heat = clamp(before + amount, 0, 100);
  if (police.heat === before) return;
  // La baisse est continue : un événement par point entier suffit.
  if (cause !== 'baisse' || Math.floor(before) !== Math.floor(police.heat)) {
    ctx.emit({ type: 'heat_changed', heat: police.heat, delta: police.heat - before, cause });
  }
  updateLevel(ctx);
}

/** Alarme de l'épicier : une patrouille part à coup sûr. */
export function raiseAlarm(ctx: SimContext): void {
  const patrol = POLICE.levels[0].threshold - ctx.state.police.heat;
  addHeat(ctx, Math.max(POLICE.heat.witness, patrol), 'temoin');
}

/** Victime de l'équipe, comptée une seule fois : à terre, ou morte sur le coup. */
function victimHeat(ctx: SimContext, mission: MissionState, e: EventOf<'unit_down'> | EventOf<'unit_died'>): number {
  if (e.faction === 'equipe') return 0;
  const key = `victime_${e.unitId}`;
  if (mission.memo[key]) return 0;
  mission.memo[key] = true;
  if (unitById(ctx.state, e.killerId)?.faction !== 'equipe') return 0;
  return e.faction === 'gang' ? POLICE.heat.gangDeath
    : e.faction === 'police' ? POLICE.heat.policeDeath : POLICE.heat.civilianDeath;
}

/** `events` : ce que combat et ai ont produit pendant ce pas. */
export function stepHeat(ctx: SimContext, events: readonly GameEvent[]): void {
  const { state } = ctx;
  const mission = state.mission;
  const police = state.police;
  let shots = 0, deaths = 0, witnesses = 0;
  if (mission) {
    for (const e of events) {
      if (e.type === 'shot') {
        if (e.faction !== 'equipe') continue;
        const onCivilian = e.impacts.some((i) => unitById(state, i.unitId)?.faction === 'civil');
        shots += POLICE.heat.shot * e.noise * (onCivilian ? POLICE.heat.civilianShotMult : 1);
      } else if (e.type === 'unit_down' || e.type === 'unit_died') {
        deaths += victimHeat(ctx, mission, e);
      } else if (e.type === 'witness_reported') {
        witnesses += POLICE.heat.witness;
      }
    }
  }
  if (shots) addHeat(ctx, shots, 'tir');
  if (deaths) addHeat(ctx, deaths, 'mort');
  if (witnesses) addHeat(ctx, witnesses, 'temoin');

  police.unseenFor = mission && seenByPolice(state, mission) ? 0 : police.unseenFor + ctx.dt;
  // Une patrouille en route ne fait pas demi-tour : la jauge ne baisse qu'après son passage.
  const coming = typeof mission?.memo.police_a === 'number';
  if (police.heat > 0 && !coming && police.unseenFor >= POLICE.decay.unseenDelay) {
    const rate = !mission ? POLICE.decay.perSecondHideout
      : mission.kind === 'sortie' ? MISSIONS.sortie.heatDecay : POLICE.decay.perSecondMission;
    addHeat(ctx, -rate * ctx.dt, 'baisse');
  }
}

function seenByPolice(state: GameState, mission: MissionState): boolean {
  for (const u of mission.units) {
    if (u.faction !== 'police' || !isActive(u)) continue;
    if (u.visible) return true;
    const seen = u.ai?.lastSeen;
    if (seen && state.time.now - seen.at <= 2 * AI.thinkInterval) return true;
  }
  return false;
}

/** Programme et fait arriver les patrouilles selon le niveau. Notes : `mission.memo.police_*`. */
export function stepPolice(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  const level = ctx.state.police.level;
  // En ville, la patrouille passe même au calme : elle cherche l'équipe.
  if (mission.stage === 'approche' && !mission.sortie) return;
  const data = POLICE.levels.find((l) => l.level === level);
  if (!data) {
    // Recherche retombée : la patrouille en route fait demi-tour.
    memo.police_a = null;
    memo.police_niveau = 0;
    // En ville, la prochaine recherche repart à neuf.
    if (mission.sortie) for (const l of POLICE.levels) delete memo[`police_vagues_${l.level}`];
    return;
  }
  const usedKey = `police_vagues_${level}`;
  const used = Number(memo[usedKey] ?? 0);
  const planned = typeof memo.police_a === 'number' ? memo.police_a : null;
  const squad = squadList(data.squad);
  // En balade, une équipe hors de vue n'attire pas d'autre patrouille : se cacher sert à quelque chose.
  const lost = mission.kind === 'sortie' && used > 0 && ctx.state.police.unseenFor >= POLICE.decay.unseenDelay;
  if (used < data.maxWaves) {
    if (level > Number(memo.police_niveau ?? 0) && used === 0) {
      const at = mission.elapsed + data.arrivalDelay;
      memo.police_a = planned === null ? at : Math.min(planned, at);
    } else if (planned === null && countFaction(mission, 'police') < squad.length && !lost) {
      memo.police_a = mission.elapsed + (used ? data.waveInterval : data.arrivalDelay);
    }
  }
  memo.police_niveau = level;
  if (typeof memo.police_a !== 'number' || mission.elapsed < memo.police_a) return;
  if (used >= data.maxWaves) {
    memo.police_a = null;
    return;
  }

  const street = ctx.map.streets[mission.streetId];
  // En balade, ils viennent là où est l'équipe ; sinon, là où elle a agi.
  const lead = mission.kind === 'sortie' ? mission.units.find((u) => u.faction === 'equipe' && isActive(u)) : null;
  const crime = lead ? { ...lead.pos } : { x: Number(memo.lieu_x), z: Number(memo.lieu_z) };
  if (mission.sortie) {
    // En ville, une patrouille qui ne trouve pas d'entrée hors de vue attend, sans que la vague soit perdue.
    if (!spawnGroup(ctx, mission, squad, 'police', street.policeSpawns, data.cars, crime, 'police')) return;
  }
  memo.police_a = null;
  memo[usedKey] = used + 1;

  /** Seulement ceux de cette rue : en ville, les voitures d'une autre rue peuvent encore être là. */
  const missing = (asset: 'voiture_police' | 'barrage_police', wanted: number) => {
    const slots = asset === 'voiture_police' ? street.policeCarSlots : street.roadblockSlots;
    return wanted - mission.props.filter((p) => p.asset === asset
      && slots.some((s) => s.rect.cx === p.rect.cx && s.rect.cz === p.rect.cz)).length;
  };
  let cars = missing('voiture_police', data.cars);
  for (const slot of street.policeCarSlots) if (cars > 0 && addProp(ctx, mission, 'voiture_police', slot)) cars--;
  let blocks = missing('barrage_police', data.roadblocks);
  for (const slot of street.roadblockSlots) if (blocks > 0 && addProp(ctx, mission, 'barrage_police', slot)) blocks--;

  // Une seule voiture = un seul côté : l'autre reste ouvert pour fuir.
  if (!mission.sortie) spawnGroup(ctx, mission, squad, 'police', street.policeSpawns, data.cars, crime, 'police');
}
