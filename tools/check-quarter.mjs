#!/usr/bin/env node
/**
 * Un quartier de la grande ville se joue-t-il ? Construit la petite ville d'essai (l'ancienne ville et un quartier au nord) (`tools/quartiers/essai.json`) avec `docs/grande-carte/exemple-quartier.json`
 * en plus (ou le fichier donné), puis : listes, « rue ou rien », commerce, une rue prise à son gang, une partie d'avant qui le reçoit, sauvegarde relue.
 *   node tools/check-quarter.mjs [fichier.json]
 */
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), quarter = JSON.parse(readFileSync(resolve(process.argv[2] ?? join(ROOT, 'docs/grande-carte/exemple-quartier.json')), 'utf8'));
globalThis.CLAN_QUARTIERS = JSON.parse(readFileSync(join(ROOT, 'tools/quartiers/essai.json'), 'utf8'));
const mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
const vite = await createServer({ root: ROOT, configFile: false, cacheDir: join(tmpdir(), 'clan-quartier'), appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const L = (p) => vite.ssrLoadModule(p);
let bad = 0;
const ok = (good, text, more = '') => { if (!good) bad++; console.log(`${good ? 'ok   ' : 'ECHEC'} ${text}${more ? ` : ${more}` : ''}`); };
try {
  (await L('/src/data/quartiers/index.ts')).QUARTERS.push(quarter);
  const { createNewGame, createSim } = await L('/src/core/sim.ts'), q = await L('/src/core/query.ts'), { createSaveStore } = await L('/src/save/index.ts');
  const s = createNewGame(7), sim = createSim(s), { map } = sim, id = quarter.id, fronts = Object.entries(quarter.fronts ?? {});
  ok(!quarter.district || map.districts.some((d) => d.id === id), 'le quartier est sur la carte');
  ok(q.streetAt(map, { x: -650, z: -950 }) === null && q.districtAt(map, { x: -650, z: -950 }) === null, 'loin de tout : ni rue ni quartier');
  for (const b of quarter.buildings ?? []) {
    const door = map.entrances.find((e) => e.buildingId === b.id);
    ok(b.blind ? !door : door && q.cellAt(map, door.pos.x, door.pos.z) === 'libre', `${b.id} : ${b.blind ? 'sans porte' : 'porte libre'}`);
  }
  for (const [front, f] of fronts) {
    const c = f.capture, mid = { x: c.cx + c.w / 2, z: c.cz + c.d / 2 };
    ok(q.streetAt(map, mid) === front && q.districtAt(map, mid) === id, `${front} : on y est quand on est au milieu de sa zone`);
    const gone = createNewGame(7), g = createSim(gone); g.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
    for (let i = 0; i < 10; i++) g.update(0.05);
    const me = gone.mission.units.find((u) => u.manId === -1), foes = new Set(), taken = [];
    const free = (p) => { for (let r = 0; r < 12; r++) for (let a = 0; a < 6.3; a += 0.5) { const n = { x: Math.floor(p.x + Math.cos(a) * r) + 0.5, z: Math.floor(p.z + Math.sin(a) * r) + 0.5 }; if (q.cellAt(map, n.x, n.z) === 'libre') return n; } return p; };
    // Il arrive par où l'on arrive : les guetteurs ne se postent que hors de sa vue.
    const from = { x: f.spawn.cx + f.spawn.w / 2, z: f.spawn.cz + f.spawn.d / 2 }, far = Math.hypot(from.x - mid.x, from.z - mid.z), t = Math.min(1, (Math.max(c.w, c.d) / 2 + 48) / far), start = { x: mid.x + (from.x - mid.x) * t, z: mid.z + (from.z - mid.z) * t };
    me.pos = free(start); me.prevPos = { ...me.pos };
    for (let i = 0; i < 400; i++) { me.hp = me.stats.maxHp; g.update(0.05); }
    ok(gone.mission.units.some((u) => u.ai?.streetId === front && u.faction === 'gang'), `${front} : ses guetteurs sont en place quand on arrive`);
    me.pos = free(mid); me.prevPos = { ...me.pos };
    let seconds = 0;
    for (; seconds < 240 && gone.streets[front].owner !== 'joueur'; seconds += 0.05) {
      me.hp = me.stats.maxHp; me.bleeding = 0; gone.police.heat = 0; gone.police.level = 0;
      if (me.life !== 'actif') me.life = 'actif';
      // Ses ennemis tombent l'un après l'autre : c'est la rue qu'on essaie, pas le tireur.
      if (Math.round(seconds * 20) % 20 === 0) { const foe = gone.mission.units.find((u) => u.faction === 'gang' && u.life === 'actif' && Math.hypot(u.pos.x - mid.x, u.pos.z - mid.z) < 70); if (foe) { foes.add(foe.gang); if (seconds > 5) { foe.hp = 0; foe.life = 'mort'; } } }
      if (Math.hypot(me.pos.x - mid.x, me.pos.z - mid.z) > 5) { me.pos = free(mid); me.prevPos = { ...me.pos }; }
      g.update(0.05);
    }
    ok(foes.has(quarter.district.gang), `${front} : son gang la garde`, [...foes].join(', '));
    ok(gone.streets[front].owner === 'joueur', `${front} : prise`, `${Math.round(seconds)} s`);
    const store = createSaveStore(); await store.save('auto', gone); const back = await store.load('auto');
    ok(back.status === 'ok' && back.file.state.streets[front].owner === 'joueur', `${front} : toujours à lui après une sauvegarde`);
  }
  for (const shop of Object.keys(quarter.shops ?? {})) ok(s.shops[shop]?.status === 'libre' && q.cellAt(map, ...Object.values(map.shops.find((x) => x.id === shop).door)) === 'libre', `${shop} : commerce à racketter, porte libre`);
  // Immeubles à étages : chaque étage se parcourt, puis on y monte pour de vrai, on y sauvegarde et on en ressort.
  const w = await L('/src/core/world/index.ts');
  for (const t of map.towers) {
    const st = createNewGame(7), g = createSim(st); g.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: st.men.slice(0, 1).map((m) => m.id) }); g.update(0.05);
    const team = st.mission.units.filter((u) => u.faction === 'equipe'), me = team.find((u) => u.manId === -1), flaws = [];
    const at = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; }, take = (floor, by) => { g.dispatch({ type: 'take_floor', towerId: t.id, floor, by }); g.update(0.05); };
    team.forEach((u) => at(u, t.door)); take(0, 'porte');
    if (st.homes.sheet?.floor !== 0 || team.some((u) => u.pos.level !== q.INSIDE)) flaws.push('la porte de la rue ne mène pas au hall');
    for (let f = 0; f <= t.floors && !flaws.length; f++) {
      const { plan } = w.sheetOf(st, map), reach = (p) => w.findPath(st, map, me.pos, p) !== null;
      if (!reach(plan.lift.at) || !reach(plan.stairs.at)) flaws.push(`étage ${f} : ascenseur ou escalier hors d'atteinte`);
      if (plan.exit && !reach(plan.exit.at)) flaws.push('sortie hors d\'atteinte');
      for (const { module, rect: r } of plan.rooms) if (!reach({ ...w.ontoMap(t, { x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), level: me.pos.level })) flaws.push(`étage ${f} : ${module} fermée`);
      if (plan.exit && Math.hypot(plan.exit.at.x - t.door.x, plan.exit.at.z - t.door.z) > 3.2) flaws.push('la porte du hall n\'est pas du côté de la rue');
      const body = map.buildings.find((b) => b.id === t.id), off = q.untilt(body, me.pos);
      if (off.x < body.rect.cx || off.z < body.rect.cz || off.x > body.rect.cx + body.rect.w || off.z > body.rect.cz + body.rect.d) flaws.push(`étage ${f} : il est hors des murs de l'immeuble`);
      if (w.lineOfSight(st, map, me.pos, t.door)) flaws.push(`étage ${f} : on voit la rue`);
      if (f < t.floors) { at(me, plan.stairs.at); take(f + 1, 'escalier'); if (st.homes.sheet?.floor !== f + 1) flaws.push(`escalier bloqué à l'étage ${f}`); }
    }
    const store = createSaveStore(); await store.save('auto', st); const back = await store.load('auto'), b = back.file?.state;
    if (b) { const again = createSim(b); for (let i = 0; i < 20; i++) again.update(0.05); if (b.homes.sheet?.floor !== t.floors || b.mission.units.find((u) => u.manId === -1).pos.level !== me.pos.level) flaws.push('rechargée, la partie n\'est plus au même étage'); }
    else flaws.push(`sauvegarde illisible (${back.status})`);
    if (!flaws.length) { at(me, w.sheetOf(st, map).plan.lift.at); take(0, 'ascenseur'); at(me, w.sheetOf(st, map).plan.exit.at); take(null, 'porte'); }
    if (st.homes.sheet || team.some((u) => u.pos.level || q.cellAt(map, u.pos.x, u.pos.z) !== 'libre')) flaws.push('la sortie ne rend pas la rue');
    ok(!flaws.length, `${t.id} : ${t.floors} étages, montés et redescendus`, flaws.join(' ; '));
  }
  // Une partie écrite avant ce quartier.
  mem.clear(); mem.set('clan.sauvegarde.auto', readFileSync(join(ROOT, 'tools/saves/v6-reelle-avant-grande-carte.json'), 'utf8'));
  const old = await createSaveStore().load('auto');
  ok(old.status === 'ok' && (!quarter.district || old.file.state.districts[id]?.controlled === false) && fronts.every(([f]) => old.file.state.streets[f]?.gang === quarter.district.gang), 'une partie d\'avant reçoit le quartier');
  if (old.status === 'ok') { const g = createSim(old.file.state); for (let i = 0; i < 200; i++) g.update(0.05); ok(true, 'et continue'); }
} catch (e) { bad++; console.error(e); }
await vite.close();
console.log(bad ? `${bad} ECHECS` : 'LE QUARTIER SE JOUE');
process.exit(bad ? 1 : 0);
