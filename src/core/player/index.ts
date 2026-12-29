/**
 * Personnage du joueur : contrôle direct, armes, sac, tenue, défaite. Propriétaire : dev-joueur.
 * Seul module à écrire dans `state.player`. Travail à faire : docs/V3-CONSIGNES.md, « dev-joueur ».
 */
import { COMBAT, PLAYER, WEAPONS } from '../../data';
import { weatherMult } from '../city';
import { directAim, type DirectAim } from '../combat/direct';
import { interruptAct } from '../combat/state';
import { addDirty, createItem, depositHaul, loseItem } from '../economy';
import { settlePhone } from '../phone/device';
import { hideoutsOf } from '../property';
import { angleDelta, civicOf, headingTo, itemById } from '../query';
import {
  PLAYER_ID, SKILL_IDS,
  type GameState, type HeldWeaponId, type Man, type PlayerCommand, type PlayerState, type RejectReason, type SimContext, type Unit, type WeaponSlot,
} from '../types';
import { applyWorldCommand, checkOuting, checkWorldCommand, endOuting, getMap, isWalkable, startOuting, footing } from '../world';
import { announce, applyArrest, checkArrest, drivesOff, isArrested, readCaught, seize } from './arrest';
import { applyBody, checkBody, dropBody, stepBody } from './body';
import { stepFloor } from './floors';
import { stepVault } from './heist';
import { underThreat } from './rank';
import { carsAround, hasSurrendered, idleIntent, intentOf, isDirect, isHeld, movePlayerOn, playerSpeed, playerUnit } from './move';
import { announceOutfit, applyOutfit, checkOutfit } from './outfit';
import { applyHand, checkHand } from './weapons';

export { isServiceOpen } from './services';
export {
  carsAround, hasSurrendered, idleIntent, isDirect, isHeld, movePlayer, playerSpeed, playerUnit, type Blocked, type PlayerBody,
} from './move';
export { sentenceOf } from './arrest';
export { addGood, bagRoom, bagSize, dropKey, giveKey, giveSupply, hasSupply, takeGoods } from './bag';
export { createPredictor, type Predictor } from './predict';
export { vaultPause } from './heist';
export { interactionsOf } from './interactions';
export { TIER, homeLookedAt, mainOffer, rankOffers, underThreat, type Rankable, type Ranked } from './rank';
export type { DirectAim } from '../combat/direct';

// Réglages techniques, sans effet sur l'équilibrage.
/** Secondes entre deux bruits de pas. */
const STEP_NOISE = 0.5;
/** Changement de direction qui reprend la main sur un ordre, en radians. La touche déjà tenue, elle, ne compte pas. */
const NEW_WAY = Math.PI / 6;
/** Un essai de retour tous les N pas, quand il attend ses hommes à la planque : il cherche des chemins. */
const LEAVE_STEPS = 10;

/** Ce que toucherait un coup parti maintenant, et avec quelle chance. Pure, pour la visée à l'écran. null : pas en contrôle direct. */
export function playerAim(state: GameState): DirectAim | null {
  const unit = playerUnit(state);
  return unit && isDirect(state, unit) ? directAim(state, getMap(), unit) : null;
}

/** Notes de `player.memo` qui ne valent que pour une sortie. */
const OUTING_NOTES = ['appui', 'tenuX', 'tenuZ', 'libreA', 'pasA', 'sortieA', 'tombeA', 'tombeX', 'tombeZ', 'rendu', 'etage', 'sens', 'salle', 'salleAvant'] as const;

