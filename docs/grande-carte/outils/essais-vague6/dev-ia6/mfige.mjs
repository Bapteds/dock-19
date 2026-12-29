/**
 * Taux de réussite des 9 rues à prendre, en ville, sans écran.
 *   node docs/grande-carte/outils/prises.mjs [--projet <dossier>] [--essais 400] [--rues rue_gare,quai_brumes] [--fils 8] [--sortie r.json] [--decalage 0]
 * Une équipe adaptée à la rue part du même endroit à chaque version de la carte, entre dans la zone, s'y met à l'abri et tire. Mêmes graines
 * avant et après : l'écart vient du terrain. 400 essais : marge de 5 points. `nextId` est décalé de 0 à 3, car l'IA pense un pas sur quatre selon le numéro.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

/** Équipe : nombre, niveau partout, armes à tour de rôle, protection. Départ : même point par rapport à la zone à prendre, qui se déplace d'un bloc avec ses bâtiments. */
export const CAS = {
  corniche_prise_voiles: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'pistolet', 'fusil_pompe'], gilet: true, depart: [482, -72] },
  corniche_prise_palmes: { n: 6, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [354, -97] },
  cedres_prise_manoir: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, depart: [-266, -452] },
  cedres_prise_avenue: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, depart: [-129, -430] },
  corniche_prise_mouettes: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [319, 72] },
  cedres_prise_ifs: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, depart: [-91, -473] },
  terrasses_prise_stade: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [62, -145] },
  terrasses_prise_genets: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [214, -72] },
  terrasses_prise_cytises: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [232, -195] },
  rue_acacias: { n: 3, niveau: 5, armes: ['pistolet', 'pistolet', 'batte'], depart: [31, -2] },
  rue_moulin: { n: 4, niveau: 6, armes: ['pistolet', 'pistolet', 'pm', 'fusil_pompe'], depart: [38, 36] },
  rue_gare: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [34, 72] },
  quai_brumes: { n: 5, niveau: 7, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [104, 164] },
  rue_docks: { n: 6, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [114, 132] },
  rue_conteneurs: { n: 6, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [34, 130] },
  boulevard_lumiere: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [116, 8] },
  place_marche: { n: 6, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [139, 95] },
  rue_casino: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'pistolet', 'fusil_pompe'], gilet: true, depart: [180, 49] },
};

