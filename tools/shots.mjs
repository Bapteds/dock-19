// node tools/shots.mjs : captures du jeu en vrai Chrome, là où on veut, à l'heure qu'on veut. Un seul navigateur, une seule partie.
//   node tools/shots.mjs --sortie=dossier "nom=rond_point x=110 z=-95 vue=60 h=13" "nom=pont x=0 z=-290 vue=80 h=22 temps=pluie"
//   vue : hauteur visible en mètres (11 à 84) ; tours=1 : quarts de tour ; carte=1 : la grande carte ouverte ; ui=1 : garde l'interface
//   avance=8 : secondes de simulation avant la photo ; telephone=1 : la carte du téléphone
//   --script=fichier.mjs : après les lieux, `export default async ({ page, shot, wait }) => {}`
//   --sauvegarde=fichier.json : part de cette partie au lieu d'une neuve
// Le serveur est à lui, sur un port libre. Rend les erreurs de la page, et sort en échec s'il y en a.
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const spots = args.filter((a) => !a.startsWith('--')).map((a) => Object.fromEntries(a.trim().split(/\s+/).map((p) => p.split('='))));
const dir = resolve(opt.sortie ?? 'captures/lieux'), wait = (ms) => new Promise((r) => setTimeout(r, ms)), errors = [];
mkdirSync(dir, { recursive: true });
// Les gestes de `measure.mjs`, tels quels.
const source = readFileSync(join(ROOT, 'tools/measure.mjs'), 'utf8'), from = source.indexOf('function helpers() {'), helpers = source.slice(from, source.indexOf('\n}\n', from) + 2);

const door = {
  name: 'porte-de-service', enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/src/app/game.ts')) return null;
    if (!code.includes('sim: () => sim }')) this.error('La ligne `window.clan` de src/app/game.ts a changé');
    return `import { createContext as mCtx } from '../core/sim';\nimport { spawnVehicle as mSpawn } from '../core/traffic';\nimport { clockOf as mClock } from '../core/city';\nimport { isWalkable as mWalk } from '../core/world';\n${code.replace('sim: () => sim }', 'sim: () => sim, createContext: mCtx, spawnVehicle: mSpawn, clockOf: mClock, isWalkable: mWalk }')}`;
  },
};
const server = await createServer({ root: ROOT, plugins: [door], cacheDir: join(tmpdir(), 'clan-lieux'), server: { port: 5211, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
await server.listen();
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(opt.dpr ?? 1) });
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /WebGL|THREE|Sol/.test(m.text()))) errors.push(`console : ${m.text().slice(0, 1200)}`); });
  page.on('pageerror', (e) => errors.push(`page : ${e.stack ?? e.message}`));
  await page.addInitScript(() => localStorage.setItem('clan.reglages', JSON.stringify({ quality: 'haute', masterVolume: 0 })));
  if (opt.sauvegarde) await page.addInitScript((t) => { if (!localStorage.getItem('clan.sauvegarde.auto')) localStorage.setItem('clan.sauvegarde.auto', t); }, readFileSync(resolve(opt.sauvegarde), 'utf8'));
  const t0 = Date.now();
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('html[data-ready="1"]', { state: 'attached', timeout: 60000 });
  console.log(`prêt en ${Date.now() - t0} ms`);
  await page.evaluate((load) => (load ? clan.api.continueGame() : clan.api.newGame()), !!opt.sauvegarde);
  await wait(1500);
  await page.evaluate(`window.mesure = { on: false, steps: [] }; (${helpers})()`);
  const shot = async (name) => { await page.screenshot({ path: join(dir, `${name}.png`) }); console.log(`${join(dir, name)}.png`); };
  const view = async (metres) => {
    await page.evaluate(() => { for (let i = 0; i < 80; i++) clan.renderer.zoomCamera(1); });
    let left = Math.log(metres / 11) / 0.14;
    while (left > 0) { await page.evaluate((d) => clan.renderer.zoomCamera(-d), Math.min(4, left)); left -= 4; }
  };
  if (spots.length || opt.script) await page.evaluate(() => { O.immortels = true; O.chaleur = 0; if (!clan.api.getState().mission) clan.api.dispatch({ type: 'enter_city', streetId: clan.api.map.hideout.streetId, followerIds: [] }); });
  await wait(1200);
  const hide = await page.addStyleTag({ content: '#ui { visibility: hidden !important }' });
  for (const s of spots) {
    await page.evaluate(([h, w, x, z, sec, turns]) => {
      O.meteo = [w, w === 'degage' ? 0 : 1]; if (h !== null) O.heure(h);
      O.place(x, z); O.avance(sec);
      for (let i = 0; i < turns; i++) clan.renderer.rotateCamera(1);
    }, [s.h === undefined ? null : Number(s.h), s.temps ?? 'degage', Number(s.x), Number(s.z), Number(s.avance ?? 3), Number(s.tours ?? 0)]);
    await view(Number(s.vue ?? 45));
    if (s.ui || s.carte || s.telephone) await hide.evaluate((e) => { e.disabled = true; });
    if (s.carte) await page.keyboard.press('KeyM');
    if (s.telephone) {
      await page.evaluate(() => { const { phone } = clan.sim().state; Object.assign(phone, { on: true, battery: 100, call: null, nextIncidentAt: Infinity }); if (!phone.out) clan.api.dispatch({ type: 'phone_out', out: true }); });
      await wait(900);
      const plan = page.locator('.tel-applis button', { hasText: /plan|carte/i });
      if (!(await plan.count())) await page.evaluate(() => document.querySelector('.tel-suite')?.click());
      await wait(300);
      if (await plan.count()) await plan.first().evaluate((b) => b.click()); else errors.push('Téléphone : application de la carte introuvable');
    }
    await wait(2500);
    // Plus aucune version simple ni fondu à l'image ; 5 s au plus.
    await page.waitForFunction(() => { const u = clan.renderer.usage(); return !u.restent && !u.fondu; }, null, { timeout: 5000 }).catch(() => {});
    await shot(s.nom ?? `lieu_${spots.indexOf(s)}`);
    if (s.carte) await page.keyboard.press('KeyM');
    if (s.telephone) await page.evaluate(() => clan.api.dispatch({ type: 'phone_out', out: false }));
    await hide.evaluate((e) => { e.disabled = false; });
    console.log(JSON.stringify(await page.evaluate(() => { const r = clan.renderer.stats(); return { appels: r.calls, triangles: r.triangles, echelle: r.scale }; })));
  }
  if (opt.script) { await hide.evaluate((e) => { e.disabled = true; }); await (await import(pathToFileURL(resolve(opt.script)).href)).default({ page, shot, wait, view }); }
} catch (e) { errors.push(e.stack ?? String(e)); } finally { await browser.close(); await server.close(); }
if (errors.length) { console.error(`${errors.length} erreur(s)\n- ${[...new Set(errors)].slice(0, 12).join('\n- ')}`); process.exit(1); }
process.exit(0);
