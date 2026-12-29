// Banc d'essai de la conduite, sans image. Ne modifie rien dans le projet.
//   node tools/drive-bench/banc.mjs [--style souple|nerveux|arcade] [--src /chemin/du/projet] [--model voiture_a,camion] [--weather pluie,averse] [--json sortie.json]
// Appelle le vrai `stepDriven` de src/core/traffic/drive.ts, à 20 Hz, sur une piste vide de 700 x 700 m.
// Seule attache au modèle : `v.input` (throttle, steer, brake), `v.speed`, `v.pos`, `v.heading`. Si le nouveau modèle
// ajoute une vitesse latérale (`v.slip`, en m/s), elle est lue pour l'angle de glisse ; sinon il se déduit du déplacement.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const opt = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : process.argv[i + 1]; };
const root = opt('src', join(here, '../..')), cache = join(tmpdir(), 'clan-banc');
const { createServer } = await import(createRequire(join(root, 'package.json')).resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js'));
const vite = await createServer({ root, configFile: false, cacheDir: cache, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
const { createNewGame } = await vite.ssrLoadModule('/src/core/sim.ts');
let { stepDriven } = await vite.ssrLoadModule('/src/core/traffic/drive.ts');
const { makeVehicle } = await vite.ssrLoadModule('/src/core/traffic/boarding.ts');
const { getMap } = await vite.ssrLoadModule('/src/core/world/index.ts');
const { CELL_KINDS, GROUND_KINDS } = await vite.ssrLoadModule('/src/core/types.ts');
const { VEHICLES, ASSETS } = await vite.ssrLoadModule('/src/data/index.ts');

// --proto souple|nerveux|arcade : le modèle proposé (proto.mjs) à la place de celui du jeu.
if (opt('proto')) {
  const [C, W, D] = await Promise.all(['/src/core/traffic/common.ts', '/src/core/city/index.ts', '/src/core/traffic/damage.ts'].map((u) => vite.ssrLoadModule(u)));
  const { makeProto } = await import('./proto.mjs');
  stepDriven = makeProto(opt('proto'), { ...C, weatherMult: W.weatherMult, crash: D.crash });
}
const N = 700, DT = 0.05, KMH = 3.6, DEG = 180 / Math.PI;
const base = getMap();
/** Piste : tout en route. `wall` et `ground` : fonctions (x, z) -> vrai / type de sol. */
function track(wall = () => false, ground = () => 'route') {
  const cells = new Uint8Array(N * N), g = new Uint8Array(N * N);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const w = wall(x, z); cells[z * N + x] = w ? CELL_KINDS.indexOf('mur') : 0; g[z * N + x] = GROUND_KINDS.indexOf(ground(x, z)); }
  return { ...base, id: 'banc', x0: 0, z0: 0, origin: { cx: 0, cz: 0, w: N, d: N }, width: N, depth: N, cells, ground: g, buildings: [], objects: [], tiles: [], parking: [] };
}
const OPEN = track();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function car(model, { map = OPEN, x = 350, z = 20, h = 0, speed = 0, weather = 'pluie' } = {}) {
  const state = createNewGame(1);
  state.phase = 'mission';
  if (opt('style')) state.traffic.driveStyle = opt('style');
  Object.assign(state.city.weather, { current: weather, next: weather, changesAt: 1e9 });
  const events = [];
  const ctx = { state, dt: DT, events, lastEvents: [], map, rng: { next: () => 0.5, int: (a) => a, range: (a) => a, chance: () => false, pick: (l) => l[0], weighted: (w) => Object.keys(w)[0] }, emit: (e) => events.push(e) };
  const v = makeVehicle(ctx, model, { x, z }, h, 'equipe', 'conduit');
  v.speed = speed;
  v.memo.clavier = true; // Lancée par des touches : relâchées, elle continue sur son élan.
  if (opt('proto')) v.hold = 1; // Le prototype compte l'adhérence gardée, pas perdue.
  state.traffic.vehicles.push(v);
  const driver = { id: 1, manId: 0, faction: 'equipe', life: 'actif', order: null, memo: {}, vehicleId: v.id, pos: v.pos };
  const c = {
    v, ctx, events, t: 0, yaw: 0, travel: 0,
    step(throttle = 0, steer = 0, brake = false) {
      const p = { x: v.pos.x, z: v.pos.z, h: v.heading };
      v.prevPos = { x: p.x, z: p.z }; v.prevHeading = p.h;
      state.time.tick++; state.time.now += DT; c.t += DT;
      v.input = { throttle, steer, brake };
      stepDriven(ctx, v, driver);
      const dx = v.pos.x - p.x, dz = v.pos.z - p.z, back = ASSETS[model].size[2] * 0.25;
      const rx = dx - (Math.sin(v.heading) - Math.sin(p.h)) * back, rz = dz - (Math.cos(v.heading) - Math.cos(p.h)) * back;
      c.moved = Math.hypot(dx, dz); c.travel += c.moved;
      c.yaw = wrap(v.heading - p.h) / DT;
      const mid = p.h + wrap(v.heading - p.h) / 2;
      // Angle entre le nez et le déplacement de l'essieu arrière : 0 = aucune glissade.
      c.slip = Math.hypot(rx, rz) < 0.02 ? 0 : Math.abs(wrap(Math.atan2(rx, rz) - mid)) * DEG;
      c.slip = Math.min(c.slip, 180 - c.slip);
      return c;
    },
    /** Allure réelle du centre, m/s. */
    get pace() { return c.moved / DT; },
  };
  return c;
}
const run = (c, seconds, f) => { for (let i = 0, n = Math.round(seconds / DT); i < n; i++) if (f(i * DT) === false) return; };
/** Allure tenue comme au clavier : la touche est enfoncée ou non. */
const gas = (c, speed) => (c.v.speed < speed ? 1 : 0);
/** Lancée à `speed` m/s, une seconde en ligne droite pour stabiliser. */
const cruise = (model, speed, o = {}) => car(model, { ...o, speed });

/** Instant où la vitesse passe `goal`, entre deux pas. */
function reach(model, goal, weather) {
  const c = car(model, { weather });
  let last = 0;
  for (let i = 0; i < 800; i++) { c.step(1); if (c.v.speed >= goal) return c.t - DT * (c.v.speed - goal) / (c.v.speed - last); last = c.v.speed; }
  return null;
}

function measure(model, weather) {
  const spec = VEHICLES[model], r = { modele: model, nom: spec.name, meteo: weather };
  // --- Ligne droite
  r.t50 = reach(model, 50 / KMH, weather);
  let c = car(model, { weather });
  c.step(1); r.t1 = c.v.speed * KMH; // vitesse au premier pas
  run(c, 20, () => { c.step(1); });
  const top = c.v.speed;
  r.vmax = top * KMH;
  r.tVmax95 = reach(model, top * 0.95, weather);
  // --- Roue libre
  c = cruise(model, top, { weather });
  const x0 = c.travel; let half = null, stop = null;
  const at = {};
  run(c, 60, (t) => { c.step(0); if (half === null && c.v.speed <= top / 2) half = c.t; if (Math.abs(c.t - 1) < 1e-6) at.one = c.v.speed; if (c.v.speed < 0.05) { stop = c.t; return false; } });
  r.libre1s = (1 - at.one / top) * 100; r.libreMoitie = half; r.libreArret = stop; r.libreDist = c.travel - x0;
  // --- Freinage : S, puis Maj
  for (const [key, speed] of [['50', 50 / KMH], ['max', top]]) {
    if (speed > top + 0.01) { r[`frein${key}`] = r[`main${key}`] = null; continue; }
    for (const [name, th, br] of [['frein', -1, false], ['main', 0, true]]) {
      c = cruise(model, speed, { weather }); let n = 0;
      run(c, 20, () => { c.step(th, 0, br); n++; if (c.v.speed <= 0.3) return false; });
      r[`${name}${key}`] = c.travel; r[`${name}${key}T`] = n * DT;
    }
  }
  // --- Virage établi à 25, 45, 60 km/h : gaz tenu pour garder l'allure
  for (const k of [25, 45, 60]) {
    const speed = k / KMH;
    if (speed > top + 0.01) { r[`rayon${k}`] = null; continue; }
    c = cruise(model, speed, { weather, x: 350, z: 350 });
    const pts = []; let peak = 0; const yaws = [];
    run(c, 3, () => { c.step(gas(c, speed), 1); if (c.t > 1) pts.push({ ...c.v.pos }); yaws.push(Math.abs(c.yaw)); peak = Math.max(peak, c.slip); });
    const yaw = yaws.slice(-20).reduce((a, b) => a + b) / 20, pace = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0) / ((pts.length - 1) * DT);
    r[`rayon${k}`] = pace / yaw; r[`lacet${k}`] = yaw * DEG; r[`accel${k}`] = pace * yaw; r[`perte${k}`] = (1 - c.v.speed / speed) * 100;
    // Réponse : temps avant 90 % de la rotation établie, et rotation qui continue une fois la touche lâchée.
    r[`premier${k}`] = (yaws.findIndex((y) => y >= yaw * 0.1) + 1) * DT;
    r[`reponse${k}`] = (yaws.findIndex((y) => y >= yaw * 0.9) + 1) * DT;
    const h = c.v.heading; run(c, 1, () => { c.step(gas(c, speed), 0); });
    r[`traine${k}`] = Math.abs(wrap(c.v.heading - h)) * DEG;
    // Petit coup de volant : un seul pas (50 ms), puis lâché. Et deux.
    for (const n of [1, 2]) { c = cruise(model, speed, { weather, x: 350, z: 350 }); run(c, 1.5, (t) => { c.step(gas(c, speed), t < n * DT - 1e-6 ? 1 : 0); }); r[`coup${n}_${k}`] = Math.abs(wrap(c.v.heading)) * DEG; }
  }
  // --- Virage de rue à 90°, gaz à fond, entré à 45 km/h : place prise vers l'extérieur
  {
    const speed = Math.min(top, 45 / KMH); c = cruise(model, speed, { weather, x: 350, z: 350 });
    run(c, 6, () => { c.step(1, 1); if (Math.abs(wrap(c.v.heading)) >= Math.PI / 2) return false; });
    r.angleDroit = c.v.pos.z - 350; r.angleDroitCote = Math.abs(c.v.pos.x - 350); r.angleDroitT = c.t; r.angleDroitV = c.v.speed * KMH;
  }
  // --- Frein à main en virage : 45 km/h, volant à fond, 0,8 s de Maj, puis gaz
  {
    const speed = Math.min(top, 45 / KMH); c = cruise(model, speed, { weather, x: 350, z: 350 });
    let slip = 0; run(c, 0.8, () => { c.step(0, 1, true); slip = Math.max(slip, c.slip); });
    r.mainElan = c.pace * KMH; r.mainAngle = Math.abs(wrap(c.v.heading)) * DEG; r.mainGlisse = slip; r.mainVitesse = c.v.speed * KMH;
    // Sans frein à main, même durée, gaz tenu : pour comparer.
    const d = cruise(model, speed, { weather, x: 350, z: 350 }); run(d, 0.8, () => { d.step(gas(d, speed), 1); });
    r.sansMainAngle = Math.abs(wrap(d.v.heading)) * DEG;
    let back = null; const t0 = c.t; run(c, 10, () => { c.step(1, 0); if (c.v.speed >= speed * 0.95) { back = c.t - t0; return false; } });
    r.mainRelance = back;
    // Maj tenu 3 s : tête-à-queue ?
    const e = cruise(model, speed, { weather, x: 350, z: 350 }); let turned = 0; run(e, 3, () => { const h = e.v.heading; e.step(1, 1, true); turned += wrap(e.v.heading - h); });
    r.mainTenu = Math.abs(turned) * DEG;
  }
  // --- Mur frôlé : droit devant à l'angle dit, gaz tenu. Mur le long de x = 360
  {
    const map = WALL;
    const speed = Math.min(top, 45 / KMH);
    for (const a of [5, 10, 20, 30, 45, 90]) {
      const w = ASSETS[model].size[0], l = ASSETS[model].size[2], th = a / DEG;
      // Le coin avant est à 3 m du mur : le choc arrive vite.
      const gap = (w / 2) * Math.cos(th) + (l / 2) * Math.sin(th) + 1.5;
      c = cruise(model, speed, { weather, map, x: 360 - gap, z: 60, h: th });
      let hit = null, low = Infinity, after = null, crashes = 0; const n0 = c.events.length;
      run(c, 6, () => {
        const before = c.v.speed; c.step(gas(c, speed));
        if (hit === null && (c.v.speed < before - 0.02 || Math.abs(wrap(c.v.heading - th)) > 0.002)) hit = c.t;
        if (hit !== null) { low = Math.min(low, c.pace); if (after === null && c.t >= hit + 1) after = c.pace; }
        if (after !== null) return false;
      });
      crashes = c.events.slice(n0).filter((e) => e.type === 'vehicle_crashed').length;
      r[`mur${a}`] = hit === null ? null : { min: (1 - low / speed) * 100, apres1s: (1 - (after ?? 0) / speed) * 100, degats: spec.hp - c.v.hp, chocs: crashes, angleFin: wrap(c.v.heading) * DEG };
    }
  }
  // --- Hors de la route : trottoir à partir de z = 100
  {
    c = cruise(model, top, { weather, map: SIDE, z: 95 });
    let on = null, one = null, peak = 0;
    run(c, 6, () => { const b = c.v.speed; c.step(1); if (c.v.pos.z >= 100 && on === null) on = c.t; if (on !== null) { peak = Math.max(peak, (b - c.v.speed) / DT); if (one === null && c.t >= on + 0.5) one = c.v.speed; } });
    r.trottoirPerte = (1 - c.v.speed / top) * 100; r.trottoirDemi = (1 - one / top) * 100; r.trottoirDecel = peak;
  }
  // --- Marche arrière
  c = car(model, { weather, x: 350, z: 350 }); run(c, 3, () => { c.step(-1); }); r.arriere = -c.v.speed * KMH;
  c = car(model, { weather, x: 350, z: 350 }); let turned = 0; run(c, 3, () => { const h = c.v.heading; c.step(-1, 1); turned += wrap(c.v.heading - h); }); r.arriereTourne = Math.abs(turned) * DEG;
  return r;
}
const WALL = track((x) => x >= 360 && x < 362), SIDE = track(undefined, (x, z) => (z >= 100 ? 'trottoir' : 'route'));

const models = opt('model', Object.keys(VEHICLES).join(',')).split(','), weathers = opt('weather', 'pluie').split(',');
const all = weathers.flatMap((w) => models.map((m) => measure(m, w)));
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(all, null, 1));
const f = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '-' : n.toFixed(d).replace('.', ','));
const table = (head, rows) => console.log([`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n') + '\n');
const name = (r) => (weathers.length > 1 ? `${r.nom} (${r.meteo})` : r.nom);
console.log('Ligne droite');
table(['Modèle', '0-50 (s)', 'Vmax (km/h)', '95 % vmax (s)', 'Libre : perte en 1 s (%)', 'moitié (s)', 'arrêt (s)', 'arrêt (m)', 'S à 50 (m)', 'Maj à 50 (m)', 'S à vmax (m)', 'durée (s)', 'Arrière (km/h)', 'tour arrière 3 s (°)'],
  all.map((r) => [name(r), f(r.t50, 2), f(r.vmax, 0), f(r.tVmax95), f(r.libre1s, 0), f(r.libreMoitie), f(r.libreArret), f(r.libreDist), f(r.frein50), f(r.main50), f(r.freinmax), f(r.freinmaxT), f(r.arriere, 0), f(r.arriereTourne, 0)]));
console.log('Virages');
table(['Modèle', ...[25, 45, 60].flatMap((k) => [`rayon ${k} (m)`, `°/s`]), 'réponse 45 (s)', 'traîne 45 (°)', 'coup de 50 ms à 45 (°)', '100 ms (°)', 'perte en virage 45 (%)', 'angle droit à 45, gaz : avance (m)', 'durée (s)'],
  all.map((r) => [name(r), ...[25, 45, 60].flatMap((k) => [f(r[`rayon${k}`]), f(r[`lacet${k}`], 0)]), f(r.reponse45, 2), f(r.traine45), f(r.coup1_45), f(r.coup2_45), f(r.perte45, 0), f(r.angleDroit), f(r.angleDroitT, 2)]));
console.log('Frein à main : 0,8 s à 45 km/h, volant à fond');
table(['Modèle', 'rotation (°)', 'sans frein (°)', 'glisse maximale (°)', 'vitesse gardée, vers l\'avant / en tout (km/h)', 'relance à 95 % (s)', 'rotation si tenu 3 s (°)'],
  all.map((r) => [name(r), f(r.mainAngle, 0), f(r.sansMainAngle, 0), f(r.mainGlisse), `${f(r.mainVitesse, 0)} / ${f(r.mainElan, 0)}`, f(r.mainRelance), f(r.mainTenu, 0)]));
console.log('Mur frôlé à 45 km/h, gaz tenu : perte au pire / 1 s après (%), dégâts');
table(['Modèle', ...[5, 10, 20, 30, 45, 90].map((a) => `${a}°`), 'Trottoir : perte (%)', 'en 0,5 s (%)', 'freinage (m/s²)'],
  all.map((r) => [name(r), ...[5, 10, 20, 30, 45, 90].map((a) => { const m = r[`mur${a}`]; return m ? `${f(m.min, 0)} / ${f(m.apres1s, 0)} · ${f(m.degats, 0)} PV` : '-'; }), f(r.trottoirPerte, 0), f(r.trottoirDemi, 0), f(r.trottoirDecel)]));

// --- Comparaison au tableau « Ce que je dois ressentir » (docs/PROMPT-GRANDE-CARTE.md, section 2)
const a = all.find((r) => r.modele === 'voiture_a') ?? all[0], ok = (b) => (b ? 'oui' : 'NON');
console.log(`Cibles, ${a.nom} (${a.meteo})`);
table(['Moment', 'Voulu', 'Mesuré', 'Tenu'], [
  ['Départ', '50 km/h en 2 s', `${f(a.t50, 2)} s`, ok(a.t50 <= 2.1)],
  ['Vitesse maximale', '73 km/h', `${f(a.vmax, 0)} km/h`, ok(Math.abs(a.vmax - 73) <= 3)],
  ['Lâché', '12 % par seconde', `${f(a.libre1s, 0)} % la première seconde`, ok(a.libre1s >= 8 && a.libre1s <= 16)],
  ['Direction, premier effet', 'moins de 0,1 s', `${f(a.premier45, 2)} s à 45 km/h`, ok(a.premier45 < 0.1)],
  // Part du plein virage déjà donnée par un appui de 100 ms : 100 % ou plus = tout ou rien. Seuil du banc : 60 %.
  ['Direction progressive', 'pas de tout ou rien', `appui de 100 ms : ${f((a.coup2_45 / (a.lacet45 * 0.1)) * 100, 0)} % du plein virage`, ok(a.coup2_45 / (a.lacet45 * 0.1) < 0.6)],
  // Coin arrondi de 8 m (section 1) + une demi-voie de 2,5 m.
  ['Virage de rue à 45', 'rayon de 10,5 m au plus', `${f(a.rayon45)} m`, ok(a.rayon45 <= 10.5)],
  ['Freinage à 50', 'net, 10 m au plus', `${f(a.frein50)} m`, ok(a.frein50 <= 10)],
  ['Frein à main', 'glisse de 20 à 45°, sans tête-à-queue', `${f(a.mainGlisse)}° de glisse, ${f(a.mainAngle, 0)}° contre ${f(a.sansMainAngle, 0)}° sans`, ok(a.mainGlisse >= 20 && a.mainGlisse <= 50)],
  ['Mur à 10°', 'glisse, perte de 5 à 15 %', `${f(a.mur10?.min, 0)} % au pire`, ok(a.mur10 && a.mur10.min <= 15)],
  ['Mur à 20°', 'glisse, perte de 25 % au plus', `${f(a.mur20?.min, 0)} % au pire`, ok(a.mur20 && a.mur20.min <= 25)],
  ['Trottoir', '15 à 25 % de moins, sans à-coup', `${f(a.trottoirPerte, 0)} %, ${f(a.trottoirDecel)} m/s²`, ok(a.trottoirPerte >= 14 && a.trottoirPerte <= 26 && a.trottoirDecel < 5)],
  ['Marche arrière', 'franche, tourne bien', `${f(a.arriere, 0)} km/h, ${f(a.arriereTourne, 0)}° en 3 s`, ok(a.arriere >= 20 && a.arriereTourne >= 90)],
]);
await vite.close();
process.exit(0);
