// node vitesse.mjs <racine> <froid|chaud> <sec planque> <graine> [prof]
import { createHash } from 'node:crypto'; import { Session } from 'node:inspector/promises';
const [racine, mode, sec, graine, prof] = process.argv.slice(2);
const { charge, oublie } = await import(`${racine}/tools/check-ville.mjs`);
const src = (p) => JSON.stringify(`${racine}/src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as NPC from ${src('npc/index.ts')};` }); oublie(file);
const { JEU, NPC, MONDE: W } = V, map = W.getMap(), S = JEU.createNewGame(+graine), sim = JEU.createSim(S), evs = createHash('sha1');
const pas = () => { const t = performance.now(), e = sim.update(0.05 + 1e-9), d = performance.now() - t; evs.update(JSON.stringify(e)); return d; };
if (mode === 'chaud') { const w = JEU.createWarmUp?.(); if (w) while (!w()); }
const planque = []; for (let i = 0; i < sec * 20; i++) planque.push(pas());
let s; if (prof) { s = new Session(); s.connect(); await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval', { interval: 100 }); await s.post('Profiler.start'); }
sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
const l = []; for (let i = 0; i < (prof ? 2 : 1200); i++) l.push(pas());
if (prof) { const { profile } = await s.post('Profiler.stop'), self = {}, tot = {}, dt = profile.timeDeltas, by = new Map(profile.nodes.map((n) => [n.id, n])), par = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) par.set(c, n.id); profile.samples.forEach((id, i) => { const n = by.get(id); self[n.callFrame.functionName] = (self[n.callFrame.functionName] ?? 0) + dt[i]; const vu = new Set(); for (let k = id; k; k = par.get(k)) { const f = by.get(k).callFrame.functionName; if (!vu.has(f)) { vu.add(f); tot[f] = (tot[f] ?? 0) + dt[i]; } } }); const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 28).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`).join(', '); console.log('total :', top(tot)); console.log('propre :', top(self)); }
const tri = [...l.slice(1)].sort((a, b) => a - b);
console.log(`${mode} ${sec}s g${graine} : 1er pas ${l[0].toFixed(1)} ms, 2-5e ${l.slice(1, 5).map((x) => x.toFixed(1)).join(' ')}, médiane ${tri[tri.length >> 1].toFixed(2)}, 99 % ${tri[Math.floor(tri.length * 0.99)].toFixed(2)}, pire ${tri.at(-1).toFixed(1)} | planque pire ${planque.length ? Math.max(...planque).toFixed(1) : '-'} médiane ${planque.length ? [...planque].sort((a, b) => a - b)[planque.length >> 1].toFixed(2) : '-'} | empreinte ${createHash('sha1').update(JSON.stringify(S)).digest('hex').slice(0, 10)} ${evs.digest('hex').slice(0, 10)}`);
process.exit(0);
