import { readFileSync } from 'node:fs';
import { partie } from './lib10.mjs';
const V = JSON.parse(readFileSync(process.env.F, 'utf8'));
partie(process.env.NOM, async (G) => { const { js, wait, shot, dit, tient, page } = G;
  await page.addStyleTag({ content: '#ui{display:none!important}*{cursor:none!important}' });
  dit(await js((V) => { const s = S(); s.phone.nextIncidentAt = Infinity; const v = { id: 990001, model: V.model, hp: 100, hot: false, ...V.extra }; s.garage.push(v); clan.api.dispatch({ type: 'enter_city', streetId: M.hideout.streetId, followerIds: [], vehicleId: 990001 }); return s.garage; }, V)); await wait(1500);
  await js(() => { window.PHOTO = {}; clan.api.dispatch({ type: 'set_paused', paused: false }); }); await wait(500);
  dit(await js(() => ({ u: me().vehicleId, v: S().traffic.vehicles.filter((v) => v.role === 'equipe') })));
  const pose = (v) => js(async (v) => { const D = await import('/src/core/world/deck.ts'), s = S(), c = s.traffic.vehicles.find((c) => c.id === me().vehicleId); if (!c) return 'pas de voiture'; const p = { x: v.at[0], z: v.at[1] }, l = D.levelAt(M, p, 2); if (l) p.level = l; c.pos = p; c.prevPos = { ...p }; c.heading = c.prevHeading = v.at[2]; c.speed = v.vit ?? 0; c.slip = c.spin = 0; c.hp = 100; c.burnLeft = null; s.traffic.vehicles = s.traffic.vehicles.filter((o) => o === c || Math.hypot(o.pos.x - p.x, o.pos.z - p.z) > (v.vide ?? 14)); return p; }, v);
  for (const v of V.vues) {
    dit(await js(([v]) => { const s = S(); if (v.h !== undefined) { let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - v.h) > 0.02 && k++ < 90000) s.time.now += 0.1; }
      if (v.meteo) window.MET = { current: v.meteo, next: v.meteo, wet: v.wet ?? 0 }; if (window.MET) Object.assign(s.city.weather, MET, { changesAt: s.time.now + 4000 });
      window.PHOTO = v.photo ?? {}; const c = s.traffic.vehicles.find((c) => c.id === me().vehicleId); if (!c) return 'pas de voiture';
      if (v.at) { c.pos = { x: v.at[0], z: v.at[1] }; c.prevPos = { ...c.pos }; c.heading = c.prevHeading = v.at[2]; c.speed = v.vit ?? 0; c.slip = 0; c.spin = 0; } return [c.pos, c.heading]; }, [v]));
    await pose(v); if (v.charge) { await wait(v.charge); dit('pose', await pose(v)); }
    const fin = Date.now() + (v.roule ?? 4000); let n = 0;
    while (Date.now() < fin) { // tient la voie : vise un point de l'axe plus loin
      const k = await js((axe) => { const c = S().traffic.vehicles.find((c) => c.id === me().vehicleId); let b = 0, bd = 1e9; axe.forEach((p, i) => { const d = Math.hypot(p[0] - c.pos.x, p[1] - c.pos.z); if (d < bd) { bd = d; b = i; } }); let t = axe[Math.min(axe.length - 1, b + 4)]; const h = Math.atan2(t[0] - c.pos.x, t[1] - c.pos.z), e = Math.atan2(Math.sin(h - c.heading), Math.cos(h - c.heading)); return ['KeyW', ...(e > 0.06 ? ['KeyA'] : e < -0.06 ? ['KeyD'] : [])]; }, v.axe); await tient(k); await wait(60);
      if (v.rafale && ++n % v.rafale === 0) await shot(v.n + n); }
    await shot(v.n); dit(v.n, await js(() => { const c = S().traffic.vehicles.find((c) => c.id === me().vehicleId); return { h: heure(), pos: c.pos, kmh: Math.round(c.speed * 3.6), hp: c.hp, voitures: S().traffic.vehicles.length }; })); await tient([]); }
}, { duree: 200 });
