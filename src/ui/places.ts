/** Ville ouverte : quels lieux montrer, lesquels sont à portée, et comment y envoyer l'équipe. */
import type { PickResult } from '../app/api';
import { distance, inRect, isActive, rectCenter } from '../core/query';
import type { CellRect, GameState, MissionState, Place, Unit, Vec2 } from '../core/types';
import { placesOf } from '../core/world';
import { ACTIONS, ASSETS, BUSINESS, MISSIONS, SHOPS, STREETS } from '../data';
import type { IconId } from './icons';
import { activeTeam, selected, selectAll, send, team } from './orders';
import { store } from './store';
import { clock, money } from './text';
import { BUSINESS_IDS, type BusinessId, type ShopId, type StreetId } from '../core/types';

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

/** Débuts : le prochain lieu utile garde une flèche, jusqu'au premier braquage puis jusqu'à la première rue. */
export function firstSteps(s: GameState, m: MissionState): Place | null {
  if (!strolling(m) || m.stage !== 'approche' || s.stats.rues_prises > 0) return null;
  const { all, main } = nearby(s);
  const heist = s.heist.done === 0;
  if (heist ? s.heist.availableAt > s.time.now : m.loot.money >= 1 || !canTake(s, 'rue_acacias')) return null;
  const place = all.find((p) => (heist ? p.kind === 'epicerie' : p.kind === 'rue' && p.streetId === 'rue_acacias'));
  return place && (!main || keyOf(main) !== keyOf(place)) ? place : null;
}

// --- Y aller ---------------------------------------------------------------------------

function goal(state: GameState, p: Place, units: Unit[]): Vec2 {
  if (p.kind !== 'rue' || isThreat(state, p)) return p.pos;
  const zone = zoneOf(p.streetId);
  const west = units[0]!.pos.x < rectCenter(zone).x;
  return { x: west ? zone.cx - THRESHOLD : Math.min(store.api.map.width - 1, zone.cx + zone.w + THRESHOLD), z: p.pos.z };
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
  send(units, { type: 'aller', to: { ...goal(state, p, units) }, run });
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
      || (y.kind === 'epicerie' && hit.id === map.heist.buildingId) || (y.kind === 'local' && hit.businessLot === y.streetId)) ?? null;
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
      return { name: 'Épicerie', note: wait > 0 ? clock(wait) : '', icon: 'argent', tone: '', height: 3.4 };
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
    // V2 : à compléter par dev-ui.
    case 'relais': return { name: ACTIONS.relais.name, note: '', icon: 'planque', tone: 'equipe', height: 3 };
    case 'site': return { name: p.ref === 'bijouterie' ? ACTIONS.bijouterie.name : ACTIONS.entrepot.name, note: '', icon: 'coffre', tone: '', height: 3.4 };
    case 'commerce': return { name: SHOPS[p.ref as ShopId].name, note: '', icon: 'argent', tone: '', height: 3.4 };
    case 'evenement': return { name: 'Événement', note: '', icon: 'alerte', tone: '', height: 2.4 };
    case 'livraison': return { name: ACTIONS.livraison.name, note: '', icon: 'stock', tone: '', height: 2.4 };
  }
}
export const canTake = (s: GameState, id: StreetId): boolean => s.unlocks.includes(id) && s.unlocks.includes('prise_rue');

/** Mètres encore permis avant d'abandonner une prise ou une défense en ville ; null hors de ces actions. */
export function leash(m: MissionState): number | null {
  if (!m.sortie || (m.kind !== 'prise' && m.kind !== 'defense')) return null;
  const centre = rectCenter(zoneOf(m.streetId));
  return MISSIONS.sortie.actionRange - Math.min(...team(m).filter(isActive).map((u) => distance(u.pos, centre)));
}
