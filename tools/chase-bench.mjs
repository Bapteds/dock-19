// Poursuites, passants et rues de gang, sans image. Ne modifie rien dans le projet.
//   node tools/chase-bench.mjs fuite   [--n 60] [--niveau 1,2,3] [--modele voiture_a,...|pied] [--depart suivi,tot] : part des fuites réussies
//   node tools/chase-bench.mjs passants [--n 20] [--modele ...]  : personnes renversées par kilomètre, à fond, sans viser personne ni les éviter
//   node tools/chase-bench.mjs gang    [--n 5] [--modele ...]    : traverser chaque rue de gang en voiture sans tirer, puis s'y arrêter
//   --src /autre/copie   une autre version du code (le dossier qui contient `src`)     --graine 1000   première graine
//   --coeurs 4           parties en même temps      --json sortie.json   --set POLICE.pursuit.sightRange=40   essaie une valeur
// Le code est mis en paquet au départ : on peut continuer à écrire dans `src` pendant la mesure.
//
// `fuite` : le personnage, seul, est recherché. `tot` : il part dès l'incident, la patrouille arrive 15 s après. `suivi` : une voiture de police est
// déjà 28 m derrière lui (un homme à pied : un agent à 20 m). Réussi : la recherche retombe à zéro en moins de 4 minutes, sans arrestation ni hôpital.
// Le conducteur est un robot au clavier : il suit les voies, freine pour tourner, double, recule s'il est coincé, et fuit les agents qu'il voit.
import { fork } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..');
const opt = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : process.argv[i + 1]; };
const DT = 0.05, WAIT = 240;
const COPS = ['agent', 'agent_pompe', 'intervention', 'intervention_bouclier'];
const HEAT = { 1: 32, 2: 60, 3: 88 };

// --- Répartition ------------------------------------------------------------------------------------

