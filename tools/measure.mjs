// node tools/measure.mjs : mesures de référence du jeu construit, refaites à l'identique après chaque vague.
//   --scenes=rue,combat        seulement celles-là (planque, rue, centre, combat, trajet, et celles de --ajout)
//   --ajout=fichier.mjs        scènes en plus : `export default [{ id, nom, secondes, prepare: async (o) => {}, joue: async (o) => {} }]` (`o` : voir OUTILS)
//   --comparer=ancien          écart avec un ancien résultat, un .json ou un .md qui contient un bloc ```json
//   --passes=2                 refait tout, donne la moyenne et l'écart entre passes
//   --sortie=fichier.json      par défaut captures/mesures.json (hors dépôt)
//   --captures=dossier         ne mesure pas : prend les vues de référence, jour et nuit
//   --dpr=2 --qualite=haute    définition et qualité ; --visible : vraie fenêtre
// Le jeu est construit à part (dossier temporaire), avec une seule ligne de plus : l'accès `window.clan`, réservé au développement.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PORT = 5391;
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || true]; }));
const DPR = Number(opt.dpr ?? 2), QUALITY = opt.qualite ?? 'haute', PASSES = Number(opt.passes ?? 1), SEED = 0.4217;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n, d = 1) => (Number.isFinite(n) ? +n.toFixed(d) : null);

// --- Jeu construit, avec la porte de service ------------------------------------------------------

const DOOR = 'if (import.meta.env.DEV) Object.assign(window, { clan: { api, renderer, store, sim: () => sim } });';
const door = {
  name: 'porte-de-service', enforce: 'pre',
  transform(code, id) {
    // Vue de toute la ville : la caméra du jeu s'arrête à 84 m.
    if (opt.captures && id.endsWith('/src/render/camera.ts')) {
      const far = code.replace('CITY_ZOOM_MAX = 84', 'CITY_ZOOM_MAX = 2000').replace('new OrthographicCamera(-1, 1, 1, -1, 1, 340)', 'new OrthographicCamera(-1, 1, 1, -1, -1200, 1600)');
      if (far === code) this.warn('camera.ts a changé : pas de vue de toute la ville');
      return far;
    }
    if (!id.endsWith('/src/app/game.ts')) return null;
    if (!code.includes(DOOR)) this.error('La ligne `window.clan` de src/app/game.ts a changé : mettre DOOR à jour dans tools/measure.mjs');
    return `import { createContext as mCtx } from '../core/sim';\nimport { spawnVehicle as mSpawn } from '../core/traffic';\nimport { clockOf as mClock } from '../core/city';\nimport { isWalkable as mWalk } from '../core/world';\n${
      code.replace(DOOR, 'Object.assign(window, { clan: { api, renderer, store, sim: () => sim, createContext: mCtx, spawnVehicle: mSpawn, clockOf: mClock, isWalkable: mWalk } });')}`;
  },
};

// --- Dans la page ---------------------------------------------------------------------------------

