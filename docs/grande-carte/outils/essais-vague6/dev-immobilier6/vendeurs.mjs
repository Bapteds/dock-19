import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('core/sim.ts')}; export * as TYPES from ${src('core/types.ts')}; export * as Q from ${src('core/query.ts')}; export * as LIEU from ${src('core/world/geometry.ts')};
 export * as NAPPE from ${src('core/world/sheet.ts')}; export * as BIEN from ${src('core/property/index.ts')}; export * as VEND from ${src('core/property/dealers.ts')}; export * as VILLE from ${src('core/city/index.ts')}; export { createSaveStore } from ${src('save/index.ts')};
 export * as ECO from ${src('core/economy/index.ts')}; export * as COMBAT from ${src('core/combat/index.ts')}; export * as CHOC from ${src('core/traffic/damage.ts')}; export * as TRAF from ${src('core/traffic/index.ts')}; export { buildTowers, quarterPlanOf } from ${src('core/world/quarters.ts')}; export { ESTATE } from ${src('data/index.ts')};` });
const { JEU, TYPES, Q, NAPPE, BIEN, VEND, VILLE, ECO, TRAF, ESTATE, VEHICLES, COMBAT, CHOC, MONDE: W } = V, map = W.getMap();
const mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
let fautes = 0; const dit = (ok, t, plus = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}${plus !== '' && plus !== null ? ` : ${plus}` : ''}`); };
let S, sim; const joue = (s) => { const all = []; for (let i = 0; i < Math.round(s * 20); i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
const pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const NEUVES = ['test_drive', 'take_display_car', 'sell_wreck'];
const branche = (await import('node:fs')).readFileSync(`${ROOT}src/core/sim.ts`, 'utf8').includes("'test_drive'");
let vus = [];
const fait = (c) => {
  if (NEUVES.includes(c.type) && !branche) { const ctx = JEU.createContext(S, 0.05), r = BIEN.applyShowroom(ctx, c); vus = ctx.events; return r; }
  sim.dispatch(c); vus = joue(0.05); return vus.find((e) => e.type === 'command_rejected')?.reason ?? null;
};
const a = (h) => { while (Math.floor(VILLE.clockOf(S.time.now).hour) !== h) S.time.now += 10; };
const range = () => { const k = S.player.weapons.indexOf(null); if (k < 0) console.log('note  aucun emplacement vide'); else sim.dispatch({ type: 'player_weapon', slot: k }); joue(0.1); };
const neuve = (graine) => {
  S = JEU.createNewGame(graine); sim = JEU.createSim(S); S.resources.money = 500000; S.unlocks.push('garage_planque'); S.phone.nextIncidentAt = Infinity;
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity; a(11); range();
};
const va = (id) => { pose(VEND.counterOf(S, map, id) ?? { x: 0, z: 0 }); joue(1.1); };
const cars = () => S.traffic.vehicles, essai = () => S.estate.testDrive, L = 'auto_lilas';
const gare = (v, p) => { Object.assign(v, { speed: 0, goal: null, input: { throttle: 0, steer: 0, brake: false } }); v.pos = { ...p }; v.prevPos = { ...p }; const u = moi(); if (u.vehicleId === v.id) u.pos = { ...p }; };
const LOIN = { ...map.hideout.vehicleSpawn.pos };

console.log(`commandes ${branche ? 'par sim.ts' : 'appelées directement, sim.ts ne les passe pas encore'}`);
neuve(5); dit(!S.estate.dealers, 'rien en mémoire avant la première visite'); va(L);
const st = () => S.estate.dealers[L]; dit(st()?.forSale.length === 6 && !S.estate.dealers.salon, 'stock né à la visite', st()?.forSale.map((o) => `${o.model} ${o.price} $ (${o.wear})`).join(', '));
dit(W.isWalkable(S, map, Q.toCell(VEND.counterOf(S, map, L))) && VEND.displayCars(S, map).length === 6, 'comptoir libre, 6 voitures exposées');
// Acheter.
S.finance.dirty = 1000; let o = { ...st().forSale[0] }, m = S.resources.money, r = fait({ type: 'buy_car', index: 0, place: 'planque', dealerId: L }), car = S.garage.at(-1);
dit(r === null && car.model === o.model && car.origin === 'achetee' && car.hp < VEHICLES[o.model].hp && st().forSale.length === 5, 'occasion achetée', r ?? `${o.price} $, dont 1000 sales, vie ${car.hp} sur ${VEHICLES[o.model].hp}`);
dit(m - S.resources.money === o.price - 1000 && S.finance.dirty === 0, 'argent sale accepté, en premier');
const worth = Math.round(VEHICLES[car.model].value * ESTATE.cars.priceMult * ESTATE.resaleShare), re = BIEN.resaleOf(S, car, worth * 2);
dit(re.clean + re.dirty === o.price && re.dirty === 1000, 'réparée, elle ne rend jamais plus que son prix, et 1000 restent sales', JSON.stringify(re));
S.garage.at(-1).hp = VEHICLES[car.model].hp; const vend = ECO.vehiclePrices(S, car.id).sell; console.log(`note  economy revend aujourd'hui ${vend} $ pour ${o.price} $ payés`);
a(21); r = fait({ type: 'buy_car', index: 0, place: 'planque', dealerId: L }); dit(r === 'pas_encore_disponible', 'fermé la nuit', r); a(11);
S.police.level = 1; dit(BIEN.checkShowroom(S, { type: 'test_drive', dealerId: L, index: 1 }) === 'pas_au_calme', 'essai refusé si recherché'); S.police.level = 0; S.police.heat = 0;
// Essayer et rendre.
S.resources.money = 500000; joue(0.5); r = fait({ type: 'test_drive', dealerId: L, index: 1 }); let t = essai(), v = cars().find((x) => x.id === t?.vehicleId);
dit(r === null && v && moi().vehicleId === v.id && v.seats[0] === moi().id && v.seats[1] === t.sellerId && t.until - S.time.now > 118, 'essai : au volant, vendeur à côté, 120 s', r);
if (v) {
  dit(VEND.displayCars(S, map).length === 4, 'sa place est vide'); const p0 = { ...v.pos };
  for (let i = 0; i < 6; i++) { sim.dispatch({ type: 'drive', vehicleId: v.id, input: { throttle: 1, steer: 0, brake: false } }); joue(0.5); } dit(Q.distance(v.pos, p0) > 8, 'elle roule', `${Q.distance(v.pos, p0).toFixed(0)} m`);
  sim.dispatch({ type: 'drive', vehicleId: v.id, input: { throttle: 0, steer: 0, brake: false } });
  gare(v, LOIN); joue(1); dit(fait({ type: 'test_drive', dealerId: L, index: 1 }) === 'hors_de_portee', 'pas rendue loin de là'); dit(essai() && !v.stolen, 'toujours en essai');
  gare(v, t.back); joue(0.2); v.hp = VEND.hpOf(st().forSale[1]) - 30; const cost = BIEN.testDamage(S); m = S.resources.money; r = fait({ type: 'test_drive', dealerId: L, index: 1 });
  dit(r === null && !essai() && !cars().includes(v) && moi().vehicleId === null && m - S.resources.money === cost && st().forSale.length === 5, 'rendue : seule la casse se paie', r ?? `${cost} $`);
  const ev = joue(24); dit(!S.mission.units.some((u) => u.memo.essai && u.life === 'actif'), 'le vendeur est rentré'); dit(S.police.heat === 0, 'aucune recherche');
}
// L'heure passe, garée à sa place : rendue seule.
va(L); r = fait({ type: 'test_drive', dealerId: L, index: 0 }); joue(119); const seul = [...joue(3)]; dit(!essai() && seul.some((e) => e.type === 'test_drive_changed' && e.change === 'rendue'), "à l'heure, sur sa place : rendue d'elle-même", r);
// Essayer et garder, avec un rechargement au milieu.
va(L); r = fait({ type: 'test_drive', dealerId: L, index: 2 }); t = essai(); dit(r === null, 'nouvel essai', r); const modele = st().forSale[2].model;
v = cars().find((x) => x.id === t.vehicleId); gare(v, LOIN); joue(60);
await V.createSaveStore().save('auto', S); const lu = await V.createSaveStore().load('auto'); dit(lu.status === 'ok', 'enregistré en plein essai', lu.error ?? '');
if (lu.status === 'ok') { S = lu.file.state; sim = JEU.createSim(S); dit(JSON.stringify(BIEN.resaleOf(S, { id: car.id }, 1e6)) === JSON.stringify(re), 'prix payé gardé après rechargement'); joue(1); v = cars().find((x) => x.id === t.vehicleId);
  dit(essai() && Math.abs(essai().until - t.until) < 1e-6 && v && v.seats[0] === moi().id && v.seats[1] === t.sellerId, "rechargé : toujours au volant, le vendeur à côté, même heure"); }
let ev = joue(75); dit(essai() && !v.stolen, "30 s de grâce après l'heure"); ev = joue(20);
dit(!essai() && v.stolen && v.wanted && ev.some((e) => e.type === 'test_drive_changed' && e.change === 'volee') && S.police.heat > 0 && S.crime.cases.some((c) => c.kind === 'vol_voiture' && c.byPlayer), 'gardée : volée, recherchée, une affaire', `recherche ${S.police.heat.toFixed(1)}`);
dit(!st().forSale.some((x, i) => i === 2 && x.model === modele && st().forSale.length === 5) && st().theftAt > S.time.now, "retirée de la vente, le vendeur se méfie", `${((st().theftAt - S.time.now) / 1440).toFixed(1)} jours`);
S.police.heat = 0; S.police.level = 0; S.police.unseenFor = 999; moi().order = { type: 'descendre' }; joue(3); a(11);
// La police le cherche encore : l'essai se refuse pour cette raison-là d'abord. On la retire pour lire l'autre refus.
S.mission.units = S.mission.units.filter((u) => u.faction !== 'police'); S.traffic.vehicles = S.traffic.vehicles.filter((x) => x.role !== 'police'); S.police.heat = 0; S.police.level = 0; va(L); joue(10); va(L); S.police.level = 0;
dit(BIEN.checkShowroom(S, { type: 'test_drive', dealerId: L, index: 0 }) === 'respect_insuffisant', "le vendeur volé l'a reconnu : banni"); delete S.homes.venues.zone_auto_lilas.bannedUntil;
r = BIEN.checkShowroom(S, { type: 'test_drive', dealerId: L, index: 0 }); dit(r === 'deja_fait', 'pas de second essai la même semaine', r === 'deja_fait' ? r : JSON.stringify([r, !!essai(), S.mission.kind, S.mission.stage, S.mission.outcome, S.mission.sortie.civic, S.player.status, moi().life, S.mission.units.filter((u) => u.faction === 'police').length]));
const garde = cars().find((x) => x.id === v.id); if (garde) { const s = TRAF.storeVehicle(JEU.createContext(S, 0.05), garde); dit(s?.origin === 'volee', 'au garage elle reste volée', `revente ${s ? ECO.vehiclePrices(S, s.id).sell : '?'} $`); }

// Voiture exposée, chez Auto des Lilas la nuit.
neuve(9); va(L); r = BIEN.checkShowroom(S, { type: 'take_display_car', dealerId: L, index: 3 }); dit(r === 'en_vue', 'exposée : refusée de jour', r);
a(23); pose(VEND.displayPlaces(S, map, L)[3].pos); joue(0.1); r = fait({ type: 'take_display_car', dealerId: L, index: 3 }); v = cars().find((x) => x.id === moi().vehicleId);
dit(r === null && v?.stolen && v.wanted && vus.some((e) => e.type === 'display_car_taken') && S.police.heat > 0 && st().theftAt > S.time.now, "exposée volée la nuit : au volant, alarme", r ?? `recherche ${S.police.heat.toFixed(0)}`);
if (branche) dit(S.crime.cases.some((c) => c.kind === 'vol_voiture'), 'une affaire de vol de voiture');
r = BIEN.checkShowroom(S, { type: 'take_display_car', dealerId: L, index: 0 }); dit(r === 'deja_fait' || r === 'pas_au_calme', 'pas deux la même semaine', r);

// Le Salon, avec un plan d'essai si `world` n'a pas encore le sien.
neuve(12); const SA = 'corniche_salon_auto', b = map.buildings.find((x) => x.id === SA);
let tw = map.towers.find((x) => x.id === SA), faux = false;
if (!tw) { faux = true; V.quarterPlanOf(SA).tower = { floors: 1, flats: 2, doors: ['1/a'] }; [tw] = V.buildTowers([b]); tw.venue = true; map.towers.push(tw); }
const plan = NAPPE.sheetLayout(tw, 0); if (!plan.venue) { faux = true; const q = plan.exit.at; plan.venue = { counters: [{ id: 'vendeur', use: 'voiture', pos: { ...q }, clerk: null }], shops: [], spots: [0, 1, 2, 3].map(() => ({ pos: { ...q }, heading: 0, use: 'voiture' })) }; }
if (faux) console.log("note  Le Salon : plan d'essai, `world` n'a pas encore le sien");
const entre = () => { pose(tw.door); joue(1.1); S.homes.sheet = { towerId: SA, floor: 0, revision: 0 }; pose(VEND.displayPlaces(S, map, 'salon')[VEND.placeOf(S, 'salon', 0)].pos); joue(0.1); };
entre(); const salon = () => S.estate.dealers?.salon; dit(salon()?.forSale.length === 4, 'Le Salon expose les 4 modèles', salon()?.forSale.map((x) => `${VEHICLES[x.model].name} ${x.price} $`).join(', '));
S.resources.money = 1000; S.finance.dirty = 200000; r = fait({ type: 'buy_car', index: 0, place: 'planque', dealerId: 'salon' }); dit(r === 'argent_propre', "l'argent sale n'y passe pas", r);
S.resources.money = 200000; r = fait({ type: 'buy_car', index: 0, place: 'planque', dealerId: 'salon' }); dit(r === null && S.garage.at(-1).hp === VEHICLES[S.garage.at(-1).model].hp, 'achetée neuve', r);
pose(VEND.displayPlaces(S, map, 'salon')[VEND.placeOf(S, 'salon', 0)].pos); joue(0.1); r = fait({ type: 'test_drive', dealerId: 'salon', index: 0 }); joue(0.2);
dit(r === null && !S.homes.sheet && moi().vehicleId === essai()?.vehicleId && !moi().pos.level, 'essai : sorti du Salon, au volant dans la rue', r); if (essai()) { r = fait({ type: 'test_drive', dealerId: 'salon', index: 0 }); dit(r === null && !essai(), 'rendue', r); }
a(2); entre(); pose(VEND.displayPlaces(S, map, 'salon')[VEND.placeOf(S, 'salon', 1)].pos); joue(0.1); r = fait({ type: 'take_display_car', dealerId: 'salon', index: 1 }); joue(0.2); dit(r === null && !S.homes.sheet && cars().find((x) => x.id === moi().vehicleId)?.stolen, 'par la vitrine, la nuit', r);

// Ancienne partie sans `place`.
neuve(40); va(L); for (const x of st().forSale) delete x.place; await V.createSaveStore().save('auto', S); { const l2 = await V.createSaveStore().load('auto'); dit(l2.status === 'ok' && l2.file.state.estate.dealers[L].forSale.every((x) => x.place === undefined), 'ancienne partie rechargée, sans place'); S = l2.file.state; sim = JEU.createSim(S); joue(0.5);
  const ou2 = () => VEND.displayCars(S, map).map((d) => `${d.at.pos.x.toFixed(1)},${d.at.pos.z.toFixed(1)}`), av = ou2(); dit(new Set(av).size === 6, 'places toutes différentes', `${new Set(av).size} sur ${av.length}`);
  va(L); r = fait({ type: 'buy_car', index: 1, place: 'planque', dealerId: L }); const ap = ou2(); dit(r === null && ap.length === 5 && new Set(ap).size === 5 && ap.every((x, i) => x === av[i < 1 ? i : i + 1]), 'une vendue : les autres ne bougent pas', r); }
// La casse.
neuve(21); const bur = VEND.counterOf(S, map, 'casse'); pose(bur); joue(1.1); dit(S.estate.dealers?.casse?.forSale.length === 2, 'la casse vend 2 voitures', S.estate.dealers?.casse?.forSale.map((x) => `${x.model} ${x.price} $ (${x.wear})`).join(', '));
const off = map.buildings.find((x) => x.id === 'fonderies_casse_bureau'), seuil = Q.frontPoint(off, 0); v = null; let ou = null, places = 0;
for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) for (const heading of [0, Math.PI / 2]) { const p = { x: seuil.x + dx, z: seuil.z + dz }; if (Math.hypot(dx, dz) > 21 || Math.hypot(dx, dz) < 5) continue;
  const x = TRAF.spawnVehicle(JEU.createContext(S, 0.05), { model: 'voiture_a', pos: p, heading, role: 'ambiant', mode: 'gare' }); if (!x) continue; places++; S.traffic.vehicles = S.traffic.vehicles.filter((y) => y !== x); if (!ou) ou = { p, heading }; }
console.log(`note  terrain de la casse : ${places} places libres pour une voiture à moins de 21 m`); if (ou) ou = Object.assign({ ...ou.p }, { heading: ou.heading });
pose({ x: bur.x + 0.5, z: bur.z + 0.5 });
v = TRAF.spawnVehicle(JEU.createContext(S, 0.05), { model: 'voiture_a', pos: { x: ou.x, z: ou.z }, heading: ou.heading, role: 'ambiant', mode: 'gare' }); dit(!!v, 'une voiture sur le terrain');
if (v) { { const f = [[2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6]].map(([x, z]) => ({ x: ou.x + x, z: ou.z + z })).find((p) => W.isWalkable(S, map, Q.toCell(p))) ?? ou; pose({ x: f.x, z: f.z }); } joue(0.1); r = BIEN.checkShowroom(S, { type: 'sell_wreck', vehicleId: v.id }); dit(r === 'bien_occupe', 'celle de quelqu\'un ne se vend pas', r);
  { const vies = [1, 0.75, 0.5, 0.25], ordi = ['voiture_a', 'voiture_b', 'voiture_c', 'taxi', 'voiture_tout_terrain', 'voiture_sport', 'voiture_luxe', 'voiture_luxe_course'], sous = [], m0 = v.model;
    for (const m of ordi) { v.model = m; const hp = VEHICLES[m].hp, ici = [], garage = []; for (const l of vies) { v.hp = hp * l; ici.push(BIEN.wreckPrice(S, v.id)); S.garage.push({ id: 999999, model: m, hp: v.hp, disguised: false, tint: 0, origin: 'volee', plate: 'X', place: 'planque' }); garage.push(ECO.vehiclePrices(S, 999999).sell); S.garage.pop(); }
      v.mode = 'epave'; const ep = BIEN.wreckPrice(S, v.id); v.mode = 'gare'; console.log(`note  ${m} : casse ${ici.join(' / ')}, garage (volée) ${garage.join(' / ')}, épave ${ep}`); ici.forEach((x, i) => { if (x >= garage[i]) sous.push(`${m} à ${vies[i] * 100} %`); }); if (ep !== 50 || ici[0] >= garage[0]) sous.push(`!! ${m}`); }
    v.model = m0; v.hp = VEHICLES[m0].hp; dit(!sous.some((x) => x.startsWith('!!') || x.includes('100 %')), 'intacte : la casse paie moins que le garage, épave 50 $', sous.length ? `au-dessus du garage : ${sous.join(', ')}` : ''); }
  v.mode = 'epave'; v.hp = 0; const px = BIEN.wreckPrice(S, v.id), c0 = ECO.dirtyOf(S); r = fait({ type: 'sell_wreck', vehicleId: v.id }); dit(r === null && !cars().includes(v) && ECO.dirtyOf(S) - c0 === px, 'épave vendue, argent sale', r ?? `${px} $`); }
pose(bur); joue(0.1); r = fait({ type: 'buy_car', index: 0, place: 'planque', dealerId: 'casse' }); dit(r === null && S.garage.at(-1)?.origin === 'achetee' && S.estate.dealers.casse.forSale.length === 1, 'achat à la casse', r ?? `vie ${S.garage.at(-1).hp}`);
// Le vendeur sorti de force.
neuve(33); va(L); r = fait({ type: 'test_drive', dealerId: L, index: 0 }); t = essai(); v = cars().find((x) => x.id === t.vehicleId); gare(v, LOIN); joue(1);
{ const s2 = S.mission.units.find((u) => u.id === t.sellerId); v.seats[v.seats.indexOf(s2.id)] = null; s2.vehicleId = null; s2.pos = { x: v.pos.x + 3, z: v.pos.z }; }
ev = joue(0.1); dit(!essai() && v.stolen && st().theftAt > S.time.now, 'vendeur sorti de la voiture : un vol tout de suite');
// Arrêté en plein essai : la voiture retourne chez elle.
neuve(35); va(L); r = fait({ type: 'test_drive', dealerId: L, index: 0 }); t = essai(); v = cars().find((x) => x.id === t.vehicleId); S.player.status = { ...S.player.status, kind: 'cellule' }; S.mission.outcome = 'defaite'; { const c2 = JEU.createContext(S, 0.05); BIEN.stepProperty(c2); dit(!essai() && !cars().includes(v) && !st().theftAt && c2.events.some((e) => e.change === 'rendue'), 'arrêté en plein essai : voiture rendue, pas de vol'); }
// Accidents : le joueur paie, ce n'est pas un vol.
const accident = (graine, id, modele, argent, sale, casse) => {
  neuve(graine); if (id === 'salon') entre(); else va(id); const k = modele ? S.estate.dealers[id].forSale.findIndex((x) => x.model === modele) : 0, off = { ...S.estate.dealers[id].forSale[k] }, n = S.estate.dealers[id].forSale.length;
  pose(VEND.displayPlaces(S, map, id)[VEND.placeOf(S, id, k)].pos); joue(0.1); const pb = fait({ type: 'test_drive', dealerId: id, index: k }); if (pb) return { pb }; const t2 = essai(), car = cars().find((x) => x.id === t2.vehicleId); gare(car, LOIN); joue(1);
  S.resources.money = argent; S.finance.dirty = sale; S.police.heat = 0; const type = casse(JEU.createContext(S, 0.05), car, S.mission.units.find((u) => u.id === t2.sellerId), moi()); const e2 = joue(0.2), fin = e2.find((e) => e.type === 'test_drive_changed')?.change, d = S.estate.dealers[id];
  const out = { fin, paye: argent + sale - Math.round(S.resources.money + S.finance.dirty), prix: off.price, reste: d.forSale.length - n, mefie: (d.theftAt ?? 0) > S.time.now, volee: !!car.stolen, la: cars().includes(car), heat: S.police.heat }; joue(12);
  return { ...out, affaires: S.crime.cases.map((c) => [c.kind, c.byPlayer, c.status]), vols: S.crime.cases.filter((c) => c.kind === 'vol_voiture').length, banni: VEND.isBanned(S, id), apres: car.mode, vendeur: S.mission.units.find((u) => u.id === t2.sellerId)?.life, heatApres: S.police.heat };
};
const mur = (c, car) => CHOC.crash(c, car, 60, 60, null, 0), propre = (x) => x.fin === 'rendue' && !x.volee && !x.vols && !x.banni && x.heat === 0;
{ let x = accident(50, 'salon', 'voiture_luxe_course', 200000, 0, mur); dit(propre(x) && x.paye === 5000 && x.reste === -1 && !x.mefie && x.la, 'voiture de course détruite au mur : rendue, 5 000 $', JSON.stringify(x));
  x = accident(51, 'salon', 'voiture_luxe_course', 1200, 9000, mur); dit(propre(x) && x.paye === 1200 && x.mefie, 'pas assez : il donne ce qu\'il a, une semaine sans essai, pas d\'affaire', JSON.stringify(x));
  x = accident(52, L, null, 1000, 9000, mur); dit(propre(x) && x.paye === Math.min(5000, x.prix) && !x.mefie, 'occasion détruite : son prix, argent sale accepté', JSON.stringify(x));
  x = accident(53, L, null, 9000, 0, (c, car, s2, u) => COMBAT.hurt(c, s2, 999, u.id, 'torse')); dit(propre(x) && x.reste === 0 && !x.la && !x.mefie, 'vendeur à terre dans un choc : rendue, la voiture repart', JSON.stringify(x));
  x = accident(54, L, null, 9000, 0, (c, car, s2, u) => { u.vehicleId = null; car.seats[0] = null; COMBAT.hurt(c, s2, 999, u.id, 'torse'); BIEN.stepProperty(c); accident.vu = c.events.find((e) => e.type === 'test_drive_changed')?.change; }); dit(accident.vu === 'volee' && x.mefie && x.vols === 1, 'vendeur mis à terre d\'un coup, par le joueur à pied : un vol', JSON.stringify(x)); }
// Rentrer à la planque avec elle.
neuve(34); va(L); r = fait({ type: 'test_drive', dealerId: L, index: 0 }); t = essai(); v = cars().find((x) => x.id === t.vehicleId); gare(v, LOIN); joue(1);
r = fait({ type: 'extract' }); joue(1); console.log(`note  retour : ${r ?? 'fait'}, phase ${S.phase}, garage ${JSON.stringify(S.garage.map((x) => [x.id === t.vehicleId, x.origin]))}`);
if (S.phase === 'planque') dit(!essai() && st().theftAt > S.time.now && S.garage.every((x) => x.origin === 'volee'), 'rentré avec elle : volée, le vendeur se méfie');
dit(!JSON.stringify(S.estate).includes('null,"papers"') && JSON.stringify(S.estate.dealers).length < 2000, 'poids des vendeurs', `${JSON.stringify(S.estate.dealers).length} octets`);
oublie(file); console.log(fautes ? `${fautes} FAUTES` : 'TOUT PASSE');
