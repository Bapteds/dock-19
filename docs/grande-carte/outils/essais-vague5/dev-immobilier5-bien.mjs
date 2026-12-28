import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('core/sim.ts')}; export * as TYPES from ${src('core/types.ts')}; export * as Q from ${src('core/query.ts')}; export * as LIEU from ${src('core/world/geometry.ts')};
 export * as NAPPE from ${src('core/world/sheet.ts')}; export * as BIEN from ${src('core/property/index.ts')}; export * as VILLE from ${src('core/city/index.ts')}; export { interactionsOf } from ${src('core/player/interactions.ts')}; export { createSaveStore } from ${src('save/index.ts')};` });
const { JEU, TYPES, Q, LIEU, NAPPE, BIEN, VILLE, MONDE: W } = V, map = W.getMap();
const mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
let fautes = 0; const dit = (ok, t, plus = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}${plus !== '' ? ` : ${plus}` : ''}`); };
// Bien d'essai : 2e étage, porte a ; le voisin de palier est 2/b.
const tower = map.towers.find((t) => t.id === 'corniche_bloc_immeuble_1'), HOME = `${tower.id}/2/a`, VOISIN = `${tower.id}/2/b`, ID = 'bien_essai';
if (!tower.doors.includes('2/a')) tower.doors.push('2/a');
const d = tower.door, avant = JSON.stringify(map.properties.map((p) => p.id));
const neuf = JEU.createNewGame(7), prix0 = map.properties.map((p) => JSON.stringify(BIEN.propertyPrices(neuf, p.id))).join();
map.properties.push({ id: ID, kind: 'studio', buildingId: tower.id, homeId: HOME, streetId: null, name: 'Studio essai', door: { ...d }, sign: { pos: { ...d }, heading: 0 },
  homeZone: { cx: Math.floor(d.x) - 4, cz: Math.floor(d.z) - 4, w: 9, d: 9 }, vehicleSpawn: { pos: { ...d }, heading: 0 }, garageSlots: [] });
let S = JEU.createNewGame(31), sim = JEU.createSim(S);
const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
const pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const fait = (c) => { sim.dispatch(c); return joue(0.05).find((e) => e.type === 'command_rejected')?.reason ?? null; };
const a = (h) => { while (Math.floor(VILLE.clockOf(S.time.now).hour) !== h) S.time.now += 10; };
S.unlocks.push('immobilier'); S.resources.money = 60000; S.phone.nextIncidentAt = Infinity;
sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity;
const mur = () => { const h = W.homeDef(HOME); return LIEU.isWalkable(S, map, Q.toCell(W.fromHome(map, h, Q.cellCenter(h.door)))); };
const dedans = () => { const h = W.homeDef(HOME), r = h.interior; const c = { x: Math.min(Math.max(h.door.cx, r.cx), r.cx + r.w - 1) + 0.5, z: Math.min(Math.max(h.door.cz, r.cz), r.cz + r.d - 1) + 0.5 }; return W.fromHome(map, h, c); };
const palier = () => W.homeDef(HOME).doorOutside;
const monte = (floor, by) => { const at = W.passageOf(tower, S.homes.sheet ? NAPPE.sheetOf(S, map).plan : null, by); pose(at); return fait({ type: 'take_floor', towerId: tower.id, floor, by }); };

