/**
 * Ce que la touche « Agir » propose. La simulation donne la liste (`interactionsOf`) ; ici on la complète par ce qui ouvre
 * un écran (services, biens, commerçants) et par ce qu'aucun module ne propose encore, tant que sa commande répond.
 */
import { distance, isActive, rectDistance, vehicleById } from '../core/query';
import { bagRoom, interactionsOf, playerAim } from '../core/player';
import { checkCommand } from '../core/sim';
import { interiorOf } from '../core/world';
import { ENTRY_WAYS, type Command, type EntityId, type EntryWay, type FurnitureLoot, type GameState, type Good, type Interaction, type RejectReason, type ServiceDef, type Unit, type Vec2 } from '../core/types';
import { GOODS, HOMES, NPC, PLAYER, SHOPS } from '../data';
import { openProperty } from './estate';
import { openRacket, openService } from './services';
import { store } from './store';
import { SERVICE_NAMES } from './text';

export interface Offer extends Omit<Interaction, 'command'> {
  /** null : la touche ouvre un écran. */
  command: Command | null;
  open?: () => void;
}
const REACH = PLAYER.interactDistance;
/** Un comptoir se voit d'un peu plus loin qu'une portière. */
const COUNTER = REACH + 0.8;

/** Commandes qui se décident devant un écran, jamais d'un seul appui : on n'achète pas une villa par erreur. */
const ON_SCREEN = new Set<Command['type']>([
  'buy_property', 'sell_property', 'squat_property', 'leave_squat', 'set_property_use', 'renovate_property', 'accept_tenant', 'answer_tenant', 'evict_tenant',
  'buy_car', 'sell_goods', 'buy_supply', 'hire_lawyer', 'collect_racket',
]);
/** Refus qui veulent dire « rien à proposer », pas « presque possible ». */
const SILENT = new Set<RejectReason>(['pas_encore_disponible', 'inutile', 'introuvable', 'hors_de_portee', 'mauvaise_phase', 'verrouille', 'personnage_indisponible', 'deja_fait']);

export const LOOT_NAMES: Record<FurnitureLoot, string> = {
  rangement: 'Fouiller le meuble', vetements: 'Fouiller l\'armoire', electronique: 'Fouiller le meuble télé', bureau: 'Fouiller le bureau',
  cuisine: 'Fouiller la cuisine', vitrine: 'Ouvrir la vitrine', caisse: 'Ouvrir la caisse', coffre: 'Ouvrir le coffre',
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
  const plan = interiorOf(store.api.map, active.homeId);
  let best: { index: number; goods: Good[]; pos: Vec2 } | null = null, gap = REACH + 0.2;
  for (const s of active.searches) {
    const f = s.opened && s.goods.length ? plan?.furniture.find((x) => x.index === s.index) : undefined;
    if (!f) continue;
    const d = rectDistance(at, f.rect);
    if (d < gap) { best = { index: s.index, goods: s.goods, pos: { x: f.rect.cx + f.rect.w / 2, z: f.rect.cz + f.rect.d / 2 } }; gap = d; }
  }
  return best;
}
/** Du plus rentable au moins rentable par place, ceux qui tiennent d'abord. */
export function ranked(state: GameState, goods: readonly Good[]): Good[] {
  const room = bagRoom(state), fits = (g: Good) => Number(GOODS[g.kind].size <= room);
  return [...goods].sort((a, b) => fits(b) - fits(a) || b.value / GOODS[b.kind].size - a.value / GOODS[a.kind].size || a.id - b.id);
}

export function offers(state: GameState, me: Unit): Offer[] {
  if (!isActive(me) || me.vehicleId !== null) return [];
  const out: Offer[] = [];
  const doors = new Set<string>();
  const given = interactionsOf(state);
  const calm = state.mission!.stage === 'approche' && state.police.level === 0;
  // Le butin du meuble ouvert passe devant tout : c'est le geste en cours.
  const box = openFurniture(state, me.pos);
  if (box) {
    for (const g of ranked(state, box.goods)) {
      const command: Command = { type: 'take_good', index: box.index, goodId: g.id };
      out.push({ id: `prendre:${g.id}`, label: `Prendre : ${GOODS[g.kind].name}`, pos: box.pos, command, reason: checkCommand(state, command) });
    }
  }
  const service = serviceNear(me.pos);
  // L'hôpital ne propose rien : on y est amené.
  if (service && service.kind !== 'hopital') out.push({ id: `service:${service.id}`, label: SERVICE_NAMES[service.kind](service.fenceId), pos: service.pos, command: null, open: () => openService(service), reason: null });
  for (const i of given) {
    // Déjà proposés plus haut, triés, ou à choisir devant le comptoir.
    // En plein combat, on n'observe pas une maison.
    if (i.command.type === 'scout_home' && i.command.homeId !== null && !calm) continue;
    if (i.command.type === 'take_good' || i.id.startsWith('service:')) continue;
    if (!ON_SCREEN.has(i.command.type)) { out.push(i); continue; }
    const propertyId = 'propertyId' in i.command ? i.command.propertyId : undefined;
    if (!propertyId || doors.has(propertyId)) continue;
    const def = store.api.map.properties.find((p) => p.id === propertyId);
    doors.add(propertyId);
    if (def) out.push({ id: `bien:${propertyId}`, label: `${state.estate.list[propertyId]?.tenure === 'aucune' ? 'À vendre' : 'Chez toi'} : ${def.name}`, pos: def.door, command: null, open: () => openProperty(propertyId), reason: null });
  }
  for (const x of store.api.map.shops) {
    if (state.shops[x.id].status !== 'protege' || distance(x.door, me.pos) > COUNTER + 1) continue;
    const reason = checkCommand(state, { type: 'collect_racket', shopId: x.id, amount: 1 });
    if (reason && SILENT.has(reason) && reason !== 'deja_fait') continue;
    out.push({ id: `racket:${x.id}`, label: `Encaisser : ${SHOPS[x.id].name}`, pos: x.door, command: null, open: () => openRacket(x.id), reason });
  }
  const known = new Set(given.map((i) => JSON.stringify(i.command)));
  const add = (id: string, label: string, pos: Vec2, command: Command) => {
    if (known.has(JSON.stringify(command))) return;
    const reason = checkCommand(state, command);
    if (!reason || !SILENT.has(reason)) out.push({ id, label, pos, command, reason });
  };
  extras(state, me, add);
  return out;
}

