/** Ce que l'on voit et entend : lumière, cône de vision, bruit. */
import { AI, HOMES, NPC, PLAYER } from '../../data';
import { clockOf, daylightOf, weatherMult } from '../city';
import { stainMult } from '../crime';
import { phoneGlow } from '../phone/read';
import { legacyBonus } from '../economy';
import { PHONE_OPEN, V4_OPEN, angleDelta, clamp, distance, headingTo, inRect, isActive, isUpstairs } from '../query';
import { PLAYER_ID, type EntityId, type GameState, type MapDef, type Mind, type Unit, type Vec2 } from '../types';
import { floorOf, getMap, homeById, inHome, interiorOf, isVenueOpen, lineOfSight, toHome } from '../world';
import { isHome, num, sees, type Scene } from './common';
import { isOpen } from './people';
import { isHosting, isInvited } from './host';
import { glowNotice } from './phone';
import { folkOfVenue, offence, openVenue } from './venue/rules';

/** Portée d'un lampadaire, en mètres, et lumière à son pied. Les néons et le ciel éclairent un peu partout. */
const LAMP_REACH = 7, LAMP_LIGHT = 0.85, GLOW = 0.15;
/** Part du jour qui entre par les fenêtres ; lumière d'une maison où tout dort. */
const WINDOWS = 0.75, DARK_ROOM = 0.08;
/** À la limite de la vue, on se remarque trois fois moins vite que de tout près. */
const FAR_SHARE = 0.35;
/** Une arme levée se remarque plus vite qu'une silhouette. */
const MENACE = 1.6;
const HALF_CONE = (NPC.vision.angleDeg * Math.PI) / 360;

let lamps: { map: MapDef; cells: Map<number, Vec2[]> } | null = null;
const keyOf = (x: number, z: number) => Math.floor(z / LAMP_REACH) * 1024 + Math.floor(x / LAMP_REACH);
/** Lampadaires par carreau : la carte ne change jamais, la liste se fait une fois. */
function lampsOf(map: MapDef): Map<number, Vec2[]> {
  if (lamps?.map === map) return lamps.cells;
  const cells = new Map<number, Vec2[]>();
  for (const o of map.objects) {
    if (o.asset !== 'lampadaire' && o.asset !== 'projecteur') continue;
    const p = { x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2 }, key = keyOf(p.x, p.z);
    const list = cells.get(key);
    if (list) list.push(p); else cells.set(key, [p]);
  }
  lamps = { map, cells };
  return cells;
}

/** Quelqu'un est debout chez lui : il a allumé. */
function isLit(state: GameState, homeId: string): boolean {
  for (const mind of Object.values(state.npc.minds)) {
    // Encore sur le seuil, il n'a rien allumé.
    if (mind.asleep || state.time.now < num(mind.memo, 'seuilA') || !mind.residentId?.startsWith(`${homeId}:`)) continue;
    if (state.mission?.units.some((u) => u.id === mind.unitId && isActive(u))) return true;
  }
  return false;
}

/** Lieu fermé : les lampes sont éteintes, il ne reste que la veilleuse et le jour des vitrines. null : il est ouvert, ou ce n'en est pas un. */
function closedLight(state: GameState, map: MapDef, pos: Vec2): number | null {
  const here = isUpstairs(pos) ? openVenue(state, map) : null;
  return here && !isVenueOpen(state, here.venue.id) ? Math.max(HOMES.venue.night.light, daylightOf(state) * WINDOWS) : null;
}
/** Lumière en ce point, 0 à 1 : heure, lampadaires, pièces éclairées. Pure. */
export function lightAt(state: GameState, map: MapDef, pos: Vec2): number {
  const sky = daylightOf(state);
  const active = state.homes.active, closed = closedLight(state, map, pos);
  if (active?.enteredBy) {
    const home = homeById(map, active.homeId);
    if (home && inHome(map, home, pos)) return isLit(state, home.id) ? NPC.vision.indoorLit : closed ?? Math.max(DARK_ROOM, sky * WINDOWS);
  }
  // Hall, paliers et lieu ouvert : toujours éclairés.
  if (isUpstairs(pos)) return closed ?? NPC.vision.indoorLit;
  let light = Math.max(GLOW, sky);
  const cells = lampsOf(map);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (const p of cells.get(keyOf(pos.x + dx * LAMP_REACH, pos.z + dz * LAMP_REACH)) ?? []) {
        light = Math.max(light, LAMP_LIGHT * (1 - (distance(p, pos) / LAMP_REACH) ** 2));
      }
    }
  }
  return clamp(light, 0, 1);
}

