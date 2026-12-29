#!/usr/bin/env node
/**
 * Les lieux de tous les jours : plans, heures, puis une visite jouée sans écran. Le jour : entrer, manger, sortir. La nuit : forcer, fouiller, sortir par derrière.
 *
 *   node tools/check-lieux.mjs [--lieu=zone_bloc_commerce_1,corniche_club_lagon] [--plan]
 *
 * Contrat : docs/grande-carte/ETAT-LIEUX.md. Environ une minute pour tous les lieux.
 */
import { ROOT, charge, oublie } from './check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({
  plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')};
    export * as GENS from ${src('npc/index.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as REMISE from ${src('world/settle.ts')}; export * as BIENS from ${src('property/index.ts')}; export * as TOUCHE from ${src('player/index.ts')};
    export * as ROUTE from ${src('traffic/index.ts')}; export * as HORLOGE from ${src('city/clock.ts')}; export * as STOCK from ${src('property/dealers.ts')}; export { VENUES, CLOCK, HOMES } from ${src('../data/index.ts')};`,
});
const { GENS, JEU, TYPES, Q, LIEU, NAPPE, REMISE, BIENS, TOUCHE, ROUTE, STOCK, HORLOGE, VENUES, CLOCK, HOMES, MONDE: W } = V, map = W.getMap();
let fautes = 0;
const dit = (ok, texte) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${texte}`); };
const voulu = (id) => !opt.lieu || opt.lieu.split(',').includes(id), lieux = map.venues.filter((v) => voulu(v.id)), towers = map.towers.filter((t) => t.venue && voulu(t.id));

console.log(`les plans : ${lieux.map((v) => v.name).join(', ')}`);
/** Case du plan écrit, façade en bas, une fois le lieu tourné. */
const W2 = (p) => p.interior[TOURNE(p) ? 'd' : 'w'], D2 = (p) => p.interior[TOURNE(p) ? 'w' : 'd'], TOURNE = (p) => map.towers.find((t) => t.id === p.towerId).side % 2 === 1;
function duPlan({ interior: r }, { side }, x, z) { const W = side % 2 ? r.d : r.w, D = side % 2 ? r.w : r.d, [u, v] = [[x, z], [z, W - x - 1], [W - x - 1, D - z - 1], [D - z - 1, x]][side]; return { cx: r.cx + u, cz: r.cz + v }; }
for (const [id, { menu = [], prices = {}, waits = {}, gains = {} }] of Object.entries(VENUES).filter(([k]) => voulu(k))) {
  const nombres = [...menu.flatMap((m) => [m.price, m.calm, m.food ?? 0]), ...Object.values(prices), ...Object.values(waits), ...Object.values(gains).flatMap((g) => (g && typeof g === 'object' ? Object.values(g) : [NaN]))];
  if (!nombres.every(Number.isFinite)) dit(false, `${id} : un nombre manque dans lieux.json`);
}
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
  for (const f of [plan.lift, plan.stairs]) if (tower.floors) for (let z = f.rect.cz; z < f.rect.cz + f.rect.d; z++) for (let x = f.rect.cx; x < f.rect.cx + f.rect.w; x++) if (pleins.has(`${x},${z}`)) mal.push(`${pleins.get(`${x},${z}`)} dans la cage`);
  for (const s of venue.spots) if (s.use !== 'voiture' && !vus.has(at(s.pos))) mal.push(`place ${s.use} bouchée`);
  const n = (use) => venue.spots.filter((s) => s.use === use).length;
  if (n('client') + n('assis') + n('danse') < def.clients) mal.push(`${def.clients} clients, ${n('client') + n('assis') + n('danse')} places`);
  if (n('vigile') < def.guards) mal.push('pas assez de places de vigile');
  if (def.staff + def.clients + def.guards > (def.kind === 'galerie' ? 30 : 24)) mal.push('trop de monde');
  if (venue.shops.some((h) => h.shutter.length)) {
    // Une allée où l'on respire : 6 m libres d'un bout à l'autre, kiosques des bouts et leur client à part.
    const large = [];
    for (let x = 0; x < W2(plan); x++) { let suite = 0, best = 0; for (let z = 0; z < D2(plan); z++) { const p = duPlan(plan, tower, x, z); suite = cells[(p.cz - o.cz) * o.w + p.cx - o.cx] === 0 && venue.shops.every((h) => !Q.inRect(Q.cellCenter(p), h.home.interior)) ? suite + 1 : 0; best = Math.max(best, suite); } large.push(best); }
    if (large.slice(5, -5).some((n) => n < 6)) mal.push(`allée étroite : ${large.join(' ')}`);
  }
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
const sert = (c) => { const ev = envoie({ type: 'use_venue', ...c }); return { non: refus(ev), ev }; };

