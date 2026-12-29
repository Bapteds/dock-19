import { open } from './serve.mjs';
const { page, close } = await open(5391);
try { console.log((await page.evaluate(async () => {
  const { SOUNDS, LOOPS } = await import('/src/audio/sounds.ts'), T = await import('/src/audio/tower-sounds.ts'), { Sketch } = await import('/src/audio/dsp.ts'), out = [];
  for (const id of Object.keys(T.TOWER_SOUNDS)) { const d = SOUNDS[id], s = new Sketch(d.seconds, d.rate); d.draw(s); const x = s.finish(0.9).data, m = lib.measure([x.map((v) => v * d.gain)], d.rate); out.push(`${id.padEnd(20)} ${d.seconds} s utile ${m.duree} | crete ${m.crete} Kmax ${m.Kmax} | NaN ${x.some(Number.isNaN)} fin ${Math.max(...x.slice(-60).map(Math.abs)).toFixed(4)}`); }
  for (const id of Object.keys(T.TOWER_LOOPS)) { const x = LOOPS[id].draw(), n = x.length, m = lib.measure([x], LOOPS[id].rate); let sm = 0; for (let i = 1; i < n; i++) sm = Math.max(sm, Math.abs(x[i] - x[i - 1])); out.push(`${id.padEnd(20)} ${(n / LOOPS[id].rate).toFixed(1)} s | crete ${m.crete} rms ${m.rms} K ${m.K} | raccord ${Math.abs(x[0] - x[n - 1]).toFixed(4)} saut max ${sm.toFixed(4)} NaN ${x.some(Number.isNaN)}`); }
  const jobs = EN.soundJobs(), late = jobs.filter((j) => T.isTower(j.id)); let a = performance.now(); for (const j of jobs.filter((j) => !T.isTower(j.id))) SY.render(j); const t0 = performance.now() - a; a = performance.now(); for (const j of late) SY.render(j);
  out.push(`calcul hors page : avant ${t0.toFixed(0)} ms, immeubles en plus ${(performance.now() - a).toFixed(0)} ms ; premier travail d'immeuble au rang ${jobs.findIndex((j) => T.isTower(j.id))} sur ${jobs.length}`);
  const A = (await import('/src/avant/director.ts')).Director, tt = (D) => { const v = []; for (let i = 0; i < 12; i++) { const c = new OfflineAudioContext(2, 48000, 48000), a = performance.now(); new D(c, bank()); v.push(performance.now() - a); } v.sort((x, y) => x - y); return v[6].toFixed(2); };
  tt(A); tt(Director); out.push(`création du graphe : avant ${tt(A)} ms, maintenant ${tt(Director)} ms, avant ${tt(A)} ms, maintenant ${tt(Director)} ms`);
  return out; })).join('\n')); } finally { await close(); }
