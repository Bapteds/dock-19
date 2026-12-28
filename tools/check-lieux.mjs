#!/usr/bin/env node
/**
 * Les lieux de tous les jours : plans, heures, puis une visite jouée sans écran. Le jour : entrer, manger, sortir. La nuit : forcer, fouiller, sortir par derrière.
 *
 *   node tools/check-lieux.mjs [--lieu=zone_bloc_commerce_1] [--plan]
 *
 * Contrat : docs/grande-carte/ETAT-LIEUX.md. Moins d'une minute.
 */
import { ROOT, charge, oublie } from './check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({
  plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')};
    export * as NAPPE from ${src('world/sheet.ts')}; export * as REMISE from ${src('world/settle.ts')}; export * as BIENS from ${src('property/index.ts')}; export * as TOUCHE from ${src('player/index.ts')};
    export { VENUES, CLOCK, HOMES } from ${src('../data/index.ts')};`,
});
const { JEU, TYPES, Q, LIEU, NAPPE, REMISE, BIENS, TOUCHE, VENUES, CLOCK, HOMES, MONDE: W } = V, map = W.getMap();
let fautes = 0;
const dit = (ok, texte) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${texte}`); };
const lieux = map.venues.filter((v) => !opt.lieu || v.id === opt.lieu), towers = map.towers.filter((t) => t.venue && (!opt.lieu || t.id === opt.lieu));

console.log(`les plans : ${lieux.map((v) => v.name).join(', ')}`);
for (const tower of towers) {
  const plan = NAPPE.sheetLayout(tower, 0), cells = NAPPE.sheetCells(plan), { rect: o, venue } = plan, mal = [], def = W.venueById(map, tower.id);
  if (opt.plan) for (let z = 0; z < o.d; z++) console.log(`  ${Array.from({ length: o.w }, (_, x) => (plan.exit.cell.cx - o.cx === x && plan.exit.cell.cz - o.cz === z ? '=' : '.obH#'[cells[z * o.w + x]] ?? '#')).join('')}`);
  const at = (p) => { const q = NAPPE.ontoPlan(tower, p); return (Math.floor(q.z) - o.cz) * o.w + Math.floor(q.x) - o.cx; }, vus = new Set([at(plan.exit.at)]);
  for (const c of vus) for (const n of [c + 1, c - 1, c + o.w, c - o.w]) if (cells[n] === 0) vus.add(n);
  if (vus.size !== cells.filter((c) => c === 0).length) mal.push('une partie est coupée de la porte');
  const pleins = new Map();
  for (const f of plan.furniture) {
    if (f.rect.cx < o.cx + 1 || f.rect.cz < o.cz + 1 || f.rect.cx + f.rect.w > o.cx + o.w - 1 || f.rect.cz + f.rect.d > o.cz + o.d - 1) mal.push(`${f.asset} dans un mur`);
    for (let z = f.rect.cz; z < f.rect.cz + f.rect.d; z++) for (let x = f.rect.cx; x < f.rect.cx + f.rect.w; x++) {
      const k = `${x},${z}`;
      if (pleins.has(k)) mal.push(`${f.asset} sur ${pleins.get(k)}`);
      if (plan.walls.some((c) => c.cx === x && c.cz === z) || plan.doors.some((d) => d.cell.cx === x && d.cell.cz === z)) mal.push(`${f.asset} sur une cloison ou une porte`);
      pleins.set(k, f.asset);
    }
  }
  for (const c of venue.counters) { if (!vus.has(at(c.pos))) mal.push(`comptoir ${c.id} hors d'atteinte`); if (c.clerk && !vus.has(at(c.clerk.pos))) mal.push(`employé ${c.id} enfermé`); }
  for (const s of venue.spots) if (s.use !== 'voiture' && !vus.has(at(s.pos))) mal.push(`place ${s.use} bouchée`);
  const n = (use) => venue.spots.filter((s) => s.use === use).length;
  if (n('client') + n('assis') + n('danse') < def.clients) mal.push(`${def.clients} clients, ${n('client') + n('assis') + n('danse')} places`);
  if (n('vigile') < def.guards) mal.push('pas assez de places de vigile');
  if (def.staff + def.clients + def.guards > 24) mal.push('plus de 24 personnes');
  if (new Set(venue.counters.map((c) => c.id)).size !== venue.counters.length) mal.push('deux comptoirs du même nom');
  if (!LIEU.isWalkable(JEU.createNewGame(1), map, Q.toCell(tower.door)) || !REMISE.isReached(map, tower.door)) mal.push('porte de la rue bouchée');
  if (tower.yard && !REMISE.isReached(map, tower.yard)) mal.push('porte de derrière bouchée');
  for (const s of venue.shops) if (W.homeById(map, s.home.id) !== s.home || W.interiorOf(map, s.home.id).furniture.some((f, i) => f.index !== i)) mal.push(`boutique ${s.id} introuvable`);
  dit(!mal.length, `${def.name}, ${plan.interior.w} x ${plan.interior.d} : ${venue.shops.length} boutique, ${plan.furniture.filter((f) => f.loot).length} fouilles, ${venue.counters.length} comptoirs, ${n('client')} places de client${mal.length ? ` : ${[...new Set(mal)].join(', ')}` : ''}`);
}