function suivi(S, st, map, rue, T, zone, mid) {
  const m = st.mission; if (!m) return; const { Q } = S, now = st.time.now, d = Q.distance;
  const r = m.sortie.fronts[rue].reinforcements;
  if (m.kind === 'prise' && r.nextAt !== null && T.alerte === undefined) T.alerte = now + (r.nextAt - m.elapsed) - 10;
  const id = m.memo.auto_id;
  if (typeof id === 'number' && T.id !== id) { T.id = id; T.appel = now; T.n = m.units.filter((u) => u.ai?.memo.auto === id).length; (T.voitures ??= []).push(id); const v0 = st.traffic.vehicles.find((v) => v.id === id); T.vue = m.units.some((u) => u.faction === 'equipe' && Q.isActive(u) && d(u.pos, v0.pos) < 26 && S.W.lineOfSight(st, map, u.pos, v0.pos)); T.loinDep = d(v0.pos, mid); T.men = m.units.filter((u) => u.ai?.memo.auto === id).map((u) => u.id); 
    if (S.casse && S.casse !== 'fin') T.casse = now + 6; }
  if (T.id === undefined) return;
  const v = st.traffic.vehicles.find((o) => o.id === T.id), men = m.units.filter((u) => T.men.includes(u.id));
  if (T.casse && now >= T.casse && v) { T.casse = 0; if (S.casse === 'brule') { v.hp = 0; v.burnLeft = 3; } if (S.casse === 'conducteur') { const c = m.units.find((u) => u.id === v.seats[0]); if (c) { c.life = 'mort'; c.hp = 0; } } if (S.casse === 'bloque') { T.fige = 1; } }
  if (T.fige && v && T.gare === undefined && v.mode === 'circule') { v.speed = 0; if (v.lane) { T.at ??= v.lane.at; T.ln ??= v.lane.id; if (T.ln === v.lane.id) v.lane.at = T.at; } }
  if (T.gare === undefined && men.some((u) => u.ai.memo.renfort === 'forme')) { T.gare = now; T.dgare = v ? d(v.pos, mid) : -1; T.vivants = men.filter(Q.isActive).length; T.deq = v ? Math.min(...m.units.filter((u) => u.faction === 'equipe' && Q.isActive(u)).map((u) => d(u.pos, v.pos))) : -1; }
  if (T.gare !== undefined && T.assaut === undefined && typeof m.memo.auto_pret === 'number' && !T.abri) { const e = m.units.filter((u) => u.faction === 'equipe' && Q.isActive(u)); T.abri = men.filter((u) => Q.isActive(u)).map((u) => { const v = e.filter((o) => S.W.lineOfSight(st, map, u.pos, o.pos)); return v.length ? v.filter((o) => S.W.coverAgainst(st, map, u.pos, o.pos) !== 'aucune').length / v.length : 1; }); }
  if (T.gare !== undefined && T.dehors === undefined && men.every((u) => u.vehicleId === null || !Q.isActive(u))) T.dehors = now;
  if (T.gare !== undefined && T.assaut === undefined && !men.some((u) => u.ai.memo.renfort !== undefined && Q.isActive(u))) { T.assaut = now; T.pres = men.filter((u) => Q.isActive(u) && v && d(u.pos, v.pos) < 7).length; T.debout = men.filter(Q.isActive).length; T.couvert = v ? v.mode : null; }
  if (men.some((u) => Q.isActive(u) && u.vehicleId !== null)) T.assis = now;
  if (T.gare !== undefined && m.kind === 'prise' && st.time.tick % 20 === 0) for (const u of men) { if (!Q.isActive(u) || u.vehicleId !== null) continue; const eq = m.units.filter((o) => o.faction === 'equipe' && Q.isActive(o)); if (!eq.length) continue;
    ((T.pas ??= {})[u.id] ??= []).push([+(now - T.gare).toFixed(0), u.ai.mode, Math.round(Math.min(...eq.map((o) => d(o.pos, u.pos)))), +u.pos.x.toFixed(1), +u.pos.z.toFixed(1), u.order?.type ?? '-', u.ai.memo.renfort ?? '', u.ai.memo.rentre ? 'rentre' : '', Math.round(d(u.pos, mid))]); }
}
function bilan(T, st) { return T; }
function essai(S, rue, graine) {
  const { Q, W, C } = S, cas = CAS[rue], d = Q.distance;
  let T = {}; const st = S.createNewGame(graine * 7919 + 13);
  st.nextId += graine % 4;
  st.time.now = 600;
  const ctx = S.createContext(st, 0);
  for (const u of ['prise_rue', rue]) if (!st.unlocks.includes(u)) st.unlocks.push(u);
  while (st.men.length < cas.n) st.men.push({ ...structuredClone(st.men[0]), id: st.nextId++ });
  st.men.length = cas.n;
  st.men.forEach((m, i) => {
    for (const s of Object.values(m.skills)) s.level = cas.niveau;
    m.traits = [...st.men[0].traits];
    m.injury = null;
    for (const [slot, base] of [['arme', cas.armes[i % cas.armes.length]], ['protection', cas.gilet ? 'gilet' : null]]) {
      m.equipment[slot] = null;
      if (!base) continue;
      const it = S.createItem(ctx, base, 'commun');
      S.addItem(ctx, it);
      m.equipment[slot] = it.id;
    }
  });
  const sim = S.createSim(st), { map } = sim;
  const step = () => { const ev = sim.update(0.05 + 1e-9), us = st.mission?.units ?? []; for (const e of ev ?? []) { const F = T.faits ??= []; const u = us.find((o) => o.id === e.unitId), dr = us.find((o) => o.id === e.driverId), nous = (T.voitures ?? []).includes(e.vehicleId); const mm = st.mission; if (mm?.kind === 'prise' && T.combatA === undefined && us.some((u) => u.faction === 'gang' && u.ai?.streetId === mm.streetId && u.ai.mode === 'combat' && u.life === 'actif')) T.combatA = st.time.now; if (e.type === 'reinforcements_called') { T.app ??= []; T.app.push([+(st.time.now - (T.combatA ?? st.time.now)).toFixed(1), u?.vehicleId != null ? 'VOITURE ' + u.gang + (st.traffic.vehicles.some((v) => v.id === u.vehicleId) ? '' : ' ??') : 'a pied', mm?.sortie?.fronts?.[mm.streetId]?.reinforcements.left]); } if (e.type === 'unit_run_over' && nous) F.push(['renverse', u?.faction, dr?.faction ?? null]); if (e.type === 'vehicle_boarded') F.push(['monte', u?.faction, nous ? 'marquis' : 'autre', e.stolen ? 'VOL' : 'ok']); if (e.type === 'unit_run_over' && !nous && dr?.faction === 'gang') F.push(['renverse_autre', u?.faction]); } return ev; };
  sim.dispatch({ type: 'start_mission', kind: 'sortie', streetId: map.hideout.streetId, manIds: st.men.map((m) => m.id) });
  step();
  if (!st.mission) throw new Error('sortie refusée');
  const zone = map.streets[rue].captureZone, mid = Q.rectCenter(zone), entries = map.streets[rue].reinforcementSpawns;
  const team = () => st.mission.units.filter((u) => u.faction === 'equipe');
  const [x, z] = cas.depart;
  team().forEach((u, i) => {
    const p = S.freeSpot(st, map, { x: x + (i % 3) * 1.2, z: z + Math.floor(i / 3) * 1.2 }, mid);
    u.pos = { ...p }; u.prevPos = { ...p };
  });
  const inZone = (p) => p.x > zone.cx + 0.3 && p.z > zone.cz + 0.3 && p.x < zone.cx + zone.w - 0.3 && p.z < zone.cz + zone.d - 0.3;
  const memo = new Map();
  const give = (u, order) => sim.dispatch({ type: 'order', unitIds: [u.id], order });
  let t0 = null; T = { cris: 0, arrive: 0, partis: 0, loin: 0, mur: 0, trace: [] }; let rec = null;
  for (let i = 0; i < 20 * 300; i++) {
    const m = st.mission;
    if (i % 6 === 0) {
      const foes = m.units.filter((u) => u.faction === 'gang' && Q.isActive(u) && u.visible && u.ai?.mode !== 'fuite');
      const taken = new Set();
      const men = team().filter(Q.isActive);
      const near = men.some((u) => d(u.pos, mid) < 20);
      for (const u of men) {
        const own = memo.get(u.id) ?? { coverAt: -9, goal: null };
        memo.set(u.id, own);
        const see = foes.filter((f) => d(f.pos, u.pos) < 26).sort((a, b) => d(a.pos, u.pos) - d(b.pos, u.pos));
        const now = st.time.now;
        // En route vers son abri : il y va, quatre secondes au plus.
        if (own.goal && d(own.goal, u.pos) > 0.5 && now - own.coverAt < 4) { taken.add(`${Math.floor(own.goal.x)},${Math.floor(own.goal.z)}`); continue; }
        own.goal = null;
        const threats = see.length ? see.slice(0, 4).map((f) => f.pos) : null;
        const open = threats && W.coverAgainst(st, map, u.pos, threats[0]) === 'aucune';
        if ((open || (!threats && near && !inZone(u.pos))) && now - own.coverAt > 5) {
          const around = near ? mid : u.pos;
          const spots = W.findCover(st, map, inZone(u.pos) || !near ? u.pos : around, threats ?? entries.slice(0, 2), near ? 7 : 8)
            .slice(0, 20).map((c) => ({ x: c.cx + 0.5, z: c.cz + 0.5, k: `${c.cx},${c.cz}` }))
            .filter((p) => !taken.has(p.k) && (!near || inZone(p)) && !men.some((o) => o !== u && d(o.pos, p) < 0.9));
          own.coverAt = now;
          const best = spots.map((p, n) => ({ p, s: d(p, u.pos) + n / 3 })).sort((a, b) => a.s - b.s)[0]?.p;
          if (best) { own.goal = best; taken.add(best.k); give(u, { type: 'couvrir', to: { x: best.x, z: best.z } }); continue; }
          if (!threats) { own.goal = mid; give(u, { type: 'aller', to: mid, run: true }); continue; }
        }
        if (threats) {
          const scored = see.map((f) => ({ f, h: C.estimateHit(st, map, u, f) })).filter((s) => s.h.inRange && s.h.lineOfSight)
            .map((s) => ({ ...s, v: s.h.chance * (1.5 - s.f.hp / s.f.stats.maxHp / 2) })).sort((a, b) => b.v - a.v);
          if (scored[0] && scored[0].v > 0.04) { if (u.order?.type !== 'tirer' || u.order.targetId !== scored[0].f.id) give(u, { type: 'tirer', targetId: scored[0].f.id }); continue; }
          // Batte, ou cible trop loin : ceux qui ont une arme de mêlée attendent l'ennemi près de l'abri.
          if (near) continue;
        }
        if (!near && u.order?.type !== 'aller') give(u, { type: 'aller', to: mid, run: d(u.pos, mid) > 24 });
      }
    }
    if (process.env.LONG && st.mission && T.id !== undefined && !(T.gare && st.time.now - T.gare > 25)) { for (const u of st.mission.units) if (Q.isActive(u)) u.hp = u.stats.maxHp; const fr = st.mission.sortie.fronts[rue]; fr.gangMorale = 100; }
    step(); suivi(S, st, map, rue, T, zone, mid);
    if (st.mission?.kind === 'prise') t0 ??= st.time.now;
    if (st.streets[rue].owner === 'joueur' && !T.apres) { T.apres = st.time.now; T.gagneA = st.time.now - (t0 ?? st.time.now); T.enRoute = T.id !== undefined && T.gare === undefined; T.deboutF = team().filter(Q.isActive).length / cas.n; }
    if (T.apres && st.time.now - T.apres < 60 && st.mission && team().some(Q.isActive)) continue;
    if (T.apres && T.id !== undefined) { const m = st.mission, v = st.traffic.vehicles.find((o) => o.id === T.id), men = (m?.units ?? []).filter((u) => T.men.includes(u.id) && Q.isActive(u)); T.fin = `${T.enRoute ? 'trop tard' : 'arrives'} : ${v ? v.role + ' ' + v.mode : 'sans voiture'}, ${men.filter((u) => u.vehicleId !== null).length ? 'assis' : men.length ? 'a pied' : 'personne'}`; }
    if (T.apres) return { T: bilan(T, st), gagne: 1, t: T.gagneA, debout: T.deboutF };
    if (!st.mission || !team().some(Q.isActive)) return { T: bilan(T, st), gagne: 0, t: st.time.now - (t0 ?? st.time.now), debout: 0 };
  }
  return { T: bilan(T, st), gagne: 0, t: 300, debout: 0, temps: 1 };
}

