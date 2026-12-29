import { open } from './serve.mjs';
const { page, close } = await open(5395);
try { console.log((await page.evaluate(async () => { const out = [];
  for (const way of ['crochetage', 'force']) { const g = ville(); g.heure(23); g.state.player.supplies.push('crochets'); g.pose(g.me, g.tower.door); let a = false, opened = null; const ev = [];
    const r = await joue(g, way === 'force' ? 16 : 14, (t, g) => { if (t > 1 && !a) { a = true; g.sim.dispatch({ type: 'enter_home', homeId: g.tower.id, way }); } const l = g.state.homes.hall?.lock; if (l && t > 3 && Math.abs(W.needleAt(l, g.state.time.now) - l.center) < l.width * 0.2 && t - (g.dernier ?? 0) > 0.7) { g.dernier = t; g.sim.dispatch({ type: 'lock_try' }); } if (opened === null && a && t > 1.5 && !g.state.homes.hall) opened = t; });
    out.push(`${way} : cede a ${opened} s ; ` + r.log.filter(([, id]) => /cran|goupille|serrure|porte|outil|refus|crochet/.test(id)).map((x) => x.join(' ')).join(', '), '  ' + niv(r, 0, 14)); }
  return out; })).join('\n')); } finally { await close(); }
