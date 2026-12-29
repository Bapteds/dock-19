/** Ce qu'on sait d'un point de la carte : nom, à qui, état, ce qu'on peut y faire. Et la recherche par nom. */
import { clockOf } from '../../core/city/clock';
import { watchedFoes } from '../../core/combat/remote';
import { contractById, contractMarks } from '../../core/contracts';
import { caseById, knownCases } from '../../core/crime';
import { buildingAt, districtOf, flatOf, homeOf, isDistrictKnown, isPlaceKnown, knownPeople, personIdOf, publicAt, sightOf, stepOf, targetPos as destination, wayAt } from '../../core/nav';
import { mailboxes, personOf } from '../../core/npc';
import { agreeWith, inMap, V4_OPEN, wayAt as roadAt, wayGap } from '../../core/query';
import { distance, manById, rectCenter, rectDistance, vehicleById } from '../../core/query';
import type { CivicId, DistrictId, EntityId, GameState, MapDef, RemoteTarget, SiteDef, StreetId, Vec2, VenueUse, WayDef } from '../../core/types';
import { floorName, flatsOf, homeById, homeFacts, homeState, sheetLayout, streetDifficulty, venueById, venueState, type HomeFacts } from '../../core/world';
import { BUSINESS, CONTRACTS, DISTRICTS, ENEMIES, GANGS, HOMES, SHOPS, STREETS, VEHICLES } from '../../data';
import type { IconId } from '../icons';
import { vanLoot } from '../cars';
import { businessIn, siteName, siteSpot } from '../places';
import { store } from '../store';
import { HOME_NAMES, REMOTE_NAMES, SERVICE_NAMES, clock, emptyText, foesText, money, pct, targetName, unlockHint, v3Open, zoneName } from '../text';
import { CASE_STATUS, CRIMES, TARGETS, WARNINGS, hourOf } from '../text-v4';
import { shutNote } from '../venues';
import { isMain } from './base';
import { remaining } from './draw';
import { landOf, terrainAt } from './land';
import { CASE_ICONS, MARKER_LOOK, SERVICE_ICONS, buildingOfService, openCase, parkedCar, siteHours, targetOf, type Subject } from './blips';

export interface Facts {
  title: string;
  /** À qui c'est, ou où c'est. */
  owner: string;
  lines: string[];
  /** Les autres noms du même bâtiment. */
  also?: string;
  /** Ce qu'on peut y faire, en quelques mots. */
  actions: string[];
  /** Immeuble : ses appartements qu'il a déjà observés. */
  flats?: { id: string; name: string }[];
  /** Cible d'une équipe envoyée d'ici. */
  team: RemoteTarget | null;
}
const holder = (s: GameState, w: WayDef | null): string => {
  if (!w?.streetId) return '';
  const street = s.streets[w.streetId];
  return street.owner === 'joueur' ? `${STREETS[w.streetId].name}, à toi` : `${STREETS[w.streetId].name}, ${agreeWith(STREETS[w.streetId].name, 'tenu')} par ${GANGS[street.gang].name.replace(/^L/, 'l')}`;
};

