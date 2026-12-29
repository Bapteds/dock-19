import { ROOT, charge } from './check-ville.mjs';
import { createHash } from 'node:crypto';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as Q from ${src('query.ts')}; export { ENEMIES } from ${JSON.stringify(`${ROOT}src/data/index.ts`)};` });
const map = V.MONDE.getMap(), entre = (r) => ({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
for (const rue of map.streetIds) { const gang = map.districts.find((d) => d.id === map.streets[rue].districtId).gang;
  const S = V.JEU.createNewGame(Number(process.env.GRAINE ?? 31)), sim = V.JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(0.05); S.phone.nextIncidentAt = Infinity; S.unlocks.push('prise_rue', rue);
  const moi = () => S.mission.units.find((u) => u.manId === -1), but = entre(map.streets[rue].captureZone), de = entre(map.streets[rue].playerSpawn), t = Math.min(1, 60 / loin(de, but));
  const pres = (p) => { for (let n = 0; n < 12; n++) for (let a = 0; a < 12; a++) { const q = { x: Math.floor(p.x + Math.cos(a / 2) * n) + 0.5, z: Math.floor(p.z + Math.sin(a / 2) * n) + 0.5 }; if (V.LIEU.isWalkable(S, map, V.Q.toCell(q))) return q; } return p; };
  let la = pres({ x: but.x + (de.x - but.x) * t, z: but.z + (de.z - but.z) * t }), appels = 0, pris = 0, chefs = 0, tete = new Set(); const h = createHash('sha1');
  for (let i = 0; i < 2400; i++) { if (i === 400) la = pres(but); const u = moi(); if (!u || S.mission.outcome) break; if (loin(u.pos, la) > 5) { u.pos = { ...la }; u.prevPos = { ...la }; } u.hp = u.stats.maxHp; u.life = 'actif'; Object.assign(S.police, { heat: 0, level: 0 });
    if (i > 400 && i % 20 === 19) { const o = S.mission.units.find((x) => x.faction === 'gang' && x.life === 'actif' && loin(x.pos, but) < 70); if (o) Object.assign(o, { hp: 0, life: 'mort' }); }
    for (const e of sim.update(0.05 + 1e-9)) { if (e.type === 'reinforcements_arrived' && e.faction === 'gang') appels++; if (e.type === 'street_captured') pris++; } for (const x of S.mission.units) if (V.ENEMIES[x.enemy]?.boss) tete.add(x.id + (x.life === 'mort' ? ' mort' : x.life === 'parti' ? ' parti' : '')); if (i % 100 === 0) h.update(JSON.stringify([S.mission.units, S.mission.containers, S.mission.objectives, S.rng ?? 0, S.streets, S.districts])); }
  console.log(rue, gang, h.digest('hex').slice(0, 12), 'renforts', appels, 'prise', pris, 'chef', [...tete].join()); }
process.exit(0);
