// Circulation seule, sans joueur au volant et sans image : le personnage attend hors de la chaussée, à plusieurs endroits de la ville.
//   node tools/drive-bench/circulation.mjs [--essais 12] [--minutes 8] [--coeurs 3] [--zone ville|neuf|autoroute|ouest|tunnels|tout] [--src /autre/copie] [--graine 1] [--json sortie.json] [--detail]
//   --set TRAFFIC.follow.gap=3   essaie une valeur
// Cibles : aucun véhicule bloqué plus de 60 s, aucun contresens, aucun vers un péage fermé. Sort en erreur si l'une n'est pas tenue.
// Arrêt : moins de 0,3 m/s sans interruption. Bloqué : pas plus de 4 m parcourus. Contresens : face à une voie de sens unique ou d'autoroute,
// ou suivant les voies à l'envers hors dépassement. Le code est mis en paquet au départ : on peut continuer à écrire pendant la mesure.
import { fork } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), SELF = fileURLToPath(import.meta.url), DT = 0.05;
const opt = (name, def) => { const i = process.argv.indexOf(`--${name}`), v = process.argv[i + 1]; return i < 0 ? def : v === undefined || v.startsWith('--') ? true : v; };
const { hypot, sin, cos, atan2, abs, max, min, floor } = Math, wrap = (a) => atan2(sin(a), cos(a));

async function main() {
  const src = resolve(opt('src', ROOT)), dir = mkdtempSync(join(tmpdir(), 'clan-circulation-'));
  const { rolldown } = await import(pathToFileURL(join(ROOT, 'node_modules/rolldown/dist/index.mjs')).href), at = (p) => JSON.stringify(join(src, 'src', p));
  writeFileSync(join(dir, 'entree.ts'), `export * from ${at('core/sim')};\nexport * as D from ${at('data')};\nexport * as P from ${at('core/player')};\nexport * as F from ${at('core/traffic/flow')};\nexport * as C from ${at('core/traffic/common')};\nexport * as W from ${at('core/world')};`);
  const b = await rolldown({ input: join(dir, 'entree.ts'), platform: 'node', logLevel: 'silent' }), file = join(dir, 'jeu.mjs');
  await b.write({ file, format: 'esm' });
  const zones = { tout: ['ville', 'neuf', 'autoroute', 'ouest', 'tunnels'] }[opt('zone', 'ville')] ?? [opt('zone', 'ville')], jobs = [], results = [];
  for (const zone of zones) for (let i = 0; i < Number(opt('essais', 12)); i++) jobs.push({ zone, seed: Number(opt('graine', 1)) + i, minutes: Number(opt('minutes', 8)) });
  jobs.reverse();
  await new Promise((done, fail) => {
    let open = min(Number(opt('coeurs', 3)), jobs.length);
    for (let w = open; w > 0; w--) {
      const child = fork(SELF, ['--paquet', file, ...process.argv.flatMap((a, i) => (process.argv[i - 1] === '--set' ? ['--set', a] : []))]);
      child.on('message', (r) => { if (r.job) { results.push(r); if (r.error) console.log(r.error); } const job = jobs.pop(); if (job) child.send(job); else child.disconnect(); });
      child.on('exit', (code) => { if (code) fail(new Error(`essai arrêté : ${code}`)); else if (--open === 0) done(); });
    }
  });
  rmSync(dir, { recursive: true, force: true });
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(results));
  const sum = (l, k) => l.reduce((a, r) => a + (r[k] ?? 0), 0), list = (l, k) => l.flatMap((r) => r[k] ?? []);
  console.log('| Zone | Essais, min | Voitures | km/h (autoroute) | Attentes au croisement > 40 / 80 / 120 s | Bloqué > 60 s | Contresens | Renversés | Chevauchements | Dépassements | Vus apparaître / disparaître | Tunnels : entrés / sortis | Vers un péage | Pas, ms : moyenne, 99 % |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  let bad = 0;
  for (const zone of zones) {
    const l = results.filter((r) => r.job.zone === zone && !r.error);
    if (!l.length) { bad++; continue; }
    const w = list(l, 'waits');
    bad += sum(l, 'stuck') + sum(l, 'wrong') + sum(l, 'toll');
    console.log(`| ${zone} | ${l.length}, ${sum(l, 'minutes')} | ${(sum(l, 'cars') / l.length).toFixed(1)} | ${(3.6 * sum(l, 'speed') / l.length).toFixed(1)} (${(3.6 * sum(l, 'fastSpeed') / max(1, sum(l, 'fastN'))).toFixed(0)}) | ${w.filter((x) => x > 40).length} / ${w.filter((x) => x > 80).length} / ${w.filter((x) => x > 120).length} | ${sum(l, 'stuck')} | ${sum(l, 'wrong')} | ${sum(l, 'runOver')} | ${sum(l, 'overlap')} | ${sum(l, 'passes')} | ${sum(l, 'popIn')} / ${sum(l, 'popOut')} | ${sum(l, 'gates')} / ${sum(l, 'out')} | ${sum(l, 'toll')} | ${(sum(l, 'ms') / l.length).toFixed(2)}, ${max(...l.map((r) => r.ms99)).toFixed(1)} |`);
  }
  if (opt('detail', false)) for (const r of results) for (const s of r.notes ?? []) console.log(`${r.job.zone} ${r.job.seed} ${s}`);
  process.exit(bad ? 1 : 0);
}

