/**
 * Classement de la touche E, un seul pour tout le jeu. Pur. `interactionsOf` s'en sert, et l'interface repasse par
 * `rankOffers` avec les offres qu'elle ajoute. Pour une offre qui ouvre un écran (`command: null`), donner dans `like` une
 * commande du même genre : `collect_racket` pour encaisser, `buy_property` et son `propertyId` pour la fiche d'un bien.
 *
 * Ordre : corps porté, argent à encaisser, personne tenue en joue ou surprise chez elle, objets du meuble ouvert, secours en combat,
 * ce qui est là (du plus proche au plus lointain), observer, demander un numéro, menacer quelqu'un sans le viser, arrêter. Tout ce qui est possible passe avant tout ce qui est refusé.
 * « Rentrer » mène ce qui est là, sauf devant ce qui fait avancer une action en cours ou un contrat.
 * Retiré : cambrioler ou observer un bien à soi ; observer pendant une entrée ou une fouille ; observer sans être à la porte ni tourné vers la maison ; voler une voiture
 * qu'on ne fait que longer ; tout ce qui ne sert pas au combat quand un ennemi est proche ; ce qui est refusé parce qu'il n'y a rien à faire.
 */
import { PLAYER } from '../../data';
import { areHostile, distance, inRect, isActive, rectDistance, vehicleById, untilt } from '../query';
import { reachGap } from '../traffic';
import type { Command, ContainerKind, GameState, MapDef, MissionKind, RejectReason, Unit, Vec2 } from '../types';
import { getMap, homeFacts, lineOfSight } from '../world';
import { playerUnit } from './move';

export const TIER = { corps: 0, argent: 1, vise: 2, butin: 3, secours: 4, ici: 5, observer: 6, arreter: 7, refus: 10 } as const;

export interface Rankable {
  id: string;
  pos: Vec2;
  /** null : la touche ouvre un écran. */
  command: Command | null;
  reason: RejectReason | null;
  like?: Command;
}
export interface Ranked {
  tier: number;
  /** Mètres, pour départager un même rang. */
  gap: number;
  /** Seulement par « action suivante » (T) : la touche E ne la prend jamais d'elle-même. */
  aside: boolean;
}

const { interactDistance: REACH, offers: SETTINGS } = PLAYER;
/** Devant la porte : on peut observer sans la regarder. */
const PORCH = REACH * 2;
/** Pendant qu'il observe : arrêter passe devant une voiture garée, jamais devant la porte de la maison. */
const WATCHING = REACH + 1;
/** Mètres ajoutés pour ranger les actions d'une même porte, sans la faire passer derrière la voiture d'à côté. */
const NEXT = 0.15;
/** Devant « Rentrer », qui vaut -1. Le dixième des mètres garde l'ordre entre deux actions utiles. */
const AHEAD = -2;
/** Après tout ce qu'on fait du lieu, à n'importe quelle distance : demander un numéro, puis menacer quelqu'un sans le viser. */
const LAST = 100;
/** Pas du regard, en mètres. */
const GLANCE = 0.4;
/** Mètres dont une autre action doit être plus proche pour prendre la place de celle affichée. */
const STICKY = 0.5;

/** Un ennemi qui se bat, en vue ou tout proche. Un garde qui n'a rien vu ne compte pas. */
export function underThreat(state: GameState): boolean {
  const me = playerUnit(state);
  return !!me && state.mission!.units.some((u) => {
    if (u === me || !isActive(u) || u.faction === 'equipe') return false;
    const fights = u.ai?.mode === 'combat' && (u.faction === 'civil' || areHostile(me, u));
    if (!fights && !(u.faction === 'police' && state.police.level > 0)) return false;
    const gap = distance(u.pos, me.pos);
    return gap <= SETTINGS.threatClose || (gap <= SETTINGS.threat && lineOfSight(state, getMap(), me.pos, u.pos));
  });
}

/** Maison sur laquelle tombe son regard, avant tout autre bâtiment. */
export function homeLookedAt(map: MapDef, unit: Unit): string | null {
  const around = map.buildings.filter((b) => rectDistance(unit.pos, b.rect) <= SETTINGS.look);
  const x = Math.sin(unit.heading), z = Math.cos(unit.heading);
  for (let d = 0; d <= SETTINGS.look; d += GLANCE) {
    const p = { x: unit.pos.x + x * d, z: unit.pos.z + z * d }, hit = around.find((b) => inRect(p, b.rect));
    if (hit) return map.homes.some((h) => h.id === hit.id) ? hit.id : null;
  }
  return null;
}

