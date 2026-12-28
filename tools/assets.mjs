// npm run assets : palette, puis tous les scripts Blender de tools/blender/{ville,objets,personnages}/.
// Les fichiers qui commencent par `_` sont des aides et ne sont pas lancés.
// Les recettes de ville/quartiers/ passent ensuite par tools/blender/quartier.mjs, une par une, puis leurs fragments sont fusionnés.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import './palette.mjs';
import { buildAsset } from './asset.mjs';

let failed = 0;
for (const folder of ['ville', 'objets', 'personnages', 'interieurs']) {
  const dir = join('tools/blender', folder);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.py') && !f.startsWith('_')).sort()) {
    try { await buildAsset(join(dir, file)); } catch (error) {
      failed++;
      console.error(error.message);
    }
  }
}
const quartier = (...args) => { if (spawnSync(process.execPath, ['tools/blender/quartier.mjs', ...args], { stdio: 'inherit' }).status !== 0) failed++; };
const recipes = 'tools/blender/ville/quartiers';
if (existsSync(recipes)) {
  for (const file of readdirSync(recipes).filter((f) => f.endsWith('.py') && !f.startsWith('_')).sort()) quartier(file.slice(0, -3));
  quartier('--fusion');
}
if (failed) {
  console.error(`${failed} script(s) en échec.`);
  process.exit(1);
}
