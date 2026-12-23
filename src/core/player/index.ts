/**
 * Personnage du joueur : contrôle direct, armes, sac, tenue, défaite. Propriétaire : dev-joueur.
 * Seul module à écrire dans `state.player`. Travail à faire : docs/V3-CONSIGNES.md, « dev-joueur ».
 */
import { PLAYER } from '../../data';
import { weatherMult } from '../city';
import { directAim, type DirectAim } from '../combat/direct';
import { interruptAct } from '../combat/state';
import { addDirty, createItem, depositHaul, loseItem } from '../economy';
import { angleDelta, headingTo, itemById } from '../query';
import {
  PLAYER_ID, SKILL_IDS,
  type GameState, type Man, type PlayerCommand, type PlayerState, type RejectReason, type SimContext, type Unit, type WeaponSlot,
} from '../types';
import { applyWorldCommand, checkOuting, checkWorldCommand, getMap, isWalkable, startOuting } from '../world';
import { carsAround, idleIntent, isDirect, movePlayer, playerSpeed, playerUnit } from './move';
import { applyHand, checkHand } from './weapons';

export { carsAround, idleIntent, isDirect, movePlayer, playerSpeed, playerUnit, type Blocked, type PlayerBody } from './move';
export { addGood, bagRoom, bagSize, dropKey, giveKey, giveSupply, hasSupply, takeGoods } from './bag';
export { createPredictor, type Predictor } from './predict';
export { interactionsOf } from './interactions';
export type { DirectAim } from '../combat/direct';

// Réglages techniques, sans effet sur l'équilibrage.
/** Secondes entre deux bruits de pas. */
const STEP_NOISE = 0.5;
/** Changement de direction qui reprend la main sur un ordre, en radians. La touche déjà tenue, elle, ne compte pas. */
const NEW_WAY = Math.PI / 6;

/** Ce que toucherait un coup parti maintenant, et avec quelle chance. Pure, pour la visée à l'écran. null : pas en contrôle direct. */
export function playerAim(state: GameState): DirectAim | null {
  const unit = playerUnit(state);
  return unit && isDirect(state, unit) ? directAim(state, getMap(), unit) : null;
}

/** Personnage neuf. Ni tirage ni numéro d'entité : une partie V2 n'en est pas changée. */
export function newPlayer(): PlayerState {
  const man: Man = {
    id: PLAYER_ID, name: PLAYER.name, nickname: '', model: PLAYER.model,
    skills: Object.fromEntries(SKILL_IDS.map((id) => [id, { level: PLAYER.skills[id], xp: 0 }])) as Man['skills'],
    // Des traits sans effet sur lui : il ne panique pas et ne part pas.
    traits: ['sang_froid', 'fidele'], loyalty: 100, salary: 0,
    equipment: { arme: null, protection: null, accessoire: null },
    injury: null, missions: 0, kills: 0, hiredAt: 0,
  };
  return {
    man, status: { kind: 'libre' }, intent: idleIntent(), velocity: { x: 0, z: 0 },
    weapons: [null, null, null, null], slot: 0, magazines: {}, cash: 0, bag: [], supplies: [...PLAYER.startSupplies],
    outfit: 'tenue_ville', masked: false, keys: [], bodyId: null, memo: {},
  };
}

