/**
 * Classement de la touche E, un seul pour tout le jeu. Pur. `interactionsOf` s'en sert, et l'interface repasse par
 * `rankOffers` avec les offres qu'elle ajoute. Pour une offre qui ouvre un écran (`command: null`), donner dans `like` une
 * commande du même genre : `collect_racket` pour encaisser, `buy_property` et son `propertyId` pour la fiche d'un bien.
 *
 * Ordre : défendre la rue annoncée comme attaquée (seul un homme à terre à soigner ou à porter passe avant, elle n'est alors pas proposée), corps porté, argent à encaisser, personne tenue en joue ou surprise chez elle, objets du meuble ouvert, secours en combat,
 * ce qui est là (du plus proche au plus lointain), observer, demander un numéro, menacer quelqu'un sans le viser, arrêter. Tout ce qui est possible passe avant tout ce qui est refusé.
 * Dans un immeuble : la porte, la cabine ou l'escalier qu'il regarde passe devant, puis le plus proche ; le gardien et les habitants après. L'escalier continue dans le même sens.
 * Jamais d'un seul appui : menacer quelqu'un sans le viser, commerçant compris (T). Saluer : seulement si rien d'autre n'est possible sous E.
 * Offrir un cadeau à un ami : après ce qui s'ouvre, se soigne ou se porte, avant saluer, qui reste le choix suivant. Une sorte de cadeau par choix.
 * Butin d'un gros coup, en client dans un lieu ouvert : sous T tant que le coup n'est pas commencé.
 * Chez un ami qui reçoit : fouiller seulement sous T. Voler un véhicule, garé, occupé ou exposé : toujours sous T ; reprendre le sien ou celui de l'équipe : sous E. Entre deux meubles : celui qu'il regarde, puis le plus proche.
 * Dans un lieu ouvert, en client : manger ou voir la voiture d'abord, fouiller ou voler seulement sous T.
 * « Rentrer » mène ce qui est là, sauf devant ce qui fait avancer une action en cours ou un contrat.
 * Retiré : cambrioler ou observer un bien à soi ; observer pendant une entrée ou une fouille ; observer sans être à la porte ni tourné vers la maison ; voler une voiture
 * qu'on ne fait que longer ; tout ce qui ne sert pas au combat quand un ennemi est proche ; ce qui est refusé parce qu'il n'y a rien à faire.
 */
import { PHONE, PLAYER } from '../../data';
import { angleDelta, areHostile, distance, headingTo, inRect, isActive, isUpstairs, rectDistance, vehicleById, untilt } from '../query';
import { isSellerOpen } from '../property/dealers';
import { reachGap } from '../traffic';
import type { Command, ContainerKind, GameState, MapDef, MissionKind, PropertyDef, RejectReason, Unit, Vec2 } from '../types';
import { apart, getMap, homeById, homeFacts, housesOf, inHome, interiorOf, isVenueOpen, lineOfSight, toHome, venueAt } from '../world';
import { flatLookedAt, passageGap } from './floors';
import { isPrize } from './heist';
import { playerUnit } from './move';

export const TIER = { defendre: -1, corps: 0, argent: 1, vise: 2, butin: 3, secours: 4, ici: 5, observer: 6, arreter: 7, refus: 10 } as const;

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
/** Sur un palier, les portes se touchent presque : celle devant laquelle il se tient, pas sa voisine. */
const LANDING = 1;
/** Pendant qu'il observe : arrêter passe devant une voiture garée, jamais devant la porte de la maison. */
const WATCHING = REACH + 1;
/** Mètres ajoutés pour ranger les actions d'une même porte, sans la faire passer derrière la voiture d'à côté. */
const NEXT = 0.15;
/** Devant « Rentrer », qui vaut -1. Le dixième des mètres garde l'ordre entre deux actions utiles. */
const AHEAD = -2;
/** Après tout ce qu'on fait du lieu, à n'importe quelle distance : demander un numéro, puis menacer quelqu'un sans le viser. */
const LAST = 100;
/** Écart du regard, en radians, qui vise encore un meuble. */
const SIDEWAYS = Math.PI / 6;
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
    // Celui qui passe dans la rue ne menace pas le quatrième étage.
    return !apart(u.pos, me.pos) && (gap <= SETTINGS.threatClose || (gap <= SETTINGS.threat && lineOfSight(state, getMap(), me.pos, u.pos)));
  });
}

