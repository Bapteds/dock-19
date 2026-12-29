// Actions proposées par la touche E, point par point, du hall au 4e, dans chaque appartement et dans la cour.
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')};
 export * as NAPPE from ${src('world/sheet.ts')}; export * as JOUEUR from ${src('player/index.ts')}; export * as NAIT from ${src('world/spawn.ts')}; export * as NPC from ${src('npc/index.ts')};` });
const { JEU, TYPES, Q, LIEU, NAPPE, JOUEUR, NAIT, MONDE: W } = V, map = W.getMap(), tower = map.towers.find((t) => t.id === 'corniche_bloc_immeuble_1');
const court = !process.argv.includes('--tout');
let fautes = 0; const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
const neuf = (graine = 31) => {
  const S = JEU.createNewGame(graine), sim = JEU.createSim(S);
  while (S.men.length < 3) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, 2).map((m) => m.id) });
  sim.update(0.1); S.phone.nextIncidentAt = Infinity; S.player.supplies = ['crochets', 'pied_de_biche', 'perceuse', 'sac'];
  return { S, sim };
};
let { S, sim } = neuf();
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), equipe = () => S.mission.units.filter((u) => u.faction === 'equipe');
const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
const pose = (u, p, vers) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; if (vers) u.heading = Q.headingTo(p, vers); };
const refus = (ev) => ev.find((e) => e.type === 'command_rejected');
const plan = () => NAPPE.sheetOf(S, map).plan, vrai = (r) => ({ ...NAPPE.ontoMap(tower, Q.rectCenter(r)), level: moi().pos.level }), une = (c) => ({ ...c, w: 1, d: 1 });
const envoie = (command, s = 0.05) => { sim.dispatch(command); return joue(s); };
const jour = () => { const m = S.homes.towers; delete S.homes.towers; while (W.towerDoor(S, tower) !== 'ouverte') S.time.now += 25; if (m) S.homes.towers = m; };
const sansGarde = () => { for (const u of S.mission.units) if (u.ai?.role === 'concierge') u.life = 'parti'; if (S.homes.towers?.[tower.id]) delete S.homes.towers[tower.id].guardUntil; };
const regarde = (ou, index) => { const m = JOUEUR.mainOffer(JOUEUR.interactionsOf(S)); regards++; if (m?.command?.type === 'search_furniture' && m.command.index !== index) { const plus = JOUEUR.interactionsOf(S).some((o) => o.command?.type === 'search_furniture' && o.command.index === index && !o.reason); if (plus) dit(false, `${ou} : regarde ${index}, E prend ${m.command.index}`); } };
let regards = 0, points = 0, essais = 0;
function liste(ou) {
  const all = JOUEUR.interactionsOf(S), main = JOUEUR.mainOffer(all); points++;
  console.log(`  ${ou} : ${all.map((o) => `${o === main ? '[E] ' : ''}${o.label}${o.reason ? ` (${o.reason})` : ''}${o.aside ? ' (T)' : ''}`).join(' > ') || 'rien'}`);
  // Personne de paisible n'est menacé d'un appui ; E prend le meuble regardé.
  if (main?.command?.type === 'demand' && !S.player.intent.aiming) dit(false, `${ou} : E menace sans viser`);
  for (const o of all) {
    if (o.command?.type === 'enter_home' && o.command.way === 'fenetre' && o.command.homeId.includes('/')) dit(false, `fenêtre d'appartement proposée : ${o.id}`);
    if (o.reason) continue;
    const c = structuredClone(S), autre = JEU.createSim(c); autre.dispatch(o.command); const r = refus(autre.update(0.05 + 1e-9)); essais++;
    if (r) dit(false, `${o.id} proposé puis refusé : ${r.reason}`);
  }
  return { all, main };
}
const attendu = (ou, r, re) => { if (!re.test(r.main?.label ?? '')) dit(false, `${ou} : E dit « ${r.main?.label} », attendu ${re}`); };
const calme = () => { for (const u of S.mission.units) if (u.faction !== 'equipe' && Q.isActive(u) && u.faction !== 'civil') u.life = 'parti'; S.police.heat = 0; S.police.level = 0; };