async function worker() {
  const S = await import(pathToFileURL(opt('paquet')).href);
  process.argv.forEach((a, i) => { if (process.argv[i - 1] !== '--set') return; const [path, v] = a.split('='), k = path.split('.'); let o = S.D; for (const q of k.slice(0, -1)) o = o[q]; if (!o || !(k.at(-1) in o)) throw new Error(`clé absente : ${path}`); o[k.at(-1)] = JSON.parse(v); });
  process.on('message', (job) => { let r; try { r = run(S, job); } catch (e) { r = { error: String(e.stack ?? e).split('\n').slice(0, 4).join(' ') }; } process.send({ job, ...r }); });
  process.send({});
}

function run(S, { zone, seed, minutes }) {
  const st = S.createNewGame(seed * 7919 + 13);
  st.time.now = 300 + (seed * 197) % 1000;
  const sim = S.createSim(st), { map } = sim, { lanes } = map.roads;
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
  sim.update(DT + 1e-9);
  // Où attendre : à côté d'une voie de la zone, hors de la chaussée, chaque essai ailleurs.
  const home = (p) => p.x > 0 && p.x < 240 && p.z > 0 && p.z < 190, x0 = map.x0 ?? 0, z0 = map.z0 ?? 0;
  const ends = (S.W.ROAD_ENDS ?? []).flatMap((e) => { const l = lanes.find((o) => o.street === e.street && !o.next.length); return l ? [{ ...e, at: l.points.at(-1) }] : []; });
  const inZone = lanes.filter((l) => l.junction === null && l.length > 12 && { ville: home(l.points[0]), neuf: !home(l.points[0]) && !l.fast, autoroute: l.fast, ouest: l.points[0].x < -480 && !l.fast, tunnels: ends.some((e) => e.kind === 'tunnel' && hypot(e.at.x - l.points[0].x, e.at.z - l.points[0].z) < 130) }[zone]);
  if (!inZone.length) throw new Error(`rien dans la zone ${zone}`);
  let spot = null;
  for (let k = 0; k < 2000 && !spot; k++) {
    const l = inZone[floor((((seed * 0.6180339 + k * 0.7548776) % 1) + 1) % 1 * inZone.length)], a = S.F.pointAt(l, l.length * ((k * 0.37) % 1)), h = S.F.headingAt(l, 0), off = 7 + (k % 14);
    const p = { x: a.x - cos(h) * off, z: a.z + sin(h) * off }, i = (floor(p.z) - z0) * map.width + floor(p.x) - x0;
    if ([0, 'libre'].includes(map.cells[i]) && ![0, 'route', undefined].includes(map.ground[i]) && !lanes.some((o) => S.F.project(o, p).gap < 5)) spot = p;
  }
  if (!spot) throw new Error('pas de place où attendre');
  const me = () => S.P.playerUnit(st);
  const hold = () => { const u = me(); if (!u) throw new Error('personnage perdu'); Object.assign(u.pos, spot); Object.assign(u.prevPos, spot); u.path = []; u.hp = u.stats.maxHp; u.bleeding = 0; st.police.heat = 0; st.police.level = 0; if (st.city.events.length) st.city.events = []; };
  hold(); st.traffic.vehicles = []; delete st.traffic.memo.peuple;
  const r = { minutes, cars: 0, speed: 0, fastSpeed: 0, fastN: 0, waits: [], stuck: 0, wrong: 0, runOver: 0, overlap: 0, passes: 0, popIn: 0, popOut: 0, toll: 0, gates: 0, out: 0, ms: 0, ms99: 0, notes: [] };
  const cars = new Map(), times = [], ticks = minutes * 60 / DT, touching = new Set();
  const near = (p, reach) => lanes.filter((l) => l.junction === null && min(...l.points.map((q) => hypot(q.x - p.x, q.z - p.z))) < reach + 12);
  let samples = 0, seen = new Map();
  const say = (v, what) => { const q = v.lane ? lanes[v.lane.id] : null; r.notes.push(`${what} n${v.id} ${v.model} ${v.role}/${v.mode} (${v.pos.x.toFixed(0)}, ${v.pos.z.toFixed(0)}) voie ${v.lane?.id} ${v.lane?.at.toFixed(1)}/${q?.length.toFixed(1)} croisement ${q?.stopAt ?? q?.junction} -> ${v.route} t ${st.time.now.toFixed(0)} ${JSON.stringify(v.memo)}`); };
  const end = (c, v) => { if (c.stop > 40 && c.cross) r.waits.push(+c.stop.toFixed(1)); if (c.stop > 60) say(v, `arrêt de ${c.stop.toFixed(0)} s`); c.stop = 0; c.cross = false; };
  for (let t = 0; t < ticks; t++) {
    hold();
    const a = performance.now(), events = sim.update(DT + 1e-9); times.push(performance.now() - a);
    for (const e of events) if (e.type === 'unit_run_over' && !st.traffic.vehicles.find((v) => v.id === e.vehicleId && v.role !== 'ambiant')) { r.runOver++; const v = st.traffic.vehicles.find((o) => o.id === e.vehicleId), w = [...st.crowd.walkers, ...st.mission.units].find((o) => o.id === e.unitId); if (v) say(v, `RENVERSE ${w?.action ?? w?.faction} (${w?.pos.x.toFixed(1)}, ${w?.pos.z.toFixed(1)}) passage ${w ? map.roads.crosswalks.some((c) => hypot(c.rect.cx + c.rect.w / 2 - w.pos.x, c.rect.cz + c.rect.d / 2 - w.pos.z) < max(c.rect.w, c.rect.d) / 2 + 1) : '?'} à ${v.speed.toFixed(1)} m/s`); }
    const now = new Map();
    for (const v of st.traffic.vehicles) {
      now.set(v.id, v);
      if (v.mode !== 'circule' && v.mode !== 'fuite' && v.mode !== 'conduit') continue;
      let c = cars.get(v.id);
      if (!c) { cars.set(v.id, (c = { x: v.pos.x, z: v.pos.z, since: 0, stop: 0, cross: false, back: 0, pass: false, lane: v.lane?.id })); if (t > 40 && v.role === 'ambiant' && ends.some((e) => e.kind === 'tunnel' && hypot(e.at.x - v.pos.x, e.at.z - v.pos.z) < 12)) r.gates++; else if (t > 40 && v.role === 'ambiant' && hypot(v.pos.x - spot.x, v.pos.z - spot.z) < 52) r.popIn++; }
      if (abs(v.speed) < 0.3) { c.stop += DT; if (v.lane && lanes[v.lane.id].stopAt !== null) c.cross = true; } else if (c.stop) end(c, v);
      if (hypot(v.pos.x - c.x, v.pos.z - c.z) > 4) { c.x = v.pos.x; c.z = v.pos.z; c.since = 0; c.told = false; }
      else if ((c.since += DT) > 60 && !c.told) { c.told = true; r.stuck++; say(v, 'BLOQUÉ'); }
      const passing = v.memo.depasse !== undefined || (v.lane && c.lane !== undefined && lanes[c.lane].beside === v.lane.id && c.lane !== v.lane.id);
      if (passing && !c.pass) r.passes++;
      c.pass = passing && v.memo.depasse !== undefined; c.lane = v.lane?.id;
      if (v.lane && ends.some((e) => e.kind === 'peage' && e.street === lanes[v.lane.id].street) && !c.toll) { c.toll = true; r.toll++; say(v, 'PEAGE'); }
      if (t % 5 || abs(v.speed) < 1.5) continue;
      // Contresens : la voie d'autoroute ou de sens unique sous ses roues va dans l'autre sens, et aucune ne va dans le sien.
      let wrong = false;
      if (v.lane) wrong = v.memo.depasse === undefined && cos(v.heading - S.F.headingAt(lanes[v.lane.id], min(v.lane.at, lanes[v.lane.id].length))) < -0.5;
      else if (v.mode === 'conduit') { const under = near(v.pos, 2).map((l) => ({ l, q: S.F.project(l, v.pos) })).filter((o) => o.q.gap < 1.9), facing = (o) => cos(v.heading - S.F.headingAt(o.l, o.q.at)); wrong = under.some((o) => facing(o) < -0.7 && (o.l.fast || (o.l.street && o.l.opposite === null))) && !under.some((o) => facing(o) > 0.5); }
      c.back = wrong ? c.back + 5 * DT : 0;
      if (c.back > 0.9 && !c.wrong) { c.wrong = true; r.wrong++; say(v, 'CONTRESENS'); }
    }
    for (const [id, v] of seen) if (!now.has(id)) { const c = cars.get(id); if (c) { end(c, v); cars.delete(id); } if (ends.some((e) => e.kind === 'tunnel' && hypot(e.at.x - v.pos.x, e.at.z - v.pos.z) < 14)) r.out++; else if (v.role === 'ambiant' && v.mode === 'circule' && hypot(v.pos.x - spot.x, v.pos.z - spot.z) < 52) { r.popOut++; } }
    seen = now;
    if (t % 10 === 0) {
      const list = st.traffic.vehicles.filter((v) => v.mode === 'circule' || v.mode === 'fuite');
      r.cars += list.length; samples++;
      r.speed += list.reduce((s, v) => s + v.speed, 0) / max(1, list.length);
      for (const v of list) if (v.lane && lanes[v.lane.id].fast) { r.fastSpeed += v.speed; r.fastN++; }
      const discs = new Map(list.map((v) => { const q = S.C.shapeOf(v.model); return [v.id, q.offsets.map((k) => ({ x: v.pos.x + sin(v.heading) * k, z: v.pos.z + cos(v.heading) * k, r: q.r }))]; }));
      for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
        const p = list[i], q = list[k]; if (hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z) > 12 || abs((p.pos.level ?? 0) - (q.pos.level ?? 0)) === 2) continue;
        const key = `${p.id}/${q.id}`, hit = discs.get(p.id).some((d) => discs.get(q.id).some((e) => hypot(d.x - e.x, d.z - e.z) < d.r + e.r - 0.15));
        if (hit && !touching.has(key)) { touching.add(key); r.overlap++; say(p, `CHEVAUCHE n${q.id} (${q.model}, voie ${q.lane?.id} ${q.lane?.at.toFixed(1)})`); } else if (!hit) touching.delete(key);
      }
    }
  }
  for (const [id, c] of cars) if (seen.has(id)) end(c, seen.get(id));
  r.cars /= samples; r.speed /= samples;
  times.sort((a, b) => a - b); r.ms = times.reduce((a, b) => a + b, 0) / times.length; r.ms99 = times[floor(times.length * 0.99)];
  r.spot = spot;
  return r;
}
if (process.send) await worker(); else await main();
