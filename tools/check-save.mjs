// node tools/check-save.mjs : vraies parties de chaque version (tools/saves), puis situations de jeu, par le vrai `SaveStore`.
// Vérifie que rien ne se perd à la migration ni à l'aller-retour, puis la météo, le journal et le poids de la V4.
// Puis : parties faites dans le quartier d'essai disparu, places devenues impossibles, coupures à chaque écriture, navigateur plein ou sans
// IndexedDB, retour en arrière. Rien ici ne suppose un tracé : à relancer quand la ville, l'état ou `src/save` change.
// Les groupes `lieux` (essai de voiture, chambre louée, fermeture, rideau forcé, camion du port) et `vague4` (parties de `make-vague4.mjs`) suivent la vague 5 ; `vie`, la vague 6 (parties de `make-vague5.mjs`).
// Chaque groupe de `GROUPS` tourne dans son propre processus, tous en même temps. Un seul : `--groupe=coupures`.
// Le groupe `dessous` recharge une partie laissée sous 100 bâtiments neufs, 30 clôtures et 20 plans d'eau tirés à graine (`--graine=2`, `--sous=400`).
// Le groupe `places` prend l'exemple le plus proche de chaque endroit impossible autour de `--autour=60,40`.
// `--heures=10` joue aussi une longue partie avec les 400 habitants. Parties V4 : `tools/saves/make-v5.mjs` ; quartier d'essai : `make-v7.mjs`.
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer as openServer } from 'vite';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
/**
 * `watch: null` se perd dans Vite : `server.watch` finit `undefined` et les fichiers restent surveillés. Un fichier de `src` écrit par un autre pendant le chargement
 * faisait réexécuter `world` au milieu de la ville (« reading 'origin' », « rectBox before initialization »). Surveillance fermée : chaque module ne s'exécute qu'une fois.
 */
const createServer = async (options) => { const server = await openServer(options); await server.watcher.close(); return server; };

/** Début du nom des parties de chaque groupe. */
const GROUPS = {
  anciennes: ['anciennes sauvegardes'], jeu: ['planque,', 'corps', 'trois', 'dans une', 'vendeur', 'contenus', 'téléphone'], ville: ['ville selon', 'météo', 'lieu public', 'journal'],
  poids: ['poids', 'partie longue'], essai: ['quartier d\'essai'], places: ['places'], dessous: ['sous la ville neuve'], recul: ['façades'], immeubles: ['immeubles'], lieux: ['lieux'], suite6: ['suite de la vague 6'], vague4: ['ville de la vague 4'], vie: ['vie :'], coupures: ['coupures', 'retour en arrière', 'navigateur'],
};
const GROUP = process.argv.find((a) => a.startsWith('--groupe='))?.slice(9) ?? null;
if (GROUP && !GROUPS[GROUP]) { console.log(`Groupes : ${Object.keys(GROUPS).join(', ')}`); process.exit(1); }
/**
 * Tout le monde écrit dans `src` : deux passages de suite n'éprouvaient pas le même jeu, et un tirage de plus déplace tout le reste. Le code est donc copié au départ,
 * une fois pour tous les groupes. Même empreinte, même résultat ; une empreinte différente explique un résultat différent.
 */
const MINE = !process.env.CLAN_COPIE, COPY = MINE ? realpathSync(mkdtempSync(`${tmpdir()}/clan-save-src-`)) : process.env.CLAN_COPIE;
if (MINE) {
  const from = fileURLToPath(new URL('..', import.meta.url)), hash = createHash('sha256'); cpSync(`${from}src`, `${COPY}/src`, { recursive: true });
  for (const f of ['package.json', 'tsconfig.json', 'tsconfig.core.json', 'vite.config.ts']) cpSync(`${from}${f}`, `${COPY}/${f}`); symlinkSync(`${from}node_modules`, `${COPY}/node_modules`);
  for (const f of readdirSync(`${COPY}/src`, { recursive: true }).sort()) if (/^(core|data|save)\/.*\.(ts|json)$/.test(f)) hash.update(f).update(readFileSync(`${COPY}/src/${f}`));
  process.on('exit', () => rmSync(COPY, { recursive: true, force: true })); console.log(`code ${hash.digest('hex').slice(0, 8)}`);
}
process.chdir(COPY);
if (!GROUP) {
  // Trois groupes à la fois : la machine sert aussi aux autres, et `poids` mesure des temps.
  const t0 = Date.now(), names = Object.keys(GROUPS), ends = [], left = [...names];
  const one = (name) => new Promise((done) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), `--groupe=${name}`], { env: { ...process.env, CLAN_COPIE: COPY } }); let text = '';
    for (const pipe of [child.stdout, child.stderr]) pipe.on('data', (d) => { text += d; });
    child.on('close', (code) => done({ name, code, text }));
  });
  await Promise.all([0, 1, 2].map(async () => { while (left.length) ends.push(await one(left.shift())); }));
  ends.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
  for (const { name, text } of ends) console.log(`===== ${name}\n${text.trimEnd()}`);
  const wrong = ends.filter((e) => e.code !== 0).map((e) => e.name);
  console.log(`${wrong.length ? `ECHECS : ${wrong.join(', ')}` : 'TOUT PASSE'}, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(wrong.length ? 1 : 0);
}

const SAVES = fileURLToPath(new URL('./saves', import.meta.url));
const vite = await createServer({ cacheDir: `${tmpdir()}/clan-save-${GROUP}`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const L = (p) => vite.ssrLoadModule(p);
// La ville d'avant les reculs, pour y écrire des parties.
if (GROUP === 'recul') (await L('/src/data/ville/reculs.json')).default.list = {};
// Les 14 immeubles pas encore posés dans la ville : ici seulement, tant que `src/data/quartiers` ne les a pas.
if (GROUP === 'immeubles') { const { QUARTERS } = await L('/src/data/quartiers/index.ts'), list = JSON.parse(readFileSync(new URL('./saves/immeubles.json', import.meta.url), 'utf8')); for (const { id, tower } of list) { const b = QUARTERS.flatMap((q) => q.buildings ?? []).find((x) => x.id === id); if (b) b.tower ??= tower; else console.log(`note  immeuble absent de la ville : ${id}`); } }
const TR = await L('/src/core/traffic/index.ts');
const { createNewGame, createSim, createContext, checkCommand } = await L('/src/core/sim.ts');
const { openV4, openPhone } = await L('/src/core/query.ts');
const { TICK_DT, SAVE_VERSION, REMOTE_KINDS } = await L('/src/core/types.ts');
const { toSaved } = await L('/src/save/migrations.ts');
const { createSaveStore } = await L('/src/save/index.ts');
const { interiorOf, isWalkable } = await L('/src/core/world/index.ts');
const { isManAvailable } = await L('/src/core/economy/index.ts');
const { getMap } = await L('/src/core/world/index.ts'), { buildingAt, isPlaceKnown } = await L('/src/core/nav/index.ts'), { isServiceUnlocked } = await L('/src/core/phone/index.ts');
const { PHONE } = await L('/src/data/index.ts');
const mem = new Map();
globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
console.warn = () => {};
let bad = 0, muet = false;
const ok = (c, t, more = '') => { if (!c) bad++; if (!c || !muet) console.log(`${c ? 'ok   ' : 'ECHEC'} ${t}${more === '' ? '' : ' : ' + more}`); return c; };
const note = (t) => console.log('note  ' + t);
const part = async (t, f) => { if (!GROUPS[GROUP].some((g) => t.startsWith(g))) return; console.log('--- ' + t); try { await f(); } catch (e) { ok(false, t, e.stack.split('\n').slice(0, 5).join('\n')); } };
const run = (sim, n) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...sim.update(TICK_DT + 1e-9)); return ev; };
const send = (sim, ...c) => { for (const x of c) sim.dispatch(x); return sim.update(0).filter((e) => e.type === 'command_rejected').map((e) => `${e.command.type} ${e.reason}`); };
function unsafe(v, path = '', out = []) {
  if (v === undefined || (typeof v === 'number' && !Number.isFinite(v)) || typeof v === 'function') out.push(path + '=' + String(v));
  else if (v && typeof v === 'object') {
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype) out.push(path + '=' + v.constructor?.name);
    else for (const k of Object.keys(v)) unsafe(v[k], path + '.' + k, out);
  }
  return out;
}
function diff(a, b, path = '', out = []) {
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], path + '.' + k, out); }
  else if (!Object.is(a, b) && !(a === 0 && b === 0) && !(a === undefined && b === undefined)) out.push(`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  return out;
}
/** Ce que `diff` trouve, sauf une place qui a suivi son bâtiment : décalée d'exactement ce que dit la table. */
const REC = Object.values((await L('/src/save/shifts.ts')).SHIFTS), lost = (list) => list.filter((d) => { const m = /([xXzZ]): (-?[\d.]+) -> (-?[\d.]+)$/.exec(d); return !m || !REC.some((r) => Math.abs(m[3] - m[2] - r[/x/i.test(m[1]) ? 0 : 1]) < 1e-6); });
/** Attendu à la relecture : `toSaved`, touches du volant relâchées. */
const kept = (state) => { const s = toSaved(state); return { ...s, traffic: { ...s.traffic, vehicles: s.traffic.vehicles.map((v) => ({ ...v, input: { throttle: 0, steer: 0, brake: false } })) } }; };
async function trip(name, state) {
  const u = unsafe(state); ok(u.length === 0, `${name}, rien que JSON perdrait`, u.slice(0, 4).join(' '));
  mem.clear(); const t = performance.now(); await createSaveStore().save('auto', state); const ms = performance.now() - t;
  const raw = mem.get('clan.sauvegarde.auto'); const r = await createSaveStore().load('auto');
  if (!ok(r.status === 'ok', `${name}, relue`, r.error ?? '')) return null;
  const d = diff(kept(state), r.file.state);
  ok(d.length === 0, `${name}, identique après aller-retour (${Math.round(raw.length / 1024)} Ko, ${ms.toFixed(1)} ms)`, d.slice(0, 4).join(' | '));
  return r.file.state;
}
/** Sans foule, la suite doit être la même. `gridVersion` change exprès au chargement. */
function same(name, a, b, steps) {
  run(createSim(a), steps); run(createSim(b), steps);
  const d = diff(toSaved(a), toSaved(b)).filter((x) => !x.startsWith('.traffic.gridVersion'));
  ok(d.length === 0, `${name}, même suite après ${steps * TICK_DT} s`, d.slice(0, 4).join(' | '));
}
/** Une partie V4 rechargée au milieu d'une scène : elle doit pouvoir la finir. Rend ce qui s'est passé. `V4_OPEN` vrai. */
const RESUME = {
  proces(s, sim) {
    const { trial } = s.justice; if (!ok(!!trial && s.player.status.kind === 'arrete' && trial.choices.length > 0, 'le procès reprend où il en était', trial?.choices.join())) return;
    const next = [['nier', 'accuser_rival', 'negocier'], ['contester', 'temoin_favorable', 'garder_silence'], ['regrets', 'defi', 'influence']].slice(trial.choices.length);
    if (next.length && checkCommand(s, { type: 'trial_choice', choice: next[0][0] }) !== null) return note(`procès pas encore jouable : ${checkCommand(s, { type: 'trial_choice', choice: next[0][0] })}`);
    const no = [...next.flatMap(([choice]) => send(sim, { type: 'trial_choice', choice })), ...send(sim, { type: 'close_trial' })]; run(sim, 40);
    ok(!no.length && s.player.status.kind !== 'arrete' && s.justice.trial === null, 'le procès finit après rechargement', `${no} ${s.player.status.kind}, casier ${s.justice.record.at(-1)?.verdict}`);
    if (s.justice.record.length) { for (let i = 0; i < 10 && !s.city.news.some((n) => n.kind === 'proces'); i++) run(sim, 200); const n = s.city.news.filter((x) => x.kind === 'proces'); ok(n.length === 1, 'le verdict paraît une fois dans le journal', n.map((x) => `${x.title} | ${x.body}`).join(' / ')); }
  },
  prison(s, sim) {
    if (!ok(s.player.status.kind === 'prison' && !!s.justice.prison, 'toujours en prison', `${s.justice.prison?.inmates.length} détenus, séance ${s.justice.prison?.playing}`)) return;
    s.player.status.until = Math.min(s.player.status.until, s.time.now + 30); s.justice.prison.until = Math.min(s.justice.prison.until, s.time.now + 30);
    if (s.justice.prison.playing) send(sim, { type: 'leave_prison' });
    run(sim, 900); if (s.justice.prison) note('prison pas encore jouable : la peine finit sans vider `justice.prison`'); ok(s.player.status.kind === 'libre', 'libéré à la fin de la peine', s.phase);
  },
  secours(s, sim) {
    const n = s.crime.calls.length, first = s.crime.calls.map((c) => c.id); if (!ok(n > 0, 'secours toujours là', s.crime.calls.map((c) => `${c.kind} ${c.status}`).join(', '))) return;
    for (let i = 0; i < 480 && s.crime.calls.length; i++) { const u = pu(s); if (u) u.hp = 100; run(sim, 20); }
    const left = s.crime.calls.filter((c) => first.includes(c.id)); if (left.length === n) note('secours pas encore joués : rien ne les fait repartir'); else ok(!left.length, 'la scène de secours finit après rechargement', `reste ${left.map((c) => c.kind)}`);
  },
  contrat(s, sim) {
    const c = s.contracts.list.find((x) => x.status === 'accepte'); if (!ok(!!c, 'contrat toujours en cours', c?.title)) return;
    const v = s.contracts.vengeances[0], given = v?.answers.join(); if (ok(v?.stage === 'avertissement' && v.answers.length > 0, 'vengeance avertie, avec ses réponses', given)) {
      const no = []; for (let i = 0; i < 8 && s.contracts.vengeances.includes(v) && v.answers.length; i++) { no.push(...send(sim, { type: 'answer_vengeance', vengeanceId: v.id, answer: v.answers.find((a) => a !== 'expliquer') ?? 'expliquer' })); run(sim, 20); }
      ok(!no.length && !s.contracts.vengeances.includes(v), 'elle se règle sans violence après rechargement', no.join());
    }
    run(sim, 1200); c.until = Math.min(c.until, s.time.now + 1); run(sim, 200); const now = s.contracts.list.find((x) => x.id === c.id);
    if (now?.status === 'accepte') note('contrats pas encore joués : le délai passé ne le ferme pas'); else ok(true, 'le contrat finit après rechargement', now?.status ?? 'retiré');
  },
  prestige(s, sim) {
    ok(s.legacy.prestiges === 1 && s.legacy.upgrades.length > 0 && s.men.length > 0, 'deuxième ville, avec ce qui a été gardé', `${s.men.length} hommes, ${s.legacy.upgrades}`);
    run(sim, 12000); ok(s.phase === 'planque', '10 minutes de plus dans la deuxième ville');
  },
};
const pu = (s) => s.mission?.units.find((u) => u.manId === -1);
const outing = (seed, men = 0) => { const s = createNewGame(seed); s.resources.money = 5000; const sim = createSim(s);
  send(sim, { type: 'enter_city', streetId: sim.map.hideout.streetId, followerIds: s.men.slice(0, men).map((m) => m.id) }); run(sim, 40); return [s, sim]; };
/** Une vraie entrée, par la porte forcée. Rend la maison, ou null avec la raison. */
function burgle(s, sim, i = 0, mid = null) {
  const homes = sim.map.homes.filter((h) => h.kind === 'logement'), home = homes[i % homes.length], u = pu(s);
  for (const x of ['crochets', 'pied_de_biche']) if (!s.player.supplies.includes(x)) s.player.supplies.push(x);
  u.order = null; u.path = []; u.pos = { ...home.doorOutside }; run(sim, 2);
  const no = send(sim, { type: 'enter_home', homeId: home.id, way: 'force' });
  for (let k = 0; !no.length && k < 1200 && !s.homes.active?.enteredBy; k++) { run(sim, 1); if (k === 10) mid?.(structuredClone(toSaved(s))); }
  return { home, no, real: !!s.homes.active?.enteredBy };
}
const inside = (s, map, home) => { const { spots } = interiorOf(map, home.id), u = pu(s); for (const { pos } of spots) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2]]) { const p = { x: Math.floor(pos.x + dx) + 0.5, z: Math.floor(pos.z + dz) + 0.5 }; if (isWalkable(s, map, { cx: Math.floor(p.x), cz: Math.floor(p.z) }) && p.x > home.interior.cx && p.x < home.interior.cx + home.interior.w && p.z > home.interior.cz && p.z < home.interior.cz + home.interior.d) { u.pos = p; u.path = []; u.order = null; return true; } } return false; };

