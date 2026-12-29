// Comme tools/check-ville.mjs, mais on entre par sim.ts comme le jeu. BASE : une copie du projet.
import { pathToFileURL } from 'node:url'; import { rmSync } from 'node:fs';
const { rolldown } = await import(pathToFileURL('/Users/baptiste/Desktop/game-solo/node_modules/rolldown/dist/index.mjs').href);
export const ROOT = process.env.BASE ?? '/Users/baptiste/Desktop/game-solo/';
const s = (p) => JSON.stringify(ROOT + 'src/' + p);
const CODE = `import ${s('core/sim.ts')}; export * as MONDE from ${s('core/world/index.ts')}; export { CELL_KINDS, GROUND_KINDS } from ${s('core/types.ts')}; export * as PONT from ${s('core/world/deck.ts')}; export { cellsOf, frontPoint, facing, turnOf } from ${s('core/query.ts')}; export { ASSETS, QUARTERS, VEHICLES } from ${s('data/index.ts')}; export { shapeOf, movePose } from ${s('core/traffic/common.ts')}; export { placeAt } from ${s('core/world/quarters.ts')};`;
export async function charge({ plus = '' } = {}) {
  const file = `/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/coeur-${process.pid}.mjs`;
  const b = await rolldown({ input: 'virtual:v', platform: 'node', cwd: ROOT, logLevel: 'silent', plugins: [{ name: 'v', resolveId: (id) => (id === 'virtual:v' ? id : null), load: (id) => (id === 'virtual:v' ? { code: `${CODE}\n${plus}`, moduleType: 'ts' } : null) }] });
  await b.write({ file, format: 'esm', codeSplitting: false });
  try { return { ville: await import(pathToFileURL(file).href), file }; } finally { rmSync(file, { force: true }); }
}
