/** Repères : ce que l'équipe voit ou sait, et rien d'autre. La liste est refaite 10 fois par seconde, les corps bougent à chaque image. */
import { contractById, contractMarks } from '../../core/contracts';
import { knownCases } from '../../core/crime';
import { buildingAt, homeOf, isPlaceKnown, flatOf, knownPeople, sightOf, stepOf, targetPos as destination } from '../../core/nav';
import { personOf } from '../../core/npc';
import { PHONE_OPEN, V4_OPEN, distance, isActive, rectCenter, vehicleById } from '../../core/query';
import type { CaseFile, CivicId, CrimeKind, EmergencyKind, EntityId, GameState, MapDef, MapFilterId, MarkerIcon, MissionState, NavTarget, ServiceKind, SiteDef, SiteId, Unit, Vec2, Vehicle, VenueKind, WayId } from '../../core/types';
import { BUSINESS, CITY, NAV, SHOPS, STREETS } from '../../data';
import { aboard, isOurs } from '../cars';
import { floorName, isVenueOpen, streetHomesOf } from '../../core/world';
import { isDue } from '../../core/world/sites';
import { isOwned } from '../../core/world/home/facts';
import { hero } from '../direct';
import type { IconId } from '../icons';
import { activeTeam, team } from '../orders';
import { tripNote } from '../phone/act';
import { actionSpot, advice, businessIn, siteName, siteSpot } from '../places';
import { draftTarget, draftTargets, targetPos } from '../remote';
import { store } from '../store';
import { HOME_NAMES, REMOTE_NAMES, SERVICE_NAMES, clock, targetName, v3Open } from '../text';
import { CRIMES } from '../text-v4';
import { C, NOTICE, type Level } from './base';
import type { Look } from './marks';

/** Ce qu'un point de la carte désigne : pour la bulle, la fiche et la destination. */
export type Subject =
  /** `door` : une porte précise, `EntranceDef.id`. Absente : celle de `doorOf`. */
  | { kind: 'batiment'; id: string; door?: string } | { kind: 'voie'; id: WayId } | { kind: 'homme'; manId: EntityId } | { kind: 'repere'; id: EntityId }
  /** Ce qu'il sait d'un contrat : la cible, où rendre compte, une menace (`Vengeance.id`). */
  | { kind: 'contrat'; id: EntityId; what: 'cible' | 'rendu' | 'menace'; pos: Vec2; label: string } | { kind: 'affaire'; id: EntityId }
  | { kind: 'habitant'; id: string } | { kind: 'civique'; id: CivicId }
  /** Un coup du dehors : il n'a pas de bâtiment à lui. */
  | { kind: 'coup'; id: SiteId }
  | { kind: 'point'; pos: Vec2 } | { kind: 'equipe'; missionId: EntityId } | { kind: 'voiture'; id: EntityId } | { kind: 'note'; pos: Vec2; text: string };
interface Body { pos: Vec2; prevPos: Vec2; heading: number }
export interface Blip extends Look {
  key: string;
  pos: Vec2;
  /** Suit ce corps entre deux pas de simulation. */
  body?: Body;
  label: string;
  /** Il vient : dans combien de temps. Toujours écrit, sur les deux cartes. */
  note?: string;
  heading?: number; alpha?: number;
  /** Part du temps restant, en arc. */
  ratio?: number;
  /** Hors champ : reste accroché au bord, avec sa distance. */
  pin?: boolean;
  /** Premier niveau de détail où il se montre sur la grande carte. */
  level: Level;
  /** Aussi sur la mini-carte. */
  mini?: boolean;
  /** Pas quand la ville entière est à l'écran : il y en aurait trop. */
  close?: boolean;
  /** Qui garde sa place quand deux repères se touchent. */
  rank: number;
  subject?: Subject;
}

