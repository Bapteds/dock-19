// Robot moyen : traverse la ville au clavier (touches tout ou rien, 100 ms de retard), dans la circulation, par le vrai jeu et sans image.
//   node tools/drive-bench/traversee.mjs [--trajets 50] [--model voiture_a] [--style nerveux] [--auto] [--src /autre/copie] [--klaxon] [--detail] [--depuis 4] [--trace]
// Cible : moins d'un choc contre un mur par 500 m. `--auto` : l'ordre `conduire` à la place du robot. Donne aussi le coût du pas et
// l'empreinte de la partie : deux lancements identiques doivent rendre la même. Sort en erreur si la cible n'est pas tenue.
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`), v = process.argv[i + 1]; return i < 0 ? d : v === undefined || v.startsWith('--') ? true : v; };
const root = opt('src', join(import.meta.dirname, '../..')), { createServer } = await import(join(root, 'node_modules/vite/dist/node/index.js'));
const vite = await createServer({ root, configFile: false, cacheDir: join(tmpdir(), 'clan-banc'), server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
const L = (p) => vite.ssrLoadModule(p);
const { createNewGame, createSim, createContext } = await L('/src/core/sim.ts'), { spawnVehicle } = await L('/src/core/traffic/index.ts'), { bodyDistance, shapeOf } = await L('/src/core/traffic/common.ts');
const { VEHICLES, ASSETS } = await L('/src/data/index.ts'), { isVehicleId } = await L('/src/core/traffic/boarding.ts');
const RUNS = Number(opt('trajets', 50)), MODEL = opt('model', 'voiture_a'), AUTO = opt('auto', false), DETAIL = opt('detail', false), { hypot, sin, cos, atan2, abs, min, max } = Math;
const wrap = (a) => atan2(sin(a), cos(a)), spec = VEHICLES[MODEL], hash = createHash('sha256');
let s = 12345; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);

/** Suite de points de la voie `a` à la voie `b`, un par mètre. */
function route(lanes, a, b) {
  const cost = new Map([[a, 0]]), prev = new Map(), done = new Set();
  for (;;) {
    let cur = -1; for (const [id, c] of cost) if (!done.has(id) && (cur < 0 || c < cost.get(cur))) cur = id;
    if (cur < 0) return null; if (cur === b) break; done.add(cur);
    for (const id of lanes[cur].next) { const c = cost.get(cur) + lanes[id].length; if (c < (cost.get(id) ?? Infinity)) { cost.set(id, c); prev.set(id, cur); } }
  }
  const ids = [b]; while (ids[0] !== a) ids.unshift(prev.get(ids[0]));
  const pts = []; for (const id of ids) { const p = lanes[id].points; for (let i = 1; i < p.length; i++) { const d = hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z), n = max(1, Math.round(d)); for (let k = 0; k < n; k++) pts.push({ x: p[i - 1].x + ((p[i].x - p[i - 1].x) * k) / n, z: p[i - 1].z + ((p[i].z - p[i - 1].z) * k) / n }); } }
  // Un conducteur arrondit : moyenne glissante sur 5 m.
  return pts.map((_, i) => { let x = 0, z = 0, n = 0; for (let k = max(0, i - 2); k <= min(pts.length - 1, i + 2); k++) { x += pts[k].x; z += pts[k].z; n++; } return { x: x / n, z: z / n }; });
}
/** Voitures qui se serrent : pas comptés, bas-côté mordu, contacts, personnes renversées par la circulation, coups de klaxon et combien font réagir. */
const flow = { pas: 0, voitures: new Set(), hors: 0, pousse: 0, touche: 0, renverse: 0, klaxons: 0, choc: 0 };
const discs = (v) => { const q = shapeOf(v.model); return q.offsets.map((k) => ({ x: v.pos.x + sin(v.heading) * k, z: v.pos.z + cos(v.heading) * k, r: q.r })); };
function watch(state, map, car, run) {
  for (const v of state.traffic.vehicles) {
    if (v === car || v.memo.serre === undefined) continue;
    flow.pas++; flow.voitures.add(`${run}:${v.id}`);
    const { w, l } = shapeOf(v.model);
    // Au-delà de l'écart permis (1,1 m), c'est le joueur qui vient de la pousser là : compté à part.
    // Seulement ce qui dépasse à cause de l'écart : le même coin, voiture au milieu de sa voie, serait sur la chaussée.
    const road = (x, z) => map.ground[(Math.floor(z) - map.z0) * map.width + Math.floor(x) - map.x0] === 0;
    if ([-0.5, 0, 0.5].some((k) => { const x = v.pos.x + sin(v.heading) * l * k - cos(v.heading) * w / 2, z = v.pos.z + cos(v.heading) * l * k + sin(v.heading) * w / 2, e = v.memo.ecart ?? 0; return !road(x, z) && road(x - cos(v.heading) * e, z + sin(v.heading) * e); })) { if ((v.memo.ecart ?? 0) < -1.15) flow.pousse++; else flow.hors++; }
    const mine = discs(v);
    if (state.traffic.vehicles.some((o) => o !== v && o !== car && hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < 12 && discs(o).some((a) => mine.some((b) => hypot(a.x - b.x, a.z - b.z) < a.r + b.r - 0.05)))) flow.touche++;
  }
}
const times = [], rows = [], where = new Map();
for (let run = Number(opt('depuis', 0)); run < RUNS; run++) {
  const state = createNewGame(1000 + run), sim = createSim(state), { map } = sim, { lanes } = map.roads;
  if (opt('style')) state.traffic.driveStyle = opt('style');
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(0.05 + 1e-9);
  const me = state.mission.units.find((u) => u.faction === 'equipe'), long = lanes.filter((l) => l.junction === null && l.length > 14);
  let pts = null, a, car = null;
  for (let t = 0; t < 400 && !car; t++) {
    a = long[Math.floor(rnd() * long.length)]; const b = long[Math.floor(rnd() * long.length)]; if (a === b) continue;
    pts = route(lanes, a.id, b.id); if (!pts || pts.length < 150 || pts.length > 420) continue;
    const p = pts[6], h = atan2(pts[9].x - p.x, pts[9].z - p.z);
    car = spawnVehicle(createContext(state, 0.05), { model: MODEL, pos: p, heading: h, role: 'equipe', mode: 'conduit', crew: [me] });
  }
  if (!car) continue;
  const parked = map.objects.filter((o) => isVehicleId(o.asset)).map((o) => ({ id: o.id, model: o.asset, pos: { x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2 }, heading: (o.rot * Math.PI) / 2 }));
  // La circulation se met en place autour de lui.
  for (let i = 0; i < 100; i++) sim.update(0.05 + 1e-9);
  const seen = [], r = { run, m: 0, t: 0, mur: 0, voiture: 0, fort: 0, objets: 0, renverses: 0, cale: 0, fini: false }; let i = 6, tap = 0, wait = 0, side = 0, back = 0, old = { ...car.pos }, keys = '', still = 0, lastWall = -9;
  if (AUTO) sim.dispatch({ type: 'order', unitIds: [me.id], order: { type: 'conduire', to: pts.at(-4) } });
  for (let tick = 0; tick < 20 * 120; tick++) {
    me.hp = me.stats.maxHp; me.bleeding = 0; car.hp = spec.hp; state.police.heat = 0;
    seen.push({ x: car.pos.x, z: car.pos.z, h: car.heading, v: car.speed }); const c = seen[max(0, seen.length - 3)];
    while (i < pts.length - 1 && hypot(pts[i + 1].x - c.x, pts[i + 1].z - c.z) <= hypot(pts[i].x - c.x, pts[i].z - c.z) + 0.01) i++;
    if (i >= pts.length - 8 || (AUTO && !me.order && tick > 20)) { r.fini = hypot(pts.at(-4).x - c.x, pts.at(-4).z - c.z) < 14; break; }
    if (opt('klaxon', false) && tick % 20 === 0 && state.traffic.vehicles.some((o) => { const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z, al = dx * sin(car.heading) + dz * cos(car.heading); return o !== car && o.lane && al > 0 && al < 22 && abs(dx * cos(car.heading) - dz * sin(car.heading)) < 2.5; })) sim.dispatch({ type: 'horn', vehicleId: car.id });
    if (!AUTO && tick % 2 === 0) {
      const dir = { x: sin(c.h), z: cos(c.h) }, v = max(0, c.v);
      // Allure : virage qui vient, puis ce qui roule devant.
      let want = min(16, spec.maxSpeed * 0.8);
      for (let k = i; k < min(pts.length - 4, i + 34); k += 2) {
        const h1 = atan2(pts[k].x - pts[max(0, k - 3)].x, pts[k].z - pts[max(0, k - 3)].z), h2 = atan2(pts[k + 3].x - pts[k].x, pts[k + 3].z - pts[k].z), bend = abs(wrap(h2 - h1)) / 3;
        if (bend > 0.02) want = min(want, Math.sqrt(max(4, 6.5 / bend) + 2 * spec.braking * 0.5 * max(0, k - i - 2)));
      }
      let ahead = Infinity;
      for (const o of state.traffic.vehicles) {
        if (o === car) continue; const dx = o.pos.x - c.x, dz = o.pos.z - c.z, al = dx * dir.x + dz * dir.z; if (al < 0 || al > 30) continue;
        // Gêne-t-il la route prévue, là où il est ?
        const q = pts[min(pts.length - 1, i + Math.round(al))], q2 = pts[min(pts.length - 1, i + Math.round(al) + 2)], h = atan2(q2.x - q.x, q2.z - q.z), off = (o.pos.x - q.x) * cos(h) - (o.pos.z - q.z) * sin(h);
        if (abs(off - side) < 1.9) { const gap = al - (ASSETS[MODEL].size[2] + ASSETS[o.model].size[2]) / 2 - 1.5, vo = max(0, o.speed * cos(o.heading - h)); ahead = min(ahead, gap); want = min(want, Math.sqrt(max(0, vo * vo + 2 * spec.braking * 0.5 * max(0, gap)))); }
      }
      // Coincé derrière quelqu'un : il double. Coincé tout court : il recule.
      still = abs(c.v) < 0.5 ? still + 1 : 0; if (still > 25 && ahead < 6 && !side) { side = 3; wait = 80; still = 0; } if (still > 45) { back = 14; still = 0; } if (wait && --wait === 0) side = 0;
      const reach = max(4.5, min(11, 3 + 0.55 * v)), t = pts[min(pts.length - 1, i + Math.round(reach))], t2 = pts[min(pts.length - 1, i + Math.round(reach) + 1)], th = atan2(t2.x - t.x, t2.z - t.z);
      const err = wrap(atan2(t.x + cos(th) * side - c.x, t.z - sin(th) * side - c.z) - c.h), bend = (2 * sin(max(-1.5, min(1.5, err)))) / reach, grip = spec.grip ?? 49 / spec.turnRadius, full = min(1 / spec.turnRadius, grip / max(1, v * v));
      tap = max(-1.2, min(1.2, tap + max(-1, min(1, bend / full)))); let steer = abs(tap) >= 0.5 ? Math.sign(tap) : 0; tap -= steer;
      let throttle = v < want - 0.3 ? 1 : v > want + 1.5 ? -1 : 0; if (want < 0.5) throttle = v > 0.4 ? -1 : 0; if (back) { back--; throttle = -1; steer = -Math.sign(err); }
      const k = `${throttle}/${steer}`; if (k !== keys) { keys = k; sim.dispatch({ type: 'drive', vehicleId: car.id, input: { throttle, steer, brake: false } }); }
    }
    const t0 = performance.now(), events = sim.update(0.05 + 1e-9); times.push(performance.now() - t0);
    watch(state, map, car, run);
    r.t += 0.05; r.m += hypot(car.pos.x - old.x, car.pos.z - old.z); old = { ...car.pos }; if (abs(car.speed) < 0.3) r.cale += 0.05;
    for (const e of events) {
      if (e.type === 'unit_run_over' && e.vehicleId !== car.id) flow.renverse++;
      if (e.type === 'horn' && e.vehicleId === car.id) flow.klaxons++;
      if (e.type === 'object_knocked') r.objets++; if (e.type === 'unit_run_over' && e.vehicleId === car.id) r.renverses++;
      if (e.type !== 'vehicle_crashed' || e.vehicleId !== car.id) continue;
      const near = (o) => o !== car && hypot(o.pos.x - car.pos.x, o.pos.z - car.pos.z) < 9 && [-0.5, -0.25, 0, 0.25, 0.5].some((k) => [-0.5, 0.5].some((w) => bodyDistance(o, { x: car.pos.x + sin(car.heading) * k * ASSETS[MODEL].size[2] + cos(car.heading) * w * ASSETS[MODEL].size[0], z: car.pos.z + cos(car.heading) * k * ASSETS[MODEL].size[2] - sin(car.heading) * w * ASSETS[MODEL].size[0] }) < 0.7));
      if (e.force > 0.4) r.fort++;
      if (state.traffic.vehicles.some(near) || parked.some((o) => !state.traffic.takenObjects.includes(o.id) && near(o))) r.voiture++;
      else { r.mur++; const q = `${Math.round(car.pos.x / 6) * 6},${Math.round(car.pos.z / 6) * 6}`; where.set(q, (where.get(q) ?? 0) + 1); lastWall = r.t; }
    }
    if (opt('trace', false) && tick % 5 === 0) console.log(`${r.t.toFixed(2)} (${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)}) cap ${car.heading.toFixed(2)} v ${car.speed.toFixed(1)}/${(car.slip ?? 0).toFixed(1)} volant ${car.steer.toFixed(2)} touches ${keys} écart ${hypot(pts[i].x - car.pos.x, pts[i].z - car.pos.z).toFixed(1)} ${JSON.stringify(car.memo)} ${events.filter((e) => /crash|knock|skid|lane/.test(e.type)).map((e) => e.type + (e.force ?? '')).join(' ')}`);
    if (tick % 100 === 0) hash.update(`${car.pos.x},${car.pos.z},${car.heading},${state.rng},${state.traffic.vehicles.length}`);
  }
  rows.push(r); if (DETAIL) console.log(JSON.stringify({ ...r, m: Math.round(r.m), t: +r.t.toFixed(1), cale: +r.cale.toFixed(1) }));
}
const sum = (k) => rows.reduce((a, r) => a + r[k], 0), per = (k) => ((sum(k) / sum('m')) * 500).toFixed(2); times.sort((a, b) => a - b);
console.log(`${rows.length} trajets, ${Math.round(sum('m'))} m, ${((sum('m') / sum('t')) * 3.6).toFixed(0)} km/h en moyenne, ${rows.filter((r) => r.fini).length} arrivés, ${((100 * sum('cale')) / sum('t')).toFixed(0)} % du temps à l'arrêt`);
console.log(`Par 500 m : ${per('mur')} choc contre un mur, ${per('voiture')} contre une voiture, ${per('fort')} fort, ${per('objets')} objet renversé, ${per('renverses')} personne renversée`);
console.log(`Circulation : ${flow.voitures.size} voitures se serrent (${flow.pas} pas), sur le trottoir ${flow.hors} pas (${flow.pousse} de plus poussées là par le joueur), contre une autre ${flow.touche} pas, ${flow.renverse} personne renversée par elle, ${flow.klaxons} coups de klaxon`);
console.log(`Endroits : ${[...where].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([q, n]) => `(${q}) ${n}`).join('  ')}`);
console.log(`Pas : ${(times.reduce((a, b) => a + b, 0) / times.length).toFixed(3)} ms en moyenne, médiane ${times[times.length >> 1].toFixed(3)}, 99 % sous ${times[Math.floor(times.length * 0.99)].toFixed(2)}. Empreinte ${hash.digest('hex').slice(0, 12)}`);
await vite.close(); process.exit(AUTO || sum('mur') / sum('m') < 1 / 500 ? 0 : 1);