async function main() {
  const what = process.argv[2], src = resolve(opt('src', ROOT)), n = Number(opt('n', { fuite: 60, passants: 20, gang: 5 }[what]));
  if (!['fuite', 'passants', 'gang'].includes(what)) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); return; }
  const models = opt('modele', what === 'fuite' ? 'pied,voiture_c,voiture_a,voiture_luxe,voiture_sport' : 'voiture_a,voiture_sport,camion').split(',');
  const first = Number(opt('graine', 1000)), jobs = [];
  for (const model of models) {
    if (what === 'fuite') for (const start of opt('depart', 'suivi,tot').split(',')) for (const level of opt('niveau', '1,2,3').split(',').map(Number)) for (let i = 0; i < n; i++) jobs.push({ what, model, start, level, seed: first + i });
    else for (let i = 0; i < n; i++) jobs.push({ what, model, seed: first + i });
  }
  const dir = mkdtempSync(join(tmpdir(), 'clan-chasse-')), bundle = await pack(src, dir), results = [];
  // Mêlées : une mesure interrompue ou ralentie touche toutes les cases pareil.
  jobs.sort((a, b) => a.seed - b.seed);
  await new Promise((done, fail) => {
    let open = Math.min(Number(opt('coeurs', 4)), jobs.length);
    for (let w = open; w > 0; w--) {
      const child = fork(fileURLToPath(import.meta.url), ['--paquet', bundle, ...process.argv.flatMap((a, i) => (process.argv[i - 1] === '--set' ? ['--set', a] : []))]);
      child.on('message', (r) => { if (r.job) results.push(r); const job = jobs.pop(); if (job) child.send(job); else child.disconnect(); });
      child.on('exit', (code) => { if (code) fail(new Error(`robot arrêté : ${code}`)); else if (--open === 0) done(); });
    }
  });
  rmSync(dir, { recursive: true, force: true });
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(results));
  ({ fuite: showEscapes, passants: showWalkers, gang: showGangs })[what](results);
}
async function pack(src, dir) {
  const { rolldown } = await import(pathToFileURL(join(ROOT, 'node_modules/rolldown/dist/index.mjs')).href), at = (p) => JSON.stringify(join(src, 'src', p));
  const names = { W: 'core/world', TR: 'core/traffic', Q: 'core/query', D: 'data', P: 'core/player' };
  writeFileSync(join(dir, 'entree.ts'), `export * from ${at('core/sim')};\n${Object.entries(names).map(([k, p]) => `export * as ${k} from ${at(p)};`).join('\n')}`);
  const b = await rolldown({ input: join(dir, 'entree.ts'), platform: 'node', logLevel: 'silent' });
  const file = join(dir, 'jeu.mjs');
  await b.write({ file, format: 'esm' });
  return file;
}
const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const median = (l) => (l.length ? [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] : 0);
const by = (list, key) => { const m = new Map(); for (const r of list) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); } return [...m]; };
function errors(list) { const bad = list.filter((r) => r.error); if (bad.length) console.log(`${bad.length} essais ratés : ${[...new Set(bad.map((r) => r.error))].slice(0, 3).join(' | ')}`); }
function showEscapes(all) {
  errors(all);
  const ok = all.filter((r) => !r.error), line = (k, l) => {
    const p = mean(l.map((r) => (r.out === 'seme' ? 1 : 0))), part = (o) => `${Math.round(100 * mean(l.map((r) => (r.out === o ? 1 : 0))))} %`;
    console.log(`| ${k} | ${Math.round(100 * p)} % (${Math.round(100 * Math.sqrt((p * (1 - p)) / l.length))}) | ${part('arrete')} / ${part('hopital')} / ${part('cherche')} | ${median(l.filter((r) => r.out === 'seme').map((r) => r.time)).toFixed(0)} s | ${mean(l.map((r) => r.near)).toFixed(0)} m | ${mean(l.map((r) => r.seen)).toFixed(0)} s | ${mean(l.map((r) => r.pace)).toFixed(0)} | ${mean(l.map((r) => r.spin)).toFixed(1)} s | ${mean(l.map((r) => (r.onFoot ? 1 : 0))).toFixed(2)} | ${l.length} |`);
  };
  console.log('| Cas | S’en sort (marge) | Arrêté / hôpital / encore cherché | Temps, médiane | Police au plus près, moyenne | Vu pendant | km/h | Police qui pivote sur place | À pied | Essais |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const [k, l] of by(ok, (r) => `${r.job.start}, ${r.job.model === 'pied' ? 'à pied' : 'en voiture'}, niveau ${r.job.level}`).sort()) line(k, l);
  for (const [k, l] of by(ok, (r) => `${r.job.start}, ${r.job.model}`).sort()) line(k, l);
  for (const [k, l] of by(ok, (r) => `${r.job.start}, ${r.job.model}, ${r.job.level}`).sort()) line(k, l);
}
function showWalkers(all) {
  errors(all);
  console.log('| Modèle | Renversés par km | dont morts ou à terre | Passants esquivés de près par km | km/h | km | Arrêté sans avancer |\n|---|---|---|---|---|---|---|');
  for (const [k, l] of [...by(all.filter((r) => !r.error), (r) => r.job.model), ['tous', all.filter((r) => !r.error)]]) {
    const km = l.reduce((s, r) => s + r.km, 0), per = (f) => (l.reduce((s, r) => s + f(r), 0) / km).toFixed(2);
    console.log(`| ${k} | ${per((r) => r.hits)} | ${per((r) => r.down)} | ${per((r) => r.close)} | ${mean(l.map((r) => r.pace)).toFixed(0)} | ${km.toFixed(1)} | ${Math.round(100 * mean(l.map((r) => r.still)))} % |`);
  }
}
function showGangs(all) {
  errors(all);
  console.log('| Rue | Traversée : gang en alerte | dont arrêté 6 s / renversé / sans raison | Tirs du gang | Arrêt de 12 s : alerte | Délai après l’arrêt | Descend : alerte | Essais |\n|---|---|---|---|---|---|---|---|');
  const rows = all.filter((r) => !r.error).flatMap((r) => r.streets), part = (l, f) => `${l.filter(f).length} / ${l.length}`;
  for (const [k, l] of [...by(rows, (r) => r.street), ['toutes', rows]]) console.log(`| ${k} | ${part(l, (r) => r.pass)} | ${['arret', 'renverse', 'autre'].map((w) => l.filter((r) => r.why === w).length).join(' / ')} | ${l.reduce((s, r) => s + r.shots, 0)} | ${part(l, (r) => r.stop !== null)} | ${median(l.filter((r) => r.stop !== null).map((r) => r.stop)).toFixed(1)} s | ${part(l, (r) => r.out)} | ${l.length} |`);
}

// --- Une partie ---------------------------------------------------------------------------------------

async function worker() {
  const S = await import(pathToFileURL(opt('paquet')).href);
  process.argv.forEach((a, i) => {
    if (process.argv[i - 1] !== '--set') return;
    const [path, value] = a.split('='), keys = path.split('.');
    let o = S.D;
    for (const k of keys.slice(0, -1)) o = o[k];
    if (o === undefined || !(keys.at(-1) in o)) throw new Error(`clé absente : ${path}`);
    o[keys.at(-1)] = JSON.parse(value);
  });
  process.on('message', (job) => {
    let r;
    try { r = { fuite: escape, passants: mowing, gang: gangs }[job.what](S, job); } catch (e) { r = { error: String(e.stack ?? e).split('\n').slice(0, 2).join(' ') }; }
    process.send({ job, ...r });
  });
  process.send({});
}
const dice = (a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function open(S, seed) {
  const st = S.createNewGame(seed * 7919 + 13);
  st.time.now = 300 + (seed * 197) % 1000;
  const sim = S.createSim(st), g = { S, st, sim, map: sim.map, rnd: dice(seed * 31 + 7), on: [], gang: false };
  g.step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      if (!g.gang && st.mission) st.mission.units = st.mission.units.filter((u) => u.faction !== 'gang');
      for (const e of sim.update(DT + 1e-9)) for (const f of g.on) f(e);
    }
  };
  g.send = (c) => sim.dispatch(c);
  g.me = () => S.P.playerUnit(st);
  g.car = () => st.traffic.vehicles.find((v) => v.id === g.me()?.vehicleId) ?? null;
  g.cops = () => (st.mission?.units ?? []).filter((u) => COPS.includes(u.enemy) && u.life === 'actif');
  g.put = (p) => { const u = g.me(); Object.assign(u.pos, p); Object.assign(u.prevPos, p); u.path = []; };
  g.send({ type: 'enter_city', streetId: g.map.hideout.streetId, followerIds: [] });
  g.step();
  if (!g.me()) throw new Error('sortie refusée');
  return g;
}
const headingOf = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
/** Points de chaussée où poser une voiture, du plus proche au plus loin. */
function roadSpots(g, near) {
  const list = [];
  for (const l of g.map.roads.lanes) {
    if (l.junction !== null || l.length < 24) continue;
    for (let at = 8; at < l.length - 12; at += 4) { const q = along(l, at); list.push({ ...q, lane: l, at }); }
  }
  return list.sort((a, b) => gap(a, near) - gap(b, near));
}
function along(l, at) {
  let left = at;
  for (let i = 1; i < l.points.length; i++) {
    const a = l.points[i - 1], b = l.points[i], len = gap(a, b);
    if (left <= len || i === l.points.length - 1) { const t = left / (len || 1); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: headingOf(a, b) }; }
    left -= len;
  }
}
/** Au volant, là où il y a la place. */
function sitIn(g, model, near, skip = 0) {
  const { S, st } = g;
  for (const q of roadSpots(g, near).slice(skip, skip + 200)) {
    const car = S.TR.spawnVehicle(S.createContext(st, 0), { model, pos: { x: q.x, z: q.z }, heading: q.h, role: 'equipe', mode: 'conduit', crew: [g.me()] });
    if (car) { car.stolen = true; return { car, spot: q }; }
  }
  throw new Error('pas de place pour la voiture');
}