const FADE = 3;
/** Son nom, et son temps d'arrivée s'il vient. */
export const titleOf = (b: Blip): string => `${b.label.split(',')[0]!}${b.note ? ` · ${b.note}` : ''}`;
/** Hommes plus proches que ça, en mètres : un seul rond avec le nombre, sur la grande carte. */
const HUDDLE = 9;
export const CRESTS: Record<string, IconId> = { batte: 'batte', crochet: 'crochet', chapeau: 'chapeau', engrenage: 'engrenage', losange: 'losange', anneau: 'anneau' };
export const SERVICE_ICONS: Record<ServiceKind, IconId> = { receleur: 'main', boutique: 'gilet', concessionnaire: 'volant', avocat: 'influence', hopital: 'soigner' };
/** Un signe par sorte de lieu, et le filtre qui le montre. */
export const VENUE_LOOK: Record<VenueKind, Pick<Look, 'icon' | 'sign'>> = {
  galerie: { sign: 'sac' }, supermarche: { sign: 'panier' }, restaurant: { sign: 'couverts' }, boite: { sign: 'musique' }, sport: { sign: 'haltere' }, hotel: { sign: 'lit' }, station: { sign: 'pompe' },
  banque: { sign: 'banque' }, hopital: { icon: 'soigner' }, salon_auto: { icon: 'volant' }, vendeur_auto: { icon: 'volant' }, casse: { icon: 'pieces' }, port: { sign: 'ancre' },
};
const CARS = new Set<VenueKind>(['salon_auto', 'vendeur_auto', 'casse']);
export const MARKER_LOOK: Record<MarkerIcon, { icon: IconId; name: string }> = {
  point: { icon: 'recentrer', name: 'Point' }, etoile: { icon: 'etoile', name: 'Étoile' }, drapeau: { icon: 'jalons', name: 'Drapeau' }, maison: { icon: 'planque', name: 'Maison' },
  argent: { icon: 'argent', name: 'Argent' }, danger: { icon: 'mort', name: 'Danger' }, voiture: { icon: 'monter', name: 'Voiture' }, coeur: { icon: 'soigner', name: 'Soins' },
};

const CIVIC_ICONS: Record<CivicId, IconId> = { commissariat: 'gyrophare', tribunal: 'influence', prison: 'cadenas' };
export const CASE_ICONS: Record<CrimeKind, IconId> = { meurtre: 'mort', agression: 'poings', cambriolage: 'coffre', braquage: 'argent', vol_voiture: 'monter', incendie: 'molotov', enlevement: 'hommes' };
export const openCase = (c: CaseFile): boolean => c.status !== 'juge' && c.status !== 'classe';
const CONTRACT_LOOK = {
  cible: { shape: 'icone', icon: 'tirer', color: C.texte, size: 1.15 }, rendu: { shape: 'icone', icon: 'valide', color: C.texte, size: 1.15 }, menace: { shape: 'alerte', color: C.danger },
} as const satisfies Record<string, Look>;
const RESCUE: Record<EmergencyKind, string> = {
  ambulance: 'Ambulance', police: 'Voiture de police', inspecteur: 'L\'inspecteur', technique: 'Police technique', pompiers: 'Pompiers', depanneuse: 'Dépanneuse',
};

interface Seen { pos: Vec2; at: number; police: boolean; car: boolean; heading: number; name?: string; color?: string }
let memory = { mission: -1, seen: new Map<number, Seen>() };
const knownVan = new Map<number, { pos: Vec2; heading: number }>();
const near = (squad: Unit[], p: Vec2, d: number): boolean => squad.some((u) => distance(u.pos, p) <= d);

