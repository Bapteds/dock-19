/**
 * Banc de mesure sur la vraie carte. Une vraie sortie donne les unités ; une circulation et une foule factices remplissent
 * `state.traffic` et `state.crowd` tant que la simulation les laisse vides, donc par le même chemin que le jeu.
 * Ouvert par `demo.html`, jamais importé par le jeu. Glisser : déplacer. Molette : zoom. A, E : tourner. Clic : désigner.
 * `reel=1` : la vraie simulation seule, sans rien de factice.
 * `v4` ouvre la V4, `heure=12.8` règle l'horloge.
 * `?passants=120&vehicules=36&unites=30&qualite=haute&temps=pluie&lieu=150,57`.
 */
import { DEFAULT_KEYS } from '../app/keys';
import { DEFAULT_MAP, type Frame, type Settings, type ViewState } from '../app/api';
import { clockOf } from '../core/city';
import { cellAt, groundAt, openV4 } from '../core/query';
import { createNewGame, createSim } from '../core/sim';
import { lightAt } from '../core/traffic';
import {
  TICK_DT, WALKER_LOOKS, WEATHER_IDS, type CharacterModelId, type GameEvent, type GameState, type Lane, type Unit, type VehicleId, type Vehicle,
  type Walker, type WalkerAction, type WeatherId,
} from '../core/types';
import { getMap } from '../core/world';
import { VEHICLES } from '../data';
import { createRenderer } from '.';
import { seeded } from './shared';

const query = new URLSearchParams(location.search);
if (query.has('v4')) openV4();
const amount = (name: string, usual: number) => Number(query.get(name) ?? usual);
const map = getMap();
const rand = seeded(12);
const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];

// --- Circulation --------------------------------------------------------------------------------

const { lanes, junctions } = map.roads;
const FLEET: VehicleId[] = ['voiture_a', 'voiture_a', 'voiture_c', 'voiture_c', 'voiture_b', 'taxi', 'taxi', 'voiture_luxe', 'camion', 'bus'];