/** Le robot au clavier. `choose(voies, voiture)` choisit la suite à un croisement. `blind` : ne freine ni ne s'écarte pour personne à pied (toujours le cas). */
function pilot(g, choose, pace = 1) {
  const { S, st, map } = g, { lanes } = map.roads, fresh = NEW_MODEL(S);
  let route = [], stuck = 0, back = 0, side = 0, last = '';
  const P = { still: 0, metres: 0 };
  const drives = (l) => l.length > 0 && (l.next.length > 0 || l.junction !== null);
  const start = (car) => {
    let best = null, score = Infinity;
    for (const l of lanes) {
      if (l.junction !== null || !drives(l)) continue;
      for (let at = 0; at < l.length; at += 3) {
        const q = along(l, at), s = gap(q, car.pos) + Math.abs(wrap(q.h - car.heading)) * 5 + (l.length - at < 8 ? 6 : 0);
        if (s < score) { score = s; best = { l, at }; }
      }
    }
    route = [best.l];
  };
  const send = (car, throttle, steer, brake = false) => {
    const input = { throttle, steer: Math.round(steer * 20) / 20, brake }, key = JSON.stringify([car.id, input]);
    if (key === last) return;
    last = key;
    g.send({ type: 'drive', vehicleId: car.id, input });
  };
  P.release = (car) => { send(car, 0, 0, true); };
  P.reset = () => { route = []; last = ''; };
  P.drive = (car) => {
    const spec = S.D.VEHICLES[car.model], v = Math.abs(car.speed), len = S.D.ASSETS[car.model].size[2], wide = S.D.ASSETS[car.model].size[0];
    P.metres += v * DT;
    if (!route.length) start(car);
    // La suite du trajet, en points tous les 1,5 m.
    const need = 14 + v * 2.4, pts = [];
    let from = null, done = 0;
    for (let guard = 0; guard < 3; guard++) {
      let best = Infinity, at = 0;
      for (let s = 0; s <= route[0].length; s += 1) { const q = along(route[0], s), k = gap(q, car.pos); if (k < best) { best = k; at = s; } }
      if (at >= route[0].length - 1 && route.length > 1) { route.shift(); continue; }
      if (best > 14) { start(car); continue; }
      from = at;
      break;
    }
    from ??= 0;
    for (let i = 0; done < need && i < 12; i++) {
      const l = route[i];
      for (let s = i ? 0 : from; s < l.length && done < need; s += 1.5) { pts.push(along(l, s)); done += 1.5; }
      if (done < need && !route[i + 1]) {
        const next = l.next.map((id) => lanes[id]).filter((o) => drives(o) && o.next.some((id) => lanes[id].junction === null ? drives(lanes[id]) : true));
        if (!next.length) break;
        route.push(next.length === 1 ? next[0] : choose(next, car, lanes));
      }
    }
    if (pts.length < 3) { route = []; send(car, 0, 0, true); return; }
    // Marche arrière : coincé.
    if (back > 0) { back -= DT; send(car, -1, side); if (back <= 0) { route = []; stuck = 0; } return; }
    stuck = v < 0.6 ? stuck + DT : 0;
    if (v < 0.6) P.still += DT;
    if (stuck > 1.2) { back = 1.4 + g.rnd(); side = g.rnd() < 0.5 ? -0.7 : 0.7; return; }
    // De quel côté passer : voitures et barrières, prolongées de leur vitesse.
    const things = [];
    for (const o of st.traffic.vehicles) {
      if (o === car || gap(o.pos, car.pos) > need + 6) continue;
      const [ow, , ol] = S.D.ASSETS[o.model].size;
      for (const k of [-0.33, 0, 0.33]) things.push({ x: o.pos.x + Math.sin(o.heading) * ol * k, z: o.pos.z + Math.cos(o.heading) * ol * k, r: ow / 2 + 0.2, vx: Math.sin(o.heading) * o.speed, vz: Math.cos(o.heading) * o.speed });
    }
    for (const p of st.mission.props) things.push({ x: p.rect.cx + p.rect.w / 2, z: p.rect.cz + p.rect.d / 2, r: Math.max(p.rect.w, p.rect.d) / 2, vx: 0, vz: 0 });
    const wall = (x, z) => { const i = (Math.floor(z) - map.z0) * map.width + Math.floor(x) - map.x0; return map.cells[i] !== 0; };
    const free = (off) => {
      for (let i = 1; i < pts.length; i++) {
        const q = pts[i], x = q.x + Math.cos(q.h) * off, z = q.z - Math.sin(q.h) * off, t = (i * 1.5) / Math.max(4, v);
        if (off && wall(x, z)) return i * 1.5;
        if (things.some((o) => Math.hypot(o.x + o.vx * t - x, o.z + o.vz * t - z) < o.r + wide / 2 + 0.15)) return i * 1.5;
      }
      return 99;
    };
    let off = 0, room = -1, top = -Infinity;
    for (const o of [0, 1.6, -1.6, 3.4, -3.4, 5, -5]) {
      const f = free(o), s = Math.min(f, need) - Math.abs(o) * 1.1 - Math.abs(o - (P.off ?? 0)) * 0.5;
      if (s > top) { top = s; off = o; room = f; }
      if (o === 0 && f === 99) break;
    }
    P.off = off;
    // Direction : viser un point plus loin quand on va vite.
    const ahead = clamp(3 + 0.5 * v, 4.5, 12), i = Math.min(pts.length - 1, Math.max(1, Math.round(ahead / 1.5))), q = pts[i];
    const x = q.x + Math.cos(q.h) * off, z = q.z - Math.sin(q.h) * off, d = Math.max(1.5, Math.hypot(x - car.pos.x, z - car.pos.z));
    const turn = wrap(headingOf(car.pos, { x, z }) - car.heading), curve = (2 * Math.sin(clamp(turn, -1.5, 1.5))) / d;
    const lateral = fresh ? spec.grip * 0.9 : 49 / spec.turnRadius;
    const steer = clamp(fresh ? curve / Math.min(1 / spec.turnRadius, lateral / Math.max(1, v * v)) : curve * spec.turnRadius, -1, 1);
    // Allure : freiner avant le virage et avant ce qui bouche tout.
    let want = spec.maxSpeed * pace;
    const brake = spec.braking * 0.6;
    for (let k = 2; k < pts.length - 2; k += 1) {
      const bend = Math.abs(wrap(pts[k + 2].h - pts[k - 2].h)) / 6;
      if (bend > 0.02) want = Math.min(want, Math.sqrt(Math.max(9, (lateral * 0.8) / bend) + 2 * brake * Math.max(0, (k - 2) * 1.5)));
    }
    if (Math.abs(turn) > 0.7) want = Math.min(want, 5);
    if (room < 99) want = Math.min(want, Math.sqrt(2 * brake * Math.max(0, room - len / 2 - 1.5)) + 1);
    send(car, v < want ? 1 : 0, steer, v > want + 1.5);
  };
  return P;
}
/** Le nouveau modèle de conduite est-il branché ? Une berline lancée, touches lâchées, garde alors l'essentiel de son élan. */
let known = null;
function NEW_MODEL(S) {
  if (known !== null) return known;
  const g = open(S, 1), { car } = sitIn(g, 'voiture_a', g.me().pos);
  g.send({ type: 'drive', vehicleId: car.id, input: { throttle: 1, steer: 0, brake: false } });
  g.step(12);
  g.send({ type: 'drive', vehicleId: car.id, input: { throttle: 0, steer: 0, brake: false } });
  const v = car.speed;
  g.step(8);
  known = car.speed > v * 0.85;
  return known;
}

