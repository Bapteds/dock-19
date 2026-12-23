/**
 * Personnage du joueur : contrôle direct, armes, sac, tenue, défaite. Propriétaire : dev-joueur.
 * Seul module à écrire dans `state.player`. Travail à faire : docs/V3-CONSIGNES.md, « dev-joueur ».
 */
import { PLAYER } from '../../data';
import { addDirty, createItem, depositHaul } from '../economy';
import { itemById } from '../query';
import {
  PLAYER_ID, SKILL_IDS,
  type GameState, type Interaction, type Man, type PlayerCommand, type PlayerState, type RejectReason, type SimContext,
} from '../types';
import { checkOuting, isWalkable, startOuting } from '../world';
import { idleIntent, isDirect, movePlayer, playerSpeed, playerUnit } from './move';

export { idleIntent, isDirect, movePlayer, playerSpeed, playerUnit, type Blocked, type PlayerBody } from './move';
export { addGood, bagRoom, bagSize, dropKey, giveKey, giveSupply, hasSupply, takeGoods } from './bag';
export { createPredictor, type Predictor } from './predict';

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
  // Bouger ou attaquer reprend la main sur un ordre donné en pause.
  const { intent } = player;
  if (unit.order && unit.vehicleId === null && (intent.attack || intent.move.x !== 0 || intent.move.z !== 0)) {
    unit.order = null;
    unit.path = [];
  }
  if (isDirect(state, unit)) {
    const body = { pos: unit.pos, velocity: player.velocity, heading: unit.heading };
    const cell = { cx: 0, cz: 0 };
    movePlayer(body, intent, playerSpeed(unit, intent, player.bodyId !== null),
      (cx, cz) => { cell.cx = cx; cell.cz = cz; return !isWalkable(state, map, cell); }, ctx.dt);
    unit.heading = body.heading;
    unit.crouched = intent.crouch;
  } else player.velocity.x = player.velocity.z = 0;
  pocketLoot(ctx);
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
    // À faire (dev-joueur) : arme en main perdue, voir le document de design, partie 1.
    const lost = player.cash, until = state.time.now + PLAYER.hospital.duration;
    player.status = { kind: 'hopital', until };
    state.stats.hospitalisations++;
    addDirty(ctx, -lost, 'perte');
    ctx.emit({ type: 'player_status', status: 'hopital', until, lost });
    return;
  }
  ctx.emit({ type: 'player_back', ...depositHaul(ctx) });
}

/** Actions possibles autour de lui, la plus proche d'abord. Pure. À faire : réunit aussi celles de `world/home`, `npc`, `property`. */
export function interactionsOf(_state: GameState): Interaction[] {
  return [];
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
      player.intent = { move: { ...move }, aim: aim && { ...aim }, run, crouch, aiming, attack };
      return null;
    }
    case 'enter_city':
      equipOnce(ctx);
      player.magazines = {};
      startOuting(ctx, command.streetId, command.followerIds, command.vehicleId);
      ctx.emit({ type: 'player_out', streetId: command.streetId, followerIds: [...command.followerIds] });
      return null;
    case 'set_loadout':
      player.weapons = [...command.weapons];
      player.man.equipment.arme = player.weapons[player.slot];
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