pose(moi(), tower.door, tower.center); joue(0.1); moi().heading = Q.headingTo(tower.door, tower.center);
console.log('RUE'); while (W.towerDoor(S, tower) !== 'fermee') S.time.now += 25; attendu('rue', liste('la nuit, porte fermée'), /Crocheter la porte/);
{ const rn = refus(envoie({ type: 'enter_home', homeId: tower.id, way: 'force' }, 0.3)); dit(!rn, `porte de nuit ${rn?.reason ?? ''}`); liste('la nuit, porte qui cède'); joue(15); dit(W.towerDoor(S, tower) === 'forcee', 'porte forcée'); moi().heading = Q.headingTo(moi().pos, tower.center); attendu('rue', liste('la nuit, porte forcée'), /Entrer/); }
jour(); attendu('rue', liste('le jour'), /Entrer dans/);
let r = refus(envoie({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'porte' })); dit(!r && S.homes.sheet?.floor === 0, `entré ${r?.reason ?? ''}`);
for (let f = 0; f <= tower.floors; f++) {
  if (f === 1) { liste('hall, gardien fâché'); sansGarde(); }
  if (f) { const e = plan().stairs; pose(moi(), e.at, vrai(e.rect)); moi().hp = moi().stats.maxHp; const x = refus(envoie({ type: 'take_floor', towerId: tower.id, floor: f, by: 'escalier' })); if (x || S.homes.sheet?.floor !== f) { dit(false, `étage ${f} : ${x?.reason}`); break; } }
  const p = plan(); console.log(NAPPE.floorName(f).toUpperCase());
  const va = (ou, at, vers, re) => { pose(moi(), at, vers); joue(0.05); if (!S.homes.sheet) { dit(false, `${ou} : étage perdu`); return; } moi().heading = Q.headingTo(moi().pos, vers); const x = liste(ou); if (re) attendu(ou, x, re); return x; };
  va('ascenseur', p.lift.at, vrai(p.lift.rect), /Ascenseur/); va('escalier', p.stairs.at, vrai(p.stairs.rect), f < tower.floors ? /Monter/ : /Descendre/);
  if (p.exit) va('porte de la rue', p.exit.at, vrai(une(p.exit.cell)), /Sortir de l'immeuble/); if (p.back) va('porte de la cour', p.back.at, vrai(une(p.back.cell)), /cour/); if (p.ladder) va('échelle', p.ladder.at, vrai(une(p.ladder.cell)), /échelle/);
  for (const g of S.mission.units.filter((u) => u.faction === 'civil' && Q.isActive(u) && u.pos.level === moi().pos.level).slice(0, 2)) va(`près de ${g.name} (${g.enemy}/${g.ai?.role})`, LIEU.freeSpot(S, map, g.pos, g.pos), g.pos);
  for (const { id, home, open } of p.flats) {
    const lettre = id.split('/').slice(1).join('/');
    va(`porte ${lettre}${open ? '' : ' fermée'}`, home.doorOutside, vrai(une(home.door)), open ? /Crocheter|Entrer|clé/ : /Personne/);
    if (!open) continue;
    const e = JOUEUR.interactionsOf(S).find((o) => o.command?.type === 'enter_home' && !o.reason);
    if (!e) { dit(false, `${lettre} : aucune entrée`); continue; }
    const retour = structuredClone(S), rx = refus(envoie({ type: 'enter_home', homeId: id, way: 'force' })); if (rx) { dit(false, `${lettre} forcer : ${rx.reason}`); continue; }
    liste(`${lettre}, porte qui cède`); for (let i = 0; i < 40 && !S.homes.active?.enteredBy; i++) { joue(0.5); }
    if (!S.homes.active?.enteredBy) { dit(false, `${lettre} : porte jamais ouverte`); continue; }
    const meubles = W.interiorOf(map, id).furniture;
    const dedans = Q.rectCenter({ ...home.door, w: 1, d: 1 }), r0 = home.interior, seuil = { x: Math.min(r0.cx + r0.w - .5, Math.max(r0.cx + .5, dedans.x)), z: Math.min(r0.cz + r0.d - .5, Math.max(r0.cz + .5, dedans.z)) };
    va(`${lettre}, seuil`, W.fromHome(map, home, seuil), W.fromHome(map, home, { x: r0.cx + r0.w / 2, z: r0.cz + r0.d / 2 }));
    // Un habitant qui se bat retire les meubles de la touche, exprès. On le constate, on l'écarte, puis chaque meuble doit répondre.
    const agite = S.mission.units.filter((u) => u.faction === 'civil' && u.ai?.mode === 'combat' && u.pos.level === moi().pos.level && u.life === 'actif');
    if (agite.length) { console.log(`  ${lettre} : ${agite.map((u) => u.name).join(', ')} se bat, écarté pour essayer les meubles`); for (const u of agite) u.life = 'parti'; if (JOUEUR.underThreat(S)) dit(false, `${lettre} : encore menacé sans lui`); }
    for (const m of meubles.filter((x) => x.loot)) {
      const c = Q.rectCenter(m.rect); let best = null, g = 9;
      for (let x = r0.cx; x < r0.cx + r0.w; x++) for (let z = r0.cz; z < r0.cz + r0.d; z++) { const q = { x: x + .5, z: z + .5 }, real = W.fromHome(map, home, q); const d = Q.rectDistance(q, m.rect); if (d < g && LIEU.isWalkable(S, map, Q.toCell(real)) && LIEU.lineOfSight(S, map, real, W.fromHome(map, home, c))) { g = d; best = real; } }
      if (!best) { const u = moi(), la = { ...u.pos }; let pres = 99; for (let x = r0.cx; x < r0.cx + r0.w; x++) for (let z = r0.cz; z < r0.cz + r0.d; z++) { const ici = Q.rectDistance({ x: x + .5, z: z + .5 }, m.rect); if (ici >= pres) continue; const q = { ...W.fromHome(map, home, { x: x + .5, z: z + .5 }), level: la.level }; if (!LIEU.isWalkable(S, map, Q.toCell(q))) continue; pose(u, q, W.fromHome(map, home, c)); if (JOUEUR.interactionsOf(S).some((o) => o.command?.type === 'search_furniture' && o.command.index === m.index && !o.reason)) { best = q; pres = ici; } } pose(u, la); }
      if (best) va(`${lettre}, ${m.loot}`, best, W.fromHome(map, home, c), /Fouiller|Vider|Ouvrir le coffre|Couper|Exiger/), regarde(`${lettre}, ${m.loot}`, m.index); else dit(false, `${lettre}, ${m.loot} : aucune place d'où le fouiller`);
    }
    const w0 = Q.rectCenter({ ...home.window, w: 1, d: 1 }), win = { x: Math.min(r0.cx + r0.w - .5, Math.max(r0.cx + .5, w0.x)), z: Math.min(r0.cz + r0.d - .5, Math.max(r0.cz + .5, w0.z)) };
    va(`${lettre}, fenêtre`, W.fromHome(map, home, win), W.fromHome(map, home, w0));
    // Fouille, puis retour au palier et tous les passages pendant le vol.
    const m0 = JOUEUR.interactionsOf(S).find((o) => o.command?.type === 'search_furniture' && !o.reason); if (m0) { envoie(m0.command, 0.3); liste(`${lettre}, fouille en cours`); joue(12); liste(`${lettre}, meuble ouvert`); }
    va(`${lettre}, ressorti`, home.doorOutside, vrai(p.stairs.rect)); va(`${lettre}, échelle pendant le vol`, p.ladder.at, vrai(une(p.ladder.cell)), /échelle/);
    // État d'avant le vol, pour l'appartement suivant.
    for (const k of Object.keys(S)) delete S[k]; Object.assign(S, retour);
  }
}
if (S.homes.sheet?.floor) {
  const l = plan().ladder; pose(moi(), l.at, vrai(une(l.cell))); envoie({ type: 'take_floor', towerId: tower.id, floor: null, by: 'echelle' });
  dit(!S.homes.sheet, 'descendu dans la cour'); console.log('COUR'); liste("pied de l'échelle");
  pose(moi(), tower.door, tower.center); joue(0.1);
}

// Ce qui suit d'un étage à l'autre : corps, sac, arme, cagoule, hommes ; sa marche, au clavier ; un blessé porté.
console.log('\nCE QUI SUIT');
({ S, sim } = neuf(7)); jour();
{
  const boss = moi(), amis = equipe().filter((u) => u !== boss);
  pose(boss, tower.door, tower.center); amis.forEach((a, i) => pose(a, LIEU.freeSpot(S, map, { x: tower.door.x + (i ? 1.5 : -1.5), z: tower.door.z }, tower.door))); joue(0.2);
  const mort = NAIT.spawnEnemy(JEU.createContext(S, 0.05), S.mission, 'habitant', 'habitant', LIEU.freeSpot(S, map, tower.door, tower.door), null, tower.door);
  mort.life = 'mort'; mort.hp = 0; mort.action = 'mort'; const corps = { id: S.nextId++, unitId: mort.id, name: 'Paul', model: mort.model, pos: { ...mort.pos }, homeId: null, vehicleId: null, byPlayer: true, diedAt: S.time.now }; S.npc.bodies.push(corps);
  S.player.bag.push({ id: S.nextId++, kind: 'bijoux', value: 90, takenAt: S.time.now }); S.player.masked = true; S.phone.nextIncidentAt = Infinity;
  const e0 = envoie({ type: 'carry_body', bodyId: corps.id }); dit(!refus(e0) && S.player.bodyId === corps.id, `corps porté ${refus(e0)?.reason ?? ''}`);
  moi().heading = Q.headingTo(moi().pos, tower.center); liste('rue, corps dans les bras');
  const note = () => JSON.stringify([S.player.bag, S.player.weapons, S.player.slot, S.player.masked, S.player.outfit, S.player.magazines]), avant = note();
  let x = refus(envoie({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'porte' }, 0.1)); dit(!x, `entré avec le corps ${x?.reason ?? ''}`);
  for (const [f, by] of [[3, 'ascenseur'], [4, 'escalier'], [3, 'escalier']]) {
    const w = W.passageOf(tower, plan(), by); sansGarde(); pose(moi(), w); x = refus(envoie({ type: 'take_floor', towerId: tower.id, floor: f, by }, 0.05)); for (const k of S.mission.units) if (k.faction === 'civil' && k.life === 'actif') k.life = 'parti';
    joue(12); const u = S.mission.units.find((k) => k.id === corps.unitId);
    if (!u) console.log('  corps', JSON.stringify(corps), S.npc.bodies.length, S.mission.units.map((k) => k.id + k.life + k.pos.level).join(' '), mort.life);
    dit(!x && corps.pos.level === 10 + f && u?.pos.level === 10 + f && Q.distance(corps.pos, moi().pos) < 0.5, `corps au ${f}e : corps ${corps.pos.level}, forme ${u?.pos.level} ${x?.reason ?? ''}`);
    dit(note() === avant, 'sac, arme, tenue et cagoule gardés'); dit(equipe().length === 3 && equipe().every((k) => k.pos.level === 10 + f), `trois au ${f}e : ${equipe().map((k) => k.pos.level)}`);
  }
  liste('escalier, corps dans les bras'); envoie({ type: 'drop_body' }, 0.3);
  dit(corps.pos.level === 13 && S.mission.units.find((k) => k.id === corps.unitId)?.pos.level === 13, `corps posé au 3e, niveau ${corps.pos.level}`); liste(`corps à ses pieds, ${S.npc.bodies.length} en mémoire`);
  // Un ami à terre, porté jusqu'en bas.
  const ami = equipe().find((k) => k !== moi()); ami.life = 'a_terre'; ami.stabilized = true; ami.downTimeLeft = null; pose(ami, LIEU.freeSpot(S, map, moi().pos, moi().pos)); liste('ami à terre');
  envoie({ type: 'order', unitIds: [moi().id], order: { type: 'porter', targetId: ami.id } }, 1.5); dit(moi().carrying === ami.id, 'ami porté'); pose(moi(), plan().lift.at); liste('ascenseur, ami porté');
  envoie({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'ascenseur' }, 0.2); dit(ami.pos.level === 10 && moi().carrying === ami.id, `ami porté au hall, niveau ${ami.pos.level}`);
  pose(moi(), plan().exit.at); envoie({ type: 'take_floor', towerId: tower.id, floor: null, by: 'porte' }, 0.2); dit(!ami.pos.level && moi().carrying === ami.id, `ami porté dans la rue, niveau ${ami.pos.level}`);
  x = refus(envoie({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'porte' }, 0.2)); dit(!x && ami.pos.level === 10, `ami porté, de nouveau dans le hall, niveau ${ami.pos.level} ${x?.reason ?? ''}`);
}
console.log('\nMARCHE');
({ S, sim } = neuf(9)); jour();
pose(moi(), tower.door); joue(0.1); envoie({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'porte' });
const va = (x, z, run) => sim.dispatch({ type: 'player_intent', intent: { ...JOUEUR.idleIntent(), move: { x, z }, run } });
{
  // Touche tenue vers l'escalier, étage après étage, puis vers la cabine à l'autre bout.
  let bruits = 0; const face = () => { const a = moi().pos, b = vrai(plan().stairs.rect), d = Q.distance(a, b); return [(b.x - a.x) / d, (b.z - a.z) / d]; };
  sansGarde(); pose(moi(), plan().stairs.at); va(...face(), true); joue(0.3);
  const suite = []; for (let i = 0; i < 4; i++) { const o = JOUEUR.mainOffer(JOUEUR.interactionsOf(S)); suite.push(o?.label); bruits += envoie(o.command, 0.2).filter((e) => e.type === 'noise_made' && e.cause === 'pas' && e.unitId === moi().id).length; }
  dit(S.homes.sheet?.floor === 4, `quatre appuis en courant : ${suite.join(' > ')}, ${bruits} bruits de pas`);
  const bas = []; for (let i = 0; i < 4; i++) { const o = JOUEUR.mainOffer(JOUEUR.interactionsOf(S)); bas.push(o?.label); envoie(o.command, 0.2); } dit(S.homes.sheet?.floor === 0, `et quatre pour redescendre : ${bas.join(' > ')}`);
}
for (let f = 0; f <= 4; f++) {
  if (f) { sansGarde(); pose(moi(), plan().lift.at); envoie({ type: 'take_floor', towerId: tower.id, floor: f, by: 'ascenseur' }, 0.1); }
  for (const by of TYPES.FLOOR_WAYS) {
    const at = W.passageOf(tower, plan(), by); if (!at) continue;
    let libres = 0, pire = 9; for (let k = 0; k < 16; k++) { pose(moi(), at); const a = k * Math.PI / 8; va(Math.sin(a), Math.cos(a), false); joue(0.6); const d = Q.distance(moi().pos, at); if (d > 1) libres++; pire = Math.min(pire, d);
      // D'où qu'il finisse, il en repart.
      const la = { ...moi().pos }; const v = Q.headingTo(la, at); if (d > .3) { va(Math.sin(v), Math.cos(v), false); joue(0.3); if (Q.distance(moi().pos, la) < 0.2) dit(false, `${f}/${by} : coincé après la direction ${k}`); } }
    if (libres < 4) console.log('   ETAT', by, JSON.stringify({ vie: moi()?.life, hp: moi()?.hp, statut: S.player.status, rendu: S.player.memo.rendu, action: moi()?.action, ordre: moi()?.order, porte: moi()?.carrying, veh: moi()?.vehicleId, police: S.police.level, issue: S.mission?.outcome, tel: S.phone.out, appel: S.phone.call?.contactId, serrure: S.homes.active?.homeId, trip: S.homes.trips?.length }), JSON.stringify(S.mission.units.filter((u) => u !== moi() && u.pos.level === moi().pos.level).map((u) => [u.name, u.faction, u.ai?.mode, Q.distance(u.pos, moi().pos).toFixed(1)])));
    dit(libres >= 4, `${NAPPE.floorName(f)}, ${by} : ${libres} directions libres sur 16`);
  }
  va(0, 0, false); pose(moi(), plan().stairs.at); const b = plan().lift.at; const a = { ...moi().pos };
  // Tout droit : un salon en travers arrête, c'est noté. En le contournant : jamais coincé, détour court.
  const marche = (route) => { let t = 0, fixe = 0, q = { ...moi().pos }, long = 0; for (const p of route) while (Q.distance(moi().pos, p) > (p === route.at(-1) ? 0.5 : 0.3)) { const h = Q.headingTo(moi().pos, p); va(Math.sin(h), Math.cos(h), true); joue(0.1); t += 0.1; const d = Q.distance(q, moi().pos); long += d; fixe = d < 0.03 ? fixe + 1 : 0; q = { ...moi().pos }; if (fixe >= 8 || t > 12) return { t, long, ok: false }; } return { t, long, ok: true }; };
  const droit = marche([b]); if (!droit.ok) console.log(`  ${NAPPE.floorName(f)} : tout droit, arrêté à ${Q.distance(moi().pos, b).toFixed(1)} m de l'ascenseur`);
  va(0, 0, false); joue(0.3); pose(moi(), a); const route = LIEU.findPath(S, map, a, b), tour = route && marche([...route, b]), net = Q.distance(a, b);
  dit(!!tour?.ok && tour.long < net * 1.5 + 1, `${NAPPE.floorName(f)} : de l'escalier à l'ascenseur en ${tour?.t.toFixed(1)} s, ${tour?.long.toFixed(1)} m pour ${net.toFixed(1)} m à vol d'oiseau`); va(0, 0, false);
}
// Un bien relié à l'appartement 2/b : à vendre, puis à lui.
{
  const id = `${tower.id}/2/b`, def = { ...map.properties.find((p) => p.kind === 'appartement'), id: 'essai_appart', buildingId: tower.id, homeId: id, door: { ...tower.door } }; map.properties.push(def); S.unlocks.push('immobilier');
  S.estate.list.essai_appart = structuredClone(Object.values(S.estate.list)[0]); Object.assign(S.estate.list.essai_appart, { tenure: 'aucune' }); S.player.supplies.push('crochets');
  sansGarde(); pose(moi(), plan().lift.at); envoie({ type: 'take_floor', towerId: tower.id, floor: 2, by: 'ascenseur' }, 0.1); for (const k of S.mission.units) if (k.faction === 'civil' && k.life === 'actif') k.life = 'parti';
  const { home } = plan().flats.find((f) => f.id === id); pose(moi(), home.doorOutside, vrai(une(home.door))); joue(0.05); console.log('\nBIEN'); attendu('à vendre', liste('2/b à vendre'), /Crocheter/);
  S.estate.list.essai_appart.tenure = 'achete'; joue(1); attendu('à lui', liste('2/b à lui'), /planque/i);
  const but = W.fromHome(map, home, Q.rectCenter({ ...home.door, w: 1, d: 1 })), sens = Q.headingTo(moi().pos, but); va(Math.sin(sens), Math.cos(sens), false); { const t = [], mp = () => { const q = NAPPE.ontoPlan(tower, moi().pos); return `${q.x.toFixed(2)},${q.z.toFixed(2)}`; }; t.push(mp()); for (let i = 0; i < 18; i++) { joue(0.05); t.push(mp()); } console.log('  trajet', JSON.stringify(home.door), t.join(' '), 'niveau', moi().pos.level, moi().life, S.player.status.kind); } va(0, 0, false); dit(W.inHome(map, home, moi().pos), 'chez lui, il entre en marchant'); liste('2/b, dedans, chez lui');
  if (W.inHome(map, home, moi().pos)) { va(-Math.sin(sens), -Math.cos(sens), false); joue(0.9); va(0, 0, false); dit(!W.inHome(map, home, moi().pos), 'et il en ressort'); } S.estate.list.essai_appart.tenure = 'aucune'; map.properties.pop(); delete S.estate.list.essai_appart;
}
// Une maison ordinaire : tous ses meubles, puis deux meubles à portée regardés l'un après l'autre.
console.log('\nMAISON');
{
  ({ S, sim } = neuf(5)); jour(); let paires = 0;
  for (const home of map.homes.filter((h) => h.kind === 'logement').slice(0, 4)) {
    pose(moi(), home.doorOutside, Q.rectCenter(home.interior)); joue(0.1); moi().heading = Q.headingTo(moi().pos, Q.rectCenter(home.interior)); liste(`${home.id}, porte`);
    const x = refus(envoie({ type: 'enter_home', homeId: home.id, way: 'force' })); if (x) { console.log(`  ${home.id} : ${x.reason}`); continue; }
    for (let i = 0; i < 40 && !S.homes.active?.enteredBy; i++) joue(0.5); if (!S.homes.active?.enteredBy) { dit(false, `${home.id} fermée`); continue; }
    const r0 = home.interior, F = W.interiorOf(map, home.id).furniture.filter((f) => f.loot);
    for (const m of F) {
      const c = Q.rectCenter(m.rect); let best = null, g = 9;
      for (let x = r0.cx; x < r0.cx + r0.w; x++) for (let z = r0.cz; z < r0.cz + r0.d; z++) { const q = { x: x + .5, z: z + .5 }, d = Q.rectDistance(q, m.rect); if (d < g && LIEU.isWalkable(S, map, Q.toCell(q)) && LIEU.lineOfSight(S, map, q, c)) { g = d; best = q; } }
      if (!best) continue; pose(moi(), best, c); liste(`${home.id}, ${m.loot}`); regarde(`${home.id}, ${m.loot}`, m.index);
    }
    // Sur chaque case d'où l'on atteint deux meubles.
    for (let x = r0.cx; x < r0.cx + r0.w; x++) for (let z = r0.cz; z < r0.cz + r0.d; z++) { const q = { x: x + .5, z: z + .5 }; if (!LIEU.isWalkable(S, map, Q.toCell(q))) continue; pose(moi(), q);
      const l = JOUEUR.interactionsOf(S).filter((o) => o.command?.type === 'search_furniture' && !o.reason); if (l.length < 2) continue;
      let vu = null; for (const o of l) { moi().heading = Q.headingTo(q, o.pos); const ray = F.find((f) => { for (let d = 0; d <= 1.8; d += .05) { const p = { x: q.x + Math.sin(moi().heading) * d, z: q.z + Math.cos(moi().heading) * d }, h = F.find((k) => l.some((j) => j.command.index === k.index) && Q.inRect(p, k.rect)); if (h) return h === f; } return false; }); const but = ray?.index ?? o.command.index;
        const m = JOUEUR.mainOffer(JOUEUR.interactionsOf(S), vu); paires++; if (m?.command?.type === 'search_furniture' && m.command.index !== but) dit(false, `${home.id} : ${m.id} au lieu de ${but}`); vu = m?.id ?? null; } }
    pose(moi(), tower.door); joue(3); S.homes.active = null;
  }
  dit(paires > 0, `${paires} regards entre deux meubles d'une maison, E suit le regard`);
}
({ S, sim } = neuf(9)); jour(); pose(moi(), tower.door); joue(0.1); envoie({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'porte' }); sansGarde(); pose(moi(), plan().lift.at); envoie({ type: 'take_floor', towerId: tower.id, floor: 4, by: 'ascenseur' }, 0.1);
// Un policier sur la même verticale, à un autre étage : ni menace, ni reddition, ni arrestation, dans les deux sens.
{
  const rend = () => JEU.checkCommand(S, { type: 'surrender' }), c = NAIT.spawnEnemy(JEU.createContext(S, 0.05), S.mission, 'agent', 'police', tower.door, null, tower.door), ici = moi().pos.level;
  S.police.level = 2; S.police.heat = 60;
  const sur = (level) => { pose(c, { x: moi().pos.x, z: moi().pos.z, ...(level ? { level } : {}) }); c.ai.lastSeen = { unitId: moi().id, at: S.time.now, pos: { ...moi().pos } }; };
  const pris = () => { const ctx = JEU.createContext(structuredClone(S), 0.05, [], [{ type: 'player_caught', byId: c.id, pos: { ...moi().pos } }]); JOUEUR.stepPlayer(ctx); return ctx.state.player.status.kind === 'arrete' || ctx.state.player.memo.prise !== undefined; };
  for (const [ou, level] of [['la rue', 0], ['le hall', 10], ['le 3e', 13]]) { sur(level); dit(!JOUEUR.underThreat(S) && rend() === 'inutile' && !pris(), `moi au ${ici - 10}e, policier dans ${ou} : ni menace, ni reddition, ni arrestation`); }
  sur(ici); dit(rend() === null && pris(), 'même étage : il peut m\'arrêter');
  sur(0); const debut = S.time.now; for (let i = 0; i < 12; i++) { c.pos = { x: moi().pos.x, z: moi().pos.z }; c.path = []; joue(1); } dit(S.player.status.kind === 'libre' && S.time.now > debut + 11, 'douze secondes au-dessus de lui : toujours libre');
  S.mission.units = S.mission.units.filter((u) => u === c || u.faction === 'equipe'); const p4 = { ...plan().stairs.at };
  for (const [ou, level] of [['la rue', 0], ['le hall', 10]]) { moi().pos = { x: p4.x, z: p4.z, ...(level ? { level } : {}) }; sur(14); dit(!JOUEUR.underThreat(S) && rend() === 'inutile' && !pris(), `moi dans ${ou}, policier au 4e : rien non plus`); }
  moi().pos = p4; const car = S.traffic.vehicles.find((v) => v.role === 'equipe') ?? S.traffic.vehicles[0];
  if (car) { const o = { ...car.pos }, role = car.role; car.role = 'equipe'; car.pos = { x: p4.x, z: p4.z }; S.player.bodyId = null; dit(JEU.checkCommand(S, { type: 'trunk_body', vehicleId: car.id }) === 'hors_de_portee', "coffre d'une voiture sous l'étage : hors de portée"); car.pos = o; car.role = role; } else console.log('  coffre : aucune voiture pour essayer');
}
for (const p of [...map.services.map((s) => [s.id, s.pos]), ...map.shops.map((s) => [s.id, s.door])]) { const q = NAPPE.ontoPlan(tower, p[1]); if (Q.rectDistance(q, tower.rect) < 3) console.log(`  à portée à travers le plancher : ${p[0]}`); }
oublie(file); console.log(`\n${points} points, ${essais} actions essayées. ${fautes ? `${fautes} FAUTES` : 'TOUT PASSE'}`); process.exit(fautes ? 1 : 0);