/** Marche au clavier jusqu'à `to`. Vrai une fois arrivé. */
function walker(g) {
  const { S, st, map } = g;
  let path = null, goal = null, redo = 0, last = '';
  const set = (i) => { const intent = { move: { x: 0, z: 0 }, aim: null, run: false, crouch: false, aiming: false, attack: false, ...i }, k = JSON.stringify(intent); if (k !== last) { last = k; g.send({ type: 'player_intent', intent }); } };
  return {
    set,
    go(to, run = true) {
      const me = g.me(), now = st.time.now;
      if (gap(me.pos, to) < 1.5) { set({}); return true; }
      if (!path || goal !== to || now > redo) { path = S.W.findPath(st, map, me.pos, to) ?? []; goal = to; redo = now + 3; }
      while (path.length && gap(me.pos, path[0]) < 0.55) path.shift();
      if (!path.length) { set({}); return true; }
      const l = gap(path[0], me.pos) || 1;
      set({ move: { x: (path[0].x - me.pos.x) / l, z: (path[0].z - me.pos.z) / l }, run });
      return false;
    },
  };
}

// --- Fuite ----------------------------------------------------------------------------------------------

function escape(S, { model, start, level, seed }) {
  const g = open(S, seed), { st, map } = g, inCar = model !== 'pied', street = map.streets[map.streetIds[seed % map.streetIds.length]];
  const pts = [...street.civilianSpawns, ...street.patrol];
  g.put(pts[Math.floor(seed * 7.3) % pts.length]);
  g.step(160);
  if (!g.me()) throw new Error('personnage perdu');
  let spot = null;
  if (inCar) spot = sitIn(g, model, g.me().pos).spot;
  // Un incident vu : la recherche est au milieu du niveau.
  const crime = { ...g.me().pos }, m = st.mission, data = S.D.POLICE.levels.find((l) => l.level === level);
  st.police.heat = HEAT[level]; st.police.level = level; st.police.unseenFor = 0;
  if (inCar) g.car().wanted = true;
  if (start === 'tot') m.memo.police_a = m.elapsed + 15;
  else chaseCar(g, level, crime, spot, inCar, data);
  const t0 = st.time.now, seenAt = new Map(), walk = walker(g), spots = map.walkSpots.map((s) => s.pos), r = { out: 'cherche', time: 0, near: 200, seen: 0, pace: 0, spin: 0, onFoot: false };
  const known = () => [...seenAt.values()].filter((s) => st.time.now - s.at < 20).map((s) => s.pos);
  const score = (q, from) => Math.min(70, ...known().map((p) => gap(p, q))) + Math.min(60, gap(crime, q)) * 0.6 - Math.min(120, gap(from, q)) * 0.15 + g.rnd() * 10;
  const robot = pilot(g, (next, car, lanes) => next.map((l) => {
    const exit = lanes[l.next[0]] ?? l, end = exit.points.at(-1);
    return { l, s: score(end, car.pos) };
  }).sort((a, b) => b.s - a.s)[0].l);
  let goal = null, until = 0, moved = 0;
  // Le temps de comprendre et de démarrer.
  g.step(start === 'tot' ? 16 + Math.floor(g.rnd() * 16) : 6);
  while (st.time.now - t0 < WAIT) {
    const me = g.me();
    if (st.player.status.kind !== 'libre' || !me || st.phase !== 'mission') { r.out = st.player.status.kind === 'arrete' ? 'arrete' : 'hopital'; break; }
    if (me.life !== 'actif') { g.step(); continue; }
    if (st.police.level === 0 && typeof st.mission.memo.police_a !== 'number') { r.out = 'seme'; break; }
    if (st.time.tick % 4 === 0) {
      let close = 200;
      for (const u of g.cops()) {
        const d = gap(u.pos, me.pos);
        close = Math.min(close, d);
        if (d < 50 && S.W.lineOfSight(st, map, u.pos, me.pos)) seenAt.set(u.id, { pos: { ...u.pos }, at: st.time.now });
      }
      r.near = Math.min(r.near, close);
      if (g.cops().some((u) => u.ai?.lastSeen?.unitId === me.id && st.time.now - u.ai.lastSeen.at < 0.6)) r.seen += 0.2;
    }
    // Une voiture de police qui tourne plus serré que ses roues ne le permettent.
    for (const v of st.traffic.vehicles) {
      if (v.role !== 'police' || v.mode !== 'conduit') continue;
      const turned = Math.abs(wrap(v.heading - v.prevHeading)), went = Math.hypot(v.pos.x - v.prevPos.x, v.pos.z - v.prevPos.z);
      if (turned > 0.01 && turned > (went * 2.2) / S.D.VEHICLES[v.model].turnRadius) r.spin += DT;
    }
    const car = g.car();
    if (car) { robot.drive(car); moved += Math.abs(car.speed) * DT; r.drove = (r.drove ?? 0) + DT; g.step(); continue; }
    if (inCar) r.onFoot = true;
    const hot = known().length > 0 && [...seenAt.values()].some((s) => st.time.now - s.at < 6), far = gap(me.pos, crime) > 45;
    if (!goal || st.time.now > until) {
      goal = null;
      if (hot || !far) for (let i = 0, best = -Infinity; i < 14; i++) { const q = spots[Math.floor(g.rnd() * spots.length)], s = score(q, me.pos); if (s > best) { best = s; goal = q; } }
      until = st.time.now + 14;
    }
    if (goal && (hot || !far)) { if (walk.go(goal)) until = 0; } else walk.set({ crouch: true });
    g.step();
  }
  r.time = st.time.now - t0;
  r.pace = r.drove ? (moved / r.drove) * 3.6 : 0;
  return r;
}
/** Une voiture de police 28 m derrière sur la même voie ; à pied, son équipage à 20 m, voiture arrêtée à côté. */
function chaseCar(g, level, crime, spot, inCar, data) {
  const { S, st, map } = g, ctx = S.createContext(st, 0), m = st.mission, ids = Object.entries(data.squad).flatMap(([id, n]) => Array(n).fill(id));
  const heavy = ids.includes('intervention'), model = heavy ? 'fourgon_intervention' : 'voiture_police', men = ids.slice(0, heavy ? 4 : 2), me = g.me();
  const want = inCar ? 28 : 20, spots = roadSpots(g, me.pos).map((q) => {
    const bearing = headingOf(q, me.pos), behind = inCar ? Math.abs(wrap(bearing - q.h)) + Math.abs(wrap(q.h - spot.h)) : 0;
    return { q, s: Math.abs(gap(q, me.pos) - want) + behind * 12 + (S.W.lineOfSight(st, map, q, me.pos) ? 0 : 15) };
  }).sort((a, b) => a.s - b.s);
  for (const { q } of spots.slice(0, 80)) {
    const aside = { x: q.x + Math.cos(q.h) * 5, z: q.z - Math.sin(q.h) * 5 }, crew = men.map((id) => S.W.spawnEnemy(ctx, m, id, 'police', aside, crime, crime));
    const car = S.TR.spawnVehicle(ctx, { model, pos: { x: q.x, z: q.z }, heading: q.h, role: 'police', mode: 'conduit', crew });
    if (car) {
      for (const u of crew) { u.ai.lastSeen = { unitId: me.id, pos: { ...me.pos }, at: st.time.now }; }
      // Cette équipe est la première vague.
      m.memo[`police_vagues_${level}`] = 1; m.memo.police_niveau = level;
      return;
    }
    m.units = m.units.filter((u) => !crew.includes(u));
  }
  throw new Error('pas de place pour la police');
}

