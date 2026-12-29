/**
 * V4. Prestige : points de réputation, améliorations permanentes, changement de ville. Propriétaire : dev-economie.
 * Seul fichier à écrire dans `state.legacy`. Dans une première ville, sans amélioration, tout vaut 0 : aucun nombre de la V3 ne bouge.
 *
 * Une amélioration agit dès l'achat, effets de départ compris (l'argent arrive tout de suite), puis au début de chaque ville suivante.
 */
import { HIDEOUT, LOOT, MILESTONES, PRESTIGE, type PrestigeData } from '../../data';
import prestige from '../../data/prestige.json';
import { addReputation } from '../crowd/reputation';
import { clamp, itemById, manById, newId, noCost } from '../query';
import { createRng } from '../rng';
import {
  DISTRICT_IDS, MILESTONE_IDS, PLAYER_ID, ROOM_IDS, WEAPON_IDS,
  type Cost, type EntityId, type EventOf, type GameState, type Item, type LegacyCommand, type LegacyEffect, type LegacyState, type Man,
  type RejectReason, type SimContext, type UnitStats, type UnlockId, type WeaponId,
} from '../types';
import { getMap } from '../world';
import { createItem } from './items';
import { refreshRecruits, speedUpHealing } from './men';
import { gain, scaleCost } from './resources';

/** Sans `rule` : `migrations.ts` complète avec ce bloc une ancienne partie, qui doit d'abord être examinée. Une partie neuve la reçoit d'`initEconomy`. */
export function newLegacy(): LegacyState {
  return { prestiges: 0, points: 0, earned: 0, upgrades: [], timePlayed: 0, memo: {} };
}

// --- Lectures ------------------------------------------------------------------

/**
 * Valeur de cet effet, 0 sans l'amélioration. Même unité que `prestige.json` : à appliquer par `x × (1 + bonus)` pour une part.
 * Le contact au commissariat, gagné par un jalon, vaut l'amélioration du même effet le temps de cette ville : les deux s'ajoutent.
 */
export function legacyBonus(state: GameState, effect: LegacyEffect): number {
  const { contact } = prestige, met = contact.effect === effect && state.unlocks.includes(contact.unlock as UnlockId) ? contact.value : 0;
  return state.legacy.upgrades.reduce((sum, id) => sum + (PRESTIGE.upgrades[id].effect === effect ? PRESTIGE.upgrades[id].value : 0), met);
}
/** Dureté de la ville, 0 pour la première. Ennemis, enquêtes et prix se multiplient par `1 + hardness`. */
export function hardness(state: GameState): number {
  return Math.min(PRESTIGE.hardness.max, state.legacy.prestiges * PRESTIGE.hardness.perPrestige);
}
/** Prix d'`economy` dans cette ville : hommes, pièces, business, fournitures, avocat, garage. */
export function hardPrice(state: GameState, cost: Cost): Cost {
  const hard = hardness(state);
  return hard ? scaleCost(cost, 1 + hard) : cost;
}
/** Influence gagnée, arrondie, avec l'amélioration `influence`. */
export function influenceGain(state: GameState, amount: number): number {
  const bonus = legacyBonus(state, 'influence');
  return bonus ? Math.round(amount * (1 + bonus)) : amount;
}
/**
 * Un ennemi d'une ville plus dure : la dureté se partage entre ses points de vie et ses compétences, donc un homme vaut en tout
 * à peu près `1 + hardness` fois plus. Modifie `stats`.
 */
export function harden(state: GameState, stats: UnitStats, skillMax: number): UnitStats {
  const hard = hardness(state);
  if (!hard) return stats;
  const { hp, skills } = prestige.hardness.enemies;
  stats.maxHp = Math.round(stats.maxHp * (1 + hard * hp));
  for (const id of Object.keys(stats.skills) as (keyof UnitStats['skills'])[]) stats.skills[id] = Math.min(skillMax, stats.skills[id] * (1 + hard * skills));
  return stats;
}
/** Fortune totale : argent propre et sale, celui qu'il a sur lui, et prix payé des biens. Base de l'amende et du prestige. */
export function fortuneOf(state: GameState): number {
  const { resources, finance, player, estate } = state;
  return resources.money + finance.dirty + player.cash + Object.values(estate.list).reduce((sum, p) => sum + p.paid, 0);
}
/** Points de réputation qu'il gagnerait en partant maintenant. Pour l'interface aussi. */
export function leavePoints(state: GameState): number {
  const { base, perMillion, perPrestige } = PRESTIGE.points;
  return base + Math.floor(perMillion * fortuneOf(state) / 1e6) + perPrestige * state.legacy.prestiges;
}
/**
 * Ce qu'il faut tenir et posséder pour partir. null : rien, il en a gardé le droit d'avant la grande ville.
 * Tant que la partie n'a pas été examinée (`settleLeaveRule`), l'ancienne règle. Pour l'interface aussi.
 */
