import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), ID = 'corniche_bloc_immeuble_1';
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as NPC from ${src('npc/index.ts')};
 export * as RES from ${src('npc/residents.ts')}; export * as NAIT from ${src('world/spawn.ts')}; export * as TR from ${src('world/home/trips.ts')}; export { folkOf, flatsAt } from ${src('npc/tower/names.ts')}; export { clockOf } from ${src('city/index.ts')};` }); oublie(file);
const { JEU, TYPES, LIEU, NAPPE, NPC, RES, NAIT, TR, MONDE: W } = V, map = W.getMap(), tower = map.towers.find((t) => t.id === ID);
let fautes = 0; const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
function partie(S, neuf = true) {
  const sim = JEU.createSim(S), all = [], doubles = new Set();
  const compte = () => { const ids = [...S.mission?.units.filter((u) => u.life === 'actif').map((u) => S.npc.minds[u.id]?.residentId ?? u.memo.habitant) ?? [], ...(S.homes.trips ?? []).map((t) => t.unit.memo.habitant), ...S.crowd.walkers.map((w) => w.personId)].filter(Boolean); ids.forEach((x, i) => { if (ids.indexOf(x) !== i) doubles.add(x); }); };
  const joue = (sec) => { const ev = []; for (let i = 0; i < Math.round(sec * 20); i++) { const e = sim.update(0.05 + 1e-9); ev.push(...e.map((x) => ({ ...x, t: S.time.now }))); compte(); } all.push(...ev); return ev; };
  const envoie = (c) => { sim.dispatch(c); return joue(0.05).find((x) => x.type === 'command_rejected')?.reason ?? null; };
  const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  if (neuf) { envoie({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); S.phone.nextIncidentAt = Infinity; }
  const plan = () => NAPPE.sheetOf(S, map).plan;
  const va = (floor, by) => { pose(S.homes.sheet ? W.passageOf(tower, plan(), by) : tower.door); if (!S.homes.sheet) S.homes.towers = { [ID]: { openUntil: S.time.now + 9 } }; return envoie({ type: 'take_floor', towerId: ID, floor, by }); };
  return { S, joue, envoie, moi, pose, plan, va, all, doubles };
}
/** Avance l'heure jusqu'à `avant` secondes du retour de quelqu'un de l'étage. */
function retour(g, floor, avant) { const { S } = g; for (let k = 0; k < 20000; k++) { const n = S.time.now + avant; for (const id of V.flatsAt(tower, floor)) for (const r of V.folkOf(S, map, tower, id)) if (!RES.isAtHome(r, n - 1) && RES.isAtHome(r, n)) return r; S.time.now += 1; } return null; }
const trajets = (ev) => ev.filter((e) => e.type === 'floor_trip');
const forme = (e) => JSON.stringify({ champs: Object.keys(e).filter((k) => k !== 't').sort(), from: e.from, to: e.to, by: e.by, delai: +(e.arrivesAt - e.t).toFixed(1), pos: e.pos && [e.pos.x.toFixed(1), e.pos.z.toFixed(1), e.pos.level] });
for (const floor of [1, 2, 3, 4]) {
  const g = partie(JEU.createNewGame(floor)), { S } = g; g.va(0, 'porte'); g.va(floor, floor === 1 ? 'escalier' : 'ascenseur'); g.pose(g.plan().ladder.at);
  const r = retour(g, floor, 5); g.joue(1); const u0 = S.mission.units.length, ev = g.joue(70), t = trajets(ev), vient = t.find((e) => !e.done && e.to === floor), fini = vient && t.find((e) => e.done && e.unitId === vient.unitId && e.to === floor);
  // Un policier par le même passage, pour comparer.
  const h = partie(JEU.createNewGame(90 + floor)); h.va(0, 'porte'); h.va(floor, floor === 1 ? 'escalier' : 'ascenseur'); h.pose(h.plan().ladder.at); h.joue(1);
  const ctxEv = []; const cop = NAIT.spawnEnemy; let ref = null; if (vient) { ref = { from: 0, to: floor, by: vient.by, delai: +TR.tripTime(0, floor, vient.by).toFixed(1) }; }
  console.log(`  étage ${floor} : ${r?.id.slice(-5)} (${RES.residentsOf(r.homeId).length ? 'ouvert' : 'fermé'}) ${vient ? `par ${vient.by}, annoncé ${(vient.arrivesAt - vient.t).toFixed(1)} s avant` : 'RIEN'} ; ${fini ? `arrivé à l'heure à ${(fini.t - vient.arrivesAt).toFixed(2)} s près` : 'pas arrivé'}`);
  dit(vient && vient.from === 0 && vient.pos && Math.abs(vient.arrivesAt - vient.t - ref.delai) < 0.06 && fini && Math.abs(fini.t - vient.arrivesAt) < 0.11 && fini.pos, 'annoncé puis arrivé, avec le délai commun'); dit(!g.doubles.size && !(S.homes.trips ?? []).some((x) => x.why === 'habitant' && x.arrivesAt < S.time.now - 2), 'ni double ni oublié en route');
}
{ // Un vrai policier et un habitant : mêmes événements.
  const g = partie(JEU.createNewGame(7)), { S } = g; g.va(0, 'porte'); g.va(4, 'ascenseur'); g.pose(g.plan().ladder.at); retour(g, 4, 5); const hab = trajets(g.joue(30)).filter((e) => e.to === 4 || e.to === 0), h = partie(JEU.createNewGame(7)); h.va(0, 'porte'); h.va(4, 'ascenseur');
  h.S.police.heat = 60; h.S.police.level = 2; const U = h.S.mission.units; const c = { state: h.S, map, rng: { weighted: (o) => Object.keys(o)[0], pick: (l) => l[0], chance: () => false, int: (a) => a, range: (a) => a }, events: [], lastEvents: [], emit() {}, dt: 0.05, lastTick: 0 };
  let cop = null; try { cop = NAIT.spawnEnemy(c, h.S.mission, 'agent', 'police', tower.door, null, tower.door, map.hideout.streetId); } catch (e) { console.log(String(e)); }
  if (cop) { cop.pos = { ...tower.door }; cop.prevPos = { ...cop.pos }; Object.assign(h.S.mission.memo, { imm_police_t: ID, imm_police_e: 4, imm_police_a: h.S.time.now }); const pol = trajets(h.joue(60)).filter((e) => e.unitId === cop.id); console.log('  habitant :', hab.slice(0, 3).map(forme).join('\n             ')); console.log('  policier :', pol.slice(0, 3).map(forme).join('\n             '));
    const a = hab.find((e) => !e.done && e.to === 4), b = pol.find((e) => !e.done && e.to === 4); dit(a && b && forme(a).replace(/"by.*/, '') === forme(b).replace(/"by.*/, '') && (a.by !== b.by || forme(a) === forme(b)), `mêmes champs, même départ, même endroit${a && b && a.by === b.by ? ', même délai' : ' (passages différents : ' + a?.by + ', ' + b?.by + ')'}`); }
}
{ // Sauvegarde entre l'annonce et l'arrivée.
  const g = partie(JEU.createNewGame(4)); g.va(0, 'porte'); g.va(4, 'ascenseur'); g.pose(g.plan().ladder.at); const r = retour(g, 4, 5); let n = 0; while (!(g.S.homes.trips ?? []).some((t) => t.why === 'habitant' && t.to === 4) && n++ < 400) g.joue(0.05); g.joue(3);
  const S2 = JSON.parse(JSON.stringify(g.S)), h = partie(S2, false), a = g.joue(25), b = h.joue(25), fin = (ev) => trajets(ev).filter((e) => e.done && e.to === 4).map((e) => `${e.unitId}@${e.t.toFixed(1)}`).join(), corps = (S) => [...S.mission.units, ...(S.homes.trips ?? []).map((t) => t.unit)].filter((u) => (S.npc.minds[u.id]?.residentId ?? u.memo.habitant) === r.id).length;
  console.log('  sauvé en route :', fin(a), '| relu :', fin(b)); dit(fin(a) && fin(a) === fin(b), 'il arrive une fois, à la même heure'); dit(!g.doubles.size && !h.doubles.size && corps(S2) <= 1, 'ni perdu ni double après la relecture');
}
{ // On fouille chez lui et il rentre.
  const g = partie(JEU.createNewGame(5)), { S } = g, home = `${ID}/2/b`; g.va(0, 'porte'); g.va(2, 'ascenseur'); let r = null; for (let k = 0; k < 9; k++) { r = retour(g, 2, 30); if (r.homeId === home && NPC.presentAt(S, home).length < NPC.householdOf(S, home).length) break; S.time.now += 40; }
  g.pose(W.homeDef(home).doorOutside); W.marksOf(S, home); S.player.keys = [home]; g.envoie({ type: 'enter_home', homeId: home, way: 'cle' }); g.joue(3); const ev = g.joue(75), t = trajets(ev).find((e) => !e.done && e.to === 2), porte = ev.find((e) => e.type === 'noise_made' && e.cause === 'porte' && t && e.unitId === t.unitId);
  console.log('  chez', home.slice(-3), ':', r.id.slice(-5), S.homes.active?.enteredBy ?? 'pas entré', t ? `annoncé ${(t.arrivesAt - t.t).toFixed(1)} s avant` : 'rien', porte ? `, à sa porte ${(porte.t - t.arrivesAt).toFixed(1)} s après` : ', jamais à sa porte'); dit(t && porte && !g.doubles.size, 'celui dont on fouille le logement est annoncé aussi');
}
{ // Sortir pendant qu'il monte, changer d'étage, puis 15 minutes.
  const g = partie(JEU.createNewGame(6)), { S } = g; g.va(0, 'porte'); g.va(4, 'ascenseur'); retour(g, 4, 5); let n = 0; while (!(S.homes.trips ?? []).length && n++ < 300) g.joue(0.05); g.va(3, 'escalier'); g.joue(20); g.va(4, 'escalier'); g.va(null, 'echelle'); g.joue(3); dit(!S.homes.sheet && !S.homes.trips && !S.mission.units.some((u) => u.memo.habitant), 'ressorti : plus personne en route ni égaré dans la rue');
  for (const f of [0, 4]) { const k = partie(JEU.createNewGame(8 + f)); k.va(0, 'porte'); if (f) k.va(f, 'ascenseur'); k.pose(f ? k.plan().ladder.at : k.plan().exit.at); k.S.time.now += 300; k.joue(900); const t = trajets(k.all), par = t.filter((e) => !e.done && e.to === f).length; console.log(`  ${f ? '4e' : 'hall'}, 15 min : ${par} annonces, ${t.filter((e) => e.done && e.to === f).length} arrivées, ${t.filter((e) => !e.done && e.from === f && e.by !== 'porte').length} départs, ${k.S.mission.units.length} unités`); dit(!k.doubles.size, 'aucun double' + (k.doubles.size ? ` ${[...k.doubles]}` : '')); }
}
console.log(fautes ? `${fautes} FAUTES` : 'TOUT PASSE'); process.exit(0);
