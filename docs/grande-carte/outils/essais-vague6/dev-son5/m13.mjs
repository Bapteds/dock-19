import { open } from './serve.mjs';
const { page, close } = await open(5401);
try { console.log((await page.evaluate(async () => {
  const out = [], cent = (x, fs) => { let a = 0, s = 0; for (const [f, v] of lib.bands(x, fs)) { const e = 10 ** (v / 10); a += Math.log2(f) * e; s += e; } return Math.round(2 ** (a / s)); };
  const M = (r, a, b) => { const m = lib.measure(coupe(r, a, b), r.fs); return `K ${m.K} Kmax ${m.Kmax} crete ${m.crete} sat ${m.sat} centre ${cent(coupe(r, a, b)[0], r.fs)} Hz`; };
  const count = (r, a, b) => { const c = {}; r.log.filter(([t]) => t >= a && t < b).forEach(([, i]) => { c[i] = (c[i] ?? 0) + 1; }); return JSON.stringify(c); };
  // 1. Vrai taxi.
  { const g = ville(); g.heure(14); const home = g.map.streets[g.map.hideout.streetId]; g.pose(g.me, Q.rectCenter(home.playerSpawn)); g.me.weapon.id = 'poings'; g.state.nav.allKnown = true; Object.assign(g.state.mission, { units: g.state.mission.units.filter((u) => u === g.me) });
    const refus = (c) => { g.sim.dispatch(c); return g.sim.update(0.0500001).find((e) => e.type === 'command_rejected')?.reason ?? null; };
    out.push('appel : ' + (refus({ type: 'call_taxi' }) ?? 'ok')); let near = false; for (let i = 0; i < 20 * 90 && !near; i++) { g.sim.update(0.0500001); const v = g.state.traffic.vehicles.find((v) => v.id === g.state.nav.taxi?.vehicleId); near = !!v && Math.hypot(v.pos.x - g.me.pos.x, v.pos.z - g.me.pos.z) < 45; }
    const marks = {}, to = [...g.map.buildings].map((b) => ({ id: b.id, p: Q.rectCenter(b.rect) })).filter((b) => { const d = Math.hypot(b.p.x - g.me.pos.x, b.p.z - g.me.pos.z); return d > 280 && d < 420; }); let phase = 'attente', tries = 0, tSkip = null, frames = 0, gt = 0, before = 0; const no = [];
    const r = await joue(g, 60, (t, g, d) => { if (t > (marks.roule ?? 1e9) + 5 && !marks.lieu) marks.lieu = d.engine.place; const tx = g.state.nav.taxi; const last = window.derniers ?? []; if (tx && !marks[tx.stage]) marks[tx.stage] = t; if (phase === 'attente' && tx?.stage === 'attend' && t > marks.attend + 3 && tries < 30) { const v = g.state.traffic.vehicles.find((v) => v.id === tx.vehicleId); g.pose(g.me, { ...v.pos, x: v.pos.x + 2 }); g.sim.dispatch({ type: 'take_taxi', to: { type: 'batiment', buildingId: to[tries++ % to.length].id, entranceId: null } }); }
        if (tx?.stage === 'roule' && phase === 'attente') { phase = 'roule'; } if (phase === 'roule' && t > marks.roule + 8 && tSkip === null) { tSkip = t; before = g.state.time.now; g.sim.dispatch({ type: 'skip_ride' }); } if (phase === 'roule' && !tx && marks.fin === undefined) { marks.fin = t; gt = g.state.time.now - before; } return []; }, {});
    out.push('reperes ' + JSON.stringify(marks) + ' saut a ' + tSkip + `, ${gt.toFixed(0)} s de jeu passees en ${(marks.fin - tSkip).toFixed(1)} s`);
    if (marks.attend !== undefined) out.push('  il attend : ' + M(r, marks.attend, marks.attend + 2) + ' ' + count(r, marks.attend - 0.1, marks.attend + 2));
    if (marks.roule) out.push('  depart : ' + count(r, marks.roule - 0.1, marks.roule + 2) + ' | dedans : ' + M(r, marks.roule + 3, tSkip) + ' ' + r.d.engine.place);
    if (marks.fin) { out.push('  passer le trajet : ' + M(r, tSkip + 0.3, marks.fin) + ' sons ' + count(r, tSkip + 0.1, marks.fin - 0.05), '  depose : ' + M(r, marks.fin, marks.fin + 1.5) + ' ' + count(r, marks.fin - 0.05, marks.fin + 1.5), '  apres : ' + M(r, marks.fin + 2, marks.fin + 6)); } }
  // 2 et 3. Evenements simules dans une vraie rue.
  const one = async (n, make, a, b, hour = 21, only = true) => { const g = ville(); g.heure(hour); g.pose(g.me, Q.rectCenter(g.map.streets[g.map.hideout.streetId].playerSpawn)); let k = 0; const p = { ...g.me.pos }; const r = await joue(g, 8, (t) => { k++; const e = make(k * 0.016, p, g); return e ?? []; }, { seul: (d) => { if (!only) return; d.engine.ambience.disconnect(); const play = d.engine.play.bind(d.engine); d.engine.play = (i, q) => { if (/cri_repli|salut_/.test(i)) play(i, q); }; } }); out.push(`${n} : ${M(r, a, b)} | ${r.log.filter(([, i]) => /cri_repli|salut_/.test(i)).map((x) => x.join(' ')).join(', ')}`); };
  const at = (t, x) => Math.abs(x - t) < 0.0081;
  for (const d of [12, 30]) await one(`repli a ${d} m`, (t, p) => (at(t, 2) ? [{ type: 'bark', kind: 'repli', unitId: 1, pos: { x: p.x + d, z: p.z } }] : at(t, 5.5) ? [{ type: 'bark', kind: 'repli', unitId: 2, pos: { x: p.x + d, z: p.z } }] : null), 2, 5);
  for (const warm of [true, false]) await one(`salut ${warm ? 'chaleureux' : 'froid'}`, (t, p, g) => (at(t, 2) ? [{ type: 'greeted', unitId: g.me.id, warm, pos: { x: p.x + 2, z: p.z } }] : null), 2, 3.4, 14);
  await one('rue seule a 14 h', () => null, 2, 5, 14, false);
  return out; })).join('\n')); } finally { await close(); }
