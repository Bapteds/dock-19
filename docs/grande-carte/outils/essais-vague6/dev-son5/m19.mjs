import { open } from './serve.mjs';
const { page, close } = await open(5407);
try { console.log((await page.evaluate(async () => {
  const out = [], ID = 'terrasses_grande_galerie', g = ville(); g.heure(18); g.me.weapon.id = 'poings'; g.pose(g.me, g.map.towers.find((t) => t.id === ID).door); g.sim.dispatch({ type: 'take_floor', towerId: ID, floor: 0, by: 'porte' }); g.sim.update(0.05);
  const site = { id: 'vente_encheres', towerId: ID, spots: [{ kind: 'lot_encheres' }], interior: { cx: 0, cz: 0, w: 1, h: 1 }, doors: [] }, seen = [];
  const r = await joue(g, 24, () => [], { seul: (d) => { const u = d.update.bind(d); d.update = (f, ...a) => { f.map.sites.push(site); try { return u(f, ...a); } finally { f.map.sites.pop(); } };
    d.engine.ambience.disconnect(); d.venues.people.set = () => {}; d.venues.water.set = () => {}; const p = d.engine.play.bind(d.engine); let n = 0; d.engine.play = (i, q) => { if (!/vente_/.test(i)) return; if (i === 'vente_maillet') return; seen.push([d.engine.ctx.currentTime, 'relance', +q.at.gain.toFixed(2), +q.gain.toFixed(2)]); p(i, q); p('vente_maillet', { at: q.at, delay: 2.4, priority: 0 }); }; } });
  for (const [t, , a, b] of seen) if (t < 20) out.push(`${t.toFixed(1)} place ${a} gain ${b} : relance ${niv(r, t, t + 1.6)} | maillet ${niv(r, t + 2.3, t + 3)}`);
  return out; })).join('\n')); } finally { await close(); }