/** Il y arrive vraiment : `findPath` s'arrête sinon à la case libre la plus proche. */
const VA = (S, de, a, marge = 1) => { const p = LIEU.findPath(S, map, de, a); return !!p && Math.hypot((p.at(-1) ?? de).x - a.x, (p.at(-1) ?? de).z - a.z) <= marge; };
/** Une case libre de cette boutique, loin de ses meubles si possible. */
function LIBRE({ home }) { const { furniture, walls } = W.interiorOf(map, home.id), r = home.interior; for (const m of [1, 0]) for (let z = r.cz + r.d - 1; z >= r.cz; z--) for (let x = r.cx; x < r.cx + r.w; x++) if (!walls.some((c) => c.cx === x && c.cz === z) && !furniture.some((f) => f.cover !== 'aucune' && x >= f.rect.cx - m && x < f.rect.cx + f.rect.w + m && z >= f.rect.cz - m && z < f.rect.cz + f.rect.d + m)) return { cx: x, cz: z }; return home.door; }
/** Une voiture de moins chez lui : sa place, la dernière de la rangée, se libère. */
function libere(dealerId) {
  const stock = S.estate.dealers[dealerId], cars = () => BIENS.displayCars(S, map).filter((d) => d.dealerId === dealerId), { at: { pos } } = cars().at(-1), pleine = () => !LIEU.isWalkable(S, map, { ...Q.toCell(pos), ...(pos.level !== undefined && { level: pos.level }) });
  const avant = pleine(); stock.forSale.pop();
  dit(avant && !pleine(), 'une voiture vendue ou volée libère sa place');
}