/** Avant tout script du jeu : coût de chaque image et mémoire demandée à la carte graphique. */
function probe() {
  const raf = window.requestAnimationFrame.bind(window), M = (window.mesure = { on: false, frames: [], cpu: 0, tex: 0, buf: 0, steps: [], stepAt: [] });
  window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); M.cpu += performance.now() - a; });
  let last = 0;
  const tick = (t) => {
    // Le jeu de cette image n'est pas encore passé : `cpu` et `stats` sont ceux de l'image d'avant.
    if (M.on && last) { const s = clan.renderer.stats(), st = clan.api.getState(); M.frames.push([t - last, M.cpu, s.calls, s.triangles, s.scale, s.ms, st?.mission?.units.filter((u) => u.life === 'actif').length ?? 0, st?.traffic.vehicles.length ?? 0, st?.crowd.walkers.length ?? 0, s.textures, s.geometries]); }
    last = t; M.cpu = 0; raf(tick);
  };
  raf(tick);
  const G = WebGL2RenderingContext.prototype, bound = {}, size = new Map(), bufs = new Map(), wrap = (n, f) => { const o = G[n]; G[n] = function (...a) { const r = o.apply(this, a); f(this, ...a); return r; }; };
  const px = (f) => ({ [0x8229]: 1, [0x1903]: 1, [0x822d]: 2, [0x822b]: 2, [0x822f]: 4, [0x881a]: 8, [0x8814]: 16, [0x822e]: 4, [0x8230]: 8, [0x8cac]: 4, [0x81a5]: 2 })[f] ?? 4;
  let unit = 0, rb = null; const key = (t) => `${unit}:${t >= 0x8515 && t <= 0x851a ? 0x8513 : t}`;
  const put = (o, id, v) => { if (o) { const m = size.get(o) ?? {}; m[id] = v; size.set(o, m); } };
  wrap('activeTexture', (_, u) => { unit = u; }); wrap('bindTexture', (_, t, o) => { bound[key(t)] = o; }); wrap('bindRenderbuffer', (_, t, o) => { rb = o; });
  wrap('texStorage2D', (_, t, l, f, w, h) => put(bound[key(t)], 'tout', w * h * px(f) * (l > 1 ? 4 / 3 : 1) * (t === 0x8513 ? 6 : 1)));
  wrap('texStorage3D', (_, t, l, f, w, h, d) => put(bound[key(t)], 'tout', w * h * d * px(f) * (l > 1 ? 4 / 3 : 1)));
  wrap('texImage2D', (_, t, l, f, w, h) => { if (typeof h === 'number' && w > 0) put(bound[key(t)], `${t}:${l}`, w * h * px(f)); else if (w) put(bound[key(t)], `${t}:${l}`, 0); });
  wrap('renderbufferStorage', (_, t, f, w, h) => put(rb, 'tout', w * h * px(f))); wrap('renderbufferStorageMultisample', (_, t, s, f, w, h) => put(rb, 'tout', w * h * px(f) * s));
  wrap('deleteTexture', (_, o) => size.delete(o)); wrap('deleteRenderbuffer', (_, o) => size.delete(o));
  let b = {}; wrap('bindBuffer', (_, t, o) => { b[t] = o; }); wrap('bufferData', (_, t, d) => { if (b[t]) bufs.set(b[t], typeof d === 'number' ? d : d?.byteLength ?? 0); }); wrap('deleteBuffer', (_, o) => bufs.delete(o));
  M.gpu = () => ({ textures: [...size.values()].reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0) / 2 ** 20, tampons: [...bufs.values()].reduce((a, x) => a + x, 0) / 2 ** 20 });
}

