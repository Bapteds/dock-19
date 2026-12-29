/** Un contrat neuf : un des 12 contrats écrits, puis une combinaison de but, cible, faiblesse et quartier. Trois fois sur quatre, tout se passe près du joueur. */
import { CONTRACTS, STREETS } from '../../data';
import { createRng, seedRng } from '../rng';
import { traveller } from '../nav';
import { distance, inSentence, newId, noCost, rectCenter } from '../query';
import {
  CONTRACT_GOALS, WEAKNESS_IDS,
  type ClientId, type Contract, type ContractTemplate, type EntityId, type GameState, type MapDef, type Rng, type SimContext, type StreetId,
  type TargetKind, type Vec2,
 type DistrictId } from '../types';
import { openBases } from '../world/turf';
import { ASIDE_MAX, beside, fill } from './common';
import { MORE, type PlaceId } from './config';

type Door = MapDef['entrances'][number];
export interface Spot { door: Door; streetId: StreetId | null; districtId: DistrictId | null; home: boolean }
/** Une rue neuve a parfois une seule porte à elle, ou aucune : alors les plus proches. */
const FEW = 3;

/** Portes où quelqu'un peut avoir ses habitudes : ni la planque, ni un relais, ni un local à prendre. Lues une fois : elles ne bougent pas. */
const doors = new WeakMap<MapDef, readonly Spot[]>();
function doorsOf(map: MapDef): readonly Spot[] {
  const known = doors.get(map);
  if (known) return known;
  const buildings = new Map(map.buildings.map((b) => [b.id, b]));
  const closed = new Set([map.hideout.buildingId, ...map.relays.map((r) => r.buildingId as string)]);
  const list = map.entrances.filter((e) => e.kind === 'principale' && !closed.has(e.buildingId)).map((door) => ({
    door, home: MORE.homes.includes(buildings.get(door.buildingId)!.asset), streetId: buildings.get(door.buildingId)!.streetId,
    districtId: buildings.get(door.buildingId)!.districtId,
  }));
  doors.set(map, list);
  return list;
}

/** Celles à moins de `reach` mètres du joueur, de sa planque, d'un relais ou d'un bien qui sert de planque. */
export function nearDoors(state: GameState, map: MapDef, reach: number): Spot[] {
  const places = [traveller(state, map).pos, ...openBases(state).map((b) => rectCenter(b.entrance))];
  return doorsOf(map).filter(({ door }) => places.some((p) => distance(p, door.pos) <= reach - ASIDE_MAX));
}
/** Les autres portes du quartier, assez loin de son travail, la plus proche d'abord. */
const isApart = (a: Spot, b: Spot): boolean => a.districtId === b.districtId && distance(a.door.pos, b.door.pos) >= MORE.placeRange[0];
const others = (all: readonly Spot[], work: Spot): Spot[] => all.filter((e) => isApart(e, work)).sort((a, b) => distance(a.door.pos, work.door.pos) - distance(b.door.pos, work.door.pos));
/** Où il peut travailler dans cette rue, avec deux autres lieux à lui à deux pas. */
function worksIn(map: MapDef, all: readonly Spot[], streetId: StreetId): Spot[] {
  const { districtId, captureZone } = map.streets[streetId], heart = rectCenter(captureZone), gap = (e: Spot) => distance(e.door.pos, heart);
  const own = all.filter((e) => e.streetId === streetId), max = MORE.placeRange[1];
  const list = own.length > 1 ? own : all.filter((e) => e.districtId === districtId && (e.streetId === streetId || gap(e) <= max)).sort((a, b) => gap(a) - gap(b)).slice(0, FEW);
  return list.filter((e) => { let n = 0; return all.some((o) => isApart(o, e) && ++n > 1); });
}
/** Cette rue a de quoi loger une cible, parmi ces portes. */
export const fits = (map: MapDef, doors: readonly Spot[], streetId: StreetId): boolean => worksIn(map, doors, streetId).length > 0;

/** Trois lieux, tirés de l'identifiant : le travail dans sa rue, les deux autres à deux pas. */
function placesFor(state: GameState, map: MapDef, streetId: StreetId, all: readonly Spot[], rng: Rng): Record<PlaceId, { buildingId: string; pos: Vec2 }> {
  const take = (e: Spot) => ({ buildingId: e.door.buildingId, pos: beside(state, map, e.door) });
  const work = rng.pick(worksIn(map, all, streetId)), near = others(all, work);
  const close = near.filter((e) => distance(e.door.pos, work.door.pos) <= MORE.placeRange[1]);
  const pool = close.length >= 2 ? close : near.slice(0, FEW);
  const homes = pool.filter((e) => e.home), home = rng.pick(homes.length ? homes : pool);
  return { travail: take(work), domicile: take(home), repaire: take(rng.pick(pool.filter((e) => e !== home))) };
}

