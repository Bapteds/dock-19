/**
 * Ce que proposent les lieux de service (`map.services`) et un commerçant déjà racketté. Pure.
 * Le détail (choisir les objets, la somme, la voiture) reste à l'interface : ici, un choix prêt à l'emploi par bouton.
 */
import { ACTIONS, FINANCE, GOODS, PLAYER } from '../../data';
import { checkEconomyCommand, lawyerPrice, supplyPrice } from '../economy';
import { isOpen } from '../npc';
import { rectDistance, V4_OPEN } from '../query';
import { isWatchedByOthers } from './outfit';
import { OUTFIT_IDS, SUPPLY_IDS, type Command, type FenceId, type GameState, type Good, type RejectReason, type ServiceDef, type ShopId } from '../types';
import { checkShakedown, fairDues, getMap } from '../world';
import { hasSupply } from './bag';

export interface Offer { id: string; label: string; command: Command; reason: RejectReason | null }

/** Sans objet, pas encore ouvert ou pas encore écrit : rien à montrer. */
const hidden = (reason: RejectReason | null): boolean => reason === 'inutile' || reason === 'verrouille' || reason === 'pas_encore_disponible';
const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;

/**
 * V4. Ce comptoir est ouvert : aux heures de son immeuble, avec quelqu'un pour le tenir. Toujours vrai sans la V4. Pure : pour
 * l'interface, et pour `economy` qui paie. On n'achète rien devant une porte close ; vendre au receleur reste possible.
 */
export function isServiceOpen(state: GameState, service: ServiceDef): boolean {
  if (!V4_OPEN) return true;
  const { buildings } = getMap();
  const host = buildings.reduce((best, b) => (rectDistance(service.pos, b.rect) < rectDistance(service.pos, best.rect) ? b : best));
  return isOpen(state, host.id);
}

export function serviceOffers(state: GameState, service: ServiceDef): Offer[] {
  const { id } = service, offers: Offer[] = [];
  const add = (what: string, label: string, command: Command, reason: RejectReason | null) => {
    if (!hidden(reason)) offers.push({ id: `service:${id}:${what}`, label, command, reason });
  };
  // Fermé : l'achat reste écrit, avec son refus. Ce qui est caché de jour (verrouillé, déjà pris) l'est aussi la nuit.
  const closed = !isServiceOpen(state, service);
  const sell = (what: string, label: string, command: Command, reason: RejectReason | null) => {
    const shut = closed && (reason === 'pas_encore_disponible' || !hidden(reason));
    if (shut || !hidden(reason)) offers.push({ id: `service:${id}:${what}`, label, command, reason: shut ? 'pas_encore_disponible' : reason });
  };
  switch (service.kind) {
    case 'receleur':
      if (service.fenceId) for (const [what, label, goods] of [['sac', 'Vendre', state.player.bag], ['cachette', 'Vendre la réserve :', state.finance.goods]] as const) {
        const goodIds = sellable(service.fenceId, goods);
        if (!goodIds.length) continue;
        const command = { type: 'sell_goods', fenceId: service.fenceId, goodIds } as const;
        add(what, `${label} ${plural(goodIds.length, 'objet')}`, command, checkEconomyCommand(state, command));
      }
      supplies(state, 'receleur', sell);
      break;
    case 'boutique':
      supplies(state, 'boutique', sell);
      for (const outfit of OUTFIT_IDS) {
        if (outfit === state.player.outfit || !hasSupply(state, outfit)) continue;
        add(outfit, `Mettre : ${PLAYER.supplies[outfit].name}`, { type: 'wear', outfit, masked: state.player.masked }, isWatchedByOthers(state) ? 'en_vue' : null);
      }
      break;
    case 'avocat':
      sell('avocat', `Prendre un avocat (${lawyerPrice(state)} $)`, { type: 'hire_lawyer' }, checkEconomyCommand(state, { type: 'hire_lawyer' }));
      break;
    // concessionnaire : `property.propertyInteractions`. hopital : aucune commande ne soigne en ville.
    default:
  }
  return offers;
}

function sellable(fenceId: FenceId, goods: readonly Good[]): number[] {
  const refuses: readonly string[] = FINANCE.fences[fenceId].refuses;
  return goods.filter((g) => !refuses.includes(GOODS[g.kind].family)).map((g) => g.id);
}

function supplies(state: GameState, where: 'receleur' | 'boutique', add: (what: string, label: string, command: Command, reason: RejectReason | null) => void): void {
  for (const supplyId of SUPPLY_IDS) {
    const s = PLAYER.supplies[supplyId];
    if (s.where !== where || hasSupply(state, supplyId) || (supplyId === 'sac' && hasSupply(state, 'grand_sac'))) continue;
    const command = { type: 'buy_supply', supplyId } as const;
    add(supplyId, `Acheter : ${s.name} (${supplyPrice(state, supplyId)} $)`, command, checkEconomyCommand(state, command));
  }
}

/** Commerçant sous protection : la part raisonnable, puis tout ce qu'on peut lui prendre. */
export function collectOffers(state: GameState, shopId: ShopId): Offer[] {
  if (state.shops[shopId].status !== 'protege') return [];
  const [, max] = ACTIONS.collecte.amount;
  const offers: Offer[] = [];
  for (const [what, label, amount] of [['part', 'Encaisser', fairDues()], ['tout', 'Exiger', max]] as const) {
    const command = { type: 'collect_racket', shopId, amount } as const, reason = checkShakedown(state, command);
    if (!hidden(reason)) offers.push({ id: `collecte:${shopId}:${what}`, label: `${label} ${command.amount} $`, command, reason });
  }
  return offers;
}
