// node tools/saves/make-v7.mjs <racine> [dossier] : refait les parties `v7-essai-*`, jouées dans le quartier d'essai de la vague 2.
// Ce quartier n'existe plus : <racine> est une copie du projet au commit 7657034 (`git archive 7657034 | tar x -C <racine>`), avec un lien vers
// `node_modules`. Les situations sont jouées par les vraies commandes ; seules les positions de départ et ce qui est noté « à la main » sont écrits.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as openServer } from 'vite';
// Sans surveillance des fichiers : voir `tools/check-save.mjs`.
const createServer = async (options) => { const server = await openServer(options); await server.watcher.close(); return server; };

const ROOT = process.argv[2], OUT = process.argv[3] ?? fileURLToPath(new URL('.', import.meta.url));
if (!ROOT) throw new Error('Racine du commit 7657034 absente');
const vite = await createServer({ root: ROOT, configFile: false, cacheDir: `${ROOT}/.vite-v7`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const L = (p) => vite.ssrLoadModule(p);
const { createNewGame, createSim, createContext } = await L('/src/core/sim.ts'), { TICK_DT } = await L('/src/core/types.ts'), q = await L('/src/core/query.ts');
const { spawnVehicle } = await L('/src/core/traffic/index.ts'), crime = await L('/src/core/crime/index.ts'), npc = await L('/src/core/npc/index.ts'), w = await L('/src/core/world/index.ts');
const { encode } = await L('/src/save/migrations.ts');

const run = (sim, seconds) => { for (let i = 0; i < seconds / TICK_DT; i++) sim.update(TICK_DT + 1e-9); };
const send = (sim, ...c) => { for (const x of c) sim.dispatch(x); const no = sim.update(0).filter((e) => e.type === 'command_rejected').map((e) => `${e.command.type} ${e.reason}`); if (no.length) console.log('   refusé', no.join()); return no; };
const me = (s) => s.mission.units.find((u) => u.manId === -1), team = (s) => s.mission.units.filter((u) => u.faction === 'equipe');
const near = (map, p, r = 0) => { for (; r < 20; r++) for (let a = 0; a < 6.28; a += 0.3) { const n = { x: Math.floor(p.x + Math.cos(a) * r) + 0.5, z: Math.floor(p.z + Math.sin(a) * r) + 0.5 }; if (q.cellAt(map, n.x, n.z) === 'libre') return n; } throw new Error('nulle part'); };
const put = (map, u, p) => { u.pos = near(map, p); u.prevPos = { ...u.pos }; u.path = []; u.order = null; };
function city(seed, men, at) {
  const s = createNewGame(seed), sim = createSim(s); s.resources.money = 8450; s.finance.dirty = 3120; s.player.cash = 410; s.stats.cambriolages = 4;
  run(sim, 5); send(sim, { type: 'enter_city', streetId: sim.map.hideout.streetId, followerIds: s.men.slice(0, men).map((m) => m.id) }); run(sim, 1);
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
/** Tout ce qui peut s'accrocher à un bâtiment, une rue ou une voiture de ce quartier, noté à la main. */
function attach(s, map) {
  const u = me(s), id = () => s.nextId++, now = s.time.now, house = map.buildings.find((b) => b.id === 'essai_maison_4') ?? map.buildings.find((b) => b.id.startsWith('essai_maison')), at = map.entrances.find((e) => e.buildingId === house.id).pos, ctx = createContext(s, 0);
  s.nav.places.push(house.id, 'essai_tour_2'); if (!s.nav.districts.includes('essai')) s.nav.districts.push('essai');
  s.nav.markers.push({ id: id(), pos: { ...at }, icon: 'maison', note: 'Chez lui' }); s.nav.target = { type: 'batiment', buildingId: house.id, entranceId: house.id };
  const who = npc.personOf(s, npc.everyone(s)[37]);
  crime.openCase(ctx, { kind: 'meurtre', pos: { ...at }, buildingId: house.id, victim: { name: who.name, personId: who.id }, bodyId: null, byPlayer: true, manIds: [-1], seen: true, heatPaid: true });
  s.npc.bodies.push({ id: id(), unitId: null, name: who.name, model: who.model, pos: { x: house.rect.cx + house.rect.w / 2, z: house.rect.cz + house.rect.d / 2 }, homeId: null, vehicleId: null, byPlayer: true, diedAt: now });
  for (const kind of ['sang', 'porte']) s.crime.traces.push({ id: id(), kind, pos: { ...at }, heading: 1, buildingId: house.id, outside: kind === 'sang', at: now, strength: 0.8, fixedAt: null, caseId: null });
  s.people.rumors.push({ id: id(), kind: 'meurtre', at: now, districtId: 'essai', streetId: null, aboutPlayer: true, personId: who.id, caseId: null, truth: 0.8, heard: 3, nextAt: now + 30, effect: 'police' });
  const man = s.phone.contacts[0], say = { key: 'message/homme/avance', variant: 0, params: { nom: 'Lui', rue: 'rue Courbe' } };
  (s.phone.messages[man.id] ??= []).push({ id: id(), at: now, from: 'lui', text: say, attachment: { type: 'lieu', target: { type: 'batiment', buildingId: house.id, entranceId: house.id }, streetId: null }, replies: [], repliesUntil: null, read: false, compromising: false, incidentId: null });
  s.phone.photos.push({ id: id(), at: now, subject: { type: 'voiture', model: 'voiture_b', tint: 1, objectId: null }, pos: { ...at }, streetId: null, fromContactId: null, compromising: false });
  s.mission.containers.push({ id: id(), kind: 'caisse', cell: q.toCell(near(map, { x: u.pos.x + 3, z: u.pos.z })), unitId: null, opened: false, openTime: 2, progress: 0 });
  s.mission.loot.money += 230; const tree = map.objects.find((o) => o.id.startsWith('essai_')); s.traffic.takenObjects.push(tree.id); (s.traffic.knocked ??= []).push({ id: tree.id, at: { x: tree.rect.cx + 0.5, z: tree.rect.cz + 0.5 }, dir: 1, speed: 4, time: now });
}
const chase = (s, sim, seconds) => { s.police.heat = 78; s.police.level = 3; for (let i = 0; i < seconds; i++) { const u = me(s); u.hp = u.stats.maxHp; if (s.player.status.kind !== 'libre') break; s.police.heat = Math.max(s.police.heat, 78); run(sim, 1); } };
const done = (name, s) => {
  s.phase === 'mission' || console.log('   attention, phase', s.phase); const raw = encode(s), u = s.mission && me(s);
  writeFileSync(`${OUT}/v7-essai-${name}.json`, raw);
  console.log(name, Math.round(raw.length / 1024) + ' Ko', JSON.stringify(u?.pos), `véhicule ${u?.vehicleId}`, `${s.mission?.units.filter((x) => x.faction === 'police').length} policiers`, s.traffic.vehicles.filter((v) => v.role !== 'ambiant').map((v) => `${v.role}:${v.lane ? 'voie' : 'libre'}:${v.pos.level ?? 0}`).join(' '), (raw.match(/essai[a-z0-9_]*/g) ?? []).length + ' mentions');
};
{ const [s, sim] = city(701, 2, [76, -84]); attach(s, sim.map); run(sim, 1); done('rue', s); }
{ const [s, sim] = city(702, 1, [142, -230]); const v = drive(s, sim, 'voiture_b', [142 + 2.5, -350], Math.PI, 2); send(sim, { type: 'drive', vehicleId: v.id, input: { throttle: 0.4, steer: 0, brake: false } }); chase(s, sim, 2); done('pont', s); }
{ const [s, sim] = city(703, 1), t = sim.map.towers.find((x) => x.id === 'essai_tour_2'), at = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; }; team(s).forEach((u) => at(u, t.door)); send(sim, { type: 'take_floor', towerId: t.id, floor: 0, by: 'porte' });
  for (let f = 0; f < 3; f++) { at(me(s), w.sheetOf(s, sim.map).plan.stairs.at); send(sim, { type: 'take_floor', towerId: t.id, floor: f + 1, by: 'escalier' }); } run(sim, 1); done('etage', s); }
{ const [s, sim] = city(704, 1, [30, -112]); chase(s, sim, 45); done('poursuite', s); }
{ const [s, sim] = city(705, 2, [66, -80]); attach(s, sim.map); const v = drive(s, sim, 'voiture_b', [72, -78], 2.6); chase(s, sim, 14); send(sim, { type: 'drive', vehicleId: v.id, input: { throttle: 0, steer: 0, brake: false } }, { type: 'order', unitIds: [me(s).id], order: { type: 'conduire', to: { x: 170, z: -100 } } }); chase(s, sim, 3); done('volant', s); }
{ const [s, sim] = city(706, 1); const h = sim.map.homes.filter((x) => x.kind === 'logement' && x.id.startsWith('d_'))[0] ?? sim.map.homes[0]; s.player.supplies.push('pied_de_biche', 'crochets'); team(s).forEach((u, i) => put(sim.map, u, { x: h.doorOutside.x + i, z: h.doorOutside.z })); me(s).pos = { ...h.doorOutside }; run(sim, 0.1); send(sim, { type: 'enter_home', homeId: h.id, way: 'force' }); for (let i = 0; i < 60 && !s.homes.active?.enteredBy; i++) run(sim, 1);
  const spot = w.interiorOf(sim.map, h.id).spots[0].pos, inn = h.interior; me(s).pos = near({ ...sim.map, cells: sim.map.cells }, h.doorOutside); for (let z = inn.cz; z < inn.cz + inn.d; z++) for (let x = inn.cx; x < inn.cx + inn.w; x++) if (w.isWalkable(s, sim.map, { cx: x, cz: z }) && Math.hypot(x - spot.x, z - spot.z) < 3) me(s).pos = { x: x + 0.5, z: z + 0.5 };
  me(s).prevPos = { ...me(s).pos }; run(sim, 0.2); console.log('  ', h.id, s.homes.active?.enteredBy); done('cambriolage', s); }
{ const s = createNewGame(707), sim = createSim(s); s.resources.money = 9000; s.finance.dirty = 1500; run(sim, 5); s.nav.places.push('essai_maison_4'); s.nav.districts.push('essai'); s.nav.target = { type: 'batiment', buildingId: 'essai_maison_4', entranceId: null }; run(sim, 30); done('planque', s); }
await vite.close(); process.exit(0);
