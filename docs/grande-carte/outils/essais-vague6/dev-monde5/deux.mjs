import { ROOT, charge } from './check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as Q from ${src('query.ts')}; export { ENEMIES } from ${JSON.stringify(`${ROOT}src/data/index.ts`)};` });
const map = V.MONDE.getMap(), entre = (r) => ({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
for (const d of map.districts.filter((x) => x.bossStreet)) for (const cas of ['calme', 'mur']) { const rue = d.bossStreet, S = V.JEU.createNewGame(31), sim = V.JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(0.05); S.phone.nextIncidentAt = Infinity; S.unlocks.push('prise_rue', rue);
  const moi = () => S.mission.units.find((u) => u.manId === -1), but = entre(map.streets[rue].captureZone), de = entre(map.streets[rue].playerSpawn), t = Math.min(1, 60 / loin(de, but));
  const pres = (p) => { for (let n = 0; n < 12; n++) for (let a = 0; a < 12; a++) { const q = { x: Math.floor(p.x + Math.cos(a / 2) * n) + 0.5, z: Math.floor(p.z + Math.sin(a / 2) * n) + 0.5 }; if (V.LIEU.isWalkable(S, map, V.Q.toCell(q))) return q; } return p; };
  const mur = () => { for (let n = 6; n < 70; n++) for (let a = 0; a < 24; a++) { const q = { x: but.x + Math.cos(a / 4) * n, z: but.z + Math.sin(a / 4) * n }; let p = true; for (let x = -2; x <= 2 && p; x++) for (let z = -2; z <= 2 && p; z++) p = !V.LIEU.isWalkable(S, map, V.Q.toCell({ x: q.x + x, z: q.z + z })); if (p) return q; } };
  let la = pres({ x: but.x + (de.x - but.x) * t, z: but.z + (de.z - but.z) * t }), fixe = null, t0 = 0, lache = null; const suite = []; let modes = '', saut = 0;
  for (let i = 0; i < 4200; i++) { if (i === 400) la = pres(but); const u = moi(); if (loin(u.pos, la) > 5) { u.pos = { ...la }; u.prevPos = { ...la }; } u.hp = u.stats.maxHp; u.life = 'actif'; Object.assign(S.police, { heat: 0, level: 0 });
    const c = S.mission.units.find((x) => V.ENEMIES[x.enemy]?.boss && x.ai?.streetId === rue && x.life === 'actif'); const gang = S.mission.units.filter((x) => x.faction === 'gang' && x.life === 'actif' && x !== c && loin(x.pos, but) < 70);
    if (i > 640) for (const o of gang) Object.assign(o, { hp: 0, life: 'mort' });
    if (c) c.hp = c.stats.maxHp;
    if (c && i > 660 && !fixe) { t0 = i; fixe = cas === 'mur' ? mur() : pres(map.streets[rue].enemySpawns.map((p) => ({ ...p })).sort((a, b) => loin(a, but) - loin(b, but)).find((p) => loin(p, but) > 20) ?? map.streets[rue].enemySpawns[0]); }
    // Tenu immobile et tranquille jusqu'à 59 s ; ensuite les deux règles jouent seules.
    if (c && fixe && i - t0 < 1180) { Object.assign(c, { pos: { ...fixe }, prevPos: { ...fixe }, path: [], order: null, visible: false }); c.ai.mode = 'calme'; c.ai.awareness = 0; c.ai.nextThinkTick = S.time.tick + 5; c.ai.memo.contact = false; }
    const av = c && { ...c.pos }; sim.update(0.05 + 1e-9);
    if (c && fixe && i - t0 >= 1180) { const m = c.ai.mode[0]; if (m !== modes.at(-1)) modes += m; if (loin(c.pos, av) > 3) saut++; if ((i - t0) % 100 === 80) suite.push(loin(c.pos, moi().pos).toFixed(0)); } }
  console.log(rue, cas, 'modes', modes, 'sauts', saut, 'distances/5 s', suite.slice(0, 16).join(' ')); }
process.exit(0);