/** Téléphone neuf d'une partie d'avant : ses hommes, le taxi et ses services connus, rien d'autre. */
function phoned(name, s) {
  const p = s.phone, men = p.contacts.filter((c) => c.kind === 'homme'), cabs = p.contacts.filter((c) => c.kind === 'taxi'), others = p.contacts.filter((c) => c.kind !== 'homme' && c.kind !== 'taxi');
  const map = getMap(), at = (id) => map.services.find((x) => x.id === id), known = map.services.filter((x) => isServiceUnlocked(s, x) && isPlaceKnown(s, buildingAt(map, x.pos, 3)));
  ok(cabs.length === 1 && men.length === s.men.length && s.men.every((m) => men.some((c) => c.ref.manId === m.id && c.hasNumber && !c.gone)) && others.length === known.length && others.every((c) => known.includes(at(c.ref.serviceId))),
    `${name} répertoire : ses hommes, le taxi et ses services connus`, `${men.length} hommes, ${cabs.length} taxi, ${others.map((c) => c.ref.serviceId).join(', ') || 'aucun service'}`);
  ok(!p.out && p.on && p.battery === 100 && !!p.main && !p.call && !Object.keys(p.messages).length && !p.trips.length, `${name} téléphone neuf et rangé`, p.main?.number);
}
await part('anciennes sauvegardes', async () => {
  for (const f of readdirSync(SAVES).filter((x) => /^v[1-6]-.*\.json$/.test(x)).sort()) {
    const raw = readFileSync(`${SAVES}/${f}`, 'utf8'), old = JSON.parse(raw);
    openV4(old.version >= 5);
    mem.clear(); mem.set('clan.sauvegarde.auto', raw);
    const info = (await createSaveStore().list())[0], r = await createSaveStore().load('auto');
    if (!ok(r.status === 'ok', `${f} (v${old.version}) se charge`, r.error ?? '')) continue;
    const s = r.file.state, l = lost(diff(old.state, s)).filter((d) => !d.includes(': undefined ->') && !/^\.report|\.input\./.test(d));
    if (old.version <= 6) { ok(s.nav.memo.agrandie === s.time.now, `${f} la ville agrandie est annoncée`); await createSaveStore().save('auto', s); for (const n of [1, 2]) { const later = await createSaveStore().load('auto'); ok(later.status === 'ok' && later.file.state.nav.memo.agrandie === undefined, `${f} pas à la relecture ${n}`); } mem.clear(); mem.set('clan.sauvegarde.auto', raw); }
    ok(l.length === 0, `${f} rien de perdu`, l.slice(0, 5).join(' | '));
    const cash = old.state.resources.money; ok(info.money === cash && s.resources.money === cash && s.men.length === old.state.men.length, `${f} argent et hommes`, `${s.resources.money}, ${s.men.length}`);
    await trip(f, s);
    if (old.version < 6) phoned(f, s);
    const sim = createSim(s);
    if (old.version === 4) {
      ok(!s.nav.allKnown && ['banlieue', 'port', 'centre'].every((d) => s.nav.districts.includes(d)) && sim.map.buildings.every((b) => !b.origin || !sim.map.entrances.some((e) => e.buildingId === b.id) || isPlaceKnown(s, b.id)), `${f} toute la vieille ville reste connue`);
      ok(Object.values(s.estate.list).every((p) => (p.squat !== null) === (p.tenure === 'squat') && p.rentShare === 1), `${f} biens complétés`);
      ok(s.mission?.sortie ? s.mission.sortie.civic === null : true, `${f} sortie ordinaire`);
    }
    if (old.version >= 5) {
      const name = f.replace(/^v5-|\.json$/g, ''), t = await createSaveStore().load('auto'); if (t.status === 'ok' && RESUME[name]) RESUME[name](t.file.state, createSim(t.file.state));
      run(sim, 600); await trip(`${f} 30 s plus tard`, s); continue;
    }
    if (f.includes('volant')) {
      const v = s.traffic.vehicles.find((o) => o.seats.includes((pu(s) ?? s.mission.units.find((u) => u.vehicleId !== null)).id));
      run(sim, 100); ok(Math.abs(v.speed) < 0.1, `${f} la voiture s'arrête seule`, v.speed.toFixed(1));
      let top = 0; for (const throttle of [1, -1]) { send(sim, { type: 'drive', vehicleId: v.id, input: { throttle, steer: 0, brake: false } }); for (let i = 0; i < 40; i++) { run(sim, 1); top = Math.max(top, Math.abs(v.speed)); } }
      send(sim, { type: 'drive', vehicleId: v.id, input: { throttle: 0, steer: 0, brake: true } }); ok(top > 1, `${f} elle redémarre`, top.toFixed(1));
    }
    run(sim, 400); ok(true, `${f} 20 s de jeu sans erreur`, s.phase);
    if (s.phase === 'planque' && s.player.status.kind === 'libre') {
      const no = send(sim, { type: 'enter_city', streetId: sim.map.hideout.streetId, followerIds: s.men.filter((m) => isManAvailable(s, m.id)).slice(0, 1).map((m) => m.id) }); run(sim, 40);
      if (ok(s.mission?.sortie?.player === true, `${f} puis sort en ville`, no.join())) { await trip(`${f} en ville`, s);
        const h = burgle(s, sim); if (!h.real) note(`${f} maison : ${h.no}`); else { inside(s, sim.map, h.home); run(sim, 5); const b = await trip(`${f} dans une maison`, s); if (b) { run(createSim(b), 200); ok(true, `${f} dans la maison, 10 s de plus`); } } }
    }
  }
});
openV4(false);
await part('planque, prison, arrestation', async () => {
  { const s = createNewGame(3), sim = createSim(s); run(sim, 200); const b = await trip('planque', s); if (b) same('planque', s, b, 3000); }
  { const s = createNewGame(4), sim = createSim(s); run(sim, 40); s.player.status = { kind: 'prison', until: s.time.now + 60 }; const b = await trip('prison', s); if (b) { same('prison', s, b, 1400); ok(b.player.status.kind === 'libre', 'prison, on en sort à l\'heure'); } }
  { const [s] = outing(5); s.player.memo.prise = 40; s.player.status = { kind: 'arrete' }; const b = await trip('arrêté, choix à faire', s);
    if (b) { const sb = createSim(b), no = send(sb, { type: 'choose_sentence', choice: 'peine' }); ok(b.player.status.kind === 'prison' && b.phase === 'planque', 'arrêté puis peine après rechargement', `${no} ${b.player.status.kind} ${b.phase}`);
      const c = await trip('vraie peine commencée', b); if (c) { same('vraie peine', b, c, 1000); const left = Math.max(0, c.player.status.until - c.time.now); ok(send(createSim(c), { type: 'enter_city', streetId: sb.map.hideout.streetId, followerIds: [] }).length === 1, 'pas de sortie en prison', `reste ${left.toFixed(0)} s`); run(createSim(c), Math.ceil(left / TICK_DT) + 5); ok(c.player.status.kind === 'libre', 'libéré après rechargement'); } } }
  { const [s] = outing(5); s.player.memo.prise = 40; s.player.status = { kind: 'arrete' }; const b = await trip('arrêté, avocat', s); if (b) { const no = send(createSim(b), { type: 'choose_sentence', choice: 'avocat' }); ok(b.player.status.kind === 'libre' && b.phase === 'planque' && b.resources.money < 5000, 'avocat payé après rechargement', `${no} ${b.resources.money}`); } }
});
await part('corps dans un coffre', async () => {
  const [s] = outing(6), v = s.traffic.vehicles.find((o) => o.role === 'ambiant' && !o.stolen);
  if (!v) return note('aucune voiture ordinaire');
  s.npc.bodies.push({ id: s.nextId++, unitId: null, name: 'X', model: 'passant_a', pos: { ...v.pos }, homeId: null, vehicleId: v.id, byPlayer: true, diedAt: s.time.now });
  const b = await trip('corps', s); ok(b?.traffic.vehicles.some((o) => o.id === v.id), 'la voiture au corps survit'); if (b) run(createSim(b), 400);
});
await part('trois missions parties', async () => {
  const s = createNewGame(8); s.resources.money = 5000; const sim = createSim(s); run(sim, 20); const map = sim.map;
  const plans = REMOTE_KINDS.flatMap((kind) => [...map.streetIds.map((streetId) => ({ type: 'rue', streetId })), ...map.shops.map((x) => ({ type: 'commerce', shopId: x.id })), ...map.homes.map((h) => ({ type: 'maison', homeId: h.id }))].map((target) => ({ kind, target })));
  const why = {}, used = new Set(), sends = (sm, manId, p) => send(sm, { type: 'send_team', plan: { ...p, manIds: [manId], stance: 'prudent' } });
  for (const man of s.men.slice(0, 3)) for (const p of plans) { if (used.has(p.kind)) continue; const no = sends(sim, man.id, p); if (!no.length) { used.add(p.kind); break; } why[no[0]] = (why[no[0]] ?? 0) + 1; }
  if (!used.size) return note('send_team refuse tout : ' + JSON.stringify(why));
  ok(s.remote.missions.length === 3, 'trois équipes parties', s.remote.missions.map((m) => m.kind).join());
  run(sim, 600); const b = await trip('trois missions, planque', s); if (!b) return; const c = structuredClone(b), busy = b.remote.missions.length;
  same('trois missions, planque', s, b, 12000); ok(b.remote.history.length > 0, 'elles finissent après rechargement', `${busy} -> ${b.remote.missions.length}, ${b.remote.history.map((h) => h.outcome)}`);
  const city = createSim(c); send(city, { type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); run(city, 100); const n = c.remote.missions.length;
  const d = await trip(`${n} missions, en ville`, c); if (d) { run(createSim(d), 8000); ok(d.remote.history.length > 0, 'elles continuent en ville après rechargement', `${d.remote.missions.length} en cours, ${d.remote.history.length} finies`); }
  // Le joueur sur place.
  for (const p of plans.filter((x) => ['attaquer', 'surveiller', 'racketter', 'cambrioler'].includes(x.kind))) {
    const far = createNewGame(9), sf = createSim(far); run(sf, 20); if (sends(sf, far.men[0].id, p).length) continue; const m = far.remote.missions[0];
    send(sf, { type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
    for (let i = 0; i < 8000 && !m.live && far.remote.missions.includes(m); i++) { const u = pu(far); if (!u) break; if (m.phase === 'action') u.pos = { x: m.pos.x + 6, z: m.pos.z }; u.hp = 100; run(sf, 1); }
    if (!m.live) continue;
    run(sf, 20); const e = await trip(`mission ${p.kind} en temps réel`, far); if (!e) return; const me = e.remote.missions[0];
    ok(!!me && me.unitIds.length > 0 && me.unitIds.every((id) => e.mission.units.some((u) => u.id === id)), 'ses unités sont gardées', me?.unitIds.length); run(createSim(e), 1200); ok(true, 'elle continue 60 s', e.remote.history.map((h) => h.outcome).join() || 'en cours'); return;
  }
  note('passage en temps réel pas obtenu');
});
await part('dans une maison', async () => {
  let peopled = false, searched = false;
  for (let i = 0; i < 12 && !(peopled && searched); i++) {
    const [s, sim] = outing(12 + i), { map } = sim; let mid = null; const h = burgle(s, sim, i, (x) => { mid = x; });
    if (!h.real) { if (i === 0) note('enter_home : ' + h.no.join() + (s.homes.active ? ' porte pas ouverte' : '')); continue; }
    const live = s.mission.units.filter((x) => x.ai?.role === 'habitant').length, u = pu(s), plan = interiorOf(map, h.home.id);
    if (i > 0 && peopled && searched) break; if (i > 0 && live === 0 && !searched === false) continue;
    if (mid) { const b = await trip(`porte en train d'être forcée (${h.home.id})`, mid); if (b) { const sb = createSim(b); for (let k = 0; k < 1200 && !b.homes.active?.enteredBy; k++) run(sb, 1); ok(!!b.homes.active?.enteredBy, 'elle cède après rechargement'); } }
    inside(s, map, h.home); run(sim, 5);
    for (const f of plan.furniture.filter((x) => x.loot && x.loot !== 'coffre')) { const r = f.rect; for (let z = r.cz - 1; z <= r.cz + r.d; z++) for (let x = r.cx - 1; x <= r.cx + r.w; x++) if (!s.homes.active?.task && isWalkable(s, map, { cx: x, cz: z })) { u.pos = { x: x + 0.5, z: z + 0.5 }; send(sim, { type: 'search_furniture', index: f.index }); } if (s.homes.active?.task) break; }
    run(sim, 10); if (s.homes.active?.task) searched = true; if (live) peopled = true;
    const b = await trip(`en plein cambriolage (${live} habitants, ${Object.keys(s.npc.minds).length} esprits, tâche ${s.homes.active?.task?.kind ?? 'aucune'})`, s); if (!b) continue;
    const floor = (st) => { const r = h.home.interior; let t = ''; for (let z = r.cz - 1; z <= r.cz + r.d; z++) for (let x = r.cx - 1; x <= r.cx + r.w; x++) t += isWalkable(st, map, { cx: x, cz: z }) ? '.' : '#'; return t; };
    const before = floor(s), after = floor(b), sb = createSim(b), p = { ...pu(b).pos }, was = b.homes.active.task?.progress, opened = b.homes.active.searches.filter((x) => x.opened).length;
    ok(after === before && after.includes('.'), 'même sol de la maison');
    ok(Object.values(b.npc.minds).every((m) => b.mission.units.some((x) => x.id === m.unitId)), 'chaque esprit a son unité');
    run(sb, 10); ok(b.homes.active?.homeId === h.home.id && Math.hypot(pu(b).pos.x - p.x, pu(b).pos.z - p.z) < 1.5, 'même place, même maison');
    if (was !== undefined) { const t = b.homes.active.task; ok(t ? t.progress > was : b.homes.active.searches.filter((x) => x.opened).length > opened, 'la fouille continue', `${was.toFixed(2)} -> ${t?.progress.toFixed(2) ?? 'finie'}`); }
    run(sb, 600); ok(true, '30 s de plus sans erreur', `${b.phase} ${b.player.status.kind}`);
  }
  if (!peopled) note('aucune maison habitée rencontrée'); if (!searched) note('aucune fouille en cours obtenue');
});
await part('vendeur de rue payé en argent sale', async () => {
  const [s, sim] = outing(40), { checkCommand } = await L('/src/core/sim.ts'), { spawnEnemy } = await L('/src/core/world/index.ts'); const u = pu(s), ctx = createContext(s, 0);
  const at = { x: u.pos.x + 1, z: u.pos.z }, who = spawnEnemy(ctx, s.mission, 'vendeur', 'civil', at, null, at, s.mission.streetId); who.pos = at;
  s.city.events.push({ id: s.nextId++, kind: 'vendeur', streetId: s.mission.streetId, pos: at, startedAt: s.time.now, endsAt: s.time.now + 100, status: 'annonce', unitIds: [who.id], vehicleId: null, cost: { money: 300, materials: 0, influence: 0, parts: 0 }, item: null, recruit: null, memo: {} });
  const c = { type: 'answer_event', eventId: s.city.events[0].id }; s.resources.money = 0; s.player.cash = 0; s.finance.dirty = 0; const poor = checkCommand(s, c); s.player.cash = 350;
  const no = send(sim, c); ok(poor === 'trop_cher' && !no.length && s.player.cash === 50 && s.resources.money === 0, 'refusé sans rien, payé avec 350 $ sales', `${poor}, ${no}, reste ${s.player.cash}`);
});
await part('contenus abîmés', async () => {
  const s = createNewGame(20), st = createSaveStore(), key = 'clan.sauvegarde.auto'; mem.clear(); await st.save('auto', s); createSim(s).update(0.05); await st.save('auto', s);
  const good = mem.get(key), cut = good.slice(0, good.length / 2); mem.set(key, cut); let r = await createSaveStore().load('auto');
  ok(r.status === 'ok' && r.recovered && mem.get('clan.illisible.auto.1') === cut, 'coupée : copie précédente, original gardé');
  for (const k of ['player', 'homes', 'npc', 'estate', 'finance', 'remote', 'nav', 'people', 'crime', 'justice', 'contracts', 'legacy', 'phone', 'mission']) { const o = JSON.parse(good); if (k === 'mission') o.state.phase = 'mission'; else delete o.state[k]; const x = JSON.stringify(o); mem.clear(); mem.set(key, x); r = await createSaveStore().load('auto'); ok(r.status === 'illisible' && mem.get('clan.illisible.auto.1') === x && mem.get(key) === x, `sans ${k} : refusée et gardée`); }
  { const o = JSON.parse(good); delete o.state.homes.list[Object.keys(o.state.homes.list)[0]]; delete o.state.estate.list.bien_01; mem.clear(); mem.set(key, JSON.stringify(o)); r = await createSaveStore().load('auto'); ok(r.status === 'ok' && diff(s.homes, r.file.state.homes).length === 0 && !!r.file.state.estate.list.bien_01, 'maison et bien ajoutés depuis : complétés'); }
  { const o = JSON.parse(good); o.version = SAVE_VERSION + 1; mem.set(key, JSON.stringify(o)); r = await createSaveStore().load('auto'); ok(r.status === 'illisible' && /récente/.test(r.error), 'version plus récente : refusée'); }
  // Un objet que ce jeu ne connaît pas, partout où il peut être, au milieu d'objets connus. Lui seul disparaît, et le sac, les prix et les photos se lisent.
  { openV4(); openPhone(); const { GOODS } = await L('/src/data/index.ts'), EC = await L('/src/core/economy/index.ts'), PL = await L('/src/core/player/index.ts'), [w, sim] = outing(22, 1), h = burgle(w, sim); ok(h.real, 'dans une maison', h.no); const thing = (kind) => ({ id: w.nextId++, kind, value: 50, takenAt: 1 }), three = () => [thing('montre'), thing('objet_du_futur'), thing('fleurs')];
    w.player.bag = three(); w.finance.goods = three(); w.homes.active.searches.push({ index: 0, progress: 1, opened: true, goods: three() }); const where = w.homes.active.searches.length - 1; const pic = (good, id) => ({ id, at: 1, subject: { type: 'objet', goodId: id, good }, pos: { x: 1, z: 1 }, streetId: null, fromContactId: null, compromising: false });
    w.phone.photos = [pic('montre', w.nextId++), pic('objet_du_futur', w.nextId++), { ...pic('montre', w.nextId++), subject: { type: 'maison', homeId: 'pavillon_3' } }]; const say = { key: 'message/homme/avance', variant: 1, params: {} }, to = w.phone.contacts[0].id, mail = (subject) => ({ id: w.nextId++, at: 1, from: 'moi', text: say, attachment: { type: 'photo', photoId: 1, subject }, read: true, replies: [], compromising: false }); w.phone.messages[to] = [mail(w.phone.photos[0].subject), mail(w.phone.photos[1].subject)];
    const bad = w.player.bag[1].id, sale = { id: w.nextId++, terms: { type: 'vente', fenceId: 'brocanteur', goodIds: w.player.bag.map((g) => g.id), online: false } }; const before = w.resources.money; mem.clear(); const file = createSaveStore(); await file.save('auto', w); const q = JSON.parse(mem.get(key)); q.state.phone.deals = [sale]; mem.set(key, JSON.stringify(q)); r = await createSaveStore().load('auto');
    if (ok(r.status === 'ok' && !r.recovered, 'objet inconnu : la partie se charge', r.error)) { const b = r.file.state, kinds = (l) => l.map((g) => g.kind).join(); ok([b.player.bag, b.finance.goods, b.homes.active?.searches[where].goods ?? []].every((l) => kinds(l) === 'montre,fleurs'), 'lui seul disparaît du sac, de la planque et du meuble', `${kinds(b.player.bag)} ; ${kinds(b.finance.goods)}`);
      ok(b.phone.photos.length === 2 && b.phone.messages[to].length === 2 && b.phone.messages[to][0].attachment && b.phone.messages[to][1].attachment === null, 'sa photo aussi, le message reste'); ok(b.phone.deals[0].terms.goodIds.length === 2 && !b.phone.deals[0].terms.goodIds.includes(bad) && b.resources.money === before, 'la vente en cours porte sur le reste'); b.phone.deals = [];
      const room = PL.bagRoom(b), price = EC.fencePrice(b, 'brocanteur', b.player.bag[0]); ok(Number.isFinite(room) && Number.isFinite(price) && b.player.bag.every((g) => g.kind in GOODS), 'le sac et les prix se lisent', `${room} places, ${price}`); run(createSim(b), 200); ok(true, '10 s de jeu sans erreur'); } }
});
/** Tout ce que les règles bornent, plein. `text` : une phrase longue en paramètre. */
function fillPhone(s, text) {
  const { phone } = s, now = s.time.now, id = () => s.nextId++, say = () => ({ key: 'message/homme/avance', variant: 412, params: { nom: 'Anselme Roquefeuille', rue: 'boulevard Lumière', phrase: text } });
  const reply = (i) => ({ id: `r${i}`, label: say(), effect: { type: 'commande', command: { type: 'set_target', target: { type: 'point', pos: { x: 101.5, z: 60.25 } } } } });
  while (phone.contacts.length < PHONE.contacts.max) phone.contacts.push({ ...structuredClone(phone.contacts[0]), id: `habitant:immeuble_a_${phone.contacts.length}/3:1`, kind: 'habitant', ref: { type: 'habitant', personId: `immeuble_a_${phone.contacts.length}/3:1` } });
  for (const c of phone.contacts) { c.history = Array.from({ length: PHONE.contacts.historyMax }, () => ({ at: now, text: say() }));
    phone.messages[c.id] = Array.from({ length: PHONE.messages.max }, (_, i) => ({ id: id(), at: now + i * 1.37, from: 'lui', text: say(), attachment: { type: 'photo', photoId: 12, subject: { type: 'voiture', model: 'berline', tint: 3, objectId: 'voiture_12' } }, replies: i < PHONE.messages.max - 1 ? [] : [0, 1, 2, 3].map(reply), repliesUntil: now + 240, read: false, compromising: true, incidentId: null })); }
  phone.photos = Array.from({ length: PHONE.photosMax }, () => ({ id: id(), at: now, subject: { type: 'maison', homeId: 'pavillon_3' }, pos: { x: 101.5, z: 60.25 }, streetId: 'rue_gare', fromContactId: null, compromising: true }));
  phone.log = Array.from({ length: PHONE.calls.logMax }, () => ({ contactId: phone.contacts[0].id, at: now, direction: 'entrant', outcome: 'manque', seen: false }));
  phone.call = { id: id(), contactId: phone.contacts[0].id, direction: 'sortant', stage: 'parle', startedAt: now, until: now + 1e6, line: say(), choices: [0, 1, 2, 3].map(reply), noAnswer: null, incidentId: null, model: 'normal' };
  phone.ledger = Array.from({ length: PHONE.ledgerDays }, (_, day) => ({ day, in: { business: 1200, loyers: 300 }, out: { salaires: 640 } }));
}
await part('téléphone', async () => {
  openV4(); openPhone();
  { const [s, sim] = outing(70, 1), u = pu(s); let no = send(sim, { type: 'phone_out', out: true }); ok(!no.length && s.phone.out, 'sorti en ville', no.join());
    const walk = () => { const a = { ...u.pos }; send(sim, { type: 'player_intent', intent: { move: { x: 1, z: 0 }, aim: null, run: true, crouch: false, aiming: false, attack: true } }); run(sim, 40); return Math.hypot(u.pos.x - a.x, u.pos.z - a.z); };
    const shots = u.weapon.ammo, slow = walk(); ok(s.phone.out && u.weapon.ammo === shots, 'il marche sans tirer', slow.toFixed(1) + ' m en 2 s');
    fillPhone(s, 'Un voisin a entendu du bruit.'); const b = await trip('en ligne, tout est plein', s); if (b) { ok(b.phone.out && b.phone.call?.stage === 'parle', 'l\'appel est toujours là'); run(createSim(b), 400); ok(true, '20 s de plus en ville'); }
    send(sim, { type: 'phone_out', out: false }); send(sim, { type: 'phone_out', out: true }); const ctx = createContext(s, 0, []), hit = { type: 'unit_hit', unitId: u.id };
    const { stepPhone } = await L('/src/core/phone/index.ts'); ctx.events.push(hit); stepPhone(ctx); ok(!s.phone.out && ctx.events.some((e) => e.type === 'phone_moved' && e.cause === 'coup'), 'un coup reçu le range'); }
  { const s = createNewGame(71), sim = createSim(s); run(sim, 20); send(sim, { type: 'phone_out', out: true }); const raw = structuredClone(toSaved(s)); delete raw.phone; mem.clear(); mem.set('clan.sauvegarde.auto', JSON.stringify({ version: 5, savedAt: 1, state: raw }));
    const r = await createSaveStore().load('auto'); if (ok(r.status === 'ok', 'une partie v5 reçoit un téléphone', r.error ?? '')) { phoned('v5 fraîche', r.file.state); ok(r.file.state.nextId === raw.nextId && JSON.stringify(r.file.state.rng) === JSON.stringify(raw.rng), 'sans tirage ni numéro pris'); } }
  { const s = createNewGame(73), sim = createSim(s); run(sim, 20); send(sim, { type: 'phone_out', out: true }); fillPhone(s, 'Un voisin a entendu du bruit.'); const b = await trip('en ligne à la planque', s); if (b) same('en ligne à la planque', s, b, 1200); }
  openPhone(false);
  { const [s, sim] = outing(72), no = send(sim, { type: 'phone_out', out: true }); ok(no.join() === 'phone_out verrouille' && !s.phone.out, 'fermé : refusé, sans effet', no.join()); }
  openPhone();
  openV4(false);
});
await part('ville selon l\'heure', async () => {
  const { crowdDensity, trafficDensity, clockOf, stepCity } = await L('/src/core/city/index.ts'); const [s] = outing(30); let jump = 0, prev = null; const at = {};
  for (let now = 0; now < 1440; now++) { s.time.now = now; const v = [crowdDensity(s), trafficDensity(s)]; if (prev) jump = Math.max(jump, Math.abs(v[0] - prev[0]), Math.abs(v[1] - prev[1])); prev = v; at[Math.floor(clockOf(now).hour)] = v.map((x) => x.toFixed(2)).join('/'); }
  ok(jump < 0.01, 'foule/voitures sans saut', [3, 7, 12, 18, 21, 23].map((h) => `${h} h ${at[h]}`).join(', '));
  s.mission.sortie.player = false; ok(crowdDensity(s) === 1 && trafficDensity(s) === 1, 'balade V2 : densité 1');
  const w = createNewGame(31), c = { jour: {}, nuit: {} }; for (let i = 0; i < 1440 * 200; i++) { w.time.now += 1; w.time.tick = 1; stepCity(createContext(w, 1)); const k = clockOf(w.time.now).night ? 'nuit' : 'jour'; c[k][w.city.weather.current] = (c[k][w.city.weather.current] ?? 0) + 1; }
  for (const k of ['jour', 'nuit']) { const n = Object.values(c[k]).reduce((a, b) => a + b); note(k + ' ' + Object.entries(c[k]).map(([id, x]) => `${id} ${Math.round(100 * x / n)} %`).join(', ')); }
});
await part('météo de la V4', async () => {
  openV4(); const { skyOf, smellMult, stepCity, clockOf } = await L('/src/core/city/index.ts');
  const s = createNewGame(32), seen = {}, jump = {}; let prev = null, hot = 0, n = 0, wet = [1, 0], lit = 0;
  for (let i = 0; i < 1440 * 120; i++) {
    s.time.now += 1; s.time.tick = 1; stepCity(createContext(s, 1)); const k = skyOf(s), { hour } = clockOf(s.time.now); n++;
    (seen[k.phase] ??= {})[s.city.weather.current] = (seen[k.phase][s.city.weather.current] ?? 0) + 1; hot = Math.max(hot, smellMult(s)); wet = [Math.min(wet[0], k.wet), Math.max(wet[1], k.wet)];
    if ((hour > 20 || hour < 6) && k.lamps < 1) lit++; if (hour > 9 && hour < 17 && k.thunder === 0 && k.lamps > 0) lit++;
    if (prev) for (const key of ['light', 'clouds', 'rain', 'mist', 'thunder', 'wet']) jump[key] = Math.max(jump[key] ?? 0, Math.abs(k[key] - prev[key])); prev = k;
  }
  ok(Object.values(jump).every((v) => v < 0.05), 'ciel sans saut', Object.entries(jump).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', '));
  ok(wet[0] === 0 && wet[1] === 1, 'le sol sèche et se trempe'); ok(lit === 0, 'éclairage allumé la nuit, éteint le jour'); ok(hot > 1 && hot <= 2, 'odeur plus vive par la chaleur', hot.toFixed(2));
  for (const [k, c] of Object.entries(seen)) { const t = Object.values(c).reduce((a, b) => a + b); note(`${k} ${Object.entries(c).sort((a, b) => b[1] - a[1]).map(([id, x]) => `${id} ${Math.round(100 * x / t)} %`).join(', ')}`); }
  const m = createNewGame(33), sim = createSim(m); send(sim, { type: 'start_mission', kind: 'prise', streetId: 'rue_acacias', manIds: m.men.map((x) => x.id) });
  if (m.mission && !m.mission.sortie) { const w = JSON.stringify([m.city.weather.current, m.city.weather.wet]), left = m.city.weather.changesAt - m.time.now; run(sim, 600); ok(JSON.stringify([m.city.weather.current, m.city.weather.wet]) === w && Math.abs(m.city.weather.changesAt - m.time.now - left) < 1e-6, 'mission du menu : météo figée'); } else note('mission du menu pas lancée');
});
await part('lieu public : pas d\'événement de rue', async () => {
  openV4(); const { enterCivic, leaveCivic } = await L('/src/core/world/index.ts'), { stepCity } = await L('/src/core/city/index.ts'), STREET = ['street_event_started', 'clash_started', 'clash_ended'];
  const s = createNewGame(36), ctx = createContext(s, 0); s.time.now = 2000; if (!enterCivic(ctx, 'prison')) return note('`enterCivic` refuse la prison');
  // Tout est dû, et une guerre est en cours sur le quai d'en face.
  s.city.nextEventAt = s.city.nextClashAt = s.time.now; s.city.clash = { streetId: 'quai_brumes', attacker: 'famille', defender: 'dockers', startedAt: s.time.now, endsAt: s.time.now + 60, live: false };
  const go = (n) => { const ev = []; for (let i = 0; i < n * 20; i++) { s.time.now += TICK_DT; s.time.tick++; const c = createContext(s, TICK_DT); stepCity(c); for (const e of c.events) ev.push(e.type); } return ev; };
  const units = s.mission.units.length, inside = go(1200), weather = inside.filter((t) => t === 'weather_changed').length;
  ok(!inside.some((t) => STREET.includes(t)) && !s.city.events.length && s.mission.units.length === units, '20 minutes de prison, tout étant dû : aucun', `${weather} changements de temps, eux`);
  leaveCivic(ctx, true); const outside = go(900).filter((t) => STREET.includes(t)); ok(s.mission?.sortie?.civic === null && outside.includes('clash_ended') && outside.includes('street_event_started'), 'dehors, tout reprend', outside.join()); openV4(false);
});
await part('journal', async () => {
  openV4(); const { publishNews, stepCity, clockOf } = await L('/src/core/city/index.ts'), { STREETS, NEWS } = await L('/src/data/index.ts');
  const s = createNewGame(34), step = (t, seen = []) => { for (let i = 0; i < t; i++) { s.time.now += 1; s.time.tick = 1; const ctx = createContext(s, 1, seen); stepCity(ctx); } return seen; };
  const out = [], send1 = (kind, name, body, streetId = 'rue_gare', caseId = null, source = 'journal') => { const ctx = createContext(s, 0); publishNews(ctx, { kind, caseId, streetId, name, body, source }); return ctx.events.length; };
  s.city.nextClashAt = 1e9; let now = s.time.now;
  ok(send1('crime', 'Marc Vidal', 'Marc Vidal a été retrouvé rue de la Gare.') === 0 && s.city.news.length === 0, 'rien ne paraît tout de suite'); send1('crime', 'Marc Vidal', 'Marc Vidal a été retrouvé rue de la Gare.');
  const b = await trip('nouvelle en attente', s); ok(b && b.city.memo.presse === s.city.memo.presse, 'gardée au rechargement');
  let first = step(100).filter((e) => e.type === 'news_published' && e.news.kind === 'crime'); ok(first.length === 1 && first[0].news.at - now >= NEWS.delay[0] && first[0].news.at - now <= NEWS.delay[1] + 1, 'une seule parution, dans le délai', `${(first[0]?.news.at - now).toFixed(0)} s`);
  const titles = new Set(); let wrong = 0; const N = 400;
  for (let i = 0; i < N; i++) { const body = `Marc Vidal a été retrouvé rue de la Gare, dossier ${i}.`; send1('crime', 'Marc Vidal', body); for (const e of step(100)) if (e.type === 'news_published' && e.news.kind === 'crime') { titles.add(e.news.title); out.push(e.news); if (e.news.body !== body) wrong++; if (e.news.streetId !== 'rue_gare') ok(STREETS[e.news.streetId].district === 'banlieue' && !/rue de la Gare/i.test(e.news.body + e.news.title), 'mauvaise rue, partout la même'); } }
  ok(out.length === N && Math.abs(wrong / N - NEWS.wrongChance) < 0.06, 'le journal se trompe parfois', `${wrong} sur ${N}`); ok(titles.size >= 3, 'titres variés', titles.size); ok(s.city.news.length <= NEWS.max, 'journal borné', s.city.news.length);
  const loose = [];
  for (const kind of ['crime', 'disparition', 'enquete', 'proces', 'gang', 'deces']) for (const name of [null, 'Marc Vidal']) for (const streetId of [null, 'quai_brumes']) for (let i = 0; i < 12; i++) { send1(kind, name, `Fait ${i}.`, streetId, null, i % 2 ? 'radio' : 'journal'); }
  for (const e of step(12 * 24 * 10)) if (e.type === 'news_published' && (/[{}]|null|undefined/.test(e.news.title + e.news.body) || !e.news.title)) loose.push(e.news.title); ok(!loose.length && !s.city.memo.presse, 'aucun mot manquant, plus rien en attente', loose.slice(0, 3).join());
  { const seen = new Set(), text = "Accident pendant l'essai d'une voiture, rue de la Gare."; let odd = 0; for (let i = 0; i < 60; i++) { send1('accident', null, `${text} ${i}`, i % 3 ? 'rue_gare' : null); for (const e of step(100)) if (e.type === 'news_published' && e.news.body.startsWith(text)) { seen.add(e.news.title); if (e.news.kind !== 'ville' || e.news.body !== `${text} ${i}` || /ce matin|[{}]/.test(e.news.title)) odd++; } }
    ok(seen.size >= 6 && odd === 0, 'accident : ses titres à lui, jamais déformé', [...seen].join(' / ')); }
  { const a = s.city.news.length; s.city.news = []; const days = step(1440 * 20).filter((e) => e.type === 'news_published'); ok(days.length === 20 && days.every((e) => e.news.kind === 'ville'), 'ville calme : une page par matin, rien d\'autre', `${days.length} pages en 20 jours, vers ${clockOf(days[0]?.news.at ?? 0).hour.toFixed(1)} h, avant ${a}`); note(days.slice(0, 3).map((e) => `${e.news.title} | ${e.news.body}`).join(' / ')); }
  openV4(false); const z = createNewGame(35), before = JSON.stringify(z.rng); publishNews(createContext(z, 0), { kind: 'crime', caseId: null, streetId: null, name: null, body: 'x', source: 'journal' }); ok(z.city.news.length === 0 && !z.city.memo.presse && JSON.stringify(z.rng) === before, 'V4 fermée : ni nouvelle, ni tirage');
});
await part('journal : gros coups', async () => {
  openV4(); const { publishNews, stepCity } = await L('/src/core/city/index.ts'), CR = await L('/src/core/crime/index.ts'), { closeCases } = CR, DATA = (await L('/src/data/news.json')).default;
  for (const coup of ['train_fret', 'coffre_banque', 'vente_encheres']) for (const end of ['', '_rate', '_classe']) for (const i of DATA.details[`${coup}${end}`].keys()) {
    const s = createNewGame(300 + i), want = DATA.details[`${coup}${end}`], title = want[i], ctx = createContext(s, 0); s.time.now = 5000; s.city.nextClashAt = 1e9; s.city.nextEventAt = 1e9;
    const id = CR.openCase(ctx, { kind: 'braquage', pos: { x: 5, z: 5 }, buildingId: null, victim: null, bodyId: null, byPlayer: true, manIds: [-1], seen: false, heatPaid: true }), file = s.crime.cases.find((c) => c.id === id); file.memo.coup = coup; file.discovery.stage = 'trouve';
    // Les autres titres sont déjà parus : c'est celui-ci qui sort.
    s.city.news = want.filter((t) => t !== title).map((t, k) => ({ id: 9000 + k, at: 1, source: 'journal', kind: 'crime', title: t, body: '', caseId: null, streetId: null })); const old = JSON.stringify(s.city.news);
    if (end === '_classe') { const sim = createSim(s); run(sim, 20); closeCases(createContext(s, 0), [id], 'classe'); let closed = false; for (let k = 0; k < 40 && !closed; k++) closed = run(sim, 1).some((e) => e.type === 'case_closed'); if (!closed || Object.keys(s.city.memo).some((x) => x.startsWith('coup_'))) ok(false, `${coup} : dossier refermé, note effacée`); if (i === 0) note(`${coup} : dossier ${s.crime.cases.length ? 'encore là' : 'déjà retiré'}`); } else publishNews(ctx, { kind: 'crime', caseId: id, streetId: null, name: null, body: 'Un fait.', source: 'journal' });
    // Raté : on ne le sait qu'après l'envoi de la nouvelle.
    if (end === '_rate') file.memo.coupRate = true; let got = null; for (let k = 0; k < 120 && !got; k++) { s.time.now += 1; const c = createContext(s, 1, []); stepCity(c); got = c.events.find((e) => e.type === 'news_published' && e.news.caseId === id)?.news ?? null; }
    ok(got?.title === title && !`${got.title} ${got.body}`.includes(s.player.man.name) && JSON.stringify(s.city.news.filter((n) => n.id >= 9000 && n.id < 9010)) === old, `${coup}${end} : ${title}`, got ? got.title === title ? '' : got.title : 'rien ne paraît'); }
  // Jugé, oublié ou jamais découvert : pas d'« affaire classée ». Un braquage ordinaire garde ses titres.
  for (const [outcome, stage] of [['peine', 'trouve'], ['oublie', 'trouve'], ['classe', 'cache']]) { const s = createNewGame(320), ctx = createContext(s, 0), id = CR.openCase(ctx, { kind: 'braquage', pos: { x: 5, z: 5 }, buildingId: null, victim: null, bodyId: null, byPlayer: true, manIds: [-1], seen: false, heatPaid: true }), f = s.crime.cases.find((c) => c.id === id); f.memo.coup = 'train_fret'; f.discovery.stage = stage; stepCity(createContext(s, 0));
    stepCity(createContext(s, 0, [{ type: 'case_closed', summary: { id, kind: 'braquage', at: 1, endedAt: 2, streetId: null, victim: null, outcome, byPlayer: true } }])); ok(s.city.memo.presse === undefined, `${outcome}, ${stage} : rien`); }
  { const s = createNewGame(321), ctx = createContext(s, 0), id = CR.openCase(ctx, { kind: 'braquage', pos: { x: 5, z: 5 }, buildingId: null, victim: null, bodyId: null, byPlayer: true, manIds: [-1], seen: false, heatPaid: true }); publishNews(ctx, { kind: 'crime', caseId: id, streetId: 'rue_gare', name: null, body: 'Un fait.', source: 'journal' }); ok(JSON.parse(s.city.memo.presse)[0].detail === 'braquage', 'braquage ordinaire : ses titres'); }
  openV4(false);
});
await part('poids', async () => {
  openV4(); const [s, sim] = outing(60, 3), now = s.time.now; const { spawnEnemy } = await L('/src/core/world/index.ts'), npc = await L('/src/core/npc/index.ts'), ctx = createContext(s, 0), u = pu(s);
  // Pire cas : tout ce que les règles bornent est plein en même temps, en ville, avec 30 unités.
  const all = npc.everyone(s), ids = Array.from({ length: 900 }, (_, i) => all[i] ?? `immeuble_a_${i % 40}/${Math.floor(i / 40)}:${i % 3}`), text = 'Un voisin a entendu du bruit, puis a vu quelqu\'un sortir par la porte de derrière en courant.', nid = () => s.nextId++;
  for (const id of ids) s.people.list[id] = { memories: Array.from({ length: 8 }, (_, i) => ({ kind: 'violence', at: now + i * 13.37219, weight: 0.7318294 / (i + 1), aboutPlayer: true, personId: ids[i * 7], caseId: 1000 + i, hops: i % 4 })), opinion: -34.28172, fate: 'vivant', since: 1234.5678, until: null, generation: 2, mourningUntil: 0 };
  s.people.rumors = Array.from({ length: 40 }, () => ({ id: nid(), kind: 'meurtre', at: now, districtId: 'banlieue', streetId: 'rue_gare', aboutPlayer: true, personId: ids[3], caseId: 1001, truth: 0.7312, heard: 12, nextAt: now + 33.3331, effect: 'police' }));
  s.crime.cases = Array.from({ length: 15 }, () => ({ id: nid(), kind: 'meurtre', status: 'enquete', at: now, pos: { ...u.pos }, streetId: 'rue_gare', buildingId: 'planque', victim: { name: 'Anselme Roquefeuille', personId: ids[1] }, bodyId: null, byPlayer: true, manIds: [-1, 1, 2], heatPaid: true, discovery: { stage: 'trouve', nextAt: null, byId: ids[2], gestures: ['eteindre', 'fermer', 'courrier', 'message'], door: 'forcee', enterChance: 0.3512, missing: false }, steps: Array.from({ length: 24 }, () => ({ at: now, what: 'indice', personId: ids[4], text, known: true })), clues: Array.from({ length: 12 }, () => ({ id: nid(), kind: 'temoin', at: now, strength: 30, until: now + 1800, collected: true, known: true, ref: ids[5], label: text, action: 'intimider' })), inspectorId: 1, progress: 73.123, nextAt: now, suspects: Array.from({ length: 4 }, () => ({ name: 'La Famille', gang: 'famille', isPlayer: false, weight: 33.33 })), known: true, warrant: null, aftermath: { sealedUntil: now, flowersUntil: now, funeralAt: now, emptiedAt: now, closedUntil: now }, memo: { a: text, b: 1234.5678 } }));
  s.crime.archive = Array.from({ length: 40 }, () => ({ id: nid(), kind: 'meurtre', at: now, endedAt: now, streetId: 'rue_gare', victim: 'Anselme Roquefeuille', outcome: 'classe', byPlayer: true }));
  s.crime.traces = Array.from({ length: 60 }, () => ({ id: nid(), kind: 'sang', pos: { ...u.pos }, heading: 1.234567, buildingId: 'planque', outside: true, at: now, strength: 0.123456, fixedAt: null, caseId: 1001 }));
  s.city.news = Array.from({ length: 20 }, () => ({ id: nid(), at: now, source: 'journal', kind: 'crime', title: 'Un corps découvert boulevard Lumière', body: text + text, caseId: 1, streetId: 'rue_gare' })); s.city.memo.presse = JSON.stringify(s.city.news);
  while (s.mission.units.length < 30) spawnEnemy(ctx, s.mission, 'soldat', 'garde', { x: u.pos.x + 6, z: u.pos.z + 3 }, null, u.pos, s.mission.streetId);
  fillPhone(s, text);
  mem.clear(); const store = createSaveStore(); await store.save('auto', s); const raw = mem.get('clan.sauvegarde.auto'), r = await store.load('auto'), d = r.status === 'ok' ? diff(kept(s), r.file.state) : ['illisible'];
  ok(raw.length < 3e6 && !d.length, 'pire cas sous 3 Mo, relu à l\'identique', `${(raw.length / 1e6).toFixed(2)} Mo, habitants ${(JSON.stringify(s.people).length / 1e6).toFixed(2)}, dossiers ${(JSON.stringify(s.crime).length / 1e6).toFixed(2)}, téléphone ${(JSON.stringify(s.phone).length / 1e6).toFixed(2)}, unités ${(JSON.stringify(s.mission).length / 1e6).toFixed(2)} ${d[0] ?? ''}`);
  { const plan = getMap(), found = []; const look = (v, path) => { if (!v || typeof v !== 'object') return; for (const k in v) { if (/^(cells|ground|lanes|buildings|deck|walk|walkSpots|towers|entrances|roads|objects|terrain)$/.test(k) && v[k] && typeof v[k] === 'object') found.push(`${path}.${k}`); look(v[k], `${path}.${k}`); } }; look(JSON.parse(raw).state, ''); ok(!found.length, 'rien du plan de la ville dans le fichier', found.slice(0, 5).join(' ') || `carte ${plan.width} x ${plan.depth}`); }
  const times = []; for (let i = 0; i < 12; i++) { s.time.now += 0.05; const t = performance.now(); await store.save('auto', s); times.push(performance.now() - t); } times.sort((a, b) => a - b); ok(times[0] < 33, 'pire cas, 900 habitants : écrit en moins de deux images', `${times[0].toFixed(1)} ms au mieux, ${times[6].toFixed(1)} en médiane (machine chargée : compter le mieux)`);
  // Navigateur plein : la partie passe avant sa copie, et rien n'est perdu si même cela ne tient pas.
  const free = globalThis.localStorage; let room = raw.length * 1.5; const used = () => [...mem.values()].reduce((a, v) => a + v.length, 0);
  globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, removeItem: (k) => { mem.delete(k); }, setItem: (k, v) => { if (used() - (mem.get(k)?.length ?? 0) + v.length > room) throw new DOMException('plein', 'QuotaExceededError'); mem.set(k, v); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  mem.delete('clan.precedente.auto'); s.resources.money = 777; let failed = null; await store.save('auto', s).catch((e) => { failed = e; }); let back = await createSaveStore().load('auto'); ok(!failed && back.status === 'ok' && back.file.state.resources.money === 777, 'place pour une seule copie : la partie est écrite');
  room = raw.length * 0.5; s.resources.money = 888; await store.save('auto', s).catch((e) => { failed = e; }); back = await createSaveStore().load('auto'); ok(failed?.code === 'plein' && back.status === 'ok' && back.file.state.resources.money === 777, 'plus aucune place : signalé, partie d\'avant intacte'); globalThis.localStorage = free; openV4(false);
});
await part('partie longue', async () => {
  openV4(); const hours = Number(process.argv.find((a) => a.startsWith('--heures='))?.slice(9) ?? 0); if (!hours) return note('passée : `--heures=10` pour la jouer');
  const npc = await L('/src/core/npc/index.ts'), crime = await L('/src/core/crime/index.ts'); const s = createNewGame(61), sim = createSim(s), all = npc.everyone(s); let top = 0, facts = 0, opened = 0; const t0 = performance.now(), kinds = ['vol', 'menace', 'violence', 'meurtre', 'aide', 'bruit', 'suspect'];
  // À la planque, un fait par demi-minute et un crime toutes les dix : bien plus qu'une vraie partie.
  for (let m = 0; m < hours * 120; m++) {
    run(sim, 600); if (s.resources.money < 500) s.resources.money = 5000; const ctx = createContext(s, 0), who = all[(m * 131) % (all.length || 1)], p = who ? npc.personOf(s, who) : null, st = sim.map.streets[sim.map.streetIds[m % 9]], pos = st.civilianSpawns[m % st.civilianSpawns.length];
    if (all.length) { npc.tell(ctx, { kind: kinds[m % 7], personIds: m % 3 && p ? [who] : [], pos, weight: 0.4 + (m % 6) / 10, aboutPlayer: m % 2 === 0, subjectId: null, caseId: null }); facts++; }
    if (p && m % 20 === 0 && crime.openCase(ctx, { kind: 'meurtre', pos, buildingId: p.buildingId, victim: { name: p.name, personId: p.id }, bodyId: null, byPlayer: true, manIds: [], seen: m % 40 === 0, heatPaid: true }) !== null) { npc.setFate(ctx, p.id, 'mort', null, null); opened++; }
    if (m % 60 === 59) top = Math.max(top, JSON.stringify(toSaved(s)).length);
  }
  const raw = JSON.stringify(toSaved(s)); ok(Math.max(top, raw.length) < 3e6, `${hours} heures simulées sous 3 Mo`, `${(raw.length / 1e6).toFixed(3)} Mo à la fin, ${(Math.max(top, raw.length) / 1e6).toFixed(3)} au plus, ${all.length} habitants, ${facts} faits, ${opened} crimes, en ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  note(Object.entries(toSaved(s)).map(([k, v]) => [k, JSON.stringify(v)?.length ?? 0]).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} ${Math.round(n / 1024)} Ko`).join(', ')); await trip('partie longue', s); openV4(false);
});
// --- La ville a changé ------------------------------------------------------------------------------------------------
const { nearestOpen } = await L('/src/core/world/settle.ts'), W = await L('/src/core/world/index.ts'), TC = await L('/src/core/traffic/common.ts'), DK = await L('/src/core/world/deck.ts'), Q = await L('/src/core/query.ts');
const { fromCompact } = await L('/src/save/compact.ts');
/** À pied depuis la planque, sur la carte nue. */
const joined = (map, p) => { const n = nearestOpen(map, p); return Math.abs(n.x - p.x) < 0.51 && Math.abs(n.z - p.z) < 0.51 || Q.groundAt(map, p.x, p.z) === 'route' && Math.hypot(n.x - p.x, n.z - p.z) < 14; };
/** Ce qui n'est pas à sa place : dans un mur, dans l'eau, coupé du reste, à un niveau qui n'existe pas, dans une autre voiture. */
function flaws(s, map, after = false) {
  const out = [], ctx = createContext(s, 0), say = (what, p, why) => out.push(`${what} en ${p.x.toFixed(1)},${p.z.toFixed(1)}${p.level ? ` niveau ${p.level}` : ''} : ${why}`), home = s.homes.active?.enteredBy ? map.homes.find((h) => h.id === s.homes.active.homeId) : null;
  const within = (p, r) => p.x >= r.cx - 1 && p.z >= r.cz - 1 && p.x < r.cx + r.w + 1 && p.z < r.cz + r.d + 1;
  const foot = (what, p) => {
    if (p.level >= 10) { if (!s.homes.sheet || !isWalkable(s, map, Q.toCell(p))) say(what, p, 'étage qui n\'existe pas'); return; }
    if (p.level) say(what, p, 'à pied sur un pont');
    if (!isWalkable(s, map, Q.toCell(p))) say(what, p, Q.cellAt(map, p.x, p.z)); else if (!(home && within(p, home.interior)) && !joined(map, p)) say(what, p, 'hors d\'atteinte');
  };
  for (const u of s.mission?.units ?? []) if (u.life !== 'parti' && u.vehicleId === null) foot(`${u.faction} ${u.id}`, u.pos);
  for (const b of s.npc.bodies) if (b.homeId === null && b.vehicleId === null) foot(`corps ${b.id}`, b.pos);
  for (const c of s.mission?.containers ?? []) { const p = Q.cellCenter(c.cell); if (c.kind === 'corps') foot(`corps ${c.id}`, p); else if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, z]) => { const n = { x: p.x + x, z: p.z + z }; return isWalkable(s, map, Q.toCell(n)) && joined(map, n); })) say(`${c.kind} ${c.id}`, p, 'personne ne peut l\'ouvrir'); }
  const cars = s.traffic.vehicles;
  for (const v of cars) {
    const p = v.pos, level = DK.levelAt(map, p, p.level ?? 0); if ((p.level ?? 0) !== level) say(`${v.role} ${v.id}`, p, `le niveau est ${level}`);
    const wall = (c, x, z) => TC.solid(c, x, z) && !(TC.isParked(v) && Q.cellAt(map, x, z) === 'libre' && TC.bodyDistance(v, { x: x + 0.5, z: z + 0.5 }) === 0);
    const hit = TC.touch(ctx, { x: p.x, z: p.z, h: v.heading, level: p.level }, TC.driveShape(v.model), [], wall); if (hit.depth > 0.15) say(`${v.role} ${v.id}`, p, `dans un obstacle de ${hit.depth.toFixed(2)} m, ${Q.cellAt(map, p.x, p.z)}`);
    if (!p.level && !joined(map, nearestOpen(map, p)) || !p.level && Math.hypot(nearestOpen(map, p).x - p.x, nearestOpen(map, p).z - p.z) > 16) say(`${v.role} ${v.id}`, p, 'hors d\'atteinte');
    for (const o of cars) if (o.id > v.id && !DK.apart(o.pos, p) && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 1.6) say(`${v.role} ${v.id}`, p, `dans la voiture ${o.id}`);
    if (v.lane) { const lane = map.roads.lanes[v.lane.id]; if (!lane) say(`${v.role} ${v.id}`, p, 'voie disparue'); }
    for (const id of v.seats) if (id !== null) { const u = s.mission.units.find((x) => x.id === id); if (after && u && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) > 1) say(`${v.role} ${v.id}`, p, 'son conducteur est ailleurs'); }
  }
  return out;
}
/** Le joueur n'est pas coincé : à pied il marche, au volant il roule. */
function moves(s, sim) {
  const u = pu(s); if (!u || s.player.status.kind !== 'libre' || u.life !== 'actif') return 'pas libre';
  let best = 0; const v = s.traffic.vehicles.find((x) => x.id === u.vehicleId), from = { ...(v ?? u).pos };
  for (const [x, z] of v ? [[1, 0], [-1, 0], [-1, 1], [1, -1], [1, 1]] : [[1, 0], [0, 1], [-1, 0], [0, -1]]) { send(sim, v ? { type: 'drive', vehicleId: v.id, input: { throttle: x, steer: z, brake: false } } : { type: 'player_intent', intent: { move: { x, z }, aim: null, run: true, crouch: false, aiming: false, attack: false } }); for (let i = 0; i < 40; i++) { u.hp = u.stats.maxHp; run(sim, 1); best = Math.max(best, Math.hypot((v ?? u).pos.x - from.x, (v ?? u).pos.z - from.z)); } }
  // Pédale et touches relâchées : sinon la suite se juge en plein choc, la voiture lancée volant braqué.
  if (v) send(sim, { type: 'drive', vehicleId: v.id, input: { throttle: 0, steer: 0, brake: true } }); else send(sim, { type: 'player_intent', intent: { move: { x: 0, z: 0 }, aim: null, run: false, crouch: false, aiming: false, attack: false } });
  run(sim, 40);
  return best;
}
await part('quartier d\'essai disparu', async () => {
  openV4(); openPhone(); const map = getMap(), names = readdirSync(SAVES).filter((x) => x.startsWith('v7-essai-')).sort();
  ok(names.length >= 7 && !map.buildings.some((b) => b.id.startsWith('essai_')), 'la ville sans lui, et ses parties', names.length);
  for (const f of names) {
    const raw = readFileSync(`${SAVES}/${f}`, 'utf8'), old = fromCompact(JSON.parse(raw).state); mem.clear(); mem.set('clan.sauvegarde.auto', raw);
    const store = createSaveStore(), r = await store.load('auto'); if (!ok(r.status === 'ok', `${f} se charge`, r.error)) continue; const s = r.file.state;
    for (const k of ['resources', 'men', 'items', 'finance', 'garage', 'player', 'businesses', 'estate', 'contracts', 'stats', 'milestones', 'remote', 'legacy', 'justice']) { const d = lost(diff(old[k], s[k])).filter((x) => !x.includes(': undefined ->')); ok(!d.length, `${f} ${k} intact`, d.slice(0, 3).join(' | ')); }
    const texts = (p) => JSON.stringify(Object.values(p.messages).map((l) => l.map((m) => [m.id, m.at, m.text, m.read]))); ok(texts(old.phone) === texts(s.phone) && JSON.stringify(old.phone.contacts) === JSON.stringify(s.phone.contacts), `${f} messages et relations intacts`, `${Object.values(s.phone.messages).flat().length} messages`);
    ok(lost(diff(old.people.list, s.people.list)).length === 0 && s.npc.bodies.length === old.npc.bodies.length && s.crime.cases.length === old.crime.cases.length && s.crime.traces.length === old.crime.traces.length && s.nav.markers.length === old.nav.markers.length, `${f} habitants, dossiers, repères intacts`);
    if (old.mission) ok(s.mission.units.length === old.mission.units.length && s.traffic.vehicles.length === old.traffic.vehicles.length && s.mission.containers.length === old.mission.containers.length && JSON.stringify(s.mission.loot) === JSON.stringify(old.mission.loot), `${f} gens, voitures, sacs et butin tous là`, `${s.mission.units.length}, ${s.traffic.vehicles.length}, ${s.mission.containers.length}`);
    const left = JSON.stringify(s, (k, v) => (k === 'text' || k === 'title' || k === 'body' ? undefined : v)).match(/[^a-z]essai(_[a-z0-9_]+)?"/g); ok(!left, `${f} plus rien n'y est attaché`, left?.join(' '));
    ok([...mem.entries()].some(([k, v]) => k.startsWith('clan.avant-ville.auto.') && v === raw), `${f} partie d'avant gardée telle quelle`);
    ok(s.nav.memo.agrandie === s.time.now, `${f} « La ville s'est agrandie » : annoncée`);
    const sim = createSim(s), from = old.mission && old.mission.units.find((u) => u.manId === -1), now = pu(s), bad1 = flaws(s, map);
    ok(!bad1.length, `${f} chacun à sa place`, bad1.slice(0, 4).join(' | ') || (now ? `${from.pos.x.toFixed(0)},${from.pos.z.toFixed(0)}${from.pos.level ? ` niveau ${from.pos.level}` : ''} -> ${now.pos.x.toFixed(1)},${now.pos.z.toFixed(1)}` : ''));
    if (f.includes('etage')) ok(!s.homes.sheet && !now.pos.level && Q.cellAt(map, now.pos.x, now.pos.z) === 'libre' && Math.hypot(now.pos.x - from.pos.x, now.pos.z - from.pos.z) < 40, 'à l\'étage : dehors, au sol, tout près', `${Math.hypot(now.pos.x - from.pos.x, now.pos.z - from.pos.z).toFixed(1)} m`);
    await store.save('auto', s); const again = await createSaveStore().load('auto'); ok(again.status === 'ok' && !diff(kept(s), again.file.state).length, `${f} une fois convertie, plus rien ne change`); ok(again.file?.state.nav.memo.agrandie === undefined, `${f} annonce faite : elle ne revient pas`);
    if (now) { const far = moves(s, sim); ok(typeof far === 'string' || far > 2, `${f} il n'est pas coincé`, typeof far === 'string' ? far : `${far.toFixed(1)} m`); }
    for (let i = 0; i < 30; i++) { if (pu(s)) pu(s).hp = 100; run(sim, 20); } const bad2 = flaws(s, map, true).filter((x) => !/^secours|^ambiant|^police/.test(x)); ok(!bad2.length, `${f} encore juste après 30 s`, bad2.slice(0, 3).join(' | '));
  }
});
/** Un exemple de chaque endroit impossible, près d'un point, quel que soit le tracé. */
function badSpots(map, near) {
  const spots = {}, take = (name, p) => { if (!spots[name] || Math.hypot(p.x - near.x, p.z - near.z) < Math.hypot(spots[name].x - near.x, spots[name].z - near.z)) spots[name] = p; };
  for (const b of map.buildings) if (!b.enterable) take(b.angle ? 'bâtiment de biais' : 'bâtiment', { x: b.rect.cx + b.rect.w / 2, z: b.rect.cz + b.rect.d / 2 });
  for (const o of map.objects) if (Q.cellAt(map, o.rect.cx + 0.5, o.rect.cz + 0.5) !== 'libre') take(/^(voiture|taxi|camion|bus)/.test(o.asset) ? 'voiture garée' : 'objet', { x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2 });
  for (let z = map.z0 + 2; z < map.z0 + map.depth - 2; z += 3) for (let x = map.x0 + 2; x < map.x0 + map.width - 2; x += 3) { const p = { x: x + 0.5, z: z + 0.5 }, c = Q.cellAt(map, x, z); if (c === 'eau') { take('eau', p); if (Q.cellAt(map, x, Math.min(map.z0 + map.depth - 2, z + 30)) === 'eau' && Q.cellAt(map, x, z - 30) === 'eau') take('au large', p); } else if (c === 'libre' && !joined(map, p)) take('enclos', p); }
  for (const [i, h] of map.deck) if (h > 0.6 && h < 3.5) { const x = i % map.width + map.x0 + 0.5, z = Math.floor(i / map.width) + map.z0 + 0.5; take('rampe', { x, z }); }
  take('hors de la carte', { x: map.x0 - 20, z: map.z0 - 20 });
  return spots;
}
/** La partie telle qu'une ancienne ville l'aurait écrite : tout ce monde au même mauvais endroit. */
const reload = async (name, s) => { mem.clear(); mem.set('clan.sauvegarde.auto', JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state: toSaved(s) })); const r = await createSaveStore().load('auto'); return ok(r.status === 'ok', name, r.error) ? r.file.state : null; };
/** Une partie laissée tout entière à un mauvais endroit, puis rechargée : chacun à sa place, au plus près, et le joueur bouge. */
async function replace(map, name, p, how) {
    const [s, sim] = outing(80, 2), team = s.mission.units.filter((u) => u.faction === 'equipe'), ctx = createContext(s, 0), at = (i) => ({ x: p.x + (i % 3) * 0.3, z: p.z + i * 0.2 });
    if (how === 'en poursuite') { s.police.heat = 80; s.police.level = 3; for (let i = 0; i < 40 && !s.traffic.vehicles.some((v) => v.role === 'police'); i++) { pu(s).hp = 100; run(sim, 20); if (s.player.status.kind !== 'libre') break; } if (s.player.status.kind !== 'libre' || !pu(s)) { note(`${name} : pris avant`); return; } for (const v of s.traffic.vehicles) if (v.role === 'police') { v.pos = { ...p }; v.lane = { id: 1e6, at: 2 }; v.route = [1e6 + 1]; } for (const u of s.mission.units) if (u.faction === 'police' && u.vehicleId === null) u.pos = at(4); }
    if (how === 'au volant') { const spot = { ...pu(s).pos }; let v = null; for (let r = 4; r < 40 && !v; r += 2) for (let a = 0; a < 6.3 && !v; a += 0.4) v = TR.spawnVehicle(ctx, { model: 'voiture_a', pos: { x: spot.x + Math.cos(a) * r, z: spot.z + Math.sin(a) * r }, heading: 0, role: 'equipe', mode: 'conduit', crew: team }); if (!v) { ok(false, 'voiture introuvable'); return; } v.pos = { ...p }; for (const u of team) u.pos = { ...p }; }
    else team.forEach((u, i) => { if (u.vehicleId === null) u.pos = at(i); });
    s.npc.bodies.push({ id: s.nextId++, unitId: null, name: 'X', model: 'passant_1', pos: at(1), homeId: null, vehicleId: null, byPlayer: true, diedAt: s.time.now });
    s.mission.containers.push({ id: s.nextId++, kind: 'caisse', cell: { cx: Math.floor(p.x), cz: Math.floor(p.z) }, unitId: null, opened: false, openTime: 2, progress: 0 });
    const b = await reload(`${name}, ${how}`, s); if (!b) return; const sb = createSim(b), wrong = flaws(b, map), now = pu(b).pos, best = nearestOpen(map, p), d = Math.hypot(now.x - p.x, now.z - p.z), least = Math.hypot(best.x - p.x, best.z - p.z);
    ok(!wrong.length, `${name}, ${how} : tous bien placés`, wrong.slice(0, 4).join(' | ')); ok(d < least + (how === 'au volant' ? 45 : 14), `${name}, ${how} : au plus près`, `${d.toFixed(1)} m, au mieux ${least.toFixed(1)}`);
    const far = moves(b, sb); ok(typeof far === 'string' || far > 2, `${name}, ${how} : pas coincé`, typeof far === 'string' ? far : `${far.toFixed(1)} m`);
}
await part('places devenues impossibles', async () => {
  openV4(); openPhone(); const map = getMap(), [ax, az] = (process.argv.find((x) => x.startsWith('--autour='))?.slice(9) ?? '60,40').split(',').map(Number), spots = badSpots(map, { x: ax, z: az }); note(Object.entries(spots).map(([k, p]) => `${k} ${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ; '));
  for (const [name, p] of Object.entries(spots)) for (const how of ['à pied', 'au volant', 'en poursuite']) await replace(map, name, p, how);
  // Une partie bien placée ne change pas d'un bit, et se recale pareil à chaque fois.
  { const { settlePlaces } = await L('/src/core/world/settle.ts'); for (const seed of [82, 83, 84]) { const [s, sim] = outing(seed, 2); for (let i = 0; i < 20; i++) { pu(s).hp = 100; run(sim, 20); } const c = structuredClone(s), before = JSON.stringify(c); const n = settlePlaces(createContext(c, 0)); ok(n === 0 && JSON.stringify(c) === before, `partie bien placée, graine ${seed} : rien ne bouge`, diff(JSON.parse(before), c).slice(0, 4).join(' | ')); } }
  { // Il va s'asseoir, ou se relève : sa case est celle du banc. Reprendre la partie ne le déplace pas. Au milieu d'un mur, si.
    const { settlePlaces } = await L('/src/core/world/settle.ts'), s = structuredClone(outing(85, 0)[0]), shut = (x, z) => !isWalkable(s, map, { cx: Math.floor(x), cz: Math.floor(z) }), near = (p) => Math.hypot(p.x - pu(s).pos.x, p.z - pu(s).pos.z), seat = map.walkSpots.filter((x) => x.seat && shut(x.pos.x, x.pos.z)).sort((a, b) => near(a.pos) - near(b.pos))[0], wall = map.buildings.filter((b) => !b.enterable && !b.angle && b.rect.w > 6 && b.rect.d > 6).map((b) => Q.rectCenter(b.rect)).filter((p) => [-1, 0, 1].every((x) => [-1, 0, 1].every((z) => shut(p.x + x, p.z + z)))).sort((a, b) => near(a) - near(b))[0];
    s.crowd.walkers = [2, 3, 4, 4].map((m, i) => { const p = i === 3 ? wall : seat.pos; return { id: s.nextId++, look: 'passant_1', pos: { ...p }, prevPos: { ...p }, heading: 0, prevHeading: 0, action: 'marche', speed: 1, to: { ...p }, spot: -1, until: 0, fear: 0, groupId: null, dog: false, memo: { m } }; }); const was = s.crowd.walkers.map((w) => JSON.stringify(w)); settlePlaces(createContext(s, 0));
    ok(s.crowd.walkers.slice(0, 3).every((w, i) => JSON.stringify(w) === was[i]), 'passants qui s\'assoient ou se relèvent : à leur place', JSON.stringify(seat.pos)); ok(JSON.stringify(s.crowd.walkers[3]) !== was[3], 'passant au milieu d\'un mur : reposé', JSON.stringify(s.crowd.walkers[3].pos)); }
  { // Un camion qui suit la voie d'un pont, enregistré dessous : il remonte sur le tablier, sans changer de place.
    const at = map.roads.lanes.filter((l) => l.heavy && l.level === 1 && l.junction === null).flatMap((l) => l.points.map((p, i) => ({ l, p, n: l.points[i + 1] }))).find(({ l, p, n }) => n && Math.hypot(n.x - p.x, n.z - p.z) > 0.5 && DK.levelOn(map, l, p) === 2 && DK.levelOn(map, l, n) === 2);
    if (ok(!!at, 'une voie de pont')) { const [s] = outing(86, 1), h = Math.atan2(at.n.x - at.p.x, at.n.z - at.p.z), v = TR.spawnVehicle(createContext(s, 0), { model: 'fourgon_blinde', pos: { ...at.n }, heading: h, role: 'fourgon_blinde', mode: 'circule' }); delete v.pos.level; delete v.prevPos.level; const b = await trip('camion sous son pont', s); if (b) { createSim(b); const c = b.traffic.vehicles.find((x) => x.id === v.id); ok(c.pos.level === 2 && c.pos.x === v.pos.x && c.pos.z === v.pos.z && c.lane.id === v.lane.id, 'il est sur le pont, au même endroit', JSON.stringify(c.pos)); const f = flaws(b, map); ok(!f.length, 'et dans aucun obstacle', f.slice(0, 2).join(' | ')); } } }
  // Un ponton : à pied dessus, à pied dans l'eau à côté ou dessous, au volant dessus, au volant devant.
  { const { QUARTERS } = await L('/src/data/index.ts'), pontons = QUARTERS.flatMap((q) => q.pontons ?? []); ok(pontons.length > 0, 'des pontons', pontons.length); let far = 0;
    for (const { id, points } of pontons) { const [[ax, az], [bx, bz]] = [points[0], points.at(-1)], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, wrong = [];
      const quiet = async (s) => { muet = true; const b = await reload(id, s); muet = false; return b; }, load = async (s) => { const b = await quiet(s); createSim(b); return b; }, team = (s) => s.mission.units.filter((u) => u.faction === 'equipe');
      for (const t of [0.2, 0.5, 0.9]) for (const side of [0, 4]) { const [s] = outing(87, 1), p = { x: ax + ux * len * t - uz * side, z: az + uz * len * t + ux * side }; for (const u of team(s)) { u.pos = { ...p }; u.prevPos = { ...p }; } const dry = isWalkable(s, map, Q.toCell(p)) && joined(map, p), b = await load(s), q = pu(b).pos, d = Math.hypot(q.x - p.x, q.z - p.z);
        if (dry ? d !== 0 : d > 8) wrong.push(`à pied, ${t}, à ${side} m : ${dry ? 'déplacé' : 'reposé'} de ${d.toFixed(1)} m`); if (!isWalkable(b, map, Q.toCell(q)) || !joined(map, q)) wrong.push(`à pied, ${t} : place impossible`); }
      for (const t of [-9 / len, 0.05, 0.5, 0.95]) for (const turn of [0, 1.2]) { const [s] = outing(88, 1), spot = pu(s).pos; let v = null; for (let r = 4; r < 40 && !v; r += 2) for (let a = 0; a < 6.3 && !v; a += 0.4) v = TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { x: spot.x + Math.cos(a) * r, z: spot.z + Math.sin(a) * r }, heading: 0, role: 'equipe', mode: 'conduit', crew: team(s) });
        const p = { x: ax + ux * len * t, z: az + uz * len * t }; v.pos = { ...p }; v.prevPos = { ...p }; v.heading = v.prevHeading = Math.atan2(ux, uz) + turn; for (const u of team(s)) { u.pos = { ...p }; u.prevPos = { ...p }; } const fine = TC.touch(createContext(s, 0), { x: p.x, z: p.z, h: v.heading }, TC.driveShape(v.model), []).depth <= TC.SKIN, b = await quiet(s), sb = createSim(b), c = b.traffic.vehicles.find((x) => x.id === v.id), d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z); far = Math.max(far, d);
        if (fine ? d !== 0 || c.heading !== v.heading : d > 45) wrong.push(`au volant, ${t.toFixed(2)} : ${fine ? 'déplacé' : 'reposé'} de ${d.toFixed(1)} m`); const f = flaws(b, map, true); if (f.length) wrong.push(f[0]); if (!fine) { const m = moves(b, sb); if (typeof m === 'number' && m < 2) wrong.push(`au volant, ${t.toFixed(2)}, reposé en ${c.pos.x.toFixed(1)},${c.pos.z.toFixed(1)} : coincé`); } }
      ok(!wrong.length, `${id} : à pied et au volant, chacun au bon endroit`, wrong.slice(0, 3).join(' | ')); } note(`voiture rendue à ${far.toFixed(1)} m au plus`); }
  // Un étage, un pont, qui n'existent pas là.
  for (const level of [1, 2, 13]) { const [s] = outing(81, 1), p = { ...pu(s).pos }; for (const u of s.mission.units) if (u.faction === 'equipe') u.pos.level = level; if (level === 13) s.homes.sheet = { towerId: 'tour_disparue', floor: 3, revision: 1 };
    const b = await reload(`niveau ${level} disparu`, s); if (!b) continue; const sb = createSim(b), wrong = flaws(b, map); ok(!wrong.length && Math.hypot(pu(b).pos.x - p.x, pu(b).pos.z - p.z) < 14, `niveau ${level} disparu : au sol, sur place`, wrong.slice(0, 3).join(' | ')); ok(moves(b, sb) > 2, `niveau ${level} disparu : pas coincé`); }
});
await part('sous la ville neuve', async () => {
  openV4(); openPhone(); const map = getMap(), num = (k, d) => Number(process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d), total = num('sous', 100), { QUARTERS } = await L('/src/data/index.ts');
  let r = num('graine', 1) * 7919 + 17; const de = (n) => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return Math.floor(((r >>> 8) % 100000) / 100000 * n); };
  const tire = (list, n) => { const rest = [...list], out = []; while (rest.length && out.length < n) out.push(rest.splice(de(rest.length), 1)[0]); return out; }, neufs = new Set(QUARTERS.flatMap((q) => (q.buildings ?? []).map((b) => b.id))), clos = new Set(QUARTERS.flatMap((q) => (q.objects ?? []).filter((o) => o.piece && !o.deck).map((o) => o.id)));
  const mid = (o) => ({ x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2 }), eau = []; for (let z = map.z0 + 3; z < map.z0 + map.depth - 3; z += 5) for (let x = map.x0 + 3; x < map.x0 + map.width - 3; x += 5) if (Q.cellAt(map, x, z) === 'eau') eau.push({ id: `eau_${x}_${z}`, p: { x: x + 0.5, z: z + 0.5 } });
  const cas = [...tire(map.buildings.filter((b) => neufs.has(b.id)), total), ...tire(map.objects.filter((o) => clos.has(o.id)), Math.ceil(total * 0.3))].map((o) => ({ id: o.id, p: mid(o) })).concat(tire(eau, Math.ceil(total * 0.2)));
  // Une ligne par faute seulement : 450 lignes justes ne se lisent pas.
  const avant = bad; muet = true; for (const [n, { id, p }] of cas.entries()) try { await replace(map, id, p, n % 2 ? 'au volant' : 'à pied'); } catch (e) { ok(false, id, e.stack.split('\n').slice(0, 4).join('\n')); } muet = false;
  ok(bad === avant, `${cas.length} parties laissées sous un bâtiment, une clôture ou dans l'eau : toutes rechargées, chacun à sa place`, `${bad - avant} fautes`);
});
// --- Façades reculées -------------------------------------------------------------------------------------------------
await part('façades reculées', async () => {
  openV4(); openPhone(); const map0 = getMap();
  // La vraie ville et sa vraie table, dans un deuxième moteur ; le premier, plus haut, a gardé les places d'avant.
  const other = await createServer({ cacheDir: `${tmpdir()}/clan-save-recul2`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), L2 = (p) => other.ssrLoadModule(p);
  const table = (await L2('/src/save/shifts.ts')).SHIFTS; ok(Object.keys(table).length > 0 && table.a_maison_2 && table.d_maison_1, 'la table de la ville', `${Object.keys(table).length} bâtiments`);
  const S2 = await L2('/src/core/sim.ts'), Q2 = await L2('/src/core/query.ts'), W2 = await L2('/src/core/world/index.ts'), I2 = await L2('/src/save/index.ts'), map = W2.getMap(); Q2.openV4(); Q2.openPhone();
  const close = (a, b, d) => a && b && Math.abs(a.x + d[0] - b.x) < 1e-6 && Math.abs(a.z + d[1] - b.z) < 1e-6;
  for (const f of ['v4-reelle-dedans.json', 'v7-essai-cambriolage.json', 'fabriquée']) {
    let raw; if (f === 'fabriquée') {
      // Un peu de tout, dedans, et des témoins dehors qui ne doivent pas suivre.
      const s = createNewGame(90); s.phase = 'planque'; const h = map0.homes.find((x) => x.id === 'a_maison_2'), p = { x: h.interior.cx + 1.5, z: h.interior.cz + 1.5 }; createSim(s);
      s.npc.bodies.push({ id: s.nextId++, unitId: null, name: 'X', model: 'passant_1', pos: { ...p }, homeId: h.id, vehicleId: null, byPlayer: true, diedAt: 0 });
      s.crime.traces.push({ id: s.nextId++, kind: 'sang', pos: { ...p }, buildingId: h.id, at: 0, byPlayer: true, manIds: [], personId: null, memo: {} }); s.nav.markers.push({ id: s.nextId++, pos: { ...p }, icon: 'croix', note: 'dedans' }, { id: s.nextId++, pos: { ...h.doorOutside }, icon: 'croix', note: 'dehors' });
      s.homes.added = { [h.id]: [{ id: s.nextId++, asset: 'lit', rect: { cx: h.interior.cx, cz: h.interior.cz, w: 1, d: 2 }, rot: 0, cover: 'basse' }] };
      const old = JSON.parse(readFileSync(`${SAVES}/v5-contrat.json`, 'utf8')).state.contracts.list[0]; const c = structuredClone(old); c.target.routine[0].buildingId = h.id; c.target.routine[0].pos = { ...h.doorOutside }; s.contracts.list.push(c);
      raw = JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: toSaved(s) });
    } else raw = readFileSync(`${SAVES}/${f}`, 'utf8');
    mem.clear(); mem.set('clan.sauvegarde.auto', raw); const before = fromCompact(JSON.parse(raw).state), store = I2.createSaveStore(), r = await store.load('auto'); if (!ok(r.status === 'ok', `${f} se charge`, r.error)) continue; const s = r.file.state;
    ok([...mem.values()].filter((v) => v === raw).length >= 2, `${f} : copie d'avant gardée`);
    if (f === 'fabriquée') { const d = table.a_maison_2; ok(close(before.npc.bodies[0].pos, s.npc.bodies[0].pos, d) && close(before.crime.traces[0].pos, s.crime.traces[0].pos, d) && close(before.nav.markers[0].pos, s.nav.markers[0].pos, d) && close(before.contracts.list[0].target.routine[0].pos, s.contracts.list[0].target.routine[0].pos, d), 'corps, trace, repère, routine : avancés avec la maison'); ok(s.homes.added.a_maison_2[0].rect.cz === before.homes.added.a_maison_2[0].rect.cz + d[1] && s.homes.added.a_maison_2[0].rect.cx === before.homes.added.a_maison_2[0].rect.cx + d[0], 'meuble posé par le joueur : avancé'); ok(close(before.nav.markers[1].pos, s.nav.markers[1].pos, [0, 0]), 'ce qui est dans la rue ne bouge pas'); }
    else { const id = before.homes.active.homeId, d = table[id], h0 = map0.homes.find((h) => h.id === id), into = (p, g) => p.x >= g.interior.cx && p.z >= g.interior.cz && p.x < g.interior.cx + g.interior.w && p.z < g.interior.cz + g.interior.d; let n = 0, wrong = [];
      for (const u of before.mission.units) { const now = s.mission.units.find((x) => x.id === u.id); if (!into(u.pos, h0)) continue; n++; if (!close(u.pos, now.pos, d)) wrong.push(u.id); } ok(n > 0 && !wrong.length, `${f} : les ${n} personnes dans la maison ont avancé avec elle`, wrong.join());
      const outside = before.mission.units.filter((u) => !map0.buildings.some((b) => Q.onPlacement(b, u.pos, 2.5))); ok(outside.every((u) => close(u.pos, s.mission.units.find((x) => x.id === u.id).pos, [0, 0])), `${f} : les ${outside.length} du dehors n'ont pas bougé`);
      const boxes = before.mission.containers.filter((c) => c.cell.cx >= h0.interior.cx && c.cell.cz >= h0.interior.cz && c.cell.cx < h0.interior.cx + h0.interior.w && c.cell.cz < h0.interior.cz + h0.interior.d); ok(boxes.every((c) => { const k = s.mission.containers.find((x) => x.id === c.id); return k.cell.cx === c.cell.cx + d[0] && k.cell.cz === c.cell.cz + d[1]; }), `${f} : ses ${boxes.length} contenants aussi`); }
    const sim = S2.createSim(s), spot = JSON.stringify([s.mission?.units.map((u) => u.pos), s.npc.bodies, s.crime.traces, s.contracts.list.map((c) => c.target.routine)]); if (pu(s)) { const p = pu(s).pos; ok(W2.isWalkable(s, map, Q2.toCell(p)), `${f} : le joueur est debout sur une place libre`, `${p.x.toFixed(1)},${p.z.toFixed(1)}`); }
    // Écrite, relue, réécrite : plus rien ne se décale.
    for (let i = 0; i < 2; i++) { await store.save('auto', s); const again = await I2.createSaveStore().load('auto'); ok(again.status === 'ok' && again.migratedFrom === null && JSON.stringify([again.file.state.mission?.units.map((u) => u.pos), again.file.state.npc.bodies, again.file.state.crime.traces, again.file.state.contracts.list.map((c) => c.target.routine)]) === spot, `${f} : relecture ${i + 1}, rien ne se décale une deuxième fois`); }
    if (pu(s)) { const at = { ...pu(s).pos }; let best = 0; for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { sim.dispatch({ type: 'player_intent', intent: { move: { x, z }, aim: null, run: true, crouch: false, aiming: false, attack: false } }); for (let i = 0; i < 40; i++) { pu(s).hp = 100; sim.update(TICK_DT + 1e-9); best = Math.max(best, Math.hypot(pu(s).pos.x - at.x, pu(s).pos.z - at.z)); } } ok(best > 1 || s.player.status.kind !== 'libre', `${f} : il n'est pas coincé`, `${best.toFixed(1)} m`); }
    // Coupé avant d'avoir écrit la partie convertie : l'ancienne se décale encore, une seule fois.
    mem.set('clan.sauvegarde.auto', raw); const redo = await I2.createSaveStore().load('auto'); const first = redo.file.state.npc.bodies[0]?.pos ?? redo.file.state.mission?.units.find((u) => u.manId === -1)?.pos, same = before.npc.bodies[0]?.pos ?? before.mission?.units.find((u) => u.manId === -1)?.pos, d = table[before.homes.active?.homeId ?? 'a_maison_2']; ok(close(same, first, d), `${f} : l'ancienne relue après une coupure se décale une fois`);
  }
  // Au tribunal, dans une tour qui a reculé : toute la scène suit.
  { const raw = readFileSync(`${SAVES}/v5-proces.json`, 'utf8'); mem.clear(); mem.set('clan.sauvegarde.auto', raw); const s = (await I2.createSaveStore().load('auto')).file.state, c = map.civics.find((x) => x.id === s.mission.sortie.civic), p = pu(s).pos, r = c.interior; S2.createSim(s); ok(p.x >= r.cx && p.z >= r.cz && p.x < r.cx + r.w && p.z < r.cz + r.d && s.mission.units.every((u) => W2.isWalkable(s, map, Q2.toCell(u.pos))) && [s.mission.area.cx - c.rect.cx, s.mission.area.cz - c.rect.cz].every((v) => v === 0), 'procès en cours : le tribunal et tous ceux qui y sont ont suivi', `${p.x},${p.z} ${JSON.stringify([s.mission.area, c.rect])}`); }
  // La table change un jour : une maison recule plus, une autre revient, une troisième bouge pour la première fois. Partie déjà décalée par celle d'aujourd'hui.
  { const third = await createServer({ cacheDir: `${tmpdir()}/clan-save-recul3`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), L3 = (p) => third.ssrLoadModule(p), next = { ...table, a_maison_2: [table.a_maison_2[0], table.a_maison_2[1] - 1], facade_9: [0, -1] }; delete next.d_maison_1; (await L3('/src/data/ville/reculs.json')).default.list = next;
    const s = S2.createNewGame(92); S2.createSim(s); const ids = ['a_maison_2', 'd_maison_1', 'facade_9', 'a_maison_1', 'planque'], mid = (id) => { const r = map.buildings.find((b) => b.id === id).rect; return { x: r.cx + r.w / 2, z: r.cz + r.d / 2 }; }; ids.forEach((id) => s.nav.markers.push({ id: s.nextId++, pos: mid(id), icon: 'croix', note: id })); mem.clear(); const today = I2.createSaveStore(); await today.save('auto', s);
    const I3 = await L3('/src/save/index.ts'), map3 = (await L3('/src/core/world/index.ts')).getMap(), gap = (id) => [0, 1].map((k) => (next[id]?.[k] ?? 0) - (table[id]?.[k] ?? 0)); for (const n of [1, 2]) { const r = await I3.createSaveStore().load('auto'), got = r.file.state; ok(ids.every((id, i) => close(mid(id), got.nav.markers[i].pos, gap(id)) && Math.abs(got.nav.markers[i].pos.x - map3.buildings.find((b) => b.id === id).rect.cx - map3.buildings.find((b) => b.id === id).rect.w / 2) < 1e-6), `table changée, lecture ${n} : chacun reçoit seulement la différence`, ids.map((id) => `${id} ${gap(id)}`).join(' ; ')); await I3.createSaveStore().load('auto'); const st = I3.createSaveStore(); await st.load('auto'); await st.save('auto', got); }
    await third.close(); }
  // Une maison bouge encore plus tard : seule la différence s'ajoute.
  for (const b of map.buildings) { const b0 = map0.buildings.find((x) => x.id === b.id), d = table[b.id] ?? [0, 0]; if (b0 && (b.rect.cx - b0.rect.cx !== d[0] || b.rect.cz - b0.rect.cz !== d[1])) ok(false, `${b.id} : la table dit autre chose que la carte`); }
  { const s = createNewGame(91); createSim(s); const h = map.homes.find((x) => x.id === 'a_maison_2'), d = table.a_maison_2; const p = { x: h.interior.cx + 1.5 - d[0] / 3, z: h.interior.cz + 1.5 - d[1] / 3 }; s.nav.markers.push({ id: s.nextId++, pos: { ...p }, icon: 'croix', note: '' }); mem.clear(); mem.set('clan.sauvegarde.auto', JSON.stringify({ version: SAVE_VERSION, savedAt: 1, shifts: { ...table, a_maison_2: d.map((v) => v * 2 / 3) }, state: toSaved(s) })); const r = await I2.createSaveStore().load('auto'); ok(close(p, r.file.state.nav.markers[0].pos, d.map((v) => v / 3)), 'deuxième recul plus tard : seule la différence s\'ajoute'); }
  await other.close();
});
// --- Coupures ---------------------------------------------------------------------------------------------------------
/** Un navigateur : `localStorage` et IndexedDB, qu'on coupe net avant leur énième écriture. */
function browser({ idb = true, room = Infinity, slow = false } = {}) {
  const here = new Map(), there = new Map(), b = { here, there, idb, room, vaultRoom: Infinity, left: Infinity, dead: false, writes: 0 };
  const spend = () => { if (b.dead) return false; if (b.left-- <= 0) { b.dead = true; return false; } b.writes++; return true; };
  b.open = async (name = 'auto') => {
    b.dead = false; b.left = Infinity;
    for (const f of ['local', 'vault', 'index']) for (const m of vite.moduleGraph.getModulesByFile(`${COPY}/src/save/${f}.ts`) ?? []) vite.moduleGraph.invalidateModule(m);
    const used = () => [...here.values()].reduce((a, v) => a + v.length, 0);
    globalThis.localStorage = new Proxy({ getItem: (k) => here.get(k) ?? null, setItem: (k, v) => { if (b.dead) throw new Error('coupé'); if (used() - (here.get(k)?.length ?? 0) + v.length > b.room) throw new DOMException('plein', 'QuotaExceededError'); if (!spend()) throw new Error('coupé'); here.set(k, String(v)); }, removeItem: (k) => { if (!here.has(k)) return; if (!spend()) throw new Error('coupé'); here.delete(k); } }, { ownKeys: () => [...here.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
    const later = (f) => setTimeout(() => { if (!b.dead) f(); }, 0);
    const table = (tx) => { const ask = (f, write) => { const q = { result: undefined }; later(() => { if (write && !spend()) return; try { q.result = f(); } catch (e) { tx.error = e; tx.onabort?.(); return; } tx.oncomplete?.(); }); return q; };
      return { get: (k) => ask(() => there.get(k)), getAllKeys: () => ask(() => [...there.keys()]), put: (v, k) => ask(() => { if (v.length > b.vaultRoom) throw new DOMException('plein', 'QuotaExceededError'); there.set(k, v); }, true), delete: (k) => ask(() => { there.delete(k); }, true) }; };
    globalThis.indexedDB = b.idb === 'muet' ? { open: () => ({}) } : { open: () => { const q = {}; if (!b.idb) { later(() => q.onerror?.()); return q; } later(() => { q.result = { createObjectStore() {}, close() {}, transaction: () => { const tx = {}; tx.objectStore = () => table(tx); return tx; } }; q.onsuccess?.(); }); return q; } };
    const { createSaveStore } = await L('/src/save/index.ts'); return createSaveStore();
  };
  b.all = () => [...here.values(), ...there.values()];
  return b;
}
const KEY = 'clan.sauvegarde.auto', soon = (p, b) => Promise.race([p.then((v) => v ?? true, () => null), (async () => { for (let i = 0; i < 1000 && !b.dead; i++) await new Promise((r) => setTimeout(r, 5)); await new Promise((r) => setTimeout(r, 20)); return null; })()]);
await part('coupures à chaque écriture', async () => {
  openV4(); openPhone(); const old = readFileSync(`${SAVES}/v6-reelle-avant-grande-carte.json`, 'utf8'), essai = readFileSync(`${SAVES}/v7-essai-etage.json`, 'utf8'), money = (raw) => JSON.parse(raw).state.resources.money;
  for (const [what, raw] of [['version 6', old], ['quartier d\'essai', essai]]) for (const idb of [true, false]) {
    let cuts = 0, wrong = [];
    for (let k = 0; k < 40; k++) {
      const b = browser({ idb }); b.here.set(KEY, raw); let store = await b.open(); b.left = k;
      const r = await soon(store.load('auto'), b); let last = 0;
      if (r?.status === 'ok') for (let i = 1; i <= 3 && !b.dead; i++) { r.file.state.resources.money = money(raw) + i; if (await soon(store.save('auto', r.file.state), b)) last = i; }
      const cut = b.dead; store = await b.open(); const back = await store.load('auto');
      if (back.status !== 'ok') wrong.push(`${k} : ${back.status}`); else if (back.file.state.resources.money < money(raw) + Math.max(0, last)) wrong.push(`${k} : ${back.file.state.resources.money} au lieu de ${money(raw) + last}`);
      if (!b.all().includes(raw)) wrong.push(`${k} : partie d'avant perdue`);
      if (!cut) break; cuts++;
    }
    ok(!wrong.length && cuts > 3, `${what}, ${idb ? 'avec' : 'sans'} IndexedDB : coupée avant chacune de ses ${cuts} écritures, toujours lisible, ancienne partie intacte`, wrong.slice(0, 4).join(' | '));
  }
  { const b = browser(); b.here.set(KEY, old); const r = await (await b.open()).load('auto'); ok(b.here.get(KEY) === old && r.status === 'ok', 'lire ne remplace rien : fermer sans jouer laisse tout comme avant');
    const kept1 = [...b.there.keys()].find((k) => k.startsWith('clan.avant-v7.')); let st = await b.open(); const s = (await st.load('auto')).file.state; await st.save('auto', s);
    // Une deuxième conversion, même date, autre contenu : la première copie ne bouge pas.
    const other = JSON.parse(old); other.state.resources.money = 5; b.here.set(KEY, JSON.stringify(other)); st = await b.open(); await st.load('auto'); ok(b.there.get(kept1) === old && [...b.there.values()].includes(JSON.stringify(other)), 'deux conversions de même date : deux copies', [...b.there.keys()].join()); }
});
await part('coupures : navigateur tué, son stockage revient en arrière', async () => {
  openV4(); openPhone(); const old = readFileSync(`${SAVES}/v6-reelle-avant-grande-carte.json`, 'utf8'), pause = () => new Promise((r) => setTimeout(r, 4));
  const b = browser(); b.here.set(KEY, old); let st = await b.open(); const s = (await st.load('auto')).file.state; for (let i = 1; i <= 4; i++) { s.resources.money = 1000 + i; await pause(); await st.save('auto', s); }
  b.here.clear(); b.here.set(KEY, old); st = await b.open(); let r = await st.load('auto'); ok(r.status === 'ok' && r.file.state.resources.money === 1003 && r.migratedFrom === null, 'une seule sauvegarde de retard, pas toute la partie', r.file?.state.resources.money);
  r.file.state.resources.money = 2000; await pause(); await st.save('auto', r.file.state); r = await (await b.open()).load('auto'); ok(r.file?.state.resources.money === 2000 && b.all().includes(old), 'et elle continue, ancienne partie intacte');
});
await part('navigateur plein ou fermé', async () => {
  openV4(); openPhone(); const old = readFileSync(`${SAVES}/v6-reelle-avant-grande-carte.json`, 'utf8');
  { const b = browser({ idb: false }); b.here.set(KEY, old); b.room = old.length * 1.3; const st = await b.open(), r = await st.load('auto'); ok(r.status === 'ok' && /copi/.test(r.notice ?? ''), 'plein, sans IndexedDB : la partie s\'ouvre, le joueur est prévenu', r.notice);
    r.file.state.resources.money = 123; const e = await st.save('auto', r.file.state).then(() => null, (x) => x); ok(e?.code === 'copie' && b.here.get(KEY) === old, 'rien ne remplace l\'ancienne tant qu\'elle n\'est pas copiée', e?.message);
    b.room = Infinity; await st.save('auto', r.file.state); ok(JSON.parse(b.here.get(KEY)).state.resources.money === 123 && b.all().includes(old), 'place retrouvée : tout s\'écrit'); }
  { const b = browser({ idb: false }); b.here.set(KEY, old); b.here.set('clan.precedente.auto', old.replace(/"savedAt":\d+/, '"savedAt":5')); b.room = old.length * 2.4; const st = await b.open(), r = await st.load('auto'); ok(!r.notice && b.all().includes(old) && b.here.size >= 2, 'peu de place : la copie d\'usage, plus vieille, laisse la sienne'); }
  { const b = browser({ idb: false }), st = await b.open(); ok(/navigation privée/.test(await st.warning() ?? ''), 'IndexedDB refusé : phrase au démarrage', await st.warning()); const s = createNewGame(5); await st.save('auto', s); ok((await (await b.open()).load('auto')).status === 'ok', 'et la partie se relit'); }
  { const b = browser(); ok(await (await b.open()).warning() === null, 'navigateur ordinaire : rien à dire'); }
  { const b = browser({ idb: 'muet' }), st = await b.open(), t = performance.now(); b.here.set(KEY, old); const r = await st.load('auto'); ok(r.status === 'ok', 'IndexedDB qui ne répond jamais : la partie s\'ouvre', `${Math.round(performance.now() - t)} ms`); }
  // Trop grosse pour ici : elle va au coffre. Un jour où il ne s'ouvre pas, on le dit, et rien ne l'écrase ensuite.
  { const b = browser(); let st = await b.open(); const s = createNewGame(6); await st.save('auto', s); b.room = [...b.here.values()].join('').length + 100; s.resources.money = 4242; s.report = { gros: 'x'.repeat(500) }; await st.save('auto', s); st = await b.open(); let r = await st.load('auto'); ok(r.file?.state.resources.money === 4242, 'plein ici : la partie est au coffre, et se relit');
    b.idb = false; b.room = Infinity; st = await b.open(); r = await st.load('auto'); ok(r.status === 'ok' && /plus récente/.test(r.notice ?? ''), 'coffre fermé : le joueur sait qu\'une plus récente existe', r.notice); r.file.state.resources.money = 1; await new Promise((f) => setTimeout(f, 5)); await st.save('auto', r.file.state);
    b.idb = true; st = await b.open(); r = await st.load('auto'); await st.save('auto', r.file.state); const found = (await st.backups('auto')).filter((x) => x.why === 'coffre'); ok(found.length === 1 && found[0].money === 4242, 'coffre rouvert : l\'autre partie est gardée à part', found.map((x) => x.money).join()); }
  { const b = browser(); b.here.set(KEY, old); b.vaultRoom = 10; const st = await b.open(), r = await st.load('auto'), e = await st.save('auto', r.file.state).then(() => null, (x) => x); ok(r.notice && e?.code === 'copie' && b.here.get(KEY) === old, 'coffre plein : ancienne partie intacte, joueur prévenu', e?.message); }
  // Copies écrites un jour sans coffre, alors qu'il en contient déjà d'autres sous le même nom.
  { const b = browser(); b.there.set('clan.illisible.auto.1', 'aaa'); b.here.set('clan.illisible.auto.1', 'bbb'); b.here.set(KEY, old); await (await b.open()).load('auto'); ok(b.all().includes('aaa') && b.all().includes('bbb'), 'deux contenus illisibles du même nom : les deux restent'); }
  { globalThis.localStorage = new Proxy({}, { get: () => { throw new DOMException('non', 'SecurityError'); }, ownKeys: () => { throw new DOMException('non', 'SecurityError'); } }); for (const f of ['local', 'vault', 'index']) for (const m of vite.moduleGraph.getModulesByFile(`${COPY}/src/save/${f}.ts`)) vite.moduleGraph.invalidateModule(m); delete globalThis.indexedDB; const st = (await L('/src/save/index.ts')).createSaveStore(), e = await st.save('auto', createNewGame(1)).then(() => null, (x) => x); ok((await st.load('auto')).status === 'vide' && e?.code === 'interdit', 'tout stockage interdit : le jeu démarre et le dit', e?.message); }
});
await part('retour en arrière', async () => {
  openV4(); openPhone(); const old = readFileSync(`${SAVES}/v6-reelle-avant-grande-carte.json`, 'utf8'), cash = JSON.parse(old).state.resources.money;
  for (const idb of [true, false]) {
    const b = browser({ idb }); b.here.set(KEY, old); let st = await b.open(), s = (await st.load('auto')).file.state; s.resources.money = 99; await st.save('auto', s); await st.save('auto', s);
    st = await b.open(); await st.load('auto'); const [copy] = await st.backups('auto'); ok(copy?.why === 'v7' && copy.version === 6 && copy.money === cash && await st.backup(copy.id) === old, `${idb ? 'avec' : 'sans'} IndexedDB : la copie est proposée`, JSON.stringify(copy));
    await st.restore('auto', copy.id); const late = await st.save('auto', s).then(() => null, (e) => e); ok(late?.code === 'conflit', 'une partie encore ouverte ne l\'écrase pas');
    st = await b.open(); let r = await st.load('auto'); ok(r.status === 'ok' && r.migratedFrom === 6 && r.file.state.resources.money === cash && Date.now() - r.file.savedAt < 60000, 'revenu en arrière, sans gain d\'absence', r.file?.state.resources.money); await st.save('auto', r.file.state);
    const list = await st.backups('auto'), left = list.find((x) => x.why === 'retour'); ok(left?.money === 99 && b.all().includes(old), 'la partie quittée est gardée, la copie aussi', list.map((x) => `${x.why} ${x.money}`).join()); await st.restore('auto', left.id); r = await (await b.open()).load('auto'); ok(r.file?.state.resources.money === 99, 'et on revient du retour');
    await st.remove('auto'); ok((await st.load('auto')).status === 'vide' && b.all().includes(old), '« Nouvelle partie » ne touche pas aux copies'); await st.restore('auto', copy.id); const g = await st.load('auto'); g.file.state.resources.money = 77; await st.save('auto', g.file.state); ok((await (await b.open()).load('auto')).file?.state.resources.money === 77, 'copie reprise après une nouvelle partie : elle s\'enregistre');
    // Dernière sauvegarde abîmée : la partie lisible, dans sa copie d'usage, se garde avant de revenir en arrière.
    for (const torn of ['{"version":7,"savedAt":9', null]) { const c = browser({ idb }); c.here.set(KEY, old); let q = await c.open(); const t = (await q.load('auto')).file.state; t.resources.money = 555; await q.save('auto', t); await new Promise((f) => setTimeout(f, 4)); t.resources.money = 556; await q.save('auto', t); const mark = torn ?? c.here.get(KEY).slice(0, 5000); c.here.set(KEY, mark);
      q = await c.open(); const one = (await q.backups('auto')).find((x) => x.why === 'v7'); await q.restore('auto', one.id); q = await c.open(); const kept2 = (await q.backups('auto')).find((x) => x.why === 'retour'); ok(kept2?.money === 555 && c.all().includes(mark) && c.all().includes(old), 'dernière sauvegarde abîmée : la partie lisible est gardée, le contenu abîmé aussi', `${kept2?.money}`); await q.restore('auto', kept2.id); ok((await (await c.open()).load('auto')).file?.state.resources.money === 555, 'et on y revient'); }
    // Rien ne s'efface si la nouvelle ne s'écrit pas, ou se relit autrement.
    { const c = browser({ idb }); c.here.set(KEY, old); let q = await c.open(); const t = (await q.load('auto')).file.state; t.resources.money = 555; await q.save('auto', t); await q.save('auto', t); c.here.set(KEY, 'abîmé'); q = await c.open(); const one = (await q.backups('auto')).find((x) => x.why === 'v7'), real = globalThis.localStorage, before = c.all(); globalThis.localStorage = new Proxy(real, { get: (o, k) => (k === 'setItem' ? (key, v) => real.setItem(key, key === KEY && v.length > 100 ? v.slice(0, 50) : v) : o[k]) }); const e = await q.restore('auto', one.id).then(() => null, (x) => x); globalThis.localStorage = real; const all = c.all(); ok(!!e && before.every((x) => all.includes(x)), 'retour mal écrit : refusé, et rien ne manque', e?.message); ok((await (await c.open()).load('auto')).file?.state.resources.money === 555, 'la partie lisible s\'ouvre encore'); }
    // Dix retours vers la même partie : un seul exemplaire. Une partie jouée, même d'un pas, est différente et se garde.
    { const c = browser({ idb }); c.here.set(KEY, old); let q = await c.open(); await q.load('auto'); const [one] = await q.backups('auto'), sizes = []; for (let i = 0; i < 5; i++) { await new Promise((f) => setTimeout(f, 4)); await q.restore('auto', one.id); q = await c.open(); await q.load('auto'); sizes.push((await q.backups('auto')).length); } ok(sizes.every((n) => n === 1), 'cinq retours vers la même partie : un seul exemplaire', sizes.join());
      for (let i = 1; i <= 2; i++) { const t = (await q.load('auto')).file.state; t.resources.money += i; await q.save('auto', t); await q.restore('auto', one.id); q = await c.open(); } const list = await q.backups('auto'); ok(list.length === 3 && new Set(list.map((x) => x.money)).size === 3, 'deux parties différentes : gardées toutes les deux', list.map((x) => Math.round(x.money)).join()); const { clockOf } = await L('/src/core/city/index.ts'); ok(list.every((x) => x.day === clockOf(JSON.parse(old).state.time.now).day), 'jour de la ville donné', list[0].day); }
    // Coupé pendant le retour : l'une ou l'autre partie, jamais rien.
    const wrong = []; for (let k = 0; k < 12; k++) { const c = browser({ idb }); c.here.set(KEY, old); let q = await c.open(); const t = (await q.load('auto')).file.state; t.resources.money = 99; await q.save('auto', t); q = await c.open(); const [one] = await q.backups('auto'); c.left = k; await soon(q.restore('auto', one.id), c); const done = !c.dead; const x = await (await c.open()).load('auto'); if (![99, cash].includes(x.file?.state.resources.money)) wrong.push(`${k} ${x.status}`); if (done) break; } ok(!wrong.length, 'coupé pendant le retour : une des deux parties est là', wrong.join());
  }
});
// --- Immeubles à étages -----------------------------------------------------------------------------------------------
await part('immeubles à étages', async () => {
  openV4(); openPhone(); const map = getMap(), F = await L('/src/core/world/sheet.ts'), { spawnEnemy } = await L('/src/core/world/spawn.ts'), T = map.towers.find((t) => t.id === 'corniche_bloc_immeuble_1'); if (!ok(!!T && map.towers.length > 0, 'des immeubles', `${map.towers.length}, ${W.flatsOf(map).length} appartements`)) return;
  const put = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; }, planOf = (s) => F.sheetOf(s, map)?.plan;
  const team = (s) => s.mission.units.filter((u) => u.faction === 'equipe' && u.manId !== -1), folk = (s) => [...s.mission.units, ...(s.homes.trips ?? []).map((t) => t.unit)];
  /** Tout le monde, une fois chacun, dans l'immeuble ou dehors. */
  const once = (name, a, b, left = []) => { const ids = (s) => folk(s).filter((u) => u.life !== 'parti').map((u) => u.id).sort((x, y) => x - y), x = ids(a), y = ids(b); ok(new Set(y).size === y.length && x.every((id) => y.includes(id) || left.includes(id)), `${name} : ni perdu, ni en double`, `${x.length} avant, ${y.length} après`); };
  const go = (s, sim, floor, by) => { const p = planOf(s), t = p ? map.towers.find((x) => x.id === p.towerId) : T; put(pu(s), W.passageOf(t, p ?? null, by)); const no = send(sim, { type: 'take_floor', towerId: t.id, floor, by }); run(sim, 1); if (no.length) ok(false, `${by} vers ${floor}`, no.join()); return !no.length; };
  const quiet = (s) => { s.phone.nextIncidentAt = 1e9; for (const u of folk(s)) if (u.faction === 'equipe') u.hp = u.stats.maxHp; };
  const visit = (seed, n = 2) => { const [s, sim] = outing(seed, n); quiet(s); s.player.masked = false; for (const u of s.mission.units) if (u.faction === 'equipe') u.weapon.id = 'poings'; put(pu(s), T.door); for (const u of team(s)) put(u, T.door); run(sim, 5); (s.homes.towers ??= {})[T.id] = { brokenUntil: s.time.now + 1e5 }; go(s, sim, 0, 'porte'); return [s, sim]; };
  const cop = (s, p) => { const c = spawnEnemy(createContext(s, 0), s.mission, 'agent', 'police', p, null, p); put(c, p); return c; };
  const fine = (name, s) => { const bad1 = folk(s).filter((u) => s.mission.units.includes(u) && u.life !== 'mort' && u.life !== 'parti' && u.vehicleId === null && !((u.pos.level ?? 0) >= 10 && F.floorOf(u.pos) !== s.homes.sheet?.floor) && !isWalkable(s, map, Q.toCell(u.pos))); ok(!bad1.length, `${name} : chacun sur une place libre`, bad1.map((u) => `${u.faction} ${u.id} ${JSON.stringify(u.pos)}`).join(' ')); };

  /** Où est chacun : étage, rue ou trajet. La partie rechargée doit donner la même chose que celle qu'on n'a pas quittée. */
  const where = (s) => folk(s).filter((u) => u.faction === 'equipe' || u.faction === 'police').map((u) => { const t = s.homes.trips?.find((x) => x.unit === u); return `${u.id} ${t ? `${t.from ?? 'rue'}>${t.to ?? 'rue'}` : u.pos.level ?? 'rue'}`; }).sort().join(', '), alike = (name, a, b) => ok(where(a) === where(b), `${name} : comme sans rechargement`, where(a) === where(b) ? where(b) : `${where(a)} / ${where(b)}`);

  { const [s, sim] = visit(200); s.homes.towers[T.id].namesRead = true; ok(s.homes.sheet?.floor === 0, 'entré dans le hall'); const b = await trip('dans le hall', s); if (b) { const at = { ...pu(b).pos }, sb = createSim(b); once('hall', s, b); fine('hall', b); run(sb, 20); ok(b.homes.sheet?.floor === 0 && Math.hypot(pu(b).pos.x - at.x, pu(b).pos.z - at.z) < 0.5 && pu(b).pos.level === 10 && b.homes.towers[T.id].namesRead, 'toujours dans le hall, noms lus'); run(sim, 20); alike('hall', s, b); ok(go(b, sb, 3, 'ascenseur') && b.homes.sheet.floor === 3, 'puis il monte'); go(s, sim, 3, 'ascenseur'); run(sb, 400); run(sim, 400); alike('hall puis 3e', s, b); } }

  { // Le gardien lui barre le passage : recharger ne le fait pas oublier.
    const [s, sim] = visit(208), up = { type: 'take_floor', towerId: T.id, floor: 1, by: 'ascenseur' }; s.player.masked = true; const { pos: g, heading: turn } = planOf(s).hall.guard; put(pu(s), { ...g, x: g.x + Math.sin(turn) * 3, z: g.z + Math.cos(turn) * 3 }); for (let i = 0; i < 40 && !(s.homes.towers[T.id].guardUntil > s.time.now); i++) { quiet(s); run(sim, 2); } put(pu(s), planOf(s).lift.at); const no = checkCommand(s, up);
    if (no !== 'en_vue') note(`gardien : ${no ?? 'il laisse passer'}`); else { const b = await trip('refoulé par le gardien', s); if (b) { const sb = createSim(b); once('gardien', s, b); run(sb, 1); ok(checkCommand(b, up) === 'en_vue' && b.mission.units.filter((u) => u.ai?.role === 'concierge').length === 1, 'le gardien barre toujours le passage, et il n\'y en a qu\'un'); run(sim, 1); run(sb, 300); run(sim, 300); alike('gardien, 15 s plus tard', s, b); } } }

  { // L'équipe et la police entre deux étages.
    const [s, sim] = visit(201); go(s, sim, 4, 'ascenseur'); const p = planOf(s), [a, c] = team(s), cx = () => createContext(s, 0); put(a, p.lift.at); put(c, p.ladder.at); const k = [1, 2, 3].map(() => cop(s, p.stairs.at)); go(s, sim, 3, 'escalier');
    for (const u of [a, c]) if (s.mission.units.includes(u)) put(u, planOf(s).lift.at);
    ok(k.every((u) => s.homes.trips?.some((t) => t.unit.id === u.id && t.to === 4)), 'trois policiers restés au 4e'); W.startTrip(cx(), k[0], 3, 'escalier', 'poursuite'); W.startTrip(cx(), k[1], 0, 'ascenseur', 'poursuite'); W.startTrip(cx(), a, null, 'ascenseur', 'equipe'); put(c, planOf(s).ladder.at); W.startTrip(cx(), c, null, 'echelle', 'equipe');
    ok(s.homes.trips.length >= 5 - (s.homes.trips.some((t) => t.unit === a) ? 0 : 1), 'ascenseur, escalier et échelle occupés', s.homes.trips.map((t) => `${t.unit.faction} ${t.from}>${t.to} ${t.by}`).join(', ')); const men = [a.id, c.id];
    const b = await trip('dans l\'ascenseur et sur l\'échelle', s); if (b) { once('trajets', s, b); const sb = createSim(b); for (let i = 0; i < 25; i++) { quiet(b); run(sb, 20); quiet(s); run(sim, 20); } once('trajets, 25 s plus tard', s, b); ok(men.every((id) => folk(b).some((u) => u.id === id)), 'les deux hommes sont arrivés'); alike('trajets', s, b); fine('trajets finis', b); } }

  { // Trajet du personnage lui-même : il n'est jamais entre deux étages, l'échelle le pose dans la cour.
    const [s, sim] = visit(202); go(s, sim, 4, 'ascenseur'); go(s, sim, null, 'echelle'); const b = await trip('au pied de l\'échelle', s); if (b) { const sb = createSim(b); once('échelle', s, b); run(sb, 20); ok(!b.homes.sheet && !pu(b).pos.level && Math.hypot(pu(b).pos.x - T.yard.x, pu(b).pos.z - T.yard.z) < 3, 'dans la cour, au sol'); fine('échelle', b); } }

  { // Un corps et un blessé au 3e : ils y restent quand l'étage puis l'immeuble se ferment.
    const [s, sim] = visit(203); go(s, sim, 3, 'ascenseur'); const p = planOf(s), dead = cop(s, p.stairs.at), hurt = cop(s, p.lift.at); dead.life = 'mort'; dead.hp = 0; hurt.life = 'a_terre'; const spot = { ...dead.pos }, wound = { ...hurt.pos };
    s.npc.bodies.push({ id: s.nextId++, unitId: dead.id, name: 'X', model: 'passant_1', pos: { ...spot }, homeId: null, vehicleId: null, byPlayer: true, diedAt: s.time.now }); const n = s.npc.bodies.length;
    for (const [where, step] of [['au 3e', null], ['du 4e', () => go(s, sim, 4, 'escalier')], ['de la rue', () => { go(s, sim, 0, 'ascenseur'); go(s, sim, null, 'porte'); }]]) { step?.(); const b = await trip(`un corps au 3e, vu ${where}`, s); if (!b) continue; const sb = createSim(b); once(`corps, ${where}`, s, b); run(sb, 20); const d = b.mission.units.find((u) => u.id === dead.id), h = b.mission.units.find((u) => u.id === hurt.id), body = b.npc.bodies.find((x) => x.unitId === dead.id), at = (q, w) => q && q.x === w.x && q.z === w.z && q.level === 13; ok(b.npc.bodies.length === n && at(body.pos, spot) && (!d || at(d.pos, spot)), `corps toujours au 3e, vu ${where}`, JSON.stringify([d?.pos, body.pos])); if (h && h.life === 'a_terre') ok(at(h.pos, wound), `blessé aussi, ${where}`, JSON.stringify(h.pos)); } }

  { // Vol au 4e : crochetage, puis fouille avec la police qui monte.
    const [s, sim] = visit(204); go(s, sim, 4, 'ascenseur'); const home = W.flatsOf(map).find((h) => h.towerId === T.id && h.floor === 4); put(pu(s), home.doorOutside); const no = send(sim, { type: 'enter_home', homeId: home.id, way: 'crochetage' }); const why = no.join();
    if (!s.homes.active) note(`vol d'appartement pas encore jouable : ${why}`); else {
      run(sim, 5); let b = await trip('en plein crochetage au 4e', s); if (b) { const sb = createSim(b), a = b.homes.active; once('crochetage', s, b); run(sb, 5); ok(a.homeId === home.id && b.homes.active?.homeId === home.id && !!(b.homes.active.lock || b.homes.active.task || b.homes.active.enteredBy), 'la serrure est toujours sous sa main'); for (let i = 0; i < 1200 && b.homes.active && !b.homes.active.enteredBy; i++) { const { lock } = b.homes.active; if (lock) { const n = W.needleAt(lock, b.time.now); if (Math.abs(n - lock.center) < lock.width / 2.5) send(sb, { type: 'lock_try' }); } run(sb, 1); } ok(b.homes.active?.enteredBy === 'crochetage', 'elle s\'ouvre après rechargement', b.homes.active?.enteredBy ?? JSON.stringify(b.homes.active)); }
      send(sim, { type: 'stop_task' }); const force = send(sim, { type: 'enter_home', homeId: home.id, way: 'force' }); for (let i = 0; i < 1200 && !s.homes.active?.enteredBy; i++) { quiet(s); run(sim, 1); } if (!ok(!!s.homes.active?.enteredBy, 'entré de force', force.join())) return;
      const plan = interiorOf(map, home.id), u = pu(s); for (const f of plan.furniture.filter((x) => x.loot && x.loot !== 'coffre')) { const r = f.rect; for (let z = r.cz - 1; z <= r.cz + r.d; z++) for (let x = r.cx - 1; x <= r.cx + r.w; x++) { const q = W.fromHome(map, home, { x: x + 0.5, z: z + 0.5 }); if (!s.homes.active.task && W.inHome(map, home, q) && isWalkable(s, map, Q.toCell(q))) { put(u, q); send(sim, { type: 'search_furniture', index: f.index }); } } if (s.homes.active.task) break; }
      ok(s.homes.active.task?.kind === 'fouille', 'fouille en cours'); const cops = [1, 2, 3, 4].map(() => cop(s, planOf(s).stairs.at)); cops.forEach((c, i) => { s.homes.trips = [...(s.homes.trips ?? []), { unit: c, towerId: T.id, from: null, to: i < 2 ? 0 : 4, by: 'escalier', arrivesAt: s.time.now + 12, why: 'poursuite' }]; }); s.mission.units = s.mission.units.filter((x) => !cops.includes(x)); (s.npc.neighbours ??= {})[`${T.id}/3/b`] = 0.6;
      const was = s.homes.active.task.progress, taken = s.homes.active.taken; b = await trip('fouille au 4e, la police monte', s); if (b) { const sb = createSim(b), opened = b.homes.active.searches.filter((x) => x.opened).length; once('fouille', s, b); run(sb, 10); const { active } = b.homes; ok(active?.homeId === home.id && active.taken >= taken && (active.task ? active.task.progress > was : active.searches.filter((x) => x.opened).length > opened), 'la fouille continue'); ok(W.inHome(map, home, pu(b).pos), 'il est toujours dans l\'appartement'); for (let i = 0; i < 20; i++) { quiet(b); run(sb, 20); } const seen = cops.map((c) => folk(b).find((x) => x.id === c.id)); ok(seen.every(Boolean) && new Set(folk(b).map((x) => x.id)).size === folk(b).length, 'les quatre policiers sont arrivés, une fois chacun', seen.map((x) => x?.pos.level ?? 'dehors').join()); } } }

  // L'immeuble n'est plus dans la ville, ou on n'y monte plus.
  for (const [what, change] of [['sans étages', (q) => { for (const b of q.buildings ?? []) delete b.tower; }]]) {
    const [s, sim] = visit(205); go(s, sim, 3, 'ascenseur'); const p = planOf(s), k = cop(s, p.stairs.at), dead = cop(s, p.lift.at); dead.life = 'mort'; s.npc.bodies.push({ id: s.nextId++, unitId: dead.id, name: 'X', model: 'passant_1', pos: { ...dead.pos }, homeId: `${T.id}/3/a`, vehicleId: null, byPlayer: true, diedAt: s.time.now }); go(s, sim, 4, 'escalier'); const [a, c] = team(s); if (s.mission.units.includes(a)) put(a, planOf(s).lift.at); W.startTrip(createContext(s, 0), a, 0, 'ascenseur', 'equipe');
    const flat = W.flatsOf(map).find((h) => h.towerId === T.id); Object.assign(W.marksOf(s, flat.id), { scouted: 1, robberies: 2 }); s.nav.rooms[`${T.id}/3`] = [0, 1]; s.nav.rooms[flat.id] = [0]; s.homes.scoutingId = flat.id; s.nav.target = { type: 'batiment', buildingId: flat.id }; const talk = Object.keys(s.phone.messages)[0] ?? 'essai'; (s.phone.messages[talk] ??= []).push({ id: s.nextId++, at: s.time.now, from: 'lui', text: 'Là.', read: true, compromising: false, attachment: { type: 'lieu', target: { type: 'batiment', buildingId: flat.id } }, repliesUntil: null, incidentId: null, replies: [] }); (s.npc.neighbours ??= {})[flat.id] = 0.4; s.homes.hall = { towerId: T.id, way: 'force', unitId: -1, lock: null, progress: 0.4, duration: 9 }; s.homes.added = { [flat.id]: [{ id: s.nextId++, asset: 'lit', rect: { cx: 1, cz: 1, w: 1, d: 2 }, rot: 0, cover: 'basse' }] };
    { const b = await trip('même ville, tout l\'immeuble en désordre', s); ok(!!b && b.nav.rooms[`${T.id}/3`] && b.nav.rooms[flat.id] && b.homes.scoutingId === flat.id && b.homes.hall && b.homes.trips.length === s.homes.trips.length, 'étages vus, repérage, porte et trajets gardés'); ok(b?.nav.target?.buildingId === flat.id && b.phone.messages[talk].at(-1).attachment?.target.buildingId === flat.id, 'destination et lieu reçu par message : l\'appartement reste visé'); }
    const other = await createServer({ cacheDir: `${tmpdir()}/clan-save-imm2`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), L2 = (x) => other.ssrLoadModule(x); (await L2('/src/data/quartiers/index.ts')).QUARTERS.forEach(change);
    const S2 = await L2('/src/core/sim.ts'), Q2 = await L2('/src/core/query.ts'), W2 = await L2('/src/core/world/index.ts'); Q2.openV4(); Q2.openPhone(); const m2 = W2.getMap(); const r = await (await L2('/src/save/index.ts')).createSaveStore().load('auto'); if (ok(r.status === 'ok' && !m2.towers.some((x) => !x.venue && !x.house), `immeuble ${what} : la partie s'ouvre`, r.error)) {
      const b = r.file.state; once(`immeuble ${what}`, s, b); const sb = S2.createSim(b), all = b.mission.units.filter((u) => u.life !== 'parti'); ok(all.every((u) => !u.pos.level) && b.npc.bodies.every((x) => !x.pos.level && x.homeId === null), 'tout le monde est à la rue, corps compris'); const wrong = all.filter((u) => u.life !== 'mort' && u.vehicleId === null && !W2.isWalkable(b, m2, Q2.toCell(u.pos))); ok(!wrong.length && Math.hypot(pu(b).pos.x - T.door.x, pu(b).pos.z - T.door.z) < 40, 'sur des places libres, tout près', all.map((u) => `${u.pos.x.toFixed(0)},${u.pos.z.toFixed(0)}`).join(' '));
      const h = b.homes; ok(!h.sheet && !h.trips && !h.hall && !h.towers && h.scoutingId === null && !h.list[flat.id] && !b.npc.neighbours && !b.nav.rooms[flat.id] && !b.nav.rooms[`${T.id}/3`], 'plus rien de l\'immeuble'); ok(b.nav.target === null && b.phone.messages[talk].length === s.phone.messages[talk].length && b.phone.messages[talk].at(-1).attachment === null, 'destination retirée, message gardé sans son lieu'); ok(JSON.stringify(h.added) === JSON.stringify(s.homes.added), 'ce qu\'il avait posé reste écrit'); for (let i = 0; i < 15; i++) { pu(b).hp = 100; for (let k2 = 0; k2 < 20; k2++) sb.update(TICK_DT + 1e-9); } ok(true, '15 s de plus sans erreur', b.player.status.kind); }
    await other.close(); }

  { // Un immeuble qui recule un jour : ceux entre deux étages avancent avec lui.
    const { applyShifts } = await L('/src/save/shifts.ts'), [s, sim] = visit(207); go(s, sim, 3, 'ascenseur'); const k = cop(s, planOf(s).stairs.at); go(s, sim, 4, 'escalier'); const t = s.homes.trips.find((x) => x.unit === k); t.unit.pos = { ...T.center, level: 13 }; const body = { id: s.nextId++, unitId: null, name: 'X', model: 'passant_1', pos: { ...T.center, level: 12 }, homeId: null, vehicleId: null, byPlayer: true, diedAt: 0 }; s.npc.bodies.push(body); s.homes.added = { [`${T.id}/1/b`]: [{ id: s.nextId++, asset: 'lit', rect: { cx: T.rect.cx + 3, cz: T.rect.cz + 3, w: 1, d: 2 }, rot: 0, cover: 'basse' }] };
    applyShifts(s, map, { [T.id]: [1, 2] }); const by = (p, q) => Math.abs(p.x - q.x + 1) < 1e-9 && Math.abs(p.z - q.z + 2) < 1e-9; ok(by(t.unit.pos, T.center) && t.unit.pos.level === 13 && by(body.pos, T.center) && s.homes.added[`${T.id}/1/b`][0].rect.cx === T.rect.cx + 2, 'immeuble reculé : gens en trajet, corps et meubles suivent, à leur étage'); }

  { // Les 15 immeubles visités et volés, tout noté.
    const [s, sim] = visit(206); mem.clear(); await createSaveStore().save('auto', s); const base = mem.get('clan.sauvegarde.auto').length, flats = W.flatsOf(map), now = s.time.now, npc = await L('/src/core/npc/index.ts'), every = npc.everyone(s);
    for (const h of flats) { Object.assign(W.marksOf(s, h.id), { scouted: 1, restUntil: now + 12345.678912, robberies: 3, protection: 3, porte: 'forcee', porteA: now + 1.234567, volA: now + 1.234567 }); s.nav.rooms[h.id] = [0, 1, 2, 3, 4, 5]; (s.npc.neighbours ??= {})[h.id] = 0.123456789; s.crime.memo[`entree_${h.id}`] = 'force'; }
    for (const t of map.towers) { (s.homes.towers ??= {})[t.id] = { openUntil: now + 8.123456, brokenUntil: now + 1200.123456, namesRead: true, guardUntil: now + 600.123456 }; for (let f = 0; f <= t.floors; f++) s.nav.rooms[`${t.id}/${f}`] = [0, 1, 2, 3, 4]; }
    const plain1 = JSON.stringify(s).length; mem.clear(); await createSaveStore().save('auto', s); const marks = mem.get('clan.sauvegarde.auto').length - base, men = every.filter((id) => flats.some((h) => id.startsWith(`${h.id}:`)));
    for (const h of flats) for (let i = 0; i < 3; i++) s.people.list[`${h.id}:${i}`] = { memories: Array.from({ length: 8 }, (_, k) => ({ kind: 'violence', at: now + k * 13.37219, weight: 0.7318294 / (k + 1), aboutPlayer: true, personId: null, caseId: 1000 + k, hops: k % 4 })), opinion: -34.2, attitude: 'normal', fear: 0.123 };
    const b = await trip(`${map.towers.length} immeubles, ${flats.length} appartements visités et volés`, s), all = mem.get('clan.sauvegarde.auto').length - base; ok(marks < 40e3 && all < 250e3 && map.towers.filter((x) => !x.venue && !x.house).length === 15 && !!b, 'poids des 15 immeubles', `partie ${(base / 1e3).toFixed(0)} Ko, immeubles ${(marks / 1e3).toFixed(1)} Ko, avec 3 habitants pleins de souvenirs par logement ${(all / 1e3).toFixed(1)} Ko ; ${men.length} habitants déjà recensés`); void plain1; void sim; }
});
await part('lieux de tous les jours', async () => {
  openV4(); openPhone(); const map = getMap(), V = await L('/src/core/world/venue/index.ts'), P = await L('/src/core/property/index.ts'), DL = await L('/src/core/property/dealers.ts'), SH = await L('/src/core/world/sheet.ts'), FL = await L('/src/core/traffic/flow.ts'), FI = await L('/src/core/economy/finance.ts'), { VENUES } = await L('/src/data/index.ts');
  const put = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; }, tower = (id) => map.towers.find((t) => t.id === id), planOf = (s) => SH.sheetOf(s, map)?.plan, team = (s) => s.mission.units.filter((u) => u.faction === 'equipe');
  /** L'horloge avance sans jouer, jusqu'à ce que le lieu soit ouvert ou fermé. */
  const wait = (s, id, open) => { for (let i = 0; i < 4000 && W.isVenueOpen(s, id) !== open; i++) s.time.now += 5; };
  const visit = (seed, id, open = true, n = 1) => { const [s, sim] = outing(seed, n); s.phone.nextIncidentAt = 1e9; s.resources.money = 9e5; for (const u of team(s)) u.weapon.id = 'poings'; wait(s, id, !open); wait(s, id, open); s.time.now += 60; return [s, sim]; };
  const enter = (s, sim, id) => { for (const u of team(s)) put(u, tower(id).door); const no = send(sim, { type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); run(sim, 20); return ok(!no.length && s.homes.sheet?.towerId === id, `entré : ${VENUES[id].name}`, no.join()); };
  const once = (name, a, b) => { const ids = (x) => x.mission.units.filter((u) => u.life !== 'parti').map((u) => u.id).sort((i, j) => i - j).join(); ok(ids(a) === ids(b), `${name} : tout le monde, une fois`, `${b.mission.units.length} gens`); const f = flaws(b, map); ok(!f.length, `${name} : chacun à sa place`, f.slice(0, 3).join(' | ')); };
  const LILAS = 'zone_auto_lilas', HOTEL = 'corniche_bloc_hotel_1', SHOP = 'zone_bloc_commerce_1', MALL = 'terrasses_grande_galerie', PORT = 'fonderies_capitainerie', dealer = 'auto_lilas';
  /** Chez le vendeur des Lilas, son stock connu. */
  const yard = (seed, open = true) => { const [s, sim] = visit(seed, LILAS, open), at = map.venues.find((v) => v.id === LILAS).outside[0].pos; put(pu(s), at); run(sim, 40); put(pu(s), at); return [s, sim]; };
  const tryCar = (seed) => { const [s, sim] = yard(seed), no = send(sim, { type: 'test_drive', dealerId: dealer, index: 0 }); ok(!no.length && !!s.estate.testDrive, 'essai commencé', no.join()); return [s, sim]; };
  const carOf = (s) => s.traffic.vehicles.find((v) => v.id === s.estate.testDrive?.vehicleId);

  for (const end of ['rendue', 'gardée', 'vendeur descendu']) { // Un essai de voiture en route.
    const [s, sim] = tryCar(300); if (!s.estate.testDrive) return; send(sim, { type: 'drive', vehicleId: carOf(s).id, input: { throttle: 0.5, steer: 0, brake: false } }); run(sim, 40); send(sim, { type: 'drive', vehicleId: carOf(s).id, input: { throttle: 0, steer: 0, brake: true } }); run(sim, 30);
    const shown = P.displayCars(s, map).length, b = await trip(`essai de voiture, puis ${end}`, s); if (!b) continue; once('essai', s, b); const sb = createSim(b), test = b.estate.testDrive, car = carOf(b); run(sb, 20);
    ok(b.estate.testDrive?.until === s.estate.testDrive.until && car?.seats[0] === pu(b).id && car.seats.includes(test.sellerId) && P.displayCars(b, map).length === shown, 'il conduit toujours, le vendeur à côté, l\'heure de fin inchangée', `${shown} voitures exposées, ${(test.until - b.time.now).toFixed(0)} s`);
    const ev = []; const stock = b.estate.dealers[dealer].forSale.length;
    if (end === 'rendue') { car.pos = { ...test.back }; car.prevPos = { ...test.back }; car.speed = 0; for (const u of b.mission.units) if (u.vehicleId === car.id) u.pos = { ...test.back }; b.resources.money = 9e5; sb.dispatch({ type: 'test_drive', dealerId: dealer, index: 0 }); ev.push(...run(sb, 40)); }
    else if (end === 'gardée') { b.time.now = test.until + 1e3; ev.push(...run(sb, 20)); } else { b.mission.units.find((u) => u.id === test.sellerId).memo.menace = 'coup'; send(sb, { type: 'player_intent', intent: b.player.intent }); const u = b.mission.units.find((x) => x.id === test.sellerId); u.order = { type: 'descendre' }; ev.push(...run(sb, 100)); }
    const change = ev.find((e) => e.type === 'test_drive_changed')?.change; ok(change === (end === 'rendue' ? 'rendue' : 'volee') && !b.estate.testDrive && b.estate.dealers[dealer].forSale.length === stock - (end === 'rendue' ? 0 : 1), `essai ${end} après rechargement`, `${change} ${ev.filter((e) => e.type === 'command_rejected').map((e) => e.reason)}`);
  }
  { // Achetée : ses papiers, et sa place chez le vendeur. Puis une exposée volée la nuit.
    const [s, sim] = yard(301); s.unlocks.push('garage_planque', 'concessionnaire'); s.garage = []; const no = send(sim, { type: 'buy_car', index: 1, place: 'planque', dealerId: dealer }); const mine = s.garage.at(-1); ok(!no.length && !!s.estate.papers?.[mine?.id], 'voiture achetée, avec ses papiers', no.join()); const gone = JSON.stringify(P.displayCars(s, map));
    const b = await trip('voiture achetée', s); if (b && mine) { createSim(b); ok(JSON.stringify(P.displayCars(b, map)) === gone && JSON.stringify(P.resaleOf(b, mine, 5000)) === JSON.stringify(P.resaleOf(s, mine, 5000)) && b.estate.dealers[dealer].forSale.every((o) => Number.isInteger(o.place)), 'même revente, les autres voitures n\'ont pas bougé', `${b.estate.dealers[dealer].forSale.map((o) => o.place)}`); }
    wait(s, LILAS, false); s.time.now += 90; const spot = DL.displayPlaces(s, map, dealer)[DL.placeOf(s, dealer, 0)].pos; put(pu(s), spot); const bad1 = send(sim, { type: 'take_display_car', dealerId: dealer, index: 0 }); run(sim, 10);
    if (ok(!bad1.length, 'voiture exposée volée la nuit', bad1.join())) { const c = await trip('au volant d\'une voiture exposée', s); if (c) { const sc = createSim(c); once('voiture exposée', s, c); run(sc, 20); const car = c.traffic.vehicles.find((v) => v.id === pu(c).vehicleId); ok(car?.stolen && car.wanted && c.estate.dealers[dealer].theftAt === s.estate.dealers[dealer].theftAt && JSON.stringify(P.displayCars(c, map)) === JSON.stringify(P.displayCars(s, map)), 'toujours volée et recherchée, le vendeur se méfie encore'); } }
  }
  { // La chambre d'hôtel louée.
    const [s, sim] = visit(302, HOTEL), key = `${HOTEL}/${tower(HOTEL)?.doors?.[0]}`; if (enter(s, sim, HOTEL)) {
      const desk = planOf(s).venue.counters.find((c) => c.use === 'chambre'); put(pu(s), desk.pos); for (let i = 0; i < 10; i++) { run(sim, 20); put(pu(s), desk.pos); if (!send(sim, { type: 'use_venue', venueId: HOTEL, counterId: desk.id }).length) break; } ok(s.player.keys.includes(key) && s.homes.venues?.[HOTEL]?.room?.homeId === key, 'chambre louée', key);
      const floor = Number(key.split('/')[1]), home = W.homeById(map, key); for (const u of team(s)) put(u, planOf(s).lift.at); send(sim, { type: 'take_floor', towerId: HOTEL, floor, by: 'ascenseur' }); run(sim, 10); const bed = W.fromHome(map, home, Q.cellCenter({ cx: home.door.cx, cz: home.door.cz })), { freeSpot } = await L('/src/core/world/geometry.ts'); put(pu(s), freeSpot(s, map, W.fromHome(map, home, Q.rectCenter(home.interior)), bed)); pu(s).stress = 60; run(sim, 25);
      const b = await trip('dans la chambre louée', s); if (b) { const sb = createSim(b); once('chambre', s, b); pu(b).stress = 40; run(sb, 25); ok(W.inHome(map, home, pu(b).pos) && pu(b).stress === 0 && b.player.keys.includes(key), 'toujours dans sa chambre, sa clé en poche, sans stress'); b.time.now = b.homes.venues[HOTEL].room.until + 5; const c = await trip('midi passé, encore dedans', b);
        if (c) { const sc = createSim(c); run(sc, 25); ok(c.player.keys.includes(key), 'pas enfermé'); put(pu(c), home.doorOutside); run(sc, 25); ok(!c.player.keys.includes(key) && !c.homes.venues?.[HOTEL]?.room, 'sorti : la chambre est rendue, une seule fois'); } } }
  }
  { // Dedans à la fermeture : juste avant, puis juste après.
    const [s, sim] = visit(303, SHOP); if (enter(s, sim, SHOP)) {
      const inside1 = pu(s).pos; wait(s, SHOP, false); s.time.now -= 15; put(pu(s), inside1); run(sim, 5); const b = await trip('dans le supermarché, juste avant la fermeture', s); if (b) { const sb = createSim(b); once('avant la fermeture', s, b); const ev = run(sb, 1200); ok(ev.filter((e) => e.type === 'venue_changed' && e.venueId === SHOP && e.change === 'ferme').length === 1, 'la fermeture s\'annonce une fois'); if (pu(b)) pu(b).hp = 100;
        const c = await trip('dans le supermarché fermé', b); if (c) { const sc = createSim(c), quiet = run(sc, 40); once('après la fermeture', b, c); ok(!quiet.some((e) => e.type === 'venue_changed' && e.venueId === SHOP) && c.homes.active?.homeId === b.homes.active?.homeId && c.homes.active?.alarm === b.homes.active?.alarm, 'pas annoncée deux fois, même alarme', c.homes.active?.alarm); put(pu(c), planOf(c).exit.at); const no = send(sc, { type: 'take_floor', towerId: SHOP, floor: null, by: 'porte' }); run(sc, 20); ok(!no.length && !c.homes.sheet && pu(c).pos.level === undefined, 'il sort toujours', no.join()); } } }
  }
  { // Galerie, la nuit : une boutique au rideau forcé.
    const [s, sim] = visit(304, MALL, false, 0); (s.homes.towers ??= {})[MALL] = { brokenUntil: s.time.now + 1e5 }; if (enter(s, sim, MALL)) {
      const shops = planOf(s).venue.shops.filter((x) => x.shutter.length), shop = shops.find((x) => x.id === 'bijoux'), free = (st, x) => x.shutter.every((c) => isWalkable(st, map, Q.toCell(W.fromHome(map, x.home, Q.cellCenter(c))))), curtains = (st) => shops.map((x) => `${x.id} ${free(st, x) ? 'levé' : 'baissé'}`).join(', '); s.player.supplies.push('pied_de_biche', 'crochets'); put(pu(s), shop.home.doorOutside); const no = send(sim, { type: 'enter_home', homeId: shop.home.id, way: 'force' });
      run(sim, 20); let b = await trip('en train de forcer un rideau', s); if (b) { const sb = createSim(b); once('rideau', s, b); run(sb, 5); ok(b.homes.active?.homeId === shop.home.id && curtains(b) === curtains(s), 'toujours en train de le forcer', no.join()); for (let i = 0; i < 1500 && b.homes.active?.enteredBy == null; i++) { pu(b).hp = 100; run(sb, 1); } ok(b.homes.active?.enteredBy === 'force', 'il finit par céder'); }
      for (let i = 0; i < 1500 && s.homes.active?.enteredBy == null; i++) { pu(s).hp = 100; run(sim, 1); } const { freeSpot } = await L('/src/core/world/geometry.ts'), mid = W.fromHome(map, shop.home, Q.rectCenter(shop.home.interior)); put(pu(s), freeSpot(s, map, mid, mid)); run(sim, 5);
      b = await trip('dans la boutique au rideau forcé', s); if (b) { const sb = createSim(b), was = curtains(s); once('boutique forcée', s, b); ok(curtains(b) === was && free(b, shop) && shops.some((x) => !free(b, x)), 'le sien levé, les autres baissés', was); run(sb, 10); ok(b.homes.active?.homeId === shop.home.id && b.homes.active.alarm === s.homes.active.alarm && b.homes.active.policeAt === s.homes.active.policeAt, 'même alarme, même heure de police', b.homes.active?.alarm);
        const f = interiorOf(map, shop.home.id).furniture.find((x) => x.loot && x.loot !== 'coffre'), by = W.fromHome(map, shop.home, Q.rectCenter(f.rect)); put(pu(b), freeSpot(b, map, by, by)); const no2 = send(sb, { type: 'search_furniture', index: f.index }), ev = []; for (let i = 0; i < 12; i++) { if (pu(b)) pu(b).hp = 100; ev.push(...run(sb, 20)); } ok(ev.some((e) => e.type === 'furniture_opened'), 'il fouille après rechargement', no2.join()); } }
  }
  { // Le camion du port : en chemin, en manœuvre, sur le quai.
    const [s, sim] = visit(305, PORT, true, 0), gate = Q.frontPoint(map.buildings.find((b) => b.id === PORT), 3), stand = nearestOpen(map, gate), seen = new Set(), truck = (st) => st.traffic.vehicles.find((v) => v.memo.port !== undefined && v.role === 'contrat'); put(pu(s), stand);
    for (let i = 0; i < 900 && seen.size < 4; i++) { put(pu(s), stand); pu(s).hp = 100; run(sim, 10); wait(s, PORT, true); const v = truck(s), stage = v?.memo.port; if (!stage || seen.has(stage) || (stage === 'vient' && !v.lane) || (stage === 'entre' && v.memo.manoeuvre === undefined)) continue; seen.add(stage);
      const b = await trip(`camion du port, « ${stage} »`, s); if (!b) continue; const v0 = truck(b), at = { ...v0.pos }, gone = b.traffic.vehicles.filter((o) => o.memo.port !== undefined).length, sb = createSim(b); ok(v0.pos.x === at.x && v0.pos.z === at.z && v0.memo.port === stage && b.traffic.memo.barriere === s.traffic.memo.barriere, 'à la même place, la barrière aussi', `${at.x.toFixed(0)},${at.z.toFixed(0)}`);
      const after = [stage]; let far = 0; for (let k = 0; k < 160 && after.length < 3; k++) { put(pu(b), stand); pu(b).hp = 100; run(sb, 20); wait(b, PORT, true); const t = b.traffic.vehicles.find((o) => o.id === v0.id), now = t ? t.memo.port ?? 'reparti' : 'parti'; if (t) far = Math.max(far, Math.hypot(t.pos.x - at.x, t.pos.z - at.z)); if (now !== after.at(-1)) after.push(now); if (!t) break; }
      ok(gone === 1 && after.length > 1, 'un seul camion, et il continue', `${after.join(' > ')}, ${far.toFixed(0)} m`); }
    ok(seen.size >= 3, 'les étapes du camion vues', [...seen].join(', '));
  }
  { // Une voiture de police qui double : à sa place au bit près, sans tirage.
    const [s] = outing(306), lane = map.roads.lanes.find((l) => l.junction === null && l.length > 60 && l.opposite != null && l.level !== 1 && l.next.length && (() => { const p = FL.pointAt(l, 30); return Math.hypot(p.x - pu(s).pos.x, p.z - pu(s).pos.z) > 60; })()), h = FL.headingAt(lane, 30), on = FL.pointAt(lane, 30), side = 4.6, half = TC.shapeOf('voiture_police').l / 2;
    s.traffic.vehicles = []; const v = TR.spawnVehicle(createContext(s, 0), { model: 'voiture_police', pos: { x: on.x + Math.cos(h) * side - Math.sin(h) * half, z: on.z - Math.sin(h) * side - Math.cos(h) * half }, heading: h, role: 'police', mode: 'circule', crew: [] });
    if (ok(!!v, 'voiture de police posée')) { v.pos = { x: on.x + Math.cos(h) * side - Math.sin(h) * half, z: on.z - Math.sin(h) * side - Math.cos(h) * half }; v.prevPos = { ...v.pos }; v.heading = v.prevHeading = h; v.lane = { id: lane.id, at: 30 }; v.route = [lane.next[0]]; v.speed = 9; Object.assign(v.memo, { ecart: side, ecartVoulu: side, depasse: 1 }); const b = await trip('en train de doubler', s); if (b) { const was = JSON.stringify([b.traffic.vehicles, b.rng]); createSim(b); ok(was === JSON.stringify([b.traffic.vehicles, b.rng]), 'elle double toujours, rien n\'a bougé, aucun tirage', `voie ${lane.id}, écart ${side} m ${diff(JSON.parse(was), [b.traffic.vehicles, b.rng]).slice(0, 5).join(' | ')}`); } }
  }

  // Bannissements, délais, blanchiment et tout ce qui se note : gardés, et légers.
  const washer = Object.keys(VENUES).find((id) => VENUES[id].launder && map.venues.some((v) => v.id === id));
  const mark = (s) => { const now = s.time.now; for (const v of map.venues) Object.assign(W.venueMarks(s, v.id), v.id !== washer && { bannedUntil: now + 5e3 + 1 / 3, nextAt: Object.fromEntries(['manger', 'danser', 'entrainer', 'soigner'].map((u) => [u, now + 4e3 + 1 / 7])) }); if (washer) s.finance.launder[washer] = { daily: 300, done: 120 }; };
  { const [s, sim] = tryCar(307); mem.clear(); await createSaveStore().save('auto', s); const base = mem.get('clan.sauvegarde.auto').length; mark(s); s.homes.venues[HOTEL].room = { homeId: `${HOTEL}/${tower(HOTEL).doors[0]}`, until: s.time.now + 5e3 }; s.player.keys.push(s.homes.venues[HOTEL].room.homeId); for (const id of ['salon', 'casse']) s.estate.dealers[id] = structuredClone(s.estate.dealers[dealer]); s.estate.papers = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [1000 + i, { paid: 41234, clean: 20000 }]));
    const shop = SH.sheetLayout(tower(MALL), 0).venue.shops[0].home.id; s.nav.target = { type: 'batiment', buildingId: shop, entranceId: null }; s.nav.places.push(MALL); const talk = Object.keys(s.phone.messages)[0] ?? s.phone.contacts[0].id; (s.phone.messages[talk] ??= []).push({ id: s.nextId++, at: s.time.now, from: 'lui', text: { key: 'message/homme/avance', variant: 0, params: {} }, attachment: { type: 'lieu', target: { type: 'batiment', buildingId: SHOP, entranceId: null }, streetId: null }, replies: [], repliesUntil: null, read: false, compromising: false, incidentId: null });
    const b = await trip('banni partout, chambre, blanchiment, essai', s), size = mem.get('clan.sauvegarde.auto').length - base; ok(size < 5000, `${map.venues.length} lieux notés sous 5 Ko`, `${(size / 1e3).toFixed(1)} Ko`);
    if (b) { const sources = (x) => JSON.stringify(FI.launderSources(x).filter((o) => o.daily > 0)), was = sources(s); ok(b.nav.target?.buildingId === shop && b.phone.messages[talk].at(-1).attachment !== null, 'destination vers une boutique, message vers un lieu : gardés'); ok(!!washer && sources(b) === was && was.includes(washer), 'blanchiment dans un lieu gardé', washer); const sb = createSim(b); run(sb, 25); ok(map.venues.every((v) => b.homes.venues[v.id]?.bannedUntil === s.homes.venues[v.id]?.bannedUntil), 'toujours banni partout'); }
    // La ville n'a plus aucun lieu : rien ne reste attaché, rien n'est perdu.
    const other = await createServer({ cacheDir: `${tmpdir()}/clan-save-lieux2`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), L2 = (x) => other.ssrLoadModule(x), data = (await L2('/src/data/index.ts')).VENUES; for (const id of Object.keys(data)) delete data[id];
    const S2 = await L2('/src/core/sim.ts'), Q2 = await L2('/src/core/query.ts'), W2 = await L2('/src/core/world/index.ts'), save2 = await L2('/src/save/index.ts'); Q2.openV4(); Q2.openPhone(); ok(!W2.getMap().venues?.length, 'une ville sans lieux'); const raw = mem.get('clan.sauvegarde.auto');
    const r = await save2.createSaveStore().load('auto'); if (ok(r.status === 'ok', 'lieux disparus : la partie se charge', r.error)) { const c = r.file.state, { testDrive: t } = s.estate; ok(!c.homes.venues && !c.estate.dealers && !c.estate.testDrive && !c.finance.launder[washer] && !c.player.keys.some((k) => k.startsWith(HOTEL)) && c.nav.target === null, 'plus rien d\'un lieu', JSON.stringify([c.homes.venues, Object.keys(c.estate.dealers ?? {}), c.estate.testDrive, c.finance.launder, c.player.keys, c.nav.target]));
      const car = c.traffic.vehicles.find((v) => v.id === t.vehicleId); ok(car?.seats[0] === pu(c)?.id && !car.seats.includes(t.sellerId) && !c.mission.units.some((u) => u.id === t.sellerId) && !car.stolen, 'il garde la voiture, sans le vendeur'); ok(c.resources.money === s.resources.money && c.finance.dirty === s.finance.dirty && JSON.stringify(c.estate.papers) === JSON.stringify(s.estate.papers) && c.garage.length === s.garage.length, 'argent, voitures et papiers intacts');
      ok([...mem.entries()].some(([k, v]) => k.startsWith('clan.avant-ville.auto.') && v === raw), 'partie d\'avant gardée telle quelle'); const sc = S2.createSim(c); for (let i = 0; i < 60; i++) { if (pu(c)) pu(c).hp = 100; run(sc, 20); } ok(!c.crime.cases.some((x) => x.kind === 'vol_voiture'), 'une minute plus tard : aucun vol compté'); }
    { const [s3, sim3] = visit(308, SHOP); if (enter(s3, sim3, SHOP)) { mem.clear(); await createSaveStore().save('auto', s3); const r3 = await save2.createSaveStore().load('auto'); if (ok(r3.status === 'ok', 'dans un lieu disparu : la partie se charge', r3.error)) { const c = r3.file.state, sc = S2.createSim(c), out = !c.homes.sheet && !c.homes.active && c.mission.units.every((u) => u.life === 'parti' || u.pos.level === undefined) && team(c).length === team(s3).length; run(sc, 200); ok(out, 'dans un lieu disparu : dehors, avec ses hommes', JSON.stringify(pu(c)?.pos)); } } }
    await other.close(); }
});
await part('ville de la vague 4', async () => {
  openV4(); openPhone(); const map = getMap(), names = readdirSync(SAVES).filter((x) => x.startsWith('v7-vague4-')).sort(); ok(names.length === 5, 'cinq parties de la vague 4', names.length);
  for (const f of names) {
    const raw = readFileSync(`${SAVES}/${f}`, 'utf8'), old = fromCompact(JSON.parse(raw).state); mem.clear(); mem.set('clan.sauvegarde.auto', raw); const r = await createSaveStore().load('auto'); if (!ok(r.status === 'ok', `${f} se charge`, r.error)) continue; const s = r.file.state;
    const d = lost(diff(old, s)).filter((x) => !x.includes(': undefined ->') && !/\.input\./.test(x)); ok(!d.length, `${f} rien de perdu, bloc par bloc`, d.slice(0, 5).join(' | ')); ok(s.nav.target?.buildingId === old.nav.target.buildingId && s.nav.places.length === old.nav.places.length, `${f} destination et adresses gardées`);
    const sim = createSim(s), wrong = flaws(s, map), a = old.mission?.units.find((u) => u.manId === -1), u = pu(s); ok(!wrong.length, `${f} chacun à sa place`, wrong.slice(0, 4).join(' | ') || (u ? `${a.pos.x.toFixed(0)},${a.pos.z.toFixed(0)} -> ${u.pos.x.toFixed(1)},${u.pos.z.toFixed(1)}` : ''));
    ok(s.garage.length === old.garage.length && s.npc.bodies.length === old.npc.bodies.length && s.crime.cases.length === old.crime.cases.length && (s.mission?.units.length ?? 0) === (old.mission?.units.length ?? 0) && s.traffic.vehicles.length === old.traffic.vehicles.length && s.men.length === old.men.length, `${f} hommes, voitures, corps et dossiers tous là`, `${s.garage.length} au garage, ${s.traffic.vehicles.length} dehors`);
    if (f.includes('cambriolage')) ok(s.homes.active?.homeId === old.homes.active.homeId && s.homes.active.enteredBy === old.homes.active.enteredBy, 'toujours dans la maison');
    if (u) { const far = moves(s, sim); ok(typeof far === 'string' || far > 2, `${f} il n'est pas coincé`, typeof far === 'string' ? far : `${far.toFixed(1)} m`); }
    for (let i = 0; i < 30; i++) { if (pu(s)) pu(s).hp = 100; run(sim, 20); } await trip(`${f} 30 s plus tard`, s);
  }
});
// --- La vie (vague 6) --------------------------------------------------------------------------------------------------
const FRONTS = ['terrasses_prise_stade', 'terrasses_prise_genets', 'terrasses_prise_cytises'];
await part('vie : guerre entre voisins', async () => {
  openV4(); const map = getMap(), { DISTRICTS, CITY } = await L('/src/data/index.ts'), C = await L('/src/core/city/clash.ts'), { days } = await L('/src/core/city/clock.ts'), CC = await L('/src/core/city/common.ts'), { ENEMIES } = await L('/src/data/index.ts');
  const gangs = map.districts.filter((d) => d.gang); if (!gangs.every((d) => DISTRICTS[d.id].neighbors?.length)) return ok(false, 'chaque quartier à gang a ses voisins', gangs.filter((d) => !DISTRICTS[d.id].neighbors?.length).map((d) => d.id).join());
  const s = createNewGame(600), district = (id) => map.streets[id].districtId, mid = (id) => Q.rectCenter(map.streets[id].captureZone), base = Q.rectCenter(map.hideout.entrance), tick = () => { const ctx = createContext(s, 0); C.stepClash(ctx); return ctx.events; };
  // Les chefs sont tombés, pour que toutes les rues comptent, puis 600 guerres tirées de loin.
  for (const d of map.districts) s.districts[d.id].bossBeaten = true; const wrong = [], seen = {}; let close = 0, both = 0;
  for (let i = 0; i < 600; i++) { s.city.clash = null; s.city.nextClashAt = s.time.now; const e = tick().find((x) => x.type === 'clash_started'); if (!e) { wrong.push('pas de guerre'); break; } const home = district(e.streetId), around = [home, ...DISTRICTS[home].neighbors]; seen[home] = (seen[home] ?? 0) + 1;
    if (e.attacker === e.defender || !map.streetIds.some((id) => s.streets[id].owner === 'gang' && s.streets[id].gang === e.attacker && around.includes(district(id)))) wrong.push(`${e.attacker} à ${e.streetId}`); both++; if (Math.hypot(mid(e.streetId).x - base.x, mid(e.streetId).z - base.z) <= 400) close++; }
  ok(!wrong.length, 'l\'attaquant tient toujours une rue voisine', wrong.slice(0, 3).join(' | ') || JSON.stringify(seen)); ok(both === 600, 'une guerre à chaque tirage', `${close} près de la planque`);
  { // La planque déplacée là où deux rues ou plus sont proches et autant lointaines : la part se compte.
    const near = (p) => map.streetIds.filter((id) => Math.hypot(mid(id).x - p.x, mid(id).z - p.z) <= 400).length, spots = []; for (let x = map.x0 + 20; x < map.x0 + map.width; x += 40) for (let z = map.z0 + 20; z < map.z0 + map.depth; z += 40) spots.push({ x, z }); const p = spots.sort((a, b) => Math.abs(near(a) - 3) - Math.abs(near(b) - 3))[0], far = { ...map, hideout: { ...map.hideout, entrance: { cx: p.x, cz: p.z, w: 0, d: 0 } } }; let n = 0;
    for (let i = 0; i < 800; i++) { s.city.clash = null; s.city.nextClashAt = s.time.now; const ctx = { ...createContext(s, 0), map: far }; C.stepClash(ctx); const at = mid(s.city.clash.streetId); if (Math.hypot(at.x - p.x, at.z - p.z) <= 400) n++; } const few = near(p), hope = 0.75 + (0.25 * few) / map.streetIds.length; s.city.clash = null;
    ok(few > 0 && few < map.streetIds.length && Math.abs(n / 800 - hope) < 0.06, 'trois fois sur quatre près d\'une base, sinon toute la ville', `${n} sur 800, ${few} rues proches sur ${map.streetIds.length}`); }
  { // Plus qu'un gang par voisinage : rien ce jour-là, et rien ne casse.
    const only = map.streetIds[0], was = structuredClone(s.streets); for (const id of map.streetIds) if (id !== only) s.streets[id].owner = 'joueur'; s.city.clash = null; s.city.nextClashAt = s.time.now; const ev = tick(); ok(!ev.length && s.city.clash === null && Math.abs(s.city.nextClashAt - s.time.now - days(1)) < 1, 'aucun voisin : pas de guerre ce jour-là', `dans ${((s.city.nextClashAt - s.time.now) / days(1)).toFixed(2)} jour`); s.streets = was; }
  const squad = map.streetIds.map((id) => CC.gangSquad(createContext(s, 0), s.streets[id].gang, 4, id)); ok(squad.every((l) => l.length === 4 && l.every((e) => !ENEMIES[e].boss)), 'des hommes simples, jamais le chef', `${CITY.clash.unitsPerSide} par camp`);
  const b = await trip('guerre annoncée', s); if (b) ok(JSON.stringify(b.city.clash) === JSON.stringify(s.city.clash), 'elle attend au rechargement');
});
/** Ce que la première tranche ajoute à une partie, d'où qu'elle vienne. */
async function terraces(name, s, received) {
  const map = getMap(), { HOMES } = await L('/src/data/index.ts'), npc = await L('/src/core/npc/index.ts'), miss = FRONTS.filter((id) => !s.streets[id] || !map.streetIds.includes(id));
  ok(!miss.length && FRONTS.every((id) => s.streets[id]?.owner === 'gang' && s.streets[id].gang === 'ferrailleurs') && s.districts.terrasses && s.districts.terrasses.bossBeaten === false, `${name} les 3 rues des Terrasses et leur gang`, miss.join()); const shops = map.shops.filter((x) => FRONTS.includes(x.streetId)); ok(shops.length === 2 && shops.every((x) => s.shops[x.id]), `${name} les 2 commerces`, shops.map((x) => x.id).join());
  const houses = HOMES.houses.map((h) => `${h.id}/0/maison`); ok(houses.length >= 6 && houses.every((id) => W.homeById(map, id) && npc.residentsOf(id).length > 0), `${name} les maisons des Lilas, habitées`, houses.length); const cabs = s.phone.contacts.filter((c) => c.ref?.tradeId === 'taxi' || c.kind === 'taxi'); ok(cabs.length === 1 && cabs[0].hasNumber && !cabs[0].gone, `${name} le taxi est dans le répertoire`, cabs.length);
  const open = FRONTS.filter((id) => s.unlocks.includes(id)); ok(received ? open.length > 0 : !open.length, `${name} Terrasses ${received ? 'ouvertes, sa première rue était prise' : 'encore fermées'}`, open.join());
}
await part('vie : parties de la vague 5', async () => {
  openV4(); openPhone(); const map = getMap(), names = readdirSync(SAVES).filter((x) => x.startsWith('v7-vague5-')).sort(); ok(names.length === 5, 'cinq parties de la vague 5', names.length);
  for (const f of names) {
    const raw = readFileSync(`${SAVES}/${f}`, 'utf8'), old = fromCompact(JSON.parse(raw).state); mem.clear(); mem.set('clan.sauvegarde.auto', raw); const r = await createSaveStore().load('auto'); if (!ok(r.status === 'ok', `${f} se charge`, r.error)) continue; const s = r.file.state;
    const received = old.milestones.premiere_rue.status === 'recu', d = lost(diff(old, s)).filter((x) => !x.includes(': undefined ->') && !/\.input\./.test(x)); ok(!d.length, `${f} rien de perdu, bloc par bloc`, d.slice(0, 5).join(' | '));
    const sim = createSim(s), wrong = flaws(s, map); ok(!wrong.length, `${f} chacun à sa place`, wrong.slice(0, 4).join(' | ')); ok((s.mission?.units.length ?? 0) === (old.mission?.units.length ?? 0) && s.traffic.vehicles.length === old.traffic.vehicles.length && s.garage.length === old.garage.length && s.homes.sheet?.towerId === old.homes.sheet?.towerId && JSON.stringify(s.city.clash) === JSON.stringify(old.city.clash), `${f} hommes, voitures, lieu et guerre en cours tous là`, `${s.mission?.units.length ?? 0} gens, ${s.traffic.vehicles.length} dehors, ${s.garage.length} au garage`);
    if (pu(s)) { const far = moves(s, sim); ok(typeof far === 'string' || far > 2, `${f} il n'est pas coincé`, typeof far === 'string' ? far : `${far.toFixed(1)} m`); } for (let i = 0; i < 30; i++) { if (pu(s)) pu(s).hp = 100; run(sim, 20); }
    await terraces(f, s, received); if (old.milestones.premiere_rue.status === 'atteint') { const c = createNewGame(1); Object.assign(c, structuredClone(toSaved(s)), { phase: 'planque', mission: null }); const no = send(createSim(c), { type: 'claim_milestone', milestoneId: 'premiere_rue' }); ok(!no.length && FRONTS.some((id) => c.unlocks.includes(id)), `${f} récompense prise après la mise à jour : elle ouvre les Terrasses`, no.join()); }
    await trip(`${f} 30 s plus tard`, s);
  }
});
/** Étapes 2 et 3 de la vague 6 : receleurs neufs, 900 habitants, biens 36 à 40, maisons des quartiers, dernière voiture quittée. */
await part('suite de la vague 6', async () => {
  openV4(); openPhone(); const map = getMap(), { HOMES } = await L('/src/data/index.ts'), npc = await L('/src/core/npc/index.ts'), { personOf } = npc, W2 = await L('/src/core/world/index.ts');
  const first = new Set(map.buildings.filter((b) => b.origin).map((b) => b.id)), shopOf = (x) => buildingAt(map, x.pos, 3), fences = map.services.filter((x) => x.kind === 'receleur' && !first.has(shopOf(x))), has = (s, x) => s.phone.contacts.some((c) => c.id === `service:${x.id}`);
  ok(fences.length === 3 && map.services.filter((x) => x.kind === 'receleur').length === 6, 'trois receleurs neufs, six en tout', fences.map((x) => x.id).join());
  const goods = ['bien_36', 'bien_37', 'bien_38', 'bien_39', 'bien_40'], houses = HOMES.houses.map((h) => `${h.id}/0/maison`), all = new Set(npc.everyone(createNewGame(1))); ok(all.size >= 880 && all.size <= 920, 'environ 900 habitants', all.size); ok(houses.length === 43 && new Set(houses).size === 43 && houses.every((id) => W2.homeById(map, id) && npc.residentsOf(id).length > 0), '43 maisons de quartier, les 6 premières et les 37 neuves, habitées', houses.length);
  // Toutes les anciennes parties : rien d'inconnu au répertoire, rien de perdu, et ce que l'étape ajoute.
  for (const f of readdirSync(SAVES).filter((x) => /^v\d-.*\.json$/.test(x)).sort()) {
    const raw = readFileSync(`${SAVES}/${f}`, 'utf8'), file = JSON.parse(raw), old = file.version >= 7 ? fromCompact(file.state) : file.state; mem.clear(); mem.set('clan.sauvegarde.auto', raw); const r = await createSaveStore().load('auto'); if (!ok(r.status === 'ok', `${f} se charge`, r.error)) continue; const s = r.file.state, wrong = [];
    for (const c of old.phone?.contacts ?? []) if (!s.phone.contacts.some((x) => x.id === c.id)) wrong.push(`contact perdu ${c.id}`);
    for (const x of fences) if (has(s, x) && !isPlaceKnown(s, shopOf(x))) wrong.push(`${x.id} connu trop tôt`);
    for (const x of map.services) if (file.version < 6 && isPlaceKnown(s, shopOf(x)) && isServiceUnlocked(s, x) && !has(s, x)) wrong.push(`${x.id} manque`);
    for (const id of Object.keys(old.people?.list ?? {})) if (!s.people.list[id] || !personOf(s, id) && personOf(createNewGame(1), id)) wrong.push(`habitant ${id}`);
    for (const id of goods) if (s.estate.list[id]?.tenure !== 'aucune') wrong.push(`${id} ${s.estate.list[id]?.tenure}`); for (const id of houses) if (!s.homes.list[id]) wrong.push(`${id} sans état`);
    for (const id of Object.keys(old.estate?.list ?? {})) if (s.estate.list[id]?.tenure !== old.estate.list[id].tenure) wrong.push(`${id} a changé de main`);
    const sim = createSim(s); run(sim, 40); for (const x of fences) if (has(s, x) && !isPlaceKnown(s, shopOf(x))) wrong.push(`${x.id} connu trop tôt, 2 s plus tard`); ok(!wrong.length, `${f} : répertoire, habitants, biens et maisons`, wrong.slice(0, 4).join(' | '));
  }
  // Jalons reçus avant que le train, la banque et la vente n'existent : les coups s'ouvrent à la lecture. Toute autre ouverture aussi, et rien pour un jalon pas encore reçu.
  { const { MILESTONES } = await L('/src/data/index.ts'), pairs = [['contrebande', 'train_fret'], ['premier_quartier', 'coffre_banque'], ['trois_quartiers', 'vente_encheres']], every = Object.keys(MILESTONES).flatMap((m) => MILESTONES[m].unlocks.map((u) => [m, u])); ok(pairs.every(([m, u]) => MILESTONES[m].unlocks.includes(u) && map.sites.some((x) => x.id === u)), 'le train, la banque et la vente ont leur jalon et leur lieu');
    const names = readdirSync(SAVES).filter((x) => /^v\d-.*\.json$/.test(x)).sort(), open = async (f, edit) => { const file = JSON.parse(readFileSync(`${SAVES}/${f}`, 'utf8')); edit(file.state); mem.clear(); mem.set('clan.sauvegarde.auto', JSON.stringify(file)); const r = await createSaveStore().load('auto'); return r.status === 'ok' ? r.file.state : null; };
    for (const f of ['v3-ville.json', 'v5-contrat.json', 'v6-reelle-avant-grande-carte.json', 'v7-vague5-planque.json']) { if (!ok(names.includes(f), f)) continue;
      const set = (status, keep) => (st) => { for (const [m, u] of pairs) { st.milestones[m] = { ...(st.milestones[m] ?? {}), status }; st.unlocks = st.unlocks.filter((x) => x !== u); delete st.sites?.[u]; } st.unlocks = st.unlocks.filter(keep); }; const s = await open(f, set('recu', () => true)); if (!ok(!!s, `${f} se charge`)) continue;
      ok(pairs.every(([, u]) => s.unlocks.includes(u) && s.sites[u]?.availableAt === 0) && new Set(s.unlocks).size === s.unlocks.length, `${f} : jalons déjà reçus, les trois coups s'ouvrent une fois`, s.unlocks.filter((u) => pairs.some((p) => p[1] === u)).join()); run(createSim(s), 100); const again = await trip(`${f} avec ses trois coups`, s); if (again) ok(again.unlocks.length === s.unlocks.length, `${f} : relue, rien en double`);
      const t = await open(f, set('en_cours', () => true)); ok(t && pairs.every(([, u]) => !t.unlocks.includes(u)), `${f} : jalons pas reçus, coups fermés`); const got = every.filter(([m]) => s.milestones[m].status === 'recu'), z = await open(f, set('recu', () => false)); ok(z && got.every(([, u]) => z.unlocks.includes(u)), `${f} : aucune ouverture oubliée`, got.filter(([, u]) => !z?.unlocks.includes(u)).map((x) => x[1]).join() || `${got.length} ouvertures`); } }
  // Une fois l'endroit découvert, le numéro vient ; pas sans son palier.
  { const [s, sim] = outing(121, 1); run(sim, 200); ok(!fences.some((x) => has(s, x)), 'partie neuve : aucun receleur neuf'); s.nav.places.push(...fences.map(shopOf)); run(sim, 200); const lock = fences.filter((x) => !isServiceUnlocked(s, x)); ok(fences.every((x) => has(s, x) === !lock.includes(x)) && lock.length === 1, 'découverts : deux numéros, l\'antiquaire attend son palier', s.phone.contacts.filter((c) => c.kind === 'receleur').map((c) => c.id).join());
    s.unlocks.push('galeriste'); run(sim, 200); const b = await trip('receleurs découverts', s); if (b) ok(fences.every((x) => has(b, x)), 'les trois au répertoire, gardés'); }
  // Un bien neuf à lui, un habitant arrivé en dernier qui se souvient.
  { const [s, sim] = outing(122, 1), late = [...all].slice(-3); for (const id of goods) Object.assign(s.estate.list[id], { tenure: 'achete', since: s.time.now }); for (const id of late) npc.tell(createContext(s, 0), { kind: 'aide', personIds: [id], pos: { ...pu(s).pos }, weight: 0.8, aboutPlayer: true, subjectId: null, caseId: null }); run(sim, 20); const names = late.map((id) => personOf(s, id)?.name), b = await trip('biens neufs et derniers habitants', s);
    if (b) { ok(goods.every((id) => b.estate.list[id].tenure === 'achete') && late.every((id, i) => b.people.list[id]?.memories.length && personOf(b, id)?.name === names[i]), 'biens 36 à 40 et mémoire des derniers arrivés gardés', names.join()); run(createSim(b), 400); ok(goods.every((id) => b.estate.list[id].tenure === 'achete'), 'toujours à lui 20 s plus tard'); } }
  // La dernière voiture quittée : ordinaire et vide, donc de celles qui ne s'écrivent pas d'habitude.
  { const [s] = outing(123, 1), spot = pu(s).pos; let v = null; for (let r = 6; r < 40 && !v; r += 2) for (let a = 0; a < 6.3 && !v; a += 0.4) v = TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { x: spot.x + Math.cos(a) * r, z: spot.z + Math.sin(a) * r }, heading: 0, role: 'ambiant', mode: 'gare', crew: [] });
    if (ok(!!v, 'une voiture posée')) { ok(!toSaved(s).traffic.vehicles.some((x) => x.id === v.id), 'voiture ordinaire : pas écrite'); s.traffic.lastCar = { vehicleId: v.id, at: s.time.now }; const at = { ...v.pos }, b = await trip('dernière voiture quittée', s), c = b?.traffic.vehicles.find((x) => x.id === v.id); ok(!!c && b.traffic.lastCar?.vehicleId === v.id && Math.hypot(c.pos.x - at.x, c.pos.z - at.z) < 0.01, 'elle est là, à sa place');
      if (b) { run(createSim(b), 600); note(`30 s plus tard elle est ${b.traffic.vehicles.some((x) => x.id === v.id) ? 'toujours là' : 'partie'}`); }
      s.traffic.lastCar = { vehicleId: 999999, at: 0 }; mem.clear(); await createSaveStore().save('auto', s); const g = await createSaveStore().load('auto'); ok(g.status === 'ok' && g.file.state.traffic.lastCar === null, 'voiture disparue : aucune'); delete s.traffic.lastCar; mem.clear(); await createSaveStore().save('auto', s); const n = await createSaveStore().load('auto'); ok(n.status === 'ok' && !n.file.state.traffic.lastCar, 'partie sans ce champ'); }
  }
  // Quittée pour de vrai par le joueur : dans la rue, dans un parking, sous un pont, dessus, et loin de lui au moment d'enregistrer.
  { const { QUARTERS } = await L('/src/data/index.ts'), DK = await L('/src/core/world/deck.ts'), TC = await L('/src/core/traffic/common.ts'), { isReached } = await L('/src/core/world/settle.ts'), probe = createContext(outing(125, 0)[0], 0), { displayPlaces } = await L('/src/core/property/dealers.ts'), shown = ['auto_lilas', 'casse'].flatMap((id) => displayPlaces(probe.state, map, id));
    // Pas sur une place d'exposition : le vendeur n'y pose ses voitures qu'à l'approche du joueur, la carte vide n'en dit rien.
    const dry = (x, z, h, level) => !shown.some((c) => Math.hypot(c.pos.x - x, c.pos.z - z) < 6) && TC.touch(probe, { x, z, h, level }, TC.driveShape('voiture_a'), []).depth === 0;
    const inside = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i][1] > z) !== (pts[j][1] > z) && x < ((pts[j][0] - pts[i][0]) * (z - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c; return c; }, cases = [];
    for (const t of QUARTERS.flatMap((q) => (q.terrains ?? []).filter((x) => x.kind === 'parking'))) { const xs = t.points.map((p) => p[0]), zs = t.points.map((p) => p[1]); let at = null; for (let z = Math.min(...zs) + 3; z < Math.max(...zs) && !at; z++) for (let x = Math.min(...xs) + 3; x < Math.max(...xs) && !at; x++) for (const h of [0, 0.8, 1.57]) if (!at && inside(t.points, x, z) && isReached(map, { x, z }) && dry(x, z, h)) at = { x, z, h }; if (at) cases.push([`parking ${t.id}`, at]); else note(`${t.id} : aucune place libre`); }
    // Tout le dessous de chaque pont, une place tous les 60 m au moins.
    const under = [], over = []; for (const [k, h] of map.deck) { const x = map.x0 + (k % map.width) + 0.5, z = map.z0 + Math.floor(k / map.width) + 0.5; if (h < DK.CLEAR) continue; const far = (l) => l.every((o) => Math.hypot(o.x - x, o.z - z) > 60); for (const a of [0, 0.8, 1.57, 2.4]) { if (far(under) && isReached(map, { x, z }) && dry(x, z, a, 0)) under.push({ x, z, h: a }); if (far(over) && dry(x, z, a, 2)) over.push({ x, z, h: a, level: 2 }); } }
    ok(cases.length >= 6 && under.length > 0 && over.length > 0, 'des places à essayer', `${cases.length} parkings, ${under.length} sous un pont, ${over.length} dessus`); under.slice(0, 8).forEach((p, i) => cases.push([`sous un pont ${i}`, p])); over.slice(0, 4).forEach((p, i) => cases.push([`sur un pont ${i}`, p])); { const p = pu(outing(125, 0)[0]).pos; for (let r = 5; r < 40 && cases.at(-1)[0] !== 'rue'; r++) for (let a = 0; a < 6.3 && cases.at(-1)[0] !== 'rue'; a += 0.4) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (dry(x, z, 0)) cases.push(['rue', { x, z, h: 0 }]); } }
    for (const [n, p] of cases) for (const away of [false, true]) { const name = `voiture quittée, ${n}${away ? ', joueur loin' : ''}`, [s, sim] = outing(125, 0), u = pu(s), home = { ...u.pos }; let v = null; for (let r = 4; r < 40 && !v; r += 2) for (let a = 0; a < 6.3 && !v; a += 0.4) v = TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r }, heading: 0, role: 'equipe', mode: 'conduit', crew: [u] });
      if (!v) { ok(false, name, 'voiture introuvable'); continue; } for (const o of [v.pos, v.prevPos, u.pos, u.prevPos]) { o.x = p.x; o.z = p.z; if (p.level) o.level = p.level; else delete o.level; } v.heading = v.prevHeading = p.h; u.order = { type: 'descendre' }; for (let i = 0; i < 100 && u.vehicleId !== null; i++) { u.hp = 100; run(sim, 1); }
      if (u.vehicleId !== null) { note(`${name} : il ne peut pas descendre là`); continue; } if (!ok(s.traffic.lastCar?.vehicleId === v.id, `${name} : notée`)) continue; if (away) { u.pos = { ...home }; u.prevPos = { ...home }; u.path = []; u.order = null; } for (let i = 0; i < 40; i++) { u.hp = 100; run(sim, 1); }
      const was = { ...v.pos, h: v.heading }, find = (x) => x.traffic.vehicles.find((o) => o.id === v.id), gap = (c) => (c ? Math.hypot(c.pos.x - was.x, c.pos.z - was.z) + Math.abs(c.heading - was.h) + ((c.pos.level ?? 0) === (was.level ?? 0) ? 0 : 100) : Infinity); muet = true; const b = await trip(name, s); muet = false; if (!b) continue; const sb = createSim(b), read = gap(find(b)), me = pu(b), seen = me && me.vehicleId === null; for (let i = 0; i < 60; i++) { if (pu(b)) pu(b).hp = 100; run(sb, 20); }
      const later = gap(find(b)); ok(read < 0.001 && seen && b.traffic.lastCar?.vehicleId === v.id, `${name} : à sa place à la reprise`, `${read.toFixed(3)}`); ok(later < 0.5, `${name} : toujours là une minute plus tard`, later.toFixed(2)); }
    // Le vendeur a réexposé une voiture là où il avait laissé la sienne : à la reprise elle est juste à côté, jamais dedans ni perdue.
    { const [s, sim] = outing(128, 0), u = pu(s), at = displayPlaces(s, map, 'auto_lilas')[0]; u.pos = { x: at.pos.x, z: at.pos.z - 14 }; u.prevPos = { ...u.pos }; for (let i = 0; i < 60; i++) { u.hp = 100; run(sim, 1); } const v = TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { x: u.pos.x, z: u.pos.z }, heading: 0, role: 'equipe', mode: 'gare', crew: [] }) ?? TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { x: u.pos.x + 4, z: u.pos.z }, heading: 0, role: 'equipe', mode: 'gare', crew: [] });
      if (ok(!!v && s.estate.dealers?.auto_lilas?.forSale.length > 0, 'le vendeur expose, une voiture à lui')) { v.pos = { ...at.pos }; v.prevPos = { ...at.pos }; v.heading = v.prevHeading = at.heading; s.traffic.gridVersion++; s.traffic.lastCar = { vehicleId: v.id, at: s.time.now }; const b = await reload('réexposée', s); if (b) { createSim(b); const c = b.traffic.vehicles.find((x) => x.id === v.id), d = c ? Math.hypot(c.pos.x - at.pos.x, c.pos.z - at.pos.z) : Infinity, f = flaws(b, map); ok(d > 0.5 && d < 25 && !f.length && b.traffic.lastCar?.vehicleId === v.id, 'place reprise par le vendeur : posée à côté', `${d.toFixed(1)} m ${f.slice(0, 2).join(' | ')}`); } } }
    // Rangée au garage, elle reste la dernière ; retour à la planque, elle attend dehors jusqu'à la sortie suivante.
    { const [s] = outing(126, 0); s.garage.push({ ...structuredClone(TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { ...cases[0][1] }, heading: 0, role: 'equipe', mode: 'gare', crew: [] })) }); const v = s.traffic.vehicles.pop(); s.traffic.lastCar = { vehicleId: v.id, at: 1 }; mem.clear(); await createSaveStore().save('auto', s); const g = await createSaveStore().load('auto'); ok(g.status === 'ok' && g.file.state.traffic.lastCar?.vehicleId === v.id, 'au garage : elle reste la dernière'); }
    { const [s] = outing(127, 0), p = cases[0][1], v = TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { x: p.x, z: p.z }, heading: p.h, role: 'equipe', mode: 'gare', crew: [] }); s.traffic.lastCar = { vehicleId: v.id, at: s.time.now }; s.phase = 'planque'; s.mission = null; const b = await trip('à la planque, voiture en ville', s); if (b) { const sb = createSim(b); run(sb, 40); send(sb, { type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); run(sb, 100); const c = b.traffic.vehicles.find((x) => x.id === v.id); ok(!!b.mission && !!c && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 0.5, 'elle attend à la sortie suivante'); } }
  }
  // Un homme parti chercher la voiture au moment d'enregistrer.
  { const [s, sim] = outing(124, 1), P = await L('/src/core/phone/trips.ts'), man = s.men.find((m) => !s.mission.units.some((u) => u.manId === m.id)), spot = pu(s).pos; let v = null; for (let r = 24; r < 60 && !v; r += 2) for (let a = 0; a < 6.3 && !v; a += 0.4) v = TR.spawnVehicle(createContext(s, 0), { model: 'voiture_a', pos: { x: spot.x + Math.cos(a) * r, z: spot.z + Math.sin(a) * r }, heading: 0, role: 'ambiant', mode: 'gare', crew: [] });
    if (v && man) { s.traffic.lastCar = { vehicleId: v.id, at: s.time.now }; const id = `homme:${man.id}`, ask = { purpose: 'amener_voiture', vehicleId: v.id }, no = P.checkTrip(s, id, ask), t = no ? null : P.startTrip(createContext(s, 0), id, ask); if (ok(!!t && t.memo.auto === v.id, 'il part chercher la voiture', no ?? '')) { run(sim, 40); const b = await trip('en route vers la voiture', s); if (b) { const q = b.phone.trips.find((x) => x.id === t.id); ok(!!q && b.traffic.vehicles.some((x) => x.id === v.id), 'trajet et voiture gardés'); const sb = createSim(b); let end = null; for (let i = 0; i < 600 && !end; i++) { if (pu(b)) pu(b).hp = 100; run(sb, 20); const x = b.phone.trips.find((y) => y.id === t.id); if (!x || x.memo.auto === undefined) end = x ? x.purpose : 'fini'; } ok(end !== null, 'il va au bout, ou renonce', end ?? 'toujours en chemin après 10 min'); } } } else ok(false, 'voiture ou homme introuvable'); }
});
await part('vie : au milieu de la première tranche', async () => {
  openV4(); openPhone(); const map = getMap(); if (!ok(FRONTS.every((id) => map.streetIds.includes(id)), 'les Terrasses à prendre')) return;
  const SO = await L('/src/core/world/spawn.ts'), SH = await L('/src/core/world/sheet.ts'), { freeSpot } = await L('/src/core/world/geometry.ts'), { findPath } = await L('/src/core/world/index.ts'), put = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; }, mid = (r) => ({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), team = (s) => s.mission.units.filter((u) => u.faction === 'equipe');
  const once = (name, a, b) => { const ids = (x) => x.mission.units.filter((u) => u.life !== 'parti').map((u) => u.id).sort((i, j) => i - j).join(); ok(ids(a) === ids(b), `${name} : tout le monde, une fois`, `${b.mission.units.length} gens`); const f = flaws(b, map); ok(!f.length, `${name} : chacun à sa place`, f.slice(0, 3).join(' | ')); };

  { // Une attaque annoncée aux Terrasses.
    const s = createNewGame(610), sim = createSim(s), id = FRONTS[0]; Object.assign(s.streets[id], { owner: 'joueur', heldSince: 0, attack: { at: s.time.now + 304, warned: false } }); s.city.nextClashAt = 1e9; const ev = []; for (let i = 0; i < 310 && !s.streets[id].attack.warned; i++) ev.push(...run(sim, 20)); const at = s.streets[id].attack.at; ok(s.streets[id].attack.warned, 'attaque annoncée', `dans ${(at - s.time.now).toFixed(0)} s`);
    const b = await trip('attaque annoncée aux Terrasses', s); if (b) { const sb = createSim(b), again = run(sb, 100); ok(b.streets[id].attack?.at === at && b.streets[id].attack.warned && !again.some((e) => e.type === 'street_attack_warning'), 'même heure, annoncée une seule fois'); const rest = []; for (let i = 0; i < 400 && b.streets[id].attack?.at === at; i++) rest.push(...run(sb, 20)); ok(b.streets[id].owner !== 'joueur' || b.streets[id].attack?.at !== at, 'elle a bien lieu, une fois', `${b.streets[id].owner}, ${rest.filter((e) => /street_/.test(e.type)).map((e) => e.type)}`); }
  }
  { // Le taxi : appelé, garé, puis en route.
    const [s, sim] = outing(611, 1); s.phone.nextIncidentAt = 1e9; s.city.nextEventAt = s.city.nextClashAt = 1e9; s.player.cash = 500; const me0 = pu(s).pos, cab = (x) => x.traffic.vehicles.find((v) => v.id === x.nav.taxi?.vehicleId), no = send(sim, { type: 'call_taxi' }), wired = (await L('/src/core/traffic/taxi.ts')).callTaxi(createContext(structuredClone(s), 0), { ...me0 }) !== null || s.nav.taxi;
    // Tant que `traffic/taxi.ts` ne rend aucune voiture, rien à éprouver. Dès qu'elle en rend une, tout ce qui suit est exigé.
    if (!wired) note('taxi pas encore branché : `callTaxi` ne rend aucune voiture. Attente et trajet non éprouvés'); else if (ok(!no.length && s.nav.taxi?.stage === 'vient', 'taxi appelé', no.join())) { run(sim, 20); let b = await trip('taxi appelé, encore vide', s); if (b) { ok(!!cab(b) && b.nav.taxi.stage === 'vient', 'sa voiture est gardée'); const sb = createSim(b), ev = []; for (let i = 0; i < 100 && b.nav.taxi?.stage === 'vient'; i++) ev.push(...run(sb, 20)); ok(b.nav.taxi?.stage === 'attend', 'il arrive après rechargement', ev.filter((e) => e.type === 'taxi_changed').map((e) => e.stage).join()); }
      for (let i = 0; i < 100 && s.nav.taxi?.stage === 'vient'; i++) run(sim, 20); const car = cab(s); if (ok(!!car && s.nav.taxi.stage === 'attend', 'il attend')) { let door = null; for (let r = 2; r < 7 && !door; r += 0.5) for (let a = 0; a < 16 && !door; a++) { const p = { x: car.pos.x + Math.cos((a * Math.PI) / 8) * r, z: car.pos.z + Math.sin((a * Math.PI) / 8) * r }; if (isWalkable(s, map, Q.toCell(p))) door = p; } for (const u of team(s)) put(u, door); run(sim, 5);
        b = await trip('taxi en attente', s); if (b) { const sb = createSim(b); once('taxi en attente', s, b); run(sb, 40); ok(b.nav.taxi?.stage === 'attend' && !!cab(b), 'il attend toujours'); }
        const to = map.entrances.filter((e) => e.kind === 'principale').map((e) => ({ e, d: Math.hypot(e.pos.x - me0.x, e.pos.z - me0.z) })).filter((x) => x.d > 250 && x.d < 600).sort((x, y) => x.d - y.d)[0].e; s.nav.places.push(to.buildingId); const purse = (x) => x.player.cash + x.resources.money + x.finance.dirty, before = purse(s), bad1 = send(sim, { type: 'take_taxi', to: { type: 'batiment', buildingId: to.buildingId, entranceId: null } });
        if (ok(!bad1.length && s.nav.taxi?.stage === 'roule', 'monté', bad1.join())) { run(sim, 160); const paid = before - purse(s), { price } = s.nav.taxi; b = await trip('taxi en route', s); if (b) { const sb = createSim(b), ride = cab(b), from = { ...ride.pos }; once('taxi en route', s, b); ok(ride.seats.includes(pu(b).id) && ride.seats[0] !== pu(b).id && b.nav.taxi.stage === 'roule', 'à l\'arrière, le chauffeur au volant'); const ev = []; for (let i = 0; i < 300 && b.nav.taxi; i++) { ev.push(...run(sb, 20)); pu(b).hp = 100; }
            ok(ev.some((e) => e.type === 'taxi_changed' && e.stage === 'arrive') && pu(b).vehicleId === null && Math.hypot(pu(b).pos.x - to.pos.x, pu(b).pos.z - to.pos.z) < 45, 'arrivé après rechargement', `${Math.hypot(from.x - to.pos.x, from.z - to.pos.z).toFixed(0)} m restants, à ${Math.hypot(pu(b).pos.x - to.pos.x, pu(b).pos.z - to.pos.z).toFixed(0)} m de la porte`); ok(paid === price && purse(b) === purse(s), 'payé une seule fois', `${price} $`); } } } }
  }
  { // Dans une maison des Lilas, en pleine fouille.
    const [s, sim] = outing(612, 1), id = 'lilas_maison_1/0/maison', home = W.homeById(map, id); s.phone.nextIncidentAt = 1e9; if (ok(!!home, 'une maison des Lilas', id)) { s.player.supplies.push('pied_de_biche', 'crochets'); const t = map.towers.find((x) => x.id === 'lilas_maison_1'); for (const u of team(s)) put(u, t.door); run(sim, 5); const no = send(sim, { type: 'enter_home', homeId: id, way: 'force' }); for (let i = 0; i < 1500 && s.homes.active?.enteredBy == null; i++) { pu(s).hp = 100; run(sim, 1); }
      if (ok(s.homes.active?.homeId === id && s.homes.active.enteredBy != null, 'entré par la porte forcée', no.join())) { if (!s.homes.sheet) send(sim, { type: 'take_floor', towerId: t.id, floor: 0, by: 'porte' }); run(sim, 5); const f = interiorOf(map, id).furniture.find((x) => x.loot && x.loot !== 'coffre'), by = W.fromHome(map, home, Q.rectCenter(f.rect)); put(pu(s), freeSpot(s, map, by, by)); const no2 = send(sim, { type: 'search_furniture', index: f.index }); run(sim, 5); const b = await trip('dans une maison des Lilas', s);
        if (b) { const sb = createSim(b); once('maison des Lilas', s, b); const ev = []; for (let i = 0; i < 15; i++) { pu(b).hp = 100; ev.push(...run(sb, 20)); } ok(b.homes.active?.homeId === id && ev.some((e) => e.type === 'furniture_opened'), 'la fouille finit après rechargement', no2.join());
          // Un jour, cette maison n'est plus visitable : il se retrouve dehors, devant.
          const other = await createServer({ cacheDir: `${tmpdir()}/clan-save-maison`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), L2 = (x) => other.ssrLoadModule(x); (await L2('/src/data/index.ts')).HOMES.houses.length = 0;
          const S2 = await L2('/src/core/sim.ts'), Q2 = await L2('/src/core/query.ts'); Q2.openV4(); Q2.openPhone(); const r2 = await (await L2('/src/save/index.ts')).createSaveStore().load('auto'); if (ok(r2.status === 'ok', 'maison qui n\'est plus visitable : la partie s\'ouvre', r2.error)) { const c = r2.file.state, sc = S2.createSim(c), out = pu(c); ok(!out.pos.level && !c.homes.active && !c.homes.sheet && Math.hypot(out.pos.x - t.door.x, out.pos.z - t.door.z) < 30, 'il est dehors, tout près', JSON.stringify(out.pos)); for (let i = 0; i < 100; i++) sc.update(TICK_DT + 1e-9); } await other.close(); } } }
  }
  { // Chez une amie, dans son appartement : elle attend, elle le reçoit, elle le raccompagne.
    const { PHONE_TEXTS, PHONE } = await L('/src/data/index.ts'), { isInvited } = await L('/src/core/phone/read.ts'), CO = await L('/src/core/phone/contacts.ts'), who = 'boxeuse', id = PHONE_TEXTS.friends[who].buildingId, home = W.homeById(map, id), t = map.towers.find((x) => x.id === home?.towerId), key = `ami:${who}`;
    const [s, sim] = outing(614, 1), still = (x) => { x.phone.nextIncidentAt = x.city.nextEventAt = x.city.nextClashAt = 1e9; for (const u of team(x)) u.hp = u.stats.maxHp; }, friend = (x) => x.phone.friends.find((f) => f.id === who), hosts = (x) => x.mission.units.filter((u) => u.memo.hoteDe === key && u.life !== 'parti');
    const cell = (x) => isWalkable(x, map, Q.toCell(W.fromHome(map, home, { x: home.door.cx + 0.5, z: home.door.cz + 0.5 }))), door = (x) => JSON.stringify([isInvited(x, id), cell(x), x.homes.active?.homeId ?? null, x.homes.active?.enteredBy ?? null]), play = (x, sx, n, done) => { const ev = []; for (let i = 0; i < n * 20 && !done?.(x); i++) { still(x); ev.push(...run(sx, 1)); } return ev; };
    if (ok(!!home?.towerId && !!t, 'une amie qui habite un appartement', id)) {
      if (!friend(s)) { CO.addContact(s, { type: 'ami', friendId: who }, true, null); s.phone.friends.push({ id: who, step: 0, nextStepAt: null, favorAt: 0, memo: {} }); } still(s); s.phone.contacts.find((c) => c.id === key).relation = 70; for (let i = 0; i < 2000 && (await L('/src/core/npc/host.ts')).hostReady(s, who, id) !== 'pret'; i++) s.time.now += 5; Object.assign(friend(s).memo, { bar: s.time.now + 500, ou: id });
      (s.homes.towers ??= {})[t.id] = { brokenUntil: s.time.now + 1e5 }; put(pu(s), t.door); play(s, sim, 1); const up = [send(sim, { type: 'take_floor', towerId: t.id, floor: 0, by: 'porte' })]; play(s, sim, 1); put(pu(s), W.passageOf(t, SH.sheetOf(s, map)?.plan ?? null, 'ascenseur')); up.push(send(sim, { type: 'take_floor', towerId: t.id, floor: home.floor, by: 'ascenseur' })); play(s, sim, 30, (x) => x.homes.sheet?.floor === home.floor && hosts(x).length > 0);
      const shot = async (name, stage, open) => { const was = door(s), b = await trip(name, s); if (!b) return null; const sb = createSim(b); ok(hosts(b).length === 1 && hosts(b)[0].id === hosts(s)[0].id && hosts(b)[0].memo.hote === id, `${name} : un seul corps d'hôte, le même`, hosts(b).length); once(name, s, b); ok(door(b) === was && isInvited(b, id) === open && cell(b), `${name} : porte ouverte, comme avant`, was); play(b, sb, 3); ok(hosts(b).length === 1 && friend(b).memo[stage] !== undefined, `${name} : toujours un seul, trois secondes plus tard`, JSON.stringify(friend(b).memo)); return [b, sb]; };
      if (ok(hosts(s).length === 1 && isInvited(s, id), 'elle est là, sa porte s\'ouvre', `${up.flat().join()} étage ${s.homes.sheet?.floor}, ${JSON.stringify(friend(s).memo)}`)) {
        put(pu(s), home.doorOutside); play(s, sim, 1); await shot('hôte à sa porte', 'accueil', true); const at = W.fromHome(map, home, Q.rectCenter(home.interior)); put(pu(s), freeSpot(s, map, at, at)); play(s, sim, 5, (x) => x.phone.friends.find((f) => f.id === who).memo.visiteA !== undefined); play(s, sim, 3);
        if (ok(friend(s).memo.visiteA !== undefined && W.inHome(map, home, pu(s).pos), 'la visite commence', JSON.stringify(friend(s).memo))) {
          await shot('visite chez une amie', 'visiteA', true); play(s, sim, PHONE.meetings.visit + 5, (x) => friend(x).memo.finA !== undefined); const last = await shot('elle le raccompagne', 'finA', false);
          // La visite rechargée se finit comme l'autre : il sort, la porte se ferme, elle retourne à sa vie.
          if (last) { const [b, sb] = last, msgs = () => b.phone.messages[key]?.length ?? 0; ok(W.inHome(map, home, pu(b).pos), 'il n\'est pas mis dehors'); // Au bout du palier : à un pas du seuil, la porte attend encore.
            const o = home.doorOutside, ends = []; for (let dx = -12; dx <= 12; dx++) for (let dz = -12; dz <= 12; dz++) { const p = { ...o, x: Math.floor(o.x + dx) + 0.5, z: Math.floor(o.z + dz) + 0.5 }; if (isWalkable(b, map, Q.toCell(p)) && !W.flatsOf(map).some((h) => h.towerId === t.id && h.floor === home.floor && W.inHome(map, h, p)) && findPath(b, map, o, p)) ends.push(p); } ends.sort((p, q) => Math.hypot(q.x - o.x, q.z - o.z) - Math.hypot(p.x - o.x, p.z - o.z)); team(b).forEach((u, i) => put(u, ends[i])); note(`palier : il s'écarte à ${Math.hypot(ends[0].x - o.x, ends[0].z - o.z).toFixed(1)} m du seuil`); const n = msgs(); play(b, sb, 12, (x) => friend(x).memo.bar === undefined); play(b, sb, 3); ok(friend(b).memo.bar === undefined && !hosts(b).length && !isInvited(b, id) && b.homes.active === null, 'sorti : porte refermée, plus d\'hôte', `${door(b)}, ${team(b).map((u) => `${u.manId} à ${Math.hypot(u.pos.x - o.x, u.pos.z - o.z).toFixed(1)} m`)}, ${msgs() - n} message`); const c = await trip('après la visite', b); if (c) { play(c, createSim(c), 3); ok(!hosts(c).length && c.homes.active === null && !isInvited(c, id), 'après la visite : toujours fermée, personne'); } }
        } } }
  }
  { // Une bagarre aux Terrasses, le gang en plein repli. Entrer dans la zone lance la prise, la garnison sort, puis la moitié tombe.
    const [s, sim] = outing(613, 2), id = FRONTS[1], street = map.streets[id], zone = mid(street.captureZone), { damageUnit } = await L('/src/core/combat/health.ts'); s.unlocks.push(...['prise_rue', id].filter((x) => !s.unlocks.includes(x))); s.city.nextEventAt = s.city.nextClashAt = s.phone.nextIncidentAt = 1e9;
    const men = (x) => x.mission.units.filter((u) => u.faction === 'gang' && u.life === 'actif' && u.ai?.streetId === id), back = (x) => men(x).filter((u) => u.ai.memo.recul === 'part' || u.ai.memo.recul === 'couvre'), alive = (x) => { for (const u of team(x)) { u.hp = u.stats.maxHp; u.life = 'actif'; } }, barks = [];
    team(s).forEach((u, i) => put(u, freeSpot(s, map, { x: zone.x + i, z: zone.z }, zone))); for (let i = 0; i < 400 && !(s.mission.kind === 'prise' && s.mission.sortie.fronts[id].deployed); i++) { alive(s); barks.push(...run(sim, 2)); } const many = men(s).length; ok(s.mission.kind === 'prise' && many >= 4, 'la prise commence, la garnison est là', `${s.mission.kind}, ${many} hommes`);
    for (let i = 0; i < 300 && !back(s).length; i++) { alive(s); if (i === 5) men(s).slice(0, Math.ceil(many / 2)).forEach((u) => damageUnit(createContext(s, 0), s.mission, u, 999, 'torse', pu(s).id, 0)); barks.push(...run(sim, 2)); }
    if (ok(back(s).length > 0, 'à la moitié des pertes, ils reculent', `${men(s).length} debout`)) { const b = await trip('gang en plein repli', s); if (b) { const sb = createSim(b), ids = back(b).map((u) => u.id); once('repli', s, b); ok(ids.join() === back(s).map((u) => u.id).join(), 'les mêmes reculent encore', ids.join()); const ev = []; for (let i = 0; i < 30; i++) { for (const u of team(b)) { u.hp = u.stats.maxHp; u.life = 'actif'; } ev.push(...run(sb, 20)); }
      const said = barks.filter((e) => e.type === 'bark' && e.kind === 'repli').length, later = ev.filter((e) => e.type === 'bark' && e.kind === 'repli').length; ok(later === 0 || said === 0, 'un seul repli, pas un second au rechargement', `${said} avant, ${later} après`); ok(men(b).length === 0 || men(b).some((u) => !JSON.stringify(u.ai).includes('repli')), 'le combat continue', `${men(b).length} debout, ${b.mission.stage}`); } }
  }
});
console.log(bad ? `${bad} ECHECS` : 'TOUT PASSE'); await vite.close(); process.exit(bad ? 1 : 0);