/** « 4e étage, porte B ». */
const flatName = (id: string, floor: number): string => `${floorName(floor)}, porte ${id.slice(-1).toUpperCase()}`;
/** Ce qu'il sait d'un logement, et ce qu'il peut y faire. */
function homeLines(home: HomeFacts, now: number, lines: string[], actions: string[]): void {
  lines.push(home.scouted > 0 ? `Observée à ${pct(home.scouted)}` : 'Jamais observée');
  if (home.present) lines.push(home.present.length ? `${home.present.length} dedans en ce moment` : 'Personne dedans en ce moment');
  if (home.empty) lines.push(emptyText(home.empty).replace(/^./, (c) => c.toUpperCase()));
  if (home.alarm !== null) lines.push(home.alarm ? 'Alarme' : 'Pas d\'alarme');
  if (home.loot) lines.push(`Butin : ${money(home.loot.value[0])} à ${money(home.loot.value[1])}${home.loot.safe ? ', coffre' : ''}`);
  if (home.restUntil > now) lines.push(`Déjà vidée, encore ${clock(home.restUntil - now)}`); else actions.push('Observer', 'Cambrioler');
}
/** Un appartement. Un logement qui reste fermé n'a que sa porte. */
function flat(s: GameState, id: string): Facts | null {
  const { map } = store.api, at = flatOf(map, id);
  if (!at) return null;
  const home = homeFacts(s, id), facts: Facts = { title: flatName(id, at.floor), owner: home?.owned ? 'À toi' : `Immeuble, ${wayAt(map, at.tower.door).name}`, lines: [], actions: [], team: null };
  if (home && !home.owned) homeLines(home, s.time.now, facts.lines, facts.actions);
  return facts;
}
/** Où en est un coup, et ses heures. */
function siteLine(s: GameState, site: SiteDef): string {
  if (!s.unlocks.includes(site.id)) return 'Coup pas encore débloqué';
  const wait = s.sites[site.id].availableAt - s.time.now, at = siteHours(site);
  return `${wait > 0 ? `Rien à prendre avant ${clock(wait)}${at && ', puis'}` : 'Coup possible'}${at && ` ${at}`}`;
}
/** Un seul nom par bâtiment, du plus parlant au plus banal, et tout ce qui s'y trouve. `main` : on vise l'entrée des habitants, pas le service. */
function building(s: GameState, id: string, main = false): Facts {
  const { map } = store.api, apart = flat(s, id);
  if (apart) return apart;
  // Une boutique d'un lieu : la fiche du lieu.
  if (id.includes('/')) return building(s, id.split('/')[0]!, main);
  const b = map.buildings.find((x) => x.id === id), now = s.time.now, open = v3Open(map);
  if (!b) return { title: 'Lieu inconnu', owner: '', lines: [], actions: [], team: null };
  const names: string[] = [], lines: string[] = [], actions: string[] = [];
  let team: RemoteTarget | null = null, own = '';
  const door = map.entrances.find((e) => e.buildingId === id)?.pos ?? rectCenter(b.rect);
  if (id === map.hideout.buildingId) { names.push('Planque'); own = 'À toi'; actions.push('Rentrer, gérer le clan'); }
  const relay = map.relays.find((r) => r.buildingId === id);
  if (relay) {
    const mine = s.streets[relay.streetId].owner === 'joueur';
    names.push('Relais');
    lines.push(mine ? 'Ouvert' : 'Fermé : prends la rue pour l\'ouvrir');
    if (mine) actions.push('Rentrer, repartir');
  }
  const services = () => { for (const x of open ? map.services : []) if (buildingOfService(map, x.id) === id) { names.push(SERVICE_NAMES[x.kind](x.fenceId)); actions.push(SERVICE_ACTIONS[x.kind]); } };
  if (!main) services();
  const site = map.sites.find((x) => x.buildingId === id && !x.outdoor);
  if (site) {
    names.push(siteName(site.id));
    lines.push(siteLine(s, site));
    if (s.unlocks.includes(site.id)) actions.push('Braquer');
  }
  if (id === map.heist.buildingId) { const wait = s.heist.availableAt - now; names.push('Épicerie de nuit'); lines.push(wait > 0 ? `Caisse vide encore ${clock(wait)}` : 'La caisse est pleine'); actions.push('Braquer'); }
  for (const shop of map.shops) {
    if (shop.buildingId !== id) continue;
    const { status, callUntil } = s.shops[shop.id];
    if (!names.includes(SHOPS[shop.id].name)) names.push(SHOPS[shop.id].name);
    lines.push(callUntil !== null ? `Il appelle à l'aide, encore ${clock(callUntil - now)}` : status === 'protege' ? 'Il te paie' : status === 'refuse' ? 'Il a refusé de payer' : 'Ne paie pas encore');
    if (status !== 'protege') actions.push('Racketter');
    team ??= { type: 'commerce', shopId: shop.id };
  }
  if (b.businessLot) {
    const biz = businessIn(s, b.businessLot);
    names.push(biz ? BUSINESS.types[biz].name : 'Local vide');
    if (biz) { const { money: stored } = s.businesses[biz].stored; if (stored >= 1) lines.push(`${money(stored)} à récolter`); actions.push('Récolter'); }
  }
  for (const p of open ? map.properties : []) {
    if (p.buildingId !== id) continue;
    const tenure = s.estate.list[p.id]?.tenure ?? 'aucune';
    names.push(p.name);
    if (tenure === 'aucune') { lines.push('À vendre'); actions.push('Acheter, sur place'); } else own = tenure === 'squat' ? 'Squatté par toi' : 'À toi';
  }
  const venue = open ? venueById(map, id) : null;
  if (venue) {
    const inside = map.towers.find((t) => t.id === id), [, close] = venue.hours, shut = shutNote(s, id);
    names.unshift(venue.name);
    lines.push(shut ?? (venue.hours[0] === 0 && close === 24 ? 'Ouvert jour et nuit' : `Ouvert jusqu'à ${hourOf(close % 24)}`));
    if ((venueState(s, id).bannedUntil ?? 0) > now) lines.push('On ne te sert plus ici');
    for (const c of [...venue.outside, ...((inside && sheetLayout(inside, 0).venue?.counters) ?? [])]) actions.push(VENUE_ACTIONS[c.use]);
  }
  // Une maison des quartiers neufs a son logement à part : `<bâtiment>/0/maison`.
  const homeId = map.towers.some((t) => t.id === id && t.house) ? `${id}/0/maison` : id, home = open ? homeFacts(s, homeId) : null, def = home && homeById(map, homeId);
  if (home && def) {
    names.push(def.kind === 'commerce' ? 'Boutique' : HOME_NAMES[def.level]);
    if (!home.owned) {
      homeLines(home, now, lines, actions);
      team ??= { type: 'maison', homeId };
    }
  }
  const tower = open ? map.towers.find((t) => t.id === id && !t.venue && !t.house) : undefined;
  let flats: Facts['flats'];
  if (tower) {
    names.push('Immeuble');
    lines.push(`Un hall et ${tower.floors} étages`, `Porte fermée de ${HOMES.tower.night.from} h à ${HOMES.tower.night.to} h`);
    actions.push('Entrer, monter');
    flats = flatsOf(map).filter((h) => h.towerId === id && homeState(s, h.id).scouted > 0).map((h) => ({ id: h.id, name: flatName(h.id, h.floor!) }));
  }
  if (main) services();
  const civic = V4_OPEN ? map.civics.find((c) => c.buildingId === id) : undefined;
  if (civic) { if (main) names.push(civic.name); else names.unshift(civic.name); }
  const unique = [...new Set(names)];
  return { title: unique[0] ?? 'Bâtiment', owner: own || holder(s, wayAt(map, door)), also: unique.slice(1).join(', '), lines, actions: [...new Set(actions)], team, flats };
}
const VENUE_ACTIONS: Record<VenueUse, string> = {
  manger: 'Manger', danser: 'Danser', entrainer: 'S\'entraîner', laver: 'Se doucher', soigner: 'Se faire soigner', chambre: 'Louer une chambre', acheter: 'Acheter', voiture: 'Acheter une voiture',
  blanchir: 'Blanchir de l\'argent', epave: 'Vendre une épave', telephone: 'Acheter un téléphone',
};
const SERVICE_ACTIONS = { receleur: 'Vendre tes objets', boutique: 'Acheter une tenue', concessionnaire: 'Acheter une voiture', avocat: 'Baisser la pression', hopital: 'Te faire soigner' } as const;

