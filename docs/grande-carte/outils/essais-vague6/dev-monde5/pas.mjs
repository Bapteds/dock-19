import { ROOT, charge, oublie } from './check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as TYPES from ${src('types.ts')};` });
const { JEU, LIEU, MONDE: W } = V, map = W.getMap(), res = [];
for (let n = 0; n < 8; n++) {
  const S = JEU.createNewGame(31 + n), sim = JEU.createSim(S); sim.update(0.05 + 1e-9);
  // La grille de la planque existe déjà : seule la fenêtre de la sortie est neuve.
  const t0 = performance.now(); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(0.05 + 1e-9); const t1 = performance.now();
  LIEU.isWalkable({ ...S, mission: { ...S.mission } }, map, { cx: 10, cz: 10 }); const t2 = performance.now(); res.push([(t1 - t0).toFixed(1), (t2 - t1).toFixed(1)]);
}
console.log('premier pas / grille seule, ms :', res.map((r) => r.join('/')).join('  ')); oublie(file);
