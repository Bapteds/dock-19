import * as fs9 from 'node:fs';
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
  fonderies_prise_fret: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [-105, 90] },
  fonderies_prise_fourneaux: { n: 6, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [-247, -25] },
  fonderies_prise_forges: { n: 6, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [-248, -52] },
  corniche_prise_mouettes: { n: 5, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [319, 72] },
  corniche_prise_palmes: { n: 6, niveau: 8, armes: ['pm', 'pistolet', 'fusil_pompe', 'pistolet'], gilet: true, depart: [354, -97] },
  corniche_prise_voiles: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'pistolet', 'fusil_pompe'], gilet: true, depart: [482, -72] },
  cedres_prise_ifs: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, depart: [-91, -473] },
  cedres_prise_avenue: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, depart: [-129, -430] },
  cedres_prise_manoir: { n: 6, niveau: 10, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, depart: [-266, -452] },
  affaires_prise_notaires: { n: 6, niveau: 11, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, lourd: true, depart: [297, -445] },
  affaires_prise_change: { n: 6, niveau: 11, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, lourd: true, depart: [221, -505] },
  affaires_prise_tresor: { n: 6, niveau: 11, armes: ['fusil_assaut', 'pm', 'revolver', 'fusil_pompe'], gilet: true, lourd: true, depart: [333, -328] },
  vieille_prise_tisserands: { n: 6, niveau: 12, armes: ['fusil_assaut', 'pm', 'fusil_assaut', 'fusil_pompe'], gilet: true, lourd: true, depart: [99, -381] },
  vieille_prise_chapelle: { n: 6, niveau: 12, armes: ['fusil_assaut', 'pm', 'fusil_assaut', 'fusil_pompe'], gilet: true, lourd: true, depart: [37, -458] },
  vieille_prise_poterne: { n: 6, niveau: 12, armes: ['fusil_assaut', 'pm', 'fusil_assaut', 'fusil_pompe'], gilet: true, lourd: true, depart: [58, -390] },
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