a(23); dit(W.towerDoor(S, tower) === 'fermee' && !BIEN.hasTowerKey(S, tower.id) && !BIEN.hasHomeKey(S, HOME), 'avant achat, la nuit : immeuble fermé, aucune clé');
const cle = () => { pose(d); return fait({ type: 'enter_home', homeId: tower.id, way: 'cle' }); };
let r0 = monte(0, 'porte'), r1 = S.homes.sheet ? 'déjà dedans' : cle(); dit(r0 !== null && r1 === 'outil_manquant', "avant achat, la nuit : ni porte ni clé", `${r0}, ${r1}`);
if (S.homes.sheet) monte(null, 'porte');
a(12); pose(d); joue(0.1);
dit(V.interactionsOf(S).some((i) => i.command.propertyId === ID && i.command.type === 'buy_property' && !i.reason), 'proposé à la porte de la rue');
const argent = S.resources.money, prix = BIEN.propertyPrices(S, ID).buy;
dit(fait({ type: 'buy_property', propertyId: ID }) === null && S.estate.list[ID].tenure === 'achete', 'acheté', `${argent - S.resources.money} pour ${prix}`);
dit(BIEN.hasTowerKey(S, tower.id) && BIEN.hasHomeKey(S, HOME) && !BIEN.hasHomeKey(S, VOISIN) && !BIEN.isOwnHome(S, VOISIN), 'clé du logement et de l’immeuble, pas celle du voisin');
a(23); dit(W.towerDoor(S, tower) === 'fermee', 'la nuit, la porte est fermée aux autres');
pose(d); joue(0.1); dit(JEU.checkCommand(S, { type: 'enter_home', homeId: tower.id, way: 'cle' }) === null && V.interactionsOf(S).some((i) => i.command?.homeId === tower.id && i.command.way === 'cle' && !i.reason) || V.interactionsOf(S).some((i) => i.command?.type === 'take_floor' && !i.reason), 'E ouvre la porte avec la clé', V.interactionsOf(S).filter((i) => i.command?.type !== 'set_property_use').map((i) => `${i.label} [${i.command.type} ${i.command.way ?? ''} ${i.reason ?? 'possible'}]`).join(', '));
dit(V.interactionsOf(S)[0]?.command.type === 'take_floor', 'entrer est le premier choix de E', V.interactionsOf(S)[0]?.label);
let r = cle(); dit(r === null && S.homes.sheet?.floor === 0, 'la nuit, il entre avec sa clé', r ?? '');
r = monte(2, 'ascenseur'); dit(r === null && S.homes.sheet?.floor === 2, "l'ascenseur le mène au 2e", r ?? '');
if (S.homes.sheet?.floor === 2) {
  pose(palier()); joue(1.2);
  dit(V.interactionsOf(S).some((i) => i.command.propertyId === ID), 'le bien se gère depuis le palier', V.interactionsOf(S).map((i) => i.label).join(', '));
  dit(!!mur(), 'sa porte est libre dans la grille');
  sim.dispatch({ type: 'order', unitIds: [moi().id], order: { type: 'aller', to: dedans() } }); joue(3);
  dit(BIEN.atHome(S)?.id === ID && !S.homes.active, 'il marche jusque chez lui, sans cambriolage');
  pose(palier()); joue(0.1);
  dit(!S.mission.units.some((u) => u.faction === 'civil' && W.inHome(map, W.homeDef(HOME), u.pos)), 'personne d’autre chez lui', S.mission.units.filter((u) => u.faction === 'civil' && u.pos.level === 12).length + ' habitants au 2e');
  for (const way of ['force', 'crochetage']) { r = fait({ type: 'enter_home', homeId: HOME, way }); dit(r === 'bien_occupe', `${way} chez soi refusé`, r); }
  dit(W.homeFacts(S, HOME).owned === true && W.homeFacts(S, VOISIN).owned === false, 'noté à lui, pas le voisin');
  S.player.supplies.push('crochets', 'pied_de_biche'); pose(W.homeDef(VOISIN).doorOutside); joue(0.1);
  r = JEU.checkCommand(S, { type: 'enter_home', homeId: VOISIN, way: 'force' }); dit(r === null, 'le voisin de palier reste cambriolable', r ?? '');
  pose(dedans()); joue(0.1);
  for (const [use, lits] of [['logement', 1], ['planque', 0]]) { const b = BIEN.extraBeds(S); r = fait({ type: 'set_property_use', propertyId: ID, use }); dit(r === null && S.estate.list[ID].use === use, `usage ${use} choisi de chez soi`, r ?? `lits ${b} -> ${BIEN.extraBeds(S)}`); }
  dit(BIEN.hideoutsOf(S).includes(ID), 'il sert de planque');
  // Locataire : la clé du logement passe à lui, sauf le temps de sortir.
  fait({ type: 'set_property_use', propertyId: ID, use: 'location' }); S.estate.list[ID].candidate = { kind: 'tranquille', name: 'Essai', since: 0, mood: 70, complaintUntil: null, noticed: 0, owed: 0, role: null };
  r = fait({ type: 'accept_tenant', propertyId: ID }); joue(1.2); dit(r === null && BIEN.hasHomeKey(S, HOME) && mur(), 'loué pendant qu’il est dedans : il peut sortir', r ?? '');
  pose(palier()); joue(1.2); dit(!BIEN.hasHomeKey(S, HOME) && !mur() && BIEN.hasTowerKey(S, tower.id) && JEU.checkCommand(S, { type: 'enter_home', homeId: HOME, way: 'force' }) === 'bien_occupe', 'sorti : porte fermée, toujours pas cambriolable, clé de l’immeuble gardée');
  fait({ type: 'evict_tenant', propertyId: ID }); joue(1.2); dit(mur(), 'locataire parti : sa porte s’ouvre de nouveau');
  pose(dedans()); joue(0.1); fait({ type: 'set_property_use', propertyId: ID, use: 'planque' });
  await V.createSaveStore().save('auto', S); const lu = await V.createSaveStore().load('auto');
  dit(lu.status === 'ok', 'enregistré et relu', lu.error ?? '');
  S = lu.file.state; sim = JEU.createSim(S); joue(1);
  dit(S.estate.list[ID].use === 'planque' && BIEN.atHome(S)?.id === ID && BIEN.hasHomeKey(S, HOME) && BIEN.hasTowerKey(S, tower.id) && S.homes.sheet?.floor === 2, 'rechargé : chez lui au 2e, clés et usage gardés');
  r = fait({ type: 'sell_property', propertyId: ID }); dit(r === 'hors_de_portee', 'vente refusée de l’intérieur', r);
  pose(palier()); joue(0.1); const m = S.resources.money, p = BIEN.propertyPrices(S, ID).sell;
  r = fait({ type: 'sell_property', propertyId: ID }); dit(r === null && S.resources.money - m >= p * 0.99, 'revendu sur le palier', r ?? S.resources.money - m);
  joue(1.2); dit(!BIEN.isOwnHome(S, HOME) && !BIEN.hasHomeKey(S, HOME) && !BIEN.hasTowerKey(S, tower.id) && !mur(), 'plus de clé, porte refermée');
  r = JEU.checkCommand(S, { type: 'enter_home', homeId: HOME, way: 'force' }); dit(r === null, 'redevenu cambriolable', r ?? '');
}
map.properties.pop();
const apres = map.properties.map((p) => JSON.stringify(BIEN.propertyPrices(neuf, p.id))).join();
dit(prix0 === apres && JSON.stringify(map.properties.map((p) => p.id)) === avant, '20 biens actuels, prix inchangés', map.properties.slice(0, 9).map((p) => BIEN.propertyPrices(neuf, p.id).buy).join(' '));
oublie(file); console.log(fautes ? `${fautes} FAUTES` : 'TOUT PASSE');