/** Son adresse habituelle. */
export function officeOf(state: GameState, map: MapDef, clientId: ClientId): Vec2 {
  const all = doorsOf(map);
  return beside(state, map, (all.find((e) => e.door.buildingId === MORE.contacts[clientId]) ?? all[0]).door);
}
/** Où amener quelqu'un : jamais à pied à l'autre bout de la ville. */
function walkTo(state: GameState, map: MapDef, from: Vec2, near: readonly Spot[] | null, rng: Rng): Vec2 {
  const all = doorsOf(map), gap = (e: Spot) => distance(e.door.pos, from), [min, max] = MORE.handover;
  const inReach = (list: readonly Spot[]) => list.filter((e) => gap(e) >= min && gap(e) <= max);
  const close = inReach(near ?? []), fit = close.length ? close : inReach(all);
  const far = all.filter((e) => gap(e) >= min).sort((a, b) => gap(a) - gap(b));
  return beside(state, map, (fit.length ? rng.pick(fit) : far[0]).door);
}

/** `near` : les portes à sa portée, null pour toute la ville. */
export function buildContract(ctx: SimContext, t: ContractTemplate, written: boolean, near: readonly Spot[] | null): Contract {
  const { state, map } = ctx, id: EntityId = newId(state);
  const seed = seedRng(id), rng = createRng(() => seed);
  const places = placesFor(state, map, t.streetId, near && fits(map, near, t.streetId) ? near : doorsOf(map), rng);
  return {
    id, templateId: written ? t.id : null, clientId: t.clientId, goal: t.goal, title: t.title, brief: t.brief,
    target: {
      kind: t.targetKind, name: t.targetName, model: t.model, gang: t.gang, guards: t.guards, weakness: t.weakness,
      routine: MORE.routines[t.targetKind].map(({ from, to, place }) => ({ from, to, buildingId: places[place].buildingId, pos: { ...places[place].pos } })),
    },
    streetId: t.streetId, reward: { ...noCost(), influence: t.influence }, dirty: t.money,
    status: 'propose', until: state.time.now + CONTRACTS.offers.life, approach: null, known: [], progress: 0, unitIds: [],
    dropoff: t.goal === 'ramener' ? walkTo(state, map, places.travail.pos, near, rng) : officeOf(state, map, t.clientId),
    memo: { delai: t.time, ...(t.goal === 'voler' ? { objet: written ? MORE.items[t.id] ?? MORE.itemPool[0] : rng.pick(MORE.itemPool) } : {}) },
  };
}

/** « de la rue du Moulin », « du boulevard Lumière », « de l'allée du Stade ». */
function ofStreet(id: StreetId): string {
  const name = inSentence(STREETS[id].name);
  return name.startsWith('le ') ? `du ${name.slice(3)}` : name.startsWith('les ') ? `des ${name.slice(4)}` : `de ${name}`;
}
/** La suite des contrats écrits. `clients` : ceux qui acceptent encore de parler au joueur. */
export function invent(ctx: SimContext, clients: readonly ClientId[], near: readonly Spot[] | null): ContractTemplate {
  const { state, map, rng } = ctx, G = MORE.generator;
  const goal = rng.pick(CONTRACT_GOALS), targetKind: TargetKind = rng.pick(G.kinds[goal]);
  // Chez lui, le joueur connaît déjà tout le monde : plutôt une rue qu'il ne tient pas.
  const busy = new Set(state.contracts.list.map((c) => c.streetId));
  const open = near ? map.streetIds.filter((id) => fits(map, near, id)) : [], all = open.length ? open : map.streetIds;
  const free = all.filter((id) => !busy.has(id)), foreign = free.filter((id) => state.streets[id].owner !== 'joueur');
  const streetId = rng.pick(foreign.length ? foreign : free.length ? free : all);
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
    model: rng.pick((gang && G.models.gang[gang]) || G.models[sex]),
    title: fill(rng.pick(G.titles[goal]), words), brief: fill(`${G.kindBriefs[targetKind]} ${G.goalBriefs[goal]}`, words),
    money: Math.round((base * rng.range(1 - G.spread, 1 + G.spread)) / 10) * 10,
  };
}
