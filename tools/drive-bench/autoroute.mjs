// Le joueur sur l'autoroute, par le vrai jeu et sans image.
//   node tools/drive-bench/autoroute.mjs [--trajets 40] [--graine 1] [--src /autre/copie] [--detail] [--trace 3]
// 1. L'ordre `conduire` depuis une voie d'autoroute, vers l'autre côté de la glissière puis n'importe où : arrivé, mètres à contresens.
// 2. Pied au plancher tout droit (clavier) : vitesse atteinte, puis choc à fond : rien de traversé, voiture hors d'usage, joueur vivant.
// Cibles : 0 m à contresens, aucun mort d'un coup, rien de traversé. Sort en erreur sinon.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '../..'), DT = 0.05, { hypot, sin, cos, atan2, max, min, floor } = Math;
const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`), v = process.argv[i + 1]; return i < 0 ? d : v === undefined || v.startsWith('--') ? true : v; };
const src = resolve(opt('src', ROOT)), dir = mkdtempSync(join(tmpdir(), 'clan-autoroute-')), at = (p) => JSON.stringify(join(src, 'src', p));
const { rolldown } = await import(pathToFileURL(join(ROOT, 'node_modules/rolldown/dist/index.mjs')).href);
writeFileSync(join(dir, 'e.ts'), `export * from ${at('core/sim')};\nexport * as D from ${at('data')};\nexport * as T from ${at('core/traffic/index')};\nexport * as F from ${at('core/traffic/flow')};\nexport * as C from ${at('core/traffic/common')};`);
const b = await rolldown({ input: join(dir, 'e.ts'), platform: 'node', logLevel: 'silent' }); await b.write({ file: join(dir, 'jeu.mjs'), format: 'esm' });
const S = await import(pathToFileURL(join(dir, 'jeu.mjs')).href); rmSync(dir, { recursive: true, force: true });
let s = Number(opt('graine', 1)) * 7919; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32), pick = (l) => l[floor(rnd() * l.length)];

function start(seed, model, lane, d, empty) {
  const state = S.createNewGame(1000 + seed), sim = S.createSim(state), { map } = sim;
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(DT + 1e-9);
  const me = state.mission.units.find((u) => u.faction === 'equipe');
  if (empty) { S.D.TRAFFIC.maxVehicles = 0; state.traffic.vehicles = []; }
  const p = S.F.pointAt(lane, d), h = S.F.headingAt(lane, d), q = { ...p, ...(lane.level ? { level: 1 } : {}) };
  // L'équipe part de là : la fenêtre de simulation doit suivre avant le premier ordre.
  const car = S.T.spawnVehicle(S.createContext(state, DT), { model, pos: q, heading: h, role: 'equipe', mode: 'conduit', crew: [me] });
  for (let i = 0; i < 20; i++) { car.speed = 0; sim.update(DT + 1e-9); }
  Object.assign(car.pos, q); car.heading = h; car.speed = 0;
  return { state, sim, map, me, car };
}
const step = (g) => { const e = g.sim.update(DT + 1e-9); g.state.police.heat = 0; g.state.police.level = 0; g.state.city.events = []; return e; };
const probe = start(0, 'voiture_a', S.createSim(S.createNewGame(1)).map.roads.lanes.find((l) => l.fast && l.junction === null), 10), { lanes } = probe.map.roads;
const fast = lanes.filter((l) => l.fast && l.junction === null && l.length > 40), road = lanes.filter((l) => l.junction === null && l.length > 20 && !l.fast);
const oneWay = (l) => l.fast || (l.street && l.junction === null && l.opposite === null);
/** Une voie de sens unique est sous ses roues dans l'autre sens, aucune dans le sien. */
const wrongWay = (car, list) => { const under = list.map((l) => ({ l, q: S.F.project(l, car.pos) })).filter((o) => o.q.gap < 2 && (o.l.level ? 1 : 0) === (car.pos.level ? 1 : 0)), face = (o) => cos(car.heading - S.F.headingAt(o.l, o.q.at)); return under.some((o) => oneWay(o.l) && face(o) < -0.6) && !under.some((o) => face(o) > 0.5); };
let bad = 0;
const N = Number(opt('trajets', 40)), sums = {};
for (let run = Number(opt('depuis', 0)); run < N; run++) {
  s = Number(opt('graine', 1)) * 7919 + run * 104729; for (let i = 0; i < 5; i++) rnd();
  const across = run % 2 === 0, from = pick(fast), d = 8 + rnd() * (from.length - 16);
  let to = null;
  if (across) { const a = S.F.pointAt(from, d), h = S.F.headingAt(from, d), o = lanes.filter((l) => l.fast && l.junction === null).map((l) => ({ l, q: S.F.project(l, a) })).filter((o) => o.q.gap < 30 && cos(h - S.F.headingAt(o.l, o.q.at)) < -0.5).sort((x, y) => x.q.gap - y.q.gap)[0]; if (o) to = S.F.pointAt(o.l, min(o.l.length - 1, o.q.at)); }
  else { const l = pick(road); to = S.F.pointAt(l, l.length / 2); }
  if (!to) continue;
  const g = start(run, 'voiture_a', from, d), { car, me } = g, r = { run, sorte: across ? 'en face' : 'ailleurs', m: 0, contresens: 0, vmax: 0, chocs: 0, fini: false, t: 0 };
  g.sim.dispatch({ type: 'order', unitIds: [me.id], order: { type: 'conduire', to } });
  let old = { ...car.pos };
  for (let t = 0; t < 20 * 400; t++) {
    me.hp = me.stats.maxHp; me.bleeding = 0; car.hp = S.D.VEHICLES.voiture_a.hp;
    for (const e of step(g)) if (e.type === 'vehicle_crashed' && e.vehicleId === car.id) r.chocs++;
    const ds = hypot(car.pos.x - old.x, car.pos.z - old.z); r.m += ds; r.vmax = max(r.vmax, car.speed); r.t += DT; old = { ...car.pos };
    if (ds > 0.05 && t % 2 === 0 && wrongWay(car, lanes.filter((l) => l.junction === null && min(...l.points.map((q) => hypot(q.x - car.pos.x, q.z - car.pos.z))) < 60))) r.contresens += 2 * ds;
    if (Number(opt('trace', -1)) === run && t % 40 === 0) console.log(r.t.toFixed(0), car.pos.x.toFixed(0), car.pos.z.toFixed(0), car.pos.level ?? 0, (car.speed * 3.6).toFixed(0), r.contresens.toFixed(0), car.memo.chemin?.split(";").length, car.memo.chemin?.split(";").filter((_, i, a) => i % 25 === 0 || i === a.length - 1).slice(0, 9).join(" "), "fin", car.memo.chemin?.split(";").slice(-34).filter((_, i) => i % 6 === 3).join(" "), "rang", car.memo.rang, "essais", car.memo.essais, car.memo.bouches);
    if (!me.order && t > 5) break;
  }
  r.reste = hypot(car.pos.x - to.x, car.pos.z - to.z); r.fini = r.reste < 8;
  if (opt('detail', false)) console.log(JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v)), `(${from.id} -> ${to.x.toFixed(0)}, ${to.z.toFixed(0)})`);
  const q = (sums[r.sorte] ??= { n: 0, fini: 0, m: 0, contresens: 0, t: 0, chocs: 0, vmax: 0 }); q.n++; q.fini += r.fini; for (const k of ['m', 'contresens', 't', 'chocs']) q[k] += r[k]; q.vmax = max(q.vmax, r.vmax);
}
for (const [k, q] of Object.entries(sums)) { console.log(`Ordre ${k} : ${q.fini}/${q.n} arrivés, ${(q.m / q.n).toFixed(0)} m en moyenne, ${(3.6 * q.m / q.t).toFixed(0)} km/h (${(3.6 * q.vmax).toFixed(0)} au plus), ${q.contresens.toFixed(0)} m à contresens, ${q.chocs} chocs`); if (q.contresens > 5) bad++; }

for (const model of ['voiture_a', 'voiture_sport', 'camion']) {
  // Élan sur l'autoroute, les yeux sur la voie.
  let best = 0;
  const long = fast.filter((l) => l.stopAt === null || l.length > 100), g = start(3, model, long[0], 6, true), { car } = g; g.me.hp = g.me.stats.maxHp;
  for (let t = 0; t < 20 * 25; t++) {
    const l = lanes.filter((o) => o.fast || (o.junction !== null && lanes[o.next[0]]?.fast)).map((o) => ({ o, q: S.F.project(o, car.pos) })).filter((o) => cos(car.heading - S.F.headingAt(o.o, o.q.at)) > 0.7).sort((x, y) => x.q.gap - y.q.gap)[0];
    if (!l) break;
    const look = l.q.at + 10 + car.speed * 0.6, n = look > l.o.length ? lanes[l.o.next[0]] : l.o, p = S.F.pointAt(n ?? l.o, n === l.o ? look : min(n?.length ?? 0, look - l.o.length));
    const err = atan2(sin(atan2(p.x - car.pos.x, p.z - car.pos.z) - car.heading), cos(atan2(p.x - car.pos.x, p.z - car.pos.z) - car.heading));
    g.sim.dispatch({ type: 'drive', vehicleId: car.id, input: { throttle: 1, steer: max(-1, min(1, err * 5)), brake: false } });
    step(g); best = max(best, car.speed);
  }
  // Choc à fond, à tous les angles, à toutes les places.
  const wrecks = [], life = [], crossed = [];
  for (let k = 0; k < 24; k++) {
    const l = fast[floor((k + 0.5) / 24 * fast.length)], h = start(k, model, l, l.length / 2, true), c = h.car, side = k % 2 ? 1 : -1, turn = [0.4, 0.9, 1.5][k % 3] * side;
    c.heading += turn; c.speed = S.D.VEHICLES[model].maxSpeed * S.D.ROAD_KINDS.motorway; h.me.hp = h.me.stats.maxHp;
    h.sim.dispatch({ type: 'drive', vehicleId: c.id, input: { throttle: 1, steer: 0, brake: false } });
    const hp0 = h.me.hp, p0 = { ...c.pos }, hd = c.heading; let hit = null, deep = 0;
    for (let t = 0; t < 60; t++) {
      for (const e of step(h)) if (e.type === 'vehicle_crashed' && e.vehicleId === c.id && !hit) hit = { v: hypot(c.pos.x - p0.x, c.pos.z - p0.z), force: e.force };
      const x = floor(c.pos.x), z = floor(c.pos.z), i = (z - h.map.z0) * h.map.width + x - h.map.x0; if (!c.pos.level && h.map.cells[i] > 1) { deep++; if (opt('detail', false)) console.log('dans', x, z, 'depuis', p0, 'cap', hd.toFixed(2), 'pas', t, c.speed.toFixed(1), hit); }
      if (hit) break;
    }
    for (let t = 0; t < 10; t++) step(h);
    if (hit) { wrecks.push(c.hp / S.D.VEHICLES[model].hp); life.push(h.me.life === 'actif' ? h.me.hp / hp0 : 0); }
    if (deep) crossed.push(l.street);
  }
  const worst = life.length ? min(...life) : 1; if (worst <= 0 || crossed.length) bad++;
  console.log(`${model} : ${(best * 3.6).toFixed(0)} km/h ; ${wrecks.length} chocs à ${(S.D.VEHICLES[model].maxSpeed * S.D.ROAD_KINDS.motorway * 3.6).toFixed(0)} km/h : état de la voiture ${wrecks.map((x) => (100 * x).toFixed(0)).sort((a, b) => a - b).join(' ')} %, vie du joueur au plus bas ${(100 * worst).toFixed(0)} %, dans un mur ${crossed.length} ${crossed.slice(0, 3)}`);
}
process.exit(bad ? 1 : 0);
