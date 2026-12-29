// Secours sous les tirs, en vrai jeu. node feu.mjs [voir]
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), voir = process.argv.includes('voir');
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as CRIME from ${src('crime/index.ts')}; export * as OUV from ${src('crime/open.ts')}; export * as DEC from ${src('crime/discover.ts')}; export * as NAIT from ${src('world/spawn.ts')};` });
const { JEU, TYPES, Q, CRIME, OUV, DEC, NAIT, MONDE: W } = V, map = W.getMap(); let fautes = 0;
const dit = (ok, t, d = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}${!ok && d ? ` : ${d}` : ''}`); };
const loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const cyt = map.streets.terrasses_prise_cytises, zone = cyt ? { x: cyt.captureZone.cx + cyt.captureZone.w / 2, z: cyt.captureZone.cz + cyt.captureZone.d / 2 } : map.hideout.vehicleSpawn.pos;
console.log('lieu', cyt ? 'cytises' : 'planque', zone);
function neuf(seed, at) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), ev = []; S.time.now += 300;
  const joue = (s) => { for (let i = 0; i < s * 20; i++) ev.push(...sim.update(0.05 + 1e-9)); };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity;
  const moi = () => S.mission?.units.find((u) => u.manId === TYPES.PLAYER_ID);
  const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  pose(moi(), at); joue(1);
  const ctx = JEU.createContext(S, 0.05), id = CRIME.openCase(ctx, { kind: 'meurtre', pos: { ...at }, buildingId: null, victim: { name: 'Un homme', personId: null }, bodyId: null, byPlayer: false, manIds: [], seen: false, heatPaid: false });
  const c = S.crime.cases.find((x) => x.id === id); DEC.found(ctx, c, null, 'Trouvé.');
  // Un tir : l'événement du combat, lu par l'enquête comme en jeu.
  const tire = () => { const x = JEU.createContext(S, 0.05); x.emit({ type: 'shot', shooterId: -5, faction: 'gang', from: { x: at.x + 3, z: at.z }, aim: { ...at }, targetId: null, impacts: [], noise: 1, weapon: 'pistolet' }); const t = S.time.tick; S.time.tick = t + 1; CRIME.stepCrime(x); S.time.tick = t; };
  const suit = () => S.crime.calls.map((k) => ({ k, gens: k.unitIds.map((i) => S.mission?.units.find((u) => u.id === i)).filter((u) => u && u.life === 'actif'), auto: S.traffic.vehicles.find((v) => v.id === k.vehicleId) }));
  return { S, sim, ev, joue, moi, pose, c, tire, suit, at };
}
const montre = (g) => { if (voir) for (const s of g.c.steps) console.log(`       ${Math.round(s.at - g.c.at)} s  ${s.what} : ${s.text}`); };
const vie = (g) => { if (!g.gang && g.S.mission) g.S.mission.units = g.S.mission.units.filter((u) => u.faction !== 'gang'); const u = g.moi(); if (u) { u.hp = u.stats.maxHp; } g.S.police.heat = 0; g.S.police.level = 0; };

