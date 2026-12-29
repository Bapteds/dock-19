/** Ville ouverte : quels lieux montrer, lesquels sont à portée, et comment y envoyer l'équipe. */
import type { PickResult } from '../app/api';
import { cellCenter, distance, inRect, isActive, rectCenter, vehicleById } from '../core/query';
import type { CellRect, GameState, MissionState, Place, SiteDef, Unit, Vec2 } from '../core/types';
import { placesOf } from '../core/world';
import { ACTIONS, ASSETS, BUSINESS, CITY, MISSIONS, POLICE, SHOPS, STREETS } from '../data';
import { homeStop, moveTo, riding } from './cars';
import type { IconId } from './icons';
import { activeTeam, selected, selectAll, team } from './orders';
import { store } from './store';
import { clock, isSiteKind, money, siteKind, siteName, theStreet, v3Open, type SiteKind } from './text';
import { closedNote } from './text-v4';
import { BUSINESS_IDS, type BusinessId, type ShopId, type SiteId, type StreetEvent, type StreetEventId, type StatId, type StreetId } from '../core/types';

/** Secondes de jeu où un lieu quitté reste affiché : à la limite, ses boutons ne clignotent pas. */
const HOLD = 1.2;
/** Mètres autour de la zone d'une rue du gang où l'on propose de la prendre. */
const HALO = 12;
/** On s'arrête là en allant vers une rue du gang : entrer dans la zone lance la prise. */
const THRESHOLD = 9;
/** Un autre lieu doit être plus proche d'autant pour remplacer celui affiché. */
const STICKY = 3;
/** Autour de l'équipe, les murs s'ouvrent : un clic y vise le sol, pas le bâtiment. */
const OPEN_WALLS = 14;

export const keyOf = (p: Place): string => `${p.kind}_${p.streetId}${p.ref ? `_${p.ref}` : ''}`;
export const rectDistance = (p: Vec2, r: CellRect): number =>
  Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d));
const zoneOf = (id: StreetId): CellRect => store.api.map.streets[id].captureZone;
export const strolling = (m: MissionState): boolean => m.sortie !== null && m.kind === 'sortie';
export const isThreat = (s: GameState, p: Place): boolean => p.kind === 'rue' && s.streets[p.streetId].owner === 'joueur';
export const businessIn = (s: GameState, id: StreetId): BusinessId | undefined =>
  BUSINESS_IDS.find((b) => s.businesses[b].streetId === id && s.businesses[b].level > 0);

/** Hommes à terre qu'un départ abandonnerait. Même règle que `world` : dans la zone, ou porté par un homme qui y est, il est sauvé. */
export function leftBehind(m: MissionState): Unit[] {
  const inside = team(m).filter((u) => isActive(u) && inRect(u.pos, m.exitZone));
  return team(m).filter((u) => u.life === 'a_terre' && !inRect(u.pos, m.exitZone) && !inside.some((x) => x.id === u.carriedBy));
}

export const eventOf = (s: GameState, p: Place): StreetEvent | undefined => s.city.events.find((e) => String(e.id) === p.ref && e.memo.fini !== true);
export const isBase = (p: Place): boolean => p.kind === 'planque' || p.kind === 'relais';

// --- À portée ------------------------------------------------------------------------

export interface Nearby { all: Place[]; main: Place | null; threat: Place | null }
const NONE: Nearby = { all: [], main: null, threat: null };
let memo: { state: GameState; tick: number; mission: number; value: Nearby } | null = null;
let lastNear = new Map<string, number>();
let shownKey = '';