/** Gestes de la V3 que `interactionsOf` ne donne pas encore. S'ils y sont, `known` les écarte. */
function extras(state: GameState, me: Unit, add: (id: string, label: string, pos: Vec2, command: Command) => void): void {
  const { map } = store.api;
  const { active } = state.homes;
  if (active?.enteredBy) {
    const plan = interiorOf(map, active.homeId);
    for (const f of plan?.furniture ?? []) {
      if (f.loot && rectDistance(me.pos, f.rect) <= REACH && !active.searches.some((s) => s.index === f.index && s.opened)) {
        add(`fouille:${f.index}`, LOOT_NAMES[f.loot], { x: f.rect.cx + f.rect.w / 2, z: f.rect.cz + f.rect.d / 2 }, { type: 'search_furniture', index: f.index });
      }
    }
    if (active.alarm === 'armee') add('alarme', 'Couper l\'alarme', me.pos, { type: 'cut_alarm' });
  } else {
    for (const h of map.homes) {
      const door = distance(h.doorOutside, me.pos), pane = distance(h.windowOutside, me.pos);
      if (door > HOMES.scout.range && pane > HOMES.scout.range) continue;
      for (const way of ENTRY_WAYS) {
        const at = way === 'fenetre' ? h.windowOutside : h.doorOutside;
        if ((way === 'fenetre' ? pane : door) > REACH || (way === 'cle' && !state.player.keys.includes(h.id))) continue;
        add(`maison:${h.id}:${way}`, WAY_NAMES[way], at, { type: 'enter_home', homeId: h.id, way });
      }
      if (door <= REACH * 2 && state.homes.scoutingId !== h.id && state.homes.list[h.id]!.scouted < 1) add(`observer:${h.id}`, 'Observer la maison', h.doorOutside, { type: 'scout_home', homeId: h.id });
    }
  }
  // Les corps.
  if (state.player.bodyId !== null) add('corps:poser', 'Poser le corps', me.pos, { type: 'drop_body' });
  for (const v of state.traffic.vehicles) {
    if (v.role === 'equipe' && distance(v.pos, me.pos) < 5) add(`coffre:${v.id}`, state.player.bodyId !== null ? 'Mettre le corps dans le coffre' : 'Sortir le corps du coffre', v.pos, { type: 'trunk_body', vehicleId: v.id });
  }
  for (const b of state.npc.bodies) if (b.vehicleId === null && distance(b.pos, me.pos) <= REACH) add(`corps:${b.id}`, `Porter ${b.name}`, b.pos, { type: 'carry_body', bodyId: b.id });
  // Quelqu'un tenu en respect : ce qu'on exige de lui.
  const held = state.player.intent.aiming ? aimedCivil(state) : null;
  if (held) {
    for (const what of ['argent', 'coffre', 'silence', 'partir'] as const) add(`exiger:${held.key}:${what}`, DEMANDS[what], held.pos, { type: 'demand', target: held.target, what });
  }
}
export const DEMANDS = { argent: 'Exiger son argent', coffre: 'Lui faire ouvrir le coffre', silence: 'Exiger le silence', partir: 'Le laisser partir' } as const;

function aimedCivil(state: GameState): { key: string; pos: Vec2; target: { unitId: EntityId } | { walkerId: EntityId } } | null {
  const me = state.mission!.units.find((u) => u.manId === state.player.man.id)!;
  const aim = playerAim(state);
  if (aim?.target?.faction === 'civil') return { key: `u${aim.target.id}`, pos: aim.target.pos, target: { unitId: aim.target.id } };
  const walker = aim?.walkerId != null && state.crowd.walkers.find((w) => w.id === aim.walkerId);
  if (!walker || distance(walker.pos, me.pos) > NPC.demand.range) return null;
  return { key: `w${walker.id}`, pos: walker.pos, target: { walkerId: walker.id } };
}

/** Policier assez près pour se rendre, quand on est recherché. */
export const canSurrender = (state: GameState): boolean => state.police.level > 0 && checkCommand(state, { type: 'surrender' }) === null;
/** Corps dans le coffre de la voiture conduite. */
export const bodyAboard = (state: GameState, vehicleId: EntityId | null): boolean => vehicleById(state, vehicleId) !== null && state.npc.bodies.some((b) => b.vehicleId === vehicleId);
