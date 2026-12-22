// Le seul test automatique : le jeu construit charge, sans erreur, et on garde une capture.
// Utilise le Chrome installé (ou CHROME_PATH). Capture : captures/smoke.png
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const SHOT = 'captures/smoke.png';
const errors = [];
let server;
let browser;
try {
  server = await preview({ preview: { port: 4179, strictPort: false, open: false }, logLevel: 'error' });
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console : ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`page : ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} : ${r.url()}`); });
  await page.goto(url);
  await page.waitForSelector('html[data-ready="1"]', { state: 'attached', timeout: 30000 })
    .catch(() => errors.push('le jeu ne démarre pas en 30 s'));
  await page.waitForTimeout(1000);
  mkdirSync('captures', { recursive: true });
  await page.screenshot({ path: SHOT });
} catch (error) {
  errors.push(error.message);
} finally {
  await browser?.close();
  await server?.close();
}
if (errors.length) {
  console.error(`Smoke : échec\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`Smoke : OK, capture dans ${SHOT}`);
process.exit(0);
