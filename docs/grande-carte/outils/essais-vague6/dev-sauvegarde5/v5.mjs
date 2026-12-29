import { createServer } from 'vite'; import { readFileSync } from 'node:fs';
const v = await createServer({ root: '/Users/baptiste/Desktop/game-solo', configFile: false, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
await v.ssrLoadModule('/src/core/sim.ts'); const { decode } = await v.ssrLoadModule('/src/save/migrations.ts');
try { decode(readFileSync('/Users/baptiste/Desktop/game-solo/tools/saves/v5-prison.json', 'utf8')); console.log('ok'); } catch (e) { console.log(e.stack.slice(0, 900), e.cause?.stack?.slice(0, 900)); }
await v.close(); process.exit(0);