/** Ennemis et policiers vus ou entendus, puis leur dernière place, qui s'efface. */
function sightings(s: GameState, m: MissionState, squad: Unit[]): Seen[] {
  if (memory.mission !== m.id) { memory = { mission: m.id, seen: new Map() }; knownVan.clear(); }
  const { seen } = memory;
  for (const u of m.units) {
    if (u.faction !== 'gang' && u.faction !== 'police') continue;
    if (!isActive(u) || u.vehicleId !== null) seen.delete(u.id);
    else if (u.visible) seen.set(u.id, { pos: { ...u.pos }, at: m.elapsed, police: u.faction === 'police', car: false, heading: u.heading });
  }
  for (const v of s.traffic.vehicles) {
    if ((v.role !== 'police' && v.role !== 'secours') || v.mode === 'epave' || !near(squad, v.pos, NOTICE)) continue;
    if (v.role === 'secours') {
      const kind = s.crime.calls.find((c) => c.vehicleId === v.id)?.kind, law = kind === 'police' || kind === 'inspecteur' || kind === 'technique';
      seen.set(v.id, { pos: { ...v.pos }, at: m.elapsed, police: true, car: true, heading: v.heading, name: kind ? RESCUE[kind] : 'Secours', color: law ? C.police : C.texte });
    } else seen.set(v.id, { pos: { ...v.pos }, at: m.elapsed, police: true, car: true, heading: v.heading });
  }
  for (const [id, x] of seen) if (m.elapsed - x.at > (x.police ? NAV.policeFade : FADE)) seen.delete(id);
  return [...seen.values()];
}

const servicePlace = new WeakMap<MapDef, Map<string, string | null>>();
/** Bâtiment devant lequel se tient un service. */
export function buildingOfService(map: MapDef, id: string): string | null {
  let table = servicePlace.get(map);
  if (!table) servicePlace.set(map, (table = new Map(map.services.map((x) => [x.id, buildingAt(map, x.pos, 4)]))));
  return table.get(id) ?? null;
}
/** L'entrée où se tient le service d'un bâtiment : à quelques mètres de celle des habitants. null s'il n'en a pas. */
export function serviceDoor(map: MapDef, buildingId: string): string | null {
  const x = map.services.find((o) => buildingOfService(map, o.id) === buildingId);
  if (!x) return null;
  const doors = map.entrances.filter((e) => e.buildingId === buildingId && e.kind === 'service');
  return doors.sort((a, b) => distance(a.pos, x.pos) - distance(b.pos, x.pos))[0]?.id ?? null;
}

/** L'entrée du commissariat ou du tribunal, à côté de celle des habitants de l'immeuble. */
export function civicDoor(map: MapDef, buildingId: string): string | null {
  const c = V4_OPEN ? map.civics.find((o) => o.buildingId === buildingId) : undefined;
  if (!c) return null;
  const doors = map.entrances.filter((e) => e.buildingId === buildingId && e.kind === 'service');
  return doors.sort((a, b) => distance(a.pos, c.doorOutside) - distance(b.pos, c.doorOutside))[0]?.id ?? null;
}