/** Un pas, en premier : avant `ai`, pour que tous voient sa nouvelle place. */
export function stepPlayer(ctx: SimContext): void {
  const { state, map } = ctx;
  const { player } = state;
  const { status } = player;
  if ((status.kind === 'hopital' || status.kind === 'prison') && state.time.now >= status.until) {
    player.status = { kind: 'libre' };
    ctx.emit({ type: 'player_status', status: 'libre', until: 0, lost: 0 });
  }
  const unit = playerUnit(state);
  if (!unit || !state.mission?.sortie?.player) return;
  // Ramené à la planque sur le dos d'un homme : la sortie finit dès que tout le monde est là.
  if (unit.life === 'parti' && !checkWorldCommand(state, { type: 'extract' })) applyWorldCommand(ctx, { type: 'extract' });
  if (unit.life !== 'actif') {
    player.velocity.x = player.velocity.z = 0;
    pocketLoot(ctx);
    return;
  }
  const { intent } = player;
  if (unit.order && unit.vehicleId === null && takesBack(player)) {
    interruptAct(unit);
    unit.order = null;
    unit.path = [];
  }
  if (isDirect(state, unit)) {
    const body = { pos: unit.pos, velocity: player.velocity, heading: unit.heading };
    const cell = { cx: 0, cz: 0 };
    movePlayer(body, intent, playerSpeed(unit, intent, player.bodyId !== null),
      (cx, cz) => { cell.cx = cx; cell.cz = cz; return !isWalkable(state, map, cell); }, ctx.dt,
      carsAround(state, unit.pos));
    unit.heading = body.heading;
    unit.crouched = intent.crouch;
    player.memo.tenuX = intent.move.x;
    player.memo.tenuZ = intent.move.z;
    player.memo.libreA = state.time.now;
  } else player.velocity.x = player.velocity.z = 0;
  footsteps(ctx, unit);
  pocketLoot(ctx);
}

/**
 * Bouger ou attaquer annule l'ordre en cours : une touche enfoncée ou un clic donné après lui. Celle qu'il tenait déjà en
 * demandant à monter en voiture ne l'annule pas.
 */
function takesBack({ intent, memo }: PlayerState): boolean {
  if (typeof memo.appui === 'number' && memo.appui > Number(memo.libreA ?? 0)) return true;
  const { x, z } = intent.move;
  if (x === 0 && z === 0) { memo.tenuX = memo.tenuZ = 0; return false; }
  const held = { x: Number(memo.tenuX ?? 0), z: Number(memo.tenuZ ?? 0) }, origin = { x: 0, z: 0 };
  return (held.x === 0 && held.z === 0) || Math.abs(angleDelta(headingTo(origin, held), headingTo(origin, intent.move))) > NEW_WAY;
}

/** Ses pas s'entendent, au plus deux fois par seconde. Accroupi, rien. La pluie en couvre une part. */
function footsteps(ctx: SimContext, unit: Unit): void {
  const { state } = ctx, { player } = state, { walk, run, crouch } = PLAYER.noise;
  const { velocity, intent, memo } = player, now = state.time.now;
  if (unit.vehicleId !== null || now < Number(memo.pasA ?? 0)) return;
  // Sous un ordre, `combat` le fait marcher : son allure du pas précédent fait foi.
  const base = isDirect(state, unit)
    ? Math.hypot(velocity.x, velocity.z) < 0.5 ? 0 : intent.crouch ? crouch : intent.run && !intent.aiming ? run : walk
    : unit.action === 'course' ? run : unit.action === 'marche' && !unit.crouched ? walk : 0;
  const radius = base * weatherMult(state, 'noiseMult');
  if (radius < 1) return;
  memo.pasA = now + STEP_NOISE;
  ctx.emit({ type: 'noise_made', pos: { ...unit.pos }, radius, unitId: unit.id, cause: 'pas' });
}

/** L'argent trouvé en ville est sale et il est sur lui. Objets et matériaux attendent le retour dans `mission.loot`. */
function pocketLoot(ctx: SimContext): void {
  const { mission } = ctx.state, money = mission?.loot.money ?? 0;
  if (!mission || money <= 0) return;
  mission.loot.money = 0;
  addDirty(ctx, money, 'coup');
}

/** Fin d'une sortie du personnage, juste avant `economy.settleMission`. `sim` remet ensuite la planque. */
export function settlePlayer(ctx: SimContext): void {
  const { state } = ctx;
  const { player, mission } = state;
  if (!mission?.sortie?.player) return;
  pocketLoot(ctx); // ce que le dernier pas vient de rapporter
  player.intent = idleIntent();
  player.velocity = { x: 0, z: 0 };
  player.magazines = {};
  player.bodyId = null;
  if (playerUnit(state)?.life === 'mort' || mission.outcome === 'defaite') {
    loseHeld(ctx);
    const lost = player.cash, until = state.time.now + PLAYER.hospital.duration;
    player.status = { kind: 'hopital', until };
    state.stats.hospitalisations++;
    addDirty(ctx, -lost, 'perte');
    ctx.emit({ type: 'player_status', status: 'hopital', until, lost });
    return;
  }
  ctx.emit({ type: 'player_back', ...depositHaul(ctx) });
}

