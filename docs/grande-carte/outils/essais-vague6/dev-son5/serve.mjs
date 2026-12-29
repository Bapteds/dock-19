import { chromium } from '/Users/baptiste/Desktop/game-solo/node_modules/playwright-core/index.mjs';
import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
import { readFileSync } from 'node:fs';
const here = '/private/tmp/claude-501/s/305275674002/scratchpad/dev-son5', root = here + '/proj'; process.chdir(root);
export async function open(port) {
  const vite = await createServer({ root, configFile: false, cacheDir: here + '/cache', logLevel: 'error', server: { port, strictPort: true, hmr: false, watch: null, fs: { allow: [root, here, '/Users/baptiste/Desktop/game-solo/node_modules'] } } });
  await vite.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true }), page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.text())); page.on('pageerror', (e) => console.log('[erreur]', e.message));
  await page.route('**/vide.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' }));
  await page.goto('http://localhost:' + port + '/vide.html');
  await page.addScriptTag({ type: 'module', content: readFileSync(here + '/lib.js', 'utf8') });
  await page.waitForFunction(() => window.pret, null, { timeout: 90000 });
  return { page, close: async () => { await browser.close(); await vite.close(); } };
}