let S, sim;
const joue = (secondes) => { const all = []; for (let i = 0; i < secondes * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
function neuve() {
  S = JEU.createNewGame(31); sim = JEU.createSim(S);
  while (S.men.length < 3) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, 2).map((m) => m.id) });
  joue(0.1);
  S.phone.nextIncidentAt = Infinity;
  // En client : les mains vides, eux aussi.
  for (const u of equipe()) u.weapon.id = 'poings';
}
/** Avance l'horloge, sans jouer, jusqu'à ce que le lieu soit dans l'état voulu. */
const attends = (id, ouvert) => { for (let i = 0; i < 2000 && W.isVenueOpen(S, id) !== ouvert; i++) S.time.now += 5; return W.isVenueOpen(S, id) === ouvert; };
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), equipe = () => S.mission.units.filter((u) => u.faction === 'equipe');
const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const refus = (ev) => ev.find((e) => e.type === 'command_rejected')?.reason ?? null;
const envoie = (c) => { sim.dispatch(c); return joue(0.05); };
const offres = () => TOUCHE.interactionsOf(S).map((o) => o.label);
/** `use_venue` par la fonction de `world` : la commande n'est peut-être pas encore dans `sim.ts`. Ses événements sont lus à la main. */
const sert = (c) => { const ctx = JEU.createContext(S, 0.05), non = W.applyVenueCommand(ctx, { type: 'use_venue', ...c }); return { non, ev: [...ctx.events] }; };

/** Une voiture de moins chez lui : sa place, la dernière de la rangée, se libère. */
function libere(dealerId) {
  const stock = S.estate.dealers[dealerId], cars = () => BIENS.displayCars(S, map).filter((d) => d.dealerId === dealerId), { at: { pos } } = cars().at(-1), pleine = () => !LIEU.isWalkable(S, map, { ...Q.toCell(pos), ...(pos.level !== undefined && { level: pos.level }) });
  const avant = pleine(); stock.forSale.pop();
  dit(avant && !pleine(), 'une voiture vendue ou volée libère sa place');
}