/** Voiture d'une commande `monter`. `gap` : jusqu'à la carrosserie, d'où qu'on la mesure. */
function carOf(state: GameState, map: MapDef, c: Command): { theft: boolean; gap: (p: Vec2) => number } | null {
  if (c.type !== 'order' || c.order.type !== 'monter') return null;
  const ref = c.order.vehicle;
  if (typeof ref === 'string') {
    const parked = map.objects.find((o) => o.id === ref);
    return parked ? { theft: true, gap: (p) => rectDistance(untilt(parked, p), parked.rect) } : null;
  }
  const car = vehicleById(state, ref);
  return car && { theft: car.role !== 'equipe' && car.role !== 'livraison', gap: (p) => reachGap(car, p) };
}
/** Il passe à côté sans s'arrêter ni aller vers elle. */
function walksPast(state: GameState, unit: Unit, gap: (p: Vec2) => number): boolean {
  const { x, z } = state.player.velocity;
  return Math.hypot(x, z) > SETTINGS.moving && turnsAway(unit, gap);
}
/** Il ne la regarde pas. */
function turnsAway(unit: Unit, gap: (p: Vec2) => number): boolean {
  for (let d = 0; d <= REACH; d += GLANCE / 2) {
    if (gap({ x: unit.pos.x + Math.sin(unit.heading) * d, z: unit.pos.z + Math.cos(unit.heading) * d }) <= 0) return false;
  }
  return true;
}

const HELP: ReadonlySet<string> = new Set(['soigner', 'porter']);
/** Se relever, fuir, se libérer les mains, lâcher ce qu'on fait. */
function helpsInFight(state: GameState, c: Command): boolean {
  switch (c.type) {
    case 'order': return HELP.has(c.order.type) || c.order.type === 'deposer' || c.order.type === 'monter' || c.order.type === 'descendre';
    case 'trunk_body': return state.player.bodyId !== null;
    case 'drop_body': case 'extract': case 'stop_task': case 'lock_try': return true;
    // Déjà dedans : sortir par la fenêtre, c'est fuir.
    case 'enter_home': return state.homes.active?.enteredBy != null;
    default: return false;
  }
}

/**
 * Un bien et la maison qui l'abrite ont la même porte. À lui : ses actions d'abord, cambrioler les voisins ensuite.
 * À vendre : crocheter d'abord, la fiche du bien à un appui, puis les autres façons d'entrer.
 */
function doorGap(state: GameState, map: MapDef, unit: Unit, c: Command, gap: number): number {
  const isOwn = (id: string) => (state.estate.list[id]?.tenure ?? 'aucune') !== 'aucune';
  if ('propertyId' in c && c.propertyId) {
    const def = map.properties.find((p) => p.id === c.propertyId);
    return !def ? gap : isOwn(def.id) ? -0.5 : distance(unit.pos, def.door) + NEXT;
  }
  // De l'intérieur, la fenêtre se range à sa distance, comme un meuble.
  if (c.type !== 'enter_home' || state.homes.active?.enteredBy) return gap;
  const here = map.properties.filter((p) => p.buildingId === c.homeId), own = here.find((p) => isOwn(p.id));
  if (own) return Math.max(gap, distance(unit.pos, own.door) + 0.01);
  const late = c.way === 'force' || c.way === 'fenetre';
  return late && here[0] && state.unlocks.includes('immobilier') ? Math.max(gap, distance(unit.pos, here[0].door) + 2 * NEXT) : gap;
}

/** Surpris chez lui par le joueur, il n'a encore rien décidé : c'est l'instant de le menacer. Dehors, rien ne change : on ne rackette pas un passant par erreur. */
function isCaught(state: GameState, map: MapDef, unit: Unit, unitId: number): boolean {
  const mind = state.npc.minds[unitId];
  return mind?.mode === 'alerte' && mind.reaction === null && isIndoors(state, map, unit);
}
/** Dans la maison qu'il a ouverte. */
function isIndoors(state: GameState, map: MapDef, unit: Unit): boolean {
  const { active } = state.homes, home = active?.enteredBy ? map.homes.find((h) => h.id === active.homeId) : undefined;
  return !!home && inRect(unit.pos, home.interior);
}
/** Dedans, il vise quelqu'un qui s'exécute ou vient de répondre : un appui de plus ne doit ni fouiller, ni sauter par la fenêtre, ni le renvoyer. */
function isHolding(state: GameState, map: MapDef, unit: Unit, offers: readonly Rankable[]): boolean {
  return state.player.intent.aiming && isIndoors(state, map, unit) && offers.some(({ command: c, reason }) =>
    c?.type === 'demand' && (reason === 'pas_encore_disponible' || ('unitId' in c.target && !!state.npc.minds[c.target.unitId]?.demand)));
}

