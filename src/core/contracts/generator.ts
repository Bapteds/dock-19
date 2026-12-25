/** Un contrat neuf : un des 12 contrats écrits, puis une combinaison de but, cible, faiblesse et quartier. */
import { CONTRACTS, STREETS } from '../../data';
import { createRng, seedRng } from '../rng';
import { distance, newId, noCost } from '../query';
import {
  CONTRACT_GOALS, WEAKNESS_IDS,
  type ClientId, type Contract, type ContractTemplate, type EntityId, type GameState, type MapDef, type Rng, type SimContext, type StreetId,
  type TargetKind, type Vec2,
} from '../types';
import { beside, fill } from './common';
import { MORE, type PlaceId } from './config';

type Door = MapDef['entrances'][number];

/** Portes où quelqu'un peut avoir ses habitudes : ni la planque, ni un relais, ni un local à prendre. */
function doorsOf(map: MapDef): { door: Door; streetId: StreetId; home: boolean }[] {
  const assets = new Map(map.buildings.map((b) => [b.id, b.asset]));
  const closed = new Set([map.hideout.buildingId, ...map.relays.map((r) => r.buildingId as string)]);
  return map.entrances.filter((e) => e.kind === 'principale' && !closed.has(e.buildingId)).map((door) => ({
    door, home: MORE.homes.includes(assets.get(door.buildingId)!),
    streetId: map.streetIds.reduce((a, b) => (away(map, door.pos, b) < away(map, door.pos, a) ? b : a)),
  }));
}
function away(map: MapDef, p: Vec2, id: StreetId): number {
  const { cx, cz, w, d } = map.streets[id].band;
  return Math.hypot(Math.max(cx - p.x, 0, p.x - cx - w), Math.max(cz - p.z, 0, p.z - cz - d));
}

/** Trois lieux, tirés de l'identifiant : le travail dans sa rue, les deux autres à deux pas. */
function placesFor(state: GameState, map: MapDef, streetId: StreetId, rng: Rng): Record<PlaceId, { buildingId: string; pos: Vec2 }> {
  const all = doorsOf(map), take = (e: { door: Door }) => ({ buildingId: e.door.buildingId, pos: beside(state, map, e.door) });
  const { districtId } = map.streets[streetId];
  const work = rng.pick(all.filter((e) => e.streetId === streetId));
  const [min, max] = MORE.placeRange;
  const near = all.filter((e) => distance(e.door.pos, work.door.pos) >= min && map.streets[e.streetId].districtId === districtId)
    .sort((a, b) => distance(a.door.pos, work.door.pos) - distance(b.door.pos, work.door.pos));
  const close = near.filter((e) => distance(e.door.pos, work.door.pos) <= max);
  const pool = close.length >= 2 ? close : near.slice(0, 3);
  const homes = pool.filter((e) => e.home), home = rng.pick(homes.length ? homes : pool);
  return { travail: take(work), domicile: take(home), repaire: take(rng.pick(pool.filter((e) => e !== home))) };
}

/** Où rendre compte. On n'amène personne à pied à l'autre bout de la ville. */
function dropoffFor(state: GameState, map: MapDef, clientId: ClientId, walkFrom: Vec2 | null, rng: Rng): Vec2 {
  const all = doorsOf(map);
  if (walkFrom) {
    const gap = (e: { door: Door }) => distance(e.door.pos, walkFrom), [min, max] = MORE.handover;
    const fit = all.filter((e) => gap(e) >= min && gap(e) <= max);
    const far = [...all].filter((e) => gap(e) >= min).sort((a, b) => gap(a) - gap(b));
    return beside(state, map, (fit.length ? rng.pick(fit) : far[0]).door);
  }
  return beside(state, map, (all.find((e) => e.door.buildingId === MORE.contacts[clientId]) ?? all[0]).door);
}

export function buildContract(ctx: SimContext, t: ContractTemplate, written: boolean): Contract {
  const { state, map } = ctx, id: EntityId = newId(state);
  const seed = seedRng(id), rng = createRng(() => seed);
  const places = placesFor(state, map, t.streetId, rng);
  return {
    id, templateId: written ? t.id : null, clientId: t.clientId, goal: t.goal, title: t.title, brief: t.brief,
    target: {
      kind: t.targetKind, name: t.targetName, model: t.model, gang: t.gang, guards: t.guards, weakness: t.weakness,
      routine: MORE.routines[t.targetKind].map(({ from, to, place }) => ({ from, to, buildingId: places[place].buildingId, pos: { ...places[place].pos } })),
    },
    streetId: t.streetId, reward: { ...noCost(), influence: t.influence }, dirty: t.money,
    status: 'propose', until: state.time.now + CONTRACTS.offers.life, approach: null, known: [], progress: 0, unitIds: [],
    dropoff: dropoffFor(state, map, t.clientId, t.goal === 'ramener' ? places.travail.pos : null, rng),
    memo: { delai: t.time, ...(t.goal === 'voler' ? { objet: written ? MORE.items[t.id] ?? MORE.itemPool[0] : rng.pick(MORE.itemPool) } : {}) },
  };
}

/** « de la rue du Moulin », « du boulevard Lumière ». */
function ofStreet(id: StreetId): string {
  const name = STREETS[id].name, low = name[0].toLowerCase() + name.slice(1);
  return /^(rue|place|avenue|grande)/.test(low) ? `de la ${low}` : `du ${low}`;
}
/** La suite des contrats écrits. `clients` : ceux qui acceptent encore de parler au joueur. */
export function invent(ctx: SimContext, clients: readonly ClientId[]): ContractTemplate {
  const { state, map, rng } = ctx, G = MORE.generator;
  const goal = rng.pick(CONTRACT_GOALS), targetKind: TargetKind = rng.pick(G.kinds[goal]);
  // Chez lui, le joueur connaît déjà tout le monde : plutôt une rue qu'il ne tient pas.
  const busy = new Set(state.contracts.list.map((c) => c.streetId));
  const free = map.streetIds.filter((id) => !busy.has(id)), others = free.filter((id) => state.streets[id].owner !== 'joueur');
  const streetId = rng.pick(others.length ? others : free.length ? free : map.streetIds);
  const gang = targetKind === 'chef_de_gang' ? map.districts.find((d) => d.id === map.streets[streetId].districtId)!.gang : null;
  const guards = Math.max(Number(rng.weighted(G.guards)), gang ? 2 : 0);
  const sex = !gang && rng.chance(0.5) ? 'f' : 'h';
  const weakness = rng.pick(WEAKNESS_IDS.filter((w) => guards > 0 || (w !== 'garde_corruptible' && w !== 'seul_le_soir')));
  const targetName = `${rng.pick(G.firstNames[sex])} ${rng.pick(G.lastNames)}`;
  const { money: [low, high], influence, time } = CONTRACTS.goals[goal];
  // Le prix suit le danger, jamais le but : un contrat sans mort vaut autant qu'un autre.
  const most = Math.max(...Object.keys(G.guards).map(Number)), base = low + ((high - low) * guards) / most;
  const words = { nom: targetName, rue: ofStreet(streetId) };
  return {
    id: 'genere', clientId: rng.pick(clients), goal, targetKind, targetName, streetId, gang, guards, weakness, influence, time, relation: -100,
    model: rng.pick(gang ? G.models.gang[gang] : G.models[sex]),
    title: fill(rng.pick(G.titles[goal]), words), brief: fill(`${G.kindBriefs[targetKind]} ${G.goalBriefs[goal]}`, words),
    money: Math.round((base * rng.range(1 - G.spread, 1 + G.spread)) / 10) * 10,
  };
}