/** Chaque usage servi par `use_venue`, hors le repas : ce qu'il coûte, ce qu'il rend, et qu'on ne le reprend pas aussitôt. */
function services(id, venue) {
  const { prices = {}, waits = {} } = VENUES[id], corps = () => S.player.man.skills.corps_a_corps, somme = (k) => k.xp + k.level * 1e6;
  for (const c of venue.counters.filter((o) => ['danser', 'entrainer', 'laver', 'soigner', 'blanchir'].includes(o.use))) {
    pose(moi(), c.pos); S.homes.venues = undefined; delete S.homes.venues; S.resources.money = 1000;
    const appelle = () => sert({ venueId: id, counterId: c.id });
    dit(W.counterNear(S, map, c.use)?.counter.use === c.use, `comptoir ${c.id} à portée : ${c.use}`);
    // Réglé dans son panneau, par `set_laundering`.
    if (c.use === 'blanchir') { dit(appelle().non === 'introuvable', 'blanchir passe par son panneau'); continue; }
    if (c.use === 'laver' || c.use === 'soigner') dit(appelle().non === 'inutile', `${c.use} : rien à faire, refusé`);
    if (c.use === 'laver') S.crime.stain = { outfit: S.player.outfit ?? 'ville', at: S.time.now, caseId: null };
    if (c.use === 'soigner') { moi().hp = 10; moi().wounds.jambe = 1; }
    moi().stress = 60;
    const avant = somme(corps()), { non } = appelle(), mieux = { danser: () => moi().stress < 45, entrainer: () => somme(corps()) > avant, laver: () => S.crime.stain === null, soigner: () => moi().hp === moi().stats.maxHp && moi().wounds.jambe === 0 }[c.use];
    dit(non === null && mieux() && S.resources.money === 1000 - (prices[c.use] ?? 0), `${c.use} : ${prices[c.use] ?? 0} $ (${non ?? 'fait'})`);
    // Les nombres de `lieux.json`, effet par effet : aucun ne doit casser le stress, la vie ou l'expérience.
    const sains = () => [moi().stress, moi().hp, corps().xp, corps().level, S.resources.money].every(Number.isFinite), dits = VENUES[id].gains;
    dit(sains(), `${c.use} : des nombres partout`);
    if (c.use === 'danser' || c.use === 'entrainer') {
      delete S.homes.venues; VENUES[id].gains = { [c.use]: { calm: 7, xp: 11, food: 3 } }; moi().stress = 60; const x = somme(corps()), n = corps().level;
      dit(appelle().non === null && sains() && moi().stress <= 53 && moi().stress > 52 && (c.use === 'danser' ? somme(corps()) === x : corps().level > n || somme(corps()) - x === 11), `${c.use} : suit \`gains\``);
    }
    if (c.use === 'soigner') {
      delete S.homes.venues; VENUES[id].gains = { soigner: { health: 0.3 } }; moi().hp = 10;
      dit(appelle().non === null && sains() && moi().hp >= 10 + 0.3 * moi().stats.maxHp && moi().hp < moi().stats.maxHp, `soigner : ${moi().hp.toFixed(0)} sur ${moi().stats.maxHp} pour une part de 0,3`);
    }
    if (dits) VENUES[id].gains = dits; else delete VENUES[id].gains;
    if (waits[c.use]) dit(appelle().non === 'deja_fait', `${c.use} : pas deux fois de suite`);
    if (c.use === 'soigner') { const ami = equipe().find((u) => u !== moi()); ami.hp = 5; pose(ami, moi().pos); delete S.homes.venues; dit(appelle().non === null && ami.hp === ami.stats.maxHp, 'soigne aussi son homme'); }
    delete S.homes.venues;
  }
}
/** L'hôtel : louer, monter, dormir, se laver, redescendre, puis rendre la chambre à midi. */
function chambre(tower, venue) {
  const { id } = tower, c = venue.counters.find((o) => o.use === 'chambre'), cle = `${id}/${tower.doors[0]}`, floor = Number(tower.doors[0].split('/')[0]), home = W.homeById(map, cle);
  const plan = NAPPE.sheetLayout(tower, 0), etage = NAPPE.sheetLayout(tower, floor);
  dit(!!home && etage.flats.length === tower.flats && etage.flats.filter((f) => f.open).length === 1 && etage.furniture.length > 3, `chambre ${cle}, ${etage.furniture.length} meubles`);
  pose(moi(), c.pos); S.resources.money = 1000;
  dit(sert({ venueId: id, counterId: c.id }).non === null && S.player.keys.includes(cle) && S.resources.money === 1000 - VENUES[id].prices.chambre, 'chambre louée, clé en poche');
  dit(sert({ venueId: id, counterId: c.id }).non === 'deja_fait', 'une seule chambre à la fois');
  const { until } = S.homes.venues[id].room, ici = HORLOGE.clockOf(S.time.now), la = HORLOGE.clockOf(until);
  dit(Math.abs(la.hour - 12) < 0.01 && la.day === ici.day + (ici.hour >= 6 ? 1 : 0), `louée à ${ici.hour.toFixed(1)} h, rendue le ${la.day === ici.day ? 'jour même' : 'lendemain'} à ${la.hour.toFixed(1)} h`);
  equipe().forEach((u) => pose(u, plan.lift.at));
  let ev = envoie({ type: 'take_floor', towerId: id, floor, by: 'ascenseur' }); ev.push(...joue(1));
  dit(!refus(ev) && S.homes.sheet?.floor === floor, `au ${floor}e par l'ascenseur (${refus(ev) ?? 'accepté'})`);
  pose(moi(), home.doorOutside); joue(0.5);
  const lit = NAPPE.sheetOf(S, map).plan.furniture.find((f) => /^lit/.test(f.asset)), but = W.fromHome(map, home, Q.cellCenter(home.door));
  const chemin = () => { const p = W.fromHome(map, home, Q.rectCenter(lit.rect)); return LIEU.findPath(S, map, { ...home.doorOutside }, LIEU.freeSpot(S, map, p, p)); };
  dit(!!lit && !!chemin(), 'sa porte s\'ouvre : du palier à son lit');
  moi().stress = 80; const dedans = LIEU.freeSpot(S, map, W.fromHome(map, home, Q.rectCenter(home.interior)), but); pose(moi(), dedans); joue(1.1);
  dit(W.inHome(map, home, moi().pos) && moi().stress === 0, 'dans sa chambre, plus de stress');
  S.crime.stain = { outfit: S.player.outfit ?? 'ville', at: S.time.now, caseId: null };
  const eau = W.counterNear(S, map, 'laver') ?? (() => { for (const r of etage.rooms.filter((o) => ['salle_de_bain', 'cuisine'].includes(o.module))) { const p = LIEU.freeSpot(S, map, W.fromHome(map, home, Q.rectCenter(r.rect)), dedans); pose(moi(), p); const n = W.counterNear(S, map, 'laver'); if (n) return n; } return null; })();
  dit(!!eau && sert({ venueId: id, counterId: eau.counter.id }).non === null && S.crime.stain === null, 'se lave dans sa chambre');
  // Midi passé : la chambre reste ouverte tant qu'il y est, puis se referme derrière lui.
  S.time.now = until + 1; joue(1.2);
  dit(S.player.keys.includes(cle), 'midi passé, il est encore dedans : pas enfermé');
  pose(moi(), home.doorOutside); joue(1.2);
  dit(!S.player.keys.includes(cle) && !S.homes.venues?.[id]?.room, 'sorti, la chambre est rendue');
  dit(refus(envoie({ type: 'enter_home', homeId: cle, way: 'cle' })) === 'outil_manquant', 'sa clé n\'ouvre plus');
  pose(moi(), etage.lift.at); equipe().forEach((u) => pose(u, etage.lift.at)); ev = envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'ascenseur' }); joue(1);
  dit(!refus(ev) && S.homes.sheet?.floor === 0, 'redescendu');
}
/** Acheter, essayer, voler, par les vraies commandes : la place et le passage se libèrent à chaque fois. `entre` ramène le joueur chez le vendeur. */
function voitures(dealerId, entre) {
  const cars = () => BIENS.displayCars(S, map).filter((d) => d.dealerId === dealerId), plein = (p) => !LIEU.isWalkable(S, map, { ...Q.toCell(p), ...(p.level !== undefined && { level: p.level }) });
  const essaie = (texte, prepare, commande, ok) => {
    entre(); prepare?.(); joue(0.1);
    // Chaque offre garde sa place : c'est celle de la voiture partie qui se libère.
    const liste = cars(), d = liste[0], dernier = d.at.pos, n = liste.length, bouche = plein(dernier), ev = envoie(commande(d)), non = refus(ev);
    // Il a pu se retrouver dehors, au volant : le plan du lieu n'est alors plus ouvert.
    const apres = () => { if (dernier.level !== undefined && !S.homes.sheet) return cars().length === 0; return cars().length === n - 1; };
    dit(!non && bouche && apres() && ok(ev), `${texte} (${non ?? 'accepté'})`);
    return dernier;
  };
  const v = map.venues.find((o) => o.dealerId === dealerId), comptoir = () => STOCK.counterOf(S, map, dealerId);
  const riche = () => { S.resources.money = 9e5; S.garage = []; if (!S.unlocks.includes('garage_planque')) S.unlocks.push('garage_planque'); pose(moi(), comptoir()); };
  neuve(); attends(v.id, true); S.time.now += 60;
  const place = essaie('achetée : une place libre', riche, (d) => ({ type: 'buy_car', index: d.index, place: 'planque', dealerId }), (ev) => S.garage.length > 0);
  dit(!plein(place), 'on marche là où elle était');
  neuve(); attends(v.id, true); S.time.now += 60;
  essaie('à l\'essai : au volant, dehors', riche, (d) => ({ type: 'test_drive', dealerId, index: d.index }), () => moi().vehicleId !== null && moi().pos.level === undefined && !!S.estate.testDrive);
  neuve(); attends(v.id, true); attends(v.id, false); S.time.now += 90;
  essaie('volée la nuit : au volant, dehors, alarme', () => pose(moi(), STOCK.displayPlaces(S, map, dealerId)[0].pos), (d) => ({ type: 'take_display_car', dealerId, index: d.index }), (ev) => moi().vehicleId !== null && moi().pos.level === undefined && ev.some((e) => e.type === 'display_car_taken'));
}

