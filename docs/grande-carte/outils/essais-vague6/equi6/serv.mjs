const { ROOT, charge } = await import(process.cwd() + '/tools/check-ville.mjs'); const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as LIEU from ${src('world/geometry.ts')}; export * as JEU from ${src('sim.ts')}; export * as REM from ${src('world/settle.ts')}; export * as ECO from ${src('economy/finance.ts')}; export * as BIENS from ${src('property/places.ts')}; export * as D from ${JSON.stringify(ROOT + 'src/data/index.ts')};` });
const map = V.MONDE.getMap(), S = V.JEU.createNewGame(31), sim = V.JEU.createSim(S); sim.update(0.06);
const libre = (p) => V.LIEU.isWalkable(S, map, { cx: Math.floor(p.x), cz: Math.floor(p.z) }) + '/' + V.REM.isReached(map, p);
for (const s of map.services.slice(-3)) console.log(s.id, s.buildingId, s.pos.x.toFixed(1), s.pos.z.toFixed(1), 'libre/joignable', libre(s.pos), JSON.stringify(S.finance.fences[s.fenceId]));
for (const p of map.properties) { const c = V.BIENS.propertyPrices(S, p.id); console.log(p.id, p.kind, p.name, 'achat', c?.buy, 'loyer', c?.rent, 'porte', libre(p.door), 'voiture a', Math.hypot(p.vehicleSpawn.pos.x - p.door.x, p.vehicleSpawn.pos.z - p.door.z).toFixed(0), 'm garage', p.garageSlots.length); }
process.exit(0);
