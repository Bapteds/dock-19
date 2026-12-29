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
  const m = st.mission; if (!m) return; const { Q, W } = S, now = st.time.now, d = Q.distance;
  const men = m.units.filter((u) => u.faction === 'gang' && u.ai?.streetId === rue && Q.isActive(u));
  for (const e of st.events ?? S.last ?? []) void e;
  const a = m.memo.recul_a;
  const an=m.sortie.actionStartedAt; if (m.streetId===rue && m.kind==='prise' && T.an!==an) { T.an=an; (T.debuts??=[]).push([+an.toFixed(1), m.sortie.fronts[rue].deployed, men.filter(u=>u.ai.mode!=='fuite').length]); }
  for (const e of m.sortie.actions.slice(T.na??0)) (T.fins??=[]).push([e.streetId,e.outcome,+(m.elapsed).toFixed(1)]); T.na=m.sortie.actions.length;
  if (typeof a === 'number' && a > 0 && T.a !== a) { (T.recs??=[]).push(+(m.elapsed).toFixed(1)); T.a = a; T.cris++; T.ids = men.filter((u) => u.ai.mode !== 'fuite').map((u) => u.id); T.bat = T.ids.filter((i) => S.meleeOf?.(i)); T.n = m.memo.recul_n; T.debout = men.filter((u) => u.ai.mode !== 'fuite').length; T.couv = men.filter((u) => u.ai.memo.recul === 'couvre').length;
    T.line = [m.memo.recul_x, m.memo.recul_z]; T.dist = d({ x: T.line[0], z: T.line[1] }, mid); T.de = men.map((u) => u.id); T.d0 = men.reduce((x, u) => x + d(u.pos, mid), 0) / men.length; }
  if (T.a && T.fin === undefined && !men.some((u) => u.ai.memo.recul === 'part' || u.ai.memo.recul === 'couvre')) { T.fin = now - T.a; T.sauf = T.ids.filter((i) => men.some((u) => u.id === i && u.ai.mode !== 'fuite')).length;
    const h = men.filter((u) => u.ai.memo.recul === 'tient'); T.sur = h.length; T.ecart = h.filter((u) => d(u.pos, { x: T.line[0], z: T.line[1] }) > 9.5).length; T.d1 = h.reduce((x, u) => x + d(u.pos, mid), 0) / (h.length || 1);
    T.voit = h.filter((u) => W.lineOfSight(st, map, u.pos, mid) || m.units.some((o) => o.faction === 'equipe' && Q.isActive(o) && W.lineOfSight(st, map, u.pos, o.pos))).length; T.zone = h.filter((u) => Q.inRect(u.pos, zone)).length; }
  if (m.memo.recul_chef === 'charge') T.charge = 1;
  if (T.a && !T.rout && men.length && men.every((u) => u.ai.mode === 'fuite')) T.rout = now - T.a;
  if (T.a) for (const u of m.units) if (T.ids.includes(u.id)) { if (Q.isActive(u) && u.ai.mode !== 'fuite') { u.ai && (T.vu ??= {}, T.vu[u.id] = [u.ai.memo.recul, +(now - T.a).toFixed(1), S.WEAPONS[u.weapon.id].melee ? 'batte' : 'feu', Math.round(d(u.pos, mid)), u.order?.type]); } }
  T.actionA ??= m.kind === 'prise' ? now : undefined;
}
function bilan(T, st) { return T; }
function essai(S, rue, graine) {
  const { Q, W, C } = S, cas = CAS[rue], d = Q.distance;
  const st = S.createNewGame(graine * 7919 + 13);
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
  const step = () => sim.update(0.05 + 1e-9);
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
  let t0 = null; const T = { cris: 0, arrive: 0, partis: 0, loin: 0, mur: 0, trace: [] }; let rec = null;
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
    if (process.env.SORT && T.a && !T.sorti && st.time.now - T.a > 9 && team().some(Q.isActive)) { T.sorti = st.time.now; for (const u of st.mission.units) if (u.faction==='equipe' && Q.isActive(u)) { u.keep = { ...u.pos }; u.hp = u.stats.maxHp; const p = S.freeSpot(st, map, { x: cas.depart[0]-60, z: cas.depart[1] }, mid); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; } }
    if (T.sorti && !T.rentre && st.time.now - T.sorti > 4) { T.rentre = 1; for (const u of team()) if (u.keep) { u.pos = { ...u.keep }; u.prevPos = { ...u.keep }; u.path = []; u.order = null; u.hp = u.stats.maxHp; } }
    step(); suivi(S, st, map, rue, T, zone, mid);
    if (st.mission?.kind === 'prise') t0 ??= st.time.now;
    if (st.streets[rue].owner === 'joueur') return { T: bilan(T, st), gagne: 1, t: st.time.now - (t0 ?? st.time.now), debout: team().filter(Q.isActive).length / cas.n };
    if (!st.mission || !team().some(Q.isActive)) return { T: bilan(T, st), gagne: 0, t: st.time.now - (t0 ?? st.time.now), debout: 0 };
  }
  return { T: bilan(T, st), gagne: 0, t: 300, debout: 0, temps: 1 };
}

