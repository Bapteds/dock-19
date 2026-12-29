import { rolldown } from '/Users/baptiste/Desktop/game-solo/node_modules/rolldown/dist/index.mjs';
const b = await rolldown({ input: './entry.ts', platform: 'node' });
await b.write({ file: './core.mjs', format: 'esm', sourcemap: 'inline' });