function pointAt(lane: Lane, at: number): { x: number; z: number; heading: number } {
  let left = at;
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1], b = lane.points[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= l || i === lane.points.length - 1) return { x: a.x + ((b.x - a.x) * left) / l, z: a.z + ((b.z - a.z) * left) / l, heading: Math.atan2(b.x - a.x, b.z - a.z) };
    left -= l;
  }
  return { ...lane.points[0], heading: 0 };
}
function newVehicle(id: number, model: VehicleId, over: Partial<Vehicle> = {}): Vehicle {
  return {
    id, model, role: 'ambiant', mode: 'circule', pos: { x: 0, z: 0 }, heading: 0, prevPos: { x: 0, z: 0 }, prevHeading: 0, speed: 0, steer: 0,
    braking: false, hp: VEHICLES[model].hp, burnLeft: null, seats: Array.from({ length: VEHICLES[model].seats }, () => null), lane: null, route: [],
    goal: null, input: { throttle: 0, steer: 0, brake: false }, stolen: false, wanted: false, disguised: false, hornUntil: 0, siren: false,
    trunk: { money: 0, materials: 0, items: [] }, tint: Math.floor(rand() * 8), memo: {}, ...over,
  };
}
const fits = (lane: Lane, model: VehicleId) => lane.heavy || !VEHICLES[model].heavy;
function putOn(v: Vehicle, lane: Lane, at: number): void {
  const p = pointAt(lane, at);
  v.lane = { id: lane.id, at };
  v.pos = { x: p.x, z: p.z }; v.prevPos = { ...v.pos }; v.heading = v.prevHeading = p.heading;
}
function fleet(count: number): Vehicle[] {
  const list: Vehicle[] = [], straight = lanes.filter((l) => l.junction === null && l.length > 14);
  for (let i = 0; i < count && straight.length; i++) {
    const model = i === 0 ? 'voiture_police' : FLEET[i % FLEET.length], v = newVehicle(500000 + i, model, i === 0 ? { siren: true, role: 'police', mode: 'conduit' } : {});
    for (let k = 0; k < 60; k++) {
      const lane = pick(straight);
      if (!fits(lane, model)) continue;
      putOn(v, lane, 6 + rand() * (lane.length - 12));
      if (list.every((o) => Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) > 13)) break;
    }
    list.push(v);
  }
  return list;
}
/** Une voiture par voie de croisement à la fois, les feux, et la distance à celle de devant. */
function stepVehicle(v: Vehicle, all: Vehicle[], now: number, dt: number): void {
  if (!v.lane) return;
  const lane = lanes[v.lane.id];
  v.memo.next ??= lane.next.length ? pick(lane.next.filter((n) => fits(lanes[n], v.model)).concat(lane.next[0])) : -1;
  let room = 60;
  const s = Math.sin(v.heading), c = Math.cos(v.heading);
  for (const o of all) {
    if (o === v) continue;
    const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z, front = dx * s + dz * c;
    if (front > 0 && front < 22 && Math.abs(dx * c - dz * s) < 1.9 && Math.cos(o.heading - v.heading) > -0.3) room = Math.min(room, front - 8);
  }
  const left = lane.length - v.lane.at;
  if (lane.stopAt !== null) {
    const j = junctions[lane.stopAt];
    if (j.control === 'feux' && lightAt(j, lane.phase, now) !== 'vert' && left < 24) room = Math.min(room, left - 3);
  }
  const goal = Math.max(0, Math.min(lane.speed, room * 0.9)), before = v.speed;
  v.speed = Math.max(0, v.speed + Math.max(-9 * dt, Math.min(3.5 * dt, goal - v.speed)));
  v.braking = goal < before - 0.4 || v.speed < 0.2;
  v.lane.at += v.speed * dt;
  while (v.lane.at > lanes[v.lane.id].length) {
    const from: Lane = lanes[v.lane.id], next = v.memo.next as number;
    delete v.memo.next;
    if (next < 0) { putOn(v, pick(lanes.filter((l) => l.entry && fits(l, v.model))), 0); return; }
    v.lane = { id: next, at: v.lane.at - from.length };
    const after = lanes[next].next.filter((n) => fits(lanes[n], v.model));
    v.memo.next = after.length ? pick(after) : -1;
  }
  // Essieux avant et arrière sur la voie : la caisse tourne sans saccade.
  const here = lanes[v.lane.id], p = pointAt(here, v.lane.at), old = v.heading;
  let turn = Math.atan2(Math.sin(p.heading - v.heading), Math.cos(p.heading - v.heading));
  turn = Math.max(-1.6 * dt, Math.min(1.6 * dt, turn * Math.min(1, dt * 7)));
  v.pos = { x: p.x, z: p.z };
  v.heading = old + turn;
  v.steer = v.speed > 0.3 ? Math.max(-1, Math.min(1, (turn / dt / Math.max(1, v.speed)) * 4)) : v.steer;
}

// --- Foule ----------------------------------------------------------------------------------------

