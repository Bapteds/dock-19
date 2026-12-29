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
    const r = await joue(g, 24, (t, g, d) => { g.pose(g.me, spot); if (t > 2 && sent === null) { sent = t; const cx = S.createContext(g.state, 0.05), u = N.spawnEnemy(cx, g.state.mission, enemy, faction, g.tower.door, null, g.tower.door); u.id = 70007; delete u.pos.level; g.pose(u, g.tower.door); window.ok = W.startTrip(cx, u, 4, by, why); arr = g.state.homes.trips?.at(-1)?.arrivesAt - g.state.time.now + t; seeded(9); return (cx.events ?? []).filter((e) => e.type === 'floor_trip'); } return []; },
      { seul: (d) => { const play = d.engine.play.bind(d.engine), T = []; d.pas = T; d.engine.play = (i, o) => { if (/asc|pas_escalier/.test(i)) { T.push([d.engine.ctx.currentTime.toFixed(3), i, (o?.gain ?? 1).toFixed(3), o?.at?.gain.toFixed(4), Math.round(o?.at?.cutoff ?? 0), o?.delay ?? 0].join(' ')); play(i, o); } }; d.engine.ambience.disconnect(); for (const l of [d.tower.bed, d.home.tone, ...d.tower.walls.map((w) => w.loop)]) l.set = () => {}; } });
    Math.random = real; return { r, ok: window.ok, arr, T: r.d.pas };
  };
  for (const by of ['ascenseur', 'escalier']) {
    const p = await trip(by, 'poursuite', 'agent', 'police'), h = await trip(by, 'habitant', 'habitant', 'civil'), end = Math.min(p.arr, 24) + 1.2, K = (x, a, b) => lib.measure(coupe(x.r, a, b), 48000).Kmax;
    const times = (x) => x.T.filter((l) => /pas_esc/.test(l)).map((l) => +l.split(' ')[0]), gap = (x) => { const t = times(x).filter((v) => v > 3); return t.length > 1 ? ((t.at(-1) - t[0]) / (t.length - 1)).toFixed(3) : '-'; };
    out.push(`${by} : partis ${p.ok}/${h.ok}, arrivee ${p.arr.toFixed(2)} / ${h.arr.toFixed(2)} s, ${p.T.length}/${h.T.length} sons, identiques ${JSON.stringify(p.T) === JSON.stringify(h.T)}, pas toutes les ${gap(p)} / ${gap(h)} s, niveau montee ${K(p, 4, p.arr)} / ${K(h, 4, h.arr)}, arrivee ${K(p, p.arr, end)} / ${K(h, h.arr, end)}`);
    if (JSON.stringify(p.T) !== JSON.stringify(h.T)) out.push('  ' + p.T.slice(0, 5).join(' | '), '  ' + h.T.slice(0, 5).join(' | '));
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
  let noted = null;
  const a = await primo(15, 40, (t, g, plan) => { if (noted === null) noted = plan.venue.counters.map((c) => c.id + ':' + c.use).join(' '); if (t > 5 && t < 5.02) g.pose(g.me, plan.venue.counters[0].pos); if (t > 12 && t < 12.02) { const c = plan.venue.counters.find((o) => o.use === 'manger'); g.pose(g.me, c.pos); g.sim.dispatch({ type: 'use_venue', venueId: ID, counterId: c.id, item: 0 }); } });
  out.push('PRIMO comptoirs ' + noted); line('PRIMO 15 h', a, 5, 40); out.push('  venue_used ' + JSON.stringify(a.evs.find((e) => e.type === 'venue_used') ?? a.evs.filter((e) => e.type === 'command_rejected').map((e) => e.reason)), '  bips a ' + a.r.log.filter(([, i]) => i === 'caisse_bip').map(([t]) => t).join(' ') + ' | paie ' + a.r.log.filter(([, i]) => i === 'caisse_paie').map(([t]) => t).join(' '));
  const HOUR = 1200 / 24;
  const b = await primo(20.2, 60, (t, g) => {}); line('PRIMO vers la fermeture', b, 5, 60); out.push('  ' + b.r.log.filter(([, i]) => /annonce|rideau/.test(i)).map((x) => x.join(' ')).join(', ') + ' | fin a ' + CLK(b.g));
  return out; function CLK(g) { return ((g.state.time.now % 1200) / 50).toFixed(2) + ' (brut)'; } })).join('\n')); } finally { await close(); }
