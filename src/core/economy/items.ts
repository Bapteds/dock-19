/** Objets : création, bonus, butin, démontage, relance. */
import { BONUSES, DISTRICTS, GEAR, HIDEOUT, LOOT, STREETS, WEAPONS, type LootSourceId } from '../../data';
import { itemById, newId } from '../query';
import {
  BONUS_IDS, PROTECTION_IDS, RARITY_IDS, UNIQUE_IDS, WEAPON_IDS,
  type AccessoryId, type BonusId, type EntityId, type GameState, type Item, type ItemBaseId, type ItemBonus,
  type LootDrop, type ProtectionId, type RarityId, type Rng, type SimContext, type SlotId, type StatMods, type StreetId, type UniqueId,
  type WeaponId,
} from '../types';

/** Sans effet sur une arme de mêlée : ni balles, ni bruit à étouffer. */
const FIREARM_BONUSES: readonly BonusId[] = ['portee', 'recharge', 'chargeur', 'bruit'];
const FIREARM_UNIQUES: readonly UniqueId[] = ['fantome'];
/** Ne sert qu'à relever un homme avec une trousse. */
const KIT_UNIQUES: readonly UniqueId[] = ['miracle'];

export function isWeapon(base: ItemBaseId): base is WeaponId {
  return (WEAPON_IDS as readonly string[]).includes(base);
}
function isProtection(base: ItemBaseId): base is ProtectionId {
  return (PROTECTION_IDS as readonly string[]).includes(base);
}
function slotOf(base: ItemBaseId): SlotId {
  return isWeapon(base) ? 'arme' : isProtection(base) ? 'protection' : 'accessoire';
}
function isMelee(base: ItemBaseId): boolean {
  return isWeapon(base) && WEAPONS[base].melee;
}
/** Modificateurs propres au modèle d'objet, hors bonus. */
export function baseMods(base: ItemBaseId): StatMods {
  if (isWeapon(base)) return {};
  return isProtection(base) ? GEAR.protections[base].mods : GEAR.accessories[base as AccessoryId].mods;
}
export function rarityRank(rarity: RarityId): number {
  return RARITY_IDS.indexOf(rarity);
}

function possibleBonuses(base: ItemBaseId, taken: readonly BonusId[]): BonusId[] {
  const slot = slotOf(base);
  return BONUS_IDS.filter((id) => BONUSES.bonuses[id].slots.includes(slot)
    && !taken.includes(id) && !(isMelee(base) && FIREARM_BONUSES.includes(id)));
}

function possibleUniques(base: ItemBaseId): UniqueId[] {
  return UNIQUE_IDS.filter((id) => BONUSES.uniques[id].slots.includes(slotOf(base))
    && !(isMelee(base) && FIREARM_UNIQUES.includes(id)) && !(base !== 'trousse_soins' && KIT_UNIQUES.includes(id)));
}
/** Un effet unique sans usage sur cet objet, tiré avant que ce soit réglé, laisse la place à un bonus de plus. La rareté reste. */
export function fixUnique(item: Item, rng: Rng): void {
  if (!item.unique || possibleUniques(item.base).includes(item.unique)) return;
  item.unique = null;
  const pool = possibleBonuses(item.base, item.bonuses.map((bonus) => bonus.id));
  if (pool.length) item.bonuses.push(rollBonus({ rng }, rng.pick(pool)));
}

function rollBonus(ctx: Pick<SimContext, 'rng'>, id: BonusId): ItemBonus {
  const { min, max } = BONUSES.bonuses[id];
  // Points entiers (vie, armure, cartouches) ou fractions au centième : ce qui est affiché est exact.
  const whole = Number.isInteger(min) && Number.isInteger(max);
  const value = whole
    ? ctx.rng.int(min, max)
    : ctx.rng.int(Math.round(min * 100), Math.round(max * 100)) / 100;
  return { id, value };
}

function rollRarity(ctx: SimContext): RarityId {
  const weights = Object.fromEntries(RARITY_IDS.map((id) => [id, LOOT.rarities[id].chance])) as Record<RarityId, number>;
  return ctx.rng.weighted(weights);
}

export function createItem(ctx: SimContext, base: ItemBaseId, rarity: RarityId | null): Item {
  const { rng, state } = ctx;
  const finalRarity = rarity ?? rollRarity(ctx);
  const data = LOOT.rarities[finalRarity];
  const slot = slotOf(base);
  const uniques = possibleUniques(base);
  // Légendaire, mais aucun effet unique ne lui sert : un bonus de plus à la place.
  const bonuses = rng.shuffle(possibleBonuses(base, []))
    .slice(0, data.bonusCount + (data.unique && !uniques.length ? 1 : 0))
    .map((id) => rollBonus(ctx, id));
  const unique = data.unique && uniques.length ? rng.pick(uniques) : null;
  return { id: newId(state), base, slot, rarity: finalRarity, bonuses, unique };
}