// --- Passants ---------------------------------------------------------------------------------------------

function mowing(S, { model, seed }) {
  const g = open(S, seed), { st, map } = g, street = map.streets[map.streetIds[seed % map.streetIds.length]];
  g.put(street.civilianSpawns[seed % street.civilianSpawns.length]);
  g.step(100);
  sitIn(g, model, g.me().pos);
  const r = { hits: 0, down: 0, close: 0, km: 0, pace: 0, still: 0 }, me = g.me().id, hit = new Set(), near = new Set(), wide = S.D.ASSETS[model].size[0] / 2;
  g.on.push((e) => {
    if (e.type === 'unit_run_over' && e.driverId === me) { r.hits++; hit.add(e.unitId); }
    if ((e.type === 'unit_down' || e.type === 'unit_died') && hit.has(e.unitId)) { r.down++; hit.delete(e.unitId); }
  });
  const robot = pilot(g, (next) => next[Math.floor(g.rnd() * next.length)]), time = 90;
  for (let i = 0; i < time / DT; i++) {
    const car = g.car();
    if (!car) throw new Error('voiture perdue');
    // Ni police ni panne : seule la conduite compte.
    st.police.heat = 0; st.police.level = 0; car.hp = S.D.VEHICLES[model].hp; car.burnLeft = null;
    const u = g.me(); u.hp = u.stats.maxHp; u.bleeding = 0;
    if (i % 2 === 0 && Math.abs(car.speed) > 6) for (const w of st.crowd.walkers) {
      const dx = w.pos.x - car.pos.x, dz = w.pos.z - car.pos.z, sin = Math.sin(car.heading), cos = Math.cos(car.heading);
      if (Math.abs(dx * sin + dz * cos) < 3 && Math.abs(dx * cos - dz * sin) < wide + 1.2) near.add(w.id);
    }
    robot.drive(car);
    g.step();
  }
  r.close = near.size; r.km = robot.metres / 1000; r.pace = (robot.metres / time) * 3.6; r.still = robot.still / time;
  return r;
}