const STILL: Record<string, WalkerAction[]> = {
  porte: ['attend', 'telephone', 'regarde'], arret: ['attend', 'telephone'], banc: ['assis'], terrasse: ['assis'], groupe: ['discute', 'discute', 'salue'], fumeur: ['fume'],
};
/** Trottoirs : suites de cases libres le long des rues, parcourues en aller-retour. */
function walkways(): { x: number; z: number; dx: number; dz: number; length: number }[] {
  const out: { x: number; z: number; dx: number; dz: number; length: number }[] = [], { cx: X, cz: Z, w: W, d: D } = map.origin;
  const free = (x: number, z: number) => cellAt(map, x + X, z + Z) === 'libre' && ['trottoir', 'place', 'quai'].includes(groundAt(map, x + X, z + Z));
  for (const [n, m, at] of [[D, W, (a: number, b: number) => [b, a]], [W, D, (a: number, b: number) => [a, b]]] as const) {
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      let e = b;
      while (e < m && free(at(a, e)[0], at(a, e)[1])) e++;
      if (e - b > 12) { const [x, z] = at(a, b), [x1, z1] = at(a, b + 1); out.push({ x: x + X + 0.5, z: z + Z + 0.5, dx: x1 - x, dz: z1 - z, length: e - b - 1 }); }
      b = Math.max(b, e);
    }
  }
  return out;
}
interface Path { way: ReturnType<typeof walkways>[number]; at: number; dir: 1 | -1; pace: number }
const paths = new Map<number, Path>();
function people(count: number, ways: ReturnType<typeof walkways>, near: { x: number; z: number } | null): Walker[] {
  const reach = 62, close = (p: { x: number; z: number }) => !near || Math.hypot(p.x - near.x, p.z - near.z) < reach;
  const spots = map.walkSpots.map((s, i) => ({ s, i })).filter(({ s }) => close(s.pos)), list: Walker[] = [];
  const local = ways.filter((w) => close({ x: w.x + (w.dx * w.length) / 2, z: w.z + (w.dz * w.length) / 2 }));
  for (let i = 0; i < count; i++) {
    const spot = i % 3 === 0 && spots.length ? spots.splice(Math.floor(rand() * spots.length), 1)[0] : null, id = 600000 + i;
    const walker: Walker = {
      id, look: WALKER_LOOKS[i % WALKER_LOOKS.length], pos: { x: 0, z: 0 }, heading: 0, prevPos: { x: 0, z: 0 }, prevHeading: 0, action: 'marche', speed: 0,
      to: null, spot: spot?.i ?? -1, until: 0, fear: 0, groupId: null, dog: i % 17 === 1, memo: {},
    };
    if (spot) { walker.pos = { ...spot.s.pos }; walker.heading = spot.s.heading; walker.action = pick(STILL[spot.s.kind]); walker.dog = false; }
    else {
      const way = pick(local.length ? local : ways), scared = i % 11 === 0;
      if (!way) break;
      paths.set(id, { way, at: rand() * way.length, dir: rand() < 0.5 ? 1 : -1, pace: scared ? 3.4 : 1.1 + rand() * 0.5 });
      if (scared) walker.action = i % 2 ? 'fuit' : 'fuit';
      if (i % 13 === 0) { paths.get(id)!.pace = 0; walker.action = pick(['filme', 'mains_levees', 'cache', 'regarde'] as const); }
      stepWalker(walker, 0);
    }
    walker.prevPos = { ...walker.pos }; walker.prevHeading = walker.heading;
    list.push(walker);
  }
  return list;
}
function stepWalker(w: Walker, dt: number): void {
  const p = paths.get(w.id);
  if (!p) return;
  p.at += p.pace * p.dir * dt;
  if (p.at < 0 || p.at > p.way.length) { p.dir = p.at < 0 ? 1 : -1; p.at = Math.max(0, Math.min(p.way.length, p.at)); }
  w.pos = { x: p.way.x + p.way.dx * p.at, z: p.way.z + p.way.dz * p.at };
  w.heading = Math.atan2(p.way.dx * p.dir, p.way.dz * p.dir);
  w.speed = p.pace;
}

// --- Unités d'une vraie sortie --------------------------------------------------------------------