const SELF = fileURLToPath(import.meta.url), ICI = '/Users/baptiste/Desktop/game-solo';
if (!isMainThread) {
  const S = { ...(await import(workerData.url)) }; S.casse = workerData.casse; if (workerData.sans) for (const k in S.GANGS) if (S.GANGS[k].habit === "renfort_voiture") delete S.GANGS[k].habit;
  parentPort.on('message', ([rue, g]) => {
    try { parentPort.postMessage({ rue, g, ...essai(S, rue, g) }); } catch (e) { parentPort.postMessage({ rue, g, err: e.stack.slice(0, 600) }); }
  });
  parentPort.postMessage(null);
} else if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  const opt = (k, v) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : v; };
  const projet = resolve(opt('projet', ICI)), n = +opt('essais', 400), shift = +opt('decalage', 0), rues = opt('rues', Object.keys(CAS).join()).split(',');
  const dir = mkdtempSync(join(tmpdir(), 'prises-')), entry = join(dir, 'e.ts'), out = join(dir, 'sim.mjs');
  const src = (p) => JSON.stringify(join(projet, 'src/core', p));
  writeFileSync(entry, `export * from ${src('sim')};export * as W from ${src('world')};export * as C from ${src('combat')};export * as Q from ${src('query')};export { createItem, addItem } from ${src('economy')};export { GANGS, WEAPONS } from ${JSON.stringify(join(projet, 'src/data'))};export { freeSpot } from ${src('world/geometry')};`);
  execFileSync(join(ICI, 'node_modules/.bin/rolldown'), [entry, '--format', 'esm', '--platform', 'node', '-o', out], { stdio: 'pipe' });
  const jobs = rues.flatMap((r) => Array.from({ length: n }, (_, i) => [r, i + 1 + shift])), res = Object.fromEntries(rues.map((r) => [r, []]));
  let p = 0;
  await Promise.all(Array.from({ length: +opt('fils', 8) }, () => new Promise((ok) => {
    const w = new Worker(SELF, { workerData: { url: pathToFileURL(out).href, casse: opt('casse', null), sans: process.argv.includes('--sans') } });
    w.on('message', (r) => { if (r) res[r.rue].push(r); if (p < jobs.length) w.postMessage(jobs[p++]); else { w.terminate(); ok(); } });
    w.on('error', (e) => { console.error(e); ok(); });
  })));
  const table = {};
  for (const r of rues) {
    const bad = res[r].filter((x) => x.err), good = res[r].filter((x) => !x.err), win = good.filter((x) => x.gagne);
    if (bad.length) console.log(r, 'erreurs', bad.length, bad[0].err);
    const taux = (100 * win.length) / (good.length || 1), avg = (f) => win.reduce((s, x) => s + f(x), 0) / (win.length || 1);
    const A = good.map((x) => x.T), R = A.filter((t) => t.id !== undefined), F = R.filter((t) => t.gare !== undefined), G = F.filter((t) => t.assaut !== undefined), m = (l, f) => (l.reduce((x, t) => x + f(t), 0) / (l.length || 1)).toFixed(1), q = (l, f) => { const a = l.map(f).sort((x, y) => x - y); return a.length ? [0, 0.1, 0.5, 0.9, 1].map((k) => a[Math.floor(k * (a.length - 1))].toFixed(0)).join('/') : '-'; };
    console.log(`   alertes ${A.filter((t) => t.alerte !== undefined).length}, voitures ${R.length}, vues au depart ${R.filter((t) => t.vue).length}, garees ${F.length} apres l'alerte (min/10/50/90/max) ${q(F, (t) => t.gare - t.alerte)} s | a ${q(F, (t) => t.dgare)} m de la zone, a ${q(F, (t) => t.deq)} m de l'equipe | descente ${q(F.filter((t) => t.dehors), (t) => t.dehors - t.gare)} s, assaut ${q(G, (t) => t.assaut - t.gare)} s, places ${m(G, (t) => t.pres)} sur ${m(F, (t) => t.vivants)} (${m(R, (t) => t.n)} partis) | abri ${(F.flatMap((t)=>t.abri??[]).reduce((a,x,_,l)=>a+x/l.length,0)*100).toFixed(0)} % | fin : ${JSON.stringify(A.map((t) => t.fin).filter(Boolean).reduce((o, k) => (o[k] = (o[k] ?? 0) + 1, o), {}))}`);
    { const c = {}; for (const t of A) for (const f of t.faits ?? []) c[f.join(' ')] = (c[f.join(' ')] ?? 0) + 1; console.log('   FAITS', JSON.stringify(c), '| voitures ensuite', JSON.stringify(A.map((t) => t.fin).filter(Boolean).reduce((o, x) => (o[x] = (o[x] ?? 0) + 1, o), {}))); }
    { let n = 0, fig = 0, osc = 0, pire = 0, chg = 0; const ex = []; for (const t of A) for (const [id, l] of Object.entries(t.pas ?? {})) { n++; let run = 0, best = 0, c = 0; for (let k = 1; k < l.length; k++) { if (l[k][1] !== l[k - 1][1]) c++; const p = l[k], o = l[k - 1]; if (p[2] >= 26 && Math.hypot(p[3] - o[3], p[4] - o[4]) < 0.8 && !p[6]) run++; else run = 0; best = Math.max(best, run); } if (best >= 6) { fig++; ex.push(l); } if (c >= 6) osc++; pire = Math.max(pire, best); chg = Math.max(chg, c); }
      { const L = A.flatMap((t) => Object.values(t.pas ?? {})), w = L.filter((l) => l[0][8] > 40).map((l) => [l[0][8], l.find((p) => p[8] <= 28)?.[0] ?? null]); console.log('   LOIN (plus de 40 m)', w.length, 'aux abords', w.filter((x) => x[1] !== null).length, 'temps', w.map((x) => x.join('>')).join(' ').slice(0, 260)); } console.log(`   DESCENDUS ${n}, figes loin 6 s et plus ${fig} (pire ${pire} s), etat change 6 fois et plus ${osc} (pire ${chg})`); if (process.env.EX) for (const l of ex.slice(0, 2)) console.log(l.slice(0, 40).map((p) => p.join(' ')).join('\n')); }
    { const c = (l) => { const a = l.sort((x, y) => x - y); return a.length ? [0, .1, .5, .9, 1].map((k) => a[Math.floor(k * (a.length - 1))].toFixed(1)).join('/') : '-'; }; const V = A.flatMap((t) => (t.app ?? []).filter((x) => x[1].startsWith('VOITURE')).slice(0, 1)); console.log('   DEPART voiture, s apres le 1er homme en combat', c(A.filter((t) => t.appel && t.combatA).map((t) => t.appel - t.combatA)), '| garee, s apres le combat', c(A.filter((t) => t.gare && t.combatA).map((t) => t.gare - t.combatA)), '| rue prise avant elle', A.filter((t) => t.enRoute || (t.apres && t.id !== undefined && t.gare === undefined)).length, '| sans voiture', A.filter((t) => t.id === undefined).length, '| annonces par partie', (A.reduce((s, t) => s + (t.app ?? []).filter((x) => x[1].startsWith('VOITURE')).length, 0) / A.length).toFixed(2)); }
    if (opt('tout')) writeFileSync(`${opt('tout')}-${r}.json`, JSON.stringify(good));
    table[r] = { taux: +taux.toFixed(1), essais: good.length };
    console.log(r.padEnd(18), `${taux.toFixed(1)} %`.padStart(8), `± ${((196 * Math.sqrt((taux / 100) * (1 - taux / 100))) / Math.sqrt(good.length || 1)).toFixed(1)}`, `n=${good.length}`, `prise en ${avg((x) => x.t).toFixed(0)} s`, `debout ${(100 * avg((x) => x.debout)).toFixed(0)} %`, `hors temps ${good.filter((x) => x.temps).length}`);
  }
  if (opt('sortie')) writeFileSync(opt('sortie'), JSON.stringify(table, null, 1));
}
