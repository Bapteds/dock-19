#!/usr/bin/env node
/**
 * Tout peut-il arriver partout ? Une partie sans écran par endroit : les quartiers, la vieille ville, la campagne, les bois, les côtes,
 * l'autoroute, les pontons, la mer et le bord de la carte. Le joueur y est posé, puis bagarre, crimes, secours, patrouilles, scènes du téléphone, pièges et
 * vengeances y sont forcés, à pied et en voiture, avec une sauvegarde relue au milieu.
 *
 *   node tools/check-partout.mjs [--graines=1] [--duree=45] [--lieu=cedres] [--tout]
 *
 * Échec : un plantage, un nombre invalide dans la partie ou dans un événement, une position hors de la carte. Une minute environ.
 */
import { availableParallelism } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));

if (isMainThread) {
  const t0 = Date.now(), { ROOT, charge, oublie } = await import('./check-ville.mjs'), src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
  const { file, ville, faute } = await charge({
    quartier: 'ancienne', plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')};
      export * as TEL from ${src('phone/incidents.ts')}; export * as CRIME from ${src('crime/index.ts')}; export * as POLICE from ${src('world/police.ts')}; export * as NAIT from ${src('world/spawn.ts')};
      export * as FETE from ${src('city/events.ts')}; export * as TRAFIC from ${src('traffic/index.ts')}; export * as NPC from ${src('npc/index.ts')}; export * as LIEU from ${src('world/geometry.ts')};
      export * as VENUE from ${src('world/visitors.ts')}; export * as TRAJET from ${src('phone/trips.ts')}; export * as CONTACT from ${src('phone/index.ts')}; `,
  });
  if (faute) console.log(`note  un quartier est en travaux (${faute}) : essai fait avec le dernier commit`);
  const noms = [...ville.MONDE.getMap().districts.map((d) => d.id), 'zone', 'campagne', 'bois', 'cote_est', 'cote_ouest', 'peripherie', 'autoroute', 'pontons', 'mer', 'large', 'bord'].filter((n, i, l) => l.indexOf(n) === i && (!opt.lieu || n === opt.lieu));
  const jobs = noms.flatMap((lieu) => Array.from({ length: Number(opt.graines ?? 1) }, (_, g) => ({ lieu, graine: g + 1, duree: Number(opt.duree ?? 45) }))), fautes = new Map(), compte = {};
  let pas = 0, next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs.length, 8, availableParallelism() - 1) }, () => new Promise((fin) => {
    const w = new Worker(fileURLToPath(import.meta.url), { argv: process.argv.slice(2), workerData: pathToFileURL(file).href }), suite = () => (next < jobs.length ? w.postMessage(jobs[next++]) : (w.terminate(), fin()));
    w.on('message', (r) => {
      pas += r.pas;
      for (const [k, n] of Object.entries(r.compte)) compte[k] = (compte[k] ?? 0) + n;
      for (const f of r.fautes) { const e = fautes.get(f.cle) ?? { ...f, n: 0, lieux: new Set() }; e.n++; e.lieux.add(r.lieu); fautes.set(f.cle, e); }
      suite();
    });
    w.on('error', (e) => { fautes.set('outil', { texte: e.stack, n: 1, lieux: new Set(['?']) }); fin(); });
    suite();
  })));
  oublie(file);
  console.log(`${jobs.length} parties, ${noms.length} endroits, ${(pas / 1200).toFixed(1)} minutes de jeu. Arrivé : ${Object.entries(compte).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ')}`);
  for (const f of fautes.values()) console.log(`ECHEC ${f.n} fois (${[...f.lieux].join(', ')}) : ${f.texte.split('\n').slice(0, opt.tout ? 14 : 5).join('\n      ')}`);
  console.log(`${fautes.size ? `${fautes.size} FAUTES` : 'TOUT ARRIVE PARTOUT'}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(fautes.size ? 1 : 0);
}

const V = await import(workerData), { JEU, TYPES, Q, TEL, CRIME, POLICE, NAIT, TRAFIC, MONDE, LIEU, VENUE, PONT, QUARTERS } = V;
parentPort.on('message', (job) => parentPort.postMessage(joue(job)));

function joue({ lieu, graine, duree }) {
  const fautes = [], compte = {}, vu = new Set(), note = (k) => { compte[k] = (compte[k] ?? 0) + 1; };
  const faute = (texte, cle = texte) => { if (!vu.has(cle)) { vu.add(cle); fautes.push({ cle, texte }); } };
  const essaie = (nom, f) => { try { const r = f(); if (r) note(nom); return r; } catch (e) { const l = e.stack.split('\n'); faute(`${nom} : ${e.stack}`, `${l[0]} ${l[1]}`); return null; } };
  const state = JEU.createNewGame(graine * 7919 + 31), map = MONDE.getMap(), k0 = hash(lieu) + graine * 977;
  let rang = k0, sim = JEU.createSim(state), S = state, pas = 0;
  const de = (n) => { rang = (Math.imul(rang, 1103515245) + 12345) >>> 0; return ((rang >>> 8) % 100000) / 100000 * n; };
  S.time.now = [600, 3000][graine % 2];
  for (const id of ['prise_rue', ...map.streetIds]) if (!S.unlocks.includes(id)) S.unlocks.push(id);
  for (const m of S.men) for (const s of Object.values(m.skills)) s.level = 8;
  S.resources.money = 5e5; if ('dirty' in S.resources) S.resources.dirty = 5e5;
  for (const s of Object.values(S.shops)) s.status = 'protege';
  while (S.men.length < 4) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
  const points = endroits(lieu, de), [ici] = points;
  if (!ici) { faute(`${lieu} : aucun point`); return { lieu, fautes, compte, pas }; }
  const avance = (secondes) => {
    for (let i = 0; i < secondes * 20; i++) {
      let events = null;
      // Un plantage arrête la partie : la suite ne prouverait rien.
      try { events = sim.update(0.05 + 1e-9); } catch (e) { const l = e.stack.split('\n'); faute(`un pas : ${e.stack}`, `${l[0]} ${l[1]}`); return false; }
      pas++;
      for (const e of events) { if (opt.tout && e.type === 'command_rejected' && !vu.has(e.reason)) { vu.add(e.reason); console.log('refus', JSON.stringify(e)); } if (['unit_died', 'case_opened', 'emergency_arrived', 'reinforcements_arrived', 'player_caught', 'phone_incident', 'player_status'].includes(e.type)) note(e.type); const p = invalide(e, e.type); if (p) faute(`événement ${p}`); }
      if (pas % 20 === 0) {
        const p = invalide(S, 'partie'); if (p) { faute(p, p.replace(/\d+/g, 'n')); return false; }
        for (const o of [...S.mission?.units ?? [], ...S.traffic.vehicles]) if (o.pos.x < map.x0 - 60 || o.pos.z < map.z0 - 60 || o.pos.x > map.x0 + map.width + 60 || o.pos.z > map.z0 + map.depth + 60) faute(`hors de la carte : ${o.enemy ?? o.model} ${Math.round(o.pos.x)},${Math.round(o.pos.z)}`);
      }
      if (S.player.status.kind === 'arrete' || S.phase === 'bilan') break;
    }
    return true;
  };
  const sort = () => {
    if (S.phase === 'bilan') { sim.dispatch({ type: 'close_report' }); }
    if (S.mission) return !!S.mission.sortie?.player && !S.mission.outcome;
    S.player.status = { ...S.player.status, kind: 'libre' };
    essaie('sortie', () => { sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.slice(0, 2).map((m) => m.id) }); return true; });
    return avance(0.1) && !!S.mission;
  };
  const equipe = () => (S.mission?.units ?? []).filter((u) => u.faction === 'equipe' && Q.isActive(u) && u.memo.venue === undefined && u.manId !== null), moi = () => S.mission?.units.find((u) => u.manId === TYPES.PLAYER_ID) ?? null;
  const pose = (p, brut = false) => equipe().forEach((u, n) => { if (u.vehicleId !== null) return; const q = brut ? p : LIEU.freeSpot(S, map, { x: p.x + n * 1.2, z: p.z }, p); u.pos = { ...q }; u.prevPos = { ...q }; u.order = null; u.hp = u.stats.maxHp; });
  const cx = () => JEU.createContext(S, 0.05);
  const force = (p, n) => {
    const m = S.mission;
    if (!m?.sortie || !moi()) return;
    const autour = (r) => { const a = de(6.28); return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; };
    // La ville a peu de places : chacun passe premier à son tour.
    const foule = () => {
      for (const enemy of ['frappe', 'cogneur', 'docker', 'soldat', 'agent', 'habitant', 'passant']) essaie('venu', () => NAIT.spawnEnemy(cx(), m, enemy, 'cible', autour(12), null, p, Q.nearestStreet(map, p)));
    }, crimes = () => {
      for (const kind of TYPES.CRIME_KINDS) essaie(`crime ${kind}`, () => CRIME.openCase(cx(), { kind, pos: autour(6), buildingId: null, victim: { name: 'Essai', personId: null }, bodyId: null, byPlayer: de(1) < 0.7, manIds: [TYPES.PLAYER_ID], seen: de(1) < 0.6, heatPaid: false }) !== null);
      for (const kind of TYPES.EMERGENCY_KINDS) essaie('appel de secours', () => { CRIME.callEmergency(cx(), kind, autour(de(1) < 0.5 ? 4 : 90), null, null); return true; });
      essaie('patrouille', () => POLICE.callPatrol(cx(), m, p, 3, 40));
    }, scenes = () => {
      // Un endroit sur trois sans gang : tous en trêve, ou une rue que personne ne tient.
      const avant = S.phone.pacts, tenue = Q.streetAt(map, p), gang = tenue && S.streets[tenue].gang;
      if (n % 3 === 1) { S.phone.pacts = TYPES.GANG_IDS.map((gangId) => ({ id: S.nextId++, gangId, kind: 'treve', streetId: null, until: S.time.now + 9999 })); note('sans gang'); if (tenue) S.streets[tenue].gang = null; }
      for (const trap of ['police', 'gang']) essaie(`piège ${trap}`, () => MONDE.openTrap(cx(), { trap, pos: { ...p } }));
      for (const kind of [...TYPES.INCIDENT_IDS.slice(n * 2), ...TYPES.INCIDENT_IDS.slice(0, n * 2)]) {
        essaie(`appel ${kind}`, () => TEL.startIncident(cx(), kind));
        if (!MONDE.hasScene(kind)) continue;
        // La même scène, à un endroit donné : le joueur d'abord, puis hors de sa vue.
        for (const pos of [[{ ...p }, null], [autour(60), null], [null]][Math.floor(de(3))]) {
          const libre = S.men.find((o) => o.id !== TYPES.PLAYER_ID && !m.units.some((u) => u.manId === o.id)), i = { id: S.nextId++, kind, contactId: kind === 'rival_seul' ? 'rival:dockers' : libre ? `homme:${libre.id}` : 'inconnu:essai', stage: 'accepte', startedAt: S.time.now, until: S.time.now + 200, pos, streetId: null, unitIds: [], memo: {} };
          if (S.phone.incidents.length < 12 && essaie(`scène ${kind}`, () => MONDE.openIncident(cx(), i))) S.phone.incidents.push(i);
        }
      }
      S.phone.pacts = avant; if (tenue) S.streets[tenue].gang = gang;
    };
    for (const f of [[foule, crimes, scenes], [scenes, crimes, foule], [crimes, scenes, foule]][n % 3]) f();
    essaie('visiteur', () => VENUE.bringVisitor(cx(), { name: 'Essai', model: 'civil_a', car: 'voiture_a', from: autour(50) }));
    essaie('police du téléphone', () => MONDE.policeCalls(S).length);
    essaie('nom du lieu', () => Q.placeAt(map, p).length && Q.inSentence(Q.placeAt(map, p)).length);
  };
  const frappe = () => { for (const u of equipe()) { const c = S.mission.units.filter((o) => o.faction !== 'equipe' && Q.isActive(o)).sort((a, b) => Q.distance(a.pos, u.pos) - Q.distance(b.pos, u.pos))[Math.floor(de(3))]; if (c) sim.dispatch({ type: 'order', unitIds: [u.id], order: { type: 'tirer', targetId: c.id } }); u.hp = u.stats.maxHp; } };

  const tour = duree / Math.max(1, points.length);
  for (const [n, p] of points.entries()) {
    if (!sort()) break;
    pose(p.sol ?? p, p.eau === true && n % 2 === 1);
    if (!avance(1)) break;
    if (n % 3 === 2 && p.voie) essaie('en voiture', () => { const v = TRAFIC.spawnVehicle(cx(), { model: 'voiture_a', pos: p.voie.pos, heading: p.voie.heading, role: 'equipe', mode: 'gare' }); if (!v || !moi()) return false; sim.dispatch({ type: 'order', unitIds: equipe().map((u) => u.id), order: { type: 'monter', vehicle: v.id } }); return true; });
    force(p, n);
    let ok = true;
    for (let t = 0; t < tour && ok && S.mission && S.phase === 'mission'; t += 2) {
      frappe();
      const v = S.traffic.vehicles.find((o) => o.id === moi()?.vehicleId);
      if (v) sim.dispatch({ type: 'drive', vehicleId: v.id, input: { throttle: 1, steer: de(2) - 1, brake: false } });
      ok = avance(2);
    }
    if (!ok) break;
    // Une sauvegarde relue au milieu de tout.
    if (n === 1) essaie('sauvegarde', () => { S = JSON.parse(JSON.stringify(S)); sim = JEU.createSim(S); return true; });
    if (!avance(1)) break;
  }
  if (!fautes.length && S.mission && S.phase === 'mission') { sim.dispatch({ type: 'extract' }); avance(5); }
  return { lieu, fautes, compte, pas };
}

function hash(t) { let h = 7; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
/** Chemin du premier nombre invalide, ou null. */
function invalide(o, chemin, deep = 0) {
  if (typeof o === 'number') return Number.isNaN(o) || Math.abs(o) === Infinity && /pos|\.x|\.z|heading|speed|hp/i.test(chemin) ? `nombre invalide : ${chemin} = ${o}` : null;
  if (!o || typeof o !== 'object' || deep > 12) return null;
  if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { const r = invalide(o[i], `${chemin}[${i}]`, deep + 1); if (r) return r; } return null; }
  for (const k in o) { const r = invalide(o[k], `${chemin}.${k}`, deep + 1); if (r) return r; }
  return null;
}
/** Six points d'un endroit, au hasard de la graine. `sol` : où tiennent les pieds. `voie` : la voie la plus proche. */
function endroits(lieu, de) {
  const map = MONDE.getMap(), at = (x, z) => (Math.floor(z) - map.z0) * map.width + Math.floor(x) - map.x0, sol = (x, z) => V.GROUND_KINDS[map.ground[at(x, z)]], libre = (x, z) => V.CELL_KINDS[map.cells[at(x, z)]] === 'libre';
  const d = map.districts.find((o) => o.id === lieu), q = QUARTERS.find((o) => o.id === lieu), rues = q ? map.laid.streets.filter((s) => q.streets.some((o) => o.id === s.id)) : [], vites = map.roads.lanes.filter((l) => l.fast), out = [];
  for (let n = 0; n < 4000 && out.length < 6; n++) {
    let x, z;
    if (lieu === 'autoroute') { const l = vites[Math.floor(de(vites.length))], p = l.points?.[Math.floor(de(l.points.length))] ?? V.JEU_POINT?.(l, de(l.length)); if (!p) continue; ({ x, z } = p); }
    else if (lieu === 'pontons') { const l = QUARTERS.flatMap((o) => o.objects ?? []).filter((o) => o.deck), o = l[Math.floor(de(l.length))]; if (!o) break; [x, z] = o.at; }
    else if (lieu === 'mer' || lieu === 'large') { x = map.x0 + de(map.width); z = map.z0 + de(map.depth); if (sol(x, z) !== 'eau') continue; const bord = [6, 12, 20].some((r) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => { const i = at(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r); return i >= 0 && i < map.ground.length && V.GROUND_KINDS[map.ground[i]] !== 'eau'; })); if ((lieu === 'mer') !== bord) continue; }
    else if (lieu === 'bord') { const c = Math.floor(de(4)), u = de(1); x = c < 2 ? map.x0 + (c ? map.width - 3 : 3) : map.x0 + u * map.width; z = c < 2 ? map.z0 + u * map.depth : map.z0 + (c === 2 ? 3 : map.depth - 3); }
    else if (d) { const r = d.contour ? null : d.rects[0], xs = d.contour?.map((p) => p.x), zs = d.contour?.map((p) => p.z); x = r ? r.cx + de(r.w) : Math.min(...xs) + de(Math.max(...xs) - Math.min(...xs)); z = r ? r.cz + de(r.d) : Math.min(...zs) + de(Math.max(...zs) - Math.min(...zs)); if (d.contour && !Q.inContour(d.contour, { x, z }) || !libre(x, z)) continue; }
    else { const s = rues[Math.floor(de(rues.length))]; if (!s) break; const p = s.path[Math.floor(de(s.path.length))]; x = p.x + de(80) - 40; z = p.z + de(80) - 40; if (x < map.x0 + 2 || z < map.z0 + 2 || x > map.x0 + map.width - 2 || z > map.z0 + map.depth - 2 || !libre(x, z)) continue; }
    const p = { x, z, eau: sol(x, z) === 'eau' };
    out.push(p);
    let gap = 60;
    for (const l of map.roads.lanes) if (l.junction === null && l.points) for (let i = 1; i < l.points.length; i++) { const a = l.points[i - 1], b = l.points[i], g = Math.hypot(a.x - x, a.z - z); if (g < gap) { gap = g; p.voie = { pos: { ...a }, heading: Math.atan2(b.x - a.x, b.z - a.z) }; } }
  }
  return out;
}
