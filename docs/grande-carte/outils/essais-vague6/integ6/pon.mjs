import { partie } from './lib9.mjs';
const P = [[[427.9, 53], [446.3, 69.9], [420.6, 46.3]], [[455.2, 20.8], [474.5, 36.6], [447.5, 14.5]], [[501.5, -37.8], [520.8, -22], [493.8, -44.1]], [[558.2, -104.1], [575.8, -86.3], [551.2, -111.2]]];
partie(process.env.NOM, async (G) => { const { js, wait, shot, dit, marche } = G;
  await js(() => { const s = S(); s.phone.nextIncidentAt = Infinity; clan.api.dispatch({ type: 'enter_city', streetId: M.hideout.streetId, followerIds: [] }); }); await wait(1500); let i = 0;
  for (const [, fin, tete] of P) { i++; const l = Math.hypot(fin[0] - tete[0], fin[1] - tete[1]), ux = (fin[0] - tete[0]) / l, uz = (fin[1] - tete[1]) / l, dep = [tete[0] - ux * 6.5, tete[1] - uz * 6.5];
    await js(([x, z, h]) => { const s = S(); if (h) { let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - h) > 0.02 && k++ < 90000) s.time.now += 0.1; } for (const o of s.mission.units.filter((o) => o.faction === 'equipe')) { o.pos = { x, z }; o.prevPos = { x, z }; o.path = []; o.order = null; } clan.api.dispatch({ type: 'set_paused', paused: false }); }, [...dep, i === 1 ? 11 : 0]); await wait(2500);
    const ou = () => js(([a, b]) => { const u = me(); return { x: +u.pos.x.toFixed(1), z: +u.pos.z.toFixed(1), level: u.pos.level ?? 0, resteAuBout: +Math.hypot(u.pos.x - a, u.pos.z - b).toFixed(1), marchable: W.isWalkable(S(), M, { cx: Math.floor(u.pos.x), cz: Math.floor(u.pos.z) }) }; }, fin);
    dit('ponton', i, 'depart', await ou()); const ok = await marche({ x: fin[0] - ux * 0.8, z: fin[1] - uz * 0.8 }, { tol: 0.6, max: 16 }); dit('ponton', i, ok ? 'BOUT ATTEINT' : 'ECHEC', await ou()); await shot('p' + i);
    const { x, z } = await ou(); await marche({ x: fin[0] + ux * 6, z: fin[1] + uz * 6 }, { tol: 0.6, max: 3 }).catch(() => {}); dit('  il pousse vers le large', await ou()); const r = await marche({ x: tete[0], z: tete[1] }, { tol: 0.9, max: 14 }); dit('  retour', r, await ou()); }
}, { duree: 220 });