export function leaveRule({ legacy }: GameState): PrestigeData['require'] | null {
  return legacy.oldRight ? null : legacy.rule === 2 ? PRESTIGE.require2 : PRESTIGE.require;
}
const isRuleMet = (state: GameState, { stat, target, properties }: PrestigeData['require']): boolean =>
  state.stats[stat] >= target && Object.values(state.estate.list).filter((p) => p.tenure === 'achete').length >= properties;
/** Une seule fois, au premier pas d'une partie d'avant la grande ville : si elle remplissait l'ancienne règle, le droit lui reste. Compteurs à jour d'abord. */
export function settleLeaveRule(state: GameState): void {
  const { legacy } = state, { require } = PRESTIGE;
  if (legacy.rule === 2) return;
  // Ville entière tenue avant qu'elle grandisse (`save/migrations.ts`) : acquis, même si un quartier a été repris depuis.
  if (isRuleMet(state, legacy.memo.villeTenue === true ? { ...require, target: 0 } : require)) legacy.oldRight = true;
  legacy.rule = 2;
}
/** null s'il peut quitter la ville maintenant. Personne dehors : ni équipe envoyée, ni patron à l'hôpital ou enfermé. */
export function canLeave(state: GameState): RejectReason | null {
  const rule = leaveRule(state);
  if (rule && !isRuleMet(state, rule)) return 'conditions_non_remplies';
  if (state.player.status.kind !== 'libre' || state.justice.trial || state.justice.prison) return 'personnage_indisponible';
  return state.remote.missions.some((m) => m.memo.fini !== true) ? 'homme_indisponible' : null;
}

// --- Commandes -----------------------------------------------------------------

export function checkLegacyCommand(state: GameState, command: LegacyCommand): RejectReason | null {
  const { legacy } = state;
  if (command.type === 'buy_upgrade') {
    const upgrade = PRESTIGE.upgrades[command.upgradeId];
    if (!upgrade) return 'introuvable';
    if (legacy.upgrades.includes(command.upgradeId)) return 'inutile';
    return legacy.points < upgrade.cost ? 'points_insuffisants' : null;
  }
  const reason = canLeave(state), { manIds, itemId } = command;
  if (reason) return reason;
  if (manIds.length > PRESTIGE.keep.men || new Set(manIds).size !== manIds.length) return 'equipe_invalide';
  if (manIds.some((id) => id === PLAYER_ID || !manById(state, id))) return 'introuvable';
  return itemId !== null && !itemById(state, itemId) ? 'introuvable' : null;
}
/** `leave_city` : ici, seulement la vérification. `sim` crée la ville neuve, puis appelle `carryOver`. */
export function applyLegacyCommand(ctx: SimContext, command: LegacyCommand): RejectReason | null {
  const { legacy } = ctx.state, reason = checkLegacyCommand(ctx.state, command);
  if (reason || command.type === 'leave_city') return reason;
  const { cost, effect } = PRESTIGE.upgrades[command.upgradeId];
  legacy.points -= cost;
  legacy.upgrades.push(command.upgradeId);
  startWith(ctx, effect);
  ctx.emit({ type: 'upgrade_bought', upgradeId: command.upgradeId });
  return null;
}

