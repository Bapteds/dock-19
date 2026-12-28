/**
 * Le vendeur pendant l'essai d'une voiture. `property` le fait monter et décide quand l'essai finit (`unit.memo.essai`) ; ici, c'est le même homme qu'au comptoir, il a vu
 * le visage du client, et une arme le fait sauter de la voiture. Sorti pour de bon, il devient un témoin comme un autre ; l'essai rendu, il retourne à son comptoir.
 * `unit.memo.vendeur` : l'employé qu'il est. `unit.memo.menace` : on s'en est pris à lui, avec une `arme` ou d'un `coup`.
 */
import { NPC } from '../../../data';
import { giveOrder } from '../../combat';
import { distance, isActive } from '../../query';
import type { GameEvent, Unit, VenueDef } from '../../types';
import { sheetLayout } from '../../world/sheet';
import { createMind, sees, type Scene } from '../common';
import { alarm, isAimedAt } from '../react';
import { noteSight } from '../witness';
import { absent, ban } from './rules';
import { crewOf, identityOf, type Worker } from './staff';

// Réglages techniques.
/** Un coup de feu de l'équipe à cette distance de lui, en mètres. */
const CLOSE_SHOT = 12;
/** Personne au comptoir après qu'il s'est enfui, en secondes. */
const GONE = 600;

const workerOf = (s: Scene, venue: VenueDef): Worker | null => {
  const { state, map } = s.ctx, tower = map.towers.find((t) => t.id === venue.id), layout = venue.indoor && tower ? sheetLayout(tower, 0).venue : null;
  const crew = crewOf(state, venue, layout?.counters ?? venue.outside, layout?.shops ?? []).filter((w) => w.folk === 'employe');
  return crew.find((w) => w.counter?.use === 'voiture') ?? crew[0] ?? null;
};
/** Il est dans la voiture, ou en revient : on ne le remplace pas. */
export const isOut = (s: Scene, workerId: string): boolean => s.mission.units.some((u) => u.memo.vendeur === workerId && isActive(u));

/** Un pas, avant les têtes. `events` : le pas précédent. */
export function stepSeller(s: Scene, events: readonly GameEvent[]): void {
  for (const u of s.mission.units) {
    const how = u.memo.essai;
    if (how === undefined || !isActive(u)) continue;
    if (u.memo.vendeur === undefined) { if (how === 'assis') board(s, u); return; }
    if (how === 'assis') {
      const threat = u.memo.menace === undefined ? threatOn(s, u, events) : null;
      if (threat) {
        u.memo.menace = threat;
        giveOrder(s.ctx, u.id, { type: 'descendre' });
      }
    } else if (u.vehicleId === null) {
      if (how === 'fuit') flees(s, u); else comesBack(s, u);
    }
    // `mission.units` a pu changer.
    return;
  }
}
/**
 * On s'en prend à lui : une arme pointée, un tir de l'équipe tout près, ou un coup reçu, à mains nues ou non. Un choc de la voiture blesse aussi ses passagers : ce n'est
 * pas une menace, l'essai continue.
 */
function threatOn(s: Scene, u: Unit, events: readonly GameEvent[]): 'arme' | 'coup' | null {
  const ours = (id: number | null) => s.team.find((o) => o.id === id);
  if (s.team.some((o) => o.vehicleId === null && isAimedAt(s.ctx.state, o, u)) || events.some((e) => e.type === 'shot' && ours(e.shooterId) && distance(e.from, u.pos) <= CLOSE_SHOT)) return 'arme';
  const by = events.flatMap((e) => (e.type === 'unit_hit' && e.unitId === u.id ? [ours(e.attackerId)] : [])).find((o) => o && o.vehicleId === null);
  return by ? (isArmed(by) ? 'arme' : 'coup') : null;
}
const isArmed = (o: Unit): boolean => o.weapon.id !== 'poings';

/** L'essai commence : celui du comptoir et le passager sont le même homme. */
function board(s: Scene, u: Unit): void {
  const { state, map } = s.ctx, test = state.estate.testDrive, venue = map.venues?.find((v) => v.dealerId !== undefined && v.dealerId === test?.dealerId), w = venue && workerOf(s, venue);
  if (!venue || !w) { u.memo.vendeur = ''; return; }
  const { name, model } = identityOf(w, venue), stood = Object.values(s.npc.minds).find((m) => m.residentId === w.id);
  Object.assign(u, { name, model });
  Object.assign(u.memo, { vendeur: w.id, lieu: venue.id });
  // Il lui a parlé en face.
  if (!state.player.masked) u.memo.visage = true;
  if (!stood) return;
  delete s.npc.minds[stood.unitId];
  s.mission.units = s.mission.units.filter((o) => o.id !== stood.unitId);
}
/** Rendue : il repart vers son comptoir. Au Salon, `property` le fait rentrer. */
function comesBack(s: Scene, u: Unit): void {
  const venue = s.ctx.map.venues?.find((v) => v.id === u.memo.lieu), w = venue && !venue.indoor && s.npc.memo.ve_lieu === venue.id ? workerOf(s, venue) : null;
  if (!venue || !w || w.id !== u.memo.vendeur) return;
  const { memo } = createMind(s, u, identityOf(w, venue).temper, w.id, false);
  Object.assign(memo, { lieu: 'employe', rang: w.rank, ...(w.counter ? { comptoir: w.counter.id } : {}) });
  forget(u);
}
/** Laissé dehors, ou menacé : il a vu qui et quoi. */
function flees(s: Scene, u: Unit): void {
  const { ctx } = s, id = String(u.memo.vendeur), venue = ctx.map.venues?.find((v) => v.id === u.memo.lieu), w = venue && workerOf(s, venue);
  const mind = createMind(s, u, venue && w ? identityOf(w, venue).temper : 'cooperatif', id || null, false);
  // Il ne crie à l'arme que s'il en a vu une : pointée sur lui, ou dans une main qu'il voit.
  const armed = u.memo.menace === 'arme' || s.team.some((o) => o.vehicleId === null && isArmed(o) && distance(o.pos, u.pos) <= NPC.vision.range && sees(s, u.pos, o.pos));
  if (u.memo.visage === true) mind.memo.vuVisage = true;
  // Peureux ou non, on lui a pris une voiture : le danger passé, il appelle. Sauf si on l'a fait taire.
  mind.memo.victime = true;
  noteSight(ctx.state, ctx.map, mind.memo, u.pos);
  if (s.player) mind.look = { ...s.player.pos };
  if (venue && mind.memo.vuVisage === true) ban(ctx, venue.id);
  if (id) absent(ctx, id, GONE);
  forget(u);
  alarm(s, mind, u, armed ? 'arme' : 'vue');
}
function forget({ memo }: Unit): void {
  for (const key of ['essai', 'essaiA', 'vendeur', 'visage', 'menace', 'lieu']) delete memo[key];
}