/** Commandes sans objet dans un lieu public fermé. */
const NO_INSIDE: ReadonlySet<PlayerCommand['type']> = new Set<PlayerCommand['type']>([
  'player_weapon', 'player_reload', 'player_accessory', 'wear', 'drop_good', 'carry_body', 'trunk_body', 'surrender',
]);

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
  announce(ctx);
  announceOutfit(ctx);
  if ((status.kind === 'hopital' || status.kind === 'prison') && state.time.now >= status.until) {
    player.status = { kind: 'libre' };
    ctx.emit({ type: 'player_status', status: 'libre', until: 0, lost: 0 });
  }
  const unit = playerUnit(state);
  if (!unit || !state.mission?.sortie?.player) return;
  readCaught(ctx, unit);
  if (unit.life !== 'actif') {
    delete player.memo.rendu;
    player.velocity.x = player.velocity.z = 0;
    // En prison, c'est l'infirmerie : `justice` finit la séance.
    if (civicOf(state)) return;
    stepBody(ctx, unit);
    pocketLoot(ctx);
    stepFallen(ctx, unit);
    return;
  }
  delete player.memo.tombeA;
  if (hasSurrendered(player) && (unit.vehicleId === null ? takesBack(player) : drivesOff(state, unit))) delete player.memo.rendu;
  // Tenu, il n'obéit plus à un ordre donné en pause, sauf sortir de la voiture.
  if (unit.order && unit.vehicleId === null && (isHeld(player) || takesBack(player))) {
    interruptAct(unit);
    unit.order = null;
    unit.path = [];
  }
  stepVault(ctx, unit, () => underThreat(state));
  const intent = intentOf(state);
  if (isDirect(state, unit)) {
    const body = { pos: unit.pos, velocity: player.velocity, heading: unit.heading };
    movePlayerOn(footing(state, map, unit.pos), body, intent, playerSpeed(state, unit, intent), ctx.dt, carsAround(state, unit.pos));
    unit.heading = body.heading;
    unit.crouched = intent.crouch;
    if (!isHeld(player)) {
      player.memo.tenuX = intent.move.x;
      player.memo.tenuZ = intent.move.z;
      player.memo.libreA = state.time.now;
    }
  } else player.velocity.x = player.velocity.z = 0;
  stepBody(ctx, unit);
  stepFloor(ctx, unit);
  footsteps(ctx, unit);
  pocketLoot(ctx);
}

/**
 * À terre, ou déjà ramené à la planque. La sortie finit dès que tout le monde est là. Si plus personne ne s'occupe de lui
 * (couché dans une voiture arrêtée, où le compte à rebours de `combat` attend, ou hommes restés au loin), elle finit quand
 * même après le même délai : jamais d'attente sans fin. Porté ou conduit, il bouge : on lui laisse le temps.
 */
function stepFallen(ctx: SimContext, unit: Unit): void {
  const { state } = ctx, { memo } = state.player, { now, tick } = state.time;
  if (unit.life === 'parti' && tick % LEAVE_STEPS === 0 && !checkWorldCommand(state, { type: 'extract' })) {
    applyWorldCommand(ctx, { type: 'extract' });
    return;
  }
  // Au début du pas, `pos` et la dernière place retenue diffèrent s'il a été déplacé au pas d'avant.
  if (typeof memo.tombeA !== 'number' || memo.tombeX !== unit.pos.x || memo.tombeZ !== unit.pos.z) {
    Object.assign(memo, { tombeA: now, tombeX: unit.pos.x, tombeZ: unit.pos.z });
  }
  if (now - Number(memo.tombeA) > COMBAT.down.duration) endOuting(ctx);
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
  const { velocity, memo } = player, intent = intentOf(state), now = state.time.now;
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
  dropBody(ctx);
  settlePhone(ctx);
  for (const key of OUTING_NOTES) delete player.memo[key];
  // V4. Fin d'une scène au tribunal ou en prison : ni hôpital, ni butin, ni saisie.
  if (mission.sortie.civic) return;
  // Arrêté : ni hôpital ni retour. Tant qu'il n'a pas choisi, il reste `arrete` à la planque.
  if (isArrested(player)) { seize(ctx); return; }
  const unit = playerUnit(state);
  // Ramené à la planque, il est sauvé s'il reste un homme pour s'occuper de lui, même pas encore rentré.
  const saved = unit?.life === 'parti' && mission.units.some((u) => u.faction === 'equipe' && u !== unit && (u.life === 'actif' || u.life === 'parti'));
  if (!saved && (unit?.life === 'mort' || mission.outcome === 'defaite')) {
    loseHeld(ctx);
    const lost = player.cash, until = state.time.now + PLAYER.hospital.duration;
    player.status = { kind: 'hopital', until };
    state.stats.hospitalisations++;
    addDirty(ctx, -lost, 'perte');
    // Les objets volés ne sont pas perdus : ils vont dans la cachette.
    depositHaul(ctx);
    ctx.emit({ type: 'player_status', status: 'hopital', until, lost });
    return;
  }
  // Il rentre sans bilan : ce qu'il a appris en cambriolant se dit à son retour.
  const line = ctx.state.report?.men.find((l) => l.manId === PLAYER_ID);
  ctx.emit({
    type: 'player_back', ...depositHaul(ctx), burglary: line?.xp.effraction ?? 0,
    level: line?.levelUps.includes('effraction') ? ctx.state.player.man.skills.effraction.level : null,
  });
}

