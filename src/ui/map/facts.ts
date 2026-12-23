/** Ce qu'on sait d'un point de la carte : nom, à qui, état, ce qu'on peut y faire. Et la recherche par nom. */
import { V4_OPEN } from '../../core/query';
import { buildingAt, districtOf, isDistrictKnown, isPlaceKnown, targetPos as destination, wayAt } from '../../core/nav';
import { distance, manById, rectCenter, rectDistance } from '../../core/query';
import type { GameState, RemoteTarget, Vec2, WayDef } from '../../core/types';
import { homeFacts } from '../../core/world';
import { BUSINESS, DISTRICTS, GANGS, SHOPS, STREETS } from '../../data';
import type { IconId } from '../icons';
import { businessIn, siteName } from '../places';
import { store } from '../store';
import { HOME_NAMES, REMOTE_NAMES, SERVICE_NAMES, clock, money, pct, targetName, v3Open } from '../text';
import { remaining } from './draw';
import { MARKER_LOOK, SERVICE_ICONS, buildingOfService, type Subject } from './blips';

export interface Facts {
  title: string;
  /** À qui c'est, ou où c'est. */
  owner: string;
  lines: string[];
  /** Les autres noms du même bâtiment. */
  also?: string;
  /** Ce qu'on peut y faire, en quelques mots. */
  actions: string[];
  /** Cible d'une équipe envoyée d'ici. */
  team: RemoteTarget | null;
}
const holder = (s: GameState, w: WayDef | null): string => {
  if (!w?.streetId) return '';
  const street = s.streets[w.streetId];
  return street.owner === 'joueur' ? `${STREETS[w.streetId].name}, à toi` : `${STREETS[w.streetId].name}, tenue par ${GANGS[street.gang].name.replace(/^L/, 'l')}`;
};

/** Un seul nom par bâtiment, du plus parlant au plus banal, et tout ce qui s'y trouve. `main` : on vise l'entrée des habitants, pas le service. */
function building(s: GameState, id: string, main = false): Facts {
  const { map } = store.api, b = map.buildings.find((x) => x.id === id)!, now = s.time.now, open = v3Open(map);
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
  const site = map.sites.find((x) => x.buildingId === id);
  if (site) {
    names.push(siteName(site.id));
    if (!s.unlocks.includes(site.id)) lines.push('Coup pas encore débloqué');
    else { const wait = s.sites[site.id].availableAt - now; lines.push(wait > 0 ? `Rien à prendre avant ${clock(wait)}` : 'Coup possible'); actions.push('Braquer'); }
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
    const { tenure } = s.estate.list[p.id]!;
    names.push(p.name);
    if (tenure === 'aucune') { lines.push('À vendre'); actions.push('Acheter, sur place'); } else own = tenure === 'squat' ? 'Squatté par toi' : 'À toi';
  }
  const home = open ? homeFacts(s, id) : null;
  if (home) {
    const def = map.homes.find((h) => h.id === id)!;
    names.push(def.kind === 'commerce' ? 'Boutique' : HOME_NAMES[def.level]);
    if (!home.owned) {
      lines.push(home.scouted > 0 ? `Observée à ${pct(home.scouted)}` : 'Jamais observée');
      if (home.present) lines.push(home.present.length ? `${home.present.length} dedans en ce moment` : 'Personne dedans en ce moment');
      if (home.alarm !== null) lines.push(home.alarm ? 'Alarme' : 'Pas d\'alarme');
      if (home.loot) lines.push(`Butin : ${money(home.loot.value[0])} à ${money(home.loot.value[1])}${home.loot.safe ? ', coffre' : ''}`);
      if (home.restUntil > now) lines.push(`Déjà vidée, encore ${clock(home.restUntil - now)}`); else actions.push('Observer', 'Cambrioler');
      team ??= { type: 'maison', homeId: id };
    }
  }
  if (main) services();
  const civic = V4_OPEN ? map.civics.find((c) => c.buildingId === id) : undefined;
  if (civic) names.unshift(civic.name);
  const unique = [...new Set(names)];
  return { title: unique[0] ?? 'Bâtiment', owner: own || holder(s, wayAt(map, door)), also: unique.slice(1).join(', '), lines, actions: [...new Set(actions)], team };
}
const SERVICE_ACTIONS = { receleur: 'Vendre tes objets', boutique: 'Acheter une tenue', concessionnaire: 'Acheter une voiture', avocat: 'Baisser la pression', hopital: 'Te faire soigner' } as const;