/** Jusqu'où l'on voit quelqu'un placé à cet endroit. */
export function sightTo(state: GameState, map: MapDef, pos: Vec2, crouched: boolean, indoor: boolean): number {
  const { range, nightMult, crouchMult } = NPC.vision;
  return range * (nightMult + (1 - nightMult) * lightAt(state, map, pos)) * (crouched ? crouchMult : 1) * (indoor || isUpstairs(pos) ? 1 : weatherMult(state, 'sightMult'));
}

/** Une arme levée, ou un coup porté à quelqu'un. Des poings en garde ne sont pas une arme. */
export const isThreatening = (o: Unit): boolean => o.vehicleId === null
  && (((o.action === 'vise' || o.action === 'tire') && o.weapon.id !== 'poings') || (o.action === 'frappe' && o.targetId !== null));

/** À quel point la tenue, le masque et la compagnie du personnage attirent l'œil. */
function notice(s: Scene, o: Unit): number {
  const { state } = s.ctx, { player } = state;
  const skill = Math.max(0, 1 + AI.discretionPerLevel * o.stats.skills.discretion);
  if (o.manId !== PLAYER_ID) return skill;
  const outfit = PLAYER.outfits[player.outfit], { light } = clockOf(s.now);
  return skill * (outfit.noticeNight + (outfit.noticeDay - outfit.noticeNight) * light) * (player.masked ? PLAYER.maskNotice : 1)
    * (PLAYER.solo.noticeMult + PLAYER.solo.perFollower * (s.team.length - 1))
    // V4 : une tenue tachée inquiète, un beau parleur rassure.
    * (V4_OPEN ? stainMult(state) * Math.max(0, 1 + legacyBonus(state, 'suspicion_temoin')) : 1)
    // Téléphone : l'écran éclaire son visage.
    * (PHONE_OPEN ? glowNotice(state) : 1);
}

/** Une arme en main dans une boutique, la sienne ou celle d'un de ses hommes. */
const carries = (o: Unit): boolean => o.weapon.id !== 'poings';

/** Boutique ouverte, entrée par la porte : l'équipe est chez un commerçant qui attend des clients. Entré avant la fermeture, on le reste. */
export function isShopping(s: Scene, mind: Mind): boolean {
  if (s.def?.kind !== 'commerce' || s.home?.enteredBy !== 'cle' || mind.memo.vole === true) return false;
  return mind.memo.client === true || isOpen(s.ctx.state, s.def.id);
}
/** La pièce où l'on entre. L'arrière-boutique n'est pas pour les clients. */
function isPublic(s: Scene, p: Vec2): boolean {
  const at = toHome(s.ctx.map, s.def!, p), room = interiorOf(s.ctx.map, s.def!.id)?.rooms.find((r) => inRect(at, r.rect));
  return !room || room.module === HOMES.plans.commerce.door || room.module === HOMES.plans.commerce.bigDoor;
}
/** La main dans un meuble, ou un objet pris à l'instant : il se voit encore `justTaken` secondes. */
const isStealing = (s: Scene, o: Unit): boolean => s.home !== null && ((s.home.task?.kind === 'fouille' && s.home.task.unitId === o.id)
  || (o.manId === PLAYER_ID && s.now - num(s.home.memo, 'pris_a', -Infinity) <= NPC.vision.justTaken));
/** Client : dans la partie publique, visage découvert, mains vides, et qui ne touche à rien. */
function isWelcome(s: Scene, mind: Mind, o: Unit): boolean {
  if (!isShopping(s, mind)) return false;
  mind.memo.client = true;
  // Pris la main dans un meuble : ce n'est plus jamais un client.
  if (isStealing(s, o)) { mind.memo.vole = true; return false; }
  return isPublic(s, o.pos) && !isThreatening(o) && !carries(o) && !(o.manId === PLAYER_ID && s.ctx.state.player.masked);
}

/** Dans un couloir d'immeuble : il s'en prend à une porte, celle de ce témoin ou d'un autre, ou il est chez un voisin dont la porte a cédé. */
function isPrying(s: Scene, mind: Mind, u: Unit, o: Unit): boolean {
  const { active } = s.ctx.state.homes;
  if (!active || mind.residentId === null || !isUpstairs(u.pos) || (active.enteredBy !== null && mind.residentId.startsWith(`${active.homeId}:`))) return false;
  if (active.enteredBy === null) return active.task?.unitId === o.id || (active.lock !== null && o.manId === PLAYER_ID);
  return s.def?.towerId !== undefined && active.enteredBy !== 'cle' && inHome(s.ctx.map, s.def, o.pos);
}

export interface Glimpse { unit: Unit; gap: number; menace: boolean; /** Arme levée, ou seulement en main chez un commerçant : la raison qu'il donne. */ armed: boolean; /** Un client qui sort une arme, menace, fouille ou vole : plus aucun doute. */ flagrant: boolean; /** Soupçon par seconde. */ gain: number }