/** Maison sur laquelle tombe son regard, avant tout autre bâtiment ; à l'étage, l'appartement dont il regarde la porte. */
export function homeLookedAt(state: GameState, map: MapDef, unit: Unit): string | null {
  if (isUpstairs(unit.pos)) { const flat = flatLookedAt(state, map, unit, SETTINGS.look, GLANCE); return flat?.open ? flat.id : null; }
  const around = map.buildings.filter((b) => rectDistance(unit.pos, b.rect) <= SETTINGS.look);
  const x = Math.sin(unit.heading), z = Math.cos(unit.heading);
  for (let d = 0; d <= SETTINGS.look; d += GLANCE) {
    const p = { x: unit.pos.x + x * d, z: unit.pos.z + z * d }, hit = around.find((b) => inRect(p, b.rect));
    if (hit) return map.homes.some((h) => h.id === hit.id) ? hit.id : housesOf(map).find((h) => h.towerId === hit.id)?.id ?? null;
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
    // Changer d'étage ou sortir de l'immeuble, c'est fuir.
    case 'take_floor': return true;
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
  // À l'étage, la porte d'un appartement est celle de l'offre ; `door` est celle de la rue.
  const toDoor = (p: PropertyDef) => (p.homeId !== undefined && isUpstairs(unit.pos) ? gap : distance(unit.pos, p.door));
  const isOwn = (id: string) => (state.estate.list[id]?.tenure ?? 'aucune') !== 'aucune';
  if ('propertyId' in c && c.propertyId) {
    const def = map.properties.find((p) => p.id === c.propertyId);
    return !def ? gap : isOwn(def.id) ? -0.5 : toDoor(def) + NEXT;
  }
  // De l'intérieur, la fenêtre se range à sa distance, comme un meuble.
  if (c.type !== 'enter_home' || state.homes.active?.enteredBy) return gap;
  const here = map.properties.filter((p) => (p.homeId ?? p.buildingId) === c.homeId), own = here.find((p) => isOwn(p.id));
  if (own) return Math.max(gap, toDoor(own) + 0.01);
  const late = c.way === 'force' || c.way === 'fenetre';
  return late && here[0] && state.unlocks.includes('immobilier') ? Math.max(gap, toDoor(here[0]) + 2 * NEXT) : gap;
}

/** Un ami l'attend dans ce logement, ou l'y reçoit : on n'y crochète rien, et y fouiller gâche la soirée. */
export const isHostHome = ({ phone }: GameState, homeId: string | null | undefined): boolean => homeId != null && phone.friends.some((f) => f.memo.ou === homeId);
/** Le meuble à fouiller que rencontre son regard, sinon celui qui est presque en face. null : il n'en regarde aucun. */
function furnitureLookedAt(state: GameState, map: MapDef, unit: Unit, offers: readonly Rankable[]): { index: number; gap: number } | null {
  const homeId = state.homes.active?.homeId, home = homeId === undefined ? null : homeById(map, homeId), plan = home && interiorOf(map, home.id);
  if (!home || !plan) return null;
  const list = offers.flatMap(({ command: c, pos, reason }) => (c?.type === 'search_furniture' && reason === null ? [{ index: c.index, pos, rect: plan.furniture[c.index].rect, gap: distance(unit.pos, pos) }] : []));
  for (let d = 0; list.length && d <= REACH; d += GLANCE / 4) {
    const p = toHome(map, home, { x: unit.pos.x + Math.sin(unit.heading) * d, z: unit.pos.z + Math.cos(unit.heading) * d }), hit = list.find((f) => inRect(p, f.rect));
    if (hit) return hit;
  }
  const turn = (f: { pos: Vec2 }) => Math.abs(angleDelta(unit.heading, headingTo(unit.pos, f.pos)));
  return list.filter((f) => turn(f) <= SIDEWAYS).sort((a, b) => turn(a) - turn(b))[0] ?? null;
}
/** Surpris chez lui par le joueur, il n'a encore rien décidé : c'est l'instant de le menacer. Dehors, rien ne change : on ne rackette pas un passant par erreur. */
function isCaught(state: GameState, map: MapDef, unit: Unit, unitId: number): boolean {
  const mind = state.npc.minds[unitId];
  return mind?.mode === 'alerte' && mind.reaction === null && isIndoors(state, map, unit);
}
/** Dans la maison ou l'appartement qu'il a ouvert. */
function isIndoors(state: GameState, map: MapDef, unit: Unit): boolean {
  const { active } = state.homes, home = active?.enteredBy ? homeById(map, active.homeId) : null;
  return !!home && inHome(map, home, unit.pos);
}
/** Dedans, il vise quelqu'un qui s'exécute ou vient de répondre : un appui de plus ne doit ni fouiller, ni sauter par la fenêtre, ni le renvoyer. */
function isHolding(state: GameState, map: MapDef, unit: Unit, offers: readonly Rankable[]): boolean {
  return state.player.intent.aiming && isIndoors(state, map, unit) && offers.some(({ command: c, reason }) =>
    c?.type === 'demand' && (reason === 'pas_encore_disponible' || ('unitId' in c.target && !!state.npc.minds[c.target.unitId]?.demand)));
}

/**
 * Il est là en client : lieu ouvert, entré par la porte, mains vides. Dehors, devant un comptoir ou un vendeur ouvert. Arme en main, après une effraction ou
 * la nuit, il ne l'est plus. Voler reste alors possible, sous T seulement : un appui distrait n'est jamais un délit.
 */
function isCustomer(state: GameState, map: MapDef, unit: Unit, offers: readonly Rankable[]): boolean {
  if (unit.weapon.id !== 'poings') return false;
  const here = venueAt(state, map), { active } = state.homes;
  if (here) return isVenueOpen(state, here.id) && (active?.enteredBy ?? 'cle') === 'cle';
  return offers.some(({ command, like }) => {
    const c = command ?? like;
    return c?.type === 'use_venue' ? isVenueOpen(state, c.venueId) : c?.type === 'buy_car' && !!c.dealerId && isSellerOpen(state, c.dealerId);
  });
}

/** Le bien qui est un appartement, vu de son palier. Dans la rue, sa porte est celle de l'immeuble. */
function flatFor(map: MapDef, unit: Unit, c: Command): PropertyDef | null {
  return ('propertyId' in c && isUpstairs(unit.pos) && map.properties.find((p) => p.id === c.propertyId && p.homeId !== undefined)) || null;
}
/** Chez lui, la porte s'ouvre en marchant : le reste vient à la touche. À vendre : entrer et observer d'abord, la fiche du logement ensuite. */
function flatPlace(state: GameState, map: MapDef, unit: Unit, { id, homeId }: PropertyDef, gap: number): { tier: number; gap: number } {
  const door = passageGap(state, map, unit, { type: 'enter_home', homeId: homeId!, way: 'cle' }) ?? gap;
  return (state.estate.list[id]?.tenure ?? 'aucune') !== 'aucune' ? { tier: TIER.ici, gap: door + NEXT } : { tier: TIER.observer, gap: PORCH + door };
}

function place(state: GameState, map: MapDef, unit: Unit, c: Command | null, at: Vec2, fight: boolean): { tier: number; gap: number } {
  const gap = distance(unit.pos, at), { ici } = TIER;
  if (!c) return { tier: ici, gap };
  const flat = flatFor(map, unit, c);
  if (flat) return flatPlace(state, map, unit, flat, gap);
  switch (c.type) {
    case 'trunk_body':
      // Sortir un corps du coffre vient juste après la portière.
      return state.player.bodyId !== null ? { tier: TIER.corps, gap } : { tier: ici, gap: (carGap(state, unit, c.vehicleId) ?? gap) + 0.01 };
    // Le poser est toujours possible : rentrer ou le cacher passe avant.
    case 'drop_body': return { tier: ici, gap: isUpstairs(unit.pos) ? LAST : REACH };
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
    // Le taxi qu'il a demandé, tout près : lui donner l'adresse passe devant tout le reste, même « Rentrer ». Plus loin, à sa distance.
    case 'take_taxi': {
      const { taxi } = state.nav, reach = (taxi ? carGap(state, unit, taxi.vehicleId) : null) ?? gap;
      return { tier: ici, gap: reach <= PORCH ? AHEAD + reach / 10 : reach };
    }
    case 'call_taxi': return { tier: ici, gap: (c.vehicleId === undefined ? null : carGap(state, unit, c.vehicleId)) ?? gap };
    // Après tout ce qui s'ouvre, se soigne ou se porte ; avant observer, demander un numéro et saluer. Le moins cher d'abord.
    case 'give': return { tier: TIER.observer, gap: -1 / (1 + giftPrice(state, c.goodId)) };
    case 'greet': return { tier: TIER.observer, gap: 3 * LAST + gap };
    // Il est venu pour ça : conclure passe devant le comptoir et la porte d'à côté.
    case 'phone_settle': return { tier: ici, gap: AHEAD + gap / 10 };
    // Caisse, comptoir, porte ou voiture d'abord, même plus loin et même pour un ami : le numéro reste sous T.
    case 'phone_ask_number': return { tier: TIER.observer, gap: LAST + gap };
    case 'order': {
      // Un blessé dans les bras : le ramener chez lui passe avant de le poser.
      // Dans un immeuble, il faut encore descendre : l'ascenseur aussi.
      if (c.order.type === 'deposer' || c.order.type === 'descendre') return { tier: ici, gap: isUpstairs(unit.pos) ? LAST : 0 };
      if (fight && HELP.has(c.order.type)) return { tier: TIER.secours, gap };
      const car = carOf(state, map, c);
      return { tier: ici, gap: car ? car.gap(unit.pos) + (state.homes.scoutingId !== null ? WATCHING + 1 : 0) : gap };
    }
    default: return { tier: ici, gap: doorGap(state, map, unit, c, passageGap(state, map, unit, c) ?? gap) };
  }
}
/** Caisses que demande chaque action. Une fois ouvertes, il reste à sortir : rentrer redevient le but. */
const BOXES: Partial<Record<MissionKind, readonly ContainerKind[]>> = {
  braquage: ['caisse_enregistreuse', 'coffre_fort'], entrepot: ['caisse_contrebande'], bijouterie: ['vitrine_bijoux'], fourgon: ['caisse_fonds'],
  train_fret: ['wagon'], coffre_banque: ['coffre_fort', 'casier_banque'], vente_encheres: ['lot_encheres'],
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
/** Prix d'un cadeau du sac, en comptoir. */
function giftPrice({ player }: GameState, goodId: number): number {
  const kind = player.bag.find((g) => g.id === goodId)?.kind, gifts: Partial<Record<string, { price: number }>> = PHONE.friends.gifts;
  return (kind && gifts[kind]?.price) || 0;
}
/** Le butin d'un coup pas encore commencé. */
function isUntouched({ mission }: GameState, c: Command | null): boolean {
  if (mission?.kind !== 'sortie' || c?.type !== 'order' || c.order.type !== 'ramasser') return false;
  const { containerId } = c.order, box = mission.containers.find((b) => b.id === containerId);
  return !!box && isPrize(box);
}
function carGap(state: GameState, unit: Unit, id: number): number | null {
  const car = vehicleById(state, id);
  return car && reachGap(car, unit.pos);
}

/** La rue où il est va être attaquée : ce qui prend la touche. La défendre, sauf s'il a un homme à terre à secourir. null : pas d'attaque annoncée, ou il est au milieu d'un geste. */
function defenceFirst<T extends Rankable>(state: GameState, unit: Unit, offers: readonly T[]): T[] | null {
  const streets = offers.filter((o) => o.command?.type === 'defend_now' && o.reason === null).sort((a, b) => distance(unit.pos, a.pos) - distance(unit.pos, b.pos));
  if (!streets.length || offers.some((o) => o.command?.type === 'stop_task' || o.command?.type === 'lock_try')) return null;
  const isDown = (id: number) => state.mission?.units.some((u) => u.id === id && u.life === 'a_terre');
  const fallen = offers.filter(({ command: c, reason }) => reason === null && c?.type === 'order' && (c.order.type === 'soigner' || c.order.type === 'porter') && isDown(c.order.targetId));
  return fallen.length ? fallen : [streets[0]!];
}

/** Filtre, classe et retire les doublons. La première qui n'est pas `aside` est celle de la touche E : voir `mainOffer`. */
export function rankOffers<T extends Rankable>(state: GameState, offers: readonly T[]): (T & Ranked)[] {
  const unit = playerUnit(state), map = getMap();
  if (!unit || !offers.length) return [];
  const fight = underThreat(state), home = offers.find((o) => o.command?.type === 'extract');
  const holding = isHolding(state, map, unit, offers);
  // Il est devant une porte qui restera fermée : la touche le dit, elle n'ouvre pas celle d'en face.
  const faced = isUpstairs(unit.pos) ? flatLookedAt(state, map, unit, REACH, GLANCE) : null, shut = faced !== null && !faced.open;
  // Sur le palier, sans viser : un voisin qui passe ne prend pas la touche à cette porte, ni à la serrure en cours.
  const { active } = state.homes, onLanding = isUpstairs(unit.pos) && !state.player.intent.aiming && !isIndoors(state, map, unit) && (shut || !!active?.task || !!active?.lock);
  let looked: string | null | undefined;
  const seenHome = () => (looked === undefined ? (looked = homeLookedAt(state, map, unit)) : looked);
  // Un meuble qu'il peut fouiller passe devant la sortie par la fenêtre, même plus loin d'un pas : elle reste sous T.
  const search = Math.max(-Infinity, ...offers.map((o) => (o.command?.type === 'search_furniture' && o.reason === null ? distance(unit.pos, o.pos) : -Infinity)));
  const gazed = furnitureLookedAt(state, map, unit, offers), customer = isCustomer(state, map, unit, offers);
  // Il est là pour fouiller : la radio attend, sauf s'il en est nettement plus près que du meuble.
  const nearest = Math.min(Infinity, ...offers.map((o) => (o.command?.type === 'search_furniture' && o.reason === null ? distance(unit.pos, o.pos) : Infinity))), guest = isHostHome(state, state.homes.active?.homeId), loot = customer || guest ? Infinity : gazed?.gap ?? nearest;
  const urgent = defenceFirst(state, unit, offers);
  const found: (T & Ranked)[] = [];
  for (const o of offers) {
    const c = o.command ?? o.like ?? null;
    // Défendre est sous E ou n'est pas là : jamais sous T, avec les délits.
    if (urgent?.includes(o)) { found.push({ ...o, tier: TIER.defendre, gap: distance(unit.pos, o.pos), aside: false }); continue; }
    if (c?.type === 'defend_now') continue;
    if (o.reason === 'inutile' || o.reason === 'introuvable') continue;
    if (fight && !(c && helpsInFight(state, c))) continue;
    const homeId = c?.type === 'enter_home' || c?.type === 'scout_home' ? c.homeId : null;
    if (homeId !== null && homeFacts(state, homeId)?.owned) continue;
    if (c?.type === 'scout_home' && c.homeId !== null) {
      const { scoutingId, active } = state.homes;
      if (scoutingId !== null || active?.enteredBy || active?.task || active?.lock) continue;
      if (distance(unit.pos, o.pos) > (isUpstairs(unit.pos) ? LANDING : PORCH) && seenHome() !== c.homeId) continue;
    }
    const car = c && carOf(state, map, c), theft = car?.theft === true || c?.type === 'take_display_car';
    if (car?.theft && !fight && walksPast(state, unit, car.gap)) continue;
    // Voler un véhicule est toujours un délit : sous T, même s'il n'y a rien d'autre à faire. En client ou invité, fouiller aussi.
    const crime = theft || ((customer || guest) && c?.type === 'search_furniture') || (customer && isUntouched(state, c));
    const { tier, gap: near } = place(state, map, unit, c, o.pos, fight);
    // Le meuble regardé passe devant les autres, avec assez d'écart pour prendre la touche à celui déjà affiché.
    const far = gazed && c?.type === 'search_furniture' && c.index !== gazed.index ? Math.max(near, gazed.gap + STICKY + near / LAST) : near;
    // Rentrer abandonne l'action en cours : ce qui la fait avancer passe devant. Sinon, rentrer reste premier.
    const gap = home && tier === TIER.ici && advances(state, c) ? AHEAD + far / 10 : c?.type === 'enter_home' && state.homes.active?.enteredBy ? Math.max(far, search + 2 * STICKY) : crime ? LAST + far : c?.type === 'toggle_radio' && loot < Infinity && loot - far < 2 * STICKY ? Math.max(far, loot + 2 * STICKY) : far;
    // Contrat : tant qu'on le regarde, l'offre reste sous la touche et dit pourquoi elle attend. Trahir ne se fait jamais par erreur.
    const shown = o.reason === null || (c?.type === 'close_contract' && (o.reason === 'en_vue' || o.reason === 'equipe_trop_pres'));
    // Tenu en joue : la touche reste aux demandes, même refusées à cet instant. Le reste s'atteint par T.
    const kept = holding && !(c?.type === 'demand' && c.what !== 'partir');
    found.push({ ...o, tier: tier + (shown ? 0 : TIER.refus), gap, aside: crime || kept || c?.type === 'betray_contract' || (shut && homeId !== null && homeId !== faced!.id) || (c?.type === 'demand' && (onLanding || !state.player.intent.aiming)) || (c?.type === 'racket' && c.deal === 'menace' && !state.player.intent.aiming) });
  }
  // Deux modules peuvent proposer la même commande : la mieux placée reste.
  const seen = new Set<string>();
  found.sort((a, b) => a.tier - b.tier || a.gap - b.gap);
  // L'action repoussée par la défense vient juste après elle, avant les délits.
  if (urgent) { const late = (o: Ranked) => Number(o.tier !== TIER.defendre && (o.aside || o.tier >= TIER.refus)); found.sort((a, b) => late(a) - late(b)); }
  // Tenu en joue, la demande affichée mène la liste, même refusée : T va droit à la fouille, sans passer par les autres refus.
  const first = holding ? found.findIndex((o) => !o.aside) : 0;
  if (first > 0) found.unshift(...found.splice(first, 1));
  // Saluer ne prend la touche à rien : ce qui est refusé ou rangé sous T ne compte pas. Derrière la défense de la rue, il reste le second choix.
  const isGreeting = (o: Rankable) => o.command?.type === 'greet', busy = found.some((o) => !o.aside && o.tier < TIER.refus && o.tier !== TIER.defendre && !isGreeting(o) && o.command?.type !== 'give');
  return found.filter((o) => {
    if (busy && isGreeting(o)) return false;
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