/** Une fois la partie créée : les gestes des scènes. Aussi pour `tools/shots.mjs`. */
function helpers() {
  const { api, renderer } = clan, sim = clan.sim(), M = window.mesure, update = sim.update;
  const O = (window.O = { immortels: false, chaleur: null, meteo: null, touches: '' });
  sim.update = (dt) => {
    const s = sim.state, before = s.time.tick;
    // Hors mesure du temps : ce que la scène tient fixe.
    if (O.immortels) for (const u of s.mission?.units ?? []) if (u.life === 'actif') { u.hp = u.stats.maxHp; u.bleeding = 0; }
    if (O.immortels) { const v = O.voiture(); if (v) { v.hp = 1e4; v.burnLeft = null; } }
    if (O.chaleur !== null) { s.police.heat = O.chaleur; if (!O.chaleur) s.police.level = 0; }
    if (O.meteo) Object.assign(s.city.weather, { current: O.meteo[0], next: O.meteo[0], changesAt: s.time.now + 1e5, wet: O.meteo[1] });
    const a = performance.now(), e = update.call(sim, dt), ms = performance.now() - a, n = s.time.tick - before;
    if (M.on && n > 0) for (let i = 0; i < n; i++) M.steps.push(ms / n);
    return e;
  };
  O.moi = () => sim.state.mission?.units.find((u) => u.manId === -1);
  O.voiture = () => sim.state.traffic.vehicles.find((v) => v.id === O.moi()?.vehicleId);
  O.heure = (h) => { const s = sim.state; let k = 0; while (Math.abs(clan.clockOf(s.time.now).hour - h) > 0.03 && k++ < 40000) s.time.now += 0.25; };
  O.avance = (sec) => { for (let i = 0; i < sec * 20; i++) sim.update(0.05 + 1e-9); };
  /** Case libre la plus proche. */
  O.libre = (x, z, pris = []) => { for (let r = 0; r < 14; r += 0.5) for (let a = 0; a < 6.28; a += 0.4) { const q = { x: Math.floor(x + Math.cos(a) * r) + 0.5, z: Math.floor(z + Math.sin(a) * r) + 0.5 }; if (clan.isWalkable(sim.state, api.map, { cx: Math.floor(q.x), cz: Math.floor(q.z) }) && !pris.some((p) => p.x === q.x && p.z === q.z)) return q; } return { x, z }; };
  O.place = (x, z) => { const pris = []; for (const u of sim.state.mission.units.filter((u) => u.faction === 'equipe')) { const q = O.libre(x, z, pris); pris.push(q); u.pos = { ...q }; u.prevPos = { ...q }; u.path = []; u.order = null; } };
  const down = new Set();
  /** Touches tenues, par les mêmes événements que le clavier. */
  O.tient = (codes) => { for (const c of [...down]) if (!codes.includes(c)) { down.delete(c); dispatchEvent(new KeyboardEvent('keyup', { code: c, bubbles: true })); } for (const c of codes) if (!down.has(c)) { down.add(c); dispatchEvent(new KeyboardEvent('keydown', { code: c, bubbles: true })); } };
  /** Aller et retour en courant, 4 s par côté. */
  O.marche = () => { const t0 = performance.now(), f = () => { if (!O.stop) { O.tient(['ShiftLeft', ['KeyD', 'KeyA'][Math.floor((performance.now() - t0) / 4000) % 2]]); requestAnimationFrame(f); } else O.tient([]); }; f(); };

  /** Le personnage au volant, conduit par l'ordre `conduire` du jeu, d'un bout à l'autre puis retour, tant que dure la scène. */
  O.conduit = (a, b, model = 'voiture_sport') => {
    const s = sim.state, u = O.moi(), hyp = Math.hypot, lanes = api.map.roads.lanes.filter((l) => l.junction === null && l.length > 12);
    const near = (p) => lanes.map((l) => ({ l, d: Math.min(...l.points.map((q) => hyp(q.x - p.x, q.z - p.z))) })).sort((x, y) => x.d - y.d);
    const middle = (l) => { const i = Math.ceil((l.points.length - 1) / 2), p = l.points[i - 1], q = l.points[i]; return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, h: Math.atan2(q.x - p.x, q.z - p.z) }; };
    let v = null, from = null;
    for (const { l } of near(a).slice(0, 8)) {
      from = middle(l); s.traffic.vehicles = s.traffic.vehicles.filter((o) => hyp(o.pos.x - from.x, o.pos.z - from.z) > 12 && !o.seats.includes(u.id)); s.traffic.gridVersion++; u.vehicleId = null;
      v = clan.spawnVehicle(clan.createContext(s, 0.05), { model, pos: { x: from.x, z: from.z }, heading: from.h, role: 'equipe', mode: 'conduit', crew: [u] }); if (v) break;
    }
    if (!v) throw new Error('pas de place pour la voiture');
    const ends = [middle(near(b)[0].l), from]; let k = 0, old = { ...v.pos }, still = 0; Object.assign(O, { metres: 0, arrivees: 0, relances: 0 });
    const go = () => { still = 0; api.dispatch({ type: 'order', unitIds: [u.id], order: { type: 'conduire', to: { x: ends[k].x, z: ends[k].z } } }); }; go();
    const f = () => {
      if (O.stop) return; const c = O.voiture(); if (!c) { O.perdue = true; return; }
      O.metres += hyp(c.pos.x - old.x, c.pos.z - old.z); old = { ...c.pos }; still = Math.abs(c.speed) < 0.3 ? still + 1 : 0;
      if (hyp(ends[k].x - c.pos.x, ends[k].z - c.pos.z) < 8) { O.arrivees++; k = 1 - k; go(); } else if (still > 120) { O.relances++; go(); }
      requestAnimationFrame(f);
    }; requestAnimationFrame(f);
  };
}

// --- Scènes ---------------------------------------------------------------------------------------

