import { readFileSync, writeFileSync } from 'node:fs'; import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const only = process.argv[2] ?? 'tout', bavard = process.argv.includes('-v');
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), ID = 'zone_bloc_commerce_1';
const q = JSON.parse(readFileSync(`${ROOT}src/data/quartiers/zone.json`, 'utf8')), b0 = q.buildings.find((b) => b.id === ID); 
const f = new URL('zone.json', import.meta.url).pathname; writeFileSync(f, JSON.stringify(q));
const { ville: V, file } = await charge({ quartier: 'zone', brouillon: f, plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')};
 export * as NAPPE from ${src('world/sheet.ts')}; export * as NPC from ${src('npc/index.ts')}; export * as REGLES from ${src('npc/venue/rules.ts')}; export { clockOf } from ${src('city/index.ts')}; export { VENUES } from ${src('../data/index.ts')};` });
oublie(file);
const { JEU, TYPES, Q, LIEU, NAPPE, NPC, REGLES, MONDE: W } = V, map = W.getMap(), tower = map.towers.find((t) => t.id === ID);
let faux = false;
// Plan fabriqué, tant que `world/venue` n'existe pas.
if (!map.venues?.some((v) => v.id === ID)) {
  faux = true; const d = V.VENUES[ID]; (map.venues ??= []).push({ id: ID, ...d, outside: [] }); tower.venue = true; tower.floors = 0;
  const p = NAPPE.sheetLayout(tower, 0), { rect, side } = tower, r = p.interior, flip = side % 2 === 1, WW = flip ? r.d : r.w, D = flip ? r.w : r.d, front = side < 2;
  const cell = (u, v) => { const vv = front ? v : D - 1 - v; return flip ? { cx: r.cx + vv, cz: r.cz + u } : { cx: r.cx + u, cz: r.cz + vv }; };
  const zone = (u, v, w, d) => { const a = cell(u, v), z = cell(u + w - 1, v + d - 1); return { cx: Math.min(a.cx, z.cx), cz: Math.min(a.cz, z.cz), w: Math.abs(a.cx - z.cx) + 1, d: Math.abs(a.cz - z.cz) + 1 }; };
  const up = (u, v) => ({ ...NAPPE.ontoMap(tower, Q.cellCenter(cell(u, v))), level: 10 }), vers = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  delete p.hall; delete p.back; p.lift = { rect: { cx: r.cx, cz: r.cz, w: 0, d: 0 }, at: up(0, 0) }; p.stairs = { ...p.lift };
  p.flats = []; p.shut = []; p.doors = [{ cell: cell(3, 3), axis: 'x' }]; p.walls = Array.from({ length: WW }, (_, u) => u).filter((u) => u !== 3).map((u) => cell(u, 3));
  p.rooms = [{ module: 'reserve', rect: zone(0, 0, WW, 3) }, { module: 'boutique', rect: zone(0, 4, WW, D - 4) }]; p.furniture = [];
  const meuble = (u, v, w, d, cover) => p.furniture.push({ index: p.furniture.length, asset: 'comptoir', rect: zone(u, v, w, d), rot: 0, cover, loot: null });
  const spots = []; for (let k = 0; k < 4; k++) for (const u of [3, 13]) { meuble(u, 5 + k * 2, 7, 1, 'haute'); for (const du of [1, 4]) { const pos = up(u + du, 6 + k * 2); spots.push({ pos, heading: vers(pos, up(u + du, 5 + k * 2)), use: 'client' }); } }
  const counters = [6, 10, 14, 18].map((u, i) => { meuble(u + 1, D - 5, 1, 2, 'basse'); const clerk = up(u, D - 4), pos = up(u, D - 5); return { id: i ? `caisse_${i + 1}` : 'caisse', use: 'manger', pos, clerk: { pos: clerk, heading: vers(clerk, pos) } }; });
  const g = up(WW / 2 + 4 | 0, D - 2); spots.push({ pos: g, heading: vers(g, p.exit.at), use: 'vigile' }); for (const [u, v] of [[1, 5], [11, 5], [21, 5], [21, D - 3], [1, D - 3], [11, 9]]) spots.push({ pos: up(u, v), heading: 0, use: 'ronde' });
  p.venue = { counters, shops: [], spots };
}
const venue = map.venues.find((v) => v.id === ID), plan = NAPPE.sheetLayout(tower, 0);
let fautes = 0; const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
const heure = (S) => V.clockOf(S.time.now).hour, h2 = (S) => heure(S).toFixed(1);
function partie(seed, hour) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), all = [];
  const joue = (sec, chaque) => { const ev = []; for (let i = 0; i < Math.round(sec * 20); i++) { const e = sim.update(0.05 + 1e-9); ev.push(...e); all.push(...e); chaque?.(e); } return ev; };
  const envoie = (c) => { sim.dispatch(c); return joue(0.05).find((x) => x.type === 'command_rejected')?.reason ?? null; };
  envoie({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); S.phone.nextIncidentAt = Infinity;
  let n = 0; while (Math.abs(heure(S) - hour) > 0.05 && n++ < 6000) S.time.now += 1;
  const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID); moi().weapon = { id: 'poings', ammo: 0, magSize: 0, reserve: 0 };
  const pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  const entre = () => { pose(tower.door); let r = envoie({ type: 'take_floor', towerId: ID, floor: 0, by: 'porte' }); if (r) { S.homes.towers = { [ID]: { openUntil: S.time.now + 9 } }; r = envoie({ type: 'take_floor', towerId: ID, floor: 0, by: 'porte' }); } if (r) console.log('pas entré', r); };
  const sort = () => { pose(plan.exit.at); return envoie({ type: 'take_floor', towerId: ID, floor: null, by: 'porte' }); };
  const gens = (lieu) => (S.mission?.units ?? []).filter((u) => u.life === 'actif' && S.npc.minds[u.id]?.memo.lieu === lieu);
  return { S, joue, envoie, moi, pose, entre, sort, gens, all, tete: (u) => S.npc.minds[u.id] };
}
const pas = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), libre = (g, p) => LIEU.freeSpot(g.S, map, p, plan.exit.at);
const resume = (ev) => { const n = {}; for (const e of ev) { const k = e.type === 'mind_changed' ? `${e.mode}/${e.reaction}` : e.type === 'guard_reacted' ? `vigile ${e.what}` : e.type === 'call_stopped' ? `appel ${e.done ? 'abouti' : 'coupé'}` : e.type === 'venue_changed' ? `lieu ${e.change}` : e.type === 'demand_met' ? `donne ${e.money} $` : null; if (k) n[k] = (n[k] ?? 0) + 1; } return n; };
const tests = {
  journee() {
    const g = partie(3, 12), { S } = g; g.entre(); g.joue(0.2); g.pose(libre(g, plan.exit.at));
    console.log('    à', h2(S), 'h :', g.gens('employe').map((u) => `${u.name} (${g.tete(u).memo.comptoir ?? 'rayons'})`).join(', '), '|', g.gens('vigile').map((u) => u.name).join(), '|', g.gens('client').length, 'clients');
    dit(plan.venue.counters.filter((c) => c.clerk).slice(0, venue.staff).every((c) => NPC.clerkAt(S, c)), 'un employé derrière chaque comptoir'); dit(g.gens('client').length >= venue.clients * 0.7, 'des clients dès l\'entrée');
    const fige = new Map(), vus = new Set(), payes = new Set(); let figes = 0, max = 0, detail = 0, file = 0, dehors = 0, serre = 0;
    for (let t = 0; t < 420; t++) { g.joue(1); const c = g.gens('client'); max = Math.max(max, c.length); detail = Math.max(detail, S.mission.units.filter((u) => u.life === 'actif').length);
      for (const [i, u] of c.entries()) { const m = g.tete(u).memo; vus.add(u.id); if (m.paye) payes.add(u.id); if (m.but === 'comptoir') file++; if (u.pos.level !== 10) dehors++; const k = `${u.pos.x.toFixed(1)},${u.pos.z.toFixed(1)}`, o = fige.get(u.id); if (o?.k === k) { if (++o.n === 45) { figes++; if (bavard) console.log('figé', u.id, JSON.stringify(m)); } } else fige.set(u.id, { k, n: 0 }); for (const v of c.slice(i + 1)) if (pas(u.pos, v.pos) < 0.3) serre++; } }
    const calme = g.all.filter((e) => e.type === 'mind_changed').length;
    console.log(`    7 min, jusqu'à ${h2(S)} h : ${vus.size} clients, ${payes.size} ont payé, ${max} à la fois, ${detail} détaillées au plus, ${(file / 420).toFixed(1)} à la caisse en moyenne, ${serre} chevauchements, ${S.mission.units.length} unités`);
    dit(vus.size > 20 && payes.size > 10, 'la foule se renouvelle et paie'); dit(!figes && !dehors, 'personne de figé ni perdu'); dit(detail <= 24, '24 au plus'); dit(!calme && !Object.keys(S.homes.venues ?? {}).length && !g.all.some((e) => e.type === 'call_started'), 'un client calme n\'inquiète personne');
  },
  fermeture() {
    const close = venue.hours[1], g = partie(4, close - 0.9), { S } = g; g.entre(); g.joue(0.3); g.pose(libre(g, plan.exit.at)); const suivi = [];
    for (let t = 0; t < 170; t++) { g.joue(1); if (t % 10 === 0) suivi.push(`${h2(S)} h ${g.gens('client').length}+${g.gens('employe').length}+${g.gens('vigile').length}`); }
    if (bavard) { const v = g.gens('vigile')[0], m = g.moi(); console.log('    vigile', v && [v.pos, v.heading, g.tete(v)], 'moi', m.pos, 'écart', v && pas(v.pos, m.pos).toFixed(1)); }
    console.log(resume(g.all)); console.log('    clients+employés+vigiles :', suivi.join(' | ')); console.log('   ', resume(g.all));
    dit(!g.gens('client').length && !g.gens('employe').length, 'tout le monde est parti'); dit(g.gens('vigile').length === venue.guards, 'le vigile reste'); dit(g.all.some((e) => e.type === 'mind_changed' && e.mode === 'alerte'), 'resté après la fermeture : le vigile s\'en prend à lui');
  },
  braquage() {
    let paye = 0; const bilans = [];
    for (let seed = 1; seed <= 4; seed++) {
      const g = partie(seed * 5, 17), { S } = g; g.entre(); g.joue(1); const c = plan.venue.counters[0], n0 = g.gens('client').length, moi = g.moi(); g.pose(libre(g, { ...c.pos, x: c.pos.x + (c.pos.x - c.clerk.pos.x) * 1.5, z: c.pos.z + (c.pos.z - c.clerk.pos.z) * 1.5 }));
      moi.weapon = { id: 'pistolet', ammo: 8, magSize: 8, reserve: 8 }; const caissier = NPC.clerkAt(S, c); moi.heading = Math.atan2(caissier.pos.x - moi.pos.x, caissier.pos.z - moi.pos.z);
      const vise = (on) => S.player.intent && Object.assign(S.player.intent, { aiming: on, aim: { ...caissier.pos } }); vise(true); g.joue(0.5, () => vise(true));
      const r = g.envoie({ type: 'demand', target: { unitId: caissier.id }, what: 'argent' }); g.joue(5, () => vise(true)); const t5 = g.gens('client').length; vise(false); g.pose(libre(g, plan.venue.spots[10].pos)); g.joue(25, () => vise(false)); moi.weapon = { id: 'poings', ammo: 0, magSize: 0, reserve: 0 }; if (S.mission) moi.hp = moi.stats.maxHp; g.joue(30, () => vise(false));
      const ev = g.all, appels = ev.filter((e) => e.type === 'call_stopped' && e.done).length; paye += ev.some((e) => e.type === 'demand_met');
      if (bavard) for (let k = 0; k < 4; k++) { console.log('   ', seed, k * 15, 's :', g.gens('client').map((u) => { const m = g.tete(u); return `${u.id}:${m.temper}/${m.mode}/${m.reaction}/${m.memo.but}/${pas(u.pos, plan.exit.at).toFixed(0)}m/joueur ${pas(u.pos, g.moi().pos).toFixed(1)}m vise:${S.player.intent?.aiming} arme:${g.moi().weapon.id}/niv${m.memo.niveau}/refl${(m.memo.reflexion - S.time.now).toFixed(0)}/dem${JSON.stringify(m.demand)}/route${u.path.length}`; }).join(' ')); if (k < 3) g.joue(15); }
      bilans.push({ refus: r, n0, t5, fin: g.gens('client').length, appels, max: Math.max(...[appels]), banni: REGLES.isBanned(S, ID), employes: g.gens('employe').length });
      if (bavard) console.log('   ', resume(ev), S.mission ? '' : `PARTIE FINIE ${JSON.stringify(ev.filter((e) => ['mission_ended','unit_down','player_down','sortie_ended','sortie_over'].includes(e.type)).slice(0,3))}`, [...new Set(ev.map((e) => e.type))].join());
    }
    console.table(bilans); dit(paye > 0, `la caisse est donnée ${paye} fois sur 4`); dit(bilans.every((b) => b.fin <= 2), 'la foule s\'est enfuie'); dit(bilans.every((b) => b.appels === 1), 'un seul appel, pas vingt'); dit(bilans.every((b) => b.banni), 'visage découvert : banni');
  },
  banni() {
    for (const masque of [false, true]) {
      const g = partie(9, 15), { S } = g; if (masque) S.player.masked = true; else S.homes.venues = { [ID]: { bannedUntil: S.time.now + 5000 } };
      g.entre(); g.joue(0.2); const v = plan.venue.spots.find((x) => x.use === 'vigile').pos, e = plan.exit.at; g.pose(libre(g, { ...e, x: (e.x + v.x) / 2, z: (e.z + v.z) / 2 })); g.joue(25);
      console.log('   ', masque ? 'cagoule' : 'banni', resume(g.all)); const r = resume(g.all); dit(r['vigile refuse'] === 1 && r['vigile appelle'] === 1 && r['appel abouti'] === 1, `${masque ? 'cagoule' : 'banni'} : prié de sortir, puis la police`);
      const h = partie(9, 15); if (masque) h.S.player.masked = true; else h.S.homes.venues = { [ID]: { bannedUntil: h.S.time.now + 5000 } }; h.entre(); h.joue(0.2); h.pose(libre(h, { ...e, x: (e.x + v.x) / 2, z: (e.z + v.z) / 2 })); h.joue(2.5); h.sort(); h.joue(10); const k = resume(h.all); dit(k['vigile refuse'] === 1 && !k['appel abouti'], 'ressorti à temps : pas d\'appel');
    }
  },
  nuit() {
    const g = partie(6, 2), { S } = g; g.entre(); g.joue(0.3); console.log('    entré à', h2(S), 'h :', g.gens('client').length, 'client,', g.gens('employe').length, 'employé,', g.gens('vigile').length, 'vigile'); g.pose(libre(g, plan.venue.spots.find((x) => x.use === 'ronde').pos)); const chemin = new Set(); let coups = 0;
    g.joue(60, (ev) => { const v = g.gens('vigile')[0]; if (v) chemin.add(`${Math.round(v.pos.x / 3)},${Math.round(v.pos.z / 3)}`); coups += ev.filter((e) => e.type === 'melee').length; }); console.log('   ', resume(g.all), chemin.size, 'endroits,', coups, 'coups'); dit(chemin.size > 4 && !g.gens('client').length && !g.gens('employe').length, 'la nuit, il ne reste qu\'un vigile en ronde'); dit(g.all.some((e) => e.type === 'mind_changed' && e.mode === 'alerte'), 'il le trouve');
  },
  memoire() {
    const g = partie(12, 12), { S } = g; for (let i = 0; i < 6; i++) { g.entre(); g.joue(3); g.sort(); g.joue(2); } const reste = Object.keys(S.npc.memo).filter((k) => k.startsWith('ve_')), tetes = Object.values(S.npc.minds).filter((m) => m.memo.lieu).length;
    dit(!reste.length && !tetes, `six visites : rien ne reste (${reste.join()} ${tetes} têtes, ${S.mission.units.length} unités)`);
    g.entre(); g.joue(5); const S2 = JSON.parse(JSON.stringify(S)), sim = JEU.createSim(S2); let ok = true; try { for (let i = 0; i < 200; i++) sim.update(0.05); } catch (e) { ok = String(e); } dit(ok === true, `partie relue au milieu des clients ${ok === true ? '' : ok}`);
    const l = []; for (let i = 0; i < 800; i++) { const t = performance.now(); g.joue(0.05); l.push(performance.now() - t); } l.sort((a, b) => a - b); console.log(`    un pas avec ${g.gens('client').length} clients : médiane ${l[400].toFixed(2)} ms, 95 % ${l[760].toFixed(2)} ms`);
    const a = partie(21, 13), b = partie(21, 13); for (const x of [a, b]) { x.entre(); x.joue(20); } dit(JSON.stringify(a.S.mission.units.map((u) => [u.id, u.pos])) === JSON.stringify(b.S.mission.units.map((u) => [u.id, u.pos])), 'deux fois la même partie : la même foule');
  },
};