/** Chaque employé à son poste se voit et se menace depuis la place du client. Une partie copiée par comptoir : la peur de l'un ne vide pas les autres. */
function menaces(tower, venue) {
  neuve(); attends(tower.id, true); S.time.now += 60; equipe().forEach((u) => pose(u, tower.door)); envoie({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'porte' }); joue(4);
  const depart = structuredClone(S), tenus = venue.counters.filter((c) => c.clerk), mal = []; let cedent = 0;
  for (const c of tenus) {
    S = structuredClone(depart); sim = JEU.createSim(S); joue(0.35 * tenus.indexOf(c)); pose(moi(), c.pos);
    let u = null; for (let i = 0; i < 40 && !(u = GENS.clerkAt(S, c)); i++) { joue(0.5); pose(moi(), c.pos); }
    if (!u) { mal.push(`${c.id} : personne`); continue; }
    if (!LIEU.lineOfSight(S, map, c.pos, c.clerk.pos) || !LIEU.lineOfSight(S, map, c.clerk.pos, c.pos)) mal.push(`${c.id} : caché`);
    Object.assign(moi().weapon, { id: 'pistolet', ammo: 8 });
    // Refuser, fuir ou appeler est son droit : on insiste, tant qu'il est là.
    let non = null, cede = false;
    for (let k = 0; k < 4 && !cede; k++) {
      const r = refus(envoie({ type: 'demand', target: { unitId: u.id }, what: 'argent' }));
      if (!k) non = r;
      cede = joue(4).some((e) => e.type === 'demand_met' && e.unitId === u.id && e.money > 0);
    }
    if (non) mal.push(`${c.id} : ${non}`);
    if (cede) cedent++;
  }
  dit(!mal.length, `${tenus.length} employés vus et menacés depuis la place du client, ${cedent} donnent l'argent${mal.length ? ` : ${mal.join(', ')}` : ''}`);
}