/** Butin du quartier où se trouve l'équipe : chacun a ses armes. */
function weightsAt(streetId: StreetId | null): Record<ItemBaseId, number> {
  const extra = streetId ? DISTRICTS[STREETS[streetId].district].lootWeights : {};
  const weights = { ...LOOT.itemWeights };
  for (const [base, weight] of Object.entries(extra)) weights[base as ItemBaseId] += weight;
  return weights;
}

/** `streetId` : où l'on ramasse. Sans précision, la rue du joueur. */
export function rollLoot(ctx: SimContext, source: LootSourceId, streetId: StreetId | null = ctx.state.mission?.streetId ?? null): LootDrop {
  const { rng, state } = ctx;
  const data = LOOT.sources[source];
  const drop: LootDrop = {
    money: rng.int(data.money[0], data.money[1]),
    materials: rng.int(data.materials[0], data.materials[1]),
    items: [],
  };
  if (data.countsForPity) state.lootPity++;
  const guaranteed = data.countsForPity && state.lootPity >= LOOT.pityLimit;
  let count = rng.chance(data.itemChance) ? data.itemCount : 0;
  if (guaranteed) count = Math.max(count, 1);
  for (let i = 0; i < count; i++) {
    const base = rng.weighted(weightsAt(streetId));
    drop.items.push(createItem(ctx, base, guaranteed && i === 0 ? 'legendaire' : null));
  }
  if (drop.items.some((item) => item.rarity === 'legendaire')) state.lootPity = 0;
  return drop;
}

/** Entrée d'un objet dans l'inventaire. Sans effet s'il y est déjà. */
export function addItem(ctx: SimContext, item: Item): void {
  const { state } = ctx;
  if (state.items[item.id]) return;
  state.items[item.id] = item;
  if (rarityRank(item.rarity) >= rarityRank('rare')) state.stats.objets_rares++;
  if (item.base === 'fusil_assaut' || item.base === 'precision') state.stats.armes_v2++;
  if (item.rarity === 'legendaire') state.stats.objets_legendaires++;
  ctx.emit({ type: 'item_gained', item });
}

/** Perdu pour de bon : l'arme en main d'un personnage qu'on emmène à l'hôpital. Ceux qui le portaient sont déjà vidés. */
export function loseItem(ctx: SimContext, itemId: EntityId): void {
  delete ctx.state.items[itemId];
}

export function countWeapons(state: GameState): number {
  return Object.values(state.items).filter((item) => item.slot === 'arme').length;
}

export function dismantleYield(state: GameState, itemId: EntityId): number {
  const item = itemById(state, itemId);
  if (!item) return 0;
  const { base } = item;
  const parts = isWeapon(base) ? WEAPONS[base].dismantleParts
    : isProtection(base) ? GEAR.protections[base].dismantleParts
      : GEAR.accessories[base as AccessoryId].dismantleParts;
  const workshop = HIDEOUT.rooms.atelier.partsMultByLevel[state.rooms.atelier.level];
  return Math.round(parts * LOOT.rarities[item.rarity].partsMult * workshop);
}

/** 0 si l'objet n'a aucun bonus à relancer. */
export function rerollCost(state: GameState, itemId: EntityId): number {
  const item = itemById(state, itemId);
  if (!item || !item.bonuses.length) return 0;
  const workshop = HIDEOUT.rooms.atelier.rerollCostMultByLevel[state.rooms.atelier.level];
  return Math.round(BONUSES.rerollParts[item.rarity] * workshop);
}

/** Remplace un bonus par un tirage toujours différent, sans doublon avec les autres. */
export function rerollBonus(ctx: SimContext, item: Item, index: number): void {
  const before = item.bonuses[index];
  const others = item.bonuses.filter((_, i) => i !== index).map((bonus) => bonus.id);
  const pool = possibleBonuses(item.base, others).filter((id) => {
    const { min, max } = BONUSES.bonuses[id];
    return id !== before.id || min !== max;
  });
  if (!pool.length) return;
  let after: ItemBonus;
  do after = rollBonus(ctx, ctx.rng.pick(pool)); while (after.id === before.id && after.value === before.value);
  item.bonuses[index] = after;
  ctx.emit({ type: 'bonus_rerolled', itemId: item.id, bonusIndex: index, before, after: { ...after } });
}