/** Lieux de la ville, celui dont on montre les boutons, et la rue menacée où l'on se trouve. Un calcul par pas. */
export function nearby(state: GameState): Nearby {
  const m = state.mission;
  if (!m?.sortie || m.outcome) return NONE;
  if (memo?.state === state && memo.tick === state.time.tick && memo.mission === m.id) return memo.value;
  if (memo?.state !== state || memo.mission !== m.id) { lastNear = new Map(); shownKey = ''; }
  const all = placesOf(state);
  const standing = team(m).filter(isActive);
  const busy = m.sortie.actionStartedAt !== null;
  const gap = (p: Place) => Math.min(...standing.map((u) => (p.kind === 'rue' ? rectDistance(u.pos, zoneOf(p.streetId)) : distance(u.pos, p.pos))));
  let main: Place | null = null, best = Infinity, threat: Place | null = null;
  for (const p of all) {
    const key = keyOf(p);
    const danger = isThreat(state, p);
    // Une seule action à la fois : pendant l'une, on ne propose pas de prendre une rue.
    if (p.kind === 'rue' && busy) continue;
    // Dans le lieu du coup en cours, le panneau n'a plus rien à dire.
    if (p.kind === 'site' && m.kind === siteKind(p.ref!)) continue;
    // L'épicerie est aussi un commerce : un seul panneau, celui de l'épicerie, propose les deux.
    if (p.kind === 'commerce' && p.ref === 'epicerie') continue;
    // La camionnette attend devant la planque ou le relais : c'est un bouton de leur panneau.
    if (p.kind === 'livraison' && m.kind !== 'livraison') continue;
    if (p.kind === 'rue' && !danger ? gap(p) <= HALO : p.near) lastNear.set(key, m.elapsed);
    if (m.elapsed - (lastNear.get(key) ?? -1e9) > HOLD) continue;
    if (danger) { threat = p; continue; }
    const d = gap(p) - (key === shownKey ? STICKY : 0);
    if (d < best) { best = d; main = p; }
  }
  shownKey = main ? keyOf(main) : '';
  const value = { all, main, threat };
  memo = { state, tick: state.time.tick, mission: m.id, value };
  return value;
}

// --- Le conseil du moment --------------------------------------------------------------

export type Advice = 'epicerie' | 'maison' | 'vente' | 'rue';
/** Un seul de ces coups réussi, et l'épicerie n'est plus « le premier ». */
const JOBS: readonly StatId[] = [
  'braquages_reussis', 'cambriolages', 'passants_braques', 'rackets', 'rues_prises', 'voitures_volees', 'livraisons',
  'fourgons_braques', 'entrepots_pilles', 'bijouteries_braquees', 'contrats_remplis',
];
export const isBeginner = (s: GameState): boolean => s.heist.done === 0 && JOBS.every((id) => !s.stats[id]);
/** Quoi faire ensuite, d'après ce qu'il a déjà réussi. Le seul conseil du jeu : la planque et la rue disent celui-ci. */
export function advice(s: GameState): Advice | null {
  if (isBeginner(s) && s.heist.availableAt <= s.time.now && !closedNote(s, store.api.map.heist.buildingId)) return 'epicerie';
  if (v3Open(store.api.map)) {
    if (!s.stats.cambriolages) return 'maison';
    if (s.finance.goods.length || s.player.bag.length) return 'vente';
  }
  return !s.stats.rues_prises && canTake(s, 'rue_acacias') ? 'rue' : null;
}
/** Le même conseil, en une phrase, pour la rue. Se tait une fois la première rue prise, ou entré chez quelqu'un : il a choisi son coup. */
export function adviceLine(s: GameState): string | null {
  const now = s.stats.rues_prises || s.homes.active?.enteredBy ? null : advice(s);
  switch (now) {
    case 'epicerie': return 'Premier coup : l\'épicerie, suis la flèche';
    case 'maison': return 'Cambriole une maison, quand elle est vide';
    case 'vente': return 'Vends ce que tu as volé à un receleur';
    case 'rue': return `Prends ${theStreet(STREETS.rue_acacias.name)}, suis la flèche`;
    default: return null;
  }
}
/** Débuts : le lieu du conseil garde une flèche. */
export function firstSteps(s: GameState, m: MissionState): Place | null {
  if (!strolling(m) || m.stage !== 'approche' || s.stats.rues_prises > 0) return null;
  const { all, main } = nearby(s), now = advice(s), heist = now === 'epicerie';
  if (s.homes.active?.enteredBy || !(heist || (now === 'rue' && m.loot.money < 1))) return null;
  const place = all.find((p) => (heist ? p.kind === 'epicerie' : p.kind === 'rue' && p.streetId === 'rue_acacias'));
  return place && (!main || keyOf(main) !== keyOf(place)) ? place : null;
}