const CIVIC_LINES: Record<CivicId, string> = { commissariat: 'La police travaille ici', tribunal: 'On y juge les affaires', prison: 'On y purge les peines' };
/** Ce qu'il sait d'un contrat, et rien de plus : un fait qu'il n'a pas appris n'a pas de ligne. */
function contract(s: GameState, x: Extract<Subject, { kind: 'contrat' }>): Facts {
  const { map } = store.api, c = contractById(s, x.id), place = wayAt(map, x.pos).name, facts: Facts = { title: x.label, owner: place, lines: [], actions: [], team: null };
  if (x.what === 'menace') {
    const v = s.contracts.vengeances.find((o) => o.id === x.id);
    if (v) facts.lines.push(...(v.name === x.label ? [] : [v.name]), ...(v.warning ? [WARNINGS[v.warning]] : []));
    return facts;
  }
  if (!c) return facts;
  const left = c.until - s.time.now, wait = left > 0 ? [`Encore ${clock(left)}`] : [];
  if (x.what === 'rendu') return { ...facts, title: c.title, also: 'Où rendre compte', lines: wait, actions: ['Finir le contrat, sur place'] };
  if (x.label !== c.target.name) return { ...facts, also: c.title, lines: [...(x.label.includes(c.target.name) ? [] : [c.target.name]), ...wait] };
  const { hour } = clockOf(s.time.now), slot = c.target.routine.find((r) => (hour >= r.from && hour < r.to) || hour + 24 < r.to);
  if (c.known.includes('routine') && slot) facts.lines.push(`Ici jusque vers ${Math.floor(slot.to) % 24} h`);
  if (c.known.includes('gardes')) facts.lines.push(c.target.guards ? `${c.target.guards} garde${c.target.guards > 1 ? 's' : ''}` : 'Aucun garde');
  if (c.known.includes('faiblesse')) facts.lines.push(CONTRACTS.weaknesses[c.target.weakness]);
  return { ...facts, title: c.target.name, also: `${TARGETS[c.target.kind]}, ${CONTRACTS.goals[c.goal].name.toLowerCase()}`, lines: [...facts.lines, ...wait], actions: ['Suivre, observer'] };
}