function place(state: GameState, map: MapDef, unit: Unit, c: Command | null, at: Vec2, fight: boolean): { tier: number; gap: number } {
  const gap = distance(unit.pos, at), { ici } = TIER;
  if (!c) return { tier: ici, gap };
  switch (c.type) {
    case 'trunk_body':
      // Sortir un corps du coffre vient juste après la portière.
      return state.player.bodyId !== null ? { tier: TIER.corps, gap } : { tier: ici, gap: (carGap(state, unit, c.vehicleId) ?? gap) + 0.01 };
    // Le poser est toujours possible : rentrer ou le cacher passe avant.
    case 'drop_body': return { tier: ici, gap: REACH };
    case 'collect': case 'collect_racket': return { tier: TIER.argent, gap };
    case 'take_good': return { tier: TIER.butin, gap: 0 };
    // Ni visé ni surpris : ce qui est à portée de main passe avant, son numéro aussi.
    case 'demand':
      if (!state.player.intent.aiming && !('unitId' in c.target && isCaught(state, map, unit, c.target.unitId))) return { tier: TIER.observer, gap: 2 * LAST + gap };
      // Le renvoyer se redemande sans fin : après les objets du meuble ouvert, pour ne pas le chasser en se servant.
      return c.what === 'partir' ? { tier: TIER.butin, gap: REACH + gap } : { tier: TIER.vise, gap };
    // À pied devant chez lui, rentrer passe d'abord : une voiture garée là ne doit pas lui voler la touche.
    case 'extract': return { tier: ici, gap: unit.vehicleId === null ? -1 : gap };
    case 'scout_home': return c.homeId === null ? { tier: ici, gap: WATCHING } : { tier: TIER.observer, gap };
    case 'stop_task': return { tier: TIER.arreter, gap };
    // V4. Le travail promis passe devant la porte, la voiture et les passants du même endroit.
    case 'close_contract':
    // Il est venu pour ça : conclure passe devant le comptoir et la porte d'à côté.
    case 'phone_settle': return { tier: ici, gap: AHEAD + gap / 10 };
    // Caisse, comptoir, porte ou voiture d'abord, même plus loin et même pour un ami : le numéro reste sous T.
    case 'phone_ask_number': return { tier: TIER.observer, gap: LAST + gap };
    case 'order': {
      // Un blessé dans les bras : le ramener chez lui passe avant de le poser.
      if (c.order.type === 'deposer' || c.order.type === 'descendre') return { tier: ici, gap: 0 };
      if (fight && HELP.has(c.order.type)) return { tier: TIER.secours, gap };
      const car = carOf(state, map, c);
      return { tier: ici, gap: car ? car.gap(unit.pos) + (state.homes.scoutingId !== null ? WATCHING + 1 : 0) : gap };
    }
    default: return { tier: ici, gap: doorGap(state, map, unit, c, gap) };
  }
}
/** Caisses que demande chaque action. Une fois ouvertes, il reste à sortir : rentrer redevient le but. */
const BOXES: Partial<Record<MissionKind, readonly ContainerKind[]>> = {
  braquage: ['caisse_enregistreuse', 'coffre_fort'], entrepot: ['caisse_contrebande'], bijouterie: ['vitrine_bijoux'], fourgon: ['caisse_fonds'],
};
/** Fait avancer l'action en cours : monter dans la camionnette à livrer, vider ses caisses, s'occuper d'un blessé. */
function advances({ mission }: GameState, c: Command | null): boolean {
  if (!mission?.sortie || mission.kind === 'sortie' || c?.type !== 'order') return false;
  const { order } = c;
  if (order.type === 'monter') return order.vehicle === mission.sortie.vehicleId && mission.kind === 'livraison';
  if (order.type !== 'ramasser') return HELP.has(order.type) || order.type === 'deposer';
  const box = mission.containers.find((b) => b.id === order.containerId);
  return !!box && !!BOXES[mission.kind]?.includes(box.kind);
}
function carGap(state: GameState, unit: Unit, id: number): number | null {
  const car = vehicleById(state, id);
  return car && reachGap(car, unit.pos);
}

