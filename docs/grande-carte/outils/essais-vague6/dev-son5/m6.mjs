import { open } from './serve.mjs';
const { page, close } = await open(5397);
try { console.log((await page.evaluate(async () => {
  const CE = await import('/src/audio/car-engine.ts'), SP = await import('/src/audio/space.ts'), DA = await import('/src/data/index.ts'), out = [];
  const cent = (x, fs) => { const b = lib.bands(x, fs); let a = 0, s = 0; for (const [f, v] of b) { const e = 10 ** (v / 10); a += Math.log2(f) * e; s += e; } return Math.round(2 ** (a / s)); };
  for (const m of ['voiture_a', 'voiture_luxe', 'voiture_sport', 'voiture_tout_terrain', 'voiture_luxe_berline', 'voiture_luxe_cabriolet', 'voiture_luxe_4x4', 'voiture_luxe_course']) {
    const fs = 48000, step = 768, secs = 16, ctx = new OfflineAudioContext(2, secs * fs, fs), e = new EN.Engine(ctx, bank()), sp = new SP.Space(), voice = new CE.EngineVoice(e), spec = DA.VEHICLES[m];
    e.mix({ master: 1, sfx: 1, music: 0 }, { gain: 1, cutoff: 20000 }, { gain: 0, cutoff: 20000 }); sp.update({ x: 0, z: 0 });
    const v = { id: 1, model: m, pos: { x: 0, z: 0 }, speed: 0, heading: 0, hp: spec.hp, mode: 'conduit', goal: null, input: { throttle: 0 }, hold: 0, braking: false }; let gears = [], g0 = 0, k = 0;
    voice.take(v, 0); const n = secs * fs / step;
    const one = () => { const t = k * step / fs; v.input.throttle = t > 4 && t < 13 ? 1 : 0; const a = t > 4 && t < 13 ? spec.acceleration * (1 - v.speed / spec.maxSpeed) * 1.4 : -4; v.speed = Math.max(0, Math.min(spec.maxSpeed, v.speed + a * step / fs)); voice.follow(v, step / fs, sp, v); voice.loop.set(voice.level, voice.pan, voice.cutoff, voice.rate); if (voice.gear !== g0) { gears.push(t.toFixed(1)); g0 = voice.gear; } };
    one(); const plan = () => { k++; if (k >= n) return; ctx.suspend(k * step / fs).then(() => { one(); plan(); ctx.resume(); }); }; plan();
    const b = await ctx.startRendering(), r = { data: [b.getChannelData(0), b.getChannelData(1)], fs }, M = (a, z) => lib.measure(coupe(r, a, z), fs), C = (a, z) => cent(coupe(r, a, z)[0], fs);
    out.push(`${m.padEnd(24)} ralenti K ${M(1, 4).K} centre ${C(1, 4)} Hz | plein gaz 4-7 s K ${M(4.2, 7).K} centre ${C(4.2, 7)} | a fond K ${M(10, 13).K} centre ${C(10, 13)} crete ${M(4, 13).crete} | rapports ${gears.slice(0, 7)}`);
  }
  { const g = ville(); out.push('immeubles ' + g.map.towers.length + ' : ' + g.map.towers.map((t) => t.id + (t.venue ? '*' : '')).join(' ').slice(0, 600), 'lieux ' + (g.map.venues?.length ?? 'aucun')); }
  // Lieux
  const mk = async (name, id, hour, dist, tick, secs = 14, opt = {}) => { const g = ville(); g.heure(hour);
    const b = g.map.buildings.find((x) => x.id === id), c = b && Q.rectCenter(b.rect); if (!c) { out.push(name + ' : batiment absent'); return; }
    if (opt.dedans) { Object.assign(g.tower, { id, venue: true, center: g.tower.center }); (g.state.homes.towers ??= {})[id] = { brokenUntil: g.state.time.now + 9999 }; g.pose(g.me, g.tower.door); g.sim.dispatch({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); g.sim.update(0.05); }
    const at = opt.dedans ? { ...g.me.pos } : { x: c.x + dist, z: c.z }; 
    const r = await joue(g, secs, (t, g, d) => { g.pose(g.me, at); return tick?.(t, g, d) ?? []; }, { seul: (d) => { if (opt.seul) { d.engine.ambience.disconnect(); if (d.tower.bed) d.tower.bed.set = () => {}; } } });
    const s = coupe(r, 5, secs), m = lib.measure(s, r.fs); out.push(`${name} : K ${m.K} Kmax ${m.Kmax} crete ${m.crete} sat ${m.sat} centre ${cent(s[0], r.fs)} Hz | setting ${r.d.engine.place} etage ${g.state.homes.sheet?.floor ?? '-'} | ` + [...new Set(r.log.filter(([, i]) => /caisse|rideau|treuil|conteneur|grinc|recul|sirene_port|annonce|billets|vitr/.test(i)).map((x) => x.join(' ')))].slice(0, 9).join(', ')); return r; };
  const L = 'corniche_club_lagon', K9 = 1, G = 'terrasses_grande_galerie', PO = 'fonderies_capitainerie';
  for (const s of [true, false]) { const n = s ? ' (seul)' : ' (avec la ville)';
    for (const d of [12, 30, 60, 90]) await mk('LAGON dehors a ' + d + ' m, 23 h' + n, L, 23, d, null, 12, { seul: s });
    await mk('LAGON dedans' + n, L, 23, 0, null, 14, { seul: s, dedans: true }); }
  await mk('LAGON dehors a 12 m, 15 h (seul)', L, 15, 12, null, 12, { seul: true });
  await mk('Galerie dehors a 30 m, 15 h (seul)', G, 15, 30, null, 12, { seul: true });
  await mk('Galerie dedans vide, 15 h (seul)', G, 15, 0, null, 14, { seul: true, dedans: true });
  const people = (mode) => (t, g) => { if (g.state.mission.units.some((u) => u.memo?.faux)) return []; for (let i = 0; i < 16; i++) { const u = { ...structuredClone(g.me), id: 800000 + i, faction: 'civil', manId: null, memo: { faux: true } }; g.state.mission.units.push(u); } return []; };
  await mk('Galerie dedans 16 clients, 15 h (seul)', G, 15, 0, (t, g) => { people()(t, g); return []; }, 14, { seul: true, dedans: true });
  await mk('Galerie dedans 22 h (seul)', G, 22, 0, null, 14, { seul: true, dedans: true });
  await mk('Galerie evenements', G, 15, 0, (t, g) => { const k = Math.round(t / 0.016), at = { venueId: G }; return k === 120 ? [{ type: 'venue_used', ...at, counterId: 'cafe', use: 'manger', pos: g.me.pos, money: 6 }] : k === 220 ? [{ type: 'venue_changed', ...at, change: 'ferme_bientot' }] : k === 420 ? [{ type: 'venue_changed', ...at, change: 'ferme' }] : k === 600 ? [{ type: 'venue_changed', ...at, change: 'ouvre' }] : []; }, 14, { dedans: true });
  await mk('Port 15 h a 25 m', PO, 15, 25, (t) => Math.round(t / 0.016) === 100 ? [{ type: 'venue_changed', venueId: PO, change: 'ouvre' }] : [], 40);
  await mk('Port 1 h a 25 m', PO, 1, 25, null, 40);
  const NEW = ['caisse_bip', 'caisse_paie', 'rideau_baisse', 'rideau_leve', 'annonce_lieu', 'porte_vitree', 'sirene_port', 'treuil'], job = (id, kind) => ({ kind, id, variant: 0 });
  let t0 = performance.now(); for (const i of NEW) { const x = SY.render(job(i, 'son')); void x; } const a = performance.now() - t0; t0 = performance.now(); for (const i of ['lagon', 'fontaine', 'moteur_feutre', 'moteur_rond', 'moteur_gros', 'moteur_course']) SY.render(job(i, 'boucle'));
  out.push(`calcul : sons ${Math.round(a)} ms, boucles ${Math.round(performance.now() - t0)} ms, dans le worker`);
  return out; })).join('\n')); } finally { await close(); }
