/**
 * V4. Contrats, commanditaires, cibles, vengeances. Propriétaire : dev-contrats. Seul module à écrire dans `state.contracts`.
 * Appelé seulement si `V4_OPEN`.
 *
 * `board.ts` : propositions, délais, paie. `generator.ts` : la suite des 12 contrats écrits. `target.ts` : cible et gardes en ville.
 * `handover.ts` : où rendre compte, et le temps de route. `work.ts` : approches, commandes, touche E. `vengeance.ts` : les proches. `fight.ts` : gardes et hommes envoyés.
 */
import { COMBAT, CONTRACTS } from '../../data';
import { distance, unitById } from '../query';
import {
  CLIENT_IDS, type ClientId, type ClientState, type Contract, type ContractCommand, type ContractsState, type EntityId, type GameState,
  type Interaction, type RejectReason, type SimContext, type Vec2,
} from '../types';
import { stepBoard } from './board';
import { MORE } from './config';
import { PERIOD, num, stepDismissed, town } from './common';
import { stepHandover } from './handover';
import { finishJob, leaveScene, provoke, stepTarget, targetDead } from './target';
import { applyAnswer, checkAnswer, hearDeaths, stepVengeances, threatMarks } from './vengeance';
import { applyWork, checkWork, conclude, stepWork, workInteractions, workMarks } from './work';

/** Pour l'interface : ce que le contrat paierait à cet instant, et la chance qu'une réponse suffise. */
export { payOf } from './board';
export { betrayPay, betrayalSilence } from './work';
export { habitOf } from './common';
/** Pour `phone.appointmentsOf` : le commanditaire qui attend le joueur dans un lieu. */
export { handoversOf } from './handover';
export { answersOf, chanceOf } from './vengeance';

export function newContracts(): ContractsState {
  const clients = Object.fromEntries(CLIENT_IDS.map((id): [ClientId, ClientState] => [
    id, { relation: CONTRACTS.clients[id].relation, done: 0, failed: 0, betrayed: false, nextAt: 0 },
  ])) as Record<ClientId, ClientState>;
  return { list: [], clients, seen: [], vengeances: [], nextOfferAt: 0, history: [], memo: {} };
}
export function contractById(state: GameState, id: EntityId): Contract | null {
  return state.contracts.list.find((c) => c.id === id) ?? null;
}
/** Points à montrer sur la carte : seulement ce que le joueur sait de la cible à cette heure, et où rendre compte. `menace` : l'id est celui de la vengeance. */
export function contractMarks(state: GameState): { contractId: EntityId; what: 'cible' | 'rendu' | 'menace'; pos: Vec2; label: string }[] {
  return [...workMarks(state), ...threatMarks(state)];
}
/** Touche E : lui parler, jouer sur sa faiblesse, le prévenir, remettre la preuve ou l'homme. Observer se fait en restant en vue. */
export function contractInteractions(state: GameState): Interaction[] {
  return workInteractions(state);
}
export function checkContractCommand(state: GameState, command: ContractCommand): RejectReason | null {
  return command.type === 'answer_vengeance' ? checkAnswer(state, command) : checkWork(state, command);
}
export function applyContractCommand(ctx: SimContext, command: ContractCommand): RejectReason | null {
  return command.type === 'answer_vengeance' ? applyAnswer(ctx, command) : applyWork(ctx, command);
}

/** Coups, tirs, chutes et menaces de ce pas, pour les contrats en cours. */
function hear(ctx: SimContext, open: readonly Contract[]): void {
  const { state } = ctx;
  for (const e of [...ctx.events]) {
    switch (e.type) {
      case 'unit_hit': {
        const c = open.find((o) => o.unitIds.includes(e.unitId));
        if (c && unitById(state, e.attackerId)?.faction === 'equipe') provoke(ctx, c);
        break;
      }
      case 'shot':
        if (e.faction !== 'equipe') break;
        for (const c of open) if (c.unitIds.some((id) => { const u = unitById(state, id); return u && distance(u.pos, e.from) <= MORE.scene.hearRange * e.noise; })) provoke(ctx, c);
        break;
      case 'unit_down':
      case 'unit_revived': {
        const c = open.find((o) => o.memo.cible === e.unitId);
        if (!c) break;
        c.memo.aTerre = e.type === 'unit_down';
        if (e.type === 'unit_down') c.memo.tombeA = Math.round(state.time.now);
        c.memo.parJoueur = e.type === 'unit_down' && e.killerFaction === 'equipe';
        break;
      }
      case 'unit_died': {
        const c = open.find((o) => o.memo.cible === e.unitId);
        if (c) targetDead(ctx, c, e.killerFaction === 'equipe', e.pos);
        break;
      }
      case 'demand_met': {
        // Obtenu à la façon de n'importe quel habitant, en le visant : cela compte aussi.
        const c = open.find((o) => o.memo.cible === e.unitId && o.status === 'accepte' && o.memo.fait !== true);
        if (c && ((c.goal === 'faire_peur' && e.what !== 'argent') || (c.goal === 'faire_partir' && e.what === 'partir'))) {
          c.approach ??= 'frontale';
          finishJob(ctx, c);
        }
        break;
      }
      default:
    }
  }
}

/** Un pas, après `crime` : offres, délais, routine de la cible, vengeances. */
export function stepContracts(ctx: SimContext): void {
  const { state } = ctx, { contracts, time } = state, mission = town(state);
  const open = contracts.list.filter((c) => c.status === 'accepte');
  if (open.length) hear(ctx, open);
  for (const c of open) if (c.status === 'accepte') { stepHandover(ctx, c); conclude(ctx, c); }
  hearDeaths(ctx);
  stepBoard(ctx);
  for (const c of open) {
    if (c.status !== 'accepte') continue;
    if (!mission) { if (c.unitIds.length || num(c.memo, 'cible', -1) >= 0) leaveScene(ctx, c); continue; }
    if (typeof c.memo.agitA === 'number') stepWork(ctx, c);
    if (c.status === 'accepte' && (time.tick + c.id) % PERIOD === 0) stepTarget(ctx, mission, c);
  }
  stepVengeances(ctx);
  if (time.tick % PERIOD === 0) stepDismissed(ctx, mission, COMBAT.vision.range);
}