/** L'homme de l'équipe qu'il remarque le plus, ou null. Le cône, la lumière et les murs comptent ; tout près, on se sent observé. */
export function watch(s: Scene, mind: Mind, u: Unit): Glimpse | null {
  if (mind.asleep) return null;
  const { state, map } = s.ctx, { near, perSecond } = NPC.vision;
  // Un employé n'est pas chez lui, même quand sa boutique est ouverte au vol.
  const folk = folkOfVenue(mind), home = folk === null && isHome(s, mind, u);
  let best: Glimpse | null = null;
  for (const o of s.team) {
    const gap = distance(u.pos, o.pos);
    if (gap > NPC.vision.range || (o.vehicleId !== null && home)) continue;
    const close = gap <= near;
    if (!close && Math.abs(angleDelta(u.heading, headingTo(u.pos, o.pos))) > HALF_CONE) continue;
    // Dans un lieu éteint, l'écran allumé du téléphone se voit d'aussi loin qu'en plein jour.
    const beacon = PHONE_OPEN && o.manId === PLAYER_ID && phoneGlow(state) > 0 && closedLight(state, map, o.pos) !== null;
    const range = beacon ? NPC.vision.range : sightTo(state, map, o.pos, o.crouched, home);
    if ((!close && gap > range) || !sees(s, u.pos, o.pos)) continue;
    const menace = isThreatening(o), shopping = home && isShopping(s, mind);
    // Dans un lieu ouvert au public, chacun a ses propres raisons : `venue/rules.ts`.
    const wrong = folk === null ? 0 : offence(s, mind, o, isStealing(s, o)), armed = menace || ((shopping || wrong > 0) && carries(o));
    // Dans la rue, seul un geste menaçant inquiète. Chez soi, une simple présence suffit.
    // Chez une amie qui le reçoit, il est le bienvenu tant qu'il ne prend rien.
    const guest = home && !isStealing(s, o) && isInvited(s), robs = isHosting(s, mind) && isStealing(s, o);
    const intruder = home ? s.def !== null && inHome(map, s.def, o.pos) && !guest && !isWelcome(s, mind, o) : robs || wrong > 0 || (folk !== 'client' && isPrying(s, mind, u, o));
    const flagrant = robs || wrong === 2 || (shopping && (menace || (intruder && (armed || mind.memo.vole === true))));
    const gain = !menace && !intruder ? 0
      : perSecond * notice(s, o) * (1 - (1 - FAR_SHARE) * Math.min(1, gap / Math.max(range, near))) * (menace ? MENACE : 1);
    if (!best || (flagrant && !best.flagrant) || (flagrant === best.flagrant && (gain > best.gain || (gain === best.gain && gap < best.gap)))) best = { unit: o, gap, menace, armed, flagrant, gain };
  }
  return best;
}

/** Ce qu'il reste d'un bruit à son oreille, 0 à 1. Le sommeil (`asleepMult`) et les murs l'étouffent. */
export const loudness = (s: Scene, mind: Mind, u: Unit, from: Vec2, radius: number, asleepMult?: number): number => heardAt(s, u.pos, mind.asleep, from, radius, asleepMult);
/** Le même, pour quelqu'un qui n'a pas encore d'unité. */
export function heardAt(s: Scene, at: Vec2, asleep: boolean, from: Vec2, radius: number, asleepMult = NPC.hearing.asleepMult): number {
  const gap = distance(at, from);
  // D'un étage à l'autre, seuls les voisins en données entendent : voir `tower/neighbours.ts`.
  if (gap >= radius || floorOf(at) !== floorOf(from)) return 0;
  const { throughWall } = NPC.hearing;
  const reach = radius * (asleep ? asleepMult : 1) * (sees(s, at, from) ? 1 : throughWall);
  return gap >= reach ? 0 : 1 - gap / reach;
}

/** Quelqu'un voit ce point en ce moment, `except` mis à part : passant, policier, homme d'un gang ou habitant éveillé. Pure. */
export function isWatched(state: GameState, pos: Vec2, except: readonly EntityId[] = []): boolean {
  const { mission, npc, crowd } = state;
  if (!mission) return false;
  const map = getMap();
  const range = sightTo(state, map, pos, false, false);
  const looks = (p: Vec2, heading: number) => {
    const gap = distance(p, pos);
    return gap <= range && (gap <= NPC.vision.near || Math.abs(angleDelta(heading, headingTo(p, pos))) <= HALF_CONE) && lineOfSight(state, map, p, pos);
  };
  return mission.units.some((u) => u.faction !== 'equipe' && isActive(u) && !except.includes(u.id) && !npc.minds[u.id]?.asleep && looks(u.pos, u.heading))
    || crowd.walkers.some((w) => !except.includes(w.id) && w.action !== 'cache' && looks(w.pos, w.heading));
}
