import { open } from './serve.mjs';
const { page, close } = await open(5399);
try { console.log((await page.evaluate(async () => {
  const out = [], ID = 'terrasses_grande_galerie', PR = 'zone_bloc_commerce_1';
  const cent = (x, fs) => { let a = 0, s = 0; for (const [f, v] of lib.bands(x, fs)) { const e = 10 ** (v / 10); a += Math.log2(f) * e; s += e; } return Math.round(2 ** (a / s)); };
  // Vrai PRIMO ouvert, evenements `shutter_moved` simules : dix boutiques reparties comme dans la Galerie.
  const run = async (n, secs, make, a, b, only) => { const g = ville(); g.heure(15); const t0 = g.map.towers.find((t) => t.id === PR); g.me.weapon.id = 'poings'; g.pose(g.me, t0.door); g.sim.dispatch({ type: 'take_floor', towerId: PR, floor: 0, by: 'porte' }); g.sim.update(0.05); let done = false; const p = { ...g.me.pos };
    const r = await joue(g, secs, (t) => { if (t < 3 || done) return []; done = true; return make(p); }, { seul: (d) => { if (only) { d.engine.ambience.disconnect(); const play = d.engine.play.bind(d.engine); d.engine.play = (i, o) => { if (/rideau/.test(i)) play(i, o); }; for (const l of [d.venues.people, d.venues.club, d.tower.bed, d.home.tone]) l.set = () => {}; } } });
    const c = coupe(r, a, b), m = lib.measure(c, r.fs); out.push(`${n} : crete ${m.crete} K ${m.K} Kmax ${m.Kmax} sat ${m.sat} centre ${cent(c[0], r.fs)} Hz duree ${m.duree} | ${r.log.filter(([, i]) => /rideau|porte_forcee/.test(i)).map((x) => x.join(' ')).join(', ')}`); };
  const spots = [[-20, -8], [-5, -8], [8, -8], [-20, 10], [-9, 10], [6, 10], [16, 10], [3, 0], [12, 0], [22, 0]];
  const ev = (p, x, z, change, k = 0) => ({ type: 'shutter_moved', venueId: ID, shopId: 's' + k, change, pos: { ...p, x: p.x + x, z: p.z + z } });
  for (const only of [true, false]) { const s = only ? ' (seul)' : ' (avec la foule)';
    await run('1 baisse a 5 m' + s, 7, (p) => [ev(p, 5, 0, 'baisse')], 3, 6, only);
    await run('10 baissent ensemble' + s, 8, (p) => spots.map(([x, z], k) => ev(p, x, z, 'baisse', k)), 3, 7, only);
    await run('10 se levent ensemble' + s, 8, (p) => spots.map(([x, z], k) => ev(p, x, z, 'leve', k)), 3, 7, only);
    for (const d of [5, 25, 45]) await run(`force a ${d} m` + s, 7, (p) => [ev(p, d, 0, 'force')], 3, 5.5, only); }
  for (const d of [25, 45]) await run(`1 baisse a ${d} m (seul)`, 7, (p) => [ev(p, d, 0, 'baisse')], 3, 6, true);
  await run('10 baissent + 1 force', 8, (p) => [...spots.map(([x, z], k) => ev(p, x, z, 'baisse', k)), ev(p, 8, 0, 'force', 11)], 3, 7, false);
  await run('force, avec home_entered dans la meme image', 7, (p) => [ev(p, 5, 0, 'force', 1), { type: 'home_entered', homeId: `${ID}/0/s1`, way: 'force', unitId: 1 }], 3, 6, false);
  await run('foule seule, repere', 7, () => [], 3, 6, false);
  return out; })).join('\n')); } finally { await close(); }
