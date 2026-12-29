// node tools/bench.mjs [minutes] : coût d'un pas de simulation, sur une sortie qui traverse la ville. Budget : 4 ms en moyenne.
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const minutes = Number(process.argv[2] ?? 5);
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
const { createNewGame, createSim } = await vite.ssrLoadModule('/src/core/sim.ts');
const { TICK_DT } = await vite.ssrLoadModule('/src/core/types.ts');

const all = [];
for (const seed of [1, 2, 3]) {
  const state = createNewGame(seed);
  const sim = createSim(state);
  const go = () => sim.dispatch({ type: 'start_mission', kind: 'sortie', streetId: sim.map.hideout.streetId, manIds: state.men.map((m) => m.id) });
  go();
  let leg = 0;
  const times = [];
  for (let tick = 0; tick < (minutes * 60) / TICK_DT; tick++) {
    if (state.phase === 'bilan') sim.dispatch({ type: 'close_report' });
    if (state.phase === 'planque' && tick % 200 === 199) go();
    // Toutes les 20 s, cap sur la rue suivante : chemins longs, guetteurs, police, foule.
    if (state.mission && tick % 400 === 20) {
      const ids = sim.map.streetIds;
      const zone = sim.map.streets[ids[leg++ % ids.length]].captureZone;
      const unitIds = state.mission.units.filter((u) => u.faction === 'equipe' && u.life === 'actif').map((u) => u.id);
      if (unitIds.length) sim.dispatch({ type: 'order', unitIds, order: { type: 'aller', to: { x: zone.cx + 5, z: zone.cz + 4 }, run: true } });
    }
    // L'équipe ne meurt pas : le combat, la police et la foule restent chargés du début à la fin.
    for (const u of state.mission?.units ?? []) if (u.faction === 'equipe') { u.hp = u.stats.maxHp; u.bleeding = 0; }
    const t = performance.now();
    sim.update(TICK_DT + 1e-9);
    times.push(performance.now() - t);
  }
  all.push(...times);
}
all.sort((a, b) => a - b);
const at = (q) => all[Math.floor((all.length - 1) * q)].toFixed(2);
console.log(`${all.length} pas. Moyenne ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(2)} ms, 95 % sous ${at(0.95)} ms, 99 % sous ${at(0.99)} ms, pire ${at(1)} ms`);
await vite.close();
process.exit(0);
