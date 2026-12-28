import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const only = process.argv[2];
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')};
 export * as NAPPE from ${src('world/sheet.ts')}; export * as NPC from ${src('npc/index.ts')}; export * as RES from ${src('npc/residents.ts')}; export * as INT from ${src('world/home/interior.ts')}; export { clockOf } from ${src('city/index.ts')};` });
const { JEU, TYPES, Q, LIEU, NAPPE, NPC, RES, INT, MONDE: W } = V, map = W.getMap(), ID = 'corniche_bloc_immeuble_1', tower = map.towers.find((t) => t.id === ID);
let fautes = 0; const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
export function partie(seed, hour) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S);
  const all = [];
  const joue = (sec, chaque) => { const ev = []; for (let i = 0; i < Math.round(sec * 20); i++) { const e = sim.update(0.05 + 1e-9); ev.push(...e); all.push(...e); chaque?.(e); } return ev; };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1);
  S.phone.nextIncidentAt = Infinity;
  if (hour !== undefined) { let n = 0; while (Math.abs(RES_hour(S) - hour) > 0.1 && n++ < 3000) S.time.now += 2; }
  const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
  moi().weapon = { id: 'poings', ammo: 0, magSize: 0, reserve: 0 };
  const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  const go = (floor, by) => { const at = S.homes.sheet ? W.passageOf(tower, NAPPE.sheetOf(S, map).plan, by) : tower.door; pose(moi(), at); return envoie({ type: 'take_floor', towerId: ID, floor, by }); };
  const envoie = (c) => { sim.dispatch(c); const e = joue(0.05); return e.find((x) => x.type === 'command_rejected')?.reason ?? null; };
  return { S, sim: { dispatch: envoie }, joue, moi, pose, go, all, plan: () => NAPPE.sheetOf(S, map).plan };
}
const { clockOf } = V;
const RES_hour = (S) => clockOf(S.time.now).hour;
const tests = {
  noms() {
    const { S } = partie(5);
    const m = NPC.mailboxes(S, map, tower); console.log('   ', m.map((x) => `${x.homeId.slice(ID.length + 1)} ${x.name}`).join(' | '));
    dit(m.length === 8 && new Set(m.map((x) => x.name)).size === 8, 'huit boites, huit noms');
    const folk = W.flatsOf(map).flatMap((h) => NPC.householdOf(S, h.id));
    console.log('   ', folk.map((r) => `${r.id.slice(ID.length + 1)} ${r.name} ${r.job} ${r.temper}`).join('\n     '));
    dit(NPC.everyone(S).length === 400 + folk.length && NPC.everyone(S).slice(400).every((id) => id.startsWith(ID)), `${folk.length} habitants après les 400`);
    for (const r of folk.slice(0, 3)) console.log('   ', r.id.slice(-5), NPC.scheduleOf(S, r.id, 1).map((l) => `${l.from.toFixed(1)}-${l.to.toFixed(1)} ${l.activity}`).join(', '));
    for (const r of folk) console.log('   ', r.id.slice(-5), r.job, [...new Set([0,1,2,3,4,5].flatMap((d) => NPC.scheduleOf(S, r.id, d)).map((l) => l.activity))].join());
  dit(folk.every((r) => { const a = new Set([0, 1, 2, 3, 4, 5].flatMap((d) => NPC.scheduleOf(S, r.id, d)).map((l) => l.activity)); return a.has('dort') && a.size >= 3; }), 'chacun dort, vit chez lui et sort');
  },
  vol() {
    const bilan = {};
    for (const [nom, hour, way, bruyant] of [['discret nuit', 2, 'crochetage', false], ['discret jour', 14, 'crochetage', false], ['bruyant nuit', 2, 'force', true], ['bruyant soir', 21, 'force', true]]) {
      let appels = 0, voix = 0, n = 0, voisins = 0, police = 0, attente = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const g = partie(seed * 7, hour), { S, sim } = g;
        // Le voleur discret choisit une heure où le logement est vide, s'il fait jour.
        if (nom === 'discret jour') { let k = 0; while (NPC.presentAt(S, `${ID}/4/b`).length && k++ < 9000) S.time.now += 2; }
        g.go(0, 'porte'); if (!S.homes.sheet) { S.homes.towers = { [ID]: { openUntil: S.time.now + 5 } }; g.go(0, 'porte'); }
        g.joue(0.2); g.go(4, 'ascenseur'); g.joue(0.3);
        if (S.homes.sheet?.floor !== 4) { console.log('pas monté', S.homes.sheet, sim.dispatch({ type: 'take_floor', towerId: ID, floor: 4, by: 'ascenseur' })); continue; }
        const home = W.homeDef(`${ID}/4/b`);
        // Un voleur discret attend que le palier soit vide et que personne ne soit chez soi ou réveillé.
        g.pose(g.moi(), home.doorOutside); g.moi().crouched = true;
        if (!bruyant) { let w = 0; while (w++ < 60 && S.mission.units.some((u) => u.faction === 'civil' && u.life === 'actif' && u.pos.level === 14)) { g.joue(1); attente++; } }
        n++;
        const dansPresents = NPC.presentAt(S, home.id).length;
        S.player.supplies.crochets = 9;
        const r = sim.dispatch({ type: 'enter_home', homeId: home.id, way });
        if (r) console.log('refus', r);
        for (let i = 0; i < 400 && !S.homes.active?.enteredBy; i++) {
          const a = S.homes.active; if (!a) { console.log('   abandon'); break; }
          if (a.lock) { const nd = W.needleAt(a.lock, S.time.now); if (Math.abs(nd - a.lock.center) < a.lock.width / 3) sim.dispatch({ type: 'lock_try' }); }
          g.joue(0.05);
        }
        if (S.homes.active) { S.homes.active.alarm = 'absente'; delete S.homes.active.memo.alarme_a; }
        const depuis = g.all.length, L = INT.layoutOf(home);
        if (S.homes.active?.enteredBy) for (const f of L.furniture.filter((x) => x.loot && x.loot !== 'coffre').slice(0, bruyant ? 9 : 3)) {
          const c = { x: f.rect.cx + f.rect.w / 2, z: f.rect.cz + f.rect.d / 2 }, at = LIEU.freeSpot(S, map, W.fromHome(map, home, c), W.fromHome(map, home, { x: home.interior.cx + .5, z: home.interior.cz + .5 }));
          g.pose(g.moi(), at); g.moi().crouched = true;
          const rr = sim.dispatch({ type: 'search_furniture', index: f.index }); if (rr && rr !== 'hors_de_portee') console.log('   fouille', rr);
          for (let i = 0; i < 200 && S.homes.active?.task; i++) g.joue(0.1);
        }
        g.joue(12);
        const ev = g.all, calls = ev.filter((e) => e.type === 'call_stopped' && e.done), nb = ev.filter((e) => e.type === 'neighbour_heard');
        appels += calls.length > 0; voix += nb.filter((e) => e.calls).length; voisins += nb.length; police += S.police.heat > 0 || S.crime.calls.length > 0;
        if (process.argv[3]) console.log(nom, seed, 'dedans', dansPresents, calls.map((e) => `${e.unitId}@${e.pos.level}`), nb.map((e) => `${e.homeId.slice(-3)} ${e.cause} ${e.calls}`), 'recherche', S.police.heat.toFixed(0), 'secours', S.crime.calls.map((c) => c.kind ?? c.service), ev.filter((e) => e.type === 'mind_changed').map((e) => `${e.mode}/${e.reaction}/${e.cause}`));
      }
      bilan[nom] = { n, appels, voix, voisins, police, attente };
    }
    console.table(bilan);
    dit(bilan['discret nuit'].voix === 0 && bilan['discret jour'].voix === 0, 'vol discret : aucun voisin n\'appelle');
    dit(bilan['bruyant nuit'].voix + bilan['bruyant soir'].voix > 0, 'vol bruyant : on appelle');
    dit(bilan['bruyant nuit'].police + bilan['bruyant soir'].police > 0, 'et quelqu\'un vient');
  },
  gardien() {
    const jouer = (prep, pendant, sec = 14) => {
      const g = partie(11, 15), { S } = g; g.go(0, 'porte'); g.joue(0.3); prep(g);
      const p = g.plan(), c = p.hall.guard.pos, e = p.exit.at; g.pose(g.moi(), LIEU.freeSpot(S, map, { ...e, x: (c.x + e.x) / 2, z: (c.z + e.z) / 2 }, e));
      const t0 = S.time.now, vus = []; g.joue(sec, (ev) => { for (const x of ev) if (x.type === 'guard_reacted' || (x.type === 'call_stopped')) vus.push(`${(S.time.now - t0).toFixed(1)}s ${x.type === 'guard_reacted' ? x.what : `appel ${x.done ? 'abouti' : 'coupé'}`}`); pendant?.(g, S.time.now - t0); });
      const guard = S.mission.units.find((u) => u.ai?.role === 'concierge'), at = p.lift.at; g.pose(g.moi(), at);
      const refus = g.sim.dispatch({ type: 'take_floor', towerId: ID, floor: 2, by: 'ascenseur' });
      return { vus, refus, guard: guard && { life: guard.life, role: guard.ai.role, name: guard.name, reaction: S.npc.minds[guard.id]?.reaction }, combat: g.all.filter((x) => x.type === 'melee' && x.attackerId === guard?.id).length, S, g };
    };
    const a = jouer(() => {}); console.log('   correct  ', a.vus, 'ascenseur :', a.refus, a.guard); dit(a.vus.join().includes('laisse') && !a.vus.join().includes('refuse') && !a.refus, 'tenue correcte : il salue et laisse monter');
    const b = jouer((g) => { g.S.player.masked = true; }); console.log('   cagoule  ', b.vus, b.refus, b.guard); dit(/refuse.*appelle.*abouti/.test(b.vus.join()) && b.refus === 'en_vue' && !b.combat, 'cagoule : il barre, puis appelle, sans se battre');
    const c = jouer((g) => { g.S.player.masked = true; }, (g, t) => { if (t > 2) g.S.player.masked = false; }); console.log('   ôtée     ', c.vus, c.refus); dit(/refuse.*laisse/.test(c.vus.join()) && !/appelle/.test(c.vus.join()) && !c.refus, 'cagoule ôtée à temps : il laisse passer');
    const d = jouer((g) => { const m = g.moi(); m.weapon = { id: 'pistolet', ammo: 8, magSize: 8, reserve: 8 }; }); console.log('   arme     ', d.vus, d.refus, d.guard); dit(/refuse.*appelle/.test(d.vus.join()), 'arme en main : pareil');
  },
  long() {
    for (const [floor, hour] of [[0, 8], [4, 17], [0, 21]]) {
      const g = partie(23 + floor, hour), { S } = g; if (hour === 21) S.homes.towers = { [ID]: { openUntil: S.time.now + 5 } };
      g.go(0, 'porte'); g.joue(0.2); if (floor) g.go(floor, 'ascenseur');
      const vus = new Set(), fige = new Map(); let max = 0, doubles = 0, bloques = 0, detail = 0, hold = 0, maxMs = 0, passages = 0;
      const p = g.plan(); g.pose(g.moi(), LIEU.freeSpot(S, map, floor ? p.ladder.at : { ...p.exit.at }, p.lift.at));
      for (let t = 0; t < 1200; t++) {
        const t1 = performance.now(); g.joue(1, (ev) => { passages += ev.filter((e) => e.type === 'unit_spawned' && e.pos.level === 10 + floor).length; hold += ev.filter((e) => e.type === 'tower_door').length; }); maxMs = Math.max(maxMs, (performance.now() - t1) / 20);
        const act = S.mission.units.filter((u) => u.life === 'actif'), here = act.filter((u) => u.faction === 'civil' && u.pos.level === 10 + floor);
        detail = Math.max(detail, act.length); max = Math.max(max, here.length);
        const ids = [...act.map((u) => S.npc.minds[u.id]?.residentId).filter(Boolean), ...S.crowd.walkers.map((w) => w.personId).filter(Boolean)];
        if (new Set(ids).size !== ids.length) { doubles++; if (doubles < 4) console.log('double', ids.filter((x, i) => ids.indexOf(x) !== i)); }
        for (const u of here) { const id = S.npc.minds[u.id]?.residentId; vus.add(id); if (S.npc.minds[u.id]?.memo.poste) continue; const k = `${u.pos.x.toFixed(1)},${u.pos.z.toFixed(1)}`, f = fige.get(u.id); if (f?.k === k) { f.n++; if (f.n === 60) { bloques++; console.log('figé', id, JSON.stringify(S.npc.minds[u.id])); } } else fige.set(u.id, { k, n: 0 }); }
      }
      console.log('   ', floor ? '4e' : 'hall', `${hour} h : ${vus.size} personnes différentes, ${passages} entrées, ${max} à la fois, ${detail} détaillées au plus, porte tenue ${hold} fois, ${S.mission.units.length} unités à la fin, ${maxMs.toFixed(2)} ms par pas au pire (moyenne d'une seconde)`);
      dit(!doubles && !bloques && detail <= 30 && vus.size >= 2, `20 minutes ${floor ? 'au 4e' : 'dans le hall'} : ni figé ni double`);
    }
  },
  divers() {
    { // Appel commencé, étage quitté.
      const g = partie(3, 20.5), { S } = g; S.homes.towers = { [ID]: { openUntil: S.time.now + 9 } }; g.go(0, 'porte'); g.S.player.masked = true;
      const p = g.plan(); g.pose(g.moi(), LIEU.freeSpot(S, map, { ...p.hall.guard.pos, x: (p.hall.guard.pos.x + p.exit.at.x) / 2, z: (p.hall.guard.pos.z + p.exit.at.z) / 2 }, p.exit.at));
      g.joue(5.5); const enCours = Object.values(S.npc.minds).some((m) => m.call); g.go(null, 'porte'); const parti = !S.homes.sheet, ev = g.joue(8);
      dit(enCours && parti && ev.some((e) => e.type === 'call_stopped' && e.done), "le gardien finit son appel quand on est ressorti");
      dit(!Object.values(S.npc.minds).some((m) => m.memo.poste) && !Object.keys(S.npc.memo).some((k) => k.startsWith('im_etage') || k.startsWith('im_monte')) && !S.npc.neighbours, 'immeuble fermé : plus rien en mémoire');
      const retour = JEU.createSim(JSON.parse(JSON.stringify(S))); let ok = true; try { for (let i = 0; i < 100; i++) retour.update(0.05); } catch (e) { ok = String(e); } dit(ok === true, `partie relue et jouée ${ok === true ? '' : ok}`);
    }
    { // Porte crochetée laissée ouverte, puis porte forcée, vues du palier.
      for (const [porte, appelle] of [['ouverte', false], ['forcee', true]]) {
        const g = partie(9, 15), { S } = g; let k = 0; const a = RES.shutFolk(tower, `${ID}/4/a`); while (!(a.some((r) => RES.isAtHome(r, S.time.now) && !RES.isAsleep(r, S.time.now))) && k++ < 9000) S.time.now += 2;
        g.go(0, 'porte'); if (!S.homes.sheet) { S.homes.towers = { [ID]: { openUntil: S.time.now + 9 } }; g.go(0, 'porte'); } g.go(4, 'ascenseur'); g.pose(g.moi(), g.plan().ladder.at);
        W.marksOf(S, `${ID}/4/b`).porte = porte; W.marksOf(S, `${ID}/4/b`).porteA = S.time.now;
        const ev = g.joue(75).filter((e) => e.type === 'neighbour_heard' || (e.type === 'call_stopped' && e.done)); console.log('   ', porte, ev.map((e) => `${e.type} ${e.cause ?? ''} ${e.calls ?? ''}`));
        dit(ev.some((e) => e.cause === 'porte') && ev.some((e) => e.type === 'call_stopped') === appelle, `porte ${porte} : remarquée, ${appelle ? 'la police est appelée' : 'sans appel'}`);
      }
    }
    { // Achat d'un appartement.
      const g = partie(4, 12), { S } = g, home = `${ID}/4/b`, p = map.properties.find((x) => x.kind !== 'maison' && x.kind !== 'local'), avant = NPC.householdOf(S, home).length;
      const old = p.homeId, t = S.estate.list[p.id]?.tenure; p.homeId = home; S.estate.list[p.id].tenure = 'proprietaire'; g.joue(2); const vide = NPC.householdOf(S, home).length;
      S.estate.list[p.id].tenure = t; g.joue(2); const apres = NPC.householdOf(S, home).length; if (old) p.homeId = old; else delete p.homeId;
      dit(avant > 0 && vide === 0 && apres === avant, `appartement acheté : ${avant} habitant, puis ${vide}, puis ${apres} quand on le rend`);
    }
  },
  debug() {
    const g = partie(3, 20.5), { S } = g; S.homes.towers = { [ID]: { openUntil: S.time.now + 9 } }; g.go(0, 'porte'); S.player.masked = true;
    const p = g.plan(); g.pose(g.moi(), LIEU.freeSpot(S, map, { ...p.hall.guard.pos, x: (p.hall.guard.pos.x + p.exit.at.x) / 2, z: (p.hall.guard.pos.z + p.exit.at.z) / 2 }, p.exit.at));
    for (let i = 0; i < 24; i++) { g.joue(0.5); const m = Object.values(S.npc.minds).find((x) => x.memo.poste), u = S.mission.units.find((x) => x.id === m?.unitId); console.log(i / 2, m?.mode, m?.reaction, m?.memo.reste, m?.memo.dit, u?.pos.x.toFixed(1), u?.pos.z.toFixed(1), u && Math.hypot(u.pos.x - g.moi().pos.x, u.pos.z - g.moi().pos.z).toFixed(1), u?.order?.type, u?.ai.mode, S.player.masked); }
  },
  cout() {
    const mes = (g, n = 600) => { const l = []; for (let i = 0; i < n; i++) { const t = performance.now(); g.joue(0.05); l.push(performance.now() - t); } l.sort((a, b) => a - b); return `médiane ${l[n >> 1].toFixed(2)}, 95 % ${l[Math.floor(n * .95)].toFixed(2)}`; };
    const g = partie(8, 12); g.pose(g.moi(), { x: tower.door.x + 3, z: tower.door.z }); g.joue(10); console.log('    rue ', mes(g)); g.go(0, 'porte'); g.joue(10); console.log('    hall', mes(g)); g.go(4, 'ascenseur'); g.joue(5); console.log('    4e  ', mes(g));
  },
  rue() {
    const g = partie(31, 20.3), { S } = g; g.pose(g.moi(), LIEU.freeSpot(S, map, { x: tower.door.x + 6, z: tower.door.z }, tower.door));
    const ev = g.joue(600), d = ev.filter((e) => e.type === 'tower_door' && e.change === 'suivie');
    console.log('    de 20 h à', RES_hour(S).toFixed(1), 'h :', d.length, 'portes tenues'); dit(d.length > 0, 'un habitant ouvre la porte, on peut le suivre');
  },
};
for (const [n, f] of Object.entries(tests)) if (!only || only === 'tout' || only === n) { console.log(`\n== ${n}`); const t = performance.now(); f(); console.log(`    ${((performance.now() - t) / 1000).toFixed(1)} s`); }
oublie(file); console.log(fautes ? `${fautes} FAUTES` : 'TOUT PASSE'); process.exit(0);
