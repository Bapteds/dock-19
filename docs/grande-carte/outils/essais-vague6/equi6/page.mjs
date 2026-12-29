import { createRequire } from 'node:module'; const R = createRequire('/Users/baptiste/Desktop/game-solo/package.json');
let pw; try { pw = R('playwright'); } catch { pw = R('playwright-core'); }
const { preview } = await import('/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js');
const s = await preview({ root: '/Users/baptiste/Desktop/game-solo', configFile: false, build: { outDir: process.argv[2] }, preview: { port: 4987, host: '127.0.0.1' }, logLevel: 'error' });
const b = await pw.chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.goto('http://127.0.0.1:4987/', { waitUntil: 'commit' }); await p.waitForTimeout(15000);
console.log('erreurs :', errs.slice(0, 4), '| texte :', (await p.innerText('body', { timeout: 60000 })).slice(0, 120).replace(/\n/g, ' / ')); await b.close(); process.exit(0);
