import { open } from './serve.mjs';
const { page, close } = await open(5402);
try { console.log((await page.evaluate(async () => {
  const CR = await import('/src/core/crime/index.ts'), out = [];
  for (const [kind, dx] of [['ambulance', 0], ['pompiers', 0], ['police', 0]]) for (const where of ['planque', 'nord']) {
    const g = ville(); g.heure(14); const spot = where === 'planque' ? Q.rectCenter(g.map.streets[g.map.hideout.streetId].playerSpawn) : (g.map.towers.find((t) => t.id.startsWith('terrasses') && !t.venue) ?? g.tower).door; g.pose(g.me, spot);
    const base = W.nearestBase(g.map, { ambulance: 'hopital', pompiers: 'caserne', police: 'commissariat' }[kind], spot); const cx = S.createContext(g.state, 0.05); CR.callEmergency(cx, kind, { x: spot.x + 6, z: spot.z }, null, null); const id = g.state.crime.calls.at(-1)?.id; if (id === undefined) { out.push('pas d appel'); continue; }
    const tr = []; let last = null, jump = 0, spawn = null; const dir = (p) => Math.round(Math.atan2(p.x - spot.x, p.z - spot.z) * 180 / Math.PI), far = (p) => Math.round(Math.hypot(p.x - spot.x, p.z - spot.z));
    const total = g.state.crime.calls.at(-1).arrivesAt - g.state.time.now;
    const r = await joue(g, Math.min(85, total + 4), (t, g, d) => { g.pose(g.me, spot); if (!d.espion) { d.espion = true; const a = d.sirens.assign.bind(d.sirens); d.sirens.assign = (src) => { const s = src.find((x) => x.key === 'c' + id), real = g.state.crime.calls.find((c) => c.id === id)?.vehicleId != null; const now = d.engine.ctx.currentTime; if (s) { if (last && !last.real && real) { jump = Math.round(Math.hypot(s.pos.x - last.p.x, s.pos.z - last.p.z)); spawn = `${now.toFixed(0)} s : dir ${dir(last.p)} -> ${dir(s.pos)}, ${far(last.p)} m -> ${far(s.pos)} m`; } if (!last || now - (tr.at(-1)?.[0] ?? -99) > 12) tr.push([Math.round(now), real ? 'vrai' : 'loin', dir(s.pos), far(s.pos)]); last = { p: { ...s.pos }, real }; } a(src); }; } return []; });
    const m = lib.measure(r.data, r.fs); out.push(`${kind} ${where} : base ${base.gate.id} dir ${dir(base.pos)} ${far(base.pos)} m ${Math.round(base.seconds)} s, arrivee prevue ${Math.round(total)} s | ${tr.map((x) => x.join(' ')).join(' ; ')} | passage au vrai vehicule ${spawn} | sat ${m.sat}`); }
  return out; })).join('\n')); } finally { await close(); }