for (const tower of towers) {
  const { id } = tower, { name } = W.venueById(map, id), { venue } = NAPPE.sheetLayout(tower, 0), sac = VENUES[id], manger = venue.counters.find((c) => c.use === 'manger');
  console.log(`\n${name}, le jour`);
  neuve();
  dit(attends(id, true) && W.isVenueOpen(S, id), 'ouvre à son heure');
  S.time.now += 60; joue(0.5); equipe().forEach((u) => pose(u, tower.door));
  dit(offres().includes(`Entrer : ${name}`), `touche E dehors : ${offres().join(' | ')}`);
  let ev = envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' });
  dit(!refus(ev) && W.venueAt(S, map)?.id === id && equipe().every((u) => u.pos.level === Q.INSIDE), `entré, avec ses hommes (${refus(ev) ?? 'accepté'})`);
  ev = joue(1);
  dit(S.homes.active?.homeId === venue.shops[0].home.id && S.homes.active.enteredBy === 'cle' && S.homes.active.alarm !== 'armee', `en client dans ${venue.shops[0].home.id}`);
  if (manger) {
    joue(4);
    const { menu, waits } = sac, item = menu.length - 1;
    dit(sert({ venueId: id, counterId: manger.id, item }).non === 'hors_de_portee', 'trop loin du comptoir : refusé');
    pose(moi(), manger.pos);
    dit(W.counterNear(S, map)?.counter.id === manger.id && W.counterNear(S, map, 'danser') === null, `comptoir à portée : ${manger.id}`);
    S.player.cash = 0; S.finance.dirty = 0; const avant = S.resources.money; S.resources.money = 0;
    dit(sert({ venueId: id, counterId: manger.id, item }).non === 'trop_cher', 'sans argent : trop cher');
    S.resources.money = 500; moi().stress = 90;
    const { non, ev: fait } = sert({ venueId: id, counterId: manger.id, item });
    dit(non === null && Math.abs(moi().stress - Math.max(0, 90 - menu[item].calm)) < 1e-6 && S.resources.money === 500 - menu[item].price && fait.some((e) => e.type === 'venue_used' && e.money === menu[item].price), `mange « ${menu[item].name} » : ${menu[item].price} $, stress 90 → ${moi().stress}`);
    dit(sert({ venueId: id, counterId: manger.id, item }).non === (waits?.manger ? 'deja_fait' : null), 'pas deux fois de suite');
    S.time.now += waits.manger * (CLOCK.dayLength / 24) + 1; joue(1.1);
    dit(!S.homes.venues, 'le délai passé, rien ne reste en mémoire');
    W.venueMarks(S, id).bannedUntil = S.time.now + 60;
    dit(sert({ venueId: id, counterId: manger.id, item }).non === 'respect_insuffisant', 'banni : on ne le sert plus');
    delete S.homes.venues; S.resources.money = avant;
  }
  const plan = NAPPE.sheetOf(S, map).plan;
  const { dealerId } = W.venueById(map, id);
  if (dealerId) {
    joue(1.1);
    const cars = () => BIENS.displayCars(S, map).filter((d) => d.dealerId === dealerId), n = cars().length;
    dit(n === venue.spots.filter((o) => o.use === 'voiture').length && cars().every((d) => !LIEU.isWalkable(S, map, d.at.pos.level === undefined ? Q.toCell(d.at.pos) : { ...Q.toCell(d.at.pos), level: d.at.pos.level })), `${n} voitures exposées, pleines`);
    const c = venue.counters[0]; pose(moi(), c.pos);
    dit(cars().every((d) => [1.6, -1.6].some((k) => LIEU.findPath(S, map, moi().pos, { x: d.at.pos.x + k * Math.cos(d.at.heading), z: d.at.pos.z - k * Math.sin(d.at.heading), level: d.at.pos.level }))), 'on va du vendeur à chacune');
    dit(W.counterNear(S, map, 'voiture')?.counter.id === c.id && BIENS.isSellerOpen(S, dealerId), 'le vendeur sert');
    libere(dealerId);
  }
  dit(!!LIEU.findPath(S, map, moi().pos, plan.exit.at), 'chemin du comptoir à la porte');
  pose(moi(), plan.exit.at);
  dit(offres().includes('Sortir'), 'touche E : sortir');
  ev = [...envoie({ type: 'take_floor', towerId: id, floor: null, by: 'porte' }), ...joue(1)];
  dit(!refus(ev) && !S.homes.sheet && !S.homes.active && moi().pos.level === undefined && equipe().every((u) => u.pos.level === undefined) && S.police.level === 0 && !S.crime.cases.some((c) => c.buildingId === id || c.homeId?.startsWith(id)), 'ressorti dans la rue, aucun délit');
  dit(!S.homes.list[venue.shops[0].home.id], 'la visite ne laisse aucune trace dans la sauvegarde');

  if (sac.hours[1] - sac.hours[0] === 24) continue;
  console.log(`${name}, la fermeture`);
  neuve(); attends(id, false); attends(id, true); S.time.now += 30; attends(id, false); S.time.now -= 45;
  // Deux vols déjà : il y a une alarme.
  W.marksOf(S, venue.shops[0].home.id).protection = 2;
  pose(moi(), tower.door); envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); joue(0.5);
  dit(S.homes.active?.alarm === 'coupee', 'alarme coupée tant que c\'est ouvert');
  ev = joue(50);
  dit(ev.some((e) => e.type === 'venue_changed' && e.venueId === id && e.change === 'ferme_bientot') && ev.some((e) => e.type === 'venue_changed' && e.venueId === id && e.change === 'ferme'), 'prévient, puis ferme');
  dit(['armee', 'sonne'].includes(S.homes.active?.alarm), `alarme après la fermeture : ${S.homes.active?.alarm}`);
  pose(moi(), plan.exit.at); ev = envoie({ type: 'take_floor', towerId: id, floor: null, by: 'porte' });
  dit(!refus(ev) && !S.homes.sheet, 'il peut toujours sortir');

  console.log(`${name}, la nuit`);
  neuve(); attends(id, true); attends(id, false); S.time.now += 90; joue(0.5); equipe().forEach((u) => pose(u, tower.door));
  dit(W.towerDoor(S, tower) === 'fermee' && refus(envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' })) === 'verrouille', 'porte fermée');
  pose(moi(), tower.door);
  dit(offres().includes('Forcer la porte'), `touche E : ${offres().join(' | ')}`);
  ev = envoie({ type: 'enter_home', homeId: id, way: 'force' });
  for (let i = 0; i < 30 && S.homes.hall; i++) { ev.push(...joue(1)); }
  dit(ev.some((e) => e.type === 'tower_door' && e.change === 'forcee') && W.towerDoor(S, tower) === 'forcee', `forcée (${refus(ev) ?? 'accepté'})`);
  pose(moi(), tower.door); ev = envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); ev.push(...joue(0.2));
  const active = () => S.homes.active, shop = venue.shops[0];
  if (shop.shutter.length) {
    dit(!active() && !LIEU.isWalkable(S, map, Q.toCell(W.fromHome(map, shop.home, Q.cellCenter(shop.shutter[0])))), 'rideau baissé');
    pose(moi(), shop.home.doorOutside); ev.push(...envoie({ type: 'enter_home', homeId: shop.home.id, way: 'force' })); for (let i = 0; i < 30 && active()?.enteredBy == null; i++) ev.push(...joue(1));
  }
  dit(active()?.homeId === shop.home.id && active().enteredBy !== 'cle', `dedans, alarme ${active()?.alarm} (${refus(ev) ?? 'accepté'})`);
  const loot = W.interiorOf(map, shop.home.id).furniture.filter((f) => f.loot && f.loot !== 'coffre'), sale = S.player.cash + S.finance.dirty; let ouverts = 0;
  for (const f of loot) {
    const but = W.fromHome(map, shop.home, Q.rectCenter(f.rect)), spot = LIEU.freeSpot(S, map, but, but);
    pose(moi(), spot); const o = envoie({ type: 'search_furniture', index: f.index }), vus = [...o, ...joue(8)];
    if (vus.some((e) => e.type === 'furniture_opened' && e.index === f.index)) ouverts++; else console.log(`       ${f.asset} ${f.index} : ${refus(o)}`);
  }
  dit(ouverts === loot.length, `${ouverts} fouilles sur ${loot.length}, ${Math.round(S.player.cash + S.finance.dirty - sale)} $ dans les poches`);
  const by = tower.yard ? 'cour' : 'porte', way = W.passageOf(tower, plan, by);
  pose(moi(), way); ev = [...envoie({ type: 'take_floor', towerId: id, floor: null, by }), ...joue(1)];
  dit(!refus(ev) && !S.homes.sheet && ev.some((e) => e.type === 'home_left' && e.homeId === shop.home.id && e.taken > 0), `ressorti par ${by === 'cour' ? 'derrière' : 'la porte'}, vol compté`);
  dit(W.homeState(S, shop.home.id).restUntil > S.time.now, 'vidée : rien à y reprendre');
  attends(id, true); joue(1.2);
  const { porte, volA, protection } = W.homeState(S, shop.home.id);
  dit(porte === undefined && volA === undefined && protection === 1, `au matin : vol découvert, serrure changée (protection ${protection})`);
}

