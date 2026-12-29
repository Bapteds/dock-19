import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { rmSync } from 'node:fs';
const { rolldown } = await import(pathToFileURL('/Users/baptiste/Desktop/game-solo/node_modules/rolldown/dist/index.mjs').href);
const [base, ...entrees] = process.argv.slice(2);
for (const e of entrees) { const file = `/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/o-${process.pid}-${e.replace(/\W/g, '_')}.mjs`;
  const b = await rolldown({ input: `${base}/src/core/${e}`, platform: 'node', logLevel: 'silent' }); await b.write({ file, format: 'esm', codeSplitting: false });
  try { await import(pathToFileURL(file).href); console.log('ok   ', e); } catch (x) { console.log('CASSE', e, x.message); } rmSync(file); }
process.exit(0);