const settings: Settings = { masterVolume: 0, sfxVolume: 0, musicVolume: 0, quality: query.get('qualite') === 'basse' ? 'basse' : 'haute', screenShake: false, uiScale: 'petite', keys: DEFAULT_KEYS, map: DEFAULT_MAP };
const view: ViewState = { control: 'ordres', selectedUnitIds: [], hoveredUnitId: null, hoveredCell: null, pendingOrder: null, hoveredVehicle: null, followVehicleId: null, selectionBox: null };
type Role = { model: CharacterModelId; faction: Unit['faction']; enemy: Unit['enemy']; gang: Unit['gang']; weapon: Unit['weapon']['id']; accessory?: Unit['accessory'] };
const CAST: Role[] = [
  { model: 'intervention_1', faction: 'police', enemy: 'intervention_bouclier', gang: null, weapon: 'pistolet', accessory: 'bouclier' },
  { model: 'intervention_1', faction: 'police', enemy: 'intervention', gang: null, weapon: 'fusil_assaut' },
  { model: 'famille_chef', faction: 'gang', enemy: 'capo', gang: 'famille', weapon: 'revolver' },
  { model: 'famille_1', faction: 'gang', enemy: 'soldat', gang: 'famille', weapon: 'pm' },
  { model: 'famille_2', faction: 'gang', enemy: 'tireur', gang: 'famille', weapon: 'precision' },
  { model: 'docker_1', faction: 'gang', enemy: 'docker', gang: 'dockers', weapon: 'fusil_pompe' },
  { model: 'docker_2', faction: 'gang', enemy: 'docker', gang: 'dockers', weapon: 'batte' },
  { model: 'docker_chef', faction: 'gang', enemy: 'contremaitre', gang: 'dockers', weapon: 'fusil_pompe' },
];