/** Ce que la rue apporte avec elle : ses commerces à protéger, et son relais. */
function holdings(map: MapDef, id: StreetId): string[] {
  const shops = map.shops.filter((x) => x.streetId === id).length, relay = map.relays.some((r) => r.streetId === id);
  const list = [...(shops ? [`${shops} commerce${shops > 1 ? 's' : ''}`] : []), ...(relay ? ['un relais'] : [])];
  return list.length ? [list.join(' et ').replace(/^u/, 'U')] : [];
}
/** Le chef du quartier, tant qu'il n'est pas battu. null : personne. */
export function chiefOf(s: GameState, id: DistrictId): string | null {
  const d = store.api.map.districts.find((o) => o.id === id);
  if (!d?.gang || !d.boss || !ENEMIES[d.boss].boss || s.districts[id].bossBeaten) return null;
  return GANGS[d.gang].bossNames?.[id] ?? ENEMIES[d.boss].name;
}
export function describe(s: GameState, x: Subject, at: Vec2): Facts {
  const { map } = store.api, none = { lines: [], actions: [], team: null };
  switch (x.kind) {
    case 'batiment': return building(s, x.id, x.door === x.id);
    case 'voie': {
      const w = map.ways.find((o) => o.id === x.id);
      if (!w) return { ...none, title: 'Rue inconnue', owner: '' };
      const id = w.streetId, area = districtOf(map, at);
      if (!isDistrictKnown(s, area)) return { ...none, title: w.name, owner: 'Quartier inconnu', actions: ['Y aller pour le découvrir'] };
      if (!id) return { ...none, title: w.name, owner: area === null ? 'À personne' : `${zoneName(area)}, à personne` };
      const chief = chiefOf(s, map.streets[id].districtId), street = s.streets[id], mine = street.owner === 'joueur', warned = street.attack?.warned, foes = watchedFoes(s, id);
      return {
        title: w.name, owner: mine ? 'À toi' : `${agreeWith(w.name, 'Tenu')} par ${GANGS[street.gang].name.replace(/^L/, 'l')}`,
        lines: [mine ? warned ? `${agreeWith(w.name, 'Attaqué')} dans ${clock(street.attack!.at - s.time.now)}` : 'Calme' : `Difficulté ${streetDifficulty(s, id)}`, `${mine ? 'Rapporte' : 'Rapporterait'} ${money(STREETS[id].incomePerMinute)} par minute`, ...holdings(map, id), ...(chief && !mine && map.districts.some((d) => d.bossStreet === id) ? [`Le chef y est : ${chief}`] : []), ...(mine || s.unlocks.includes(id) ? [] : [unlockHint(id)]), ...(foes ? [`En face : ${foesText(foes)}`] : []), ...(s.city.clash?.streetId === id ? ['Guerre de gangs en ce moment'] : [])],
        actions: mine ? ['Défendre, surveiller'] : s.unlocks.includes(id) ? ['Prendre la rue', 'Surveiller'] : [], team: { type: 'rue', streetId: id },
      };
    }
    case 'homme': {
      const man = manById(s, x.manId), u = s.mission?.units.find((o) => o.manId === x.manId);
      const away = s.remote.missions.find((m) => m.manIds.includes(x.manId));
      return { ...none, title: man?.name ?? 'Un homme', owner: 'Ton équipe', lines: [u ? u.life === 'a_terre' ? 'À terre' : `Vie ${Math.ceil(u.hp)} sur ${u.stats.maxHp}` : away ? `${REMOTE_NAMES[away.kind]}, ${targetName(map, away.target)}` : 'À la planque'] };
    }
    case 'equipe': {
      const m = s.remote.missions.find((o) => o.id === x.missionId);
      return { ...none, title: m ? REMOTE_NAMES[m.kind] : 'Équipe', owner: 'Ton équipe', lines: m ? [targetName(map, m.target), m.manIds.map((id) => manById(s, id)?.name.split(' ')[0]).filter(Boolean).join(', '), ...(m.alert ? ['Ça tourne mal'] : [])] : [] };
    }
    case 'repere': { const k = s.nav.markers.find((o) => o.id === x.id); return { ...none, title: k?.note || (k ? MARKER_LOOK[k.icon].name : 'Repère'), owner: 'Ton repère', lines: [wayAt(map, k?.pos ?? at)?.name ?? ''].filter(Boolean) }; }
    case 'coup': {
      const site = map.sites.find((o) => o.id === x.id);
      if (!site) return { ...none, title: 'Lieu inconnu', owner: '' };
      return { ...none, title: siteName(site.id), owner: holder(s, map.ways.find((w) => w.streetId === site.streetId) ?? null), lines: [siteLine(s, site)], actions: s.unlocks.includes(site.id) ? ['Braquer'] : [] };
    }
    case 'voiture': {
      const v = vehicleById(s, x.id);
      if (!v) return { ...none, title: 'Voiture partie', owner: '' };
      const load = vanLoot(v);
      return { ...none, title: v.role === 'livraison' ? 'La camionnette' : s.traffic.lastCar?.vehicleId === x.id ? 'Ta voiture' : 'Voiture de l\'équipe', owner: wayAt(map, v.pos)?.name ?? '', lines: [`${VEHICLES[v.model].name}${v.stolen ? ', volée' : ''}`, ...(load ? [`Butin à bord : ${load}`] : [])], actions: ['La reprendre'] };
    }
    case 'note': return { ...none, title: x.text, owner: wayAt(map, x.pos)?.name ?? '' };
    case 'contrat': return contract(s, x);
    case 'affaire': {
      const c = caseById(s, x.id), known = c?.known ? c : null, last = known?.steps.filter((o) => o.known).at(-1), clues = known?.clues.filter((o) => o.known).length ?? 0;
      return {
        ...none, title: known ? CRIMES[known.kind] : 'Affaire finie', owner: wayAt(map, known?.pos ?? at).name, also: known?.victim ? `Victime : ${known.victim.name}` : undefined,
        lines: known ? [CASE_STATUS[known.status], ...(last?.text ? [last.text] : []), ...(clues ? [`${clues} indice${clues > 1 ? 's' : ''} connu${clues > 1 ? 's' : ''}`] : [])] : [],
      };
    }
    case 'habitant': {
      const p = personOf(s, x.id), seen = sightOf(s, x.id), home = p && homeOf(s, p);
      return { ...none, title: p?.name ?? 'Quelqu\'un', owner: 'Une connaissance', lines: [seen ? 'Sous tes yeux' : home ? `Habite ${wayAt(map, map.entrances.find((e) => e.buildingId === home)?.pos ?? at).name}` : 'Tu ne sais pas où'] };
    }
    case 'civique': { const c = map.civics.find((o) => o.id === x.id); return c ? { ...none, title: c.name, owner: wayAt(map, c.doorOutside).name, lines: [CIVIC_LINES[c.id]] } : { ...none, title: 'Lieu inconnu', owner: '' }; }
    case 'point': {
      // Loin de toute rue : le nom du bois, du champ ou de la plage.
      const area = districtOf(map, x.pos), land = isDistrictKnown(s, area) ? terrainAt(map, x.pos)?.name : undefined, road = roadAt(map, x.pos, land ? 8 : 45)?.name;
      return { ...none, title: road ?? land ?? zoneName(area), owner: road || land ? zoneName(area) : '' };
    }
  }
}
/** Ce qu'il y a sous un point, sans repère : un bâtiment connu, une voie, ou le sol. */
export function underPoint(s: GameState, p: Vec2): Subject {
  const { map } = store.api;
  if (!inMap(map, p.x, p.z)) return { kind: 'point', pos: p };
  const lone = V4_OPEN && map.civics.find((c) => c.buildingId === null && isPlaceKnown(s, c.id) && rectDistance(p, c.rect) === 0);
  if (lone) return { kind: 'civique', id: lone.id };
  const id = buildingAt(map, p);
  if (id && isDistrictKnown(s, districtOf(map, p)) && isPlaceKnown(s, id) && map.entrances.some((e) => e.buildingId === id)) return { kind: 'batiment', id };
  // La zone à prendre déborde sur les trottoirs : l'emblème du gang ouvre toujours la fiche de la rue.
  const front = id ? undefined : map.streetIds.find((x) => rectDistance(p, map.streets[x].captureZone) === 0), prize = front && map.ways.find((w) => w.streetId === front);
  if (prize) return { kind: 'voie', id: prize.id };
  const way = id ? null : map.ways.filter((w) => wayGap(w, p) === 0).sort((a, b) => Number(a.streetId === null) - Number(b.streetId === null))[0];
  return way ? { kind: 'voie', id: way.id } : { kind: 'point', pos: p };
}