for (const v of lieux.filter((o) => !o.indoor)) {
  console.log(`\n${v.name}, dehors`);
  neuve(); attends(v.id, true); S.time.now += 60;
  const [c] = v.outside; pose(moi(), c.pos); joue(3); pose(moi(), c.pos);
  const cars = BIENS.displayCars(S, map).filter((d) => d.dealerId === v.dealerId);
  dit(W.counterNear(S, map)?.venue.id === v.id && W.venueAt(S, map) === null, `comptoir ${c.id} à portée`);
  dit(v.outside.every((o) => REMISE.isReached(map, o.pos) && LIEU.isWalkable(S, map, Q.toCell(o.pos)) && (!o.clerk || LIEU.isWalkable(S, map, Q.toCell(o.clerk.pos)))), 'places libres, avec les voitures exposées');
  dit(Array.from({ length: 12 }, (_, i) => ({ x: c.pos.x + 25 * Math.cos(i * 0.52), z: c.pos.z + 25 * Math.sin(i * 0.52) })).filter((p) => LIEU.isWalkable(S, map, Q.toCell(p)) && LIEU.findPath(S, map, p, c.pos)).length >= 4, 'on y arrive à pied, entre les voitures');
  if (v.kind === 'casse') dit(BIENS.displayCars(S, map).some((d) => d.dealerId === 'casse') && W.counterNear(S, map, 'epave') !== null, 'voitures de la casse exposées');
  if (v.dealerId) dit(cars.length > 0 && cars.every((d) => !LIEU.isWalkable(S, map, Q.toCell(d.at.pos))), `${cars.length} voitures exposées, pleines`);
  if (v.dealerId) libere(v.dealerId);
  attends(v.id, false);
  dit(!W.isVenueOpen(S, v.id), 'ferme le soir');
}

oublie(file);
console.log(fautes ? `\n${fautes} FAUTES` : '\nLIEUX : TOUT PASSE');
process.exit(fautes ? 1 : 0);