// --- Y aller ---------------------------------------------------------------------------

function goal(state: GameState, p: Place, units: Unit[]): Vec2 {
  if (isBase(p) && riding(units)) {
    const { hideout, relays } = store.api.map;
    return p.kind === 'planque' ? hideout.vehicleSpawn.pos : relays.find((x) => x.streetId === p.streetId)?.vehicleSpawn.pos ?? homeStop(units[0]!.pos);
  }
  if (p.kind !== 'rue' || isThreat(state, p)) return p.pos;
  const zone = zoneOf(p.streetId);
  const west = units[0]!.pos.x < rectCenter(zone).x;
  return { x: west ? zone.cx - THRESHOLD : Math.min(store.api.map.x0 + store.api.map.width - 1, zone.cx + zone.w + THRESHOLD), z: p.pos.z };
}
/** Sans sélection, toute l'équipe part. */
export function crew(): Unit[] {
  if (!selected().length) selectAll();
  return selected();
}
export function sendTo(p: Place, run = false): void {
  const state = store.api.getState();
  const units = crew();
  if (!state?.mission?.sortie || !units.length) return;
  store.sound('clic');
  moveTo(units, goal(state, p, units), run);
  store.toast(`En route : ${placeLabel(state, p).name}`);
}

/**
 * Bâtiment d'un lieu sous la souris. La caméra est orthographique : le point à la hauteur h sous le curseur
 * est le point du sol décalé de h fois un vecteur fixe.
 */
export function placeAt(pick: PickResult): Place | null {
  const state = store.api.getState();
  const ground = pick.ground;
  if (!state?.mission?.sortie || !ground || pick.unitId !== null || pick.containerId !== null) return null;
  const { renderer, map } = store.api;
  const t = renderer.cameraTarget();
  const o = renderer.project(t, 0), x = renderer.project({ x: t.x + 1, z: t.z }, 0);
  const z = renderer.project({ x: t.x, z: t.z + 1 }, 0), up = o.y - renderer.project(t, 1).y;
  const [a, b, c, d] = [x.x - o.x, z.x - o.x, x.y - o.y, z.y - o.y];
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-6) return null;
  const vx = (-b * up) / det, vz = (a * up) / det;
  for (let h = 8; h >= 0; h -= 0.5) {
    const p = { x: ground.x + vx * h, z: ground.z + vz * h };
    const hit = map.buildings.find((y) => inRect(p, y.rect) && ASSETS[y.asset].size[1] >= h);
    if (!hit) continue;
    if (activeTeam().some((u) => rectDistance(u.pos, hit.rect) < OPEN_WALLS)) return null;
    return nearby(state).all.find((y) => (y.kind === 'planque' && hit.id === map.hideout.buildingId)
      || (y.kind === 'epicerie' && hit.id === map.heist.buildingId) || (y.kind === 'local' && hit.businessLot === y.streetId)
      || (y.kind === 'relais' && map.relays.some((x) => x.streetId === y.streetId && x.buildingId === hit.id))
      || (y.kind === 'site' && map.sites.some((x) => x.id === y.ref && x.buildingId === hit.id))
      || (y.kind === 'commerce' && map.shops.some((x) => x.id === y.ref && x.buildingId === hit.id))) ?? null;
  }
  return null;
}

// --- Noms -------------------------------------------------------------------------------