/** Le nom de celui qu'on suit hors de l'équipe : la cible d'un contrat, ou un habitant. */
function quarryName(s: GameState, id: EntityId): string {
  const { suivi, suiviNom } = s.nav.memo, person = personIdOf(s, id) ?? (suivi === id && typeof suiviNom === 'string' ? suiviNom : null);
  return contractById(s, id)?.target.name ?? (person && personOf(s, person)?.name) ?? 'Quelqu\'un';
}
/** La destination : son nom, sa place, et les mètres de trajet qui restent. */
/** Le coup du dehors dont c'est la place, s'il est ouvert. */
const outdoorAt = (s: GameState, p: Vec2): string | null => { const site = store.api.map.sites.find((x) => x.outdoor && s.unlocks.includes(x.id) && nextTo(siteSpot(x), p)); return site ? siteName(site.id) : null; };
const nextTo = (a: Vec2 | undefined, b: Vec2): boolean => !!a && distance(a, b) < 1;
let goalMemo: { key: string; name: string } | null = null;
export function goalOf(s: GameState, from: Vec2): { name: string; pos: Vec2; left: number; buildingId: string | null } | null {
  const { target } = s.nav, pos = target && destination(s, store.api.map, target);
  if (!target || !pos) return null;
  const key = JSON.stringify(target);
  if (goalMemo?.key !== key && target.type === 'homme' && !manById(s, target.manId)) goalMemo = { key, name: quarryName(s, target.manId) };
  if (goalMemo?.key !== key) {
    // Une porte de lieu public ou une prison porte le nom du lieu, pas celui de l'immeuble ou du quai.
    const civic = V4_OPEN && store.api.map.civics.find((c) => distance(pos, c.doorOutside) < 1.6);
    const x: Subject = target.type === 'batiment' ? { kind: 'batiment', id: target.buildingId, door: target.entranceId ?? target.buildingId } : target.type === 'homme' ? { kind: 'homme', manId: target.manId } : target.type === 'repere' ? { kind: 'repere', id: target.markerId } : { kind: 'point', pos: target.pos };
    // « Y aller » depuis un contrat pose un point : il porte le nom de celui qu'on va voir, pas celui de la rue ou du carrefour.
    const mark = V4_OPEN && target.type === 'point' ? contractMarks(s).find((m) => m.what !== 'menace' && distance(m.pos, pos) < 1) : undefined, deal = mark && contractById(s, mark.contractId);
    goalMemo = { key, name: deal ? (mark.what === 'rendu' ? CONTRACTS.clients[deal.clientId].name : deal.target.name) : civic ? civic.name : target.type === 'point' && nextTo(parkedCar(s)?.pos, pos) ? 'Ta voiture' : (target.type === 'point' ? outdoorAt(s, pos) : null) ?? publicAt(store.api.map, target)?.name ?? describe(s, x, pos).title };
  }
  // À l'étage, le trajet s'arrête à l'ascenseur ou à la sortie : ses mètres ne sont pas ceux de la destination.
  const step = stepOf(s, store.api.map), halt = step && (step.what === 'ascenseur' || step.what === 'sortir') ? step : null;
  if (halt) return { name: goalMemo.name, pos: halt.pos, left: distance(from, pos), buildingId: target.type === 'batiment' ? target.buildingId : null };
  return { name: goalMemo.name, pos, left: s.nav.route ? remaining(s, from)! : distance(from, pos), buildingId: target.type === 'batiment' ? target.buildingId : null };
}

