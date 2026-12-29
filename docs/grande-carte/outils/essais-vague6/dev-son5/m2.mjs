import { open } from './serve.mjs';
const { page, close } = await open(5392);
const run = (name, fn) => page.evaluate(fn).then((r) => console.log('== ' + name + '\n' + r.join('\n'))).catch((e) => console.log(name, 'ERREUR', e.message));
const T = 'corniche_bloc_immeuble_1';
try {
  await page.evaluate(() => {
    window.prend = (g, floor, by) => { (g.state.homes.towers ??= {})[g.tower.id] = { brokenUntil: g.state.time.now + 9999 }; const p = g.plan(); g.pose(g.me, p ? W.passageOf(g.tower, p, by) : g.tower.door); g.sim.dispatch({ type: 'take_floor', towerId: g.tower.id, floor, by }); };
    window.flic = (g, from, to, by, secs) => { const u = structuredClone(g.me); u.id = 90001 + Math.floor(Math.random() * 1e5); u.faction = 'police'; u.manId = null; u.pos = { x: -1e4, z: -1e4, level: 10 + from }; const t = { unit: u, towerId: g.tower.id, from, to, by, arrivesAt: g.state.time.now + secs, why: 'poursuite' }; (g.state.homes.trips ??= []).push(t); return { type: 'floor_trip', towerId: g.tower.id, unitId: u.id, from, to, by, arrivesAt: t.arrivesAt, done: false, pos: null }; };
    window.serrure = (g) => { const id = g.tower.id + '/4/b'; g.state.homes.active = { homeId: id, enteredBy: null, revision: 0, lock: { startedAt: g.state.time.now, speed: 0.5, center: 0.5, width: 0.2, needed: 4, hits: 0, misses: 0, maxMisses: 9 }, task: null, searches: [], taken: 0, alarm: 'absente', policeAt: null, radio: false, memo: {} }; };
    window.fini = (d) => Object.entries({ hall: d.tower.bed, moteur: d.tower.motor, tele: d.tower.walls[0].loop, voix: d.tower.walls[1].loop }).filter(([, l]) => !l.idle).map(([n]) => n).join(' ') || 'aucune';
  });
  await run('Trajet : rue 0-3, hall 3-7, ascenseur vers 4e a 7 s, palier, escalier a 14 s, echelle a 18 s', async () => {
    const g = ville(); g.heure(20.6); const done = new Set(), out = [], at = (t, k, f) => { if (t >= k && !done.has(k)) { done.add(k); f(); } }; let mot = null, motEnd = null;
    const r = await joue(g, 24, (t, g, d) => { at(t, 3, () => prend(g, 0, 'porte')); at(t, 7, () => prend(g, 4, 'ascenseur')); at(t, 14, () => prend(g, 3, 'escalier')); at(t, 18, () => prend(g, null, 'echelle'));
      const on = d.tower.motor.glides.gain.target > 0.001; if (on && mot === null) mot = t; if (on) motEnd = t; });
    out.push('sons : ' + r.log.filter(([, id]) => !/^pas_(sec|maison)/.test(id)).map((x) => x.join(' ')).join(', '));
    out.push(`moteur : ${mot} a ${motEnd} s`);
    for (const [n, a, b] of [['rue', 1, 3], ['porte', 3, 5], ['hall', 5.2, 7], ['ascenseur', 7, 10], ['palier', 11, 14], ['escalier', 14, 16], ['echelle', 18, 20.5], ['rue', 22, 24]]) out.push(n.padEnd(10) + niv(r, a, b));
    out.push('boucles encore vivantes a la fin : ' + fini(r.d) + `, cout ${r.cost.toFixed(3)} ms par image, pire ${r.worst.toFixed(2)}`);
    return out; });
  await run('Crochetage au 4e, 20 h 30 : fond sans puis avec serrure, puis crans et goupille', async () => {
    const g = ville(); g.heure(20.6); prend(g, 0, 'porte'); g.sim.update(0.05); prend(g, 4, 'ascenseur'); g.sim.update(0.05); g.pose(g.me, W.homeDef(g.tower.id + '/4/b').doorOutside); const out = [];
    let l = false, h = false; const crans = [];
    const r = await joue(g, 16, (t, g, d) => { if (t > 6 && !l) { l = true; serrure(g); } if (t > 13 && !h) { h = true; return [{ type: 'lock_result', hit: true, hits: 1, needed: 4, open: false }]; } });
    const c = r.log.filter(([, id]) => id === 'cran_serrure').map(([t]) => t); out.push('voisins entendus : ' + r.d.tower.walls.map((w) => w.id + '=' + w.key).join(' '), 'crans a ' + c.join(' '));
    out.push('fond sans  ' + niv(r, 3, 6)); const quiet = c.filter((t, i) => t > 7 && t < 12.5 && (c[i + 1] ?? 99) - t > 0.45)[0]; out.push('fond avec  ' + niv(r, quiet + 0.2, quiet + 0.44), 'cran       ' + niv(r, quiet, quiet + 0.1), 'goupille   ' + niv(r, 13, 13.4));
    return out; });
  await run('Trois policiers montent du hall au 4e par l escalier en 20 s, un quatrieme en ascenseur ; j ecoute au 4e', async () => {
    const g = ville(); g.heure(20.6); prend(g, 0, 'porte'); g.sim.update(0.05); prend(g, 4, 'ascenseur'); g.sim.update(0.05); const out = []; let s = false, l = false;
    const r = await joue(g, 40, (t, g) => { if (t > 1 && !s) { s = true; return [0, 0.7, 1.4].map((x) => flic(g, 0, 4, 'escalier', 20 + x)); } if (t > 26 && !l) { l = true; return [flic(g, 0, 4, 'ascenseur', 12)]; } });
    for (let t = 2; t < 24; t += 4) out.push(`escalier ${t}-${t + 4} s : ${niv(r, t, t + 4)}, ${r.log.filter(([x, id]) => id === 'pas_escalier' && x >= t && x < t + 4).length} pas`);
    for (let t = 26; t < 39; t += 3) out.push(`ascenseur ${t}-${t + 3} s : ${niv(r, t, t + 3)} ${r.log.filter(([x, id]) => /ascenseur/.test(id) && x >= t && x < t + 3).map((x) => x.join(' ')).join(', ')}`);
    out.push('boucles a la fin : ' + fini(r.d)); return out; });
  await run('Sirene : appel de police qui arrive en 30 s ; niveau par tranche de 5 s', async () => {
    const out = []; for (const [n, floor] of [['rue', null], ['hall', 0], ['1er', 1], ['4e palier', 4], ['4e chez lui', 4.5]]) {
      const g = ville(); g.heure(3); if (floor !== null) { prend(g, 0, 'porte'); g.sim.update(0.05); if (floor) { prend(g, Math.floor(floor), 'ascenseur'); g.sim.update(0.05); } }
      if (floor === 4.5) { const h = W.homeDef(g.tower.id + '/4/b'); g.pose(g.me, W.fromHome(g.map, h, Q.rectCenter(h.interior))); }
      let s = false; const lv = []; const r = await joue(g, 33, (t, g, d) => { const c = g.state.crime.calls; if (!c.length && t > 1 && !s) { s = true; window.call = { id: 7001, kind: 'police', pos: { x: g.tower.center.x, z: g.tower.center.z, level: 14 }, status: 'route', vehicleId: null, arrivesAt: g.state.time.now + 30, caseId: null, calledBy: null, leavesAt: 1e9, unitIds: [], patientId: null }; } if (s) g.state.crime.calls = g.state.time.now < window.call.arrivesAt ? [window.call] : [];
        lv.push([t, Math.max(...d.sirens.voices.map((v) => v.loop.glides.gain.target))]); return []; }, {});
      const pick = [2, 7, 12, 17, 22, 27, 30].map((x) => lib.db(lv.find(([t]) => t >= x)[1] * 0.16)); out.push(n.padEnd(12) + 'sirene seule, dB rms : ' + pick.join(' ') + ' | mixage 6-11 ' + niv(r, 6, 11) + ' | 25-30 ' + niv(r, 25, 30) + ' | fin ' + r.d.engine.place); }
    return out; });
  await run('Rien de bloque : je pars, pause, partie quittee pendant un trajet', async () => {
    const out = []; for (const cas of ['echelle', 'pause', 'trajets effaces', 'sortie par la porte']) {
      const g = ville(); g.heure(20.6); prend(g, 0, 'porte'); g.sim.update(0.05); if (cas !== 'sortie par la porte') { prend(g, 2, 'ascenseur'); g.sim.update(0.05); } let a = false, b = false;
      const r = await joue(g, 9, (t, g, d) => { if (t > 1 && !a) { a = true; return [flic(g, 0, 4, 'ascenseur', 12)]; } if (t > 5 && !b) { b = true; window.avantCoupe = fini(d); if (cas === 'echelle') prend(g, null, 'echelle'); else if (cas === 'pause') g.sim.dispatch({ type: 'set_paused', paused: true }); else if (cas === 'trajets effaces') delete g.state.homes.trips; else prend(g, null, 'porte'); } });
      out.push(`${cas} : avant ${window.avantCoupe} ; 4 s apres : ${fini(r.d)}`); } return out; });
  await run('Le plus fort a la fois au 4e : tir, porte forcee, voisin, gardien, moteur, sirene', async () => {
    const g = ville(5, 'orage'); g.heure(20.6); prend(g, 0, 'porte'); g.sim.update(0.05); prend(g, 4, 'ascenseur'); g.sim.update(0.05); let n = 0; const p = { ...g.me.pos }, id = g.tower.id;
    const r = await joue(g, 6, (t, g) => { if (t < n * 0.8 + 1) return; n++; return [flic(g, 3, 4, 'ascenseur', 6), { type: 'tower_door', towerId: id, pos: g.tower.door, change: 'forcee' }, { type: 'neighbour_heard', towerId: id, homeId: id + '/4/a', pos: p, cause: 'bruit', calls: true }, { type: 'guard_reacted', towerId: id, unitId: 1, pos: p, what: 'refuse' },
      { type: 'shot', shooterId: 1, faction: 'police', weapon: 'fusil_pompe', from: p, noise: 99, impacts: [{ to: { ...p, x: p.x + 2 }, surface: 'mur', unitId: null }] }, { type: 'floor_changed', towerId: id, from: 3, to: 4, by: 'escalier' }, { type: 'noise_made', pos: p, radius: 6, unitId: null, cause: 'ascenseur' }]; });
    return [niv(r, 0, 6)]; });
} finally { await close(); }