const oeil = (Q, m) => { const e = m.units.filter((u) => u.faction === 'equipe' && Q.isActive(u)); if (!e.length) return null; const p = e.find((u) => u.manId === 'joueur'); if (p) return p; const c = { x: e.reduce((a, u) => a + u.pos.x, 0) / e.length, z: e.reduce((a, u) => a + u.pos.z, 0) / e.length }; return [...e].sort((a, b) => Q.distance(a.pos, c) - Q.distance(b.pos, c))[0]; };
/** Au moment des manœuvres : un homme de la paire dans l'image (18 m) et vu par l'équipe. Le chef : distance au joueur, fuite, mort. */
function image(S, st, rue, T) {
  const m = st.mission, { Q } = S, d = Q.distance; if (!m || m.kind !== 'prise') return;
  const e = oeil(Q, m); if (!e) return; const ph = m.memo.coord_ph, c = T.tours?.at(-1);
  if (c && c.fin === undefined && (ph === 'annonce' || ph === 'bouge')) for (const i of c.qui) { const u = m.units.find((o) => o.id === i); if (!u) continue; const g = d(u.pos, e.pos); c.pres = Math.min(c.pres ?? 99, g); if (g <= 18) { c.cadre = (c.cadre ?? 0) + 1; if (u.visible) c.vu = (c.vu ?? 0) + 1; } }
  T.pop ??= {}; for (const f of ['civil', 'police', 'gang']) T.pop[f] = Math.max(T.pop[f] ?? 0, m.units.filter((u) => u.faction === f && Q.isActive(u)).length); T.pass = Math.max(T.pass ?? 0, st.crowd?.walkers?.length ?? 0);
  const b = m.units.find((u) => u.ai?.streetId === rue && u.enemy && ['chef', 'contremaitre', 'capo', 'doyen'].includes(u.enemy));
  if (b) { T.chef ??= { id: b.id, ici: 0, loin: 0, bande: 0, pres: 0, cadre: 0, vu: 0, n: 0 }; const k = T.chef; k.t0 ??= st.time.now; if (Q.isActive(b)) { if (k.vuA === undefined && d(b.pos, e.pos) <= 20) k.vuA = +(st.time.now - k.t0).toFixed(1); if (k.voit === undefined && b.visible && d(b.pos, e.pos) <= 20) k.voit = +(st.time.now - k.t0).toFixed(1); if (b.ai.mode === 'fuite') k.fuit = 1; if (b.ai.mode === 'combat') { const g = d(b.pos, e.pos); k.n++; if (g < 12) k.pres++; else if (g <= 22) k.bande++; else k.loin++; if (g <= 18) { k.cadre++; if (b.visible) k.vu++; } } } else k.mort ??= +(st.time.now - (T.p0 ?? st.time.now)).toFixed(0); }
  T.p0 ??= st.time.now;
  if (process.env.TC && b && st.time.tick % 20 === 0) fs9.appendFileSync('tc.txt', [(st.time.now - T.p0).toFixed(0).padStart(3), b.ai.mode, b.life, 'loin', d(b.pos, e.pos).toFixed(0), b.visible ? 'vu' : '', b.order?.type ?? '-', b.ai.memo.tache ?? '', 'stress', b.stress.toFixed(0), 'pv', Math.round(b.hp), b.ai.memo.contact ? 'CONTACT' : '', 'gardes', m.units.filter((u) => u.ai?.memo.garde === b.id && Q.isActive(u)).map((u) => d(u.pos, b.pos).toFixed(0) + (d(u.pos, e.pos) < d(b.pos, e.pos) ? 'devant' : '')).join(' '), b.path.length, b.pos.x.toFixed(0), b.pos.z.toFixed(0), 'oeil', e.pos.x.toFixed(0), e.pos.z.toFixed(0), JSON.stringify(b.order?.to ?? ''), 'appel', b.ai.memo.appelA, 'bloque', b.ai.memo.bloque, 'echec', b.ai.memo.echec, 'place', b.ai.memo.placeA, 'now', st.time.now.toFixed(1), 'vu', JSON.stringify(b.ai.lastSeen), 'bouclé', b.ai.memo.degage].join(' ') + '\n');
  if (process.env.TR && st.time.tick % 40 === 0) console.log((st.time.now - T.p0).toFixed(0).padStart(3), (ph ?? '-').padEnd(8), m.memo.coord_loin ? 'muet' : '    ', 'EQ', m.units.filter((u) => u.faction === 'equipe' && Q.isActive(u)).length, 'tenue', Math.round(m.memo.tenue ?? 0), '|', m.units.filter((u) => u.faction === 'gang' && u.ai?.streetId === rue && Q.isActive(u)).map((u) => `${u.id}${{ garde_corps: 'G', mitrailleur: 'M', tireur: 'T', doyen: 'D', capo: 'C' }[u.enemy] ?? u.enemy}${d(u.pos, e.pos).toFixed(0)}${u.visible ? 'v' : ''}/${u.ai.mode[0]}${(u.stress).toFixed(0)}${u.ai.memo.contact ? '!' : ''}${(u.order?.type ?? '-').slice(0, 3)}`).join(' '));
}
function suivi(S, st, map, rue, T, zone, mid) {
  const m = st.mission; if (!m) return; const { Q } = S, now = st.time.now, d = Q.distance, M = m.memo;
  const men = m.units.filter((u) => u.faction === 'gang' && u.ai?.streetId === rue && Q.isActive(u) && u.ai.mode !== 'fuite');
  T.ph ??= {}; T.tours ??= []; const ph = m.kind === 'prise' ? M.coord_ph : undefined;
  const ids = String(M.coord_qui ?? '').split(',').filter(Boolean).map(Number);
  if (ph) T.ph[ph] = (T.ph[ph] ?? 0) + 1;
  if (ph !== T.der) {
    if (ph === 'annonce') { T.tours.push({ t: now, qui: ids, type: M.coord_vers_x !== undefined ? 'flanc' : M.coord_loin ? 'muet' : 'bond', n: men.length, de: ids.map((i) => { const u = m.units.find((o) => o.id === i); return u ? { ...u.pos } : null; }), foe: { x: M.coord_x, z: M.coord_z }, vers: M.coord_vers_x === undefined ? null : { x: M.coord_vers_x, z: M.coord_vers_z } }); }
    const c = T.tours.at(-1);
    if (c && c.fin === undefined && (ph === 'garde' || ph === 'desordre')) { c.fin = ph; c.duree = now - c.t; if (c.type === 'flanc') c.bout = c.qui.some((i) => { const u = m.units.find((o) => o.id === i); return u && Q.isActive(u) && c.vers && d(u.pos, c.vers) <= 5; }); c.gain = c.qui.map((i, k) => { const u = m.units.find((o) => o.id === i); return u && c.de[k] ? d(u.pos, c.de[k]) : 0; }); c.couvert = c.qui.map((i) => { const u = m.units.find((o) => o.id === i); return u ? S.W.coverAgainst(st, map, u.pos, c.foe) !== 'aucune' : false; }); c.ouvre = c.qui.some((i) => { const u = m.units.find((o) => o.id === i); return u && S.W.coverAgainst(st, map, c.foe, u.pos) === 'aucune' && S.W.lineOfSight(st, map, u.pos, c.foe); }); }
    T.der = ph;
  }
  if (ph === 'bouge') { const c = T.tours.at(-1); const run = men.filter((u) => u.path.length && (u.order?.type === 'aller' || u.order?.type === 'couvrir')); c.max = Math.max(c.max ?? 0, run.length); c.autres = Math.max(c.autres ?? 0, run.filter((u) => !ids.includes(u.id) && !['doyen', 'capo'].includes(u.enemy) && !(u.enemy === 'garde_corps' && men.some((o) => ['doyen', 'capo'].includes(o.enemy)))).length); const h = men.filter((u) => !ids.includes(u.id)); c.pas = (c.pas ?? 0) + 1; c.feu = (c.feu ?? 0) + (h.some((u) => u.order?.type === 'supprimer' || u.order?.type === 'tirer') ? 1 : 0); }
  const dy = m.units.find((u) => ['doyen','capo'].includes(u.enemy) && u.ai?.streetId === rue); if (dy) { if (!Q.isActive(dy) && !T.doyen) { T.doyen = now; T.apresD = T.tours.length; } if (Q.isActive(dy) && !dy.ai.memo.contact) { const g = men.filter((u) => u.ai.memo.garde === dy.id), e = m.units.filter((u) => u.faction === 'equipe' && Q.isActive(u)).sort((a, b) => d(a.pos, dy.pos) - d(b.pos, dy.pos))[0]; if (e && g.length && dy.ai.mode === 'combat') { T.dn = (T.dn ?? 0) + 1; T.derriere = (T.derriere ?? 0) + (g.some((u) => d(u.pos, e.pos) < d(dy.pos, e.pos)) ? 1 : 0); T.pres = (T.pres ?? 0) + (g.reduce((x, u) => x + d(u.pos, dy.pos), 0) / g.length); } } }
  if (T.trace && ph !== undefined && st.time.tick % 20 === 0) console.log(now.toFixed(0), ph, ids.join('+'), men.map((u) => `${u.id}:${u.enemy.slice(0, 5)}(${u.pos.x.toFixed(0)},${u.pos.z.toFixed(0)}) ${u.ai.mode[0]} ${u.order?.type ?? '-'} ${u.ai.memo.tache ?? ''}`).join(' | '), 'EQ', m.units.filter((u) => u.faction === 'equipe' && Q.isActive(u)).map((u) => `(${u.pos.x.toFixed(0)},${u.pos.z.toFixed(0)})`).join(''));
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
    for (const [slot, base] of [['arme', cas.armes[i % cas.armes.length]], ['protection', cas.gilet ? (cas.lourd ? 'gilet_lourd' : 'gilet') : null]]) {
      m.equipment[slot] = null;
      if (!base) continue;
      const it = S.createItem(ctx, base, 'commun');
      S.addItem(ctx, it);
      m.equipment[slot] = it.id;
    }
  });
  const sim = S.createSim(st), { map } = sim;
  const step = () => { const ev = sim.update(0.05 + 1e-9); for (const e of ev ?? []) if (e.type === 'bark' && e.kind === 'contourne') { const m = sim.state.mission, u = m?.units.find((x) => x.id === e.unitId); (globalThis.CRI ??= []).push([sim.state.time.tick, u?.enemy, !!u?.visible]); } return ev; };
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
  let t0 = null; const T = { cris: 0, trace: process.env.TRACE ? 1 : 0 }; let rec = null;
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
    { const h = performance.now(); step(); const e = performance.now() - h; if (globalThis.CRI?.length) { (T.cri ??= []).push(...CRI); CRI = []; } (T.ms ??= []).push(e); if (e > 8 && st.mission?.kind === 'prise') (T.gros ??= []).push([+e.toFixed(1), +(st.time.now).toFixed(1)]); } suivi(S, st, map, rue, T, zone, mid); image(S, st, rue, T);
    if (st.mission?.kind === 'prise') t0 ??= st.time.now;
    if (st.streets[rue].owner === 'joueur') return { T: bilan(T, st), gagne: 1, t: st.time.now - (t0 ?? st.time.now), debout: team().filter(Q.isActive).length / cas.n };
    if (!st.mission || !team().some(Q.isActive)) return { T: bilan(T, st), gagne: 0, t: st.time.now - (t0 ?? st.time.now), debout: 0 };
  }
  return { T: bilan(T, st), gagne: 0, t: 300, debout: 0, temps: 1 };
}