/** Le milieu d'un bâtiment, null s'il n'existe pas : pas de repère, jamais une erreur. */
const middleOf = (map: MapDef, id: string): Vec2 | null => { const b = map.buildings.find((o) => o.id === id); return b ? rectCenter(b.rect) : null; };
/** La dernière voiture qu'il a quittée, vide et en état. null : il est dedans, on la lui amène, ou il n'en a pas. */
export function parkedCar(s: GameState): Vehicle | null {
  const v = s.traffic.lastCar ? vehicleById(s, s.traffic.lastCar.vehicleId) : null;
  return v && v.mode !== 'epave' && v.seats.every((x) => x === null) ? v : null;
}
/** « de 22 h à 4 h », vide si un coup se joue à toute heure. */
export const siteHours = ({ hours }: SiteDef): string => (hours ? `de ${hours[0] % 24} h à ${hours[1] % 24} h` : '');
export function blips(s: GameState): Blip[] {
  const { map, settings } = store.api, { filters } = settings.map;
  const m = s.mission, now = s.time.now, open = v3Open(map);
  const out: Blip[] = [];
  const known = (id: string | null) => id === null || isPlaceKnown(s, id);
  const add = (filter: MapFilterId | null, b: Blip) => { if (!filter || filters[filter]) out.push(b); };
  const house = (id: string, door?: string): Subject => ({ kind: 'batiment', id, door });

  // Cibles possibles de l'équipe en préparation : dessous, pour laisser lire l'icône du lieu.
  if (store.local.mapOpen) for (const t of draftTargets(s)) {
    const pos = targetPos(t);
    if (pos) add(null, { key: `choix${targetName(map, t)}${pos.x}`, pos, shape: 'rond', color: C.texte, hollow: true, ring: t.type === 'rue', size: t.type === 'rue' ? 2 : 1.5, level: 0, rank: 1, label: `Choisir : ${targetName(map, t)}` });
  }
  // Lieux connus.
  for (const id of map.streetIds) {
    const b = businessIn(s, id), lot = map.buildings.find((x) => x.businessLot === id);
    if (b && lot && known(lot.id)) add(b === 'garage' ? 'garages' : 'commerces', { key: lot.id, pos: rectCenter(lot.rect), shape: 'icone', icon: b === 'garage' ? 'volant' : 'ville', color: s.streets[id].owner === 'joueur' ? C.equipe : C.texte, level: 1, mini: true, rank: 5, label: BUSINESS.types[b].name, subject: house(lot.id) });
  }
  for (const shop of map.shops) {
    const { status, callUntil } = s.shops[shop.id], paying = status === 'protege';
    if (callUntil !== null) add(null, { key: `appel${shop.id}`, pos: shop.door, shape: 'alerte', color: C.gang, level: 0, mini: true, rank: 8, pin: true, label: `${SHOPS[shop.id].name} : il appelle`, subject: house(shop.buildingId) });
    else if (known(shop.buildingId)) add('commerces', { key: shop.id, pos: shop.door, shape: 'icone', icon: 'argent', color: paying ? C.equipe : C.gris, size: 0.9, level: 1, mini: paying, rank: 3, label: `${SHOPS[shop.id].name}${paying ? ', il paie' : ''}`, subject: house(shop.buildingId) });
  }
  const coup = (id: string, pos: Vec2, name: string, wait: number, level: Level = 1, site?: SiteDef) =>
    add('cibles', { key: `coup${id}`, pos, shape: 'losange', color: C.texte, hollow: wait > 0 || (!!site && !isDue(s, site)), level, mini: true, rank: 6, label: `${name}${wait > 0 ? `, dans ${clock(wait)}` : site?.hours ? `, ${siteHours(site)}` : ''}`, subject: site?.outdoor ? { kind: 'coup', id: site.id } : house(id) });
  for (const site of map.sites) if (s.unlocks.includes(site.id) && known(site.buildingId)) coup(site.buildingId, siteSpot(site), siteName(site.id), s.sites[site.id].availableAt - now, 1, site);
  // Le premier coup conseillé se voit de loin, tant qu'elle est ouverte et que rien n'est fait.
  coup(map.heist.buildingId, rectCenter(map.heist.interior), 'Épicerie de nuit', s.heist.availableAt - now, advice(s) === 'epicerie' ? 0 : 1);
  if (open) for (const h of streetHomesOf(map)) {
    // Une maison des quartiers neufs s'appelle `<bâtiment>/0/maison`.
    const scouted = s.homes.list[h.id]?.scouted ?? 0, id = h.id.split('/')[0]!;
    // Achetée, elle est dans les biens : plus une cible.
    if (!known(id) || isOwned(s, h.id)) continue;
    add('cibles', { key: `maison${h.id}`, pos: h.doorOutside, shape: 'losange', color: scouted > 0 ? C.texte : C.gris, hollow: true, size: scouted > 0 ? 0.75 : 0.55, level: scouted > 0 ? 1 : 2, rank: scouted > 0 ? 2 : 0, label: h.kind === 'commerce' ? 'Boutique' : HOME_NAMES[h.level], subject: house(id, id) });
  }
  // Immeubles où l'on monte.
  if (open) for (const t of map.towers) {
    if (!t.venue && !t.house && known(t.id)) add('cibles', { key: `tour${t.id}`, pos: t.center, shape: 'icone', sign: 'immeuble', color: C.texte, level: 1, rank: 3, label: `Immeuble, ${t.floors} étages`, subject: house(t.id) });
  }
  // Lieux de tous les jours : pâles quand ils sont fermés.
  if (open) for (const v of map.venues ?? []) {
    const door = known(v.id) && map.entrances.find((e) => e.buildingId === v.id)?.pos, on = isVenueOpen(s, v.id);
    if (door) add(CARS.has(v.kind) ? 'garages' : 'commerces', { key: `lieu${v.id}`, pos: door, shape: 'icone', ...VENUE_LOOK[v.kind], color: on ? C.texte : C.gris, size: on ? 1 : 0.9, level: 1, mini: true, rank: 4, label: `${v.name}, ${on ? 'ouvert' : 'fermé'}`, subject: house(v.id) });
  }
  for (const r of map.relays) {
    const mine = s.streets[r.streetId].owner === 'joueur', at = middleOf(map, r.buildingId);
    if (at && (mine || known(r.buildingId))) add(mine ? null : 'biens', { key: r.buildingId, pos: at, shape: 'icone', icon: 'planque', color: mine ? C.equipe : C.gris, size: 0.9, level: mine ? 0 : 1, mini: mine, rank: mine ? 6 : 1, label: `${mine ? 'Relais' : 'Relais fermé'}, ${STREETS[r.streetId].name}`, subject: house(r.buildingId) });
  }
  if (open) for (const x of map.services) {
    const at = buildingOfService(map, x.id);
    if (!known(at)) continue;
    add(x.kind === 'receleur' ? 'receleurs' : x.kind === 'concessionnaire' ? 'garages' : 'commerces', { key: x.id, pos: x.pos, shape: 'icone', icon: SERVICE_ICONS[x.kind], color: C.texte, level: 1, mini: true, rank: 4, label: SERVICE_NAMES[x.kind](x.fenceId), subject: at ? house(at, serviceDoor(map, at) ?? undefined) : undefined });
  }
  if (open) for (const p of map.properties) {
    const own = (s.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune';
    if (own || known(p.buildingId)) add('biens', { key: p.id, pos: p.door, shape: 'icone', icon: 'planque', color: own ? C.equipe : C.gris, size: own ? 0.9 : 0.75, level: own ? 0 : 2, mini: own, close: true, rank: own ? 5 : 1, label: `${p.name}${own ? ', à toi' : ', à vendre'}`, subject: house(p.buildingId, p.buildingId) });
  }
  const home = middleOf(map, map.hideout.buildingId);
  if (home) add(null, { key: 'planque', pos: home, shape: 'icone', icon: 'planque', solid: true, color: C.equipe, size: 1.25, level: 0, mini: true, rank: 10, pin: true, label: 'Planque', subject: house(map.hideout.buildingId) });

  if (V4_OPEN) {
    for (const c of map.civics) {
      if (!known(c.buildingId ?? c.id)) continue;
      add('police', { key: `civique${c.id}`, pos: c.doorOutside, shape: 'icone', icon: CIVIC_ICONS[c.id], color: C.police, level: 1, mini: true, rank: 4, label: c.name, subject: { kind: 'civique', id: c.id } });
    }
    for (const x of contractMarks(s)) {
      add('contrats', { key: `contrat${x.what}${x.contractId}${x.label}`, pos: x.pos, ...CONTRACT_LOOK[x.what], level: 0, mini: true, rank: 8, pin: true, label: x.label, subject: { kind: 'contrat', id: x.contractId, what: x.what, pos: { ...x.pos }, label: x.label } });
    }
    // Les affaires dont on lui a parlé, là où ça s'est passé.
    for (const c of knownCases(s)) {
      if (openCase(c)) add('police', { key: `affaire${c.id}`, pos: c.pos, shape: 'icone', icon: CASE_ICONS[c.kind], color: C.police, level: 1, mini: true, rank: 5, label: CRIMES[c.kind], subject: { kind: 'affaire', id: c.id } });
    }
    // Ceux qu'il connaît par leur nom, seulement s'il les a sous les yeux.
    if (m) for (const id of knownPeople(s)) {
      const seen = sightOf(s, id);
      if (seen) add(null, { key: `gens${id}`, pos: seen.pos, shape: 'rond', color: C.texte, hollow: true, size: 0.8, level: 1, mini: true, rank: 7, label: personOf(s, id)?.name ?? 'Quelqu\'un', subject: { kind: 'habitant', id } });
    }
  }

  // Ce qui se passe.
  const { indic_x: x, indic_z: z } = s.city.memo;
  if (typeof x === 'number' && typeof z === 'number') add(null, { key: 'indic', pos: { x, z }, shape: 'icone', icon: 'stock', color: C.texte, level: 0, mini: true, rank: 7, pin: true, label: 'La caisse de l\'indic', subject: { kind: 'note', pos: { x, z }, text: 'La caisse de l\'indic' } });
  for (const e of s.city.events) {
    if (e.memo.fini === true) continue;
    const name = CITY.events.types[e.kind].name;
    add(null, { key: `e${e.id}`, pos: e.pos, shape: 'alerte', color: C.texte, level: 0, mini: true, rank: 7, pin: true, ratio: (e.endsAt - now) / Math.max(1, e.endsAt - e.startedAt), label: `${name}, encore ${clock(e.endsAt - now)}`, subject: { kind: 'note', pos: e.pos, text: name } });
  }
  const aimed = draftTarget(), aim = aimed && targetPos(aimed);
  if (aim && store.local.mapOpen) add(null, { key: 'visee', pos: aim, shape: 'drapeau', color: C.texte, level: 0, rank: 9, label: targetName(map, aimed) });
  for (const r of s.remote.missions) {
    if (r.live || r.memo.fini === true) continue;
    const bad = r.alert !== null;
    add('equipe', { key: `loin${r.id}`, pos: r.pos, shape: 'rond', color: bad ? C.danger : C.equipe, text: bad ? '!' : String(r.manIds.length), size: 1.2, level: 0, mini: true, rank: 8, pin: bad, label: `${REMOTE_NAMES[r.kind]}, ${targetName(map, r.target)}`, subject: { kind: 'equipe', missionId: r.id } });
  }
  for (const k of s.nav.markers) {
    add(null, { key: `r${k.id}`, pos: k.pos, shape: 'repere', icon: MARKER_LOOK[k.icon].icon, color: C.texte, level: 0, mini: true, rank: 7, label: k.note || MARKER_LOOK[k.icon].name, subject: { kind: 'repere', id: k.id } });
  }
  // À l'étage, la petite carte montre d'abord l'ascenseur ou la sortie.
  const step = stepOf(s, map), goal = step && !store.local.mapOpen && step.what !== null ? step.pos : s.nav.target && destination(s, map, s.nav.target);
  if (goal) add(null, { key: 'but', pos: goal, shape: 'drapeau', color: C.contour, size: 1.1, level: 0, mini: true, rank: 9, pin: true, label: '' });
  const car = parkedCar(s);
  // S'il y va déjà, le drapeau suffit au bord : pas deux repères pour la même voiture.
  if (car) add('equipe', { key: `v${car.id}`, pos: car.pos, shape: 'icone', icon: 'monter', color: C.equipe, size: 0.8, level: 0, mini: true, rank: 6, pin: !goal || distance(goal, car.pos) > 1, label: 'Ta voiture', subject: { kind: 'voiture', id: car.id } });
  if (!m) return out;

  const squad = activeTeam();
  for (const v of s.traffic.vehicles) {
    if (v.mode === 'epave' || v === car) continue;
    if (v.role === 'fourgon_blinde') {
      const seen = !s.homes.active?.enteredBy && near(squad, v.pos, NOTICE);
      if (seen) knownVan.set(v.id, { pos: { ...v.pos }, heading: v.heading });
      const last = knownVan.get(v.id);
      if (last) add(null, { ...last, key: `v${v.id}`, shape: 'auto', color: C.texte, size: 1.2, hollow: !seen, level: 0, mini: true, rank: 7, label: 'Fourgon blindé' });
    } else if (v.role !== 'police' && isOurs(m, v) && !aboard(m, v).length) {
      add('equipe', { key: `v${v.id}`, pos: v.pos, heading: v.heading, shape: 'auto', color: C.equipe, hollow: true, level: 0, mini: true, rank: 6, pin: v.role === 'livraison', label: v.role === 'livraison' ? 'La camionnette' : 'Voiture de l\'équipe', subject: { kind: 'voiture', id: v.id } });
    }
  }
  for (const p of m.props) {
    if (p.asset === 'barrage_police' && near(squad, rectCenter(p.rect), NOTICE)) add('police', { key: `b${p.id}`, pos: rectCenter(p.rect), shape: 'barre', heading: p.rot * (Math.PI / 2), color: C.police, level: 0, mini: true, rank: 7, label: 'Barrage' });
  }
  for (const [i, e] of sightings(s, m, squad).entries()) {
    const alpha = Math.max(0.12, 1 - (m.elapsed - e.at) / (e.police ? NAV.policeFade : FADE));
    if (e.police) add('police', { key: `p${i}`, pos: e.pos, shape: e.car ? 'auto' : 'carre', heading: e.heading, color: e.color ?? C.police, alpha, level: 0, mini: true, rank: 7, label: e.name ?? (e.car ? 'Voiture de police' : 'Police') });
    else add(null, { key: `g${i}`, pos: e.pos, shape: 'triangle', color: C.gang, alpha, level: 0, mini: true, rank: 7, label: 'Ennemi' });
  }
  const spot = m.kind === 'sortie' || m.kind === 'fourgon' ? null : actionSpot(m);
  if (spot) add(null, { key: 'objectif', pos: spot, shape: 'drapeau', color: C.gang, level: 0, mini: true, rank: 9, pin: true, label: m.kind === 'livraison' ? 'À livrer ici' : 'Objectif' });
  if (!m.sortie) add(null, { key: 'sortie', pos: rectCenter(m.exitZone), shape: 'icone', icon: 'fuir', color: C.texte, level: 0, mini: true, rank: 9, pin: true, label: 'Sortie' });

  // L'équipe. Le personnage n'y est pas : il a sa flèche.
  const me = hero(s), done = new Set<number>(me ? [me.id] : []);
  // Téléphone : il vient, et dans combien de temps.
  const note = (u: Unit): string => (PHONE_OPEN ? tripNote(s, u.id) : '');
  const man = (u: Unit): Subject | undefined => (u.manId === null ? undefined : { kind: 'homme', manId: u.manId });
  for (const v of s.traffic.vehicles) {
    const crew = aboard(m, v);
    if (!crew.length) continue;
    crew.forEach((u) => done.add(u.id));
    if (me && crew.includes(me)) continue;
    add('equipe', { key: `v${v.id}`, pos: v.pos, body: v, shape: 'auto', color: C.equipe, size: 1.3, text: String(crew.length), level: 0, mini: true, rank: 8, pin: true, label: crew.map((u) => u.name).join(', '), note: note(crew[0]!), subject: man(crew[0]!) });
  }
  const men = team(m).filter((u) => !done.has(u.id) && u.life !== 'mort' && u.life !== 'parti');
  // Ceux qui changent d'étage sans lui : à la porte de l'immeuble, avec leur étage.
  for (const t of s.homes.trips ?? []) {
    const tower = t.why === 'equipe' && map.towers.find((o) => o.id === t.towerId);
    if (tower) add('equipe', { key: `h${t.unit.id}`, pos: tower.door, shape: 'rond', color: C.equipe, size: 0.85, level: 0, rank: 8, label: `${t.unit.name}, ${t.to === null ? 'il sort' : floorName(t.to).toLowerCase()}`, subject: man(t.unit) });
  }
  for (const u of men) {
    if (done.has(u.id)) continue;
    // Celui qui vient garde son point et son temps : il ne se fond pas dans un groupe.
    const down = u.life === 'a_terre', coming = down ? '' : note(u);
    const group = down || coming ? [u] : men.filter((o) => !done.has(o.id) && isActive(o) && distance(o.pos, u.pos) < HUDDLE && !note(o));
    group.forEach((o) => done.add(o.id));
    add('equipe', {
      key: `h${u.id}`, pos: u.pos, body: u, shape: 'rond', color: down ? C.danger : C.equipe, text: down ? '!' : group.length > 1 ? String(group.length) : undefined,
      size: down || group.length > 1 ? 1.15 : 0.85, level: 0, mini: true, rank: 8, pin: true, label: `${group.map((o) => o.name).join(', ')}${down ? ', à terre' : ''}`, note: coming, subject: man(u),
    });
  }
  return out;
}

/** Un bâtiment qui porte le nom d'un service mène à ce service, sauf si on a visé la maison ou le bien. null : l'entrée principale. */
const doorOf = (map: MapDef, x: { id: string; door?: string }): string | null => {
  const door = x.door ?? (v3Open(map) ? serviceDoor(map, x.id) ?? civicDoor(map, x.id) : null);
  return door === x.id ? null : door;
};
/** Où mène un clic droit sur ce sujet. */
export function targetOf(s: GameState, x: Subject): NavTarget | null {
  const { map } = store.api;
  switch (x.kind) {
    case 'batiment': return flatOf(map, x.id) ? { type: 'batiment', buildingId: x.id, entranceId: null } : map.entrances.some((e) => e.buildingId === x.id) ? { type: 'batiment', buildingId: x.id, entranceId: doorOf(map, x) } : null;
    case 'homme': return { type: 'homme', manId: x.manId };
    case 'repere': {
      // Posé sur un bâtiment, il mène à sa porte, que la scène montre.
      const k = s.nav.markers.find((o) => o.id === x.id), at = k && buildingAt(map, k.pos);
      return at && map.entrances.some((e) => e.buildingId === at) ? { type: 'batiment', buildingId: at, entranceId: doorOf(map, { id: at }) } : { type: 'repere', markerId: x.id };
    }
    case 'equipe': { const r = s.remote.missions.find((o) => o.id === x.missionId); return r?.manIds.length ? { type: 'homme', manId: r.manIds[0]! } : null; }
    case 'coup': { const site = map.sites.find((o) => o.id === x.id); return site ? { type: 'point', pos: siteSpot(site) } : null; }
    case 'voiture': { const v = s.traffic.vehicles.find((o) => o.id === x.id); return v ? { type: 'point', pos: { ...v.pos } } : null; }
    case 'point': case 'note': return { type: 'point', pos: { ...x.pos } };
    // La cible bouge avec ses heures : on la suit, tant qu'on sait où elle est. Un morceau de rue ou une cachette ne bouge pas.
    case 'contrat': return x.what === 'cible' && x.label === contractById(s, x.id)?.target.name ? { type: 'homme', manId: x.id } : { type: 'point', pos: { ...x.pos } };
    case 'affaire': {
      const c = s.crime.cases.find((o) => o.id === x.id);
      if (!c) return null;
      return c.buildingId && map.entrances.some((e) => e.buildingId === c.buildingId) ? { type: 'batiment', buildingId: c.buildingId, entranceId: null } : { type: 'point', pos: { ...c.pos } };
    }
    case 'habitant': {
      const seen = sightOf(s, x.id), person = personOf(s, x.id), home = person && homeOf(s, person);
      return seen ? { type: 'homme', manId: seen.id } : home ? { type: 'batiment', buildingId: home, entranceId: null } : null;
    }
    case 'civique': {
      const c = map.civics.find((o) => o.id === x.id);
      if (!c) return null;
      const door = c.buildingId && civicDoor(map, c.buildingId);
      return c.buildingId && door ? { type: 'batiment', buildingId: c.buildingId, entranceId: door } : { type: 'point', pos: { ...c.doorOutside } };
    }
    case 'voie': return null;
  }
}
