import { open } from './serve.mjs';
const { page, close } = await open(5394);
const run = (name, fn) => page.evaluate(fn).then((r) => console.log('== ' + name + '\n' + r.join('\n'))).catch((e) => console.log(name, 'ERREUR', e.message));
try {
  await run('Crochetage sous le pire vacarme : ascenseur, trois hommes dans l escalier, tele, sirene, tout ensemble ; bande 1,8 a 5 kHz et bande entiere', async () => {
    const g = ville(); g.heure(20.6); (g.state.homes.towers ??= {})[g.tower.id] = { brokenUntil: g.state.time.now + 9999 };
    const go = (f, by) => { const p = g.plan(); g.pose(g.me, p ? W.passageOf(g.tower, p, by) : g.tower.door); g.sim.dispatch({ type: 'take_floor', towerId: g.tower.id, floor: f, by }); g.sim.update(0.05); };
    go(0, 'porte'); go(4, 'ascenseur'); g.pose(g.me, W.homeDef(g.tower.id + '/4/b').doorOutside);
    const trip = (by, s) => { const u = structuredClone(g.me); u.id = 90001 + Math.floor(Math.random() * 1e5); u.faction = 'police'; u.manId = null; (g.state.homes.trips ??= []).push({ unit: u, towerId: g.tower.id, from: 0, to: 4, by, arrivesAt: g.state.time.now + s, why: 'poursuite' }); };
    let a = false; const r = await joue(g, 13, (t, g) => { if (t > 1 && !a) { a = true; trip('ascenseur', 12); for (let i = 0; i < 3; i++) trip('escalier', 20 + i); g.state.homes.active = { homeId: g.tower.id + '/4/b', enteredBy: null, revision: 0, lock: { startedAt: g.state.time.now, speed: 0.5, center: 0.5, width: 0.2, needed: 4, hits: 0, misses: 0, maxMisses: 9 }, task: null, searches: [], taken: 0, alarm: 'absente', policeAt: null, radio: false, memo: {} };
      const c = { id: 7001, kind: 'police', pos: { x: g.tower.center.x, z: g.tower.center.z }, status: 'route', vehicleId: null, arrivesAt: g.state.time.now + 14, caseId: null, calledBy: null, leavesAt: 1e9, unitIds: [], patientId: null }; g.state.crime.calls = [c]; } });
    const m = lib.mono(r.data), n = 2048, band = (at) => { const i = Math.round(at * r.fs), t = lib.thirds(m.subarray(i, i + n), r.fs), e = (lo, hi) => +(10 * Math.log10(t.filter(([f]) => f >= lo && f <= hi).reduce((s, [, v]) => s + 10 ** (v / 10), 0))).toFixed(1); return [e(1800, 5100), e(200, 8100)]; };
    const c = r.log.filter(([t, id]) => id === 'cran_serrure' && t > 5).map(([t]) => t), out = [];
    const med = (v) => [...v].sort((x, y) => x - y)[v.length >> 1];
    const on = c.map((t) => band(t)), off = []; for (let t = 5; t < 12.5; t += 0.05) if (!c.some((x) => t > x - 0.06 && t < x + 0.12)) off.push(band(t));
    out.push(`${c.length} crans, aigus ${med(on.map((v) => v[0]))} dB ; fond median ${med(off.map((v) => v[0]))}, le plus fort ${Math.max(...off.map((v) => v[0]))}`, `bande entiere : cran ${med(on.map((v) => v[1]))}, fond median ${med(off.map((v) => v[1]))}`);
    return out; });
  await run('Maisons : murs et distances identiques a avant', async () => {
    const A = (await import('/src/avant/space.ts')).Space, N = (await import('/src/audio/space.ts')).Space, g = ville(), out = []; let bad = 0, n = 0;
    for (const h of g.map.homes.slice(0, 25)) for (const inside of [true, false]) { const a = new A(), b = new N(); a.setRoom(h.interior, inside); b.setRoom(g.map, h, inside); const c = Q.rectCenter(h.interior); a.update(c); b.update(c);
      for (let i = 0; i < 60; i++) { const p = { x: c.x + (Math.random() - 0.5) * 30, z: c.z + (Math.random() - 0.5) * 30 }; n++; if (JSON.stringify(a.place(p)) !== JSON.stringify(b.place(p))) bad++; } }
    out.push(`${bad} ecarts sur ${n} places`); return out; });
  await run('Vrais evenements de la simulation : dix minutes au 4e, tout ce qui sonne dans l immeuble', async () => {
    const g = ville(), ids = {}, ev = {}; g.heure(20.6); const go = (f, by) => { const p = g.plan(); g.pose(g.me, p ? W.passageOf(g.tower, p, by) : g.tower.door); (g.state.homes.towers ??= {})[g.tower.id] = { ...g.state.homes.towers?.[g.tower.id], brokenUntil: g.state.time.now + 9999 }; g.sim.dispatch({ type: 'take_floor', towerId: g.tower.id, floor: f, by }); };
    const ctx = new OfflineAudioContext(2, 48000, 48000), d = new Director(ctx, bank()), T = await import('/src/audio/tower-sounds.ts'); d.engine.play = (id) => { if (T.isTower(id) || id === 'porte_habitant') ids[id] = (ids[id] ?? 0) + 1; };
    let keep = 0; const plan = [[1, 0, 'porte'], [20, 4, 'ascenseur'], [140, 3, 'escalier'], [200, 1, 'ascenseur'], [300, 0, 'ascenseur'], [420, 2, 'ascenseur'], [500, null, 'echelle']];
    for (let i = 0; i < 600 * 20; i++) { const s = plan.find(([t]) => Math.round(t * 20) === i); if (s && g.me) go(s[1], s[2]); const e = g.sim.update(0.05); for (const x of e) if (/floor_|tower_|guard_|neighbour_/.test(x.type) || (x.type === 'noise_made' && /asc|ech/.test(x.cause)) || (x.type === 'command_rejected')) { const k = x.type + ':' + (x.by ?? x.what ?? x.change ?? x.cause ?? x.reason ?? ''); ev[k] = (ev[k] ?? 0) + 1; } d.update(g.frame(e), g.me ? { x: g.me.pos.x, z: g.me.pos.z } : g.tower.door, { masterVolume: 1, sfxVolume: 1, musicVolume: 0 }); keep = Math.max(keep, d.tower.trips.size); }
    return ['evenements ' + JSON.stringify(ev), 'sons ' + JSON.stringify(ids), `trajets suivis au plus ${keep}, a la fin ${d.tower.trips.size}`]; });
} finally { await close(); }
