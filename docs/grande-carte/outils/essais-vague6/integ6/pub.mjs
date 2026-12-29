import { readFileSync } from 'node:fs';
import { partie } from './lib10.mjs';
const Q = Math.PI / 4, V = JSON.parse(readFileSync(process.env.F, 'utf8'));
partie(process.env.NOM, async (G) => { const { js, wait, shot, dit, tape, page } = G;
  await page.addStyleTag({ content: '#ui{display:none!important}*{cursor:none!important}' });
  if (V.planque) { await js(() => { window.PHOTO = { cut: 1 }; }); let i = 0; for (const p of V.planque) { await js((p) => { const s = S(); if (p.h) { let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - p.h) > 0.02 && k++ < 90000) s.time.now += 0.1; } if (p.meteo) Object.assign(s.city.weather, { current: p.meteo, next: p.meteo, wet: 0.4, changesAt: s.time.now + 4000 }); Object.assign(PHOTO, { x: p.x, z: p.z, view: p.view, yaw: p.yaw }); }, p); await wait(6000); await shot('p' + ++i); } if (!V.vues) return; }
  await js((n) => { const s = S(); s.phone.nextIncidentAt = Infinity; const h = n ? s.men.filter((c) => c.id !== -1 && (c.status?.kind ?? 'libre') !== 'mort').slice(0, n).map((c) => { c.equipment.arme = null; return c.id; }) : []; clan.api.dispatch({ type: 'enter_city', streetId: M.hideout.streetId, followerIds: h }); }, V.hommes ?? 0); await wait(1500);
  await js(() => { window.PHOTO = {}; clan.api.dispatch({ type: 'set_paused', paused: false }); }); await wait(500);
  for (let k = 0; k < 4 && (await js(() => me().weapon.id)) !== 'poings'; k++) { await tape('Digit4'); await wait(400); }
  for (const _ of [1]) {}
  for (const v of V.vues) { const neuf = !!v.hero || v.h !== undefined;
    await js(([v]) => { const s = S(); if (v.h !== undefined) { let k = 0; while (Math.abs(C.clockOf(s.time.now).hour - v.h) > 0.02 && k++ < 90000) s.time.now += 0.1; }
      if (v.meteo) window.MET = { current: v.meteo, next: v.meteo, wet: v.wet ?? 0 }; if (window.MET) Object.assign(s.city.weather, MET, { changesAt: s.time.now + 4000 });
      if (v.hero) s.mission.units.filter((o) => o.faction === 'equipe').forEach((o, i) => { const p = v.equipe?.[i] ?? v.hero, q = { x: p[0], z: p[1] }; o.pos = { ...q }; o.prevPos = { ...q }; o.path = []; o.order = null; if (p[2] !== undefined) o.heading = p[2]; });
      const P = window.PHOTO = { x: v.x, z: v.z, view: v.view, yaw: Math.PI / 4 + (v.q ?? 0) * Math.PI / 2 }; if (v.lift) P.lift = v.lift; if (v.cut) P.cut = 1; }, [v]);
    await wait(v.wait ?? (neuf && v.hero ? 12000 : 3500));
    if (v.pose) { await js((ps) => { S().mission.units.filter((o) => o.faction === 'equipe').forEach((o, i) => { const p = ps[i]; if (!p) return; const q = { x: p[0], z: p[1] }; o.pos = { ...q }; o.prevPos = { ...q }; o.path = []; o.order = { type: 'tenir' }; o.heading = p[2]; }); }, v.pose); await wait(v.apres ?? 700); dit('poses', await js(() => S().mission.units.filter((o) => o.faction === 'equipe').map((o) => [o.name, +o.pos.x.toFixed(1), +o.pos.z.toFixed(1), +o.heading.toFixed(2), o.weapon.id, o.order?.type]))); }
    if (v.wet) await js((w) => { S().city.weather.wet = w; }, v.wet); await wait(150);
    dit(v.n, await js(() => ({ h: heure(), pos: [+me().pos.x.toFixed(1), +me().pos.z.toFixed(1)], met: S().city.weather.current, wet: S().city.weather.wet, arme: me().weapon.id, gens: S().crowd.walkers.length, vehicules: S().traffic.vehicles.length }))); await shot(v.n); }
}, { duree: 200 });
