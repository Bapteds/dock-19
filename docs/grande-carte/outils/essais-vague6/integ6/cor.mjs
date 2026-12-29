import { partie } from './lib9.mjs';
const PTS = JSON.parse(process.env.PTS), H = +process.env.H;
partie(process.env.NOM, async (G) => { const { js, wait, shot, dit, marche, perf, perf0, page } = G;
  await js(() => { const s = S(); s.phone.nextIncidentAt = Infinity; clan.api.dispatch({ type: 'enter_city', streetId: M.hideout.streetId, followerIds: [] }); }); await wait(1500);
  const saut = (p) => js(([[x, z], H]) => { const s = S(); if (H) { let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - H) > 0.02 && k++ < 90000) s.time.now += 0.1; } Object.assign(s.city.weather, { current: 'degage', next: 'degage', changesAt: s.time.now + 4000, wet: 0 }); for (const o of s.mission.units.filter((o) => o.faction === 'equipe')) { o.pos = { x, z }; o.prevPos = { x, z }; o.path = []; o.order = null; } clan.api.dispatch({ type: 'set_paused', paused: false }); return heure(); }, p);
  let i = 0; for (const [a, b] of PTS) { dit('TRICHE place, heure, temps', await saut([a, i ? 0 : H])); await wait(i ? 14000 : 20000); if (!i) await perf0(); await marche({ x: b[0], z: b[1] }, { tol: 0.8, max: 9 }); await wait(500); i++; dit(i, b, await js(() => ({ h: heure(), pos: [me().pos.x, me().pos.z], passants: S().crowd.walkers.length, pres: S().crowd.walkers.filter((w) => Math.hypot(w.pos.x - me().pos.x, w.pos.z - me().pos.z) < 22).length, voitures: S().traffic.vehicles.length }))); await shot(String(i)); await wait(2500); await shot(i + 'b'); }
  await perf('calme');
}, { duree: 240 });
