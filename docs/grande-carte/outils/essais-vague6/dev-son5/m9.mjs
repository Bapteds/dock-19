import { open } from './serve.mjs';
const { page, close } = await open(5398);
try { console.log((await page.evaluate(async () => {
  const N = await import('/src/core/world/spawn.ts'), VF = await import('/src/core/world/venue/facts.ts'), out = [];
  const real = Math.random, seeded = (n) => { let a = n; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; };
  // 1. Meme trajet, seul `why` et le personnage changent.
  const trip = async (by, why, enemy, faction) => {
    const g = ville(); g.heure(20.6); (g.state.homes.towers ??= {})[g.tower.id] = { brokenUntil: g.state.time.now + 9999 };
    const go = (f, w) => { const p = g.plan(); g.pose(g.me, p ? W.passageOf(g.tower, p, w) : g.tower.door); g.sim.dispatch({ type: 'take_floor', towerId: g.tower.id, floor: f, by: w }); g.sim.update(0.05); };
    go(0, 'porte'); go(4, 'ascenseur'); const id = g.tower.id + '/4/' + (g.plan().flats.find((f) => f.open) ?? g.plan().flats[0]).id.split('/').pop(), h = W.homeDef(id), spot = W.fromHome(g.map, h, Q.rectCenter(h.interior));
    let sent = null, arr = 0; seeded(7);
    const r = await joue(g, 24, (t, g, d) => { g.pose(g.me, spot); window.arr = arr; if (t > 2 && sent === null) { sent = t; const cx = S.createContext(g.state, 0.05), u = N.spawnEnemy(cx, g.state.mission, enemy, faction, g.tower.door, null, g.tower.door); u.id = 70007; delete u.pos.level; g.pose(u, g.tower.door); window.ok = W.startTrip(cx, u, 4, by, why); arr = g.state.homes.trips?.at(-1)?.arrivesAt - g.state.time.now + t; seeded(9); return (cx.events ?? []).filter((e) => e.type === 'floor_trip'); } return []; },
      { seul: (d) => { const play = d.engine.play.bind(d.engine), T = []; d.pas = T; d.engine.play = (i, o) => { if (/asc|pas_escalier/.test(i)) { T.push([d.engine.ctx.currentTime.toFixed(3), i, (o?.gain ?? 1).toFixed(3), o?.at?.gain.toFixed(4), Math.round(o?.at?.cutoff ?? 0), o?.delay ?? 0].join(' ')); play(i, o); } }; d.engine.ambience.disconnect(); for (const l of [d.tower.bed, d.home.tone, ...d.tower.walls.map((w) => w.loop)]) l.set = () => {}; } });
    Math.random = real; return { r, ok: window.ok, arr, T: r.d.pas };
  };
  for (const by of ['escalier']) {
    const p = await trip(by, 'poursuite', 'agent', 'police'), h = await trip(by, 'habitant', 'habitant', 'civil'), end = Math.min(p.arr, 24) + 1.2, K = (x, a, b) => lib.measure(coupe(x.r, a, b), 48000).Kmax;
    const times = (x) => x.T.filter((l) => /pas_esc/.test(l)).map((l) => +l.split(' ')[0]), gap = (x) => { const t = times(x).filter((v) => v > 3); return t.length > 1 ? ((t.at(-1) - t[0]) / (t.length - 1)).toFixed(3) : '-'; };
    out.push(`${by} : partis ${p.ok}/${h.ok}, arrivee ${p.arr.toFixed(2)} / ${h.arr.toFixed(2)} s, ${p.T.length}/${h.T.length} sons, identiques ${JSON.stringify(p.T) === JSON.stringify(h.T)}, pas toutes les ${gap(p)} / ${gap(h)} s, niveau montee ${K(p, 4, p.arr)} / ${K(h, 4, h.arr)}, arrivee ${K(p, p.arr, end)} / ${K(h, h.arr, end)}`);
    const av = (x) => JSON.stringify(x.T.filter((l) => +l.split(' ')[0] <= x.arr + 0.1)); const A = coupe(p.r, 2, p.arr + 0.4), B = coupe(h.r, 2, h.arr + 0.4); let ecart = 0; { const S = (x) => x.T.filter((l) => +l.split(' ')[0] <= x.arr && /pas_esc/.test(l)), P = S(p), H = S(h), m = (L, k) => (L.reduce((a, l) => a + +l.split(' ')[k], 0) / (L.length || 1)).toFixed(3), i = P.findIndex((l, n) => l !== H[n]); out.push(`  avant l'arrivee : ${P.length} / ${H.length} pas, gain moyen ${m(P, 2)} / ${m(H, 2)}, premier ecart n ${i} : ${P[i]} || ${H[i]}`); } for (let i = 0; i < A[0].length; i++) ecart = Math.max(ecart, Math.abs(A[0][i] - B[0][i])); out.push(`  jusqu'a l'arrivee : sons identiques ${av(p) === av(h)}, plus grand ecart entre les deux signaux ${lib.db(ecart)} dB`);
    if (0 && JSON.stringify(p.T) !== JSON.stringify(h.T)) out.push('  ' + p.T.slice(0, 5).join(' | '), '  ' + h.T.slice(0, 5).join(' | '));
  }
  // 2. Le vrai PRIMO.
  const ID = 'zone_bloc_commerce_1', tower = W.getMap?.().towers.find((t) => t.id === ID);
  const primo = async (hour, secs, tick, opt = {}) => { const g = ville(); g.heure(hour); const t0 = g.map.towers.find((t) => t.id === ID); g.me.weapon.id = 'poings'; g.pose(g.me, t0.door); g.state.mission.units.filter((u) => u.faction === 'equipe').forEach((u) => { u.weapon.id = 'poings'; });
    const evs = []; g.sim.dispatch({ type: 'take_floor', towerId: ID, floor: 0, by: 'porte' }); const first = g.sim.update(0.05); evs.push(...first);
    const up = g.sim.update.bind(g.sim); g.sim.update = (d) => { const e = up(d); evs.push(...e); return e; };
    const plan = g.plan(), r = await joue(g, secs, (t, g, d) => tick?.(t, g, plan, d) ?? [], { seul: (d) => { d.engine.ambience.disconnect(); if (opt.vol) opt.vol(d); } });
    return { r, g, plan, evs, first }; };
  const civ = (g) => g.state.mission.units.filter((u) => u.faction === 'civil' && Q.isActive(u) && W.floorOf(u.pos) === 0).length;
  const line = (n, x, a, b) => { const m = lib.measure(coupe(x.r, a, b), 48000), c = {}; x.r.log.forEach(([, i]) => { c[i] = (c[i] ?? 0) + 1; }); out.push(`${n} : K ${m.K} Kmax ${m.Kmax} crete ${m.crete} sat ${m.sat} | civils ${civ(x.g)} | setting ${x.r.d.engine.place} | sons ${JSON.stringify(c)} | evts ${[...new Set(x.evs.map((e) => e.type + (e.change ? ':' + e.change : '')))].filter((t) => /venue|home|floor|reject/.test(t)).join(', ')}`); };
  const exact = (h) => { const old = window.ville; window.ville = (...a) => { const g = old(...a), heure = g.heure; g.heure = () => { heure(h); while (window.CLOCKOF(g.state.time.now).hour < h) g.state.time.now += 0.5; while (window.CLOCKOF(g.state.time.now).hour > h + 0.02) g.state.time.now -= 0.5; }; return g; }; return () => { window.ville = old; }; };
  window.CLOCKOF = (await import('/src/core/city/clock.ts')).clockOf;
  let undo = exact(20.93); const b = await primo(0, 14, null); undo(); line('PRIMO ferme, dedans', b, 1, 14); out.push('  ' + b.r.log.filter(([, i]) => /annonce|rideau/.test(i)).map((x) => x.join(' ')).join(', ') + ' | ' + JSON.stringify(b.evs.filter((e) => e.type === 'venue_changed')));
  undo = exact(7.93); const g = ville(); g.heure(); undo(); const t0 = g.map.towers.find((t) => t.id === ID), ev = []; const up = g.sim.update.bind(g.sim); g.sim.update = (d) => { const e = up(d); ev.push(...e); return e; };
  const r = await joue(g, 10, (t, g) => { g.pose(g.me, t0.door); return []; }); out.push('PRIMO ouvre, devant : ' + r.log.filter(([, i]) => /rideau/.test(i)).map((x) => x.join(' ')).join(', ') + ' | ' + JSON.stringify(ev.filter((e) => e.type === 'venue_changed')));
  return out; function CLK(g) { return ((g.state.time.now % 1200) / 50).toFixed(2) + ' (brut)'; } })).join('\n')); } finally { await close(); }
