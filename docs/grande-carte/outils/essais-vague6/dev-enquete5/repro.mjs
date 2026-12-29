import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')};` });
const { JEU, TYPES, MONDE: W } = V, map = W.getMap(), T = 'corniche_bloc_immeuble_1', tower = map.towers.find((t) => t.id === T);
const N = +(process.argv[2] ?? 4), masque = process.argv[3] !== 'nu';
for (let seed = 1; seed <= N; seed++) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S); let t0 = 0;
  const etat = new Map(), log = (...a) => console.log(`  ${(S.time.now - t0).toFixed(2)} s`, ...a);
  const joue = (s, muet) => { for (let i = 0; i < s * 20 && (i === 0 || S.mission); i++) {
    const ev = sim.update(0.05 + 1e-9), trips = new Map((S.homes.trips ?? []).map((t) => [t.unit.id, t]));
    for (const u of S.mission?.units ?? []) { const old = etat.get(u.id), l = u.pos.level ?? 0;
      if (!muet && l >= 10 && u.faction !== 'equipe' && (!old || old.l < 10) && (u.enemy ?? '').match(/agent|police|secour|inspec|interv|patrou/)) log('A L\'ETAGE', u.id, u.enemy, u.faction, u.ai?.role, 'niveau', l, 'avant', old ? `${old.ou} ${old.l}` : 'JAMAIS VU', 'distance', Math.hypot(u.pos.x - moi().pos.x, u.pos.z - moi().pos.z).toFixed(1));
      etat.set(u.id, { l, ou: 'carte' }); }
    for (const [id, t] of trips) etat.set(id, { l: 0, ou: `trajet ${t.from}->${t.to} ${t.by} ${t.why} arrive ${(t.arrivesAt - t0).toFixed(1)}` });
    for (const e of ev) if (e.type === 'command_rejected') console.log('  REFUS', JSON.stringify(e)); if (!muet) for (const e of ev) if (['neighbour_heard', 'call_started', 'call_stopped', 'emergency_called', 'emergency_arrived', 'reinforcements_arrived', 'arrest_started', 'player_arrested', 'home_alarm', 'home_entered', 'heat_level', 'command_rejected', 'floor_trip', 'case_opened', 'player_caught', 'guard_reacted'].includes(e.type) && !(e.type === 'floor_trip' && !etat.get(e.unitId))) log(e.type, JSON.stringify({ ...e, type: undefined }).slice(0, 190)); else if (/arrest|caught|surrender|warn/.test(e.type)) log(e.type, JSON.stringify(e).slice(0, 160)); } };
  const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1, true); S.phone.nextIncidentAt = Infinity;
  for (let i = 0; i < 400 && W.towerDoor(S, tower) !== 'ouverte'; i++) S.time.now += 25; S.time.now += 100;
  pose(tower.door); joue(6, true); S.player.masked = false;
  sim.dispatch({ type: 'take_floor', towerId: T, floor: 0, by: 'porte' }); joue(0.2, true); pose(W.passageOf(tower, W.sheetLayout(tower, 0), 'ascenseur'));
  sim.dispatch({ type: 'take_floor', towerId: T, floor: 4, by: 'ascenseur' }); joue(0.2, true);
  const h = W.homeDef(`${T}/4/b`); pose(h.doorOutside); S.player.masked = masque; t0 = S.time.now;
  console.log(`\ngraine ${seed}, étage ${S.homes.sheet?.floor}`);
  sim.dispatch({ type: 'enter_home', homeId: h.id, way: 'force' }); joue(9);
  if (S.homes.active?.enteredBy) { pose(W.fromHome(map, h, { x: h.interior.cx + 2.5, z: h.interior.cz + 2.5 })); }
  joue(110);
  log('fin : recherche', S.police.level, 'phase', S.phase, 'statut', S.player.status.kind, 'appels', S.crime.calls.map((c) => `${c.kind} ${c.status} ${c.pos.level} v${c.vehicleId} u${c.unitIds}`).join(' ; '));
}
oublie(file); process.exit(0);