// --- Rues de gang ---------------------------------------------------------------------------------------------

function gangs(S, { model, seed }) {
  const streets = [];
  for (const id of Object.keys(S.D.STREETS)) {
    const g = open(S, seed + streets.length * 100), { st, map } = g;
    g.gang = true;
    const street = map.streets[id], zone = street.captureZone, centre = S.Q.rectCenter(zone);
    const calm = () => { st.police.heat = 0; st.police.level = 0; const u = g.me(); u.hp = u.stats.maxHp; u.bleeding = 0; };
    // Ceux qui se battent contre lui, de n'importe quelle rue : pas deux gangs entre eux.
    const angry = () => st.mission.units.some((u) => u.faction === 'gang' && u.life === 'actif' && u.ai?.mode === 'combat' && u.ai.lastSeen?.unitId === g.me()?.id);
    // La voie qui passe le plus près du milieu de la zone.
    const lane = map.roads.lanes.filter((l) => l.junction === null && l.length > 20).map((l) => {
      let best = { l, at: 0, d: Infinity };
      for (let at = 0; at < l.length; at += 1) { const d = gap(along(l, at), centre); if (d < best.d) best = { l, at, d }; }
      return best;
    }).sort((a, b) => a.d - b.d)[0];
    g.put(street.civilianSpawns[0]);
    g.step(40);
    let car = null;
    for (const at of [5, 8, 12, 16]) {
      const q = along(lane.l, at);
      st.traffic.vehicles = st.traffic.vehicles.filter((v) => gap(v.pos, q) > 8);
      car = S.TR.spawnVehicle(S.createContext(st, 0), { model, pos: { x: q.x, z: q.z }, heading: q.h, role: 'equipe', mode: 'conduit', crew: [g.me()] });
      if (car) break;
    }
    if (!car) continue;
    const r = { street: id, pass: false, why: null, shots: 0, stop: null, out: false };
    let rolled = st.time.now, hurt = false;
    g.on.push((e) => { if (e.type === 'shot' && e.faction === 'gang' && e.targetId === g.me()?.id) r.shots++; if (e.type === 'unit_run_over' && e.driverId === g.me()?.id) hurt = true; });
    const robot = pilot(g, (next) => next[Math.floor(g.rnd() * next.length)], 0.8);
    // Aller-retour devant eux : 25 s de route qui commence dans leur rue.
    for (let i = 0; i < 25 / DT && g.car(); i++) { calm(); robot.drive(car); g.step(); if (Math.abs(car.speed) > 1) rolled = st.time.now; if (!r.pass && angry()) { r.pass = true; r.why = hurt ? 'renverse' : st.time.now - rolled > 5.5 ? 'arret' : 'autre'; } }
    const shots = r.shots;
    // Puis il s'arrête devant la zone, moteur en marche.
    if (g.car() && !r.pass) {
      const q = along(lane.l, clamp(lane.at, 6, lane.l.length - 6));
      st.traffic.vehicles = st.traffic.vehicles.filter((v) => v === car || gap(v.pos, q) > 8);
      Object.assign(car.pos, { x: q.x, z: q.z }); Object.assign(car.prevPos, { x: q.x, z: q.z }); car.heading = car.prevHeading = q.h; car.speed = 0;
      robot.release(car);
      const t0 = st.time.now;
      while (st.time.now - t0 < 14 && g.car()) { calm(); g.step(); if (r.stop === null && angry()) r.stop = st.time.now - t0; }
      if (r.stop === null) {
        g.send({ type: 'order', unitIds: [g.me().id], order: { type: 'descendre' } });
        for (let i = 0; i < 400; i++) { calm(); g.step(); if (angry()) { r.out = true; break; } }
      }
    }
    r.shots = shots;
    streets.push(r);
  }
  return { streets };
}

if (process.send) await worker(); else await main();
