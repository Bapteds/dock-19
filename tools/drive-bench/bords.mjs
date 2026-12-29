// Objets fixes au bord de la chaussée : place prise dans la grille (cases de 1 m) contre taille dessinée.
//   node tools/drive-bench/bords.mjs
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const root = join(import.meta.dirname, '../..'), { createServer } = await import(join(root, 'node_modules/vite/dist/node/index.js'));
const vite = await createServer({ root, configFile: false, cacheDir: join(tmpdir(), 'clan-banc'), server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
const { getMap, isWalkable } = await vite.ssrLoadModule('/src/core/world/index.ts'), { ASSETS } = await vite.ssrLoadModule('/src/data/index.ts'), { createNewGame } = await vite.ssrLoadModule('/src/core/sim.ts');
const map = getMap(), s = createNewGame(1), at = (x, z) => (map.ground[(z - map.z0) * map.width + x - map.x0] === 0 ? 'route' : 'autre');
const by = {};
for (const o of map.objects) {
  const { cx, cz, w, d } = o.rect; let solid = false, onRoad = false, near = false;
  for (let z = cz; z < cz + d; z++) for (let x = cx; x < cx + w; x++) { if (map.cells[(z - map.z0) * map.width + x - map.x0] !== 0) solid = true; if (at(x, z) === 'route') onRoad = true; }
  for (let z = cz - 1; z <= cz + d; z++) for (let x = cx - 1; x <= cx + w; x++) if (at(x, z) === 'route') near = true;
  if (!solid || !(near || onRoad)) continue;
  const a = ASSETS[o.asset], e = (by[o.asset] ??= { n: 0, chaussee: 0, cases: `${w}x${d}`, dessin: `${a.size[0]}x${a.size[2]}`, trop: 0 });
  e.n++; if (onRoad) e.chaussee++; e.trop = Math.max(0, (Math.min(w, d) - Math.min(a.size[0], a.size[2])) / 2);
}
console.table(by);
await vite.close(); process.exit(0);
