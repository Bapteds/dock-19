/**
 * Ce que la touche « Agir » propose. La simulation donne la liste (`interactionsOf`) ; ici on y ajoute ce qui ouvre un écran
 * (services, biens, commerçants) et le butin du meuble ouvert, trié. Le classement, lui, est à `player/rank.ts`.
 */
import { cellCenter, distance, isActive, rectDistance, vehicleById } from '../core/query';
import { isVault } from '../core/player/heist';
import { isEmptied } from '../core/world/prizes';
import { bagRoom, interactionsOf, rankOffers, underThreat, type Ranked } from '../core/player';
import { checkCommand } from '../core/sim';
import { fromHome, homeById, homeFacts, interiorOf, toHome } from '../core/world';
import { type Command, type ContainerKind, type EntityId, type EntryWay, type FurnitureLoot, type GameState, type Good, type Interaction, type LootContainer, type Order, type RejectReason, type ServiceDef, type Unit, type Vec2 } from '../core/types';
import { AI, COMBAT, GOODS, PLAYER, SHOPS } from '../data';
import { MORE } from '../core/contracts/config';
import { openAffairs } from './affairs';
import { openVengeance } from './contracts';
import { hero } from './direct';
import { keyLabel } from './keyboard';
import { openProperty } from './estate';
import { openPrison } from './prison';
import { openRacket, openService } from './services';
import { store } from './store';
import { SERVICE_NAMES, VAULT_ALONE, itemData, money } from './text';
import { openLift } from './tower';
import { closedNote, serviceNote } from './text-v4';
import { dealerOffers } from './dealers';
import { counterOffers, shutterLabel } from './venues';
import { taxiOffer } from './taxi';

export interface Offer extends Omit<Interaction, 'command'> {
  /** null : la touche ouvre un écran. */
  command: Command | null;
  open?: () => void;
  /** Commande du même genre, quand la touche ouvre un écran : le classement la range avec elle. */
  like?: Command;
  /** Pourquoi pas maintenant, quand la phrase du refus ne suffit pas. */
  note?: string;
  /** Écrit en plus petit à côté : un prix. */
  price?: string;
}
/** Ce qu'on vient prendre dans les trois gros coups. */
const PRIZES: ReadonlySet<string> = new Set<ContainerKind>(['wagon', 'casier_banque', 'lot_encheres']);
const boxOf = (state: GameState, id: EntityId): LootContainer | null => state.mission?.containers.find((b) => b.id === id) ?? null;
/** Secondes qui restent à la porte de la salle des coffres. null : ce n'est pas elle, ou elle est ouverte. `unit` : celui qui l'ouvre, à son allure, la même que `combat/aid.ts`. */
export function vaultLeft(state: GameState, order: Order | null, unit: Unit): number | null {
  const box = order?.type === 'ramasser' ? boxOf(state, order.containerId) : null;
  if (!box || box.opened || !isVault(state, store.api.map, box)) return null;
  return Math.ceil((box.openTime * (1 - box.progress)) / (1 + COMBAT.interact.skillSpeedPerLevel * unit.stats.skills.debrouille));
}
/** Un délit, dit comme tel avant de le faire : prendre, forcer, menacer. Chez lui, fouiller n'en est pas un. */
export function isCrime(state: GameState, { command, like, label }: Offer): boolean {
  const c = command ?? like;
  switch (c?.type) {
    case 'take_display_car': case 'demand': return true;
    // Proposer sa protection n'est pas une menace.
    case 'racket': return c.deal === 'menace';
    case 'enter_home': return c.way !== 'cle' && homeFacts(state, c.homeId)?.owned !== true;
    case 'search_furniture': case 'take_good': case 'cut_alarm': return !!state.homes.active && homeFacts(state, state.homes.active.homeId)?.owned !== true;
    case 'order': {
      const { order } = c;
      if (order.type === 'ramasser') { const box = boxOf(state, order.containerId); return !!box && (PRIZES.has(box.kind) || isVault(state, store.api.map, box)); }
      return order.type === 'monter' && label.startsWith('Voler');
    }
    default: return false;
  }
}
const REACH = PLAYER.interactDistance;
/** Une caisse, un casier ou un lot sous sa main, que le combat lui interdit : sans un mot, on croit le jeu en panne. */
export function heldByFight(state: GameState, me: Unit): boolean {
  if (!isActive(me) || me.vehicleId !== null || me.order || !state.mission?.sortie || !underThreat(state)) return false;
  return state.mission.containers.some((b) => {
    const at = cellCenter(b.cell);
    return !b.opened && (at.level ?? 0) === (me.pos.level ?? 0) && distance(me.pos, at) <= REACH && (at.level === undefined || PRIZES.has(b.kind) || isVault(state, store.api.map, b));
  });
}
/** Un comptoir se voit d'un peu plus loin qu'une portière. */
const COUNTER = REACH + 0.8;