console.log('\n1. Ça tire 150 s, puis le calme');
for (const seed of [3, 4]) { const g = neuf(seed, zone), arrives = () => g.ev.filter((e) => e.type === 'emergency_arrived'); let pres = Infinity;
  const kinds = new Set(); for (let s = 0; s < 150; s++) { g.tire(); vie(g); g.joue(1); for (const { k, gens } of g.suit()) { kinds.add(k.kind); if (k.kind !== 'police') for (const u of gens) if (u.vehicleId === null) pres = Math.min(pres, loin(u.pos, g.at)); } }
  dit(arrives().length > 0 && arrives().every((e) => e.kind === 'police'), `pendant les tirs, seule la police arrive (${[...kinds].join(', ')} appelés ; à pied au plus près : ${Math.round(pres)} m)`, arrives().map((e) => e.kind).join());
  const fin = g.S.time.now; for (let s = 0; s < 500 && g.S.crime.calls.length; s++) { vie(g); g.joue(1); }
  const apres = ['ambulance', 'inspecteur', 'technique'].map((k) => [k, Math.round((g.ev.filter((e) => e.type === 'emergency_arrived' && e.kind === k)[0] && g.c.steps.find((x) => x.what === k && !/attend|approche/.test(x.text))?.at) - fin)]);
  montre(g); dit(apres.every(([, t]) => t >= 11), `après le dernier tir : ${apres.map(([k, t]) => `${k} ${t} s`).join(', ')}`); const pris = g.c.steps.find((x) => /prend l'affaire/.test(x.text))?.at, venu = g.c.steps.find((x) => x.what === 'inspecteur' && !/attend|approche/.test(x.text))?.at; dit(pris >= venu, `l'enquête commence avec l'inspecteur : ${Math.round(pris - venu)} s après`); dit(!g.S.crime.calls.length, 'tous sont repartis', JSON.stringify(g.S.crime.calls.map((k) => [k.kind, k.status]))); }

console.log('\n2. Déjà sur place, les tirs reprennent 90 s');
for (const seed of [5, 6]) { const g = neuf(seed, zone); for (let s = 0; s < 300 && !g.suit().some(({ k, gens }) => k.kind !== 'police' && k.status === 'sur_place' && gens.some((u) => u.vehicleId === null && loin(u.pos, g.at) < 12)); s++) { vie(g); g.joue(1); }
  const la = g.suit().filter(({ k }) => k.kind !== 'police' && k.status === 'sur_place').map(({ k }) => k), restait = la.map((k) => k.leavesAt - g.S.time.now); dit(la.length > 0, `sur place : ${la.map((k) => k.kind)}`);
  const trace = []; for (let s = 0; s < 90; s++) { g.tire(); vie(g); g.joue(1); if (s % 5 === 4) trace.push(g.suit().filter(({ k }) => la.includes(k)).flatMap(({ gens }) => gens.map((u) => (u.vehicleId === null ? Math.round(loin(u.pos, g.at)) : 'auto'))).join('/')); }
  if (voir) console.log('       distances', trace.join(' ')); const ici = g.suit().filter(({ k }) => la.includes(k)).flatMap(({ gens }) => gens);
  dit(ici.length > 0 && ici.every((u) => u.vehicleId !== null || loin(u.pos, g.at) > 35), 'repliés hors de portée'); dit(la.every((k, i) => Math.abs(k.leavesAt - g.S.time.now - restait[i]) < 3), 'leur temps sur place n\'a pas couru', la.map((k, i) => `${k.leavesAt - g.S.time.now} ${restait[i]}`).join());
  let revenu = false; for (let s = 0; s < 500 && g.S.crime.calls.length; s++) { vie(g); g.joue(1); if (voir && s % 4 === 0 && s < 200) console.log('      ', s, 'gang', g.S.mission?.units.filter((u) => u.faction !== 'civil' && u.faction !== 'equipe' && u.ai?.mode === 'combat').map((u) => `${u.faction}:${u.enemy}:${Math.round(loin(u.pos, g.at))}:${Math.round(g.S.time.now - (u.ai.lastSeen?.at ?? 0))}`).join(' '), '|', g.suit().map(({ k, gens, auto }) => `${k.kind}:${k.status}:${Math.round(k.leavesAt - g.S.time.now)}:${auto ? Math.round(loin(auto.pos, g.at)) : '-'}:${gens.map((u) => `${u.vehicleId === null ? Math.round(loin(u.pos, g.at)) : 'a'}${u.order?.type ?? ''}`)}`).join(' ')); revenu ||= g.suit().some(({ k, gens }) => la.includes(k) && gens.some((u) => u.vehicleId === null && loin(u.pos, g.at) < 8)); }
  montre(g); dit(revenu, 'ils reviennent au calme'); dit(!g.S.crime.calls.length, 'puis tous repartent', JSON.stringify(g.S.crime.calls.map((k) => [k.kind, k.status]))); }

console.log('\n3. Le joueur part en plein combat');
{ const g = neuf(7, zone); for (let s = 0; s < 60; s++) { g.tire(); vie(g); g.joue(1); } g.pose(g.moi(), map.hideout.vehicleSpawn.pos); for (let s = 0; s < 500 && (g.S.crime.calls.length || s < 100); s++) { vie(g); g.joue(1); }
  montre(g); dit(['ambulance', 'inspecteur', 'technique'].every((k) => g.ev.some((e) => e.type === 'emergency_arrived' && e.kind === k)) && !g.S.crime.calls.length, 'tout se termine sans lui'); }

console.log('\n4. Un gang se bat, sans tir ; puis il a perdu l\'autre de vue');
{ const g = neuf(8, zone), v = NAIT.spawnEnemy(JEU.createContext(g.S, 0.05), g.S.mission, 'frappe', 'garde', g.at, null, g.at); if (!v) dit(false, 'un homme de gang'); else { g.gang = true; v.faction = 'gang'; v.weapon.id = 'poings'; const bat = (vu) => { g.pose(v, { x: g.at.x + 4, z: g.at.z }); v.hp = v.stats.maxHp; v.life = 'actif'; if (v.ai) { v.ai.mode = 'combat'; if (vu) v.ai.lastSeen = { unitId: g.moi().id, pos: { ...g.at }, at: g.S.time.now }; } };
  g.pose(g.moi(), { x: g.at.x + 45, z: g.at.z });
  for (let s = 0; s < 480; s++) { bat(true); vie(g); g.joue(0.25); } dit(g.ev.filter((e) => e.type === 'emergency_arrived').every((e) => e.kind === 'police'), 'seule la police', g.ev.filter((e) => e.type === 'emergency_arrived').map((e) => e.kind).join());
  for (let s = 0; s < 1600 && g.S.crime.calls.length; s++) { bat(false); if (v.ai) v.ai.lastSeen = { unitId: g.moi()?.id ?? 0, pos: { ...g.at }, at: g.S.time.now - 30 }; vie(g); g.joue(0.25); }
  montre(g); dit(g.ev.some((e) => e.type === 'emergency_arrived' && e.kind === 'technique') && !g.S.crime.calls.length, 'poursuite perdue : ils viennent puis repartent'); } }

console.log('\n5. Les tirs partent quand la voiture roule déjà');
for (const [seed, tot] of [[9, 4], [10, 9], [11, 13]]) { const g = neuf(seed, zone); for (let s = 0; s < tot; s++) { vie(g); g.joue(1); } const d = []; let pied = Infinity;
  for (let s = 0; s < 80; s++) { g.tire(); vie(g); g.joue(1); for (const { k, gens, auto } of g.suit()) if (k.kind === 'ambulance') { if (s % 10 === 0) d.push(`${auto ? Math.round(loin(auto.pos, g.at)) : '-'}(${gens.map((u) => (u.vehicleId === null ? Math.round(loin(u.pos, g.at)) : 'a')).join()})`); if (s > 45) for (const u of gens) if (u.vehicleId === null) pied = Math.min(pied, loin(u.pos, g.at)); } }
  dit(g.ev.filter((e) => e.type === 'emergency_arrived').every((e) => e.kind === 'police' || g.c.steps.some((x) => x.what === 'ambulance' && /arrive\./.test(x.text) && x.at - g.c.at <= tot + 1)) && pied > 35, `voiture (équipage) : ${d.join(' ')}`, String(pied));
  for (let s = 0; s < 400 && g.S.crime.calls.length; s++) { vie(g); g.joue(1); } dit(g.ev.some((e) => e.type === 'emergency_arrived' && e.kind === 'ambulance') && !g.S.crime.calls.length, 'puis elle vient et repart'); }

console.log('\n6. À un étage, le joueur dans l\'immeuble');
{ const T = map.towers.find((t) => t.id === 'corniche_bloc_immeuble_1'), f = W.homeDef(`${T.id}/3/a`), g = neuf(12, { x: T.door.x + 4, z: T.door.z }); g.S.crime.calls = []; g.S.crime.cases = []; g.at = { ...f.doorOutside };
  g.S.homes.sheet = { towerId: T.id, floor: 3, revision: 0 }; g.pose(g.moi(), W.passageOf(T, W.sheetLayout(T, 3), 'escalier')); g.joue(1);
  CRIME.callEmergency(JEU.createContext(g.S, 0.05), 'ambulance', { ...f.doorOutside }, null, null); const k = g.S.crime.calls[0], haut = () => k.unitIds.map((id) => g.S.mission.units.find((u) => u.id === id)).filter((u) => u?.pos.level === 13).length;
  for (let s = 0; s < 200 && !(haut() && k.status === 'sur_place'); s++) { vie(g); g.joue(1); } dit(haut() > 0, 'un secouriste est monté');
  for (let s = 0; s < 80; s++) { g.tire(); vie(g); g.joue(1); } const gens = k.unitIds.map((id) => g.S.mission.units.find((u) => u.id === id)).filter(Boolean);
  dit(haut() === 0 && gens.length > 0 && gens.every((u) => loin(u.pos, g.at) > 35), `redescendus et repliés : ${gens.map((u) => Math.round(loin(u.pos, g.at)))}`);
  let re = 0; for (let s = 0; s < 400 && g.S.crime.calls.length; s++) { vie(g); g.joue(1); re = Math.max(re, haut()); } dit(re > 0 && !g.S.crime.calls.length, 'remontés au calme, puis partis', `${re} ${g.S.crime.calls.map((x) => x.status)}`); }
oublie?.(file); console.log(fautes ? `\n${fautes} ECHEC` : '\nTOUT PASSE'); process.exit(fautes ? 1 : 0);
