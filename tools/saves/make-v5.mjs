// node tools/saves/make-v5.mjs [dossier] : refait les parties d'essai de la V4 (sauvegarde version 5), V4 ouverte.
// Chaque situation est jouée par les vraies commandes quand elles répondent. Sinon son état est écrit à la main, en suivant
// `types-v4.ts`, et le nom affiché le dit. À relancer après un changement de règle, puis `node tools/check-save.mjs`.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as openServer } from 'vite';
// Sans surveillance des fichiers : voir `tools/check-save.mjs`.
const createServer = async (options) => { const server = await openServer(options); await server.watcher.close(); return server; };

const OUT = process.argv[2] ?? fileURLToPath(new URL('.', import.meta.url));
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const L = (p) => vite.ssrLoadModule(p);
const { createNewGame, createSim, createContext, checkCommand } = await L('/src/core/sim.ts');
const { openV4 } = await L('/src/core/query.ts');
const { TICK_DT, DISTRICT_IDS } = await L('/src/core/types.ts');
const crime = await L('/src/core/crime/index.ts');
const { hearDeaths } = await L('/src/core/contracts/vengeance.ts');
const npc = await L('/src/core/npc/index.ts');
const { publishNews } = await L('/src/core/city/index.ts');
const { spawnEnemy, enterCivic, civicLayout } = await L('/src/core/world/index.ts');
const { spawnVehicle } = await L('/src/core/traffic/index.ts');
const { createRecruit } = await L('/src/core/economy/index.ts');
const { CONTRACTS, CRIME } = await L('/src/data/index.ts');
const { createSaveStore } = await L('/src/save/index.ts');
const mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
openV4();

const run = (sim, seconds) => { const ev = []; for (let i = 0; i < seconds / TICK_DT; i++) ev.push(...sim.update(TICK_DT + 1e-9)); return ev; };
const send = (sim, ...c) => { for (const x of c) sim.dispatch(x); return sim.update(0).filter((e) => e.type === 'command_rejected').map((e) => `${e.command.type} ${e.reason}`); };
const can = (s, c) => checkCommand(s, c) === null;
const me = (s) => s.mission?.units.find((u) => u.manId === -1);
const id = (s) => s.nextId++;
/** Un habitant : le vrai s'il existe, sinon un de ceux de la V3. */
function someone(s, map, i) {
  const all = npc.everyone(s);
  if (all.length) return npc.personOf(s, all[(i * 37) % all.length]);
  const homes = map.homes.filter((h) => npc.residentsOf(h.id).length), home = homes[i % homes.length], r = npc.residentsOf(home.id)[0];
  return { ...r, buildingId: home.buildingId ?? home.id };
}
function city(seed, men = 1) {
  const s = createNewGame(seed), sim = createSim(s);
  s.resources.money = 6000; s.finance.dirty = 2400; s.stats.cambriolages = 4;
  run(sim, 5); const no = send(sim, { type: 'enter_city', streetId: sim.map.hideout.streetId, followerIds: s.men.slice(0, men).map((m) => m.id) });
  if (no.length) throw new Error(no.join()); run(sim, 3);
  return [s, sim, createContext(s, 0)];
}
function inspector(s, temper = 'methodique') {
  const who = { id: id(s), name: `Inspecteur ${CRIME.inquiry.names[1]}`, temper, grudge: 12, boughtUntil: 0 };
  s.crime.inspectors.push(who); return who;
}
/** Un dossier complet, écrit à la main. */
function caseFile(s, map, person, pos, streetId, more = {}) {
  const now = s.time.now, at = now - 300, file = {
    id: id(s), kind: 'meurtre', status: 'enquete', at, pos: { ...pos }, streetId, buildingId: person.buildingId,
    victim: { name: person.name, personId: person.id }, bodyId: null, byPlayer: true, manIds: [-1], heatPaid: true,
    discovery: { stage: 'trouve', nextAt: null, byId: null, gestures: ['eteindre'], door: 'forcee', enterChance: 0, missing: false },
    steps: [
      { at, what: 'crime', personId: null, text: `${person.name} est mort.`, known: true },
      { at: at + 180, what: 'collegue', personId: null, text: 'Un collègue est passé, la porte était forcée.', known: true },
      { at: at + 181, what: 'trouve', personId: null, text: 'Il a trouvé le corps et prévenu la police.', known: true },
    ],
    clues: [
      { id: id(s), kind: 'corps', at: at + 200, strength: 20, until: null, collected: true, known: true, ref: null, label: 'Le corps', action: null },
      { id: id(s), kind: 'temoin', at: at + 210, strength: 30, until: now + 1500, collected: true, known: true, ref: null, label: 'Un voisin a vu quelqu\'un sortir', action: null },
    ],
    inspectorId: null, progress: 50, nextAt: now + 120, suspects: [{ name: 'Vous', gang: null, isPlayer: true, weight: 50 }], known: true, warrant: null,
    aftermath: { sealedUntil: now + 300, flowersUntil: now + 360, funeralAt: now + 240, emptiedAt: now + 420, closedUntil: 0 }, memo: {}, ...more,
  };
  s.crime.cases.push(file); return file;
}
const arrest = (s) => { s.player.memo.prise = 45; s.player.status = { kind: 'arrete' }; };

