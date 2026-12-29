// Vol la nuit au Salon, à PRIMO et à la Galerie : ce que le vigile a vu. node lieux.mjs [detail]
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), detail = process.argv.includes('detail');
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as CRIME from ${src('crime/index.ts')}; export * as COM from ${src('crime/common.ts')}; export * as GENS from ${src('npc/index.ts')}; export * as BIENS from ${src('property/index.ts')};` });
const { JEU, TYPES, Q, CRIME, COM, GENS, BIENS, MONDE: W } = V, map = W.getMap();
let fautes = 0; const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
/** masque ; ou : 'face' | 'dos' | 'loin' ; reste : il attend la fin de l'appel sur place. */
function vole(id, seed, { masque, ou, reste = false, sourd = false, appelle = false }) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), tower = map.towers.find((t) => t.id === id), ev = [], moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
  const joue = (s) => { const n = []; for (let i = 0; i < s * 20 - 1e-6; i++) n.push(...sim.update(0.05 + 1e-9)); ev.push(...n); return n; }, envoie = (c) => { sim.dispatch(c); return joue(0.05); };
  const pose = (u, p, h) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; if (h !== undefined) u.heading = h; };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity;
  for (const ouvert of [true, false]) for (let i = 0; i < 4000 && W.isVenueOpen(S, id) !== ouvert; i++) S.time.now += 5; S.time.now += 90; joue(0.5);
  moi().weapon.id = 'poings'; moi().hp = moi().stats.maxHp = 1e4; S.player.masked = masque;
  S.homes.towers = { ...S.homes.towers, [id]: { brokenUntil: S.time.now + 1e5 } }; pose(moi(), tower.door); envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); joue(1.1);
  const vigile = () => S.mission.units.find((u) => S.npc.minds[u.id]?.memo.lieu === 'vigile' && u.life === 'actif'), v = vigile();
  if (!v) return { S, rate: 'pas de vigile' };
  const plan = W.sheetLayout(tower, 0), venue = plan.venue, garde = v.id;
  const cars = BIENS.displayCars(S, map).filter((d) => d.dealerId === 'salon'), shop = venue.shops[0];
  const place = id === 'corniche_salon_auto' ? cars[0].at.pos : W.fromHome(map, shop.home, Q.rectCenter(shop.home.interior));
  // Le vigile, là où l'on veut qu'il soit.
  const cherche = (place) => { const near = []; for (let a = 0; a < 48; a++) for (const d of ou === 'loin' ? [14, 13, 12, 11, 10, 9] : [4, 3, 5]) near.push({ x: place.x + Math.sin(a / 48 * 6.283) * d, z: place.z + Math.cos(a / 48 * 6.283) * d, level: place.level }); return near.find((p) => W.isWalkable(S, map, Q.toCell(p).level === undefined ? { ...Q.toCell(p), level: p.level } : Q.toCell(p)) && W.lineOfSight(S, map, p, place)); }; let spot = null;
  const fige = () => { const u = S.mission.units.find((o) => o.id === garde); if (u && spot && !sourd) pose(u, spot, Math.atan2(moi().pos.x - spot.x, moi().pos.z - spot.z) + (ou === 'dos' ? Math.PI : 0)); const m = moi(); m.heading = spot ? Math.atan2(spot.x - m.pos.x, spot.z - m.pos.z) + (ou === 'dos' ? Math.PI : 0) : 0; };
  // Il téléphone pour un bruit, sans avoir rien vu.
  const muet = () => { const o = S.npc.minds[garde]; for (const k of ['vuTenue', 'vuVisage', 'vuAuto']) delete o.memo[k]; const u = S.mission.units.find((x) => x.id === garde); if (u?.ai) u.ai.lastSeen = null; delete S.crime.memo[`appelant_${garde}`]; Object.assign(o, { mode: 'alerte', reaction: 'appeler', cause: 'bruit', call: { startedAt: S.time.now, endsAt: S.time.now + 5 } }); };
  let avant = null; const refus = [], suivi = [], note = () => { const o = S.npc.minds[garde], u = S.mission.units.find((x) => x.id === garde), t = `${o?.mode}/${o?.reaction}/${o?.suspicion?.toFixed(0)}/${o?.call ? 'appel' : ''}/d${u ? Q.distance(u.pos, moi().pos).toFixed(0) : ''}`; if (suivi.at(-1) !== t && suivi.length < 40) suivi.push(t); };
  if (id === 'corniche_salon_auto') { pose(moi(), { x: place.x + 1.8, z: place.z, level: place.level }); spot = cherche(moi().pos); fige(); if (sourd) muet(); for (let i = 0; i < (sourd ? 0 : appelle ? 80 : ou === 'dos' ? 1 : 16) && !S.npc.minds[garde]?.call; i++) { fige(); joue(0.1); note(); } if (appelle && !sourd && !S.npc.minds[garde].call) { fige(); Object.assign(S.npc.minds[garde], { mode: 'alerte', reaction: 'appeler', cause: 'vue', call: { startedAt: S.time.now, endsAt: S.time.now + 5 } }); joue(0.2); } if (reste) for (let i = 0; i < 60; i++) { fige(); joue(0.1); } avant = structuredClone(S.npc.minds[garde]?.memo); refus.push(...envoie({ type: 'take_display_car', dealerId: 'salon', index: cars[0].index }).filter((e) => e.type === 'command_rejected')); }
  else {
    if (shop.shutter.length) { pose(moi(), shop.home.doorOutside); envoie({ type: 'enter_home', homeId: shop.home.id, way: 'force' }); for (let i = 0; i < 400 && S.homes.active?.enteredBy == null; i++) joue(0.05); }
    const loot = W.interiorOf(map, shop.home.id).furniture.filter((f) => f.loot && f.loot !== 'coffre')[0], but = W.fromHome(map, shop.home, Q.rectCenter(loot.rect)), pres = (() => { for (let r = 0.5; r < 3; r += 0.25) for (let a = 0; a < 16; a++) { const p = { x: but.x + Math.sin(a * 0.393) * r, z: but.z + Math.cos(a * 0.393) * r, level: but.level }; if (W.isWalkable(S, map, { ...Q.toCell(p), level: p.level })) return p; } return but; })();
    // Il fouille d'abord, le vigile de l'autre côté ; puis le vigile arrive.
    pose(moi(), pres); refus.push(...envoie({ type: 'search_furniture', index: loot.index }).filter((e) => e.type === 'command_rejected'));
    const coin = venue.spots.map((o) => o.pos).sort((x, y) => Q.distance(y, pres) - Q.distance(x, pres))[0];
    for (let i = 0; i < 160 && !ev.some((e) => e.type === 'furniture_opened'); i++) { const u = S.mission.units.find((o) => o.id === garde); if (u) pose(u, coin, Math.atan2(coin.x - pres.x, coin.z - pres.z)); joue(0.1); }
    if (sourd) muet(); else spot = cherche(pres); for (let i = 0; i < (sourd ? 0 : ou === 'dos' ? 10 : 60); i++) { fige(); joue(0.1); note(); if (S.npc.minds[garde]?.call) break; }
    if (reste) joue(8);
    pose(moi(), W.passageOf(tower, plan, 'porte')); const s = envoie({ type: 'take_floor', towerId: id, floor: null, by: 'porte' }); refus.push(...s.filter((e) => e.type === 'command_rejected'));
  }
  if (detail) console.log('   etat', suivi.join(' > '), JSON.stringify(avant));
  const m = structuredClone(S.npc.minds[garde]?.memo ?? null), debut = S.time.now; const pas = joue(20);
  const c = S.crime.cases.find((x) => x.byPlayer && (x.kind === 'vol_voiture') === (id === 'corniche_salon_auto')) ?? null, appel = ev.find((e) => e.type === 'call_stopped' && e.unitId === garde), signal = ev.filter((e) => e.type === 'described').map((e) => e.description);
  if (detail) { console.log(`   -- ${id} ${JSON.stringify({ masque, ou, reste })} refus ${refus.map((e) => e.reason)} place ${spot ? 'ok' : 'aucune'}; vigile ${JSON.stringify(m)}; appel ${JSON.stringify(appel)}; signalement ${JSON.stringify(signal)}`);
    for (const x of S.crime.cases) { console.log('     ', x.kind, x.buildingId, x.homeId, JSON.stringify(x.pos), x.steps.map((s) => s.text)); console.log('     ', x.clues.map((k) => `${k.kind} ref=${k.ref} « ${k.label} » lien=${COM.linkOf(x, k)}`)); }
    console.log('      appels', S.crime.calls.map((k) => [k.kind, k.caseId, k.pos.level])); console.log('      chaleur', ev.filter((e) => e.type === 'heat_changed' && e.delta > 0).map((e) => [e.cause, e.delta])); }
  return { S, c, appel, signal, garde, m, refus, gains: ev.filter((e) => e.type === 'heat_changed' && e.delta > 0).map((e) => `${e.cause} ${e.delta}`) };
}
const LIEUX = [['corniche_salon_auto', 'Le Salon'], ['zone_bloc_commerce_1', 'PRIMO'], ['terrasses_grande_galerie', 'La Galerie']];
export { vole, LIEUX, dit, COM, CRIME, W, map };
if (process.argv.includes('voir')) { for (const [id] of LIEUX) for (const o of [{ masque: true, ou: 'face' }, { masque: false, ou: 'face' }, { masque: false, ou: 'dos' }]) { try { const r = vole(id, 3, o); if (r.rate) console.log(id, r.rate); } catch (e) { console.log(id, e.stack.slice(0, 400)); } } oublie(file); process.exit(0); }

console.log('1. Ce que le vigile dit');
const CAS = [['cagoule, vu de près', { masque: true, ou: 'face', appelle: true }, 'tenue'], ['visage nu, vu de près', { masque: false, ou: 'face', appelle: true }, 'visage'], ['visage nu, vu de loin', { masque: false, ou: 'loin', appelle: true }, 'pas'],
  ['cagoule, appel fini avant le départ', { masque: true, ou: 'face', appelle: true, reste: true }, 'tenue'], ['visage nu, appel fini avant le départ', { masque: false, ou: 'face', appelle: true, reste: true }, 'visage'], ['entendu seulement', { masque: false, ou: 'face', sourd: true }, 'rien']];
for (const [id, nom] of LIEUX) for (const [quoi, o, attendu] of CAS) for (const seed of [3, 8]) {
  let r; try { r = vole(id, seed, o); } catch (e) { dit(false, `${nom}, ${quoi} : ${e.message}`); continue; }
  if (!r.c) { dit(false, `${nom}, ${quoi} : pas d'affaire (${r.rate ?? r.refus.map((e) => e.reason)})`); continue; }
  const temoins = r.c.clues.filter((k) => k.kind === 'temoin'), t = temoins[0], textes = r.c.steps.map((s) => s.text).join(' | '), nomme = temoins.some((k) => COM.linkOf(r.c, k)), v = r.signal.some((d) => d.face);
  const ok = attendu === 'rien' ? !temoins.length : temoins.length === 1 && t.ref === 'Le vigile' && (attendu === 'visage' ? nomme && t.label.endsWith('avoir tout vu.') : attendu === 'tenue' ? !nomme && t.label.includes('tenue') : nomme === t.label.endsWith('avoir tout vu.'));
  dit((ok || (attendu === 'pas' && !temoins.length && !r.appel)) && (attendu === 'rien' || attendu === 'pas' || !!r.appel) && (!r.signal.length || r.signal.at(-1).face === nomme), `${nom}, ${quoi} : ${temoins.map((k) => k.label).join(' / ') || 'aucun témoin'} ; ${r.appel ? 'appel abouti' : 'pas d\'appel'} ; ${r.gains} ; ${attendu === 'rien' ? textes : ''}`);
}
console.log('\n2. Le nom de la rue, un délit par quartier');
{ const { JEU: J, Q: Qu } = V, noms = new Set(map.ways.map((w) => w.name)); let n = 0;
  for (const d of map.districts) for (const [k, p] of lieuxDe(d).entries()) {
    const S = J.createNewGame(5), sim = J.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(0.05 + 1e-9);
    const ctx = J.createContext(S, 0.05), id = CRIME.openCase(ctx, { kind: 'agression', pos: p, buildingId: null, victim: { name: 'Quelqu\'un', personId: null }, bodyId: null, byPlayer: true, manIds: [], seen: false, heatPaid: false }), c = S.crime.cases.find((x) => x.id === id);
    const texte = c.steps[0].text, vrai = Qu.wayAt(map, p), pres = map.ways.map((w) => [Qu.wayGap(w, p), w.name]).sort((a, b) => a[0] - b[0])[0], nom = COM.streetName(map, c); n++;
    const ecart = Math.min(...map.ways.filter((w) => w.name === nom).map((w) => Qu.wayGap(w, p)));
    dit(texte.includes(nom) && (noms.has(nom) ? ecart <= 60 : !vrai) && (nom !== 'Grande Avenue' || pres[1] === 'Grande Avenue'), `${d.id} : « ${nom} » à ${Number.isFinite(ecart) ? ecart.toFixed(0) + ' m' : 'aucune voie proche'}${pres[1] !== nom ? ` (la plus proche : ${pres[1]}, ${pres[0].toFixed(0)} m)` : ''}`); } }
/** Deux places du quartier : sur le trottoir d'un bâtiment, l'un proche du centre, l'autre pris plus loin. */
function lieuxDe(d) { const bs = map.buildings.filter((b) => Q.districtAt(map, Q.rectCenter(b.rect)) === d.id).map((b) => Q.frontPoint ? Q.frontPoint(b, 1.5) : Q.rectCenter(b.rect)); return bs.length ? [bs[Math.floor(bs.length / 3)], bs[bs.length - 1]] : []; }
oublie(file); console.log(fautes ? `\n${fautes} FAUTES` : '\nTOUT PASSE'); process.exit(fautes ? 1 : 0);
