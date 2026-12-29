#!/usr/bin/env node
/**
 * Un véhicule créé sur un pont est dessus, jamais au sol dessous ni dans un mur : fourgon, police, circulation, véhicules appelés. Quelques secondes.
 *
 *   node tools/check-ponts.mjs
 */
import { ROOT, charge } from './check-ville.mjs';

const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({
  plus: `export * as T from ${src('traffic/index.ts')}; export * as COM from ${src('traffic/common.ts')}; export * as FLOT from ${src('traffic/flow.ts')}; export * as JEU from ${src('sim.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as PONT from ${src('world/deck.ts')};`,
});
const { T, COM, FLOT, JEU, Q, LIEU, PONT } = V, map = V.MONDE.getMap(), S = JEU.createNewGame(5), sim = JEU.createSim(S);
sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
sim.update(0.05 + 1e-9);
const ctx = JEU.createContext(S, 0.05, [], []), ponts = map.roads.lanes.filter((l) => l.level === 1 && l.junction === null);
let fautes = 0;
const dit = (nom, r) => {
  const mal = !r.poses || r.sol || r.mur;
  if (mal) fautes++;
  console.log(`${mal ? 'ECHEC' : 'ok   '} ${nom} : ${r.poses} poses, ${r.sol} au mauvais niveau, ${r.mur} dans un mur`);
};
/** `lane` : la voie où il est né. Son niveau vient d'elle. */
const juge = (r, v, lane) => {
  r.poses++;
  if ((v.pos.level ?? 0) !== PONT.levelOn(map, lane, { x: v.pos.x, z: v.pos.z })) r.sol++;
  if (COM.touch(ctx, COM.poseOf(v), COM.shapeOf(v.model), [], COM.solid).depth > 0.3) r.mur++;
};
for (const [nom, model, role, mode] of [['fourgon blindé', 'fourgon_blinde', 'fourgon_blinde', 'circule'], ['police', 'voiture_police', 'police', 'conduit'], ['circulation', 'voiture_a', 'ambiant', 'circule']]) {
  const r = { poses: 0, sol: 0, mur: 0 };
  for (const lane of ponts) for (let at = 4; at < lane.length - 4; at += 6) {
    S.traffic.vehicles = [];
    const { x, z } = FLOT.pointAt(lane, at), v = T.spawnVehicle(ctx, { model, pos: { x, z }, heading: FLOT.headingAt(lane, at), role, mode });
    if (v) juge(r, v, lane);
  }
  dit(nom, r);
}
{ // Secours, taxi, contrats, renfort : tous passent par `callVehicle`. Le joueur est à pied près de chaque pont.
  const r = { poses: 0, sol: 0, mur: 0 }, me = S.mission.units[0];
  for (const lane of ponts) for (const cote of [-60, 60]) for (const renfort of [{}, { arriveIn: [15, 30], clear: 14 }]) {
    const p = FLOT.pointAt(lane, lane.length / 2), la = [0, 5, 10, -5, -10, 15, 20].map((k) => ({ x: Math.floor(p.x + cote + k) + 0.5, z: Math.floor(p.z + k) + 0.5 })).find((q) => LIEU.isWalkable(S, map, Q.toCell(q)));
    if (!la) continue;
    S.traffic.vehicles = [];
    Object.assign(me, { pos: { ...la }, prevPos: { ...la } });
    const id = T.callVehicle(ctx, { model: 'voiture_a', role: 'contrat', to: la, from: null, siren: false, unitIds: [], ...renfort }), v = S.traffic.vehicles.find((o) => o.id === id);
    if (v) juge(r, v, map.roads.lanes[v.lane.id]);
  }
  dit('véhicules appelés', r);
}
console.log(fautes ? `${fautes} ECHECS` : 'TOUT PASSE');
process.exit(fautes ? 1 : 0);