export interface PlaceLabel { name: string; note: string; icon: IconId; tone: string; height: number }
export function placeLabel(s: GameState, p: Place): PlaceLabel {
  switch (p.kind) {
    case 'planque': return { name: 'Planque', note: '', icon: 'planque', tone: 'equipe', height: 3 };
    case 'epicerie': {
      const wait = s.heist.availableAt - s.time.now;
      return { name: 'Épicerie', note: wait > 0 ? clock(wait) : closedNote(s, store.api.map.heist.buildingId) ? 'fermé' : '', icon: 'argent', tone: '', height: 3.4 };
    }
    case 'local': {
      const id = businessIn(s, p.streetId);
      const stored = id ? s.businesses[id].stored.money : 0;
      return { name: id ? BUSINESS.types[id].name : 'Local vide', note: stored >= 1 ? money(stored) : '', icon: 'ville', tone: '', height: 3.4 };
    }
    case 'rue': {
      const { attack } = s.streets[p.streetId];
      const threat = isThreat(s, p);
      const locked = !threat && !canTake(s, p.streetId);
      return {
        name: STREETS[p.streetId].name, note: threat && attack ? clock(attack.at - s.time.now) : '',
        icon: threat ? 'alerte' : locked ? 'cadenas' : 'jalons', tone: 'gang', height: 0.2,
      };
    }
    case 'relais': return { name: ACTIONS.relais.name, note: '', icon: 'planque', tone: 'equipe', height: 3 };
    case 'site': {
      const id = p.ref as SiteId;
      const wait = s.sites[id].availableAt - s.time.now;
      const open = s.unlocks.includes(id);
      return { name: siteName(id), note: open && wait > 0 ? clock(wait) : '', icon: open ? 'coffre' : 'cadenas', tone: open ? 'coup' : '', height: 3.4 };
    }
    case 'commerce': {
      const { status, callUntil } = s.shops[p.ref as ShopId];
      return {
        name: SHOPS[p.ref as ShopId].name, note: callUntil !== null ? clock(callUntil - s.time.now) : closedNote(s, store.api.map.shops.find((x) => x.id === p.ref)!.buildingId) ? 'fermé' : '',
        icon: callUntil !== null ? 'alerte' : 'argent', tone: callUntil !== null ? 'gang' : status === 'protege' ? 'equipe' : '', height: 3.4,
      };
    }
    case 'evenement': {
      const e = eventOf(s, p);
      return { name: e ? CITY.events.types[e.kind].name : 'Événement', note: e ? clock(e.endsAt - s.time.now) : '', icon: e ? EVENT_ICONS[e.kind] : 'alerte', tone: 'accent', height: 2.6 };
    }
    case 'livraison': return { name: s.mission?.kind === 'livraison' ? 'Livrer ici' : ACTIONS.livraison.name, note: '', icon: 'stock', tone: 'coup', height: 2.4 };
  }
}
export { siteName };
/** Où aller pour ce coup : sa porte sur la rue s'il se joue sur le plan d'un immeuble, sinon son milieu. */
export const siteSpot = (site: SiteDef): Vec2 =>
  (site.towerId && store.api.map.entrances.find((e) => e.buildingId === site.buildingId)?.pos) || rectCenter(site.interior);
export const EVENT_ICONS: Record<StreetEventId, IconId> = {
  reglement: 'tirer', recrue: 'hommes', voiture_luxe: 'monter', vendeur: 'pistolet', indic: 'coffre', agression: 'alerte', descente: 'gyrophare',
};
/** Les coups où une sonnerie appelle la police. Valeur : la note que `world` écrit, l'instant où elle se tait, puis false. L'entrepôt n'en a pas. */
const BELLS = { bijouterie: 'alarme_bijoux', train_fret: 'alarme_train', coffre_banque: 'alarme_banque', vente_encheres: 'alarme_vente' } as const;
export type Alarmed = keyof typeof BELLS;
export const isAlarmed = (kind: string): kind is Alarmed => kind in BELLS;
/** Secondes de route de la police, une fois l'alarme de ce coup finie. */
export const alarmDrive = (kind: Alarmed): number => POLICE.levels.find((l) => l.level === ACTIONS[kind].policeLevel)?.arrivalDelay ?? 0;
/** Le temps qui presse pendant l'action en cours. */
export function countdown(m: MissionState): { left: number; text: string } | null {
  if (m.kind === 'livraison') {
    const left = ACTIONS.livraison.timeLimit - (m.elapsed - (m.sortie?.actionStartedAt ?? m.elapsed));
    return { left, text: 'pour livrer' };
  }
  if (!isAlarmed(m.kind)) return null;
  const alarm = m.memo[BELLS[m.kind]];
  // Déjà recherchée à ce niveau, ou patrouille en route : la jauge de police donne le vrai délai.
  const { policeLevel } = ACTIONS[m.kind];
  const known = (store.api.getState()?.police.level ?? 0) >= policeLevel || typeof m.memo.police_a === 'number';
  if (typeof alarm === 'number' && !known) {
    // La patrouille ne part qu'à la fin de l'alarme.
    return { left: Math.max(0, alarm - m.elapsed) + alarmDrive(m.kind), text: 'avant la police' };
  }
  return null;
}
export const canTake = (s: GameState, id: StreetId): boolean => s.unlocks.includes(id) && s.unlocks.includes('prise_rue');

