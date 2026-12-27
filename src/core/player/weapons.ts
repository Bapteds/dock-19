/** Armes, recharge et accessoire du personnage. Les tirs sont dans `combat/direct.ts`. */
import { COMBAT, GEAR, PLAYER, WEAPONS } from '../../data';
import { giveOrder } from '../combat';
import { checkHeal } from '../combat/aid';
import { isThrowable, startReload } from '../combat/attack';
import { clearAct, mem, setAct } from '../combat/state';
import { manStats, reserveMult } from '../economy';
import { isPhoneOut } from '../phone/read';
import { distance, itemById, toCell } from '../query';
import {
  PLAYER_ID,
  type GameState, type HeldWeaponId, type MapDef, type PlayerCommand, type RejectReason, type SimContext, type Unit, type Vec2,
} from '../types';
import { stopsShot } from '../world';
import { isHeld, playerUnit } from './move';

export type HandCommand = Extract<PlayerCommand, { type: 'player_weapon' | 'player_reload' | 'player_accessory' }>;

export function checkHand(state: GameState, command: HandCommand): RejectReason | null {
  const { player } = state;
  const unit = playerUnit(state);
  if (!unit || unit.life !== 'actif' || isHeld(player)) return 'personnage_indisponible';
  const memo = mem(unit);
  switch (command.type) {
    case 'player_weapon': {
      const id = player.weapons[command.slot];
      if (id === undefined) return 'introuvable';
      if (command.slot === player.slot) return 'inutile';
      const base = itemById(state, id)?.base as HeldWeaponId | undefined;
      // Même règle qu'à la planque : un bouclier prend une main.
      return base && unit.accessory === 'bouclier' && WEAPONS[base].twoHanded ? 'objet_incompatible' : null;
    }
    case 'player_reload':
      if (WEAPONS[unit.weapon.id].melee || unit.weapon.ammo >= unit.weapon.magSize || memo.act !== null) return 'inutile';
      return unit.weapon.reserve > 0 ? null : 'plus_de_munitions';
    case 'player_accessory':
      if (unit.vehicleId !== null) return 'inutile';
      if (isPhoneOut(state)) return 'telephone_en_main';
      if (!isThrowable(unit.accessory)) return checkHeal(unit, unit);
      if (unit.accessoryUses <= 0) return 'plus_de_munitions';
      // Une seule bouteille en l'air, et pas pendant une recharge.
      return memo.act !== null || memo.flyAt > 0 ? 'inutile' : null;
  }
}

export function applyHand(ctx: SimContext, command: HandCommand): void {
  const unit = playerUnit(ctx.state)!;
  switch (command.type) {
    case 'player_weapon':
      draw(ctx, unit, command.slot);
      return;
    case 'player_reload':
      startReload(ctx, unit);
      return;
    case 'player_accessory': {
      if (!isThrowable(unit.accessory)) {
        giveOrder(ctx, unit.id, { type: 'soigner', targetId: unit.id });
        return;
      }
      // Pas d'ordre `lancer` : il ferait marcher tout seul vers le point. `combat/direct.ts` finit le geste.
      const memo = mem(unit), at = landing(ctx.state, ctx.map, unit.pos, command.at, GEAR.accessories[unit.accessory].throwRange);
      unit.order = null;
      unit.path = [];
      memo.reqX = at.x;
      memo.reqZ = at.z;
      setAct(unit, 'lance', COMBAT.throw.windup);
    }
  }
}

/** Range l'arme en main avec ses cartouches et sort l'autre, qui retrouve les siennes. */
function draw(ctx: SimContext, unit: Unit, slot: 0 | 1 | 2 | 3): void {
  const { player } = ctx.state, before = player.weapons[player.slot];
  if (before !== null) player.magazines[before] = { ammo: unit.weapon.ammo, reserve: unit.weapon.reserve };
  take(ctx, unit, slot);
}
/** V4. En prison : les mains vides. Ses armes l'attendent à la sortie. */
export function disarm(unit: Unit): void {
  unit.weapon = { id: 'poings', ammo: 0, magSize: 0, reserve: 0 };
}
/** V4. Dehors, il retrouve l'arme qu'il avait en main. */
export function rearm(ctx: SimContext, unit: Unit): void {
  const { slot, weapons } = ctx.state.player;
  if (unit.weapon.id === 'poings' && weapons[slot] !== null) take(ctx, unit, slot);
}

function take(ctx: SimContext, unit: Unit, slot: 0 | 1 | 2 | 3): void {
  const { state } = ctx;
  const { player } = state;
  const memo = mem(unit);
  player.slot = slot;
  const id = player.weapons[slot];
  player.man.equipment.arme = id;
  // Les bonus de l'arme changent avec elle.
  unit.stats = manStats(state, PLAYER_ID);
  unit.hp = Math.min(unit.hp, unit.stats.maxHp);
  const weapon = (itemById(state, id)?.base ?? 'poings') as HeldWeaponId, w = WEAPONS[weapon];
  // Comme au départ : chargeur et réserve pleins la première fois.
  const magSize = w.melee ? 0 : Math.max(1, Math.round(w.magSize + unit.stats.mods.chargeur));
  const kept = id === null ? undefined : player.magazines[id];
  const full = w.melee ? 0 : Math.round(w.reserve * reserveMult(state));
  unit.weapon = { id: weapon, ammo: Math.min(magSize, kept?.ammo ?? magSize), magSize, reserve: kept?.reserve ?? full };
  if (memo.act === 'recharge') clearAct(unit);
  memo.reload = false;
  memo.burst = 0;
  // Le temps de l'arme d'avant n'est pas effacé : changer d'arme ne fait pas tirer plus vite.
  unit.cooldown = Math.max(unit.cooldown, PLAYER.drawTime);
  player.memo.sortieA = state.time.now + PLAYER.drawTime;
  ctx.emit({ type: 'weapon_drawn', unitId: unit.id, slot, pos: { ...unit.pos } });
}

/** Où tombe la bouteille : le point demandé, ou avant s'il est trop loin ou derrière un mur. */
function landing(state: GameState, map: MapDef, from: Vec2, to: Vec2, range: number): Vec2 {
  const gap = distance(from, to), far = Math.min(gap, range);
  if (gap < 1e-6) return { ...from };
  const ux = (to.x - from.x) / gap, uz = (to.z - from.z) / gap, step = 0.25;
  let d = 0;
  while (d < far) {
    const next = Math.min(far, d + step);
    if (stopsShot(state, map, toCell({ ...from, x: from.x + ux * next, z: from.z + uz * next }))) break;
    d = next;
  }
  return { ...from, x: from.x + ux * d, z: from.z + uz * d };
}
