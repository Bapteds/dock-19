// Voitures jetées contre les murs, haies, clôtures et garages de toute la ville, quartier par quartier, à toute allure et en braquant.
//   node tools/drive-bench/murs.mjs [--chocs 600] [--graine 1] [--src /autre/copie] [--detail] [--trace 12]
// Chaque essai : lancée vers un mur, touches tenues 4 s (avant ou arrière, volant à fond ou droit), puis 2,5 s dans l'autre sens pour repartir.
// Enfoncement : celui de la forme de choc, puis celui de la carrosserie dessinée, coins compris. Cibles : jamais plus de 0,1 m pour la forme,
// aucun saut, aucun tremblement, toujours capable de repartir. Sort en erreur sinon.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const opt = (n, d) => { const i = process.argv.indexOf(`--${n}`), v = process.argv[i + 1]; return i < 0 ? d : v === undefined || v.startsWith('--') ? true : v; };
const root = opt('src', join(import.meta.dirname, '../..')), { createServer } = await import(join(root, 'node_modules/vite/dist/node/index.js'));
const vite = await createServer({ root, configFile: false, cacheDir: join(tmpdir(), `clan-murs-${process.pid}`), server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
const L = (p) => vite.ssrLoadModule(p), { createNewGame, createSim, createContext } = await L('/src/core/sim.ts'), { spawnVehicle } = await L('/src/core/traffic/index.ts');
const { driveShape, shapeOf, touch, poseOf } = await L('/src/core/traffic/common.ts'), { worldAround } = await L('/src/core/traffic/bump.ts'), { stepDriven } = await L('/src/core/traffic/drive.ts'), { VEHICLES } = await L('/src/data/index.ts'), { windowFor } = await L('/src/core/world/window.ts'), { settleLevel } = await L('/src/core/world/deck.ts');
const N = Number(opt('chocs', 600)), DETAIL = opt('detail', false), TRACE = Number(opt('trace', -1)), DT = 0.05, { hypot, sin, cos, abs, max, min, floor, PI, sign } = Math;
let s = 7919 * Number(opt('graine', 1)); const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32), pick = (l) => l[floor(rnd() * l.length)];
const state = createNewGame(4242), sim = createSim(state), { map } = sim, MODELS = ['voiture_a', 'voiture_a', 'voiture_sport', 'voiture_c', 'camion', 'bus', 'voiture_tout_terrain'];
sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(DT + 1e-9);
const me = state.mission.units.find((u) => u.faction === 'equipe'), start = { ...me.pos };
state.crowd.walkers = [];
const idx = (x, z) => (floor(z) - map.z0) * map.width + floor(x) - map.x0, inMap = (x, z) => x > map.x0 + 2 && z > map.z0 + 2 && x < map.x0 + map.width - 2 && z < map.z0 + map.depth - 2;

/** La carrosserie dessinée, rétrécie de `cut` de chaque côté, touche-t-elle encore une case pleine ou un mur en biais ? */
function overlaps(world, p, w, l, cut, near) {
  const hw = w / 2 - cut, hl = l / 2 - cut, S = sin(p.h), C = cos(p.h);
  return near.some((o) => {
    const dx = o.x - p.x, dz = o.z - p.z, a = p.h - o.a, sa = abs(sin(a)), ca = abs(cos(a)), so = sin(o.a), co = cos(o.a);
    return abs(dx * S + dz * C) < hl + o.hd * ca + o.hw * sa && abs(dx * C - dz * S) < hw + o.hw * ca + o.hd * sa
      && abs(dx * so + dz * co) < o.hd + hl * ca + hw * sa && abs(dx * co - dz * so) < o.hw + hl * sa + hw * ca;
  });
}
function bodyDepth(world, solidAt, p, w, l) {
  const near = [], seen = new Set(), R = hypot(w, l) / 2 + 1;
  for (let z = floor(p.z - R); z <= p.z + R; z++) for (let x = floor(p.x - R); x <= p.x + R; x++) {
    const o = map.slants.get(idx(x, z));
    if (o) { if (seen.has(o)) continue; seen.add(o); const { rect: b } = o; if (solidAt(floor(b.cx + b.w / 2), floor(b.cz + b.d / 2))) near.push({ x: b.cx + b.w / 2, z: b.cz + b.d / 2, hw: b.w / 2, hd: b.d / 2, a: o.angle ?? 0 }); } else if (solidAt(x, z)) near.push({ x: x + 0.5, z: z + 0.5, hw: 0.5, hd: 0.5, a: 0 });
  }
  if (!near.length || !overlaps(world, p, w, l, 0, near)) return 0;
  let a = 0, b = w / 2 - 0.01; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (overlaps(world, p, w, l, m, near)) a = m; else b = m; }
  return b;
}
/** Une case pleine pour la voiture seule : ni une autre voiture, ni un objet léger. On le demande à son propre contact, avec un cercle au milieu de la case. */
const DOT = { w: 0.02, l: 0.02, r: 0.01, offsets: [0], pivot: 0 };
const { solid } = await L('/src/core/traffic/common.ts'), { isVehicleId } = await L('/src/core/traffic/boarding.ts'), { TRAFFIC } = await L('/src/data/index.ts'), soft = new Set();
for (const o of map.objects) if (isVehicleId(o.asset) || o.asset in TRAFFIC.car.light) for (let z = floor(o.rect.cz) - 1; z <= o.rect.cz + o.rect.d + 1; z++) for (let x = floor(o.rect.cx) - 1; x <= o.rect.cx + o.rect.w + 1; x++) soft.add(idx(x, z));