/** Nom d'un lieu utile qu'on vient de trouver : service, commerce, coup. null pour un logement. */
export function placeWorth(id: string): string | null {
  const s = store.api.getState(), { map } = store.api, civic = V4_OPEN && map.civics.find((c) => (c.buildingId ?? c.id) === id);
  if (civic) return civic.name;
  const site = s && map.sites.find((x) => x.outdoor && x.buildingId === id && s.unlocks.includes(x.id));
  if (site) return siteName(site.id);
  if (!s || !(map.shops.some((x) => x.buildingId === id) || map.sites.some((x) => x.buildingId === id && s.unlocks.includes(x.id)) || (v3Open(map) && map.services.some((x) => buildingOfService(map, x.id) === id)))) return null;
  return building(s, id).title;
}

export interface Found { key: string; name: string; note: string; icon: IconId; pos: Vec2; subject: Subject;
  /** Mots qui le trouvent aussi, sans s'afficher. */
  words?: string;
  /** Service ou commerce. */
  useful?: boolean }
const KIND_WORDS = { receleur: 'Receleur, vendre', boutique: 'Boutique, vêtements, outils', concessionnaire: 'Garage, voiture', avocat: 'Avocat', hopital: 'Hôpital, soins' } as const;
const plain = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const RAMP = /^bretelle/i;
/** Rues, lieux connus, hommes et repères. Un quartier inconnu n'a que ses grandes rues. */
export function find(s: GameState, text: string, from: Vec2): Found[] {
  const { map } = store.api, words = plain(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const all: Found[] = [];
  for (const w of map.ways) {
    const pos = w.lines ? w.lines[0].points[w.lines[0].points.length >> 1] : rectCenter(w.band), area = districtOf(map, pos);
    if (RAMP.test(w.name) || (!isMain(map, w) && !isDistrictKnown(s, area))) continue;
    all.push({ key: w.id, name: w.name, note: zoneName(area), icon: 'aller', pos, subject: { kind: 'voie', id: w.id } });
  }
  // Parcs, bois, plages : un quartier inconnu cache les siens. Et les quartiers eux-mêmes.
  for (const t of landOf(map).terrains) if (t.name && isDistrictKnown(s, districtOf(map, t.mid))) all.push({ key: `lieu${t.id}`, name: t.name, note: zoneName(districtOf(map, t.mid)), icon: 'aller', pos: t.mid, subject: { kind: 'point', pos: t.mid } });
  for (const d of landOf(map).districts) all.push({ key: `quartier${d.id}`, words: 'quartier', name: DISTRICTS[d.id].name, note: isDistrictKnown(s, d.id) ? 'Quartier' : 'Quartier inconnu', icon: 'ville', pos: d.mid, subject: { kind: 'point', pos: d.mid } });
  const venues = new Set(v3Open(map) ? map.venues?.map((v) => v.id) : []);
  const services = new Map((v3Open(map) ? map.services : []).map((x) => [buildingOfService(map, x.id), x.kind]));
  for (const id of new Set(map.entrances.map((e) => e.buildingId))) {
    if (!isPlaceKnown(s, id)) continue;
    // Un lieu public a sa propre ligne, plus bas : ici, ce qu'il y a d'autre dans l'immeuble.
    const civic = V4_OPEN && map.civics.find((c) => c.buildingId === id), f = building(s, id, !!civic);
    if (civic && f.title === civic.name) continue;
    const pos = map.entrances.find((e) => e.buildingId === id)?.pos;
    if (!pos || f.title === 'Bâtiment') continue;
    const kind = services.get(id), shop = map.shops.some((x) => x.buildingId === id);
    all.push({ key: id, useful: !!kind || shop || venues.has(id), words: `${venues.has(id) ? 'lieu ' : ''}${kind ? KIND_WORDS[kind] : ''} ${shop ? 'commerce racket' : ''} ${f.actions.join(' ')}`, name: f.title, note: `${kind === 'receleur' ? 'Receleur, ' : ''}${wayAt(map, pos)?.name ?? ''}`, icon: id === map.hideout.buildingId ? 'planque' : kind ? SERVICE_ICONS[kind] : shop ? 'argent' : 'ville', pos, subject: { kind: 'batiment', id, ...(civic && { door: id }) } });
    // Le second nom du bâtiment compte aussi : un bien au-dessus d'un commerce.
    if (f.also && words.every((x) => plain(f.also!).includes(x))) all.push({ key: `${id}+`, name: f.also, note: f.title, icon: 'ville', pos, subject: { kind: 'batiment', id, ...(kind && { door: id }) } });
  }
  if (v3Open(map)) for (const h of flatsOf(map)) {
    const at = flatOf(map, h.id), own = homeState(s, h.id);
    if (at && own.scouted > 0) all.push({ key: h.id, words: 'appartement immeuble', name: flatName(h.id, at.floor), note: `Immeuble, ${wayAt(map, at.tower.door).name}`, icon: 'ville', pos: at.tower.door, subject: { kind: 'batiment', id: h.id } });
  }
  // Les noms lus sur les boîtes aux lettres.
  for (const t of map.towers) if (s.homes.towers?.[t.id]?.namesRead) for (const box of mailboxes(s, map, t)) {
    const at = flatOf(map, box.homeId);
    if (at) all.push({ key: `boite${box.homeId}`, words: 'appartement immeuble', name: box.name, note: `${flatName(box.homeId, at.floor)}, ${wayAt(map, t.door).name}`, icon: 'ville', pos: t.door, subject: { kind: 'batiment', id: box.homeId } });
  }
  if (V4_OPEN) {
    for (const c of map.civics) if (isPlaceKnown(s, c.buildingId ?? c.id)) all.push({ key: `civique${c.id}`, useful: true, words: 'police justice', name: c.name, note: wayAt(map, c.doorOutside).name, icon: 'gyrophare', pos: c.doorOutside, subject: { kind: 'civique', id: c.id } });
    for (const m of contractMarks(s)) {
      const x: Subject = { kind: 'contrat', id: m.contractId, what: m.what, pos: { ...m.pos }, label: m.label }, f = contract(s, x);
      all.push({ key: `contrat${m.what}${m.contractId}${m.label}`, useful: true, words: `contrat ${m.label} ${contractById(s, m.contractId)?.title ?? ''}`, name: f.title, note: f.also ?? f.owner, icon: m.what === 'menace' ? 'alerte' : 'tirer', pos: m.pos, subject: x });
    }
    for (const c of knownCases(s)) if (openCase(c)) all.push({ key: `affaire${c.id}`, words: `affaire enquete police ${c.victim?.name ?? ''}`, name: CRIMES[c.kind], note: wayAt(map, c.pos).name, icon: CASE_ICONS[c.kind], pos: c.pos, subject: { kind: 'affaire', id: c.id } });
    for (const id of knownPeople(s)) {
      const x: Subject = { kind: 'habitant', id }, to = targetOf(s, x), pos = to && destination(s, map, to), seen = sightOf(s, id);
      if (pos) all.push({ key: `gens${id}`, words: 'habitant', name: personOf(s, id)?.name ?? 'Quelqu\'un', note: seen ? 'Sous tes yeux' : 'Chez lui, sans doute', icon: 'hommes', pos: seen?.pos ?? pos, subject: x });
    }
  }
  for (const man of s.men) {
    const u = s.mission?.units.find((o) => o.manId === man.id), away = s.remote.missions.find((m) => m.manIds.includes(man.id));
    if (man.id > 0) all.push({ key: `h${man.id}`, name: man.name, note: u ? 'Avec toi en ville' : away ? REMOTE_NAMES[away.kind] : 'À la planque', icon: 'hommes', pos: u?.pos ?? away?.pos ?? rectCenter(map.hideout.entrance), subject: u || away ? { kind: 'homme', manId: man.id } : { kind: 'batiment', id: map.hideout.buildingId } });
  }
  for (const x of map.sites) if (x.outdoor && s.unlocks.includes(x.id) && isPlaceKnown(s, x.buildingId)) {
    const subject: Subject = { kind: 'coup', id: x.id }, f = describe(s, subject, siteSpot(x));
    all.push({ key: `coup${x.id}`, useful: true, words: 'coup braquer', name: f.title, note: f.owner, icon: 'coffre', pos: siteSpot(x), subject });
  }
  const car = parkedCar(s);
  if (car) all.push({ key: `v${car.id}`, useful: true, words: 'voiture garee', name: 'Ta voiture', note: `${VEHICLES[car.model].name}, ${wayAt(map, car.pos).name}`, icon: 'monter', pos: car.pos, subject: { kind: 'voiture', id: car.id } });
  for (const k of s.nav.markers) all.push({ key: `r${k.id}`, name: k.note || MARKER_LOOK[k.icon].name, note: 'Ton repère', icon: MARKER_LOOK[k.icon].icon, pos: k.pos, subject: { kind: 'repere', id: k.id } });
  // « boutique » trouve « La boutique », et un lieu utile passe devant les logements du même nom.
  const score = (f: Found) => { const n = plain(f.name).replace(/^(l|la|le|les) (?=.)/, ''); return n.startsWith(words[0]!) ? 0 : n.split(' ').some((x) => x.startsWith(words[0]!)) ? 1 : 2; };
  return all.filter((f) => words.every((w) => plain(`${f.name} ${f.note} ${f.words ?? ''}`).includes(w)))
    .sort((a, b) => score(a) - score(b) || Number(b.subject.kind === 'voie') - Number(a.subject.kind === 'voie') || Number(!!b.useful) - Number(!!a.useful) || distance(a.pos, from) - distance(b.pos, from)).slice(0, 7);
}
