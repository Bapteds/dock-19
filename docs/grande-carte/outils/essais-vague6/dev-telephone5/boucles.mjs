// Chaque module en premier : une boucle d'imports qui casse ne se voit que par certaines entrées.
import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
for (const m of ['src/core/phone/meetings.ts', 'src/core/phone/index.ts', 'src/core/contracts/handover.ts', 'src/core/contracts/index.ts', 'src/core/npc/index.ts', 'src/core/npc/venue/waiter.ts', 'src/core/sim.ts', 'src/core/world/index.ts', 'src/core/ai/index.ts', 'src/core/economy/index.ts', 'src/save/migrations.ts', 'src/core/nav/index.ts', 'src/core/traffic/index.ts', 'src/core/combat/index.ts', 'src/core/crime/index.ts']) {
  const s = await createServer({ root: '/Users/baptiste/Desktop/game-solo', configFile: false, logLevel: 'silent', cacheDir: '/private/tmp/claude-501/s/305275674002/scratchpad/dev-telephone5/vite', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' });
  try { await s.ssrLoadModule('/' + m); console.log('ok   ', m); } catch (e) { console.log('ECHEC', m, String(e.message).slice(0, 160)); }
  await s.close();
}
process.exit(0);
