// Résultats de day.ts, et ce qu'ils coûtent à froid.
import { createHash } from 'node:crypto'; const racine = process.argv[2]; const { charge, oublie } = await import(`${racine}/tools/check-ville.mjs`); const src = (p) => JSON.stringify(`${racine}/src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as D from ${src('npc/people/day.ts')}; export * as R from ${src('npc/people/roster.ts')}; export * as N from ${src('crowd/net.ts')}; export * as JEU from ${src('sim.ts')}; export * as NPC from ${src('npc/index.ts')}; export { clockOf } from ${src('city/index.ts')};` }); oublie(file);
const { D, R, N, JEU, NPC, MONDE: W } = V, map = W.getMap(), net = N.netOf(map), seats = R.rosterOf().seats, h = createHash('sha1'), ms = (f) => { const t = performance.now(); f(); return (performance.now() - t).toFixed(1); };
const S = JEU.createNewGame(5); let n = 0;
const { day, hour } = V.clockOf(S.time.now), lieux = [...new Set([...map.buildings.map((b) => b.id), ...map.walkSpots.map((s) => `@${s.id}`)])];
const jours = ms(() => { for (const s of seats) D.planOf(s, R.personAt(s, 0), day); });
const noeuds = ms(() => { for (const p of lieux) h.update(`${p}${D.nodeOf(net, p)};`); });
const pistes = ms(() => { for (const s of seats) for (const l of D.planOf(s, R.personAt(s, 0), day)) if (l.next) { h.update(JSON.stringify(D.trackOf(l.place, l.next, 0.37))); n++; } });
for (const d of [day + 1, day + 2]) for (const s of seats) for (const l of D.planOf(s, R.personAt(s, 0), d)) if (l.next) for (const k of [0, 0.1, 0.5, 0.93, 1]) { h.update(JSON.stringify(D.trackOf(l.place, l.next, k))); n++; }
console.log(`${h.digest('hex').slice(0, 12)} ${seats.length} habitants, ${lieux.length} lieux, ${n} pistes | journées ${jours} ms, nœuds ${noeuds} ms, pistes du jour ${pistes} ms`); process.exit(0);
