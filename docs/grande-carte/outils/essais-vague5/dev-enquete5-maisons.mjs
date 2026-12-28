// Memes graines, memes crimes de maison et de rue : ancien code d'enquete contre nouveau.
import { charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const run = async (dir) => {
  const src = (p) => JSON.stringify(`/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/${dir}/src/core/${p}`);
  const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as CRIME from ${src('crime/index.ts')}; export * as NAIT from ${src('world/spawn.ts')}; export * as W from ${src('world/index.ts')};` });
  const { JEU, TYPES, CRIME, NAIT, W } = V, map = W.getMap(), out = [];
  for (const seed of [1, 2, 3, 4]) for (const quoi of ['vol', 'corps_maison', 'corps_rue', 'feu']) {
    const S = JEU.createNewGame(seed), sim = JEU.createSim(S);
    sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); for (let i = 0; i < 4; i++) sim.update(0.05 + 1e-9);
    S.phone.nextIncidentAt = Infinity; S.time.now += seed * 170; S.time.tick = 1000;
    const home = map.homes[seed * 3], moi = S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
    const emet = (...ev) => { const ctx = JEU.createContext(S, 0.05); ev.forEach((e) => ctx.emit(e)); CRIME.stepCrime(ctx); };
    const va = (p) => { moi.pos = { ...p }; moi.prevPos = { ...p }; };
    va(home.doorOutside);
    if (quoi === 'vol') { emet({ type: 'home_entered', homeId: home.id, way: 'force', unitId: moi.id }); W.marksOf(S, home.id).porte = 'forcee'; emet({ type: 'home_left', homeId: home.id, taken: 100 }); }
    else if (quoi === 'feu') emet({ type: 'thrown', unitId: moi.id, accessory: 'molotov', from: moi.pos, to: moi.pos }, { type: 'fire_started', pos: { ...home.doorOutside } });
    else {
      const at = quoi === 'corps_rue' ? { ...home.doorOutside } : { x: home.interior.cx + 1.5, z: home.interior.cz + 1.5 };
      const v = NAIT.spawnEnemy(JEU.createContext(S, 0.05), S.mission, 'habitant', 'habitant', home.doorOutside, null, home.doorOutside); v.pos = { ...at }; v.life = 'mort'; v.hp = 0;
      emet({ type: 'shot', shooterId: moi.id, faction: 'equipe', from: { ...moi.pos }, to: at, noise: 1, weaponId: 'pistolet', hits: [], silenced: false, impacts: [] }, { type: 'unit_died', unitId: v.id, faction: 'civil', killerId: moi.id, killerFaction: 'equipe', pos: { ...at } });
      S.npc.bodies.push({ id: S.nextId++, unitId: v.id, name: v.name, model: v.model, pos: { ...at }, homeId: quoi === 'corps_rue' ? null : home.id, vehicleId: null, byPlayer: true, diedAt: S.time.now });
    }
    if (seed % 2) va(map.hideout.vehicleSpawn.pos);
    const film = [], vus = new Set();
    for (let i = 0; i < 4800; i++) { if (i % 20 === 0) { film.push(JSON.stringify([S.crime, S.city.news, S.police, S.rng ?? S.rngState, S.nextId, S.npc.bodies, S.people.list])); for (const c of S.crime.cases) for (const t of c.steps) vus.add(t.what); } S.time.tick += 10; S.time.now += 0.5; CRIME.stepCrime(JEU.createContext(S, 0.05)); if (i === 60) { for (let k = 0; k < 100; k++) sim.update(0.05 + 1e-9); } }
    out.push({ nom: `${quoi} ${seed}`, etapes: [...vus].join(' '), film });
  }
  oublie(file); return out;
};
const a = await run('avant'), b = await run('apres'); let faux = 0;
a.forEach((x, i) => { const k = x.film.findIndex((t, n) => t !== b[i].film[n]); if (k >= 0) { faux++; const p = x.film[k], q = b[i].film[k]; let n = 0; while (p[n] === q[n]) n++; console.log('DIFFERE', k * 10, 's', x.nom, '\nAVANT', p.slice(Math.max(0, n - 100), n + 150), '\nAPRES', q.slice(Math.max(0, n - 100), n + 150)); } else console.log('pareil ', x.nom, x.film.length, 'releves :', x.etapes); });
console.log(faux ? `${faux} DIFFERENCES` : 'AFFAIRES DE MAISON ET DE RUE INCHANGEES'); process.exit(faux ? 1 : 0);