const zones = new Map(), rows = []; let run = 0, skipped = 0;
for (const l of map.roads.lanes) { if (l.junction !== null || l.fast || !l.points.length) continue; const m = l.points[l.points.length >> 1], d = map.laid.streets.find((q) => q.id === l.street), key = String(d?.quarter ?? l.street ?? 'vieille ville').split('_')[0]; if (!zones.has(key)) zones.set(key, []); zones.get(key).push(l); }
const names = [...zones.keys()];
for (let t = 0; rows.length < N && t < N * 400; t++) {
  const zone = names[t % names.length], lane = pick(zones.get(zone)), q = pick(lane.points), a = rnd() * 2 * PI, model = pick(MODELS), spec = VEHICLES[model], shape = driveShape(model), full = shapeOf(model);
  const x0 = q.x + (rnd() - 0.5) * 24, z0 = q.z + (rnd() - 0.5) * 24, h = a, rev = rnd() < 0.3, go = rev ? -1 : 1, ctx = createContext(state, DT);
  if (!inMap(x0, z0) || map.deck.has(idx(x0, z0))) continue;
  const free = (d) => touch(ctx, { x: x0 + sin(h) * d * go, z: z0 + cos(h) * d * go, h }, shape, []).depth;
  if (free(0) > 0) continue;
  let hitAt = 0; for (let d = 0.5; d < 22; d += 0.5) if (inMap(x0 + sin(h) * d * go, z0 + cos(h) * d * go) && free(d) > 0) { hitAt = d; break; }
  if (hitAt < 3) { skipped++; continue; }
  if (soft.has(idx(x0 + sin(h) * (hitAt + full.l / 2) * go, z0 + cos(h) * (hitAt + full.l / 2) * go))) continue;
  state.traffic.vehicles = []; state.traffic.takenObjects = []; state.traffic.gridVersion++; state.city.events = []; Object.assign(me.pos, { x: x0 + 40, z: z0 }); me.vehicleId = null;
  const car = spawnVehicle(ctx, { model, pos: { x: x0, z: z0 }, heading: h, role: 'equipe', mode: 'conduit', crew: [me] });
  if (!car) continue;
  const top = rev ? spec.reverseSpeed : spec.maxSpeed, v0 = top * (0.3 + rnd() * 0.7), steer = pick([-1, 1, -1, 1, 0]), late = rnd() * hitAt / max(4, v0), back = pick([-1, 0, 1]);
  car.speed = v0 * go; car.slip = 0;
  const r = { run: run++, zone, model, sens: go, v: v0 * 3.6, steer, depth: 0, sunk: 0, body: 0, over: 0, jump: 0, shake: 0, turned: 0, hits: 0, slide: 0, left: 0, x: x0, z: z0, h };
  let last = null, touched = null, flips = 0, mark = null; const trail = [];
  for (let k = 0; k < 130; k++) {
    const time = k * DT, second = touched !== null && time > touched + 4 || k >= 100;
    if (second) (mark ??= trail).push({ ...car.pos });
    car.input = second ? { throttle: -go, steer: back, brake: false } : { throttle: go, steer: time < late ? 0 : steer, brake: false };
    car.hp = spec.hp; me.hp = me.stats.maxHp; state.time.now += DT; state.time.tick++; car.burning = null; car.mode = 'conduit'; car.prevPos = { ...car.pos };
    // Ce qui vole ou se pousse ne se lit que dans la fenêtre autour du joueur : elle le suit, comme en jeu.
    state.mission.area = windowFor(map, car.pos, state.mission.area);
    const old = { x: car.pos.x, z: car.pos.z, h: car.heading, v: hypot(car.speed, car.slip ?? 0) };
    stepDriven(createContext(state, DT), car, me); settleLevel(map, car.pos); // Comme `stepTraffic` : elle garde son niveau en montant une rampe.
    const c = createContext(state, DT), own = worldAround(c, car, 1e9), depth = own.touch({ x: car.pos.x, z: car.pos.z, h: car.heading, level: car.pos.level }).depth, near = depth > 0.001;
    const wall = (x, z) => !soft.has(idx(x, z)) && solid(c, x, z);
    if (near || depth > 0) { touched ??= time; r.hits++; }
    if (hypot(car.pos.x - x0, car.pos.z - z0) > 0 && !inMap(car.pos.x, car.pos.z)) break;
    r.depth = max(r.depth, depth); if (depth > 0.1) r.over += DT; if (near && !car.pos.level) r.body = max(r.body, bodyDepth(own, wall, { x: car.pos.x, z: car.pos.z, h: car.heading }, full.w, full.l));
    // Saut : plus loin que son allure et sa rotation ne le permettent. Tremblement : le nez ou la place vont et viennent d'un pas à l'autre.
    const dx = car.pos.x - old.x, dz = car.pos.z - old.z, moved = hypot(dx, dz), extra = moved - max(old.v, hypot(car.speed, car.slip ?? 0)) * DT - abs(car.heading - old.h) * shape.pivot; r.jump = max(r.jump, extra); r.turned = max(r.turned, abs(car.heading - old.h));
    if (last && moved > 0.02 && hypot(last.dx, last.dz) > 0.02 && dx * last.dx + dz * last.dz < 0 && !(second && time < touched + 4.6)) flips++;
    const dh = car.heading - old.h; if (last && abs(dh) > 0.01 && abs(last.dh) > 0.01 && dh * last.dh < 0) flips++;
    last = { dx, dz, dh };
    if (run - 1 === TRACE) console.log(`${time.toFixed(2)} (${car.pos.x.toFixed(2)}, ${car.pos.z.toFixed(2)}) cap ${car.heading.toFixed(2)} v ${car.speed.toFixed(1)}/${(car.slip ?? 0).toFixed(1)} fond ${depth.toFixed(3)} caisse ${r.body.toFixed(2)} saut ${extra.toFixed(2)} touches ${car.input.throttle}/${car.input.steer} ${JSON.stringify(car.memo)}`);
  }
  if (touched === null) { run--; continue; }
  r.shake = flips; // Repartie : dans la dernière seconde et demie, elle s'éloigne de quelque part.
  r.left = mark ? max(...mark.slice(-30).map((q) => hypot(car.pos.x - q.x, car.pos.z - q.z))) : 9;
  rows.push(r); if (DETAIL) console.log(JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
}
const line = (k, l) => { const d = l.map((r) => r.depth).sort((a, b) => a - b), b = l.map((r) => r.body).sort((x, y) => x - y), at = (q, f) => q[min(q.length - 1, floor(q.length * f))]; return `| ${k} | ${l.length} | ${at(d, 0.5).toFixed(2)} / ${at(d, 0.95).toFixed(2)} / ${d.at(-1).toFixed(2)} | ${l.filter((r) => r.depth > 0.1).length} | ${max(...l.map((r) => r.over)).toFixed(1)} | ${at(b, 0.5).toFixed(2)} / ${at(b, 0.95).toFixed(2)} / ${b.at(-1).toFixed(2)} | ${l.filter((r) => r.jump > 0.15).length} (${max(...l.map((r) => r.jump)).toFixed(2)}) | ${l.filter((r) => r.shake > 6).length} | ${l.filter((r) => r.left < 0.5).length} |`; };
console.log('| Quartier | Chocs | Enfoncé, m : médiane / 95 % / pire | Plus de 0,1 m | Le plus long, s | Carrosserie, m : médiane / 95 % / pire | Sauts de plus de 0,15 m | Tremblent | Ne repartent pas |\n|---|---|---|---|---|---|---|---|---|');
if (DETAIL) for (const n of names) { const l = rows.filter((r) => r.zone === n); if (l.length) console.log(line(n, l)); }
for (const [k, f] of [['avant', (r) => r.sens > 0], ['arrière', (r) => r.sens < 0]]) console.log(line(k, rows.filter(f)));
console.log(line(`tous (${new Set(rows.map((r) => r.zone)).size} quartiers)`, rows));
await vite.close(); process.exit(rows.some((r) => r.depth > 0.1) ? 1 : 0);
