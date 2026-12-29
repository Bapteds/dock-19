// Partie jouée avec de vraies touches et une vraie souris. Le script ne place que le départ.
import { chromium } from '/Users/baptiste/Desktop/game-solo/node_modules/playwright-core/index.mjs';
import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
import { mkdirSync, appendFileSync } from 'node:fs'; import { join } from 'node:path';
const ROOT = '/Users/baptiste/Desktop/game-solo', ICI = import.meta.dirname;
export async function partie(nom, joue, { duree = 200 } = {}) {
  const dir = join(ICI, nom); mkdirSync(dir, { recursive: true }); const errs = [], t0 = Date.now();
  const dit = (...a) => { const l = `[${((Date.now() - t0) / 1000).toFixed(0)}s] ` + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); console.log(l.slice(0, 9000)); };
  const server = await createServer({ root: join(ICI, process.env.COPIE ?? 'copie'), cacheDir: join(ICI, 'vite' + (process.env.COPIE ?? '')), server: { port: 5261, strictPort: true, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' }); await server.listen();
  const browser = await chromium.launchPersistentContext(join(ICI, 'profil_' + (process.env.PROFIL ?? 'rues')), { viewport: { width: 1440, height: 900 }, channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--use-angle=metal'] });
  const garde = setTimeout(() => { dit('COUPE : trop long'); shot('coupe').finally(() => process.exit(2)); }, duree * 1000);
  const page = browser.pages()[0] ?? await browser.newPage(), wait = (ms) => page.waitForTimeout(ms);
  page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url().slice(-90)); }); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 500)); }); page.on('pageerror', (e) => errs.push('page ' + (e.stack ?? e.message).slice(0, 600)));
  const shot = async (n) => { await page.screenshot({ path: join(dir, n + '.png') }).catch(() => {}); dit('photo', n); };
  const js = (f, a) => page.evaluate(f, a), tenus = new Set();
  const tient = async (ks) => { for (const k of [...tenus]) if (!ks.includes(k)) { await page.keyboard.up(k); tenus.delete(k); } for (const k of ks) if (!tenus.has(k)) { await page.keyboard.down(k); tenus.add(k); } };
  const tape = async (k, ms = 70) => { await page.keyboard.down(k); await wait(ms); await page.keyboard.up(k); await wait(90); };
  const txt = (s) => js((s) => [...document.querySelectorAll(s)].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | '), s);
  const pres = () => js(() => { const el = [...document.querySelectorAll('.pres p.invite:not(.autre):not(.menace)')].map((e) => (e.classList.contains('refus') ? 'REFUS ' : '') + e.innerText.replace(/\s+/g, ' ')).at(-1); return el ?? ''; });
  const outils = async () => js(async () => {
    const [W, C, P, N] = await Promise.all(['/src/core/world/index.ts', '/src/core/city/clock.ts', '/src/core/player/index.ts', '/src/core/npc/index.ts'].map((p) => import(p)));
    const m = clan.api.map; Object.assign(window, { W, C, P, N, M: m, S: () => clan.api.getState(), me: () => S().mission?.units.find((u) => u.manId === -1), plan: () => W.sheetOf(S(), m)?.plan });
    window.T = m.towers.find((t) => t.id === 'corniche_bloc_immeuble_1');
    window.heure = () => C.clockOf(S().time.now).hour.toFixed(2);
    if (!window.ecoute) { window.ecoute = true; addEventListener('keydown', () => { if (window.vuA) { const d = (performance.now() - vuA) / 1000; window.retard = (window.retard ?? d) * 0.4 + d * 0.6; window.vuA = 0; } }, true); } window.journal ??= []; window.flics ??= {}; const sim = clan.sim(); if (sim.suivi) return; sim.suivi = true; const up = sim.update.bind(sim);
    window.PF = { pas: [], img: [], app: [], z: 0 }; { let l = performance.now(); const f = (n) => { PF.img.push(n - l); l = n; PF.app.push(clan.renderer.stats().calls); requestAnimationFrame(f); }; requestAnimationFrame(f); } window.ACC = 0; window.AIDE = null; const up2 = (dt) => { window.AIDE?.(); const ev = up(dt); if (ACC && dt > 0) { const h = performance.now(); for (let i = 0; i < ACC && performance.now() - h < 45 && S().phase !== 'bilan'; i++) { window.AIDE?.(); for (const e of up(0.05001)) ev.push(e); } } return ev; };
      sim.update = (dt) => { const k0 = sim.state.time.tick, h0 = performance.now(), ev = up2(dt), k1 = sim.state.time.tick - k0; for (const e of ev) if (e.type === 'greeted') { window.GR = e.unitId; (window.GRS ??= []).push([e.unitId, e.warm]); } if (k1 > 0) PF.pas.push((performance.now() - h0) / k1); const s = sim.state, t = s.mission?.elapsed ?? 0;
      for (const e of ev) if (/neighbour|alarm|call_|police|guard|home_|floor|tower_door|lock_res|npc_alert|arrest|outing|sortie|mission_end|phase|case_|good_|furniture|command_rej|npc_state|mind_ch|found|vehicle_ent|resources_ch|dirty_ch|taxi_|racket_|street_event|city_event|pay_|payday/.test(e.type) && !/district|place/.test(e.type)) journal.push(`${t.toFixed(1)} ${e.type} ${JSON.stringify(e, (k, v) => (k === 'type' || k === 'pos' ? undefined : v)).slice(1, 170)}`);
      for (const u of s.mission?.units ?? []) if (u.faction === 'police' && !flics[u.id]) { flics[u.id] = { t: +t.toFixed(1), x: Math.round(u.pos.x), z: Math.round(u.pos.z), level: u.pos.level ?? 0, etage: s.homes.sheet?.floor ?? null, heure: heure(), parTrajet: (s.homes.trips ?? []).some((o) => o.unit.id === u.id) || !!u.memo?.voyage }; journal.push(`${t.toFixed(1)} POLICIER ${u.id} ${JSON.stringify(flics[u.id])}`); }
      return ev; };
  });
  const journal = async (titre = '') => { const l = await js(() => window.journal?.splice(0) ?? []); if (l.length) dit(titre + '\n   ' + l.join('\n   ')); return l; };
  const etat = () => js(() => { const s = S(), u = me(), a = s.homes.active; return { h: heure(), phase: s.phase, pos: u && [+u.pos.x.toFixed(1), +u.pos.z.toFixed(1), u.pos.level ?? 0], etage: s.homes.sheet?.floor ?? null, pv: u?.hp, vie: u?.life, active: a && { home: a.homeId.slice(-3), par: a.enteredBy, alarme: a.alarm, police: a.policeAt && Math.round(a.policeAt - s.time.now), pris: a.taken, tache: a.task?.kind }, police: s.police.level, patrouille: s.mission?.memo.police_a ?? null, statut: s.player.status.kind, sac: s.player.bag.length, trajets: (s.homes.trips ?? []).map((t) => [t.unit.faction, t.from, t.to, t.by]) }; });
  /** Marche au clavier jusqu'à un point : `ou` est une expression lue dans la page. */
  const marche = async (ou, { court = false, tol = 0.55, max = 40, stop = null, accroupi = false } = {}) => {
    const fin = Date.now() + max * 1000; let bloque = 0, vieux = null, r;
    while (Date.now() < fin) {
      r = await js(([ou, tol]) => { const u = me(), to = typeof ou === 'string' ? eval(ou) : ou; if (!u || !to) return { faute: 'plus de personnage ou de but' }; const d = Math.hypot(to.x - u.pos.x, to.z - u.pos.z); if (d < tol) return { fini: true, d };
        const pts = (W.findPath(S(), M, u.pos, to) ?? [to]).slice(); if (!pts.length || Math.hypot(pts.at(-1).x - to.x, pts.at(-1).z - to.z) > 0.1) pts.push(to); while (pts.length > 1 && Math.hypot(pts[0].x - u.pos.x, pts[0].z - u.pos.z) < 0.45) pts.shift();
        const p = pts[0], y = clan.renderer.cameraYaw(), s = Math.sin(y), c = Math.cos(y), l = Math.hypot(p.x - u.pos.x, p.z - u.pos.z) || 1; let best = -9, keys = [];
        for (const [r, h, k] of [[1, 0, ['KeyD']], [-1, 0, ['KeyA']], [0, 1, ['KeyW']], [0, -1, ['KeyS']], [1, 1, ['KeyD', 'KeyW']], [1, -1, ['KeyD', 'KeyS']], [-1, 1, ['KeyA', 'KeyW']], [-1, -1, ['KeyA', 'KeyS']]]) { const n = Math.hypot(r, h), q = (((r * c - h * s) / n) * (p.x - u.pos.x) + ((-r * s - h * c) / n) * (p.z - u.pos.z)) / l; if (q > best) { best = q; keys = k; } }
        return { keys, d, x: u.pos.x, z: u.pos.z, vie: u.life }; }, [ou, tol]);
      if (r.fini || r.faute) break; if (stop && (await stop())) { r.arret = true; break; }
      if (vieux && Math.hypot(vieux.x - r.x, vieux.z - r.z) < 0.03) bloque++; else bloque = 0; vieux = r;
      let k = r.keys; if (bloque > 12) { k = [['KeyA'], ['KeyW'], ['KeyD'], ['KeyS']][Math.floor(bloque / 6) % 4]; }
      await tient([...k, ...(court ? ['ShiftLeft'] : []), ...(accroupi ? ['KeyC'] : [])]); await wait(court ? 30 : 45);
    }
    await tient([]); await wait(120); if (!r?.fini) if (max > 3) dit('MARCHE inachevee', typeof ou === 'string' ? ou.slice(0, 60) : ou, r); return !!r?.fini;
  };
  /** T jusqu'à lire le bon choix, puis E. */
  const agir = async (re, { essais = 14, appuie = true } = {}) => { const vus = []; for (let i = 0; i < essais; i++) { const t = await pres(); if (re.test(t)) { if (/^REFUS/.test(t)) dit('refuse', t); if (appuie) { await tape(/^T /.test(t) ? 'KeyT' : 'KeyE'); } return t; } vus.push(t); await tape('KeyT'); await wait(60); } dit('INTROUVABLE', String(re), [...new Set(vus)]); return null; };
  const crochete = async ({ rate = 0 } = {}) => { let n = 0; for (;;) { const r = await page.waitForFunction((rate) => { const s = S(), l = s.homes.active?.lock ?? s.homes.hall?.lock; if (!l) return 'fini'; const w = l.width / 2, g = Math.abs(W.needleAt(l, s.time.now + 0.065) - l.center), ok = rate ? g > w * 1.6 : g < w * 0.5; if (ok) window.vuA = performance.now(); return ok ? 'appuie' : false; }, n < rate, { polling: 'raf', timeout: 9000 }).then((h) => h.jsonValue()).catch(() => 'delai'); if (r !== 'appuie') return n + ' ' + r; await page.keyboard.press('KeyE'); n++; await wait(350); } };
  const attend = async (f, s = 20, a) => { for (let i = 0; i < s * 5; i++) { if (await js(f, a)) return true; await wait(200); } return false; };
  const annonces = new Map(); const lit = async () => { for (const x of (await txt('.annonce, .message, .annonces > *')).split(' | ')) if (x) { const n = Date.now(), d = annonces.get(x) ?? 0; annonces.set(x, n); if (n - d > 4000) dit('A L\'ECRAN :', x); } };
  const veille = setInterval(() => { lit().catch(() => {}); }, 350);
  const charge = async (suite) => { await page.waitForSelector('html[data-ready="1"]', { state: 'attached', timeout: 90000 }); await wait(400); if (suite) await js(() => clan.api.continueGame()); else await js(async () => { await clan.api.newGame(); }); await wait(1200); await outils(); };
  /** Départ : à pied à `x` m de la porte, à l'heure voulue. Seule partie écrite par script. */
  const depart = async ({ h = 14, loin = 9, hommes = 0, outils: ids = ['crochets', 'gants'], vide = null, plein = false } = {}) => {
    await js(async ([hommes]) => { const s = S(); s.phone.nextIncidentAt = Infinity; if (hommes) { window.hommes = s.men.filter((c) => c.id !== -1 && (c.status?.kind ?? 'libre') !== 'mort').slice(0, hommes).map((c) => { c.equipment.arme = null; return c.id; }); } clan.api.dispatch({ type: 'enter_city', streetId: M.hideout.streetId, followerIds: window.hommes ?? [] }); }, [hommes]); await wait(1200);
    await js(() => { for (const o of S().mission.units.filter((o) => o.faction === 'equipe')) { o.pos = { ...T.door }; o.prevPos = { ...T.door }; o.path = []; o.order = null; } clan.api.dispatch({ type: 'set_paused', paused: false }); }); await wait(700);
    dit(await js(([h, loin, ids, vide]) => { const s = S(); let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - h) > 0.02 && k++ < 90000) s.time.now += 0.1; s.player.supplies = [...new Set([...s.player.supplies, ...ids])];
      if (vide) for (const f of vide) for (const r of N.residentsOf(T.id + '/' + f)) s.people.list[r.id] = { memories: [], ...(s.people.list[r.id] ?? {}), fate: 'hopital', until: null };
      const d = T.door, c = T.center ?? d, l = Math.hypot(d.x - c.x, d.z - c.z) || 1, u = me(), eq = s.mission.units.filter((o) => o.faction === 'equipe'); let p = null; for (let r = loin; r > 2 && !p; r -= 0.5) for (let a = 0; a < 6.28 && !p; a += 0.4) { const q = { x: d.x + ((d.x - c.x) / l) * 2 + Math.sin(a) * r, z: d.z + ((d.z - c.z) / l) * 2 + Math.cos(a) * r }; if (W.isWalkable(s, M, { cx: Math.floor(q.x), cz: Math.floor(q.z) }) && (W.findPath(s, M, q, d)?.length ?? 0)) p = q; }
      eq.forEach((o, i) => { const q = { x: p.x + i * 0.8, z: p.z + i * 0.5 }; o.pos = { ...q }; o.prevPos = { ...q }; o.path = []; o.order = null; }); return { heure: heure(), porte: d, depart: p, equipe: eq.map((o) => o.name), armes: u.weapon.id }; }, [h, loin, ids, vide]));
    if (process.env.BEAU) { await js(() => Object.assign(S().city.weather, { current: 'degage', next: 'degage', changesAt: S().time.now + 4000, wet: 0 })); dit('TRICHE temps degage'); } await js(() => clan.api.dispatch({ type: 'set_paused', paused: false })); await wait(1200);
    for (let k = 0; k < 4 && (await js(() => me().weapon.id)) !== 'poings'; k++) { await tape('Digit4'); await wait(400); } dit('arme', await js(() => me().weapon.id)); };
  const perf0 = () => js(() => { PF.pas = []; PF.img = []; PF.app = []; clan.renderer.usage?.(true); });
  const perf = async (nom) => dit('PERF', nom, await js(() => { const m = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1), c = (l, q) => [...l].sort((a, b) => a - b)[Math.floor(l.length * q)] ?? 0, r = (x) => +x.toFixed(2), u = clan.renderer.usage(); return { images: PF.img.length, ips: r(1000 / m(PF.img)), pireImageMs: r(Math.max(0, ...PF.img)), image99: r(c(PF.img, .99)), appelsMoyen: r(m(PF.app)), appelsMax: Math.max(0, ...PF.app), pasMoyenMs: r(m(PF.pas)), pas99: r(c(PF.pas, .99)), pirePasMs: r(Math.max(0, ...PF.pas)), restent: u.restent, attente: u.attente }; }));
  const G = { perf, perf0, page, js, wait, shot, dit, tient, tape, txt, pres, journal, etat, marche, agir, crochete, attend, charge, depart, outils };
  try { await page.addInitScript(() => localStorage.setItem('clan.reglages', JSON.stringify({ quality: 'haute', masterVolume: 0 }))); await page.goto(server.resolvedUrls.local[0]); await charge(!!process.env.SUITE); await joue(G); }
  catch (e) { dit('ERREUR', e.stack ?? String(e)); await shot('erreur'); }
  await journal('fin'); clearInterval(veille); clearTimeout(garde); dit('fautes console', [...new Set(errs)].slice(0, 6)); await browser.close(); await server.close(); process.exit(0);
}