const enter = async ({ page }, hour, weather, wet) => {
  await page.evaluate(([h, w]) => { O.heure(h); O.meteo = w; O.immortels = true; O.chaleur = 0; clan.api.dispatch({ type: 'enter_city', streetId: clan.api.map.hideout.streetId, followerIds: clan.api.getState().men.slice(0, 3).map((m) => m.id) }); }, [hour, [weather, wet]]);
  await wait(1500);
};
const street = async ({ page }, id) => page.evaluate((id) => { const z = clan.api.map.streets[id].captureZone; O.place(z.cx + z.w / 2, z.cz + z.d / 2); }, id);
const SCENES = [
  { id: 'planque', nom: 'Planque', secondes: 25, prepare: async () => {}, joue: async () => {} },
  { id: 'rue', nom: 'Rue de Banlieue, 13 h, sec', secondes: 40,
    prepare: async (o) => { await enter(o, 13, 'degage', 0); await o.page.evaluate(() => { const e = clan.api.map.hideout.entrance; O.place(e.cx + 14, e.cz + e.d / 2); O.avance(20); }); },
    joue: async ({ page }) => page.evaluate(() => O.marche()) },
  { id: 'centre', nom: 'Centre, 23 h, pluie', secondes: 40,
    prepare: async (o) => { await enter(o, 23, 'pluie', 1); await street(o, 'boulevard_lumiere'); await o.page.evaluate(() => O.avance(20)); },
    joue: async ({ page }) => page.evaluate(() => O.marche()) },
  { id: 'combat', nom: 'Combat avec police, 22 h', secondes: 40,
    // La police met 38 s à venir : ce temps passe d'un coup avant la mesure.
    prepare: async (o) => { await enter(o, 22, 'degage', 0); await street(o, 'rue_gare'); await o.page.evaluate(() => { O.chaleur = 100; O.avance(60); }); },
    joue: async ({ page, secondes }) => {
      const enemy = () => page.evaluate(() => { const me = O.moi(), e = clan.api.getState().mission.units.filter((u) => (u.faction === 'gang' || u.faction === 'police') && u.life === 'actif').sort((a, b) => Math.hypot(a.pos.x - me.pos.x, a.pos.z - me.pos.z) - Math.hypot(b.pos.x - me.pos.x, b.pos.z - me.pos.z))[0]; return e ? clan.renderer.project(e.pos, 1.1) : { x: 720, y: 300 }; });
      await page.keyboard.press('KeyV');
      const end = Date.now() + secondes * 1000 - 800; await page.mouse.down({ button: 'right' });
      while (Date.now() < end) { const e = await enemy(); await page.mouse.move(Math.max(5, Math.min(1435, e.x)), Math.max(5, Math.min(895, e.y))); await page.mouse.down(); await wait(90); await page.mouse.up(); await wait(350); }
      await page.mouse.up({ button: 'right' });
    } },
  { id: 'trajet', nom: 'Trajet en voiture, ouest-est', secondes: 50,
    prepare: async (o) => { await enter(o, 18, 'degage', 0); await o.page.evaluate(() => O.avance(20)); },
    joue: async ({ page }) => page.evaluate(() => O.conduit({ x: 6, z: 20 }, { x: 236, z: 166 })) },
];
if (opt.ajout) SCENES.push(...(await import(pathToFileURL(resolve(opt.ajout)).href)).default);

// --- Une page neuve par scène, cache vide ---------------------------------------------------------

