import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('core/sim.ts')}; export * as TYPES from ${src('core/types.ts')}; export * as Q from ${src('core/query.ts')}; export * as LIEU from ${src('core/world/geometry.ts')};
 export * as NAPPE from ${src('core/world/sheet.ts')}; export * as BIEN from ${src('core/property/index.ts')}; export * as VEND from ${src('core/property/dealers.ts')}; export * as VILLE from ${src('core/city/index.ts')}; export { createSaveStore } from ${src('save/index.ts')};
 export * as ECO from ${src('core/economy/index.ts')}; export * as COMBAT from ${src('core/combat/index.ts')}; export * as CHOC from ${src('core/traffic/damage.ts')}; export * as TRAF from ${src('core/traffic/index.ts')}; export { buildTowers, quarterPlanOf } from ${src('core/world/quarters.ts')}; export { ESTATE } from ${src('data/index.ts')};` });
const { JEU, TYPES, Q, NAPPE, BIEN, VEND, VILLE, ECO, TRAF, ESTATE, VEHICLES, COMBAT, CHOC, MONDE: W } = V, map = W.getMap();
const mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
let fautes = 0; const dit = (ok, t, plus = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}${plus !== '' && plus !== null ? ` : ${plus}` : ''}`); };
let S, sim; const joue = (s) => { const all = []; for (let i = 0; i < Math.round(s * 20); i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
const pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const NEUVES = ['test_drive', 'take_display_car', 'sell_wreck'];
const branche = (await import('node:fs')).readFileSync(`${ROOT}src/core/sim.ts`, 'utf8').includes("'test_drive'");
let vus = [];
const fait = (c) => {
  if (NEUVES.includes(c.type) && !branche) { const ctx = JEU.createContext(S, 0.05), r = BIEN.applyShowroom(ctx, c); vus = ctx.events; return r; }
  sim.dispatch(c); vus = joue(0.05); return vus.find((e) => e.type === 'command_rejected')?.reason ?? null;
};
const a = (h) => { while (Math.floor(VILLE.clockOf(S.time.now).hour) !== h) S.time.now += 10; };
const range = () => { const k = S.player.weapons.indexOf(null); if (k < 0) console.log('note  aucun emplacement vide'); else sim.dispatch({ type: 'player_weapon', slot: k }); joue(0.1); };
const neuve = (graine) => {
  S = JEU.createNewGame(graine); sim = JEU.createSim(S); S.resources.money = 500000; S.unlocks.push('garage_planque'); S.phone.nextIncidentAt = Infinity;
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity; a(11); range();
};
const va = (id) => { pose(VEND.counterOf(S, map, id) ?? { x: 0, z: 0 }); joue(1.1); };
const cars = () => S.traffic.vehicles, essai = () => S.estate.testDrive, L = 'auto_lilas';
const gare = (v, p) => { Object.assign(v, { speed: 0, goal: null, input: { throttle: 0, steer: 0, brake: false } }); v.pos = { ...p }; v.prevPos = { ...p }; const u = moi(); if (u.vehicleId === v.id) u.pos = { ...p }; };
const LOIN = { ...map.hideout.vehicleSpawn.pos };


// Combien d'essais refusés faute de place : chaque voiture, plusieurs graines et heures, le joueur debout à des endroits ordinaires.
const compte = {}; const note = (k, r) => { (compte[k] ??= {})[r ?? 'ok'] = (compte[k][r ?? 'ok'] ?? 0) + 1; };
const SA = 'corniche_salon_auto', tw = map.towers.find((x) => x.id === SA);
for (const g of [101, 102, 103, 104, 105]) for (const h of [11, 14, 17]) for (const id of ['auto_lilas', 'salon']) {
  neuve(g); a(h); if (id === 'salon') { pose(tw.door); joue(1.1); S.homes.sheet = { towerId: SA, floor: 0, revision: 0 }; pose(VEND.displayPlaces(S, map, id)[0].pos); joue(8); } else { va(id); joue(8); }
  const n = S.estate.dealers[id].forSale.length;
  for (let k = 0; k < n; k++) for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
    const c = JSON.parse(JSON.stringify({ x: S.mission.units, v: S.traffic.vehicles, e: S.estate, sh: S.homes.sheet ?? null })), p = VEND.displayPlaces(S, map, id)[VEND.placeOf(S, id, k)].pos;
    pose({ ...p, x: p.x + dx, z: p.z + dz }); const ctx = JEU.createContext(S, 0.05), r = BIEN.applyShowroom(ctx, { type: 'test_drive', dealerId: id, index: k }); note(id, r);
    if (!r) { const car = S.traffic.vehicles.find((x) => x.id === S.estate.testDrive.vehicleId), autres = VEND.displayCars(S, map).filter((d) => d.at.pos.level === undefined); if (id === 'auto_lilas' && Q.distance(car.pos, p) > 0.5) note('Lilas, pas à sa place', 'oui'); if (autres.some((d) => Q.distance(d.at.pos, car.pos) < 2)) note('sur une autre', id); }
    S.mission.units = c.x; S.traffic.vehicles = c.v; S.traffic.gridVersion++; S.estate = c.e; if (c.sh) S.homes.sheet = c.sh; else delete S.homes.sheet;
  }
}
// Une voiture du joueur garée devant.
neuve(110); va('auto_lilas'); for (const recul of [0, 3, 5, 6, 8]) for (let k = 0; k < 6; k++) { const at = VEND.displayPlaces(S, map, 'auto_lilas')[k], q = { x: at.pos.x + Math.sin(at.heading) * recul, z: at.pos.z + Math.cos(at.heading) * recul };
  const c = JSON.parse(JSON.stringify({ x: S.mission.units, v: S.traffic.vehicles, e: S.estate })); const w = TRAF.spawnVehicle(JEU.createContext(S, 0.05), { model: 'voiture_b', pos: { x: q.x, z: q.z }, heading: at.heading + Math.PI / 2, role: 'equipe', mode: 'gare' }); pose(at.pos);
  if (!w) note(`voiture en travers à ${recul} m`, 'pose impossible'); else note(`voiture en travers à ${recul} m`, BIEN.applyShowroom(JEU.createContext(S, 0.05), { type: 'test_drive', dealerId: 'auto_lilas', index: k }));
  S.mission.units = c.x; S.traffic.vehicles = c.v; S.traffic.gridVersion++; S.estate = c.e; }
console.log(JSON.stringify(compte, null, 1)); oublie(file);
