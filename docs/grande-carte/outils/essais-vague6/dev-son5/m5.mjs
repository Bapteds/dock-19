import { open } from './serve.mjs';
const { page, close } = await open(5396);
try { console.log((await page.evaluate(async () => {
  const N = await import('/src/core/world/spawn.ts'), out = [];
  const scene = async (by, stem, mode) => {
    const g = ville(); g.heure(20.6); (g.state.homes.towers ??= {})[g.tower.id] = { brokenUntil: g.state.time.now + 9999 };
    const go = (f, w) => { const p = g.plan(); g.pose(g.me, p ? W.passageOf(g.tower, p, w) : g.tower.door); g.sim.dispatch({ type: 'take_floor', towerId: g.tower.id, floor: f, by: w }); g.sim.update(0.05); };
    go(0, 'porte'); go(4, 'ascenseur'); const id = g.tower.id + '/4/b', h = W.homeDef(id), lay = W.interiorOf(g.map, id);
    const spot = mode === 'serrure' ? h.doorOutside : W.fromHome(g.map, h, Q.rectCenter(h.interior));
    const idx = lay.furniture.findIndex((f) => f.loot === 'rangement' || f.loot === 'cuisine' || f.loot === 'bureau');
    const born = g.state.time.now, active = () => ({ homeId: id, enteredBy: mode === 'serrure' ? null : 'crochetage', revision: 0, lock: mode === 'serrure' ? { startedAt: born, speed: 0.5, center: 0.5, width: 0.2, needed: 4, hits: 0, misses: 0, maxMisses: 9 } : null, task: mode === 'fouille' ? { kind: 'fouille', index: idx, unitId: g.me.id, progress: 0.3, duration: 60 } : null, searches: [], taken: 0, alarm: 'absente', policeAt: null, radio: false, memo: {} });
    let sent = null, arr = null, evs = [];
    const r = await joue(g, 26, (t, g) => { g.pose(g.me, spot); g.state.homes.active = active(); if (t > 2 && sent === null) { sent = t; const cx = S.createContext(g.state, 0.05); const u = N.spawnEnemy(cx, g.state.mission, 'agent', 'police', g.tower.door, null, g.tower.door); delete u.pos.level; g.pose(u, g.tower.door); const ok = W.startTrip(cx, u, 4, by, 'poursuite'); arr = g.state.homes.trips?.at(-1)?.arrivesAt - g.state.time.now + t; evs = cx.events ?? []; window.ok = ok; return evs.filter((e) => e.type === 'floor_trip'); } },
      { seul: (d) => { const lift = /ascenseur|pas_escalier/, hands = /fouille|tiroir|placard/, keep = { alerte: lift, fouille: hands, cran: /cran/, tele: /^$/, tout: /./ }[stem];
        const play = d.engine.play.bind(d.engine); d.engine.play = (i, o) => { if (keep.test(i)) play(i, o); };
        if (stem !== 'tout') { for (const l of [d.ambience.rain, d.ambience.city]) void l; d.engine.ambience.disconnect(); const mute = (l) => { l.set = () => {}; }; mute(d.tower.bed); mute(d.home.tone); if (stem !== 'alerte') mute(d.tower.motor); if (stem !== 'tele') d.tower.walls.forEach((w) => mute(w.loop)); } } });
    return { r, sent, arr };
  };
  const K = (r, a, b) => lib.measure(coupe(r, a, b), r.fs).Kmax;
  for (const [mode, noises] of [['fouille', ['fouille', 'tele', 'tout']], ['serrure', ['cran', 'tele', 'tout']]]) { const base = {}; for (const n of noises) { const { r } = await scene('ascenseur', n, mode); base[n] = K(r, 3, 12); if (n === 'fouille') base.moyenne = lib.measure(coupe(r, 3, 12), r.fs).K; } out.push(`${mode} : Kmax 200 ms ` + JSON.stringify(base));
    for (const by of ['ascenseur', 'escalier']) { const { r, arr, sent } = await scene(by, 'alerte', mode), s = []; for (let t = sent; t < arr - 0.1; t += 2) s.push(K(r, t, Math.min(t + 2, arr))); out.push(`  ${by} ok=${window.ok}, part ${sent.toFixed(1)} arrive ${arr.toFixed(1)} : ${s.join(' ')} | arrivee ${K(r, arr, arr + 1.5)} | ` + r.log.filter(([, i]) => /asc/.test(i)).map((x) => x.join(' ')).join(', ')); } }
  return out; })).join('\n')); } finally { await close(); }