/** Filtre, classe et retire les doublons. La première qui n'est pas `aside` est celle de la touche E : voir `mainOffer`. */
export function rankOffers<T extends Rankable>(state: GameState, offers: readonly T[]): (T & Ranked)[] {
  const unit = playerUnit(state), map = getMap();
  if (!unit || !offers.length) return [];
  const fight = underThreat(state), home = offers.find((o) => o.command?.type === 'extract'), waits = !!home && home.reason !== null;
  const holding = isHolding(state, map, unit, offers);
  const scouting = state.homes.scoutingId === null && offers.some((o) => o.command?.type === 'scout_home' && o.command.homeId !== null && o.reason === null);
  let looked: string | null | undefined;
  const seenHome = () => (looked === undefined ? (looked = homeLookedAt(map, unit)) : looked);
  // Un meuble qu'il peut fouiller passe devant la sortie par la fenêtre, même plus loin d'un pas : elle reste sous T.
  const search = Math.max(-Infinity, ...offers.map((o) => (o.command?.type === 'search_furniture' && o.reason === null ? distance(unit.pos, o.pos) : -Infinity)));
  const found: (T & Ranked)[] = [];
  for (const o of offers) {
    const c = o.command ?? o.like ?? null;
    if (o.reason === 'inutile' || o.reason === 'introuvable') continue;
    if (fight && !(c && helpsInFight(state, c))) continue;
    const homeId = c?.type === 'enter_home' || c?.type === 'scout_home' ? c.homeId : null;
    if (homeId !== null && homeFacts(state, homeId)?.owned) continue;
    if (c?.type === 'scout_home' && c.homeId !== null) {
      const { scoutingId, active } = state.homes;
      if (scoutingId !== null || active?.enteredBy || active?.task || active?.lock) continue;
      if (distance(unit.pos, o.pos) > PORCH && seenHome() !== c.homeId) continue;
    }
    const car = c && carOf(state, map, c), theft = car?.theft === true;
    if (theft && !fight && walksPast(state, unit, car!.gap)) continue;
    const { tier, gap: far } = place(state, map, unit, c, o.pos, fight);
    // Rentrer abandonne l'action en cours : ce qui la fait avancer passe devant. Sinon, rentrer reste premier.
    const gap = home && tier === TIER.ici && advances(state, c) ? AHEAD + far / 10 : c?.type === 'enter_home' && state.homes.active?.enteredBy ? Math.max(far, search + STICKY) : far;
    // Il attend ses hommes devant chez lui, il se bat, ou il regarde une maison à observer : voler une voiture reste possible, jamais par erreur.
    // Contrat : tant qu'on le regarde, l'offre reste sous la touche et dit pourquoi elle attend. Trahir ne se fait jamais par erreur.
    const shown = o.reason === null || (c?.type === 'close_contract' && (o.reason === 'en_vue' || o.reason === 'equipe_trop_pres'));
    // Tenu en joue : la touche reste aux demandes, même refusées à cet instant. Le reste s'atteint par T.
    const kept = holding && !(c?.type === 'demand' && c.what !== 'partir');
    found.push({ ...o, tier: tier + (shown ? 0 : TIER.refus), gap, aside: (theft && (fight || waits || (scouting && turnsAway(unit, car!.gap)))) || kept || c?.type === 'betray_contract' });
  }
  // Deux modules peuvent proposer la même commande : la mieux placée reste.
  const seen = new Set<string>();
  found.sort((a, b) => a.tier - b.tier || a.gap - b.gap);
  // Tenu en joue, la demande affichée mène la liste, même refusée : T va droit à la fouille, sans passer par les autres refus.
  const first = holding ? found.findIndex((o) => !o.aside) : 0;
  if (first > 0) found.unshift(...found.splice(first, 1));
  return found.filter((o) => {
    const key = o.command ? JSON.stringify(o.command) : o.id;
    return !seen.has(key) && seen.add(key);
  });
}

/** Ce que fait la touche E. `shownId` : l'offre déjà affichée, gardée si une autre n'est qu'à peine plus proche, ailleurs. */
export function mainOffer<T extends Rankable & Ranked>(ranked: readonly T[], shownId: string | null = null): T | null {
  const best = ranked.find((o) => !o.aside) ?? null;
  const shown = best && ranked.find((o) => o.id === shownId && !o.aside);
  return shown && shown.tier === best.tier && (shown.tier === TIER.ici || shown.tier === TIER.observer) && best.gap >= 0
    && shown.gap < best.gap + STICKY && distance(shown.pos, best.pos) > STICKY ? shown : best;
}