export function describe(s: GameState, x: Subject, at: Vec2): Facts {
  const { map } = store.api, none = { lines: [], actions: [], team: null };
  switch (x.kind) {
    case 'batiment': return building(s, x.id, x.door === x.id);
    case 'voie': {
      const w = map.ways.find((o) => o.id === x.id)!, id = w.streetId, area = districtOf(map, at);
      if (!isDistrictKnown(s, area)) return { ...none, title: w.name, owner: 'Quartier inconnu', actions: ['Y aller pour le découvrir'] };
      if (!id) return { ...none, title: w.name, owner: `${DISTRICTS[area].name}, à personne` };
      const street = s.streets[id], mine = street.owner === 'joueur', warned = street.attack?.warned;
      return {
        title: w.name, owner: mine ? 'À toi' : `Tenue par ${GANGS[street.gang].name.replace(/^L/, 'l')}`,
        lines: [mine ? warned ? `Attaquée dans ${clock(street.attack!.at - s.time.now)}` : 'Calme' : `Difficulté ${STREETS[id].difficulty}`, ...(s.city.clash?.streetId === id ? ['Guerre de gangs en ce moment'] : [])],
        actions: mine ? ['Défendre, surveiller'] : ['Prendre la rue'], team: { type: 'rue', streetId: id },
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
    case 'voiture': return { ...none, title: 'Ta voiture', owner: wayAt(map, at)?.name ?? '' , actions: ['La reprendre'] };
    case 'note': return { ...none, title: x.text, owner: wayAt(map, x.pos)?.name ?? '' };
    case 'point': return { ...none, title: wayAt(map, x.pos)?.name ?? 'Point sur la carte', owner: DISTRICTS[districtOf(map, x.pos)].name };
  }
}
/** Ce qu'il y a sous un point, sans repère : un bâtiment connu, une voie, ou le sol. */
export function underPoint(s: GameState, p: Vec2): Subject {
  const { map } = store.api;
  if (p.x < 0 || p.z < 0 || p.x > map.width || p.z > map.depth) return { kind: 'point', pos: p };
  const id = buildingAt(map, p);
  if (id && isDistrictKnown(s, districtOf(map, p)) && isPlaceKnown(s, id) && map.entrances.some((e) => e.buildingId === id)) return { kind: 'batiment', id };
  const way = id ? null : map.ways.filter((w) => rectDistance(p, w.band) === 0).sort((a, b) => Number(a.streetId === null) - Number(b.streetId === null))[0];
  return way ? { kind: 'voie', id: way.id } : { kind: 'point', pos: p };
}

/** La destination : son nom, sa place, et les mètres de trajet qui restent. */
let goalMemo: { key: string; name: string } | null = null;
export function goalOf(s: GameState, from: Vec2): { name: string; pos: Vec2; left: number; buildingId: string | null } | null {
  const { target } = s.nav, pos = target && destination(s, store.api.map, target);
  if (!target || !pos) return null;
  const key = JSON.stringify(target);
  if (goalMemo?.key !== key) {
    const x: Subject = target.type === 'batiment' ? { kind: 'batiment', id: target.buildingId, door: target.entranceId ?? target.buildingId } : target.type === 'homme' ? { kind: 'homme', manId: target.manId } : target.type === 'repere' ? { kind: 'repere', id: target.markerId } : { kind: 'point', pos: target.pos };
    goalMemo = { key, name: describe(s, x, pos).title };
  }
  return { name: goalMemo.name, pos, left: s.nav.route ? remaining(s, from)! : distance(from, pos), buildingId: target.type === 'batiment' ? target.buildingId : null };
}

/** Nom d'un lieu utile qu'on vient de trouver : service, commerce, coup. null pour un logement. */
export function placeWorth(id: string): string | null {
  const s = store.api.getState(), { map } = store.api;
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
/** Rues, lieux connus, hommes et repères. Un quartier inconnu n'a que ses grandes rues. */
export function find(s: GameState, text: string, from: Vec2): Found[] {
  const { map } = store.api, words = plain(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const all: Found[] = [];
  for (const w of map.ways) {
    const pos = rectCenter(w.band), area = districtOf(map, pos);
    if (w.streetId && !isDistrictKnown(s, area)) continue;
    all.push({ key: w.id, name: w.name, note: DISTRICTS[area].name, icon: 'aller', pos, subject: { kind: 'voie', id: w.id } });
  }
  const services = new Map((v3Open(map) ? map.services : []).map((x) => [buildingOfService(map, x.id), x.kind]));
  for (const id of new Set(map.entrances.map((e) => e.buildingId))) {
    if (!isPlaceKnown(s, id)) continue;
    const f = building(s, id), pos = map.entrances.find((e) => e.buildingId === id)!.pos;
    if (f.title === 'Bâtiment') continue;
    const kind = services.get(id), shop = map.shops.some((x) => x.buildingId === id);
    all.push({ key: id, useful: !!kind || shop, words: `${kind ? KIND_WORDS[kind] : ''} ${shop ? 'commerce racket' : ''} ${f.actions.join(' ')}`, name: f.title, note: `${kind === 'receleur' ? 'Receleur, ' : ''}${wayAt(map, pos)?.name ?? ''}`, icon: id === map.hideout.buildingId ? 'planque' : kind ? SERVICE_ICONS[kind] : shop ? 'argent' : 'ville', pos, subject: { kind: 'batiment', id } });
    // Le second nom du bâtiment compte aussi : un bien au-dessus d'un commerce.
    if (f.also && words.every((x) => plain(f.also!).includes(x))) all.push({ key: `${id}+`, name: f.also, note: f.title, icon: 'ville', pos, subject: { kind: 'batiment', id, ...(kind && { door: id }) } });
  }
  for (const man of s.men) {
    const u = s.mission?.units.find((o) => o.manId === man.id), away = s.remote.missions.find((m) => m.manIds.includes(man.id));
    if (man.id > 0) all.push({ key: `h${man.id}`, name: man.name, note: u ? 'Avec toi en ville' : away ? REMOTE_NAMES[away.kind] : 'À la planque', icon: 'hommes', pos: u?.pos ?? away?.pos ?? rectCenter(map.hideout.entrance), subject: u || away ? { kind: 'homme', manId: man.id } : { kind: 'batiment', id: map.hideout.buildingId } });
  }
  for (const k of s.nav.markers) all.push({ key: `r${k.id}`, name: k.note || MARKER_LOOK[k.icon].name, note: 'Ton repère', icon: MARKER_LOOK[k.icon].icon, pos: k.pos, subject: { kind: 'repere', id: k.id } });
  // « boutique » trouve « La boutique », et un lieu utile passe devant les logements du même nom.
  const score = (f: Found) => { const n = plain(f.name).replace(/^(l|la|le|les) (?=.)/, ''); return n.startsWith(words[0]!) ? 0 : n.split(' ').some((x) => x.startsWith(words[0]!)) ? 1 : 2; };
  return all.filter((f) => words.every((w) => plain(`${f.name} ${f.note} ${f.words ?? ''}`).includes(w)))
    .sort((a, b) => score(a) - score(b) || Number(b.subject.kind === 'voie') - Number(a.subject.kind === 'voie') || Number(!!b.useful) - Number(!!a.useful) || distance(a.pos, from) - distance(b.pos, from)).slice(0, 7);
}