/** Commandes qui se décident devant un écran, jamais d'un seul appui : on n'achète pas une villa par erreur. */
const HERE = new Set<Command['type']>(['use_venue', 'test_drive', 'take_display_car', 'sell_wreck']);
const ON_SCREEN = new Set<Command['type']>([
  'buy_property', 'sell_property', 'squat_property', 'leave_squat', 'set_property_use', 'renovate_property', 'accept_tenant', 'answer_tenant', 'evict_tenant',
  'squat_works', 'squat_power', 'squat_occupants', 'set_rent', 'tenant_service',
  'buy_car', 'sell_goods', 'buy_supply', 'hire_lawyer', 'collect_racket',
]);
/** V4 : trahir, répondre à une vengeance, toucher à un dossier ou tenter l'évasion se décident devant l'écran qui en dit le prix. */
function screenOf(command: Command): (() => void) | null {
  switch (command.type) {
    case 'betray_contract': case 'accept_contract': case 'set_approach': { const { contractId } = command; return () => openAffairs('contrats', { contractId }); }
    case 'case_action': { const { caseId } = command; return () => openAffairs('dossiers', { caseId }); }
    case 'answer_vengeance': { const { vengeanceId } = command; return () => openVengeance(vengeanceId); }
    case 'prison_act': return command.act === 's_evader' ? openPrison : null;
    default: return null;
  }
}
/** Refus qui veulent dire « rien à proposer », pas « presque possible ». */
const SILENT = new Set<RejectReason>(['pas_encore_disponible', 'inutile', 'introuvable', 'hors_de_portee', 'mauvaise_phase', 'verrouille', 'personnage_indisponible']);

export const LOOT_NAMES: Record<FurnitureLoot, string> = {
  rangement: 'Fouiller le meuble', vetements: 'Fouiller l\'armoire', electronique: 'Fouiller le meuble télé', bureau: 'Fouiller le bureau',
  cuisine: 'Fouiller les placards', vitrine: 'Ouvrir la vitrine', caisse: 'Ouvrir la caisse', coffre: 'Ouvrir le coffre',
};
export const WAY_NAMES: Record<EntryWay, string> = { cle: 'Ouvrir avec la clé', crochetage: 'Crocheter la serrure', fenetre: 'Passer par la fenêtre', force: 'Forcer la porte' };

/** Service devant lequel il se tient. */
export function serviceNear(at: Vec2): ServiceDef | null {
  let best: ServiceDef | null = null, gap = COUNTER;
  for (const s of store.api.map.services) {
    const d = distance(s.pos, at);
    if (d < gap) { best = s; gap = d; }
  }
  return best;
}
/** Meuble ouvert à portée, avec ce qui reste dedans. */
export function openFurniture(state: GameState, at: Vec2): { index: number; goods: Good[]; pos: Vec2 } | null {
  const { active } = state.homes;
  if (!active) return null;
  const { map } = store.api, plan = interiorOf(map, active.homeId), home = homeById(map, active.homeId);
  if (!home) return null;
  // Les meubles d'un appartement sont sur le plan de l'immeuble, pas sur la carte.
  const here = toHome(map, home, at);
  let best: { index: number; goods: Good[]; pos: Vec2 } | null = null, gap = REACH + 0.2;
  for (const s of active.searches) {
    const f = s.opened && s.goods.length ? plan?.furniture.find((x) => x.index === s.index) : undefined;
    if (!f) continue;
    const d = rectDistance(here, f.rect);
    if (d < gap) { best = { index: s.index, goods: s.goods, pos: fromHome(map, home, { x: f.rect.cx + f.rect.w / 2, z: f.rect.cz + f.rect.d / 2 }) }; gap = d; }
  }
  return best;
}
/** Du plus rentable au moins rentable par place, ceux qui tiennent d'abord. */
export function ranked(state: GameState, goods: readonly Good[]): Good[] {
  const room = bagRoom(state), fits = (g: Good) => Number(GOODS[g.kind].size <= room);
  return [...goods].sort((a, b) => fits(b) - fits(a) || b.value / GOODS[b.kind].size - a.value / GOODS[a.kind].size || a.id - b.id);
}

