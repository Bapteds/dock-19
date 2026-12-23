// node tools/check-save.mjs : vraies parties de chaque version (tools/saves), puis situations de jeu, par le vrai `SaveStore`.
// Vérifie que rien ne se perd à la migration ni à l'aller-retour. À lancer quand l'état ou `src/save` change.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const SAVES = fileURLToPath(new URL('./saves', import.meta.url));
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const L = (p) => vite.ssrLoadModule(p);
const { createNewGame, createSim, createContext } = await L('/src/core/sim.ts');
const { TICK_DT, SAVE_VERSION, REMOTE_KINDS } = await L('/src/core/types.ts');
const { toSaved } = await L('/src/save/migrations.ts');
const { createSaveStore } = await L('/src/save/index.ts');
const { interiorOf, isWalkable } = await L('/src/core/world/index.ts');
const { isManAvailable } = await L('/src/core/economy/index.ts');
const mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
console.warn = () => {};
let bad = 0;
const ok = (c, t, more = '') => { if (!c) bad++; console.log(`${c ? 'ok   ' : 'ECHEC'} ${t}${more === '' ? '' : ' : ' + more}`); return c; };
const note = (t) => console.log('note  ' + t);
const part = async (t, f) => { console.log('--- ' + t); try { await f(); } catch (e) { ok(false, t, e.stack.split('\n').slice(0, 5).join('\n')); } };
const run = (sim, n) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...sim.update(TICK_DT + 1e-9)); return ev; };
const send = (sim, ...c) => { for (const x of c) sim.dispatch(x); return sim.update(0).filter((e) => e.type === 'command_rejected').map((e) => `${e.command.type} ${e.reason}`); };
function unsafe(v, path = '', out = []) {
  if (v === undefined || (typeof v === 'number' && !Number.isFinite(v)) || typeof v === 'function') out.push(path + '=' + String(v));
  else if (v && typeof v === 'object') {
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype) out.push(path + '=' + v.constructor?.name);
    else for (const k of Object.keys(v)) unsafe(v[k], path + '.' + k, out);
  }
  return out;
}
function diff(a, b, path = '', out = []) {
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], path + '.' + k, out); }
  else if (!Object.is(a, b) && !(a === 0 && b === 0) && !(a === undefined && b === undefined)) out.push(`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  return out;
}
/** Attendu à la relecture : `toSaved`, touches du volant relâchées. */
const kept = (state) => { const s = toSaved(state); return { ...s, traffic: { ...s.traffic, vehicles: s.traffic.vehicles.map((v) => ({ ...v, input: { throttle: 0, steer: 0, brake: false } })) } }; };
async function trip(name, state) {
  const u = unsafe(state); ok(u.length === 0, `${name}, rien que JSON perdrait`, u.slice(0, 4).join(' '));
  mem.clear(); const t = performance.now(); await createSaveStore().save('auto', state); const ms = performance.now() - t;
  const raw = mem.get('clan.sauvegarde.auto'); const r = await createSaveStore().load('auto');
  if (!ok(r.status === 'ok', `${name}, relue`, r.error ?? '')) return null;
  const d = diff(kept(state), r.file.state);
  ok(d.length === 0, `${name}, identique après aller-retour (${Math.round(raw.length / 1024)} Ko, ${ms.toFixed(1)} ms)`, d.slice(0, 4).join(' | '));
  return r.file.state;
}
/** Sans foule, la suite doit être la même. `gridVersion` change exprès au chargement. */
function same(name, a, b, steps) {
  run(createSim(a), steps); run(createSim(b), steps);
  const d = diff(toSaved(a), toSaved(b)).filter((x) => !x.startsWith('.traffic.gridVersion'));
  ok(d.length === 0, `${name}, même suite après ${steps * TICK_DT} s`, d.slice(0, 4).join(' | '));
}
const pu = (s) => s.mission?.units.find((u) => u.manId === -1);
const outing = (seed, men = 0) => { const s = createNewGame(seed); s.resources.money = 5000; const sim = createSim(s);
  send(sim, { type: 'enter_city', streetId: sim.map.hideout.streetId, followerIds: s.men.slice(0, men).map((m) => m.id) }); run(sim, 40); return [s, sim]; };
/** Une vraie entrée, par la porte forcée. Rend la maison, ou null avec la raison. */
function burgle(s, sim, i = 0, mid = null) {
  const homes = sim.map.homes.filter((h) => h.kind === 'logement'), home = homes[i % homes.length], u = pu(s);
  for (const x of ['crochets', 'pied_de_biche']) if (!s.player.supplies.includes(x)) s.player.supplies.push(x);
  u.order = null; u.path = []; u.pos = { ...home.doorOutside }; run(sim, 2);
  const no = send(sim, { type: 'enter_home', homeId: home.id, way: 'force' });
  for (let k = 0; !no.length && k < 1200 && !s.homes.active?.enteredBy; k++) { run(sim, 1); if (k === 10) mid?.(structuredClone(toSaved(s))); }
  return { home, no, real: !!s.homes.active?.enteredBy };
}
const inside = (s, map, home) => { const { spots } = interiorOf(map, home.id), u = pu(s); for (const { pos } of spots) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2]]) { const p = { x: Math.floor(pos.x + dx) + 0.5, z: Math.floor(pos.z + dz) + 0.5 }; if (isWalkable(s, map, { cx: Math.floor(p.x), cz: Math.floor(p.z) }) && p.x > home.interior.cx && p.x < home.interior.cx + home.interior.w && p.z > home.interior.cz && p.z < home.interior.cz + home.interior.d) { u.pos = p; u.path = []; u.order = null; return true; } } return false; };

await part('anciennes sauvegardes', async () => {
  for (const f of readdirSync(SAVES).filter((x) => x.endsWith('.json')).sort()) {
    const raw = readFileSync(`${SAVES}/${f}`, 'utf8'), old = JSON.parse(raw);
    mem.clear(); mem.set('clan.sauvegarde.auto', raw);
    const info = (await createSaveStore().list())[0], r = await createSaveStore().load('auto');
    if (!ok(r.status === 'ok', `${f} (v${old.version}) se charge`, r.error ?? '')) continue;
    const s = r.file.state, l = diff(old.state, s).filter((d) => !d.includes(': undefined ->') && !/^\.report|\.input\./.test(d));
    ok(l.length === 0, `${f} rien de perdu`, l.slice(0, 5).join(' | '));
    const cash = old.state.resources.money; ok(info.money === cash && s.resources.money === cash && s.men.length === old.state.men.length, `${f} argent et hommes`, `${s.resources.money}, ${s.men.length}`);
    await trip(f, s);
    const sim = createSim(s);
    if (old.version === 4) {
      ok(s.nav.allKnown && s.nav.districts.length === sim.map.districts.length, `${f} toute la carte reste connue`);
      ok(Object.values(s.estate.list).every((p) => (p.squat !== null) === (p.tenure === 'squat') && p.rentShare === 1), `${f} biens complétés`);
      ok(s.mission?.sortie ? s.mission.sortie.civic === null : true, `${f} sortie ordinaire`);
    }
    if (f.includes('volant')) {
      const v = s.traffic.vehicles.find((o) => o.seats.includes((pu(s) ?? s.mission.units.find((u) => u.vehicleId !== null)).id));
      run(sim, 100); ok(Math.abs(v.speed) < 0.1, `${f} la voiture s'arrête seule`, v.speed.toFixed(1));
      let top = 0; for (const throttle of [1, -1]) { send(sim, { type: 'drive', vehicleId: v.id, input: { throttle, steer: 0, brake: false } }); for (let i = 0; i < 40; i++) { run(sim, 1); top = Math.max(top, Math.abs(v.speed)); } }
      send(sim, { type: 'drive', vehicleId: v.id, input: { throttle: 0, steer: 0, brake: true } }); ok(top > 1, `${f} elle redémarre`, top.toFixed(1));
    }
    run(sim, 400); ok(true, `${f} 20 s de jeu sans erreur`, s.phase);
    if (s.phase === 'planque' && s.player.status.kind === 'libre') {
      const no = send(sim, { type: 'enter_city', streetId: sim.map.hideout.streetId, followerIds: s.men.filter((m) => isManAvailable(s, m.id)).slice(0, 1).map((m) => m.id) }); run(sim, 40);
      if (ok(s.mission?.sortie?.player === true, `${f} puis sort en ville`, no.join())) { await trip(`${f} en ville`, s);
        const h = burgle(s, sim); if (!h.real) note(`${f} maison : ${h.no}`); else { inside(s, sim.map, h.home); run(sim, 5); const b = await trip(`${f} dans une maison`, s); if (b) { run(createSim(b), 200); ok(true, `${f} dans la maison, 10 s de plus`); } } }
    }
  }
});
await part('planque, prison, arrestation', async () => {
  { const s = createNewGame(3), sim = createSim(s); run(sim, 200); const b = await trip('planque', s); if (b) same('planque', s, b, 3000); }
  { const s = createNewGame(4), sim = createSim(s); run(sim, 40); s.player.status = { kind: 'prison', until: s.time.now + 60 }; const b = await trip('prison', s); if (b) { same('prison', s, b, 1400); ok(b.player.status.kind === 'libre', 'prison, on en sort à l\'heure'); } }
  { const [s] = outing(5); s.player.memo.prise = 40; s.player.status = { kind: 'arrete' }; const b = await trip('arrêté, choix à faire', s);
    if (b) { const sb = createSim(b), no = send(sb, { type: 'choose_sentence', choice: 'peine' }); ok(b.player.status.kind === 'prison' && b.phase === 'planque', 'arrêté puis peine après rechargement', `${no} ${b.player.status.kind} ${b.phase}`);
      const c = await trip('vraie peine commencée', b); if (c) { same('vraie peine', b, c, 1000); const left = Math.max(0, c.player.status.until - c.time.now); ok(send(createSim(c), { type: 'enter_city', streetId: sb.map.hideout.streetId, followerIds: [] }).length === 1, 'pas de sortie en prison', `reste ${left.toFixed(0)} s`); run(createSim(c), Math.ceil(left / TICK_DT) + 5); ok(c.player.status.kind === 'libre', 'libéré après rechargement'); } } }
  { const [s] = outing(5); s.player.memo.prise = 40; s.player.status = { kind: 'arrete' }; const b = await trip('arrêté, avocat', s); if (b) { const no = send(createSim(b), { type: 'choose_sentence', choice: 'avocat' }); ok(b.player.status.kind === 'libre' && b.phase === 'planque' && b.resources.money < 5000, 'avocat payé après rechargement', `${no} ${b.resources.money}`); } }
});
await part('corps dans un coffre', async () => {
  const [s] = outing(6), v = s.traffic.vehicles.find((o) => o.role === 'ambiant' && !o.stolen);
  if (!v) return note('aucune voiture ordinaire');
  s.npc.bodies.push({ id: s.nextId++, unitId: null, name: 'X', model: 'passant_a', pos: { ...v.pos }, homeId: null, vehicleId: v.id, byPlayer: true, diedAt: s.time.now });
  const b = await trip('corps', s); ok(b?.traffic.vehicles.some((o) => o.id === v.id), 'la voiture au corps survit'); if (b) run(createSim(b), 400);
});
await part('trois missions parties', async () => {
  const s = createNewGame(8); s.resources.money = 5000; const sim = createSim(s); run(sim, 20); const map = sim.map;
  const plans = REMOTE_KINDS.flatMap((kind) => [...map.streetIds.map((streetId) => ({ type: 'rue', streetId })), ...map.shops.map((x) => ({ type: 'commerce', shopId: x.id })), ...map.homes.map((h) => ({ type: 'maison', homeId: h.id }))].map((target) => ({ kind, target })));
  const why = {}, used = new Set(), sends = (sm, manId, p) => send(sm, { type: 'send_team', plan: { ...p, manIds: [manId], stance: 'prudent' } });
  for (const man of s.men.slice(0, 3)) for (const p of plans) { if (used.has(p.kind)) continue; const no = sends(sim, man.id, p); if (!no.length) { used.add(p.kind); break; } why[no[0]] = (why[no[0]] ?? 0) + 1; }
  if (!used.size) return note('send_team refuse tout : ' + JSON.stringify(why));
  ok(s.remote.missions.length === 3, 'trois équipes parties', s.remote.missions.map((m) => m.kind).join());
  run(sim, 600); const b = await trip('trois missions, planque', s); if (!b) return; const c = structuredClone(b), busy = b.remote.missions.length;
  same('trois missions, planque', s, b, 12000); ok(b.remote.history.length > 0, 'elles finissent après rechargement', `${busy} -> ${b.remote.missions.length}, ${b.remote.history.map((h) => h.outcome)}`);
  const city = createSim(c); send(city, { type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); run(city, 100); const n = c.remote.missions.length;
  const d = await trip(`${n} missions, en ville`, c); if (d) { run(createSim(d), 8000); ok(d.remote.history.length > 0, 'elles continuent en ville après rechargement', `${d.remote.missions.length} en cours, ${d.remote.history.length} finies`); }
  // Le joueur sur place.
  for (const p of plans.filter((x) => ['attaquer', 'surveiller', 'racketter', 'cambrioler'].includes(x.kind))) {
    const far = createNewGame(9), sf = createSim(far); run(sf, 20); if (sends(sf, far.men[0].id, p).length) continue; const m = far.remote.missions[0];
    send(sf, { type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
    for (let i = 0; i < 8000 && !m.live && far.remote.missions.includes(m); i++) { const u = pu(far); if (!u) break; if (m.phase === 'action') u.pos = { x: m.pos.x + 6, z: m.pos.z }; u.hp = 100; run(sf, 1); }
    if (!m.live) continue;
    run(sf, 20); const e = await trip(`mission ${p.kind} en temps réel`, far); if (!e) return; const me = e.remote.missions[0];
    ok(!!me && me.unitIds.length > 0 && me.unitIds.every((id) => e.mission.units.some((u) => u.id === id)), 'ses unités sont gardées', me?.unitIds.length); run(createSim(e), 1200); ok(true, 'elle continue 60 s', e.remote.history.map((h) => h.outcome).join() || 'en cours'); return;
  }
  note('passage en temps réel pas obtenu');
});
await part('dans une maison', async () => {
  let peopled = false, searched = false;
  for (let i = 0; i < 12 && !(peopled && searched); i++) {
    const [s, sim] = outing(12 + i), { map } = sim; let mid = null; const h = burgle(s, sim, i, (x) => { mid = x; });
    if (!h.real) { if (i === 0) note('enter_home : ' + h.no.join() + (s.homes.active ? ' porte pas ouverte' : '')); continue; }
    const live = s.mission.units.filter((x) => x.ai?.role === 'habitant').length, u = pu(s), plan = interiorOf(map, h.home.id);
    if (i > 0 && peopled && searched) break; if (i > 0 && live === 0 && !searched === false) continue;
    if (mid) { const b = await trip(`porte en train d'être forcée (${h.home.id})`, mid); if (b) { const sb = createSim(b); for (let k = 0; k < 1200 && !b.homes.active?.enteredBy; k++) run(sb, 1); ok(!!b.homes.active?.enteredBy, 'elle cède après rechargement'); } }
    inside(s, map, h.home); run(sim, 5);
    for (const f of plan.furniture.filter((x) => x.loot && x.loot !== 'coffre')) { const r = f.rect; for (let z = r.cz - 1; z <= r.cz + r.d; z++) for (let x = r.cx - 1; x <= r.cx + r.w; x++) if (!s.homes.active?.task && isWalkable(s, map, { cx: x, cz: z })) { u.pos = { x: x + 0.5, z: z + 0.5 }; send(sim, { type: 'search_furniture', index: f.index }); } if (s.homes.active?.task) break; }
    run(sim, 10); if (s.homes.active?.task) searched = true; if (live) peopled = true;
    const b = await trip(`en plein cambriolage (${live} habitants, ${Object.keys(s.npc.minds).length} esprits, tâche ${s.homes.active?.task?.kind ?? 'aucune'})`, s); if (!b) continue;
    const floor = (st) => { const r = h.home.interior; let t = ''; for (let z = r.cz - 1; z <= r.cz + r.d; z++) for (let x = r.cx - 1; x <= r.cx + r.w; x++) t += isWalkable(st, map, { cx: x, cz: z }) ? '.' : '#'; return t; };
    const before = floor(s), after = floor(b), sb = createSim(b), p = { ...pu(b).pos }, was = b.homes.active.task?.progress, opened = b.homes.active.searches.filter((x) => x.opened).length;
    ok(after === before && after.includes('.'), 'même sol de la maison');
    ok(Object.values(b.npc.minds).every((m) => b.mission.units.some((x) => x.id === m.unitId)), 'chaque esprit a son unité');
    run(sb, 10); ok(b.homes.active?.homeId === h.home.id && Math.hypot(pu(b).pos.x - p.x, pu(b).pos.z - p.z) < 1.5, 'même place, même maison');
    if (was !== undefined) { const t = b.homes.active.task; ok(t ? t.progress > was : b.homes.active.searches.filter((x) => x.opened).length > opened, 'la fouille continue', `${was.toFixed(2)} -> ${t?.progress.toFixed(2) ?? 'finie'}`); }
    run(sb, 600); ok(true, '30 s de plus sans erreur', `${b.phase} ${b.player.status.kind}`);
  }
  if (!peopled) note('aucune maison habitée rencontrée'); if (!searched) note('aucune fouille en cours obtenue');
});
await part('vendeur de rue payé en argent sale', async () => {
  const [s, sim] = outing(40), { checkCommand } = await L('/src/core/sim.ts'), { spawnEnemy } = await L('/src/core/world/index.ts'); const u = pu(s), ctx = createContext(s, 0);
  const at = { x: u.pos.x + 1, z: u.pos.z }, who = spawnEnemy(ctx, s.mission, 'vendeur', 'civil', at, null, at, s.mission.streetId); who.pos = at;
  s.city.events.push({ id: s.nextId++, kind: 'vendeur', streetId: s.mission.streetId, pos: at, startedAt: s.time.now, endsAt: s.time.now + 100, status: 'annonce', unitIds: [who.id], vehicleId: null, cost: { money: 300, materials: 0, influence: 0, parts: 0 }, item: null, recruit: null, memo: {} });
  const c = { type: 'answer_event', eventId: s.city.events[0].id }; s.resources.money = 0; s.player.cash = 0; s.finance.dirty = 0; const poor = checkCommand(s, c); s.player.cash = 350;
  const no = send(sim, c); ok(poor === 'trop_cher' && !no.length && s.player.cash === 50 && s.resources.money === 0, 'refusé sans rien, payé avec 350 $ sales', `${poor}, ${no}, reste ${s.player.cash}`);
});
await part('contenus abîmés', async () => {
  const s = createNewGame(20), st = createSaveStore(), key = 'clan.sauvegarde.auto'; mem.clear(); await st.save('auto', s); createSim(s).update(0.05); await st.save('auto', s);
  const good = mem.get(key), cut = good.slice(0, good.length / 2); mem.set(key, cut); let r = await createSaveStore().load('auto');
  ok(r.status === 'ok' && r.recovered && mem.get('clan.illisible.auto.1') === cut, 'coupée : copie précédente, original gardé');
  for (const k of ['player', 'homes', 'npc', 'estate', 'finance', 'remote', 'nav', 'people', 'crime', 'justice', 'contracts', 'legacy', 'mission']) { const o = JSON.parse(good); if (k === 'mission') o.state.phase = 'mission'; else delete o.state[k]; const x = JSON.stringify(o); mem.clear(); mem.set(key, x); r = await createSaveStore().load('auto'); ok(r.status === 'illisible' && mem.get('clan.illisible.auto.1') === x && mem.get(key) === x, `sans ${k} : refusée et gardée`); }
  { const o = JSON.parse(good); delete o.state.homes.list[Object.keys(o.state.homes.list)[0]]; delete o.state.estate.list.bien_01; mem.clear(); mem.set(key, JSON.stringify(o)); r = await createSaveStore().load('auto'); ok(r.status === 'ok' && diff(s.homes, r.file.state.homes).length === 0 && !!r.file.state.estate.list.bien_01, 'maison et bien ajoutés depuis : complétés'); }
  { const o = JSON.parse(good); o.version = SAVE_VERSION + 1; mem.set(key, JSON.stringify(o)); r = await createSaveStore().load('auto'); ok(r.status === 'illisible' && /récente/.test(r.error), 'version plus récente : refusée'); }
});
await part('ville selon l\'heure', async () => {
  const { crowdDensity, trafficDensity, clockOf, stepCity } = await L('/src/core/city/index.ts'); const [s] = outing(30); let jump = 0, prev = null; const at = {};
  for (let now = 0; now < 1440; now++) { s.time.now = now; const v = [crowdDensity(s), trafficDensity(s)]; if (prev) jump = Math.max(jump, Math.abs(v[0] - prev[0]), Math.abs(v[1] - prev[1])); prev = v; at[Math.floor(clockOf(now).hour)] = v.map((x) => x.toFixed(2)).join('/'); }
  ok(jump < 0.01, 'foule/voitures sans saut', [3, 7, 12, 18, 21, 23].map((h) => `${h} h ${at[h]}`).join(', '));
  s.mission.sortie.player = false; ok(crowdDensity(s) === 1 && trafficDensity(s) === 1, 'balade V2 : densité 1');
  const w = createNewGame(31), c = { jour: {}, nuit: {} }; for (let i = 0; i < 1440 * 200; i++) { w.time.now += 1; w.time.tick = 1; stepCity(createContext(w, 1)); const k = clockOf(w.time.now).night ? 'nuit' : 'jour'; c[k][w.city.weather.current] = (c[k][w.city.weather.current] ?? 0) + 1; }
  for (const k of ['jour', 'nuit']) { const n = Object.values(c[k]).reduce((a, b) => a + b); note(k + ' ' + Object.entries(c[k]).map(([id, x]) => `${id} ${Math.round(100 * x / n)} %`).join(', ')); }
});
console.log(bad ? `${bad} ECHECS` : 'TOUT PASSE'); await vite.close(); process.exit(0);