const SELF = fileURLToPath(import.meta.url), ICI = '/Users/baptiste/Desktop/game-solo';
if (!isMainThread) {
  const S = await import(workerData.url); if (workerData.sans) delete S.GANGS.ferrailleurs.habit;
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
    const w = new Worker(SELF, { workerData: { url: pathToFileURL(out).href, sans: process.argv.includes('--sans') } });
    w.on('message', (r) => { if (r) res[r.rue].push(r); if (p < jobs.length) w.postMessage(jobs[p++]); else { w.terminate(); ok(); } });
    w.on('error', (e) => { console.error(e); ok(); });
  })));
  const table = {};
  for (const r of rues) {
    const bad = res[r].filter((x) => x.err), good = res[r].filter((x) => !x.err), win = good.filter((x) => x.gagne);
    if (bad.length) console.log(r, 'erreurs', bad.length, bad[0].err);
    const taux = (100 * win.length) / (good.length || 1), avg = (f) => win.reduce((s, x) => s + f(x), 0) / (win.length || 1);
    const R = good.map((x) => x.T).filter((t) => t.a), F = R.filter((t) => t.fin !== undefined), m = (l, f) => (l.reduce((x, t) => x + f(t), 0) / (l.length || 1)).toFixed(1);
    if (R.length) console.log(`   reculs ${R.length}/${good.length} plus d'un ${R.filter((t) => t.cris > 1).length} | debout ${m(R, (t) => t.debout)} sur ${m(R, (t) => t.n)}, couvrent ${m(R, (t) => t.couv)} | ligne à ${m(R, (t) => t.dist)} m, de ${m(R, (t) => t.d0)} à ${m(F, (t) => t.d1)} m en ${m(F, (t) => t.fin)} s (max ${Math.max(...F.map((t) => t.fin)).toFixed(0)}) | saufs ${m(F, (t) => t.sauf)} sur ${m(F, (t) => t.debout)} | sur ligne ${m(F, (t) => t.sur)}, à l'écart ${m(F, (t) => t.ecart)}, voient ${m(F, (t) => t.voit)}, dans la zone ${m(F, (t) => t.zone)} | charge ${R.filter((t) => t.charge).length} | débandade ${R.filter((t) => t.rout).length} après ${m(R.filter((t) => t.rout), (t) => t.rout)} s`);
    if (opt('tout')) writeFileSync(`${opt('tout')}-${r}.json`, JSON.stringify(good));
    table[r] = { taux: +taux.toFixed(1), essais: good.length };
    console.log(r.padEnd(18), `${taux.toFixed(1)} %`.padStart(8), `± ${((196 * Math.sqrt((taux / 100) * (1 - taux / 100))) / Math.sqrt(good.length || 1)).toFixed(1)}`, `n=${good.length}`, `prise en ${avg((x) => x.t).toFixed(0)} s`, `debout ${(100 * avg((x) => x.debout)).toFixed(0)} %`, `hors temps ${good.filter((x) => x.temps).length}`);
  }
  if (opt('sortie')) writeFileSync(opt('sortie'), JSON.stringify(table, null, 1));
}