for (const tower of towers) {
  const { id } = tower, { name } = W.venueById(map, id), plan0 = NAPPE.sheetLayout(tower, 0), { venue } = plan0, sac = VENUES[id], manger = venue.counters.find((c) => c.use === 'manger');
  console.log(`\n${name}, le jour`);
  neuve();
  dit(attends(id, true) && W.isVenueOpen(S, id), 'ouvre à son heure');
  S.time.now += 60; joue(0.5); equipe().forEach((u) => pose(u, tower.door));
  dit(offres().includes(`Entrer : ${name}`), `touche E dehors : ${offres().join(' | ')}`);
  let ev = envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' });
  dit(!refus(ev) && W.venueAt(S, map)?.id === id && equipe().every((u) => u.pos.level === Q.INSIDE), `entré, avec ses hommes (${refus(ev) ?? 'accepté'})`);
  ev = joue(1);
  const rideaux = venue.shops.filter((o) => o.shutter.length), dansBoutique = (h) => W.fromHome(map, h.home, Q.cellCenter(LIBRE(h)));
  if (rideaux.length) {
    dit(!S.homes.active && rideaux.every((h) => VA(S, moi().pos, dansBoutique(h))), `rideaux levés : on marche de la porte à ${rideaux.length} boutiques`);
    dit(venue.counters.every((c) => VA(S, moi().pos, c.pos)), 'et à chaque comptoir');
    const muets = venue.counters.filter((c) => ['bijoux', 'parfums', 'fleurs'].includes(c.id));
    for (const c of muets) { pose(moi(), c.pos); if (W.counterNear(S, map, 'acheter')?.counter.id !== c.id || !refus(envoie({ type: 'use_venue', venueId: id, counterId: c.id }))) dit(false, `${c.id} : ses cadeaux ne s'achètent pas`); }
    dit(muets.length === (id === 'terrasses_grande_galerie' ? 3 : 0), `${muets.length} comptoirs de cadeaux`); pose(moi(), plan0.exit.at);
    for (const h of rideaux) { pose(moi(), dansBoutique(h)); joue(0.2); if (S.homes.active?.homeId !== h.home.id || S.homes.active.enteredBy !== 'cle') dit(false, `${h.id} : pas en client`); pose(moi(), plan0.exit.at); joue(0.2); if (S.homes.active) dit(false, `${h.id} : toujours dedans une fois ressorti`); }
    dit(true, `en client dans ${rideaux.map((h) => h.name).join(', ')}`);
  } else dit(S.homes.active?.homeId === venue.shops[0].home.id && S.homes.active.enteredBy === 'cle' && S.homes.active.alarm !== 'armee', `en client dans ${venue.shops[0].home.id}`);
  if (manger) {
    joue(4);
    const loin = venue.spots.map((o) => o.pos).concat(plan0.exit.at).sort((a, b) => Q.distance(b, manger.pos) - Q.distance(a, manger.pos))[0]; pose(moi(), loin);
    const { menu, waits } = sac, item = menu.length - 1;
    dit(sert({ venueId: id, counterId: manger.id, item }).non === 'hors_de_portee', 'trop loin du comptoir : refusé');
    pose(moi(), manger.pos);
    dit(W.counterNear(S, map)?.counter.id === manger.id && W.counterNear(S, map, 'danser') === null, `comptoir à portée : ${manger.id}`);
    S.player.cash = 0; S.finance.dirty = 0; const avant = S.resources.money; S.resources.money = 0;
    dit(sert({ venueId: id, counterId: manger.id, item }).non === 'trop_cher', 'sans argent : trop cher');
    S.resources.money = 500; moi().stress = 90;
    const { non, ev: fait } = sert({ venueId: id, counterId: manger.id, item });
    dit(non === null && moi().stress <= 90 - menu[item].calm && moi().stress > 89 - menu[item].calm && S.resources.money === 500 - menu[item].price && fait.some((e) => e.type === 'venue_used' && e.money === menu[item].price), `mange « ${menu[item].name} » : ${menu[item].price} $, stress 90 → ${moi().stress.toFixed(0)}`);
    dit(sert({ venueId: id, counterId: manger.id, item }).non === (waits?.manger ? 'deja_fait' : null), 'pas deux fois de suite');
    W.venueMarks(S, id).bannedUntil = S.time.now + 60;
    dit(sert({ venueId: id, counterId: manger.id, item }).non === 'respect_insuffisant', 'banni : on ne le sert plus');
    delete S.homes.venues[id].bannedUntil;
    const a = HORLOGE.clockOf(S.time.now).hour, b = HORLOGE.clockOf(S.homes.venues[id].nextAt.manger).hour;
    dit(Math.abs((b - a + 24) % 24 - waits.manger) < 0.05, `à nouveau servi dans ${((b - a + 24) % 24).toFixed(1)} h, à l'horloge`);
    S.time.now = S.homes.venues[id].nextAt.manger + 1; joue(1.1);
    dit(!S.homes.venues, 'le délai passé, rien ne reste en mémoire');
    delete S.homes.venues; S.resources.money = avant;
  }
  joue(4); services(id, venue);
  if (sac.kind === 'hotel') { if (tower.doors?.length) chambre(tower, venue); else { const c = venue.counters.find((o) => o.use === 'chambre'); pose(moi(), c.pos); dit(sert({ venueId: id, counterId: c.id }).non === 'introuvable', 'EN ATTENTE : pas encore d\'étages dans le quartier, aucune chambre à louer'); } }
  const plan = NAPPE.sheetOf(S, map).plan;
  const { dealerId } = W.venueById(map, id);
  if (dealerId) {
    joue(1.1);
    const cars = () => BIENS.displayCars(S, map).filter((d) => d.dealerId === dealerId), n = cars().length;
    dit(n === venue.spots.filter((o) => o.use === 'voiture').length && cars().every((d) => !LIEU.isWalkable(S, map, d.at.pos.level === undefined ? Q.toCell(d.at.pos) : { ...Q.toCell(d.at.pos), level: d.at.pos.level })), `${n} voitures exposées, pleines`);
    const c = venue.counters[0]; pose(moi(), c.pos);
    dit(cars().every((d) => [1.6, -1.6].some((k) => VA(S, moi().pos, { x: d.at.pos.x + k * Math.cos(d.at.heading), z: d.at.pos.z - k * Math.sin(d.at.heading), level: d.at.pos.level }))), 'on va du vendeur à chacune');
    dit(W.counterNear(S, map, 'voiture')?.counter.id === c.id && BIENS.isSellerOpen(S, dealerId), 'le vendeur sert');
    libere(dealerId);
    voitures(dealerId, () => { equipe().forEach((u) => pose(u, tower.door)); if (W.isVenueOpen(S, id)) envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); else { S.homes.towers = { ...S.homes.towers, [id]: { brokenUntil: S.time.now + 1e5 } }; envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); } joue(1.1); });
    neuve(); attends(id, true); S.time.now += 60; equipe().forEach((u) => pose(u, tower.door)); envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); joue(1.1);
  }
  dit(VA(S, moi().pos, plan.exit.at), 'chemin du comptoir à la porte');
  pose(moi(), plan.exit.at);
  dit(offres().includes('Sortir'), 'touche E : sortir');
  ev = [...envoie({ type: 'take_floor', towerId: id, floor: null, by: 'porte' }), ...joue(1)];
  dit(!refus(ev) && !S.homes.sheet && !S.homes.active && moi().pos.level === undefined && equipe().every((u) => u.pos.level === undefined) && S.police.level === 0 && !S.crime.cases.some((c) => c.buildingId === id || c.homeId?.startsWith(id)), 'ressorti dans la rue, aucun délit');
  dit(!S.homes.list[venue.shops[0].home.id], 'la visite ne laisse aucune trace dans la sauvegarde');

  menaces(tower, venue);

  if (sac.hours[1] - sac.hours[0] === 24) continue;
  console.log(`${name}, la fermeture`);
  neuve(); attends(id, false); attends(id, true); S.time.now += 30; attends(id, false); S.time.now -= 45;
  // Deux vols déjà : il y a une alarme.
  const garde = rideaux.find((h) => h.id === 'bijoux') ?? venue.shops[0];
  W.marksOf(S, garde.home.id).protection = 2;
  pose(moi(), tower.door); envoie({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); if (rideaux.length) pose(moi(), dansBoutique(garde)); joue(0.5);
  dit(S.homes.active?.alarm === 'coupee', 'alarme coupée tant que c\'est ouvert');
  ev = joue(50);
  dit(ev.some((e) => e.type === 'venue_changed' && e.venueId === id && e.change === 'ferme_bientot') && ev.some((e) => e.type === 'venue_changed' && e.venueId === id && e.change === 'ferme'), 'prévient, puis ferme');
  dit(['armee', 'sonne'].includes(S.homes.active?.alarm), `alarme après la fermeture : ${S.homes.active?.alarm}`);
  if (rideaux.length) {
    // Chaque rideau attend que sa boutique soit vide : clients et vendeurs s'en vont d'abord.
    let t = 0; const reste = () => rideaux.filter((h) => h !== garde && !ev.some((e) => e.type === 'shutter_moved' && e.shopId === h.id && e.change === 'baisse'));
    for (; t < 60 && reste().length; t++) { ev.push(...joue(1)); if (process.argv.includes('--suivi') && t % 10 === 0) console.log(t, reste().map((h) => h.id).join(), S.mission.units.filter((u) => u.life === 'actif' && u.faction !== 'equipe' && reste().some((h) => W.inHome(map, h.home, u.pos))).map((u) => `${u.name}/${S.npc.minds[u.id]?.mode}/${S.npc.minds[u.id]?.reaction}`).join(' ; ')); }
    const bouges = ev.filter((e) => e.type === 'shutter_moved');
    dit(!bouges.some((e) => e.shopId === garde.id) && new Set(bouges.filter((e) => e.change === 'baisse').map((e) => e.shopId)).size === rideaux.length - 1, `${bouges.length} rideaux baissés ${t + 5} s après l'heure, pas le sien`);
    dit(VA(S, moi().pos, plan.exit.at) && VA(S, moi().pos, plan.back.at), 'pas enfermé : il rejoint les deux sorties');
    pose(moi(), plan.exit.at); ev = joue(15);
    dit(ev.some((e) => e.type === 'shutter_moved' && e.shopId === garde.id && e.change === 'baisse') && !VA(S, moi().pos, dansBoutique(garde)), 'le sien tombe derrière lui');
  }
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
  const active = () => S.homes.active, shop = garde;
  if (shop.shutter.length) {
    dit(!active() && !LIEU.isWalkable(S, map, Q.toCell(W.fromHome(map, shop.home, Q.cellCenter(shop.shutter[0])))), 'rideau baissé');
    pose(moi(), shop.home.doorOutside); ev.push(...envoie({ type: 'enter_home', homeId: shop.home.id, way: 'force' })); for (let i = 0; i < 600 && active()?.enteredBy == null; i++) { const pas = joue(0.05); ev.push(...pas); if (pas.some((e) => e.type === 'home_entered')) dit(pas.some((e) => e.type === 'shutter_moved' && e.shopId === shop.id && e.change === 'force'), 'rideau forcé, annoncé au même pas'); }
  }
  dit(active()?.homeId === shop.home.id && active().enteredBy !== 'cle', `dedans, alarme ${active()?.alarm} (${refus(ev) ?? 'accepté'})`);
  const loot = W.interiorOf(map, shop.home.id).furniture.filter((f) => f.loot && f.loot !== 'coffre'), sale = S.player.cash + S.finance.dirty; let ouverts = 0;
  for (const f of loot) {
    const but = W.fromHome(map, shop.home, Q.rectCenter(f.rect)), spot = LIEU.freeSpot(S, map, but, but);
    pose(moi(), spot); const o = envoie({ type: 'search_furniture', index: f.index }), vus = [...o, ...joue(8)];
    for (const e of vus) if (e.type === 'furniture_opened') for (const g of e.goods) envoie({ type: 'take_good', index: f.index, goodId: g.id });
    if (vus.some((e) => e.type === 'furniture_opened' && e.index === f.index)) ouverts++; else console.log(`       ${f.asset} ${f.index} : ${refus(o)}`);
  }
  dit(ouverts === loot.length, `${ouverts} fouilles sur ${loot.length}, ${Math.round(S.player.cash + S.finance.dirty - sale)} $ dans les poches`);
  const [safe] = W.interiorOf(map, shop.home.id).furniture.filter((f) => f.loot === 'coffre');
  if (safe) {
    const but = W.fromHome(map, shop.home, Q.rectCenter(safe.rect)); pose(moi(), LIEU.freeSpot(S, map, but, but));
    dit(refus(envoie({ type: 'search_furniture', index: safe.index })) === 'outil_manquant', 'coffre : il faut la perceuse');
    S.player.supplies.push('perceuse'); const o = envoie({ type: 'search_furniture', index: safe.index }), vus = [...o]; let t = 0;
    for (; t < 60 && !vus.some((e) => e.type === 'furniture_opened'); t++) vus.push(...joue(1));
    const vu = vus.find((e) => e.type === 'furniture_opened');
    dit(vu?.index === safe.index, `coffre percé en ${t} s, butin ${JSON.stringify(vu?.loot ?? vu?.money ?? null)} (${refus(o) ?? 'accepté'})`);
  }
  if (rideaux.length) {
    dit(VA(S, moi().pos, plan.back.at), 'du rideau forcé à la porte de derrière');
    // Un autre rideau, crocheté : il se lève sans rien casser.
    const autre = rideaux.find((h) => h.id === 'electronique') ?? rideaux.find((h) => h !== shop);
    pose(moi(), autre.home.doorOutside); joue(0.2); W.marksOf(S, autre.home.id).porte = 'ouverte';
    dit(joue(0.05).some((e) => e.type === 'shutter_moved' && e.shopId === autre.id && e.change === 'leve') && VA(S, moi().pos, dansBoutique(autre)), 'rideau crocheté : levé, on passe');
  }
  const by = tower.yard ? 'cour' : 'porte', way = W.passageOf(tower, plan, by);
  pose(moi(), way); ev = [...envoie({ type: 'take_floor', towerId: id, floor: null, by }), ...joue(1)];
  dit(!refus(ev) && !S.homes.sheet && ev.some((e) => e.type === 'home_left' && e.homeId === shop.home.id && e.taken > 0), `ressorti par ${by === 'cour' ? 'derrière' : 'la porte'}, vol compté`);
  dit(W.homeState(S, shop.home.id).restUntil > S.time.now, 'vidée : rien à y reprendre');
  attends(id, true); joue(1.2);
  const { porte, volA, protection } = W.homeState(S, shop.home.id);
  dit(porte === undefined && volA === undefined && protection === 1, `au matin : vol découvert, serrure changée (protection ${protection})`);
}

