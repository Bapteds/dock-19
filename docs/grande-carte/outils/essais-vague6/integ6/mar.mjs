import { partie } from './lib9.mjs';
partie(process.env.NOM, async (G) => { const { js, wait, shot, dit, marche, perf, perf0, txt } = G;
  await js(() => { const s = S(); s.phone.nextIncidentAt = Infinity; clan.api.dispatch({ type: 'enter_city', streetId: M.hideout.streetId, followerIds: [] }); }); await wait(1500);
  dit(await js(([x, z]) => { const s = S(); let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - 9.0) > 0.02 && k++ < 90000) s.time.now += 0.1; Object.assign(s.city.weather, { current: 'degage', next: 'degage', changesAt: s.time.now + 4000, wet: 0 }); for (const o of s.mission.units.filter((o) => o.faction === 'equipe')) { o.pos = { x, z }; o.prevPos = { x, z }; o.path = []; o.order = null; } clan.api.dispatch({ type: 'set_paused', paused: false }); return heure(); }, [161.3, -84]));
  await wait(78000); await marche({ x: 161.3, z: -74 }, { tol: 0.8, max: 12 }); await perf0(); const n = () => js(() => ({ h: heure(), passants: S().crowd.walkers.length, auMarche: S().crowd.walkers.filter((w) => w.pos.x > 148 && w.pos.x < 175 && w.pos.z > -80 && w.pos.z < -44).length, moi: [me().pos.x, me().pos.z], actions: S().crowd.walkers.filter((w) => w.pos.x > 148 && w.pos.x < 175 && w.pos.z > -80 && w.pos.z < -44).reduce((a, w) => (a[w.action] = (a[w.action] ?? 0) + 1, a), {}) }));
  dit(await n()); await shot('1'); let i = 2; for (const z of [-70, -67, -64, -61, -58, -62]) { await marche({ x: 161.3, z }, { tol: 0.8, max: 12 }); await wait(1500); dit(await n()); await shot(String(i++)); }
  await perf('marche');
}, { duree: 170 });