const SCENES = {
  /** Au tribunal, une réponse donnée sur trois. */
  proces() {
    const [s, sim, ctx] = city(51), who = someone(s, sim.map, 3), file = caseFile(s, sim.map, who, me(s).pos, s.mission.streetId);
    file.inspectorId = inspector(s).id; file.status = 'mandat'; file.progress = 100; file.warrant = { propertyId: null, at: s.time.now + 90, done: false };
    publishNews(ctx, { kind: 'enquete', caseId: file.id, streetId: file.streetId, name: who.name, body: `Un mandat est signé après la mort de ${who.name}.`, source: 'journal' });
    arrest(s);
    if (can(s, { type: 'open_trial', lawyer: 'habitue' })) { const no = send(sim, { type: 'open_trial', lawyer: 'habitue' }, { type: 'trial_choice', choice: 'nier' }); return [s, `jouée, ${s.justice.trial?.choices}, refus : ${no}`, s.justice.trial?.choices.length === 1]; }
    s.justice.trial = { caseIds: [file.id], lawyer: 'habitue', charge: 42, choices: ['nier'], verdict: null, fine: 0, until: 0 };
    return [s, 'à la main', true];
  },
  /** En prison, une séance en cours. */
  prison() {
    const [s, sim, ctx] = city(52);
    const who = someone(s, sim.map, 5), file = caseFile(s, sim.map, who, me(s).pos, s.mission.streetId, { status: 'mandat', progress: 100 }); file.inspectorId = inspector(s, 'acharne').id;
    arrest(s);
    if (can(s, { type: 'open_trial', lawyer: 'commis' })) {
      send(sim, { type: 'open_trial', lawyer: 'commis' });
      for (const choice of ['nier', 'garder_silence', 'defi']) send(sim, { type: 'trial_choice', choice });
      if (s.justice.trial && s.justice.trial.verdict !== 'peine') { s.justice.trial.verdict = 'peine'; s.justice.trial.fine = 0; s.justice.trial.until = s.time.now + 600; }
      send(sim, { type: 'close_trial' }); run(sim, 2);
      const no = send(sim, { type: 'enter_prison' }); run(sim, 5);
      if (s.mission?.sortie?.civic === 'prison') { const inmateId = s.justice.prison.inmates[0]?.id ?? null; send(sim, { type: 'prison_act', act: 'parler', inmateId }); run(sim, 5); return [s, 'jouée', true]; }
      if (s.justice.prison) return [s, `jouée, sans la séance (${no})`, true];
      return [s, `échec : ${no}`, false];
    }
    send(sim, { type: 'choose_sentence', choice: 'peine' }); s.player.status.until = s.time.now + 600; s.crime.cases = [];
    s.crime.archive.push({ id: file.id, kind: file.kind, at: file.at, endedAt: s.time.now, streetId: file.streetId, victim: who.name, outcome: 'peine', byPlayer: true });
    const names = ['Lucas Ferrand', 'Idriss Belkacem', 'Théo Marchal', 'Yann Le Goff', 'Marco Silvestri', 'Paul Vernier', 'Samir Haddad', 'Bruno Castel'];
    s.justice.prison = {
      since: s.time.now, until: s.time.now + 600, playing: false, respect: 14, escape: 15, phoneAt: s.time.now + 120, memo: {},
      inmates: names.map((name, i) => ({ id: id(s), name, model: i % 2 ? 'detenu_1' : 'detenu_2', gang: [null, 'frappes', 'dockers', 'famille'][i % 4], relation: i * 9 - 20, recruit: i === 4 ? createRecruit(ctx).man : null })),
    };
    s.justice.record.push({ at: s.time.now, verdict: 'peine', kinds: ['meurtre'] });
    const played = civicLayout('prison').spots.length > 0 && enterCivic(ctx, 'prison'); s.justice.prison.playing = played && s.phase === 'mission';
    run(sim, 2);
    return [s, `à la main, ${played ? 'séance ouverte par `enterCivic`' : 'sans séance'}`, true];
  },
  /** Ambulance et police sur place, inspecteur en route, journal en attente. */
  secours() {
    const [s, sim, ctx] = city(53), u = me(s), who = someone(s, sim.map, 7), at = { x: u.pos.x + 4, z: u.pos.z };
    const body = { id: id(s), unitId: null, name: who.name, model: who.model, pos: at, homeId: null, vehicleId: null, byPlayer: true, diedAt: s.time.now - 20 };
    s.npc.bodies.push(body);
    const report = { kind: 'meurtre', pos: at, buildingId: null, victim: { name: who.name, personId: who.id }, bodyId: body.id, byPlayer: true, manIds: [-1], seen: true, heatPaid: true };
    const real = crime.openCase(ctx, report);
    if (real !== null) {
      for (let i = 0; i < 180 && !s.crime.calls.some((c) => c.status === 'sur_place'); i++) { u.hp = 100; run(sim, 1); }
      if (s.crime.calls.some((c) => c.status === 'sur_place')) return [s, `jouée, ${s.crime.calls.map((c) => `${c.kind} ${c.status}`)}`, true];
      return [s, `dossier ouvert mais aucun secours sur place : ${s.crime.calls.map((c) => `${c.kind} ${c.status}`)}`, false];
    }
    const now = s.time.now, file = caseFile(s, sim.map, who, at, s.mission.streetId, { status: 'signale', bodyId: body.id, buildingId: null, progress: 0, nextAt: null, at: now - 20, suspects: [], clues: [], steps: [
      { at: now - 20, what: 'crime', personId: null, text: `${who.name} est mort.`, known: true }, { at: now - 18, what: 'trouve', personId: null, text: 'Une passante a appelé.', known: true }] });
    file.inspectorId = inspector(s, 'corruptible').id;
    s.crime.traces.push({ id: id(s), kind: 'sang', pos: { ...at }, heading: 0, buildingId: null, outside: true, at: now, strength: 0.9, fixedAt: null, caseId: file.id }, { id: id(s), kind: 'douille', pos: { x: at.x + 1, z: at.z }, heading: 1, buildingId: null, outside: true, at: now, strength: 1, fixedAt: null, caseId: file.id });
    const crew = [0, 1].map((i) => spawnEnemy(ctx, s.mission, 'secouriste', 'secours', { x: at.x + 1 + i, z: at.z + 1 }, null, at, s.mission.streetId));
    const slot = sim.map.streets[s.mission.streetId].policeCarSlots[0], spot = { x: slot.rect.cx + slot.rect.w / 2, z: slot.rect.cz + slot.rect.d / 2 };
    const van = spawnVehicle(ctx, { model: 'ambulance', pos: spot, heading: (slot.rot * Math.PI) / 2, role: 'secours', mode: 'gare' });
    s.crime.calls.push(
      { id: id(s), kind: 'ambulance', caseId: file.id, pos: { ...at }, calledBy: null, status: 'sur_place', arrivesAt: now - 5, leavesAt: now + 40, vehicleId: van?.id ?? null, unitIds: crew.map((c) => c.id), patientId: null },
      { id: id(s), kind: 'police', caseId: file.id, pos: { ...at }, calledBy: null, status: 'sur_place', arrivesAt: now - 2, leavesAt: now + 118, vehicleId: null, unitIds: [], patientId: null },
      { id: id(s), kind: 'inspecteur', caseId: file.id, pos: { ...at }, calledBy: null, status: 'route', arrivesAt: now + 28, leavesAt: now + 88, vehicleId: null, unitIds: [], patientId: null });
    s.crime.stain = { outfit: s.player.outfit, at: now, caseId: file.id };
    publishNews(ctx, { kind: 'crime', caseId: file.id, streetId: file.streetId, name: who.name, body: `${who.name} a été retrouvé sans vie.`, source: 'radio' });
    return [s, `à la main, ambulance ${van ? 'garée' : 'absente'}`, true];
  },
  /** Contrat accepté, cible repérée, gardes ; une vengeance avertie en même temps. */
  contrat() {
    const [s, sim, ctx] = city(54, 2); let how = 'à la main';
    for (let i = 0; i < 900 && !s.contracts.list.length; i++) { me(s).hp = 100; run(sim, 1); if (i === 60) s.contracts.nextOfferAt = Math.min(s.contracts.nextOfferAt, s.time.now); if (i > 5 && s.contracts.nextOfferAt === 0) break; }
    const offer = s.contracts.list[0];
    if (offer && can(s, { type: 'accept_contract', contractId: offer.id })) {
      const no = send(sim, { type: 'accept_contract', contractId: offer.id }, { type: 'set_approach', contractId: offer.id, approach: 'discrete' }); how = `jouée, « ${offer.title} », refus : ${no}`; run(sim, 5);
    } else {
      const t = CONTRACTS.templates[0], street = sim.map.streets[t.streetId], pos = { ...street.civilianSpawns[0] }, building = sim.map.buildings[0].id;
      s.contracts.seen.push(t.id);
      s.contracts.list.push({
        id: id(s), templateId: t.id, clientId: t.clientId, goal: t.goal, title: t.title, brief: t.brief, streetId: t.streetId,
        target: { kind: t.targetKind, name: t.targetName, model: t.model, gang: t.gang, guards: t.guards, weakness: t.weakness, routine: [{ from: 0, to: 12, buildingId: building, pos }, { from: 12, to: 24, buildingId: building, pos: { ...street.civilianSpawns[1] ?? pos } }] },
        reward: { money: 0, materials: 0, influence: t.influence, parts: 0 }, dirty: t.money, status: 'accepte', until: s.time.now + t.time, approach: 'discrete', known: ['routine'], progress: 0.3, unitIds: [], dropoff: { ...sim.map.streets[s.mission.streetId].civilianSpawns[0] }, memo: {},
      });
    }
    if (!s.contracts.vengeances.length) {
      // Le mort et son dossier sont écrits ; la vengeance naît et prévient par les vraies règles de `contracts`.
      const dead = someone(s, sim.map, 9), file = caseFile(s, sim.map, dead, me(s).pos, s.mission.streetId), told = createContext(s, 0);
      npc.setFate(told, dead.id, 'mort', null, file.id);
      for (let i = 0; i < 200 && !s.contracts.vengeances.length; i++) { delete s.contracts.memo[`deuil_${file.id}`]; hearDeaths(told); }
      const v = s.contracts.vengeances[0]; if (v) v.nextAt = s.time.now;
      for (let i = 0; i < 30 && v?.stage === 'colere'; i++) { me(s).hp = 100; run(sim, 1); }
      how += v ? `, vengeance par les vraies règles : ${v.kind}, ${v.stage}, ${v.warning}, réponses ${v.answers}` : ', aucune vengeance';
    }
    run(sim, 1);
    return [s, how, s.contracts.list.some((c) => c.status === 'accepte') && s.contracts.vengeances.some((v) => v.stage === 'avertissement' && v.answers.length > 0)];
  },
  /** Deuxième ville : `leave_city` pour de vrai, puis une minute de jeu. */
  prestige() {
    const s = createNewGame(55), sim = createSim(s); run(sim, 60);
    // Le sommet de la première ville, écrit à la main : il demande 40 heures de jeu.
    Object.assign(s.resources, { money: 900000, influence: 800, parts: 300 }); s.stats.quartiers_controles = 3; s.stats.argent_gagne = 2e6;
    for (const d of DISTRICT_IDS) Object.assign(s.districts[d], { controlled: true, bossBeaten: true, reputation: 40 });
    for (const st of Object.values(s.streets)) Object.assign(st, { owner: 'joueur', heldSince: s.time.now });
    for (const p of Object.values(s.estate.list).slice(0, 10)) Object.assign(p, { tenure: 'achete', paid: 20000, since: s.time.now });
    s.legacy.points = 20; s.legacy.earned = 20; run(sim, 5);
    const bought = ['capital', 'vieille_garde', 'armes_cachees'].flatMap((upgradeId) => send(sim, { type: 'buy_upgrade', upgradeId })), item = Object.keys(s.items).map(Number).at(-1) ?? null;
    const no = send(sim, { type: 'leave_city', manIds: s.men.slice(0, 2).map((m) => m.id), itemId: item }); run(sim, 60);
    return [s, `jouée, ${s.legacy.prestiges} ville quittée, ${s.legacy.upgrades.length} améliorations, refus : ${[...bought, ...no]}`, s.legacy.prestiges === 1];
  },
};

let bad = 0;
for (const [name, make] of Object.entries(SCENES)) {
  let state, how, good;
  try { [state, how, good] = make(); } catch (e) { bad++; console.log(`ECHEC v5-${name} : ${e.stack.split('\n').slice(0, 4).join('\n')}`); continue; }
  if (!good) { bad++; console.log(`ECHEC v5-${name} : ${how}`); continue; }
  mem.clear(); await createSaveStore().save('auto', state);
  const raw = mem.get('clan.sauvegarde.auto'); writeFileSync(`${OUT.replace(/\/?$/, '/')}v5-${name}.json`, raw);
  console.log(`ok    v5-${name} (${Math.round(raw.length / 1024)} Ko) : ${how}`);
}
await vite.close(); process.exit(bad ? 1 : 0);
