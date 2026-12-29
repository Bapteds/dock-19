import { open } from './serve.mjs';
const { page, close } = await open(5401);
try { console.log((await page.evaluate(async () => {
  const out = [], cent = (x, fs) => { let a = 0, s = 0; for (const [f, v] of lib.bands(x, fs)) { const e = 10 ** (v / 10); a += Math.log2(f) * e; s += e; } return Math.round(2 ** (a / s)); };
  const M = (r, a, b) => { const m = lib.measure(coupe(r, a, b), r.fs); return `K ${m.K} Kmax ${m.Kmax} crete ${m.crete} sat ${m.sat} centre ${cent(coupe(r, a, b)[0], r.fs)} Hz`; };
  const count = (r, a, b) => { const c = {}; r.log.filter(([t]) => t >= a && t < b).forEach(([, i]) => { c[i] = (c[i] ?? 0) + 1; }); return JSON.stringify(c); };
  // 2 et 3. Evenements simules dans une vraie rue.
  const one = async (n, make, a, b, hour = 21, only = true) => { const g = ville(); g.heure(hour); g.pose(g.me, Q.rectCenter(g.map.streets[g.map.hideout.streetId].playerSpawn)); let k = 0; const p = { ...g.me.pos }; const r = await joue(g, 8, (t) => { k++; const e = make(k * 0.016, p, g); return e ?? []; }, { seul: (d) => { if (!only) return; d.engine.ambience.disconnect(); const play = d.engine.play.bind(d.engine); d.engine.play = (i, q) => { if (/cri_|salut_|sifflet/.test(i)) play(i, q); }; } }); out.push(`${n} : ${M(r, a, b)} | ${r.log.filter(([, i]) => /cri_|salut_|sifflet/.test(i)).map((x) => x.join(' ')).join(', ')}`); };
  const at = (t, x) => Math.abs(x - t) < 0.0081;
  for (const kind of ['repli', 'repli_suite', 'bond', 'desordre', 'repere']) await one(kind + ' a 12 m', (t, p) => (at(t, 2) ? [{ type: 'bark', kind, unitId: 1, pos: { x: p.x + 12, z: p.z } }] : null), 2, 4);
  return out; })).join('\n')); } finally { await close(); }
