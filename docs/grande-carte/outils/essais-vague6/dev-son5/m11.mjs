import { open } from './serve.mjs';
const { page, close } = await open(5400);
try { console.log((await page.evaluate(async () => {
  const T = await import('/src/core/traffic/index.ts'), CK = await import('/src/core/city/clock.ts'), out = [];
  const run = async (dist, only, keep) => { const g = ville(); g.heure(10); const o = g.map.objects.find((x) => x.asset === 'barriere_levante'); if (!o) return out.push('barriere absente');
    const c = Q.rectCenter(o.rect), at = { x: c.x + dist * 0.6, z: c.z - dist * 0.8 }; g.state.mission.units = g.state.mission.units.filter((u) => u === g.me); g.pose(g.me, at);
    // Rapide, sans son, jusqu'a ce qu'un camion garé veuille sortir.
    let truck = null; for (let i = 0; i < 20 * 260; i++) { g.pose(g.me, at); g.me.hp = 100; g.sim.update(0.0500001); truck = g.state.traffic.vehicles.find((v) => v.memo?.port === 'sort'); if (truck) break; }
    if (!truck) return out.push(`${dist} m : aucun camion ne sort`); const tr = []; let min = 0;
    const r = await joue(g, 26, (t) => { g.pose(g.me, at); const p = T.portGate(g.state, g.map); if (tr.at(-1)?.[1] !== p.moving) tr.push([+t.toFixed(2), p.moving, +p.open.toFixed(2)]); min = Math.min(min, truck.speed); return []; }, { seul: (d) => { if (!only) return; d.engine.ambience.disconnect(); const play = d.engine.play.bind(d.engine); d.engine.play = (i, q) => { if (keep.test(i)) play(i, q); }; if (!keep.test('barriere')) d.venues.gateMotor.set = () => {}; for (const l of [d.venues.people, d.venues.club]) l.set = () => {}; } });
    const K = (a, b) => { const m = lib.measure(coupe(r, a, b), r.fs); return `Kmax ${m.Kmax} crete ${m.crete} sat ${m.sat}`; };
    const beeps = r.log.filter(([, i]) => i === 'recul_bip').map(([t]) => t), stops = r.log.filter(([, i]) => /barriere_/.test(i)), mv = tr.find((x) => x[1]);
    out.push(`${dist} m ${only ? '(seul ' + keep.source + ')' : '(avec la ville)'} : bras ${JSON.stringify(tr)} butees ${stops.map((x) => x.join(' ')).join(', ')} | bips ${beeps.length} de ${beeps[0]} a ${beeps.at(-1)}, vitesse mini ${min.toFixed(1)} | total ${K(0.5, 26)}` + (mv && only ? ` | moteur ${K(mv[0] + 0.3, mv[0] + 1.7)} | butee ${stops[0] ? K(stops[0][0], stops[0][0] + 0.5) : '-'}` : '')); };
  for (const d of [8, 15, 25, 40]) { await run(d, true, /barriere/); await run(d, true, /recul_bip/); }
  await run(15, false);
  return out; })).join('\n')); } finally { await close(); }
