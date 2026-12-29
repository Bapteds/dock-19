// node tools/saves/make-vague5.mjs <racine> [dossier] : refait les parties `v7-vague5-*`, jouées dans la ville de la vague 5, avant les gangs, les rues et les maisons des quartiers neufs.
// <racine> est une copie du projet au commit 1b274ff (`git archive 1b274ff | tar x -C <racine>`), avec un lien vers `node_modules`.
// Les gens y sont là où la vague 6 pose les trois rues des Terrasses et leurs guetteurs. Positions de départ et argent écrits, le reste par les commandes.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as openServer } from 'vite';
// Sans surveillance des fichiers : voir `tools/check-save.mjs`.
const createServer = async (options) => { const server = await openServer(options); await server.watcher.close(); return server; };

const ROOT = process.argv[2], OUT = process.argv[3] ?? fileURLToPath(new URL('.', import.meta.url));
if (!ROOT) throw new Error('Racine du commit 1b274ff absente');
const vite = await createServer({ root: ROOT, configFile: false, cacheDir: `${ROOT}/.vite-v7`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const L = (p) => vite.ssrLoadModule(p);
const { createNewGame, createSim, createContext, checkCommand } = await L('/src/core/sim.ts'), { TICK_DT } = await L('/src/core/types.ts'), q = await L('/src/core/query.ts');
const { spawnVehicle } = await L('/src/core/traffic/index.ts'), crime = await L('/src/core/crime/index.ts'), npc = await L('/src/core/npc/index.ts'), w = await L('/src/core/world/index.ts');
const { encode } = await L('/src/save/migrations.ts');

const run = (sim, seconds) => { for (let i = 0; i < seconds / TICK_DT; i++) sim.update(TICK_DT + 1e-9); };
const send = (sim, ...c) => { for (const x of c) sim.dispatch(x); const no = sim.update(0).filter((e) => e.type === 'command_rejected').map((e) => `${e.command.type} ${e.reason}`); if (no.length) console.log('   refusé', no.join()); return no; };
const me = (s) => s.mission.units.find((u) => u.manId === -1), team = (s) => s.mission.units.filter((u) => u.faction === 'equipe');
const near = (map, p, r = 0) => { for (; r < 20; r++) for (let a = 0; a < 6.28; a += 0.3) { const n = { x: Math.floor(p.x + Math.cos(a) * r) + 0.5, z: Math.floor(p.z + Math.sin(a) * r) + 0.5 }; if (q.cellAt(map, n.x, n.z) === 'libre') return n; } throw new Error('nulle part'); };
const put = (map, u, p) => { u.pos = near(map, p); u.prevPos = { ...u.pos }; u.path = []; u.order = null; };
function city(seed, men, at, before) {
  const s = createNewGame(seed), sim = createSim(s); s.resources.money = 8450; s.finance.dirty = 3120; s.player.cash = 410; s.stats.cambriolages = 4;
  run(sim, 5); before?.(s, sim); send(sim, { type: 'enter_city', streetId: sim.map.hideout.streetId, followerIds: s.men.slice(0, men).map((m) => m.id) }); run(sim, 1);
  if (at) { team(s).forEach((u, i) => put(sim.map, u, { x: at[0] + i, z: at[1] })); run(sim, 6); }
  return [s, sim];
}
/** Au volant : la voiture apparaît là, l'équipe monte. */
function drive(s, sim, model, at, heading, level) {
  const crew = team(s), pos = { x: at[0], z: at[1], ...(level ? { level } : {}) };
  for (const u of crew) { u.order = null; u.path = []; }
  const v = spawnVehicle(createContext(s, 0), { model, pos, heading, role: 'equipe', mode: 'conduit', crew });
  if (!v) throw new Error(`${model} : place prise`);
  v.stolen = true; if (level) { v.pos.level = level; for (const u of crew) u.pos.level = level; } v.prevPos = { ...v.pos };
  return v;
}
/** Une vraie vie derrière lui : des biens, une voiture achetée, de l'argent qui se blanchit, des repères et des dossiers. */
function live(s, sim) {
  const { map } = sim, id = () => s.nextId++, now = s.time.now, house = map.buildings.find((b) => b.id === 'terrasses_bloc_maison_11'), at = q.frontPoint(house, 1.5), ctx = createContext(s, 0);
  s.resources.money = 9e5; if (!s.unlocks.includes('garage_planque')) s.unlocks.push('garage_planque');
  s.unlocks.push(...['immobilier', 'concessionnaire'].filter((x) => !s.unlocks.includes(x))); run(sim, 2);
  // Sur place, comme un vrai achat, puis il revient. Depuis la planque, on ne peut rien acheter : noté à la main.
  const lots = map.properties.slice(0, 2), first = lots[0].id, me0 = s.mission && me(s), back = me0 && { ...me0.pos }, shop = map.services.find((x) => x.kind === 'concessionnaire');
  const buy = (at1, c) => { if (!me0) return; me0.pos = { ...at1 }; const no = checkCommand(s, c); if (no) console.log('   ', c.type, no); else send(sim, c); me0.pos = { ...back }; me0.prevPos = { ...back }; };
  for (const lot of lots) { buy(lot.door, { type: 'buy_property', propertyId: lot.id }); if (!me0) Object.assign(s.estate.list[lot.id], { tenure: 'achete', since: now, paid: 9000 }); }
  buy(shop.pos, { type: 'buy_car', index: 0, place: 'planque' });
  s.finance.launder[first] = { daily: 120, done: 40 }; s.resources.money = 23450;
  s.nav.places.push(...['terrasses_bloc_maison_11', 'corniche_bloc_hotel_1', 'zone_bloc_commerce_1', 'fonderies_capitainerie'].filter((x) => map.buildings.some((b) => b.id === x) && !s.nav.places.includes(x)));
  s.nav.markers.push({ id: id(), pos: { ...at }, icon: 'maison', note: 'Chez lui' }); s.nav.target = { type: 'batiment', buildingId: house.id, entranceId: null };
  const who = npc.personOf(s, npc.everyone(s)[37]);
  crime.openCase(ctx, { kind: 'meurtre', pos: { ...at }, buildingId: house.id, victim: { name: who.name, personId: who.id }, bodyId: null, byPlayer: true, manIds: [-1], seen: true, heatPaid: true });
  s.npc.bodies.push({ id: id(), unitId: null, name: who.name, model: who.model, pos: { x: 236.5, z: -262.5 }, homeId: null, vehicleId: null, byPlayer: true, diedAt: now });
  s.crime.traces.push({ id: id(), kind: 'sang', pos: { ...at }, heading: 1, buildingId: house.id, outside: true, at: now, strength: 0.8, fixedAt: null, caseId: null });
  const man = s.phone.contacts[0];
  (s.phone.messages[man.id] ??= []).push({ id: id(), at: now, from: 'lui', text: { key: 'message/homme/avance', variant: 0, params: { nom: 'Lui', rue: 'rue Courbe' } }, attachment: { type: 'lieu', target: { type: 'batiment', buildingId: house.id, entranceId: null }, streetId: null }, replies: [], repliesUntil: null, read: false, compromising: false, incidentId: null });
  if (!s.mission) return;
  const u = me(s); s.mission.containers.push({ id: id(), kind: 'caisse', cell: q.toCell(near(map, { x: u.pos.x + 3, z: u.pos.z })), unitId: null, opened: false, openTime: 2, progress: 0 }); s.mission.loot.money += 230;
  const tree = map.objects.find((o) => o.id === 'terrasses_arbre_40'); s.traffic.takenObjects.push(tree.id);
}
const chase = (s, sim, seconds) => { s.police.heat = 78; s.police.level = 3; for (let i = 0; i < seconds; i++) { const u = me(s); u.hp = u.stats.maxHp; if (s.player.status.kind !== 'libre') break; s.police.heat = Math.max(s.police.heat, 78); run(sim, 1); } };
const done = (name, s) => {
  const raw = encode(s), u = s.mission && me(s); writeFileSync(`${OUT}/v7-vague5-${name}.json`, raw);
  console.log(name, Math.round(raw.length / 1024) + ' Ko', JSON.stringify(u?.pos), `véhicule ${u?.vehicleId}, ${s.garage.length} au garage, ${s.traffic.vehicles.length} dehors, ${s.mission?.units.length} gens`);
};
/** Première rue prise et récompense reçue, à la planque : dans la vague 6, ce jalon ouvre les Terrasses. Dans « guerre », la récompense attend encore. */
function firstStreet(s, sim) {
  Object.assign(s.streets.rue_gare, { owner: 'joueur' }); s.stats.rues_prises = 1; run(sim, 2); send(sim, { type: 'claim_milestone', milestoneId: 'premiere_rue' }); console.log('    jalon', s.milestones.premiere_rue.status);
}
{ const [s, sim] = city(901, 2, [128.7, -138.7]); live(s, sim); run(sim, 1); done('neuve', s); }
{ const [s, sim] = city(902, 2, [297.3, -214], firstStreet); live(s, sim); drive(s, sim, 'voiture_b', [276.4, -94.6], 0.4); run(sim, 1); done('volant', s); }
{ const s = createNewGame(903), sim = createSim(s); run(sim, 5); live(s, sim); firstStreet(s, sim); run(sim, 2); done('planque', s); }
{ const [s, sim] = city(904, 1), id = 'zone_bloc_commerce_1', t = sim.map.towers.find((x) => x.id === id); live(s, sim); for (let i = 0; i < 4000 && !w.isVenueOpen(s, id); i++) s.time.now += 5; for (const u of team(s)) { u.pos = { ...t.door }; u.prevPos = { ...t.door }; u.path = []; u.order = null; } send(sim, { type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); run(sim, 3); console.log('   ', s.homes.sheet?.towerId); done('lieu', s); }
{ const [s, sim] = city(905, 1, [276.4, -94.6]); live(s, sim); Object.assign(s.streets.rue_gare, { owner: 'joueur' }); s.stats.rues_prises = 1; s.city.nextEventAt = 1e9; s.city.nextClashAt = s.time.now; for (let i = 0; i < 40 && !s.city.clash; i++) { s.city.nextClashAt = Math.min(s.city.nextClashAt, s.time.now); run(sim, 1); } s.city.nextEventAt = s.time.now + 60; console.log('   ', JSON.stringify(s.city.clash)); done('guerre', s); }
await vite.close(); process.exit(0);
