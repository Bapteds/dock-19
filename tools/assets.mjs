// npm run assets : palette, puis tous les scripts Blender de tools/blender/{ville,objets,personnages}/.
// Les fichiers qui commencent par `_` sont des aides et ne sont pas lancés.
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
if (failed) {
  console.error(`${failed} script(s) en échec.`);
  process.exit(1);
}
