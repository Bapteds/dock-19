import { open } from './serve.mjs';
const { page, close } = await open(5397);
try { console.log((await page.evaluate(async () => {
  const CE = await import('/src/audio/car-engine.ts'), SP = await import('/src/audio/space.ts'), DA = await import('/src/data/index.ts'), out = [];
  const cent = (x, fs) => { const b = lib.bands(x, fs); let a = 0, s = 0; for (const [f, v] of b) { const e = 10 ** (v / 10); a += Math.log2(f) * e; s += e; } return Math.round(2 ** (a / s)); };
  // Lieux
  const mk = async (name, id, hour, dist, tick, secs = 14, opt = {}) => { const g = ville(), old = { ...g.tower }; g.heure(hour);
    const b = g.map.buildings.find((x) => x.id === id), c = b && Q.rectCenter(b.rect); if (!c) { out.push(name + ' : batiment absent'); return; }
    if (opt.dedans) { Object.assign(g.tower, { id, venue: true, center: g.tower.center }); (g.state.homes.towers ??= {})[id] = { brokenUntil: g.state.time.now + 9999 }; g.pose(g.me, g.tower.door); g.sim.dispatch({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); g.sim.update(0.05); }
    const at = opt.dedans ? { ...g.me.pos } : { x: c.x + dist, z: c.z }; 
    const r = await joue(g, secs, (t, g, d) => { g.pose(g.me, at); return tick?.(t, g, d) ?? []; }, { seul: (d) => { if (opt.seul) { d.engine.ambience.disconnect(); if (d.tower.bed) d.tower.bed.set = () => {}; } } });
    if (opt.dedans) { Object.assign(g.tower, old); g.tower.venue = false; } const s = coupe(r, opt.de ?? 5, opt.a ?? secs), m = lib.measure(s, r.fs); out.push(`${name} : K ${m.K} Kmax ${m.Kmax} crete ${m.crete} sat ${m.sat} centre ${cent(s[0], r.fs)} Hz | setting ${r.d.engine.place} etage ${g.state.homes.sheet?.floor ?? '-'} | ` + [...new Set(r.log.filter(([, i]) => /caisse|rideau|treuil|conteneur|grinc|recul|sirene_port|annonce|billets|vitr/.test(i)).map((x) => x.join(' ')))].slice(0, 9).join(', ')); return r; };
  const L = 'corniche_club_lagon', G = 'terrasses_grande_galerie', PO = 'fonderies_capitainerie';
  const feed = (n, mode, evs = []) => { let k = 0; return (t, g, d) => { if (!d.faux) { d.faux = true; const up = d.update.bind(d); d.update = (f, ...a) => { const { units } = f.state.mission, minds = f.state.npc.minds, late = d.engine.ctx.currentTime > 9; for (let i = 0; i < n; i++) { units.push({ ...g.me, id: 80001 + i, faction: 'civil', manId: null }); minds[80001 + i] = { mode: mode && late ? mode : 'calme' }; } try { up(f, ...a); } finally { units.length -= n; for (let i = 0; i < n; i++) delete minds[80001 + i]; } }; } k++; return evs.filter(([a]) => Math.round(a / 0.016) === k).map(([, e]) => e); }; };
  const O = { seul: true, dedans: true }, at = { venueId: G };
  await mk('Galerie vide', G, 15, 0, null, 14, O);
  for (const [n, a] of [['Galerie 16 clients, calme', { de: 5, a: 9 }], ['  puis panique', { de: 11, a: 14 }]]) await mk(n, G, 15, 0, feed(16, 'panique'), 14, { ...O, ...a });
  await mk('PRIMO 12 clients', 'zone_bloc_commerce_1', 15, 0, feed(12), 14, O);
  await mk('Restaurant 9 clients', 'vieille_bloc_ville_19', 13, 0, feed(9), 14, O);
  await mk('Galerie fermee 22 h', G, 22, 0, null, 14, O);
  const EV = [[2, { type: 'venue_used', ...at, counterId: 'cafe', use: 'manger', money: 6 }], [4, { type: 'venue_changed', ...at, change: 'ferme_bientot' }], [8, { type: 'venue_changed', ...at, change: 'ferme' }], [11, { type: 'venue_changed', ...at, change: 'ouvre' }]];
  for (const [n, de, a] of [['paie', 2, 3.4], ['annonce', 4, 6], ['rideau baisse', 8, 10], ['rideau leve', 11, 13]]) await mk('Evenement ' + n, G, 15, 0, (() => { const f = feed(16, null, EV); return (t, g, d) => f(t, g, d).map((e) => ({ ...e, pos: { ...g.me.pos } })); })(), 14, { ...O, de, a });
  await mk('Port 15 h a 25 m (sirene)', PO, 15, 25, (t) => Math.round(t / 0.016) === 320 ? [{ type: 'venue_changed', venueId: PO, change: 'ouvre' }] : [], 9);
  await mk('Port 15 h a 25 m', PO, 15, 25, null, 40);
  const NEW = ['caisse_bip', 'caisse_paie', 'rideau_baisse', 'rideau_leve', 'annonce_lieu', 'porte_vitree', 'sirene_port', 'treuil'], job = (id, kind) => ({ kind, id, variant: 0 });
  let t0 = performance.now(); for (const i of NEW) { const x = SY.render(job(i, 'son')); void x; } const a = performance.now() - t0; t0 = performance.now(); for (const i of ['lagon', 'fontaine', 'moteur_feutre', 'moteur_rond', 'moteur_gros', 'moteur_course']) SY.render(job(i, 'boucle'));
  out.push(`calcul : sons ${Math.round(a)} ms, boucles ${Math.round(performance.now() - t0)} ms, dans le worker`);
  return out; })).join('\n')); } finally { await close(); }