/** L'arme en main est perdue pour de bon : il se réveille avec la suivante. Sa protection et son accessoire suivent la même règle. */
function loseHeld(ctx: SimContext): void {
  const { player } = ctx.state, held = player.weapons[player.slot];
  player.weapons[player.slot] = null;
  player.slot = Math.max(0, player.weapons.findIndex((id) => id !== null)) as WeaponSlot;
  player.man.equipment.arme = player.weapons[player.slot];
  if (held !== null) loseItem(ctx, held);
  for (const slot of ['protection', 'accessoire'] as const) {
    const worn = player.man.equipment[slot];
    player.man.equipment[slot] = null;
    if (worn !== null) loseItem(ctx, worn);
  }
}

export function checkPlayerCommand(state: GameState, command: PlayerCommand): RejectReason | null {
  const { player } = state;
  // V4. Au tribunal et en prison, rien dans les mains ni dans les poches.
  if (civicOf(state) && NO_INSIDE.has(command.type)) return 'mauvaise_phase';
  switch (command.type) {
    case 'player_intent':
      return playerUnit(state) ? null : 'personnage_indisponible';
    case 'enter_city': {
      if (player.status.kind !== 'libre') return 'personnage_indisponible';
      const { followerIds, streetId, vehicleId, propertyId } = command;
      if (followerIds.length > PLAYER.followersMax) return 'trop_de_monde';
      // Vendu, saisi ou loué depuis : on n'en part plus.
      if (propertyId !== undefined && !hideoutsOf(state).includes(propertyId)) return 'introuvable';
      return checkOuting(state, streetId, followerIds, vehicleId, propertyId);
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
      // Même règle que pour un homme : un bouclier prend une main.
      const base = itemById(state, command.weapons[player.slot])?.base as HeldWeaponId | undefined;
      if (base && itemById(state, player.man.equipment.accessoire)?.base === 'bouclier' && WEAPONS[base].twoHanded) return 'objet_incompatible';
      return null;
    }
    case 'player_weapon':
    case 'player_reload':
    case 'player_accessory':
      return checkHand(state, command);
    case 'wear':
    case 'drop_good':
      return checkOutfit(state, command);
    case 'carry_body':
    case 'drop_body':
    case 'trunk_body':
      return checkBody(state, command);
    case 'surrender':
    case 'choose_sentence':
      return checkArrest(state, command);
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
      for (const key of OUTING_NOTES) delete player.memo[key];
      startOuting(ctx, command.streetId, command.followerIds, command.vehicleId, command.propertyId);
      ctx.emit({ type: 'player_out', streetId: ctx.state.mission?.streetId ?? command.streetId, followerIds: [...command.followerIds] });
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
    case 'wear':
    case 'drop_good':
      applyOutfit(ctx, command);
      return null;
    case 'carry_body':
    case 'drop_body':
    case 'trunk_body':
      applyBody(ctx, command);
      return null;
    case 'surrender':
    case 'choose_sentence':
      applyArrest(ctx, command);
      return null;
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
