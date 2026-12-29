import { open } from './serve.mjs';
const { page, close } = await open(5404);
try { console.log(await page.evaluate(async () => { const V = (await import('/src/data/index.ts')).VENUES; const m = ville().map; return JSON.stringify([m.sites.map((s) => [s.id, s.towerId]), m.towers.filter((t) => t.venue).map((t) => [t.id, V[t.id]?.kind]), Object.keys(V).filter((k) => V[k].kind === 'banque')]); })); } finally { await close(); }