for (const v of lieux.filter((o) => !o.indoor && o.outside.length)) {
  console.log(`\n${v.name}, dehors`);
  neuve(); attends(v.id, true); S.time.now += 60;
  const [c] = v.outside; pose(moi(), c.pos); joue(3); pose(moi(), c.pos);
  const cars = BIENS.displayCars(S, map).filter((d) => d.dealerId === v.dealerId);
  dit(W.counterNear(S, map)?.venue.id === v.id && W.venueAt(S, map) === null, `comptoir ${c.id} à portée`);
  dit(v.outside.every((o) => REMISE.isReached(map, o.pos) && LIEU.isWalkable(S, map, Q.toCell(o.pos)) && (!o.clerk || LIEU.isWalkable(S, map, Q.toCell(o.clerk.pos)))), 'places libres, avec les voitures exposées');
  dit(Array.from({ length: 12 }, (_, i) => ({ x: c.pos.x + 25 * Math.cos(i * 0.52), z: c.pos.z + 25 * Math.sin(i * 0.52) })).filter((p) => LIEU.isWalkable(S, map, Q.toCell(p)) && LIEU.findPath(S, map, p, c.pos)).length >= 4, 'on y arrive à pied, entre les voitures');
  if (v.kind === 'casse') dit(BIENS.displayCars(S, map).some((d) => d.dealerId === 'casse') && W.counterNear(S, map, 'epave') !== null, 'voitures de la casse exposées');
  if (v.dealerId) dit(cars.length > 0 && cars.every((d) => !LIEU.isWalkable(S, map, Q.toCell(d.at.pos))), `${cars.length} voitures exposées, pleines`);
  if (v.dealerId) { libere(v.dealerId); voitures(v.dealerId, () => { pose(moi(), v.outside[0].pos); joue(3); }); neuve(); attends(v.id, true); }
  if (c.use === 'manger') {
    S.resources.money = 500; moi().stress = 80;
    dit(sert({ venueId: v.id, counterId: c.id, item: 0 }).non === null && moi().stress < 80, 'servi à pied');
    delete S.homes.venues; neuve(); attends(v.id, true); S.time.now += 60; S.resources.money = 500; pose(moi(), c.pos);
    const b = map.buildings.find((o) => o.id === v.id), heading = Q.headingTo(Q.frontPoint(b, 0), Q.frontPoint(b, 1)), cote = { x: Math.cos(heading), z: -Math.sin(heading) }, sens = Q.distance({ x: c.pos.x + cote.x, z: c.pos.z + cote.z }, b.pos ?? { x: b.rect.cx + b.rect.w / 2, z: b.rect.cz + b.rect.d / 2 }) > Q.distance(c.pos, b.pos ?? { x: b.rect.cx + b.rect.w / 2, z: b.rect.cz + b.rect.d / 2 }) ? 1 : -1;
    let auto = null;
    for (const loin of [1.4, 1.8, 2.2, 2.6, 3]) auto ??= ROUTE.spawnVehicle({ state: S, map, rng: { next: () => 0.5, range: (a) => a, int: (a) => a, chance: () => false, pick: (l) => l[0], shuffle: (l) => [...l] }, emit: () => {} }, { model: 'voiture_a', pos: { x: c.pos.x + sens * loin * cote.x, z: c.pos.z + sens * loin * cote.z }, heading, role: 'equipe', mode: 'conduit', crew: [moi()] });
    dit(!!auto && moi().vehicleId === auto.id && W.counterNear(S, map)?.counter.id === c.id, 'une voiture tient le long du guichet');
    dit(sert({ venueId: v.id, counterId: c.id, item: 0 }).non === null, 'servi au volant');
  }
  attends(v.id, false);
  dit(!W.isVenueOpen(S, v.id), 'ferme le soir');
}

// Le port n'a pas de comptoir : un nom, des heures et une cour. Ses camions et son gardien sont chez `traffic` et `npc`.
for (const v of lieux.filter((o) => !o.indoor && !o.outside.length)) {
  console.log(`\n${v.name}, sans comptoir`);
  neuve();
  const b = map.buildings.find((o) => o.id === v.id);
  dit(attends(v.id, true) && attends(v.id, false) && REMISE.isReached(map, Q.frontPoint(b, 1)), 'ses heures passent, on arrive à sa porte à pied');
}

oublie(file);
console.log(fautes ? `\n${fautes} FAUTES` : '\nLIEUX : TOUT PASSE');
process.exit(fautes ? 1 : 0);
