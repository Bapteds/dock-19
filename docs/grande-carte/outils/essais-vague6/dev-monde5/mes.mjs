import { ROOT, charge, oublie } from './check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as LIEU from ${src('world/geometry.ts')};` });
const { JEU, LIEU, MONDE: W } = V, map = W.getMap(), S = JEU.createNewGame(31), sim = JEU.createSim(S);
sim.update(0.05 + 1e-9); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); const t0 = performance.now(); sim.update(0.05 + 1e-9); console.log((performance.now() - t0).toFixed(1)); oublie(file);
