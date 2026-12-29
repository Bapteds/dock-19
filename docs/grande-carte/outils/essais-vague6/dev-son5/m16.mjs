import { open } from './serve.mjs';
const { page, close } = await open(5403);
try { console.log((await page.evaluate(async () => {
  const out = [], V = (await import('/src/data/index.ts')).VENUES;
  const NEW = /porte_wagon|porte_coffre|ouvre_|vente_|cadeau_|merci_|salut_|fouille/;
  const M = (r, a, b) => { const m = lib.measure(coupe(r, a, b), r.fs); return `Kmax ${m.Kmax} K ${m.K} crete ${m.crete} sat ${m.sat}`; };
  const at = (t, x) => Math.abs(x - t) < 0.0081;
  const map0 = ville().map; out.push('coups deja sur la carte : ' + JSON.stringify(map0.sites.map((s) => [s.id, s.towerId])));
  const halle = 'terrasses_grande_galerie', bank = Object.keys(V).find((k) => V[k].kind === 'banque' && map0.towers.some((t) => t.id === k)); out.push('tours : halle ' + map0.towers.some((t) => t.id === halle) + ', banque ' + bank);
  // site injecte seulement pendant le calcul du son
  const inject = (d, site) => { if (!site || map0.sites.some((s) => s.id === site.id)) return; const u = d.update.bind(d); d.update = (f, ...a) => { f.map.sites.push(site); try { return u(f, ...a); } finally { f.map.sites.splice(f.map.sites.indexOf(site), 1); } }; };
  const only = (d, on) => { d.engine.ambience.disconnect(); if (on) { const p = d.engine.play.bind(d.engine); d.engine.play = (i, q) => { if (on.test(i)) p(i, q); }; } };
  const scene = async (name, { hour = 21, venue, site, kind, ev, dist = 1.5, secs = 7, a = 2, b = 6, on = NEW, city }) => {
    const g = ville(); g.heure(hour); g.me.weapon.id = 'poings';
    if (venue) { const t = g.map.towers.find((t) => t.id === venue); g.pose(g.me, t.door); g.sim.dispatch({ type: 'take_floor', towerId: venue, floor: 0, by: 'porte' }); g.sim.update(0.05); }
    else g.pose(g.me, Q.rectCenter(g.map.streets[g.map.hideout.streetId].playerSpawn));
    const p = { ...g.me.pos };
    const r = await joue(g, secs, (t, g) => { if (!at(t, a) || !(kind || ev)) return []; const pos = { ...p, x: p.x + dist };
      if (ev) return [{ ...ev, unitId: g.me.id, pos }];
      const cell = { cx: Math.floor(pos.x), cz: Math.floor(pos.z), ...(pos.level !== undefined ? { level: pos.level } : {}) };
      g.state.mission.containers.push({ id: 80001, kind, cell, unitId: null, opened: true, openTime: 60, progress: 1 });
      return [{ type: 'container_opened', unitId: g.me.id, containerId: 80001, loot: { money: 0, materials: 0, items: [] }, pos }]; },
      { seul: (d) => { inject(d, site); if (!city) only(d, on); } });
    const l = r.log.filter(([, i]) => NEW.test(i)).map((x) => x.join(' ')); out.push(`${name} : ${M(r, a, b)} | lieu ${r.d.engine.place}, gens ${g.state.mission.units.filter((u) => u.faction === 'civil').length} | ${l.join(', ')}`); };
  const S = (id, towerId, k) => ({ id, buildingId: towerId ?? 'x', streetId: map0.hideout.streetId, towerId, interior: { cx: 0, cz: 0, w: 1, h: 1 }, doors: [], spots: [{ cell: { cx: 0, cz: 0 }, kind: k }], guards: [] });
  for (const d of [1.5, 25]) await scene(`wagon a ${d} m`, { kind: 'wagon', dist: d, b: 4 });
  await scene('coffre de rue (rappel)', { kind: 'coffre_fort', b: 4 });
  await scene('salle des coffres', { venue: bank, kind: 'coffre_fort', site: S('coffre_banque', bank, 'casier_banque') });
  await scene('coffre, sans le coup sur la carte', { venue: bank, kind: 'coffre_fort' });
  await scene('casier', { venue: bank, kind: 'casier_banque', b: 4 });
  await scene('lot', { venue: halle, kind: 'lot_encheres', b: 4 });
  for (const known of [false, true]) await scene('cadeau ' + (known ? 'reconnu' : 'offert'), { ev: { type: 'gift_given', good: 'montre', known }, hour: 14, b: 5 });
  await scene('bonjour chaud (rappel)', { ev: { type: 'greeted', warm: true }, hour: 14, b: 4 });
  await scene('salle des ventes, 40 s, tout', { venue: halle, hour: 18, site: S('vente_encheres', halle, 'lot_encheres'), secs: 40, a: 3, b: 40, city: true });
  await scene('halle sans le coup, 20 s, tout', { venue: halle, hour: 18, secs: 20, a: 3, b: 20, city: true });
  return out; })).join('\n')); } finally { await close(); }