async function open(browser, url, errors) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: DPR });
  const page = await context.newPage(), cdp = await context.newCDPSession(page), net = { octets: 0, fichiers: 0, brut: 0 }, jobs = [];
  page.on('pageerror', (e) => errors.push(`page : ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await cdp.send('Network.enable'); await cdp.send('Performance.enable'); cdp.on('Network.loadingFinished', (e) => { net.octets += e.encodedDataLength; net.fichiers++; });
  // Le serveur compresse les textes, comme un hébergeur : `octets` est ce qui passe sur le réseau, `brut` la taille des fichiers.
  page.on('requestfinished', (r) => jobs.push(r.response().then((x) => x.body()).then((b) => { net.brut += b.length; }).catch(() => {})));
  await page.addInitScript(probe);
  await page.addInitScript((q) => localStorage.setItem('clan.reglages', JSON.stringify({ quality: q, masterVolume: 0 })), QUALITY);
  const t0 = Date.now(); await page.goto(url);
  await page.waitForSelector('html[data-ready="1"]', { state: 'attached', timeout: 60000 });
  const chargement = { secondes: (Date.now() - t0) / 1000 }; await wait(300); await Promise.all(jobs);
  Object.assign(chargement, { mo: net.octets / 1e6, moBrut: net.brut / 1e6, fichiers: net.fichiers });
  // Même partie à chaque fois : la graine vient de Math.random.
  await page.evaluate(async (seed) => { const r = Math.random; Math.random = () => seed; await clan.api.newGame(); Math.random = r; }, SEED);
  await wait(1500); await page.evaluate(helpers);
  return { context, page, cdp, chargement, net };
}

const stat = (list) => { const a = [...list].sort((x, y) => x - y), q = (k) => a[Math.floor((a.length - 1) * k)] ?? NaN; return { moy: a.reduce((x, y) => x + y, 0) / a.length, med: q(0.5), p99: q(0.99), min: a[0], max: a.at(-1) }; };

async function run(browser, url, scene, errors) {
  const o = { ...(await open(browser, url, errors)), secondes: scene.secondes }, { page, cdp } = o;
  await scene.prepare(o); await wait(3000);
  await page.evaluate(() => { mesure.frames = []; mesure.steps = []; mesure.on = true; O.stop = false; });
  const play = Promise.resolve(scene.joue(o)); await wait(scene.secondes * 1000); await play.catch((e) => errors.push(`${scene.id} : ${e.message}`));
  const raw = await page.evaluate(() => { mesure.on = false; const s = clan.api.getState(), gl = clan.api.canvas; return { frames: mesure.frames, steps: mesure.steps, gpu: mesure.gpu(), def: [gl.width, gl.height], phase: s.phase, pause: s.time.paused, metres: O.metres, arrivees: O.arrivees, relances: O.relances, perdue: O.perdue }; });
  if (opt.photos) { mkdirSync(opt.photos, { recursive: true }); await page.screenshot({ path: join(opt.photos, `${scene.id}.jpg`), type: 'jpeg', quality: 80 }); }
  await page.evaluate(() => { O.stop = true; });
  const save = await page.evaluate(async () => { const a = performance.now(); await clan.api.saveNow(); return { ms: performance.now() - a, octets: new Blob([localStorage.getItem('clan.sauvegarde.auto') ?? '']).size }; });
  await cdp.send('HeapProfiler.collectGarbage'); const heap = (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value;
  await o.context.close();
  const col = (i) => raw.frames.map((f) => f[i]), g = stat(col(0)), cpu = stat(col(1)), calls = stat(col(2)), tri = stat(col(3)), step = stat(raw.steps);
  if (raw.metres < 150) errors.push(`${scene.id} : la voiture n'a fait que ${Math.round(raw.metres)} m`);
  if (raw.phase !== (scene.id === 'planque' ? 'planque' : 'mission') || raw.pause || raw.perdue) errors.push(`${scene.id} : la scène ne s'est pas déroulée comme prévu (${raw.phase}, pause ${raw.pause}, voiture perdue ${!!raw.perdue})`);
  return {
    ips: round(1000 / g.moy), imageMed: round(g.med), image99: round(g.p99), imagePire: round(g.max), plus33: g.max > 33 ? col(0).filter((x) => x > 33).length : 0, images: raw.frames.length,
    calculMoy: round(cpu.moy, 2), calcul99: round(cpu.p99, 2),
    dessinMed: calls.med, dessinMax: calls.max, trianglesMed: tri.med, trianglesMax: tri.max,
    // Quand, combien de temps, et part du calcul dans l'image : une saccade sans calcul vient de la carte graphique ou du Mac.
    saccades: raw.frames.reduce((l, f) => { l.t += f[0]; if (f[0] > 33) l.push(`${round(l.t / 1000)} s : ${round(f[0], 0)} ms, dont calcul ${round(f[1], 0)} ms`); return l; }, Object.assign([], { t: 0 })).slice(0, 12),
    pasMoy: round(step.moy, 2), pas99: round(step.p99, 2), pasPire: round(step.max, 1), pas: raw.steps.length,
    memoireMo: round(heap / 2 ** 20), texturesMo: round(raw.gpu.textures), tamponsMo: round(raw.gpu.tampons), textures: stat(col(9)).max,
    sauvegardeKo: round(save.octets / 1000), sauvegardeMs: round(save.ms),
    definition: raw.def.join(' × '), echelleMin: round(stat(col(4)).min, 2), unites: stat(col(6)).med, vehicules: stat(col(7)).med, passants: stat(col(8)).med,
    ...(raw.metres !== undefined && { metres: Math.round(raw.metres), arrivees: raw.arrivees, relances: raw.relances }),
    chargement: o.chargement,
  };
}

// --- Vues de référence ----------------------------------------------------------------------------

async function shots(browser, url, errors) {
  const dir = resolve(opt.captures); mkdirSync(dir, { recursive: true });
  for (const [name, hour, weather, wet] of [['jour', 13, 'degage', 0], ['nuit', 23, 'pluie', 1]]) {
    const o = await open(browser, url, errors), { page } = o; await enter(o, hour, weather, wet);
    for (const [place, id, view] of [['banlieue', 'rue_acacias', 45], ['port', 'quai_brumes', 45], ['centre', 'boulevard_lumiere', 45], ['ville', null, 260]]) {
      await page.evaluate(([id, view]) => {
        const { map } = clan.api; if (id) { const z = map.streets[id].captureZone; O.place(z.cx + z.w / 2, z.cz + z.d / 2); } else O.place(map.origin.cx + map.origin.w / 2, map.origin.cz + map.origin.d / 2);
        O.vue = view; O.avance(id ? 12 : 4);
      }, [id, view]);
      await page.evaluate((n) => { for (let i = 0; i < 80; i++) clan.renderer.zoomCamera(1); }, 0); // au plus près, puis on recule du même nombre de crans
      await page.evaluate((view) => clan.renderer.zoomCamera(Math.max(-4, -Math.log(view / 11) / 0.14)), view);
      let left = Math.log(view / 11) / 0.14 - 4; while (left > 0) { await page.evaluate((d) => clan.renderer.zoomCamera(-d), Math.min(4, left)); left -= 4; }
      await page.addStyleTag({ content: '#ui { visibility: hidden !important }' });
      await wait(3500); await page.screenshot({ path: join(dir, `${place}-${name}.jpg`), type: 'jpeg', quality: 86 });
    }
    await o.context.close();
  }
}

// --- Tableau et comparaison -----------------------------------------------------------------------

const ROWS = [['ips', 'Images par seconde', 1], ['imageMed', 'Image médiane (ms)', -1], ['image99', 'Image, 99e centile (ms)', -1], ['imagePire', 'Pire image (ms)', -1], ['plus33', 'Images au-dessus de 33 ms', -1], ['calculMoy', 'Calcul par image, moyenne (ms)', -1], ['calcul99', 'Calcul par image, 99e (ms)', -1], ['dessinMed', 'Appels de dessin, médiane', -1], ['dessinMax', 'Appels de dessin, maximum', -1], ['trianglesMed', 'Triangles, médiane', -1], ['trianglesMax', 'Triangles, maximum', -1], ['pasMoy', 'Pas de simulation, moyenne (ms)', -1], ['pas99', 'Pas, 99e centile (ms)', -1], ['pasPire', 'Pas, pire (ms)', -1], ['memoireMo', 'Mémoire JavaScript (Mo)', -1], ['texturesMo', 'Textures et cibles (Mo, calculé)', -1], ['tamponsMo', 'Géométrie (Mo)', -1], ['sauvegardeKo', 'Sauvegarde (Ko)', -1], ['unites', 'Unités', 0], ['vehicules', 'Véhicules', 0], ['passants', 'Passants', 0], ['metres', 'Mètres parcourus', 0], ['echelleMin', 'Échelle d\'image la plus basse', 1]];
const show = (n) => (n === null || n === undefined ? '–' : n >= 10000 ? Math.round(n).toLocaleString('fr-FR') : String(n).replace('.', ','));
const table = (r) => { const ids = Object.keys(r.scenes); return [`| Mesure | ${ids.map((i) => r.scenes[i].nom).join(' | ')} |`, `|---|${ids.map(() => '---:|').join('')}`, ...ROWS.map(([k, n]) => `| ${n} | ${ids.map((i) => show(r.scenes[i][k])).join(' | ')} |`)].join('\n'); };
function compare(old, now) {
  const lines = ['| Scène | Mesure | Avant | Maintenant | Écart |', '|---|---|---:|---:|---:|'];
  const add = (scene, name, a, b, way) => { if (typeof a !== 'number' || typeof b !== 'number' || a === b) return; const d = a ? ((b - a) / a) * 100 : Infinity; if (Math.abs(d) < 10) return; lines.push(`| ${scene} | ${name} | ${show(a)} | ${show(b)} | ${d > 0 ? '+' : ''}${Number.isFinite(d) ? Math.round(d) : '∞'} %${way && way * d < 0 ? ' MOINS BIEN' : ''} |`); };
  for (const [id, s] of Object.entries(now.scenes)) { const o = old.scenes[id]; if (o) for (const [k, n, way] of ROWS) add(s.nom, n, o[k], s[k], way); }
  for (const [k, n] of [['secondes', 'Chargement (s)'], ['mo', 'Poids (Mo)'], ['moBrut', 'Poids des fichiers (Mo)']]) add('Chargement', n, old.chargement[k], now.chargement[k], -1);
  return lines.length > 2 ? lines.join('\n') : 'Aucun écart de plus de 10 %.';
}
const readOld = (f) => { const t = readFileSync(resolve(f), 'utf8'); return JSON.parse(f.endsWith('.md') ? t.match(/```json\n([\s\S]*?)\n```/)[1] : t); };

// --- Déroulé --------------------------------------------------------------------------------------

const out = mkdtempSync(join(tmpdir(), 'clan-mesure-')), errors = [];
let server, browser, code = 0;
const close = async () => { await browser?.close().catch(() => {}); await server?.close().catch(() => {}); rmSync(out, { recursive: true, force: true }); };
process.on('SIGINT', () => close().then(() => process.exit(130)));
try {
  await build({ root: ROOT, logLevel: 'error', plugins: [door], build: { outDir: out, emptyOutDir: true } });
  // Page isolée : l'horloge du navigateur passe de 0,1 ms à 0,005 ms.
  server = await preview({ root: ROOT, logLevel: 'error', build: { outDir: out }, preview: { port: PORT, strictPort: true, open: false, headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } } });
  const url = `http://localhost:${PORT}/`;
  browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), headless: !opt.visible, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
  if (opt.captures) await shots(browser, url, errors);
  else {
    const page = await browser.newPage(); const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'inconnu'; }); await page.close();
    if (/swiftshader|llvmpipe/i.test(gpu)) throw new Error(`pas de vraie carte graphique : ${gpu}`);
    const wanted = opt.scenes ? String(opt.scenes).split(',') : SCENES.map((s) => s.id), list = SCENES.filter((s) => wanted.includes(s.id)), passes = [];
    const conditions = { date: new Date().toISOString(), commit: execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim(), machine: cpus()[0].model, carte: gpu, chrome: browser.version(), page: '1440 × 900', dpr: DPR, qualite: QUALITY, chargeMac: round(loadavg()[0], 2), passes: PASSES };
    for (let p = 0; p < PASSES; p++) { const r = {}; for (const s of list) { r[s.id] = await run(browser, url, s, errors); console.error(`passe ${p + 1}, ${s.id} : ${r[s.id].ips} i/s, ${r[s.id].dessinMed} appels, pas ${r[s.id].pasMoy} ms`); } passes.push(r); }
    const result = { conditions, chargement: {}, scenes: {}, ecarts: {} }, mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
    for (const s of list) {
      const all = passes.map((r) => r[s.id]), one = (result.scenes[s.id] = { nom: s.nom });
      for (const k of Object.keys(all[0])) if (k !== 'chargement') one[k] = typeof all[0][k] === 'number' ? round(mean(all.map((x) => x[k])), 2) : all[0][k];
      // Écart entre passes, en %, seulement au-dessus de 10.
      if (PASSES > 1) { const gap = {}; for (const [k] of ROWS) { const v = all.map((x) => x[k]).filter((x) => typeof x === 'number'), m = mean(v), d = m ? ((Math.max(...v) - Math.min(...v)) / m) * 100 : 0; if (d > 10) gap[k] = `${Math.round(d)} % (${v.map(show).join(' / ')})`; } result.ecarts[s.id] = gap; }
    }
    const loads = passes.flatMap((r) => Object.values(r).map((x) => x.chargement)); for (const k of Object.keys(loads[0])) result.chargement[k] = round(stat(loads.map((l) => l[k])).med, 2);
    result.erreurs = [...new Set(errors)];
    const file = resolve(opt.sortie ?? join(ROOT, 'captures/mesures.json')); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(result, null, 1));
    console.log(`Chargement : ${show(result.chargement.secondes)} s, ${show(result.chargement.mo)} Mo (${show(result.chargement.moBrut)} Mo décompressé), ${result.chargement.fichiers} fichiers\n\n${table(result)}\n`);
    if (PASSES > 1) console.log('Écarts entre passes de plus de 10 % :', JSON.stringify(result.ecarts, null, 1));
    if (opt.comparer) console.log(`\n${compare(readOld(String(opt.comparer)), result)}`);
    console.log(`\nRésultat : ${file}`);
  }
  if (errors.length) console.log('À vérifier :\n- ' + [...new Set(errors)].join('\n- '));
} catch (error) { console.error(error); code = 1; } finally { await close(); }
process.exit(code);