/** Mètres encore permis avant d'abandonner l'action en cours ; null quand s'éloigner ne coûte rien. */
export function leash(m: MissionState): number | null {
  const at = m.sortie && actionSpot(m);
  if (!at || m.kind === 'braquage' || m.kind === 'livraison' || inTower(m)) return null;
  const reach = m.kind === 'racket' ? ACTIONS.racket.range : MISSIONS.sortie.actionRange;
  return reach - Math.min(...team(m).filter(isActive).map((u) => distance(u.pos, at)));
}
/** Où l'équipe doit aller maintenant. null : elle y est, ou il n'y a qu'à fuir. */
export function nextStop(s: GameState, m: MissionState): { pos: Vec2; label: string; icon: IconId } | null {
  if (!m.sortie || m.sortie.actionStartedAt === null) return null;
  const standing = team(m).filter(isActive);
  if (!standing.length) return null;
  const done = m.objectives.filter((o) => !o.optional && o.id !== 'sortir').every((o) => o.done);
  const pos = actionSpot(m);
  if (!pos) return null;
  if (m.kind === 'livraison') {
    const van = vehicleById(s, m.sortie.vehicleId);
    if (van && !van.seats.some((id) => standing.some((u) => u.id === id))) return { pos: van.pos, label: 'La camionnette', icon: 'monter' };
    return { pos, label: 'À livrer ici', icon: 'stock' };
  }
  if (done) return null;
  const close = Math.min(...standing.map((u) => distance(u.pos, pos)));
  if (m.kind === 'racket') return close <= ACTIONS.racket.range ? null : { pos, label: 'Le commerçant', icon: 'argent' };
  if (m.kind === 'fourgon') return { pos, label: 'Le fourgon', icon: 'coffre' };
  if (isSiteKind(m.kind)) {
    const site = siteOf(m.kind);
    return !site || standing.some((u) => (site.towerId ? u.pos.level !== undefined : inRect(u.pos, site.interior))) ? null : { pos: site.towerId || !site.doors.length ? siteSpot(site) : cellCenter(site.doors[0]!), label: siteName(site.id), icon: 'coffre' };
  }
  return null;
}
const siteOf = (kind: SiteKind) => store.api.map.sites.find((x) => siteKind(x.id) === kind);
/** Le coup en cours se joue sur le plan d'un immeuble. */
export const inTower = (m: MissionState): boolean => isSiteKind(m.kind) && siteOf(m.kind)?.towerId !== undefined;
/** Où se joue l'action en cours : là où mène la flèche, et d'où l'on mesure l'éloignement. */
export function actionSpot(m: MissionState): Vec2 | null {
  const s = store.api.getState();
  const { map } = store.api;
  if (isSiteKind(m.kind)) {
    const site = siteOf(m.kind);
    return site ? siteSpot(site) : null;
  }
  switch (m.kind) {
    case 'prise': case 'defense': return rectCenter(zoneOf(m.streetId));
    case 'racket': return map.shops.find((x) => x.id === m.sortie?.shopId)?.door ?? null;
    case 'fourgon': return vehicleById(s!, m.sortie?.vehicleId ?? null)?.pos ?? null;
    case 'livraison': return m.sortie?.dropoff ? rectCenter(m.sortie.dropoff) : null;
    default: return null;
  }
}
