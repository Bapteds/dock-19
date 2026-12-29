// node tools/saves/chrome.mjs [--captures=dossier] : la sauvegarde dans un vrai Chrome sans fenêtre, avec un profil jetable et un serveur à lui.
// Conversion d'une vraie partie version 6, Chrome tué net en pleine écriture, IndexedDB refusé, retour en arrière. La partie d'un vrai
// navigateur n'est jamais touchée : profil neuf dans un dossier temporaire, port 5231.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), SAVES = fileURLToPath(new URL('.', import.meta.url)), KEY = 'clan.sauvegarde.auto';
const shots = process.argv.find((a) => a.startsWith('--captures='))?.slice(11), old = readFileSync(join(SAVES, 'v6-reelle-avant-grande-carte.json'), 'utf8'), upstairs = readFileSync(join(SAVES, 'v7-essai-etage.json'), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), cash = JSON.parse(old).state.resources.money;
let bad = 0; const ok = (good, text, more = '') => { if (!good) bad++; console.log(`${good ? 'ok   ' : 'ECHEC'} ${text}${more !== '' ? ` : ${more}` : ''}`); return good; };
if (shots) mkdirSync(shots, { recursive: true });
const server = await createServer({ root: ROOT, cacheDir: join(tmpdir(), 'clan-save-chrome'), server: { port: 5231, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
await server.listen();
const url = server.resolvedUrls.local[0], profile = mkdtempSync(join(tmpdir(), 'clan-profil-'));
const open = async (dir, setup) => {
  const ctx = await chromium.launchPersistentContext(dir, { ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), headless: true, viewport: { width: 1280, height: 800 }, args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
  const page = ctx.pages()[0] ?? await ctx.newPage(), faults = []; page.on('pageerror', (e) => faults.push(e.message));
  if (setup) await page.addInitScript(setup.run, setup.arg);
  await page.goto(url); await page.waitForSelector('html[data-ready="1"]', { state: 'attached', timeout: 90000 });
  return { ctx, page, faults };
};
/** Tue Chrome comme le ferait une panne : aucun `pagehide`, rien n'est rangé. */
const kill = async (page, dir) => { const { execSync } = await import('node:child_process'); try { execSync(`pkill -9 -f -- "--user-data-dir=${dir}"`); } catch { /* déjà parti */ } await wait(800); };
const seed = (raw) => ({ run: ([k, t]) => { if (!localStorage.getItem('essai.semé')) { localStorage.setItem('essai.semé', '1'); localStorage.setItem('clan.reglages', '{"masterVolume":0}'); localStorage.setItem(k, t); } }, arg: [KEY, raw] });
const go = (page) => page.evaluate(async () => { const r = await clan.api.continueGame(); return { status: r.status, recovered: r.recovered, money: clan.sim()?.state.resources.money, men: clan.sim()?.state.men.length }; });
const stock = (page) => page.evaluate(async (k) => { const raw = localStorage.getItem(k), list = await clan.store.backups('auto'); return { version: JSON.parse(raw).version, size: raw.length, list, copies: await Promise.all(list.map((b) => clan.store.backup(b.id))) }; }, KEY);
try {
  { let { page, faults } = await open(profile, seed(old)); let r = await go(page); ok(r.status === 'ok' && Math.abs(r.money - cash) < 1000 && r.men === JSON.parse(old).state.men.length, 'vraie partie version 6 convertie', JSON.stringify(r));
    await wait(1500); await page.evaluate(() => clan.api.saveNow()); let s = await stock(page); ok(s.version === 7 && s.copies.includes(old), 'écrite en version 7, l\'ancienne gardée au caractère près', `${Math.round(s.size / 1024)} Ko, ${s.list.map((b) => b.why)}`);
    if (shots) await page.screenshot({ path: join(shots, 'convertie.png') }); ok(!faults.length, 'aucune erreur de page', faults[0]);
    // Coupé en pleine écriture, plusieurs fois, à des moments différents.
    for (const ms of [0, 3, 12, 40, 150]) { await page.evaluate(() => { let n = 0; window.boucle = setInterval(() => { clan.sim().state.stats.essai_coupure = ++n; void clan.store.save('auto', clan.sim().state); }, 1); }); await wait(300 + ms); await kill(page, profile); ({ page } = await open(profile)); r = await go(page); s = await stock(page); ok(r.status === 'ok' && r.men > 0 && s.copies.includes(old), `Chrome tué en pleine écriture, ${ms} ms : la partie s'ouvre, la copie est là`, JSON.stringify(r)); }
    await page.evaluate(async () => { await clan.api.quitToMenu(); const [b] = (await clan.store.backups('auto')).filter((x) => x.why === 'v7'); await clan.store.restore('auto', b.id); });
    await page.reload(); await page.waitForSelector('html[data-ready="1"]', { state: 'attached', timeout: 90000 }); r = await go(page); s = await stock(page); ok(r.status === 'ok' && s.copies.includes(old) && s.list.some((b) => b.why === 'retour'), 'retour en arrière, partie quittée gardée', s.list.map((b) => `${b.why} ${Math.round(b.money)}`).join()); await page.context().close(); }
  // Chrome tué pendant la toute première conversion. Il ne range `localStorage` sur le disque que toutes les quelques secondes : avant, c'est l'ancienne qui reste.
  for (const [ms, once] of [[0], [20], [60], [400], [3000], [1500, true]]) {
    const dir = mkdtempSync(join(tmpdir(), 'clan-profil-')); let { page } = await open(dir, seed(old)); await wait(6000);
    const work = page.evaluate(async ([k, once]) => { const r = await clan.store.load('auto'); let n = 0; do { await clan.store.save('auto', r.file.state); await new Promise((f) => setTimeout(f, 30)); } while (!once || ++n < 3); return JSON.parse(localStorage.getItem(k)).version; }, [KEY, !!once]).catch(() => null);
    if (once) ok(await work === 7, 'convertie et écrite trois fois'); await wait(ms); await kill(page, dir); ({ page } = await open(dir));
    const raw = await page.evaluate((k) => localStorage.getItem(k), KEY), seen = await page.evaluate(async () => (await clan.store.load('auto')).migratedFrom), r = await go(page), s = await stock(page);
    ok(r.status === 'ok' && r.money >= cash - 1 && s.copies.includes(old) && (!once || seen === null), `Chrome tué ${ms} ms après ${once ? 'trois sauvegardes' : 'le début de la conversion'}`, `sur le disque ${raw === old ? 'l\'ancienne partie' : 'la nouvelle'}, rouverte ${seen === null ? 'la nouvelle' : 'l\'ancienne'}`); await page.context().close(); rmSync(dir, { recursive: true, force: true });
  }
  // Joueur à l'étage d'un immeuble disparu.
  { const dir = mkdtempSync(join(tmpdir(), 'clan-profil-')), { page, faults } = await open(dir, seed(upstairs)); const r = await go(page); await wait(2500); const at = await page.evaluate(() => { const s = clan.sim().state, u = s.mission?.units.find((x) => x.manId === -1); return u && { ...u.pos, sheet: s.homes.sheet ?? null }; }); ok(r.status === 'ok' && at && !at.level && !at.sheet && !faults.length, 'enregistré à l\'étage d\'un immeuble disparu : dehors, au sol', JSON.stringify(at) + (faults[0] ?? '')); if (shots) await page.screenshot({ path: join(shots, 'etage-disparu.png') }); await page.context().close(); rmSync(dir, { recursive: true, force: true }); }
  // IndexedDB refusé.
  { const dir = mkdtempSync(join(tmpdir(), 'clan-profil-')), s0 = seed(old), { page } = await open(dir, { run: ([k, t]) => { Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('non', 'SecurityError'); } }); if (!localStorage.getItem('essai.semé')) { localStorage.setItem('essai.semé', '1'); localStorage.setItem(k, t); } }, arg: s0.arg }); const r = await go(page); await page.evaluate(() => clan.api.saveNow()); const s = await stock(page), say = await page.evaluate(() => clan.store.warning()); ok(r.status === 'ok' && s.version === 7 && s.copies.includes(old) && !!say, 'IndexedDB refusé : convertie, copie gardée, joueur prévenu', say); await page.context().close(); rmSync(dir, { recursive: true, force: true }); }
} catch (e) { bad++; console.error(e); }
rmSync(profile, { recursive: true, force: true }); await server.close(); console.log(bad ? `${bad} ECHECS` : 'TOUT PASSE'); process.exit(bad ? 1 : 0);