function town(): { sim: ReturnType<typeof createSim>; state: GameState; units: Unit[] } | null {
  const sim = createSim(createNewGame(7));
  sim.dispatch({ type: 'start_mission', kind: 'sortie', streetId: map.hideout.streetId, manIds: sim.state.men.map((m) => m.id) });
  sim.update(0.05);
  const mission = sim.state.mission;
  if (!mission) { console.warn('Démo : la sortie ne démarre pas, aucune unité affichée'); return null; }
  return { sim, state: sim.state, units: mission.units };
}
/** Équipe, unité d'intervention, Famille et Dockers face à face autour de `at`. */
function cast(state: GameState, units: Unit[], count: number, at: { x: number; z: number }): void {
  const team = units.filter((u) => u.faction === 'equipe'), model = team[0];
  units.length = 0;
  if (!count || !model) return;
  for (let i = 0; i < count; i++) {
    const role = i % 3 === 0 ? null : CAST[(i - Math.ceil(i / 3)) % CAST.length], u: Unit = structuredClone(role ? model : team[(i / 3) % team.length]);
    u.id = 900000 + i;
    if (role) {
      Object.assign(u, { model: role.model, faction: role.faction, enemy: role.enemy, gang: role.gang, manId: null, accessory: role.accessory ?? null });
      u.weapon = { ...u.weapon, id: role.weapon };
      u.ai = { role: 'garde', streetId: 'rue_casino', mode: 'combat', awareness: 100, nextThinkTick: 0, lastSeen: null, home: { ...at }, reportIn: null, memo: {} };
    }
    u.visible = true; u.crouched = i % 5 === 4; u.order = null; u.path = [];
    u.action = i % 4 === 1 ? 'vise' : 'repos';
    u.pos = { x: at.x - 9 + (i % 6) * 3.2, z: at.z - 3 + Math.floor(i / 6) * 1.7 };
    u.heading = i % 3 ? -Math.PI / 2 : Math.PI / 2;
    u.prevPos = { ...u.pos }; u.prevHeading = u.heading;
    units.push(u);
  }
  state.streets.rue_casino.gang = 'famille';
  view.selectedUnitIds = units.filter((u) => u.faction === 'equipe').slice(0, 3).map((u) => u.id);
}

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!, panel = document.querySelector<HTMLElement>('#mesures')!;
  const renderer = createRenderer(canvas, map);
  const resize = () => renderer.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2));
  addEventListener('resize', resize);
  resize();
  const began = performance.now();
  await renderer.load(() => {});
  const loading = performance.now() - began, world = town();
  if (!world) return;
  const { state, units } = world, ways = walkways();
  const real = query.has('reel');
  if (!real) state.traffic.vehicles = fleet(amount('vehicules', 36));
  const wanted = query.get('temps') as WeatherId | null;
  if (wanted && WEATHER_IDS.includes(wanted)) Object.assign(state.city.weather, { current: wanted, next: wanted, changesAt: 1e9 });
  const hour = query.get('heure');
  if (hour !== null) for (let i = 0; i < 20000 && Math.abs(clockOf(state.time.now).hour - Number(hour)) > 0.02; i++) state.time.now += 0.25;
  if (wanted) state.city.weather.wet = query.has('mouille') ? 1 : ['pluie', 'averse', 'orage'].includes(wanted) ? 1 : 0;
  const events: GameEvent[] = [];
  /** Déplace la scène : foule, unités et caméra. */
  const go = (x: number, z: number) => {
    paths.clear();
    if (!real) cast(state, units, amount('unites', 30), { x, z });
    if (!real) state.crowd.walkers = people(amount('passants', 120), ways, { x, z });
    renderer.focusOn({ x, z });
  };
  const [x, z] = (query.get('lieu') ?? '150,57').split(',').map(Number);
  if (!real) go(x, z);
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) renderer.panCamera(-e.movementX, -e.movementY);
    view.hoveredVehicle = renderer.pick(e.clientX, e.clientY).vehicle ?? null;
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); renderer.zoomCamera(-e.deltaY / 100); }, { passive: false });
  addEventListener('keydown', (e) => { if (e.key === 'a') renderer.rotateCamera(-1); if (e.key === 'e') renderer.rotateCamera(1); });

  let last = performance.now(), stock = 0, shown = 0;
  const gaps: number[] = [], costs: number[] = [];
  const median = (list: number[], part = 0.5) => [...list].sort((a, b) => a - b)[Math.floor(list.length * part)] ?? 0;
  const measures = () => ({ image: median(gaps), image95: median(gaps, 0.95), rendu: median(costs), chargement: loading, ...renderer.stats() });
  Object.assign(window, { demo: { renderer, map, measures, state, sim: world.sim, units, view, events, go, newVehicle, run: true } });
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    gaps.push(now - last); costs.push(renderer.stats().ms);
    if (gaps.length > 240) { gaps.shift(); costs.shift(); }
    last = now;
    // Le pas de la simulation, pour montrer aussi l'interpolation.
    if (real) events.push(...world.sim.update(dt));
    else for (stock += dt; stock >= TICK_DT; stock -= TICK_DT) {
      state.time.now += TICK_DT; state.time.tick++;
      for (const o of [...state.traffic.vehicles, ...state.crowd.walkers, ...units]) { o.prevPos = { ...o.pos }; o.prevHeading = o.heading; }
      for (const v of state.traffic.vehicles) stepVehicle(v, state.traffic.vehicles, state.time.now, TICK_DT);
      for (const w of state.crowd.walkers) stepWalker(w, TICK_DT);
    }
    const frame: Frame = { state, map, alpha: real ? world.sim.alpha : stock / TICK_DT, realDt: dt, events: events.splice(0), view, settings };
    renderer.render(frame, dt);
    if (now - shown > 500) {
      shown = now;
      const m = measures();
      panel.textContent = `${map.width} × ${map.depth} cases, ${state.crowd.walkers.length} passants, ${state.traffic.vehicles.length} véhicules, ${units.length} unités
${m.calls} appels de dessin, ${Math.round(m.triangles / 1000)} k triangles, ${m.lights} lumières
image ${m.image.toFixed(1)} ms (95 % : ${m.image95.toFixed(1)}), rendu ${m.rendu.toFixed(1)} ms, définition ${m.scale.toFixed(2)}`;
      document.documentElement.dataset.ready = '1';
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
start().catch((error) => { console.error(error); document.querySelector('#mesures')!.textContent = String(error); });