/** L'arme en main est perdue pour de bon : il se réveille avec la suivante. */
function loseHeld(ctx: SimContext): void {
  const { player } = ctx.state, held = player.weapons[player.slot];
  player.weapons[player.slot] = null;
  player.slot = Math.max(0, player.weapons.findIndex((id) => id !== null)) as WeaponSlot;
  player.man.equipment.arme = player.weapons[player.slot];
  if (held !== null) loseItem(ctx, held);
}

export function checkPlayerCommand(state: GameState, command: PlayerCommand): RejectReason | null {
  const { player } = state;
  switch (command.type) {
    case 'player_intent':
      return playerUnit(state) ? null : 'personnage_indisponible';
    case 'enter_city': {
      if (player.status.kind !== 'libre') return 'personnage_indisponible';
      const { followerIds, streetId, vehicleId } = command;
      if (followerIds.length > PLAYER.followersMax) return 'trop_de_monde';
      return checkOuting(state, streetId, followerIds, vehicleId);
    }
    case 'set_loadout': {
      const ids = command.weapons.filter((id) => id !== null);
      if (new Set(ids).size !== ids.length) return 'objet_equipe';
      for (const id of ids) {
        const item = itemById(state, id);
        if (!item) return 'introuvable';
        if (item.slot !== 'arme') return 'objet_incompatible';
        if (state.men.some((m) => m.equipment.arme === id)) return 'objet_equipe';
      }
      return null;
    }
    case 'player_weapon':
    case 'player_reload':
    case 'player_accessory':
      return checkHand(state, command);
    default:
      return 'pas_encore_disponible';
  }
}

export function applyPlayerCommand(ctx: SimContext, command: PlayerCommand): RejectReason | null {
  const reason = checkPlayerCommand(ctx.state, command);
  if (reason) return reason;
  const { player } = ctx.state;
  switch (command.type) {
    case 'player_intent': {
      const { move, aim, run, crouch, aiming, attack } = command.intent;
      // Un clic plus court qu'un pas compte aussi : l'appui est noté ici, `combat/direct.ts` le consomme.
      if (attack && !player.intent.attack) player.memo.appui = ctx.state.time.now;
      player.intent = { move: { ...move }, aim: aim && { ...aim }, run, crouch, aiming, attack };
      return null;
    }
    case 'enter_city':
      equipOnce(ctx);
      player.magazines = {};
      for (const key of ['appui', 'tenuX', 'tenuZ', 'libreA', 'pasA', 'sortieA']) delete player.memo[key];
      startOuting(ctx, command.streetId, command.followerIds, command.vehicleId);
      ctx.emit({ type: 'player_out', streetId: command.streetId, followerIds: [...command.followerIds] });
      return null;
    case 'set_loadout':
      player.weapons = [...command.weapons];
      player.man.equipment.arme = player.weapons[player.slot];
      return null;
    case 'player_weapon':
    case 'player_reload':
    case 'player_accessory':
      applyHand(ctx, command);
      return null;
    default:
      return 'pas_encore_disponible';
  }
}

/** Ses affaires de départ, à sa première sortie : partie neuve ou venue de la V2. */
function equipOnce(ctx: SimContext): void {
  const { player, items } = ctx.state;
  if (player.memo.equipe === true) return;
  player.memo.equipe = true;
  PLAYER.startGear.forEach((base, i) => {
    if (i >= player.weapons.length || player.weapons[i] !== null) return;
    const item = createItem(ctx, base, 'commun');
    items[item.id] = item;
    player.weapons[i] = item.id;
  });
  player.man.equipment.arme = player.weapons[player.slot];
}
