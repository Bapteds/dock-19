import { ROOT, charge } from './check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TRAFIC from ${src('traffic/index.ts')}; export * as COM from ${src('traffic/common.ts')}; export * as REMISE from ${src('world/settle.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as Q from ${src('query.ts')};` });
const map = V.MONDE.getMap(), S = V.JEU.createNewGame(3), road = V.COM.onRoadway ?? V.TRAFIC.onRoadway ?? V.Q.onRoadway; console.log('onRoadway', !!road);
const ok = (p) => V.LIEU.isWalkable(S, map, V.Q.toCell(p)) && V.REMISE.isReached(map, p) && !road(map, p);
const near = (p) => { let b = null, d = 1e9; for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) { const q = { x: Math.floor(p.x) + x + 0.5, z: Math.floor(p.z) + z + 0.5 }, g = Math.hypot(q.x - p.x, q.z - p.z); if (g < d && ok(q)) { d = g; b = q; } } return b && `${b.x},${b.z} (${d.toFixed(1)} m)`; };
for (const id of map.streetIds) { const s = map.streets[id], l = [];
  for (const [k, list] of Object.entries({ poste: s.enemySpawns, ronde: s.patrol, renfort: s.reinforcementSpawns, passant: s.civilianSpawns, police: s.policeSpawns, caisse: s.containerSpots.map((c) => ({ x: c.cx + 0.5, z: c.cz + 0.5 })) })) list.forEach((p, i) => { if (road(map, p)) l.push(`  ${k} ${i} : ${p.x},${p.z} -> ${near(p)}`); else if (!V.LIEU.isWalkable(S, map, V.Q.toCell(p)) && k !== 'caisse') l.push(`  ${k} ${i} : ${p.x},${p.z} BLOQUE`); });
  console.log(id, l.length ? '' : 'rien'); l.forEach((x) => console.log(x)); }
process.exit(0);