if (only === 'debug') {
  { const g = partie(6, 2), { S } = g; g.entre(); g.pose(libre(g, plan.venue.spots[0].pos)); for (let t = 0; t < 60; t++) { g.joue(1); const v = g.gens('vigile')[0], m = g.moi(), d = pas(v.pos, m.pos), cap = Math.atan2(m.pos.x - v.pos.x, m.pos.z - v.pos.z); let a = Math.abs(((cap - v.heading) % 6.283 + 9.425) % 6.283 - 3.1416); if (d < 14) console.log(t, 'écart', d.toFixed(1), 'angle', a.toFixed(1), 'vu', LIEU.lineOfSight(S, map, v.pos, m.pos), 'soupçon', g.tete(v).suspicion.toFixed(2), g.tete(v).mode, 'fermé', S.npc.memo.ve_fermeA, S.time.now); } }
  { const g = partie(9, 15), { S } = g; S.player.masked = true; g.entre(); g.joue(0.2); const v = plan.venue.spots.find((x) => x.use === 'vigile').pos, e = plan.exit.at; g.pose(libre(g, { ...e, x: (e.x + v.x) / 2, z: (e.z + v.z) / 2 })); for (let t = 0; t < 30; t++) for (const x of g.joue(1)) if (/call|guard|mind|melee|hit|down/.test(x.type)) console.log(t, x.type, x.unitId, S.npc.minds[x.unitId]?.memo.lieu, x.mode ?? '', x.reaction ?? x.what ?? '', x.cause ?? '', x.done ?? ''); console.log(S.mission?.units.filter((u) => u.manId).map((u) => [u.hp, u.life])); }
  { const g = partie(10, 17), { S } = g; g.entre(); g.joue(1); const c = plan.venue.counters[0]; g.pose(libre(g, { ...c.pos, x: c.pos.x + 3 })); g.moi().weapon = { id: 'pistolet', ammo: 8, magSize: 8, reserve: 8 }; for (let t = 0; t < 90; t++) { g.joue(1); if (t === 30) g.pose(libre(g, plan.venue.spots[10].pos)); if (t % 10 === 9) console.log(t, 'pv', g.moi()?.hp.toFixed(0), g.gens('client').map((u) => `${g.tete(u).temper}:${g.tete(u).mode}/${g.tete(u).reaction}/${pas(u.pos, g.moi().pos).toFixed(0)}m`).join(' '), '|', g.gens('employe').map((u) => g.tete(u).reaction).join(), '|', g.gens('vigile').map((u) => `${g.tete(u).mode}/${g.tete(u).reaction}`).join()); } }
  process.exit(0);
}
console.log(faux ? 'plan fabriqué pour l\'essai' : 'plan du jeu', `: ${plan.venue.counters.length} comptoirs, ${plan.venue.spots.length} places`);
for (const [n, t] of Object.entries(tests)) if (only === 'tout' || only === n) { console.log(`== ${n}`); const t0 = performance.now(); t(); console.log(`    ${((performance.now() - t0) / 1000).toFixed(1)} s`); }
console.log(fautes ? `${fautes} FAUTES` : 'TOUT PASSE'); process.exit(0);
