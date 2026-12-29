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


neuve(21); const off = map.buildings.find((x) => x.id === 'fonderies_casse_bureau'), seuil = Q.frontPoint(off, 0); pose(VEND.counterOf(S, map, 'casse')); joue(1.1);
const charge2 = (v) => { v.memo.butin = JSON.stringify([{ id: 'g1', kind: 'bijoux', value: 300 }]); v.trunk = { money: 0, materials: 7, items: [ECO.createItem ? ECO.createItem(JEU.createContext(S, 0.05), 'pistolet', 'commun') : null].filter(Boolean) }; };
let van = null; for (let dx = -20; dx <= 20 && !van; dx += 2) for (let dz = -20; dz <= 20 && !van; dz += 2) { const n = Math.hypot(dx, dz); if (n > 18 || n < 6) continue; van = TRAF.spawnVehicle(JEU.createContext(S, 0.05), { model: 'camion', pos: { x: seuil.x + dx, z: seuil.z + dz }, heading: 0, role: 'equipe', mode: 'gare' }); }
dit(!!van, 'une camionnette à lui sur le terrain'); charge2(van); const it = van.trunk.items.length, g0 = S.finance.goods.length, m0 = S.resources.materials, i0 = Object.keys(S.items).length; const u = moi(); { const [w] = [3]; pose({ x: van.pos.x + w, z: van.pos.z }); }
const r = fait({ type: 'sell_wreck', vehicleId: van.id }); dit(r === null && !cars().includes(van), 'vendue à la casse', r);
dit(S.finance.goods.length === g0 + 1 && S.resources.materials === m0 + 7 && Object.keys(S.items).length === i0 + it, 'butin gardé', `objets +${S.finance.goods.length - g0}, matériaux +${S.resources.materials - m0}, armes +${Object.keys(S.items).length - i0} sur ${it}`);
neuve(22); va(L); fait({ type: 'test_drive', dealerId: L, index: 1 }); const t = essai(), v = cars().find((x) => x.id === t.vehicleId); charge2(v); const g1 = S.finance.goods.length, m1 = S.resources.materials; const r2 = fait({ type: 'test_drive', dealerId: L, index: 1 });
dit(r2 === null && !cars().includes(v) && S.finance.goods.length === g1 + 1 && S.resources.materials === m1 + 7, 'essai rendu : butin gardé', r2);
oublie(file); console.log(fautes ? `${fautes} FAUTES` : 'TOUT PASSE');
