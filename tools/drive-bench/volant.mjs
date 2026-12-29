// Conduite dans Chrome avec de vraies touches (W, A, S, D, Maj). Serveur et profil à part, sur le port 5473.
//   node tools/drive-bench/volant.mjs [secondes par trajet]   Résultats et images dans captures/conduite/
// Le conducteur est un robot : il lit la place de la voiture avec 120 ms de retard et tient des touches, comme une personne.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), ROOT = join(here, '../..'), OUT = join(ROOT, 'captures/conduite'), PORT = 5473;
const need = createRequire(join(ROOT, 'package.json'));
const { chromium } = need('playwright-core');
const { createServer } = await import(join(ROOT, 'node_modules/vite/dist/node/index.js'));
mkdirSync(join(OUT, 'vues'), { recursive: true });
const vite = await createServer({ root: ROOT, configFile: false, base: './', cacheDir: join(tmpdir(), 'clan-volant'), server: { port: PORT, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
await vite.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('page: ' + e.message));
const SECONDS = Number(process.argv[2] ?? 85);
const stop = async (code) => { await browser.close(); await vite.close(); process.exit(code); };
try {
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('html[data-ready="1"]', { state: 'attached', timeout: 120000 });
  await page.evaluate(async () => { await clan.api.newGame(); });
  await page.waitForTimeout(600);
  await page.evaluate(() => clan.api.dispatch({ type: 'enter_city', streetId: clan.api.map.hideout.streetId, followerIds: [] }));
  await page.waitForTimeout(1200);
  await page.evaluate(async () => {
    const [T, S, C, Q, A, G] = await Promise.all(['/src/core/traffic/index.ts', '/src/core/sim.ts', '/src/core/city/clock.ts', '/src/core/query.ts', '/src/data/index.ts', '/src/core/world/index.ts'].map((u) => import(u)));
    const P = window.P = { T, S, C, Q, A, on: false, frames: [], events: [], keys: '' };
    const me = () => clan.api.getState().mission.units.find((u) => u.manId === -1);
    P.me = me;
    P.car = () => { const s = clan.api.getState(); return s.traffic.vehicles.find((v) => v.id === me()?.vehicleId); };
    // Événements de la simulation : lus au passage, rien n'est changé.
    const sim = clan.sim(), update = sim.update.bind(sim);
    sim.update = (dt) => { const e = update(dt); for (const x of e) if (['vehicle_crashed', 'skid', 'unit_run_over', 'command_rejected'].includes(x.type) && (x.vehicleId === undefined || x.vehicleId === me()?.vehicleId)) P.events.push({ t: performance.now(), type: x.type, force: x.force ?? x.speed ?? 0, at: x.pos && [x.pos.x | 0, x.pos.z | 0], what: x.type === 'vehicle_crashed' ? P.hitBy() : '' }); return e; };
    for (const n of ['keydown', 'keyup']) addEventListener(n, (e) => P.events.push({ t: performance.now(), type: n, code: e.code }), true);
    // Contre quoi ? La carrosserie la plus proche à moins de 1 m, sinon l'objet du décor sous le nez.
    P.hitBy = () => {
      const v = P.car(), map = clan.api.map; if (!v) return '?';
      const box = (o) => { const [w, , l] = A.ASSETS[o.model].size, c = Math.max(Math.abs(Math.cos(o.heading)), Math.abs(Math.sin(o.heading))); return [w, l]; };
      const [w, l] = box(v), pts = [-1, 1].flatMap((a) => [-1, 0, 1].map((b) => ({ x: v.pos.x + Math.sin(v.heading) * a * l / 2 + Math.cos(v.heading) * b * w / 2, z: v.pos.z + Math.cos(v.heading) * a * l / 2 - Math.sin(v.heading) * b * w / 2 })));
      if (clan.api.getState().traffic.vehicles.some((o) => o !== v && pts.some((q) => T.bodyDistance(o, q) < 0.9))) return 'voiture';
      const near = (rect) => Math.min(...pts.map((q) => Math.hypot(q.x - Math.max(rect.cx, Math.min(rect.cx + rect.w, q.x)), q.z - Math.max(rect.cz, Math.min(rect.cz + rect.d, q.z)))));
      const best = [...map.objects, ...map.buildings].map((o) => ({ o, d: near(o.rect) })).sort((a, b) => a.d - b.d)[0];
      return best && best.d < 0.9 ? best.o.asset : 'bord';
    };
    P.setup = (model, hour, weather, lane, at) => {
      const s = clan.api.getState(), u = me(), map = clan.api.map;
      s.traffic.vehicles = s.traffic.vehicles.filter((v) => v.id !== u.vehicleId && Q.distance(v.pos, map.roads.lanes[lane].points[0]) > 30); s.traffic.gridVersion++; u.vehicleId = null;
      let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - hour) > 0.03 && k++ < 40000) s.time.now += 0.25;
      Object.assign(s.city.weather, { current: weather, next: weather, changesAt: s.time.now + 1e5 });
      const l = map.roads.lanes[lane], a = l.points[0], b = l.points.at(-1), h = Math.atan2(b.x - a.x, b.z - a.z), n = Math.hypot(b.x - a.x, b.z - a.z);
      const ctx = S.createContext(s, 0.05), pos = { x: a.x + (b.x - a.x) * at / n, z: a.z + (b.z - a.z) * at / n };
      const v = T.spawnVehicle(ctx, { model, pos, heading: h, role: 'equipe', mode: 'conduit', crew: [u] });
      if (!v) return false;
      P.lane = lane; P.path = null; P.rng = 7; P.past = []; P.frames = []; P.events = []; P.stuck = 0; P.back = 0; P.side = 0;
      return true;
    };
    // --- Pilote : suit des voies au hasard (graine fixe), choisit des touches.
    const rand = () => { P.rng = (P.rng * 48271) % 2147483647; return P.rng / 2147483647; };
    P.nextLane = (id) => { const l = clan.api.map.roads.lanes, n = l[id].next.filter((i) => l[i].next.some((j) => l[j].next.length)); return n.length ? n[Math.floor(rand() * n.length)] : null; };
    P.extend = () => {
      const lanes = clan.api.map.roads.lanes; P.path ??= { pts: lanes[P.lane].points.map((p) => ({ x: p.x, z: p.z })), last: P.lane, i: 0 };
      let guard = 0;
      while (P.path.pts.length - P.path.i < 14 && guard++ < 12) { const n = P.nextLane(P.path.last); if (n === null) break; P.path.last = n; P.path.pts.push(...lanes[n].points.slice(1).map((p) => ({ x: p.x, z: p.z }))); }
    };
    P.pilot = (now) => {
      const v = P.car(); if (!v) return '';
      P.extend(); P.past.push({ t: now, x: v.pos.x, z: v.pos.z, h: v.heading, s: v.speed });
      while (P.past.length > 2 && P.past[1].t < now - 120) P.past.shift();
      const e = P.past[0], { pts } = P.path;
      // Place sur le chemin, puis point visé.
      let best = 1e9, bi = P.path.i, bk = 0;
      for (let i = P.path.i; i < Math.min(pts.length - 1, P.path.i + 8); i++) { const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((e.x - a.x) * dx + (e.z - a.z) * dz) / L)), d = Math.hypot(e.x - a.x - dx * k, e.z - a.z - dz * k); if (d < best) { best = d; bi = i; bk = k; } }
      P.path.i = bi; P.off = best;
      const ahead = (m) => { let i = bi, a = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * bk, z: pts[i].z + (pts[i + 1].z - pts[i].z) * bk }; while (i < pts.length - 1) { const b = pts[i + 1], d = Math.hypot(b.x - a.x, b.z - a.z); if (d >= m) return { x: a.x + (b.x - a.x) * m / d, z: a.z + (b.z - a.z) * m / d }; m -= d; a = b; i++; } return a; };
      const s = Math.abs(e.s), look = 4 + s * 0.45, cars = clan.api.getState().traffic.vehicles.filter((o) => o !== v && Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < 32), st = clan.api.getState();
      const need = Math.max(9, s * s / 14 + 7);
      const freeAt = (off) => { for (let m = 3; m < need; m += 1.5) { const a = ahead(m), b = ahead(m + 1), n = Math.hypot(b.x - a.x, b.z - a.z) || 1, q = { x: a.x + (b.z - a.z) / n * off, z: a.z - (b.x - a.x) / n * off }; if (cars.some((o) => T.bodyDistance(o, q) < 1.25) || !G.isWalkable(st, clan.api.map, { cx: Math.floor(q.x), cz: Math.floor(q.z) })) return m; } return need; };
      let off = P.side ?? 0, open = freeAt(off);
      if (open < need || off !== 0) for (const o of [0, 1.5, 3, -1.5, 4.5, -3]) { const f = freeAt(o); if (f > open + 1 || (f >= need && Math.abs(o) < Math.abs(off))) { off = o; open = f; if (f >= need) break; } }
      P.side = off;
      const t0 = ahead(look), t1 = ahead(look + 1), tn = Math.hypot(t1.x - t0.x, t1.z - t0.z) || 1, t = { x: t0.x + (t1.z - t0.z) / tn * off, z: t0.z - (t1.x - t0.x) / tn * off }, alpha = Math.atan2(Math.sin(Math.atan2(t.x - e.x, t.z - e.z) - e.h), Math.cos(Math.atan2(t.x - e.x, t.z - e.z) - e.h));
      const R = A.VEHICLES[v.model].turnRadius, k = 2 * Math.sin(alpha) / look, kmax = Math.min(1 / R, 49 / R / Math.max(1, s * s));
      // Virage à venir : écart de cap entre ici et la distance de freinage.
      const f1 = ahead(s * 0.9 + 5), f2 = ahead(s * 0.9 + 11), g1 = ahead(0), g2 = ahead(3);
      const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(f2.x - f1.x, f2.z - f1.z) - Math.atan2(g2.x - g1.x, g2.z - g1.z)), Math.cos(Math.atan2(f2.x - f1.x, f2.z - f1.z) - Math.atan2(g2.x - g1.x, g2.z - g1.z))));
      const want = Math.min(turn > 0.5 || Math.abs(alpha) > 0.5 ? 7 : 40, open < need ? Math.sqrt(Math.max(0, open - 5) * 14) : 40);
      let keys = '';
      if (Math.abs(v.speed) < 0.8) P.stuck += want > 0.5 ? 1 / 60 : 1 / 240; else P.stuck = 0;
      if (P.stuck > 1.5 && now > P.back) { P.back = now + 1300; P.stuck = 0; P.freed = (P.freed ?? 0) + 1; }
      if (now < P.back) return 'S' + (alpha > 0 ? 'D' : 'A');
      if (s > want + 1.5) keys += 'S'; else if (s < want) keys += 'W';
      if (Math.abs(k) > kmax * 0.35 && Math.abs(alpha) > 0.03) keys += k > 0 ? 'A' : 'D';
      return keys;
    };
    // Bâtiment entre la caméra et un point du sol : marche vers la caméra (43° au-dessus du sol).
    const map = clan.api.map, high = new Float32Array(map.width * map.depth);
    for (const b of map.buildings) for (let z = b.rect.cz; z < b.rect.cz + b.rect.d; z++) for (let x = b.rect.cx; x < b.rect.cx + b.rect.w; x++) high[(z - map.z0) * map.width + x - map.x0] = A.ASSETS[b.asset].size[1];
    P.hidden = (x, z) => { const y = clan.renderer.cameraYaw(), sx = Math.sin(y), cz = Math.cos(y); for (let d = 0.5; d < 45; d += 0.5) { const cx = Math.floor(x + sx * d) - map.x0, c = Math.floor(z + cz * d) - map.z0; if (cx < 0 || c < 0 || cx >= map.width || c >= map.depth) return false; if (high[c * map.width + cx] > d * Math.tan(43 * Math.PI / 180) + 0.3) return true; } return false; };
    const frame = (now) => {
      const v = P.on ? P.car() : null;
      if (v) {
        const a = clan.sim().alpha, x = v.prevPos.x + (v.pos.x - v.prevPos.x) * a, z = v.prevPos.z + (v.pos.z - v.prevPos.z) * a, dh = Math.atan2(Math.sin(v.heading - v.prevHeading), Math.cos(v.heading - v.prevHeading));
        const h = v.prevHeading + dh * a, sp = clan.renderer.project({ x, z }, 0), cam = clan.renderer.cameraTarget();
        const far = { x: v.pos.x + Math.sin(v.heading) * v.speed * 2, z: v.pos.z + Math.cos(v.heading) * v.speed * 2 }, fp = clan.renderer.project(far, 0);
        P.frames.push({ t: now, x, z, h, s: v.speed, steer: v.steer, simx: v.pos.x, simz: v.pos.z, sx: sp.x, sy: sp.y, fx: fp.x, fy: fp.y, cx: cam.x, cz: cam.z, hid: P.hidden(x, z), hidFar: P.hidden(far.x, far.z), off: P.off ?? 0, ground: map.ground[Math.floor(v.pos.z) * map.width + Math.floor(v.pos.x)], hp: v.hp });
        if (P.auto) P.keys = P.pilot(now);
        const st = clan.api.getState(); v.hp = A.VEHICLES[v.model].hp; v.burnLeft = null; const u = me(); u.hp = u.stats.maxHp; u.bleeding = 0; st.police.heat = 0; st.police.level = 0; v.wanted = false; v.stolen = false;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const CODE = { W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD', M: 'ShiftLeft' }, down = new Set();
  const hold = async (keys) => { for (const k of [...down]) if (!keys.includes(k)) { await page.keyboard.up(CODE[k]); down.delete(k); } for (const k of keys) if (!down.has(k)) { await page.keyboard.down(CODE[k]); down.add(k); } };
  const shot = (n) => page.screenshot({ path: join(OUT, 'vues', `${n}.jpg`), type: 'jpeg', quality: 80 });
  // Voies longues de départ.
  const lanes = await page.evaluate(() => clan.api.map.roads.lanes.map((l) => ({ id: l.id, length: l.length, speed: l.speed, p: l.points, junction: l.junction })).filter((l) => l.junction === null && l.length > 30));
  const north = lanes.filter((l) => l.speed === 12).sort((a, b) => b.length - a.length);
  console.log('voies', north.slice(0, 6).map((l) => `${l.id}:${l.length | 0} m ${JSON.stringify(l.p[0])}`).join(' | '));
  const out = {};

  // --- 1. Décalage : berline à 45 km/h sur l'avenue la plus longue, D tenu 0,35 s, dix fois.
  const lag = [];
  for (let i = 0; i < 10; i++) {
    const ok = await page.evaluate(([l]) => { P.auto = false; P.on = true; return P.setup('voiture_a', 13, 'degage', l, 8); }, [north[0].id]);
    if (!ok) { console.log('place prise'); continue; }
    await hold('W'); await page.waitForTimeout(2600 + i * 13);
    await hold('WD'); await page.waitForTimeout(350); await hold('W'); await page.waitForTimeout(350); await hold('');
    lag.push(await page.evaluate(() => {
      const k = P.events.find((e) => e.type === 'keydown' && e.code === 'KeyD'), up = P.events.find((e) => e.type === 'keyup' && e.code === 'KeyD'), f = P.frames.filter((x) => x.t >= k.t - 40);
      const h0 = f[0].h, turn = (x) => Math.abs(Math.atan2(Math.sin(x.h - h0), Math.cos(x.h - h0))), first = f.find((x) => turn(x) > 0.001);
      const yaw = f.slice(1).map((x, i) => ({ t: x.t, w: Math.abs(x.h - f[i].h) / ((x.t - f[i].t) / 1000) })), top = [...yaw].map((y) => y.w).sort((a, b) => b - a)[5], full = yaw.find((y) => y.w > top * 0.85), end = yaw.find((y) => y.t > up.t + 30 && y.w < top * 0.1);
      return { v: f[0].s * 3.6, first: first ? first.t - k.t : null, full: full ? full.t - k.t : null, end: end ? end.t - up.t : null };
    }));
  }
  out.lag = lag; console.log('décalage (ms)', JSON.stringify(lag.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v && Math.round(v)])))));

  // --- 1 bis. Caméra à pleine vitesse, en ligne droite : place de la voiture et route visible devant, selon les quatre sens.
  const cam = [];
  for (const m of ['voiture_a', 'voiture_sport', 'camion']) for (const l of north.slice(0, 6)) {
    const ok = await page.evaluate(([m, l]) => { P.auto = false; P.on = true; return P.setup(m, 13, 'degage', l, 9); }, [m, l.id]);
    if (!ok) continue;
    await hold('W'); await page.waitForTimeout(m === 'camion' ? 5200 : 3000);
    cam.push(await page.evaluate(([m, l]) => {
      const f = P.frames.at(-1), v = P.car(), W = innerWidth, H = innerHeight, sin = Math.sin(f.h), cos = Math.cos(f.h);
      let ahead = 0; while (ahead < 120) { const p = clan.renderer.project({ x: f.x + sin * ahead, z: f.z + cos * ahead }, 0); if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) break; ahead += 0.5; }
      return { modele: m, voie: l, cap: Math.round(f.h * 57.3), kmh: Math.round(f.s * 3.6), devantDuCentre: +((f.x - f.cx) * sin + (f.z - f.cz) * cos).toFixed(1), routeVisible: ahead, secondes: +(ahead / f.s).toFixed(2), chocs: P.events.filter((e) => e.type === 'vehicle_crashed').length };
    }, [m, l.id])); await hold('');
  }
  out.camera = cam; console.table(cam);
  if (process.env.ONLY) { writeFileSync(join(OUT, 'camera.json'), JSON.stringify(cam, null, 1)); await stop(0); }

  // --- 2. Trajets
  const RUNS = [['berline-jour', 'voiture_a', 13, 'degage'], ['sportive-nuit', 'voiture_sport', 23, 'degage'], ['camion-pluie', 'camion', 15, 'averse'], ['sportive-pluie-nuit', 'voiture_sport', 23, 'averse'], ['berline-pluie', 'voiture_a', 10, 'pluie']];
  for (const [i, [name, model, hour, weather]] of RUNS.entries()) {
    let ok = false; for (const l of north) { ok = await page.evaluate(([m, h, w, l]) => { P.auto = true; P.freed = 0; return P.setup(m, h, w, l, 12); }, [model, hour, weather, l.id]); if (ok) break; }
    if (!ok) { console.log(name, 'impossible'); continue; }
    const t0 = Date.now(); let n = 0, crashes = 0;
    while (Date.now() - t0 < SECONDS * 1000) {
      const s = await page.evaluate(() => ({ keys: P.keys, crashes: P.events.filter((e) => e.type === 'vehicle_crashed').length, car: !!P.car(), phase: clan.api.getState().phase, paused: clan.api.getState().time.paused }));
      if (!s.car) { console.log(name, 'plus de voiture', s.phase, s.paused); break; }
      await hold(s.keys);
      if (s.crashes > crashes && n < 40) { crashes = s.crashes; await shot(`${name}-choc${crashes}`); }
      if ((Date.now() - t0) / 1000 > n * 8 + 3) { await shot(`${name}-${n}`); n++; }
      await page.waitForTimeout(12);
    }
    await hold('');
    out[name] = await page.evaluate(() => {
      const f = P.frames.filter((x) => x.t > P.frames[0].t + 3000), km = f.slice(1).reduce((s, x, i) => { const d = Math.hypot(x.x - f[i].x, x.z - f[i].z); return s + (d < 5 ? d : 0); }, 0), T = (f.at(-1).t - f[0].t) / 1000;
      const part = (g) => Math.round(f.filter(g).length / f.length * 100), fast = f.filter((x) => Math.abs(x.s) > 5);
      const W = innerWidth, H = innerHeight, off = fast.map((x) => Math.hypot((x.sx - W / 2) / W, (x.sy - H / 2) / H)).sort((a, b) => a - b);
      const gaps = f.slice(1).map((x, i) => x.t - f[i].t).sort((a, b) => a - b);
      const outside = fast.filter((x) => x.fx < 0 || x.fx > W || x.fy < 0 || x.fy > H).length / (fast.length || 1);
      const near = fast.map((x) => Math.hypot(x.simx - x.x, x.simz - x.z)).sort((a, b) => a - b);
      // Vitesse de la voiture à l'écran : l'image bouge-t-elle sous elle ? (pixels par seconde)
      const wob = f.slice(1).map((x, i) => Math.hypot(x.sx - f[i].sx, x.sy - f[i].sy) / ((x.t - f[i].t) / 1000)).sort((a, b) => a - b);
      const ev = (t) => P.events.filter((e) => e.type === t);
      return { duree: T, metres: km, moyenne: km / T * 3.6, vmax: Math.max(...f.map((x) => x.s)) * 3.6, chocs: ev('vehicle_crashed').length, chocsForts: ev('vehicle_crashed').filter((e) => e.force > 0.3).length, ou: ev('vehicle_crashed').map((e) => `${e.what}@${e.at}:${e.force.toFixed(2)}`), crissements: ev('skid').length, renverses: ev('unit_run_over').length, degagements: P.freed, touches: ev('keydown').length, horsRoute: part((x) => x.ground !== 'route'), arret: part((x) => Math.abs(x.s) < 0.5), voitureCachee: part((x) => x.hid), route2sCachee: Math.round(fast.filter((x) => x.hidFar).length / (fast.length || 1) * 100), route2sHorsEcran: Math.round(outside * 100), ecartCentreMed: off[off.length >> 1], ecartCentre95: off[Math.floor(off.length * 0.95)], retardMetresMed: near[near.length >> 1], image50: gaps[gaps.length >> 1], image99: gaps[Math.floor(gaps.length * 0.99)], glisseEcran95: wob[Math.floor(wob.length * 0.95)] };
    });
    console.log(name, JSON.stringify(out[name]));
  }
  writeFileSync(join(OUT, 'volant.json'), JSON.stringify(out, null, 1));
  console.log('erreurs', [...new Set(errors)].slice(0, 5));
  await stop(0);
} catch (e) { console.error(e); console.log(errors.slice(0, 5)); await shot2(); await stop(1); }
async function shot2() { try { await page.screenshot({ path: join(OUT, 'vues', 'erreur.jpg'), type: 'jpeg' }); } catch {} }
