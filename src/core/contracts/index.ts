/**
 * V4. Contrats, commanditaires, cibles, vengeances. Propriétaire : dev-contrats. Seul module à écrire dans `state.contracts`.
 * Appelé seulement si `V4_OPEN`.
 */
import { CONTRACTS } from '../../data';
import {
  CLIENT_IDS, type ClientId, type ClientState, type Contract, type ContractCommand, type ContractsState, type EntityId, type GameState,
  type Interaction, type RejectReason, type SimContext, type Vec2,
} from '../types';

export function newContracts(): ContractsState {
  const clients = Object.fromEntries(CLIENT_IDS.map((id): [ClientId, ClientState] => [
    id, { relation: CONTRACTS.clients[id].relation, done: 0, failed: 0, betrayed: false, nextAt: 0 },
  ])) as Record<ClientId, ClientState>;
  return { list: [], clients, seen: [], vengeances: [], nextOfferAt: 0, history: [], memo: {} };
}
export function contractById(state: GameState, id: EntityId): Contract | null {
  return state.contracts.list.find((c) => c.id === id) ?? null;
}
/** Points à montrer sur la carte : seulement ce que le joueur sait de la cible à cette heure, et où rendre compte. */
export function contractMarks(_state: GameState): { contractId: EntityId; what: 'cible' | 'rendu' | 'menace'; pos: Vec2; label: string }[] {
  return [];
}
/** Touche E : observer la cible, lui parler, remettre la preuve ou l'homme. */
export function contractInteractions(_state: GameState): Interaction[] {
  return [];
}
export function checkContractCommand(_state: GameState, _command: ContractCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyContractCommand(ctx: SimContext, command: ContractCommand): RejectReason | null {
  return checkContractCommand(ctx.state, command);
}
/** Un pas, après `crime` : offres, délais, routine de la cible, vengeances. */
export function stepContracts(_ctx: SimContext): void {}
