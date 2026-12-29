// Vol non vu, vol vu par un voisin, corps au 3e, secours qui montent. node vol.mjs
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')};
 export * as CRIME from ${src('crime/index.ts')}; export * as TR from ${src('crime/traces.ts')}; export * as COM from ${src('crime/common.ts')}; export * as NPC from ${src('npc/index.ts')}; export * as NAIT from ${src('world/spawn.ts')}; export * as BIENS from ${src('property/index.ts')}; export * as STOCK from ${src('property/dealers.ts')};` });
const { JEU, TYPES, Q, CRIME, COM, TR, NPC, NAIT, BIENS, STOCK, MONDE: W } = V, map = W.getMap(), T = 'corniche_bloc_immeuble_1', tower = map.towers.find((t) => t.id === T);
let fautes = 0;
const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
const recense = W.flatsOf(map).every((h) => NPC.residentsOf(h.id).every((r) => NPC.personOf(JEU.createNewGame(1), r.id)));
console.log('habitants des appartements au recensement :', recense);
function neuf(seed, hour = 12) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S);
  const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1);
  S.phone.nextIncidentAt = Infinity;
  while (Math.floor(((S.time.now / 1200) * 24) % 24) !== hour && S.time.now < 1e5) S.time.now += 10;
  const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
  const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  const emet = (...ev) => { const ctx = JEU.createContext(S, 0.05); for (const e of ev) ctx.emit(e); CRIME.stepCrime(ctx); return ctx.events; };
  // Loin du joueur : seuls l'horloge et l'enquête avancent.
  const attend = (s) => { for (let i = 0; i < s * 20; i++) { S.time.tick++; S.time.now += 0.05; if (S.time.tick % 10 === 0) CRIME.stepCrime(JEU.createContext(S, 0.05)); } };
  const vole = (home, way = 'force') => {
    pose(moi(), home.doorOutside); S.player.masked = true;
    emet({ type: 'home_entered', homeId: home.id, way, unitId: moi().id });
    const m = W.marksOf(S, home.id); if (way !== 'cle') { m.porte = way === 'force' ? 'forcee' : 'ouverte'; m.porteA = S.time.now; }
    emet({ type: 'home_left', homeId: home.id, taken: 200 });
    delete S.homes.sheet;
    return S.crime.cases.find((c) => c.homeId === home.id);
  };
  return { S, sim, joue, attend, moi, pose, emet, vole };
}
const montre = (c, S) => { for (const s of c.steps) console.log(`       ${Math.round(s.at - c.at)} s  ${s.what} : ${s.text}`); };
const porte = (n, d) => ({ ...W.sheetLayout(tower, n).flats.find((f) => f.id === `${T}/${n}/${d}`).home.doorOutside });
const flat = W.homeDef(`${T}/3/a`), etage = 13;
const loin = map.hideout.vehicleSpawn.pos;

console.log('\n8. Le vendeur, pendant un essai de voiture');
for (const [nom, seed, how, foule] of [['choc contre un mur', 31, 'mur', false], ['choc contre un mur, devant des passants', 32, 'mur', true], ['voiture qui explose', 33, 'feu', false], ['blessé par le choc', 34, 'blesse', false], ['blessé, puis mort', 35, 'meurt', true],
  ['frappé avant', 36, 'frappe', false], ['visé avant, puis choc', 37, 'vise', false], ['tiré dessus au même instant', 38, 'tir', false], ['renversé à pied par le joueur', 39, 'renverse', false]]) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), ev = [];
  const joue = (s) => { for (let i = 0; i < s * 20 && (i === 0 || S.mission); i++) { const x = sim.update(0.05 + 1e-9); if (process.env.T && x.some((e) => e.type === 'heat_changed' && e.delta > 0)) console.log('       t', S.time.now.toFixed(1), x.map((e) => e.type).join(' '), JSON.stringify(S.crime.calls.map((c) => [c.kind, c.status, c.unitIds])), 'arme', moi()?.weapon.id, 'voiture', moi()?.vehicleId, JSON.stringify(S.mission.units.filter((u) => u.faction === 'police').map((u) => [u.id, u.ai?.role]))); ev.push(...x); }; };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity;
  const v = map.venues.find((o) => o.dealerId === 'auto_lilas'); for (let i = 0; i < 2000 && !W.isVenueOpen(S, v.id); i++) S.time.now += 5; S.time.now += 60;
  { const p = STOCK.counterOf(S, map, 'auto_lilas'), u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; } joue(3);
  sim.dispatch({ type: 'test_drive', dealerId: 'auto_lilas', index: BIENS.displayCars(S, map).find((d) => d.dealerId === 'auto_lilas')?.index ?? 0 }); joue(1);
  const test = S.estate.testDrive, car = S.traffic.vehicles.find((o) => o.id === test?.vehicleId), vend = S.mission.units.find((u) => u.id === test?.sellerId);
  if (!vend) { dit(false, `${nom} : l'essai n'a pas commencé ${ev.filter((e) => e.type === 'command_rejected').map((e) => e.reason)}`); continue; }
  moi().stats.maxHp = 1e5; moi().hp = 1e5; ev.length = 0; S.crime.cases = []; const chaleur = S.police.heat;
  // Personne autour, ou un vrai passant à dix mètres.
  if (!foule) S.crowd.walkers = [];
  const mur = () => { const h = [...Array(32).keys()].map((i) => i * Math.PI / 16).find((a) => { const at = (d) => Q.toCell({ x: car.pos.x + Math.sin(a) * d, z: car.pos.z + Math.cos(a) * d }); return [3, 4, 5].every((d) => W.isWalkable(S, map, at(d))) && [7, 8, 9, 10, 11, 12].some((d) => !W.isWalkable(S, map, at(d))); }) ?? car.heading; car.heading = h; car.speed = 26; };
  if (how !== 'blesse' && how !== 'meurt') vend.hp = 1;
  const S0 = S, ours = moi();
  // Une arme en main dans la rue fait appeler les passants : ce n'est pas ce qu'on regarde ici. Dernier cas : armé devant les agents du constat.
  if (how !== 'arme') ours.weapon.id = 'poings';
  if (foule) { const u = NAIT.spawnEnemy(JEU.createContext(S, 0.05), S.mission, 'habitant', 'habitant', { x: car.pos.x + 5, z: car.pos.z }, null, car.pos); u.pos = { x: car.pos.x + 3, z: car.pos.z + 2 }; u.prevPos = { ...u.pos }; }
  const direct = (...list) => { const ctx = JEU.createContext(S0, 0.05); for (const e of list) ctx.emit(e); CRIME.stepCrime(ctx); ev.push(...ctx.events); };
  const tombe = (type, mort) => { vend.life = mort ? 'mort' : 'a_terre'; vend.hp = 0; if (!mort) { vend.downTimeLeft = 60; } return { type, unitId: vend.id, faction: 'civil', killerId: null, killerFaction: null, pos: { ...vend.pos } }; };
  if (how === 'mur') { for (let i = 0; i < 8 && vend.life === 'actif'; i++) { mur(); joue(1.5); } }
  if (how === 'feu') { car.hp = 0; car.burnLeft = 0.01; joue(0.2); }
  if (how === 'blesse') { direct(tombe('unit_down', false)); }
  if (how === 'meurt') { direct(tombe('unit_down', false)); direct(tombe('unit_died', true)); }
  const parNous = { killerId: ours.id, killerFaction: 'equipe' };
  if (how === 'frappe') { ours.vehicleId = null; direct({ type: 'unit_hit', unitId: vend.id, faction: 'civil', attackerId: ours.id, pos: { ...vend.pos }, part: 'torse', damage: 9, hpLeft: 0 }, { ...tombe('unit_died', true), ...parNous }); }
  if (how === 'vise') { vend.memo.menace = 'arme'; direct(tombe('unit_died', true)); }
  if (how === 'tir') direct({ type: 'shot', shooterId: ours.id, faction: 'equipe', targetId: vend.id, from: { ...ours.pos }, aim: { ...vend.pos }, impacts: [], noise: 1, weaponId: 'pistolet' }, tombe('unit_died', true));
  if (how === 'renverse') { delete vend.memo.essai; vend.vehicleId = null; direct({ type: 'unit_run_over', unitId: vend.id, vehicleId: car.id, driverId: ours.id, pos: { ...vend.pos }, speed: 12 }, { ...tombe('unit_died', true), ...parNous }); }
  const crime = S.crime.cases.map((c) => c.kind);
  if (['frappe', 'vise', 'tir', 'renverse'].includes(how)) { dit(crime.length === 1 && crime[0] === 'meurtre' && S.crime.cases[0].byPlayer === (how === 'frappe' || how === 'renverse'), `${nom} : reste un crime, comme avant`); continue; }
  const appels = () => ev.filter((e) => e.type === 'emergency_called').map((e) => e.kind);
  joue(0.6); const etat = vend.life; dit(etat !== 'actif', `${nom} : le vendeur est ${etat}, ${ev.some((e) => e.type === 'vehicle_crashed') ? 'vrai choc' : how}`);
  let ruban = false, haut = 0, corps = 0; for (let i = 0; i < 320 && S.mission; i++) { joue(1); for (const c of S.crime.calls) ruban ||= CRIME.isTaped(S, c); haut = Math.max(haut, S.police.heat); corps = Math.max(corps, S.npc.bodies.length); }
  { const i = ev.findIndex((e) => e.type === 'heat_changed' && e.delta > 0); if (i >= 0) for (const e of ev.slice(Math.max(0, i - 25), i + 8)) console.log('       ~', JSON.stringify(e).slice(0, 170)); }
  for (const e of ev) if ((e.type === 'heat_changed' && e.delta > 0) || ['case_opened','unit_down','unit_died','witness_reported','crowd_reported','unit_run_over','vehicle_hit','vehicle_exploded','shot'].includes(e.type)) console.log('        >', JSON.stringify(e).slice(0, 210));
  for (const c of S.crime.cases) console.log(c.kind, c.byPlayer, c.victim, c.steps.map((x) => x.text));
  const pages = S.city.news.filter((n) => n.body.includes("essai d'une voiture")), genre = appels();
  dit(!S.crime.cases.length && !S.crime.archive.length && !ev.some((e) => e.type === 'case_opened'), '  aucun dossier');
  dit(genre.filter((k) => k === 'ambulance').length === 1 && genre.filter((k) => k === 'police').length === 1 && !genre.some((k) => k === 'inspecteur' || k === 'technique') && !ruban, `  secours et constat : ${genre.join(', ')}, sans ruban`);
  dit(haut <= chaleur && S.police.level === 0, `  aucune recherche (${haut.toFixed(1)})`);
  dit(!S.npc.bodies.length && !S.mission?.units.some((u) => u.id === vend.id && u.life !== 'parti') && !Object.keys(S.crime.memo).some((k) => k.startsWith('accident')), `  emmené, rien ne reste (corps vus : ${corps})`);
  dit(pages.length === 1 && pages[0].body.includes('Des passants') === foule && !pages[0].body.includes(S.player.man.name), `  journal : ${pages.map((n) => n.title + ' / ' + n.body).join(' || ')}`);
}

oublie(file); console.log(fautes ? `\n${fautes} FAUTES` : '\nTOUT PASSE'); process.exit(fautes ? 1 : 0);