const SELF = fileURLToPath(import.meta.url), ICI = '/Users/baptiste/Desktop/game-solo';
if (!isMainThread) {
  const S = await import(workerData.url); if (workerData.sans) delete S.GANGS.ferrailleurs.habit;
  parentPort.on('message', ([rue, g]) => { globalThis.CST = {};
    try { parentPort.postMessage({ rue, g, ...essai(S, rue, g), cst: globalThis.CST }); } catch (e) { parentPort.postMessage({ rue, g, err: e.stack.slice(0, 600) }); }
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
    { const o = {}; for (const x of good) for (const k in x.cst) o[k] = (o[k] ?? 0) + x.cst[k]; if (Object.keys(o).length) console.log('   ', JSON.stringify(o)); }
    { const A = good.map((x) => x.T), C = A.flatMap((t) => t.tours ?? []), E = C.filter((c) => c.fin), pc = (a, b) => `${((100 * a) / (b || 1)).toFixed(0)} %`, mean = (l) => (l.reduce((a, x) => a + x, 0) / (l.length || 1)).toFixed(1), ty = (k) => { const l = E.filter((c) => c.type === k); return `${k} ${l.length} (coupés ${pc(l.filter((c) => c.fin === 'desordre').length, l.length)}, ${mean(l.map((c) => c.duree))} s, ${mean(l.flatMap((c) => c.gain))} m, à l'abri ${pc(l.flatMap((c) => c.couvert).filter(Boolean).length, l.flatMap((c) => c.couvert).length)}, ouvre l'angle ${pc(l.filter((c) => c.ouvre).length, l.length)})`; };
      let ech = 0, tot = 0; for (const t of A) for (let q = 1; q < (t.tours?.length ?? 0); q++) { tot++; if (!t.tours[q].qui.some((i) => t.tours[q - 1].qui.includes(i))) ech++; }
      const D = A.filter((t) => t.doyen), P = A.filter((t) => t.dn);
      console.log(`   tours par combat ${mean(A.map((t) => t.tours?.length ?? 0))} : ${ty('flanc')}, ${ty('bond')} | autres en course pendant le mouvement, au plus ${Math.max(0, ...C.map((c) => c.autres ?? 0))}, moyenne ${mean(C.map((c) => c.autres ?? 0))} | feu d'appui ${pc(C.reduce((a, c) => a + (c.feu ?? 0), 0), C.reduce((a, c) => a + (c.pas ?? 0), 0))} | échange de paire ${pc(ech, tot)} | temps ${JSON.stringify(A.reduce((o, t) => { for (const k in t.ph ?? {}) o[k] = +((o[k] ?? 0) + t.ph[k] / 20 / A.length).toFixed(1); return o; }, {}))}${P.length ? ` | Doyen derrière ${pc(P.reduce((a, t) => a + t.derriere, 0), P.reduce((a, t) => a + t.dn, 0))}, gardes à ${mean(P.map((t) => t.pres / t.dn))} m, tombé ${D.length}, tours ensuite ${D.reduce((a, t) => a + t.tours.length - t.apresD, 0)}` : ''}`); }
    { const m = good.flatMap((x) => x.T.ms).sort((a, b) => a - b); for (const x of good) delete x.T.ms; console.log('   PAS ms 99 %', m[Math.floor(m.length * .99)].toFixed(1), '99,9 %', m[Math.floor(m.length * .999)].toFixed(1), 'pires', m.slice(-6).map((x) => x.toFixed(1)).join(' '), '| pas de prise au-dessus de 8 ms', good.reduce((a, x) => a + (x.T.gros?.length ?? 0), 0), 'sur', m.length); }
    { const A = good.map((x) => x.T), C = A.flatMap((t) => t.tours ?? []), pc = (a, b) => `${a}/${b} = ${((100 * a) / (b || 1)).toFixed(0)} %`, K = A.map((t) => t.chef).filter(Boolean), so = (f) => K.reduce((a, k) => a + f(k), 0), N = so((k) => k.n);
      const v = (l) => `dans l'image ${pc(l.filter((c) => c.cadre >= 10).length, l.length)}, et vus ${pc(l.filter((c) => c.vu >= 10).length, l.length)}`;
      const mean = (f) => (A.reduce((a, t) => a + (f(t) ?? 0), 0) / (A.length || 1)).toFixed(1);
      console.log(`   IMAGE contournements ${v(C.filter((c) => c.type === 'flanc'))} | bonds ${v(C.filter((c) => c.type === 'bond'))} | les deux ${v(C.filter((c) => c.type !== 'muet'))} | bonds muets ${C.filter((c) => c.type === 'muet').length} ; contournements par combat ${(C.filter((c) => c.type === 'flanc').length / A.length).toFixed(1)} | au bout ${pc(C.filter((c) => c.bout).length, C.filter((c) => c.type === 'flanc' && c.fin).length)}, non coupés ${pc(C.filter((c) => c.type === 'flanc' && c.fin === 'garde').length, C.filter((c) => c.type === 'flanc' && c.fin).length)} | chef à moins de 20 m en 10 s ${pc(K.filter((k) => k.vuA <= 10).length, K.length)}, en 20 s ${pc(K.filter((k) => k.vuA <= 20).length, K.length)}, vu en 10 s ${pc(K.filter((k) => k.voit <= 10).length, K.length)}, jamais vu ${pc(K.filter((k) => k.voit === undefined).length, K.length)} | chef entré ${pc(K.length, A.length)}, fuit ${so((k) => k.fuit ?? 0)}, tombé ${K.filter((k) => k.mort !== undefined).length} ; à moins de 12 m ${((100 * so((k) => k.pres)) / (N || 1)).toFixed(0)} %, 12-22 m ${((100 * so((k) => k.bande)) / (N || 1)).toFixed(0)} %, plus loin ${((100 * so((k) => k.loin)) / (N || 1)).toFixed(0)} %, vu dans l'image ${((100 * so((k) => k.vu)) / (N || 1)).toFixed(0)} % | civils ${mean((t) => t.pop?.civil)}, police ${mean((t) => t.pop?.police)}, foule ${mean((t) => t.pass)}`); }
    if (opt('tout')) writeFileSync(`${opt('tout')}-${r}.json`, JSON.stringify(good));
    table[r] = { taux: +taux.toFixed(1), essais: good.length };
    console.log(r.padEnd(18), `${taux.toFixed(1)} %`.padStart(8), `± ${((196 * Math.sqrt((taux / 100) * (1 - taux / 100))) / Math.sqrt(good.length || 1)).toFixed(1)}`, `n=${good.length}`, `prise en ${avg((x) => x.t).toFixed(0)} s`, `debout ${(100 * avg((x) => x.debout)).toFixed(0)} %`, `hors temps ${good.filter((x) => x.temps).length}`);
  }
  if (opt('sortie')) writeFileSync(opt('sortie'), JSON.stringify(table, null, 1));
}