/** Un seul appui paie : ce qu'il achète et la somme sont écrits avant. */
function priceOf(state: GameState, eventId: EntityId): string | null {
  const e = state.city.events.find((x) => x.id === eventId);
  if (!e?.cost) return null;
  return `${e.kind === 'vendeur' && e.item ? `Acheter : ${itemData(e.item.base).name}` : 'Payer l\'indic'}, ${money(e.cost.money)}`;
}

/** Discret, donc seul : ses propres hommes comptent aussi parmi ceux qui regardent. */
function watcher(state: GameState, me: Unit): string {
  const near = state.mission!.units.some((u) => u.faction === 'equipe' && u !== me && isActive(u) && distance(u.pos, me.pos) <= MORE.act.aloneRange);
  return near ? `Viens seul : ${keyLabel('tenir')} laisse tes hommes sur place` : 'Quelqu\'un te regarde';
}

/** Dans un immeuble, le refus a sa raison à lui : rien n'est « à débloquer ». */
function doorNote({ command: c, reason }: Interaction): string | null {
  if (c.type === 'take_floor') return reason === 'verrouille' ? 'Fermé la nuit' : reason === 'en_vue' ? 'Le gardien te barre le passage' : null;
  return null;
}

/** Classées, la meilleure d'abord : l'ordre et ce qu'on retire viennent de `player/rank.ts`, le seul classement du jeu. */
export function offers(state: GameState, me: Unit): (Offer & Ranked)[] {
  if (!isActive(me) || me.vehicleId !== null) return [];
  const out: Offer[] = [];
  const doors = new Set<string>();
  const box = openFurniture(state, me.pos);
  if (box) {
    for (const g of ranked(state, box.goods)) {
      const command: Command = { type: 'take_good', index: box.index, goodId: g.id };
      out.push({ id: `prendre:${g.id}`, label: `Prendre : ${GOODS[g.kind].name}`, pos: box.pos, command, reason: checkCommand(state, command) });
    }
  }
  const service = serviceNear(me.pos);
  // L'hôpital ne propose rien : on y est amené.
  const shutter = service && service.kind !== 'receleur' ? serviceNote(state, service) : null;
  if (service && service.kind !== 'hopital') out.push({ id: `service:${service.id}`, label: SERVICE_NAMES[service.kind](service.fenceId), pos: service.pos, command: null, open: () => openService(service), reason: shutter ? 'pas_encore_disponible' : null, note: shutter ?? undefined });
  out.push(...dealerOffers(state, me), ...counterOffers(state));
  const cab = taxiOffer(state);
  if (cab) out.push(cab);
  for (const it of interactionsOf(state)) {
    // Une boutique à rideau n'a pas de porte. « Rentrer », « Arrêter » et les autres gardent leur mot.
    const word = shutterLabel(state, it.command), i = word ? { ...it, label: word } : it;
    // Vendeurs et comptoirs : déjà proposés, avec leur petite fiche.
    if (HERE.has(i.command.type) || (i.command.type === 'buy_car' && i.command.dealerId)) continue;
    // Déjà proposés plus haut, triés, ou à choisir devant le comptoir.
    if (i.command.type === 'take_good' || i.id.startsWith('service:')) continue;
    // Rideau baissé : une seule ligne le dit, plus bas.
    if (i.command.type === 'racket' && i.reason === 'pas_encore_disponible') continue;
    // Un seul choix pour tous les étages : le tableau s'ouvre à côté de lui.
    if (i.command.type === 'take_floor' && i.command.by === 'ascenseur') {
      const id = `ascenseur:${i.command.towerId}`;
      if (!out.some((o) => o.id === id)) out.push({ ...i, id, label: 'Prendre l\'ascenseur', command: null, like: i.command, open: openLift, ...(i.reason && doorNote(i) ? { note: doorNote(i)! } : {}) });
      continue;
    }
    // Logement fermé : E frappe, et rien de plus.
    if (i.command.type === 'enter_home' && i.reason === 'verrouille' && i.id.startsWith('immeuble:')) { out.push({ ...i, label: 'Porte fermée', note: i.label }); continue; }
    const why = i.reason && doorNote(i);
    if (why) { out.push({ ...i, note: why }); continue; }
    // Déjà ouvert, le sac était plein : il n'y a plus qu'à ramasser.
    const rest = i.command.type === 'order' && i.command.order.type === 'ramasser' ? boxOf(state, i.command.order.containerId) : null;
    if (rest && PRIZES.has(rest.kind) && isEmptied(state.mission!, rest)) { out.push({ ...i, label: 'Prendre le reste' }); continue; }
    const left = i.command.type === 'order' ? vaultLeft(state, i.command.order, me) : null;
    if (left !== null) { out.push({ ...i, price: `encore ${left} s`, ...(i.reason === 'equipe_invalide' ? { note: `${VAULT_ALONE}, encore ${left} s` } : {}) }); continue; }
    const screen = screenOf(i.command);
    if (screen) { if (!out.some((o) => o.id === i.id)) out.push({ ...i, command: null, like: i.command, open: screen }); continue; }
    if (i.command.type === 'close_contract' && i.reason === 'en_vue') { out.push({ ...i, note: watcher(state, me) }); continue; }
    if (!ON_SCREEN.has(i.command.type)) { out.push(i.command.type === 'answer_event' ? { ...i, label: priceOf(state, i.command.eventId) ?? i.label } : i); continue; }
    const propertyId = 'propertyId' in i.command ? i.command.propertyId : undefined;
    if (!propertyId || doors.has(propertyId)) continue;
    const def = store.api.map.properties.find((p) => p.id === propertyId);
    doors.add(propertyId);
    if (def) out.push({ id: `bien:${propertyId}`, label: `${state.estate.list[propertyId]?.tenure === 'aucune' ? 'À vendre' : 'Chez toi'} : ${def.name}`, pos: def.door, command: null, like: { type: 'buy_property', propertyId }, open: () => openProperty(propertyId), reason: null });
  }
  for (const x of store.api.map.shops) {
    const shut = distance(x.door, me.pos) <= COUNTER + 1 ? closedNote(state, x.buildingId) : null;
    if (shut) { out.push({ id: `ferme:${x.id}`, label: SHOPS[x.id].name, pos: x.door, command: null, like: { type: 'collect_racket', shopId: x.id, amount: 1 }, reason: 'pas_encore_disponible', note: shut }); continue; }
    if (state.shops[x.id].status !== 'protege' || distance(x.door, me.pos) > COUNTER + 1) continue;
    const collect: Command = { type: 'collect_racket', shopId: x.id, amount: 1 }, reason = checkCommand(state, collect);
    if (reason && SILENT.has(reason)) continue;
    out.push({ id: `racket:${x.id}`, label: `Encaisser : ${SHOPS[x.id].name}`, pos: x.door, command: null, like: collect, open: () => openRacket(x.id), reason });
  }
  return rankOffers(state, out);
}

/**
 * Un policier sous ses yeux vient pour lui. Un mandat ne fait pas monter la recherche : c'est ce que l'agent sait et fait qui compte.
 * `arrete` : il vient le prendre. `lastSeen` : il sait où il est, et reste vrai pendant une sommation.
 */
function comesForHim(state: GameState): boolean {
  const me = hero(state), { now } = state.time;
  return !!me && !!state.mission?.units.some((u) => u.faction === 'police' && u.enemy !== 'convoyeur' && isActive(u) && u.visible && u.ai !== null
    && (u.ai.memo.arrete === true || u.targetId === me.id || (u.ai.lastSeen?.unitId === me.id && now - u.ai.lastSeen.at <= AI.police.loseTrackAfter)));
}
/** Policier assez près pour se rendre, quand on est recherché ou qu'on vient l'arrêter. */
export const canSurrender = (state: GameState): boolean =>
  checkCommand(state, { type: 'surrender' }) === null && (state.police.level > 0 || comesForHim(state));
/** Corps dans le coffre de la voiture conduite. */
export const bodyAboard = (state: GameState, vehicleId: EntityId | null): boolean => vehicleById(state, vehicleId) !== null && state.npc.bodies.some((b) => b.vehicleId === vehicleId);
