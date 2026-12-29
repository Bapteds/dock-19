// Coût du premier appel, partie neuve. node cout.mjs [secondes d'attente avant]
import { ROOT, charge } from '/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/charge.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), att = +(process.argv[2] ?? 0);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as SEC from ${src('crime/emergency.ts')}; export * as TYPES from ${src('types.ts')}; export * as CR from ${src('crime/index.ts')};` }); const { JEU, SEC, TYPES, CR, MONDE: W } = V, map = W.getMap();
const S = JEU.createNewGame(3), sim = JEU.createSim(S), pas = () => sim.update(0.05 + 1e-9); S.phone.nextIncidentAt = Infinity; sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); let pire = 0;
for (let i = 0; i < att * 20 + 20; i++) { pas(); const x = JEU.createContext(S, 0.05); if (S.time.tick % 10 === 0) { const t = performance.now(); CR.stepCrime(x); pire = Math.max(pire, performance.now() - t); } }
const u = S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), at = { ...u.pos }, ctx = JEU.createContext(S, 0.05), r = [];
for (const [i, k] of ['ambulance', 'pompiers', 'depanneuse', 'technique', 'inspecteur', 'ambulance'].entries()) { const p = i === 5 ? { x: at.x + 30, z: at.z } : at, t = performance.now(); SEC.callEmergency(ctx, k, p, null, null); r.push(`${k} ${(performance.now() - t).toFixed(1)}`); }
console.log(`attente ${att} s : pire pas de crime ${pire.toFixed(1)} ms ; appels en ms : ${r.join(', ')}`); process.exit(0);