/** Ce qu'une amélioration donne d'un coup, à l'achat et au début d'une ville. Les autres se lisent par `legacyBonus`. */
function startWith(ctx: SimContext, effect: LegacyEffect): void {
  const { state } = ctx, value = legacyBonus(state, effect);
  switch (effect) {
    case 'argent_depart':
      gain(ctx, { ...noCost(), money: value }, 'jalon');
      return;
    case 'reputation_depart':
      for (const id of DISTRICT_IDS) addReputation(ctx, id, value, 'aide');
      return;
    case 'pieces_depart':
      // Un niveau de départ, pas un niveau en plus : sans effet sur une pièce déjà améliorée.
      for (const id of ROOM_IDS) {
        const { level } = state.rooms[id], to = Math.min(HIDEOUT.maxLevel, HIDEOUT.startLevels[id] + value);
        if (to <= level) continue;
        state.rooms[id].level = to;
        if (id === 'infirmerie') speedUpHealing(state, level, to);
        ctx.emit({ type: 'room_upgraded', roomId: id, level: to });
      }
      return;
    case 'arme_depart': {
      const weights = Object.fromEntries(WEAPON_IDS.map((id) => [id, LOOT.itemWeights[id]])) as Record<WeaponId, number>;
      for (let i = 0; i < value; i++) {
        const item = createItem(ctx, ctx.rng.weighted(weights), 'rare');
        // Pas par `addItem` : cadeau, elle ne compte pas pour « Belle pièce ».
        state.items[item.id] = item;
        ctx.emit({ type: 'item_gained', item });
      }
      return;
    }
    case 'loyaute':
      for (const man of state.men) man.loyalty = clamp(man.loyalty + value, 0, 100);
      return;
    default:
  }
}

// --- Changer de ville ----------------------------------------------------------

/**
 * Passe d'une ville à l'autre : écrit dans `fresh` (partie neuve complète) ce qui est gardé de `old` : `legacy` avec ses points,
 * 2 hommes, 1 objet, et les effets des améliorations. Rien n'est partagé avec `old`.
 * Hommes et objet reçoivent un numéro neuf, au-dessus de tous ceux des deux villes : aucun ne peut se confondre avec un autre.
 * `points` de l'événement : ceux gagnés par ce départ.
 */
export function carryOver(old: GameState, fresh: GameState, command: Extract<LegacyCommand, { type: 'leave_city' }>): EventOf<'city_left'> {
  const points = leavePoints(old), { legacy } = old;
  fresh.legacy = {
    prestiges: legacy.prestiges + 1, points: legacy.points + points, earned: legacy.earned + points,
    upgrades: [...legacy.upgrades], timePlayed: legacy.timePlayed + old.time.now, rule: 2, memo: {},
  };
  fresh.nextId = Math.max(fresh.nextId, old.nextId);
  // Rien de ce qui se règle ici ne s'annonce : `city_left` suffit.
  const ctx: SimContext = { state: fresh, map: getMap(), dt: 0, events: [], lastEvents: [], rng: createRng(() => fresh.rng), emit: () => {} };
  for (const id of fresh.legacy.upgrades) startWith(ctx, PRESTIGE.upgrades[id].effect);

  // Ils prennent la place, et l'arme, des premiers hommes de départ : l'équipe reste celle d'une partie neuve en nombre.
  command.manIds.forEach((id, i) => {
    const man = manById(old, id);
    if (man) fresh.men[i] = follow(old, fresh, man, fresh.men[i] ?? null);
  });
  const item = itemById(old, command.itemId);
  if (item) {
    const kept: Item = { ...item, id: newId(fresh), bonuses: item.bonuses.map((b) => ({ ...b })) };
    fresh.items[kept.id] = kept;
  }
  // Candidats aux prix de cette ville, sans le nom de ceux qui l'ont suivi.
  fresh.recruits = [];
  refreshRecruits(ctx);
  fresh.stats.hommes_max = fresh.men.length;
  fresh.stats.prestiges = fresh.legacy.prestiges;
  // Les jalons du départ suivent le joueur, sinon la même récompense tomberait à chaque ville.
  for (const id of MILESTONE_IDS) if (MILESTONES[id].stat === 'prestiges') fresh.milestones[id] = { ...old.milestones[id] };
  return { type: 'city_left', prestiges: fresh.legacy.prestiges, points };
}
/** Le même homme, à l'heure de la ville neuve. Ses affaires restent derrière lui, sauf l'objet choisi. */
function follow(old: GameState, fresh: GameState, man: Man, replaced: Man | null): Man {
  const id: EntityId = newId(fresh);
  return {
    ...man, id, traits: [...man.traits], hiredAt: fresh.time.now,
    skills: Object.fromEntries(Object.entries(man.skills).map(([skill, s]) => [skill, { ...s }])) as Man['skills'],
    equipment: replaced ? { ...replaced.equipment } : { arme: null, protection: null, accessoire: null },
    injury: man.injury && { ...man.injury, healsAt: Math.max(0, man.injury.healsAt - old.time.now) + fresh.time.now },
  };
}
