// Touche E chez PRIMO et chez les vendeurs : le client d'abord, le vol sous T ; arme en main ou après effraction, l'ordre d'avant.
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as BIENS from ${src('property/index.ts')}; export * as JOUEUR from ${src('player/index.ts')};` });
const { JEU, TYPES, Q, LIEU, NAPPE, BIENS, JOUEUR, MONDE: W } = V, map = W.getMap(); let S, sim, fautes = 0;
const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const neuve = () => { S = JEU.createNewGame(31); sim = JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity; moi().weapon.id = 'poings'; S.resources.money = 200000; };
const attends = (id, o) => { for (let i = 0; i < 2000 && W.isVenueOpen(S, id) !== o; i++) S.time.now += 5; };
const envoie = (c) => { sim.dispatch(c); return joue(0.05); };
const VOL = (o) => o.command?.type === 'search_furniture' || /^Voler/.test(o.label);
// Comme l'interface : ses offres n'ont pas de commande, seulement `like`, et remplacent celles du jeu.
const ecran = (l) => JOUEUR.rankOffers(S, l.map(({ tier, gap, aside, ...o }) => (['use_venue', 'buy_car'].includes(o.command.type) ? { ...o, command: null, like: o.command, reason: o.reason === 'trop_cher' || o.reason === 'garage_plein' ? null : o.reason } : o)));
function voit(ou) { const l = JOUEUR.interactionsOf(S), m = JOUEUR.mainOffer(l), e = ecran(l), me = JOUEUR.mainOffer(e); console.log(`  ${ou} : ${l.map((o) => `${o === m ? '[E] ' : ''}${o.label}${o.reason ? ` (${o.reason})` : ''}${o.aside ? ' (T)' : ''}`).join(' > ') || 'rien'}`); return { l, m, me, e }; }
for (const tower of map.towers.filter((t) => t.venue)) {
  const { id } = tower, plan = NAPPE.sheetLayout(tower, 0), { venue } = plan, nom = W.venueById(map, id).name; console.log(`\n${nom}`);
  neuve(); attends(id, true); S.time.now += 60; pose(moi(), tower.door); joue(0.3); envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); joue(5);
  if (venue.shops.length > 1) { let n = 0, vols = 0; for (const { home } of venue.shops) { const cases = []; for (let x = home.interior.cx; x < home.interior.cx + home.interior.w; x++) for (let z = home.interior.cz; z < home.interior.cz + home.interior.d; z++) { const p = W.fromHome(map, home, { x: x + .5, z: z + .5 }); if (LIEU.isWalkable(S, map, Q.toCell(p))) cases.push(p); } pose(moi(), plan.exit.at); joue(0.2); pose(moi(), cases[0]); joue(0.3); if (S.homes.active?.homeId === home.id && S.homes.active.enteredBy === 'cle') n++; let ici = 0; for (const p of cases) { pose(moi(), p); const l = JOUEUR.interactionsOf(S); if (!l.some(VOL)) continue; ici++; const m = JOUEUR.mainOffer(l); if (m && VOL(m)) dit(false, `${home.id} : E vole`); } if (!ici) dit(false, `${home.id} : rien à voler`); vols += ici; } dit(n === venue.shops.length, `${n} boutiques sur ${venue.shops.length} en client, ${vols} places où l'on peut voler, jamais sous E`); continue; }
  dit(S.homes.active?.enteredBy === 'cle', 'entré en client');
  const caisses = venue.counters.filter((c) => c.use === 'manger'), carre = [];
  for (let z = plan.interior.cz; z < plan.interior.cz + plan.interior.d; z++) for (let x = plan.interior.cx; x < plan.interior.cx + plan.interior.w; x++) { const p = { ...NAPPE.ontoMap(tower, { x: x + .5, z: z + .5 }), level: 10 }; if (LIEU.isWalkable(S, map, Q.toCell(p))) carre.push(p); }
  let vols = 0, pires = 0; const armes = moi().weapon.id;
  for (const p of carre) { pose(moi(), p); const l = JOUEUR.interactionsOf(S); if (!l.some(VOL)) continue; vols++; for (const [liste, qui] of [[l, 'jeu'], [ecran(l), 'écran']]) { const m = JOUEUR.mainOffer(liste); if (m && VOL(m)) { pires++; console.log(`     ${qui} ${p.x.toFixed(1)},${p.z.toFixed(1)} : ${m.label}`); } const u = liste.findIndex((o) => (o.command ?? o.like)?.type === 'use_venue' && !o.reason), v = liste.findIndex(VOL); if (u >= 0 && v >= 0 && v < u) { pires++; console.log('     vol avant manger'); } } }
  dit(vols > 0 && !pires, `client : ${vols} places où l'on peut fouiller, jamais par défaut, toujours après manger`);
  for (const c of caisses.slice(0, 1)) {
    pose(moi(), c.pos); let r = voit(`comptoir ${c.id}, mains vides`); dit(r.m?.label === 'Manger' && r.me?.like?.type === 'use_venue', 'E : manger'); dit(r.l.some((o) => VOL(o) && o.aside && !o.reason), 'le vol reste possible sous T');
    const x = envoie(r.m.command); dit(!x.some((e) => e.type === 'command_rejected') && x.some((e) => e.type === 'venue_used') && !S.crime.cases.length, 'un appui : il mange, aucun délit'); r = voit('juste après avoir mangé'); dit(!r.m || !VOL(r.m), 'un second appui ne vole rien');
    moi().weapon.id = 'pistolet'; r = voit('arme en main'); dit(r.l.filter(VOL).every((o) => !o.aside), "arme en main : l'ordre d'avant"); moi().weapon.id = armes;
  }
  if (W.venueById(map, id).dealerId) { const d = BIENS.displayCars(S, map).find((k) => k.at.pos.level === 10); if (d) { let best = null; for (const p of carre) if (Q.distance(p, d.at.pos) < 2.4 && (!best || Q.distance(p, d.at.pos) < Q.distance(best, d.at.pos))) best = p; if (best) { pose(moi(), best); const r = voit('voiture exposée'); dit(/Voir la voiture/.test((r.m ?? r.l[0])?.label ?? ''), 'voir la voiture'); } else dit(false, 'aucune place près de la voiture'); } }
  if (id === 'corniche_salon_auto' && venue.counters[0]) { pose(moi(), venue.counters[0].pos); const r = voit('vendeur'); dit(/Voir la voiture/.test(r.me?.label ?? ''), 'vendeur : voir la voiture'); }
  neuve(); attends(id, true); attends(id, false); if (W.isVenueOpen(S, id)) continue; S.time.now += 90; pose(moi(), tower.door); joue(0.3); envoie({ type: 'enter_home', homeId: id, way: 'force' }); for (let i = 0; i < 30 && S.homes.hall; i++) joue(1);
  pose(moi(), tower.door); envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); joue(0.3); if (caisses[0]) { pose(moi(), caisses[0].pos); const r = voit('la nuit, après effraction'); dit(S.homes.active?.enteredBy !== 'cle' && !!r.m && VOL(r.m), "la nuit : l'ordre d'avant, la caisse"); }
}
for (const v of map.venues.filter((o) => !o.indoor && o.outside.length)) {
  console.log(`\n${v.name}, dehors`); neuve(); attends(v.id, true); S.time.now += 60; const c = v.outside[0]; pose(moi(), c.pos); joue(3); pose(moi(), c.pos);
  let r = voit(`comptoir ${c.id}`); dit(!r.m || !VOL(r.m), 'pas de vol par défaut'); if (v.dealerId) dit(r.me?.label === 'Voir la voiture', 'E : voir la voiture');
  const ici = c.pos, auto = S.traffic.vehicles[0]; if (auto) { auto.pos = { x: ici.x + 1.6, z: ici.z }; auto.role = 'civil'; auto.mode = 'gare'; auto.speed = 0; moi().heading = Q.headingTo(ici, auto.pos); r = voit('voiture garée à côté, regardée'); if (v.dealerId || c.use === 'manger') { dit(r.l.some(VOL) && !(r.me && VOL(r.me)), 'voler celle du parking : sous T seulement'); moi().weapon.id = 'pistolet'; r = voit('arme en main'); dit(r.l.filter(VOL).every((o) => o.aside), "voler reste sous T"); } }
}
oublie(file); console.log(fautes ? `\n${fautes} FAUTES` : '\nCOMPTOIRS : TOUT PASSE');
