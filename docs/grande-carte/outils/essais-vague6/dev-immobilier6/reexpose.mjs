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


const L2 = 'auto_lilas', moule = () => { neuve(128); va(L2); const P = VEND.displayPlaces(S, map, L2), loin = { x: P[0].pos.x + Math.sin(P[0].heading) * 80, z: P[0].pos.z + Math.cos(P[0].heading) * 80 }; S.traffic.vehicles = []; S.traffic.gridVersion++; return { P, loin }; };
const reprise = (loin) => { pose(loin); S.estate.dealers[L2].changesAt = 0; const c = JEU.createContext(S, 0.05); VEND.stepStock(c); return S.estate.dealers[L2]; };
const garee = (at, heading = at.heading, model = 'voiture_a') => { S.estate.dealers[L2].forSale = []; const avant = structuredClone(S.rng); const v = TRAF.spawnVehicle(JEU.createContext(S, 0.05), { model, pos: { ...at.pos }, heading, role: 'equipe', mode: 'gare' }); S.rng = avant; if (!v) console.log('note  pose impossible'); return v; };
let { P, loin } = moule(); const r0 = JSON.stringify(S.rng ?? S.rngState ?? null), libre = structuredClone(reprise(loin)); const hasard = JSON.stringify(S.rng ?? S.rngState ?? null);
dit(r0 !== hasard, 'état du hasard lu (il bouge avec le tirage)'); dit(libre.forSale.length === 6, 'rien de garé : 6 voitures', libre.forSale.length);
for (const [nom, k, turn] of [['sur la place 0', 0, 0], ['sur la place 3', 3, 0], ['en travers sur la 2', 2, Math.PI / 2]]) { ({ P, loin } = moule()); const v = garee(P[k], P[k].heading + turn); const d = reprise(loin);
  const attendu = libre.forSale.filter((o) => d.forSale.some((x) => x.place === o.place)); dit(v && !d.forSale.some((o) => o.place === k) && JSON.stringify(attendu) === JSON.stringify(d.forSale), `garée ${nom} : place vide, les autres identiques`, d.forSale.map((o) => o.place).join(' '));
  dit(JSON.stringify(S.rng ?? S.rngState ?? null) === hasard, '  même hasard après'); if (k === 0) { S.traffic.vehicles = []; const e = reprise(loin); dit(e.forSale.length === 6, '  partie : la place se remplit au stock suivant', e.forSale.length); } }
// Retour d'essai, place prise entre-temps. `prises` : places vides où une voiture se gare ; `vides` : offres parties avant.
const retour = (nom, vides, prises, attendu) => { neuve(129); va(L2); const P2 = VEND.displayPlaces(S, map, L2); for (const i of [...vides].sort((x, y) => y - x)) VEND.removeOffer(S, L2, i);
  const off = () => S.estate.dealers[L2].forSale, k = off().findIndex((o) => o.place === 2), sous = off()[k].model, autres = off().filter((_, i) => i !== k).map((o) => [o.model, o.place]); pose(P2[2].pos); joue(0.1);
  const refus = fait({ type: 'test_drive', dealerId: L2, index: k }), t = S.estate.testDrive; if (refus) { dit(false, nom, refus); return; } const car = S.traffic.vehicles.find((x) => x.id === t.vehicleId); gare(car, LOIN); joue(0.5);
  const mises = prises.map((i) => TRAF.spawnVehicle(JEU.createContext(S, 0.05), { model: 'voiture_a', pos: { ...P2[i].pos }, heading: P2[i].heading, role: 'equipe', mode: 'gare' })); dit(mises.every(Boolean), `${nom} : voitures garées`);
  const f = P2[2], q = { x: f.pos.x + Math.sin(f.heading) * 7, z: f.pos.z + Math.cos(f.heading) * 7 }; gare(car, q); joue(0.1); const m0 = S.resources.money + S.finance.dirty, du = BIEN.testDamage(S), hz = JSON.stringify(S.rng), c = JEU.createContext(S, 0.05), rr = BIEN.applyShowroom(c, { type: 'test_drive', dealerId: L2, index: k });
  const place = off().find((o) => o.model === sous && !autres.some(([m, p]) => m === o.model && p === o.place))?.place, vues = VEND.displayCars(S, map), pris = vues.some((d) => S.traffic.vehicles.some((v) => Q.distance(v.pos, d.at.pos) < 2));
  dit(rr === null && !S.estate.testDrive && place === attendu && !pris && new Set(vues.map((d) => d.at.pos.x + ',' + d.at.pos.z)).size === vues.length, nom, rr ?? `place ${place ?? 'aucune, hors de vue'}, ${off().length} à vendre`);
  dit(autres.every(([m, p]) => off().some((o) => o.model === m && o.place === p)) && mises.every((v) => S.traffic.vehicles.includes(v)) && Math.round(m0 - S.resources.money - S.finance.dirty) === du && JSON.stringify(S.rng) === hz && moi().vehicleId === null, '  les autres, sa voiture, son argent et le hasard ne bougent pas'); joue(3); };
retour('place libre : la sienne', [], [], 2); retour('place prise, la 4 est vide', [4], [2], 4); retour('place prise, tout est plein', [], [2], undefined); retour('sa place et la vide sont prises', [4], [2, 4], undefined); retour('la plus proche des deux vides', [0, 3], [2], 3);
oublie(file); console.log(fautes ? `${fautes} FAUTES` : 'TOUT PASSE');
